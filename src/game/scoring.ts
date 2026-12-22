/**
 * Scoring engine — shared by people and the computer.
 * Order: 1 base → 2 letter multipliers → 3 word multipliers → 4 fixed bonuses →
 *        5 combo multiplier → 6 round (half up) → 7 extra time.
 */
import type { Board } from './board';
import { CLASSIC_POINTS, type GameConfig } from './config';

export const racePoints = (n: number) => (n < 2 ? 0 : 1 + ((n - 2) * (n - 1)) / 2);
export const classicPoints = (n: number) => CLASSIC_POINTS[Math.min(n, 8)] ?? 0;

export interface TileUses { [cell: number]: number }
export interface ComboState { count: number; lastAt: number; best: number }

export interface ScoreBreakdown {
  base: number;
  letterBonus: number; // extra from DL/TL
  wordMult: number;
  fixedBonus: number;
  comboMult: number;
  total: number;
  extraTime: number;
  usedTiles: number[]; // special tiles that triggered
  notes: string[];
}

export function lettersOfPath(board: Board, path: number[], word: string): { cell: number; letters: string }[] {
  const out: { cell: number; letters: string }[] = [];
  let k = 0;
  for (const cell of path) {
    const t = board.cells[cell].t;
    const len = t === '*' ? 1 : t.length;
    out.push({ cell, letters: word.substr(k, len) });
    k += len;
  }
  return out;
}

export function usesLetterPoints(cfg: GameConfig) {
  return cfg.score.mode === 'letter' || (cfg.score.mode === 'custom' && cfg.score.customUseLetters);
}

/** Base score with no special tiles (used for "Best Words" and the computer's planning). */
export function baseScore(word: string, cfg: GameConfig): number {
  const n = word.length;
  const s = cfg.score;
  let v = 0;
  switch (s.mode) {
    case 'classic': v = classicPoints(n); break;
    case 'race': v = racePoints(n); break;
    case 'letter': for (const ch of word) v += s.letterPoints[ch] ?? 0; break;
    case 'one': v = 1; break;
    case 'custom': {
      const wp = s.wordPoints;
      v = wp[Math.min(n, wp.length - 1)] ?? 0;
      if (s.customUseLetters) for (const ch of word) v += s.letterPoints[ch] ?? 0;
      break;
    }
  }
  if (s.longBonusLen > 0 && n >= s.longBonusLen) v += s.longBonus;
  return v;
}

export function comboMultiplier(count: number, cfg: GameConfig): number {
  if (!cfg.score.combo.on) return 1;
  let m = 1;
  for (const t of cfg.score.combo.tiers) if (count >= t.min) m = t.mult;
  return m;
}

/** Advance combo for a valid new word at time `t` (ms of play time). Returns new state. */
export function nextCombo(c: ComboState, t: number, cfg: GameConfig): ComboState {
  if (!cfg.score.combo.on) return c;
  const within = c.count > 0 && t - c.lastAt <= cfg.score.combo.timeSec * 1000;
  const count = Math.min(within ? c.count + 1 : 1, cfg.score.combo.max || 999);
  return { count, lastAt: t, best: Math.max(c.best, count) };
}

export function comboAfterMiss(c: ComboState, kind: 'wrong' | 'repeat', cfg: GameConfig): ComboState {
  if (!cfg.score.combo.on) return c;
  if (kind === 'wrong' && cfg.score.combo.resetWrong) return { ...c, count: 0 };
  if (kind === 'repeat' && cfg.score.combo.resetRepeat) return { ...c, count: 0 };
  return c;
}

/**
 * Full score for one valid new word.
 * @param combo combo state AFTER counting this word (use nextCombo first).
 */
export function scoreWord(
  word: string, path: number[], board: Board, cfg: GameConfig,
  ctx: { tileUses: TileUses; comboCount: number; isBonusWord?: boolean },
): ScoreBreakdown {
  const notes: string[] = [];
  const usedTiles: number[] = [];
  const s = cfg.score;
  const tilesOn = cfg.tiles.on;
  const limit = cfg.tiles.useLimit;
  const canUse = (cell: number) => limit === 0 || (ctx.tileUses[cell] ?? 0) < limit;
  const seen = new Set<number>();

  // 1. base
  let base = baseScore(word, cfg);
  // 2. letter multipliers (only when letters have points)
  let letterBonus = 0;
  if (tilesOn && usesLetterPoints(cfg)) {
    for (const { cell, letters } of lettersOfPath(board, path, word)) {
      const sp = board.cells[cell].s;
      if ((sp === 'dl' || sp === 'tl') && !seen.has(cell) && canUse(cell)) {
        let lp = 0;
        // wild tiles are worth 0 letter points (like a blank tile)
        if (board.cells[cell].t !== '*') for (const ch of letters) lp += s.letterPoints[ch] ?? 0;
        letterBonus += lp * (sp === 'dl' ? 1 : 2);
        usedTiles.push(cell); seen.add(cell);
      }
    }
  }
  if (usesLetterPoints(cfg)) {
    // wild tiles give no letter points
    for (const { cell, letters } of lettersOfPath(board, path, word)) {
      if (board.cells[cell].t === '*') for (const ch of letters) base -= s.letterPoints[ch] ?? 0;
    }
  }
  let v = base + letterBonus;
  // 3. word multipliers (multiply together)
  let wordMult = 1;
  if (tilesOn) {
    for (const cell of path) {
      const sp = board.cells[cell].s;
      if ((sp === 'dw' || sp === 'tw') && !seen.has(cell) && canUse(cell)) {
        wordMult *= sp === 'dw' ? 2 : 3;
        usedTiles.push(cell); seen.add(cell);
      }
    }
  }
  v *= wordMult;
  // 4. fixed bonuses
  let fixedBonus = 0;
  let extraTime = 0;
  if (tilesOn) {
    for (const cell of path) {
      const sp = board.cells[cell].s;
      if (sp === 'gold' && !seen.has(cell) && canUse(cell)) { fixedBonus += cfg.tiles.goldPoints; usedTiles.push(cell); seen.add(cell); }
      if (sp === 'time' && !seen.has(cell) && canUse(cell)) { extraTime += cfg.tiles.timeSec; usedTiles.push(cell); seen.add(cell); }
    }
  }
  if (ctx.isBonusWord && s.targetBonus) { fixedBonus += s.targetBonus; notes.push('Bonus word'); }
  v += fixedBonus;
  // 5. combo
  const comboMult = comboMultiplier(ctx.comboCount, cfg);
  v *= comboMult;
  // 6. round half up
  const total = Math.max(0, Math.floor(v + 0.5 + 1e-9));
  // 7. extra time returned
  return { base, letterBonus, wordMult, fixedBonus, comboMult, total, extraTime, usedTiles, notes };
}

export function scoreTable(cfg: GameConfig): { label: string; points: string }[] {
  const s = cfg.score;
  const min = cfg.words.minLen;
  const rows: { label: string; points: string }[] = [];
  if (s.mode === 'letter') {
    const groups = new Map<number, string[]>();
    for (const [l, p] of Object.entries(s.letterPoints)) groups.set(p, [...(groups.get(p) ?? []), l.toUpperCase()]);
    for (const [p, ls] of [...groups.entries()].sort((a, b) => a[0] - b[0])) rows.push({ label: ls.sort().join(', '), points: `${p}` });
    return rows;
  }
  if (s.mode === 'one') return [{ label: 'Any word', points: '1' }];
  for (let n = Math.max(2, min); n <= 10; n++) {
    const p = s.mode === 'classic' ? classicPoints(n) : s.mode === 'race' ? racePoints(n) : (s.wordPoints[Math.min(n, s.wordPoints.length - 1)] ?? 0);
    rows.push({ label: n === 10 && s.mode !== 'race' ? '10+ letters' : `${n} letters`, points: `${p}` });
  }
  return rows;
}

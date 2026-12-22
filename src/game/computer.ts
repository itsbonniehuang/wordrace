/**
 * Computer player. It only picks from words the solver really found on this board, with real paths.
 * It never sees the person's score, never changes its level during a round, and submits words
 * through the same validation + scoring code as people. Timing is play-time based, so pausing
 * the game pauses the computer too. All randomness is seeded so a saved game resumes exactly.
 */
import type { Board } from './board';
import { COMPUTER_PROFILES, type GameConfig } from './config';
import { Rng } from './rng';
import { baseScore, type TileUses } from './scoring';

export interface ComputerState {
  rng: number;
  nextAt: number; // play-time ms when the next word is submitted
  found: string[];
  started: boolean;
}

export interface ComputerPlan { word: string; path: number[] }

function profileOf(cfg: GameConfig) {
  const c = cfg.computer;
  if (c.difficulty !== 'custom') {
    const p = COMPUTER_PROFILES[c.difficulty];
    return { ...p, wpm: c.wpm, minLen: c.minLen, prefLen: c.prefLen, maxLen: c.maxLen, commonPref: c.commonPref, longPref: c.longPref, bonus: c.bonusStrategy, strategy: c.strategy, thinking: c.thinking };
  }
  const pauseChance = c.thinking === 'slow' ? 0.15 : c.thinking === 'normal' ? 0.06 : 0.02;
  const temperature = c.strategy === 'score' ? 0.6 : 1.1;
  return { name: c.name, wpm: c.wpm, maxLevel: 80, minLen: c.minLen, prefLen: c.prefLen, maxLen: c.maxLen, commonPref: c.commonPref, longPref: c.longPref, bonus: c.bonusStrategy, strategy: c.strategy, thinking: c.thinking, temperature, pauseChance };
}

const levelFactor = (lvl: number) => (lvl <= 10 ? 1 : lvl <= 20 ? 0.9 : lvl <= 35 ? 0.65 : lvl <= 50 ? 0.4 : lvl <= 60 ? 0.22 : lvl <= 70 ? 0.12 : 0.05);

export function initComputer(seed: string, cfg: GameConfig): ComputerState {
  const rng = new Rng(`cpu|${seed}|${cfg.computer.difficulty}`);
  const p = profileOf(cfg);
  const think = p.thinking === 'slow' ? 3500 : p.thinking === 'normal' ? 2200 : 1300;
  return { rng: rng.state, nextAt: think * rng.range(0.7, 1.3), found: [], started: false };
}

export function candidateWeight(
  word: string, path: number[], board: Board, cfg: GameConfig, levelOf: (w: string) => number, tileUses: TileUses,
): number {
  const p = profileOf(cfg);
  const len = word.length;
  if (len < Math.max(p.minLen, cfg.words.minLen) || len > p.maxLen) return 0;
  const lvl = levelOf(word);
  if (lvl > p.maxLevel) return 0; // the computer "doesn't know" this word
  const sigma = 1.1 + p.longPref * 2.2;
  let w = Math.exp(-((len - p.prefLen) ** 2) / (2 * sigma * sigma));
  w *= 1 - p.commonPref + p.commonPref * levelFactor(lvl);
  const pts = Math.max(1, baseScore(word, cfg));
  if (p.strategy === 'score') w *= Math.pow(pts, 0.9);
  else if (p.strategy === 'balanced') w *= Math.sqrt(pts);
  if (p.bonus && cfg.tiles.on) {
    const limit = cfg.tiles.useLimit;
    for (const c of path) {
      const s = board.cells[c].s;
      if (s && (limit === 0 || (tileUses[c] ?? 0) < limit)) w *= s === 'tw' ? 3 : s === 'dw' ? 2.2 : 1.6;
    }
  }
  return Math.pow(w, 1 / p.temperature);
}

/**
 * Advance the computer to play-time `t`. Returns the words to submit now (usually 0 or 1).
 * `words` are the solver results so far (may be partial while the solver runs).
 */
export function tickComputer(
  state: ComputerState, t: number, words: Map<string, number[][]>, board: Board, cfg: GameConfig,
  levelOf: (w: string) => number, tileUses: TileUses, blocked?: Set<string>,
): { state: ComputerState; submit: ComputerPlan[] } {
  if (t < state.nextAt) return { state, submit: [] };
  const rng = new Rng(0); rng.state = state.rng;
  const p = profileOf(cfg);
  const found = new Set(state.found);
  const submit: ComputerPlan[] = [];
  let nextAt = state.nextAt;
  let guard = 0;
  while (nextAt <= t && guard++ < 5) {
    const list: [string, number[]][] = [];
    const weights: number[] = [];
    for (const [w, paths] of words) {
      if (found.has(w) || blocked?.has(w)) continue;
      const path = paths[0];
      const wt = candidateWeight(w, path, board, cfg, levelOf, tileUses);
      if (wt > 0) { list.push([w, path]); weights.push(wt); }
    }
    if (!list.length) { nextAt += 1500; continue; }
    const k = rng.weighted(weights);
    const [word, path] = list[k];
    // prefer a path with an unused bonus tile if the computer plays for bonuses
    let bestPath = path;
    if (p.bonus && cfg.tiles.on) {
      let bestW = -1;
      for (const alt of words.get(word)!) {
        const wt = candidateWeight(word, alt, board, cfg, levelOf, tileUses);
        if (wt > bestW) { bestW = wt; bestPath = alt; }
      }
    }
    submit.push({ word, path: bestPath });
    found.add(word);
    // speed: fewer good words left → slower, like a real player
    const expected = Math.max(10, p.wpm * 2.5);
    const wpm = p.wpm * Math.min(1, Math.max(0.45, Math.sqrt(list.length / expected)));
    let gap = (60000 / wpm) * (0.7 + 0.075 * word.length) * rng.range(0.6, 1.4);
    if (p.thinking === 'slow') gap *= 1.15; else if (p.thinking === 'fast') gap *= 0.9;
    if (rng.next() < p.pauseChance) gap += rng.range(3000, 7000);
    nextAt += Math.max(350, gap);
  }
  return { state: { rng: rng.state, nextAt, found: [...found], started: true }, submit };
}

export function computerDisplay(cfg: GameConfig) {
  const c = cfg.computer;
  if (c.difficulty === 'custom') return { name: c.name || 'Robo', icon: c.icon || '🤖', tag: 'Custom' };
  const p = COMPUTER_PROFILES[c.difficulty];
  return { name: c.name || p.name, icon: c.icon || p.icon, tag: p.tag };
}

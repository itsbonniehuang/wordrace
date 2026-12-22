/**
 * Smart board generator.
 *  1. Seeded RNG from (seed, generator version, generation settings) → same code = same board.
 *  2. Place locked tiles, then plant a few common long words along random legal paths.
 *  3. Fill the rest with English letter frequencies, a target vowel rate, and a penalty for repeats.
 *  4. Local fix: a consonant with no vowel next to it may become a vowel.
 *  5. Quality check with the real solver (deterministic step budget); try again a few times; keep the best.
 *  6. Add special tiles.
 */
import { computeNeighbors, type Board, type Cell, type Special } from './board';
import type { GameConfig } from './config';
import { Rng, hashString } from './rng';
import { solve } from './solver';
import type { Trie } from './trie';
import { baseScore } from './scoring';

export const GENERATOR_VERSION = 'G1';

const VOWELS = 'aeiou';
const BASE_WEIGHTS: Record<string, number> = {
  a: 8.5, e: 11.5, i: 7.5, o: 7, u: 3.6,
  t: 7, n: 6.7, s: 7, r: 6.5, l: 4.6, d: 3.8, c: 3.2, h: 2.8, m: 2.6, p: 2.4, g: 2.3, b: 1.8, f: 1.6, y: 1.6,
  w: 1.4, k: 1.1, v: 1.0, x: 0.3, z: 0.25, j: 0.2, q: 0.2,
};
const RARE = 'qxzjkv';

export interface BoardStats {
  totalWords: number;
  shortWords: number;
  longWords: number;
  commonWords: number;
  longest: string;
  coverage: number; // 0..1 share of usable squares that are in at least one word
  possibleScore: number;
  complete: boolean;
}

export interface GenerateInput {
  cfg: GameConfig;
  seed: string;
  trie: Trie;
  plantPool: string[]; // common long words the lexicon allows
  levelOf: (w: string) => number;
  practiceWords?: string[]; // "Practice My Words"
  deadline?: number;
}

export interface GenerateResult { board: Board; stats: BoardStats; attempts: number; planted: string[]; code: string }

/** Target word count range for full dictionary, 8 directions, min length 3. */
export function targetRange(cells: number): [number, number] {
  const table: [number, number, number][] = [
    [9, 20, 60], [16, 80, 200], [25, 150, 350], [36, 250, 600], [49, 400, 900], [64, 600, 1200],
    [81, 800, 1600], [100, 1000, 2500], [144, 1500, 4000],
  ];
  if (cells <= 9) return [table[0][1], table[0][2]];
  for (let i = 1; i < table.length; i++) {
    const [c, lo, hi] = table[i];
    if (cells <= c) {
      const [c0, lo0, hi0] = table[i - 1];
      const f = (cells - c0) / (c - c0);
      return [Math.round(lo0 + f * (lo - lo0)), Math.round(hi0 + f * (hi - hi0))];
    }
  }
  const f = cells / 144;
  return [Math.round(1500 * f), Math.round(4000 * f)];
}

/** Scale the target for smaller word lists, longer minimum length and fewer move directions. */
export function adjustedTarget(cfg: GameConfig, wordCount: number): [number, number] {
  let [lo, hi] = targetRange(cfg.board.width * cfg.board.height);
  let f = Math.min(1, Math.pow(wordCount / 250000, 0.6));
  if (cfg.words.minLen > 3) f *= Math.pow(0.55, cfg.words.minLen - 3);
  if (cfg.words.minLen < 3) f *= 1.3;
  if (!cfg.board.diagonal) f *= 0.35;
  if (cfg.board.wrap) f *= 1.3;
  if (cfg.board.minPossibleWords > 0) return [cfg.board.minPossibleWords, Math.max(cfg.board.minPossibleWords * 3, hi * f)];
  return [Math.max(1, Math.round(lo * f)), Math.max(2, Math.round(hi * f))];
}

/** The settings that change the generated board. Part of the board code. */
export function generationKey(cfg: GameConfig): string {
  const b = cfg.board, t = cfg.tiles, w = cfg.words;
  return [
    b.width, b.height, b.type, b.vowelRate.toFixed(2), b.rareLetters, +b.moreCommon, +b.moreLong, b.minPossibleWords, b.quality,
    +b.diagonal, +b.wrap, +b.reuse, b.maxUses, +b.quTiles,
    w.list, w.minLen, w.maxLen, +w.american, +w.british, +w.plurals, +w.verbForms, +w.rare, +w.familyFriendly, w.customListId ?? '', w.customUse,
    +t.on, t.dl, t.tl, t.dw, t.tw, t.gold, t.time, t.wild, t.locked,
  ].join(',');
}

export function boardCode(seed: string, cfg: GameConfig, dictVersion: string): string {
  const key = generationKey(cfg);
  return `WR1-${GENERATOR_VERSION}-${dictVersion.replace('WR-DICT-', 'D')}-${seed}-${hashString(key).toString(36)}`;
}

function letterWeights(cfg: GameConfig): Record<string, number> {
  const w: Record<string, number> = { ...BASE_WEIGHTS };
  const b = cfg.board;
  let rare = b.rareLetters;
  if (b.type === 'easy' && rare === 'normal') rare = 'fewer';
  if (b.type === 'challenge' && rare === 'normal') rare = 'more';
  if (b.type === 'rich' && rare === 'normal') rare = 'fewer';
  for (const r of RARE) {
    if (rare === 'none' && 'qxzj'.includes(r)) w[r] = 0;
    else if (rare === 'fewer') w[r] *= 0.4;
    else if (rare === 'more') w[r] *= 3;
  }
  if (!b.quTiles && rare !== 'more') w.q = 0; // a lone Q is almost never usable
  if (b.moreCommon || b.type === 'easy' || b.type === 'rich') for (const c of 'earitonsl') w[c] *= 1.3;
  if (b.type === 'random') for (const k in w) w[k] = Math.sqrt(w[k]);
  return w;
}

function effectiveVowelRate(cfg: GameConfig) {
  let r = cfg.board.vowelRate;
  if (cfg.board.type === 'easy') r += 0.04;
  if (cfg.board.type === 'challenge') r -= 0.05;
  return Math.min(0.55, Math.max(0.25, r));
}

function plantCount(cfg: GameConfig): number {
  const b = cfg.board;
  if (b.type === 'random' || b.type === 'challenge') return 0;
  const cells = b.width * b.height;
  if (cells < 16) return 0;
  let n = Math.max(1, Math.round(cells / 18));
  if (b.type === 'long' || b.moreLong) n = Math.round(n * 1.8);
  return n;
}

/** Tokens for planting: splits "qu" into one tile when QU tiles are on. */
function tokens(word: string, qu: boolean): string[] | null {
  const out: string[] = [];
  for (let i = 0; i < word.length; i++) {
    if (word[i] === 'q') {
      if (qu) { if (word[i + 1] !== 'u') return null; out.push('qu'); i++; continue; }
    }
    out.push(word[i]);
  }
  return out;
}

function plantWord(cells: (string | null)[], locked: Set<number>, nbrs: number[][], toks: string[], rng: Rng): number[] | null {
  const n = cells.length;
  const order = rng.shuffle([...Array(n).keys()]);
  let tries = 0;
  const path: number[] = [];
  const used = new Set<number>();
  const fits = (i: number, k: number) => !locked.has(i) && !used.has(i) && (cells[i] === null || cells[i] === toks[k]);
  const dfs = (k: number): boolean => {
    if (k === toks.length) return true;
    if (++tries > 4000) return false;
    const last = path[path.length - 1];
    const cand = rng.shuffle(nbrs[last].filter((j) => fits(j, k)));
    // prefer empty squares so we don't overwrite structure, but allow sharing letters
    cand.sort((a, b) => (cells[a] === null ? 1 : 0) - (cells[b] === null ? 1 : 0));
    for (const j of cand) {
      path.push(j); used.add(j);
      if (dfs(k + 1)) return true;
      path.pop(); used.delete(j);
    }
    return false;
  };
  for (const s of order.slice(0, 24)) {
    if (!fits(s, 0)) continue;
    path.length = 0; used.clear();
    path.push(s); used.add(s);
    if (dfs(1)) return path.slice();
  }
  return null;
}

function fillLetters(cfg: GameConfig, rng: Rng, input: GenerateInput, nbrs: number[][]): { cells: Cell[]; planted: string[] } {
  const b = cfg.board;
  const n = b.width * b.height;
  const grid: (string | null)[] = new Array(n).fill(null);
  const locked = new Set<number>();
  if (cfg.tiles.on && cfg.tiles.locked > 0) {
    const order = rng.shuffle([...Array(n).keys()]);
    for (const i of order.slice(0, Math.min(cfg.tiles.locked, Math.floor(n / 4)))) { locked.add(i); grid[i] = '#'; }
  }
  // plant words
  const planted: string[] = [];
  const fixed = new Set<number>(locked);
  const maxLen = Math.min(11, Math.floor(n * 0.6), cfg.words.maxLen || 99);
  const pool = (input.practiceWords?.length ? input.practiceWords : input.plantPool).filter((w) => w.length <= maxLen && w.length >= cfg.words.minLen);
  const want = input.practiceWords?.length ? Math.min(pool.length, Math.max(3, Math.round(n / 6))) : plantCount(cfg);
  for (let k = 0, guard = 0; k < want && guard < want * 6 && pool.length; guard++) {
    const word = rng.pick(pool);
    if (planted.includes(word)) continue;
    const toks = tokens(word, b.quTiles);
    if (!toks) continue;
    const p = plantWord(grid, locked, nbrs, toks, rng);
    if (!p) continue;
    p.forEach((cell, i) => { grid[cell] = toks[i]; fixed.add(cell); });
    planted.push(word);
    k++;
  }
  // fill the rest
  const weights = letterWeights(cfg);
  const vowelRate = effectiveVowelRate(cfg);
  const counts: Record<string, number> = {};
  for (const t of grid) if (t && t !== '#') counts[t[0]] = (counts[t[0]] ?? 0) + 1;
  const empty = grid.map((t, i) => (t === null ? i : -1)).filter((i) => i >= 0);
  const usable = n - locked.size;
  const vowelsNow = grid.filter((t) => t && VOWELS.includes(t)).length;
  let vowelsNeeded = Math.max(0, Math.round(vowelRate * usable) - vowelsNow);
  const randomType = b.type === 'random';
  rng.shuffle(empty);
  const consonants = Object.keys(weights).filter((c) => !VOWELS.includes(c));
  for (let idx = 0; idx < empty.length; idx++) {
    const cell = empty[idx];
    const left = empty.length - idx;
    const pickVowel = randomType ? rng.next() < vowelRate : rng.next() < vowelsNeeded / left;
    const set = pickVowel ? VOWELS.split('') : consonants;
    const ws = set.map((c) => weights[c] / (1 + (counts[c] ?? 0) * (randomType ? 0 : pickVowel ? 0.18 : 0.55)));
    const letter = set[rng.weighted(ws)];
    if (pickVowel) vowelsNeeded--;
    counts[letter] = (counts[letter] ?? 0) + 1;
    grid[cell] = letter === 'q' && b.quTiles ? 'qu' : letter;
  }
  // local fix: consonants with no vowel around them
  if (!randomType) {
    for (let i = 0; i < n; i++) {
      const t = grid[i]!;
      if (fixed.has(i) || VOWELS.includes(t)) continue;
      const hasVowel = nbrs[i].some((j) => VOWELS.includes(grid[j]![0]));
      if (!hasVowel && rng.next() < 0.7) {
        const v = VOWELS[rng.weighted(VOWELS.split('').map((c) => weights[c] / (1 + (counts[c] ?? 0) * 0.18)))];
        counts[v] = (counts[v] ?? 0) + 1;
        grid[i] = v;
      }
    }
  }
  return { cells: grid.map((t) => ({ t: t! })), planted };
}

function addSpecials(cells: Cell[], cfg: GameConfig, rng: Rng) {
  if (!cfg.tiles.on) return;
  const t = cfg.tiles;
  const free = rng.shuffle(cells.map((c, i) => (c.t === '#' ? -1 : i)).filter((i) => i >= 0));
  const maxSpecial = Math.floor(cells.length / 2);
  let k = 0;
  // wild tiles replace a letter
  for (let i = 0; i < t.wild && k < maxSpecial && k < free.length; i++, k++) cells[free[k]].t = '*';
  const list: Special[] = [
    ...Array(t.dl).fill('dl'), ...Array(t.tl).fill('tl'), ...Array(t.dw).fill('dw'), ...Array(t.tw).fill('tw'),
    ...Array(t.gold).fill('gold'), ...Array(t.time).fill('time'),
  ];
  for (const s of list) {
    if (k >= maxSpecial || k >= free.length) break;
    cells[free[k++]].s = s;
  }
}

export function computeStats(words: Map<string, number[][]>, board: Board, cfg: GameConfig, levelOf: (w: string) => number, complete: boolean): BoardStats {
  let shortWords = 0, longWords = 0, commonWords = 0, possibleScore = 0;
  let longest = '';
  const covered = new Set<number>();
  for (const [w, paths] of words) {
    if (w.length <= 4) shortWords++;
    if (w.length >= 7) longWords++;
    if (levelOf(w) <= 35) commonWords++;
    if (w.length > longest.length || (w.length === longest.length && w < longest)) longest = w;
    possibleScore += baseScore(w, cfg);
    for (const p of paths) for (const c of p) covered.add(c);
  }
  const usable = board.cells.filter((c) => c.t !== '#').length || 1;
  return { totalWords: words.size, shortWords, longWords, commonWords, longest, coverage: covered.size / usable, possibleScore, complete };
}

const CHECK_BUDGET = { fast: 250_000, normal: 600_000, best: 1_500_000 };
const ATTEMPTS = { fast: 3, normal: 8, best: 16 };

export function generateBoard(input: GenerateInput): GenerateResult {
  const { cfg, trie } = input;
  const b = cfg.board;
  const rng = new Rng(`${input.seed}|${GENERATOR_VERSION}|${generationKey(cfg)}`);
  const nbrs = computeNeighbors(b.width, b.height, b);
  const [lo, hi] = adjustedTarget(cfg, trie.wordCount);
  const maxAttempts = b.type === 'random' ? 1 : b.type === 'rich' ? ATTEMPTS[b.quality] + 4 : ATTEMPTS[b.quality];
  const budget = CHECK_BUDGET[b.quality] * Math.max(1, (b.width * b.height) / 36);
  let best: { cells: Cell[]; planted: string[]; stats: BoardStats; fit: number } | null = null;
  let attempts = 0;
  const deadline = input.deadline;
  for (; attempts < maxAttempts; ) {
    attempts++;
    const { cells, planted } = fillLetters(cfg, rng, input, nbrs);
    const board: Board = { w: b.width, h: b.height, cells };
    const res = solve(board, trie, { ...b, minLen: cfg.words.minLen, maxLen: cfg.words.maxLen, stepBudget: budget, maxPaths: 1 });
    const stats = computeStats(res.words, board, cfg, input.levelOf, res.complete);
    const total = stats.totalWords;
    // fitness: inside target range is best. "rich" wants more, "challenge" fewer (but above lo).
    let fit: number;
    if (b.type === 'rich') fit = total;
    else if (b.type === 'challenge') fit = total >= lo ? 1e6 - total : total;
    else fit = total < lo ? total - lo : total > hi ? (hi - total) * 0.25 : 1e6 + stats.coverage * 1000 + stats.longWords;
    fit += stats.coverage * 50;
    if (!best || fit > best.fit) best = { cells, planted, stats, fit };
    const inRange = total >= lo && total <= hi && stats.coverage > 0.85;
    if (b.type !== 'rich' && b.type !== 'challenge' && inRange) break;
    if (deadline && performance.now() > deadline) break;
  }
  const cells = best!.cells.map((c) => ({ ...c }));
  addSpecials(cells, cfg, rng);
  const code = boardCode(input.seed, cfg, 'WR-DICT-1');
  return { board: { w: b.width, h: b.height, cells, seed: input.seed, code }, stats: best!.stats, attempts, planted: best!.planted, code };
}

/** Fallback when generation fails: a fixed, well-tested board (tiled to size). */
export const FALLBACK_ROWS = ['SERATI', 'NOLPEC', 'TIRAND', 'EMOSTL', 'AGNIRE', 'DSLEOT'];
export function fallbackBoard(w: number, h: number): Board {
  const cells: Cell[] = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) cells.push({ t: FALLBACK_ROWS[y % 6][x % 6].toLowerCase() });
  return { w, h, cells, seed: 'fallback' };
}

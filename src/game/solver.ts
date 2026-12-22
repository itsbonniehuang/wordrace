/**
 * Board solver: finds every word in the trie that can be made by a legal path.
 * DFS from every square, prefix pruning through the trie, precomputed neighbours,
 * per-square use counters (supports "use a square again"), QU / Wild / Locked tiles,
 * wraparound, min/max length, step budget, deadline and progressive (per-square) yields.
 */
import { computeNeighbors, type Board, type MoveRules } from './board';
import type { Trie } from './trie';

export interface SolveOptions extends MoveRules {
  minLen: number;
  maxLen: number; // 0 = no limit (still bounded by squares × uses)
  stepBudget?: number; // stop after this many DFS steps (deterministic)
  deadline?: number; // performance.now() timestamp (safety net)
  maxPaths?: number; // stored paths per word
}

export interface SolveState {
  words: Map<string, number[][]>;
  steps: number;
  complete: boolean;
  aborted: boolean;
  startsDone: number;
  startsTotal: number;
}

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/** Generator: yields after each starting square so callers can report progress / cancel. */
export function* solveSteps(board: Board, trie: Trie, o: SolveOptions): Generator<SolveState, SolveState> {
  const n = board.cells.length;
  const nbrs = computeNeighbors(board.w, board.h, o);
  const limit = o.reuse ? Math.max(1, o.maxUses) : 1;
  const maxLen = o.maxLen > 0 ? o.maxLen : 1e9;
  const maxPaths = o.maxPaths ?? 3;
  const uses = new Uint8Array(n);
  const path: number[] = [];
  const chars: string[] = [];
  const { firstChild, nextSibling, letter, terminal } = trie;
  const cellCodes = board.cells.map((c) => c.t);
  const state: SolveState = { words: new Map(), steps: 0, complete: false, aborted: false, startsDone: 0, startsTotal: n };
  const budget = o.stepBudget ?? Infinity;
  let len = 0;

  const record = () => {
    const w = chars.join('');
    const list = state.words.get(w);
    if (!list) state.words.set(w, [path.slice()]);
    else if (list.length < maxPaths) list.push(path.slice());
  };

  const enter = (cell: number, node: number, add: string) => {
    uses[cell]++; path.push(cell); chars.push(add); len += add.length;
    if (terminal[node] && len >= o.minLen && len <= maxLen) record();
    if (len < maxLen && firstChild[node] !== -1) {
      const nb = nbrs[cell];
      for (let k = 0; k < nb.length; k++) {
        const j = nb[k];
        if (uses[j] >= limit) continue;
        if (limit > 1 && j === cell) continue;
        visit(j, node);
        if (state.aborted) break;
      }
    }
    uses[cell]--; path.pop(); chars.pop(); len -= add.length;
  };

  const childOf = (node: number, code: number) => {
    for (let c = firstChild[node]; c !== -1; c = nextSibling[c]) {
      const l = letter[c];
      if (l === code) return c;
      if (l > code) return -1;
    }
    return -1;
  };

  function visit(cell: number, node: number) {
    if (++state.steps > budget) { state.aborted = true; return; }
    if ((state.steps & 4095) === 0 && o.deadline && now() > o.deadline) { state.aborted = true; return; }
    const t = cellCodes[cell];
    if (t === '#') return;
    if (t === '*') {
      for (let c = firstChild[node]; c !== -1; c = nextSibling[c]) {
        enter(cell, c, String.fromCharCode(97 + letter[c]));
        if (state.aborted) return;
      }
      return;
    }
    let nx = node;
    for (let i = 0; i < t.length && nx !== -1; i++) nx = childOf(nx, t.charCodeAt(i) - 97);
    if (nx === -1) return;
    enter(cell, nx, t);
  }

  for (let s = 0; s < n; s++) {
    visit(s, 0);
    state.startsDone = s + 1;
    if (state.aborted) break;
    if (s < n - 1) yield state;
  }
  state.complete = !state.aborted;
  return state;
}

/** Run the solver to the end (or budget) synchronously. */
export function solve(board: Board, trie: Trie, o: SolveOptions): SolveState {
  const it = solveSteps(board, trie, o);
  let r = it.next();
  while (!r.done) r = it.next();
  return r.value;
}

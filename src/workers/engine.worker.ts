/// <reference lib="webworker" />
/**
 * Background engine: loads the dictionary, builds the trie for the active rules,
 * generates boards and solves them in small chunks (progress + cancel), so the
 * main screen never freezes.
 */
import { Dictionary, Lexicon, type CustomWordList } from '../game/dictionary';
import { Trie } from '../game/trie';
import { generateBoard, fallbackBoard, computeStats, type BoardStats } from '../game/generator';
import { solveSteps } from '../game/solver';
import type { Board } from '../game/board';
import type { GameConfig } from '../game/config';

declare const self: DedicatedWorkerGlobalScope;

let dict: Dictionary | null = null;
let cache: { key: string; lex: Lexicon; trie: Trie; pool: string[] } | null = null;
const cancelled = new Set<number>();

export type WorkerIn =
  | { type: 'init'; url: string }
  | { type: 'prepare'; id: number; cfg: GameConfig; custom: CustomWordList | null; board: Board | null; seed: string }
  | { type: 'cancel'; id: number };

export type WorkerOut =
  | { type: 'ready'; size: number; ms: number }
  | { type: 'error'; id?: number; message: string }
  | { type: 'board'; id: number; board: Board; stats: BoardStats | null; attempts: number; planted: string[]; genMs: number }
  | { type: 'progress'; id: number; found: number; done: number; total: number; words?: [string, number[][]][] }
  | { type: 'solved'; id: number; words: [string, number[][]][]; complete: boolean; stats: BoardStats; ms: number };

const post = (m: WorkerOut) => self.postMessage(m);

function lexiconFor(cfg: GameConfig, custom: CustomWordList | null) {
  const key = JSON.stringify(cfg.words) + '|' + (custom ? custom.id + ':' + custom.words.length : '');
  if (cache?.key === key) return cache;
  const lex = new Lexicon(dict!, cfg.words, custom);
  const words = lex.allWords();
  const trie = Trie.fromWords(words);
  const pool = words.filter((w) => w.length >= 6 && w.length <= 11 && (dict!.level(w) ?? 99) <= 35 && dict!.info(w)?.lemma);
  cache = { key, lex, trie, pool };
  return cache;
}

async function prepare(m: Extract<WorkerIn, { type: 'prepare' }>) {
  const { id, cfg } = m;
  const L = lexiconFor(cfg, m.custom);
  const levelOf = (w: string) => L.lex.level(w);
  let board = m.board;
  const g0 = performance.now();
  if (!board) {
    try {
      const practice = cfg.words.customUse === 'practice' ? L.lex.customWords.filter((w) => L.lex.has(w)) : undefined;
      const g = generateBoard({ cfg, seed: m.seed, trie: L.trie, plantPool: L.pool, levelOf, practiceWords: practice, deadline: performance.now() + 4000 });
      board = g.board;
      post({ type: 'board', id, board, stats: g.stats, attempts: g.attempts, planted: g.planted, genMs: performance.now() - g0 });
    } catch (e) {
      board = fallbackBoard(cfg.board.width, cfg.board.height);
      post({ type: 'board', id, board, stats: null, attempts: 0, planted: [], genMs: performance.now() - g0 });
    }
  } else {
    post({ type: 'board', id, board, stats: null, attempts: 0, planted: [], genMs: 0 });
  }
  // full solve, in chunks
  const s0 = performance.now();
  const it = solveSteps(board, L.trie, {
    diagonal: cfg.board.diagonal, wrap: cfg.board.wrap, reuse: cfg.board.reuse, maxUses: cfg.board.maxUses,
    minLen: cfg.words.minLen, maxLen: cfg.words.maxLen, maxPaths: 4, stepBudget: 60_000_000, deadline: performance.now() + 30_000,
  });
  let lastPost = performance.now();
  for (;;) {
    const chunkStart = performance.now();
    let r = it.next();
    while (!r.done && performance.now() - chunkStart < 25) r = it.next();
    if (cancelled.has(id)) { cancelled.delete(id); return; }
    const st = r.value;
    if (r.done) {
      const words = [...st.words.entries()];
      post({ type: 'solved', id, words, complete: st.complete, stats: computeStats(st.words, board, cfg, levelOf, st.complete), ms: performance.now() - s0 });
      return;
    }
    if (performance.now() - lastPost > 250) {
      lastPost = performance.now();
      post({ type: 'progress', id, found: st.words.size, done: st.startsDone, total: st.startsTotal, words: [...st.words.entries()] });
    }
    await new Promise((res) => setTimeout(res, 0)); // let "cancel" messages in
  }
}

self.onmessage = async (e: MessageEvent<WorkerIn>) => {
  const m = e.data;
  try {
    if (m.type === 'init') {
      const t0 = performance.now();
      const res = await fetch(m.url);
      if (!res.ok) throw new Error('fetch failed');
      dict = Dictionary.parse(await res.text());
      post({ type: 'ready', size: dict.size, ms: performance.now() - t0 });
    } else if (m.type === 'cancel') {
      cancelled.add(m.id);
    } else if (m.type === 'prepare') {
      if (!dict) throw new Error('dictionary not loaded');
      await prepare(m);
    }
  } catch (err) {
    post({ type: 'error', id: 'id' in m ? (m as { id: number }).id : undefined, message: String(err) });
  }
};

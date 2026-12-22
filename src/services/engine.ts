/** Main-thread side of the engine: dictionary for instant word checks + the background worker. */
import { Dictionary, Lexicon, type CustomWordList } from '../game/dictionary';
import type { Board } from '../game/board';
import type { GameConfig } from '../game/config';
import type { BoardStats } from '../game/generator';
import type { WorkerIn, WorkerOut } from '../workers/engine.worker';

const BASE = import.meta.env.BASE_URL;
export const DICT_URL = `${BASE}dictionaries/words-v1.txt`;
export const DEFS_URL = `${BASE}dictionaries/defs-v1.json`;

export interface PrepareHandlers {
  onBoard?: (board: Board, stats: BoardStats | null, info: { attempts: number; planted: string[]; genMs: number }) => void;
  onProgress?: (found: number, done: number, total: number, words?: Map<string, number[][]>) => void;
  onSolved?: (words: Map<string, number[][]>, complete: boolean, stats: BoardStats, ms: number) => void;
  onError?: (msg: string) => void;
}

class EngineClient {
  dict: Dictionary | null = null;
  dictError: string | null = null;
  loadMs = 0;
  private worker: Worker | null = null;
  private handlers = new Map<number, PrepareHandlers>();
  private nextId = 1;
  private readyPromise: Promise<void> | null = null;
  private defs: Record<string, [string, string, string?]> | null = null;
  private defsPromise: Promise<void> | null = null;
  private listeners = new Set<() => void>();

  onChange(fn: () => void) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  private emit() { this.listeners.forEach((f) => f()); }

  ready(): Promise<void> {
    if (this.readyPromise) return this.readyPromise;
    this.readyPromise = (async () => {
      const t0 = performance.now();
      this.worker = new Worker(new URL('../workers/engine.worker.ts', import.meta.url), { type: 'module' });
      const workerReady = new Promise<void>((res, rej) => {
        this.worker!.onmessage = (e: MessageEvent<WorkerOut>) => {
          const m = e.data;
          if (m.type === 'ready') { res(); return; }
          if (m.type === 'error' && m.id === undefined) { rej(new Error(m.message)); return; }
          this.route(m);
        };
      });
      this.worker.postMessage({ type: 'init', url: new URL(DICT_URL, location.href).href } satisfies WorkerIn);
      try {
        const res = await fetch(DICT_URL);
        if (!res.ok) throw new Error('http ' + res.status);
        this.dict = Dictionary.parse(await res.text());
        await workerReady;
        this.loadMs = performance.now() - t0;
      } catch (e) {
        this.dictError = "We couldn't load the word list.";
        this.emit();
        throw e;
      }
      this.emit();
    })();
    return this.readyPromise;
  }

  private route(m: WorkerOut) {
    if (!('id' in m) || m.id === undefined) return;
    const h = this.handlers.get(m.id);
    if (!h) return;
    if (m.type === 'board') h.onBoard?.(m.board, m.stats, { attempts: m.attempts, planted: m.planted, genMs: m.genMs });
    else if (m.type === 'progress') h.onProgress?.(m.found, m.done, m.total, m.words ? new Map(m.words) : undefined);
    else if (m.type === 'solved') { h.onSolved?.(new Map(m.words), m.complete, m.stats, m.ms); this.handlers.delete(m.id); }
    else if (m.type === 'error') { h.onError?.(m.message); this.handlers.delete(m.id); }
  }

  /** Generate (if board is null) and solve a board in the background. */
  prepare(cfg: GameConfig, custom: CustomWordList | null, board: Board | null, seed: string, h: PrepareHandlers): number {
    const id = this.nextId++;
    this.handlers.set(id, h);
    this.worker!.postMessage({ type: 'prepare', id, cfg, custom, board, seed } satisfies WorkerIn);
    return id;
  }

  cancel(id: number) {
    if (!this.handlers.has(id)) return;
    this.handlers.delete(id);
    this.worker?.postMessage({ type: 'cancel', id } satisfies WorkerIn);
  }

  lexicon(cfg: GameConfig, custom: CustomWordList | null): Lexicon {
    return new Lexicon(this.dict!, cfg.words, custom);
  }

  loadDefs(): Promise<void> {
    if (this.defsPromise) return this.defsPromise;
    this.defsPromise = fetch(DEFS_URL).then((r) => r.json()).then((d) => { this.defs = d; this.emit(); }).catch(() => { this.defs = {}; });
    return this.defsPromise;
  }

  get defsLoaded() { return !!this.defs; }

  /** Meaning from WordNet. For "cats" we show the meaning of "cat". Never made up. */
  meaning(word: string): { pos: string; def: string; ex?: string; base?: string } | null {
    if (!this.defs) return null;
    const d = this.defs[word];
    if (d) return { pos: d[0], def: d[1], ex: d[2] };
    const rules: [string, string][] = [['ies', 'y'], ['es', ''], ['s', ''], ['ed', 'e'], ['ed', ''], ['ing', 'e'], ['ing', ''], ['er', ''], ['est', ''], ['ier', 'y'], ['iest', 'y']];
    for (const [suf, rep] of rules) {
      if (word.length > suf.length + 2 && word.endsWith(suf)) {
        let b = word.slice(0, -suf.length) + rep;
        let bd = this.defs[b];
        if (!bd && (suf === 'ing' || suf === 'ed') && b.length > 3 && b[b.length - 1] === b[b.length - 2]) { b = b.slice(0, -1); bd = this.defs[b]; }
        if (bd) return { pos: bd[0], def: bd[1], ex: bd[2], base: b };
      }
    }
    return null;
  }
}

export const engine = new EngineClient();

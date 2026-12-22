/**
 * Match controller. Owns the live match: phases, clocks, turns, the computer, hints and saving.
 * All rules come from GameConfig; all word checks go through game/engine.submitWord.
 */
import { create } from 'zustand';
import type { Board } from '../game/board';
import type { GameConfig } from '../game/config';
import type { CustomWordList, Lexicon } from '../game/dictionary';
import { newPlayerLive, submitWord, timeLimitMs, liveScore, type PlayerLive, type SubmitResult } from '../game/engine';
import { applySharedRule, decideMatch, type MatchDecision, type PlayerRound, type RoundRecord } from '../game/match';
import { initComputer, tickComputer, type ComputerState } from '../game/computer';
import { nextHint, type Hint } from '../game/hints';
import type { BoardStats } from '../game/generator';
import { randomSeed, hashString } from '../game/rng';
import { engine } from '../services/engine';
import { load, save, remove, isObj } from '../services/storage';
import { sound } from '../services/audio';

export type Phase = 'loading' | 'ready' | 'countdown' | 'playing' | 'handoff' | 'roundOver' | 'matchOver';
export type PauseReason = 'rules' | 'pause' | 'away' | 'resume' | null;
export interface Seat { name: string; color: string; icon: string; kind: 'human' | 'computer' }
export interface TurnBattle { active: 0 | 1; turnMs: number; passes: number; used: string[]; last?: { seat: 0 | 1; word: string } }

export interface Snapshot {
  v: 1;
  id: string;
  cfg: GameConfig;
  seats: [Seat, Seat];
  customList: CustomWordList | null;
  fixedBoard: Board | null; // custom board / same board replay
  rounds: RoundRecord[];
  roundIndex: number;
  board: Board | null;
  boardStats: BoardStats | null;
  seed: string;
  order: [0 | 1, 0 | 1];
  turn: 0 | 1;
  phase: Phase;
  countdownMs: number;
  live: [PlayerLive, PlayerLive];
  computer: ComputerState | null;
  tb: TurnBattle | null;
  replay: boolean;
  decision: MatchDecision | null;
  pausesUsed: number;
  savedAt: number;
  recorded: boolean;
}

interface GameStore extends Snapshot {
  active: boolean;
  paused: PauseReason;
  words: Map<string, number[][]>;
  solveComplete: boolean;
  solveFound: number;
  solveMs: number;
  prepId: number;
  lexicon: Lexicon | null;
  hint: { seat: 0 | 1; hint: Hint } | null;
  start: (cfg: GameConfig, seats: [Seat, Seat], opts?: { board?: Board | null; customList?: CustomWordList | null; replay?: boolean }) => void;
  tick: (dt: number) => void;
  submit: (seat: 0 | 1, word: string, path: number[]) => SubmitResult | null;
  passTurn: (timeout?: boolean) => void;
  useHint: (seat: 0 | 1) => { hint?: Hint; message?: string };
  pause: (reason: Exclude<PauseReason, null>) => boolean;
  resume: () => void;
  ready: () => void;
  endTurn: () => void;
  nextRound: () => void;
  quit: () => void;
  resumeSaved: (snap?: Snapshot) => boolean;
  activeSeat: () => 0 | 1;
  timeLeft: (seat: 0 | 1) => number;
  isTurnBattle: () => boolean;
}

const emptyLive = (): [PlayerLive, PlayerLive] => [newPlayerLive(), newPlayerLive()];
const blank: Snapshot = {
  v: 1, id: '', cfg: null as unknown as GameConfig, seats: null as unknown as [Seat, Seat], customList: null, fixedBoard: null,
  rounds: [], roundIndex: 0, board: null, boardStats: null, seed: '', order: [0, 1], turn: 0, phase: 'loading', countdownMs: 0,
  live: emptyLive(), computer: null, tb: null, replay: false, decision: null, pausesUsed: 0, savedAt: 0, recorded: false,
};

const SNAP_KEYS = Object.keys(blank) as (keyof Snapshot)[];
export function snapshotOf(s: Snapshot): Snapshot {
  const o = {} as Record<string, unknown>;
  for (const k of SNAP_KEYS) o[k] = (s as unknown as Record<string, unknown>)[k];
  return JSON.parse(JSON.stringify({ ...o, savedAt: Date.now() })) as Snapshot;
}
export const isSnapshot = (d: unknown): d is Snapshot =>
  isObj(d) && d.v === 1 && isObj(d.cfg) && Array.isArray(d.seats) && Array.isArray(d.live) && Array.isArray(d.rounds) && typeof d.phase === 'string';

export const loadCurrent = () => load<Snapshot | null>('current', null, (d): d is Snapshot | null => d === null || isSnapshot(d));
export const loadSaves = () => load<Snapshot[]>('saves', [], (d): d is Snapshot[] => Array.isArray(d) && d.every(isSnapshot));
export const writeSaves = (s: Snapshot[]) => save('saves', s.slice(0, 6));

let lastSave = 0;
let onMatchEnd: ((s: Snapshot) => void) | null = null;
export const setMatchEndHandler = (fn: (s: Snapshot) => void) => { onMatchEnd = fn; };

const COUNTDOWN_MS = 3800;

export const useGame = create<GameStore>((set, get) => {
  const persist = (force = false) => {
    const s = get();
    if (!s.active) return;
    const now = performance.now();
    if (!force && now - lastSave < 1000) return;
    lastSave = now;
    save('current', snapshotOf(s));
  };

  const isTB = () => get().cfg.mode === 'friend' && get().cfg.friend.style === 'turnBattle';
  const activeSeat = (): 0 | 1 => {
    const s = get();
    if (s.cfg.mode !== 'friend') return 0;
    if (isTB()) return s.tb?.active ?? 0;
    return s.order[s.turn];
  };

  const roundSeed = (s: Snapshot) => {
    if (s.cfg.board.seed) return s.roundIndex === 0 ? s.cfg.board.seed : `${s.cfg.board.seed}-${s.roundIndex + 1}`;
    return randomSeed();
  };

  const prepareBoard = () => {
    const s = get();
    if (s.prepId) engine.cancel(s.prepId);
    const seed = s.fixedBoard ? (s.fixedBoard.seed ?? 'custom') : roundSeed(s);
    set({ phase: 'loading', board: null, words: new Map(), solveComplete: false, solveFound: 0, seed });
    const id = engine.prepare(s.cfg, s.customList, s.fixedBoard, seed, {
      onBoard: (board, stats) => {
        if (get().prepId !== id) return;
        const cfg = get().cfg;
        const comp = cfg.mode === 'computer' ? initComputer(seed + '|' + get().roundIndex, cfg) : null;
        const friendNeedsReady = cfg.mode === 'friend' && !isTB();
        set({
          board, boardStats: stats, computer: comp,
          phase: friendNeedsReady ? 'handoff' : cfg.time.countdown ? 'countdown' : 'playing',
          countdownMs: COUNTDOWN_MS,
          tb: isTB() ? { active: get().order[0], turnMs: 0, passes: 0, used: [] } : null,
        });
        persist(true);
      },
      onProgress: (found, _d, _t, words) => { if (get().prepId === id) set({ solveFound: found, ...(words ? { words } : {}) }); },
      onSolved: (words, complete, _st, ms) => { if (get().prepId === id) set({ words, solveComplete: complete, solveFound: words.size, solveMs: ms }); },
      onError: () => { if (get().prepId === id) set({ phase: 'loading' }); },
    });
    set({ prepId: id });
  };

  const toPR = (l: PlayerLive): PlayerRound => ({ words: l.found, penalty: l.penalty, hintsUsed: l.hintsUsed, bestCombo: l.combo.best, playMs: l.playMs });

  const finishRound = () => {
    const s = get();
    if (s.phase === 'roundOver' || s.phase === 'matchOver') return;
    sound.timeUp();
    let rec: RoundRecord = { index: s.roundIndex, boardCode: s.board?.code ?? '', firstPlayer: s.order[0], players: [toPR(s.live[0]), toPR(s.live[1])], practice: s.replay, board: s.board ?? undefined };
    rec = applySharedRule(rec, s.cfg, isTB());
    const rounds = [...s.rounds, rec];
    let decision: MatchDecision;
    if (s.cfg.mode === 'practice') decision = { done: true, winner: null, roundWins: [0, 0], totals: [rec.players[0].final ?? 0, 0], reason: '' };
    else decision = decideMatch(rounds, s.cfg);
    set({ rounds, decision, phase: decision.done ? 'matchOver' : 'roundOver', paused: null });
    if (decision.done) {
      const snap = snapshotOf(get());
      if (!get().recorded) { set({ recorded: true }); onMatchEnd?.(snap); }
      remove('current');
      set({ active: true });
    } else persist(true);
  };

  const endSeatTurn = (seat: 0 | 1) => {
    const s = get();
    const live = [...s.live] as [PlayerLive, PlayerLive];
    live[seat] = { ...live[seat], done: true };
    set({ live });
    if (s.cfg.mode === 'computer') {
      if (live[0].done && live[1].done) finishRound();
      return;
    }
    if (s.cfg.mode === 'friend' && !isTB() && s.turn === 0) {
      sound.timeUp();
      set({ phase: 'handoff', turn: 1 });
      persist(true);
      return;
    }
    finishRound();
  };

  const switchTurn = (passed: boolean) => {
    const s = get();
    if (!s.tb) return;
    const passes = passed ? s.tb.passes + 1 : 0;
    if (passes >= 2) { set({ tb: { ...s.tb, passes } }); finishRound(); return; }
    // no unused words left?
    if (s.solveComplete) {
      const left = [...s.words.keys()].some((w) => !s.tb!.used.includes(w));
      if (!left) { finishRound(); return; }
    }
    set({ tb: { ...s.tb, active: s.tb.active === 0 ? 1 : 0, turnMs: 0, passes } });
  };

  return {
    ...blank,
    active: false,
    paused: null,
    words: new Map(),
    solveComplete: false,
    solveFound: 0,
    solveMs: 0,
    prepId: 0,
    lexicon: null,
    hint: null,

    activeSeat,
    isTurnBattle: () => !!get().cfg && isTB(),

    timeLeft: (seat) => {
      const s = get();
      if (isTB()) return s.cfg.time.turnSec * 1000 - (s.tb?.turnMs ?? 0);
      return timeLimitMs(s.cfg, s.live[seat]) - s.live[seat].playMs;
    },

    start: (cfg, seats, opts = {}) => {
      const cur = get();
      if (cur.active && cur.phase !== 'matchOver') {
        // keep the unfinished game in Saved Games
        writeSaves([snapshotOf(cur), ...loadSaves()]);
      }
      if (cur.prepId) engine.cancel(cur.prepId);
      const first: 0 | 1 = cfg.friend.firstPlayer === 'random' ? (hashString(String(Date.now())) % 2 as 0 | 1) : cfg.friend.firstPlayer;
      set({
        ...blank, cfg, seats, customList: opts.customList ?? null, fixedBoard: opts.board ?? null, replay: !!opts.replay,
        id: randomSeed(), order: first === 0 ? [0, 1] : [1, 0], live: emptyLive(), active: true, paused: null, hint: null,
        lexicon: engine.lexicon(cfg, opts.customList ?? null),
      });
      prepareBoard();
    },

    tick: (dtRaw) => {
      const s = get();
      if (!s.active || s.paused || !s.board) return;
      const dt = Math.min(1500, Math.max(0, dtRaw)); // big gaps (sleep, frozen tab) are not counted
      if (s.phase === 'countdown') {
        const prev = s.countdownMs;
        const next = prev - dt;
        const step = (ms: number) => Math.ceil((ms - 800) / 1000);
        if (step(next) !== step(prev) && next > 0) sound.countdown(next <= 800);
        if (next <= 0) set({ phase: 'playing', countdownMs: 0 });
        else set({ countdownMs: next });
        return;
      }
      if (s.phase !== 'playing') return;
      const live = [...s.live] as [PlayerLive, PlayerLive];
      if (s.cfg.mode === 'computer') {
        for (const seat of [0, 1] as const) if (!live[seat].done) live[seat] = { ...live[seat], playMs: live[seat].playMs + dt };
        set({ live });
        // the computer
        if (s.computer && !live[1].done && s.lexicon) {
          const r = tickComputer(s.computer, live[1].playMs, s.words, s.board, s.cfg, (w) => s.lexicon!.level(w), live[1].tileUses);
          let l1 = live[1];
          for (const p of r.submit) {
            const res = submitWord(l1, p.word, p.path, {
              board: s.board, cfg: s.cfg, has: (w) => s.lexicon!.has(w), isBonusWord: (w) => s.cfg.words.customUse === 'bonus' && s.lexicon!.isCustom(w),
              t: l1.playMs, timeLeftMs: timeLimitMs(s.cfg, l1) - l1.playMs,
            });
            l1 = res.live; // the computer can only submit legal words, but we check anyway
          }
          const live2 = [...get().live] as [PlayerLive, PlayerLive];
          live2[1] = l1;
          set({ computer: r.state, live: live2 });
        }
        const g = get();
        for (const seat of [0, 1] as const) {
          if (!g.live[seat].done && g.timeLeft(seat) <= 0) endSeatTurn(seat);
        }
      } else if (isTB()) {
        const tb = s.tb!;
        const seat = tb.active;
        live[seat] = { ...live[seat], playMs: live[seat].playMs + dt };
        set({ live, tb: { ...tb, turnMs: tb.turnMs + dt } });
        if (get().timeLeft(seat) <= 0) get().passTurn(true);
      } else {
        const seat = activeSeat();
        live[seat] = { ...live[seat], playMs: live[seat].playMs + dt };
        set({ live });
        if (get().timeLeft(seat) <= 0) endSeatTurn(seat);
      }
      persist();
    },

    submit: (seat, word, path) => {
      const s = get();
      if (!s.active || s.phase !== 'playing' || s.paused || !s.board || !s.lexicon) return null;
      if (s.seats[seat].kind !== 'human' || (s.cfg.mode === 'friend' && seat !== activeSeat())) return null;
      const lex = s.lexicon;
      const res = submitWord(s.live[seat], word, path, {
        board: s.board, cfg: s.cfg, has: (w) => lex.has(w), isBonusWord: (w) => s.cfg.words.customUse === 'bonus' && lex.isCustom(w),
        t: s.live[seat].playMs, timeLeftMs: get().timeLeft(seat),
        taken: s.tb ? new Set(s.tb.used) : undefined,
      });
      const live = [...s.live] as [PlayerLive, PlayerLive];
      live[seat] = res.live;
      set({ live, hint: res.kind === 'ok' && s.hint?.hint.word === res.word ? null : s.hint });
      if (res.kind === 'ok' && s.tb) {
        set({ tb: { ...s.tb, used: [...s.tb.used, res.word], last: { seat, word: res.word } } });
        switchTurn(false);
      }
      persist(true);
      return res;
    },

    passTurn: (timeout) => {
      if (!get().tb || get().phase !== 'playing') return;
      if (timeout) sound.timeUp();
      switchTurn(true);
      persist(true);
    },

    useHint: (seat) => {
      const s = get();
      const h = s.cfg.hints;
      const l = s.live[seat];
      if (h.perRound === 0) return { message: 'Hints are off in this game.' };
      if (h.perRound > 0 && l.hintsUsed >= h.perRound) return { message: 'No hints left.' };
      if (l.playMs - l.hint.lastAt < h.cooldownSec * 1000) return { message: `Wait ${Math.ceil((h.cooldownSec * 1000 - (l.playMs - l.hint.lastAt)) / 1000)} seconds for the next hint.` };
      const found = new Set([...l.found.map((f) => f.word), ...(s.tb?.used ?? [])]);
      if (!s.words.size) return { message: 'Getting your board ready...' };
      const r = nextHint(l.hint, s.words, found, (w) => s.lexicon!.level(w), (w) => engine.meaning(w)?.def ?? null, h.allowFull, hashString(s.seed + l.hintsUsed));
      if (!r.hint) {
        if (r.message === 'You found all the words!' && !s.solveComplete) return { message: 'Finding words...' };
        return { message: r.message };
      }
      const live = [...s.live] as [PlayerLive, PlayerLive];
      live[seat] = {
        ...l, hint: { ...r.state, lastAt: l.playMs }, hintsUsed: l.hintsUsed + 1,
        penalty: l.penalty + s.cfg.score.hintPenalty, playMs: l.playMs + h.timeCost * 1000,
      };
      set({ live, hint: { seat, hint: r.hint } });
      persist(true);
      return { hint: r.hint };
    },

    pause: (reason) => {
      const s = get();
      if (!s.active || s.phase === 'matchOver') return false;
      if (s.paused) return true;
      if (reason === 'rules' && !s.cfg.time.pauseForRules) return false;
      if (reason === 'pause' && s.cfg.time.pauseLimit > 0 && s.pausesUsed >= s.cfg.time.pauseLimit) return false;
      set({ paused: reason, pausesUsed: s.pausesUsed + (reason === 'pause' ? 1 : 0) });
      persist(true);
      return true;
    },

    resume: () => {
      const s = get();
      if (!s.paused) return;
      // after a long break, count down again before the clock runs
      const needCount = (s.paused === 'resume' || s.paused === 'away') && s.phase === 'playing';
      set({ paused: null, ...(needCount ? { phase: 'countdown' as Phase, countdownMs: COUNTDOWN_MS } : {}) });
    },

    ready: () => {
      const s = get();
      if (s.phase !== 'handoff') return;
      set({ phase: s.cfg.time.countdown ? 'countdown' : 'playing', countdownMs: COUNTDOWN_MS });
      persist(true);
    },

    endTurn: () => {
      const s = get();
      if (s.phase !== 'playing') return;
      if (s.cfg.mode === 'computer') { endSeatTurn(0); if (!get().live[1].done) endSeatTurn(1); return; }
      if (isTB()) { finishRound(); return; }
      endSeatTurn(activeSeat());
    },

    nextRound: () => {
      const s = get();
      if (s.phase !== 'roundOver') return;
      const order: [0 | 1, 0 | 1] = s.cfg.mode === 'friend' ? [s.order[1], s.order[0]] : s.order; // take turns going first
      set({ roundIndex: s.roundIndex + 1, order, turn: 0, live: emptyLive(), hint: null, decision: null });
      prepareBoard();
    },

    quit: () => {
      const s = get();
      if (s.prepId) engine.cancel(s.prepId);
      if (s.active && s.phase !== 'matchOver') save('current', snapshotOf(s));
      set({ active: false, paused: null });
    },

    resumeSaved: (snap) => {
      const data = snap ?? loadCurrent();
      if (!data || !isSnapshot(data)) return false;
      try {
        set({
          ...data, active: true, paused: data.phase === 'playing' || data.phase === 'countdown' ? 'resume' : null,
          words: new Map(), solveComplete: false, solveFound: 0, hint: null,
          lexicon: engine.lexicon(data.cfg, data.customList),
          phase: data.phase === 'countdown' ? 'playing' : data.phase === 'loading' ? 'loading' : data.phase,
        });
        if (!data.board || data.phase === 'loading') { prepareBoard(); return true; }
        // re-solve the same board (never a new board) to get the word list back
        const id = engine.prepare(data.cfg, data.customList, data.board, data.seed, {
          onProgress: (found, _d, _t, words) => { if (get().prepId === id) set({ solveFound: found, ...(words ? { words } : {}) }); },
          onSolved: (words, complete) => { if (get().prepId === id) set({ words, solveComplete: complete, solveFound: words.size }); },
        });
        set({ prepId: id });
        save('current', snapshotOf(get()));
        return true;
      } catch {
        return false;
      }
    },
  };
});

export { liveScore };

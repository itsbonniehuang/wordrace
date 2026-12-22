/**
 * Round engine: one player's state inside a round and the single submit function
 * used by people AND the computer (same dictionary check, path check and scoring).
 */
import { validatePath, wordFitsPath, type Board } from './board';
import type { GameConfig } from './config';
import type { FoundWord } from './match';
import { comboAfterMiss, nextCombo, scoreWord, type ComboState, type ScoreBreakdown, type TileUses } from './scoring';
import { emptyHint, type HintState } from './hints';

export interface PlayerLive {
  found: FoundWord[];
  tileUses: TileUses;
  combo: ComboState;
  penalty: number;
  bonusTimeMs: number;
  hint: HintState;
  hintsUsed: number;
  playMs: number; // play time used in this round
  done: boolean;
  fastest?: number; // fastest gap between two words (ms)
}

export const newPlayerLive = (): PlayerLive => ({
  found: [], tileUses: {}, combo: { count: 0, lastAt: -1e9, best: 0 }, penalty: 0, bonusTimeMs: 0,
  hint: emptyHint(), hintsUsed: 0, playMs: 0, done: false,
});

export type SubmitKind = 'ok' | 'short' | 'long' | 'notWord' | 'repeat' | 'taken' | 'badPath' | 'timeUp';

export interface SubmitResult { kind: SubmitKind; word: string; breakdown?: ScoreBreakdown; live: PlayerLive }

export const MESSAGES: Record<Exclude<SubmitKind, 'ok'>, string> = {
  short: 'Your word is too short.',
  long: 'Your word is too long.',
  notWord: 'Not in our word list.',
  repeat: 'Already found!',
  taken: 'This word was already played.',
  badPath: 'Use each square only once.',
  timeUp: "Time's up!",
};

export interface SubmitContext {
  board: Board;
  cfg: GameConfig;
  has: (w: string) => boolean;
  isBonusWord?: (w: string) => boolean;
  t: number; // play time in ms
  timeLeftMs: number; // <= 0 → locked
  taken?: Set<string>; // Turn Battle: words already used by anyone
}

export function submitWord(live: PlayerLive, word: string, path: number[], ctx: SubmitContext): SubmitResult {
  const { board, cfg } = ctx;
  word = word.toLowerCase();
  if (ctx.timeLeftMs <= 0) return { kind: 'timeUp', word, live };
  const rules = { diagonal: cfg.board.diagonal, wrap: cfg.board.wrap, reuse: cfg.board.reuse, maxUses: cfg.board.maxUses };
  if (validatePath(board, path, rules) || !wordFitsPath(board, path, word)) return { kind: 'badPath', word, live };
  const miss = (kind: SubmitKind, penalty: number, comboKind?: 'wrong' | 'repeat'): SubmitResult => ({
    kind, word,
    live: { ...live, penalty: live.penalty + penalty, combo: comboKind ? comboAfterMiss(live.combo, comboKind, cfg) : live.combo },
  });
  if (word.length < cfg.words.minLen) return miss('short', 0);
  if (cfg.words.maxLen && word.length > cfg.words.maxLen) return miss('long', 0);
  if (live.found.some((f) => f.word === word)) return miss('repeat', cfg.score.repeatPenalty, 'repeat');
  if (ctx.taken?.has(word)) return miss('taken', 0, 'repeat');
  if (!ctx.has(word)) return miss('notWord', cfg.score.wrongPenalty, 'wrong');
  const combo = nextCombo(live.combo, ctx.t, cfg);
  const breakdown = scoreWord(word, path, board, cfg, { tileUses: live.tileUses, comboCount: combo.count, isBonusWord: ctx.isBonusWord?.(word) });
  const tileUses = { ...live.tileUses };
  for (const c of breakdown.usedTiles) tileUses[c] = (tileUses[c] ?? 0) + 1;
  const last = live.found[live.found.length - 1];
  const gap = last ? ctx.t - last.t : undefined;
  const found: FoundWord = { word, path: [...path], points: breakdown.total, t: ctx.t, bonusTime: breakdown.extraTime || undefined };
  return {
    kind: 'ok', word, breakdown,
    live: {
      ...live, found: [...live.found, found], tileUses, combo,
      bonusTimeMs: live.bonusTimeMs + breakdown.extraTime * 1000,
      fastest: gap !== undefined ? Math.min(live.fastest ?? Infinity, gap) : live.fastest,
    },
  };
}

export const liveScore = (p: PlayerLive) => p.found.reduce((a, w) => a + w.points, 0) - p.penalty;

export function timeLimitMs(cfg: GameConfig, live: PlayerLive): number {
  if (!cfg.time.roundSec) return Infinity;
  return cfg.time.roundSec * 1000 + live.bonusTimeMs;
}

/** Match rules: shared-word scoring, round winners, match winner and tie breaks. Pure functions. */
import type { GameConfig } from './config';
import type { Board } from './board';

export interface FoundWord {
  word: string;
  path: number[];
  points: number; // points given when found (before shared-word rules)
  t: number; // ms of play time
  bonusTime?: number;
  hinted?: boolean;
}

export interface PlayerRound {
  words: FoundWord[];
  penalty: number; // wrong / repeat / hint penalties
  hintsUsed: number;
  bestCombo: number;
  playMs: number;
  final?: number; // score after shared rules
  sharedRemoved?: string[];
  uniqueBonus?: number;
}

export interface RoundRecord {
  index: number;
  boardCode: string;
  players: [PlayerRound, PlayerRound];
  firstPlayer: 0 | 1;
  practice?: boolean; // replay after looking at answers
  board?: Board;
}

export const rawScore = (p: PlayerRound) => p.words.reduce((a, w) => a + w.points, 0) - p.penalty;

/** Apply "All Words Count", "Unique Words Only" or "Extra Points for Unique Words". */
export function applySharedRule(round: RoundRecord, cfg: GameConfig, turnBattle = false): RoundRecord {
  const [a, b] = round.players;
  const setA = new Set(a.words.map((w) => w.word));
  const setB = new Set(b.words.map((w) => w.word));
  const apply = (p: PlayerRound, other: Set<string>): PlayerRound => {
    let final = rawScore(p);
    const removed: string[] = [];
    let bonus = 0;
    if (!turnBattle && cfg.score.shared === 'unique') {
      for (const w of p.words) if (other.has(w.word)) { final -= w.points; removed.push(w.word); }
    }
    if (!turnBattle && cfg.score.shared === 'uniqueBonus') {
      for (const w of p.words) if (!other.has(w.word)) bonus += cfg.score.uniqueBonus;
      final += bonus;
    }
    return { ...p, final, sharedRemoved: removed, uniqueBonus: bonus };
  };
  return { ...round, players: [apply(a, setB), apply(b, setA)] };
}

export function sharedBreakdown(a: string[], b: string[]) {
  const sa = new Set(a), sb = new Set(b);
  return {
    both: a.filter((w) => sb.has(w)),
    onlyA: a.filter((w) => !sb.has(w)),
    onlyB: b.filter((w) => !sa.has(w)),
  };
}

export const roundScore = (p: PlayerRound) => p.final ?? rawScore(p);
const longest = (p: PlayerRound) => p.words.reduce((m, w) => Math.max(m, w.word.length), 0);
const bestWord = (p: PlayerRound) => p.words.reduce((m, w) => Math.max(m, w.points), 0);

function metric(rounds: RoundRecord[], who: 0 | 1, m: 'score' | 'words' | 'length' | 'best'): number {
  let v = 0;
  for (const r of rounds) {
    const p = r.players[who];
    if (m === 'score') v += roundScore(p);
    else if (m === 'words') v += p.words.length;
    else if (m === 'length') v = Math.max(v, longest(p));
    else v = Math.max(v, bestWord(p));
  }
  return v;
}

/** Winner of one round by score: 0, 1 or null for a tie. */
export function roundWinner(r: RoundRecord): 0 | 1 | null {
  const a = roundScore(r.players[0]), b = roundScore(r.players[1]);
  return a === b ? null : a > b ? 0 : 1;
}

export interface MatchDecision {
  done: boolean;
  winner: 0 | 1 | null; // null = tie (only when done)
  roundWins: [number, number];
  totals: [number, number];
  reason: string;
  extraRound?: boolean;
}

/** Decide the match after a *complete* round (both players played it). */
export function decideMatch(rounds: RoundRecord[], cfg: GameConfig): MatchDecision {
  const roundWins: [number, number] = [0, 0];
  for (const r of rounds) { const w = roundWinner(r); if (w !== null) roundWins[w]++; }
  const totals: [number, number] = [metric(rounds, 0, 'score'), metric(rounds, 1, 'score')];
  const played = rounds.length;
  const rule = cfg.match.rule;
  const maxRounds = cfg.time.rounds;
  const cmp = (a: number, b: number): 0 | 1 | null => (a === b ? null : a > b ? 0 : 1);
  let done = false;
  let winner: 0 | 1 | null = null;
  let reason = '';
  switch (rule) {
    case 'single':
      done = played >= 1; winner = cmp(totals[0], totals[1]); reason = 'More points'; break;
    case 'bo3':
    case 'bo5': {
      const need = rule === 'bo3' ? 2 : 3;
      if (roundWins[0] >= need || roundWins[1] >= need) { done = true; winner = roundWins[0] >= need ? 0 : 1; }
      else if (played >= (rule === 'bo3' ? 3 : 5)) { done = true; winner = cmp(roundWins[0], roundWins[1]); }
      reason = 'More rounds won'; break;
    }
    case 'total':
      done = played >= maxRounds; winner = cmp(totals[0], totals[1]); reason = 'More points in all rounds'; break;
    case 'mostWords':
      done = played >= maxRounds; winner = cmp(metric(rounds, 0, 'words'), metric(rounds, 1, 'words')); reason = 'More words'; break;
    case 'longest':
      done = played >= maxRounds; winner = cmp(metric(rounds, 0, 'length'), metric(rounds, 1, 'length')); reason = 'Longest word'; break;
    case 'firstTo':
    case 'goal': {
      const m = rule === 'firstTo' ? 'score' : cfg.match.metric;
      const a = metric(rounds, 0, m), b = metric(rounds, 1, m);
      const target = cfg.match.target;
      // Both players always finish the same number of rounds before we check.
      if (a >= target || b >= target) { done = true; winner = cmp(a, b); }
      else if (played >= Math.max(maxRounds, rule === 'firstTo' ? 10 : maxRounds)) { done = true; winner = cmp(a, b); }
      reason = m === 'score' ? `First to ${target} points` : m === 'words' ? `First to ${target} words` : `First to a ${target}-letter word`;
      break;
    }
  }
  if (done && winner === null && cfg.match.tieBreak !== 'none') {
    const tb = cfg.match.tieBreak;
    if (tb === 'extraRound') {
      // at most 3 extra rounds, then the tie stays
      if (played >= maxRounds + 3) return { done, winner, roundWins, totals, reason: 'Still a tie after extra rounds' };
      return { done: false, winner: null, roundWins, totals, reason: 'Extra round!', extraRound: true };
    }
    const m = tb === 'moreWords' ? 'words' : tb === 'longest' ? 'length' : 'best';
    winner = cmp(metric(rounds, 0, m), metric(rounds, 1, m));
    if (winner !== null) reason = tb === 'moreWords' ? 'Tie break: more words' : tb === 'longest' ? 'Tie break: longest word' : 'Tie break: best word';
  }
  return { done, winner, roundWins, totals, reason };
}

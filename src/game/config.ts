/**
 * GameConfig — the single source of truth for every rule in a match.
 * Screens never hard-code rules; they read them from here.
 */
export type ScoringMode = 'classic' | 'race' | 'letter' | 'one' | 'custom';
export type BoardType = 'balanced' | 'easy' | 'long' | 'rich' | 'challenge' | 'random' | 'custom';
export type WordListMode = 'all' | 'everyday' | 'easy' | 'school' | 'advanced' | 'custom';
export type CustomListUse = 'add' | 'only' | 'bonus' | 'practice';
export type SharedRule = 'all' | 'unique' | 'uniqueBonus';
export type MatchRule = 'single' | 'bo3' | 'bo5' | 'total' | 'firstTo' | 'mostWords' | 'longest' | 'goal';
export type GoalMetric = 'score' | 'words' | 'length';
export type TieBreak = 'none' | 'moreWords' | 'longest' | 'bestWord' | 'extraRound';
export type FriendStyle = 'sameBoard' | 'turnBattle' | 'quickDuel';
export type Difficulty = 'easy' | 'normal' | 'hard' | 'expert' | 'master' | 'custom';
export type GameMode = 'friend' | 'computer' | 'practice';
export type RareLetters = 'none' | 'fewer' | 'normal' | 'more';
export type BoardQuality = 'fast' | 'normal' | 'best';

export interface ComboTier { min: number; mult: number }

export interface GameConfig {
  version: 1;
  preset: string;
  mode: GameMode;
  board: {
    width: number;
    height: number;
    type: BoardType;
    vowelRate: number; // 0.25..0.55
    rareLetters: RareLetters;
    moreCommon: boolean;
    moreLong: boolean;
    minPossibleWords: number; // 0 = auto target
    quality: BoardQuality;
    seed: string; // '' = new random seed each game
    diagonal: boolean;
    backtrack: boolean; // move back to the last square to undo it
    wrap: boolean;
    reuse: boolean;
    maxUses: number; // 1..3 when reuse is on
    quTiles: boolean;
    customBoardId: string | null; // play a saved board
  };
  words: {
    list: WordListMode;
    minLen: number; // 2..8
    maxLen: number; // 0 = no limit
    american: boolean;
    british: boolean;
    plurals: boolean;
    verbForms: boolean;
    rare: boolean; // SCOWL level 80
    familyFriendly: boolean;
    customListId: string | null;
    customUse: CustomListUse;
  };
  time: {
    roundSec: number; // 0 = no limit
    turnSec: number; // Turn Battle
    rounds: number;
    pauseForRules: boolean;
    pauseLimit: number; // 0 = unlimited
    countdown: boolean;
  };
  score: {
    mode: ScoringMode;
    wordPoints: number[]; // index = word length; last value used for longer words
    letterPoints: Record<string, number>;
    customUseLetters: boolean;
    longBonusLen: number; // 0 = off
    longBonus: number;
    shared: SharedRule;
    uniqueBonus: number;
    combo: { on: boolean; timeSec: number; tiers: ComboTier[]; max: number; resetWrong: boolean; resetRepeat: boolean };
    wrongPenalty: number;
    repeatPenalty: number;
    hintPenalty: number;
    targetBonus: number; // custom list "Bonus Words"
  };
  tiles: {
    on: boolean;
    dl: number; tl: number; dw: number; tw: number;
    gold: number; time: number; wild: number; locked: number;
    goldPoints: number;
    timeSec: number;
    useLimit: number; // per player per round, 0 = unlimited
  };
  match: { rule: MatchRule; target: number; metric: GoalMetric; tieBreak: TieBreak };
  hints: { perRound: number; cooldownSec: number; timeCost: number; allowFull: boolean }; // perRound -1 = unlimited
  computer: {
    difficulty: Difficulty;
    name: string;
    icon: string;
    wpm: number;
    minLen: number;
    prefLen: number;
    maxLen: number;
    commonPref: number; // 0..1
    longPref: number; // 0..1
    bonusStrategy: boolean;
    thinking: 'slow' | 'normal' | 'fast';
    strategy: 'balanced' | 'score' | 'count';
    showScore: boolean;
    showWords: boolean;
  };
  friend: { style: FriendStyle; firstPlayer: 0 | 1 | 'random'; hideOpponentScore: boolean; hideOpponentWords: boolean };
  controls: { autoSubmit: boolean; typeWord: boolean; liveCheck: boolean; clearOnWrong: boolean; preview: boolean };
}

export const CLASSIC_POINTS = [0, 0, 1, 1, 1, 2, 3, 5, 11];
export const LETTER_POINTS: Record<string, number> = {
  a: 1, e: 1, i: 1, o: 1, u: 1, l: 1, n: 1, s: 1, t: 1, r: 1,
  d: 2, g: 2, b: 3, c: 3, m: 3, p: 3, f: 4, h: 4, v: 4, w: 4, y: 4, k: 5, j: 8, x: 8, q: 10, z: 10,
};

export const DEFAULT_COMBO_TIERS: ComboTier[] = [
  { min: 1, mult: 1 }, { min: 3, mult: 1.2 }, { min: 5, mult: 1.5 }, { min: 8, mult: 2 },
];

export function defaultConfig(): GameConfig {
  return {
    version: 1,
    preset: 'classic',
    mode: 'computer',
    board: {
      width: 6, height: 6, type: 'balanced', vowelRate: 0.4, rareLetters: 'normal', moreCommon: false, moreLong: false,
      minPossibleWords: 0, quality: 'normal', seed: '', diagonal: true, backtrack: true, wrap: false, reuse: false, maxUses: 2,
      quTiles: true, customBoardId: null,
    },
    words: {
      list: 'all', minLen: 3, maxLen: 0, american: true, british: true, plurals: true, verbForms: true, rare: true,
      familyFriendly: true, customListId: null, customUse: 'bonus',
    },
    time: { roundSec: 180, turnSec: 15, rounds: 1, pauseForRules: true, pauseLimit: 0, countdown: true },
    score: {
      mode: 'classic', wordPoints: [0, 0, 1, 1, 1, 2, 3, 5, 11], letterPoints: { ...LETTER_POINTS }, customUseLetters: false,
      longBonusLen: 0, longBonus: 5, shared: 'all', uniqueBonus: 3,
      combo: { on: false, timeSec: 5, tiers: DEFAULT_COMBO_TIERS.map((t) => ({ ...t })), max: 20, resetWrong: true, resetRepeat: false },
      wrongPenalty: 0, repeatPenalty: 0, hintPenalty: 0, targetBonus: 3,
    },
    tiles: { on: false, dl: 2, tl: 1, dw: 1, tw: 0, gold: 1, time: 1, wild: 0, locked: 0, goldPoints: 5, timeSec: 3, useLimit: 1 },
    match: { rule: 'single', target: 50, metric: 'score', tieBreak: 'none' },
    hints: { perRound: 0, cooldownSec: 5, timeCost: 0, allowFull: true },
    computer: {
      difficulty: 'normal', name: 'Sunny', icon: '🌞', wpm: 12, minLen: 3, prefLen: 5, maxLen: 8, commonPref: 0.6, longPref: 0.4,
      bonusStrategy: false, thinking: 'normal', strategy: 'balanced', showScore: true, showWords: false,
    },
    friend: { style: 'sameBoard', firstPlayer: 0, hideOpponentScore: true, hideOpponentWords: true },
    controls: { autoSubmit: true, typeWord: false, liveCheck: false, clearOnWrong: true, preview: true },
  };
}

export interface Preset { id: string; name: string; desc: string; apply: (c: GameConfig) => void }

export const PRESETS: Preset[] = [
  { id: 'classic', name: 'Classic Race', desc: '6 × 6 board, 3 minutes, classic points.', apply: () => {} },
  {
    id: 'speed', name: 'Speed Race', desc: '5 × 5 board, 60 seconds, race points.',
    apply: (c) => { c.board.width = c.board.height = 5; c.time.roundSec = 60; c.score.mode = 'race'; },
  },
  {
    id: 'big', name: 'Big Board', desc: '10 × 10 board, 5 minutes, lots of words.',
    apply: (c) => { c.board.width = c.board.height = 10; c.time.roundSec = 300; c.board.type = 'rich'; },
  },
  {
    id: 'long', name: 'Long Word Challenge', desc: '8 × 8 board, 5+ letters only, race points.',
    apply: (c) => { c.board.width = c.board.height = 8; c.words.minLen = 5; c.board.type = 'long'; c.score.mode = 'race'; },
  },
  {
    id: 'arcade', name: 'Arcade Race', desc: '2 minutes, special tiles, combos, extra time.',
    apply: (c) => {
      c.time.roundSec = 120; c.score.mode = 'letter'; c.tiles.on = true; c.score.combo.on = true;
      c.tiles.dl = 3; c.tiles.tl = 2; c.tiles.dw = 2; c.tiles.tw = 1; c.tiles.gold = 2; c.tiles.time = 2;
    },
  },
  {
    id: 'learning', name: 'Learning Race', desc: '5 minutes, easy board, hints, meanings.',
    apply: (c) => { c.time.roundSec = 300; c.board.type = 'easy'; c.hints.perRound = 5; },
  },
  { id: 'custom', name: 'Custom Game', desc: 'Choose all the rules yourself.', apply: () => {} },
];

export function configFromPreset(id: string, mode: GameMode): GameConfig {
  const c = defaultConfig();
  c.mode = mode;
  const p = PRESETS.find((x) => x.id === id) ?? PRESETS[0];
  p.apply(c);
  c.preset = p.id;
  if (mode === 'practice') { c.time.roundSec = 0; c.hints.perRound = -1; }
  return c;
}

export const COMPUTER_PROFILES: Record<Exclude<Difficulty, 'custom'>, {
  name: string; icon: string; tag: string; desc: string; wpm: [number, number]; maxLevel: number;
  minLen: number; prefLen: number; maxLen: number; commonPref: number; longPref: number; bonus: boolean;
  strategy: 'balanced' | 'score' | 'count'; thinking: 'slow' | 'normal' | 'fast'; temperature: number; pauseChance: number;
}> = {
  easy: { name: 'Buddy', icon: '🐢', tag: 'Easy', desc: 'Finds short and easy words.', wpm: [4, 8], maxLevel: 35, minLen: 3, prefLen: 3, maxLen: 5, commonPref: 0.95, longPref: 0.05, bonus: false, strategy: 'count', thinking: 'slow', temperature: 1.6, pauseChance: 0.18 },
  normal: { name: 'Sunny', icon: '🌞', tag: 'Normal', desc: 'Finds many everyday words.', wpm: [8, 15], maxLevel: 50, minLen: 3, prefLen: 4, maxLen: 7, commonPref: 0.75, longPref: 0.3, bonus: false, strategy: 'balanced', thinking: 'normal', temperature: 1.2, pauseChance: 0.08 },
  hard: { name: 'Hunter', icon: '🦊', tag: 'Hard', desc: 'Fast and good at finding long words.', wpm: [15, 25], maxLevel: 60, minLen: 3, prefLen: 6, maxLen: 10, commonPref: 0.45, longPref: 0.65, bonus: true, strategy: 'score', thinking: 'normal', temperature: 0.9, pauseChance: 0.04 },
  expert: { name: 'Ace', icon: '🦅', tag: 'Expert', desc: 'Finds lots of words very quickly.', wpm: [25, 40], maxLevel: 70, minLen: 3, prefLen: 6, maxLen: 14, commonPref: 0.25, longPref: 0.75, bonus: true, strategy: 'score', thinking: 'fast', temperature: 0.6, pauseChance: 0.02 },
  master: { name: 'Legend', icon: '🐉', tag: 'Master', desc: 'Our strongest computer player.', wpm: [40, 65], maxLevel: 80, minLen: 3, prefLen: 7, maxLen: 16, commonPref: 0.1, longPref: 0.9, bonus: true, strategy: 'score', thinking: 'fast', temperature: 0.35, pauseChance: 0 },
};

export function applyDifficulty(c: GameConfig, d: Difficulty) {
  c.computer.difficulty = d;
  if (d === 'custom') return;
  const p = COMPUTER_PROFILES[d];
  Object.assign(c.computer, {
    name: p.name, icon: p.icon, wpm: Math.round((p.wpm[0] + p.wpm[1]) / 2), minLen: p.minLen, prefLen: p.prefLen, maxLen: p.maxLen,
    commonPref: p.commonPref, longPref: p.longPref, bonusStrategy: p.bonus, thinking: p.thinking, strategy: p.strategy,
  });
}

const clamp = (v: number, a: number, b: number) => (Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : a);

/** Clamp every value to a safe range and fix rules that conflict. Returns warnings in simple English. */
export function validateConfig(input: GameConfig): { config: GameConfig; warnings: string[] } {
  const c: GameConfig = JSON.parse(JSON.stringify(input));
  const w: string[] = [];
  const b = c.board;
  b.width = Math.round(clamp(b.width, 3, 12));
  b.height = Math.round(clamp(b.height, 3, 12));
  b.vowelRate = clamp(b.vowelRate, 0.25, 0.55);
  b.maxUses = Math.round(clamp(b.maxUses, 1, 3));
  c.words.minLen = Math.round(clamp(c.words.minLen, 2, 8));
  c.words.maxLen = Math.round(clamp(c.words.maxLen, 0, 30));
  if (c.words.maxLen && c.words.maxLen < c.words.minLen) {
    c.words.maxLen = c.words.minLen;
    w.push('The longest word length was smaller than the shortest. We changed it.');
  }
  if (b.reuse && b.maxUses > 1 && (!c.words.maxLen || c.words.maxLen > 12)) {
    c.words.maxLen = 12;
    w.push('When you can use a square again, words can have at most 12 letters.');
  }
  if (!c.words.american && !c.words.british) {
    c.words.american = true;
    w.push('You need American or British spelling. We turned on American spelling.');
  }
  if (b.wrap && (b.width < 4 || b.height < 4)) {
    b.wrap = false;
    w.push('Wraparound needs a board of 4 × 4 or bigger.');
  }
  c.time.roundSec = Math.round(clamp(c.time.roundSec, 0, 3600));
  if (c.time.roundSec > 0 && c.time.roundSec < 10) c.time.roundSec = 10;
  c.time.turnSec = Math.round(clamp(c.time.turnSec, 5, 120));
  c.time.rounds = Math.round(clamp(c.time.rounds, 1, 10));
  const t = c.tiles;
  for (const k of ['dl', 'tl', 'dw', 'tw', 'gold', 'time', 'wild', 'locked'] as const) t[k] = Math.round(clamp(t[k], 0, 20));
  const cells = b.width * b.height;
  const special = t.on ? t.dl + t.tl + t.dw + t.tw + t.gold + t.time + t.wild + t.locked : 0;
  if (special > Math.floor(cells / 2)) {
    w.push('There are too many special tiles for this board. Some will not be used.');
  }
  if (t.on && (t.dl || t.tl) && !(c.score.mode === 'letter' || (c.score.mode === 'custom' && c.score.customUseLetters))) {
    w.push('Double Letter and Triple Letter tiles only work with Letter Points.');
  }
  if (c.mode === 'computer' && c.time.roundSec === 0) {
    w.push('There is no time limit. Press "End Round" when you want to stop.');
  }
  if (c.match.rule === 'single') c.time.rounds = 1;
  if (c.match.rule === 'bo3') c.time.rounds = 3;
  if (c.match.rule === 'bo5') c.time.rounds = 5;
  if (c.friend.style === 'quickDuel' && c.mode === 'friend') {
    // Quick Duel = several short same-board races, scores added up.
    if (c.match.rule === 'single') { c.match.rule = 'total'; c.time.rounds = Math.max(c.time.rounds, 3); }
  }
  c.computer.wpm = clamp(c.computer.wpm, 1, 80);
  c.computer.minLen = Math.round(clamp(c.computer.minLen, 2, 12));
  c.computer.maxLen = Math.round(clamp(c.computer.maxLen, c.computer.minLen, 20));
  c.computer.prefLen = Math.round(clamp(c.computer.prefLen, c.computer.minLen, c.computer.maxLen));
  c.score.combo.timeSec = clamp(c.score.combo.timeSec, 1, 30);
  c.hints.perRound = Math.round(clamp(c.hints.perRound, -1, 99));
  return { config: c, warnings: w };
}

export const TIME_CHOICES = [15, 30, 45, 60, 120, 180, 300, 600, 900, 0];
export function formatTimeChoice(s: number) {
  if (s === 0) return 'No Time Limit';
  if (s < 60) return `${s} Seconds`;
  const m = s / 60;
  return m === 1 ? '1 Minute' : `${m} Minutes`;
}

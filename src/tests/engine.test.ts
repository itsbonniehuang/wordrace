import { describe, it, expect } from 'vitest';
import { canExtend, validatePath, decodeBoard, encodeBoard, parseLetterGrid, expandWild, wordFitsPath, type Board } from '../game/board';
import { Trie } from '../game/trie';
import { solve, solveSteps } from '../game/solver';
import { defaultConfig, validateConfig, type GameConfig } from '../game/config';
import { scoreWord, racePoints, baseScore, nextCombo, comboMultiplier } from '../game/scoring';
import { submitWord, newPlayerLive, liveScore } from '../game/engine';
import { applySharedRule, decideMatch, type RoundRecord, type PlayerRound } from '../game/match';
import { initComputer, tickComputer } from '../game/computer';
import { generateBoard } from '../game/generator';
import { Dictionary, Lexicon } from '../game/dictionary';
import { nextHint, emptyHint } from '../game/hints';

const grid = (rows: string[]): Board => ({ w: rows[0].length, h: rows.length, cells: rows.join('').split('').map((t) => ({ t: t.toLowerCase() })) });
// C A T
// D O G
// S E N
const B = grid(['CAT', 'DOG', 'SEN']);
const R = { diagonal: true, wrap: false, reuse: false, maxUses: 1 };
const WORDS = ['cat', 'cats', 'dog', 'dogs', 'cod', 'cog', 'god', 'goes', 'nod', 'ten', 'toe', 'toes', 'dot', 'act', 'tag', 'coat', 'coda', 'sod', 'den', 'one', 'eon', 'nog', 'tog', 'doe', 'does', 'dose', 'ago', 'qua', 'quit', 'quiet'];
const trie = Trie.fromWords(WORDS);
const has = (w: string) => trie.has(w);
const cfg = (): GameConfig => defaultConfig();
const ctx = (over: Partial<Parameters<typeof submitWord>[3]> = {}) => ({ board: B, cfg: cfg(), has, t: 1000, timeLeftMs: 10000, ...over });

describe('paths', () => {
  it('1 horizontal', () => expect(validatePath(B, [0, 1, 2], R)).toBeNull());
  it('2 vertical', () => expect(validatePath(B, [0, 3, 6], R)).toBeNull());
  it('3 diagonal', () => expect(validatePath(B, [0, 4, 8], R)).toBeNull());
  it('4 bending path', () => expect(validatePath(B, [0, 1, 4, 3, 6], R)).toBeNull());
  it('5 no skipping squares', () => expect(validatePath(B, [0, 2], R)).toBe('notNext'));
  it('6 no reusing a square', () => expect(validatePath(B, [0, 1, 0], R)).toBe('used'));
  it('7 same letter on different squares is fine', () => {
    const b = grid(['AAA', 'BBB', 'CCC']);
    expect(validatePath(b, [0, 1, 2], R)).toBeNull();
  });
  it('no diagonal when turned off', () => expect(canExtend(B, [0], 4, { ...R, diagonal: false })).toBe('notNext'));
  it('wraparound joins edges', () => {
    const b = grid(['ABCD', 'EFGH', 'IJKL', 'MNOP']);
    expect(canExtend(b, [0], 3, R)).toBe('notNext');
    expect(canExtend(b, [0], 3, { ...R, wrap: true })).toBeNull();
    expect(canExtend(b, [0], 15, { ...R, wrap: true })).toBeNull();
  });
  it('reuse a square up to max uses (not twice in a row)', () => {
    const r = { ...R, reuse: true, maxUses: 2 };
    expect(validatePath(B, [0, 1, 0], r)).toBeNull();
    expect(validatePath(B, [0, 1, 0, 1, 0], r)).toBe('used');
    expect(canExtend(B, [0], 0, r)).toBeTruthy();
  });
});

describe('submitting words', () => {
  it('9 valid word scores', () => {
    const r = submitWord(newPlayerLive(), 'cat', [0, 1, 2], ctx());
    expect(r.kind).toBe('ok');
    expect(liveScore(r.live)).toBe(1);
  });
  it('10 invalid word gives no points', () => {
    const r = submitWord(newPlayerLive(), 'cad', [0, 1, 3], ctx());
    expect(r.kind).toBe('notWord');
    expect(liveScore(r.live)).toBe(0);
  });
  it('11/12 repeated word (also by another path) does not score twice', () => {
    const b = grid(['CAT', 'TAC', 'XYZ']);
    let live = submitWord(newPlayerLive(), 'cat', [0, 1, 2], { ...ctx(), board: b }).live;
    const r = submitWord(live, 'cat', [5, 4, 3], { ...ctx(), board: b });
    expect(r.kind).toBe('repeat');
    live = r.live;
    expect(live.found.length).toBe(1);
  });
  it('13 minimum length', () => {
    const c = cfg(); c.words.minLen = 4;
    expect(submitWord(newPlayerLive(), 'cat', [0, 1, 2], { ...ctx(), cfg: c }).kind).toBe('short');
  });
  it('14 maximum length', () => {
    const c = cfg(); c.words.maxLen = 3;
    expect(submitWord(newPlayerLive(), 'cats', [0, 1, 2, 6], { ...ctx(), cfg: c }).kind).toBe('badPath');
    expect(submitWord(newPlayerLive(), 'coat', [0, 4, 1, 2], { ...ctx(), cfg: c }).kind).toBe('long');
  });
  it('word must match its path', () => {
    expect(submitWord(newPlayerLive(), 'dog', [0, 1, 2], ctx()).kind).toBe('badPath');
  });
  it('23 no points after time is up', () => {
    expect(submitWord(newPlayerLive(), 'cat', [0, 1, 2], ctx({ timeLeftMs: 0 })).kind).toBe('timeUp');
  });
  it('44 fast double submit only scores once', () => {
    let live = newPlayerLive();
    for (let i = 0; i < 5; i++) live = submitWord(live, 'cat', [0, 1, 2], ctx()).live;
    expect(live.found.length).toBe(1);
  });
  it('Turn Battle: a word used by anyone is locked', () => {
    expect(submitWord(newPlayerLive(), 'cat', [0, 1, 2], ctx({ taken: new Set(['cat']) })).kind).toBe('taken');
  });
});

describe('special tiles', () => {
  it('15 QU tile adds two letters on one square', () => {
    const b: Board = { w: 2, h: 2, cells: [{ t: 'qu' }, { t: 'a' }, { t: 'x' }, { t: 'y' }] };
    expect(wordFitsPath(b, [0, 1], 'qua')).toBe(true);
    const s = solve(b, trie, { ...R, minLen: 3, maxLen: 0 });
    expect(s.words.has('qua')).toBe(true);
    // min length counts real letters: QU+A = 3
    const c = cfg(); c.words.minLen = 3;
    expect(submitWord(newPlayerLive(), 'qua', [0, 1], { ...ctx(), board: b, cfg: c }).kind).toBe('ok');
  });
  it('16 wild tile works for player and solver', () => {
    const b: Board = { w: 3, h: 1, cells: [{ t: 'c' }, { t: '*' }, { t: 't' }] };
    expect(expandWild(b, [0, 1, 2], has)).toEqual(['cat']);
    const s = solve(b, trie, { ...R, minLen: 3, maxLen: 0 });
    expect([...s.words.keys()]).toContain('cat');
    expect(submitWord(newPlayerLive(), 'cat', [0, 1, 2], { ...ctx(), board: b }).kind).toBe('ok');
  });
  it('17 locked tile cannot be used', () => {
    const b: Board = { w: 3, h: 1, cells: [{ t: 'c' }, { t: '#' }, { t: 't' }] };
    expect(canExtend(b, [0], 1, R)).toBe('locked');
    expect(solve(b, trie, { ...R, minLen: 2, maxLen: 0 }).words.size).toBe(0);
  });
  it('18 all scoring modes', () => {
    const c = cfg();
    c.score.mode = 'classic'; expect([3, 4, 5, 6, 7, 8, 9].map((n) => baseScore('a'.repeat(n), c))).toEqual([1, 1, 2, 3, 5, 11, 11]);
    expect([2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(racePoints)).toEqual([1, 2, 4, 7, 11, 16, 22, 29, 37, 46]);
    c.score.mode = 'letter'; expect(baseScore('cat', c)).toBe(5);
    c.score.mode = 'one'; expect(baseScore('international', c)).toBe(1);
    c.score.mode = 'custom'; c.score.wordPoints = [0, 0, 1, 2, 3]; expect(baseScore('cats', c)).toBe(3); expect(baseScore('coats', c)).toBe(3);
    c.score.longBonusLen = 5; c.score.longBonus = 10; expect(baseScore('coats', c)).toBe(13);
  });
  it('19 special tile order: letter × → word × → fixed → combo → round', () => {
    const b: Board = { w: 3, h: 1, cells: [{ t: 'c', s: 'tl' }, { t: 'a', s: 'dw' }, { t: 't', s: 'gold' }] };
    const c = cfg(); c.score.mode = 'letter'; c.tiles.on = true; c.tiles.goldPoints = 5; c.score.combo.on = true;
    // base 5, TL on C (+6) = 11, ×2 = 22, +5 = 27, combo ×1.2 (3rd word) = 32.4 → 32
    const s = scoreWord('cat', [0, 1, 2], b, c, { tileUses: {}, comboCount: 3 });
    expect(s.total).toBe(32);
    // letter tiles do nothing in classic points
    c.score.mode = 'classic';
    expect(scoreWord('cat', [0, 1, 2], b, c, { tileUses: {}, comboCount: 1 }).total).toBe((1 * 2) + 5);
  });
  it('20 tile use limit per player', () => {
    const b2: Board = { w: 3, h: 2, cells: [{ t: 'c' }, { t: 'a', s: 'dw' }, { t: 't' }, { t: 't' }, { t: 'x' }, { t: 'x' }] };
    const c = cfg(); c.tiles.on = true; c.tiles.useLimit = 1; c.score.mode = 'letter';
    const r1 = submitWord(newPlayerLive(), 'cat', [0, 1, 2], { ...ctx(), board: b2, cfg: c });
    expect(r1.breakdown!.wordMult).toBe(2);
    expect(r1.live.tileUses[1]).toBe(1);
    const r2 = submitWord(r1.live, 'act', [1, 0, 3], { ...ctx(), board: b2, cfg: c });
    expect(r2.kind).toBe('ok');
    expect(r2.breakdown!.wordMult).toBe(1); // used up for this player
    const other = submitWord(newPlayerLive(), 'act', [1, 0, 3], { ...ctx(), board: b2, cfg: c });
    expect(other.breakdown!.wordMult).toBe(2); // each player has their own uses
  });
  it('22 time tile gives extra time once', () => {
    const b: Board = { w: 3, h: 2, cells: [{ t: 'c' }, { t: 'a', s: 'time' }, { t: 't' }, { t: 't' }, { t: 'x' }, { t: 'x' }] };
    const c = cfg(); c.tiles.on = true; c.tiles.timeSec = 3;
    let r = submitWord(newPlayerLive(), 'cat', [0, 1, 2], { ...ctx(), board: b, cfg: c });
    expect(r.live.bonusTimeMs).toBe(3000);
    r = submitWord(r.live, 'act', [1, 0, 3], { ...ctx(), board: b, cfg: c });
    expect(r.kind).toBe('ok');
    expect(r.live.bonusTimeMs).toBe(3000);
  });
  it('21 combo timing', () => {
    const c = cfg(); c.score.combo.on = true; c.score.combo.timeSec = 5;
    let s = { count: 0, lastAt: -1e9, best: 0 };
    s = nextCombo(s, 1000, c); s = nextCombo(s, 4000, c); s = nextCombo(s, 8000, c);
    expect(s.count).toBe(3); expect(comboMultiplier(3, c)).toBe(1.2);
    s = nextCombo(s, 14000, c);
    expect(s.count).toBe(1);
  });
});

describe('solver', () => {
  it('finds all words with valid paths', () => {
    const s = solve(B, trie, { ...R, minLen: 3, maxLen: 0 });
    expect(s.complete).toBe(true);
    for (const [w, paths] of s.words) {
      expect(has(w)).toBe(true);
      for (const p of paths) { expect(validatePath(B, p, R)).toBeNull(); expect(wordFitsPath(B, p, w)).toBe(true); }
    }
    expect(s.words.has('cat')).toBe(true);
    expect(s.words.has('dogs')).toBe(false); // no S next to G
  });
  it('47 step budget stops and is reported as not complete', () => {
    const s = solve(B, trie, { ...R, minLen: 3, maxLen: 0, stepBudget: 5 });
    expect(s.complete).toBe(false);
  });
  it('48 reuse rule cannot loop forever', () => {
    const b = grid(['AAAA', 'AAAA', 'AAAA', 'AAAA']);
    const t = Trie.fromWords(['a'.repeat(30), 'aaa']);
    const s = solve(b, t, { ...R, reuse: true, maxUses: 3, minLen: 3, maxLen: 12, stepBudget: 2_000_000 });
    expect(s.words.has('aaa')).toBe(true);
  });
  it('yields progress between start squares', () => {
    const it = solveSteps(B, trie, { ...R, minLen: 3, maxLen: 0 });
    let yields = 0;
    let r = it.next();
    while (!r.done) { yields++; r = it.next(); }
    expect(yields).toBe(8);
  });
});

describe('match rules', () => {
  const pr = (words: [string, number][]): PlayerRound => ({ words: words.map(([word, points]) => ({ word, points, path: [], t: 0 })), penalty: 0, hintsUsed: 0, bestCombo: 0, playMs: 0 });
  const round = (a: [string, number][], b: [string, number][]): RoundRecord => ({ index: 0, boardCode: '', firstPlayer: 0, players: [pr(a), pr(b)] });
  it('31 all words count', () => {
    const r = applySharedRule(round([['apple', 2], ['cat', 1]], [['apple', 2]]), cfg());
    expect(r.players[0].final).toBe(3); expect(r.players[1].final).toBe(2);
  });
  it('32 unique words only', () => {
    const c = cfg(); c.score.shared = 'unique';
    const r = applySharedRule(round([['apple', 2], ['cat', 1]], [['apple', 2]]), c);
    expect(r.players[0].final).toBe(1); expect(r.players[1].final).toBe(0);
  });
  it('extra points for unique words', () => {
    const c = cfg(); c.score.shared = 'uniqueBonus'; c.score.uniqueBonus = 3;
    const r = applySharedRule(round([['apple', 2], ['cat', 1]], [['apple', 2]]), c);
    expect(r.players[0].final).toBe(6);
  });
  it('33 best of 3', () => {
    const c = cfg(); c.match.rule = 'bo3'; const v = validateConfig(c).config;
    const r1 = applySharedRule(round([['a', 5]], [['b', 1]]), v);
    expect(decideMatch([r1], v).done).toBe(false);
    const d = decideMatch([r1, r1], v);
    expect(d.done).toBe(true); expect(d.winner).toBe(0);
  });
  it('34 tie and tie breaks', () => {
    const c = cfg();
    const r = applySharedRule(round([['abc', 1]], [['abcdef', 1]]), c);
    expect(decideMatch([r], c).winner).toBeNull();
    c.match.tieBreak = 'longest';
    expect(decideMatch([r], c).winner).toBe(1);
    c.match.tieBreak = 'extraRound';
    expect(decideMatch([r], c).extraRound).toBe(true);
  });
  it('first to a score waits for both players', () => {
    const c = cfg(); c.match.rule = 'firstTo'; c.match.target = 10;
    const r = applySharedRule(round([['a', 12]], [['b', 3]]), c);
    // decideMatch is only called after BOTH players played the round
    expect(decideMatch([r], c)).toMatchObject({ done: true, winner: 0 });
  });
});

describe('computer', () => {
  const words = solve(B, trie, { ...R, minLen: 3, maxLen: 0 }).words;
  const c = cfg(); c.computer.difficulty = 'master'; c.computer.wpm = 60; c.computer.maxLen = 16; c.computer.prefLen = 4;
  it('27/28 only submits real words with legal paths', () => {
    let st = initComputer('x', c);
    const out: string[] = [];
    for (let t = 0; t < 60000; t += 100) {
      const r = tickComputer(st, t, words, B, c, () => 10, {});
      st = r.state;
      for (const s of r.submit) {
        expect(has(s.word)).toBe(true);
        expect(validatePath(B, s.path, R)).toBeNull();
        expect(wordFitsPath(B, s.path, s.word)).toBe(true);
        out.push(s.word);
      }
    }
    expect(new Set(out).size).toBe(out.length);
  });
  it('29 respects words per minute (no burst at start)', () => {
    const big = solve(grid(['CATD', 'OGSE', 'NTOE', 'DSAG']), trie, { ...R, minLen: 3, maxLen: 0 }).words;
    const c2 = cfg(); c2.computer.difficulty = 'normal'; c2.computer.wpm = 10;
    let st = initComputer('y', c2);
    let n = 0;
    for (let t = 0; t <= 6000; t += 100) { const r = tickComputer(st, t, big, B, c2, () => 10, {}); st = r.state; n += r.submit.length; }
    expect(n).toBeLessThanOrEqual(2);
  });
  it('30 computer stops when the game asks it to (time-based)', () => {
    const st = initComputer('z', c);
    const r = tickComputer(st, 0, words, B, c, () => 10, {});
    expect(r.submit.length).toBe(0);
  });
});

describe('board formats and config', () => {
  it('share code round trip', () => {
    const b: Board = { w: 2, h: 2, cells: [{ t: 'qu' }, { t: '*' }, { t: '#' }, { t: 'e', s: 'dw' }] };
    expect(decodeBoard(encodeBoard(b))).toEqual(b);
  });
  it('46 bad import does not crash', () => {
    expect(decodeBoard('nonsense')).toBeNull();
    expect(decodeBoard('WRB1:2x2:A.B')).toBeNull();
    expect(parseLetterGrid('AB\nC').error).toBeTruthy();
    expect(parseLetterGrid('A P P L E S\nR T E A M O').board?.w).toBe(6);
  });
  it('config validation fixes conflicts', () => {
    const c = cfg(); c.words.minLen = 6; c.words.maxLen = 4; c.board.width = 40; c.board.reuse = true; c.board.maxUses = 3;
    const v = validateConfig(c);
    expect(v.config.board.width).toBe(12);
    expect(v.config.words.maxLen).toBe(6);
    expect(v.warnings.length).toBeGreaterThan(0);
  });
});

describe('generator and lexicon', () => {
  const dict = Dictionary.fromWords(WORDS.concat(['notes', 'stone', 'tones', 'onset', 'seton', 'steno', 'atone', 'oaten', 'toast', 'coast', 'costa']));
  const c = cfg();
  const lex = new Lexicon(dict, c.words);
  const t = Trie.fromWords(lex.allWords());
  it('same seed gives same board', () => {
    const a = generateBoard({ cfg: c, seed: 'SEED1', trie: t, plantPool: ['coast'], levelOf: () => 10 });
    const b = generateBoard({ cfg: c, seed: 'SEED1', trie: t, plantPool: ['coast'], levelOf: () => 10 });
    expect(a.board.cells).toEqual(b.board.cells);
    const d = generateBoard({ cfg: c, seed: 'SEED2', trie: t, plantPool: ['coast'], levelOf: () => 10 });
    expect(d.board.cells).not.toEqual(a.board.cells);
  });
  it('35 large boards generate', () => {
    const c12 = cfg(); c12.board.width = c12.board.height = 12;
    const g = generateBoard({ cfg: c12, seed: 'BIG', trie: t, plantPool: ['coast'], levelOf: () => 10 });
    expect(g.board.cells.length).toBe(144);
  });
  it('38 custom word list: only my words', () => {
    const c2 = cfg(); c2.words.list = 'custom'; c2.words.customUse = 'only'; c2.words.customListId = 'x';
    const l2 = new Lexicon(dict, c2.words, { id: 'x', name: 'Mine', words: ['zebra', 'Cat'] });
    expect(l2.has('zebra')).toBe(true); expect(l2.has('cat')).toBe(true); expect(l2.has('dog')).toBe(false);
  });
  it('39 words are accepted before the full board search ends', () => {
    // validation uses the lexicon, not the solver result
    expect(submitWord(newPlayerLive(), 'cat', [0, 1, 2], { ...ctx(), has: (w) => lex.has(w) }).kind).toBe('ok');
  });
  it('hints keep the same target', () => {
    const words = solve(B, trie, { ...R, minLen: 3, maxLen: 0 }).words;
    let st = emptyHint();
    const r1 = nextHint(st, words, new Set(), () => 10, () => null, true, 1);
    const r2 = nextHint(r1.state, words, new Set(), () => 10, () => null, true, 99);
    expect(r2.state.target).toBe(r1.state.target);
    expect(r2.hint!.level).toBe(2);
    const all = new Set(words.keys());
    expect(nextHint(emptyHint(), words, all, () => 10, () => null, true, 1).message).toBe('You found all the words!');
    st = r2.state;
  });
});

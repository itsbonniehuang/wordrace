/** After a match: update stats, word book and achievements. */
import { useApp, ACHIEVEMENTS, type AchievementId, type WordEntry } from './app';
import { setMatchEndHandler, useGame, type Snapshot } from './game';
import { roundScore } from '../game/match';
import { formatTimeChoice } from '../game/config';
import { useUI } from './ui';
import { sound } from '../services/audio';

export function bucketKey(s: Snapshot) {
  const c = s.cfg;
  const scoring = { classic: 'Classic Points', race: 'Race Points', letter: 'Letter Points', one: 'One Word, One Point', custom: 'Custom Points' }[c.score.mode];
  return `${c.board.width} × ${c.board.height} · ${formatTimeChoice(c.time.roundSec)} · ${scoring}`;
}

export function isCasual(s: Snapshot) {
  return s.cfg.mode === 'practice' || s.replay || s.cfg.hints.perRound === -1 || s.cfg.score.mode === 'custom' || s.cfg.time.roundSec === 0;
}

function maxInWindow(times: number[], windowMs: number) {
  let best = 0, j = 0;
  for (let i = 0; i < times.length; i++) {
    while (times[i] - times[j] > windowMs) j++;
    best = Math.max(best, i - j + 1);
  }
  return best;
}

export function newEntry(word: string, source: WordEntry['source']): WordEntry {
  return { word, timesFound: 0, firstFound: 0, lastFound: 0, bestScore: 0, saved: false, favorite: false, toLearn: false, known: false, source };
}

export function recordMatch(s: Snapshot) {
  const app = useApp.getState();
  const me = 0;
  const casual = isCasual(s);
  const myWords = s.rounds.flatMap((r) => r.players[me].words);
  const myScore = s.rounds.reduce((a, r) => a + roundScore(r.players[me]), 0);
  const playMs = s.rounds.reduce((a, r) => a + r.players[me].playMs, 0);
  const won = s.cfg.mode !== 'practice' && s.decision?.winner === me;
  const lost = s.cfg.mode !== 'practice' && s.decision?.winner === 1;
  const tie = s.cfg.mode !== 'practice' && s.decision?.done && s.decision.winner === null;
  const bestCombo = Math.max(0, ...s.rounds.map((r) => r.players[me].bestCombo));
  const longest = myWords.reduce((m, w) => (w.word.length > m.length ? w.word : m), '');
  const best = myWords.reduce((m, w) => (w.points > m.points ? { word: w.word, points: w.points } : m), { word: '', points: 0 });
  let fastest = 0;
  for (const r of s.rounds) {
    const ws = r.players[me].words;
    for (let i = 1; i < ws.length; i++) { const g = ws[i].t - ws[i - 1].t; if (!fastest || g < fastest) fastest = g; }
  }
  const wpm = playMs > 10000 ? (myWords.length / playMs) * 60000 : 0;

  app.setStats((st) => {
    if (casual) { st.casual.games++; st.casual.words += myWords.length; st.totalPlayMs += playMs; return; }
    st.gamesPlayed++;
    if (won) st.gamesWon++;
    if (lost) st.gamesLost++;
    if (tie) st.ties++;
    st.totalWords += myWords.length;
    st.totalScore += myScore;
    st.bestScore = Math.max(st.bestScore, myScore);
    if (longest.length > st.longestWord.length) st.longestWord = longest;
    if (best.points > st.bestWord.points) st.bestWord = best;
    st.bestCombo = Math.max(st.bestCombo, bestCombo);
    if (fastest && (!st.fastestWordMs || fastest < st.fastestWordMs)) st.fastestWordMs = fastest;
    st.totalPlayMs += playMs;
    st.wpmBest = Math.max(st.wpmBest, wpm);
    if (won && s.cfg.mode === 'computer') st.winsByDifficulty[s.cfg.computer.difficulty] = (st.winsByDifficulty[s.cfg.computer.difficulty] ?? 0) + 1;
    const k = bucketKey(s);
    const b = (st.buckets[k] ??= { games: 0, wins: 0, losses: 0, ties: 0, bestScore: 0, totalScore: 0, words: 0 });
    b.games++; if (won) b.wins++; if (lost) b.losses++; if (tie) b.ties++;
    b.bestScore = Math.max(b.bestScore, myScore); b.totalScore += myScore; b.words += myWords.length;
  });

  // Word book
  if (app.settings.learning.saveNewWords) {
    app.updateWordbook((wb) => {
      const now = Date.now();
      for (const w of myWords) {
        const e = (wb[w.word] ??= newEntry(w.word, 'mine'));
        e.timesFound++;
        if (!e.firstFound) e.firstFound = now;
        e.lastFound = now;
        e.bestScore = Math.max(e.bestScore, w.points);
        e.source = 'mine';
      }
    });
  }

  // Missed common words go to the Word Book for review
  if (app.settings.learning.reviewMissed) {
    const mine = new Set(myWords.map((w) => w.word));
    const g = useGame.getState();
    const missed = [...g.words.keys()].filter((w) => !mine.has(w) && (g.lexicon?.level(w) ?? 99) <= 35 && w.length >= 4)
      .sort((a, b) => b.length - a.length).slice(0, 8);
    if (missed.length) app.updateWordbook((wb) => { for (const w of missed) if (!wb[w]) wb[w] = { ...newEntry(w, 'missed'), toLearn: true }; });
  }

  // Achievements (competitive games only, except Word Collector)
  const unlock: AchievementId[] = [];
  const total = useApp.getState().stats.totalWords;
  if (!casual) {
    if (myWords.length > 0) unlock.push('first');
    if (total >= 100) unlock.push('hunter');
    if (total >= 1000) unlock.push('master');
    if (myWords.some((w) => w.word.length >= 8)) unlock.push('long');
    if (myWords.some((w) => w.word.length >= 12)) unlock.push('big');
    for (const r of s.rounds) {
      const times = r.players[me].words.map((w) => w.t);
      if (maxInWindow(times, 10000) >= 5) unlock.push('fast');
      if (maxInWindow(times, 60000) >= 20) unlock.push('speed');
    }
    const hints = s.rounds.reduce((a, r) => a + r.players[me].hintsUsed, 0);
    if (won && hints === 0) unlock.push('nohelp');
    if (won && s.cfg.mode === 'computer') {
      unlock.push('beatcpu');
      if (s.cfg.computer.difficulty === 'expert' || s.cfg.computer.difficulty === 'master') unlock.push('expert');
    }
  }
  const saved = Object.values(useApp.getState().wordbook).filter((e) => e.saved).length;
  if (saved >= 100) unlock.push('collector');
  const fresh = app.unlock([...new Set(unlock)]);
  for (const id of fresh) {
    const a = ACHIEVEMENTS.find((x) => x.id === id)!;
    setTimeout(() => useUI.getState().toast(`🏆 ${a.name}`, 'gold', true, 2600), 900);
  }
  if (won) sound.victory();
}

/** Called from the results screen when the person found every word. */
export function boardMasterCheck(found: number, total: number, complete: boolean, casual: boolean) {
  if (!casual && complete && total > 0 && found >= total) {
    const fresh = useApp.getState().unlock(['board']);
    if (fresh.length) useUI.getState().toast('🏆 Board Master', 'gold', true, 2600);
  }
}

export function installProgress() { setMatchEndHandler(recordMatch); }

import { useEffect, useState } from 'react';
import { Screen, fmtTime } from '../components/ui';
import { useApp, ACHIEVEMENTS } from '../state/app';
import { useUI } from '../state/ui';
import { COMPUTER_PROFILES } from '../game/config';
import { engine, DICT_URL, DEFS_URL } from '../services/engine';

export function StatsScreen() {
  const ui = useUI();
  const st = useApp((s) => s.stats);
  const ach = useApp((s) => s.achievements);
  const wb = useApp((s) => s.wordbook);
  const learned = Object.values(wb).filter((e) => e.known).length;
  const different = Object.values(wb).filter((e) => e.timesFound > 0).length;
  const avg = st.gamesPlayed ? Math.round(st.totalScore / st.gamesPlayed) : 0;
  const cards: [string, string | number][] = [
    ['Games Played', st.gamesPlayed], ['Games Won', st.gamesWon], ['Games Lost', st.gamesLost], ['Ties', st.ties],
    ['Total Words Found', st.totalWords], ['Different Words Found', different], ['Best Score', st.bestScore], ['Average Score', avg],
    ['Longest Word', st.longestWord ? st.longestWord.toUpperCase() : '—'], ['Best Word', st.bestWord.word ? `${st.bestWord.word.toUpperCase()} (${st.bestWord.points})` : '—'],
    ['Best Combo', st.bestCombo], ['Fastest Word', st.fastestWordMs ? `${(st.fastestWordMs / 1000).toFixed(1)} s` : '—'],
    ['Words per Minute (best)', st.wpmBest.toFixed(1)], ['Total Play Time', fmtTime(st.totalPlayMs)], ['Words Learned', learned],
    ['Practice & Replay Games', st.casual.games],
  ];
  return (
    <Screen title="My Stats" onBack={ui.back}>
      <div className="stat-cards">{cards.map(([k, v]) => <div key={k} className="stat-card"><small>{k}</small><b>{v}</b></div>)}</div>
      <h3>Wins by Difficulty</h3>
      <div className="stat-cards">
        {(Object.keys(COMPUTER_PROFILES) as (keyof typeof COMPUTER_PROFILES)[]).map((d) => (
          <div key={d} className="stat-card"><small>{COMPUTER_PROFILES[d].icon} {COMPUTER_PROFILES[d].tag}</small><b>{st.winsByDifficulty[d] ?? 0}</b></div>
        ))}
      </div>
      <h3>By Board and Time</h3>
      <p className="muted small">Different boards and times are kept apart, so scores are fair to compare. Practice, replays, unlimited hints, custom points and games with no time limit are not in these stats.</p>
      <table className="table">
        <thead><tr><th>Game</th><th>Games</th><th>Wins</th><th>Best Score</th><th>Average</th><th>Words</th></tr></thead>
        <tbody>
          {Object.entries(st.buckets).sort((a, b) => b[1].games - a[1].games).map(([k, b]) => (
            <tr key={k}><td>{k}</td><td>{b.games}</td><td>{b.wins}</td><td>{b.bestScore}</td><td>{Math.round(b.totalScore / Math.max(1, b.games))}</td><td>{b.words}</td></tr>
          ))}
          {!Object.keys(st.buckets).length && <tr><td colSpan={6} className="muted">Play a game to see your stats.</td></tr>}
        </tbody>
      </table>
      <h3>Achievements</h3>
      <div className="ach-grid">
        {ACHIEVEMENTS.map((a) => (
          <div key={a.id} className={`ach ${ach[a.id] ? 'on' : ''}`}>
            <span className="ach-icon" aria-hidden>{ach[a.id] ? '🏆' : '🔒'}</span>
            <b>{a.name}</b><small>{a.desc}</small>
            {ach[a.id] ? <small className="ok-text">Done · {new Date(ach[a.id]).toLocaleDateString()}</small> : <small className="muted">Not yet</small>}
          </div>
        ))}
      </div>
    </Screen>
  );
}

interface Meta { source: string; counts: { total: number; plural: number; verbForm: number; offensive: number; american: number; british: number; withMeaning: number; byLevel: Record<string, number> }; built: string; version: string }

export function AboutScreen() {
  const ui = useUI();
  const [meta, setMeta] = useState<Meta | null>(null);
  useEffect(() => { fetch(DICT_URL.replace('words-v1.txt', 'meta-v1.json')).then((r) => r.json()).then(setMeta).catch(() => {}); }, []);
  return (
    <Screen title="About WORD RACE" onBack={ui.back}>
      <div className="panel about">
        <p className="lead">WORD RACE — Find words. Get points. Beat the clock.</p>
        <h3>Word List</h3>
        <p>{engine.dict ? `${engine.dict.size.toLocaleString()} English words are ready on this device.` : 'Loading...'} {engine.loadMs ? `Loaded in ${(engine.loadMs / 1000).toFixed(1)} seconds.` : ''}</p>
        {meta && (
          <table className="table small"><tbody>
            <tr><td>Version</td><td>{meta.version} ({meta.built})</td></tr>
            <tr><td>Words</td><td>{meta.counts.total.toLocaleString()}</td></tr>
            <tr><td>Only American spelling</td><td>{meta.counts.american.toLocaleString()}</td></tr>
            <tr><td>Only British spelling</td><td>{meta.counts.british.toLocaleString()}</td></tr>
            <tr><td>Plural nouns (tagged)</td><td>{meta.counts.plural.toLocaleString()}</td></tr>
            <tr><td>Verb forms (tagged)</td><td>{meta.counts.verbForm.toLocaleString()}</td></tr>
            <tr><td>Words with a meaning</td><td>{meta.counts.withMeaning.toLocaleString()}</td></tr>
            <tr><td>Not in Family Friendly</td><td>{meta.counts.offensive.toLocaleString()}</td></tr>
          </tbody></table>
        )}
        <h3>Sources and Licenses</h3>
        <ul>
          <li><b>SCOWL</b> (Spell Checker Oriented Word Lists) 2020.12.07 by Kevin Atkinson and others — word list and word frequency levels 10–80. Free to use, copy and share. See <a href={DICT_URL.replace('words-v1.txt', 'SCOWL-Copyright.txt')} target="_blank" rel="noreferrer">SCOWL copyright</a>.</li>
          <li><b>WordNet 3.x</b> by Princeton University — word meanings, examples and word types. See <a href={DEFS_URL.replace('defs-v1.json', 'WordNet-LICENSE.txt')} target="_blank" rel="noreferrer">WordNet license</a>.</li>
          <li><b>LDNOOBW</b> word filter (CC BY 4.0) — used to make the Family Friendly list.</li>
        </ul>
        <p className="muted small">Word levels (A1–C2) are estimated from how often words are used. They are not official CEFR levels. Meanings come from WordNet and are not always A2 English. When we have no meaning, we say "No meaning available yet."</p>
        <p className="muted small">All sounds are made by the game. No sign-in. No internet needed after the first load.</p>
      </div>
    </Screen>
  );
}

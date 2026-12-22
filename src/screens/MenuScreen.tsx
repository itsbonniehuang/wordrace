import { useEffect, useState } from 'react';
import { Btn, Modal } from '../components/ui';
import { useUI } from '../state/ui';
import { useApp } from '../state/app';
import { useGame, loadCurrent, loadSaves, writeSaves, isSnapshot, type Snapshot } from '../state/game';
import { downloadText, pickFile, remove } from '../services/storage';
import { engine } from '../services/engine';
import { STYLE_NAMES } from '../game/rulesText';
import { liveScore } from '../game/engine';

const TITLE = 'WORDRACE';
const WORDS = ['FIND', 'PLAY', 'RACE', 'WORD', 'FAST', 'GOLD', 'STAR', 'BEAT'];

function snapLabel(s: Snapshot) {
  const mode = s.cfg.mode === 'computer' ? `vs ${s.seats[1].name}` : s.cfg.mode === 'friend' ? STYLE_NAMES[s.cfg.friend.style] : 'Practice';
  return `${mode} · ${s.cfg.board.width} × ${s.cfg.board.height} · Round ${s.roundIndex + 1} · ${liveScore(s.live[0])} ${liveScore(s.live[0]) === 1 ? "point" : "points"}`;
}

export function MenuScreen() {
  const ui = useUI();
  const app = useApp();
  const [current, setCurrent] = useState<Snapshot | null>(() => loadCurrent());
  const [saves, setSaves] = useState<Snapshot[]>(() => loadSaves());
  const [showSaves, setShowSaves] = useState(false);
  const [word, setWord] = useState(0);
  const [, force] = useState(0);
  useEffect(() => engine.onChange(() => force((x) => x + 1)) as unknown as () => void, []);
  useEffect(() => { const id = setInterval(() => setWord((w) => (w + 1) % WORDS.length), 2400); return () => clearInterval(id); }, []);
  const gameActive = useGame((s) => s.active && s.phase !== 'matchOver');

  const resume = (snap?: Snapshot) => {
    if (gameActive && !snap) { ui.go({ id: 'game' }); return; }
    if (snap) {
      // put the chosen save in front, move the current one to Saved Games
      const cur = loadCurrent();
      const rest = saves.filter((x) => x !== snap);
      writeSaves(cur ? [cur, ...rest] : rest);
    }
    if (!useGame.getState().resumeSaved(snap)) { ui.toast("We couldn't open your saved game.", 'bad'); return; }
    ui.go({ id: 'game' });
  };
  const del = async (snap: Snapshot | 'current') => {
    if (!(await ui.ask('Delete this saved game?', { danger: true }))) return;
    if (snap === 'current') { remove('current'); setCurrent(null); if (gameActive) useGame.setState({ active: false }); return; }
    const rest = saves.filter((x) => x !== snap);
    writeSaves(rest); setSaves(rest);
  };
  const exportSave = (snap: Snapshot) => downloadText(`word-race-save-${new Date(snap.savedAt).toISOString().slice(0, 10)}.json`, JSON.stringify({ app: 'WORD RACE', saveVersion: 1, game: snap }, null, 1), 'application/json');
  const importSave = async () => {
    const txt = await pickFile('.json,application/json');
    if (!txt) return;
    try {
      const d = JSON.parse(txt);
      const snap = d?.game;
      if (d?.app !== 'WORD RACE' || d.saveVersion !== 1 || !isSnapshot(snap)) throw new Error('bad');
      const list = [snap, ...saves];
      writeSaves(list); setSaves(list);
      ui.toast('Saved game added.', 'ok');
    } catch { ui.toast("We couldn't open your saved game.", 'bad'); }
  };
  const hasCurrent = gameActive || !!current;

  return (
    <div className="menu">
      <div className="menu-hero">
        <div className="title-tiles" aria-label="WORD RACE">
          {TITLE.split('').map((ch, i) => <span key={i} className={`tt ${i === 4 ? 'gap' : ''}`} style={{ animationDelay: `${i * 0.08}s` }}>{ch}</span>)}
        </div>
        <p className="subtitle">Find words. Get points. Beat the clock.</p>
        <p className="tagline">How many words can you find? <span className="rot-word" key={word}>{WORDS[word]}</span></p>
      </div>

      {engine.dictError && <p className="note bad">{engine.dictError} Please check your connection and reload the page.</p>}
      {!engine.dict && !engine.dictError && <p className="muted center"><span className="spinner small" /> Loading the word list...</p>}

      <div className="menu-main">
        {hasCurrent && (
          <button className="menu-btn continue" onClick={() => resume()}>
            <b>Continue Game</b><small>{gameActive ? 'Go back to your game.' : current ? snapLabel(current) : ''}</small>
          </button>
        )}
        <button className="menu-btn big" onClick={() => ui.go({ id: 'setup', mode: 'friend' })} disabled={!engine.dict}>
          <span className="mb-icon">👥</span><b>Play with a Friend</b><small>Play with a friend on this device.</small>
        </button>
        <button className="menu-btn big" onClick={() => ui.go({ id: 'setup', mode: 'computer' })} disabled={!engine.dict}>
          <span className="mb-icon">🤖</span><b>Play vs Computer</b><small>Can you find more words than the computer?</small>
        </button>
        <button className="menu-btn" onClick={() => ui.openHowTo('basic')}>
          <span className="mb-icon">❓</span><b>How to Play</b><small>Learn the rules in a few easy steps.</small>
        </button>
        <button className="menu-btn" onClick={() => ui.go({ id: 'setup', mode: 'practice' })} disabled={!engine.dict}>
          <span className="mb-icon">🎯</span><b>Practice</b><small>Find words without a time limit.</small>
        </button>
      </div>
      <div className="menu-small">
        <Btn onClick={() => ui.go({ id: 'tutorial' })}>🎓 Tutorial</Btn>
        <Btn onClick={() => ui.go({ id: 'wordbook' })}>📖 Word Book</Btn>
        <Btn onClick={() => ui.go({ id: 'stats' })}>📊 My Stats</Btn>
        <Btn onClick={() => ui.go({ id: 'boards' })}>🔤 My Boards</Btn>
        <Btn onClick={() => ui.go({ id: 'lists' })}>📝 Word Lists</Btn>
        <Btn onClick={() => ui.go({ id: 'settings' })}>⚙ Settings</Btn>
        <Btn onClick={() => setShowSaves(true)}>💾 Saved Games{saves.length ? ` (${saves.length})` : ''}</Btn>
        <Btn onClick={() => ui.go({ id: 'about' })}>ℹ About</Btn>
      </div>

      {showSaves && (
        <Modal title="Saved Games" onClose={() => setShowSaves(false)} footer={<Btn onClick={importSave}>Import Save</Btn>}>
          {!current && !saves.length && <p className="muted">You have no saved games.</p>}
          {current && (
            <div className="save-row">
              <div><b>Continue Game</b><small>{snapLabel(current)} · {new Date(current.savedAt).toLocaleString()}</small></div>
              <div className="row gap"><Btn small kind="primary" onClick={() => resume()}>Continue</Btn><Btn small onClick={() => exportSave(current)}>Export</Btn><Btn small kind="danger" onClick={() => del('current')}>Delete</Btn></div>
            </div>
          )}
          {saves.map((s, i) => (
            <div className="save-row" key={i}>
              <div><b>{s.seats[0].name}</b><small>{snapLabel(s)} · {new Date(s.savedAt).toLocaleString()}</small></div>
              <div className="row gap"><Btn small kind="primary" onClick={() => resume(s)}>Continue</Btn><Btn small onClick={() => exportSave(s)}>Export</Btn><Btn small kind="danger" onClick={() => del(s)}>Delete</Btn></div>
            </div>
          ))}
        </Modal>
      )}

      {!app.settings.tutorialAsked && engine.dict && (
        <Modal title="New to Word Race?" onClose={() => app.setSettings((s) => { s.tutorialAsked = true; })}>
          <p className="lead">Learn how to play in less than a minute.</p>
          <div className="row gap center">
            <Btn kind="primary" onClick={() => { app.setSettings((s) => { s.tutorialAsked = true; }); ui.go({ id: 'tutorial' }); }}>Start Tutorial</Btn>
            <Btn onClick={() => app.setSettings((s) => { s.tutorialAsked = true; })}>Skip</Btn>
          </div>
        </Modal>
      )}
    </div>
  );
}


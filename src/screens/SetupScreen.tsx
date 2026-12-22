/** Choose a preset, players / computer, quick rules and (optionally) every advanced rule. */
import { useEffect, useMemo, useState } from 'react';
import { Btn, Screen, Section, Select, Seg } from '../components/ui';
import { applyDifficulty, COMPUTER_PROFILES, configFromPreset, PRESETS, validateConfig, type Difficulty, type GameConfig, type GameMode } from '../game/config';
import { describeRules, MATCH_NAMES, SCORING_NAMES, STYLE_NAMES } from '../game/rulesText';
import { BoardSizeField, RulesEditor, TimeField } from '../settings/RulesEditor';
import { useApp, uid } from '../state/app';
import { useUI } from '../state/ui';
import { useGame, type Seat } from '../state/game';
import { computerDisplay } from '../game/computer';
import { decodeBoard } from '../game/board';
import { engine } from '../services/engine';

const ICONS = ['🦁', '🐼', '🦊', '🐯', '🐸', '🐙', '🦄', '🐧', '🐨', '🦉', '🐬', '🚀', '⭐', '🌈', '🍀', '🎈'];
const COLORS = ['#54B8FF', '#FF9F5A', '#43D9B8', '#FF7070', '#B983FF', '#FFD166', '#7FD35B', '#FF7EB6'];

export function SetupScreen({ mode }: { mode: GameMode }) {
  const app = useApp();
  const ui = useUI();
  const start = useGame((s) => s.start);
  const [cfg, setCfg] = useState<GameConfig>(() => {
    const last = app.lastConfig[mode];
    if (last && last.version === 1) return { ...configFromPreset('classic', mode), ...last, mode };
    const c = configFromPreset('classic', mode);
    if (mode === 'friend') c.match.rule = 'single';
    return c;
  });
  const [players, setPlayers] = useState(app.settings.players);
  const [code, setCode] = useState('');
  const [codeMsg, setCodeMsg] = useState('');
  const [showAll, setShowAll] = useState(false);
  const { config: valid, warnings } = useMemo(() => validateConfig(cfg), [cfg]);
  useEffect(() => { ui.setDraft(valid); return () => ui.setDraft(null); }, [valid]);

  const edit = (fn: (c: GameConfig) => void) => setCfg((c) => { const n: GameConfig = JSON.parse(JSON.stringify(c)); fn(n); if (n.preset !== 'custom' && JSON.stringify(n) !== JSON.stringify(c)) n.preset = n.preset; return n; });
  const choosePreset = (id: string) => {
    const c = configFromPreset(id, mode);
    // keep players' choices that are not part of the preset
    c.computer = { ...cfg.computer };
    c.friend = { ...cfg.friend };
    if (mode === 'friend' && cfg.friend.style === 'quickDuel') { c.time.roundSec = 30; c.match.rule = 'total'; c.time.rounds = 3; }
    setCfg(c);
  };
  const setStyle = (style: GameConfig['friend']['style']) => edit((c) => {
    c.friend.style = style;
    if (style === 'quickDuel') { c.time.roundSec = 30; c.match.rule = 'total'; c.time.rounds = 3; }
    if (style === 'turnBattle') { c.time.turnSec = 15; c.score.shared = 'all'; }
  });

  const applyCode = () => {
    const t = code.trim();
    setCodeMsg('');
    if (!t) return;
    const b = decodeBoard(t);
    if (b) {
      const id = uid();
      app.saveBoard({ id, name: `Shared board ${new Date().toLocaleDateString()}`, board: b, created: Date.now() });
      edit((c) => { c.board.type = 'custom'; c.board.customBoardId = id; c.board.width = b.w; c.board.height = b.h; });
      setCodeMsg('Board added to My Boards. You will play this board.');
      return;
    }
    const m = /^WR1-G\d+-D\d+-([A-Z0-9-]+)-([a-z0-9]+)$/.exec(t);
    if (m) {
      edit((c) => { c.board.seed = m[1]; c.board.customBoardId = null; if (c.board.type === 'custom') c.board.type = 'balanced'; });
      setCodeMsg('Board seed set. Use the same rules as your friend to get the same board.');
      return;
    }
    setCodeMsg("We couldn't open this board.");
  };

  const go = () => {
    const c = valid;
    if (!engine.dict) { ui.toast("We couldn't load the word list.", 'bad'); return; }
    const custom = app.lists.find((l) => l.id === c.words.customListId) ?? null;
    if ((c.words.list === 'custom' || c.words.customUse === 'only') && (!custom || custom.words.length === 0)) { ui.toast('Please choose a word list with some words.', 'bad'); return; }
    let board = null;
    if (c.board.customBoardId) {
      const sb = app.boards.find((b) => b.id === c.board.customBoardId);
      if (!sb) { ui.toast("We couldn't open this board.", 'bad'); return; }
      board = { ...sb.board, seed: sb.board.seed ?? 'custom-' + sb.id, code: sb.board.code };
      c.board.width = sb.board.w; c.board.height = sb.board.h;
    }
    const cpu = computerDisplay(c);
    const seats: [Seat, Seat] = mode === 'computer'
      ? [{ ...players[0], kind: 'human' }, { name: cpu.name, icon: cpu.icon, color: '#FF9F5A', kind: 'computer' }]
      : mode === 'friend' ? [{ ...players[0], kind: 'human' }, { ...players[1], kind: 'human' }]
        : [{ ...players[0], kind: 'human' }, { name: '—', icon: '', color: '#888', kind: 'human' }];
    app.rememberConfig(mode, c);
    app.setSettings((s) => { s.players = players; });
    start(c, seats, { board, customList: custom });
    ui.go({ id: 'game' });
  };

  const savePreset = async () => {
    const name = await ui.askText('Name for these rules:', 'My Rules');
    if (!name) return;
    app.savePreset({ id: uid(), name: name.slice(0, 30), config: { ...valid, preset: 'custom' } });
    ui.toast('Rules saved.', 'ok');
  };

  const title = mode === 'friend' ? 'Play with a Friend' : mode === 'computer' ? 'Play vs Computer' : 'Practice';
  const cpuLevels = Object.keys(COMPUTER_PROFILES) as Exclude<Difficulty, 'custom'>[];

  return (
    <Screen title={title} onBack={ui.back} actions={<Btn small onClick={() => ui.openHowTo('settings')}>❓ How to Play</Btn>}>
      <div className="setup">
        <div className="setup-col">
          <h3>Game Type</h3>
          <div className="preset-grid">
            {PRESETS.map((p) => (
              <button key={p.id} className={`preset ${cfg.preset === p.id ? 'on' : ''}`} onClick={() => choosePreset(p.id)}>
                <b>{p.name}</b><small>{p.desc}</small>
              </button>
            ))}
            {app.presets.map((p) => (
              <div key={p.id} className={`preset mine`}>
                <button className="preset-inner" onClick={() => setCfg({ ...p.config, mode })}><b>{p.name}</b><small>My rules</small></button>
                <button className="icon-btn" aria-label={`Delete ${p.name}`} onClick={() => app.deletePreset(p.id)}>✕</button>
              </div>
            ))}
          </div>

          {mode === 'friend' && (<>
            <h3>Players</h3>
            <div className="players">
              {[0, 1].map((i) => (
                <div className="player-edit" key={i} style={{ ['--pc' as string]: players[i].color }}>
                  <input aria-label={`Player ${i + 1} Name`} value={players[i].name} maxLength={14} onChange={(e) => setPlayers((p) => { const n = [...p] as typeof p; n[i] = { ...n[i], name: e.target.value || `Player ${i + 1}` }; return n; })} />
                  <div className="swatches" aria-label="Player Colors">{COLORS.map((col) => <button key={col} className={players[i].color === col ? 'on' : ''} style={{ background: col }} aria-label={`Color ${col}`} onClick={() => setPlayers((p) => { const n = [...p] as typeof p; n[i] = { ...n[i], color: col }; return n; })} />)}</div>
                  <div className="icons" aria-label="Player Icons">{ICONS.map((ic) => <button key={ic} className={players[i].icon === ic ? 'on' : ''} onClick={() => setPlayers((p) => { const n = [...p] as typeof p; n[i] = { ...n[i], icon: ic }; return n; })}>{ic}</button>)}</div>
                </div>
              ))}
            </div>
            <h3>Match Style</h3>
            <div className="choice-grid">
              {(['sameBoard', 'turnBattle', 'quickDuel'] as const).map((s) => (
                <button key={s} className={`choice ${cfg.friend.style === s ? 'on' : ''}`} onClick={() => setStyle(s)}>
                  <b>{STYLE_NAMES[s]}</b>
                  <small>{s === 'sameBoard' ? 'Take turns on the same board with the same time.' : s === 'turnBattle' ? 'Take turns to find one word at a time.' : 'Short races, scores added up.'}</small>
                </button>
              ))}
            </div>
            <Select label="Who Goes First" value={String(cfg.friend.firstPlayer)} options={[{ value: '0', label: players[0].name }, { value: '1', label: players[1].name }, { value: 'random', label: 'Random' }]}
              onChange={(v) => edit((c) => { c.friend.firstPlayer = v === 'random' ? 'random' : (+v as 0 | 1); })} />
          </>)}

          {mode === 'computer' && (<>
            <h3>Computer</h3>
            <div className="cpu-grid">
              {cpuLevels.map((d) => {
                const p = COMPUTER_PROFILES[d];
                return (
                  <button key={d} className={`cpu-card ${cfg.computer.difficulty === d ? 'on' : ''}`} onClick={() => edit((c) => applyDifficulty(c, d))}>
                    <span className="cpu-icon">{p.icon}</span><b>{p.tag} — {p.name}</b><small>{p.desc}</small>
                  </button>
                );
              })}
              <button className={`cpu-card ${cfg.computer.difficulty === 'custom' ? 'on' : ''}`} onClick={() => edit((c) => { c.computer.difficulty = 'custom'; c.computer.name = c.computer.name || 'Robo'; })}>
                <span className="cpu-icon">🤖</span><b>Custom Computer</b><small>Choose its speed and words.</small>
              </button>
            </div>
            <label className="row-field"><span className="field-label">Your Name</span>
              <input value={players[0].name} maxLength={14} onChange={(e) => setPlayers((p) => [{ ...p[0], name: e.target.value || 'Player 1' }, p[1]])} /></label>
          </>)}

          <h3>Quick Rules</h3>
          <div className="panel">
            <BoardSizeField c={valid} edit={edit} />
            {!(mode === 'friend' && cfg.friend.style === 'turnBattle') && <TimeField c={valid} edit={edit} />}
            <Select label="Points" value={valid.score.mode} options={(Object.keys(SCORING_NAMES) as (keyof typeof SCORING_NAMES)[]).map((k) => ({ value: k, label: SCORING_NAMES[k] }))} onChange={(v) => edit((c) => { c.score.mode = v; })} />
            {mode !== 'practice' && <Select label="How to Win" value={valid.match.rule} options={(Object.keys(MATCH_NAMES) as (keyof typeof MATCH_NAMES)[]).map((k) => ({ value: k, label: MATCH_NAMES[k] }))}
              onChange={(v) => edit((c) => { c.match.rule = v; if (v === 'bo3') c.time.rounds = 3; if (v === 'bo5') c.time.rounds = 5; if (v === 'single') c.time.rounds = 1; })} />}
            <label className="row-field"><span className="field-label">Move to Corners</span>
              <Seg value={valid.board.diagonal ? 'y' : 'n'} onChange={(v) => edit((c) => { c.board.diagonal = v === 'y'; })} options={[{ value: 'y', label: 'Yes' }, { value: 'n', label: 'No' }]} /></label>
          </div>

          <Section title="Board Code" desc="Play a friend's board">
            <div className="row gap">
              <input className="grow" value={code} onChange={(e) => setCode(e.target.value)} placeholder="WRB1:... or WR1-..." aria-label="Board Code" />
              <Btn small onClick={applyCode}>Use Code</Btn>
            </div>
            {codeMsg && <p className="muted">{codeMsg}</p>}
          </Section>

          <h3>All Rules</h3>
          <RulesEditor c={valid} edit={edit} />
        </div>

        <aside className="setup-summary panel">
          <h3>This Game</h3>
          {warnings.map((w) => <p key={w} className="note">{w}</p>)}
          <table className="table small"><tbody>
            {describeRules(valid).slice(0, showAll ? 99 : 8).map((r) => <tr key={r.label}><td>{r.label}</td><td>{r.value}</td></tr>)}
          </tbody></table>
          <Btn small kind="plain" onClick={() => setShowAll(!showAll)}>{showAll ? 'Show less' : 'Show all rules'}</Btn>
          <div className="col gap">
            <Btn kind="primary" onClick={go} disabled={!engine.dict}>{engine.dict ? 'Start Game' : 'Loading words...'}</Btn>
            <Btn onClick={savePreset}>Save These Rules</Btn>
          </div>
        </aside>
      </div>
    </Screen>
  );
}

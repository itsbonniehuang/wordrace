/** The race: board in the middle, players on the sides, fast feedback, no pop-ups during play. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useGame, liveScore } from '../state/game';
import { useApp } from '../state/app';
import { useUI } from '../state/ui';
import { BoardView, type FlashKind } from '../components/BoardView';
import { Btn, fmtTime, Modal, Seg, Toggle } from '../components/ui';
import { expandWild, findWordPath, pathPattern, type PathProblem } from '../game/board';
import { MESSAGES } from '../game/engine';
import { baseScore, usesLetterPoints } from '../game/scoring';
import { computerDisplay } from '../game/computer';
import { STYLE_NAMES } from '../game/rulesText';
import { PRESETS } from '../game/config';
import { sound } from '../services/audio';
import { roundScore } from '../game/match';
import { THEMES } from '../themes/themes';

const PROBLEM_TEXT: Record<Exclude<PathProblem, null>, string> = {
  locked: "You can't use this square.",
  notNext: 'Choose a letter next to this one.',
  used: 'Use each square only once.',
};

function praise(len: number, points: number) {
  if (len >= 10) return 'AMAZING!';
  if (len >= 8) return 'LONG WORD!';
  if (len >= 7 || points >= 11) return 'GREAT FIND!';
  return '';
}

export function GameScreen() {
  const g = useGame();
  const settings = useApp((s) => s.settings);
  const ui = useUI();
  const { cfg, board, phase, seats } = g;
  const [current, setCurrent] = useState<number[]>([]);
  const [flash, setFlash] = useState<{ path: number[]; kind: FlashKind; key: number } | null>(null);
  const [float, setFloat] = useState<{ text: string; sub?: string; kind: string; key: number } | null>(null);
  const [wild, setWild] = useState<{ path: number[]; options: string[] } | null>(null);
  const [sortBy, setSortBy] = useState<'time' | 'points' | 'length'>('time');
  const [typed, setTyped] = useState('');
  const [hintText, setHintText] = useState('');
  const [quickSettings, setQuickSettings] = useState(false);
  const [showWords, setShowWords] = useState(false);
  const pathRef = useRef<{ clear: () => void; submit: () => void; path: number[] } | null>(null);
  const announced = useRef<Record<string, boolean>>({});
  const lastTickSec = useRef(-1);

  // ---- game loop ----
  useEffect(() => {
    // A steady interval keeps real time even when the browser slows animation frames.
    let last = performance.now();
    const loop = () => {
      const now = performance.now();
      useGame.getState().tick(now - last);
      last = now;
    };
    const timer = window.setInterval(loop, 50);
    const vis = () => { if (document.hidden) useGame.getState().pause('away'); };
    document.addEventListener('visibilitychange', vis);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', vis); };
  }, []);

  useEffect(() => { if (phase === 'matchOver') ui.go({ id: 'results' }); }, [phase]);
  useEffect(() => { announced.current = {}; setHintText(''); }, [g.roundIndex, g.turn, phase === 'countdown']);

  const isTB = g.isTurnBattle();
  const seat = g.activeSeat();
  const me = g.live[seat];
  const other: 0 | 1 = seat === 0 ? 1 : 0;
  const timeLeft = g.timeLeft(seat);
  const playing = phase === 'playing' && !g.paused;
  const rules = useMemo(() => ({ ...cfg.board }), [cfg]);

  // ---- timer alerts ----
  useEffect(() => {
    if (!playing || !Number.isFinite(timeLeft)) return;
    const sec = Math.ceil(timeLeft / 1000);
    if (sec === lastTickSec.current) return;
    lastTickSec.current = sec;
    if (!isTB && sec === 30 && !announced.current.t30 && cfg.time.roundSec > 30) { announced.current.t30 = true; ui.toast('30 seconds left!', 'info'); ui.say('30 seconds left'); }
    if (sec <= 10 && sec > 0) sound.tick(sec <= 5);
  }, [timeLeft, playing]);

  // ---- submitting ----
  const doSubmit = useCallback((word: string, path: number[]): boolean => {
    const s = useGame.getState();
    const res = s.submit(s.activeSeat(), word, path);
    if (!res) return false;
    const key = Date.now();
    if (res.kind === 'ok') {
      const b = res.breakdown!;
      sound.success(word.length);
      const big = praise(word.length, b.total);
      setFlash({ path, kind: big ? 'big' : 'ok', key });
      const sub = [big, b.wordMult > 1 ? `×${b.wordMult} WORD` : '', b.extraTime ? `+${b.extraTime}s` : '', b.comboMult > 1 ? `COMBO ×${res.live.combo.count}` : ''].filter(Boolean).join(' · ');
      setFloat({ text: `${word.toUpperCase()} +${b.total}`, sub, kind: big ? 'gold' : 'ok', key });
      if (b.comboMult > 1) sound.combo(res.live.combo.count);
      ui.say(`${word}, ${b.total} ${b.total === 1 ? "point" : "points"}`);
      return false;
    }
    const kind: FlashKind = res.kind === 'repeat' || res.kind === 'taken' ? 'repeat' : 'bad';
    if (kind === 'repeat') sound.repeat(); else sound.wrong();
    setFlash({ path, kind, key });
    setFloat({ text: MESSAGES[res.kind as keyof typeof MESSAGES], kind: kind === 'repeat' ? 'info' : 'bad', key });
    ui.say(MESSAGES[res.kind as keyof typeof MESSAGES]);
    return !cfg.controls.autoSubmit && !cfg.controls.clearOnWrong;
  }, [cfg]);

  const onSubmitPath = useCallback((path: number[]): boolean => {
    const s = useGame.getState();
    if (!s.board || !s.lexicon) return false;
    if (path.length === 0) return false;
    const pattern = pathPattern(s.board, path);
    if (pattern.includes('*')) {
      const found = new Set(s.live[s.activeSeat()].found.map((f) => f.word));
      const opts = expandWild(s.board, path, (w) => s.lexicon!.has(w));
      const fresh = opts.filter((w) => !found.has(w));
      if (fresh.length === 1) return doSubmit(fresh[0], path);
      if (fresh.length > 1) { setWild({ path, options: fresh.slice(0, 12) }); return true; }
      return doSubmit(opts[0] ?? pattern.replace(/\*/g, 'a'), path);
    }
    return doSubmit(pattern, path);
  }, [doSubmit]);

  const onProblem = useCallback((p: Exclude<PathProblem, null>) => {
    setFloat({ text: PROBLEM_TEXT[p], kind: 'info', key: Date.now() });
  }, []);

  const typeSubmit = () => {
    const w = typed.trim().toLowerCase();
    setTyped('');
    if (!w || !board) return;
    if (!/^[a-z]+$/.test(w)) { setFloat({ text: 'Please use letters A–Z.', kind: 'info', key: Date.now() }); return; }
    const path = g.words.get(w)?.[0] ?? findWordPath(board, w, cfg.board);
    if (!path) { sound.wrong(); setFloat({ text: "We can't find this word on the board.", kind: 'bad', key: Date.now() }); return; }
    doSubmit(w, path);
  };

  const askHint = () => {
    const r = g.useHint(seat);
    if (r.message) { setHintText(r.message); ui.toast(r.message, 'info'); }
    if (r.hint) setHintText(r.hint.text);
  };

  const openRules = () => { g.pause('rules'); ui.openHowTo(); };
  useEffect(() => {
    // resume after the rules window closes (only if rules paused it)
    if (!ui.howTo && useGame.getState().paused === 'rules') useGame.getState().resume();
  }, [ui.howTo]);

  // keyboard: Escape pauses (when not inside an input)
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !ui.howTo && playing && !(e.target as HTMLElement).closest('input,textarea,.board')) g.pause('pause');
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [playing, ui.howTo]);

  if (!cfg) return null;

  // ---- derived display ----
  const currentWord = board && current.length ? pathPattern(board, current).toUpperCase().replace(/\*/g, '?') : '';
  const currentPts = currentWord && !currentWord.includes('?') ? baseScore(currentWord.toLowerCase(), cfg) : null;
  const liveOk = cfg.controls.liveCheck && currentWord && !currentWord.includes('?') && g.lexicon?.has(currentWord.toLowerCase());
  const myWords = [...me.found].sort((a, b) => (sortBy === 'time' ? b.t - a.t : sortBy === 'points' ? b.points - a.points : b.word.length - a.word.length));
  const best = me.found.reduce((m, w) => (w.points > (m?.points ?? -1) ? w : m), null as null | (typeof me.found)[number]);
  const longest = me.found.reduce((m, w) => (w.word.length > (m?.word.length ?? 0) ? w : m), null as null | (typeof me.found)[number]);
  const cpu = cfg.mode === 'computer' ? computerDisplay(cfg) : null;
  const opp = g.live[other];
  const hideOpp = cfg.mode === 'friend' && !isTB && cfg.friend.hideOpponentScore;
  const hint = g.hint?.seat === seat ? g.hint.hint : null;
  const hintsLeft = cfg.hints.perRound < 0 ? '∞' : Math.max(0, cfg.hints.perRound - me.hintsUsed);
  const presetName = PRESETS.find((p) => p.id === cfg.preset)?.name ?? 'Custom Game';
  const modeLabel = cfg.mode === 'computer' ? `vs ${cpu!.name} (${cpu!.tag})` : cfg.mode === 'practice' ? 'Practice' : STYLE_NAMES[cfg.friend.style];
  const sec = Math.ceil(timeLeft / 1000);
  const timerCls = !Number.isFinite(timeLeft) ? '' : sec <= 10 ? 'danger' : sec <= 30 && !isTB ? 'warn' : '';
  const prevScores = g.rounds.reduce((a, r) => [a[0] + roundScore(r.players[0]), a[1] + roundScore(r.players[1])], [0, 0]);
  const showCpuWords = cfg.computer.showWords;
  const boardHidden = phase === 'handoff' || phase === 'loading' || !!g.paused || phase === 'roundOver';

  const playerCard = (s: 0 | 1, isMe: boolean) => {
    const l = g.live[s];
    const st = seats[s];
    const isCpu = st.kind === 'computer';
    const hidden = !isMe && (hideOpp || (isCpu && !cfg.computer.showScore));
    const active = isTB ? g.tb?.active === s : cfg.mode === 'friend' ? seat === s : true;
    return (
      <div className={`player-card ${active ? 'active' : ''}`} style={{ ['--pc' as string]: st.color }}>
        <div className="pc-head"><span className="pc-icon" aria-hidden>{st.icon}</span><b>{st.name}</b>{active && isTB && <span className="chip">Your turn</span>}</div>
        <div className="pc-score" aria-label={`${st.name} score`}>{hidden ? '???' : liveScore(l)}</div>
        <div className="pc-stats">
          <span>Words: {hidden && !isCpu ? '?' : l.found.length}</span>
          {isMe && <span>Best: {best ? `${best.word.toUpperCase()} (${best.points})` : '—'}</span>}
          {isMe && <span>Longest: {longest ? longest.word.toUpperCase() : '—'}</span>}
          {isMe && cfg.score.combo.on && <span className={l.combo.count >= 3 ? 'combo-on' : ''}>Combo: {l.combo.count}</span>}
          {g.rounds.length > 0 && cfg.mode !== 'practice' && !hidden && <span>Before this round: {prevScores[s]}</span>}
        </div>
        {isCpu && !isMe && (
          <div className="cpu-status">
            <div className="bar"><i style={{ width: `${Math.min(100, (l.found.length / Math.max(10, g.solveFound * 0.25)) * 100)}%` }} /></div>
            <small>{l.done ? 'Done' : playing ? (l.found.length && Date.now() % 4000 < 1200 ? 'Found a word!' : 'Thinking...') : 'Waiting'}</small>
          </div>
        )}
        {cfg.mode === 'friend' && !isTB && !isMe && <small className="muted">{hideOpp ? 'Score is hidden until the end.' : ''}</small>}
      </div>
    );
  };

  return (
    <div className={`game-screen ${cfg.mode}`}>
      <header className="game-top">
        <div className="gt-left">
          <b className="gt-mode">{modeLabel}</b>
          <small>{presetName}{cfg.time.rounds > 1 || g.roundIndex > 0 ? ` · Round ${g.roundIndex + 1}${cfg.match.rule === 'firstTo' || cfg.match.rule === 'goal' ? '' : ` of ${cfg.time.rounds}`}` : ''}</small>
        </div>
        <div className={`timer ${timerCls}`} role="timer" aria-label="Time left">
          {isTB ? <><small>Turn</small>{fmtTime(timeLeft)}</> : cfg.time.roundSec ? <><small>Time left</small>{fmtTime(timeLeft)}</> : <><small>Time</small>{fmtTime(me.playMs)}</>}
        </div>
        <div className="gt-right">
          <Btn small onClick={openRules} title="How to Play">❓ <span className="hide-sm">How to Play</span></Btn>
          <Btn small onClick={() => { if (!g.pause('pause')) ui.toast('No pauses left.', 'info'); }} disabled={!playing} title="Pause">⏸ <span className="hide-sm">Pause</span></Btn>
          <Btn small onClick={() => setQuickSettings(true)} title="Settings">⚙ <span className="hide-sm">Settings</span></Btn>
          <Btn small onClick={() => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.().catch(() => {}); }} title="Full Screen">⛶</Btn>
        </div>
      </header>

      <div className="game-main">
        <aside className="side left">
          {playerCard(seat, true)}
          {isTB && playerCard(other, false)}
          {!isTB && cfg.mode !== 'practice' && <div className="mobile-only">{playerCard(other, false)}</div>}
        </aside>

        <section className="center">
          <div className={`current-word ${liveOk ? 'ok' : ''}`} aria-live="off">
            {cfg.controls.preview && currentWord ? (<>
              <span className="cw-letters">{currentWord.split('').join(' ')}</span>
              {currentPts !== null && current.length > 0 && <span className="cw-points">+{currentPts} {currentPts === 1 ? 'point' : 'points'}</span>}
              {liveOk && <span className="cw-check" aria-label="in our word list">✓</span>}
            </>) : <span className="cw-empty">{playing ? (isTB ? `${seats[seat].name}: find one word` : cfg.controls.autoSubmit ? 'Hold a letter and move.' : 'Choose letters, then press Submit.') : ' '}</span>}
          </div>
          {float && <div key={float.key} className={`float float-${float.kind}`}>{float.text}{float.sub && <small>{float.sub}</small>}</div>}
          {wild && (
            <div className="wild-pick" role="dialog" aria-label="Choose a word">
              <span>Which word?</span>
              {wild.options.map((w) => <Btn key={w} small kind="primary" onClick={() => { const p = wild.path; setWild(null); pathRef.current?.clear(); doSubmit(w, p); }}>{w.toUpperCase()}</Btn>)}
              <Btn small onClick={() => { setWild(null); pathRef.current?.clear(); }}>Cancel</Btn>
            </div>
          )}
          <div className="board-area">
            {board && (
              <BoardView
                board={board} rules={rules} interactive={playing && !wild && seats[seat].kind === 'human'} hidden={boardHidden}
                input={settings.controls.input} autoSubmit={cfg.controls.autoSubmit && settings.controls.input === 'drag'}
                sensitivity={settings.controls.touchSensitivity} lineThickness={settings.controls.lineThickness}
                highlight={hint?.highlight} hintPath={hint?.path} flash={flash} letterTilesActive={usesLetterPoints(cfg)}
                tileValues={{ gold: cfg.tiles.goldPoints, time: cfg.tiles.timeSec }}
                onPath={setCurrent} onSubmit={onSubmitPath} onProblem={onProblem} pathRef={pathRef}
              />
            )}
            {phase === 'loading' && <div className="overlay"><div className="spinner" /><p>Getting your board ready...</p></div>}
            {phase === 'countdown' && !g.paused && (
              <div className="overlay countdown"><span key={Math.ceil((g.countdownMs - 800) / 1000)}>{g.countdownMs > 800 ? Math.ceil((g.countdownMs - 800) / 1000) : 'GO!'}</span></div>
            )}
            {playing && Number.isFinite(timeLeft) && sec <= 5 && sec > 0 && <div className="last-seconds" key={sec}>{sec}</div>}
          </div>
          {hintText && <div className="hint-bar" role="status">💡 {hintText}</div>}
          <div className="actions">
            {cfg.hints.perRound !== 0 && <Btn onClick={askHint} disabled={!playing}>💡 Hint <small>({hintsLeft})</small></Btn>}
            <Btn onClick={() => pathRef.current?.clear()} disabled={!playing}>Clear</Btn>
            {(!cfg.controls.autoSubmit || settings.controls.input !== 'drag') && <Btn kind="primary" onClick={() => pathRef.current?.submit()} disabled={!playing}>Submit</Btn>}
            {isTB && <Btn kind="ghost" onClick={() => g.passTurn()} disabled={!playing}>Pass</Btn>}
            {(cfg.time.roundSec === 0 || cfg.mode === 'practice') && !isTB && <Btn kind="ghost" onClick={() => g.endTurn()} disabled={!playing}>End Round</Btn>}
            {isTB && cfg.mode === 'friend' && <Btn kind="ghost" onClick={() => g.endTurn()} disabled={!playing}>End Game</Btn>}
            <Btn className="show-sm" onClick={() => setShowWords(true)}>Words ({me.found.length})</Btn>
          </div>
          {cfg.controls.typeWord && (
            <form className="type-word" onSubmit={(e) => { e.preventDefault(); typeSubmit(); }}>
              <input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Type a word" aria-label="Type a word" disabled={!playing} autoCapitalize="off" autoComplete="off" />
              <Btn type="submit" kind="primary" small disabled={!playing}>Play</Btn>
            </form>
          )}
          {!g.solveComplete && phase === 'playing' && g.solveFound > 0 && <small className="muted solving">Finding words... {g.solveFound.toLocaleString()} so far</small>}
        </section>

        <aside className={`side right ${showWords ? 'drawer-open' : ''}`}>
          {!isTB && cfg.mode !== 'practice' && playerCard(other, false)}
          {isTB && (
            <div className="panel words-panel">
              <h3>Played Words</h3>
              <ul className="word-list">{[...(g.tb?.used ?? [])].reverse().map((w) => <li key={w}><span>{w.toUpperCase()}</span></li>)}</ul>
            </div>
          )}
          <div className="panel words-panel">
            <div className="wp-head">
              <h3>Your Words <small>({me.found.length})</small></h3>
              <Seg value={sortBy} onChange={setSortBy} label="Sort" options={[{ value: 'time', label: 'New' }, { value: 'points', label: 'Pts' }, { value: 'length', label: 'Len' }]} />
            </div>
            <ul className="word-list">
              {myWords.map((w) => <li key={w.word}><span>{w.word.toUpperCase()}</span><b>+{w.points}</b></li>)}
              {!myWords.length && <li className="muted">No words yet.</li>}
            </ul>
          </div>
          {cfg.mode === 'computer' && showCpuWords && (
            <div className="panel words-panel">
              <h3>{cpu!.name}'s Words <small>({opp.found.length})</small></h3>
              <ul className="word-list">{[...opp.found].reverse().map((w) => <li key={w.word}><span>{w.word.toUpperCase()}</span><b>+{w.points}</b></li>)}</ul>
            </div>
          )}
          <Btn className="show-sm" onClick={() => setShowWords(false)}>Close</Btn>
        </aside>
      </div>

      {/* hand-over screen: the next player can't see anything from the last player */}
      {phase === 'handoff' && board && (
        <div className="fullscreen-card">
          {g.turn === 1 ? (<>
            <h2>{seats[g.order[0]].name} is done!</h2>
            <p>Pass the device to {seats[g.order[1]].name}.</p>
          </>) : (<>
            <h2>{seats[g.order[0]].name}, get ready!</h2>
            <p>{g.roundIndex === 0 ? 'You go first.' : `Round ${g.roundIndex + 1}. You go first this time.`}</p>
          </>)}
          <p className="muted">Don't look at the board during your friend's turn.</p>
          <div className="row gap center">
            <Btn kind="primary" onClick={() => g.ready()}>I'm Ready</Btn>
            <Btn onClick={() => ui.openHowTo('friend')}>How to Play</Btn>
          </div>
        </div>
      )}

      {phase === 'roundOver' && (
        <div className="fullscreen-card">
          <h2>Round {g.roundIndex + 1} is over</h2>
          <table className="table">
            <thead><tr><th></th><th>This round</th><th>Total</th></tr></thead>
            <tbody>
              {[0, 1].map((s) => {
                const r = g.rounds[g.rounds.length - 1]?.players[s];
                return <tr key={s}><td>{seats[s].icon} {seats[s].name}</td><td>{r ? roundScore(r) : 0}</td><td>{g.decision?.totals[s] ?? 0}</td></tr>;
              })}
            </tbody>
          </table>
          {g.decision?.extraRound && <p className="gold-text">It's a tie! Extra round!</p>}
          <div className="row gap center"><Btn kind="primary" onClick={() => g.nextRound()}>Next Round</Btn><Btn onClick={() => ui.openHowTo('settings')}>How to Play</Btn></div>
        </div>
      )}

      {g.paused && (
        <div className="fullscreen-card">
          <h2>{g.paused === 'resume' ? 'Welcome back!' : g.paused === 'away' ? 'Game paused' : g.paused === 'rules' ? 'Reading the rules' : 'Game paused'}</h2>
          <p>{cfg.mode === 'computer' ? 'The computer is paused too.' : 'The clock is stopped.'}</p>
          <div className="col gap">
            <Btn kind="primary" onClick={() => g.resume()}>{g.paused === 'resume' || g.paused === 'away' ? 'Continue' : 'Resume'}</Btn>
            <Btn onClick={() => ui.openHowTo()}>How to Play</Btn>
            <Btn onClick={() => { g.quit(); ui.toast('Your game is saved.', 'ok'); ui.go({ id: 'menu' }); }}>Save & Quit</Btn>
          </div>
        </div>
      )}

      {quickSettings && <QuickSettings onClose={() => setQuickSettings(false)} />}
    </div>
  );
}

/** In-game settings: only things that don't change the rules (fair for everyone). */
function QuickSettings({ onClose }: { onClose: () => void }) {
  const s = useApp((x) => x.settings);
  const set = useApp((x) => x.setSettings);
  const paused = useRef(useGame.getState().pause('rules'));
  useEffect(() => () => { if (paused.current && useGame.getState().paused === 'rules') useGame.getState().resume(); }, []);
  return (
    <Modal title="Settings" onClose={onClose}>
      <p className="muted">You can change looks and sound now. Game rules stay the same until the game ends.</p>
      <Toggle label="Mute All" value={s.sound.mute} onChange={(v) => set((x) => { x.sound.mute = v; })} />
      <Toggle label="Sound Effects" value={s.sound.effects} onChange={(v) => set((x) => { x.sound.effects = v; })} />
      <Toggle label="Timer Sounds" value={s.sound.timer} onChange={(v) => set((x) => { x.sound.timer = v; })} />
      <label className="row-field"><span className="field-label">Theme</span>
        <select value={s.look.theme} onChange={(e) => set((x) => { x.look.theme = e.target.value as typeof x.look.theme; })}>
          {THEMES.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
      </label>
      <label className="row-field"><span className="field-label">Controls</span>
        <Seg value={s.controls.input} onChange={(v) => set((x) => { x.controls.input = v; })} options={[{ value: 'drag', label: 'Drag' }, { value: 'click', label: 'Click' }, { value: 'keyboard', label: 'Keyboard' }]} />
      </label>
      <Toggle label="Reduce Motion" value={s.a11y.reduceMotion} onChange={(v) => set((x) => { x.a11y.reduceMotion = v; })} />
      <Toggle label="Large Letters" value={s.a11y.largeLetters} onChange={(v) => set((x) => { x.a11y.largeLetters = v; })} />
    </Modal>
  );
}

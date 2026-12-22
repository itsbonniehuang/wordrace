/** Game results: winner, stats, comparison, every word on the board, path replay and learning. */
import { useEffect, useMemo, useState } from 'react';
import { Btn, Screen, Tabs, VirtualList, fmtTime } from '../components/ui';
import { useGame } from '../state/game';
import { useApp, uid } from '../state/app';
import { useUI } from '../state/ui';
import { engine } from '../services/engine';
import { roundScore, sharedBreakdown, type RoundRecord } from '../game/match';
import { baseScore } from '../game/scoring';
import { WordDetail } from '../learning/WordDetail';
import { boardMasterCheck, isCasual } from '../state/progress';
import { encodeBoard, type Board } from '../game/board';
import { computeStats } from '../game/generator';

type Tab = 'mine' | 'opp' | 'shared' | 'missed' | 'all' | 'best';
type Sort = 'points' | 'length' | 'az';
type Filter = 'none' | 'common' | 'easy' | 'long' | 'new';

export function ResultsScreen() {
  const g = useGame();
  const app = useApp();
  const ui = useUI();
  const [roundIdx, setRoundIdx] = useState(Math.max(0, g.rounds.length - 1));
  const [tab, setTab] = useState<Tab>('mine');
  const [sort, setSort] = useState<Sort>('points');
  const [filter, setFilter] = useState<Filter>('none');
  const [q, setQ] = useState('');
  const [sel, setSel] = useState<string | null>(null);
  const [roundWords, setRoundWords] = useState<{ idx: number; words: Map<string, number[][]>; complete: boolean } | null>(null);
  const [listH, setListH] = useState(420);
  const cfg = g.cfg;

  useEffect(() => { engine.loadDefs(); const h = () => setListH(Math.max(260, Math.min(560, window.innerHeight - 380))); h(); window.addEventListener('resize', h); return () => window.removeEventListener('resize', h); }, []);

  const round: RoundRecord | undefined = g.rounds[roundIdx];
  const isLast = roundIdx === g.rounds.length - 1;
  // all words for the chosen round: the live solver result for the last round, re-solved for older ones
  useEffect(() => {
    if (!round?.board || isLast) return;
    const id = engine.prepare(cfg, g.customList, round.board, round.board.seed ?? 'r', {
      onSolved: (words, complete) => setRoundWords({ idx: roundIdx, words, complete }),
    });
    return () => engine.cancel(id);
  }, [roundIdx]);
  const allWords = isLast ? g.words : roundWords?.idx === roundIdx ? roundWords.words : new Map<string, number[][]>();
  const complete = isLast ? g.solveComplete : roundWords?.idx === roundIdx ? roundWords.complete : false;
  const board: Board | null = round?.board ?? g.board;

  const casual = isCasual(g);
  const p0 = round?.players[0];
  const p1 = round?.players[1];
  const two = cfg?.mode !== 'practice';
  const lvl = (w: string) => g.lexicon?.level(w) ?? 80;

  useEffect(() => {
    if (p0 && complete) boardMasterCheck(new Set(p0.words.map((w) => w.word)).size, allWords.size, complete, casual);
  }, [complete, roundIdx]);

  const lists = useMemo(() => {
    const mine = p0?.words.map((w) => w.word) ?? [];
    const opp = p1?.words.map((w) => w.word) ?? [];
    const sh = sharedBreakdown(mine, opp);
    const mineSet = new Set(mine);
    const missed = [...allWords.keys()].filter((w) => !mineSet.has(w));
    const all = [...allWords.keys()];
    const best = [...all].sort((a, b) => baseScore(b, cfg) - baseScore(a, cfg) || b.length - a.length).slice(0, 50);
    return { mine, opp, shared: sh.both, missed, all, best, onlyMine: sh.onlyA, onlyOpp: sh.onlyB };
  }, [round, allWords]);

  if (!cfg || !round || !p0 || !p1) {
    return <Screen title="Game Over!" onBack={() => ui.go({ id: 'menu' })}><p>No game to show.</p></Screen>;
  }

  const d = g.decision;
  const me = 0;
  const winner = d?.winner;
  const headline = !two ? 'GOOD GAME!' : winner === null || winner === undefined ? "IT'S A TIE!" : cfg.mode === 'computer' ? (winner === me ? 'YOU WIN!' : 'GOOD GAME!') : `${g.seats[winner].name.toUpperCase()} WINS!`;
  const won = two && winner === me && cfg.mode === 'computer';

  const pts = (p: typeof p0, w: string) => p.words.find((x) => x.word === w)?.points;
  const statsOf = (p: typeof p0) => {
    const words = p.words;
    const best = words.reduce((m, w) => (w.points > (m?.points ?? -1) ? w : m), null as null | (typeof words)[number]);
    const longest = words.reduce((m, w) => (w.word.length > (m?.word.length ?? 0) ? w : m), null as null | (typeof words)[number]);
    return {
      score: roundScore(p), words: words.length, best, longest, avg: words.length ? words.reduce((a, w) => a + w.word.length, 0) / words.length : 0,
      combo: p.bestCombo, wpm: p.playMs > 0 ? (words.length / p.playMs) * 60000 : 0, time: p.playMs,
    };
  };
  const s0 = statsOf(p0), s1 = statsOf(p1);
  const totals = d?.totals ?? [s0.score, s1.score];
  const wb = app.wordbook;

  const base = tab === 'mine' ? lists.mine : tab === 'opp' ? lists.opp : tab === 'shared' ? lists.shared : tab === 'missed' ? lists.missed : tab === 'best' ? lists.best : lists.all;
  let shown = base.filter((w) => !q || w.includes(q.toLowerCase()));
  if (filter === 'common') shown = shown.filter((w) => lvl(w) <= 35);
  if (filter === 'easy') shown = shown.filter((w) => lvl(w) <= 20);
  if (filter === 'long') shown = shown.filter((w) => w.length >= 7);
  if (filter === 'new') shown = shown.filter((w) => !wb[w]?.timesFound);
  if (tab !== 'best') shown = [...shown].sort((a, b) => (sort === 'az' ? (a < b ? -1 : 1) : sort === 'length' ? b.length - a.length || (a < b ? -1 : 1) : (pts(p0, b) ?? baseScore(b, cfg)) - (pts(p0, a) ?? baseScore(a, cfg)) || b.length - a.length));

  const selPoints = sel ? (pts(p0, sel) ?? pts(p1, sel)) : undefined;
  const selPaths = sel ? (() => {
    const own = p0.words.find((w) => w.word === sel)?.path ?? p1.words.find((w) => w.word === sel)?.path;
    const others = allWords.get(sel) ?? [];
    const list = own ? [own, ...others.filter((p) => p.join() !== own.join())] : others;
    return list.length ? list : undefined;
  })() : undefined;
  const totalLabel = complete ? `${allWords.size.toLocaleString()}` : `${allWords.size.toLocaleString()} so far`;
  const foundShare = allWords.size ? Math.round((new Set(lists.mine).size / allWords.size) * 100) : 0;
  const oppName = g.seats[1].name;
  const replayBoard = () => {
    if (!board) return;
    useGame.getState().start(cfg, g.seats, { board: { ...board }, customList: g.customList, replay: true });
    ui.go({ id: 'game' });
  };
  const playAgain = () => {
    const c = { ...cfg, board: { ...cfg.board } };
    useGame.getState().start(c, g.seats, { board: cfg.board.customBoardId && board ? board : null, customList: g.customList });
    ui.go({ id: 'game' });
  };
  const saveBoard = () => {
    if (!board) return;
    app.saveBoard({ id: uid(), name: `Board ${new Date().toLocaleString()}`, board: { ...board }, created: Date.now() });
    ui.toast('Board saved in My Boards.', 'ok');
  };
  const copyCode = async () => {
    if (!board) return;
    const text = encodeBoard(board);
    try { await navigator.clipboard.writeText(text); ui.toast('Board code copied.', 'ok'); } catch { ui.showText('Board Code', text); }
  };
  const stats = board && complete ? computeStats(allWords, board, cfg, lvl, complete) : null;

  return (
    <Screen title="Game Over!" onBack={() => ui.go({ id: 'menu' })} className="results">
      {won && <div className="confetti" aria-hidden>{Array.from({ length: 40 }, (_, i) => <i key={i} style={{ left: `${(i * 37) % 100}%`, animationDelay: `${(i % 10) * 0.12}s`, background: ['#43D9B8', '#FFD166', '#54B8FF', '#FF7070'][i % 4] }} />)}</div>}
      <div className="res-head">
        <h2 className="headline">{headline}</h2>
        {d?.reason && two && <p className="muted">{d.reason}</p>}
        {g.replay && <p className="chip">Replay — not used for your stats</p>}
        {two && (
          <div className="final-scores">
            {[0, 1].map((s) => (
              <div key={s} className={`fs ${winner === s ? 'win' : ''}`} style={{ ['--pc' as string]: g.seats[s].color }}>
                <span className="pc-icon">{g.seats[s].icon}</span><b>{g.seats[s].name}</b><span className="fs-score">{totals[s]}</span>
                {(d?.roundWins && cfg.time.rounds > 1) && <small>{d.roundWins[s]} round{d.roundWins[s] === 1 ? '' : 's'} won</small>}
              </div>
            ))}
          </div>
        )}
      </div>

      {g.rounds.length > 1 && (
        <div className="row gap wrap center">
          {g.rounds.map((r, i) => <Btn key={i} small kind={i === roundIdx ? 'primary' : 'plain'} onClick={() => { setRoundIdx(i); setSel(null); }}>Round {i + 1}</Btn>)}
        </div>
      )}

      <div className="res-grid">
        <div className="panel">
          <h3>{two ? 'Game Stats' : 'Your Stats'}</h3>
          <p className="big-line">You found <b>{new Set(lists.mine).size}</b> of <b>{totalLabel}</b> words.</p>
          <div className="bar big"><i style={{ width: `${foundShare}%` }} /></div>
          <table className="table">
            <thead>{two && <tr><th></th><th>{g.seats[0].name}</th><th>{oppName}</th></tr>}</thead>
            <tbody>
              {[
                ['Score', s0.score, s1.score],
                ['Words', s0.words, s1.words],
                ['Best Word', s0.best ? `${s0.best.word.toUpperCase()} (${s0.best.points})` : '—', s1.best ? `${s1.best.word.toUpperCase()} (${s1.best.points})` : '—'],
                ['Longest Word', s0.longest ? `${s0.longest.word.toUpperCase()} (${s0.longest.word.length})` : '—', s1.longest ? `${s1.longest.word.toUpperCase()} (${s1.longest.word.length})` : '—'],
                ['Average Word Length', s0.avg.toFixed(1), s1.avg.toFixed(1)],
                ...(cfg.score.combo.on ? [['Best Combo', s0.combo, s1.combo]] : []),
                ['Words per Minute', s0.wpm.toFixed(1), s1.wpm.toFixed(1)],
                ['Time Played', fmtTime(Math.floor(s0.time / 1000) * 1000), fmtTime(Math.floor(s1.time / 1000) * 1000)],
              ].map(([label, a, b]) => <tr key={String(label)}><td>{label}</td><td>{a}</td>{two && <td>{b}</td>}</tr>)}
            </tbody>
          </table>
          {(p0.sharedRemoved?.length || p0.uniqueBonus) ? <p className="muted">Same-word rule: {p0.sharedRemoved?.length ? `${p0.sharedRemoved.length} shared words took away points. ` : ''}{p0.uniqueBonus ? `+${p0.uniqueBonus} for unique words.` : ''}</p> : null}
          {stats && (
            <details>
              <summary>About this board</summary>
              <table className="table small"><tbody>
                <tr><td>Total Words</td><td>{stats.totalWords}</td></tr>
                <tr><td>Common Words</td><td>{stats.commonWords}</td></tr>
                <tr><td>Long Words (7+)</td><td>{stats.longWords}</td></tr>
                <tr><td>Longest Word</td><td>{stats.longest.toUpperCase()}</td></tr>
                <tr><td>Possible Score</td><td title="Base points only. Bonuses and combos are not added.">{stats.possibleScore} (base points)</td></tr>
              </tbody></table>
            </details>
          )}
          <div className="res-actions">
            <Btn kind="primary" onClick={playAgain}>Play Again</Btn>
            <Btn onClick={replayBoard}>Same Board</Btn>
            <Btn onClick={() => { const c = { ...cfg, board: { ...cfg.board, customBoardId: null, type: cfg.board.type === 'custom' ? 'balanced' as const : cfg.board.type } }; useGame.getState().start(c, g.seats, { customList: g.customList }); ui.go({ id: 'game' }); }}>New Board</Btn>
            <Btn onClick={() => ui.go({ id: 'setup', mode: cfg.mode })}>Change Settings</Btn>
            <Btn onClick={() => ui.go({ id: 'wordbook' })}>Review Words</Btn>
            <Btn onClick={saveBoard}>Save Board</Btn>
            <Btn onClick={copyCode}>Copy Board Code</Btn>
            <Btn onClick={() => ui.go({ id: 'menu' })}>Main Menu</Btn>
          </div>
        </div>

        <div className="panel words-browser">
          <Tabs value={tab} onChange={(t) => { setTab(t); setSel(null); }} tabs={[
            { id: 'mine', label: `Your Words (${lists.mine.length})` },
            ...(two ? [{ id: 'opp' as Tab, label: `${oppName}'s Words (${lists.opp.length})` }, { id: 'shared' as Tab, label: `Both Found (${lists.shared.length})` }] : []),
            { id: 'missed', label: `Missed (${lists.missed.length})` },
            { id: 'all', label: `All Words (${totalLabel})` },
            { id: 'best', label: 'Best Words' },
          ]} />
          {two && tab === 'shared' && <p className="muted small">Only you: {lists.onlyMine.length} · Only {oppName}: {lists.onlyOpp.length}</p>}
          <div className="row gap wrap filters">
            <input className="grow" placeholder="Search Words" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search Words" />
            {tab !== 'best' && <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort">
              <option value="points">Sort by Points</option><option value="length">Sort by Length</option><option value="az">Sort A–Z</option>
            </select>}
            <select value={filter} onChange={(e) => setFilter(e.target.value as Filter)} aria-label="Filter">
              <option value="none">All</option><option value="common">Common Words</option><option value="easy">Easy Words</option><option value="long">Long Words</option><option value="new">New Words</option>
            </select>
          </div>
          {tab === 'best' && <p className="muted small">Base points for each word alone. Bonuses and combos are not added, so this is not a score you can always get.</p>}
          {!complete && (tab === 'all' || tab === 'missed') && <p className="muted small">Finding words... Words found so far: {allWords.size.toLocaleString()}</p>}
          <div className="wb-split">
            <VirtualList items={shown} rowHeight={40} height={listH} empty={tab === 'mine' ? 'You found no words this time.' : 'No words here.'}
              render={(w) => {
                const mine = lists.mine.includes(w);
                const theirs = two && lists.opp.includes(w);
                return (
                  <button className={`word-row ${sel === w ? 'on' : ''}`} onClick={() => setSel(w)}>
                    <span className="wr-word">{w.toUpperCase()}</span>
                    <span className="wr-tags">
                      {mine && tab !== 'mine' && <i className="tag you" title="You found it">You</i>}
                      {theirs && tab !== 'opp' && <i className="tag opp" title={`${oppName} found it`}>{cfg.mode === 'computer' ? 'CPU' : 'P2'}</i>}
                      {lvl(w) <= 35 && <i className="tag" title="Common word">common</i>}
                    </span>
                    <b>+{pts(tab === 'opp' ? p1 : p0, w) ?? pts(p1, w) ?? baseScore(w, cfg)}</b>
                  </button>
                );
              }} />
            <div className="detail">
              {sel ? <WordDetail word={sel} points={selPoints ?? baseScore(sel, cfg)} pointsNote={selPoints === undefined ? 'Base points for this word.' : undefined}
                board={board} paths={selPaths} cfg={cfg} source={lists.mine.includes(sel) ? 'mine' : lists.opp.includes(sel) ? 'opponent' : 'missed'} />
                : <p className="muted">Click a word to see its path and meaning.</p>}
            </div>
          </div>
        </div>
      </div>
    </Screen>
  );
}

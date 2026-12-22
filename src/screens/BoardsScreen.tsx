/** My Boards (saved + shared boards) and the Board Editor with analysis. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Btn, Modal, Num, Screen, Toggle, VirtualList } from '../components/ui';
import { useApp, uid, type SavedBoard } from '../state/app';
import { useUI } from '../state/ui';
import { boardToGrid, cellLabel, decodeBoard, encodeBoard, parseLetterGrid, type Board, type Cell, type Special } from '../game/board';
import { defaultConfig, configFromPreset } from '../game/config';
import { engine } from '../services/engine';
import { downloadText, pickFile, isObj } from '../services/storage';
import { Rng } from '../game/rng';
import type { BoardStats } from '../game/generator';
import { baseScore } from '../game/scoring';
import { WordDetail } from '../learning/WordDetail';

function MiniBoard({ b }: { b: Board }) {
  return (
    <div className="mini-board" style={{ gridTemplateColumns: `repeat(${b.w}, 1fr)` }} aria-hidden>
      {b.cells.slice(0, 144).map((c, i) => <span key={i} className={c.s ? `sp-${c.s}` : ''}>{c.t === '#' ? '' : cellLabel(c)}</span>)}
    </div>
  );
}

const validBoard = (b: unknown): b is Board => isObj(b) && typeof b.w === 'number' && typeof b.h === 'number' && Array.isArray(b.cells) && b.cells.length === b.w * b.h
  && b.cells.every((c: unknown) => isObj(c) && typeof c.t === 'string' && /^(qu|[a-z*#])$/.test(c.t as string));

export function BoardsScreen() {
  const ui = useUI();
  const app = useApp();
  const [rename, setRename] = useState<SavedBoard | null>(null);
  const [name, setName] = useState('');
  const importBoards = async () => {
    const txt = await pickFile('.json,.txt');
    if (!txt) return;
    try {
      const code = decodeBoard(txt.trim());
      if (code) { app.saveBoard({ id: uid(), name: 'Imported board', board: code, created: Date.now() }); ui.toast('Board added.', 'ok'); return; }
      const d = JSON.parse(txt);
      const list = Array.isArray(d?.boards) ? d.boards : d?.board ? [d] : [];
      let n = 0;
      for (const x of list) if (validBoard(x.board) && x.board.w <= 12 && x.board.h <= 12) { app.saveBoard({ id: uid(), name: String(x.name ?? 'Imported board').slice(0, 40), board: x.board, created: Date.now() }); n++; }
      if (!n) throw new Error();
      ui.toast(`${n} board${n > 1 ? 's' : ''} added.`, 'ok');
    } catch { ui.toast("We couldn't open this board.", 'bad'); }
  };
  const play = (b: SavedBoard) => {
    const c = app.lastConfig.computer ?? configFromPreset('classic', 'computer');
    app.rememberConfig('computer', { ...c, board: { ...c.board, type: 'custom', customBoardId: b.id, width: b.board.w, height: b.board.h } });
    ui.go({ id: 'setup', mode: 'computer' });
  };
  return (
    <Screen title="My Boards" onBack={ui.back} actions={<>
      <Btn small kind="primary" onClick={() => ui.go({ id: 'editor' })}>+ New Board</Btn>
      <Btn small onClick={importBoards}>Import Board</Btn>
      {app.boards.length > 0 && <Btn small onClick={() => downloadText('word-race-boards.json', JSON.stringify({ app: 'WORD RACE', boards: app.boards }, null, 1), 'application/json')}>Export All</Btn>}
    </>}>
      {!app.boards.length && <p className="lead center">You have no boards yet. Make your own board, or save a board after a game.</p>}
      <div className="board-cards">
        {[...app.boards].sort((a, b) => (+!!b.favorite - +!!a.favorite) || b.created - a.created).map((b) => (
          <div key={b.id} className="panel board-card">
            <MiniBoard b={b.board} />
            <div className="bc-info"><b>{b.favorite ? '★ ' : ''}{b.name}</b><small>{b.board.w} × {b.board.h} · {new Date(b.created).toLocaleDateString()}</small></div>
            <div className="row gap wrap">
              <Btn small kind="primary" onClick={() => play(b)}>Play</Btn>
              <Btn small onClick={() => ui.go({ id: 'editor', boardId: b.id })}>Edit</Btn>
              <Btn small onClick={() => { setRename(b); setName(b.name); }}>Rename</Btn>
              <Btn small onClick={() => app.saveBoard({ ...b, id: uid(), name: `${b.name} (copy)`, created: Date.now() })}>Duplicate</Btn>
              <Btn small onClick={() => app.saveBoard({ ...b, favorite: !b.favorite })}>{b.favorite ? 'Unfavorite' : 'Favorite'}</Btn>
              <Btn small onClick={() => downloadText(`${b.name.replace(/[^\w-]+/g, '_')}.json`, JSON.stringify({ app: 'WORD RACE', name: b.name, board: b.board, code: encodeBoard(b.board) }, null, 1), 'application/json')}>Export</Btn>
              <Btn small kind="danger" onClick={async () => { if (await ui.ask(`Delete "${b.name}"?`, { danger: true })) app.deleteBoard(b.id); }}>Delete</Btn>
            </div>
          </div>
        ))}
      </div>
      {rename && (
        <Modal title="Rename Board" onClose={() => setRename(null)} footer={<Btn kind="primary" onClick={() => { app.saveBoard({ ...rename, name: name.trim().slice(0, 40) || rename.name }); setRename(null); }}>Save</Btn>}>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} aria-label="Board name" autoFocus />
        </Modal>
      )}
    </Screen>
  );
}

// ---------------- Editor ----------------
type Tool = 'letter' | 'qu' | 'wild' | 'locked' | Special | 'none';
const EMPTY = '.';
const FREQ = 'eeeeeeeeeeeeaaaaaaaaaiiiiiiiiioooooooonnnnnnrrrrrrttttttllllssssuuuuddddgggbbccmmppffhhvvwwyykjxqz';

export function EditorScreen({ boardId }: { boardId?: string }) {
  const ui = useUI();
  const app = useApp();
  const saved = app.boards.find((b) => b.id === boardId);
  const start: Board = saved?.board ?? { w: 6, h: 6, cells: Array.from({ length: 36 }, () => ({ t: EMPTY })) };
  const [hist, setHist] = useState<{ list: Board[]; i: number }>({ list: [start], i: 0 });
  const board = hist.list[hist.i];
  const [sel, setSel] = useState(0);
  const [tool, setTool] = useState<Tool>('letter');
  const [name, setName] = useState(saved?.name ?? 'My Board');
  const [id] = useState(saved?.id ?? uid());
  const [paste, setPaste] = useState<string | null>(null);
  const [pasteErr, setPasteErr] = useState('');
  const [diag, setDiag] = useState(true);
  const [minLen, setMinLen] = useState(3);
  const [analysis, setAnalysis] = useState<{ stats: BoardStats | null; words: Map<string, number[][]>; complete: boolean; running: boolean } | null>(null);
  const [showWords, setShowWords] = useState(false);
  const [wordSel, setWordSel] = useState<string | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const prepRef = useRef(0);

  const push = (b: Board) => { setHist((h) => ({ list: [...h.list.slice(0, h.i + 1), b].slice(-100), i: Math.min(h.i + 1, 99) })); setAnalysis(null); };
  const setCell = (i: number, fn: (c: Cell) => Cell) => push({ ...board, cells: board.cells.map((c, k) => (k === i ? fn({ ...c }) : c)) });
  const apply = (i: number) => {
    if (tool === 'letter') return;
    setCell(i, (c) => {
      if (tool === 'qu') return { ...c, t: 'qu' };
      if (tool === 'wild') return { t: '*', s: c.s };
      if (tool === 'locked') return { t: '#' };
      if (tool === 'none') { const { s: _s, ...rest } = c; return rest; }
      return c.t === '#' ? c : { ...c, s: c.s === tool ? undefined : tool };
    });
  };
  const resize = (w: number, h: number) => {
    const cells: Cell[] = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) cells.push(x < board.w && y < board.h ? board.cells[y * board.w + x] : { t: EMPTY });
    push({ w, h, cells });
    setSel(0);
  };
  const fill = () => {
    const rng = new Rng(Date.now());
    push({ ...board, cells: board.cells.map((c) => (c.t === EMPTY ? { ...c, t: FREQ[rng.int(FREQ.length)] } : c)) });
  };
  const onKey = (e: React.KeyboardEvent) => {
    const k = e.key;
    const move = (dx: number, dy: number) => { const x = (sel % board.w) + dx, y = Math.floor(sel / board.w) + dy; if (x >= 0 && y >= 0 && x < board.w && y < board.h) setSel(y * board.w + x); };
    if (k === 'ArrowLeft') move(-1, 0); else if (k === 'ArrowRight') move(1, 0); else if (k === 'ArrowUp') move(0, -1); else if (k === 'ArrowDown') move(0, 1);
    else if (/^[a-zA-Z]$/.test(k) && !e.ctrlKey && !e.metaKey) {
      const l = k.toLowerCase();
      setCell(sel, (c) => ({ ...c, t: l === 'q' ? 'qu' : l }));
      if (sel < board.cells.length - 1) setSel(sel + 1);
    } else if (k === '*') setCell(sel, (c) => ({ ...c, t: '*' }));
    else if (k === '#') setCell(sel, () => ({ t: '#' }));
    else if (k === 'Backspace' || k === 'Delete') { setCell(sel, () => ({ t: EMPTY })); if (k === 'Backspace' && sel > 0) setSel(sel - 1); }
    else if ((e.ctrlKey || e.metaKey) && k === 'z') undo();
    else if ((e.ctrlKey || e.metaKey) && k === 'y') redo();
    else return;
    e.preventDefault();
  };
  const undo = () => setHist((h) => ({ ...h, i: Math.max(0, h.i - 1) }));
  const redo = () => setHist((h) => ({ ...h, i: Math.min(h.list.length - 1, h.i + 1) }));
  const empty = board.cells.filter((c) => c.t === EMPTY).length;
  const ready = empty === 0;

  const check = () => {
    if (!ready) { ui.toast('Some squares are empty. Use Fill Empty Squares.', 'info'); return; }
    if (prepRef.current) engine.cancel(prepRef.current);
    const cfg = defaultConfig();
    cfg.board.diagonal = diag; cfg.words.minLen = minLen;
    setAnalysis({ stats: null, words: new Map(), complete: false, running: true });
    prepRef.current = engine.prepare(cfg, null, board, 'editor', {
      onProgress: (found, _d, _t, words) => setAnalysis((a) => ({ stats: a?.stats ?? null, words: words ?? a?.words ?? new Map(), complete: false, running: true })),
      onSolved: (words, complete, stats) => setAnalysis({ stats, words, complete, running: false }),
    });
  };
  useEffect(() => () => { if (prepRef.current) engine.cancel(prepRef.current); }, []);

  const save = (asNew = false) => {
    if (!ready) { ui.toast('Some squares are empty. Use Fill Empty Squares.', 'info'); return; }
    const nid = asNew ? uid() : id;
    app.saveBoard({ id: nid, name: (asNew ? `${name} (copy)` : name).slice(0, 40), board: { ...board, seed: `custom-${nid}` }, created: saved?.created ?? Date.now() });
    ui.toast(asNew ? 'Board copied.' : 'Board saved.', 'ok');
  };
  const notUsed = useMemo(() => {
    if (!analysis?.complete) return [];
    const used = new Set<number>();
    for (const ps of analysis.words.values()) for (const p of ps) for (const c of p) used.add(c);
    return board.cells.map((c, i) => (!used.has(i) && c.t !== '#' ? i : -1)).filter((i) => i >= 0);
  }, [analysis]);
  const cfg = defaultConfig();
  const words = analysis ? [...analysis.words.keys()].sort((a, b) => b.length - a.length || (a < b ? -1 : 1)) : [];
  const cellSize = Math.max(28, Math.min(64, Math.floor(Math.min(560, window.innerWidth - 40) / Math.max(board.w, board.h)) - 6));

  return (
    <Screen title="Board Editor" onBack={ui.back} actions={<Btn small onClick={() => ui.go({ id: 'boards' })}>My Boards</Btn>}>
      <div className="editor">
        <div className="editor-left">
          <label className="row-field"><span className="field-label">Board Name</span><input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} /></label>
          <div className="row gap">
            <Num label="Width" value={board.w} min={2} max={12} onChange={(v) => resize(v, board.h)} />
            <Num label="Height" value={board.h} min={2} max={12} onChange={(v) => resize(board.w, v)} />
          </div>
          <div className="tool-row" role="toolbar" aria-label="Tools">
            {([['letter', 'Type Letters'], ['qu', 'QU'], ['wild', '★ Wild'], ['locked', '🔒 Locked'], ['dl', '2×L'], ['tl', '3×L'], ['dw', '2×W'], ['tw', '3×W'], ['gold', 'Gold'], ['time', 'Time'], ['none', 'No Bonus']] as [Tool, string][]).map(([t, l]) => (
              <button key={t} className={`tool ${tool === t ? 'on' : ''}`} onClick={() => setTool(t)}>{l}</button>
            ))}
          </div>
          <p className="muted small">{tool === 'letter' ? 'Click a square, then type a letter. Arrow keys move. Q makes QU. * = Wild, # = Locked.' : 'Click squares to use this tool.'}</p>
          <div ref={gridRef} className="edit-grid" tabIndex={0} onKeyDown={onKey} style={{ gridTemplateColumns: `repeat(${board.w}, ${cellSize}px)` }} aria-label="Board editor grid">
            {board.cells.map((c, i) => (
              <button key={i} className={`edit-cell ${sel === i ? 'sel' : ''} ${c.s ? `sp-${c.s}` : ''} ${c.t === '#' ? 'locked' : ''} ${notUsed.includes(i) ? 'unused' : ''}`}
                style={{ width: cellSize, height: cellSize, fontSize: cellSize * 0.45 }} onClick={() => { setSel(i); apply(i); gridRef.current?.focus(); }}>
                {c.t === EMPTY ? '' : c.t === '#' ? '🔒' : cellLabel(c)}
                {c.s && <small>{({ dl: '2L', tl: '3L', dw: '2W', tw: '3W', gold: 'G', time: 'T' } as const)[c.s]}</small>}
              </button>
            ))}
          </div>
          <div className="row gap wrap">
            <Btn small onClick={undo} disabled={hist.i === 0}>Undo</Btn>
            <Btn small onClick={redo} disabled={hist.i >= hist.list.length - 1}>Redo</Btn>
            <Btn small onClick={fill} disabled={!empty}>Fill Empty Squares</Btn>
            <Btn small onClick={() => push({ ...board, cells: board.cells.map(() => ({ t: EMPTY })) })}>Clear Board</Btn>
            <Btn small onClick={() => push(saved?.board ?? start)}>Reset Board</Btn>
            <Btn small onClick={() => { setPaste(board.cells.some((c) => c.t !== EMPTY) && ready ? boardToGrid(board) : ''); setPasteErr(''); }}>Paste Letters</Btn>
          </div>
        </div>
        <div className="editor-right panel">
          <h3>Check Board</h3>
          <Toggle label="Allow Diagonal Moves" value={diag} onChange={setDiag} />
          <Num label="Shortest Word" value={minLen} min={2} max={8} onChange={setMinLen} />
          <Btn kind="primary" onClick={check} disabled={!ready}>Check Board</Btn>
          {!ready && <p className="muted small">{empty} empty square{empty > 1 ? 's' : ''}.</p>}
          {analysis && (<>
            {analysis.running && <p className="muted">Finding words... Words found so far: {analysis.words.size}</p>}
            {analysis.stats && (
              <table className="table small"><tbody>
                <tr><td>Total Words</td><td>{analysis.stats.totalWords}{analysis.complete ? '' : ' (not complete)'}</td></tr>
                <tr><td>Common Words</td><td>{analysis.stats.commonWords}</td></tr>
                <tr><td>Long Words (7+)</td><td>{analysis.stats.longWords}</td></tr>
                <tr><td>Longest Word</td><td>{analysis.stats.longest.toUpperCase() || '—'}</td></tr>
                <tr><td>Possible Score</td><td>{analysis.stats.possibleScore} (Classic Points)</td></tr>
                <tr><td>Letters Not Used</td><td>{notUsed.length ? notUsed.map((i) => cellLabel(board.cells[i])).join(', ') : 'None'}</td></tr>
              </tbody></table>
            )}
            {analysis.stats && <Btn onClick={() => setShowWords(true)}>Show All Words</Btn>}
          </>)}
          <h3>Save</h3>
          <div className="row gap wrap">
            <Btn kind="primary" onClick={() => save()}>Save Board</Btn>
            <Btn onClick={() => save(true)}>Duplicate Board</Btn>
            <Btn onClick={() => ready && downloadText(`${name.replace(/[^\w-]+/g, '_')}.json`, JSON.stringify({ app: 'WORD RACE', name, board, code: encodeBoard(board) }, null, 1), 'application/json')} disabled={!ready}>Export Board</Btn>
            <Btn onClick={async () => { if (!ready) return; const t = encodeBoard(board); try { await navigator.clipboard.writeText(t); ui.toast('Board code copied.', 'ok'); } catch { ui.showText('Board Code', t); } }} disabled={!ready}>Copy Board Code</Btn>
            <Btn onClick={async () => {
              const txt = await pickFile('.json,.txt');
              if (!txt) return;
              try {
                const b = decodeBoard(txt.trim()) ?? (() => { const d = JSON.parse(txt); if (!validBoard(d.board)) throw new Error(); if (d.name) setName(String(d.name).slice(0, 40)); return d.board as Board; })();
                push(b);
              } catch { ui.toast("We couldn't open this board.", 'bad'); }
            }}>Import Board</Btn>
            {saved && <Btn kind="danger" onClick={async () => { if (await ui.ask('Delete this board?', { danger: true })) { app.deleteBoard(saved.id); ui.go({ id: 'boards' }); } }}>Delete Board</Btn>}
          </div>
        </div>
      </div>
      {paste !== null && (
        <Modal title="Paste Letters" onClose={() => setPaste(null)} footer={<Btn kind="primary" onClick={() => {
          const r = parseLetterGrid(paste);
          if (r.error) { setPasteErr(r.error); return; }
          push(r.board!); setPaste(null);
        }}>Use These Letters</Btn>}>
          <p className="muted">One row on each line. Letters can have spaces between them. Use QU, * (Wild) and # (Locked).</p>
          <textarea rows={10} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={'A P P L E S\nR T E A M O\nS I N G E R'} aria-label="Letters" />
          {pasteErr && <p className="note bad">{pasteErr}</p>}
        </Modal>
      )}
      {showWords && analysis && (
        <Modal title={`All Words (${analysis.words.size})`} onClose={() => setShowWords(false)} wide>
          <div className="wb-split">
            <VirtualList items={words} rowHeight={38} height={420} render={(w) => (
              <button className={`word-row ${wordSel === w ? 'on' : ''}`} onClick={() => setWordSel(w)}><span className="wr-word">{w.toUpperCase()}</span><b>+{baseScore(w, cfg)}</b></button>
            )} />
            <div className="detail">{wordSel ? <WordDetail word={wordSel} board={board} paths={analysis.words.get(wordSel)} cfg={{ ...cfg, board: { ...cfg.board, diagonal: diag } }} /> : <p className="muted">Choose a word.</p>}</div>
          </div>
        </Modal>
      )}
    </Screen>
  );
}

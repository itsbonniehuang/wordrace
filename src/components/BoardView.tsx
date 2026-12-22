/**
 * The letter board. Mouse / touch drag (pointer capture + path interpolation so fast swipes
 * never skip a square), click mode, keyboard mode, backtracking, hint glow, replay animation.
 */
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { canExtend, cellLabel, type Board, type MoveRules, type PathProblem } from '../game/board';
import { sound } from '../services/audio';

export type FlashKind = 'ok' | 'bad' | 'repeat' | 'big';
export interface BoardViewProps {
  board: Board;
  rules: MoveRules & { backtrack: boolean };
  interactive: boolean;
  hidden?: boolean;
  input?: 'drag' | 'click' | 'keyboard';
  autoSubmit?: boolean;
  sensitivity?: number; // 0.3..0.5 share of a tile around its center that counts as a hit
  lineThickness?: number;
  highlight?: number[];
  hintPath?: number[];
  flash?: { path: number[]; kind: FlashKind; key: number } | null;
  replay?: { path: number[]; key: number } | null;
  letterTilesActive?: boolean; // DL/TL work only with letter points
  tileValues?: { gold: number; time: number };
  maxSize?: number;
  onPath?: (path: number[]) => void;
  onSubmit?: (path: number[]) => boolean | void; // return true to keep the path
  onProblem?: (p: Exclude<PathProblem, null>) => void;
  ariaLabel?: string;
  pathRef?: React.MutableRefObject<{ clear: () => void; submit: () => void; path: number[] } | null>;
}

const SPECIAL_TEXT: Record<string, string> = { dl: '2×L', tl: '3×L', dw: '2×W', tw: '3×W' };

export const BoardView = memo(function BoardView(p: BoardViewProps) {
  const { board, rules } = p;
  const wrapRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState(300);
  const [path, setPathState] = useState<number[]>([]);
  const pathRefLocal = useRef<number[]>([]);
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);
  const [cursor, setCursor] = useState(0);
  const [replayStep, setReplayStep] = useState(-1);
  const input = p.input ?? 'drag';

  // ----- size: fit the available box -----
  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      const avail = Math.min(r.width, p.maxSize ?? 9999, Math.max(220, r.height || r.width));
      setSize(Math.max(160, Math.floor(avail)));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [p.maxSize]);

  const gap = Math.max(3, Math.round(size / Math.max(board.w, board.h) * 0.09));
  const cell = (size - gap * (Math.max(board.w, board.h) - 1)) / Math.max(board.w, board.h);
  const width = cell * board.w + gap * (board.w - 1);
  const height = cell * board.h + gap * (board.h - 1);
  const center = useCallback((i: number) => ({ x: (i % board.w) * (cell + gap) + cell / 2, y: Math.floor(i / board.w) * (cell + gap) + cell / 2 }), [board.w, cell, gap]);

  // keep the latest callback in a ref so a new inline onPath does not make setPath change
  // (that would re-run the "board changed" effect and clear the path on every render)
  const onPathRef = useRef(p.onPath);
  onPathRef.current = p.onPath;
  const setPath = useCallback((np: number[]) => {
    pathRefLocal.current = np;
    setPathState(np);
    onPathRef.current?.(np);
  }, []);

  const clear = useCallback(() => setPath([]), [setPath]);
  const submit = useCallback(() => {
    const cur = pathRefLocal.current;
    const keep = cur.length ? p.onSubmit?.(cur) : false;
    if (!keep) setPath([]);
  }, [p.onSubmit, setPath]);

  useEffect(() => {
    if (p.pathRef) p.pathRef.current = { clear, submit, path };
  });

  // stop and clear if the board is locked (time up, pause)
  useEffect(() => { if (!p.interactive) { drag.current = null; if (pathRefLocal.current.length) setPath([]); } }, [p.interactive, setPath]);
  useEffect(() => { setPath([]); }, [board, setPath]);

  /** Try to add a square to the path. Handles moving back one square. */
  const tryAdd = useCallback((i: number, fromDrag: boolean) => {
    const cur = pathRefLocal.current;
    if (cur[cur.length - 1] === i) return;
    if (rules.backtrack && cur.length >= 2 && cur[cur.length - 2] === i) {
      setPath(cur.slice(0, -1));
      sound.select(cur.length - 2);
      return;
    }
    const prob = canExtend(board, cur, i, rules);
    if (prob) {
      if (!fromDrag) p.onProblem?.(prob);
      return;
    }
    setPath([...cur, i]);
    sound.select(cur.length);
  }, [board, rules, setPath, p.onProblem]);

  // ----- pointer helpers -----
  const localPoint = (e: { clientX: number; clientY: number }) => {
    const r = gridRef.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * width, y: ((e.clientY - r.top) / r.height) * height };
  };
  const hitCell = (x: number, y: number, strict: boolean) => {
    const col = Math.floor(x / (cell + gap));
    const row = Math.floor(y / (cell + gap));
    if (col < 0 || row < 0 || col >= board.w || row >= board.h) return -1;
    const i = row * board.w + col;
    const c = center(i);
    const radius = strict ? cell * 0.62 : cell * (p.sensitivity ?? 0.42);
    // circle hit area makes diagonal moves easy and avoids touching corner squares by mistake
    return Math.hypot(x - c.x, y - c.y) <= radius ? i : -1;
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (!p.interactive) return;
    sound.unlock();
    if (drag.current && drag.current.id !== e.pointerId) return; // ignore a second finger
    const pt = localPoint(e);
    const i = hitCell(pt.x, pt.y, true);
    if (input === 'click' || input === 'keyboard') {
      if (i < 0) return;
      const cur = pathRefLocal.current;
      if (cur[cur.length - 1] === i) { setPath(cur.slice(0, -1)); return; } // tap the last square again = undo it
      tryAdd(i, false);
      return;
    }
    if (i < 0) return;
    e.preventDefault();
    try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* synthetic or ended pointer */ }
    drag.current = { id: e.pointerId, x: pt.x, y: pt.y };
    setPath([i]);
    sound.select(0);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId || !p.interactive) return;
    const events = (e.nativeEvent.getCoalescedEvents?.() ?? []) as PointerEvent[];
    const list = events.length ? events : [e.nativeEvent];
    for (const ev of list) {
      const pt = localPoint(ev);
      // interpolate between the last point and this one so fast swipes don't skip squares
      const dist = Math.hypot(pt.x - d.x, pt.y - d.y);
      const steps = Math.max(1, Math.ceil(dist / (cell / 6)));
      for (let s = 1; s <= steps; s++) {
        const x = d.x + ((pt.x - d.x) * s) / steps;
        const y = d.y + ((pt.y - d.y) * s) / steps;
        const i = hitCell(x, y, false);
        if (i >= 0) tryAdd(i, true);
      }
      d.x = pt.x; d.y = pt.y;
    }
  };

  const endDrag = (e: React.PointerEvent, cancel: boolean) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    if (cancel) { setPath([]); return; }
    if (p.autoSubmit !== false) submit();
  };

  // ----- keyboard -----
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!p.interactive) return;
    const move = (dx: number, dy: number) => {
      let x = (cursor % board.w) + dx, y = Math.floor(cursor / board.w) + dy;
      x = (x + board.w) % board.w; y = (y + board.h) % board.h;
      setCursor(y * board.w + x);
    };
    switch (e.key) {
      case 'ArrowLeft': move(-1, 0); break;
      case 'ArrowRight': move(1, 0); break;
      case 'ArrowUp': move(0, -1); break;
      case 'ArrowDown': move(0, 1); break;
      case ' ': tryAdd(cursor, false); break;
      case 'Enter': submit(); break;
      case 'Backspace': setPath(pathRefLocal.current.slice(0, -1)); break;
      case 'Escape': clear(); break;
      default: return;
    }
    e.preventDefault();
  };

  // ----- replay animation -----
  useEffect(() => {
    if (!p.replay) { setReplayStep(-1); return; }
    setReplayStep(0);
    let k = 0;
    const id = setInterval(() => {
      k++;
      if (k > p.replay!.path.length + 3) { clearInterval(id); return; }
      setReplayStep(k);
    }, 260);
    return () => clearInterval(id);
  }, [p.replay?.key]);

  const shownPath = p.replay ? p.replay.path.slice(0, Math.max(0, replayStep)) : path;
  const flashSet = useMemo(() => new Set(p.flash?.path ?? []), [p.flash?.key]);
  const hintSet = useMemo(() => new Set(p.highlight ?? []), [p.highlight]);
  const order = useMemo(() => { const m = new Map<number, number>(); shownPath.forEach((c, k) => m.set(c, k)); return m; }, [shownPath]);

  // ----- line segments (wraparound steps are drawn as two parts through the edges) -----
  const segs = useMemo(() => {
    const out: { x1: number; y1: number; x2: number; y2: number; wrapped?: boolean }[] = [];
    const draw = (pp: number[]) => {
      for (let k = 1; k < pp.length; k++) {
        const a = center(pp[k - 1]), b = center(pp[k]);
        const ax = pp[k - 1] % board.w, bx = pp[k] % board.w, ay = Math.floor(pp[k - 1] / board.w), by = Math.floor(pp[k] / board.w);
        if (Math.abs(ax - bx) > 1 || Math.abs(ay - by) > 1) {
          const dx = Math.abs(ax - bx) > 1 ? (ax > bx ? 1 : -1) : bx - ax;
          const dy = Math.abs(ay - by) > 1 ? (ay > by ? 1 : -1) : by - ay;
          const st = cell + gap;
          out.push({ x1: a.x, y1: a.y, x2: a.x + dx * st * 0.6, y2: a.y + dy * st * 0.6, wrapped: true });
          out.push({ x1: b.x - dx * st * 0.6, y1: b.y - dy * st * 0.6, x2: b.x, y2: b.y, wrapped: true });
        } else out.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y });
      }
    };
    draw(shownPath);
    return out;
  }, [shownPath, center, board.w, cell, gap]);
  const hintSegs = useMemo(() => {
    const pp = p.hintPath ?? [];
    const out: { x1: number; y1: number; x2: number; y2: number }[] = [];
    for (let k = 1; k < pp.length; k++) { const a = center(pp[k - 1]), b = center(pp[k]); out.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y }); }
    return out;
  }, [p.hintPath, center]);

  const lw = Math.max(3, Math.min(cell * 0.32, (p.lineThickness ?? 10) * (cell / 70)));
  const fontSize = cell * (board.cells.some((c) => c.t === 'qu') ? 0.5 : 0.52);

  return (
    <div ref={wrapRef} className="board-wrap">
      <div
        ref={gridRef}
        className={`board ${p.hidden ? 'is-hidden' : ''} ${rules.wrap ? 'wraps' : ''} ${p.interactive ? 'live' : ''}`}
        style={{ width, height, touchAction: 'none' }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={(e) => endDrag(e, false)}
        onPointerCancel={(e) => endDrag(e, true)}
        onLostPointerCapture={(e) => { if (drag.current?.id === e.pointerId) endDrag(e, false); }}
        onContextMenu={(e) => e.preventDefault()}
        onKeyDown={onKeyDown}
        tabIndex={p.interactive ? 0 : -1}
        role="grid"
        aria-label={p.ariaLabel ?? `Letter board, ${board.w} by ${board.h}`}
      >
        {board.cells.map((c, i) => {
          const x = (i % board.w) * (cell + gap), y = Math.floor(i / board.w) * (cell + gap);
          const sel = order.has(i);
          const isLast = shownPath[shownPath.length - 1] === i;
          const special = c.s;
          const dimSpecial = (special === 'dl' || special === 'tl') && !p.letterTilesActive;
          const cls = ['tile',
            sel ? 'sel' : '', isLast ? 'last' : '', c.t === '#' ? 'locked' : '', c.t === '*' ? 'wild' : '',
            flashSet.has(i) ? `flash-${p.flash!.kind}` : '', hintSet.has(i) ? 'hint' : '',
            special ? `sp-${special}` : '', dimSpecial ? 'sp-off' : '',
            input === 'keyboard' && p.interactive && cursor === i ? 'cursor' : '',
          ].join(' ');
          const label = p.hidden ? 'hidden square' : c.t === '#' ? 'locked square' : c.t === '*' ? 'wild letter' : cellLabel(c);
          return (
            <div key={i} className={cls} style={{ left: x, top: y, width: cell, height: cell, fontSize }} role="gridcell"
              aria-label={`${label}${special && !p.hidden ? `, ${special}` : ''}${sel ? `, chosen ${order.get(i)! + 1}` : ''}`}>
              <span className="tile-letter">{p.hidden ? '' : c.t === '#' ? '🔒' : cellLabel(c)}</span>
              {special && !p.hidden && (
                <span className={`tile-badge b-${special}`}>
                  {special === 'gold' ? `+${p.tileValues?.gold ?? 5}` : special === 'time' ? `⏱+${p.tileValues?.time ?? 3}` : SPECIAL_TEXT[special]}
                </span>
              )}
              {sel && shownPath.length > 1 && <span className="tile-order">{order.get(i)! + 1}</span>}
              {hintSet.has(i) && <span className="tile-hint-mark" aria-hidden>?</span>}
            </div>
          );
        })}
        <svg className="board-lines" width={width} height={height} aria-hidden>
          <defs>
            <marker id="wr-arrow" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="3" markerHeight="3" orient="auto-start-reverse">
              <path d="M 0 0 L 10 5 L 0 10 z" fill="var(--line)" />
            </marker>
          </defs>
          {hintSegs.map((s, k) => <line key={'h' + k} {...s} className="hint-line" strokeWidth={lw * 0.7} />)}
          {segs.map((s, k) => (
            <line key={k} {...s} className={`path-line ${s.wrapped ? 'wrapped' : ''}`} strokeWidth={lw}
              markerEnd={k === segs.length - 1 && !s.wrapped ? 'url(#wr-arrow)' : undefined} />
          ))}
          {shownPath.length > 0 && <circle cx={center(shownPath[0]).x} cy={center(shownPath[0]).y} r={lw * 0.9} className="path-start" />}
        </svg>
        {p.hidden && <div className="board-cover"><span>Board hidden</span></div>}
      </div>
    </div>
  );
});

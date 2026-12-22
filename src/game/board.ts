/** Board model, adjacency, path rules and share formats. Pure functions, no UI. */
export type Special = 'dl' | 'tl' | 'dw' | 'tw' | 'gold' | 'time';
/** t: 'a'..'z', 'qu' (QU tile), '*' (Wild), '#' (Locked) */
export interface Cell { t: string; s?: Special }
export interface Board { w: number; h: number; cells: Cell[]; seed?: string; code?: string }

export interface MoveRules { diagonal: boolean; wrap: boolean; reuse: boolean; maxUses: number }

export const isLocked = (c: Cell) => c.t === '#';
export const isWild = (c: Cell) => c.t === '*';

export function computeNeighbors(w: number, h: number, r: Pick<MoveRules, 'diagonal' | 'wrap'>): number[][] {
  const out: number[][] = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const set = new Set<number>();
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          if (!r.diagonal && dx && dy) continue;
          let nx = x + dx, ny = y + dy;
          if (r.wrap) { nx = (nx + w) % w; ny = (ny + h) % h; }
          else if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const i = ny * w + nx;
          if (i !== y * w + x) set.add(i);
        }
      }
      out.push([...set].sort((a, b) => a - b));
    }
  }
  return out;
}

export function areNeighbors(a: number, b: number, w: number, h: number, r: Pick<MoveRules, 'diagonal' | 'wrap'>): boolean {
  const ax = a % w, ay = Math.floor(a / w), bx = b % w, by = Math.floor(b / w);
  let dx = Math.abs(ax - bx), dy = Math.abs(ay - by);
  if (r.wrap) { dx = Math.min(dx, w - dx); dy = Math.min(dy, h - dy); }
  if (dx === 0 && dy === 0) return false;
  if (dx > 1 || dy > 1) return false;
  if (!r.diagonal && dx && dy) return false;
  return true;
}

export type PathProblem = 'locked' | 'notNext' | 'used' | null;

/** Check if `next` may be added to `path`. */
export function canExtend(board: Board, path: number[], next: number, r: MoveRules): PathProblem {
  const cell = board.cells[next];
  if (!cell || isLocked(cell)) return 'locked';
  if (path.length) {
    const last = path[path.length - 1];
    if (!areNeighbors(last, next, board.w, board.h, r)) return 'notNext';
  }
  const uses = path.reduce((n, p) => n + (p === next ? 1 : 0), 0);
  const limit = r.reuse ? r.maxUses : 1;
  if (uses >= limit) return 'used';
  if (r.reuse && path.length && path[path.length - 1] === next) return 'used';
  return null;
}

export function validatePath(board: Board, path: number[], r: MoveRules): PathProblem {
  const acc: number[] = [];
  for (const p of path) {
    const prob = canExtend(board, acc, p, r);
    if (prob) return prob;
    acc.push(p);
  }
  return null;
}

/** The pattern a path spells. Wild tiles appear as '*'. */
export function pathPattern(board: Board, path: number[]): string {
  return path.map((i) => board.cells[i].t).join('');
}

/** Does `word` fit the path's letters (wild = any one letter, qu = two letters)? */
export function wordFitsPath(board: Board, path: number[], word: string): boolean {
  let k = 0;
  for (const i of path) {
    const t = board.cells[i].t;
    if (t === '*') { if (k >= word.length) return false; k++; continue; }
    if (word.substr(k, t.length) !== t) return false;
    k += t.length;
  }
  return k === word.length;
}

/** All words (from `has`) that a path with wild tiles can spell. */
export function expandWild(board: Board, path: number[], has: (w: string) => boolean, limit = 26 * 26): string[] {
  const parts = path.map((i) => board.cells[i].t);
  let options = [''];
  for (const p of parts) {
    const next: string[] = [];
    const letters = p === '*' ? 'abcdefghijklmnopqrstuvwxyz'.split('') : [p];
    for (const o of options) for (const l of letters) next.push(o + l);
    options = next;
    if (options.length > limit) return [];
  }
  return options.filter(has);
}

export const letterCount = (word: string) => word.length;

export function emptyBoard(w: number, h: number): Board {
  return { w, h, cells: Array.from({ length: w * h }, () => ({ t: 'a' })) };
}

export function cloneBoard(b: Board): Board {
  return { ...b, cells: b.cells.map((c) => ({ ...c })) };
}

// ---------- Share format: complete board data ----------
const SPECIAL_CODE: Record<Special, string> = { dl: '2', tl: '3', dw: 'W', tw: 'X', gold: 'G', time: 'T' };
const CODE_SPECIAL = Object.fromEntries(Object.entries(SPECIAL_CODE).map(([k, v]) => [v, k])) as Record<string, Special>;

/** "WRB1:6x6:A.B.QU.*.#.E2..." — one token per cell, optional special code after the letters. */
export function encodeBoard(b: Board): string {
  const toks = b.cells.map((c) => (c.t === 'qu' ? 'QU' : c.t.toUpperCase()) + (c.s ? SPECIAL_CODE[c.s] : ''));
  return `WRB1:${b.w}x${b.h}:${toks.join('.')}`;
}

export function decodeBoard(code: string): Board | null {
  const m = /^WRB1:(\d+)x(\d+):(.+)$/.exec(code.trim());
  if (!m) return null;
  const w = +m[1], h = +m[2];
  if (w < 2 || h < 2 || w > 12 || h > 12) return null;
  const toks = m[3].split('.');
  if (toks.length !== w * h) return null;
  const cells: Cell[] = [];
  for (const tok of toks) {
    const mm = /^(QU|[A-Z*#])([23WXGT]?)$/.exec(tok);
    if (!mm) return null;
    const cell: Cell = { t: mm[1] === 'QU' ? 'qu' : mm[1].toLowerCase() };
    if (mm[2]) cell.s = CODE_SPECIAL[mm[2]];
    cells.push(cell);
  }
  return { w, h, cells };
}

/** Parse a pasted letter grid ("A P P L E S" per line, or "APPLES"). QU, * and # are allowed. */
export function parseLetterGrid(text: string): { board?: Board; error?: string } {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return { error: 'Please type some letters.' };
  const rows = lines.map((l) => {
    const parts = /\s/.test(l) ? l.split(/\s+/) : (l.toUpperCase().match(/QU|[A-Z*#]/g) ?? []);
    return parts.map((p) => p.toUpperCase());
  });
  const w = rows[0].length;
  for (let i = 0; i < rows.length; i++) {
    if (rows[i].length !== w) return { error: `Row ${i + 1} has ${rows[i].length} letters. Row 1 has ${w}.` };
    for (const t of rows[i]) if (!/^(QU|[A-Z*#])$/.test(t)) return { error: `"${t}" is not a letter we can use.` };
  }
  if (w < 2 || rows.length < 2 || w > 12 || rows.length > 12) return { error: 'A board can be 2 to 12 squares wide and tall.' };
  return { board: { w, h: rows.length, cells: rows.flat().map((t) => ({ t: t === 'QU' ? 'qu' : t.toLowerCase() })) } };
}

export function boardToGrid(b: Board): string {
  const out: string[] = [];
  for (let y = 0; y < b.h; y++) out.push(b.cells.slice(y * b.w, y * b.w + b.w).map((c) => (c.t === 'qu' ? 'QU' : c.t.toUpperCase())).join(' '));
  return out.join('\n');
}

export function cellLabel(c: Cell): string {
  if (c.t === 'qu') return 'Qu';
  if (c.t === '*') return '★';
  if (c.t === '#') return '';
  return c.t.toUpperCase();
}

/** Find one legal path for `word` on the board (used by "Type a Word"). */
export function findWordPath(board: Board, word: string, r: MoveRules): number[] | null {
  const nbrs = computeNeighbors(board.w, board.h, r);
  const limit = r.reuse ? r.maxUses : 1;
  const uses = new Uint8Array(board.cells.length);
  const path: number[] = [];
  const go = (cell: number, k: number): boolean => {
    const t = board.cells[cell].t;
    if (t === '#') return false;
    let nk: number;
    if (t === '*') nk = k + 1;
    else if (word.startsWith(t, k)) nk = k + t.length;
    else return false;
    uses[cell]++; path.push(cell);
    if (nk === word.length) return true;
    for (const j of nbrs[cell]) {
      if (uses[j] >= limit || (limit > 1 && j === cell)) continue;
      if (go(j, nk)) return true;
    }
    uses[cell]--; path.pop();
    return false;
  };
  for (let s = 0; s < board.cells.length; s++) if (go(s, 0)) return path;
  return null;
}

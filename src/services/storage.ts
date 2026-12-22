import { useUI } from '../state/ui';
/** Versioned local storage with validation. Bad data never crashes the game. */
export const SAVE_VERSION = 1;
const PREFIX = 'wordrace.';

interface Envelope<T> { v: number; data: T }

export function load<T>(key: string, fallback: T, validate?: (d: unknown) => d is T): T {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    if (!raw) return fallback;
    const env = JSON.parse(raw) as Envelope<T>;
    if (!env || env.v !== SAVE_VERSION) return fallback;
    if (validate && !validate(env.data)) return fallback;
    return env.data ?? fallback;
  } catch {
    return fallback;
  }
}

export function save<T>(key: string, data: T): boolean {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify({ v: SAVE_VERSION, data } satisfies Envelope<T>));
    return true;
  } catch {
    return false;
  }
}

export function remove(key: string) {
  try { localStorage.removeItem(PREFIX + key); } catch { /* ignore */ }
}

export function downloadText(filename: string, text: string, type = 'text/plain') {
  // Inside an embedded (sandboxed) frame downloads are blocked: show the text with a Copy button instead.
  let framed = true;
  try { framed = window.self !== window.top; } catch { /* cross-origin parent */ }
  if (framed) { useUI.getState().showText('Export', text, filename); return; }
  const blob = new Blob([text], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function pickFile(accept: string): Promise<string | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.onchange = () => {
      const f = input.files?.[0];
      if (!f) return resolve(null);
      const r = new FileReader();
      r.onload = () => resolve(String(r.result ?? ''));
      r.onerror = () => resolve(null);
      r.readAsText(f);
    };
    input.click();
  });
}

export const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);

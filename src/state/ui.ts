import { create } from 'zustand';
import type { GameConfig, GameMode } from '../game/config';

export type Screen =
  | { id: 'menu' }
  | { id: 'setup'; mode: GameMode }
  | { id: 'game' }
  | { id: 'results' }
  | { id: 'wordbook' }
  | { id: 'review' }
  | { id: 'stats' }
  | { id: 'boards' }
  | { id: 'editor'; boardId?: string }
  | { id: 'lists' }
  | { id: 'settings' }
  | { id: 'tutorial' }
  | { id: 'about' };

export interface Dialog {
  kind: 'confirm' | 'prompt' | 'text';
  title: string;
  text?: string;
  value?: string;
  filename?: string;
  danger?: boolean;
  resolve: (v: string | boolean | null) => void;
}

export interface Toast { id: number; text: string; kind: 'ok' | 'bad' | 'info' | 'gold'; big?: boolean }

interface UIState {
  screen: Screen;
  history: Screen[];
  howTo: boolean;
  howToTab: string;
  toasts: Toast[];
  announce: string;
  draft: GameConfig | null;
  setDraft: (c: GameConfig | null) => void;
  go: (s: Screen) => void;
  back: () => void;
  openHowTo: (tab?: string) => void;
  closeHowTo: () => void;
  toast: (text: string, kind?: Toast['kind'], big?: boolean, ms?: number) => void;
  say: (text: string) => void;
  dialog: Dialog | null;
  /** In-page replacement for window.confirm (blocked in sandboxed frames). */
  ask: (title: string, opts?: { text?: string; danger?: boolean }) => Promise<boolean>;
  /** In-page replacement for window.prompt. */
  askText: (title: string, value?: string) => Promise<string | null>;
  /** Show text with a Copy button (used where a download is not possible). */
  showText: (title: string, value: string, filename?: string) => void;
  closeDialog: (v: string | boolean | null) => void;
}

let tid = 1;
export const useUI = create<UIState>((set, get) => ({
  screen: { id: 'menu' },
  history: [],
  howTo: false,
  howToTab: 'basic',
  toasts: [],
  announce: '',
  draft: null,
  setDraft: (c) => set({ draft: c }),
  go: (s) => set({ history: [...get().history.slice(-20), get().screen], screen: s }),
  back: () => {
    const h = [...get().history];
    const prev = h.pop() ?? { id: 'menu' };
    set({ screen: prev, history: h });
  },
  openHowTo: (tab) => set({ howTo: true, howToTab: tab ?? get().howToTab }),
  closeHowTo: () => set({ howTo: false }),
  toast: (text, kind = 'info', big = false, ms = 1400) => {
    const id = tid++;
    set({ toasts: [...get().toasts.slice(-3), { id, text, kind, big }] });
    setTimeout(() => set({ toasts: get().toasts.filter((t) => t.id !== id) }), ms);
  },
  say: (text) => set({ announce: text }),
  dialog: null,
  ask: (title, opts) => new Promise<boolean>((res) => set({ dialog: { kind: 'confirm', title, text: opts?.text, danger: opts?.danger, resolve: (v) => res(v === true) } })),
  askText: (title, value = '') => new Promise<string | null>((res) => set({ dialog: { kind: 'prompt', title, value, resolve: (v) => res(typeof v === 'string' ? v : null) } })),
  showText: (title, value, filename) => set({ dialog: { kind: 'text', title, value, filename, resolve: () => {} } }),
  closeDialog: (v) => { const d = get().dialog; set({ dialog: null }); d?.resolve(v); },
}));

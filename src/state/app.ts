/** App-wide data: settings, players, word book, stats, achievements, saved boards, word lists, presets. */
import { create } from 'zustand';
import { load, save, isObj } from '../services/storage';
import type { LookSettings, A11ySettings } from '../themes/themes';
import type { SoundSettings } from '../services/audio';
import type { GameConfig } from '../game/config';
import type { Board } from '../game/board';
import type { CustomWordList } from '../game/dictionary';

export interface PlayerProfile { name: string; color: string; icon: string }
export interface ControlSettings { input: 'drag' | 'click' | 'keyboard'; lineThickness: number; touchSensitivity: number }
export interface LearningSettings {
  showMeanings: boolean; showExamples: boolean; showLevels: boolean; readAloud: boolean; accent: 'us' | 'uk';
  saveNewWords: boolean; reviewMissed: boolean; showPaths: boolean;
}

export interface Settings {
  look: LookSettings;
  a11y: A11ySettings;
  sound: SoundSettings;
  controls: ControlSettings;
  learning: LearningSettings;
  players: [PlayerProfile, PlayerProfile];
  tutorialAsked: boolean;
}

export const defaultSettings = (): Settings => ({
  look: { theme: 'neon', background: '', tileColor: '', selectedColor: '', lineColor: '', lineStyle: 'glow', boardStyle: 'raised', tileStyle: 'rounded', font: 'default', animation: 'full', scoreEffects: true },
  a11y: { largeText: false, largeLetters: false, highContrast: false, colorBlind: false, reduceMotion: false, easyFont: false, screenReader: true },
  sound: { master: 0.7, music: 0, effects: true, letter: true, combo: true, timer: true, victory: true, mute: false },
  controls: { input: 'drag', lineThickness: 10, touchSensitivity: 0.42 },
  learning: { showMeanings: true, showExamples: true, showLevels: true, readAloud: false, accent: 'us', saveNewWords: true, reviewMissed: true, showPaths: true },
  players: [{ name: 'Player 1', color: '#54B8FF', icon: '🦁' }, { name: 'Player 2', color: '#FF9F5A', icon: '🐼' }],
  tutorialAsked: false,
});

export interface WordEntry {
  word: string;
  timesFound: number;
  firstFound: number; // timestamp, 0 = never found by you
  lastFound: number;
  bestScore: number;
  saved: boolean;
  favorite: boolean;
  toLearn: boolean;
  known: boolean;
  source: 'mine' | 'opponent' | 'missed' | 'saved';
}

export interface BucketStats { games: number; wins: number; losses: number; ties: number; bestScore: number; totalScore: number; words: number }
export interface Stats {
  gamesPlayed: number; gamesWon: number; gamesLost: number; ties: number;
  totalWords: number; bestScore: number; totalScore: number; longestWord: string; bestWord: { word: string; points: number };
  bestCombo: number; fastestWordMs: number; totalPlayMs: number; winsByDifficulty: Record<string, number>;
  buckets: Record<string, BucketStats>; // per board size + time + scoring
  casual: { games: number; words: number }; // practice, replays, unlimited hints
  wpmBest: number;
}

export const emptyStats = (): Stats => ({
  gamesPlayed: 0, gamesWon: 0, gamesLost: 0, ties: 0, totalWords: 0, bestScore: 0, totalScore: 0, longestWord: '',
  bestWord: { word: '', points: 0 }, bestCombo: 0, fastestWordMs: 0, totalPlayMs: 0, winsByDifficulty: {}, buckets: {},
  casual: { games: 0, words: 0 }, wpmBest: 0,
});

export interface SavedBoard { id: string; name: string; board: Board; created: number; favorite?: boolean }
export interface SavedPreset { id: string; name: string; config: GameConfig }

export const ACHIEVEMENTS = [
  { id: 'first', name: 'First Word', desc: 'Find your first word.' },
  { id: 'hunter', name: 'Word Hunter', desc: 'Find 100 words.' },
  { id: 'master', name: 'Word Master', desc: 'Find 1,000 words.' },
  { id: 'long', name: 'Long Word', desc: 'Find a word with 8 letters.' },
  { id: 'big', name: 'Big Word', desc: 'Find a word with 12 letters.' },
  { id: 'fast', name: 'Fast Hands', desc: 'Find 5 words in 10 seconds.' },
  { id: 'speed', name: 'Speed Star', desc: 'Find 20 words in one minute.' },
  { id: 'nohelp', name: 'No Help Needed', desc: 'Win without hints.' },
  { id: 'beatcpu', name: 'Beat the Computer', desc: 'Win your first game against the computer.' },
  { id: 'expert', name: 'Expert Hunter', desc: 'Beat the Expert computer.' },
  { id: 'board', name: 'Board Master', desc: 'Find every word on a board.' },
  { id: 'collector', name: 'Word Collector', desc: 'Save 100 words in your Word Book.' },
] as const;
export type AchievementId = (typeof ACHIEVEMENTS)[number]['id'];

interface AppState {
  settings: Settings;
  wordbook: Record<string, WordEntry>;
  stats: Stats;
  achievements: Record<string, number>; // id -> time unlocked
  boards: SavedBoard[];
  lists: CustomWordList[];
  presets: SavedPreset[];
  lastConfig: Partial<Record<'friend' | 'computer' | 'practice', GameConfig>>;
  setSettings: (fn: (s: Settings) => void) => void;
  resetSettings: () => void;
  updateWordbook: (fn: (wb: Record<string, WordEntry>) => void) => void;
  setStats: (fn: (s: Stats) => void) => void;
  unlock: (ids: AchievementId[]) => AchievementId[];
  saveBoard: (b: SavedBoard) => void;
  deleteBoard: (id: string) => void;
  saveList: (l: CustomWordList) => void;
  deleteList: (id: string) => void;
  savePreset: (p: SavedPreset) => void;
  deletePreset: (id: string) => void;
  rememberConfig: (mode: 'friend' | 'computer' | 'practice', c: GameConfig) => void;
}

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
function mergeDeep<T>(def: T, val: unknown): T {
  if (val === null || val === undefined) return def;
  if (!isObj(def) || !isObj(val)) return (val === undefined || typeof val !== typeof def ? def : val) as T;
  const out: Record<string, unknown> = { ...(def as Record<string, unknown>) };
  for (const k of Object.keys(out)) if (k in val) out[k] = mergeDeep(out[k], val[k]);
  return out as T;
}

const loaded = {
  settings: mergeDeep(defaultSettings(), load<unknown>('settings', null)),
  wordbook: load<Record<string, WordEntry>>('wordbook', {}, (d): d is Record<string, WordEntry> => isObj(d)),
  stats: mergeDeep(emptyStats(), load<unknown>('stats', null)),
  achievements: load<Record<string, number>>('achievements', {}, (d): d is Record<string, number> => isObj(d)),
  boards: load<SavedBoard[]>('boards', [], (d): d is SavedBoard[] => Array.isArray(d)),
  lists: load<CustomWordList[]>('lists', [], (d): d is CustomWordList[] => Array.isArray(d)),
  presets: load<SavedPreset[]>('presets', [], (d): d is SavedPreset[] => Array.isArray(d)),
  lastConfig: load<Record<string, GameConfig>>('lastConfig', {}, (d): d is Record<string, GameConfig> => isObj(d)),
};
if (!Array.isArray(loaded.settings.players) || loaded.settings.players.length !== 2) loaded.settings.players = defaultSettings().players;

export const useApp = create<AppState>((set, get) => ({
  ...loaded,
  setSettings: (fn) => { const s = clone(get().settings); fn(s); save('settings', s); set({ settings: s }); },
  resetSettings: () => { const s = defaultSettings(); s.tutorialAsked = true; save('settings', s); set({ settings: s }); },
  updateWordbook: (fn) => { const wb = { ...get().wordbook }; fn(wb); save('wordbook', wb); set({ wordbook: wb }); },
  setStats: (fn) => { const s = clone(get().stats); fn(s); save('stats', s); set({ stats: s }); },
  unlock: (ids) => {
    const a = { ...get().achievements };
    const fresh = ids.filter((id) => !a[id]);
    if (!fresh.length) return [];
    for (const id of fresh) a[id] = Date.now();
    save('achievements', a); set({ achievements: a });
    return fresh;
  },
  saveBoard: (b) => { const list = [...get().boards.filter((x) => x.id !== b.id), b]; save('boards', list); set({ boards: list }); },
  deleteBoard: (id) => { const list = get().boards.filter((x) => x.id !== id); save('boards', list); set({ boards: list }); },
  saveList: (l) => { const list = [...get().lists.filter((x) => x.id !== l.id), l]; save('lists', list); set({ lists: list }); },
  deleteList: (id) => { const list = get().lists.filter((x) => x.id !== id); save('lists', list); set({ lists: list }); },
  savePreset: (p) => { const list = [...get().presets.filter((x) => x.id !== p.id), p]; save('presets', list); set({ presets: list }); },
  deletePreset: (id) => { const list = get().presets.filter((x) => x.id !== id); save('presets', list); set({ presets: list }); },
  rememberConfig: (mode, c) => { const lc = { ...get().lastConfig, [mode]: c }; save('lastConfig', lc); set({ lastConfig: lc }); },
}));

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

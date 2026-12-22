/** Theme tokens. Each theme only changes looks, never the rules. */
export type ThemeId = 'neon' | 'classic' | 'wood' | 'ocean' | 'forest' | 'candy' | 'space' | 'pastel' | 'dark';

export interface Theme {
  id: ThemeId; name: string; desc: string;
  vars: Record<string, string>;
}

const base = {
  '--bg1': '#142438', '--bg2': '#0C1726', '--panel': 'rgba(255,255,255,0.06)', '--panel-strong': 'rgba(12,23,38,0.92)', '--border': 'rgba(255,255,255,0.12)',
  '--text': '#F5F7FA', '--muted': '#9AB0C8', '--tile': '#F5F7FA', '--tile2': '#DCE3EC', '--tile-text': '#142438', '--tile-shadow': '#9FB0C4',
  '--tile-sel': '#43D9B8', '--tile-sel-text': '#0C1726', '--line': '#43D9B8', '--accent': '#43D9B8', '--accent2': '#54B8FF', '--gold': '#FFD166', '--red': '#FF7070',
  '--board-bg': 'rgba(255,255,255,0.04)', '--ok': '#43D9B8', '--p1': '#54B8FF', '--p2': '#FF9F5A',
};

export const THEMES: Theme[] = [
  { id: 'neon', name: 'Neon Race', desc: 'Dark blue with bright lines.', vars: { ...base } },
  { id: 'classic', name: 'Classic', desc: 'White letters on a dark board.', vars: { ...base, '--bg1': '#1E2227', '--bg2': '#111316', '--tile': '#FFFFFF', '--tile2': '#E8E8E8', '--tile-shadow': '#A8A8A8', '--tile-text': '#111316', '--line': '#FFD166', '--tile-sel': '#FFD166', '--accent': '#FFD166', '--accent2': '#8FB8DE' } },
  { id: 'wood', name: 'Cozy Wood', desc: 'Wood tiles and warm colors.', vars: { ...base, '--bg1': '#F3E7D3', '--bg2': '#E2CFAF', '--panel': 'rgba(90,60,30,0.08)', '--panel-strong': 'rgba(250,240,225,0.96)', '--border': 'rgba(90,60,30,0.2)', '--text': '#3B2A1A', '--muted': '#7A6048', '--tile': '#E9C48F', '--tile2': '#D4A66A', '--tile-shadow': '#9C6F3C', '--tile-text': '#3B2A1A', '--tile-sel': '#7FB069', '--tile-sel-text': '#20301A', '--line': '#5B8C4A', '--accent': '#5B8C4A', '--accent2': '#B5651D', '--gold': '#C98A1B', '--board-bg': 'rgba(90,60,30,0.1)', '--ok': '#5B8C4A' } },
  { id: 'ocean', name: 'Ocean', desc: 'Blue board and wave lines.', vars: { ...base, '--bg1': '#0E3B5C', '--bg2': '#06243A', '--tile': '#E8F6FF', '--tile2': '#C9E7FA', '--tile-shadow': '#7FB3D5', '--line': '#5CE1FF', '--tile-sel': '#5CE1FF', '--accent': '#5CE1FF', '--board-bg': 'rgba(92,225,255,0.06)' } },
  { id: 'forest', name: 'Forest', desc: 'Green and natural colors.', vars: { ...base, '--bg1': '#1F3A2B', '--bg2': '#11231A', '--tile': '#F1F5E9', '--tile2': '#D9E4C7', '--tile-shadow': '#9AAE82', '--tile-text': '#1F3A2B', '--line': '#A6E06B', '--tile-sel': '#A6E06B', '--accent': '#A6E06B', '--accent2': '#6FC3A0', '--gold': '#F2C94C' } },
  { id: 'candy', name: 'Candy', desc: 'Soft candy colors.', vars: { ...base, '--bg1': '#FFE3EE', '--bg2': '#FFD0E2', '--panel': 'rgba(120,30,80,0.07)', '--panel-strong': 'rgba(255,240,247,0.97)', '--border': 'rgba(120,30,80,0.15)', '--text': '#5A1E44', '--muted': '#9A5A80', '--tile': '#FFFFFF', '--tile2': '#FFE9F2', '--tile-shadow': '#F2A7C8', '--tile-text': '#5A1E44', '--tile-sel': '#FF7EB6', '--tile-sel-text': '#FFFFFF', '--line': '#FF4F9A', '--accent': '#E8418C', '--accent2': '#7A6CF0', '--gold': '#E8A400', '--red': '#E24C4C', '--board-bg': 'rgba(255,255,255,0.45)', '--ok': '#E8418C' } },
  { id: 'space', name: 'Space', desc: 'Deep purple and stars.', vars: { ...base, '--bg1': '#26124A', '--bg2': '#0B0620', '--tile': '#EDE7FF', '--tile2': '#D3C8FA', '--tile-shadow': '#8C7BD1', '--tile-text': '#1C0F3A', '--line': '#B983FF', '--tile-sel': '#B983FF', '--accent': '#B983FF', '--accent2': '#54D2FF', '--board-bg': 'rgba(185,131,255,0.07)' } },
  { id: 'pastel', name: 'Pastel', desc: 'Light pink, blue and purple.', vars: { ...base, '--bg1': '#E9F0FF', '--bg2': '#F5E9FF', '--panel': 'rgba(60,60,120,0.06)', '--panel-strong': 'rgba(250,248,255,0.97)', '--border': 'rgba(60,60,120,0.14)', '--text': '#33335A', '--muted': '#6E6E98', '--tile': '#FFFFFF', '--tile2': '#EEF0FF', '--tile-shadow': '#BBC2EA', '--tile-text': '#33335A', '--tile-sel': '#9AD4C9', '--tile-sel-text': '#1F3D38', '--line': '#6FB7A9', '--accent': '#4F9E90', '--accent2': '#8E86E0', '--gold': '#D79B00', '--board-bg': 'rgba(255,255,255,0.5)', '--ok': '#4F9E90' } },
  { id: 'dark', name: 'Dark Mode', desc: 'Low light, easy to read.', vars: { ...base, '--bg1': '#16181B', '--bg2': '#0D0E10', '--panel': 'rgba(255,255,255,0.04)', '--tile': '#2A2E33', '--tile2': '#22262A', '--tile-shadow': '#0A0B0C', '--tile-text': '#E9ECEF', '--tile-sel': '#3FB79A', '--tile-sel-text': '#0D0E10', '--line': '#3FB79A', '--accent': '#3FB79A', '--muted': '#8A939C' } },
];

export interface LookSettings {
  theme: ThemeId;
  background: string; // '' = theme
  tileColor: string;
  selectedColor: string;
  lineColor: string;
  lineStyle: 'solid' | 'glow' | 'dashed';
  boardStyle: 'flat' | 'raised' | 'outline';
  tileStyle: 'rounded' | 'square' | 'circle';
  font: 'default' | 'rounded' | 'serif' | 'mono';
  animation: 'full' | 'simple' | 'off';
  scoreEffects: boolean;
}

export interface A11ySettings {
  largeText: boolean; largeLetters: boolean; highContrast: boolean; colorBlind: boolean; reduceMotion: boolean; easyFont: boolean; screenReader: boolean;
}

const FONTS = {
  default: "'Nunito', 'Segoe UI', system-ui, sans-serif",
  rounded: "'Baloo 2', 'Nunito', 'Segoe UI', system-ui, sans-serif",
  serif: "Georgia, 'Times New Roman', serif",
  mono: "'Cascadia Mono', Consolas, 'Courier New', monospace",
};

export function applyLook(look: LookSettings, a11y: A11ySettings) {
  const theme = THEMES.find((t) => t.id === look.theme) ?? THEMES[0];
  const vars: Record<string, string> = { ...theme.vars };
  if (look.background) { vars['--bg1'] = look.background; vars['--bg2'] = look.background; }
  if (look.tileColor) { vars['--tile'] = look.tileColor; vars['--tile2'] = look.tileColor; }
  if (look.selectedColor) vars['--tile-sel'] = look.selectedColor;
  if (look.lineColor) vars['--line'] = look.lineColor;
  if (a11y.colorBlind) {
    // Okabe–Ito colors: safe for most color vision types
    Object.assign(vars, { '--line': '#0072B2', '--tile-sel': '#56B4E9', '--tile-sel-text': '#000', '--ok': '#0072B2', '--accent': '#56B4E9', '--red': '#D55E00', '--gold': '#E69F00', '--p1': '#0072B2', '--p2': '#E69F00' });
  }
  if (a11y.highContrast) {
    Object.assign(vars, { '--bg1': '#000', '--bg2': '#000', '--panel': '#0A0A0A', '--panel-strong': '#000', '--border': '#FFF', '--text': '#FFF', '--muted': '#E0E0E0', '--tile': '#FFF', '--tile2': '#FFF', '--tile-text': '#000', '--tile-shadow': '#777', '--tile-sel': '#FFE600', '--tile-sel-text': '#000', '--line': '#FFE600' });
  }
  const root = document.documentElement;
  for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
  root.style.setProperty('--font', a11y.easyFont ? "Verdana, 'Atkinson Hyperlegible', Tahoma, sans-serif" : FONTS[look.font]);
  root.dataset.lineStyle = look.lineStyle;
  root.dataset.boardStyle = look.boardStyle;
  root.dataset.tileStyle = look.tileStyle;
  root.dataset.anim = a11y.reduceMotion ? 'off' : look.animation;
  root.dataset.fx = look.scoreEffects ? 'on' : 'off';
  root.classList.toggle('large-text', a11y.largeText);
  root.classList.toggle('large-letters', a11y.largeLetters);
  root.classList.toggle('high-contrast', a11y.highContrast);
  const light = ['wood', 'candy', 'pastel'].includes(theme.id) && !a11y.highContrast;
  root.classList.toggle('light-theme', light);
}

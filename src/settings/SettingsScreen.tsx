/** App settings: looks, sound, controls, learning, accessibility, players and data. Game rules live in the game setup. */
import { Btn, Num, Screen, Section, Select, Seg, Toggle } from '../components/ui';
import { useApp } from '../state/app';
import { useUI } from '../state/ui';
import { THEMES } from '../themes/themes';
import { BoardView } from '../components/BoardView';
import type { Board } from '../game/board';
import { downloadText, pickFile, save } from '../services/storage';
import { canSpeak, speak } from '../services/audio';

const PREVIEW: Board = { w: 4, h: 2, cells: 'WORDRACE'.split('').map((t, i) => ({ t: t.toLowerCase(), ...(i === 2 ? { s: 'dw' as const } : {}) })) };

export function SettingsScreen() {
  const ui = useUI();
  const s = useApp((x) => x.settings);
  const set = useApp((x) => x.setSettings);
  const reset = useApp((x) => x.resetSettings);

  const exportAll = () => {
    const keys = Object.keys(localStorage).filter((k) => k.startsWith('wordrace.'));
    const data = Object.fromEntries(keys.map((k) => [k, localStorage.getItem(k)]));
    downloadText('word-race-data.json', JSON.stringify({ app: 'WORD RACE', dataVersion: 1, data }, null, 1), 'application/json');
  };
  const importAll = async () => {
    const txt = await pickFile('.json');
    if (!txt) return;
    try {
      const d = JSON.parse(txt);
      if (d?.app !== 'WORD RACE' || d.dataVersion !== 1 || typeof d.data !== 'object') throw new Error();
      for (const [k, v] of Object.entries(d.data)) if (k.startsWith('wordrace.') && typeof v === 'string') { JSON.parse(v); localStorage.setItem(k, v); }
      ui.toast('Data loaded. Reloading...', 'ok');
      setTimeout(() => location.reload(), 800);
    } catch { ui.toast("We couldn't open this file.", 'bad'); }
  };

  return (
    <Screen title="Settings" onBack={ui.back}>
      <div className="settings">
        <p className="muted">Game rules (board, words, time, points) are in the game setup before each game.</p>
        <Section title="Theme and Looks" open>
          <div className="theme-grid">
            {THEMES.map((t) => (
              <button key={t.id} className={`theme-card ${s.look.theme === t.id ? 'on' : ''}`} onClick={() => set((x) => { x.look.theme = t.id; })}
                style={{ background: `linear-gradient(135deg, ${t.vars['--bg1']}, ${t.vars['--bg2']})`, color: t.vars['--text'] }}>
                <span className="tc-tiles">{['W', 'O'].map((l) => <i key={l} style={{ background: t.vars['--tile'], color: t.vars['--tile-text'] }}>{l}</i>)}<i style={{ background: t.vars['--tile-sel'], color: t.vars['--tile-sel-text'] }}>R</i></span>
                <b>{t.name}</b><small>{t.desc}</small>
              </button>
            ))}
          </div>
          <div className="preview-board"><BoardView board={PREVIEW} rules={{ diagonal: true, wrap: false, reuse: false, maxUses: 1, backtrack: true }} interactive={false} replay={{ path: [0, 1, 2, 3], key: 1 }} maxSize={260} letterTilesActive /></div>
          <Select label="Board Style" value={s.look.boardStyle} options={[{ value: 'raised', label: 'Raised' }, { value: 'flat', label: 'Flat' }, { value: 'outline', label: 'Outline' }]} onChange={(v) => set((x) => { x.look.boardStyle = v; })} />
          <Select label="Tile Style" value={s.look.tileStyle} options={[{ value: 'rounded', label: 'Rounded' }, { value: 'square', label: 'Square' }, { value: 'circle', label: 'Circle' }]} onChange={(v) => set((x) => { x.look.tileStyle = v; })} />
          <Select label="Line Style" value={s.look.lineStyle} options={[{ value: 'glow', label: 'Glow' }, { value: 'solid', label: 'Solid' }, { value: 'dashed', label: 'Dashed' }]} onChange={(v) => set((x) => { x.look.lineStyle = v; })} />
          <Select label="Font" value={s.look.font} options={[{ value: 'default', label: 'Default' }, { value: 'rounded', label: 'Rounded' }, { value: 'serif', label: 'Serif' }, { value: 'mono', label: 'Mono' }]} onChange={(v) => set((x) => { x.look.font = v; })} />
          <Select label="Animation Style" value={s.look.animation} options={[{ value: 'full', label: 'Full' }, { value: 'simple', label: 'Simple' }, { value: 'off', label: 'Off' }]} onChange={(v) => set((x) => { x.look.animation = v; })} />
          <Toggle label="Score Effects" value={s.look.scoreEffects} onChange={(v) => set((x) => { x.look.scoreEffects = v; })} />
          {([['background', 'Background'], ['tileColor', 'Tile Color'], ['selectedColor', 'Selected Tile Color'], ['lineColor', 'Line Color']] as const).map(([k, label]) => (
            <label className="row-field" key={k}><span className="field-label">{label}<small>{s.look[k] ? 'Your color' : 'Theme color'}</small></span>
              <span className="row gap"><input type="color" value={s.look[k] || '#43d9b8'} onChange={(e) => set((x) => { x.look[k] = e.target.value; })} aria-label={label} />
                {s.look[k] && <Btn small onClick={() => set((x) => { x.look[k] = ''; })}>Reset</Btn>}</span></label>
          ))}
        </Section>

        <Section title="Sound">
          <Toggle label="Mute All" value={s.sound.mute} onChange={(v) => set((x) => { x.sound.mute = v; })} />
          <Num label="Master Volume" value={Math.round(s.sound.master * 100)} min={0} max={100} step={10} suffix="%" onChange={(v) => set((x) => { x.sound.master = v / 100; })} />
          <Num label="Music Volume" value={Math.round(s.sound.music * 100)} min={0} max={100} step={10} suffix="%" onChange={(v) => set((x) => { x.sound.music = v / 100; })} />
          <Toggle label="Sound Effects" value={s.sound.effects} onChange={(v) => set((x) => { x.sound.effects = v; })} />
          <Toggle label="Letter Sounds" value={s.sound.letter} onChange={(v) => set((x) => { x.sound.letter = v; })} />
          <Toggle label="Combo Sounds" value={s.sound.combo} onChange={(v) => set((x) => { x.sound.combo = v; })} />
          <Toggle label="Timer Sounds" hint="Also the last 10 seconds alert." value={s.sound.timer} onChange={(v) => set((x) => { x.sound.timer = v; })} />
          <Toggle label="Victory Sounds" value={s.sound.victory} onChange={(v) => set((x) => { x.sound.victory = v; })} />
        </Section>

        <Section title="Controls">
          <label className="row-field"><span className="field-label">How You Choose Letters<small>Drag: hold and move. Click: tap letters, then Submit. Keyboard: arrow keys and Space.</small></span>
            <Seg value={s.controls.input} onChange={(v) => set((x) => { x.controls.input = v; })} options={[{ value: 'drag', label: 'Drag Mode' }, { value: 'click', label: 'Click Mode' }, { value: 'keyboard', label: 'Keyboard Mode' }]} /></label>
          <Num label="Line Thickness" value={s.controls.lineThickness} min={4} max={20} onChange={(v) => set((x) => { x.controls.lineThickness = v; })} />
          <Num label="Touch Sensitivity" hint="Bigger = easier to touch a letter. Smaller = easier corners." value={Math.round(s.controls.touchSensitivity * 100)} min={30} max={50} suffix="%" onChange={(v) => set((x) => { x.controls.touchSensitivity = v / 100; })} />
        </Section>

        <Section title="Learning">
          <Toggle label="Show Meanings" value={s.learning.showMeanings} onChange={(v) => set((x) => { x.learning.showMeanings = v; })} />
          <Toggle label="Show Examples" value={s.learning.showExamples} onChange={(v) => set((x) => { x.learning.showExamples = v; })} />
          <Toggle label="Show Word Levels" hint="Levels are estimated, not official." value={s.learning.showLevels} onChange={(v) => set((x) => { x.learning.showLevels = v; })} />
          <Toggle label="Read Words Out Loud" hint="When you open a word after the game." value={s.learning.readAloud} onChange={(v) => set((x) => { x.learning.readAloud = v; })} />
          <label className="row-field"><span className="field-label">Voice</span>
            <span className="row gap"><Seg value={s.learning.accent} onChange={(v) => set((x) => { x.learning.accent = v; })} options={[{ value: 'us', label: 'American English' }, { value: 'uk', label: 'British English' }]} />
              <Btn small onClick={() => { if (!speak('adventure', s.learning.accent)) ui.toast('Sound is not available on this device.'); }} disabled={!canSpeak()}>🔊 Test</Btn></span></label>
          <Toggle label="Save New Words" hint="Add the words you find to your Word Book." value={s.learning.saveNewWords} onChange={(v) => set((x) => { x.learning.saveNewWords = v; })} />
          <Toggle label="Review Missed Words" hint="Show missed words in Review My Words." value={s.learning.reviewMissed} onChange={(v) => set((x) => { x.learning.reviewMissed = v; })} />
          <Toggle label="Show Word Paths" value={s.learning.showPaths} onChange={(v) => set((x) => { x.learning.showPaths = v; })} />
        </Section>

        <Section title="Accessibility">
          <Toggle label="Large Text" value={s.a11y.largeText} onChange={(v) => set((x) => { x.a11y.largeText = v; })} />
          <Toggle label="Large Letters" value={s.a11y.largeLetters} onChange={(v) => set((x) => { x.a11y.largeLetters = v; })} />
          <Toggle label="High Contrast" value={s.a11y.highContrast} onChange={(v) => set((x) => { x.a11y.highContrast = v; })} />
          <Toggle label="Color Blind Mode" hint="Colors that are easy to tell apart." value={s.a11y.colorBlind} onChange={(v) => set((x) => { x.a11y.colorBlind = v; })} />
          <Toggle label="Reduce Motion" value={s.a11y.reduceMotion} onChange={(v) => set((x) => { x.a11y.reduceMotion = v; })} />
          <Toggle label="Easy-to-Read Font" value={s.a11y.easyFont} onChange={(v) => set((x) => { x.a11y.easyFont = v; })} />
          <Toggle label="Screen Reader Support" hint="Reads out words and points." value={s.a11y.screenReader} onChange={(v) => set((x) => { x.a11y.screenReader = v; })} />
          <p className="muted small">Keyboard Controls: choose Keyboard Mode above. Arrow keys move, Space chooses a letter, Enter plays the word, Backspace takes away a letter, Escape clears.</p>
        </Section>

        <Section title="Player Profile">
          {[0, 1].map((i) => (
            <div key={i} className="row gap wrap">
              <label className="row-field grow"><span className="field-label">Player {i + 1} Name</span>
                <input value={s.players[i].name} maxLength={14} onChange={(e) => set((x) => { x.players[i].name = e.target.value || `Player ${i + 1}`; })} /></label>
              <label className="row-field"><span className="field-label">Icon</span><input value={s.players[i].icon} maxLength={4} onChange={(e) => set((x) => { x.players[i].icon = e.target.value; })} style={{ width: 60 }} /></label>
              <label className="row-field"><span className="field-label">Color</span><input type="color" value={s.players[i].color} onChange={(e) => set((x) => { x.players[i].color = e.target.value; })} /></label>
            </div>
          ))}
        </Section>

        <Section title="My Data">
          <div className="row gap wrap">
            <Btn onClick={exportAll}>Export All Data</Btn>
            <Btn onClick={importAll}>Import Data</Btn>
            <Btn onClick={() => { set((x) => { x.tutorialAsked = false; }); ui.toast('The tutorial question will show on the main menu.', 'ok'); }}>Show Tutorial Question Again</Btn>
            <Btn kind="danger" onClick={async () => { if (await ui.ask('Reset all settings?', { text: 'Your words and stats stay.' })) { reset(); ui.toast('Settings reset.', 'ok'); } }}>Reset Settings</Btn>
            <Btn kind="danger" onClick={async () => { if (await ui.ask('Delete your stats and achievements?', { text: 'This cannot be undone.', danger: true })) { save('stats', null); save('achievements', {}); location.reload(); } }}>Delete Stats</Btn>
          </div>
        </Section>
      </div>
    </Screen>
  );
}

/** All sounds are made in code with the Web Audio API (no audio files, no licences needed). */
export interface SoundSettings {
  master: number; music: number; effects: boolean; letter: boolean; combo: boolean; timer: boolean; victory: boolean; mute: boolean;
}

class Sound {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private musicTimer: number | null = null;
  s: SoundSettings = { master: 0.7, music: 0, effects: true, letter: true, combo: true, timer: true, victory: true, mute: false };

  private ensure() {
    if (this.ctx) return this.ctx;
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.connect(this.ctx.destination);
      this.musicGain = this.ctx.createGain();
      this.musicGain.connect(this.master);
      this.apply();
    } catch { this.ctx = null; }
    return this.ctx;
  }

  configure(s: SoundSettings) {
    this.s = s;
    this.apply();
    if (s.music > 0 && !s.mute) this.startMusic(); else this.stopMusic();
  }

  private apply() {
    if (!this.master || !this.musicGain) return;
    this.master.gain.value = this.s.mute ? 0 : this.s.master;
    this.musicGain.gain.value = this.s.music * 0.25;
  }

  unlock() { const c = this.ensure(); if (c && c.state === 'suspended') c.resume(); }

  private tone(freq: number, dur: number, opts: { type?: OscillatorType; vol?: number; delay?: number; slide?: number; dest?: AudioNode } = {}) {
    const c = this.ensure();
    if (!c || !this.master || this.s.mute) return;
    const t = c.currentTime + (opts.delay ?? 0);
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = opts.type ?? 'sine';
    o.frequency.setValueAtTime(freq, t);
    if (opts.slide) o.frequency.exponentialRampToValueAtTime(opts.slide, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(opts.vol ?? 0.2, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(opts.dest ?? this.master);
    o.start(t); o.stop(t + dur + 0.02);
  }

  select(step: number) {
    if (!this.s.effects || !this.s.letter) return;
    this.tone(420 + Math.min(step, 14) * 45, 0.07, { type: 'triangle', vol: 0.12 });
  }
  success(len: number) {
    if (!this.s.effects) return;
    const base = 523;
    const notes = len >= 8 ? [0, 4, 7, 12, 16] : len >= 6 ? [0, 4, 7, 12] : [0, 7];
    notes.forEach((n, i) => this.tone(base * 2 ** (n / 12), 0.16, { type: 'triangle', vol: 0.15, delay: i * 0.055 }));
  }
  wrong() { if (this.s.effects) this.tone(220, 0.18, { type: 'sawtooth', vol: 0.06, slide: 150 }); }
  repeat() { if (this.s.effects) this.tone(330, 0.1, { type: 'sine', vol: 0.08 }); }
  combo(n: number) {
    if (!this.s.effects || !this.s.combo) return;
    this.tone(660 + n * 30, 0.12, { type: 'square', vol: 0.06 });
    this.tone(990 + n * 30, 0.12, { type: 'square', vol: 0.05, delay: 0.06 });
  }
  tick(urgent: boolean) { if (this.s.effects && this.s.timer) this.tone(urgent ? 880 : 660, 0.06, { type: 'square', vol: 0.06 }); }
  countdown(go: boolean) { if (this.s.effects && this.s.timer) this.tone(go ? 880 : 440, go ? 0.35 : 0.15, { type: 'triangle', vol: 0.15 }); }
  timeUp() { if (this.s.effects && this.s.timer) { this.tone(440, 0.2, { type: 'square', vol: 0.08 }); this.tone(330, 0.35, { type: 'square', vol: 0.08, delay: 0.2 }); } }
  victory() {
    if (!this.s.effects || !this.s.victory) return;
    [0, 4, 7, 12, 7, 12, 16].forEach((n, i) => this.tone(523 * 2 ** (n / 12), 0.22, { type: 'triangle', vol: 0.14, delay: i * 0.11 }));
  }
  click() { if (this.s.effects) this.tone(700, 0.03, { type: 'sine', vol: 0.05 }); }

  /** Soft generated background music: a slow arpeggio. */
  startMusic() {
    if (this.musicTimer !== null) return;
    const c = this.ensure();
    if (!c) return;
    const chords = [[0, 4, 7, 11], [-3, 0, 4, 7], [-7, -3, 0, 4], [-5, -1, 2, 5]];
    let step = 0;
    this.musicTimer = window.setInterval(() => {
      if (this.s.mute || this.s.music <= 0) return;
      const ch = chords[Math.floor(step / 8) % chords.length];
      const n = ch[step % 4] + (step % 8 >= 4 ? 12 : 0);
      this.tone(262 * 2 ** (n / 12), 0.5, { type: 'sine', vol: 0.12, dest: this.musicGain! });
      step++;
    }, 300);
  }
  stopMusic() { if (this.musicTimer !== null) { clearInterval(this.musicTimer); this.musicTimer = null; } }
}

export const sound = new Sound();

/** Read words out loud with the device's own voices. */
export function speak(word: string, accent: 'us' | 'uk'): boolean {
  try {
    if (!('speechSynthesis' in window)) return false;
    const u = new SpeechSynthesisUtterance(word.toLowerCase());
    const lang = accent === 'uk' ? 'en-GB' : 'en-US';
    u.lang = lang;
    const voices = speechSynthesis.getVoices();
    const v = voices.find((x) => x.lang === lang) ?? voices.find((x) => x.lang.startsWith('en'));
    if (v) u.voice = v;
    u.rate = 0.9;
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
    return true;
  } catch {
    return false;
  }
}
export const canSpeak = () => typeof window !== 'undefined' && 'speechSynthesis' in window;

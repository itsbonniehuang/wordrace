/**
 * Dictionary: parses the WORD RACE word file (built from SCOWL + WordNet tags) and
 * answers "is this word allowed under these rules?" — always locally, never over the network.
 */
import type { GameConfig } from './config';

export const DICT_VERSION = 'WR-DICT-1';
export const LEVELS = [10, 20, 35, 40, 50, 55, 60, 70, 80] as const;
const VARIANT = { e: 0, a: 1, b: 2 } as const;
const F_PLURAL = 1 << 6, F_VERB = 1 << 7, F_LEMMA = 1 << 8, F_BAD = 1 << 9;

export interface CustomWordList { id: string; name: string; words: string[] }

export class Dictionary {
  /** word -> packed info: bits 0-3 level index, 4-5 variant, 6 plural, 7 verb form, 8 lemma, 9 offensive */
  entries = new Map<string, number>();
  sorted: string[] = [];

  static parse(text: string): Dictionary {
    const d = new Dictionary();
    if (!text.startsWith('#WORDRACE-DICT')) throw new Error('bad dictionary file');
    let base = 0;
    const lines = text.split('\n');
    for (let i = 1; i < lines.length; i++) {
      const line = lines[i];
      if (!line) continue;
      if (line.charCodeAt(0) === 64 /* @ */) {
        const [lvl, v] = line.slice(1).split(',');
        base = LEVELS.indexOf(+lvl as (typeof LEVELS)[number]) | (VARIANT[v as keyof typeof VARIANT] << 4);
        continue;
      }
      const colon = line.indexOf(':');
      if (colon < 0) { d.entries.set(line, base); continue; }
      let info = base;
      const flags = line.slice(colon + 1);
      if (flags.includes('p')) info |= F_PLURAL;
      if (flags.includes('v')) info |= F_VERB;
      if (flags.includes('l')) info |= F_LEMMA;
      if (flags.includes('x')) info |= F_BAD;
      d.entries.set(line.slice(0, colon), info);
    }
    d.sorted = [...d.entries.keys()].sort();
    return d;
  }

  /** For tests: build from plain words (level 10, common spelling, lemma). */
  static fromWords(words: string[], level = 10): Dictionary {
    const d = new Dictionary();
    const li = LEVELS.indexOf(level as (typeof LEVELS)[number]);
    for (const w of words) d.entries.set(w.toLowerCase(), li | F_LEMMA);
    d.sorted = [...d.entries.keys()].sort();
    return d;
  }

  get size() { return this.entries.size; }

  /** SCOWL frequency level (10 = very common .. 80 = rare). */
  level(word: string): number | undefined {
    const e = this.entries.get(word);
    return e === undefined ? undefined : LEVELS[e & 15];
  }

  info(word: string) {
    const e = this.entries.get(word);
    if (e === undefined) return null;
    return {
      level: LEVELS[e & 15],
      variant: (['common', 'american', 'british'] as const)[(e >> 4) & 3],
      plural: !!(e & F_PLURAL), verbForm: !!(e & F_VERB), lemma: !!(e & F_LEMMA), offensive: !!(e & F_BAD),
    };
  }
}

export function maxLevelFor(words: GameConfig['words']): number {
  switch (words.list) {
    case 'easy': return 20;
    case 'everyday': return 35;
    case 'school': return 50;
    case 'advanced': return 80;
    default: return words.rare ? 80 : 70;
  }
}

/** The set of words allowed for one game. Fast `has()` used for every submitted word. */
export class Lexicon {
  readonly maxLevel: number;
  private custom: Set<string>;
  readonly customOnly: boolean;
  constructor(readonly dict: Dictionary, readonly rules: GameConfig['words'], custom?: CustomWordList | null) {
    this.maxLevel = maxLevelFor(rules);
    const useCustom = rules.list === 'custom' || !!rules.customListId;
    this.custom = new Set(useCustom && custom ? custom.words.map((w) => w.toLowerCase()).filter((w) => /^[a-z]+$/.test(w)) : []);
    this.customOnly = useCustom && rules.customUse === 'only' && this.custom.size > 0;
  }

  /** Bonus words for custom lists ("Bonus Words" / "Practice My Words"). */
  isCustom(word: string) { return this.custom.has(word); }
  get customWords() { return [...this.custom]; }

  has(word: string): boolean {
    if (this.customOnly) return this.custom.has(word);
    if (this.rules.customUse === 'add' && this.custom.has(word)) return true;
    const e = this.dict.entries.get(word);
    if (e === undefined) return false;
    return this.allowEntry(e);
  }

  private allowEntry(e: number): boolean {
    if (LEVELS[e & 15] > this.maxLevel) return false;
    const v = (e >> 4) & 3;
    if (v === 1 && !this.rules.american) return false;
    if (v === 2 && !this.rules.british) return false;
    if (this.rules.familyFriendly && e & F_BAD) return false;
    if (!(e & F_LEMMA) && (!this.rules.plurals || !this.rules.verbForms)) {
      const p = !!(e & F_PLURAL), vf = !!(e & F_VERB);
      if (p || vf) {
        const ok = (p && this.rules.plurals) || (vf && this.rules.verbForms);
        if (!ok) return false;
      }
    }
    return true;
  }

  /** Every allowed word, sorted. Used to build the trie. */
  allWords(): string[] {
    if (this.customOnly) return [...this.custom].sort();
    const out: string[] = [];
    for (const w of this.dict.sorted) if (this.allowEntry(this.dict.entries.get(w)!)) out.push(w);
    if (this.rules.customUse === 'add') for (const w of this.custom) if (!this.dict.entries.has(w)) out.push(w);
    return out.sort();
  }

  level(word: string): number { return this.dict.level(word) ?? (this.custom.has(word) ? 20 : 80); }
}

/** Estimated CEFR level from word frequency. This is NOT an official CEFR level. */
export function estimatedLevel(scowlLevel: number | undefined): string {
  if (scowlLevel === undefined) return '—';
  if (scowlLevel <= 10) return 'A1';
  if (scowlLevel <= 20) return 'A2';
  if (scowlLevel <= 35) return 'B1';
  if (scowlLevel <= 50) return 'B2';
  if (scowlLevel <= 60) return 'C1';
  return 'C2';
}

export const isCommonLevel = (lvl: number | undefined) => lvl !== undefined && lvl <= 35;

#!/usr/bin/env node
/**
 * WORD RACE dictionary builder.
 *
 * Sources (all with licenses that allow use and redistribution):
 *  - SCOWL 2020.12.07 (Kevin Atkinson et al.) — word list + frequency "size" levels 10..80,
 *    split into english (all dialects), american-only and british-only words.
 *    Proper names, abbreviations, contractions and capitalised words are separate SCOWL
 *    categories and are NOT included.
 *  - WordNet 3.x (Princeton, via the `wordnet-db` npm package) — meanings, examples,
 *    and lemma/part-of-speech data used to tag plural nouns and verb forms.
 *  - LDNOOBW "naughty-words" (CC-BY-4.0) — family-friendly filter list.
 *
 * Usage:
 *   node scripts/build-dictionary.mjs <path-to-scowl/final>
 * If no SCOWL folder is given, the script falls back to the `wordlist-english` npm package
 * (SCOWL levels 10..70 only, ~115k words).
 *
 * Output (public/dictionaries/):
 *   words-v1.txt  — the word list, grouped by "@level,variant" headers; flags after ":".
 *   defs-v1.json  — { word: [pos, meaning, example] } for WordNet lemmas in the list.
 *   meta-v1.json  — counts and version info.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'public', 'dictionaries');
const LEVELS = [10, 20, 35, 40, 50, 55, 60, 70, 80];
const VARIANTS = { english: 'e', american: 'a', british: 'b' };

const clean = (w) => w.normalize('NFD').replace(/[̀-ͯ]/g, '');
const valid = (w) => /^[a-z]{2,}$/.test(w);

// ---------- 1. SCOWL ----------
const scowlDir = process.argv[2];
/** word -> { level, variant } (lowest level wins; e beats a/b) */
const entries = new Map();
function add(w, level, variant) {
  w = clean(w.trim());
  if (!valid(w)) return;
  const prev = entries.get(w);
  if (!prev) { entries.set(w, { level, variant }); return; }
  if (level < prev.level) prev.level = level;
  if (prev.variant !== variant) prev.variant = 'e'; // in both dialect lists → common spelling
}
let source;
if (scowlDir && fs.existsSync(scowlDir)) {
  source = 'SCOWL 2020.12.07 (levels 10-80)';
  for (const [v, code] of Object.entries(VARIANTS)) {
    for (const lvl of LEVELS) {
      const f = path.join(scowlDir, `${v}-words.${lvl}`);
      if (!fs.existsSync(f)) continue;
      for (const w of fs.readFileSync(f, 'latin1').split(/\r?\n/)) add(w, lvl, code);
    }
  }
  fs.copyFileSync(path.join(scowlDir, '..', 'Copyright'), path.join(OUT, 'SCOWL-Copyright.txt'));
} else {
  source = 'SCOWL via wordlist-english (levels 10-70)';
  const base = path.dirname(require.resolve('wordlist-english/package.json'));
  for (const [v, code] of Object.entries(VARIANTS)) {
    for (const lvl of LEVELS) {
      const f = path.join(base, `${v}-words-${lvl}.json`);
      if (!fs.existsSync(f)) continue;
      for (const w of JSON.parse(fs.readFileSync(f, 'utf8'))) add(w, lvl, code);
    }
  }
  fs.copyFileSync(path.join(base, 'Copyright'), path.join(OUT, 'SCOWL-Copyright.txt'));
}
// "variant" from SCOWL english lists is shared spelling; american/british lists are dialect-only.
console.log('SCOWL words:', entries.size);

// ---------- 2. WordNet ----------
const wnDir = path.join(path.dirname(require.resolve('wordnet-db/package.json')), 'dict');
const POS = { noun: 'n', verb: 'v', adj: 'a', adv: 'r' };
const POS_NAME = { n: 'noun', v: 'verb', a: 'adjective', s: 'adjective', r: 'adverb' };
const lemmas = { n: new Set(), v: new Set(), a: new Set(), r: new Set() };
/** lemma -> best { pos, tag, offset } */
const best = new Map();
const glossByPosOffset = new Map();

for (const [file, p] of Object.entries(POS)) {
  for (const line of fs.readFileSync(path.join(wnDir, `index.${file}`), 'utf8').split('\n')) {
    if (!line || line.startsWith(' ')) continue;
    const parts = line.trim().split(' ');
    const lemma = parts[0];
    if (!/^[a-z]+$/.test(lemma)) continue;
    lemmas[p].add(lemma);
    const synsetCnt = +parts[2];
    const pCnt = +parts[3];
    const tag = +parts[5 + pCnt];
    const offsets = parts.slice(6 + pCnt, 6 + pCnt + synsetCnt);
    const prev = best.get(lemma);
    const score = tag * 10 + ({ n: 3, v: 2, a: 1, r: 0 })[p];
    if (!prev || score > prev.score) best.set(lemma, { pos: p, offset: offsets[0], score });
  }
  for (const line of fs.readFileSync(path.join(wnDir, `data.${file}`), 'utf8').split('\n')) {
    if (!line || line.startsWith(' ')) continue;
    const bar = line.indexOf(' | ');
    if (bar < 0) continue;
    const off = line.slice(0, 8);
    const ssType = line.split(' ')[2];
    glossByPosOffset.set(p + off, { gloss: line.slice(bar + 3).trim(), ssType });
  }
}
const allLemmas = new Set([...lemmas.n, ...lemmas.v, ...lemmas.a, ...lemmas.r]);

// WordNet "morphy" detachment rules (plus doubled-consonant handling for verbs).
const NOUN_RULES = [['ses', 's'], ['xes', 'x'], ['zes', 'z'], ['ches', 'ch'], ['shes', 'sh'], ['men', 'man'], ['ies', 'y'], ['s', '']];
const VERB_RULES = [['ies', 'y'], ['es', 'e'], ['es', ''], ['ed', 'e'], ['ed', ''], ['ing', 'e'], ['ing', ''], ['s', '']];
function bases(word, rules) {
  const out = [];
  for (const [suf, rep] of rules) {
    if (word.length > suf.length + 1 && word.endsWith(suf)) out.push(word.slice(0, -suf.length) + rep);
  }
  return out;
}
function isPlural(w) {
  if (lemmas.n.has(w)) return false;
  return bases(w, NOUN_RULES).some((b) => lemmas.n.has(b));
}
function isVerbForm(w) {
  if (lemmas.v.has(w)) return false;
  for (const b of bases(w, VERB_RULES)) {
    if (lemmas.v.has(b)) return true;
    // running -> runn -> run, stopped -> stopp -> stop
    if ((w.endsWith('ing') || w.endsWith('ed')) && b.length > 2 && b[b.length - 1] === b[b.length - 2] && lemmas.v.has(b.slice(0, -1))) return true;
  }
  return false;
}

// ---------- 3. Family friendly ----------
const bad = new Set(require('naughty-words/en.json').map((w) => w.toLowerCase()).filter((w) => /^[a-z]+$/.test(w)));
function isOffensive(w) {
  if (bad.has(w)) return true;
  for (const b of [...bases(w, NOUN_RULES), ...bases(w, VERB_RULES)]) if (bad.has(b)) return true;
  return false;
}

// ---------- 4. Write words file ----------
const groups = new Map();
let counts = { total: 0, plural: 0, verbForm: 0, offensive: 0, american: 0, british: 0, withMeaning: 0, byLevel: {} };
for (const [w, { level, variant }] of entries) {
  let flags = '';
  if (isPlural(w)) { flags += 'p'; counts.plural++; }
  if (isVerbForm(w)) { flags += 'v'; counts.verbForm++; }
  if (allLemmas.has(w)) flags += 'l'; // WordNet lemma (a base form)
  if (isOffensive(w)) { flags += 'x'; counts.offensive++; }
  if (variant === 'a') counts.american++;
  if (variant === 'b') counts.british++;
  counts.byLevel[level] = (counts.byLevel[level] || 0) + 1;
  counts.total++;
  const key = `${level},${variant}`;
  if (!groups.has(key)) groups.set(key, []);
  groups.get(key).push(flags ? `${w}:${flags}` : w);
}
let txt = '#WORDRACE-DICT 1\n';
for (const key of [...groups.keys()].sort()) {
  txt += `@${key}\n` + groups.get(key).sort().join('\n') + '\n';
}
fs.writeFileSync(path.join(OUT, 'words-v1.txt'), txt);

// ---------- 5. Meanings ----------
function parseGloss(g) {
  const quotes = [...g.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  let def = g.split(/;\s*"/)[0].replace(/\s*;\s*$/, '').trim();
  def = def.charAt(0).toUpperCase() + def.slice(1);
  if (def && !/[.!?]$/.test(def)) def += '.';
  return { def, example: quotes[0] || '' };
}
const defs = {};
for (const [w, { level }] of entries) {
  if (level > 70) continue; // keep the file small; rarest words show "No meaning available yet."
  const b = best.get(w);
  if (!b) continue;
  const data = glossByPosOffset.get(b.pos + b.offset);
  if (!data) continue;
  const { def, example } = parseGloss(data.gloss);
  if (!def) continue;
  let ex = example && example.toLowerCase().includes(w.slice(0, Math.max(3, w.length - 3))) ? example : '';
  if (ex) { ex = ex.charAt(0).toUpperCase() + ex.slice(1); if (!/[.!?]$/.test(ex)) ex += '.'; }
  defs[w] = ex ? [POS_NAME[data.ssType] || POS_NAME[b.pos], def, ex] : [POS_NAME[data.ssType] || POS_NAME[b.pos], def];
  counts.withMeaning++;
}
fs.writeFileSync(path.join(OUT, 'defs-v1.json'), JSON.stringify(defs));

const meta = {
  version: 'WR-DICT-1',
  built: new Date().toISOString().slice(0, 10),
  source,
  meanings: 'WordNet 3.x (Princeton University) via wordnet-db',
  familyFilter: 'LDNOOBW naughty-words (CC-BY-4.0)',
  counts,
};
fs.writeFileSync(path.join(OUT, 'meta-v1.json'), JSON.stringify(meta, null, 2));
fs.copyFileSync(path.join(wnDir, '..', 'LICENSE'), path.join(OUT, 'WordNet-LICENSE.txt'));
console.log(JSON.stringify(meta, null, 2));
const size = (f) => (fs.statSync(path.join(OUT, f)).size / 1024 / 1024).toFixed(2) + ' MB';
console.log('words file', size('words-v1.txt'), 'defs file', size('defs-v1.json'));

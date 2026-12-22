import fs from 'node:fs';
import { Dictionary, Lexicon } from '../src/game/dictionary';
import { Trie } from '../src/game/trie';
import { defaultConfig } from '../src/game/config';
import { generateBoard, adjustedTarget } from '../src/game/generator';
import { solve } from '../src/game/solver';
const t0 = performance.now();
const dict = Dictionary.parse(fs.readFileSync('public/dictionaries/words-v1.txt', 'utf8'));
const t1 = performance.now();
const cfg = defaultConfig();
const lex = new Lexicon(dict, cfg.words);
const words = lex.allWords();
const trie = Trie.fromWords(words);
const t2 = performance.now();
console.log(`dict parse ${(t1 - t0).toFixed(0)}ms (${dict.size}), active ${words.length}, trie ${(t2 - t1).toFixed(0)}ms nodes ${trie.size}`);
const pool = words.filter((w) => w.length >= 6 && w.length <= 11 && (dict.level(w) ?? 99) <= 35 && dict.info(w)!.lemma);
const sizes = (process.argv[2] ?? '3,4,5,6,7,8,9,10,12').split(',').map(Number);
const types = (process.argv[3] ?? 'balanced').split(',');
for (const type of types) for (const s of sizes) {
  const c = defaultConfig(); c.board.width = c.board.height = s; c.board.type = type as any;
  const runs = [];
  for (let k = 0; k < 4; k++) {
    const g0 = performance.now();
    const g = generateBoard({ cfg: c, seed: 'bench' + k, trie, plantPool: pool, levelOf: (w) => dict.level(w) ?? 80 });
    const g1 = performance.now();
    const full = solve(g.board, trie, { ...c.board, minLen: 3, maxLen: 0, maxPaths: 3 });
    const g2 = performance.now();
    runs.push({ gen: g1 - g0, solve: g2 - g1, words: full.words.size, att: g.attempts, longest: g.stats.longest, cov: g.stats.coverage, steps: full.steps });
  }
  const avg = (k: string) => (runs.reduce((a, r: any) => a + r[k], 0) / runs.length);
  console.log(`${type} ${s}x${s} target ${adjustedTarget(c, trie.wordCount)} words ${runs.map((r) => r.words).join('/')} gen ${avg('gen').toFixed(0)}ms solve ${avg('solve').toFixed(0)}ms steps ${avg('steps').toFixed(0)} att ${runs.map(r=>r.att).join('/')} cov ${avg('cov').toFixed(2)} longest ${runs.map((r) => r.longest).join(',')}`);
}
console.log('heap MB', (process.memoryUsage().heapUsed / 1e6).toFixed(0));

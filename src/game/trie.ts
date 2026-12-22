/**
 * Compact trie built from a sorted word list.
 * Layout: first-child / next-sibling arrays (typed arrays, no objects) — ~600k nodes for 250k words.
 * Node 0 is the root. Letters are stored as codes 0..25.
 */
export class Trie {
  firstChild: Int32Array;
  nextSibling: Int32Array;
  letter: Uint8Array;
  terminal: Uint8Array;
  size = 1;
  wordCount = 0;

  constructor(capacity = 1024) {
    this.firstChild = new Int32Array(capacity).fill(-1);
    this.nextSibling = new Int32Array(capacity).fill(-1);
    this.letter = new Uint8Array(capacity);
    this.terminal = new Uint8Array(capacity);
  }

  private grow() {
    const cap = this.firstChild.length * 2;
    const fc = new Int32Array(cap).fill(-1); fc.set(this.firstChild); this.firstChild = fc;
    const ns = new Int32Array(cap).fill(-1); ns.set(this.nextSibling); this.nextSibling = ns;
    const l = new Uint8Array(cap); l.set(this.letter); this.letter = l;
    const t = new Uint8Array(cap); t.set(this.terminal); this.terminal = t;
  }

  /** Build from words (need not be sorted, but sorted input is fastest). Only a-z words are used. */
  static fromWords(words: Iterable<string>): Trie {
    const list = [...words].filter((w) => /^[a-z]+$/.test(w)).sort();
    const trie = new Trie(Math.max(1024, list.length * 3));
    const lastChild = new Int32Array(trie.firstChild.length).fill(-1);
    let lc = lastChild;
    let prev = '';
    let stack: number[] = [0]; // stack[i] = node for prefix of length i of prev
    for (const w of list) {
      if (w === prev) continue;
      let common = 0;
      while (common < w.length && common < prev.length && w[common] === prev[common]) common++;
      stack.length = common + 1;
      let node = stack[common];
      for (let i = common; i < w.length; i++) {
        if (trie.size >= trie.firstChild.length) {
          trie.grow();
          const n = new Int32Array(trie.firstChild.length).fill(-1); n.set(lc); lc = n;
        }
        const id = trie.size++;
        trie.letter[id] = w.charCodeAt(i) - 97;
        if (lc[node] === -1) trie.firstChild[node] = id;
        else trie.nextSibling[lc[node]] = id;
        lc[node] = id;
        node = id;
        stack.push(id);
      }
      trie.terminal[node] = 1;
      trie.wordCount++;
      prev = w;
    }
    return trie;
  }

  child(node: number, code: number): number {
    for (let c = this.firstChild[node]; c !== -1; c = this.nextSibling[c]) {
      const l = this.letter[c];
      if (l === code) return c;
      if (l > code) return -1; // children are sorted
    }
    return -1;
  }

  /** Walk a string from a node; -1 if no such prefix. */
  walk(node: number, s: string): number {
    for (let i = 0; i < s.length && node !== -1; i++) node = this.child(node, s.charCodeAt(i) - 97);
    return node;
  }

  has(word: string): boolean {
    const n = this.walk(0, word);
    return n > 0 && this.terminal[n] === 1;
  }

  isPrefix(p: string): boolean {
    return this.walk(0, p) !== -1;
  }
}

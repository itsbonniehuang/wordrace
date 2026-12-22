/** Step-by-step hints that stay on the same target word until it is found. */
export interface HintState { target: string | null; level: number; used: number; lastAt: number }
export interface Hint { level: number; text: string; highlight: number[]; path?: number[]; word?: string }

export const emptyHint = (): HintState => ({ target: null, level: 0, used: 0, lastAt: -1e9 });

export function pickTarget(words: Map<string, number[][]>, found: Set<string>, levelOf: (w: string) => number, seedNum: number): string | null {
  const open = [...words.keys()].filter((w) => !found.has(w));
  if (!open.length) return null;
  const score = (w: string) => {
    const lvl = levelOf(w);
    return (lvl <= 20 ? 3 : lvl <= 35 ? 2 : lvl <= 50 ? 1 : 0) * 10 + (w.length >= 4 && w.length <= 7 ? 5 : 0) + w.length * 0.1;
  };
  open.sort((a, b) => score(b) - score(a) || (a < b ? -1 : 1));
  const top = open.slice(0, Math.min(12, open.length));
  return top[seedNum % top.length];
}

export function nextHint(
  st: HintState, words: Map<string, number[][]>, found: Set<string>, levelOf: (w: string) => number,
  meaningOf: (w: string) => string | null, allowFull: boolean, seedNum: number,
): { state: HintState; hint: Hint | null; message?: string } {
  let { target, level } = st;
  if (!target || found.has(target) || !words.has(target)) {
    target = pickTarget(words, found, levelOf, seedNum);
    level = 0;
  }
  if (!target) return { state: st, hint: null, message: 'You found all the words!' };
  const path = words.get(target)![0];
  const maxLevel = allowFull ? 6 : 5;
  if (level >= maxLevel) return { state: { ...st, target, level }, hint: null, message: 'No more help for this word.' };
  level++;
  if (level === 3 && !meaningOf(target)) level = 4;
  const up = target.toUpperCase();
  let hint: Hint;
  switch (level) {
    case 1: hint = { level, text: `Try starting with ${up[0] === 'Q' && up[1] === 'U' ? 'QU' : up[0]}.`, highlight: [path[0]] }; break;
    case 2: hint = { level, text: `You can find a ${target.length}-letter word.`, highlight: [path[0]] }; break;
    case 3: hint = { level, text: `Meaning: ${meaningOf(target)}`, highlight: [path[0]] }; break;
    case 4: hint = { level, text: `This word starts with ${up.slice(0, 2)}.`, highlight: path.slice(0, 2) }; break;
    case 5: hint = { level, text: 'Follow the path.', highlight: path.slice(0, Math.ceil(path.length / 2)), path: path.slice(0, Math.ceil(path.length / 2)) }; break;
    default: hint = { level, text: `The word is ${up}.`, highlight: path, path, word: target };
  }
  return { state: { target, level, used: st.used + 1, lastAt: st.lastAt }, hint };
}

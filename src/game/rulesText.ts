/** Plain-English (A2) descriptions of the active rules — used by How to Play and the setup summary. */
import { formatTimeChoice, type GameConfig } from './config';

export const WORD_LIST_NAMES = {
  all: 'All Words', everyday: 'Everyday Words', easy: 'Easy Words', school: 'School Words', advanced: 'Advanced Words', custom: 'Custom Word List',
} as const;
export const WORD_LIST_DESC = {
  all: 'Every word in our big word list.',
  everyday: 'Common words people use every day.',
  easy: 'Easy words (about A1–A2, estimated).',
  school: 'Words for school and class (up to about B2, estimated).',
  advanced: 'All words, also very rare ones.',
  custom: 'Your own word list.',
} as const;
export const SCORING_NAMES = { classic: 'Classic Points', race: 'Race Points', letter: 'Letter Points', one: 'One Word, One Point', custom: 'Custom Points' } as const;
export const BOARD_TYPE_NAMES = {
  balanced: 'Balanced Board', easy: 'Easy Board', long: 'Long Word Board', rich: 'Word Rich Board', challenge: 'Challenge Board', random: 'Random Board', custom: 'Custom Board',
} as const;
export const BOARD_TYPE_DESC = {
  balanced: 'Short, medium and long words.',
  easy: 'More vowels and common letters.',
  long: 'More chances for long words.',
  rich: 'As many words as possible.',
  challenge: 'More hard letters. A real test!',
  random: 'Letters are more random.',
  custom: 'A board you made.',
} as const;
export const MATCH_NAMES = {
  single: 'Single Round', bo3: 'Best of 3', bo5: 'Best of 5', total: 'Total Score', firstTo: 'First to a Score', mostWords: 'Most Words', longest: 'Longest Word', goal: 'Custom Goal',
} as const;
export const SHARED_NAMES = { all: 'All Words Count', unique: 'Unique Words Only', uniqueBonus: 'Extra Points for Unique Words' } as const;
export const STYLE_NAMES = { sameBoard: 'Same Board Race', turnBattle: 'Turn Battle', quickDuel: 'Quick Duel' } as const;

export function howToWin(c: GameConfig): string {
  const m = c.match;
  switch (m.rule) {
    case 'single': return 'Get more points to win.';
    case 'bo3': return 'Win 2 rounds to win the game.';
    case 'bo5': return 'Win 3 rounds to win the game.';
    case 'total': return `Play ${c.time.rounds} rounds. The most points in total wins.`;
    case 'firstTo': return `Be the first to get ${m.target} points. You both always play the same number of rounds.`;
    case 'mostWords': return `Play ${c.time.rounds} round${c.time.rounds > 1 ? 's' : ''}. Find the most words to win.`;
    case 'longest': return `Play ${c.time.rounds} round${c.time.rounds > 1 ? 's' : ''}. Find the longest word to win.`;
    case 'goal': return m.metric === 'score' ? `Be the first to get ${m.target} points.` : m.metric === 'words' ? `Be the first to find ${m.target} words.` : `Be the first to find a word with ${m.target} letters.`;
  }
}

export function describeRules(c: GameConfig): { label: string; value: string }[] {
  const tiles = c.tiles.on
    ? [c.tiles.dl && `${c.tiles.dl} Double Letter`, c.tiles.tl && `${c.tiles.tl} Triple Letter`, c.tiles.dw && `${c.tiles.dw} Double Word`, c.tiles.tw && `${c.tiles.tw} Triple Word`,
      c.tiles.gold && `${c.tiles.gold} Gold`, c.tiles.time && `${c.tiles.time} Time`, c.tiles.wild && `${c.tiles.wild} Wild`, c.tiles.locked && `${c.tiles.locked} Locked`].filter(Boolean).join(', ') || 'On'
    : 'Off';
  const rows = [
    { label: 'Board Size', value: `${c.board.width} × ${c.board.height}` },
    { label: 'Board Type', value: BOARD_TYPE_NAMES[c.board.type] },
    { label: 'Time Limit', value: c.mode === 'friend' && c.friend.style === 'turnBattle' ? `${c.time.turnSec} seconds per turn` : formatTimeChoice(c.time.roundSec) },
    { label: 'Word List', value: WORD_LIST_NAMES[c.words.list] + (c.words.familyFriendly ? ' (Family Friendly)' : '') },
    { label: 'Shortest Word', value: `${c.words.minLen} letters` },
    { label: 'Longest Word', value: c.words.maxLen ? `${c.words.maxLen} letters` : 'No Limit' },
    { label: 'Moves', value: c.board.diagonal ? '8 ways (also corners)' : '4 ways (no corners)' },
    { label: 'Points', value: SCORING_NAMES[c.score.mode] },
    { label: 'Special Tiles', value: tiles },
    { label: 'Combo', value: c.score.combo.on ? `On (${c.score.combo.timeSec} seconds)` : 'Off' },
    { label: 'Hints', value: c.hints.perRound === 0 ? 'Off' : c.hints.perRound < 0 ? 'Unlimited' : `${c.hints.perRound} per round` },
    { label: 'Number of Rounds', value: String(c.time.rounds) },
    { label: 'How to Win', value: howToWin(c) },
  ];
  if (c.board.wrap) rows.push({ label: 'Wraparound', value: 'On: the edges join' });
  if (c.board.reuse) rows.push({ label: 'Use a Square Again', value: `Up to ${c.board.maxUses} times` });
  if (c.mode !== 'practice' && c.mode === 'friend') rows.push({ label: 'Match Style', value: STYLE_NAMES[c.friend.style] });
  if (c.mode !== 'practice' && c.friend.style !== 'turnBattle') rows.push({ label: 'Same Words', value: SHARED_NAMES[c.score.shared] });
  return rows;
}

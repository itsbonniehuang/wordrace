/** Rule center. Always opens on top of the current screen, never changes the game, and shows only the live rules. */
import { useEffect, useState } from 'react';
import { Modal, Tabs } from '../components/ui';
import { BoardView } from '../components/BoardView';
import { useUI } from '../state/ui';
import { useGame } from '../state/game';
import { defaultConfig, type GameConfig } from '../game/config';
import { scoreTable } from '../game/scoring';
import { describeRules, howToWin, STYLE_NAMES, SHARED_NAMES } from '../game/rulesText';
import type { Board } from '../game/board';

// Demo boards only — never the board of the current game.
const demo = (rows: string, special?: Record<number, Board['cells'][number]['s']>): Board => ({
  w: 3, h: 3, cells: rows.split('').map((t, i) => ({ t: t.toLowerCase(), ...(special?.[i] ? { s: special[i] } : {}) })),
});
const DEMO = demo('CATDOGSEN');

function Demo(p: { path: number[]; board?: Board; caption: string; cfg: GameConfig }) {
  const [k, setK] = useState(1);
  useEffect(() => { const id = setInterval(() => setK((x) => x + 1), 2600); return () => clearInterval(id); }, []);
  return (
    <figure className="demo">
      <BoardView board={p.board ?? DEMO} rules={{ ...p.cfg.board, backtrack: true }} interactive={false} replay={{ path: p.path, key: k }} maxSize={180} letterTilesActive />
      <figcaption>{p.caption}</figcaption>
    </figure>
  );
}

export function HowToPlay() {
  const ui = useUI();
  const game = useGame();
  const cfg: GameConfig = (game.active && game.cfg) || ui.draft || defaultConfig();
  const tiles = cfg.tiles.on;
  const tabs = [
    { id: 'basic', label: 'Basic Rules' }, { id: 'move', label: 'Moving' }, { id: 'use', label: 'Using Letters' },
    { id: 'make', label: 'Making a Word' }, { id: 'points', label: 'Points' },
    ...(tiles || cfg.score.combo.on ? [{ id: 'special', label: 'Special Tiles' }] : []),
    { id: 'friend', label: 'With a Friend' }, { id: 'computer', label: 'Vs Computer' }, { id: 'settings', label: 'Game Settings' },
  ];
  const tab = tabs.some((t) => t.id === ui.howToTab) ? ui.howToTab : 'basic';
  const tb = cfg.friend.style === 'turnBattle';
  return (
    <Modal title="How to Play" onClose={ui.closeHowTo} wide>
      <Tabs value={tab} tabs={tabs} onChange={(t) => useUI.setState({ howToTab: t })} />
      <div className="howto">
        {tab === 'basic' && (<>
          <ul className="big-list">
            <li>Find English words on the board.</li>
            <li>Join letters next to each other.</li>
            <li>Find as many words as you can.</li>
            <li>Long words can give you more points.</li>
          </ul>
          <Demo cfg={cfg} path={[0, 1, 2]} caption="C → A → T makes CAT." />
          {game.active && cfg.time.pauseForRules && <p className="muted">The game is paused while you read.</p>}
        </>)}
        {tab === 'move' && (<>
          {cfg.board.diagonal
            ? <p className="lead">You can move up, down, left, right, or to a corner.</p>
            : <p className="lead">You can move up, down, left or right. In this game you can't move to a corner.</p>}
          <div className="demo-row">
            <Demo cfg={cfg} path={[3, 4, 5]} caption="Left to right: DOG" />
            <Demo cfg={cfg} path={[0, 3, 6]} caption="Up and down" />
            {cfg.board.diagonal && <Demo cfg={cfg} path={[2, 4, 6]} caption="To a corner" />}
          </div>
          {cfg.board.wrap && <p>The edges join in this game. You can go off one side and come back on the other side.</p>}
        </>)}
        {tab === 'use' && (<>
          {cfg.board.reuse
            ? <p className="lead">In this game you can use a square up to {cfg.board.maxUses} times in a word, but not two times in a row.</p>
            : <p className="lead">You can use each square only once in a word.</p>}
          <p>You can use the same letters again in your next word.</p>
          <p>Two squares with the same letter are different squares. You can use both.</p>
          <p>Your word can turn and change direction. It does not need to be a straight line.</p>
          <div className="demo-row">
            {cfg.board.diagonal && <Demo cfg={cfg} path={[0, 4, 3]} caption="C-O-D: the path turns." />}
            <Demo cfg={cfg} path={[5, 4, 7, 6]} caption="G-O-E-S: GOES" />
          </div>
        </>)}
        {tab === 'make' && (<>
          {cfg.controls.autoSubmit
            ? <ul className="big-list"><li>Hold a letter and move to the next letter.</li><li>Let go to play your word.</li></ul>
            : <ul className="big-list"><li>Choose letters one by one.</li><li>Press Submit to play your word.</li></ul>}
          <p>Made a mistake? Move back to the last letter to take it away.</p>
          <p>You can also tap or click letters (Click Mode), or use the keyboard: arrow keys to move, Space to choose, Enter to play, Backspace to undo, Escape to clear.</p>
          <p>Your word needs at least {cfg.words.minLen} letters{cfg.words.maxLen ? ` and at most ${cfg.words.maxLen} letters` : ''}.</p>
          <p>Names of people and places, short forms (like TV) and words with numbers don't count.</p>
          <p>You get points for a word only one time in a round, even if you find it in a new way.</p>
        </>)}
        {tab === 'points' && (<>
          <p className="lead">{cfg.score.mode === 'letter' ? 'Each letter has points. Add them up.' : cfg.score.mode === 'one' ? 'Every word gets 1 point.' : 'Longer words get more points.'}</p>
          <table className="table small">
            <thead><tr><th>{cfg.score.mode === 'letter' ? 'Letters' : 'Word'}</th><th>Points</th></tr></thead>
            <tbody>{scoreTable(cfg).map((r) => <tr key={r.label}><td>{r.label}</td><td>{r.points}</td></tr>)}</tbody>
          </table>
          {cfg.score.longBonusLen > 0 && <p>Words with {cfg.score.longBonusLen}+ letters get {cfg.score.longBonus} extra points.</p>}
          {cfg.score.wrongPenalty > 0 && <p>A wrong word takes away {cfg.score.wrongPenalty} points.</p>}
          {cfg.score.repeatPenalty > 0 && <p>A word you already found takes away {cfg.score.repeatPenalty} points.</p>}
          {cfg.score.hintPenalty > 0 && <p>Each hint takes away {cfg.score.hintPenalty} points.</p>}
          {cfg.words.customListId && cfg.words.customUse === 'bonus' && <p>Words from your word list get {cfg.score.targetBonus} extra points.</p>}
        </>)}
        {tab === 'special' && (<>
          {tiles && <table className="table small"><tbody>
            {cfg.tiles.dl > 0 && <tr><td><b>2×L</b> Double Letter</td><td>{cfg.score.mode === 'letter' ? 'The letter on this square gets 2 × points.' : 'Works only with Letter Points. Not used in this game.'}</td></tr>}
            {cfg.tiles.tl > 0 && <tr><td><b>3×L</b> Triple Letter</td><td>{cfg.score.mode === 'letter' ? 'The letter on this square gets 3 × points.' : 'Works only with Letter Points. Not used in this game.'}</td></tr>}
            {cfg.tiles.dw > 0 && <tr><td><b>2×W</b> Double Word</td><td>Your word gets 2 × points.</td></tr>}
            {cfg.tiles.tw > 0 && <tr><td><b>3×W</b> Triple Word</td><td>Your word gets 3 × points.</td></tr>}
            {cfg.tiles.gold > 0 && <tr><td><b>+{cfg.tiles.goldPoints}</b> Gold Letter</td><td>Get {cfg.tiles.goldPoints} extra points.</td></tr>}
            {cfg.tiles.time > 0 && <tr><td><b>⏱</b> Time Letter</td><td>Get {cfg.tiles.timeSec} more seconds.</td></tr>}
            {cfg.tiles.wild > 0 && <tr><td><b>★</b> Wild Letter</td><td>It can be any letter. If it can make more than one word, you choose.</td></tr>}
            {cfg.tiles.locked > 0 && <tr><td><b>🔒</b> Locked Tile</td><td>You can't use this square.</td></tr>}
            {cfg.board.quTiles && <tr><td><b>Qu</b> QU Tile</td><td>One square, two letters: Q and U.</td></tr>}
          </tbody></table>}
          {tiles && <p>{cfg.tiles.useLimit ? `Each special square works ${cfg.tiles.useLimit === 1 ? 'one time' : `${cfg.tiles.useLimit} times`} for each player in a round.` : 'Special squares work every time.'}</p>}
          {cfg.score.combo.on && <p>Combo: find new words quickly (in {cfg.score.combo.timeSec} seconds) for more points: {cfg.score.combo.tiers.map((t) => `${t.min}+ words ×${t.mult}`).join(', ')}.{cfg.score.combo.resetWrong ? ' A wrong word stops your combo.' : ''}</p>}
        </>)}
        {tab === 'friend' && (<>
          <p className="lead">You and your friend play on the same board.</p>
          <p>Find more words or get more points to win.</p>
          <h4>{STYLE_NAMES[cfg.friend.style]}</h4>
          {cfg.friend.style === 'sameBoard' && <p>You take turns. Each player gets the same board and the same time. Then we compare your points.</p>}
          {cfg.friend.style === 'quickDuel' && <p>Short races, one after the other. Each pair of races uses the same board. Your points from all races are added up.</p>}
          {tb && <p>Take turns to find one word. You have {cfg.time.turnSec} seconds. A word can only be played one time by anyone. You can Pass. The game ends after two passes in a row.</p>}
          {!tb && <p>Same words: {SHARED_NAMES[cfg.score.shared]}.</p>}
          <p className="note">Don't look at the board during your friend's turn.</p>
        </>)}
        {tab === 'computer' && (<>
          <p className="lead">Find more words than the computer before time runs out.</p>
          <p>The computer plays on the same board with the same rules and the same word list. It can't see your words.</p>
          <p>You will see all the computer's words when the game is over.</p>
          <p>When you pause, the computer stops too.</p>
        </>)}
        {tab === 'settings' && (<>
          <p className="lead">{howToWin(cfg)}</p>
          <table className="table small"><tbody>{describeRules(cfg).map((r) => <tr key={r.label}><td>{r.label}</td><td>{r.value}</td></tr>)}</tbody></table>
        </>)}
      </div>
    </Modal>
  );
}

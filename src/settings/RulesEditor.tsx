/** Every game rule, grouped. Each control writes into GameConfig — nothing here is decoration. */
import { Num, Section, Select, Toggle } from '../components/ui';
import { applyDifficulty, COMPUTER_PROFILES, formatTimeChoice, LETTER_POINTS, TIME_CHOICES, type GameConfig } from '../game/config';
import { BOARD_TYPE_DESC, BOARD_TYPE_NAMES, MATCH_NAMES, SCORING_NAMES, SHARED_NAMES, WORD_LIST_DESC, WORD_LIST_NAMES } from '../game/rulesText';
import { useApp } from '../state/app';

type Edit = (fn: (c: GameConfig) => void) => void;

const opt = <T extends string>(names: Record<T, string>) => (Object.keys(names) as T[]).map((k) => ({ value: k, label: names[k] }));

export function BoardSizeField({ c, edit }: { c: GameConfig; edit: Edit }) {
  const square = c.board.width === c.board.height;
  const sizes = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  const value = square ? String(c.board.width) : 'custom';
  return (<>
    <Select label="Board Size" value={value}
      options={[...sizes.map((n) => ({ value: String(n), label: `${n} × ${n} (${n * n} letters)` })), { value: 'custom', label: 'Custom Size' }]}
      onChange={(v) => edit((x) => { if (v === 'custom') { x.board.width = 6; x.board.height = 8; } else { x.board.width = x.board.height = +v; } })} />
    {value === 'custom' && (<>
      <Num label="Board Width" value={c.board.width} min={3} max={12} onChange={(v) => edit((x) => { x.board.width = v; })} />
      <Num label="Board Height" value={c.board.height} min={3} max={12} onChange={(v) => edit((x) => { x.board.height = v; })} />
    </>)}
  </>);
}

export function TimeField({ c, edit, label = 'Time Limit' }: { c: GameConfig; edit: Edit; label?: string }) {
  const custom = !TIME_CHOICES.includes(c.time.roundSec);
  return (<>
    <Select label={label} value={custom ? -1 : c.time.roundSec}
      options={[...TIME_CHOICES.map((s) => ({ value: s, label: formatTimeChoice(s) })), { value: -1, label: 'Custom Time' }]}
      onChange={(v) => edit((x) => { x.time.roundSec = v === -1 ? 90 : v; })} />
    {custom && <Num label="Seconds" value={c.time.roundSec} min={10} max={3600} step={5} onChange={(v) => edit((x) => { x.time.roundSec = v; })} />}
  </>);
}

export function RulesEditor({ c, edit }: { c: GameConfig; edit: Edit }) {
  const lists = useApp((s) => s.lists);
  const boards = useApp((s) => s.boards);
  const letterMode = c.score.mode === 'letter' || (c.score.mode === 'custom' && c.score.customUseLetters);
  const isFriend = c.mode === 'friend';
  const isCpu = c.mode === 'computer';
  return (
    <div className="rules-editor">
      <Section title="Board" desc="Size, letters and moves">
        <BoardSizeField c={c} edit={edit} />
        <Select label="Board Type" hint={BOARD_TYPE_DESC[c.board.type]} value={c.board.customBoardId ? 'custom' : c.board.type}
          options={opt(BOARD_TYPE_NAMES)} onChange={(v) => edit((x) => { x.board.type = v; if (v !== 'custom') x.board.customBoardId = null; else if (!x.board.customBoardId && boards[0]) x.board.customBoardId = boards[0].id; })} />
        {(c.board.type === 'custom' || c.board.customBoardId) && (
          boards.length ? <Select label="My Board" value={c.board.customBoardId ?? ''} options={boards.map((b) => ({ value: b.id, label: `${b.name} (${b.board.w} × ${b.board.h})` }))} onChange={(v) => edit((x) => { x.board.customBoardId = v; x.board.type = 'custom'; })} />
            : <p className="muted">You have no boards yet. Make one in My Boards.</p>
        )}
        <Num label="Vowel Rate" hint="How many squares are A, E, I, O, U." value={Math.round(c.board.vowelRate * 100)} min={25} max={55} suffix="%" onChange={(v) => edit((x) => { x.board.vowelRate = v / 100; })} />
        <Select label="Rare Letters" hint="Q, X, Z, J, K, V" value={c.board.rareLetters} options={[{ value: 'none', label: 'None' }, { value: 'fewer', label: 'Fewer' }, { value: 'normal', label: 'Normal' }, { value: 'more', label: 'More' }]} onChange={(v) => edit((x) => { x.board.rareLetters = v; })} />
        <Toggle label="More Common Letters" value={c.board.moreCommon} onChange={(v) => edit((x) => { x.board.moreCommon = v; })} />
        <Toggle label="More Long Words" value={c.board.moreLong} onChange={(v) => edit((x) => { x.board.moreLong = v; })} />
        <Num label="Minimum Possible Words" hint="0 = we choose a good number." value={c.board.minPossibleWords} min={0} max={5000} step={10} onChange={(v) => edit((x) => { x.board.minPossibleWords = v; })} />
        <Select label="Board Quality" hint="Better quality takes a little longer." value={c.board.quality} options={[{ value: 'fast', label: 'Fast' }, { value: 'normal', label: 'Normal' }, { value: 'best', label: 'Best' }]} onChange={(v) => edit((x) => { x.board.quality = v; })} />
        <label className="row-field"><span className="field-label">Board Seed<small>Same seed + same rules = same board. Empty = new board every time.</small></span>
          <input value={c.board.seed} placeholder="Random" maxLength={24} onChange={(e) => edit((x) => { x.board.seed = e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ''); })} /></label>
        <Toggle label="Allow Diagonal Moves" hint="Move to a corner." value={c.board.diagonal} onChange={(v) => edit((x) => { x.board.diagonal = v; })} />
        <Toggle label="Allow Backtracking" hint="Move back to the last letter to take it away." value={c.board.backtrack} onChange={(v) => edit((x) => { x.board.backtrack = v; })} />
        <Toggle label="Allow Wraparound" hint="The left and right (and top and bottom) edges join." value={c.board.wrap} onChange={(v) => edit((x) => { x.board.wrap = v; })} />
        <Toggle label="Allow Reusing a Square" hint="Use a square again in the same word." value={c.board.reuse} onChange={(v) => edit((x) => { x.board.reuse = v; })} />
        {c.board.reuse && <Num label="Maximum Square Uses" value={c.board.maxUses} min={1} max={3} onChange={(v) => edit((x) => { x.board.maxUses = v; })} />}
        <Toggle label="QU Tiles" hint="Q always comes with U on one square." value={c.board.quTiles} onChange={(v) => edit((x) => { x.board.quTiles = v; })} />
      </Section>

      <Section title="Words" desc="Word list and word length">
        <Select label="Word List" hint={WORD_LIST_DESC[c.words.list]} value={c.words.list} options={opt(WORD_LIST_NAMES)}
          onChange={(v) => edit((x) => { x.words.list = v; if (v === 'custom' && !x.words.customListId && lists[0]) x.words.customListId = lists[0].id; })} />
        <Select label="Custom Words" hint="Use one of your word lists." value={c.words.customListId ?? ''}
          options={[{ value: '', label: 'None' }, ...lists.map((l) => ({ value: l.id, label: `${l.name} (${l.words.length})` }))]}
          onChange={(v) => edit((x) => { x.words.customListId = v || null; if (!v && x.words.list === 'custom') x.words.list = 'all'; })} />
        {c.words.customListId && (
          <Select label="How to Use My Words" value={c.words.customUse}
            options={[{ value: 'bonus', label: 'Bonus Words (extra points)' }, { value: 'add', label: 'Add to All Words' }, { value: 'only', label: 'Only My Words' }, { value: 'practice', label: 'Practice My Words' }]}
            onChange={(v) => edit((x) => { x.words.customUse = v; if (v === 'only') x.words.list = 'custom'; else if (x.words.list === 'custom') x.words.list = 'all'; })} />
        )}
        <Num label="Minimum Word Length" value={c.words.minLen} min={2} max={8} onChange={(v) => edit((x) => { x.words.minLen = v; })} />
        <Select label="Maximum Word Length" value={c.words.maxLen ? 'custom' : 'none'} options={[{ value: 'none', label: 'No Limit' }, { value: 'custom', label: 'Custom' }]}
          onChange={(v) => edit((x) => { x.words.maxLen = v === 'none' ? 0 : Math.max(8, x.words.minLen); })} />
        {c.words.maxLen > 0 && <Num label="Longest Word" value={c.words.maxLen} min={c.words.minLen} max={30} onChange={(v) => edit((x) => { x.words.maxLen = v; })} />}
        <Toggle label="American English" hint="COLOR, CENTER" value={c.words.american} onChange={(v) => edit((x) => { x.words.american = v; })} />
        <Toggle label="British English" hint="COLOUR, CENTRE" value={c.words.british} onChange={(v) => edit((x) => { x.words.british = v; })} />
        <Toggle label="Allow Plural Words" hint="CATS, BOXES" value={c.words.plurals} onChange={(v) => edit((x) => { x.words.plurals = v; })} />
        <Toggle label="Allow Verb Forms" hint="PLAYED, RUNNING" value={c.words.verbForms} onChange={(v) => edit((x) => { x.words.verbForms = v; })} />
        <Toggle label="Allow Rare Words" hint="Very rare words that most people don't know." value={c.words.rare} onChange={(v) => edit((x) => { x.words.rare = v; })} />
        <Toggle label="Family Friendly" hint="No rude words." value={c.words.familyFriendly} onChange={(v) => edit((x) => { x.words.familyFriendly = v; })} />
      </Section>

      <Section title="Time and Rounds">
        <TimeField c={c} edit={edit} label={isFriend && c.friend.style === 'turnBattle' ? 'Time Limit (not used in Turn Battle)' : 'Round Time'} />
        {isFriend && c.friend.style === 'turnBattle' && <Num label="Turn Time" value={c.time.turnSec} min={5} max={120} suffix="s" onChange={(v) => edit((x) => { x.time.turnSec = v; })} />}
        {c.mode !== 'practice' && (<>
          <Select label="How to Win" value={c.match.rule} options={opt(MATCH_NAMES)} onChange={(v) => edit((x) => { x.match.rule = v; if (v === 'bo3') x.time.rounds = 3; if (v === 'bo5') x.time.rounds = 5; if (v === 'single') x.time.rounds = 1; })} />
          {!['single', 'bo3', 'bo5'].includes(c.match.rule) && <Num label="Number of Rounds" hint={c.match.rule === 'firstTo' || c.match.rule === 'goal' ? 'Most rounds we play.' : undefined} value={c.time.rounds} min={1} max={10} onChange={(v) => edit((x) => { x.time.rounds = v; })} />}
          {c.match.rule === 'goal' && <Select label="Goal" value={c.match.metric} options={[{ value: 'score', label: 'Target Score' }, { value: 'words', label: 'Target Words' }, { value: 'length', label: 'Target Word Length' }]} onChange={(v) => edit((x) => { x.match.metric = v; })} />}
          {(c.match.rule === 'firstTo' || c.match.rule === 'goal') && <Num label="Target" value={c.match.target} min={1} max={9999} onChange={(v) => edit((x) => { x.match.target = v; })} />}
          <Select label="If It's a Tie" value={c.match.tieBreak} options={[{ value: 'none', label: 'Keep the Tie' }, { value: 'moreWords', label: 'More Words' }, { value: 'longest', label: 'Longest Word' }, { value: 'bestWord', label: 'Best Word' }, { value: 'extraRound', label: 'Extra Round' }]} onChange={(v) => edit((x) => { x.match.tieBreak = v; })} />
        </>)}
        <Toggle label="Start Countdown" hint="3, 2, 1, GO!" value={c.time.countdown} onChange={(v) => edit((x) => { x.time.countdown = v; })} />
        <Toggle label="Pause for Rules" hint="Stop the clock when you open How to Play." value={c.time.pauseForRules} onChange={(v) => edit((x) => { x.time.pauseForRules = v; })} />
        <Num label="Pause Limit" hint="0 = no limit." value={c.time.pauseLimit} min={0} max={20} onChange={(v) => edit((x) => { x.time.pauseLimit = v; })} />
      </Section>

      <Section title="Points">
        <Select label="Scoring Mode" value={c.score.mode} options={opt(SCORING_NAMES)} onChange={(v) => edit((x) => { x.score.mode = v; })} />
        {c.score.mode === 'custom' && (<>
          <div className="grid-fields">
            {[2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
              <Num key={n} label={`${n}${n === 10 ? '+' : ''} letters`} value={c.score.wordPoints[n] ?? c.score.wordPoints[c.score.wordPoints.length - 1] ?? 0} min={0} max={200}
                onChange={(v) => edit((x) => { const wp = [...x.score.wordPoints]; while (wp.length <= 10) wp.push(wp[wp.length - 1] ?? 0); wp[n] = v; x.score.wordPoints = wp; })} />
            ))}
          </div>
          <Toggle label="Add Letter Points" value={c.score.customUseLetters} onChange={(v) => edit((x) => { x.score.customUseLetters = v; })} />
        </>)}
        {letterMode && (
          <Section title="Custom Letter Points">
            <div className="grid-fields letters">
              {Object.keys(LETTER_POINTS).sort().map((l) => (
                <Num key={l} label={l.toUpperCase()} value={c.score.letterPoints[l] ?? 0} min={0} max={20} onChange={(v) => edit((x) => { x.score.letterPoints = { ...x.score.letterPoints, [l]: v }; })} />
              ))}
            </div>
          </Section>
        )}
        <Num label="Long Word Bonus: Length" hint="0 = off" value={c.score.longBonusLen} min={0} max={15} onChange={(v) => edit((x) => { x.score.longBonusLen = v; })} />
        {c.score.longBonusLen > 0 && <Num label="Long Word Bonus: Points" value={c.score.longBonus} min={0} max={100} onChange={(v) => edit((x) => { x.score.longBonus = v; })} />}
        {c.mode !== 'practice' && !(isFriend && c.friend.style === 'turnBattle') && (<>
          <Select label="Same Words" hint="When you both find the same word." value={c.score.shared} options={opt(SHARED_NAMES)} onChange={(v) => edit((x) => { x.score.shared = v; })} />
          {c.score.shared === 'uniqueBonus' && <Num label="Unique Word Bonus" value={c.score.uniqueBonus} min={0} max={50} onChange={(v) => edit((x) => { x.score.uniqueBonus = v; })} />}
        </>)}
        <Toggle label="Combo Bonus" hint="More points for quick words." value={c.score.combo.on} onChange={(v) => edit((x) => { x.score.combo.on = v; })} />
        {c.score.combo.on && (<>
          <Num label="Combo Time" value={c.score.combo.timeSec} min={1} max={30} suffix="s" onChange={(v) => edit((x) => { x.score.combo.timeSec = v; })} />
          {c.score.combo.tiers.map((t, i) => (
            <Num key={i} label={`Combo ${t.min}+ words`} value={t.mult} min={1} max={5} step={0.1} suffix="×" onChange={(v) => edit((x) => { x.score.combo.tiers[i].mult = v; })} />
          ))}
          <Num label="Max Combo" value={c.score.combo.max} min={1} max={99} onChange={(v) => edit((x) => { x.score.combo.max = v; })} />
          <Toggle label="Reset on Wrong Word" value={c.score.combo.resetWrong} onChange={(v) => edit((x) => { x.score.combo.resetWrong = v; })} />
          <Toggle label="Reset on Repeated Word" value={c.score.combo.resetRepeat} onChange={(v) => edit((x) => { x.score.combo.resetRepeat = v; })} />
        </>)}
        <Num label="Wrong Word Penalty" value={c.score.wrongPenalty} min={0} max={20} onChange={(v) => edit((x) => { x.score.wrongPenalty = v; })} />
        <Num label="Repeat Word Penalty" value={c.score.repeatPenalty} min={0} max={20} onChange={(v) => edit((x) => { x.score.repeatPenalty = v; })} />
        <Num label="Hint Penalty" value={c.score.hintPenalty} min={0} max={20} onChange={(v) => edit((x) => { x.score.hintPenalty = v; })} />
        {c.words.customListId && c.words.customUse === 'bonus' && <Num label="Bonus Word Points" value={c.score.targetBonus} min={0} max={50} onChange={(v) => edit((x) => { x.score.targetBonus = v; })} />}
      </Section>

      <Section title="Special Tiles">
        <Toggle label="Enable Special Tiles" value={c.tiles.on} onChange={(v) => edit((x) => { x.tiles.on = v; })} />
        {c.tiles.on && (<>
          {!letterMode && <p className="note">Double Letter and Triple Letter only work with Letter Points. They do nothing now.</p>}
          <div className="grid-fields">
            <Num label="Double Letter" value={c.tiles.dl} min={0} max={20} onChange={(v) => edit((x) => { x.tiles.dl = v; })} disabled={!letterMode} />
            <Num label="Triple Letter" value={c.tiles.tl} min={0} max={20} onChange={(v) => edit((x) => { x.tiles.tl = v; })} disabled={!letterMode} />
            <Num label="Double Word" value={c.tiles.dw} min={0} max={20} onChange={(v) => edit((x) => { x.tiles.dw = v; })} />
            <Num label="Triple Word" value={c.tiles.tw} min={0} max={20} onChange={(v) => edit((x) => { x.tiles.tw = v; })} />
            <Num label="Gold Letter" value={c.tiles.gold} min={0} max={20} onChange={(v) => edit((x) => { x.tiles.gold = v; })} />
            <Num label="Time Letter" value={c.tiles.time} min={0} max={20} onChange={(v) => edit((x) => { x.tiles.time = v; })} />
            <Num label="Wild Letter" value={c.tiles.wild} min={0} max={20} onChange={(v) => edit((x) => { x.tiles.wild = v; })} />
            <Num label="Locked Tile" value={c.tiles.locked} min={0} max={20} onChange={(v) => edit((x) => { x.tiles.locked = v; })} />
          </div>
          <Num label="Gold Letter Points" value={c.tiles.goldPoints} min={1} max={50} onChange={(v) => edit((x) => { x.tiles.goldPoints = v; })} />
          <Num label="Extra Time" value={c.tiles.timeSec} min={1} max={30} suffix="s" onChange={(v) => edit((x) => { x.tiles.timeSec = v; })} />
          <Num label="Bonus Use Limit" hint="Times each special square works for each player in a round. 0 = no limit." value={c.tiles.useLimit} min={0} max={10} onChange={(v) => edit((x) => { x.tiles.useLimit = v; })} />
        </>)}
      </Section>

      <Section title="Hints">
        <Select label="Hints" value={[0, 1, 3, 5, -1].includes(c.hints.perRound) ? c.hints.perRound : 99}
          options={[{ value: 0, label: 'No Hints' }, { value: 1, label: '1 Hint per Round' }, { value: 3, label: '3 Hints per Round' }, { value: 5, label: '5 Hints per Round' }, { value: -1, label: 'Unlimited Hints' }, { value: 99, label: 'Custom Limit' }]}
          onChange={(v) => edit((x) => { x.hints.perRound = v === 99 ? 10 : v; })} />
        {![0, 1, 3, 5, -1].includes(c.hints.perRound) && <Num label="Hints per Round" value={c.hints.perRound} min={1} max={99} onChange={(v) => edit((x) => { x.hints.perRound = v; })} />}
        <Num label="Hint Cooldown" value={c.hints.cooldownSec} min={0} max={60} suffix="s" onChange={(v) => edit((x) => { x.hints.cooldownSec = v; })} />
        <Num label="Hint Time Cost" hint="Seconds taken away for each hint." value={c.hints.timeCost} min={0} max={30} suffix="s" onChange={(v) => edit((x) => { x.hints.timeCost = v; })} />
        <Toggle label="Allow Full Answer" hint="The last hint shows the whole word." value={c.hints.allowFull} onChange={(v) => edit((x) => { x.hints.allowFull = v; })} />
      </Section>

      {isCpu && (
        <Section title="Computer">
          <Select label="Difficulty" value={c.computer.difficulty}
            options={[...(Object.keys(COMPUTER_PROFILES) as (keyof typeof COMPUTER_PROFILES)[]).map((k) => ({ value: k as GameConfig['computer']['difficulty'], label: `${COMPUTER_PROFILES[k].tag} — ${COMPUTER_PROFILES[k].name}` })), { value: 'custom', label: 'Custom Computer' }]}
            onChange={(v) => edit((x) => applyDifficulty(x, v))} />
          <label className="row-field"><span className="field-label">Computer Name</span><input value={c.computer.name} maxLength={16} onChange={(e) => edit((x) => { x.computer.name = e.target.value; })} /></label>
          <label className="row-field"><span className="field-label">Computer Icon</span><input value={c.computer.icon} maxLength={4} onChange={(e) => edit((x) => { x.computer.icon = e.target.value; })} /></label>
          <Num label="Words per Minute" value={c.computer.wpm} min={1} max={80} onChange={(v) => edit((x) => { x.computer.wpm = v; })} />
          <Num label="Shortest Word" value={c.computer.minLen} min={2} max={12} onChange={(v) => edit((x) => { x.computer.minLen = v; })} />
          <Num label="Favorite Word Length" value={c.computer.prefLen} min={2} max={16} onChange={(v) => edit((x) => { x.computer.prefLen = v; })} />
          <Num label="Longest Word" value={c.computer.maxLen} min={2} max={20} onChange={(v) => edit((x) => { x.computer.maxLen = v; })} />
          <Num label="Common Word Preference" value={Math.round(c.computer.commonPref * 100)} min={0} max={100} step={5} suffix="%" onChange={(v) => edit((x) => { x.computer.commonPref = v / 100; })} />
          <Num label="Long Word Preference" value={Math.round(c.computer.longPref * 100)} min={0} max={100} step={5} suffix="%" onChange={(v) => edit((x) => { x.computer.longPref = v / 100; })} />
          <Toggle label="Bonus Tile Strategy" hint="Looks for special squares." value={c.computer.bonusStrategy} onChange={(v) => edit((x) => { x.computer.bonusStrategy = v; })} />
          <Select label="Thinking Speed" value={c.computer.thinking} options={[{ value: 'slow', label: 'Slow' }, { value: 'normal', label: 'Normal' }, { value: 'fast', label: 'Fast' }]} onChange={(v) => edit((x) => { x.computer.thinking = v; })} />
          <Select label="Score Strategy" value={c.computer.strategy} options={[{ value: 'count', label: 'Many Words' }, { value: 'balanced', label: 'Balanced' }, { value: 'score', label: 'High Points' }]} onChange={(v) => edit((x) => { x.computer.strategy = v; })} />
          <Toggle label="Show Computer Score" value={c.computer.showScore} onChange={(v) => edit((x) => { x.computer.showScore = v; })} />
          <Toggle label="Show Computer Words" hint="Good for learning. Shows each word the computer finds." value={c.computer.showWords} onChange={(v) => edit((x) => { x.computer.showWords = v; })} />
        </Section>
      )}

      {isFriend && c.friend.style !== 'turnBattle' && (
        <Section title="Players">
          <Toggle label="Hide Opponent Score" value={c.friend.hideOpponentScore} onChange={(v) => edit((x) => { x.friend.hideOpponentScore = v; })} />
          <Toggle label="Hide Opponent Words" hint="Always on in Same Board Race, so it's fair." value={true} disabled onChange={() => {}} />
        </Section>
      )}

      <Section title="Controls">
        <Toggle label="Auto Submit" hint="Let go to play your word. Off = press Submit." value={c.controls.autoSubmit} onChange={(v) => edit((x) => { x.controls.autoSubmit = v; })} />
        <Toggle label="Show Word Preview" value={c.controls.preview} onChange={(v) => edit((x) => { x.controls.preview = v; })} />
        <Toggle label="Live Word Check" hint="Shows ✓ while you make a real word." value={c.controls.liveCheck} onChange={(v) => edit((x) => { x.controls.liveCheck = v; })} />
        <Toggle label="Clear on Wrong Word" hint="Only for Submit mode." value={c.controls.clearOnWrong} disabled={c.controls.autoSubmit} onChange={(v) => edit((x) => { x.controls.clearOnWrong = v; })} />
        <Toggle label="Type a Word" hint="Type words with the keyboard. This can change how fair a race is." value={c.controls.typeWord} onChange={(v) => edit((x) => { x.controls.typeWord = v; })} />
      </Section>
    </div>
  );
}

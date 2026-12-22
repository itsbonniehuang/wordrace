/** Word Book (all saved / found words) and the "Review My Words" flash cards. */
import { useMemo, useState } from 'react';
import { Btn, Screen, Tabs, VirtualList } from '../components/ui';
import { useApp, type WordEntry } from '../state/app';
import { useUI } from '../state/ui';
import { engine } from '../services/engine';
import { downloadText } from '../services/storage';
import { speak } from '../services/audio';
import { estimatedLevel } from '../game/dictionary';
import { WordDetail, useDefs } from './WordDetail';

type Cat = 'all' | 'mine' | 'new' | 'saved' | 'fav' | 'learn';
const WEEK = 7 * 24 * 3600 * 1000;

export function WordBookScreen() {
  useDefs();
  const ui = useUI();
  const wb = useApp((s) => s.wordbook);
  const update = useApp((s) => s.updateWordbook);
  const learning = useApp((s) => s.settings.learning);
  const [cat, setCat] = useState<Cat>('all');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<'az' | 'recent' | 'found' | 'score' | 'length'>('recent');
  const [sel, setSel] = useState<string | null>(null);

  const all = Object.values(wb);
  const filtered = useMemo(() => {
    let l = all;
    if (cat === 'mine') l = l.filter((e) => e.timesFound > 0);
    if (cat === 'new') l = l.filter((e) => e.firstFound && Date.now() - e.firstFound < WEEK && !e.known);
    if (cat === 'saved') l = l.filter((e) => e.saved);
    if (cat === 'fav') l = l.filter((e) => e.favorite);
    if (cat === 'learn') l = l.filter((e) => e.toLearn && !e.known);
    if (q) l = l.filter((e) => e.word.includes(q.toLowerCase()));
    const s = [...l];
    s.sort((a, b) => sort === 'az' ? (a.word < b.word ? -1 : 1) : sort === 'found' ? b.timesFound - a.timesFound : sort === 'score' ? b.bestScore - a.bestScore : sort === 'length' ? b.word.length - a.word.length : (b.lastFound || 0) - (a.lastFound || 0));
    return s;
  }, [wb, cat, q, sort]);

  const exportCsv = () => {
    const rows = [['Word', 'Meaning', 'Example', 'Level (estimated)', 'Times Found', 'First Found', 'Last Found', 'Best Score', 'Saved', 'Favorite', 'Word to Learn']];
    for (const e of filtered) {
      const m = engine.meaning(e.word);
      rows.push([e.word, m?.def ?? '', m?.ex ?? '', estimatedLevel(engine.dict?.level(e.word)), String(e.timesFound), e.firstFound ? new Date(e.firstFound).toISOString().slice(0, 10) : '', e.lastFound ? new Date(e.lastFound).toISOString().slice(0, 10) : '', String(e.bestScore), e.saved ? 'yes' : '', e.favorite ? 'yes' : '', e.toLearn ? 'yes' : '']);
    }
    downloadText('word-book.csv', rows.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(',')).join('\n'), 'text/csv');
  };
  const exportTxt = () => downloadText('word-book.txt', filtered.map((e) => e.word).join('\n'));
  const del = (w: string) => { update((x) => { delete x[w]; }); setSel(null); };

  return (
    <Screen title="Word Book" onBack={ui.back} actions={<>
      <Btn small kind="primary" onClick={() => ui.go({ id: 'review' })}>Review My Words</Btn>
      <Btn small onClick={exportCsv}>CSV</Btn><Btn small onClick={exportTxt}>TXT</Btn>
    </>}>
      <Tabs value={cat} onChange={(c) => { setCat(c); setSel(null); }} tabs={[
        { id: 'all', label: `All Words (${all.length})` }, { id: 'mine', label: 'My Words' }, { id: 'new', label: 'New Words' },
        { id: 'saved', label: 'Saved Words' }, { id: 'fav', label: 'Favorite Words' }, { id: 'learn', label: 'Words to Learn' },
      ]} />
      <div className="row gap wrap filters">
        <input className="grow" placeholder="Search Words" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search Words" />
        <select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} aria-label="Sort">
          <option value="recent">Last Found</option><option value="az">A–Z</option><option value="found">Times Found</option><option value="score">Best Score</option><option value="length">Length</option>
        </select>
      </div>
      <div className="wb-split">
        <VirtualList items={filtered} rowHeight={46} height={Math.max(300, window.innerHeight - 300)} empty="No words here yet. Play a game to find some!"
          render={(e: WordEntry) => (
            <button className={`word-row ${sel === e.word ? 'on' : ''}`} onClick={() => setSel(e.word)}>
              <span className="wr-word">{e.word.toUpperCase()}</span>
              <span className="wr-tags">
                {e.favorite && <i className="tag">★</i>}{e.toLearn && !e.known && <i className="tag">to learn</i>}{e.known && <i className="tag you">known</i>}
                {e.source === 'missed' && !e.timesFound && <i className="tag opp">missed</i>}
                {learning.showLevels && <i className="tag">{estimatedLevel(engine.dict?.level(e.word))}</i>}
              </span>
              <small>{e.timesFound ? `×${e.timesFound}` : ''}</small>
            </button>
          )} />
        <div className="detail panel">
          {sel && wb[sel] ? (<>
            <WordDetail word={sel} />
            <table className="table small"><tbody>
              <tr><td>Times Found</td><td>{wb[sel].timesFound}</td></tr>
              <tr><td>First Found</td><td>{wb[sel].firstFound ? new Date(wb[sel].firstFound).toLocaleDateString() : '—'}</td></tr>
              <tr><td>Last Found</td><td>{wb[sel].lastFound ? new Date(wb[sel].lastFound).toLocaleDateString() : '—'}</td></tr>
              <tr><td>Best Score</td><td>{wb[sel].bestScore || '—'}</td></tr>
            </tbody></table>
            <Btn small kind="danger" onClick={() => del(sel)}>Delete Word</Btn>
          </>) : <p className="muted">Choose a word to see more.</p>}
        </div>
      </div>
    </Screen>
  );
}

export function ReviewScreen() {
  useDefs();
  const ui = useUI();
  const wb = useApp((s) => s.wordbook);
  const update = useApp((s) => s.updateWordbook);
  const learning = useApp((s) => s.settings.learning);
  const [deck] = useState(() => {
    const list = Object.values(wb).filter((e) => !e.known && (e.toLearn || e.saved || (learning.reviewMissed && e.source === 'missed')));
    const pool = list.length ? list : Object.values(wb).filter((e) => !e.known);
    return pool.sort(() => Math.random() - 0.5).slice(0, 20).map((e) => e.word);
  });
  const [i, setI] = useState(0);
  const [flip, setFlip] = useState(false);
  const [score, setScore] = useState({ know: 0, more: 0 });
  const w = deck[i];
  const m = w ? engine.meaning(w) : null;
  const answer = (know: boolean) => {
    update((x) => { const e = x[w]; if (e) { e.known = know; e.toLearn = !know; } });
    setScore((s) => ({ know: s.know + (know ? 1 : 0), more: s.more + (know ? 0 : 1) }));
    setFlip(false); setI(i + 1);
  };
  return (
    <Screen title="Review My Words" onBack={ui.back}>
      {!deck.length ? <p className="lead center">Save some words first. Then come back to review them.</p> : i >= deck.length ? (
        <div className="center panel">
          <h2>Well done!</h2>
          <p className="lead">You know {score.know} words. {score.more} words need more practice.</p>
          <div className="row gap center"><Btn kind="primary" onClick={() => ui.go({ id: 'wordbook' })}>Word Book</Btn><Btn onClick={() => ui.go({ id: 'menu' })}>Main Menu</Btn></div>
        </div>
      ) : (
        <div className="review">
          <p className="muted center">Card {i + 1} of {deck.length}</p>
          <button className={`flashcard ${flip ? 'flipped' : ''}`} onClick={() => { setFlip(!flip); if (!flip && learning.readAloud) speak(w, learning.accent); }} aria-label="Turn the card">
            {!flip ? <span className="fc-word">{w.toUpperCase()}</span> : (
              <span className="fc-back">
                <b>{w.toUpperCase()}</b>{m && <em>{m.pos}</em>}
                <span>{m ? m.def : 'No meaning available yet.'}</span>
                {m?.ex && <i>{m.ex}</i>}
              </span>
            )}
          </button>
          <p className="muted center">{flip ? ' ' : 'Do you know this word? Tap the card to check.'}</p>
          <div className="row gap center">
            <Btn onClick={() => speak(w, learning.accent)}>🔊</Btn>
            <Btn kind="primary" onClick={() => answer(true)}>I Know This Word</Btn>
            <Btn onClick={() => answer(false)}>I Need More Practice</Btn>
          </div>
        </div>
      )}
    </Screen>
  );
}

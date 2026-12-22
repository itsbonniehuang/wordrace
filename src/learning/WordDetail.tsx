/** Word card: meaning, example, estimated level, sound, points and path replay. */
import { useEffect, useState } from 'react';
import { engine } from '../services/engine';
import { speak, canSpeak } from '../services/audio';
import { estimatedLevel } from '../game/dictionary';
import { useApp } from '../state/app';
import { newEntry } from '../state/progress';
import { BoardView } from '../components/BoardView';
import type { Board } from '../game/board';
import type { GameConfig } from '../game/config';
import { Btn } from '../components/ui';
import { useUI } from '../state/ui';

export function useDefs() {
  const [, force] = useState(0);
  useEffect(() => { engine.loadDefs(); return engine.onChange(() => force((x) => x + 1)) as unknown as () => void; }, []);
  return engine.defsLoaded;
}

export function WordDetail(p: {
  word: string; points?: number; pointsNote?: string; board?: Board | null; paths?: number[][]; cfg?: GameConfig; source?: 'mine' | 'opponent' | 'missed';
}) {
  useDefs();
  const learning = useApp((s) => s.settings.learning);
  const entry = useApp((s) => s.wordbook[p.word]);
  const updateWordbook = useApp((s) => s.updateWordbook);
  const toast = useUI((s) => s.toast);
  const [way, setWay] = useState(0);
  const [replayKey, setReplayKey] = useState(1);
  const m = engine.meaning(p.word);
  const lvl = engine.dict?.level(p.word);
  const info = engine.dict?.info(p.word);
  useEffect(() => { setWay(0); setReplayKey((k) => k + 1); }, [p.word]);
  useEffect(() => { if (learning.readAloud) speak(p.word, learning.accent); }, [p.word]);

  const toggle = (k: 'saved' | 'favorite' | 'toLearn') => {
    updateWordbook((wb) => {
      const e = (wb[p.word] ??= newEntry(p.word, p.source ?? 'saved'));
      e[k] = !e[k];
      if (k !== 'saved' && e[k]) e.saved = true;
    });
  };
  const path = p.paths?.[way % (p.paths.length || 1)];
  const doSpeak = (a: 'us' | 'uk') => { if (!speak(p.word, a)) toast('Sound is not available on this device.', 'info'); };

  return (
    <div className="word-detail">
      <div className="wd-top">
        <div>
          <h3 className="wd-word">{p.word.toUpperCase()}</h3>
          <div className="wd-meta">
            {m && <em>{m.pos}</em>}
            {learning.showLevels && <span className="chip" title="Estimated from how often the word is used. Not an official CEFR level.">Estimated Level: {estimatedLevel(lvl)}</span>}
            {info?.variant === 'american' && <span className="chip">American spelling</span>}
            {info?.variant === 'british' && <span className="chip">British spelling</span>}
            {p.points !== undefined && <span className="chip gold">+{p.points} points</span>}
          </div>
        </div>
        <div className="wd-sound">
          {canSpeak() ? (<>
            <Btn small onClick={() => doSpeak('us')} title="American English">🔊 US</Btn>
            <Btn small onClick={() => doSpeak('uk')} title="British English">🔊 UK</Btn>
          </>) : <small className="muted">Sound is not available.</small>}
        </div>
      </div>
      {learning.showMeanings && (
        <div className="wd-meaning">
          {!engine.defsLoaded ? <p className="muted">Loading meaning...</p> : m ? (<>
            {m.base && <p className="muted">A form of <b>{m.base.toUpperCase()}</b>.</p>}
            <p>{m.def}</p>
            {learning.showExamples && m.ex && <p className="wd-example">Example: <i>{m.ex}</i></p>}
          </>) : <p className="muted">No meaning available yet.</p>}
        </div>
      )}
      {p.pointsNote && <p className="muted small">{p.pointsNote}</p>}
      {p.board && path && learning.showPaths && (
        <div className="wd-board">
          <BoardView board={p.board} rules={{ diagonal: p.cfg?.board.diagonal ?? true, wrap: p.cfg?.board.wrap ?? false, reuse: p.cfg?.board.reuse ?? false, maxUses: p.cfg?.board.maxUses ?? 1, backtrack: true }}
            interactive={false} replay={{ path, key: replayKey + way * 1000 }} maxSize={260} letterTilesActive />
          <div className="row gap">
            <Btn small onClick={() => setReplayKey((k) => k + 1)}>▶ Play Again</Btn>
            {(p.paths?.length ?? 0) > 1 && <Btn small onClick={() => { setWay((w) => w + 1); setReplayKey((k) => k + 1); }}>Show Another Way</Btn>}
          </div>
        </div>
      )}
      <div className="row gap wrap">
        <Btn small kind={entry?.saved ? 'primary' : 'plain'} onClick={() => toggle('saved')}>{entry?.saved ? '✓ Saved' : '+ Save Word'}</Btn>
        <Btn small kind={entry?.favorite ? 'gold' : 'plain'} onClick={() => toggle('favorite')}>{entry?.favorite ? '★ Favorite' : '☆ Favorite'}</Btn>
        <Btn small kind={entry?.toLearn ? 'primary' : 'plain'} onClick={() => toggle('toLearn')}>{entry?.toLearn ? '✓ Word to Learn' : 'Word to Learn'}</Btn>
      </div>
    </div>
  );
}

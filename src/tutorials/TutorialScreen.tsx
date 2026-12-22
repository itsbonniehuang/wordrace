/** Hands-on tutorial: 8 short steps. Every step can be skipped, replayed or gone back to. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Btn, Screen, fmtTime } from '../components/ui';
import { BoardView, type FlashKind } from '../components/BoardView';
import { pathPattern, type Board } from '../game/board';
import { defaultConfig } from '../game/config';
import { racePoints } from '../game/scoring';
import { engine } from '../services/engine';
import { sound } from '../services/audio';
import { useUI } from '../state/ui';
import { useApp } from '../state/app';

const B = (rows: string[]): Board => ({ w: rows[0].length, h: rows.length, cells: rows.join('').split('').map((t) => ({ t: t.toLowerCase() })) });

interface Step {
  title: string;
  text: string[];
  board?: Board;
  target?: string[]; // words that finish the step
  need?: number; // or: find this many words
  check?: (found: string[]) => boolean;
  hintPath?: number[];
  timed?: number;
}

const STEPS: Step[] = [
  { title: 'Find a Word', text: ['Hold the C, then move to A and T.', 'Let go to play the word CAT.'], board: B(['CAT', 'DOG', 'SEN']), target: ['cat'], hintPath: [0, 1, 2] },
  { title: 'Move to a Corner', text: ['You can also move to a corner.', 'Find TOP: start at T and go down to the corners.'], board: B(['TBN', 'ROS', 'LMP']), target: ['top'], hintPath: [0, 4, 8] },
  { title: 'Change Your Way', text: ['A word can turn. It does not need to be a straight line.', 'Find GOES.'], board: B(['CAT', 'DOG', 'SEN']), target: ['goes'], hintPath: [5, 4, 7, 6] },
  { title: "Don't Use a Square Twice", text: ['You can use each square only once in a word.', 'BOOK has two O letters, so use two different O squares. Find BOOK.'], board: B(['BOX', 'KOM', 'LIP']), target: ['book'], hintPath: [0, 1, 4, 3] },
  { title: 'Find More Words', text: ['After a word, all the letters come back.', 'You can use them again. Find any 3 words.'], board: B(['CAT', 'DOG', 'SEN']), need: 3 },
  { title: 'Get Points', text: ['Long words get more points.', `With Race Points: 3 letters = ${racePoints(3)} points, 5 letters = ${racePoints(5)} points.`, 'Find a 3-letter word and a 5-letter word (try STONE).'], board: B(['STO', 'ENE', 'RAT']), check: (f) => f.some((w) => w.length === 3) && f.some((w) => w.length >= 5) },
  { title: 'Beat the Clock', text: ['Now find as many words as you can in 15 seconds!'], board: B(['SERA', 'TION', 'PLEC', 'DAMS']), timed: 15 },
  { title: 'Ready to Race', text: ["You're ready!", "Let's find some words."] },
];

export function TutorialScreen() {
  const ui = useUI();
  const settings = useApp((s) => s.settings);
  const [step, setStep] = useState(0);
  const [found, setFound] = useState<string[]>([]);
  const [msg, setMsg] = useState('');
  const [flash, setFlash] = useState<{ path: number[]; kind: FlashKind; key: number } | null>(null);
  const [timeLeft, setTimeLeft] = useState(0);
  const [started, setStarted] = useState(false);
  const [current, setCurrent] = useState('');
  const s = STEPS[step];
  const lex = useMemo(() => (engine.dict ? engine.lexicon(defaultConfig(), null) : null), [engine.dict]);
  const timer = useRef<number | null>(null);

  useEffect(() => { setFound([]); setMsg(''); setStarted(false); setTimeLeft((s.timed ?? 0) * 1000); }, [step]);
  useEffect(() => {
    if (!s.timed || !started) return;
    const t0 = performance.now();
    const total = s.timed * 1000;
    timer.current = window.setInterval(() => {
      const left = total - (performance.now() - t0);
      setTimeLeft(Math.max(0, left));
      if (left <= 0) { clearInterval(timer.current!); sound.timeUp(); setMsg(`Time's up! You found ${foundRef.current.length} words.`); }
    }, 100);
    return () => { if (timer.current) clearInterval(timer.current); };
  }, [started, step]);
  const foundRef = useRef(found);
  foundRef.current = found;

  const done = s.target ? s.target.every((w) => found.includes(w)) : s.need ? found.length >= s.need : s.check ? s.check(found) : s.timed ? started && timeLeft <= 0 : true;
  const canPlay = !!s.board && (!s.timed || (started && timeLeft > 0)) && !(done && !s.timed && !s.need && !s.check && s.target);

  const onSubmit = (path: number[]) => {
    if (!s.board) return;
    const w = pathPattern(s.board, path);
    const key = Date.now();
    if (w.length < 3) { setMsg('Your word is too short.'); setFlash({ path, kind: 'bad', key }); sound.wrong(); return; }
    if (found.includes(w)) { setMsg('Already found!'); setFlash({ path, kind: 'repeat', key }); sound.repeat(); return; }
    const ok = s.target && !s.need && !s.check && !s.timed ? s.target.includes(w) || !!lex?.has(w) : !!lex?.has(w);
    if (!ok) { setMsg('Not in our word list.'); setFlash({ path, kind: 'bad', key }); sound.wrong(); return; }
    sound.success(w.length);
    setFlash({ path, kind: w.length >= 5 ? 'big' : 'ok', key });
    setFound((f) => [...f, w]);
    setMsg(`${w.toUpperCase()} +${racePoints(w.length)}${s.target && !s.target.includes(w) ? ' — good word! Now try ' + s.target.find((t) => !found.includes(t))!.toUpperCase() + '.' : ''}`);
  };

  const finish = () => ui.go({ id: 'menu' });

  return (
    <Screen title="Tutorial" onBack={ui.back} actions={<Btn small onClick={finish}>Skip</Btn>}>
      <div className="tutorial">
        <ol className="tut-steps" aria-label="Steps">
          {STEPS.map((x, i) => <li key={i} className={i === step ? 'on' : i < step ? 'done' : ''}><button onClick={() => setStep(i)}>{i + 1}</button></li>)}
        </ol>
        <div className="tut-body panel">
          <h2>Step {step + 1} — {s.title}</h2>
          {s.text.map((t) => <p key={t} className="lead">{t}</p>)}
          {s.board && (
            <div className="tut-board">
              <div className="current-word small">{current ? current.toUpperCase().split('').join(' ') : ' '}</div>
              <BoardView board={s.board} rules={{ diagonal: true, wrap: false, reuse: false, maxUses: 1, backtrack: true }} interactive={canPlay}
                input={settings.controls.input} autoSubmit={settings.controls.input === 'drag'} onSubmit={onSubmit} flash={flash} maxSize={320}
                onPath={(p) => setCurrent(p.length ? pathPattern(s.board!, p) : '')}
                highlight={!found.length && s.hintPath ? [s.hintPath[0]] : undefined} hintPath={!found.length ? s.hintPath : undefined} />
              {s.timed && (
                <div className="row gap center">
                  {!started ? <Btn kind="primary" onClick={() => setStarted(true)}>Start (15 seconds)</Btn> : <span className="timer small">{fmtTime(timeLeft)}</span>}
                </div>
              )}
              <p className={`tut-msg ${done ? 'ok' : ''}`} role="status">{msg || ' '}</p>
              {found.length > 0 && <p className="muted">Found: {found.map((w) => w.toUpperCase()).join(', ')}</p>}
            </div>
          )}
          {!s.board && <div className="center"><div className="title-tiles small">{'READY'.split('').map((c, i) => <span key={i} className="tt">{c}</span>)}</div></div>}
          <div className="row gap center tut-nav">
            <Btn onClick={() => setStep(Math.max(0, step - 1))} disabled={step === 0}>Back</Btn>
            {s.board && <Btn onClick={() => { setFound([]); setMsg(''); setStarted(false); setTimeLeft((s.timed ?? 0) * 1000); }}>Play Again</Btn>}
            {step < STEPS.length - 1
              ? <Btn kind={done ? 'primary' : 'plain'} onClick={() => setStep(step + 1)}>{done ? 'Next' : 'Skip This Step'}</Btn>
              : <Btn kind="primary" onClick={() => ui.go({ id: 'setup', mode: 'computer' })}>Play Now</Btn>}
          </div>
        </div>
      </div>
    </Screen>
  );
}

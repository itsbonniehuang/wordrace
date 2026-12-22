import { useEffect } from 'react';
import { useUI } from './state/ui';
import { useApp } from './state/app';
import { applyLook } from './themes/themes';
import { sound } from './services/audio';
import { engine } from './services/engine';
import { installProgress } from './state/progress';
import { MenuScreen } from './screens/MenuScreen';
import { SetupScreen } from './screens/SetupScreen';
import { GameScreen } from './screens/GameScreen';
import { ResultsScreen } from './results/ResultsScreen';
import { HowToPlay } from './screens/HowToPlay';
import { TutorialScreen } from './tutorials/TutorialScreen';
import { SettingsScreen } from './settings/SettingsScreen';
import { WordBookScreen, ReviewScreen } from './learning/WordBookScreen';
import { StatsScreen, AboutScreen } from './screens/StatsScreen';
import { BoardsScreen, EditorScreen } from './screens/BoardsScreen';
import { ListsScreen } from './screens/ListsScreen';
import { useGame } from './state/game';
import { Dialogs } from './components/Dialogs';

installProgress();
engine.ready().catch(() => {});

export function App() {
  const ui = useUI();
  const settings = useApp((s) => s.settings);
  const gameActive = useGame((s) => s.active);
  const hasCfg = useGame((s) => !!s.cfg);

  useEffect(() => { applyLook(settings.look, settings.a11y); }, [settings.look, settings.a11y]);
  useEffect(() => { sound.configure(settings.sound); }, [settings.sound]);
  useEffect(() => {
    const unlock = () => sound.unlock();
    window.addEventListener('pointerdown', unlock, { once: true });
    return () => window.removeEventListener('pointerdown', unlock);
  }, []);

  const s = ui.screen;
  // the game screen only makes sense with a live game
  const screen = s.id === 'game' && !gameActive ? { id: 'menu' as const } : s;

  return (
    <div className="app">
      <div className="bg-deco" aria-hidden />
      <main>
        {screen.id === 'menu' && <MenuScreen />}
        {screen.id === 'setup' && <SetupScreen key={screen.mode} mode={screen.mode} />}
        {screen.id === 'game' && hasCfg && <GameScreen />}
        {screen.id === 'results' && <ResultsScreen />}
        {screen.id === 'tutorial' && <TutorialScreen />}
        {screen.id === 'settings' && <SettingsScreen />}
        {screen.id === 'wordbook' && <WordBookScreen />}
        {screen.id === 'review' && <ReviewScreen />}
        {screen.id === 'stats' && <StatsScreen />}
        {screen.id === 'boards' && <BoardsScreen />}
        {screen.id === 'editor' && <EditorScreen key={screen.boardId ?? 'new'} boardId={screen.boardId} />}
        {screen.id === 'lists' && <ListsScreen />}
        {screen.id === 'about' && <AboutScreen />}
      </main>
      {ui.howTo && <HowToPlay />}
      <Dialogs />
      <div className="toasts" aria-hidden>
        {ui.toasts.map((t) => <div key={t.id} className={`toast toast-${t.kind} ${t.big ? 'big' : ''}`}>{t.text}</div>)}
      </div>
      {settings.a11y.screenReader && <div className="sr-only" aria-live="polite" role="status">{ui.announce}</div>}
    </div>
  );
}

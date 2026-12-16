import './style.css';
import { DEBUG } from './config';
import { Game } from './core/Game';
import * as screens from './ui/screens';

const canvas = document.getElementById('view') as HTMLCanvasElement;
const game = new Game(canvas);
game.onPause = () => screens.pauseMenu(game);
game.onFinish = () => screens.endCard();

if (DEBUG) (window as unknown as { __game: Game }).__game = game;

async function boot() {
  // `?debug&seg=2` skips the menus (and sound, which needs a click) and drops straight into a segment.
  const seg = new URLSearchParams(location.search).get('seg');
  if (DEBUG && seg !== null) {
    game.jump(Number(seg));
    return;
  }
  const choice = await screens.startScreen();
  game.audio.start();
  if (choice === 'camera') {
    const tracker = await screens.cameraSetup();
    if (tracker) {
      game.senses.attach(tracker);
      await screens.calibrate(game.senses);
    }
  }
  await screens.enter(canvas);
  game.begin();
}

void boot();

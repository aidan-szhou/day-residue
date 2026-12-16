import { AUTHOR, DEBUG, TITLE } from '../config';
import type { Game } from '../core/Game';
import { fitGaze, TARGETS } from '../senses/Calibration';
import type { CalSample } from '../senses/Calibration';
import { FaceTracker } from '../senses/FaceTracker';
import type { Senses } from '../senses/Senses';

const overlay = () => document.getElementById('overlay') as HTMLElement;
const camBox = () => document.getElementById('cam') as HTMLElement;

function show(html: string): HTMLElement {
  const o = overlay();
  o.innerHTML = `<div class="card">${html}</div>`;
  o.hidden = false;
  return o;
}

function hide() {
  const o = overlay();
  o.hidden = true;
  o.innerHTML = '';
}

function button(root: HTMLElement, key: string) {
  return root.querySelector(`button[data-k="${key}"]`) as HTMLButtonElement;
}

/** Ask for pointer lock; resolves true once the browser grants it. */
export function lock(canvas: HTMLCanvasElement): Promise<boolean> {
  return new Promise((resolve) => {
    if (document.pointerLockElement === canvas) return resolve(true);
    let settled = false;
    const done = (ok: boolean) => {
      if (settled) return;
      settled = true;
      document.removeEventListener('pointerlockchange', onChange);
      resolve(ok);
    };
    const onChange = () => done(document.pointerLockElement === canvas);
    document.addEventListener('pointerlockchange', onChange);
    try {
      Promise.resolve(canvas.requestPointerLock()).catch(() => done(false));
    } catch {
      done(false);
    }
    setTimeout(() => done(document.pointerLockElement === canvas), 1200);
  });
}

export function startScreen(): Promise<'camera' | 'fallback'> {
  const o = show(`
    <h1>${TITLE}</h1>
    <p class="sub">an interactive dream · about ten minutes · headphones recommended</p>
    <p>This piece can use your webcam to notice where you look and when you close your eyes.
       The video is read on your own computer. Nothing is recorded or uploaded.</p>
    <div class="row">
      <button data-k="camera">Play with webcam</button>
      <button data-k="fallback" class="ghost">Play without webcam</button>
    </div>
    <p class="keys">W A S D move · Shift run · mouse look · E interact · hold SPACE to close your eyes · Esc pause</p>`);
  return new Promise((resolve) => {
    button(o, 'camera').onclick = () => resolve('camera');
    button(o, 'fallback').onclick = () => {
      hide();
      resolve('fallback');
    };
  });
}

/** Start the webcam and face model. Resolves null if the player continues without it. */
export function cameraSetup(): Promise<FaceTracker | null> {
  const o = show(`
    <h2>Waking the camera</h2>
    <p class="status">…</p>
    <p>Sit about an arm's length from the screen, with your face lit from the front.</p>
    <div class="row">
      <button data-k="go" disabled>Calibrate my eyes</button>
      <button data-k="skip" class="ghost">Continue without webcam</button>
    </div>`);
  const status = o.querySelector('.status') as HTMLElement;
  const go = button(o, 'go');
  const cam = camBox();
  cam.className = 'setup';
  // Leave room for the preview above the card.
  (o.querySelector('.card') as HTMLElement).style.marginTop = '200px';

  return new Promise((resolve) => {
    let tracker: FaceTracker | null = null;
    let timer = 0;
    const finish = (t: FaceTracker | null) => {
      window.clearInterval(timer);
      cam.className = 'off';
      hide();
      resolve(t);
    };
    button(o, 'skip').onclick = () => {
      tracker?.stop();
      cam.replaceChildren();
      finish(null);
    };
    go.onclick = () => finish(tracker);

    FaceTracker.create(cam, (s) => (status.textContent = s))
      .then((t) => {
        tracker = t;
        status.textContent = 'Looking for your face…';
        timer = window.setInterval(() => {
          t.poll(performance.now());
          const ok = t.latest.present && performance.now() - t.latest.t < 500;
          status.textContent = ok ? 'Face found.' : 'Looking for your face…';
          go.disabled = !ok;
        }, 100);
      })
      .catch((err: unknown) => {
        const msg = err instanceof Error ? err.message : String(err);
        status.textContent = `The camera isn't available (${msg}). You can play without it.`;
        cam.className = 'off';
      });
  });
}

function collect(senses: Senses, tx: number, ty: number, out: CalSample[], durMs: number, skipMs: number) {
  return new Promise<void>((resolve) => {
    const t0 = performance.now();
    let lastT = -1;
    const step = () => {
      const now = performance.now();
      const s = senses.tracker?.latest;
      if (s && s.present && s.t !== lastT && now - t0 > skipMs) {
        lastT = s.t;
        out.push({ h: s.lookH, v: s.lookV, yaw: s.yaw, pitch: s.pitch, blink: (s.blinkL + s.blinkR) / 2, tx, ty });
      }
      if (now - t0 < durMs) requestAnimationFrame(step);
      else resolve();
    };
    requestAnimationFrame(step);
  });
}

/** Five-dot calibration. The game loop keeps polling the tracker meanwhile. */
export function calibrate(senses: Senses): Promise<void> {
  const o = show(`
    <h2>Calibrate</h2>
    <p>Keep your head still. A dot will appear five times: look at it, click it,
       and keep looking until it shrinks away.</p>
    <div class="row">
      <button data-k="begin">Begin</button>
      <button data-k="skip" class="ghost">Skip (blinks only)</button>
    </div>`);
  return new Promise((resolve) => {
    button(o, 'skip').onclick = () => {
      senses.model = null;
      hide();
      resolve();
    };
    button(o, 'begin').onclick = async () => {
      hide();
      const layer = document.createElement('div');
      layer.className = 'calib';
      const dot = document.createElement('div');
      const hint = document.createElement('div');
      hint.className = 'hint';
      hint.textContent = 'look at the dot · click it';
      layer.append(dot, hint);
      document.body.appendChild(layer);

      const samples: CalSample[] = [];
      for (const [tx, ty] of TARGETS) {
        dot.className = 'dot';
        dot.style.left = `${((tx + 1) / 2) * 100}%`;
        dot.style.top = `${((1 - ty) / 2) * 100}%`;
        await new Promise<void>((r) => (dot.onclick = () => r()));
        dot.onclick = null;
        dot.classList.add('sampling');
        await collect(senses, tx, ty, samples, 1100, 250);
      }
      layer.remove();
      const model = fitGaze(samples);
      senses.model = model;

      const res = show(
        model.valid
          ? `<h2>Ready</h2><p>Your eyes are being followed. In the dream, whatever you look at directly will be the hardest thing to see.</p>
             <div class="row"><button data-k="ok">Continue</button><button data-k="again" class="ghost">Calibrate again</button></div>`
          : `<h2>Almost</h2><p>Your eye direction was hard to read (lighting, glasses or distance can do this).
             The dream will treat the centre of the screen as your gaze. Blinking and closing your eyes still work.</p>
             <div class="row"><button data-k="ok">Continue</button><button data-k="again" class="ghost">Try again</button></div>`,
      );
      button(res, 'ok').onclick = () => {
        hide();
        resolve();
      };
      button(res, 'again').onclick = () => calibrate(senses).then(resolve);
    };
  });
}

export function enter(canvas: HTMLCanvasElement): Promise<void> {
  const o = show(`
    <h2>3:12 a.m.</h2>
    <p>Click to enter. Press Esc at any time to pause.</p>
    <div class="row"><button data-k="go">Enter</button></div>`);
  return new Promise((resolve) => {
    button(o, 'go').onclick = () => {
      void lock(canvas);
      hide();
      resolve();
    };
  });
}

export function pauseMenu(game: Game) {
  const camera = !!game.senses.tracker;
  const o = show(`
    <h2>Paused</h2>
    <p class="status"></p>
    <div class="row">
      <button data-k="resume">Resume</button>
      <button data-k="comfort" class="ghost"></button>
      ${camera ? '<button data-k="recal" class="ghost">Recalibrate eyes</button>' : ''}
      <button data-k="restart" class="ghost">Restart</button>
    </div>
    <p class="keys">W A S D move · Shift run · E interact · hold SPACE to close your eyes. Comfort mode stops the mouse from being reversed.</p>`);
  const status = o.querySelector('.status') as HTMLElement;
  status.textContent = camera
    ? `Webcam: ${game.senses.faceVisible ? 'face visible' : 'face not visible'}${game.senses.gazeReady ? ', eyes calibrated' : ''}.`
    : 'Playing without webcam. Hold SPACE to close your eyes.';
  const comfort = button(o, 'comfort');
  const label = () => (comfort.textContent = `Comfort mode: ${game.input.comfort ? 'on' : 'off'}`);
  label();
  comfort.onclick = () => {
    game.input.comfort = !game.input.comfort;
    label();
  };
  const resume = async () => {
    const ok = DEBUG || (await lock(game.canvas));
    if (ok) {
      game.onResumeRequest = null;
      hide();
      game.resume();
    } else {
      status.textContent = 'The browser needs a moment. Click Resume again.';
    }
  };
  button(o, 'resume').onclick = resume;
  game.onResumeRequest = () => void resume();
  button(o, 'restart').onclick = () => location.reload();
  if (camera) {
    button(o, 'recal').onclick = () => {
      game.onResumeRequest = null; // Esc must not close the calibration screen
      void calibrate(game.senses).then(() => pauseMenu(game));
    };
  }
}

export function endCard() {
  const o = show(`
    <h1>${TITLE}</h1>
    <p>You wake up. It is 7:40 a.m.</p>
    <p>The lamp and the bear are on the desk, where they always were.</p>
    <p class="keys">made by ${AUTHOR} · CTCS 505 · Fall 2026</p>
    <div class="row"><button data-k="again">Dream again</button></div>`);
  button(o, 'again').onclick = () => location.reload();
}

import type { Game } from '../core/Game';

/** `?debug` overlay: sensor readings, segment state, and the webcam picture. */
export class DebugPanel {
  private readonly el = document.getElementById('debug') as HTMLElement;
  private readonly cam = document.getElementById('cam') as HTMLElement;
  private acc = 0;
  private frames = 0;
  private fps = 0;
  private visible = true;

  constructor(private readonly g: Game) {
    this.el.hidden = false;
  }

  update(dt: number) {
    if (this.g.input.hit('Backquote')) {
      this.visible = !this.visible;
      this.el.hidden = !this.visible;
    }
    if (this.g.state !== 'menu' && this.g.senses.tracker) this.cam.className = this.visible ? 'mini' : 'off';
    this.frames++;
    this.acc += dt;
    if (this.acc < 0.25 || !this.visible) return;
    this.fps = this.frames / this.acc;
    this.frames = 0;
    this.acc = 0;

    const g = this.g;
    const s = g.senses;
    const p = g.player;
    const f = (n: number, d = 2) => n.toFixed(d);
    const model = s.model ? (s.model.valid ? `valid rmse ${f(s.model.rmse)}` : 'invalid') : 'none';
    const names = s.tracker?.names.length ?? 0;
    this.el.textContent = [
      `fps ${f(this.fps, 0)}  state ${g.state}  seg ${g.segIndex} ${g.seg?.title ?? '-'}  t ${f(g.seg?.t ?? 0, 1)}`,
      `mode ${s.mode}${s.tracker ? ` (${s.tracker.delegate}, ${names} blendshapes)` : ''}  face ${s.faceVisible ? 'yes' : 'no'}  conf ${f(s.confidence)}`,
      `gaze model ${model}`,
      `blink ${f(s.blinkScore)} / ${f(s.model?.blinkThreshold ?? 0.5)}  closed ${s.eyesClosed ? 'yes' : 'no'} ${f(s.closedFor, 1)}s`,
      `gaze ${f(s.gaze.x)}, ${f(s.gaze.y)}  zone ${s.zone}  raw ${f(s.rawGaze.x)}, ${f(s.rawGaze.y)}  drift ${f(s.drift.x)}, ${f(s.drift.y)}`,
      `pos ${f(p.pos.x, 1)}, ${f(p.pos.z, 1)}  yaw ${f(p.yaw)}  effort ${f(g.input.effort)}  idle ${f(g.input.moveIdle, 1)}`,
      g.seg?.debug() ?? '',
      'keys: 0-4 jump · N finish segment · ` hide',
    ]
      .filter(Boolean)
      .join('\n');
  }
}

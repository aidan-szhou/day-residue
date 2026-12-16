import { ACESFilmicToneMapping, Color, HemisphereLight, PerspectiveCamera, Scene, SRGBColorSpace, Vector3, WebGLRenderer } from 'three';
import { AudioDirector } from '../audio/AudioDirector';
import { DEBUG } from '../config';
import { PostFX } from '../fx/PostFX';
import { S0Sleep } from '../segments/S0Sleep';
import { S1Sight } from '../segments/S1Sight';
import { S2Motion } from '../segments/S2Motion';
import { S3Recognition } from '../segments/S3Recognition';
import { S4Wake } from '../segments/S4Wake';
import type { Segment } from '../segments/Segment';
import { Senses } from '../senses/Senses';
import { DebugPanel } from '../ui/DebugPanel';
import { UI } from '../ui/UI';
import { damp, smoothstep } from '../util/math';
import { defaultMods, Input } from './Input';
import { Player } from './Player';

type SegmentCtor = new (g: Game) => Segment;
/**
 * Prologue, level one (two phases: the fog maze, then the long hall), level two, epilogue.
 * Each entry is one phase; LEVEL_OF groups phases into levels.
 */
export const SEGMENTS: SegmentCtor[] = [S0Sleep, S1Sight, S2Motion, S3Recognition, S4Wake];
const LEVEL_OF = [0, 1, 1, 2, 3];

export type GameState = 'menu' | 'playing' | 'paused' | 'ended';

interface Transition {
  phase: 'out' | 'in';
  t: number;
  /** Segment index to enter, or -1 to end the piece. */
  target: number;
  out: number;
  inDur: number;
  color: Color;
}

const BLACK = new Color(0, 0, 0);
/** Pushed past 1 so it still reads as white after tone mapping. */
const WHITE = new Color().setRGB(6, 6, 6);

export class Game {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(70, 1, 0.05, 200);
  readonly hemi = new HemisphereLight(0xdfe4ef, 0x2b2824, 0.6);
  readonly input: Input;
  readonly player = new Player();
  readonly senses = new Senses();
  readonly fx: PostFX;
  readonly audio = new AudioDirector();
  readonly ui = new UI();
  /** Times the bear has caught the player, per phase. */
  readonly retries = SEGMENTS.map(() => 0);

  state: GameState = 'menu';
  seg: Segment | null = null;
  segIndex = -1;
  time = 0;
  onPause: (() => void) | null = null;
  /** Set by the pause menu: what Esc does while paused (same as clicking Resume). */
  onResumeRequest: (() => void) | null = null;
  private pausedAt = 0;
  onFinish: (() => void) | null = null;

  private trans: Transition | null = null;
  private last = performance.now();
  private readonly debugPanel: DebugPanel | null;
  private readonly _v = new Vector3();
  private readonly _f = new Vector3();

  constructor(readonly canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.scene.add(this.hemi);
    this.scene.background = new Color(0x000000);
    this.input = new Input(canvas);
    this.fx = new PostFX(this.renderer, this.scene, this.camera);
    this.player.onStep = () => this.audio.step();
    this.debugPanel = DEBUG ? new DebugPanel(this) : null;

    this.resize();
    window.addEventListener('resize', () => this.resize());
    document.addEventListener('pointerlockchange', () => {
      if (!this.input.locked && this.state === 'playing') this.pause();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state === 'playing' && !DEBUG) this.pause();
    });
    this.renderer.setAnimationLoop(this.frame);
  }

  // ------------------------------------------------------------ flow

  begin() {
    this.state = 'playing';
    this.ui.hud(true);
    this.enter(0);
    this.fx.fade = 1;
    this.trans = { phase: 'in', t: 0, target: 0, out: 0, inDur: 2.5, color: BLACK.clone() };
  }

  pause() {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this.pausedAt = performance.now();
    this.onPause?.();
  }

  resume() {
    if (this.state === 'paused') this.state = 'playing';
  }

  next() {
    if (this.segIndex >= SEGMENTS.length - 1) this.finish();
    else this.goto(this.segIndex + 1);
  }

  goto(i: number) {
    if (this.trans || this.state !== 'playing') return;
    // Moving between phases of the same level is a quick cut; between levels, a full fade.
    const sameLevel = LEVEL_OF[i] === LEVEL_OF[this.segIndex];
    this.trans = { phase: 'out', t: 0, target: i, out: sameLevel ? 0.8 : 1.4, inDur: sameLevel ? 1.2 : 2.0, color: BLACK.clone() };
    this.audio.whoosh(sameLevel ? 1 : 1.6);
  }

  /** The bear caught the player: cut to black and restart this phase. */
  retry() {
    if (this.trans || this.state !== 'playing') return;
    this.retries[this.segIndex]++;
    this.trans = { phase: 'out', t: 0, target: this.segIndex, out: 0.5, inDur: 1.2, color: BLACK.clone() };
    this.audio.caught();
  }

  finish() {
    if (this.trans) return;
    this.trans = { phase: 'out', t: 0, target: -1, out: 2.8, inDur: 0, color: WHITE.clone() };
    this.audio.whoosh(2.8);
  }

  /** Debug: switch segment immediately. */
  jump(i: number) {
    this.trans = null;
    this.fx.fade = 0;
    if (this.state === 'menu') {
      this.state = 'playing';
      this.ui.hud(true);
    }
    this.enter(i);
  }

  get transitioning() {
    return this.trans !== null;
  }

  private enter(i: number) {
    if (this.seg) this.seg.exit();
    this.seg = null;

    this.fx.reset();
    this.input.mods = defaultMods();
    this.input.moveEnabled = true;
    this.input.lookEnabled = true;
    this.player.speedScale = 1;
    this.player.setPose(null, true);
    this.player.blocked = () => false;
    this.scene.fog = null;
    this.scene.background = new Color(0x000000);
    this.hemi.intensity = 0.6;
    this.camera.fov = 70;
    this.camera.updateProjectionMatrix();
    this.ui.prompt(null);
    this.ui.objective(null);
    this.audio.reset();

    const seg = new SEGMENTS[i](this);
    this.seg = seg;
    this.segIndex = i;
    this.scene.add(seg.root);
    seg.build();
    this.fx.snap();
  }

  // ------------------------------------------------------------ loop

  private frame = () => {
    const now = performance.now();
    const dt = Math.min((now - this.last) / 1000, 0.05);
    this.last = now;
    this.time += dt;

    this.input.update(dt);
    this.senses.update(dt, this.input, now);

    // Esc pauses; Esc again resumes. (In normal play the browser also releases the
    // mouse on Esc, which pauses too; the short guard stops that one press from doing both.)
    if (this.input.hit('Escape')) {
      if (this.state === 'playing' && !this.trans) this.pause();
      else if (this.state === 'paused' && now - this.pausedAt > 300) this.onResumeRequest?.();
    }

    const playing = this.state === 'playing';
    if (playing && DEBUG) this.debugKeys();
    if (playing) {
      const frozen = this.trans?.phase === 'out';
      if (!frozen) {
        this.player.update(dt, this.input);
        if (this.seg) {
          this.seg.t += dt;
          this.seg.update(dt);
        }
      }
    }
    this.tickTransition(dt);
    this.player.apply(this.camera);

    const closed = playing && this.senses.eyesClosed;
    this.fx.eyelid = damp(this.fx.eyelid, closed ? 1 : 0, closed ? 12 : 5, dt);
    this.fx.update(dt, this.senses.gaze, this.time, this.camera.aspect);
    this.audio.update(dt, closed);
    this.ui.update(dt);
    this.debugPanel?.update(dt);
    this.fx.render();
    this.input.endFrame();
  };

  private tickTransition(dt: number) {
    const tr = this.trans;
    if (!tr) return;
    tr.t += dt;
    this.fx.fadeColor.copy(tr.color);
    if (tr.phase === 'out') {
      this.fx.fade = smoothstep(0, tr.out, tr.t);
      if (tr.t < tr.out) return;
      if (tr.target < 0) {
        this.trans = null;
        this.state = 'ended';
        this.fx.fade = 1;
        this.ui.prompt(null);
        this.ui.hud(false);
        if (document.pointerLockElement) document.exitPointerLock();
        this.onFinish?.();
        return;
      }
      this.enter(tr.target);
      tr.phase = 'in';
      tr.t = 0;
      this.fx.fadeColor.copy(BLACK);
      tr.color.copy(BLACK);
    } else {
      this.fx.fade = 1 - smoothstep(0, tr.inDur, tr.t);
      if (tr.t >= tr.inDur) {
        this.fx.fade = 0;
        this.trans = null;
      }
    }
  }

  private debugKeys() {
    for (let i = 0; i < SEGMENTS.length; i++) if (this.input.hit(`Digit${i}`)) this.jump(i);
    if (this.input.hit('KeyN')) this.seg?.complete();
  }

  private resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (!w || !h) return; // hidden or collapsed window: keep the last size
    const pr = Math.min(window.devicePixelRatio, 1.5);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.fx.setSize(w, h, pr);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  // ------------------------------------------------------------ queries for segments

  /** Normalised device coordinates of a world point (from the last rendered frame). */
  ndc(p: Vector3, out = this._v): Vector3 {
    return out.copy(p).project(this.camera);
  }

  /** In front of the camera and inside the frame (margin in NDC units). */
  inView(p: Vector3, margin = 0): boolean {
    this._f.copy(p).applyMatrix4(this.camera.matrixWorldInverse);
    if (this._f.z > -0.05) return false;
    const v = this.ndc(p);
    return Math.abs(v.x) <= 1 + margin && Math.abs(v.y) <= 1 + margin;
  }

  /** Distance on screen from the gaze, in screen-heights (matches the shader). Infinity if off screen. */
  gazeDist(p: Vector3): number {
    if (!this.inView(p)) return Infinity;
    const v = this.ndc(p);
    const g = this.senses.gaze;
    return Math.hypot((v.x - g.x) * this.camera.aspect, v.y - g.y) / 2;
  }

  /** The crosshair is on (or near) a point. */
  lookingAt(p: Vector3, maxDist: number, maxDeg: number): boolean {
    const d = this._f.copy(p).sub(this.camera.position);
    const len = d.length();
    if (len > maxDist || len < 1e-4) return false;
    const fwd = this.camera.getWorldDirection(this._v);
    return fwd.dot(d) / len > Math.cos((maxDeg * Math.PI) / 180);
  }
}

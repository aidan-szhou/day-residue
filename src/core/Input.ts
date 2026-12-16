import { damp } from '../util/math';

/**
 * Per-segment rewrites of the controls. Each inversion is a 0..1 blend:
 * 0 = normal, 0.5 = that axis does nothing, 1 = fully reversed.
 */
export interface InputMods {
  invertStrafe: number;
  invertForward: number;
  invertMouseX: number;
  invertMouseY: number;
  lookScale: number;
  moveScale: number;
}

export const defaultMods = (): InputMods => ({
  invertStrafe: 0,
  invertForward: 0,
  invertMouseX: 0,
  invertMouseY: 0,
  lookScale: 1,
  moveScale: 1,
});

const SWALLOW = new Set(['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab']);
const TAP_MS = 280;

export class Input {
  mods: InputMods = defaultMods();
  /** Comfort mode ignores mouse inversion (motion-sickness option in the pause menu). */
  comfort = false;
  sensitivity = 0.0022;
  moveEnabled = true;
  lookEnabled = true;

  // Outputs, refreshed by update().
  forward = 0;
  strafe = 0;
  rawForward = 0;
  rawStrafe = 0;
  running = false;
  lookYaw = 0;
  lookPitch = 0;
  /** 0..1, how hard the player is pushing forward (smoothed). */
  effort = 0;
  /** Seconds since any movement or look input. */
  idleTime = 0;
  /** Seconds since any movement key. */
  moveIdle = 0;
  spaceHeld = false;
  /** Space was pressed and released quickly since the last frame. */
  spaceTapped = false;

  private keys = new Set<string>();
  private pressed = new Set<string>();
  private mdx = 0;
  private mdy = 0;
  private spaceDownAt = 0;

  constructor(private readonly lockTarget: HTMLElement) {
    window.addEventListener('keydown', (e) => {
      if (SWALLOW.has(e.code)) e.preventDefault();
      if (e.repeat) return;
      this.keys.add(e.code);
      this.pressed.add(e.code);
      if (e.code === 'Space') this.spaceDownAt = performance.now();
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      if (e.code === 'Space' && performance.now() - this.spaceDownAt < TAP_MS) this.spaceTapped = true;
    });
    window.addEventListener('blur', () => this.keys.clear());
    document.addEventListener('mousemove', (e) => {
      if (document.pointerLockElement !== this.lockTarget) return;
      this.mdx += e.movementX;
      this.mdy += e.movementY;
    });
  }

  get locked() {
    return document.pointerLockElement === this.lockTarget;
  }

  down(code: string) {
    return this.keys.has(code);
  }

  /** True on the frame a key went down. */
  hit(code: string) {
    return this.pressed.has(code);
  }

  update(dt: number) {
    const k = (c: string) => (this.keys.has(c) ? 1 : 0);
    const inv = (x: number) => 1 - 2 * x;
    const m = this.mods;

    this.rawForward = this.moveEnabled ? k('KeyW') - k('KeyS') : 0;
    this.rawStrafe = this.moveEnabled ? k('KeyD') - k('KeyA') : 0;
    this.running = k('ShiftLeft') + k('ShiftRight') > 0;
    this.forward = this.rawForward * inv(m.invertForward) * m.moveScale;
    this.strafe = this.rawStrafe * inv(m.invertStrafe) * m.moveScale;

    const ax = k('ArrowLeft') - k('ArrowRight');
    const ay = k('ArrowUp') - k('ArrowDown');
    const mx = this.comfort ? 0 : m.invertMouseX;
    const my = this.comfort ? 0 : m.invertMouseY;
    if (this.lookEnabled) {
      this.lookYaw = (-this.mdx * this.sensitivity + ax * 1.8 * dt) * inv(mx) * m.lookScale;
      this.lookPitch = (-this.mdy * this.sensitivity + ay * 1.2 * dt) * inv(my) * m.lookScale;
    } else {
      this.lookYaw = 0;
      this.lookPitch = 0;
    }

    const moving = this.rawForward !== 0 || this.rawStrafe !== 0;
    const looking = this.mdx !== 0 || this.mdy !== 0 || ax !== 0 || ay !== 0;
    this.moveIdle = moving ? 0 : this.moveIdle + dt;
    this.idleTime = moving || looking ? 0 : this.idleTime + dt;

    const push = this.rawForward > 0 ? (this.running ? 1 : 0.6) : 0;
    this.effort = damp(this.effort, push, 3, dt);
    this.spaceHeld = this.keys.has('Space');
  }

  endFrame() {
    this.pressed.clear();
    this.mdx = 0;
    this.mdy = 0;
    this.spaceTapped = false;
  }
}

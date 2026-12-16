import { Vector2 } from 'three';
import type { Input } from '../core/Input';
import { clamp, damp } from '../util/math';
import { predict } from './Calibration';
import type { GazeModel } from './Calibration';
import type { FaceTracker } from './FaceTracker';

export type SenseMode = 'camera' | 'fallback';

/**
 * One interface over both ways of playing:
 * - camera: MediaPipe reads blinks, closed eyes and a coarse gaze.
 * - fallback: holding SPACE closes the eyes; the crosshair (screen centre) is the gaze.
 * SPACE always works, so the camera can never lock a player out.
 */
export class Senses {
  mode: SenseMode = 'fallback';
  tracker: FaceTracker | null = null;
  model: GazeModel | null = null;

  faceVisible = false;
  /** 0..1, decays when the face is lost. Gaze blends to screen centre as it drops. */
  confidence = 0;
  blinkScore = 0;

  eyesClosed = false;
  closedFor = 0;
  lastClosedDuration = 0;
  /** Eyes opened again this frame after any closure. */
  reopened = false;
  /** Eyes opened again this frame after a short closure. */
  blink = false;

  /** Smoothed gaze in NDC (-1..1, y up). */
  readonly gaze = new Vector2();
  /** 3 x 3 zone, row-major from top-left; 4 is the centre. */
  zone = 4;

  private camClosed = false;
  /** Calibrated gaze before re-centring (for the debug panel). */
  readonly rawGaze = new Vector2();
  /** Slow running mean of rawGaze. Players look at the centre most of the time, so a lasting offset is drift. */
  readonly drift = new Vector2();
  private zoneCandidate = 4;
  private zoneTimer = 0;

  attach(tracker: FaceTracker) {
    this.tracker = tracker;
    this.mode = 'camera';
  }

  detach() {
    this.tracker?.stop();
    this.tracker = null;
    this.model = null;
    this.mode = 'fallback';
  }

  get gazeReady() {
    return this.mode === 'camera' && !!this.model?.valid;
  }

  update(dt: number, input: Input, now: number) {
    let haveGaze = false;
    if (this.tracker) {
      this.tracker.poll(now);
      const s = this.tracker.latest;
      const fresh = s.present && now - s.t < 300;
      this.faceVisible = fresh;
      this.confidence = damp(this.confidence, fresh ? 1 : 0, fresh ? 4 : 2, dt);
      if (fresh) {
        this.blinkScore = (s.blinkL + s.blinkR) / 2;
        const th = this.model?.blinkThreshold ?? 0.5;
        if (!this.camClosed && this.blinkScore > th) this.camClosed = true;
        else if (this.camClosed && this.blinkScore < th - 0.12) this.camClosed = false;
        if (this.model?.valid && !this.camClosed) {
          const [x, y] = predict(this.model, s.lookH, s.lookV, s.yaw, s.pitch);
          this.rawGaze.set(x, y);
          this.drift.set(damp(this.drift.x, x, 1 / 20, dt), damp(this.drift.y, y, 1 / 20, dt));
          haveGaze = true;
        }
      } else {
        // No face: we can't tell, so treat the eyes as open.
        this.camClosed = false;
      }
    } else {
      this.faceVisible = false;
      this.confidence = 0;
      this.camClosed = false;
    }

    const closed = input.spaceHeld || this.camClosed;
    this.blink = false;
    this.reopened = false;
    if (closed) {
      this.closedFor += dt;
    } else if (this.eyesClosed) {
      this.lastClosedDuration = this.closedFor;
      this.reopened = true;
      this.blink = this.closedFor < 0.5;
      this.closedFor = 0;
    }
    this.eyesClosed = closed;
    if (input.spaceTapped && !this.reopened) {
      // Pressed and released between two frames.
      this.reopened = true;
      this.blink = true;
      this.lastClosedDuration = 0.1;
    }

    // Hold the last gaze while the eyes are shut; fall back to centre as confidence drops.
    // Subtract the slow drift, then pull toward the centre so estimation error
    // doesn't push the fog to the edge of the screen.
    const w = this.gazeReady ? this.confidence * 0.8 : 0;
    const tx = clamp(this.rawGaze.x - this.drift.x, -1, 1) * w;
    const ty = clamp(this.rawGaze.y - this.drift.y, -1, 1) * w;
    const rate = haveGaze || !this.gazeReady ? 8 : 2;
    this.gaze.set(damp(this.gaze.x, tx, rate, dt), damp(this.gaze.y, ty, rate, dt));

    const col = this.gaze.x < -1 / 3 ? 0 : this.gaze.x > 1 / 3 ? 2 : 1;
    const row = this.gaze.y > 1 / 3 ? 0 : this.gaze.y < -1 / 3 ? 2 : 1;
    const z = row * 3 + col;
    if (z === this.zone) {
      this.zoneTimer = 0;
    } else if (z === this.zoneCandidate) {
      this.zoneTimer += dt;
      if (this.zoneTimer > 0.2) this.zone = z;
    } else {
      this.zoneCandidate = z;
      this.zoneTimer = 0;
    }
  }
}

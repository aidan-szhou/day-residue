import { Euler, Quaternion, Vector3 } from 'three';
import type { PerspectiveCamera } from 'three';
import { EYE_H, PLAYER_R, RUN_SPEED, WALK_SPEED } from '../config';
import { clamp, damp, smoothstep } from '../util/math';
import type { Input } from './Input';

/** Returns true when a circle of radius r centred at (x, z) would overlap something solid. */
export type Blocker = (x: number, z: number, r: number) => boolean;

/** A fixed camera placement (lying in bed, etc.) the view blends into. */
export interface Pose {
  pos: Vector3;
  yaw: number;
  pitch: number;
  roll: number;
}

const _e = new Euler(0, 0, 0, 'YXZ');
const _qa = new Quaternion();
const _qb = new Quaternion();

export class Player {
  readonly pos = new Vector3();
  yaw = 0;
  pitch = 0;
  roll = 0;
  readonly vel = new Vector3();
  /** Displacement applied during the last update. */
  readonly moved = new Vector3();
  speedScale = 1;
  eyeHeight = EYE_H;
  blocked: Blocker = () => false;
  onStep: (() => void) | null = null;

  pose: Pose | null = null;
  private lastPose: Pose | null = null;
  private poseT = 0;
  private bobPhase = 0;
  private stepAcc = 0;

  teleport(x: number, z: number, yaw = this.yaw, pitch = 0) {
    this.pos.set(x, 0, z);
    this.yaw = yaw;
    this.pitch = pitch;
    this.vel.set(0, 0, 0);
  }

  setPose(p: Pose | null, instant = false) {
    if (p) this.lastPose = p;
    this.pose = p;
    if (instant) this.poseT = p ? 1 : 0;
  }

  get speed() {
    return Math.hypot(this.vel.x, this.vel.z);
  }

  update(dt: number, input: Input) {
    if (!this.pose) {
      this.yaw += input.lookYaw;
      this.pitch = clamp(this.pitch + input.lookPitch, -1.35, 1.35);
    }

    // forward = (-sin yaw, -cos yaw), right = (cos yaw, -sin yaw)
    const sy = Math.sin(this.yaw);
    const cy = Math.cos(this.yaw);
    let mx = -sy * input.forward + cy * input.strafe;
    let mz = -cy * input.forward - sy * input.strafe;
    const len = Math.hypot(mx, mz);
    if (len > 1) {
      mx /= len;
      mz /= len;
    }
    const speed = (input.running ? RUN_SPEED : WALK_SPEED) * this.speedScale * (this.pose ? 0 : 1);
    this.vel.x = damp(this.vel.x, mx * speed, 10, dt);
    this.vel.z = damp(this.vel.z, mz * speed, 10, dt);

    // Resolve each axis separately so the player slides along walls.
    const ox = this.pos.x;
    const oz = this.pos.z;
    const nx = ox + this.vel.x * dt;
    if (!this.blocked(nx, oz, PLAYER_R)) this.pos.x = nx;
    else this.vel.x = 0;
    const nz = oz + this.vel.z * dt;
    if (!this.blocked(this.pos.x, nz, PLAYER_R)) this.pos.z = nz;
    else this.vel.z = 0;

    this.moved.set(this.pos.x - ox, 0, this.pos.z - oz);
    const d = this.moved.length();
    this.bobPhase += d * 4.2;
    this.stepAcc += d;
    if (this.stepAcc > 0.8) {
      this.stepAcc = 0;
      this.onStep?.();
    }

    this.poseT = damp(this.poseT, this.pose ? 1 : 0, 2.2, dt);
  }

  apply(cam: PerspectiveCamera) {
    const bob = Math.sin(this.bobPhase) * 0.03 * Math.min(1, this.speed / WALK_SPEED);
    cam.position.set(this.pos.x, this.eyeHeight + bob, this.pos.z);
    _e.set(this.pitch, this.yaw, this.roll, 'YXZ');
    cam.quaternion.setFromEuler(_e);

    const p = this.lastPose;
    if (p && this.poseT > 0.001) {
      const t = smoothstep(0, 1, this.poseT);
      cam.position.lerp(p.pos, t);
      _qa.copy(cam.quaternion);
      _qb.setFromEuler(_e.set(p.pitch, p.yaw, p.roll, 'YXZ'));
      cam.quaternion.slerpQuaternions(_qa, _qb, t);
    }
  }
}

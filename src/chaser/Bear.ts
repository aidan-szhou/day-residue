import { CanvasTexture, CylinderGeometry, Group, Mesh, MeshLambertMaterial, PlaneGeometry, PointLight, SphereGeometry, SRGBColorSpace, Vector3 } from 'three';
import type { Material, Object3D } from 'three';
import { CELL } from '../config';
import type { Game } from '../core/Game';
import { clamp } from '../util/math';
import type { GridLevel } from '../world/GridLevel';
import { box, lambert, mesh } from '../world/props';

/**
 * The bookstore bear in a USC sweater. `day` is the cute souvenir on the desk;
 * `dream` is the stretched, torn version that chases you.
 * Origin on the floor between its feet, facing +z.
 */
export interface BearModel {
  group: Group;
  animate(dt: number, speed: number): void;
}

function ell(rx: number, ry: number, rz: number, mat: Material, x: number, y: number, z: number): Mesh {
  const m = mesh(new SphereGeometry(1, 20, 14), mat, x, y, z);
  m.scale.set(rx, ry, rz);
  return m;
}

function sweaterLetters(dream: boolean, gold: string): Mesh {
  const cv = document.createElement('canvas');
  cv.width = 256;
  cv.height = 128;
  const c = cv.getContext('2d') as CanvasRenderingContext2D;
  c.fillStyle = gold;
  c.font = 'bold 92px Georgia, serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  if (dream) {
    // The S has been torn off.
    c.fillText('U', 58, 68);
    c.fillText('C', 198, 68);
    c.fillStyle = '#3a0d0d';
    c.beginPath();
    c.moveTo(104, 22);
    c.lineTo(150, 16);
    c.lineTo(156, 60);
    c.lineTo(146, 76);
    c.lineTo(154, 112);
    c.lineTo(108, 116);
    c.lineTo(114, 70);
    c.closePath();
    c.fill();
  } else {
    c.fillText('USC', 128, 68);
  }
  const tex = new CanvasTexture(cv);
  tex.colorSpace = SRGBColorSpace;
  const mat = new MeshLambertMaterial({ map: tex, transparent: true });
  mat.userData.owned = true;
  return new Mesh(new PlaneGeometry(0.42, 0.21), mat);
}

export function bearModel(kind: 'day' | 'dream'): BearModel {
  const dream = kind === 'dream';
  const fur = lambert(dream ? 0x6e5038 : 0xb07a4a);
  const inner = lambert(dream ? 0x8f6d52 : 0xe3b88c);
  const muzzleMat = lambert(dream ? 0xa8896c : 0xead2b0);
  const sweater = lambert(dream ? 0x5e1414 : 0x990000);
  const button = lambert(0x111111);
  const legH = dream ? 0.78 : 0.26;
  const bodyH = dream ? 0.78 : 0.46;
  const armLen = dream ? 0.95 : 0.34;

  const g = new Group();
  const body = new Group();
  g.add(body);

  body.add(ell(0.13, legH / 2 + 0.04, 0.14, fur, -0.13, legH / 2, 0));
  body.add(ell(0.13, legH / 2 + 0.04, 0.14, fur, 0.13, legH / 2, 0));
  const torsoY = legH + bodyH / 2;
  body.add(ell(0.32, bodyH / 2 + 0.04, 0.24, sweater, 0, torsoY, 0));
  const letters = sweaterLetters(dream, dream ? '#a88a3a' : '#ffc72c');
  letters.position.set(0, torsoY + bodyH * 0.08, 0.245);
  body.add(letters);
  if (dream) {
    // A hole with stuffing coming out.
    body.add(ell(0.07, 0.05, 0.02, lambert(0x2a0c0c), 0.13, torsoY - bodyH * 0.2, 0.225));
    body.add(ell(0.04, 0.04, 0.04, lambert(0xe8e4dc), 0.14, torsoY - bodyH * 0.2, 0.24));
    body.add(ell(0.03, 0.03, 0.03, lambert(0xdcd7cc), 0.1, torsoY - bodyH * 0.25, 0.245));
  }

  const arms: Group[] = [];
  for (const side of [-1, 1]) {
    const pivot = new Group();
    pivot.position.set(side * 0.33, legH + bodyH * 0.85, 0);
    pivot.rotation.z = side * (dream ? 0.08 : 0.5);
    pivot.add(ell(0.1, armLen / 2, 0.1, sweater, 0, -armLen / 2, 0));
    pivot.add(ell(0.1, 0.1, 0.1, fur, 0, -armLen - 0.02, 0.02));
    body.add(pivot);
    arms.push(pivot);
  }

  const head = new Group();
  head.position.set(0, legH + bodyH + 0.24, 0);
  if (dream) head.rotation.z = -0.26;
  head.add(ell(0.3, 0.27, 0.28, fur, 0, 0, 0));
  head.add(ell(0.13, 0.1, 0.09, muzzleMat, 0, -0.07, 0.24));
  head.add(ell(0.045, 0.03, 0.03, lambert(0x150d09), 0, -0.04, 0.33));
  for (const side of [-1, 1]) {
    head.add(ell(0.11, 0.11, 0.06, fur, side * 0.22, 0.2, -0.02));
    head.add(ell(0.06, 0.06, 0.03, inner, side * 0.22, 0.2, 0.03));
  }
  const eye = (x: number, y: number, z: number) => {
    const b = mesh(new CylinderGeometry(0.042, 0.042, 0.02, 16), button, x, y, z);
    b.rotation.x = Math.PI / 2;
    return b;
  };
  head.add(eye(-0.11, 0.05, 0.26));
  if (dream) {
    // Right eye: stitched shut, its button hanging by a thread.
    const stitch = lambert(0x1a1210);
    const a = box(0.1, 0.014, 0.01, stitch, 0.11, 0.05, 0.27);
    a.rotation.z = Math.PI / 4;
    const b = box(0.1, 0.014, 0.01, stitch, 0.11, 0.05, 0.27);
    b.rotation.z = -Math.PI / 4;
    head.add(a, b, box(0.004, 0.2, 0.004, lambert(0xc9c2b0), 0.13, -0.06, 0.28), eye(0.13, -0.17, 0.28));
    // Wide stitched grin.
    for (let i = -2; i <= 2; i++) head.add(box(0.008, 0.04, 0.01, stitch, i * 0.04, -0.13 - Math.abs(i) * -0.008, 0.3));
  } else {
    head.add(eye(0.11, 0.05, 0.26));
  }
  // Bookstore price tag on the left ear.
  head.add(box(0.12, 0.06, 0.006, lambert(dream ? 0x8f897c : 0xffffff), -0.34, 0.08, 0.02));
  body.add(head);

  let phase = 0;
  return {
    group: g,
    animate(dt: number, speed: number) {
      phase += dt * (1.5 + speed * 2.2);
      const moving = speed > 0.05;
      body.position.y = moving ? Math.abs(Math.sin(phase)) * 0.05 : 0;
      arms[0].rotation.x = moving ? Math.sin(phase) * 0.45 : 0;
      arms[1].rotation.x = moving ? -Math.sin(phase) * 0.45 : 0;
      if (dream) head.rotation.z = -0.26 + Math.sin(phase * 0.5) * 0.05;
    },
  };
}

/** Grid-only collision for the bear (it walks through furniture: it's a dream). */
function solidAt(level: GridLevel, x: number, z: number, r: number) {
  for (const [dx, dz] of [[-r, -r], [r, -r], [-r, r], [r, r]]) {
    if (level.solid(Math.floor((x + dx) / CELL), Math.floor((z + dz) / CELL))) return true;
  }
  return false;
}

/**
 * The chasing bear: movement, animation, footsteps and heartbeat.
 * Segments decide when it starts and what happens when it catches you.
 */
export class Chaser {
  readonly model: BearModel;
  readonly pos = new Vector3();
  active = false;
  private field: Int32Array | null = null;
  private fieldT = 0;
  private stepT = 0;
  private beatT = 0;
  /** Seconds spent unable to move; past 0.6 s the bear squeezes through furniture until it is clear. */
  private stuck = 0;
  private readonly _v = new Vector3();

  constructor(
    private readonly g: Game,
    parent: Object3D,
  ) {
    this.model = bearModel('dream');
    // A faint warm light on its face, so it reads as a face and not just a silhouette.
    const face = new PointLight(0xffd2a8, 1.4, 3.5, 2);
    face.position.set(0, 1.85, 0.9);
    this.model.group.add(face);
    this.model.group.visible = false;
    parent.add(this.model.group);
  }

  spawn(x: number, z: number) {
    this.pos.set(x, 0, z);
    this.model.group.position.copy(this.pos);
    this.model.group.visible = true;
    this.active = true;
  }

  get distance() {
    const p = this.g.player.pos;
    return Math.hypot(p.x - this.pos.x, p.z - this.pos.z);
  }

  /** Walk toward the player through a grid level. Returns the distance left. */
  chaseGrid(dt: number, level: GridLevel, speed: number): number {
    if (!this.active) return Infinity;
    const p = this.g.player.pos;
    this.fieldT -= dt;
    if (this.fieldT <= 0 || !this.field) {
      this.field = this.flood(level, p);
      this.fieldT = 0.3;
    }
    let tx = p.x;
    let tz = p.z;
    if (!(this.distance < 7 && level.los(this.pos.x, this.pos.z, p.x, p.z))) {
      const i = Math.floor(this.pos.x / CELL);
      const j = Math.floor(this.pos.z / CELL);
      const here = this.field[j * level.W + i];
      let best = here;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const ni = i + di;
        const nj = j + dj;
        if (ni < 0 || nj < 0 || ni >= level.W || nj >= level.H) continue;
        const d = this.field[nj * level.W + ni];
        if (d >= 0 && (best < 0 || d < best)) {
          best = d;
          tx = (ni + 0.5) * CELL;
          tz = (nj + 0.5) * CELL;
        }
      }
    }
    const dx = tx - this.pos.x;
    const dz = tz - this.pos.z;
    const len = Math.hypot(dx, dz);
    if (len > 1e-3) {
      const step = Math.min(len, speed * dt);
      // Same collision as the player (walls and furniture), sliding along each axis.
      const ghost = this.stuck > 0.6;
      const blocked = (x: number, z: number) => (ghost ? solidAt(level, x, z, 0.3) : level.blocked(x, z, 0.3));
      const ox = this.pos.x;
      const oz = this.pos.z;
      if (!blocked(ox + (dx / len) * step, oz)) this.pos.x = ox + (dx / len) * step;
      if (!blocked(this.pos.x, oz + (dz / len) * step)) this.pos.z = oz + (dz / len) * step;
      const moved = Math.hypot(this.pos.x - ox, this.pos.z - oz);
      if (!ghost) this.stuck = moved < step * 0.3 ? this.stuck + dt : 0;
      else if (!level.blocked(this.pos.x, this.pos.z, 0.3)) this.stuck = 0;
      this.model.group.rotation.y = Math.atan2(dx, dz);
    }
    this.model.group.position.copy(this.pos);
    this.model.animate(dt, speed);
    return this.sense(dt, speed);
  }

  /** Stand still and breathe (used during the reveal). */
  idle(dt: number) {
    this.model.group.position.copy(this.pos);
    this.model.animate(dt, 0);
  }

  /** Place the bear directly (scripted movement). Returns the distance to the player. */
  follow(dt: number, x: number, z: number, yaw: number, speed: number): number {
    this.pos.set(x, 0, z);
    this.model.group.position.copy(this.pos);
    this.model.group.rotation.y = yaw;
    this.model.animate(dt, speed);
    return this.sense(dt, speed);
  }

  /** Footsteps and heartbeat; returns the distance to the player. */
  private sense(dt: number, speed: number): number {
    const g = this.g;
    const d = this.distance;
    const to = this._v.set(this.pos.x - g.player.pos.x, 0, this.pos.z - g.player.pos.z).normalize();
    const pan = Math.cos(g.player.yaw) * to.x - Math.sin(g.player.yaw) * to.z;
    this.stepT += dt * speed;
    if (speed > 0.05 && this.stepT > 0.9) {
      this.stepT = 0;
      g.audio.bearStep(pan, clamp(1 - d / 20, 0.05, 1));
    }
    if (d < 7) {
      this.beatT -= dt;
      if (this.beatT <= 0) {
        this.beatT = 0.35 + d * 0.12;
        g.audio.heartbeat(clamp(1 - d / 7, 0.2, 1));
      }
    }
    return d;
  }

  /** Walking distance (in cells) from every cell to the player. */
  private flood(level: GridLevel, p: Vector3) {
    const W = level.W;
    const field = new Int32Array(W * level.H).fill(-1);
    const si = Math.floor(p.x / CELL);
    const sj = Math.floor(p.z / CELL);
    if (level.solid(si, sj)) return field;
    field[sj * W + si] = 0;
    const queue = [sj * W + si];
    for (let q = 0; q < queue.length; q++) {
      const k = queue[q];
      const i = k % W;
      const j = (k - i) / W;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const ni = i + di;
        const nj = j + dj;
        if (level.solid(ni, nj)) continue;
        const nk = nj * W + ni;
        if (field[nk] >= 0) continue;
        field[nk] = field[k] + 1;
        queue.push(nk);
      }
    }
    return field;
  }
}

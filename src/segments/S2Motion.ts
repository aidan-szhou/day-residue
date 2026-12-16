import { Color, FogExp2, Group, Mesh, PlaneGeometry, PointLight } from 'three';
import { WALL_H } from '../config';
import { damp, smoothstep } from '../util/math';
import { box, ceilingPanel, chair, door, exitSign, glow, lambert, notice, scaleUV, texLambert } from '../world/props';
import { ceilingTexture, floorTexture, wallTexture } from '../world/textures';
import { Segment } from './Segment';

const L = 4; // tile length
const N = 18; // tiles kept alive
const HALF = 1.2; // half the corridor width

const SIGNS: Record<number, string[]> = {
  2: ['NO RUNNING', 'IN THE', 'HALLWAY'],
  7: ['PLEASE', 'WAIT', 'HERE'],
  12: ['QUIET HOURS', '11 PM – 8 AM'],
  16: ['NO RUNNING', 'IN THE', 'HALLWAY'],
};

/** One 4 m slice of dorm hallway, spanning local z from 0 to -L. */
function tile(slot: number): Group {
  const g = new Group();
  const floor = new Mesh(scaleUV(new PlaneGeometry(HALF * 2, L), 1.2, 2).rotateX(-Math.PI / 2), texLambert('floor', floorTexture()));
  floor.position.z = -L / 2;
  g.add(floor);
  const ceil = new Mesh(scaleUV(new PlaneGeometry(HALF * 2, L), 1.2, 2).rotateX(Math.PI / 2), texLambert('ceiling', ceilingTexture()));
  ceil.position.set(0, WALL_H, -L / 2);
  g.add(ceil);
  for (const side of [-1, 1]) {
    const wall = new Mesh(scaleUV(new PlaneGeometry(L, WALL_H), L / 2, 1).rotateY((-side * Math.PI) / 2), texLambert('wall', wallTexture()));
    wall.position.set(side * HALF, WALL_H / 2, -L / 2);
    g.add(wall);
  }
  const panel = ceilingPanel();
  panel.position.set(0, WALL_H - 0.016, -L / 2);
  g.add(panel);

  const side = slot % 2 ? 1 : -1;
  const facing = (s: number) => (s > 0 ? -Math.PI / 2 : Math.PI / 2);
  const d = door('312');
  d.position.set(side * HALF, 0, -L / 2 - 0.6);
  d.rotation.y = facing(side);
  g.add(d);
  const text = SIGNS[slot];
  if (text) {
    const n = notice(0.5, 0.62, text);
    n.group.position.set(-side * (HALF - 0.01), 1.5, -L / 2);
    n.group.rotation.y = facing(-side);
    g.add(n.group);
  }
  if (slot === 7) {
    const c = chair();
    c.position.set(-side * (HALF - 0.35), 0, -L / 2 + 0.7);
    c.rotation.y = facing(-side);
    g.add(c);
  }
  return g;
}

/** Double doors under an EXIT sign, set into an end wall. */
function endDoor(): Group {
  const g = new Group();
  const wall = texLambert('wall', wallTexture());
  g.add(box(0.25, WALL_H, 0.2, wall, -HALF + 0.125, WALL_H / 2, 0));
  g.add(box(0.25, WALL_H, 0.2, wall, HALF - 0.125, WALL_H / 2, 0));
  g.add(box(1.9, WALL_H - 2.1, 0.2, wall, 0, 2.1 + (WALL_H - 2.1) / 2, 0));
  for (const x of [-0.475, 0.475]) {
    g.add(box(0.93, 2.08, 0.06, lambert(0x6e7a86), x, 1.04, 0));
    g.add(box(0.7, 0.05, 0.06, lambert(0xb9b4a8), x, 1.0, 0.06));
  }
  g.add(box(1.86, 0.02, 0.03, glow(0xfff4dc), 0, 0.012, 0.05));
  const s = exitSign('none');
  s.group.position.set(0, 2.42, 0.13);
  g.add(s.group);
  g.add(box(HALF * 2, WALL_H, 0.05, lambert(0x101114), 0, WALL_H / 2, -0.3));
  return g;
}

/**
 * 2 · Motion. The exit is at the end of the hall. Left and right slowly swap.
 * Pushing toward the door makes it recede and the hall stretch; letting go
 * (or walking backwards) lets it come to you.
 */
export class S2Motion extends Segment {
  readonly title = 'Motion';
  private readonly tiles: Group[] = [];
  private readonly tileK: number[] = [];
  private readonly lights: PointLight[] = [];
  private door!: Group;
  private doorZ = -22;
  private approach = 0;
  private pushTime = 0;
  private ramp = 0;

  build() {
    const g = this.g;
    for (let s = 0; s < N; s++) {
      const t = tile(s);
      this.root.add(t);
      this.tiles.push(t);
      this.tileK.push(Number.NaN);
    }
    for (let i = 0; i < 4; i++) {
      const l = new PointLight(0xeef2ff, 4, 9, 2);
      this.root.add(l);
      this.lights.push(l);
    }
    this.door = endDoor();
    this.root.add(this.door);

    g.player.blocked = (x, _z, r) => Math.abs(x) > HALF - r;
    g.player.teleport(0, -1, 0);
    g.scene.fog = new FogExp2(0x101114, 0.032);
    g.scene.background = new Color(0x101114);
    g.hemi.intensity = 0.35;
    Object.assign(g.fx.p, { gazeBlur: 0.5, gazeFog: 0.3, haze: 0.04, warp: 0.35, vignette: 0.5, grain: 0.05 });
    g.fx.p.fogColor.set(0x1a1c20);
    g.audio.setHum(0.7);
    g.audio.setRoom(0.3);
    this.recycle();
  }

  update(dt: number) {
    const g = this.g;
    const inp = g.input;
    const t = this.t;

    // Controls drift into mirror image, then back before the segment runs long.
    this.ramp = smoothstep(5, 30, t) * (1 - smoothstep(105, 118, t));
    inp.mods.invertStrafe = this.ramp;
    inp.mods.invertMouseX = this.ramp;

    const dz = g.player.moved.z; // negative = toward the door
    if (inp.rawForward > 0) {
      this.pushTime += dt;
      this.doorZ += Math.min(0, dz); // keeps its distance...
      this.doorZ -= (0.5 + inp.effort * 1.4) * dt; // ...and then some
    } else if (inp.rawForward < 0 && dz > 0) {
      this.doorZ += dz * 1.7; // walk away and it follows faster
    }
    const still = inp.moveIdle > 1.6;
    this.approach = damp(this.approach, still ? 2.4 : 0, still ? 0.8 : 5, dt);
    this.doorZ += this.approach * dt;
    if (t > 110) this.doorZ += 1.6 * dt;
    const pz = g.player.pos.z;
    this.doorZ = Math.max(this.doorZ, pz - 60);
    this.door.position.z = this.doorZ;

    g.camera.fov = damp(g.camera.fov, 70 + inp.effort * (inp.comfort ? 10 : 30), 3, dt);
    g.camera.updateProjectionMatrix();
    g.fx.p.warp = 0.35 + inp.effort * 0.8;
    g.fx.p.aberration = inp.effort * 1.2;

    if (t > 2 && this.once('intro')) g.ui.whisper('the exit. right there.', 3.5);
    if (this.ramp > 0.5 && this.once('hands')) g.ui.whisper("my hands aren't mine.", 3.5);
    if (this.pushTime > 12 && this.once('push')) g.ui.whisper('the harder I run, the further it gets.', 4.5);
    if (this.approach > 0.6 && this.once('comes')) g.ui.whisper('it is coming to me.', 3.5);

    this.recycle();
    if (pz - this.doorZ < 1.5) this.complete();
  }

  debug() {
    const d = this.g.player.pos.z - this.doorZ;
    return `door ${d.toFixed(1)} m  invert ${this.ramp.toFixed(2)}  approach ${this.approach.toFixed(2)}  push ${this.pushTime.toFixed(1)}s`;
  }

  /** Keep tiles and lights around the player so the hall never ends. */
  private recycle() {
    const pz = this.g.player.pos.z;
    const k0 = Math.floor(-pz / L) - 4;
    for (let k = k0; k < k0 + N; k++) {
      const s = ((k % N) + N) % N;
      if (this.tileK[s] !== k) {
        this.tileK[s] = k;
        this.tiles[s].position.z = -k * L;
      }
    }
    const kc = Math.floor(-pz / L);
    this.lights.forEach((l, i) => l.position.set(0, WALL_H - 0.35, -(kc - 1 + i) * L - L / 2));
  }
}

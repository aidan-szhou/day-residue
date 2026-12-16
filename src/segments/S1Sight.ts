import { Color, FogExp2, Vector3 } from 'three';
import { CELL } from '../config';
import { damp, rng } from '../util/math';
import { GridLevel } from '../world/GridLevel';
import { generateMaze } from '../world/maze';
import type { Cell } from '../world/maze';
import { door, exitSign } from '../world/props';
import type { Arrow } from '../world/props';
import { Segment } from './Segment';

const FOG = 0x8f8d86;
const DIRS: Cell[] = [[1, 0], [-1, 0], [0, 1], [0, -1]];

interface Lure {
  pos: Vector3;
  s: number;
  target: number;
  life: number;
}

/**
 * 1 · Sight. Wherever you look turns to fog; only the corner of your eye is
 * clear. Exit signs at each turn can only be read peripherally. Now and then
 * the haze opens around a sign, and closes again the moment you look at it.
 */
export class S1Sight extends Segment {
  readonly title = 'Sight';
  private level!: GridLevel;
  private readonly signs: Vector3[] = [];
  private readonly doorPos = new Vector3();
  private lure: Lure | null = null;
  private lureTimer = 6;
  private readonly r = rng(1505);

  build() {
    const g = this.g;
    const maze = generateMaze(7, 6, 6, 34);
    const rows = maze.rows.map((row) => [...row]);
    const onPath = new Set(maze.path.map(([x, y]) => `${x},${y}`));
    maze.path.forEach(([x, y], k) => {
      if (k % 3 === 1) rows[y][x] = 'L';
    });
    let n = 0;
    rows.forEach((row, y) =>
      row.forEach((c, x) => {
        if (c === '.' && !onPath.has(`${x},${y}`) && n++ % 5 === 2) row[x] = 'L';
      }),
    );
    this.level = new GridLevel({ rows: rows.map((r) => r.join('')), lightIntensity: 3.5, maxLights: 9, lightColor: 0xf1f4ff });
    this.root.add(this.level.group);
    g.player.blocked = this.level.blocked;

    // A hanging EXIT sign at every junction on the way out, facing the way you arrive.
    const path = maze.path;
    const open = (x: number, y: number) => !this.level.solid(x, y);
    for (let k = 1; k < path.length - 1; k++) {
      const [x, y] = path[k];
      if (DIRS.filter(([dx, dy]) => open(x + dx, y + dy)).length < 3) continue;
      const dx = x - path[k - 1][0];
      const dz = y - path[k - 1][1];
      const ox = path[k + 1][0] - x;
      const oz = path[k + 1][1] - y;
      const arrow: Arrow = ox === dx && oz === dz ? 'none' : ox === dz && oz === -dx ? 'left' : 'right';
      const s = exitSign(arrow, true);
      s.group.scale.setScalar(1.5);
      const c = this.level.center(x, y);
      s.group.position.set(c.x - dx * 0.6, 2.0, c.z - dz * 0.6);
      s.group.rotation.y = Math.atan2(-dx, -dz);
      this.root.add(s.group);
      this.signs.push(s.group.position.clone());
    }

    // The way out: a door in the far wall of the last dead end.
    const [ex, ey] = maze.exit;
    const [qx, qy] = path[path.length - 2];
    const ax = ex - qx;
    const az = ey - qy;
    const ce = this.level.center(ex, ey);
    const d = door(undefined, 0x6e7a86);
    d.position.set(ce.x + ax * (CELL / 2 - 0.02), 0, ce.z + az * (CELL / 2 - 0.02));
    d.rotation.y = Math.atan2(-ax, -az);
    this.root.add(d);
    const top = exitSign('none');
    top.group.position.set(d.position.x - ax * 0.06, 2.35, d.position.z - az * 0.06);
    top.group.rotation.y = d.rotation.y;
    this.root.add(top.group);
    this.signs.push(top.group.position.clone());
    this.doorPos.set(d.position.x, 1.2, d.position.z);

    const [sx, sy] = maze.start;
    const cs = this.level.center(sx, sy);
    g.player.teleport(cs.x, cs.z, Math.atan2(-(path[1][0] - sx), -(path[1][1] - sy)));


    g.scene.fog = new FogExp2(FOG, 0.07);
    g.scene.background = new Color(FOG);
    g.hemi.intensity = 0.55;
    Object.assign(g.fx.p, { gazeRadius: 0.42, gazeBlur: 1, gazeFog: 0.5, haze: 0.2, warp: 0.6, vignette: 0.45, grain: 0.05 });
    g.fx.p.fogColor.set(0x9a978f);
    g.audio.setHum(0.5);
    g.audio.setRoom(0.6);
    g.audio.setMuffle(900);
  }

  update(dt: number) {
    const g = this.g;
    if (this.t > 1.5 && this.once('intro')) g.ui.whisper('where is the way out?', 4);
    if (this.t > 9 && this.once('rule')) g.ui.whisper('the harder I look, the less I see.', 4.5);
    if (this.t > 150 && this.once('assist')) {
      Object.assign(g.fx.p, { gazeBlur: 0.45, gazeFog: 0.25, haze: 0.15 });
      g.ui.whisper('the fog is thinning.', 4);
    }
    this.updateLure(dt);

    const p = g.player.pos;
    if (Math.hypot(p.x - this.doorPos.x, p.z - this.doorPos.z) < 1.3) this.complete();
  }

  debug() {
    const p = this.g.player.pos;
    const d = Math.hypot(p.x - this.doorPos.x, p.z - this.doorPos.z);
    return `exit ${d.toFixed(1)} m  signs ${this.signs.length}  lure ${this.lure ? this.lure.s.toFixed(2) : '-'}`;
  }

  private updateLure(dt: number) {
    const g = this.g;
    this.lureTimer -= dt;
    if (!this.lure && this.lureTimer <= 0) {
      const cam = g.camera.position;
      const options = this.signs.filter(
        (s) => s.distanceTo(cam) < 14 && g.inView(s, -0.1) && g.gazeDist(s) > 0.3 && this.level.los(cam.x, cam.z, s.x, s.z),
      );
      if (options.length) {
        this.lure = { pos: options[Math.floor(this.r() * options.length)], s: 0, target: 1, life: 3.5 };
        this.lureTimer = 7 + this.r() * 5;
        g.audio.chime(0.35);
      } else {
        this.lureTimer = 1;
      }
    }
    const l = this.lure;
    if (!l) return;
    l.life -= dt;
    // Looking straight at it closes it.
    if (l.life < 0 || !g.inView(l.pos) || g.gazeDist(l.pos) < 0.16) l.target = 0;
    l.s = damp(l.s, l.target, l.target ? 3 : 7, dt);
    const v = g.ndc(l.pos);
    g.fx.p.lure.set((v.x + 1) / 2, (v.y + 1) / 2, l.s);
    if (!l.target && l.s < 0.02) {
      this.lure = null;
      g.fx.p.lure.z = 0;
    }
  }
}

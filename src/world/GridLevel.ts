import { Box3, BoxGeometry, Group, InstancedMesh, Matrix4, PlaneGeometry, PointLight, Vector3 } from 'three';
import type { Material, Object3D } from 'three';
import { CELL, WALL_H } from '../config';
import { ceilingPanel, texLambert } from './props';
import { ceilingTexture, floorTexture, wallTexture } from './textures';

/** Axis-aligned footprint in level-local metres. */
export interface Rect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  tag?: string;
}

export interface GridOptions {
  /**
   * One string per row (row index = +z). `#` wall, `D` wall with a door,
   * space = void (solid, not drawn unless it borders floor). Anything else is
   * floor; `L` also hangs a ceiling light.
   */
  rows: string[];
  /** Mirror the whole level left-to-right (text reads backwards too). */
  mirror?: boolean;
  wallMat?: Material;
  floorMat?: Material;
  ceilMat?: Material;
  lightIntensity?: number;
  lightColor?: number;
  maxLights?: number;
  /** Colour of the ceiling light panels (a dark grey reads as "switched off"). */
  panelColor?: number;
}

const isSolidChar = (ch: string | undefined) => ch === undefined || ch === '#' || ch === 'D' || ch === ' ';

function circleHitsRect(cx: number, cz: number, r: number, x0: number, x1: number, z0: number, z1: number) {
  const nx = Math.min(x1, Math.max(x0, cx));
  const nz = Math.min(z1, Math.max(z0, cz));
  return (cx - nx) ** 2 + (cz - nz) ** 2 < r * r;
}

export class GridLevel {
  readonly group = new Group();
  readonly rows: string[];
  readonly W: number;
  readonly H: number;
  readonly mirror: boolean;
  readonly colliders: Rect[] = [];
  readonly lights: PointLight[] = [];
  private readonly _box = new Box3();

  constructor(o: GridOptions) {
    this.W = Math.max(...o.rows.map((r) => r.length));
    this.H = o.rows.length;
    this.rows = o.rows.map((r) => r.padEnd(this.W, ' '));
    this.mirror = !!o.mirror;
    if (this.mirror) {
      this.group.scale.x = -1;
      this.group.position.x = this.W * CELL;
    }
    this.build(o);
    this.group.updateMatrixWorld(true);
  }

  char(i: number, j: number): string | undefined {
    return this.rows[j]?.[i];
  }

  solid(i: number, j: number) {
    return isSolidChar(this.char(i, j));
  }

  /** Centre of a cell in level-local coordinates. */
  center(i: number, j: number, y = 0) {
    return new Vector3((i + 0.5) * CELL, y, (j + 0.5) * CELL);
  }

  /** World x <-> local x (the mirror is its own inverse). */
  flipX(x: number) {
    return this.mirror ? this.W * CELL - x : x;
  }

  toWorld(v: Vector3) {
    return new Vector3(this.flipX(v.x), v.y, v.z);
  }

  find(ch: string): Array<[number, number]> {
    const out: Array<[number, number]> = [];
    this.rows.forEach((row, j) => [...row].forEach((c, i) => c === ch && out.push([i, j])));
    return out;
  }

  /** Collision query in world space, used as the Player's blocker. */
  blocked = (wx: number, wz: number, r: number): boolean => {
    const x = this.flipX(wx);
    const z = wz;
    const i0 = Math.floor((x - r) / CELL);
    const i1 = Math.floor((x + r) / CELL);
    const j0 = Math.floor((z - r) / CELL);
    const j1 = Math.floor((z + r) / CELL);
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        if (this.solid(i, j) && circleHitsRect(x, z, r, i * CELL, (i + 1) * CELL, j * CELL, (j + 1) * CELL)) return true;
      }
    }
    for (const c of this.colliders) {
      if (circleHitsRect(x, z, r, c.minX, c.maxX, c.minZ, c.maxZ)) return true;
    }
    return false;
  };

  /** Line of sight between two world points, ignoring props. */
  los(ax: number, az: number, bx: number, bz: number) {
    const x0 = this.flipX(ax);
    const x1 = this.flipX(bx);
    const d = Math.hypot(x1 - x0, bz - az);
    const steps = Math.ceil(d / 0.2);
    for (let k = 1; k < steps; k++) {
      const t = k / steps;
      const x = x0 + (x1 - x0) * t;
      const z = az + (bz - az) * t;
      if (this.solid(Math.floor(x / CELL), Math.floor(z / CELL))) return false;
    }
    return true;
  }

  /** Make a prop solid, using its current world bounding box. */
  addCollider(obj: Object3D, pad = 0, tag?: string): Rect {
    obj.updateWorldMatrix(true, true);
    const b = this._box.setFromObject(obj);
    const a = this.flipX(b.min.x);
    const c = this.flipX(b.max.x);
    const rect: Rect = {
      minX: Math.min(a, c) - pad,
      maxX: Math.max(a, c) + pad,
      minZ: b.min.z - pad,
      maxZ: b.max.z + pad,
      tag,
    };
    this.colliders.push(rect);
    return rect;
  }

  removeColliders(tag: string) {
    for (let i = this.colliders.length - 1; i >= 0; i--) {
      if (this.colliders[i].tag === tag) this.colliders.splice(i, 1);
    }
  }

  private build(o: GridOptions) {
    const walls: Array<[number, number]> = [];
    const floors: Array<[number, number]> = [];
    for (let j = 0; j < this.H; j++) {
      for (let i = 0; i < this.W; i++) {
        if (!this.solid(i, j)) {
          floors.push([i, j]);
          continue;
        }
        let bordersFloor = false;
        for (let dj = -1; dj <= 1 && !bordersFloor; dj++) {
          for (let di = -1; di <= 1; di++) {
            if ((di || dj) && !this.solid(i + di, j + dj)) {
              bordersFloor = true;
              break;
            }
          }
        }
        if (bordersFloor) walls.push([i, j]);
      }
    }

    const m = new Matrix4();
    const place = (geo: BoxGeometry | PlaneGeometry, mat: Material, cells: Array<[number, number]>) => {
      const inst = new InstancedMesh(geo, mat, Math.max(1, cells.length));
      inst.count = cells.length;
      cells.forEach(([i, j], k) => inst.setMatrixAt(k, m.makeTranslation((i + 0.5) * CELL, 0, (j + 0.5) * CELL)));
      inst.instanceMatrix.needsUpdate = true;
      inst.frustumCulled = false;
      this.group.add(inst);
    };
    place(
      new BoxGeometry(CELL, WALL_H, CELL).translate(0, WALL_H / 2, 0),
      o.wallMat ?? texLambert('wall', wallTexture()),
      walls,
    );
    place(new PlaneGeometry(CELL, CELL).rotateX(-Math.PI / 2), o.floorMat ?? texLambert('floor', floorTexture()), floors);
    place(
      new PlaneGeometry(CELL, CELL).rotateX(Math.PI / 2).translate(0, WALL_H, 0),
      o.ceilMat ?? texLambert('ceiling', ceilingTexture()),
      floors,
    );

    const lit = this.find('L');
    const max = o.maxLights ?? 6;
    const every = Math.max(1, Math.ceil(lit.length / max));
    lit.forEach(([i, j], k) => {
      const p = this.center(i, j);
      const panel = ceilingPanel(o.panelColor);
      panel.position.set(p.x, WALL_H - 0.016, p.z);
      this.group.add(panel);
      if (k % every === 0 && this.lights.length < max) {
        const light = new PointLight(o.lightColor ?? 0xf3f5ff, o.lightIntensity ?? 4, 11, 2);
        light.position.set(p.x, WALL_H - 0.35, p.z);
        this.group.add(light);
        this.lights.push(light);
      }
    });
  }
}

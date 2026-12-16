import {
  BoxGeometry,
  CanvasTexture,
  CircleGeometry,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PlaneGeometry,
  PointLight,
  SphereGeometry,
  SRGBColorSpace,
} from 'three';
import type { BufferGeometry, Material, Texture } from 'three';

/*
 * Grey-box furniture built from primitives. Every prop's origin sits on the
 * floor at the centre of its footprint, and its "front" faces +z.
 * Shared materials are tagged `userData.shared`; per-instance canvas
 * materials are tagged `userData.owned` so segments can dispose them.
 */

const cache = new Map<string, Material>();
function shared<T extends Material>(key: string, make: () => T): T {
  let m = cache.get(key) as T | undefined;
  if (!m) {
    m = make();
    m.userData.shared = true;
    cache.set(key, m);
  }
  return m;
}

export const lambert = (color: number, doubleSided = false) =>
  shared(`l${color}${doubleSided}`, () =>
    new MeshLambertMaterial(doubleSided ? { color, side: DoubleSide } : { color }),
  );

/** Unlit material: reads as a light source. */
export const glow = (color: number, doubleSided = false) =>
  shared(`b${color}${doubleSided}`, () =>
    new MeshBasicMaterial(doubleSided ? { color, side: DoubleSide } : { color }),
  );

export const texLambert = (key: string, map: Texture) => shared(`t${key}`, () => new MeshLambertMaterial({ map }));

export function mesh(geo: BufferGeometry, mat: Material, x = 0, y = 0, z = 0): Mesh {
  const m = new Mesh(geo, mat);
  m.position.set(x, y, z);
  return m;
}

export const box = (w: number, h: number, d: number, mat: Material, x = 0, y = 0, z = 0) =>
  mesh(new BoxGeometry(w, h, d), mat, x, y, z);

/** Multiply a geometry's UVs so a tiling texture keeps its real-world scale. */
export function scaleUV<T extends BufferGeometry>(geo: T, su: number, sv: number): T {
  const uv = geo.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
  uv.needsUpdate = true;
  return geo;
}

function legs(g: Group, w: number, d: number, h: number, mat: Material, t = 0.04) {
  const x = w / 2 - t / 2;
  const z = d / 2 - t / 2;
  for (const [lx, lz] of [[-x, -z], [x, -z], [-x, z], [x, z]]) g.add(box(t, h, t, mat, lx, h / 2, lz));
}

// ---------------------------------------------------------------- furniture

export function bed(): Group {
  const g = new Group();
  g.add(box(0.96, 0.32, 2.0, lambert(0x4a4038), 0, 0.16, 0));
  g.add(box(0.9, 0.18, 1.94, lambert(0xe9e5dc), 0, 0.41, 0));
  g.add(box(0.62, 0.11, 0.36, lambert(0xf3f0ea), 0, 0.55, -0.74));
  g.add(box(0.94, 0.07, 1.32, lambert(0x5f7394), 0, 0.53, 0.32));
  return g;
}

/** Desk: 0.7 m across x, 1.3 m along z. */
export function desk(): Group {
  const g = new Group();
  const wood = lambert(0x8a7358);
  g.add(box(0.7, 0.04, 1.3, wood, 0, 0.74, 0));
  legs(g, 0.7, 1.3, 0.72, lambert(0x4b4d52));
  g.add(box(0.6, 0.16, 0.42, wood, 0, 0.63, 0.38));
  return g;
}

/** Table: w across x, d along z, top at height h. */
export function table(w: number, d: number, h: number, color = 0x9a8a72): Group {
  const g = new Group();
  g.add(box(w, 0.04, d, lambert(color), 0, h, 0));
  legs(g, w, d, h - 0.02, lambert(0x4b4d52), 0.035);
  return g;
}

/** Chair: sitter faces +z, backrest at -z. */
export function chair(): Group {
  const g = new Group();
  const seat = lambert(0x3c4a5e);
  g.add(box(0.44, 0.04, 0.42, seat, 0, 0.45, 0));
  g.add(box(0.44, 0.42, 0.04, seat, 0, 0.7, -0.2));
  legs(g, 0.42, 0.4, 0.43, lambert(0x4b4d52), 0.025);
  return g;
}

export function sofa(): Group {
  const g = new Group();
  const fab = lambert(0x6b4f4a);
  g.add(box(1.9, 0.42, 0.85, fab, 0, 0.21, 0));
  g.add(box(1.9, 0.5, 0.2, fab, 0, 0.62, -0.33));
  g.add(box(0.18, 0.3, 0.85, fab, -0.86, 0.55, 0));
  g.add(box(0.18, 0.3, 0.85, fab, 0.86, 0.55, 0));
  return g;
}

export function washer(): Group {
  const g = new Group();
  g.add(box(0.64, 0.85, 0.62, lambert(0xe8e8e4), 0, 0.425, 0));
  const glass = mesh(new CircleGeometry(0.19, 28), lambert(0x2a3038), 0, 0.46, 0.312);
  g.add(glass);
  g.add(box(0.64, 0.08, 0.1, lambert(0xcfd2d4), 0, 0.81, -0.26));
  return g;
}

export function basket(): Group {
  const g = new Group();
  g.add(mesh(new CylinderGeometry(0.26, 0.22, 0.44, 20, 1, true), lambert(0xd9d2c3, true), 0, 0.22, 0));
  g.add(mesh(new CircleGeometry(0.22, 20).rotateX(-Math.PI / 2), lambert(0xd9d2c3), 0, 0.01, 0));
  const cloth = [0x8c3b3b, 0x3b5a8c, 0xd8d4c8, 0x4f6b46];
  cloth.forEach((c, i) => {
    const s = mesh(new SphereGeometry(0.13, 10, 8), lambert(c), Math.cos(i * 1.7) * 0.09, 0.42, Math.sin(i * 1.7) * 0.09);
    s.scale.set(1, 0.5, 1.1);
    g.add(s);
  });
  return g;
}

/** A body-shaped lump under a blanket. */
export function lump(): Mesh {
  const m = mesh(new SphereGeometry(0.4, 16, 12), lambert(0x5f7394), 0, 0, 0);
  m.scale.set(0.75, 0.32, 2.0);
  return m;
}

export function ceilingPanel(color = 0xf2f4ff): Mesh {
  return box(1.2, 0.03, 0.6, glow(color));
}

export interface Lamp {
  group: Group;
  light: PointLight;
  lit: boolean;
  setLit(on: boolean): void;
}

/** Desk lamp: the day object the dream keeps relocating. */
export function lamp(lit = true): Lamp {
  const g = new Group();
  const metal = lambert(0x8a6a3a);
  g.add(mesh(new CylinderGeometry(0.08, 0.09, 0.03, 20), metal, 0, 0.015, 0));
  g.add(mesh(new CylinderGeometry(0.012, 0.012, 0.34, 8), metal, 0, 0.2, 0));
  const on = glow(0xffe2b0, true);
  const off = lambert(0xd8ccb2, true);
  const shade = mesh(new ConeGeometry(0.14, 0.17, 24, 1, true), lit ? on : off, 0, 0.42, 0);
  g.add(shade);
  const light = new PointLight(0xffc98a, lit ? 2.5 : 0, 7, 2);
  light.position.y = 0.36;
  g.add(light);
  const l: Lamp = {
    group: g,
    light,
    lit,
    setLit(v: boolean) {
      l.lit = v;
      shade.material = v ? on : off;
      light.intensity = v ? 2.5 : 0;
    },
  };
  return l;
}

export function door(label?: string, color = 0x7b5d45): Group {
  const g = new Group();
  g.add(box(1.06, 2.14, 0.08, lambert(0x3a3632), 0, 1.07, 0));
  g.add(box(0.92, 2.04, 0.06, lambert(color), 0, 1.02, 0.03));
  g.add(box(0.14, 0.03, 0.05, lambert(0xb9b4a8), 0.32, 1.0, 0.08));
  if (label) {
    const plate = new TextSign(0.16, 0.08, [label], { bg: '#2a2a2a', fg: '#e8e2d2', font: 'bold {s}px Helvetica, Arial, sans-serif' }, 800);
    plate.group.position.set(0, 1.62, 0.064);
    g.add(plate.group);
  }
  return g;
}

// ---------------------------------------------------------------- clock

export class WallClock {
  readonly group = new Group();
  private readonly hourPivot = new Group();
  private readonly minPivot = new Group();
  h = 3;
  m = 12;

  constructor(r = 0.2, numbers = true) {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 256;
    const c = cv.getContext('2d');
    if (!c) throw new Error('2D canvas unavailable');
    c.fillStyle = '#f4f1ea';
    c.beginPath();
    c.arc(128, 128, 124, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = '#222';
    c.lineWidth = 6;
    c.stroke();
    for (let i = 0; i < 60; i++) {
      const a = (i / 60) * Math.PI * 2;
      const r0 = i % 5 ? 112 : 100;
      c.lineWidth = i % 5 ? 2 : 4;
      c.beginPath();
      c.moveTo(128 + Math.sin(a) * r0, 128 - Math.cos(a) * r0);
      c.lineTo(128 + Math.sin(a) * 118, 128 - Math.cos(a) * 118);
      c.stroke();
    }
    if (numbers) {
      c.fillStyle = '#222';
      c.font = 'bold 30px Helvetica, Arial, sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      for (let i = 1; i <= 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        c.fillText(String(i), 128 + Math.sin(a) * 80, 128 - Math.cos(a) * 80);
      }
    }
    const tex = new CanvasTexture(cv);
    tex.colorSpace = SRGBColorSpace;
    const faceMat = new MeshLambertMaterial({ map: tex });
    faceMat.userData.owned = true;
    this.group.add(mesh(new CircleGeometry(r, 40), faceMat));
    const rim = mesh(new CylinderGeometry(r * 1.07, r * 1.07, 0.04, 40, 1, true), lambert(0x222222, true), 0, 0, -0.01);
    rim.rotation.x = Math.PI / 2;
    this.group.add(rim);
    const hand = lambert(0x161616);
    this.hourPivot.add(box(0.014, r * 0.55, 0.006, hand, 0, r * 0.25, 0));
    this.minPivot.add(box(0.01, r * 0.82, 0.006, hand, 0, r * 0.38, 0));
    this.hourPivot.position.z = 0.008;
    this.minPivot.position.z = 0.014;
    this.group.add(this.hourPivot, this.minPivot);
    this.setTime(3, 12);
  }

  setTime(h: number, m: number) {
    this.h = h;
    this.m = m;
    this.hourPivot.rotation.z = -(((h % 12) + m / 60) / 12) * Math.PI * 2;
    this.minPivot.rotation.z = -(m / 60) * Math.PI * 2;
  }

  /** Move the hands by some minutes (negative runs backwards). */
  advance(minutes: number) {
    const total = this.h * 60 + this.m + minutes;
    const wrapped = ((total % 720) + 720) % 720;
    this.setTime(Math.floor(wrapped / 60), wrapped % 60);
  }
}

// ---------------------------------------------------------------- text

export interface TextStyle {
  bg: string;
  fg: string;
  /** CSS font with `{s}` where the pixel size goes, e.g. "bold {s}px Helvetica". */
  font: string;
  unlit?: boolean;
  border?: string;
}

export type Arrow = 'left' | 'right' | 'none';

const GLYPHS = 'ABCDEFGHJKLMNPQRSTUVWXYZ0123456789#&%?';

/** A flat sign whose text is drawn on a canvas, so it can be rewritten or scrambled. */
export class TextSign {
  readonly group = new Group();
  readonly mesh: Mesh;
  arrow: Arrow = 'none';
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly tex: CanvasTexture;
  private scrambleT = 0;
  private scrambled = false;

  constructor(
    readonly w: number,
    readonly h: number,
    public lines: string[],
    readonly style: TextStyle,
    ppm = 300,
    arrow: Arrow = 'none',
  ) {
    const scale = Math.min(ppm, 1024 / Math.max(w, h));
    this.canvas = document.createElement('canvas');
    this.canvas.width = Math.max(16, Math.round(w * scale));
    this.canvas.height = Math.max(16, Math.round(h * scale));
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas unavailable');
    this.ctx = ctx;
    this.tex = new CanvasTexture(this.canvas);
    this.tex.colorSpace = SRGBColorSpace;
    this.tex.anisotropy = 4;
    const mat = style.unlit ? new MeshBasicMaterial({ map: this.tex }) : new MeshLambertMaterial({ map: this.tex });
    mat.userData.owned = true;
    this.mesh = new Mesh(new PlaneGeometry(w, h), mat);
    this.group.add(this.mesh);
    this.arrow = arrow;
    this.draw();
  }

  draw(scramble = 0) {
    const c = this.ctx;
    const W = this.canvas.width;
    const H = this.canvas.height;
    c.fillStyle = this.style.bg;
    c.fillRect(0, 0, W, H);
    if (this.style.border) {
      c.strokeStyle = this.style.border;
      c.lineWidth = Math.max(2, H * 0.03);
      c.strokeRect(c.lineWidth, c.lineWidth, W - 2 * c.lineWidth, H - 2 * c.lineWidth);
    }
    const side = this.arrow === 'none' ? 0 : W * 0.22;
    const avail = (W - side * 2) * 0.86;
    const n = Math.max(1, this.lines.length);
    let s = (H * 0.78) / (n * 1.18);
    c.font = this.style.font.replace('{s}', String(Math.round(s)));
    const widest = Math.max(1, ...this.lines.map((l) => c.measureText(l).width));
    if (widest > avail) {
      s *= avail / widest;
      c.font = this.style.font.replace('{s}', String(Math.round(s)));
    }
    c.fillStyle = this.style.fg;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    this.lines.forEach((line, i) => {
      let text = line;
      if (scramble > 0) {
        text = [...line].map((ch) => (ch !== ' ' && Math.random() < scramble ? GLYPHS[(Math.random() * GLYPHS.length) | 0] : ch)).join('');
      }
      const jitter = scramble > 0 ? (Math.random() - 0.5) * s * 0.3 : 0;
      c.fillText(text, W / 2 + jitter, H / 2 + (i - (n - 1) / 2) * s * 1.18 + jitter);
    });
    if (this.arrow !== 'none') {
      const cx = this.arrow === 'left' ? side * 0.6 : W - side * 0.6;
      const dir = this.arrow === 'left' ? -1 : 1;
      const a = H * 0.24;
      c.beginPath();
      c.moveTo(cx + dir * a, H / 2);
      c.lineTo(cx - dir * a * 0.6, H / 2 - a);
      c.lineTo(cx - dir * a * 0.6, H / 2 + a);
      c.closePath();
      c.fill();
    }
    this.tex.needsUpdate = true;
  }

  setText(lines: string[]) {
    this.lines = lines;
    this.draw();
  }

  /** Call every frame: while `on`, the text keeps rearranging itself. */
  tickScramble(on: boolean, dt: number) {
    if (on) {
      this.scrambleT -= dt;
      if (this.scrambleT <= 0) {
        this.scrambleT = 0.12;
        this.draw(0.75);
      }
      this.scrambled = true;
    } else if (this.scrambled) {
      this.scrambled = false;
      this.draw();
    }
  }
}

export const NOTICE: TextStyle = { bg: '#f6f2e4', fg: '#24221e', font: '{s}px Helvetica, Arial, sans-serif', border: '#c9c2ad' };
export const MARKER: TextStyle = { bg: '#f4f5f2', fg: '#1f3f8a', font: 'italic {s}px "Marker Felt", "Comic Sans MS", cursive' };

export function notice(w: number, h: number, lines: string[]) {
  return new TextSign(w, h, lines, NOTICE, 400);
}

/** Lit EXIT sign in a white housing. */
export function exitSign(arrow: Arrow = 'none', hanging = false): { group: Group; sign: TextSign } {
  const g = new Group();
  const sign = new TextSign(0.4, 0.2, ['EXIT'], { bg: '#f3efe6', fg: '#d3161c', font: 'bold {s}px Helvetica, Arial, sans-serif', unlit: true }, 640, arrow);
  // Exit signs glow through the fog; only the gaze blur can hide them.
  (sign.mesh.material as MeshBasicMaterial).fog = false;
  sign.group.position.z = 0.031;
  g.add(sign.group);
  g.add(box(0.42, 0.22, 0.06, lambert(0xe9e5dc)));
  if (hanging) {
    const rod = lambert(0x55575c);
    g.add(box(0.012, 0.5, 0.012, rod, -0.14, 0.36, 0));
    g.add(box(0.012, 0.5, 0.012, rod, 0.14, 0.36, 0));
  }
  return { group: g, sign };
}

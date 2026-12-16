import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three';
import type { Texture } from 'three';
import { rng } from '../util/math';

/**
 * Placeholder surfaces drawn on canvases. Swap these for photos of real
 * spaces later (M4) without touching level code.
 */

const cache = new Map<string, Texture>();

function make(key: string, w: number, h: number, draw: (c: CanvasRenderingContext2D, w: number, h: number) => void) {
  const hit = cache.get(key);
  if (hit) return hit;
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext('2d');
  if (!ctx) throw new Error('2D canvas unavailable');
  draw(ctx, w, h);
  const t = new CanvasTexture(cv);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.anisotropy = 4;
  cache.set(key, t);
  return t;
}

function speckle(c: CanvasRenderingContext2D, w: number, h: number, n: number, alpha: number, seed: number) {
  const r = rng(seed);
  for (let i = 0; i < n; i++) {
    const v = r() < 0.5 ? 0 : 255;
    c.fillStyle = `rgba(${v},${v},${v},${(alpha * r()).toFixed(3)})`;
    c.fillRect(r() * w, r() * h, 1 + r() * 2, 1 + r() * 2);
  }
}

/** Painted cinder block, 2 m wide by 2.7 m tall. */
export const wallTexture = () =>
  make('wall', 256, 344, (c, w, h) => {
    c.fillStyle = '#d6d1c3';
    c.fillRect(0, 0, w, h);
    const rows = 7;
    const bh = (h - 14) / rows;
    const bw = w / 2;
    c.strokeStyle = 'rgba(112, 104, 90, 0.32)';
    c.lineWidth = 2;
    for (let r = 0; r < rows; r++) {
      const y = r * bh;
      c.beginPath();
      c.moveTo(0, y);
      c.lineTo(w, y);
      c.stroke();
      const off = (r % 2) * (bw / 2);
      for (let x = off; x <= w; x += bw) {
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(x, y + bh);
        c.stroke();
      }
    }
    speckle(c, w, h, 2600, 0.08, 1);
    c.fillStyle = '#5f5a52';
    c.fillRect(0, h - 14, w, 14);
  });

/** Speckled vinyl tiles, 4 x 4 per 2 m cell. */
export const floorTexture = () =>
  make('floor', 256, 256, (c, w, h) => {
    const n = 4;
    const s = w / n;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        c.fillStyle = (i + j) % 2 ? '#b8b4a8' : '#c3bfb3';
        c.fillRect(i * s, j * s, s, s);
      }
    }
    speckle(c, w, h, 3000, 0.14, 2);
    c.strokeStyle = 'rgba(80, 76, 68, 0.3)';
    c.lineWidth = 1.5;
    for (let i = 0; i <= n; i++) {
      c.beginPath();
      c.moveTo(i * s, 0);
      c.lineTo(i * s, h);
      c.moveTo(0, i * s);
      c.lineTo(w, i * s);
      c.stroke();
    }
  });

export const carpetTexture = () =>
  make('carpet', 256, 256, (c, w, h) => {
    c.fillStyle = '#566070';
    c.fillRect(0, 0, w, h);
    speckle(c, w, h, 9000, 0.22, 3);
  });

/** Acoustic drop-ceiling tiles. */
export const ceilingTexture = () =>
  make('ceiling', 256, 256, (c, w, h) => {
    c.fillStyle = '#e4e1d8';
    c.fillRect(0, 0, w, h);
    const r = rng(4);
    c.fillStyle = 'rgba(90, 86, 78, 0.28)';
    for (let i = 0; i < 1600; i++) c.fillRect(r() * w, r() * h, 1.4, 1.4);
    c.strokeStyle = '#a9a497';
    c.lineWidth = 4;
    for (let i = 0; i <= 2; i++) {
      c.beginPath();
      c.moveTo((i * w) / 2, 0);
      c.lineTo((i * w) / 2, h);
      c.moveTo(0, (i * h) / 2);
      c.lineTo(w, (i * h) / 2);
      c.stroke();
    }
  });

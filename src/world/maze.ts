import { rng } from '../util/math';

export type Cell = [number, number];

export interface Maze {
  rows: string[];
  start: Cell;
  exit: Cell;
  /** Grid cells from start to exit inclusive. */
  path: Cell[];
}

const DIRS: Cell[] = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/**
 * Seeded maze on a (2*mw+1) x (2*mh+1) grid: depth-first carve, then some
 * dead ends are knocked through so there are loops. The exit is the dead end
 * whose walking distance from the start is closest to `target` grid steps.
 */
export function generateMaze(seed: number, mw: number, mh: number, target: number, braid = 0.3): Maze {
  const W = 2 * mw + 1;
  const H = 2 * mh + 1;
  const g: string[][] = Array.from({ length: H }, () => Array<string>(W).fill('#'));
  const r = rng(seed);
  const sx = Math.floor(mw / 2);
  const sy = mh - 1;
  const seen = new Set<number>([sy * mw + sx]);
  const stack: Cell[] = [[sx, sy]];
  g[2 * sy + 1][2 * sx + 1] = '.';

  while (stack.length) {
    const [cx, cy] = stack[stack.length - 1];
    const opts = DIRS.filter(([dx, dy]) => {
      const nx = cx + dx;
      const ny = cy + dy;
      return nx >= 0 && ny >= 0 && nx < mw && ny < mh && !seen.has(ny * mw + nx);
    });
    if (!opts.length) {
      stack.pop();
      continue;
    }
    const [dx, dy] = opts[Math.floor(r() * opts.length)];
    const nx = cx + dx;
    const ny = cy + dy;
    g[2 * cy + 1 + dy][2 * cx + 1 + dx] = '.';
    g[2 * ny + 1][2 * nx + 1] = '.';
    seen.add(ny * mw + nx);
    stack.push([nx, ny]);
  }

  const open = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && g[y][x] !== '#';
  const degree = (x: number, y: number) => DIRS.filter(([dx, dy]) => open(x + dx, y + dy)).length;

  for (let y = 0; y < mh; y++) {
    for (let x = 0; x < mw; x++) {
      const gx = 2 * x + 1;
      const gy = 2 * y + 1;
      if (degree(gx, gy) !== 1 || r() >= braid) continue;
      const walls = DIRS.filter(([dx, dy]) => {
        const bx = gx + 2 * dx;
        const by = gy + 2 * dy;
        return !open(gx + dx, gy + dy) && bx > 0 && by > 0 && bx < W - 1 && by < H - 1;
      });
      if (walls.length) {
        const [dx, dy] = walls[Math.floor(r() * walls.length)];
        g[gy + dy][gx + dx] = '.';
      }
    }
  }

  // Breadth-first distances from the start.
  const start: Cell = [2 * sx + 1, 2 * sy + 1];
  const dist = new Map<number, number>([[start[1] * W + start[0], 0]]);
  const prev = new Map<number, number>();
  const queue: Cell[] = [start];
  while (queue.length) {
    const [x, y] = queue.shift() as Cell;
    const d = dist.get(y * W + x) as number;
    for (const [dx, dy] of DIRS) {
      const nx = x + dx;
      const ny = y + dy;
      const key = ny * W + nx;
      if (!open(nx, ny) || dist.has(key)) continue;
      dist.set(key, d + 1);
      prev.set(key, y * W + x);
      queue.push([nx, ny]);
    }
  }

  let exit: Cell = start;
  let best = Infinity;
  for (const [key, d] of dist) {
    const x = key % W;
    const y = Math.floor(key / W);
    if (degree(x, y) !== 1 || d < 4) continue;
    const score = Math.abs(d - target);
    if (score < best) {
      best = score;
      exit = [x, y];
    }
  }

  const path: Cell[] = [];
  for (let k: number | undefined = exit[1] * W + exit[0]; k !== undefined; k = prev.get(k)) {
    path.unshift([k % W, Math.floor(k / W)]);
  }

  return { rows: g.map((row) => row.join('')), start, exit, path };
}

import { clamp } from '../util/math';

/**
 * Maps eye/head features to a coarse screen position:
 *   x = ax0 * lookH + ax1 * yaw   + ax2
 *   y = ay0 * lookV + ay1 * pitch + ay2
 * Fitted by least squares from five calibration targets.
 */
export interface GazeModel {
  ax: [number, number, number];
  ay: [number, number, number];
  blinkThreshold: number;
  /** False when the fit cannot tell left from right or up from down. */
  valid: boolean;
  rmse: number;
}

export interface CalSample {
  h: number;
  v: number;
  yaw: number;
  pitch: number;
  blink: number;
  /** Target in NDC (-1..1, y up). */
  tx: number;
  ty: number;
}

/** Centre plus four corners, in NDC. */
export const TARGETS: Array<[number, number]> = [
  [0, 0],
  [-0.8, 0.75],
  [0.8, 0.75],
  [-0.8, -0.75],
  [0.8, -0.75],
];

function lsq3(X: number[][], y: number[], ridge = 1e-3): [number, number, number] {
  const A = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  const b = [0, 0, 0];
  X.forEach((row, n) => {
    for (let i = 0; i < 3; i++) {
      b[i] += row[i] * y[n];
      for (let j = 0; j < 3; j++) A[i][j] += row[i] * row[j];
    }
  });
  A[0][0] += ridge;
  A[1][1] += ridge;
  // Gaussian elimination with partial pivoting.
  const M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < 3; c++) {
    let p = c;
    for (let r = c + 1; r < 3; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-12) return [0, 0, 0];
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < 3; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];
      for (let k = c; k < 4; k++) M[r][k] -= f * M[c][k];
    }
  }
  return [M[0][3] / M[0][0], M[1][3] / M[1][1], M[2][3] / M[2][2]];
}

export function predict(m: GazeModel, h: number, v: number, yaw: number, pitch: number): [number, number] {
  return [
    clamp(m.ax[0] * h + m.ax[1] * yaw + m.ax[2], -1.2, 1.2),
    clamp(m.ay[0] * v + m.ay[1] * pitch + m.ay[2], -1.2, 1.2),
  ];
}

export function fitGaze(samples: CalSample[]): GazeModel {
  const fallback: GazeModel = { ax: [0, 0, 0], ay: [0, 0, 0], blinkThreshold: 0.5, valid: false, rmse: Infinity };
  if (samples.length < 20) return fallback;

  const ax = lsq3(samples.map((s) => [s.h, s.yaw, 1]), samples.map((s) => s.tx));
  const ay = lsq3(samples.map((s) => [s.v, s.pitch, 1]), samples.map((s) => s.ty));
  const model: GazeModel = { ax, ay, blinkThreshold: 0.5, valid: false, rmse: 0 };

  const preds = samples.map((s) => predict(model, s.h, s.v, s.yaw, s.pitch));
  const mean = (sel: (s: CalSample) => boolean, axis: 0 | 1) => {
    const vals = preds.filter((_, i) => sel(samples[i])).map((p) => p[axis]);
    return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
  };
  const sepX = mean((s) => s.tx > 0.3, 0) - mean((s) => s.tx < -0.3, 0);
  const sepY = mean((s) => s.ty > 0.3, 1) - mean((s) => s.ty < -0.3, 1);
  model.rmse = Math.sqrt(
    preds.reduce((acc, p, i) => acc + (p[0] - samples[i].tx) ** 2 + (p[1] - samples[i].ty) ** 2, 0) / preds.length,
  );
  model.valid = sepX > 0.7 && sepY > 0.5 && model.rmse < 0.7;

  // Eyes narrow when looking down; set the "closed" line above the most-closed open reading.
  const perTarget = TARGETS.map(([tx, ty]) => {
    const b = samples.filter((s) => s.tx === tx && s.ty === ty).map((s) => s.blink);
    return b.length ? b.reduce((a, c) => a + c, 0) / b.length : 0;
  });
  model.blinkThreshold = clamp(Math.max(...perTarget) + 0.25, 0.35, 0.8);
  return model;
}

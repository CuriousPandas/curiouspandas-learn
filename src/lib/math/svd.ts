// Eigenvectors, the singular value decomposition, power iteration and PageRank,
// at the size of a table a person can read. The SVD is one-sided Jacobi: slower
// than what a numerical library ships, but twenty lines, no special cases, and
// accurate to the last few bits on a small table. tests/math-c-svd.test.ts holds
// it to what an SVD must satisfy (it rebuilds the table, its directions are at
// right angles) and to matrices whose answers can be worked on paper.

import { column, dot, norm, scale, transpose, type Mat, type Vec } from './linalg.ts';

export type Svd = {
  /** One column per pattern: how strongly each row (person) goes with it. */
  u: Mat;
  /** The strength of each pattern, largest first. Never negative. */
  s: number[];
  /** One column per pattern: how strongly each column (film) goes with it. */
  v: Mat;
};

/**
 * A = U S V-transpose, with min(rows, columns) patterns.
 * Signs are fixed so that each pattern's largest column-side entry is positive:
 * (u, v) and (-u, -v) describe the same pattern, and without a rule the table a
 * learner sees could flip between page loads.
 */
export function svd(a: Mat): Svd {
  const m = a.length, n = a[0].length;
  if (m < n) { const t = svd(transpose(a)); return fixSigns({ u: t.v, s: t.s, v: t.u }); }
  // Rotate pairs of columns of W = A V until every pair is at right angles.
  const w = a.map((row) => [...row]);
  const v: Mat = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)));
  for (let sweep = 0; sweep < 60; sweep++) {
    let off = 0;
    for (let p = 0; p < n - 1; p++) for (let q = p + 1; q < n; q++) {
      let alpha = 0, beta = 0, gamma = 0;
      for (let i = 0; i < m; i++) { alpha += w[i][p] * w[i][p]; beta += w[i][q] * w[i][q]; gamma += w[i][p] * w[i][q]; }
      if (gamma === 0 || Math.abs(gamma) <= 1e-15 * Math.sqrt(alpha * beta)) continue;
      off = Math.max(off, Math.abs(gamma) / Math.sqrt(alpha * beta));
      const zeta = (beta - alpha) / (2 * gamma);
      const t = Math.sign(zeta || 1) / (Math.abs(zeta) + Math.sqrt(1 + zeta * zeta));
      const c = 1 / Math.sqrt(1 + t * t), s = c * t;
      for (let i = 0; i < m; i++) { const x = w[i][p], y = w[i][q]; w[i][p] = c * x - s * y; w[i][q] = s * x + c * y; }
      for (let i = 0; i < n; i++) { const x = v[i][p], y = v[i][q]; v[i][p] = c * x - s * y; v[i][q] = s * x + c * y; }
    }
    if (off < 1e-14) break;
  }
  const lengths = Array.from({ length: n }, (_, j) => norm(column(w, j)));
  const order = lengths.map((_, j) => j).sort((x, y) => lengths[y] - lengths[x]);
  const s = order.map((j) => lengths[j]);
  // A pattern of strength zero has no direction of its own; its column of U is left as zeros
  // and says so by being zero, instead of inventing one.
  const u = w.map((row) => order.map((j, k) => (s[k] > 1e-12 ? row[j] / s[k] : 0)));
  const vv = v.map((row) => order.map((j) => row[j]));
  return fixSigns({ u, s: s.map((x) => (x > 1e-12 ? x : 0)), v: vv });
}

function fixSigns(d: Svd): Svd {
  const u = d.u.map((r) => [...r]), v = d.v.map((r) => [...r]);
  for (let k = 0; k < d.s.length; k++) {
    const col = column(v, k);
    const big = col.reduce((best, x) => (Math.abs(x) > Math.abs(best) + 1e-12 ? x : best), 0);
    if (big < 0) { for (const row of u) row[k] = -row[k]; for (const row of v) row[k] = -row[k]; }
  }
  return { u, s: d.s, v };
}

/** The table rebuilt from only the `k` strongest patterns. */
export function rankK(d: Svd, k: number): Mat {
  const kk = Math.max(0, Math.min(k, d.s.length));
  return d.u.map((urow) => d.v.map((vrow) => { let x = 0; for (let j = 0; j < kk; j++) x += urow[j] * d.s[j] * vrow[j]; return x; }));
}

export const maxAbsDiff = (a: Mat, b: Mat) => Math.max(...a.flatMap((row, i) => row.map((x, j) => Math.abs(x - b[i][j]))));
/** Root of the sum of squared differences: the error the SVD is the best possible at, for each k. */
export const frobenius = (a: Mat, b?: Mat) => Math.sqrt(a.reduce((s, row, i) => s + row.reduce((t, x, j) => t + (x - (b ? b[i][j] : 0)) ** 2, 0), 0));

/** Share of the table's total squared size carried by the first k patterns, from 0 to 1. */
export function energy(d: Svd, k: number): number {
  const total = d.s.reduce((t, x) => t + x * x, 0);
  if (total === 0) return 1;
  return d.s.slice(0, k).reduce((t, x) => t + x * x, 0) / total;
}

/** How many numbers a rank-k copy stores: k rows-side lists, k column-side lists and k strengths. */
export const storedNumbers = (rows: number, cols: number, k: number) => k * (rows + cols + 1);

/** The fewest patterns whose rebuilt table is within `tol` of the original in every cell. */
export function smallestRankWithin(a: Mat, tol: number, d = svd(a)): number {
  for (let k = 0; k <= d.s.length; k++) if (maxAbsDiff(a, rankK(d, k)) <= tol) return k;
  // Unreachable for a real SVD: all the patterns rebuild the table. If it happens the
  // decomposition is broken, and a quiet "5" would hide that.
  throw new Error('the full decomposition does not rebuild the table');
}

// ---- eigenvectors by repeated multiplication ---------------------------------

export type PowerStep = { v: Vec; stretch: number };

/**
 * Multiply, rescale to length 1, repeat. `stretch` is how much longer the
 * matrix made the vector on that step, which settles on the largest eigenvalue
 * (in size) when there is a single largest one.
 */
export function powerIteration(a: Mat, start: Vec, steps: number): PowerStep[] {
  if (norm(start) === 0) throw new Error('start from a vector that is not all zeros');
  let v = scale(1 / norm(start), start);
  const out: PowerStep[] = [];
  for (let i = 0; i < steps; i++) {
    const av = a.map((row) => dot(row, v));
    const len = norm(av);
    if (len === 0) throw new Error('the matrix sent this vector to zero, so there is no direction left to follow');
    // Signed: a negative eigenvalue flips the vector each step.
    const stretch = dot(av, v);
    v = scale(1 / len, av);
    out.push({ v, stretch });
  }
  return out;
}

/** Eigenvalues of a 2 by 2 matrix from the quadratic, or null when they are not real (a rotation has none). */
export function eigenvalues2(m: Mat): [number, number] | null {
  const tr = m[0][0] + m[1][1], det = m[0][0] * m[1][1] - m[0][1] * m[1][0];
  const disc = tr * tr - 4 * det;
  if (disc < 0) return null;
  const r = Math.sqrt(disc);
  return [(tr + r) / 2, (tr - r) / 2];
}

// ---- PageRank -----------------------------------------------------------------

/**
 * links[i] lists the pages that page i links to. Returns each step's ranks,
 * which always add up to 1. A page with no links out shares its rank among all
 * pages, the usual repair: otherwise rank drains away through it.
 * This is the probability form, (1 - d) / N + d * (...). Brin and Page's 1998
 * paper prints (1 - d) + d * (...), whose ranks add up to N instead.
 */
export function pageRank(links: number[][], d = 0.85, steps = 50): number[][] {
  const n = links.length;
  for (const out of links) for (const j of out) if (!Number.isInteger(j) || j < 0 || j >= n) throw new Error(`a link points at page ${j}, and there are only ${n} pages`);
  let r: number[] = Array.from({ length: n }, () => 1 / n);
  const history = [r];
  for (let s = 0; s < steps; s++) {
    const next: number[] = Array.from({ length: n }, () => (1 - d) / n);
    for (let i = 0; i < n; i++) {
      if (links[i].length === 0) { for (let j = 0; j < n; j++) next[j] += (d * r[i]) / n; continue; }
      for (const j of links[i]) next[j] += (d * r[i]) / links[i].length;
    }
    r = next;
    history.push(r);
  }
  return history;
}

/** The matrix PageRank multiplies by: column i says where page i's rank goes. */
export function googleMatrix(links: number[][], d = 0.85): Mat {
  const n = links.length;
  return Array.from({ length: n }, (_, j) => Array.from({ length: n }, (_, i) => {
    const share = links[i].length === 0 ? 1 / n : links[i].filter((x) => x === j).length / links[i].length;
    return (1 - d) / n + d * share;
  }));
}

// ---- the lab's table ----------------------------------------------------------

export const PEOPLE = ['Ana', 'Ben', 'Chi', 'Dev', 'Eli', 'Fay'];
export const FILMS = ['Laser Fist', 'Car Chase 7', 'Tears in Rain', 'A Quiet Letter', 'Robot Wedding'];

/**
 * Invented ratings, 1 to 5, for six people and five films. Built from two tastes
 * (action and romance) plus small quirks, so two patterns nearly rebuild it and
 * one does not. No real person or dataset.
 */
export const RATINGS: Mat = [
  [5, 5, 1, 1, 3],
  [5, 4, 1, 2, 3],
  [1, 1, 5, 5, 3],
  [2, 1, 5, 4, 3],
  [4, 4, 4, 4, 5],
  [1, 2, 2, 1, 1],
];

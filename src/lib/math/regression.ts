// Correlation, least squares and cross-validation, each from its definition.
//
// Ground truth for tests: Anscombe's four datasets, whose summary numbers are published
// (R's documentation: every y has mean 7.5 and standard deviation 2.03); the fact that least
// squares leaves residuals that sum to zero and are uncorrelated with x; and a brute-force
// search that must not find a better line than the formula's.

import { Rng } from './prob.ts';

export type Points = { xs: number[]; ys: number[] };

const avg = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
function check(p: Points, min = 2) {
  if (p.xs.length !== p.ys.length) throw new Error('xs and ys must be the same length');
  if (p.xs.length < min) throw new Error(`needs at least ${min} points`);
}

/**
 * Pearson's correlation coefficient r: the average product of the two variables' distances
 * from their means, scaled so it always lands from -1 to 1. Undefined (an error here, not a
 * silent 0) when either variable never varies.
 */
export function pearson(p: Points): number {
  check(p);
  const mx = avg(p.xs), my = avg(p.ys);
  let sxy = 0, sxx = 0, syy = 0;
  p.xs.forEach((x, i) => { sxy += (x - mx) * (p.ys[i] - my); sxx += (x - mx) ** 2; syy += (p.ys[i] - my) ** 2; });
  if (sxx === 0 || syy === 0) throw new Error('correlation is undefined when one variable is constant');
  return sxy / Math.sqrt(sxx * syy);
}

export type Line = { slope: number; intercept: number };
/** The least-squares line: the slope and intercept that make the sum of squared vertical misses smallest. */
export function leastSquares(p: Points): Line {
  check(p);
  const mx = avg(p.xs), my = avg(p.ys);
  let sxy = 0, sxx = 0;
  p.xs.forEach((x, i) => { sxy += (x - mx) * (p.ys[i] - my); sxx += (x - mx) ** 2; });
  if (sxx === 0) throw new Error('no line can be fitted when every x is the same');
  const slope = sxy / sxx;
  return { slope, intercept: my - slope * mx };
}
/** Sum of squared errors of a line: the quantity least squares minimises. */
export const sse = (p: Points, l: Line) => p.xs.reduce((a, x, i) => a + (p.ys[i] - (l.intercept + l.slope * x)) ** 2, 0);
/** R squared: the share of y's variation around its mean that the line accounts for. For a straight line it equals r squared. */
export function rSquared(p: Points, l: Line): number {
  const my = avg(p.ys), tot = p.ys.reduce((a, y) => a + (y - my) ** 2, 0);
  return 1 - sse(p, l) / tot;
}

// ---- polynomials, for the overfitting half ------------------------------------------------------

/** Solve A x = b by Gaussian elimination with partial pivoting. Throws on a singular system. */
export function solve(A: number[][], b: number[]): number[] {
  const n = b.length, M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
    if (Math.abs(M[piv][c]) < 1e-12) throw new Error('the points do not pin down a curve of this degree');
    [M[c], M[piv]] = [M[piv], M[c]];
    for (let r = c + 1; r < n; r++) {
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  const x = Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = M[r][n];
    for (let k = r + 1; k < n; k++) s -= M[r][k] * x[k];
    x[r] = s / M[r][r];
  }
  return x;
}

export type Poly = { degree: number; predict: (x: number) => number };
/** The least-squares polynomial of a given degree. Degree 1 is the straight line above. */
export function polyFit(p: Points, degree: number): Poly {
  check(p, degree + 1);
  // Fitted in a rescaled x from -1 to 1. Raw powers like 14^7 next to 1 would lose most of
  // the precision a double has, and the high-degree curves here would be noise.
  const lo = Math.min(...p.xs), hi = Math.max(...p.xs), mid = (lo + hi) / 2, half = (hi - lo) / 2 || 1;
  const t = (x: number) => (x - mid) / half;
  const m = degree + 1;
  const A = Array.from({ length: m }, () => Array(m).fill(0)), b = Array(m).fill(0);
  p.xs.forEach((x, i) => {
    const pows = Array.from({ length: m }, (_, k) => t(x) ** k);
    for (let r = 0; r < m; r++) { b[r] += pows[r] * p.ys[i]; for (let c = 0; c < m; c++) A[r][c] += pows[r] * pows[c]; }
  });
  const coef = solve(A, b);
  return { degree, predict: (x) => coef.reduce((a, c, k) => a + c * t(x) ** k, 0) };
}
/** Mean squared error of a fitted curve on some points. */
export const mse = (p: Points, f: (x: number) => number) => p.xs.reduce((a, x, i) => a + (p.ys[i] - f(x)) ** 2, 0) / p.xs.length;

/**
 * k-fold cross-validation: split the points into k groups, fit on k - 1 of them, measure the
 * error on the group left out, and average over the k choices of group. Point i goes to
 * group i mod k, so the result has no randomness in it.
 */
export function crossValidate(p: Points, degree: number, k = 5): number {
  check(p, k);
  let total = 0;
  for (let fold = 0; fold < k; fold++) {
    const train: Points = { xs: [], ys: [] }, test: Points = { xs: [], ys: [] };
    p.xs.forEach((x, i) => { const to = i % k === fold ? test : train; to.xs.push(x); to.ys.push(p.ys[i]); });
    total += mse(test, polyFit(train, degree).predict) * test.xs.length;
  }
  return total / p.xs.length;
}

// ---- data ------------------------------------------------------------------------------------------

// Anscombe's quartet, copied from R's data file (see the lesson's sources).
const X123 = [10, 8, 13, 9, 11, 14, 6, 4, 12, 7, 5];
export const ANSCOMBE: Points[] = [
  { xs: X123, ys: [8.04, 6.95, 7.58, 8.81, 8.33, 9.96, 7.24, 4.26, 10.84, 4.82, 5.68] },
  { xs: X123, ys: [9.14, 8.14, 8.74, 8.77, 9.26, 8.1, 6.13, 3.1, 9.13, 7.26, 4.74] },
  { xs: X123, ys: [7.46, 6.77, 12.74, 7.11, 7.81, 8.84, 6.08, 5.39, 8.15, 6.42, 5.73] },
  { xs: [8, 8, 8, 8, 8, 8, 8, 19, 8, 8, 8], ys: [6.58, 5.76, 7.71, 8.84, 8.47, 7.04, 5.25, 12.5, 5.56, 7.91, 6.89] },
];

export const CURVE_TRUTH = (x: number) => 4 + 0.9 * x - 0.07 * x * x;
// Invented: 24 points from a gentle curve (CURVE_TRUTH, a degree-2 polynomial) plus normal
// noise with standard deviation 0.6, drawn once from a fixed seed. Because the truth is known
// here, tests can check that cross-validation prefers a low degree and that the highest
// degree wins only on the points it was fitted to.
export const CURVE: Points = (() => {
  const rng = new Rng(1973);
  const normal = () => Math.sqrt(-2 * Math.log(1 - rng.next())) * Math.cos(2 * Math.PI * rng.next());
  const xs = Array.from({ length: 24 }, (_, i) => Math.round((0.5 + i * 0.5) * 100) / 100);
  return { xs, ys: xs.map((x) => Math.round((CURVE_TRUTH(x) + 0.6 * normal()) * 100) / 100) };
})();

export const SETS = {
  a1: { label: 'Anscombe I', points: ANSCOMBE[0] },
  a2: { label: 'Anscombe II', points: ANSCOMBE[1] },
  a3: { label: 'Anscombe III', points: ANSCOMBE[2] },
  a4: { label: 'Anscombe IV', points: ANSCOMBE[3] },
  curve: { label: 'A noisy curve', points: CURVE },
} as const;
export type SetId = keyof typeof SETS;
export const DEGREES = [1, 2, 3, 5, 8];

export type DegreeRow = { degree: number; train: number; held: number };
/** For each degree on offer: error on the points it was fitted to, and 5-fold cross-validated error. */
export const degreeTable = (p: Points): DegreeRow[] => DEGREES.map((degree) => ({ degree, train: mse(p, polyFit(p, degree).predict), held: crossValidate(p, degree) }));
export const bestHeld = (rows: DegreeRow[]) => rows.reduce((a, b) => (b.held < a.held ? b : a)).degree;
export const bestTrain = (rows: DegreeRow[]) => rows.reduce((a, b) => (b.train < a.train ? b : a)).degree;

export type Facts = { r: number; line: Line; sse: number; r2: number };
export function facts(p: Points): Facts { const line = leastSquares(p); return { r: pearson(p), line, sse: sse(p, line), r2: rSquared(p, line) }; }

// ---- the lab -----------------------------------------------------------------------------------------

export const START: Line = { slope: 0, intercept: 7.5 };

/** The Regression Lab's state. The mission reads what was seen and what was chosen. */
export class RegressionLab {
  set: SetId = 'a1';
  mine: Line = { ...START };
  degree = 1;
  visited = new Set<SetId>(['a1']);
  /** The best (smallest) ratio of the learner's squared error to the least-squares minimum, per dataset. */
  closest = new Map<SetId, number>();
  /** Degrees looked at on the noisy curve. Empty until the learner gets there. */
  degreesSeen = new Set<number>();
  chosen: number | null = null;
  points(): Points { return SETS[this.set].points; }
  choose(id: SetId) { if (!(id in SETS)) throw new Error(`no dataset ${id}`); this.set = id; this.visited.add(id); }
  /** How many times the minimum possible squared error the learner's line has. 1 is perfect. */
  ratio(): number { const p = this.points(); return sse(p, this.mine) / sse(p, leastSquares(p)); }
  move(l: Line) {
    this.mine = { ...l };
    this.closest.set(this.set, Math.min(this.closest.get(this.set) ?? Infinity, this.ratio()));
  }
  setDegree(d: number) { if (!DEGREES.includes(d)) throw new Error(`degree ${d} is not on offer`); this.degree = d; if (this.set === 'curve') this.degreesSeen.add(d); }
  commit() { if (this.set !== 'curve') throw new Error('choose a degree on the noisy curve'); this.chosen = this.degree; }
}
export const sawCloseFit = (l: RegressionLab) => (l.closest.get('a1') ?? Infinity) <= 1.05;
export const sawQuartet = (l: RegressionLab) => (['a1', 'a2', 'a3', 'a4'] as const).every((s) => l.visited.has(s));
export const sawEveryDegree = (l: RegressionLab) => DEGREES.every((d) => l.degreesSeen.has(d));
export const choseHonestly = (l: RegressionLab) => l.chosen !== null && l.chosen === bestHeld(degreeTable(CURVE));

// Samples, confidence intervals and the A/B test.
//
// Two kinds of number live here and the lab must never blur them:
//   exact*      what a procedure does in the long run, summed over every possible sample
//               with its binomial probability. No random numbers involved.
//   simulate*   one seeded random run of the same procedure.
// Each simulate function has an exact twin, and tests/math-b-inference.test.ts holds the
// simulations to them. That is how a wrong p-value formula would be caught: the exact
// false-positive rate of a correct 5% test on identical pages has to come out near 5%.

import { Rng } from './prob.ts';
import { normalCdf, zQuantile } from './dist.ts';

export const Z95 = zQuantile(0.975);

// ---- one proportion ---------------------------------------------------------------------------

export type Interval = { lo: number; hi: number };

/**
 * The textbook ("Wald") interval for a proportion: p-hat ± z × sqrt(p-hat (1 - p-hat) / n).
 * Simple, and known to cover the truth less often than its label says when n is small or p
 * is near 0 or 1. `exactCoverage` measures by how much.
 */
export function waldInterval(k: number, n: number, z = Z95): Interval {
  const p = k / n, half = z * Math.sqrt((p * (1 - p)) / n);
  return { lo: p - half, hi: p + half };
}
/** Wilson's score interval: the usual better choice, especially for small n. */
export function wilsonInterval(k: number, n: number, z = Z95): Interval {
  const p = k / n, z2 = z * z, mid = (p + z2 / (2 * n)) / (1 + z2 / n);
  const half = (z / (1 + z2 / n)) * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n));
  return { lo: mid - half, hi: mid + half };
}

/** Binomial probabilities with the far tails (total mass under about 2 × eps) cut off. */
export function binomialWindow(n: number, p: number, eps = 1e-15): { lo: number; probs: Float64Array } {
  if (p <= 0) return { lo: 0, probs: Float64Array.of(1) };
  if (p >= 1) return { lo: n, probs: Float64Array.of(1) };
  // Start at the mode and walk outwards with the ratio of neighbouring terms, in logs at the
  // mode only, so nothing under- or overflows for large n.
  const mode = Math.min(n, Math.floor((n + 1) * p));
  let logMode = 0;
  for (let i = 1; i <= mode; i++) logMode += Math.log((n - mode + i) / i);
  logMode += mode * Math.log(p) + (n - mode) * Math.log(1 - p);
  const peak = Math.exp(logMode), r = p / (1 - p);
  const up: number[] = [], down: number[] = [];
  for (let k = mode + 1, v = peak; k <= n; k++) { v *= ((n - k + 1) / k) * r; if (v < eps) break; up.push(v); }
  for (let k = mode - 1, v = peak; k >= 0; k--) { v *= ((k + 1) / (n - k)) / r; if (v < eps) break; down.push(v); }
  return { lo: mode - down.length, probs: Float64Array.from([...down.reverse(), peak, ...up]) };
}

/** How often an interval procedure really contains the true p, over every possible sample. Exact. */
export function exactCoverage(n: number, p: number, interval: (k: number, n: number) => Interval = waldInterval): number {
  const w = binomialWindow(n, p);
  let cover = 0;
  w.probs.forEach((q, i) => { const c = interval(w.lo + i, n); if (c.lo <= p && p <= c.hi) cover += q; });
  return cover;
}

export type Strip = { n: number; p: number; seed: number; intervals: (Interval & { k: number; covers: boolean })[]; covered: number };
/** Draw `count` samples of n and build an interval from each. One random run. */
export function simulateIntervals(n: number, p: number, count: number, seed: number, interval: (k: number, n: number) => Interval = waldInterval): Strip {
  const rng = new Rng(seed);
  const intervals = Array.from({ length: count }, () => {
    let k = 0;
    for (let i = 0; i < n; i++) if (rng.next() < p) k++;
    const c = interval(k, n);
    return { ...c, k, covers: c.lo <= p && p <= c.hi };
  });
  return { n, p, seed, intervals, covered: intervals.filter((c) => c.covers).length };
}

// ---- two proportions: the A/B test ------------------------------------------------------------

export type AB = {
  rateA: number; rateB: number;
  /** rateB - rateA. */
  diff: number;
  z: number;
  /**
   * Two-sided p-value: the probability, if A and B truly convert at the same rate, of a
   * difference at least this far from 0 in either direction (by the normal approximation).
   */
  p: number;
  /** 95% interval for the true difference. */
  ci: Interval;
};

/** The two-proportion z-test, as most A/B dashboards run it. */
export function abTest(kA: number, nA: number, kB: number, nB: number): AB {
  const rateA = kA / nA, rateB = kB / nB, diff = rateB - rateA;
  // Under the null hypothesis there is one shared rate, so the test pools both arms to
  // estimate it. The interval does not assume the null, so it keeps the arms separate.
  const pooled = (kA + kB) / (nA + nB);
  const seNull = Math.sqrt(pooled * (1 - pooled) * (1 / nA + 1 / nB));
  // No conversions at all, or nothing but: the arms are identical and there is no evidence
  // of a difference. z would be 0/0; say p = 1 rather than NaN.
  const z = seNull === 0 ? 0 : diff / seNull;
  const p = seNull === 0 ? 1 : 2 * (1 - normalCdf(Math.abs(z)));
  const se = Math.sqrt((rateA * (1 - rateA)) / nA + (rateB * (1 - rateB)) / nB);
  return { rateA, rateB, diff, z, p, ci: { lo: diff - Z95 * se, hi: diff + Z95 * se } };
}

export const ALPHA = 0.05;

/**
 * The chance that a test of n visitors per arm ends "significant" (p < alpha), exactly.
 * With pA = pB that is the false-positive rate; with a real difference it is the power.
 */
export function exactSignificant(n: number, pA: number, pB: number, alpha = ALPHA): number {
  const a = binomialWindow(n, pA), b = binomialWindow(n, pB);
  let hit = 0;
  for (let i = 0; i < a.probs.length; i++) for (let j = 0; j < b.probs.length; j++) {
    if (abTest(a.lo + i, n, b.lo + j, n).p < alpha) hit += a.probs[i] * b.probs[j];
  }
  return hit;
}

/**
 * The same, for someone who looks `looks` times at equal steps and stops at the first
 * p < alpha. Exact, by carrying forward the probability of every (conversions in A,
 * conversions in B) pair that has not yet stopped.
 */
export function exactPeeking(n: number, looks: number, pA: number, pB: number, alpha = ALPHA): number {
  if (n % looks) throw new Error('visitors per arm must divide evenly into the looks');
  const step = n / looks, sa = binomialWindow(step, pA), sb = binomialWindow(step, pB);
  let loA = 0, loB = 0, rows = 1, cols = 1;
  let m = Float64Array.of(1);
  let stopped = 0;
  for (let look = 1; look <= looks; look++) {
    // Add one step's visitors to arm A (down the rows), then to arm B (along the columns).
    const r2 = rows + sa.probs.length - 1, c2 = cols + sb.probs.length - 1;
    const mid = new Float64Array(r2 * cols);
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
      const v = m[i * cols + j];
      if (v === 0) continue;
      for (let d = 0; d < sa.probs.length; d++) mid[(i + d) * cols + j] += v * sa.probs[d];
    }
    const next = new Float64Array(r2 * c2);
    for (let i = 0; i < r2; i++) for (let j = 0; j < cols; j++) {
      const v = mid[i * cols + j];
      if (v === 0) continue;
      for (let d = 0; d < sb.probs.length; d++) next[i * c2 + j + d] += v * sb.probs[d];
    }
    loA += sa.lo; loB += sb.lo;
    const seen = look * step;
    // Keep only counts a binomial of this size can plausibly reach; the rest is below 1e-15.
    const wa = binomialWindow(seen, pA), wb = binomialWindow(seen, pB);
    const i0 = Math.max(0, wa.lo - loA), i1 = Math.min(r2, wa.lo - loA + wa.probs.length);
    const j0 = Math.max(0, wb.lo - loB), j1 = Math.min(c2, wb.lo - loB + wb.probs.length);
    const kept = new Float64Array((i1 - i0) * (j1 - j0));
    for (let i = i0; i < i1; i++) for (let j = j0; j < j1; j++) {
      const v = next[i * c2 + j];
      if (v === 0) continue;
      if (abTest(loA + i, seen, loB + j, seen).p < alpha) stopped += v;
      else kept[(i - i0) * (j1 - j0) + (j - j0)] = v;
    }
    m = kept; rows = i1 - i0; cols = j1 - j0; loA += i0; loB += j0;
  }
  return stopped;
}

export type Experiment = AB & { kA: number; kB: number; n: number; seed: number };
/** One experiment: n visitors to each page. One random run. */
export function simulateExperiment(n: number, pA: number, pB: number, seed: number): Experiment {
  const rng = new Rng(seed);
  let kA = 0, kB = 0;
  for (let i = 0; i < n; i++) { if (rng.next() < pA) kA++; if (rng.next() < pB) kB++; }
  return { ...abTest(kA, n, kB, n), kA, kB, n, seed };
}

export type Batch = {
  n: number; pA: number; pB: number; peek: boolean; looks: number; runs: number; seed: number;
  /** Experiments that were declared significant. */
  significant: number;
  /** Of those, how many declared the page that is truly worse (or, with identical pages, either). */
  wrongWinner: number;
  /** The long-run share that would be declared significant. Exact. */
  exact: number;
};

export const LOOKS = 10;

/** Run `runs` whole experiments. With `peek`, each is checked at LOOKS equal steps and stops at the first p < 0.05. */
export function simulateBatch(n: number, pA: number, pB: number, peek: boolean, runs: number, seed: number): Batch {
  const rng = new Rng(seed), step = n / LOOKS;
  let significant = 0, wrongWinner = 0;
  for (let r = 0; r < runs; r++) {
    let kA = 0, kB = 0, hit: AB | null = null;
    for (let look = 1; look <= LOOKS && !hit; look++) {
      for (let i = 0; i < step; i++) { if (rng.next() < pA) kA++; if (rng.next() < pB) kB++; }
      if (peek || look === LOOKS) { const t = abTest(kA, look * step, kB, look * step); if (t.p < ALPHA) hit = t; }
    }
    if (hit) { significant++; if (pA === pB || (hit.diff > 0) !== (pB > pA)) wrongWinner++; }
  }
  const exact = peek ? exactPeeking(n, LOOKS, pA, pB) : exactSignificant(n, pA, pB);
  return { n, pA, pB, peek, looks: LOOKS, runs, seed, significant, wrongWinner, exact };
}

// ---- maximum likelihood ------------------------------------------------------------------------

/** log of the likelihood of p after seeing k successes in n tries (dropping the constant C(n,k)). */
export const logLikelihood = (p: number, k: number, n: number) =>
  (k === 0 ? 0 : k * Math.log(p)) + (n - k === 0 ? 0 : (n - k) * Math.log(1 - p));

// ---- the lab ------------------------------------------------------------------------------------

export const RATES_B = [0.1, 0.12, 0.15];
export const SIZES = [200, 1000, 5000];
export const RATE_A = 0.1;

/** What the A/B Lab has run. The mission reads this. */
export class ABLab {
  batches: Batch[] = [];
  strips: (Strip & { exact: number })[] = [];
  singles: Experiment[] = [];
  one(n: number, pB: number, seed: number): Experiment { const e = simulateExperiment(n, RATE_A, pB, seed); this.singles.push(e); return e; }
  batch(n: number, pB: number, peek: boolean, seed: number): Batch { const b = simulateBatch(n, RATE_A, pB, peek, 1000, seed); this.batches.push(b); return b; }
  strip(n: number, seed: number): Strip & { exact: number } {
    const s = { ...simulateIntervals(n, RATE_A, 100, seed), exact: exactCoverage(n, RATE_A) };
    this.strips.push(s);
    return s;
  }
}
export const sawAA = (l: ABLab) => l.batches.some((b) => b.pA === b.pB && !b.peek);
export const sawPeeking = (l: ABLab) => l.batches.some((b) => b.pA === b.pB && b.peek);
/** A real difference that the test, run honestly, misses more often than it finds. */
export const sawUnderpowered = (l: ABLab) => l.batches.some((b) => b.pB > b.pA && !b.peek && b.exact < 0.5);
export const sawPowered = (l: ABLab) => l.batches.some((b) => b.pB > b.pA && !b.peek && b.exact >= 0.8);
export const sawStrip = (l: ABLab) => l.strips.length > 0;

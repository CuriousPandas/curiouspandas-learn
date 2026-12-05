// Random variables: distributions you can write down exactly, and samples drawn from them
// with a seeded generator. The two are kept apart on purpose. `exact*` functions never
// touch the generator; `draw*` functions always do. The lab labels every number as one or
// the other, because "3.47" from one random run and "3.5" from the definition are different
// kinds of fact.

import { Rng } from './prob.ts';

// ---- discrete distributions ----------------------------------------------------------------

/** A discrete distribution: value i has probability p[i]. Values ascend. */
export type Pmf = { values: number[]; probs: number[] };

export const total = (d: Pmf) => d.probs.reduce((a, b) => a + b, 0);
/** E[X] = sum of value × probability. */
export const mean = (d: Pmf) => d.values.reduce((a, v, i) => a + v * d.probs[i], 0);
/** Var(X) = E[(X - mean)^2]. */
export function variance(d: Pmf): number { const m = mean(d); return d.values.reduce((a, v, i) => a + (v - m) ** 2 * d.probs[i], 0); }
export const sd = (d: Pmf) => Math.sqrt(variance(d));
/** P(X <= x): the cumulative distribution function. */
export const cdf = (d: Pmf, x: number) => d.values.reduce((a, v, i) => (v <= x ? a + d.probs[i] : a), 0);

export function die(sides = 6): Pmf { return { values: Array.from({ length: sides }, (_, i) => i + 1), probs: Array(sides).fill(1 / sides) }; }
export function bernoulli(p: number): Pmf { return { values: [0, 1], probs: [1 - p, p] }; }

export function choose(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  let r = 1;
  for (let i = 1; i <= Math.min(k, n - k); i++) r = (r * (n - Math.min(k, n - k) + i)) / i;
  return Math.round(r);
}
/** Number of successes in n independent tries, each succeeding with probability p. */
export function binomial(n: number, p: number): Pmf {
  // Built by convolving n Bernoulli tries rather than from C(n,k) p^k q^(n-k): no overflow
  // for large n, and the test compares it with the formula as an independent check.
  let probs = [1];
  for (let i = 0; i < n; i++) {
    const next = Array(probs.length + 1).fill(0);
    probs.forEach((q, k) => { next[k] += q * (1 - p); next[k + 1] += q * p; });
    probs = next;
  }
  return { values: probs.map((_, k) => k), probs };
}
/**
 * Tries up to and including the first success: P(X = k) = (1-p)^(k-1) p, for k = 1, 2, ...
 * The true distribution never ends. This one stops at `max` and puts the whole remaining
 * tail on `max`, so it still adds up to 1; `geometricMean` and `geometricVariance` give the
 * untruncated values.
 */
export function geometric(p: number, max: number): Pmf {
  const values = Array.from({ length: max }, (_, i) => i + 1);
  const probs = values.map((k) => (1 - p) ** (k - 1) * p);
  probs[max - 1] = (1 - p) ** (max - 1);
  return { values, probs };
}
export const geometricMean = (p: number) => 1 / p;
export const geometricVariance = (p: number) => (1 - p) / (p * p);

/** The distribution of X + Y for independent X and Y. */
export function convolve(a: Pmf, b: Pmf): Pmf {
  const m = new Map<number, number>();
  a.values.forEach((x, i) => b.values.forEach((y, j) => {
    // Rounded keys: 0.1 + 0.2 and 0.3 must land in the same bucket.
    const k = Math.round((x + y) * 1e9) / 1e9;
    m.set(k, (m.get(k) ?? 0) + a.probs[i] * b.probs[j]);
  }));
  const values = [...m.keys()].sort((x, y) => x - y);
  return { values, probs: values.map((v) => m.get(v)!) };
}
/** The exact distribution of the average of n independent draws. */
export function meanOf(d: Pmf, n: number): Pmf {
  let s = d;
  for (let i = 1; i < n; i++) s = convolve(s, d);
  return { values: s.values.map((v) => v / n), probs: s.probs };
}

// ---- the normal curve ----------------------------------------------------------------------

export const normalPdf = (x: number, mu = 0, sigma = 1) => Math.exp(-0.5 * ((x - mu) / sigma) ** 2) / (sigma * Math.sqrt(2 * Math.PI));

/** erf by its power series. Accurate to about 1e-13 for |x| up to 3, and clamped beyond 6. */
export function erf(x: number): number {
  if (x < 0) return -erf(-x);
  if (x > 6) return 1;
  if (x > 3) return 1 - erfcTail(x);
  let term = x, sum = x;
  for (let n = 1; n < 200; n++) {
    term *= -(x * x) / n;
    const add = term / (2 * n + 1);
    sum += add;
    if (Math.abs(add) < 1e-17) break;
  }
  return (2 / Math.sqrt(Math.PI)) * sum;
}
// For larger x the series above loses digits to cancellation, so the tail uses the
// continued fraction for erfc, evaluated from the bottom up.
function erfcTail(x: number): number {
  let f = 0;
  for (let k = 60; k >= 1; k--) f = (k / 2) / (x + f);
  return Math.exp(-x * x) / (Math.sqrt(Math.PI) * (x + f));
}
/** P(Z <= z) for a normal with the given mean and standard deviation. */
export const normalCdf = (z: number, mu = 0, sigma = 1) => 0.5 * (1 + erf((z - mu) / (sigma * Math.SQRT2)));
/** The z with P(Z <= z) = p, by bisection on normalCdf. zQuantile(0.975) is the famous 1.96. */
export function zQuantile(p: number): number {
  if (!(p > 0 && p < 1)) throw new Error('zQuantile needs 0 < p < 1');
  let lo = -10, hi = 10;
  for (let i = 0; i < 200; i++) { const mid = (lo + hi) / 2; if (normalCdf(mid) < p) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}

// ---- the lab's distributions ----------------------------------------------------------------

export type Kind = {
  id: string; label: string; blurb: string;
  /** Exact mean and variance, from the definition. */
  mean: number; variance: number;
  /** The exact pmf when the variable is discrete; undefined for a continuous one. */
  pmf?: Pmf;
  draw: (rng: Rng) => number;
};

function fromPmf(d: Pmf) {
  const cum: number[] = [];
  d.probs.reduce((a, p, i) => (cum[i] = a + p), 0);
  return (rng: Rng) => {
    const u = rng.next();
    // Linear scan: these tables are tiny. The last value catches u above a sum that
    // rounding left a hair under 1.
    for (let i = 0; i < cum.length; i++) if (u < cum[i]) return d.values[i];
    return d.values[d.values.length - 1];
  };
}

const D6 = die(6);
const TWO = convolve(D6, D6);
const COINS = binomial(10, 0.5);
// A scratch card: costs 1, and the values are what you are left with after paying. Invented
// numbers, chosen so that nearly every card loses and the rare big prize does not rescue the
// average: the expected value is -0.46 a card (tests compute it).
export const CARD: Pmf = { values: [-1, 1, 9, 99], probs: [0.9, 0.08, 0.018, 0.002] };

export const KINDS: Kind[] = [
  { id: 'die', label: 'One fair die', blurb: 'Each face 1 to 6, equally likely: a discrete uniform distribution.', mean: mean(D6), variance: variance(D6), pmf: D6, draw: fromPmf(D6) },
  { id: 'two', label: 'Sum of two dice', blurb: 'Two independent dice, added.', mean: mean(TWO), variance: variance(TWO), pmf: TWO, draw: fromPmf(TWO) },
  { id: 'coins', label: 'Heads in 10 flips', blurb: 'Binomial with n = 10 and p = 1/2.', mean: mean(COINS), variance: variance(COINS), pmf: COINS, draw: fromPmf(COINS) },
  {
    id: 'wait', label: 'Rolls until a 6', blurb: 'Geometric with p = 1/6: lopsided, with a long tail to the right.',
    mean: geometricMean(1 / 6), variance: geometricVariance(1 / 6), pmf: geometric(1 / 6, 60),
    // Drawn by really rolling until a six, not from the truncated table, so the lab's
    // samples come from the true distribution.
    draw: (rng) => { let k = 1; while (rng.die() !== 6) k++; return k; },
  },
  { id: 'card', label: 'A scratch card', blurb: 'Pay 1. Nine cards in ten win nothing; a few win a little; 2 in 1,000 win 100.', mean: mean(CARD), variance: variance(CARD), pmf: CARD, draw: fromPmf(CARD) },
  {
    id: 'exp', label: 'Waiting time', blurb: 'Exponential with rate 1: continuous, so any positive number can come up.',
    mean: 1, variance: 1,
    // Inverse transform: if U is uniform on (0,1), -ln(1-U) is exponential with rate 1.
    draw: (rng) => -Math.log(1 - rng.next()),
  },
];
export const kindById = (id: string): Kind => {
  const k = KINDS.find((x) => x.id === id);
  if (!k) throw new Error(`no distribution called ${id}`);
  return k;
};

export type Run = {
  kind: string; each: number; samples: number; seed: number;
  /** One number per sample: the average of `each` draws. */
  means: number[];
  /** The average of all the draws in the run. */
  grand: number;
  /** The standard deviation of `means` (dividing by samples - 1). */
  spread: number;
  /** Share of `means` within 1.96 standard errors of the true mean. */
  within: number;
  /** sigma / sqrt(each): the standard deviation the sample means have in theory. Exact. */
  standardError: number;
};

/** Draw `samples` samples of `each` values and average each one. One random run. */
export function run(kindId: string, each: number, samples: number, seed: number): Run {
  const k = kindById(kindId), rng = new Rng(seed);
  const means: number[] = [];
  for (let s = 0; s < samples; s++) {
    let sum = 0;
    for (let i = 0; i < each; i++) sum += k.draw(rng);
    means.push(sum / each);
  }
  const grand = means.reduce((a, b) => a + b, 0) / samples;
  const spread = samples > 1 ? Math.sqrt(means.reduce((a, m) => a + (m - grand) ** 2, 0) / (samples - 1)) : 0;
  const standardError = Math.sqrt(k.variance / each);
  const within = means.filter((m) => Math.abs(m - k.mean) <= 1.96 * standardError).length / samples;
  return { kind: kindId, each, samples, seed, means, grand, spread, within, standardError };
}

/** Counts of `xs` in `bins` equal-width bins from lo to hi. The top edge belongs to the last bin. */
export function histogram(xs: number[], lo: number, hi: number, bins: number): number[] {
  const out = Array(bins).fill(0);
  if (!(hi > lo)) { out[0] = xs.length; return out; }
  for (const x of xs) {
    if (x < lo || x > hi) continue;
    out[Math.min(bins - 1, Math.floor(((x - lo) / (hi - lo)) * bins))]++;
  }
  return out;
}

/** What the lab has drawn. The mission reads this. */
export class ShapeLab {
  runs: Run[] = [];
  draw(kindId: string, each: number, samples: number, seed: number): Run {
    const r = run(kindId, each, samples, seed);
    this.runs.push(r);
    return r;
  }
}
export const sawFewDice = (l: ShapeLab) => l.runs.some((r) => r.kind === 'die' && r.each === 1 && r.samples <= 100);
export const sawManyDice = (l: ShapeLab) => l.runs.some((r) => r.kind === 'die' && r.each === 1 && r.samples >= 10000);
export const sawLopsided = (l: ShapeLab) => l.runs.some((r) => r.kind === 'wait' && r.each === 1 && r.samples >= 1000);
export const sawBell = (l: ShapeLab) => l.runs.some((r) => r.kind === 'wait' && r.each >= 30 && r.samples >= 1000);
export const sawCard = (l: ShapeLab) => l.runs.some((r) => r.kind === 'card' && r.each === 1 && r.samples >= 10000);

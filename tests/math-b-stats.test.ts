// Descriptive statistics, intervals, tests and regression, held to ground truth.
//  - Summaries are compared with Python's statistics module on the lab's own data and on
//    random lists.
//  - "Exact" long-run rates (false positives, power, coverage, peeking) are compared with
//    brute-force sums over untrimmed binomials, and for peeking with an exhaustive walk over
//    every possible sequence of visitors in a small case.
//  - Each seeded simulation is then held to its exact twin on many seeds.
// Fails rather than skips without Python.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Rng } from '../src/lib/math/prob.ts';
import { binomial, normalCdf } from '../src/lib/math/dist.ts';
import {
  BERKELEY, LOAD_TIMES, SALARIES, frequencies, histogram, iqr, mean, median, modes, pstdev, pvariance, quantile, quartiles, rates, stdev, summary, variance,
} from '../src/lib/math/stats.ts';
import {
  ALPHA, LOOKS, RATES_B, RATE_A, SIZES, Z95, abTest, binomialWindow, exactCoverage, exactPeeking, exactSignificant, logLikelihood, simulateBatch, simulateExperiment, simulateIntervals, waldInterval, wilsonInterval,
} from '../src/lib/math/inference.ts';
import {
  ANSCOMBE, CURVE, CURVE_TRUTH, DEGREES, bestHeld, bestTrain, crossValidate, degreeTable, facts, leastSquares, mse, pearson, polyFit, rSquared, solve, sse, type Points,
} from '../src/lib/math/regression.ts';
import { python, pythonVersion, runPython } from './helpers/python.ts';

python();
const py = (src: string) => { const r = runPython(src); assert.equal(r.status, 0, r.stderr); return r.stdout.trim(); };
const close = (a: number, b: number, eps = 1e-9, msg = '') => assert.ok(Math.abs(a - b) <= eps, `${msg} ${a} vs ${b}`);

// ---- summaries ---------------------------------------------------------------------------

test('mean, median, quartiles, variance: the same as Python\'s statistics module, on the lab data and 40 random lists', () => {
  const rng = new Rng(11);
  const lists = [SALARIES, LOAD_TIMES, [1, 2], [5, 1, 3], [2, 2, 2, 9]];
  for (let i = 0; i < 40; i++) lists.push(Array.from({ length: 2 + rng.int(30) }, () => rng.int(1000) / 4));
  const want = JSON.parse(py(`import json, statistics as s
out = []
for xs in ${JSON.stringify(lists)}:
    out.append([s.fmean(xs), s.median(xs), s.quantiles(xs, n=4, method='inclusive'), s.quantiles(xs, n=4, method='exclusive'), s.pvariance(xs), s.variance(xs), s.pstdev(xs), s.stdev(xs), s.quantiles(xs, n=100, method='inclusive')[94]])
print(json.dumps(out))`));
  lists.forEach((xs, i) => {
    const w = want[i];
    close(mean(xs), w[0]); close(median(xs), w[1]);
    quartiles(xs, 'inclusive').forEach((q, k) => close(q, w[2][k], 1e-9, `inclusive q${k + 1} of list ${i}`));
    quartiles(xs, 'exclusive').forEach((q, k) => close(q, w[3][k], 1e-9, `exclusive q${k + 1} of list ${i}`));
    close(pvariance(xs), w[4], 1e-6); close(variance(xs), w[5], 1e-6); close(pstdev(xs), w[6], 1e-7); close(stdev(xs), w[7], 1e-7);
    close(quantile(xs, 0.95), w[8], 1e-9, 'p95');
  });
});

test('the salaries, as the lesson prints them', () => {
  const s = summary(SALARIES);
  assert.equal(s.n, 11);
  assert.equal(SALARIES.reduce((a, b) => a + b, 0), 360000);
  assert.equal(Math.round(s.mean), 32727);
  assert.equal(s.median, 31000);
  assert.deepEqual([s.q1, s.q3, s.iqr], [27500, 36500, 9000]);
  assert.equal(Math.round(s.sd), 6944);
  assert.equal(s.belowMean, 6);
  // Python's default (exclusive) quartiles differ: the lesson says so and gives these.
  assert.deepEqual(quartiles(SALARIES, 'exclusive'), [27000, 31000, 38000]);
  assert.equal(iqr(SALARIES, 'exclusive'), 11000);
  // n against n - 1.
  assert.equal(Math.round(pstdev(SALARIES)), 6621);
  // One millionaire.
  const rich = summary([...SALARIES, 1000000]);
  assert.equal(Math.round(rich.mean), 113333);
  assert.equal(rich.median, 32000);
  assert.equal(rich.belowMean, 11);
  assert.equal(Math.round(rich.sd), 279306);
  assert.equal(rich.iqr, 11250);
  // The median needs four of them to move by a tenth.
  const med = (k: number) => median([...SALARIES, ...Array(k).fill(1000000)]);
  assert.deepEqual([1, 2, 3, 4].map(med), [32000, 33000, 34000, 35000]);
  assert.ok((med(3) - 31000) / 31000 < 0.1 && (med(4) - 31000) / 31000 > 0.1);
});

test('the load times: fixed by their seed, right-skewed, and one hung request splits sd from IQR', () => {
  assert.equal(LOAD_TIMES.length, 200);
  const s = summary(LOAD_TIMES);
  assert.deepEqual([s.min, s.max, s.median, s.q1, s.q3, s.iqr], [121, 1865, 241, 168, 364.75, 196.75]);
  assert.equal(s.mean, 307.36);
  assert.equal(s.sd.toFixed(1), '216.6');
  assert.equal(s.belowMean, 135);
  assert.equal(quantile(LOAD_TIMES, 0.95).toFixed(0), '665');
  assert.equal(quantile(LOAD_TIMES, 0.99).toFixed(0), '1084');
  const hung = summary([...LOAD_TIMES, 60000]);
  assert.ok(hung.sd > 2 * s.sd);
  assert.ok(Math.abs(hung.iqr - s.iqr) / s.iqr < 0.1);
  assert.equal(hung.sd.toFixed(0), '4216');
  assert.equal(hung.iqr, 202);
  assert.equal(hung.mean.toFixed(0), '604');
  assert.equal(hung.median, 242);
});

test('modes, frequency tables and histograms count every value once', () => {
  assert.deepEqual(modes([3, 1, 3, 2, 1]), [1, 3]);
  assert.deepEqual(frequencies([3, 1, 3, 2, 1]), [[1, 2], [2, 1], [3, 2]]);
  const h = histogram(LOAD_TIMES, 10);
  assert.equal(h.reduce((a, b) => a + b.count, 0), 200);
  assert.equal(h[0].from, 121); assert.equal(h[9].to, 1865);
  // With one huge value nearly everything lands in the first bar: the picture the lesson describes.
  const squashed = histogram([...LOAD_TIMES, 60000], 10);
  assert.deepEqual(squashed.map((b) => b.count), [200, 0, 0, 0, 0, 0, 0, 0, 0, 1]);
  assert.deepEqual(histogram([5, 5, 5], 4).map((b) => b.count), [3, 0, 0, 0]);
  assert.throws(() => mean([]), /at least 1/);
  assert.throws(() => variance([1]), /at least 2/);
});

test('Berkeley 1973: R\'s totals, the aggregate gap, and the department rows that reverse it', () => {
  const all = rates(BERKELEY);
  assert.deepEqual([all.menApplied, all.menAdmitted, all.womenApplied, all.womenAdmitted], [2691, 1198, 1835, 557]);
  assert.equal(all.menApplied + all.womenApplied, 4526);
  assert.equal((all.menRate * 100).toFixed(1), '44.5');
  assert.equal((all.womenRate * 100).toFixed(1), '30.4');
  const per = BERKELEY.map((r) => ({ dept: r.dept, ...rates([r]) }));
  assert.deepEqual(per.map((r) => [r.dept, Math.round(r.menRate * 100), Math.round(r.womenRate * 100)]), [['A', 62, 82], ['B', 63, 68], ['C', 37, 34], ['D', 33, 35], ['E', 28, 24], ['F', 6, 7]]);
  assert.deepEqual(per.filter((r) => r.womenRate > r.menRate).map((r) => r.dept), ['A', 'B', 'D', 'F']);
  // Where each sex applied: the two easy departments took over half the men and under a tenth of the women.
  const easy = rates(BERKELEY.slice(0, 2));
  assert.equal((easy.menApplied / all.menApplied * 100).toFixed(0), '51');
  assert.equal((easy.womenApplied / all.womenApplied * 100).toFixed(0), '7');
  assert.deepEqual([easy.menApplied, easy.womenApplied], [1385, 133]);
  // A weighted average of the six rates, weighted by where that sex applied, is the aggregate rate.
  close(per.reduce((a, r) => a + r.womenRate * r.womenApplied, 0) / all.womenApplied, all.womenRate, 1e-12);
});

// ---- one proportion ----------------------------------------------------------------------

test('the trimmed binomial agrees with the full one, and loses under 1e-11 of the mass', () => {
  for (const [n, p] of [[10, 0.5], [200, 0.1], [1000, 0.12], [50, 0], [50, 1], [5000, 0.1]] as const) {
    const w = binomialWindow(n, p), full = binomial(n, p);
    let sum = 0;
    w.probs.forEach((q, i) => { sum += q; close(q, full.probs[w.lo + i], 1e-12, `n=${n} p=${p} k=${w.lo + i}`); });
    close(sum, 1, 1e-11);
  }
});

test('Wald and Wilson intervals by their formulas, and what they do at the edges', () => {
  close(Z95, 1.959963984540054, 1e-9);
  const w = waldInterval(20, 200);
  close(w.lo, 0.1 - Z95 * Math.sqrt(0.1 * 0.9 / 200)); close(w.hi, 0.1 + Z95 * Math.sqrt(0.1 * 0.9 / 200));
  assert.equal(`${(w.lo * 100).toFixed(1)} to ${(w.hi * 100).toFixed(1)}`, '5.8 to 14.2');
  // Zero conversions: Wald collapses to the single point 0, which is the failure Wilson avoids.
  assert.deepEqual(waldInterval(0, 50), { lo: 0, hi: 0 });
  const wil = wilsonInterval(0, 50);
  close(wil.lo, 0, 1e-12); assert.ok(wil.hi > 0.05 && wil.hi < 0.08);
  // Wilson is the set of p whose z-score for the observed k is at most 1.96: check the ends satisfy that equation.
  for (const [k, n] of [[20, 200], [3, 40], [97, 100]] as const) {
    const c = wilsonInterval(k, n);
    for (const p of [c.lo, c.hi]) close(Math.abs(k / n - p) / Math.sqrt(p * (1 - p) / n), Z95, 1e-9);
  }
});

test('coverage: exact values by an untrimmed sum, Wald under 95% at small n, and simulations agree on 30 seeds', () => {
  const brute = (n: number, p: number, f: typeof waldInterval) => binomial(n, p).probs.reduce((a, q, k) => { const c = f(k, n); return c.lo <= p && p <= c.hi ? a + q : a; }, 0);
  for (const n of SIZES) {
    close(exactCoverage(n, RATE_A), brute(n, RATE_A, waldInterval), 1e-12);
    close(exactCoverage(n, RATE_A, wilsonInterval), brute(n, RATE_A, wilsonInterval), 1e-12);
  }
  // The numbers the lesson prints.
  assert.deepEqual(SIZES.map((n) => (exactCoverage(n, RATE_A) * 100).toFixed(1)), ['92.7', '95.3', '95.2']);
  assert.equal((exactCoverage(200, RATE_A, wilsonInterval) * 100).toFixed(1), '95.6');
  assert.equal((exactCoverage(20, RATE_A) * 100).toFixed(1), '87.6');
  for (let seed = 1; seed <= 30; seed++) {
    const s = simulateIntervals(200, RATE_A, 1000, seed), p = exactCoverage(200, RATE_A);
    assert.ok(Math.abs(s.covered - 1000 * p) < 4.5 * Math.sqrt(1000 * p * (1 - p)), `seed ${seed}: ${s.covered}`);
    assert.equal(s.intervals.filter((c) => c.covers).length, s.covered);
    assert.deepEqual(simulateIntervals(200, RATE_A, 1000, seed).covered, s.covered);
  }
  // The lab draws 100 at a time.
  const strip = simulateIntervals(1000, RATE_A, 100, 1);
  assert.equal(strip.intervals.length, 100);
  assert.ok(strip.covered >= 85 && strip.covered <= 100);
});

// ---- two proportions ---------------------------------------------------------------------

test('the z-test: the same z and p as Python computes from the textbook formula', () => {
  const cases = [[100, 1000, 120, 1000], [20, 200, 20, 200], [18, 200, 31, 200], [500, 5000, 600, 5000], [0, 200, 5, 200], [7, 50, 3, 80]];
  const want = JSON.parse(py(`import json, math
from statistics import NormalDist
out = []
for ka, na, kb, nb in ${JSON.stringify(cases)}:
    pa, pb = ka / na, kb / nb
    pool = (ka + kb) / (na + nb)
    z = (pb - pa) / math.sqrt(pool * (1 - pool) * (1 / na + 1 / nb))
    se = math.sqrt(pa * (1 - pa) / na + pb * (1 - pb) / nb)
    out.append([z, 2 * (1 - NormalDist().cdf(abs(z))), pb - pa - NormalDist().inv_cdf(0.975) * se, pb - pa + NormalDist().inv_cdf(0.975) * se])
print(json.dumps(out))`));
  cases.forEach(([ka, na, kb, nb], i) => {
    const t = abTest(ka, na, kb, nb);
    close(t.z, want[i][0], 1e-10); close(t.p, want[i][1], 1e-10); close(t.ci.lo, want[i][2], 1e-9); close(t.ci.hi, want[i][3], 1e-9);
  });
  // The worked example in the lesson: 100 of 1,000 against 120 of 1,000.
  const t = abTest(100, 1000, 120, 1000);
  assert.equal(t.z.toFixed(2), '1.43');
  assert.equal(t.p.toFixed(3), '0.153');
  assert.equal(`${(t.ci.lo * 100).toFixed(1)} to ${(t.ci.hi * 100).toFixed(1)}`, '-0.7 to 4.7');
  // Degenerate arms give "no evidence", not NaN.
  assert.deepEqual([abTest(0, 10, 0, 10).p, abTest(10, 10, 10, 10).p, abTest(0, 10, 0, 10).z], [1, 1, 0]);
  // p under 0.05 exactly when the z-score is beyond 1.96.
  assert.ok(abTest(100, 1000, 128, 1000).p < ALPHA && abTest(100, 1000, 127, 1000).p > ALPHA);
});

test('false-positive rate and power, exactly: agrees with a brute-force sum over every pair of counts', () => {
  const brute = (n: number, pA: number, pB: number) => {
    const a = binomial(n, pA).probs, b = binomial(n, pB).probs;
    let hit = 0;
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) if (abTest(i, n, j, n).p < ALPHA) hit += a[i] * b[j];
    return hit;
  };
  for (const [n, pB] of [[200, 0.1], [200, 0.15], [300, 0.12], [40, 0.1]] as const) close(exactSignificant(n, RATE_A, pB), brute(n, RATE_A, pB), 1e-11, `n=${n} pB=${pB}`);
  // What the lab's menus give, as the lesson and the mission use them.
  const grid = SIZES.map((n) => RATES_B.map((pB) => (exactSignificant(n, RATE_A, pB) * 100).toFixed(1)));
  assert.deepEqual(grid, [['4.8', '9.5', '32.6'], ['5.0', '29.8', '92.5'], ['5.0', '89.2', '100.0']]);
});

test('peeking, exactly: every sequence of visitors in a small case, one look equals no peeking, and the lab\'s sizes', () => {
  // 2 looks of 3 visitors per arm, with a loose threshold so that stopping really happens.
  // Walk all 2^12 visitor sequences; weight each by its probability.
  const pA = 0.3, pB = 0.5, alpha = 0.3;
  let stopped = 0;
  for (let bits = 0; bits < 4096; bits++) {
    const a = [0, 1, 2, 3, 4, 5].map((i) => (bits >> i) & 1), b = [6, 7, 8, 9, 10, 11].map((i) => (bits >> i) & 1);
    const w = a.reduce((x, v) => x * (v ? pA : 1 - pA), 1) * b.reduce((x, v) => x * (v ? pB : 1 - pB), 1);
    const sum = (v: number[], k: number) => v.slice(0, k).reduce((x, y) => x + y, 0);
    if (abTest(sum(a, 3), 3, sum(b, 3), 3).p < alpha || abTest(sum(a, 6), 6, sum(b, 6), 6).p < alpha) stopped += w;
  }
  close(exactPeeking(6, 2, pA, pB, alpha), stopped, 1e-12);
  assert.ok(stopped > exactSignificant(6, pA, pB, alpha), 'peeking can only add stops');
  for (const [n, pB2] of [[200, 0.1], [200, 0.15], [1000, 0.12]] as const) close(exactPeeking(n, 1, RATE_A, pB2), exactSignificant(n, RATE_A, pB2), 1e-11);
  const grid = SIZES.map((n) => RATES_B.map((pB2) => (exactPeeking(n, LOOKS, RATE_A, pB2) * 100).toFixed(1)));
  assert.deepEqual(grid, [['19.3', '25.1', '48.6'], ['19.4', '45.8', '95.3'], ['19.3', '93.2', '100.0']]);
  assert.throws(() => exactPeeking(205, 10, 0.1, 0.1), /divide evenly/);
});

test('simulated batches of experiments match their exact rates: 12 seeds for each of four settings', () => {
  for (const [n, pB, peek] of [[200, 0.1, false], [200, 0.1, true], [1000, 0.12, false], [200, 0.15, true]] as const) {
    for (let seed = 1; seed <= 12; seed++) {
      const b = simulateBatch(n, RATE_A, pB, peek, 1000, seed);
      assert.equal(b.exact, peek ? exactPeeking(n, LOOKS, RATE_A, pB) : exactSignificant(n, RATE_A, pB));
      assert.ok(Math.abs(b.significant - 1000 * b.exact) < 4.5 * Math.sqrt(1000 * b.exact * (1 - b.exact)), `n=${n} pB=${pB} peek=${peek} seed ${seed}: ${b.significant} vs ${1000 * b.exact}`);
      assert.ok(b.wrongWinner <= b.significant);
      if (pB === RATE_A) assert.equal(b.wrongWinner, b.significant, 'with identical pages every declared winner is wrong');
    }
  }
  assert.deepEqual(simulateBatch(200, 0.1, 0.1, true, 1000, 5).significant, simulateBatch(200, 0.1, 0.1, true, 1000, 5).significant);
  // One experiment is the same arithmetic.
  const e = simulateExperiment(1000, 0.1, 0.12, 3);
  assert.deepEqual({ z: e.z, p: e.p }, { z: abTest(e.kA, 1000, e.kB, 1000).z, p: abTest(e.kA, 1000, e.kB, 1000).p });
  // What the lesson's "seed 1" sentences quote from the lab.
  assert.deepEqual([simulateBatch(1000, 0.1, 0.1, false, 1000, 1).significant, simulateBatch(1000, 0.1, 0.1, true, 1000, 1).significant], [53, 231]);
});

test('maximum likelihood: the likelihood of k successes in n peaks at k / n', () => {
  for (const [k, n] of [[7, 20], [100, 1000], [0, 10], [10, 10]] as const) {
    let best = 0, at = -1;
    for (let i = 0; i <= 1000; i++) { const p = i / 1000, l = (p === 0 && k > 0) || (p === 1 && k < n) ? -Infinity : logLikelihood(Math.min(1 - 1e-12, Math.max(1e-12, p)), k, n); if (at < 0 || l > best) { best = l; at = p; } }
    close(at, k / n, 1e-9, `k=${k} n=${n}`);
  }
});

// ---- regression --------------------------------------------------------------------------

test('Anscombe\'s quartet: R\'s published summary, the same line four times, and Python agrees', () => {
  const [, minor] = pythonVersion();
  for (const [i, p] of ANSCOMBE.entries()) {
    const f = facts(p);
    assert.equal(p.xs.length, 11);
    close(mean(p.xs), 9, 1e-12);
    assert.equal(mean(p.ys).toFixed(1), '7.5', 'R docs: mean 7.5');
    assert.equal(stdev(p.ys).toFixed(2), '2.03', 'R docs: standard deviation 2.03');
    assert.equal(f.r.toFixed(2), '0.82');
    assert.equal(f.line.slope.toFixed(2), '0.50');
    assert.equal(f.line.intercept.toFixed(2), '3.00');
    assert.equal(f.r2.toFixed(2), '0.67');
    close(f.r2, f.r ** 2, 1e-12, 'for a straight line R squared is r squared');
    if (minor >= 10) {
      const w = JSON.parse(py(`import json, statistics as s\nxs, ys = ${JSON.stringify(p.xs)}, ${JSON.stringify(p.ys)}\nl = s.linear_regression(xs, ys)\nprint(json.dumps([s.correlation(xs, ys), l.slope, l.intercept]))`));
      close(f.r, w[0], 1e-12, `set ${i + 1}`); close(f.line.slope, w[1], 1e-12); close(f.line.intercept, w[2], 1e-12);
    }
  }
});

test('least squares really is least: residuals sum to zero, are uncorrelated with x, and no nearby line does better', () => {
  for (const p of [...ANSCOMBE, CURVE]) {
    const l = leastSquares(p), res = p.ys.map((y, i) => y - (l.intercept + l.slope * p.xs[i]));
    close(res.reduce((a, b) => a + b, 0), 0, 1e-9);
    close(res.reduce((a, r, i) => a + r * p.xs[i], 0), 0, 1e-8);
    const best = sse(p, l);
    for (let ds = -0.2; ds <= 0.2; ds += 0.02) for (let di = -2; di <= 2; di += 0.1) assert.ok(sse(p, { slope: l.slope + ds, intercept: l.intercept + di }) >= best - 1e-9);
    close(rSquared(p, l), pearson(p) ** 2, 1e-12);
  }
  assert.throws(() => leastSquares({ xs: [2, 2, 2], ys: [1, 2, 3] }), /every x is the same/);
  assert.throws(() => pearson({ xs: [1, 2, 3], ys: [4, 4, 4] }), /undefined/);
  close(pearson({ xs: [1, 2, 3], ys: [2, 4, 6] }), 1, 1e-12); close(pearson({ xs: [1, 2, 3], ys: [6, 4, 2] }), -1, 1e-12);
  // A perfect relationship with zero correlation: y = x squared on a symmetric range.
  close(pearson({ xs: [-2, -1, 0, 1, 2], ys: [4, 1, 0, 1, 4] }), 0, 1e-12);
});

test('polynomial fits: degree 1 is the line, enough degrees pass through every point, the normal equations hold', () => {
  assert.deepEqual(solve([[2, 1], [1, 3]], [3, 5]).map((x) => +x.toFixed(12)), [0.8, 1.4]);
  assert.throws(() => solve([[1, 2], [2, 4]], [1, 2]), /do not pin down/);
  const p = ANSCOMBE[0], l = leastSquares(p), f1 = polyFit(p, 1);
  for (const x of [4, 9, 14]) close(f1.predict(x), l.intercept + l.slope * x, 1e-9);
  // Six points, degree 5: an exact interpolation.
  const six: Points = { xs: [0, 1, 2, 3, 4, 5], ys: [3, -1, 4, 1, -5, 9] }, f5 = polyFit(six, 5);
  six.xs.forEach((x, i) => close(f5.predict(x), six.ys[i], 1e-8));
  // Residuals of a least-squares fit are orthogonal to every power of x used.
  for (const d of DEGREES) {
    const f = polyFit(CURVE, d), res = CURVE.ys.map((y, i) => y - f.predict(CURVE.xs[i]));
    for (let k = 0; k <= Math.min(d, 3); k++) close(res.reduce((a, r, i) => a + r * (CURVE.xs[i] / 12) ** k, 0), 0, 1e-6, `degree ${d}, power ${k}`);
  }
  // A known quadratic with no noise is recovered.
  const quad: Points = { xs: CURVE.xs, ys: CURVE.xs.map(CURVE_TRUTH) }, f2 = polyFit(quad, 2);
  for (const x of [0, 3.3, 12, 15]) close(f2.predict(x), CURVE_TRUTH(x), 1e-8);
});

test('cross-validation by its definition: leave-one-out of a constant model has a closed form', () => {
  // Fitting degree 0 predicts the mean of the training points. Leaving out y_i, the error is
  // (y_i - mean of the others) = n/(n-1) × (y_i - mean of all), so the average squared error is
  // (n/(n-1))^2 × population variance.
  const p = ANSCOMBE[0], n = p.xs.length;
  close(crossValidate(p, 0, n), (n / (n - 1)) ** 2 * pvariance(p.ys), 1e-9);
  // 5 folds by hand for the straight line.
  let total = 0;
  for (let fold = 0; fold < 5; fold++) {
    const tr: Points = { xs: [], ys: [] }, te: Points = { xs: [], ys: [] };
    CURVE.xs.forEach((x, i) => { const to = i % 5 === fold ? te : tr; to.xs.push(x); to.ys.push(CURVE.ys[i]); });
    const l = leastSquares(tr);
    total += te.xs.reduce((a, x, i) => a + (te.ys[i] - (l.intercept + l.slope * x)) ** 2, 0);
  }
  close(crossValidate(CURVE, 1), total / CURVE.xs.length, 1e-9);
});

test('the noisy curve: training error always falls, held-back error picks the true degree, and r is near zero', () => {
  assert.equal(CURVE.xs.length, 24);
  const rows = degreeTable(CURVE);
  assert.deepEqual(rows.map((r) => r.degree), [1, 2, 3, 5, 8]);
  for (let i = 1; i < rows.length; i++) assert.ok(rows[i].train <= rows[i - 1].train + 1e-12, 'a more flexible curve never fits its own points worse');
  assert.equal(bestTrain(rows), 8);
  assert.equal(bestHeld(rows), 2, 'the data were made from a degree-2 curve');
  assert.deepEqual(rows.map((r) => [r.train.toFixed(2), r.held.toFixed(2)]), [['1.05', '1.12'], ['0.32', '0.38'], ['0.32', '0.43'], ['0.31', '0.63'], ['0.28', '1.03']]);
  assert.equal(pearson(CURVE).toFixed(2), '0.04');
  // Degree 8 really is further from the truth between and beyond the points than degree 2 is.
  const far = (d: number) => { const f = polyFit(CURVE, d); let s = 0; for (let x = 0; x <= 13; x += 0.25) s += (f.predict(x) - CURVE_TRUTH(x)) ** 2; return s; };
  assert.ok(far(8) > 10 * far(2), `${far(8)} vs ${far(2)}`);
  close(mse(CURVE, polyFit(CURVE, 2).predict), rows[1].train, 1e-12);
  close(normalCdf(0), 0.5, 1e-15);
});

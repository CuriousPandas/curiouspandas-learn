// Probability, Bayes and random variables, held to ground truth. Finite sample spaces have
// exact answers, so the exact functions are checked by exhaustive counting and against real
// Python's fractions and statistics modules, which share no code with src/lib/math. The
// seeded simulations are then held to those exact values: a simulated count has to land
// within a stated number of standard deviations of what the exact answer predicts, on
// every one of many seeds. Fails rather than skips without Python.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  EVENTS, ONE, Rng, TWO_DICE, add, allDifferent, atLeastOne, birthdayThreshold, compare, div, eq, frac, mul, num, percent, rollMany, sharedSlot, show, sub, verdict,
} from '../src/lib/math/prob.ts';
import { PREVALENCES, SENSITIVITIES, SPECIFICITIES, afterPositives, likelihoodRatio, simulate, table, type Test } from '../src/lib/math/bayes.ts';
import {
  CARD, KINDS, bernoulli, binomial, cdf, choose, convolve, die, erf, geometric, geometricMean, geometricVariance, histogram, kindById, mean, meanOf, normalCdf, normalPdf, run, sd, total, variance, zQuantile,
} from '../src/lib/math/dist.ts';
import { python, runPython } from './helpers/python.ts';

python();
const py = (src: string) => { const r = runPython(src); assert.equal(r.status, 0, r.stderr); return r.stdout.trim(); };
const close = (a: number, b: number, eps = 1e-12, msg = '') => assert.ok(Math.abs(a - b) <= eps, `${msg} ${a} vs ${b}`);

// ---- fractions ---------------------------------------------------------------------------

test('fractions reduce, compare and print exactly', () => {
  assert.equal(show(frac(6, 36)), '1/6');
  assert.equal(show(frac(3, -6)), '-1/2');
  assert.equal(show(frac(36, 36)), '1');
  assert.ok(eq(add(frac(1, 6), frac(1, 3)), frac(1, 2)));
  assert.ok(eq(div(frac(1, 36), frac(1, 6)), frac(1, 6)));
  assert.throws(() => frac(1, 0), /denominator 0/);
  // 0.1 + 0.2 is not 0.3 in floats, and is here.
  assert.ok(eq(add(frac(1, 10), frac(2, 10)), frac(3, 10)));
});

test('percent rounds half up from the exact fraction, with no float in between', () => {
  assert.equal(percent(frac(1, 6), 1), '16.7%');
  assert.equal(percent(frac(11, 122), 2), '9.02%');
  assert.equal(percent(frac(1, 8), 1), '12.5%');
  assert.equal(percent(frac(1, 16), 1), '6.3%', '6.25 rounds up');
  assert.equal(percent(frac(0), 1), '0.0%');
  assert.equal(percent(frac(1), 0), '100%');
  assert.equal(percent(frac(1, 3), 0), '33%');
});

// ---- the generator -----------------------------------------------------------------------

test('the generator is deterministic per seed and differs across seeds', () => {
  const a = new Rng(7), b = new Rng(7), c = new Rng(8);
  const xs = Array.from({ length: 50 }, () => a.next());
  assert.deepEqual(xs, Array.from({ length: 50 }, () => b.next()));
  assert.notDeepEqual(xs, Array.from({ length: 50 }, () => c.next()));
  assert.ok(xs.every((x) => x >= 0 && x < 1));
});

test('the generator is uniform enough: chi-squared on die faces and on pairs of faces, over 20 seeds', () => {
  // With 5 degrees of freedom chi-squared exceeds 20.5 about once in 1,000 runs; with 35 it
  // exceeds 66.6 about once in 1,000. A generator with a bias a learner could see fails
  // these by orders of magnitude.
  for (let seed = 1; seed <= 20; seed++) {
    const rng = new Rng(seed), face = Array(6).fill(0), pair = Array(36).fill(0);
    const N = 36000;
    for (let i = 0; i < N; i++) { const a = rng.die(), b = rng.die(); face[a - 1]++; pair[(a - 1) * 6 + (b - 1)]++; }
    const chi = (obs: number[], exp: number) => obs.reduce((s, o) => s + (o - exp) ** 2 / exp, 0);
    assert.ok(chi(face, N / 6) < 20.5, `faces, seed ${seed}: ${chi(face, N / 6)}`);
    assert.ok(chi(pair, N / 36) < 66.6, `pairs, seed ${seed}: ${chi(pair, N / 36)}`);
  }
});

// ---- two dice ----------------------------------------------------------------------------

test('the sample space is the 36 ordered pairs, each once', () => {
  assert.equal(TWO_DICE.length, 36);
  assert.equal(new Set(TWO_DICE.map(([a, b]) => `${a},${b}`)).size, 36);
  assert.ok(TWO_DICE.every(([a, b]) => a >= 1 && a <= 6 && b >= 1 && b <= 6));
});

test('every pair of events: counts match an independent enumeration in Python, and the rules hold', () => {
  const want = JSON.parse(py(`
import json
from fractions import Fraction as F
space = [(a, b) for a in range(1, 7) for b in range(1, 7)]
ev = {
 'first6': lambda a, b: a == 6, 'sum7': lambda a, b: a + b == 7, 'sum8': lambda a, b: a + b == 8,
 'sum10plus': lambda a, b: a + b >= 10, 'double': lambda a, b: a == b, 'any6': lambda a, b: 6 in (a, b),
 'firsteven': lambda a, b: a % 2 == 0, 'secondeven': lambda a, b: b % 2 == 0, 'sumeven': lambda a, b: (a + b) % 2 == 0,
 'firstlow': lambda a, b: a <= 2, 'sum13': lambda a, b: a + b == 13,
}
out = {}
for x, fx in ev.items():
    for y, fy in ev.items():
        A = {s for s in space if fx(*s)}; B = {s for s in space if fy(*s)}
        pa, pb, pab = F(len(A), 36), F(len(B), 36), F(len(A & B), 36)
        out[x + '|' + y] = [len(A), len(B), len(A & B), len(A | B), pab == pa * pb, str(pab / pb) if pb else None]
print(json.dumps(out))`));
  assert.equal(Object.keys(want).length, EVENTS.length ** 2);
  for (const A of EVENTS) for (const B of EVENTS) {
    const p = compare(A.id, B.id), w = want[`${A.id}|${B.id}`];
    assert.deepEqual([p.nA, p.nB, p.nBoth, p.nEither, p.independent, p.aGivenB ? show(p.aGivenB) : null], w, `${A.id} | ${B.id}`);
    // Addition rule, and the product rule P(A and B) = P(A given B) P(B).
    assert.ok(eq(p.pEither, sub(add(p.pA, p.pB), p.pBoth)));
    if (p.aGivenB) assert.ok(eq(p.pBoth, mul(p.aGivenB, p.pB)));
    assert.equal(p.exclusive, p.nBoth === 0);
  }
});

test('the pairs the lesson and the mission name', () => {
  // Independent, and not obviously so: the sum being 7 tells you nothing about the first die.
  assert.equal(compare('sum7', 'first6').independent, true);
  assert.equal(show(compare('sum7', 'first6').aGivenB!), '1/6');
  // Change 7 to 8 and it stops being true.
  assert.equal(compare('sum8', 'first6').independent, false);
  assert.equal(show(compare('sum8', 'first6').aGivenB!), '1/6');
  assert.equal(show(compare('sum8', 'first6').pA), '5/36');
  assert.equal(show(compare('first6', 'sum8').aGivenB!), '1/5');
  // P(A given B) and P(B given A) are different numbers.
  assert.equal(show(compare('any6', 'sum10plus').aGivenB!), '5/6');
  assert.equal(show(compare('sum10plus', 'any6').aGivenB!), '5/11');
  // Exclusive is not independent.
  const ex = compare('sum7', 'double');
  assert.equal(ex.exclusive, true);
  assert.equal(ex.independent, false);
  // Pairwise independent, not mutually: any two of these fix the third.
  for (const [a, b] of [['firsteven', 'secondeven'], ['firsteven', 'sumeven'], ['secondeven', 'sumeven']]) assert.equal(compare(a, b).independent, true);
  const all3 = TWO_DICE.filter(([a, b]) => a % 2 === 0 && b % 2 === 0 && (a + b) % 2 === 0).length;
  assert.equal(all3, 9, '9/36 = 1/4, not the 1/8 that mutual independence would need');
  assert.equal(show(compare('sum10plus', 'first6').aGivenB!), '1/2');
});

test('the verdict sentence says the right thing for each kind of pair', () => {
  assert.match(verdict(compare('sum7', 'first6')), /^Independent\. P\(A and B\) = 1\/36, and P\(A\) × P\(B\) = 1\/6 × 1\/6 = 1\/36/);
  assert.match(verdict(compare('sum7', 'double')), /^Not independent.*can't both happen.*from 1\/6 to 0/);
  assert.match(verdict(compare('first6', 'sum8')), /^Not independent.*raises A from 1\/6 to 1\/5/);
  assert.match(verdict(compare('sum8', 'firstlow')), /lowers A from 5\/36 to 1\/12/);
  assert.match(verdict(compare('sum13', 'first6')), /"Sum is 13" can't happen/);
  assert.match(verdict(compare('first6', 'sum13')), /"Sum is 13" can't happen/);
  assert.match(verdict(compare('first6', 'first6')), /same event/);
  for (const A of EVENTS) for (const B of EVENTS) assert.doesNotMatch(verdict(compare(A.id, B.id)), /NaN|undefined|null/);
});

test('rolling: counts land within 4.5 standard deviations of the exact probabilities, on 40 seeds, and repeat per seed', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const pair = compare('sum7', 'first6'), t = rollMany('sum7', 'first6', 10000, seed);
    for (const [got, p] of [[t.a, num(pair.pA)], [t.b, num(pair.pB)], [t.both, num(pair.pBoth)]] as const) {
      const sdev = Math.sqrt(10000 * p * (1 - p));
      assert.ok(Math.abs(got - 10000 * p) < 4.5 * sdev, `seed ${seed}: ${got} vs ${10000 * p}`);
    }
    assert.deepEqual(rollMany('sum7', 'first6', 10000, seed), t);
  }
  assert.notDeepEqual(rollMany('sum7', 'first6', 1000, 1), rollMany('sum7', 'first6', 1000, 2));
});

test('de Méré: 4 rolls for a six is a winning bet, 24 rolls for a double six is a losing one, 25 wins', () => {
  const four = atLeastOne(frac(1, 6), 4), twentyFour = atLeastOne(frac(1, 36), 24), twentyFive = atLeastOne(frac(1, 36), 25);
  assert.equal(show(four), '671/1296');
  assert.equal(num(four).toFixed(4), '0.5177');
  assert.equal(num(twentyFour).toFixed(4), '0.4914');
  assert.equal(num(twentyFive).toFixed(4), '0.5055');
  // By brute force over all 6^4 results of four rolls.
  let hits = 0;
  for (let i = 0; i < 6 ** 4; i++) if ([0, 1, 2, 3].some((k) => Math.floor(i / 6 ** k) % 6 === 5)) hits++;
  assert.equal(hits, 671);
  assert.equal(py('from fractions import Fraction as F\nprint(1 - F(35, 36) ** 24 == F(' + twentyFour.n + ',' + twentyFour.d + '))'), 'True');
});

test('the birthday problem: 23 people, and the same sum for hash slots', () => {
  assert.equal(birthdayThreshold(365), 23);
  assert.equal(num(sharedSlot(23, 365)).toFixed(4), '0.5073');
  assert.equal(num(sharedSlot(22, 365)).toFixed(4), '0.4757');
  assert.equal(num(sharedSlot(70, 365)).toFixed(4), '0.9992');
  assert.ok(eq(allDifferent(1, 365), ONE));
  assert.equal(num(sharedSlot(366, 365)), 1, 'pigeonhole: 366 people must share');
  // Exhaustive for a small case: 3 items into 4 slots.
  let distinct = 0;
  for (let i = 0; i < 64; i++) { const s = [i % 4, (i >> 2) % 4, (i >> 4) % 4]; if (new Set(s).size === 3) distinct++; }
  assert.ok(eq(allDifferent(3, 4), frac(distinct, 64)));
  // The lesson's hash figures: 1,000 buckets and a million.
  assert.equal(birthdayThreshold(1000), 38);
  assert.equal(birthdayThreshold(1000000), 1178);
  // And its rule of thumb, about 1.18 sqrt(slots).
  assert.equal((1.1774 * Math.sqrt(1000000)).toFixed(0), '1177');
  // 122 random bits in a version 4 UUID: about 2.7 billion billion before a clash is likelier than not.
  assert.equal((Math.sqrt(2 * Math.LN2 * 2 ** 122) / 1e18).toFixed(2), '2.71');
});

// ---- Bayes -------------------------------------------------------------------------------

const T = (prev: [number, number], sens: [number, number], spec: [number, number]): Test => ({ prevalence: frac(...prev), sensitivity: frac(...sens), specificity: frac(...spec) });

test('the headline test: 1 in 1,000, 99% and 99%, gives 11/122, about 9%', () => {
  const t = table(T([1, 1000], [99, 100], [99, 100]));
  assert.equal(show(t.ppv!), '11/122');
  assert.equal(percent(t.ppv!, 2), '9.02%');
  assert.equal(percent(t.ppv!, 0), '9%');
  // Natural frequencies in a town of 100,000: 100 have it, 99 of them test positive, and 999 of the 99,900 others do too.
  assert.equal(show(mul(t.truePos, frac(100000))), '99');
  assert.equal(show(mul(t.falsePos, frac(100000))), '999');
  assert.equal(show(mul(t.falseNeg, frac(100000))), '1');
  assert.equal(show(mul(t.trueNeg, frac(100000))), '98901');
  assert.equal((99 / (99 + 999)).toFixed(4), num(t.ppv!).toFixed(4));
  assert.equal(percent(t.npv!, 3), '99.999%');
});

test('Gigerenzer\'s mammography question: 1%, 90%, 9% false positives gives about 1 in 10', () => {
  const t = table(T([1, 100], [90, 100], [91, 100]));
  assert.equal(show(t.ppv!), '10/109');
  assert.equal(percent(t.ppv!, 1), '9.2%');
  // His natural-frequency version: of 1,000 women 10 have cancer, 9 test positive, and "about 89" of the 990 others do.
  assert.equal(show(mul(t.truePos, frac(1000))), '9');
  assert.equal(num(mul(t.falsePos, frac(1000))).toFixed(1), '89.1');
});

test('every menu combination: the table is a distribution, and PPV equals counting people', () => {
  // Bayes' rule in its usual form, in Python's own fractions: one process for all the combinations.
  const combos = PREVALENCES.flatMap((p) => SENSITIVITIES.flatMap((se) => SPECIFICITIES.map((sp) => [p, se, sp] as const)));
  const want: string[] = JSON.parse(py(`import json
from fractions import Fraction as F
out = []
for a, b, c, d, e, f in ${JSON.stringify(combos.map(([p, se, sp]) => [p.value, se.value, sp.value].flatMap((x) => [Number(x.n), Number(x.d)])))}:
    p, se, sp = F(a, b), F(c, d), F(e, f)
    out.append(str(se * p / (se * p + (1 - sp) * (1 - p))))
print(json.dumps(out))`));
  assert.equal(want.length, 100);
  for (const [i, [p, se, sp]] of combos.entries()) {
    const t = table({ prevalence: p.value, sensitivity: se.value, specificity: sp.value });
    assert.ok(eq(add(add(t.truePos, t.falseNeg), add(t.falsePos, t.trueNeg)), ONE));
    assert.ok(eq(add(t.positive, t.negative), ONE));
    assert.ok(eq(add(t.truePos, t.falseNeg), p.value), 'the marginal for "has it" is the prevalence');
    assert.equal(show(t.ppv!), want[i], `${p.id} ${se.id} ${sp.id}`);
    // Odds form agrees.
    const lr = likelihoodRatio({ prevalence: p.value, sensitivity: se.value, specificity: sp.value })!;
    const odds = mul(div(p.value, sub(ONE, p.value)), lr);
    assert.ok(eq(div(odds, add(ONE, odds)), t.ppv!));
  }
});

test('what the mission relies on: who you test and specificity move the answer, sensitivity barely does', () => {
  const ppv = (prev: [number, number], sens: [number, number], spec: [number, number]) => num(table(T(prev, sens, spec)).ppv!);
  assert.equal(ppv([1, 100], [99, 100], [99, 100]), 0.5);
  assert.equal(ppv([1, 10], [99, 100], [99, 100]).toFixed(3), '0.917');
  assert.equal(ppv([1, 1000], [1, 1], [99, 100]).toFixed(4), '0.0910', 'a perfect sensitivity: 9.02% becomes 9.10%');
  assert.equal(ppv([1, 1000], [99, 100], [999, 1000]).toFixed(4), '0.4977');
  assert.equal(ppv([1, 1000], [99, 100], [9999, 10000]).toFixed(4), '0.9083');
  assert.equal(ppv([1, 10000], [99, 100], [99, 100]).toFixed(4), '0.0098');
});

test('a second positive, if the two results are conditionally independent', () => {
  const t = T([1, 1000], [99, 100], [99, 100]);
  assert.equal(percent(afterPositives(t, 2)!, 2), '90.75%');
  assert.equal(show(afterPositives(t, 0)!), '1/1000');
  assert.ok(eq(afterPositives(t, 1)!, table(t).ppv!));
  // Directly: P(two positives and ill) / P(two positives).
  const ill = mul(frac(1, 1000), mul(frac(99, 100), frac(99, 100))), well = mul(frac(999, 1000), mul(frac(1, 100), frac(1, 100)));
  assert.ok(eq(afterPositives(t, 2)!, div(ill, add(ill, well))));
  assert.equal(percent(afterPositives(t, 3)!, 2), '99.90%');
});

test('edge cases are loud or null, never NaN', () => {
  assert.equal(table(T([0, 1], [99, 100], [1, 1])).ppv, null, 'nobody can test positive');
  assert.equal(likelihoodRatio(T([1, 2], [99, 100], [1, 1])), null);
  assert.throws(() => table(T([3, 2], [1, 1], [1, 1])), /prevalence must be a probability/);
  assert.equal(show(table(T([1, 2], [1, 1], [1, 1])).ppv!), '1');
});

test('a simulated town: every cell within 4.5 standard deviations of the exact table, on 30 seeds', () => {
  const t = T([1, 1000], [99, 100], [99, 100]), ex = table(t), N = 100000;
  for (let seed = 1; seed <= 30; seed++) {
    const town = simulate(t, N, seed);
    assert.equal(town.truePos + town.falseNeg + town.falsePos + town.trueNeg, N);
    for (const [got, p] of [[town.truePos, num(ex.truePos)], [town.falsePos, num(ex.falsePos)], [town.falseNeg, num(ex.falseNeg)], [town.trueNeg, num(ex.trueNeg)]] as const) {
      assert.ok(Math.abs(got - N * p) <= 4.5 * Math.sqrt(N * p * (1 - p)) + 1, `seed ${seed}: ${got} vs ${N * p}`);
    }
    assert.deepEqual(simulate(t, N, seed), town);
  }
});

// ---- random variables --------------------------------------------------------------------

test('expected value and variance of the named distributions match their closed forms', () => {
  close(mean(die()), 3.5); close(variance(die()), 35 / 12);
  close(mean(bernoulli(0.3)), 0.3); close(variance(bernoulli(0.3)), 0.21);
  for (const [n, p] of [[10, 0.5], [20, 0.1], [7, 0.9]] as const) {
    const b = binomial(n, p);
    close(total(b), 1); close(mean(b), n * p, 1e-10); close(variance(b), n * p * (1 - p), 1e-10);
    // Against the formula C(n,k) p^k (1-p)^(n-k), a separate route from the convolution used to build it.
    b.values.forEach((k, i) => close(b.probs[i], choose(n, k) * p ** k * (1 - p) ** (n - k), 1e-12));
  }
  assert.equal(choose(10, 3), 120); assert.equal(choose(52, 5), 2598960); assert.equal(choose(5, 6), 0);
  // Geometric: the truncated table still sums to 1, and its mean approaches 1/p as the cut-off grows.
  const g = geometric(1 / 6, 400);
  close(total(g), 1); close(mean(g), 6, 1e-9); close(variance(g), 30, 1e-6);
  close(geometricMean(1 / 6), 6); close(geometricVariance(1 / 6), 30, 1e-9);
  close(g.probs[0], 1 / 6); close(g.probs[2], 25 / 216);
});

test('linearity: the sum of two dice has mean 7 and variance 35/6, and its pmf is the triangle', () => {
  const two = convolve(die(), die());
  assert.deepEqual(two.values, [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  two.probs.forEach((p, i) => close(p, [1, 2, 3, 4, 5, 6, 5, 4, 3, 2, 1][i] / 36));
  close(mean(two), 7); close(variance(two), 35 / 6);
  close(cdf(two, 4), 6 / 36); close(cdf(two, 12), 1); close(cdf(two, 1), 0);
});

test('the scratch card: expected value -0.46, though the commonest and the median result is -1', () => {
  close(total(CARD), 1);
  close(mean(CARD), -0.46);
  close(-1 * 0.9 + 1 * 0.08 + 9 * 0.018 + 99 * 0.002, -0.46);
  assert.ok(cdf(CARD, -1) >= 0.5);
  close(sd(CARD), Math.sqrt(21.8284), 1e-9);
});

test('the normal curve: erf agrees with Python\'s math.erf to 1e-12 across the range, including the join at 3', () => {
  const xs = [-5, -3.2, -3, -2.999, -1, -0.3, 0, 1e-9, 0.5, 1, 1.96 / Math.SQRT2, 2.5, 2.9999, 3, 3.0001, 3.7, 4.5, 5.9, 6, 6.1, 9];
  const want = JSON.parse(py(`import math, json\nprint(json.dumps([math.erf(x) for x in ${JSON.stringify(xs)}]))`));
  xs.forEach((x, i) => close(erf(x), want[i], 1e-12, `erf(${x})`));
  const z = JSON.parse(py('from statistics import NormalDist as N\nimport json\nprint(json.dumps([N().cdf(1.96), N().cdf(-1), N().inv_cdf(0.975), N().inv_cdf(0.95), N(10, 2).cdf(13)]))'));
  close(normalCdf(1.96), z[0]); close(normalCdf(-1), z[1]); close(zQuantile(0.975), z[2], 1e-9); close(zQuantile(0.95), z[3], 1e-9); close(normalCdf(13, 10, 2), z[4]);
  assert.equal(zQuantile(0.975).toFixed(2), '1.96');
  // The 68-95-99.7 rule the lesson quotes.
  assert.equal((normalCdf(1) - normalCdf(-1)).toFixed(3), '0.683');
  assert.equal((normalCdf(2) - normalCdf(-2)).toFixed(3), '0.954');
  assert.equal((normalCdf(3) - normalCdf(-3)).toFixed(3), '0.997');
  // And the pdf integrates to the cdf (Simpson's rule, an independent route).
  let area = 0; const h = 0.001;
  for (let i = 0; i < 1960; i += 2) area += (h / 3) * (normalPdf(i * h) + 4 * normalPdf((i + 1) * h) + normalPdf((i + 2) * h));
  close(0.5 + area, normalCdf(1.96), 1e-10);
});

test('every lab distribution: the stated mean and variance are the exact ones', () => {
  for (const k of KINDS) {
    if (!k.pmf) continue;
    close(total(k.pmf), 1, 1e-12, k.id);
    // "wait" shows a table cut at 60 rolls; its stated mean is the untruncated 6.
    if (k.id === 'wait') { close(k.mean, 6); close(k.variance, 30, 1e-9); continue; }
    close(mean(k.pmf), k.mean, 1e-12, k.id); close(variance(k.pmf), k.variance, 1e-12, k.id);
  }
  assert.deepEqual(KINDS.map((k) => k.id), ['die', 'two', 'coins', 'wait', 'card', 'exp']);
  assert.throws(() => kindById('nope'), /no distribution/);
});

test('law of large numbers: across 30 seeds and every distribution, the grand mean is within 4.5 standard errors of the exact mean', () => {
  for (const k of KINDS) for (let seed = 1; seed <= 30; seed++) {
    const r = run(k.id, 1, 10000, seed);
    const se = Math.sqrt(k.variance / 10000);
    assert.ok(Math.abs(r.grand - k.mean) < 4.5 * se, `${k.id} seed ${seed}: ${r.grand} vs ${k.mean}`);
    assert.deepEqual(run(k.id, 1, 10000, seed).means.slice(0, 20), r.means.slice(0, 20));
  }
});

test('the spread of sample means shrinks like sigma / sqrt(n), exactly and in simulation', () => {
  for (const n of [1, 2, 5, 30]) {
    // Exactly, by convolution: the average of n dice has variance (35/12)/n.
    const m = meanOf(die(), n);
    close(mean(m), 3.5, 1e-9); close(variance(m), 35 / 12 / n, 1e-9);
    for (let seed = 1; seed <= 10; seed++) {
      const r = run('die', n, 10000, seed);
      close(r.standardError, Math.sqrt(35 / 12 / n));
      // The sd of 10,000 sample means has relative error about 1/sqrt(2 * 10000) = 0.7%; allow 4%.
      assert.ok(Math.abs(r.spread / r.standardError - 1) < 0.04, `n=${n} seed ${seed}: ${r.spread} vs ${r.standardError}`);
    }
  }
});

test('central limit theorem, measured exactly: the share of dice averages within 1.96 standard errors heads for 95%', () => {
  const share = (n: number) => { const m = meanOf(die(), n), se = Math.sqrt(35 / 12 / n); return m.values.reduce((a, v, i) => (Math.abs(v - 3.5) <= 1.96 * se + 1e-12 ? a + m.probs[i] : a), 0); };
  // One die is nothing like a bell: every face is within 1.96 sd, so the share is 100%.
  close(share(1), 1);
  assert.ok(Math.abs(share(30) - 0.95) < 0.01, String(share(30)));
  assert.ok(Math.abs(share(30) - 0.95) < Math.abs(share(2) - 0.95));
  // And the simulation agrees with that exact share, on 20 seeds.
  for (let seed = 1; seed <= 20; seed++) {
    const r = run('die', 30, 10000, seed), p = share(30);
    assert.ok(Math.abs(r.within - p) < 4.5 * Math.sqrt(p * (1 - p) / 10000), `seed ${seed}: ${r.within} vs ${p}`);
  }
});

test('the lopsided variable becomes bell-like when averaged: skewness falls from about 2 to about 0.4', () => {
  const skew = (xs: number[]) => { const m = xs.reduce((a, b) => a + b, 0) / xs.length, s = Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / xs.length); return xs.reduce((a, x) => a + ((x - m) / s) ** 3, 0) / xs.length; };
  // Exact skewness of a geometric is (2 - p) / sqrt(1 - p) = 2.008 at p = 1/6, and of the mean of n of them, that over sqrt(n).
  const exact1 = (2 - 1 / 6) / Math.sqrt(5 / 6);
  for (let seed = 1; seed <= 10; seed++) {
    const one = skew(run('wait', 1, 10000, seed).means), thirty = skew(run('wait', 30, 10000, seed).means);
    assert.ok(Math.abs(one - exact1) < 0.35, `seed ${seed}: ${one}`);
    assert.ok(Math.abs(thirty - exact1 / Math.sqrt(30)) < 0.15, `seed ${seed}: ${thirty}`);
  }
});

test('histogram bins: every value counted once, top edge included', () => {
  assert.deepEqual(histogram([1, 2, 3, 4, 5, 6], 0.5, 6.5, 6), [1, 1, 1, 1, 1, 1]);
  assert.deepEqual(histogram([0, 10], 0, 10, 5), [1, 0, 0, 0, 1]);
  assert.deepEqual(histogram([3, 3], 3, 3, 4), [2, 0, 0, 0]);
  const r = run('two', 1, 1000, 3);
  assert.equal(histogram(r.means, 1.5, 12.5, 11).reduce((a, b) => a + b, 0), 1000);
});

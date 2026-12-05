// Numerical slopes and areas held to the exact ones. For polynomials the error of
// each method has a closed form (forward difference on x² is off by exactly h,
// left-edge slices under x² on 0..3 by 13.5/n - 4.5/n²), so these tests check the
// size of the error as well as the answer: a method that was right by luck at
// one n would not follow the formula at the next.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BOLT, CURVES, RULES, STEP_SIZES, boltAverage, boltSpeeds, centralSlope, curve, euler, exactArea, forwardSlope, show, showSmall, simpson, slices, slope, trapezoidPoints,
} from '../src/lib/math/calculus.ts';

const close = (a: number, b: number, eps = 1e-9, msg = '') => assert.ok(Math.abs(a - b) <= eps, `${msg} ${a} vs ${b}`);

test('every curve: the rule\'s slope agrees with a careful numerical slope, and the area function\'s slope is the curve', () => {
  for (const c of CURVES) {
    for (let i = 0; i <= 10; i++) {
      const x = c.from + ((c.to - c.from) * i) / 10;
      if (!Number.isFinite(c.f(x))) continue;
      close(centralSlope(c.f, x, 1e-5), c.df(x), 1e-7, `${c.id} slope at ${x}`);
      // The fundamental theorem, numerically: differentiate the area function and get the curve back.
      close(centralSlope(c.F, x, 1e-5), c.f(x), 1e-7, `${c.id} area-slope at ${x}`);
    }
  }
});

test('forward difference on x² is off by exactly h, and central difference is exact for it', () => {
  const f = curve('square').f;
  // ((3 + h)² - 9) / h = 6 + h.
  for (const h of [1, 0.5, 0.25, 0.125]) assert.equal(forwardSlope(f, 3, h), 6 + h);
  for (const h of [1, 0.5, 0.25, 0.125]) assert.equal(centralSlope(f, 3, h), 6);
  assert.equal(slope(f, 3, 0.5, 'forward'), 6.5);
  assert.equal(slope(f, 3, 0.5, 'central'), 6);
});

test('on x³ - 3x at x = 2: forward is off by 6h + h², central by h²', () => {
  const f = curve('cubic').f;
  assert.equal(curve('cubic').df(2), 9);
  for (const h of [0.5, 0.25, 0.125]) {
    close(forwardSlope(f, 2, h) - 9, 6 * h + h * h, 1e-12);
    close(centralSlope(f, 2, h) - 9, h * h, 1e-12);
  }
  // The mission's third step: h = 0.01 central is within 0.001, forward is not.
  assert.ok(Math.abs(centralSlope(f, 2, 0.01) - 9) < 0.001);
  assert.ok(Math.abs(forwardSlope(f, 2, 0.01) - 9) > 0.05);
  // Flat exactly at x = 1 and x = -1, and nowhere else on the lab's grid of quarters.
  for (let q = -8; q <= 8; q++) assert.equal(curve('cubic').df(q / 4) === 0, Math.abs(q) === 4);
});

test('the table the lesson prints: shrinking h helps, then rounding takes over', () => {
  const f = curve('square').f;
  const err = (h: number) => Math.abs(forwardSlope(f, 3, h) - 6);
  assert.equal(STEP_SIZES.length, 16);
  assert.equal(STEP_SIZES[3], 0.001); assert.equal(STEP_SIZES[15], 1e-15);
  // Falls tenfold per step at first...
  for (let i = 1; i <= 6; i++) assert.ok(err(STEP_SIZES[i]) < err(STEP_SIZES[i - 1]) / 5, `h = ${STEP_SIZES[i]}`);
  // ...is best somewhere near 1e-8...
  const best = STEP_SIZES.reduce((b, h) => (err(h) < err(b) ? h : b));
  assert.equal(best, 1e-8);
  assert.ok(err(1e-8) < 1e-7);
  // ...and by 1e-15 is worse than h = 1 was good.
  assert.ok(err(1e-13) > 0.001 && err(1e-15) > 0.5);
  // Exactly what the lesson shows, rounded as the lab rounds.
  assert.deepEqual([0, 1, 2, 3, 8, 13, 15].map((i) => show(forwardSlope(f, 3, STEP_SIZES[i]), 6)), ['7', '6.1', '6.01', '6.001', '6', '6.004086', '5.329071']);
});

test('areas: every rule lands on the exact area as slices are added, for every curve', () => {
  for (const c of CURVES) for (const r of RULES) {
    close(slices(c.f, c.from, c.to, 200_000, r.id), exactArea(c), 1e-4, `${c.id} ${r.id}`);
  }
  assert.equal(exactArea(curve('square')), 9);
  close(exactArea(curve('sine')), 2, 1e-15);
  close(exactArea(curve('recip')), Math.log(4), 1e-15);
  assert.equal(show(exactArea(curve('recip')), 6), '1.386294');
  // Half of x³ - 3x from -2 to 2 is below the axis, and it counts as negative.
  assert.equal(exactArea(curve('cubic')), 0);
});

test('under x² from 0 to 3 the error of each rule follows its closed form', () => {
  const f = curve('square').f;
  for (const n of [1, 2, 4, 8, 16, 64, 256, 1024]) {
    // Sum of squares: left = 9 - 13.5/n + 4.5/n², right = 9 + 13.5/n + 4.5/n².
    close(slices(f, 0, 3, n, 'left'), 9 - 13.5 / n + 4.5 / (n * n), 1e-10, `left ${n}`);
    close(slices(f, 0, 3, n, 'right'), 9 + 13.5 / n + 4.5 / (n * n), 1e-10, `right ${n}`);
    close(slices(f, 0, 3, n, 'midpoint'), 9 - 2.25 / (n * n), 1e-10, `midpoint ${n}`);
    close(slices(f, 0, 3, n, 'trapezoid'), 9 + 4.5 / (n * n), 1e-10, `trapezoid ${n}`);
  }
  // The numbers in the lesson and the mission.
  assert.equal(slices(f, 0, 3, 4, 'left'), 5.90625);
  assert.ok(Math.abs(slices(f, 0, 3, 128, 'left') - 9) > 0.1);
  assert.ok(Math.abs(slices(f, 0, 3, 256, 'left') - 9) < 0.1);
  assert.ok(Math.abs(slices(f, 0, 3, 8, 'midpoint') - 9) < 0.1);
  assert.ok(Math.abs(slices(f, 0, 3, 8, 'trapezoid') - 9) < 0.1);
  assert.ok(Math.abs(slices(f, 0, 3, 8, 'left') - 9) > 1);
  // Simpson's rule is exact for a parabola, with any even number of slices.
  close(simpson(f, 0, 3, 2), 9, 1e-12);
  assert.throws(() => simpson(f, 0, 3, 3), /even/);
  assert.throws(() => slices(f, 0, 3, 0, 'left'), /whole number/);
});

test('1 / x from 1 to 4: midpoint reaches three decimal places at 32 slices and not at 16', () => {
  const c = curve('recip');
  assert.ok(Math.abs(slices(c.f, 1, 4, 16, 'midpoint') - Math.log(4)) > 0.001);
  assert.ok(Math.abs(slices(c.f, 1, 4, 32, 'midpoint') - Math.log(4)) < 0.001);
});

test('trapezoids through measured points, evenly spaced or not', () => {
  // A straight line is measured exactly: y = 2x from 0 to 3 is a triangle of area 9.
  assert.equal(trapezoidPoints([0, 1, 3], [0, 2, 6]), 9);
  // The lesson's glucose-style example: times 0, 30, 60, 120 minutes.
  assert.equal(trapezoidPoints([0, 30, 60, 120], [5, 8, 7, 5]), 30 * 6.5 + 30 * 7.5 + 60 * 6);
  assert.equal(trapezoidPoints([0, 30, 60, 120], [5, 8, 7, 5]), 780);
  // Evenly spaced, it is the trapezoid rule.
  const f = curve('square').f, xs = [0, 0.75, 1.5, 2.25, 3];
  close(trapezoidPoints(xs, xs.map(f)), slices(f, 0, 3, 4, 'trapezoid'), 1e-12);
  assert.throws(() => trapezoidPoints([0, 2, 1], [1, 1, 1]), /increase/);
});

test('Euler\'s method: exact for a constant rate, and the lesson\'s cooling example halves each step', () => {
  // Constant speed 3 for 4 steps of 0.5: distance 6.
  assert.equal(euler(() => 3, 0, 0, 0.5, 4).at(-1)!.y, 6);
  // Rate -0.5 y with dt = 1: each step keeps half.
  assert.deepEqual(euler((_t, y) => -0.5 * y, 80, 0, 1, 5).map((p) => p.y), [80, 40, 20, 10, 5, 2.5]);
  // Smaller steps close in on the true curve 80 e^(-0.5 t), from below.
  const truth = 80 * Math.exp(-0.5 * 5);
  const coarse = euler((_t, y) => -0.5 * y, 80, 0, 1, 5).at(-1)!.y;
  const fine = euler((_t, y) => -0.5 * y, 80, 0, 0.01, 500).at(-1)!.y;
  assert.ok(Math.abs(fine - truth) < Math.abs(coarse - truth) / 50);
  close(fine, truth, 0.05);
  assert.equal(show(truth, 2), '6.57');
  // Times are multiples of dt, not a running sum.
  assert.equal(euler(() => 0, 0, 0, 0.1, 10).at(-1)!.t, 1);
  // A falling object: speed grows 9.8 each second, and distance by Euler undershoots 4.9 t² by a known amount.
  const fall = euler((t) => 9.8 * t, 0, 0, 0.5, 4).at(-1)!.y;
  close(fall, 9.8 * 0.5 * (0 + 0.5 + 1 + 1.5), 1e-12);
});

test('Bolt in Berlin: the splits, the average, and the fastest stretch', () => {
  assert.deepEqual(BOLT.times, [0, 2.88, 4.64, 6.31, 7.92, 9.58]);
  assert.deepEqual(boltSpeeds().map((v) => v.toFixed(2)), ['6.94', '11.36', '11.98', '12.42', '12.05']);
  assert.equal(boltAverage().toFixed(2), '10.44');
  // The gaps between marks, as the report prints them.
  assert.deepEqual(BOLT.times.slice(2).map((t, i) => (t - BOLT.times[i + 1]).toFixed(2)), ['1.76', '1.67', '1.61', '1.66']);
  // In km/h, as the lesson says.
  assert.equal((boltAverage() * 3.6).toFixed(1), '37.6');
  assert.equal((Math.max(...boltSpeeds()) * 3.6).toFixed(1), '44.7');
  // Area under the speed steps gives the distance back: 100 m.
  const d = boltSpeeds().reduce((s, v, i) => s + v * (BOLT.times[i + 1] - BOLT.times[i]), 0);
  close(d, 100, 1e-9);
});

test('show() and showSmall() round on purpose', () => {
  assert.equal(show(6.000999999999479, 6), '6.001');
  assert.equal(show(5.999999963535174, 6), '6');
  assert.equal(show(-0), '0');
  assert.equal(show(1 / 0), 'infinity');
  assert.equal(show(0 / 0), 'undefined');
  assert.equal(showSmall(0), '0');
  assert.equal(showSmall(0.0527), '0.0527');
  assert.equal(showSmall(3.5e-8), '3.5 × 10^-8');
  // Review finding M3-14: below 0.001 these printed two significant digits ("3.6 × 10^-8",
  // "1.4 × 10^-4") while the lesson says three, and the larger sizes already printed three.
  assert.equal(showSmall(3.64648e-8), '3.65 × 10^-8');
  assert.equal(showSmall(0.000137), '1.37 × 10^-4');
  assert.equal(showSmall(-0.000137), '-1.37 × 10^-4');
  assert.equal(showSmall(1e-11), '1 × 10^-11');
  assert.equal(showSmall(0.671), '0.671');
  assert.equal(showSmall(12.3456), '12.3');
});

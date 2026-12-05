// Three ways to a gradient, each checked against the others and against algebra:
// nudging, the chain rule walked backwards, and the formula. Then the same nudging
// check is pointed at the site's existing neural network (src/lib/nn/mlp.ts), whose
// backward pass the many-knobs lesson says is this lesson's idea with layers. If
// that claim were false, this is where it would show.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  KNOB_EXAMPLE, KNOB_START, backward, descend, divergesAbove, forward, gradient, lossOf, numericGradient, relativeError, step, twoValleys, twoValleysSlope,
} from '../src/lib/math/gradient.ts';
import { MLP, dataset, type Point } from '../src/lib/nn/mlp.ts';

const close = (a: number, b: number, eps = 1e-9, msg = '') => assert.ok(Math.abs(a - b) <= eps, `${msg} ${a} vs ${b}`);

test('the lab\'s starting numbers, forward: w = 1, b = 0, x = 2, target 7', () => {
  assert.deepEqual(KNOB_START, { w: 1, b: 0 });
  assert.deepEqual(KNOB_EXAMPLE, { x: 2, y: 7 });
  assert.deepEqual(forward(KNOB_START, KNOB_EXAMPLE), { u: 2, p: 2, e: -5, loss: 25 });
});

test('backward: each link is the one before times a local slope, ending at -20 for w and -10 for b', () => {
  const b = backward(KNOB_START, KNOB_EXAMPLE);
  assert.deepEqual(b.map((s) => [s.name, s.value]), [['loss', 1], ['e', -10], ['p', -10], ['u', -10], ['b', -10], ['w', -20]]);
  assert.deepEqual(gradient(KNOB_START, KNOB_EXAMPLE), { w: -20, b: -10 });
});

test('the chain rule agrees with the formula 2(wx + b - y)x and 2(wx + b - y) everywhere tried', () => {
  for (const w of [-3, -0.5, 0, 1, 2.5]) for (const b of [-2, 0, 0.3, 4]) for (const ex of [{ x: 2, y: 7 }, { x: -1.5, y: 0.25 }, { x: 0, y: 1 }]) {
    const g = gradient({ w, b }, ex), e = w * ex.x + b - ex.y;
    close(g.w, 2 * e * ex.x, 1e-12); close(g.b, 2 * e, 1e-12);
  }
});

test('nudging agrees with the chain rule', () => {
  const f = (v: number[]) => lossOf({ w: v[0], b: v[1] }, KNOB_EXAMPLE);
  const n = numericGradient(f, [1, 0], 0.001);
  // The loss is a quadratic, so a two-sided nudge is exact apart from rounding.
  close(n[0], -20, 1e-9); close(n[1], -10, 1e-9);
  assert.ok(relativeError(n, [-20, -10]) < 1e-9);
  assert.equal(relativeError([0, 0], [0, 0]), 0);
  assert.equal(relativeError([1, 0], [2, 0]), 0.5);
});

test('nudging costs two runs per knob; the backward pass costs one sweep', () => {
  let runs = 0;
  const f = (v: number[]) => { runs++; return v.reduce((s, x) => s + x * x, 0); };
  numericGradient(f, Array.from({ length: 50 }, (_, i) => i), 1e-3);
  assert.equal(runs, 100);
  // GPT-3's parameter count, from the paper's abstract, at two runs each.
  assert.equal(2 * 175_000_000_000, 350_000_000_000);
});

test('steps downhill: at rate 0.05 the miss halves each step, 0.1 lands in one, 0.2 bounces, 0.25 grows', () => {
  assert.equal(divergesAbove(KNOB_EXAMPLE), 0.2);
  const run = (rate: number, n: number) => { let k = { ...KNOB_START }; const out = [lossOf(k, KNOB_EXAMPLE)]; for (let i = 0; i < n; i++) { k = step(k, KNOB_EXAMPLE, rate); out.push(lossOf(k, KNOB_EXAMPLE)); } return out; };
  const slow = run(0.05, 6);
  // Loss quarters each step: 25, 6.25, 1.5625, ...
  slow.forEach((l, i) => close(l, 25 / 4 ** i, 1e-9, `step ${i}`));
  assert.ok(slow[5] > 0.01 && slow[6] < 0.01, 'six steps to get under 0.01');
  close(run(0.1, 1)[1], 0, 1e-20);
  run(0.2, 4).forEach((l) => close(l, 25, 1e-9));
  const fast = run(0.25, 3);
  fast.forEach((l, i) => close(l, 25 * 2.25 ** i, 1e-9));
  // The first step at 0.05, as the lesson works it: w = 1 - 0.05 * -20 = 2, b = 0 - 0.05 * -10 = 0.5.
  assert.deepEqual(step(KNOB_START, KNOB_EXAMPLE, 0.05), { w: 2, b: 0.5 });
});

test('two valleys: the same rule from two starts ends in two different places, and only one is the lowest', () => {
  const f = (v: number[]) => twoValleys(v[0]), g = (v: number[]) => [twoValleysSlope(v[0])];
  const left = descend(f, g, [-2], 0.01, 2000).at(-1)!, right = descend(f, g, [2], 0.01, 2000).at(-1)!;
  // The valley floors are the roots of 4x³ - 6x + 1.
  close(twoValleysSlope(left.at[0]), 0, 1e-9); close(twoValleysSlope(right.at[0]), 0, 1e-9);
  assert.equal(left.at[0].toFixed(3), '-1.301');
  assert.equal(right.at[0].toFixed(3), '1.131');
  assert.equal(left.value.toFixed(2), '-3.51');
  assert.equal(right.value.toFixed(2), '-1.07');
  assert.ok(left.value < right.value);
  // The slope formula itself, against nudging.
  for (const x of [-2, -1, 0, 0.5, 2]) close(numericGradient(f, [x], 1e-5)[0], twoValleysSlope(x), 1e-6);
  // A rate that is far too large blows up, and descend stops instead of returning NaN.
  const boom = descend(f, g, [2], 1, 100);
  assert.ok(boom.length < 100);
  assert.ok(!boom.slice(0, -1).some((p) => Number.isNaN(p.value)));
});

test('descent on a bowl reaches the bottom, and each step is downhill at a sane rate', () => {
  const f = (v: number[]) => (v[0] - 3) ** 2 + 2 * (v[1] + 1) ** 2;
  const path = descend(f, (v) => numericGradient(f, v), [0, 0], 0.1, 200);
  for (let i = 1; i < path.length; i++) assert.ok(path[i].value <= path[i - 1].value + 1e-12);
  close(path.at(-1)!.at[0], 3, 1e-6); close(path.at(-1)!.at[1], -1, 1e-6);
});

// ---- the existing network -------------------------------------------------------

/** The gradient train() used, recovered from how far it moved each knob in one step. */
function trainedGradient(make: () => MLP, batch: Point[], lr: number) {
  const before = make(), after = make();
  after.train(batch, lr);
  const g: number[] = [];
  before.w.forEach((w, l) => w.forEach((x, k) => g.push((x - after.w[l][k]) / lr)));
  before.b.forEach((b, l) => b.forEach((x, k) => g.push((x - after.b[l][k]) / lr)));
  return g;
}
function flat(m: MLP) { return [...m.w.flatMap((w) => [...w]), ...m.b.flatMap((b) => [...b])]; }
function lossAt(make: () => MLP, batch: Point[], knobs: number[]) {
  const m = make();
  let i = 0;
  m.w.forEach((w) => w.forEach((_, k) => { w[k] = knobs[i++]; }));
  m.b.forEach((b) => b.forEach((_, k) => { b[k] = knobs[i++]; }));
  return m.loss(batch);
}

test('the neural playground\'s backward pass agrees with nudging every one of its knobs', () => {
  const batch = dataset('circle', 24, 0.05, 5);
  for (const [hidden, act] of [[[4], 'tanh'], [[5, 3], 'tanh'], [[], 'tanh']] as const) {
    const make = () => new MLP(['x', 'y'], [...hidden], act, 9);
    const fromBackprop = trainedGradient(make, batch, 1e-3);
    const fromNudging = numericGradient((k) => lossAt(make, batch, k), flat(make()), 1e-5);
    assert.equal(fromBackprop.length, make().parameterCount);
    // 1e-4, not tighter: the network adds 1e-9 inside its logarithms, which train()'s formula ignores,
    // and dividing a knob's movement by a learning rate of 0.001 loses digits.
    assert.ok(relativeError(fromBackprop, fromNudging) < 1e-4, `hidden ${JSON.stringify(hidden)}: ${relativeError(fromBackprop, fromNudging)}`);
  }
});

test('a deliberately wrong backward pass is caught by the same check', () => {
  // Forgetting the chain's last link (the x in u = w x) is the classic slip.
  const wrong = { w: backward(KNOB_START, KNOB_EXAMPLE).find((s) => s.name === 'u')!.value, b: -10 };
  const n = numericGradient((v) => lossOf({ w: v[0], b: v[1] }, KNOB_EXAMPLE), [1, 0], 0.001);
  assert.ok(relativeError([wrong.w, wrong.b], n) > 0.4);
});

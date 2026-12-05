// Every lab mission played to the end the intended way, and by the tempting wrong
// ways, which must not pass. Steps tick in order in the page (mountMission), so
// `ticked` counts leading steps exactly as the page does.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Mission } from '../src/lib/missions.ts';
import { MATRIX_MISSION, MatrixLab, RATINGS_MISSION, RatingsLab, VECTOR_MISSION, VECTOR_TARGET, VectorLab } from '../src/lib/math/linalg-labs.ts';
import { KNOB_MISSION, SLICE_COUNTS, SLICE_MISSION, SLOPE_MISSION } from '../src/lib/math/calculus-labs.ts';
import { KnobLab, NUDGE } from '../src/lib/math/gradient.ts';
import { RATINGS } from '../src/lib/math/svd.ts';

function ticked<S>(m: Mission<S>, s: S): number {
  let n = 0;
  for (const step of m.steps) { if (!step.done(s)) break; n++; }
  return n;
}
/** Every `why` must produce a sentence without throwing, in whatever state the lab is in. */
function whys<S>(m: Mission<S>, s: S) { for (const step of m.steps) if (step.why) assert.equal(typeof step.why(s), 'string'); }

test('all six missions: unique ids, hints on every step, nothing ticked at the start', () => {
  const all = [VECTOR_MISSION, MATRIX_MISSION, RATINGS_MISSION, SLOPE_MISSION, SLICE_MISSION, KNOB_MISSION] as Mission<any>[];
  assert.deepEqual(all.map((m) => m.id), ['math-vector-lab', 'math-matrix-lab', 'math-ratings-lab', 'math-slope-lab', 'math-slice-lab', 'math-knob-lab']);
  for (const m of all) {
    const s = m.setup();
    assert.equal(ticked(m, s), 0, m.id);
    whys(m, s);
    for (const step of m.steps) assert.ok(step.hint && step.hint.length > 5, `${m.id}: a step has no hint`);
    assert.ok(m.debrief.length > 200);
    assert.ok(!m.debrief.includes('—') && !/\bsimply\b|\bjust\b/i.test(m.debrief), `${m.id}: debrief follows the writing rules`);
  }
});

// ---- vectors --------------------------------------------------------------------

test('Vector Lab: the intended route passes every step', () => {
  const s = VECTOR_MISSION.setup(), lab = s.lab;
  lab.observe();
  assert.equal(ticked(VECTOR_MISSION, s), 0);
  lab.set('bx', -1); lab.set('by', 3);
  assert.equal(ticked(VECTOR_MISSION, s), 1);
  lab.set('bx', 6); lab.set('by', 2);
  assert.equal(ticked(VECTOR_MISSION, s), 2);
  lab.set('bx', 1); lab.set('by', 2); lab.set('t', 2);
  assert.deepEqual(lab.combo, VECTOR_TARGET);
  assert.equal(ticked(VECTOR_MISSION, s), 3);
  lab.set('bx', 6); lab.set('by', 2);
  assert.equal(lab.targetReachable, false);
  assert.equal(ticked(VECTOR_MISSION, s), 3, 'being stuck is not enough: the step is to try s and t');
  assert.match(VECTOR_MISSION.steps[3].why!(s), /Change s or t/);
  lab.set('s', 3);
  assert.equal(ticked(VECTOR_MISSION, s), 4);
  whys(VECTOR_MISSION, s);
});

test('Vector Lab: wrong answers are refused', () => {
  // Zeroing a vector makes the dot product 0 without making a right angle.
  const lab = new VectorLab();
  lab.set('bx', 0); lab.set('by', 0);
  assert.ok(!lab.seen.has('perpendicular'));
  assert.match(VECTOR_MISSION.steps[0].why!({ lab }), /points nowhere/);
  lab.set('bx', -1); lab.set('by', 3);
  assert.ok(lab.seen.has('perpendicular'));
  // The same vector twice points the same way, but the step asks for a different length.
  lab.set('bx', 3); lab.set('by', 1);
  assert.ok(!lab.seen.has('same-way'));
  assert.match(VECTOR_MISSION.steps[1].why!({ lab }), /same length/);
  // Opposite direction is not "the same way".
  lab.set('bx', -6); lab.set('by', -2);
  assert.ok(!lab.seen.has('same-way'));
  lab.set('bx', 6); lab.set('by', 2);
  assert.ok(lab.seen.has('same-way'));
  // Landing on the target with a and b along one line does not count as reaching it with a basis:
  // a = (1, 1), b = (2, 2), s = 1, t = 2 gives (5, 5).
  lab.set('ax', 1); lab.set('ay', 1); lab.set('bx', 2); lab.set('by', 2); lab.set('s', 1); lab.set('t', 2);
  assert.deepEqual(lab.combo, [5, 5]);
  assert.ok(!lab.seen.has('reached'));
  assert.match(VECTOR_MISSION.steps[2].why!({ lab }), /along one line/);
  // Now reach it properly, then go back to that line: it passes through the target, so the lab
  // must not claim the target is out of reach, and trying s and t there proves nothing.
  lab.set('bx', 4); lab.set('by', 0); lab.set('s', 5); lab.set('t', 0);
  assert.ok(lab.seen.has('reached'));
  lab.set('bx', 2); lab.set('by', 2); lab.set('t', 7);
  assert.equal(lab.targetReachable, true);
  assert.ok(!lab.seen.has('stuck-on-a-line'));
  // A zero vector with a real one is not "two arrows along one line".
  lab.set('bx', 0); lab.set('by', 0); lab.set('t', 3);
  assert.ok(!lab.seen.has('stuck-on-a-line'));
  assert.throws(() => lab.set('ax', NaN), /not a number/);
});

test('Vector Lab: any right angle counts, including with decimals', () => {
  const lab = new VectorLab();
  lab.set('ax', 0.5); lab.set('ay', 2); lab.set('bx', -4); lab.set('by', 1);
  assert.ok(lab.seen.has('perpendicular'));
});

test('Vector Lab: states passed through while typing do not tick later steps early', () => {
  const s = VECTOR_MISSION.setup(), lab = s.lab;
  // Typing b = (6, 2) before anything else: same way as a, and stuck on a line, but step 1 is not done.
  lab.set('bx', 6); lab.set('by', 2); lab.set('s', 2);
  assert.equal(lab.seen.size, 0);
  assert.equal(ticked(VECTOR_MISSION, s), 0);
});

test('Vector Lab: very short arrows are judged by their directions, not their size', () => {
  // Review finding M3-20. The lab compared the cross product with a fixed 1e-9, so after
  // step 3, a = (0.00001, 0) and b = (0, 0.00001), which are at right angles, were reported
  // as lying along one line with the target out of reach, and changing s ticked step 4.
  const s = VECTOR_MISSION.setup(), lab = s.lab;
  lab.set('bx', -1); lab.set('by', 3);
  lab.set('bx', 6); lab.set('by', 2);
  lab.set('bx', 1); lab.set('by', 2); lab.set('t', 2);
  assert.equal(ticked(VECTOR_MISSION, s), 3);
  lab.set('ax', 0.00001); lab.set('ay', 0); lab.set('bx', 0); lab.set('by', 0.00001); lab.set('s', 3);
  assert.equal(lab.independent, true, 'two short arrows at a right angle span the plane');
  assert.equal(lab.targetReachable, true);
  assert.ok(!lab.seen.has('stuck-on-a-line'));
  assert.equal(ticked(VECTOR_MISSION, s), 3);
  // Short arrows that really do lie along one line still count, on a line that misses the target.
  lab.set('bx', 0.00002); lab.set('by', 0); lab.set('s', 4);
  assert.equal(lab.independent, false);
  assert.equal(lab.targetReachable, false);
  assert.equal(ticked(VECTOR_MISSION, s), 4);
  // The same fixed tolerance took two short arrows at 45 degrees for a right angle.
  const short = new VectorLab();
  short.set('ax', 0.00001); short.set('ay', 0); short.set('bx', 0.00001); short.set('by', 0.00001);
  assert.ok(!short.seen.has('perpendicular'));
  short.set('bx', 0);
  assert.ok(short.seen.has('perpendicular'));
});

// ---- matrices -------------------------------------------------------------------

test('Matrix Lab: the intended route passes every step', () => {
  const s = MATRIX_MISSION.setup(), lab = s.lab;
  lab.observe();
  assert.equal(ticked(MATRIX_MISSION, s), 0);
  lab.setA(0, 0, 0); lab.setA(0, 1, -1); lab.setA(1, 0, 1); lab.setA(1, 1, 0);
  assert.equal(ticked(MATRIX_MISSION, s), 1);
  lab.load('a', [[1, 1], [0, 1]]);
  assert.equal(ticked(MATRIX_MISSION, s), 2);
  lab.load('a', [[1, 2], [2, 4]]);
  assert.equal(ticked(MATRIX_MISSION, s), 3);
  lab.load('a', [[0, -1], [1, 0]]);
  assert.equal(ticked(MATRIX_MISSION, s), 3, 'having a pair that differs is not enough: the learner has to look at both orders');
  lab.swapOrder();
  assert.equal(ticked(MATRIX_MISSION, s), 4);
  whys(MATRIX_MISSION, s);
});

test('Matrix Lab: wrong answers are refused', () => {
  const lab = new MatrixLab();
  // Clockwise, the usual slip.
  lab.load('a', [[0, 1], [-1, 0]]);
  assert.ok(!lab.seen.has('quarter-turn'));
  assert.match(MATRIX_MISSION.steps[0].why!({ lab }), /clockwise/);
  // A half turn is not a quarter turn.
  lab.load('a', [[-1, 0], [0, -1]]);
  assert.ok(!lab.seen.has('quarter-turn'));
  // Typed one cell at a time, the quarter turn passes through a flat matrix. That must not count as step 3.
  lab.load('a', [[1, 0], [0, 1]]);
  lab.setA(0, 0, 0);
  assert.equal(lab.seen.size, 0);
  lab.setA(0, 1, -1); lab.setA(1, 0, 1); lab.setA(1, 1, 0);
  assert.deepEqual([...lab.seen], ['quarter-turn']);
  // The identity and a stretch are not shears. Nor is a shear the other way up, which moves (1, 0).
  for (const m of [[[1, 0], [0, 1]], [[2, 0], [0, 1]], [[1, 0], [1, 1]]]) { lab.load('a', m); assert.ok(!lab.seen.has('shear'), JSON.stringify(m)); }
  lab.load('a', [[1, -2.5], [0, 1]]);
  assert.ok(lab.seen.has('shear'), 'a shear of any size, either way, counts');
  // All zeros flattens everything to a point, which the step rules out.
  lab.load('a', [[0, 0], [0, 0]]);
  assert.ok(!lab.seen.has('flat'));
  lab.load('a', [[3, 0], [0, 0]]);
  assert.ok(lab.seen.has('flat'));
  // Swapping the order of two that commute shows nothing.
  lab.load('a', [[2, 0], [0, 2]]);
  lab.swapOrder(); lab.swapOrder();
  assert.ok(!lab.seen.has('order-matters'));
  assert.match(MATRIX_MISSION.steps[3].why!({ lab }), /same result/);
});

test('Matrix Lab: "both" is the later matrix on the left', () => {
  const lab = new MatrixLab();
  lab.load('a', [[0, -1], [1, 0]]);
  // A (turn) first, then B (mirror): the point (1, 0) goes to (0, 1), then to (0, -1).
  assert.deepEqual(lab.both, [[0, -1], [-1, 0]]);
  lab.swapOrder();
  // B first, then A: (1, 0) stays, then turns to (0, 1).
  assert.deepEqual(lab.both, [[0, 1], [1, 0]]);
});

// ---- ratings --------------------------------------------------------------------

test('Ratings Lab: the intended route passes every step', () => {
  const s = RATINGS_MISSION.setup(), lab = s.lab;
  assert.equal(ticked(RATINGS_MISSION, s), 0);
  lab.setK(1);
  assert.equal(ticked(RATINGS_MISSION, s), 1);
  lab.setK(2);
  assert.equal(lab.smallest, 2);
  assert.equal(ticked(RATINGS_MISSION, s), 2);
  // The hint's edit: Fay gives Tears in Rain 5 stars.
  lab.rate(5, 2, 5);
  assert.equal(lab.smallest, 3);
  assert.equal(ticked(RATINGS_MISSION, s), 2, 'still showing 2 patterns, which is no longer enough');
  assert.match(RATINGS_MISSION.steps[2].why!(s), /now needs 3/);
  lab.setK(3);
  assert.equal(ticked(RATINGS_MISSION, s), 3);
});

test('Ratings Lab: wrong answers are refused', () => {
  // Keeping everything is within tolerance, and is not the fewest.
  let s = RATINGS_MISSION.setup();
  s.lab.setK(1); s.lab.setK(5); s.lab.setK(4); s.lab.setK(3);
  assert.equal(ticked(RATINGS_MISSION, s), 1);
  assert.match(RATINGS_MISSION.steps[1].why!(s), /so do fewer/);
  // An edit that the two patterns absorb does not finish step 3: Ana's Robot Wedding from 3 to 4.
  s = RATINGS_MISSION.setup();
  s.lab.setK(1); s.lab.setK(2);
  s.lab.rate(0, 4, 4);
  assert.equal(s.lab.smallest, 2);
  s.lab.setK(2); s.lab.setK(3);
  assert.equal(ticked(RATINGS_MISSION, s), 2);
  assert.match(RATINGS_MISSION.steps[2].why!(s), /still needs only 2/);
  assert.throws(() => s.lab.rate(0, 0, 6), /1 to 5/);
  assert.throws(() => s.lab.setK(6), /0 to 5/);
  // Reset puts the original table back.
  s.lab.reset();
  assert.deepEqual(s.lab.table, RATINGS);
  assert.equal(s.lab.edited, false);
});

test('Ratings Lab: editing recomputes the decomposition instead of reusing the old one', () => {
  const lab = new RatingsLab();
  const before = lab.svd.s[0];
  lab.rate(5, 2, 5);
  assert.notEqual(lab.svd.s[0], before);
  lab.setK(5);
  assert.ok(lab.worst < 1e-9, 'all five patterns rebuild the edited table too');
});

// ---- slopes ---------------------------------------------------------------------

test('Slope Lab: the intended route passes every step', () => {
  const s = SLOPE_MISSION.setup(), lab = s.lab;
  lab.observe();
  assert.equal(ticked(SLOPE_MISSION, s), 0);
  lab.setH(2);
  assert.equal(ticked(SLOPE_MISSION, s), 0, 'h = 0.01 is off by 0.01, not close enough');
  lab.setH(3);
  assert.equal(ticked(SLOPE_MISSION, s), 1);
  for (let i = 4; i <= 12; i++) lab.setH(i);
  assert.equal(ticked(SLOPE_MISSION, s), 1, 'down to 1e-12 the answer is still within 0.001');
  lab.setH(13);
  assert.equal(ticked(SLOPE_MISSION, s), 2);
  lab.setCurve('cubic'); lab.setX(2); lab.setH(2);
  assert.equal(ticked(SLOPE_MISSION, s), 2, 'forward difference at h = 0.01 is off by 0.06');
  lab.setMethod('central');
  assert.equal(ticked(SLOPE_MISSION, s), 3);
  lab.setX(1);
  assert.equal(ticked(SLOPE_MISSION, s), 4);
  whys(SLOPE_MISSION, s);
});

test('Slope Lab: wrong answers are refused, and an undefined point is not a reading', () => {
  const s = SLOPE_MISSION.setup(), lab = s.lab;
  // Step 3 by shrinking h instead of changing method.
  lab.setH(3); lab.setH(13);
  lab.setCurve('cubic'); lab.setX(2); lab.setH(5);
  assert.equal(ticked(SLOPE_MISSION, s), 2);
  assert.match(SLOPE_MISSION.steps[2].why!(s), /0\.01 or larger/);
  // Step 4 at a point that is nearly flat but not flat.
  lab.setH(2); lab.setMethod('central'); lab.setX(0.75);
  assert.equal(ticked(SLOPE_MISSION, s), 3);
  lab.setX(-1);
  assert.equal(ticked(SLOPE_MISSION, s), 4, 'either flat spot counts');
  // 1 / x at 0 has no value: nothing is recorded, and nothing is shown as a number.
  const before = lab.looks.length;
  lab.setCurve('recip'); lab.setX(0);
  assert.equal(lab.defined, false);
  assert.equal(lab.looks.length, before + 1, 'only the look at x = -1 on 1 / x, before x moved to 0');
  assert.throws(() => lab.setH(16), /no such step/);
  assert.throws(() => lab.setCurve('tan'), /no curve/);
});

// ---- slices ---------------------------------------------------------------------

test('Slice Lab: the intended route passes every step', () => {
  const s = SLICE_MISSION.setup(), lab = s.lab;
  lab.observe();
  assert.equal(ticked(SLICE_MISSION, s), 0);
  lab.setN(SLICE_COUNTS.indexOf(4));
  assert.equal(ticked(SLICE_MISSION, s), 1);
  assert.ok(lab.estimate < lab.exact, 'left edges under a rising curve fall short');
  lab.setN(SLICE_COUNTS.indexOf(128));
  assert.equal(ticked(SLICE_MISSION, s), 1);
  lab.setN(SLICE_COUNTS.indexOf(256));
  assert.equal(ticked(SLICE_MISSION, s), 2);
  lab.setN(SLICE_COUNTS.indexOf(8));
  assert.equal(ticked(SLICE_MISSION, s), 2);
  lab.setRule('midpoint');
  assert.equal(ticked(SLICE_MISSION, s), 3);
  lab.setCurve('recip');
  assert.equal(ticked(SLICE_MISSION, s), 3);
  lab.setN(SLICE_COUNTS.indexOf(32));
  assert.equal(ticked(SLICE_MISSION, s), 4);
  whys(SLICE_MISSION, s);
});

test('Slice Lab: wrong answers are refused', () => {
  const s = SLICE_MISSION.setup(), lab = s.lab;
  // Getting within 0.1 by switching rule does not do the left-edge step.
  lab.setN(SLICE_COUNTS.indexOf(4)); lab.setRule('midpoint'); lab.setN(SLICE_COUNTS.indexOf(16));
  assert.equal(ticked(SLICE_MISSION, s), 1);
  assert.match(SLICE_MISSION.steps[1].why!(s), /Left edge/);
  // The right-edge rule at 8 slices is as bad as the left: step 3 needs a better rule, not a different edge.
  lab.setRule('left'); lab.setN(SLICE_COUNTS.indexOf(256));
  lab.setN(SLICE_COUNTS.indexOf(8)); lab.setRule('right');
  assert.equal(ticked(SLICE_MISSION, s), 2);
  // Trapezoid is a right answer too.
  lab.setRule('trapezoid');
  assert.equal(ticked(SLICE_MISSION, s), 3);
  assert.throws(() => lab.setN(99), /no such slice count/);
});

// ---- knobs ----------------------------------------------------------------------

test('Knob Lab: the intended route passes every step', () => {
  const s = KNOB_MISSION.setup(), lab = s.lab;
  assert.equal(ticked(KNOB_MISSION, s), 0);
  assert.throws(() => lab.backOne(), /run forward first/);
  lab.runForward();
  assert.equal(ticked(KNOB_MISSION, s), 1);
  assert.ok(Math.abs(lab.nudge('w') - -20) < 1e-9);
  assert.equal(ticked(KNOB_MISSION, s), 1);
  assert.ok(Math.abs(lab.nudge('b') - -10) < 1e-9);
  assert.equal(ticked(KNOB_MISSION, s), 2);
  for (let i = 0; i < 5; i++) { assert.equal(lab.backOne(), true); assert.equal(ticked(KNOB_MISSION, s), 2); }
  assert.equal(lab.backOne(), true);
  assert.equal(lab.backOne(), false, 'there are six links and no seventh');
  assert.equal(ticked(KNOB_MISSION, s), 3);
  for (let i = 0; i < 5; i++) lab.stepDown(0.05);
  assert.equal(ticked(KNOB_MISSION, s), 3, 'five steps leaves the loss at 0.024');
  lab.stepDown(0.05);
  assert.equal(ticked(KNOB_MISSION, s), 4);
  lab.reset();
  for (let i = 0; i < 2; i++) lab.stepDown(0.25);
  assert.equal(ticked(KNOB_MISSION, s), 4);
  lab.stepDown(0.25);
  assert.equal(ticked(KNOB_MISSION, s), 5);
  whys(KNOB_MISSION, s);
  assert.equal(NUDGE, 0.001);
});

test('Knob Lab: wrong answers are refused', () => {
  const s = KNOB_MISSION.setup(), lab = s.lab;
  lab.runForward();
  // Nudging the same knob twice is not both knobs.
  lab.nudge('w'); lab.nudge('w');
  assert.equal(ticked(KNOB_MISSION, s), 1);
  // A step between the two nudges means they describe different settings.
  lab.stepDown(0.01); lab.nudge('b');
  assert.equal(ticked(KNOB_MISSION, s), 1);
  lab.nudge('w');
  assert.equal(ticked(KNOB_MISSION, s), 2);
  lab.runForward();
  for (let i = 0; i < 6; i++) lab.backOne();
  // The rate that bounces forever never gets under 0.01 and never grows.
  lab.reset();
  for (let i = 0; i < 10; i++) lab.stepDown(0.2);
  assert.equal(ticked(KNOB_MISSION, s), 3);
  // Growing twice, then a reset, then once more is not three in a row.
  lab.reset(); lab.stepDown(0.05); lab.stepDown(0.05); lab.stepDown(0.05); lab.stepDown(0.05); lab.stepDown(0.05); lab.stepDown(0.05);
  assert.equal(ticked(KNOB_MISSION, s), 4);
  lab.reset(); lab.stepDown(0.3); lab.stepDown(0.3); lab.reset(); lab.stepDown(0.3);
  assert.equal(ticked(KNOB_MISSION, s), 4);
  assert.throws(() => lab.stepDown(0), /above zero/);
  assert.throws(() => lab.stepDown(NaN), /above zero/);
});

test('Knob Lab: a step invalidates the old backward numbers, so they cannot be read against new knobs', () => {
  const lab = new KnobLab();
  lab.runForward(); lab.nudge('w');
  for (let i = 0; i < 6; i++) lab.backOne();
  lab.stepDown(0.05);
  assert.equal(lab.backDone, 0);
  assert.deepEqual(lab.nudged, {});
  assert.equal(lab.ranForward, false);
  assert.deepEqual(lab.history, [25, 6.25]);
});

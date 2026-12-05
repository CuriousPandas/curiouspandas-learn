// Vectors, matrices and row reduction, held to answers that can be worked on
// paper: 3-4-5 triangles, quarter turns, exact fractions. Nothing here compares
// the code with itself.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  add, angleDeg, bezier, cosine, det2, dot, fStr, identity, inverse2, lerp, matEqual, matMul, matVec, norm, project, rotation, rowReduce, scale, show, showVec, sub, transpose,
} from '../src/lib/math/linalg.ts';

const close = (a: number, b: number, eps = 1e-12) => assert.ok(Math.abs(a - b) <= eps, `${a} vs ${b}`);

test('vector arithmetic on small whole numbers', () => {
  assert.deepEqual(add([3, 1], [1, 2]), [4, 3]);
  assert.deepEqual(sub([3, 1], [1, 2]), [2, -1]);
  assert.deepEqual(scale(2, [3, 1]), [6, 2]);
  assert.equal(dot([3, 1], [1, 2]), 5);
  assert.equal(norm([3, 4]), 5);
  assert.throws(() => add([1, 2], [1, 2, 3]), /different sizes/);
});

test('angles: right angle, same way, opposite, and 45 degrees', () => {
  assert.equal(dot([3, 1], [-1, 3]), 0);
  close(angleDeg([3, 1], [-1, 3]), 90);
  // Not exactly 1 in floating point (it is 0.9999999999999998), which is why the lab
  // compares with a tolerance and shows it through show().
  close(cosine([3, 1], [6, 2]), 1, 1e-15);
  assert.equal(show(cosine([3, 1], [6, 2]), 3), '1');
  // The angle comes out as about a millionth of a degree, because acos is steep near 1. Shown, it is 0.
  close(angleDeg([3, 1], [6, 2]), 0, 1e-5);
  assert.equal(show(angleDeg([3, 1], [6, 2]), 1), '0');
  close(cosine([3, 1], [-3, -1]), -1);
  close(angleDeg([1, 0], [1, 1]), 45);
  // 3-4-5 and 4-3-5: cosine 24/25.
  close(cosine([3, 4], [4, 3]), 24 / 25);
});

test('the zero vector has no direction: its cosine is undefined, not 0 and not 1', () => {
  assert.ok(Number.isNaN(cosine([0, 0], [1, 2])));
  assert.equal(show(cosine([0, 0], [1, 2])), 'undefined');
});

test('cosine never leaves -1..1, so the angle is never NaN from rounding alone', () => {
  for (let i = 1; i < 200; i++) {
    const v = [i * 0.1, i * 0.3, i * 0.7];
    const c = cosine(v, scale(3, v));
    assert.ok(c <= 1 && c >= -1);
    assert.ok(!Number.isNaN(angleDeg(v, scale(3, v))));
  }
});

test('projection: the shadow of (3, 4) on the x axis is (3, 0), and what is left over is at right angles', () => {
  assert.deepEqual(project([3, 4], [1, 0]), [3, 0]);
  assert.deepEqual(project([3, 4], [5, 0]), [3, 0], 'the length of b does not matter');
  const a = [2, 3], b = [4, 1];
  const p = project(a, b);
  close(dot(sub(a, p), b), 0, 1e-12);
  // 11/17 of b.
  close(p[0], 44 / 17); close(p[1], 11 / 17);
  assert.throws(() => project([1, 2], [0, 0]), /zero vector/);
});

test('mixing two points, and a Bezier curve as repeated mixing', () => {
  assert.deepEqual(lerp([0, 0], [4, 2], 0.5), [2, 1]);
  assert.deepEqual(lerp([0, 0], [4, 2], 0), [0, 0]);
  assert.deepEqual(lerp([0, 0], [4, 2], 1), [4, 2]);
  const pts = [[0, 0], [2, 4], [4, 0]];
  assert.deepEqual(bezier(pts, 0), [0, 0]);
  assert.deepEqual(bezier(pts, 1), [4, 0]);
  // Halfway: mix (0,0),(2,4) to (1,2); mix (2,4),(4,0) to (3,2); mix those to (2,2).
  assert.deepEqual(bezier(pts, 0.5), [2, 2]);
  // Against the closed form (1-t)^2 P0 + 2t(1-t) P1 + t^2 P2 at many t.
  for (let i = 0; i <= 20; i++) {
    const t = i / 20, got = bezier(pts, t);
    close(got[0], (1 - t) ** 2 * 0 + 2 * t * (1 - t) * 2 + t * t * 4);
    close(got[1], 2 * t * (1 - t) * 4);
  }
});

test('a matrix sends (1, 0) and (0, 1) to its columns, and everything else follows', () => {
  const m = [[2, 1], [0, 3]];
  assert.deepEqual(matVec(m, [1, 0]), [2, 0]);
  assert.deepEqual(matVec(m, [0, 1]), [1, 3]);
  // (4, 5) = 4 of the first column plus 5 of the second.
  assert.deepEqual(matVec(m, [4, 5]), add(scale(4, [2, 0]), scale(5, [1, 3])));
  assert.deepEqual(matVec(m, [4, 5]), [13, 15]);
});

test('quarter turns are exact, and four of them is the identity', () => {
  const q = rotation(90);
  assert.deepEqual(q, [[0, -1], [1, 0]]);
  assert.deepEqual(matVec(q, [1, 0]), [0, 1]);
  assert.deepEqual(matVec(q, [0, 1]), [-1, 0]);
  assert.deepEqual(matMul(matMul(q, q), matMul(q, q)), identity(2));
  assert.deepEqual(rotation(-90), [[0, 1], [-1, 0]]);
  const r = rotation(30);
  close(det2(r), 1);
  close(r[0][0], Math.sqrt(3) / 2); close(r[1][0], 0.5);
});

test('matrix multiplication: the worked example, and order matters', () => {
  assert.deepEqual(matMul([[1, 2], [3, 4]], [[5, 6], [7, 8]]), [[19, 22], [43, 50]]);
  const turn = rotation(90), mirror = [[1, 0], [0, -1]];
  // Turn first, then mirror, is mirror times turn.
  assert.deepEqual(matMul(mirror, turn), [[0, -1], [-1, 0]]);
  assert.deepEqual(matMul(turn, mirror), [[0, 1], [1, 0]]);
  assert.ok(!matEqual(matMul(mirror, turn), matMul(turn, mirror)));
  // Following a point through both steps agrees with the single product.
  assert.deepEqual(matVec(mirror, matVec(turn, [2, 1])), matVec(matMul(mirror, turn), [2, 1]));
  assert.throws(() => matMul([[1, 2, 3]], [[1, 2]]), /cannot multiply/);
});

test('determinant is the area factor, and zero means no inverse', () => {
  assert.equal(det2([[2, 0], [0, 3]]), 6);
  assert.equal(det2([[1, 1], [0, 1]]), 1);
  assert.equal(det2([[1, 0], [0, -1]]), -1);
  assert.equal(det2([[1, 2], [2, 4]]), 0);
  assert.equal(inverse2([[1, 2], [2, 4]]), null);
  const m = [[2, 1], [1, 3]], inv = inverse2(m)!;
  assert.ok(matEqual(matMul(m, inv), identity(2), 1e-15));
  assert.deepEqual(inv, [[3 / 5, -1 / 5], [-1 / 5, 2 / 5]]);
  assert.deepEqual(transpose([[1, 2, 3], [4, 5, 6]]), [[1, 4], [2, 5], [3, 6]]);
});

test('row reduction: the lesson\'s two-equation example, step by step in exact fractions', () => {
  // 2x + y = 5, x + 3y = 10. By substitution: x = 1, y = 3.
  const { steps, solution } = rowReduce([[2, 1, 5], [1, 3, 10]]);
  assert.deepEqual(steps.map((s) => s.op), ['Start', 'Divide R1 by 2', 'Subtract R1 from R2', 'Divide R2 by 5/2', 'Subtract 1/2 times R2 from R1']);
  assert.deepEqual(steps.at(-1)!.rows.map((r) => r.map(fStr)), [['1', '0', '1'], ['0', '1', '3']]);
  assert.deepEqual(steps[2].rows.map((r) => r.map(fStr)), [['1', '1/2', '5/2'], ['0', '5/2', '15/2']]);
  assert.equal(solution.kind, 'unique');
  assert.deepEqual(solution.kind === 'unique' && solution.x.map(fStr), ['1', '3']);
});

test('row reduction: three unknowns with a fractional answer, checked by putting the answer back', () => {
  const a = [[2, 1, -1], [-3, -1, 2], [-2, 1, 2]], b = [8, -11, -3];
  const { solution } = rowReduce(a.map((row, i) => [...row, b[i]]));
  assert.deepEqual(solution.kind === 'unique' && solution.x.map(fStr), ['2', '3', '-1']);
  const third = rowReduce([[3, 0, 1], [0, 3, 2]]);
  assert.deepEqual(third.solution.kind === 'unique' && third.solution.x.map(fStr), ['1/3', '2/3']);
});

test('row reduction says when there is no answer, and when there are many', () => {
  // Parallel lines: x + y = 1 and x + y = 2.
  assert.equal(rowReduce([[1, 1, 1], [1, 1, 2]]).solution.kind, 'none');
  // The same line twice.
  assert.equal(rowReduce([[1, 1, 1], [2, 2, 2]]).solution.kind, 'many');
  // A zero in the pivot position needs a swap.
  const swapped = rowReduce([[0, 1, 2], [1, 0, 3]]);
  assert.equal(swapped.steps[1].op, 'Swap R1 and R2');
  assert.deepEqual(swapped.solution.kind === 'unique' && swapped.solution.x.map(fStr), ['3', '2']);
  assert.throws(() => rowReduce([[0.5, 1, 2]]), /whole numbers/);
});

test('show() rounds on purpose: two places, no trailing zeros, never -0', () => {
  assert.equal(show(1 / 3), '0.33');
  assert.equal(show(2 / 3), '0.67');
  assert.equal(show(2), '2');
  assert.equal(show(2.5), '2.5');
  assert.equal(show(-0), '0');
  assert.equal(show(-0.001), '0');
  assert.equal(show(6.123233995736766e-17), '0');
  assert.equal(show(Math.SQRT2, 3), '1.414');
  assert.equal(show(0.1 + 0.2), '0.3');
  assert.equal(showVec([0.1 + 0.2, -0]), '(0.3, 0)');
  assert.equal(show(Infinity), 'infinity');
});

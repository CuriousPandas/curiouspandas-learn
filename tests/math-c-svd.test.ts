// An SVD has properties that pin it down without trusting any other program:
// it must rebuild the table, its directions must be at right angles and of
// length 1, its strengths must be sorted and non-negative, and cutting it to k
// patterns must leave exactly the error the dropped strengths predict
// (Eckart-Young). Those are checked on the lab's table, on matrices whose
// singular values can be worked on paper, and on seeded random ones. Eigenvectors
// and PageRank are held to hand-solvable cases.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { column, dot, matMul, matVec, norm, transpose, type Mat } from '../src/lib/math/linalg.ts';
import {
  FILMS, PEOPLE, RATINGS, eigenvalues2, energy, frobenius, googleMatrix, maxAbsDiff, pageRank, powerIteration, rankK, smallestRankWithin, storedNumbers, svd,
} from '../src/lib/math/svd.ts';
import { rng } from '../src/lib/nn/mlp.ts';

const close = (a: number, b: number, eps = 1e-10, msg = '') => assert.ok(Math.abs(a - b) <= eps, `${msg} ${a} vs ${b}`);

function checkSvd(a: Mat, label: string) {
  const d = svd(a), r = Math.min(a.length, a[0].length);
  assert.equal(d.s.length, r, label);
  assert.equal(d.u.length, a.length); assert.equal(d.v.length, a[0].length);
  // Sorted, never negative.
  d.s.forEach((x, i) => { assert.ok(x >= 0); if (i) assert.ok(d.s[i - 1] >= x - 1e-12, `${label}: strengths out of order`); });
  // Rebuilds the table.
  close(maxAbsDiff(a, rankK(d, r)), 0, 1e-10, `${label}: reconstruction`);
  // Directions at right angles, each of length 1 (zero-strength patterns have a zero U column by design).
  for (let i = 0; i < r; i++) for (let j = i; j < r; j++) {
    const live = d.s[i] > 0 && d.s[j] > 0;
    if (live) close(dot(column(d.u, i), column(d.u, j)), i === j ? 1 : 0, 1e-10, `${label}: U ${i},${j}`);
    close(dot(column(d.v, i), column(d.v, j)), i === j ? 1 : 0, 1e-10, `${label}: V ${i},${j}`);
  }
  // A v = s u, the defining relation, pattern by pattern.
  for (let k = 0; k < r; k++) {
    const av = matVec(a, column(d.v, k));
    av.forEach((x, i) => close(x, d.s[k] * d.u[i][k], 1e-10, `${label}: A v${k}`));
  }
  // Eckart-Young: the rank-k error is exactly the root sum of squares of what was dropped.
  for (let k = 0; k <= r; k++) close(frobenius(a, rankK(d, k)), Math.sqrt(d.s.slice(k).reduce((t, x) => t + x * x, 0)), 1e-9, `${label}: rank ${k} error`);
  return d;
}

test('SVD of matrices whose answer can be worked on paper', () => {
  // A diagonal matrix's strengths are its entries, largest first.
  assert.deepEqual(svd([[3, 0], [0, 2]]).s, [3, 2]);
  assert.deepEqual(svd([[2, 0], [0, 3]]).s, [3, 2]);
  // [[3, 0], [4, 5]]: A-transpose A is [[25, 20], [20, 25]], eigenvalues 45 and 5.
  const d = checkSvd([[3, 0], [4, 5]], 'paper');
  close(d.s[0], Math.sqrt(45)); close(d.s[1], Math.sqrt(5));
  close(Math.abs(d.v[0][0]), Math.SQRT1_2); close(Math.abs(d.v[1][0]), Math.SQRT1_2);
  // Every row the same: one pattern, strength sqrt(rows * |row|^2).
  const one = checkSvd([[1, 2], [1, 2], [1, 2]], 'rank one');
  close(one.s[0], Math.sqrt(15)); assert.equal(one.s[1], 0);
  // A rotation stretches nothing.
  const rot = svd([[0, -1], [1, 0]]);
  close(rot.s[0], 1); close(rot.s[1], 1);
  // The product of the strengths is the size of the determinant.
  close(d.s[0] * d.s[1], 15);
});

test('SVD holds its defining properties on tall, wide, rank-deficient and random tables', () => {
  checkSvd([[1, 2], [3, 4], [5, 6]], 'tall');
  checkSvd([[1, 2, 3], [4, 5, 6]], 'wide');
  checkSvd([[1, 2, 3], [2, 4, 6], [1, 1, 1]], 'rank 2 of 3');
  checkSvd([[0, 0], [0, 0]], 'all zeros');
  const r = rng(11);
  for (let trial = 0; trial < 60; trial++) {
    const m = 1 + Math.floor(r() * 7), n = 1 + Math.floor(r() * 7);
    checkSvd(Array.from({ length: m }, () => Array.from({ length: n }, () => Math.round((r() * 10 - 5) * 100) / 100)), `random ${m}x${n} #${trial}`);
  }
});

test('singular values are the square roots of the eigenvalues of A-transpose A', () => {
  const a = [[3, 0], [4, 5]];
  const ata = matMul(transpose(a), a);
  assert.deepEqual(ata, [[25, 20], [20, 25]]);
  assert.deepEqual(eigenvalues2(ata), [45, 5]);
  const d = svd(a);
  close(d.s[0] ** 2, 45); close(d.s[1] ** 2, 5);
});

test('the same pattern never flips sign between runs: the largest film-side entry is positive', () => {
  const d = svd(RATINGS);
  for (let k = 0; k < d.s.length; k++) {
    const col = column(d.v, k);
    const big = col.reduce((b, x) => (Math.abs(x) > Math.abs(b) ? x : b), 0);
    assert.ok(big > 0, `pattern ${k}`);
  }
  assert.deepEqual(svd(RATINGS), d);
});

test('the lab\'s ratings table: the numbers the lesson quotes', () => {
  assert.equal(RATINGS.length, PEOPLE.length); assert.equal(RATINGS[0].length, FILMS.length);
  assert.ok(RATINGS.flat().every((x) => Number.isInteger(x) && x >= 1 && x <= 5));
  const d = checkSvd(RATINGS, 'ratings');
  assert.deepEqual(d.s.map((x) => x.toFixed(2)), ['16.68', '7.10', '1.37', '0.93', '0.70']);
  // Worst miss in any cell, for each number of patterns kept.
  assert.deepEqual([0, 1, 2, 3, 4, 5].map((k) => maxAbsDiff(RATINGS, rankK(d, k)).toFixed(2)), ['5.00', '2.17', '0.72', '0.56', '0.30', '0.00']);
  assert.equal(smallestRankWithin(RATINGS, 1), 2);
  // Share of the table's squared size.
  assert.deepEqual([1, 2].map((k) => (energy(d, k) * 100).toFixed(1)), ['83.9', '99.0']);
  assert.equal(storedNumbers(6, 5, 2), 24);
  assert.equal(storedNumbers(6, 5, 5), 60);
});

test('what the two strongest patterns in the ratings mean', () => {
  const d = svd(RATINGS);
  // Pattern 1: everyone and every film on the same side. It is "how high the scores run".
  assert.ok(column(d.u, 0).every((x) => x > 0) && column(d.v, 0).every((x) => x > 0));
  // Pattern 2: action films one way, romances the other, Robot Wedding in the middle.
  const film = column(d.v, 1);
  assert.ok(Math.sign(film[0]) === Math.sign(film[1]) && Math.sign(film[2]) === Math.sign(film[3]) && Math.sign(film[0]) !== Math.sign(film[2]));
  assert.ok(Math.abs(film[4]) < 0.01);
  // And the people split the same way: Ana and Ben with the action films, Chi and Dev with the romances.
  const who = column(d.u, 1);
  assert.ok(Math.sign(who[0]) === Math.sign(film[0]) && Math.sign(who[1]) === Math.sign(film[0]));
  assert.ok(Math.sign(who[2]) === Math.sign(film[2]) && Math.sign(who[3]) === Math.sign(film[2]));
  assert.ok(Math.abs(who[4]) < 0.01 && Math.abs(who[5]) < 0.02, 'Eli and Fay take no side');
});

test('Funk\'s arithmetic from the Netflix Prize post: 40 aspects for 17K films and 500K people', () => {
  assert.equal(40 * (17_000 + 500_000), 20_680_000);     // "about 20M"
  assert.equal(17_000 * 500_000, 8_500_000_000);         // "8.5B"
  assert.ok(Math.abs(8_500_000_000 / 20_680_000 - 411) < 1); // "400 times less"
  assert.equal(8_500_000_000 / 100_000_000, 85);         // "one in eighty five"
});

test('eigenvalues of [[2, 1], [1, 2]] are 3 and 1, and power iteration finds the 3', () => {
  const a = [[2, 1], [1, 2]];
  assert.deepEqual(eigenvalues2(a), [3, 1]);
  assert.deepEqual(matVec(a, [1, 1]), [3, 3]);
  assert.deepEqual(matVec(a, [1, -1]), [1, -1]);
  const steps = powerIteration(a, [1, 0], 40);
  close(steps.at(-1)!.stretch, 3, 1e-12);
  close(steps.at(-1)!.v[0], Math.SQRT1_2, 1e-9); close(steps.at(-1)!.v[1], Math.SQRT1_2, 1e-9);
  // The first few steps the lesson prints.
  assert.deepEqual(steps.slice(0, 4).map((s) => s.stretch.toFixed(3)), ['2.000', '2.800', '2.976', '2.997']);
  assert.throws(() => powerIteration(a, [0, 0], 3), /not all zeros/);
});

test('a quarter turn has no real eigenvector, and a negative eigenvalue is reported with its sign', () => {
  assert.equal(eigenvalues2([[0, -1], [1, 0]]), null);
  const flip = powerIteration([[-2, 0], [0, 1]], [1, 1], 30);
  close(flip.at(-1)!.stretch, -2, 1e-6);
});

test('PageRank on a four-page web: sums to 1, matches the fixed point, and is an eigenvector with eigenvalue 1', () => {
  // 0 links to 1 and 2; 1 links to 2; 2 links to 0; 3 links to 2. Nobody links to 3.
  const links = [[1, 2], [2], [0], [2]];
  const history = pageRank(links, 0.85, 200);
  const r = history.at(-1)!;
  for (const step of history) close(step.reduce((a, b) => a + b, 0), 1, 1e-12, 'ranks add up to 1');
  // The first step, by arithmetic: page 3 gets only the random-jump share, 0.15 / 4.
  assert.deepEqual(history[1].map((x) => x.toFixed(5)), ['0.25000', '0.14375', '0.56875', '0.03750']);
  // Solved on paper: r3 = 0.0375; r1 = 0.0375 + 0.425 r0; r2 = 0.0375 + 0.425 r0 + 0.85 r1 + 0.85 r3; r0 = 0.0375 + 0.85 r2.
  const r3 = 0.0375;
  // Substituting: r2 = 0.0375 + 0.425 r0 + 0.85 (0.0375 + 0.425 r0) + 0.85 * 0.0375 = 0.10125 + 0.78625 r0, and r0 = 0.0375 + 0.85 r2.
  const r0 = (0.0375 + 0.85 * 0.10125) / (1 - 0.85 * 0.78625);
  const r1 = 0.0375 + 0.425 * r0, r2 = 0.10125 + 0.78625 * r0;
  [r0, r1, r2, r3].forEach((want, i) => close(r[i], want, 1e-12, `page ${i}`));
  assert.deepEqual(r.map((x) => x.toFixed(3)), ['0.373', '0.196', '0.394', '0.038']);
  // Eigenvector: multiplying by the matrix leaves it where it is.
  const g = googleMatrix(links, 0.85);
  matVec(g, r).forEach((x, i) => close(x, r[i], 1e-12));
  for (let j = 0; j < 4; j++) close(column(g, j).reduce((a, b) => a + b, 0), 1, 1e-12, 'each column shares out exactly 1');
  // And plain power iteration on that matrix lands on the same direction.
  const p = powerIteration(g, [1, 1, 1, 1], 200).at(-1)!;
  close(p.stretch, 1, 1e-9);
  const total = p.v.reduce((a, b) => a + b, 0);
  p.v.forEach((x, i) => close(x / total, r[i], 1e-9));
  assert.ok(norm(p.v) > 0);
});

test('PageRank: a page with no links out does not leak rank, and a bad link is refused', () => {
  const history = pageRank([[1], []], 0.85, 100);
  close(history.at(-1)!.reduce((a, b) => a + b, 0), 1, 1e-12);
  assert.throws(() => pageRank([[5]], 0.85, 1), /only 1 pages/);
});

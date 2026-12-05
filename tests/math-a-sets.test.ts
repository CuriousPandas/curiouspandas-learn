// The Relation Lab's engine against exhaustive ground truth. There are only 65,536
// relations on a four-element set, so every one is checked: each property against the
// same property computed a second way with boolean matrices, and the totals against the
// published counts (OEIS A000110, A001035, A006905). Then every grid the function tab can
// show, against the closed forms. Then the mission, played right and played wrong.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  antisymmetric, bijective, cartesian, classes, difference, fnOutputs, FN_INPUTS, FN_OUTPUT_SIZES, has, injective, intersection, isEquivalence, isFunction, isPartialOrder, isSubset, powerSet,
  reflexive, relation, RelationLab, REL_SET, sizeLimits, surjective, symmetric, toggle, transitive, union, type Pair, type Relation,
} from '../src/lib/math/sets.ts';
import { RELATION_MISSION } from '../src/lib/math/discrete-missions.ts';

const A = REL_SET;
const ALL_PAIRS: Pair[] = A.flatMap((a) => A.map((b): Pair => [a, b]));
const fromMask = (mask: number) => relation(A, A, ALL_PAIRS.filter((_, i) => (mask >> i) & 1));

// The second way: a relation as a 4 x 4 matrix of booleans.
const matrix = (r: Relation) => A.map((a) => A.map((b) => has(r, a, b)));
const mReflexive = (m: boolean[][]) => m.every((row, i) => row[i]);
const mSymmetric = (m: boolean[][]) => m.every((row, i) => row.every((v, j) => v === m[j][i]));
const mAntisymmetric = (m: boolean[][]) => m.every((row, i) => row.every((v, j) => i === j || !(v && m[j][i])));
// Transitive exactly when the matrix "squared" adds nothing new.
const mTransitive = (m: boolean[][]) => m.every((row, i) => row.every((_, j) => !m.some((_, k) => m[i][k] && m[k][j]) || m[i][j]));

test('all 65,536 relations on four elements: each property agrees with the matrix definition', () => {
  const totals = { reflexive: 0, symmetric: 0, antisymmetric: 0, transitive: 0, equivalence: 0, order: 0, twoClasses: 0 };
  for (let mask = 0; mask < 2 ** 16; mask++) {
    const r = fromMask(mask), m = matrix(r);
    const got = { r: reflexive(r).holds, s: symmetric(r).holds, a: antisymmetric(r).holds, t: transitive(r).holds };
    if (got.r !== mReflexive(m) || got.s !== mSymmetric(m) || got.a !== mAntisymmetric(m) || got.t !== mTransitive(m)) assert.fail(`relation ${mask} disagrees`);
    totals.reflexive += +got.r; totals.symmetric += +got.s; totals.antisymmetric += +got.a; totals.transitive += +got.t;
    assert.equal(isEquivalence(r), got.r && got.s && got.t);
    assert.equal(isPartialOrder(r), got.r && got.a && got.t);
    totals.equivalence += +isEquivalence(r); totals.order += +isPartialOrder(r);
    const cls = classes(r);
    assert.equal(cls !== null, isEquivalence(r));
    if (cls) {
      // The groups are a partition: every element in exactly one, and related exactly within a group.
      assert.deepEqual(cls.flat().sort(), A);
      for (const a of A) for (const b of A) assert.equal(has(r, a, b), cls.some((c) => c.includes(a) && c.includes(b)));
      totals.twoClasses += +(cls.length === 2);
    }
  }
  assert.deepEqual(totals, {
    reflexive: 2 ** 12, // the 12 off-diagonal pairs are free
    symmetric: 2 ** 10, // 4 diagonal pairs and 6 mirrored pairs
    antisymmetric: 2 ** 4 * 3 ** 6, // each mirrored pair: neither, one way, or the other
    transitive: 3994, // OEIS A006905
    equivalence: 15, // the Bell number B(4), OEIS A000110
    order: 219, // OEIS A001035
    twoClasses: 7, // ways to split 4 things into 2 groups
  });
});

test('when a property fails, the reason names a real witness', () => {
  const r = relation(A, A, [['1', '1'], ['2', '2'], ['3', '3'], ['4', '4'], ['1', '2'], ['2', '1'], ['2', '3'], ['3', '2']]);
  assert.equal(reflexive(r).holds, true);
  assert.equal(symmetric(r).holds, true);
  assert.deepEqual(transitive(r), { holds: false, why: '(1, 2) and (2, 3) are in, but (1, 3) is not.' });
  assert.deepEqual(antisymmetric(r), { holds: false, why: '(1, 2) and (2, 1) are both in, and 1 is not 2.' });
  assert.equal(classes(r), null);
  assert.deepEqual(reflexive(relation(A, A, [['1', '1']])), { holds: false, why: '(2, 2) is missing.' });
  assert.deepEqual(symmetric(relation(A, A, [['1', '2']])), { holds: false, why: '(1, 2) is in, but (2, 1) is not.' });
  // The empty relation: symmetric, antisymmetric and transitive with nothing to check, and not reflexive.
  const empty = relation(A, A);
  assert.deepEqual([reflexive(empty).holds, symmetric(empty).holds, antisymmetric(empty).holds, transitive(empty).holds], [false, true, true, true]);
});

test('"is at most" is an order and "same remainder on dividing by 2" sorts into odd and even', () => {
  const atMost = relation(A, A, ALL_PAIRS.filter(([a, b]) => Number(a) <= Number(b)));
  assert.equal(isPartialOrder(atMost), true);
  assert.equal(isEquivalence(atMost), false);
  const parity = relation(A, A, ALL_PAIRS.filter(([a, b]) => Number(a) % 2 === Number(b) % 2));
  assert.deepEqual(classes(parity), [['1', '3'], ['2', '4']]);
  assert.deepEqual(classes(relation(A, A, ALL_PAIRS)), [A]);
  assert.deepEqual(classes(relation(A, A, A.map((a): Pair => [a, a]))), [['1'], ['2'], ['3'], ['4']]);
});

test('properties of a relation on one set refuse a relation between two different sets', () => {
  assert.throws(() => reflexive(relation(FN_INPUTS, fnOutputs(3))), /only defined for a relation on one set/);
  assert.throws(() => relation(A, A, [['1', '9']]), /not a pair from these sets/);
  assert.throws(() => toggle(relation(A, A), '9', '1'), /not a pair from these sets/);
});

test('every grid the function tab can show: counts match the closed forms', () => {
  const fall = (n: number, k: number) => Array.from({ length: k }, (_, i) => n - i).reduce((a, b) => a * b, 1);
  for (const n of FN_OUTPUT_SIZES) {
    const outs = fnOutputs(n), cells = cartesian(FN_INPUTS, outs);
    const counts = { functions: 0, injective: 0, surjective: 0, bijective: 0 };
    for (let mask = 0; mask < 2 ** cells.length; mask++) {
      const r = relation(FN_INPUTS, outs, cells.filter((_, i) => (mask >> i) & 1));
      const rowCounts = FN_INPUTS.map((a) => outs.filter((b) => has(r, a, b)).length);
      const f = isFunction(r).holds;
      assert.equal(f, rowCounts.every((c) => c === 1));
      if (!f) { assert.equal(injective(r).holds, false); assert.equal(surjective(r).holds, false); assert.equal(bijective(r), false); continue; }
      counts.functions++;
      const image = new Set(FN_INPUTS.map((a) => outs.find((b) => has(r, a, b))));
      assert.equal(injective(r).holds, image.size === FN_INPUTS.length);
      assert.equal(surjective(r).holds, image.size === outs.length);
      counts.injective += +injective(r).holds; counts.surjective += +surjective(r).holds; counts.bijective += +bijective(r);
    }
    // onto 2 from 3: 2^3 minus the 2 constant functions. onto 3 from 3: the 3! bijections. onto 4 from 3: none.
    const onto = { 2: 6, 3: 6, 4: 0 }[n];
    assert.deepEqual(counts, { functions: n ** 3, injective: fall(n, 3), surjective: onto, bijective: n === 3 ? 6 : 0 }, `${n} outputs`);
    const lim = sizeLimits(FN_INPUTS.length, n);
    assert.equal(lim.injectivePossible, counts.injective > 0);
    assert.equal(lim.surjectivePossible, counts.surjective > 0);
  }
});

test('a non-function says which input is wrong and how', () => {
  const outs = fnOutputs(3);
  assert.deepEqual(isFunction(relation(FN_INPUTS, outs, [['a', '1'], ['b', '2']])), { holds: false, why: 'c has no output.' });
  assert.deepEqual(isFunction(relation(FN_INPUTS, outs, [['a', '1'], ['a', '3'], ['b', '2'], ['c', '2']])), { holds: false, why: 'a has 2 outputs: 1 and 3.' });
  const f = relation(FN_INPUTS, outs, [['a', '1'], ['b', '1'], ['c', '2']]);
  assert.deepEqual(injective(f), { holds: false, why: 'a and b both go to 1.' });
  assert.deepEqual(surjective(f), { holds: false, why: 'Nothing goes to 3.' });
});

test('set operations, the power set and the product', () => {
  assert.deepEqual(union([1, 2, 3], [3, 4]), [1, 2, 3, 4]);
  assert.deepEqual(intersection([1, 2, 3], [3, 4]), [3]);
  assert.deepEqual(difference([1, 2, 3], [3, 4]), [1, 2]);
  assert.equal(isSubset([1, 3], [1, 2, 3]), true);
  assert.equal(isSubset([1, 5], [1, 2, 3]), false);
  assert.equal(isSubset([], [1]), true, 'the empty set is a subset of everything');
  for (let n = 0; n <= 10; n++) {
    const subsets = powerSet(Array.from({ length: n }, (_, i) => i));
    assert.equal(subsets.length, 2 ** n);
    assert.equal(new Set(subsets.map((s) => s.join())).size, 2 ** n, 'all different');
  }
  assert.deepEqual(powerSet(['a', 'b']), [[], ['a'], ['b'], ['a', 'b']]);
  assert.equal(cartesian([1, 2, 3], ['x', 'y']).length, 6);
  assert.deepEqual(cartesian([1, 2], ['x', 'y']), [[1, 'x'], [1, 'y'], [2, 'x'], [2, 'y']]);
  // A relation on a 4-element set is any subset of the 16 pairs, which is where 65,536 comes from.
  assert.equal(2 ** cartesian(A, A).length, 65536);
});

// ---- The mission --------------------------------------------------------------------------

const done = (lab: RelationLab) => RELATION_MISSION.steps.map((st) => st.done({ lab }));
const tickRel = (lab: RelationLab, pairs: Pair[]) => pairs.forEach(([a, b]) => lab.toggleRel(a, b));
const tickFn = (lab: RelationLab, pairs: Pair[]) => pairs.forEach(([a, b]) => lab.toggleFn(a, b));
const DIAGONAL: Pair[] = A.map((a) => [a, a]);

test('mission: played from its own hints, each step ticking only when it is done', () => {
  const lab = RELATION_MISSION.setup().lab;
  assert.deepEqual(done(lab), [false, false, false, false, false, false]);
  tickRel(lab, [...DIAGONAL, ['1', '2'], ['2', '1'], ['2', '3']]);
  assert.equal(done(lab)[0], false, 'not symmetric yet');
  tickRel(lab, [['3', '2']]);
  assert.deepEqual(done(lab), [true, false, false, false, false, false]);
  // Repair: drop the link between the groups, pair up 3 and 4.
  tickRel(lab, [['2', '3'], ['3', '2'], ['3', '4'], ['4', '3']]);
  assert.deepEqual(done(lab), [true, true, false, false, false, false]);
  lab.clearRel();
  tickRel(lab, ALL_PAIRS.filter(([a, b]) => Number(a) <= Number(b)));
  assert.deepEqual(done(lab), [true, true, true, false, false, false]);
  tickFn(lab, [['a', '1'], ['b', '2'], ['c', '3']]);
  assert.deepEqual(done(lab), [true, true, true, true, false, false]);
  lab.setOutputs(2);
  tickFn(lab, [['a', '1'], ['b', '2'], ['c', '2']]);
  assert.deepEqual(done(lab), [true, true, true, true, true, false]);
  lab.setOutputs(3);
  tickFn(lab, [['a', '2'], ['b', '3'], ['c', '1']]);
  assert.deepEqual(done(lab), [true, true, true, true, true, true]);
});

test('mission: tempting shortcuts do not pass', () => {
  const step = (i: number, lab: RelationLab) => RELATION_MISSION.steps[i].done({ lab });
  let lab = new RelationLab();
  tickRel(lab, DIAGONAL);
  assert.equal(step(0, lab), false, 'the diagonal alone is transitive');
  assert.equal(step(1, lab), false, 'the diagonal alone is four groups, not two');
  assert.equal(step(2, lab), false, 'the diagonal alone is an order that orders nothing');
  tickRel(lab, ALL_PAIRS.filter(([a, b]) => a !== b));
  assert.equal(step(0, lab), false, 'everything related to everything is transitive');
  assert.equal(step(1, lab), false, 'and is one group');
  lab = new RelationLab();
  tickRel(lab, [['1', '2'], ['2', '1'], ['2', '3'], ['3', '2']]);
  assert.equal(step(0, lab), false, 'symmetric and not transitive, but not reflexive');
  lab = new RelationLab();
  lab.seen.add('two-classes');
  tickRel(lab, [['1', '2'], ['2', '3'], ['1', '3']]);
  assert.equal(step(2, lab), false, 'a strict order is not reflexive');
  lab = new RelationLab();
  tickRel(lab, [...DIAGONAL, ['1', '2']]);
  assert.equal(step(2, lab), false, 'an order met by accident on the way to step one does not tick step three early');
  lab = new RelationLab();
  tickFn(lab, [['a', '1'], ['b', '2']]);
  assert.equal(step(3, lab), false, 'c has no output yet, so it is not a function');
  tickFn(lab, [['c', '2']]);
  assert.equal(step(3, lab), false, 'b and c share an output');
  lab = new RelationLab();
  lab.setOutputs(2);
  tickFn(lab, [['a', '1'], ['b', '1'], ['c', '1']]);
  assert.equal(step(4, lab), false, 'a constant function is not onto');
  tickFn(lab, [['a', '2']]);
  assert.equal(step(4, lab), false, 'a now has two outputs');
  lab = new RelationLab();
  lab.setOutputs(3);
  tickFn(lab, [['a', '1'], ['b', '1'], ['c', '2']]);
  assert.equal(step(5, lab), false);
  // And the sizes really do forbid the other half, whatever is ticked.
  assert.deepEqual(sizeLimits(3, 4), { injectivePossible: true, surjectivePossible: false });
  assert.deepEqual(sizeLimits(3, 2), { injectivePossible: false, surjectivePossible: true });
  assert.deepEqual(sizeLimits(3, 3), { injectivePossible: true, surjectivePossible: true });
});

test('the lab keeps each function grid when the output count changes, and refuses a size it has no grid for', () => {
  const lab = new RelationLab();
  tickFn(lab, [['a', '4']]);
  lab.setOutputs(2);
  assert.equal(lab.fn.pairs.size, 0);
  lab.setOutputs(4);
  assert.equal(has(lab.fn, 'a', '4'), true);
  assert.throws(() => lab.setOutputs(5), /no grid with 5 outputs/);
});

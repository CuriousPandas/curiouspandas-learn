// The Counting Lab's engine. The ground truth is the list: for every small n and k, in
// all four modes, every pick is written out by brute force and counted, and the formula
// has to give that count. Larger values are held to identities and to numbers worked out
// a second way. Then the mission, right and wrong.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  arrangements, combinations, count, factorial, formula, group, LIST_LIMIT, listing, NAMEABLE, permutations, pigeonhole, sawPick, TARGETS, unionOfThree, type CountingState, type Pick,
} from '../src/lib/math/counting.ts';
import { COUNTING_MISSION } from '../src/lib/math/discrete-missions.ts';

const MODES = [[true, true], [true, false], [false, false], [false, true]] as const;

test('every pick for n up to 6 and k up to 5: the list is as long as the formula says, and is a list of the right things', () => {
  let lists = 0, picks = 0;
  for (let n = 0; n <= 6; n++) for (let k = 0; k <= 5; k++) for (const [ordered, repeats] of MODES) {
    const p: Pick = { n, k, ordered, repeats };
    if (count(p) > 5000n) continue;
    const all = arrangements(p);
    assert.equal(BigInt(all.length), count(p), JSON.stringify(p));
    assert.equal(new Set(all.map((a) => a.join())).size, all.length, 'no pick listed twice');
    for (const a of all) {
      assert.equal(a.length, k);
      assert.ok(a.every((x) => Number.isInteger(x) && x >= 0 && x < n));
      if (!repeats) assert.equal(new Set(a).size, k, 'no repeats');
      if (!ordered) assert.deepEqual([...a].sort((x, y) => x - y), a, 'one representative per unordered pick');
    }
    lists++; picks += all.length;
  }
  assert.ok(lists > 140 && picks > 9000, `${lists} lists, ${picks} picks`);
});

test('unordered picks really are the ordered ones with the orders merged', () => {
  for (let n = 1; n <= 6; n++) for (let k = 0; k <= n; k++) {
    const ordered = arrangements({ n, k, ordered: true, repeats: false });
    const merged = new Set(ordered.map((a) => [...a].sort((x, y) => x - y).join()));
    assert.equal(BigInt(merged.size), combinations(n, k));
    assert.equal(BigInt(ordered.length), combinations(n, k) * factorial(k), 'each group appears k! times');
  }
});

test('factorials, including 52!', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 10].map(factorial), [1n, 1n, 2n, 6n, 24n, 120n, 3628800n]);
  const f52 = factorial(52);
  assert.equal(f52, 80658175170943878571660636856403766975289505440883277824000000000000n);
  assert.equal(String(f52).length, 68);
  assert.throws(() => factorial(-1), /at least 0/);
  assert.throws(() => factorial(2.5), /whole number/);
});

test('the identities that tie the formulas together, up to n = 60', () => {
  for (let n = 0; n <= 60; n++) for (let k = 0; k <= n; k++) {
    assert.equal(combinations(n, k), combinations(n, n - k), 'choosing k to take is choosing n - k to leave');
    assert.equal(combinations(n, k), factorial(n) / (factorial(k) * factorial(n - k)), 'the textbook formula');
    assert.equal(permutations(n, k), factorial(n) / factorial(n - k));
    if (n > 0 && k > 0) assert.equal(combinations(n, k), combinations(n - 1, k - 1) + combinations(n - 1, k), "Pascal's rule");
  }
  for (let n = 0; n <= 60; n++) {
    let total = 0n;
    for (let k = 0; k <= n; k++) total += combinations(n, k);
    assert.equal(total, 2n ** BigInt(n), 'all the subsets of n things, counted by size');
  }
});

test('picking more different things than there are gives 0, not an error and not a wrong formula', () => {
  assert.equal(permutations(3, 5), 0n);
  assert.equal(combinations(3, 5), 0n);
  assert.equal(count({ n: 3, k: 5, ordered: true, repeats: true }), 243n);
  assert.equal(count({ n: 0, k: 0, ordered: false, repeats: true }), 1n);
  assert.equal(count({ n: 0, k: 2, ordered: false, repeats: true }), 0n);
  assert.match(formula({ n: 3, k: 5, ordered: false, repeats: false }), /no way to pick 5 different things from 3/);
  assert.throws(() => count({ n: -1, k: 2, ordered: true, repeats: true }), /whole numbers/);
  assert.throws(() => arrangements({ n: 52, k: 5, ordered: false, repeats: false }), /more than the 5000 this will list/);
});

test('the numbers the lesson and the mission state', () => {
  assert.equal(count(TARGETS.pin), 10000n);
  assert.equal(count(TARGETS.podium), 336n);
  assert.equal(count(TARGETS.team), 56n);
  assert.equal(count(TARGETS.podium) / count(TARGETS.team), factorial(3));
  assert.equal(count(TARGETS.hand), 2598960n);
  assert.equal(group(count(TARGETS.hand)), '2,598,960');
  assert.equal(count({ n: 5, k: 3, ordered: false, repeats: true }), 35n);
  assert.equal(2n ** 32n, 4294967296n);
  assert.equal(256n ** 4n, 2n ** 32n, 'four bytes of 256 values each is the same count');
  assert.equal(2n ** 128n, 340282366920938463463374607431768211456n);
  assert.equal(formula(TARGETS.podium), 'n × (n − 1) × ... for k factors = 8 × 7 × 6');
  assert.equal(formula(TARGETS.team), '(ordered count) ÷ k! = 336 ÷ 6');
  assert.equal(formula(TARGETS.pin), 'n^k = 10^4');
});

test('pigeonhole: the bound is met by the fairest spread and beaten by none', () => {
  for (let boxes = 1; boxes <= 5; boxes++) for (let items = 0; items <= 7; items++) {
    // Every way of putting the items into the boxes; the fullest box is never below the bound.
    let smallestMax = Infinity;
    for (let code = 0; code < boxes ** items; code++) {
      const fill = new Array(boxes).fill(0);
      for (let i = 0, c = code; i < items; i++, c = Math.floor(c / boxes)) fill[c % boxes]++;
      smallestMax = Math.min(smallestMax, Math.max(...fill));
    }
    assert.equal(pigeonhole(items, boxes), smallestMax, `${items} items, ${boxes} boxes`);
  }
  assert.equal(pigeonhole(367, 366), 2, '367 people, 366 possible birthdays');
  assert.equal(pigeonhole(13, 12), 2);
  assert.equal(pigeonhole(100, 12), 9);
  assert.throws(() => pigeonhole(3, 0), /at least one box/);
});

test('inclusion-exclusion against counting the union directly', () => {
  const upTo = (n: number, pred: (x: number) => boolean) => Array.from({ length: n }, (_, i) => i + 1).filter(pred).length;
  const N = 100;
  const direct = upTo(N, (x) => x % 2 === 0 || x % 3 === 0 || x % 5 === 0);
  const formulaSays = unionOfThree(upTo(N, (x) => x % 2 === 0), upTo(N, (x) => x % 3 === 0), upTo(N, (x) => x % 5 === 0),
    upTo(N, (x) => x % 6 === 0), upTo(N, (x) => x % 10 === 0), upTo(N, (x) => x % 15 === 0), upTo(N, (x) => x % 30 === 0));
  assert.equal(direct, 74);
  assert.equal(formulaSays, 74);
  assert.equal(unionOfThree(50, 33, 20, 16, 10, 6, 3), 74, 'the sizes the lesson prints');
  assert.equal(50 + 33 + 20, 103, 'adding the three sizes overcounts past 100');
  assert.equal(upTo(N, (x) => x % 2 === 0) + upTo(N, (x) => x % 3 === 0) - upTo(N, (x) => x % 6 === 0), 67, 'two sets');
});

// ---- The mission --------------------------------------------------------------------------

const done = (s: CountingState) => COUNTING_MISSION.steps.map((st) => st.done(s));

test('mission: played from its own hints, each step ticking only when it is done', () => {
  const s = COUNTING_MISSION.setup();
  assert.deepEqual(done(s), [false, false, false, false]);
  s.seen.push({ n: 10, k: 4, ordered: true, repeats: true });
  assert.deepEqual(done(s), [true, false, false, false]);
  s.seen.push({ n: 8, k: 3, ordered: true, repeats: false });
  assert.deepEqual(done(s), [true, true, false, false]);
  s.seen.push({ n: 8, k: 3, ordered: false, repeats: false });
  assert.deepEqual(done(s), [true, true, true, false]);
  s.seen.push({ n: 52, k: 5, ordered: false, repeats: false });
  assert.deepEqual(done(s), [true, true, true, true]);
});

test('mission: the tempting wrong settings do not pass, and each gives a different number', () => {
  const wrong: [keyof typeof TARGETS, Pick, string][] = [
    ['pin', { n: 10, k: 4, ordered: true, repeats: false }, 'a PIN may repeat a digit'],
    ['pin', { n: 4, k: 10, ordered: true, repeats: true }, 'n and k the wrong way round'],
    ['pin', { n: 9, k: 4, ordered: true, repeats: true }, 'ten digits, 0 to 9, not nine'],
    ['podium', { n: 8, k: 3, ordered: true, repeats: true }, 'nobody wins two medals'],
    ['podium', { n: 8, k: 3, ordered: false, repeats: false }, 'gold and bronze are not the same'],
    ['team', { n: 8, k: 3, ordered: true, repeats: false }, 'a team has no first place'],
    ['hand', { n: 52, k: 5, ordered: true, repeats: false }, 'the order you are dealt them does not change the hand'],
    ['hand', { n: 5, k: 52, ordered: false, repeats: false }, 'n and k the wrong way round'],
  ];
  for (const [target, pick, why] of wrong) {
    assert.equal(sawPick({ seen: [pick] }, TARGETS[target]), false, why);
    assert.notEqual(count(pick), count(TARGETS[target]), `${why}: and the count differs too`);
  }
});

// ---- Fixes from the accuracy review -----------------------------------------------------------

// Review M1-15. The original failure: with n from 27 to 60 the lab never listed, and said
// "Too many to list here. That is the point: the formula counted 30 without listing one"
// about 30 picks, and about 1. The real reason is that it has only 26 names.
test('a short list the lab cannot name is not called too many', () => {
  assert.equal(listing({ n: 30, k: 1, ordered: true, repeats: false }), 'no-names');
  assert.equal(listing({ n: 30, k: 0, ordered: false, repeats: true }), 'no-names');
  assert.equal(listing({ n: 60, k: 1, ordered: false, repeats: false }), 'no-names');
  assert.equal(listing({ n: 30, k: 2, ordered: true, repeats: false }), 'too-many');
  assert.equal(listing({ n: 26, k: 1, ordered: true, repeats: false }), 'list');
  assert.equal(listing({ n: 5, k: 2, ordered: true, repeats: false }), 'list');
  assert.equal(listing({ n: 5, k: 5, ordered: true, repeats: false }), 'list'); // exactly 120
  assert.equal(listing({ n: 6, k: 3, ordered: true, repeats: true }), 'too-many'); // 216
  assert.equal(listing({ n: 3, k: 5, ordered: true, repeats: false }), 'nothing');
  assert.equal(listing(TARGETS.team), 'list');
  assert.equal(listing(TARGETS.hand), 'too-many');
  // Whatever is called a list really can be listed and named.
  for (let n = 0; n <= 60; n++) for (let k = 0; k <= 4; k++) for (const ordered of [true, false]) for (const repeats of [true, false]) {
    const p = { n, k, ordered, repeats };
    if (listing(p) === 'list') {
      assert.ok(n <= NAMEABLE && count(p) <= BigInt(LIST_LIMIT));
      assert.equal(BigInt(arrangements(p, LIST_LIMIT).length), count(p));
    }
  }
});

// Review M1-15. The original failure: n = 0, k = 0, order off, repeats on printed the
// formula "choose k from n + k − 1 = choose 0 from -1".
test('picking from nothing with repeats never prints a negative number', () => {
  const empty = formula({ n: 0, k: 0, ordered: false, repeats: true });
  assert.doesNotMatch(empty, /-1|−1/);
  assert.match(empty, /nothing to pick from/);
  assert.equal(count({ n: 0, k: 0, ordered: false, repeats: true }), 1n);
  assert.match(formula({ n: 0, k: 3, ordered: false, repeats: true }), /nothing to pick from/);
  assert.equal(count({ n: 0, k: 3, ordered: false, repeats: true }), 0n);
  for (let n = 0; n <= 60; n++) for (let k = 0; k <= 60; k++) for (const ordered of [true, false]) for (const repeats of [true, false]) {
    assert.doesNotMatch(formula({ n, k, ordered, repeats }), /-\d/, `n = ${n}, k = ${k}`);
  }
  // The ordinary case is unchanged.
  assert.equal(formula({ n: 5, k: 3, ordered: false, repeats: true }), 'choose k from n + k − 1 = choose 3 from 7');
});

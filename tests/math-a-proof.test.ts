// The Proof Lab's engine. The searches are held to a sieve and to the factorisations the
// lesson quotes; the induction bench is held to sums added up one number at a time, and
// its polynomial algebra to plain evaluation. Then the mission, right and wrong.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  allVerdictsRight, blankProof, CLAIMS, claimById, compareValues, FORMULAS, frac, induction, isPrime, poly, polyAt, polyEqual, polyShift, polySub, sawEulerBreak, sawEulerHold, sawFermatBreak,
  search, showPoly, smallestFactor, verdictRight, type Poly, type ProofState, type Verdict,
} from '../src/lib/math/proof.ts';
import { PROOF_MISSION } from '../src/lib/math/discrete-missions.ts';

test('isPrime agrees with a sieve up to 20,000', () => {
  const N = 20000, composite = new Uint8Array(N + 1);
  for (let i = 2; i * i <= N; i++) if (!composite[i]) for (let j = i * i; j <= N; j += i) composite[j] = 1;
  for (let n = 0; n <= N; n++) assert.equal(isPrime(BigInt(n)), n >= 2 && !composite[n], `${n}`);
  assert.throws(() => smallestFactor(1n), /at least 2/);
});

test('Euler\'s polynomial: 40 distinct primes for n = 0 to 39, then 41 × 41 at n = 40', () => {
  const values = Array.from({ length: 40 }, (_, n) => BigInt(n * n + n + 41));
  assert.ok(values.every(isPrime));
  assert.equal(new Set(values).size, 40);
  const euler = claimById('euler');
  assert.deepEqual(search(euler, 39), { claim: 'euler', from: 0, upTo: 39, tested: 40, counter: null });
  assert.deepEqual(search(euler, 40).counter, { n: 40, detail: '40² + 40 + 41 = 1,681 = 41 × 41' });
  assert.equal(search(euler, 2000).counter?.n, 40, 'the search stops at the first failure');
  assert.equal(search(euler, 2000).tested, 41);
  // What the lesson says about how often it goes on being prime after that.
  const upTo100 = Array.from({ length: 101 }, (_, n) => isPrime(BigInt(n * n + n + 41))).filter(Boolean).length;
  assert.equal(upTo100, 87);
});

test('Fermat numbers: the first five are prime, and the sixth is 641 × 6,700,417', () => {
  const F = (n: bigint) => 2n ** (2n ** n) + 1n;
  assert.deepEqual([0n, 1n, 2n, 3n, 4n].map(F), [3n, 5n, 17n, 257n, 65537n]);
  assert.ok([0n, 1n, 2n, 3n, 4n].every((n) => isPrime(F(n))));
  assert.equal(F(5n), 4294967297n);
  assert.equal(641n * 6700417n, 4294967297n);
  assert.ok(isPrime(641n) && isPrime(6700417n));
  const fermat = claimById('fermat');
  assert.equal(search(fermat, 4).counter, null);
  assert.deepEqual(search(fermat, 5).counter, { n: 5, detail: '2^(2^5) + 1 = 4,294,967,297 = 641 × 6,700,417' });
  assert.equal(smallestFactor(F(6n)), 274177n, 'the lab can go one further, and that one is composite too');
  assert.throws(() => search(fermat, 7), /from 0 to 6/);
});

test('the claims that are true find no counterexample anywhere in their range', () => {
  for (const id of ['odd-sum', 'cube']) {
    const c = claimById(id), r = search(c, c.max);
    assert.equal(r.counter, null, id);
    assert.equal(r.tested, c.max - c.from + 1);
  }
});

test('2^n is at least n² fails at n = 3 and nowhere else', () => {
  const power = claimById('power');
  assert.equal(search(power, 2).counter, null);
  assert.deepEqual(search(power, 3).counter, { n: 3, detail: '2^3 = 8, which is less than 3² = 9' });
  const check = power.checker();
  const bad = Array.from({ length: power.max }, (_, i) => i + 1).filter((n) => !check(n).ok);
  assert.deepEqual(bad, [3]);
});

test('a search can only be asked for a range the claim covers', () => {
  const euler = claimById('euler');
  assert.throws(() => search(euler, -1), /from 0 to 2000/);
  assert.throws(() => search(euler, 2001), /from 0 to 2000/);
  assert.throws(() => search(euler, 3.5), /from 0 to 2000/);
  assert.throws(() => claimById('nope'), /no claim called nope/);
  assert.equal(new Set(CLAIMS.map((c) => c.id)).size, CLAIMS.length);
});

// ---- Polynomials ----------------------------------------------------------------------------

test('fractions stay in lowest terms with the sign on top', () => {
  assert.deepEqual(frac(2, 4), { n: 1n, d: 2n });
  assert.deepEqual(frac(3, -6), { n: -1n, d: 2n });
  assert.deepEqual(frac(0, 5), { n: 0n, d: 1n });
  assert.throws(() => frac(1, 0), /cannot have 0 underneath/);
});

test('polyShift(p) really is p at n + 1, checked by evaluating both', () => {
  let seed = 7;
  const next = () => (seed = (seed * 48271) % 2147483647);
  for (let t = 0; t < 200; t++) {
    const p: Poly = poly(...Array.from({ length: 1 + (next() % 5) }, () => frac((next() % 19) - 9, 1 + (next() % 4))));
    const shifted = polyShift(p);
    for (let x = -3; x <= 6; x++) assert.deepEqual(polyAt(shifted, x), polyAt(p, x + 1), `${showPoly(p)} at ${x}`);
  }
});

test('polynomials are written the way the lab shows them', () => {
  assert.equal(showPoly(poly(1, 1), 'k'), 'k + 1');
  assert.equal(showPoly(poly(0, 2), 'k'), '2k');
  assert.equal(showPoly(poly(1, -1, 1)), 'n² − n + 1');
  assert.equal(showPoly(poly(0, frac(1, 2), frac(1, 2))), '1/2 n² + 1/2 n');
  assert.equal(showPoly(poly(0)), '0');
  assert.equal(showPoly(poly(-3, 0, 0, 2)), '2n³ − 3');
});

// ---- Induction --------------------------------------------------------------------------------

const byId = (id: string) => FORMULAS.find((f) => f.id === id)!;

test('n(n + 1)/2: base holds, step holds, and it matches the sum added up for every n to 5,000', () => {
  const g = byId('gauss'), r = induction(g.f);
  assert.deepEqual({ base: r.baseHolds, step: r.stepHolds, verdict: r.verdict, firstWrong: r.firstWrong }, { base: true, step: true, verdict: 'proved', firstWrong: null });
  assert.equal(showPoly(r.stepDifference, 'k'), 'k + 1');
  let sum = 0n;
  for (let n = 1; n <= 5000; n++) { sum += BigInt(n); assert.deepEqual(polyAt(g.f, n), { n: sum, d: 1n }); }
  assert.equal(polyAt(g.f, 100).n, 5050n);
});

test('n(n + 1)/2 + 1: the step holds for every k and every single value is wrong', () => {
  const r = induction(byId('plus-one').f);
  assert.deepEqual({ base: r.baseHolds, step: r.stepHolds, verdict: r.verdict, firstWrong: r.firstWrong }, { base: false, step: true, verdict: 'base-fails', firstWrong: 1 });
  assert.deepEqual(r.baseValue, { n: 2n, d: 1n });
  assert.equal(showPoly(r.stepDifference, 'k'), 'k + 1');
  assert.ok(compareValues(byId('plus-one').f, 50).every((row) => !row.same && BigInt(row.formula) === BigInt(row.sum) + 1n));
});

test('n² − n + 1: right at 1 and at 2, step false, first wrong at 3', () => {
  const r = induction(byId('square').f);
  assert.deepEqual({ base: r.baseHolds, step: r.stepHolds, verdict: r.verdict, firstWrong: r.firstWrong }, { base: true, step: false, verdict: 'step-fails', firstWrong: 3 });
  assert.equal(showPoly(r.stepDifference, 'k'), '2k');
  assert.deepEqual(compareValues(byId('square').f, 4), [
    { n: 1, formula: '1', sum: '1', same: true }, { n: 2, formula: '3', sum: '3', same: true },
    { n: 3, formula: '7', sum: '6', same: false }, { n: 4, formula: '13', sum: '10', same: false },
  ]);
});

test('induction is right about 300 other formulas: proved exactly when the formula is the true one', () => {
  const gauss = byId('gauss').f;
  let seed = 99, proved = 0;
  const next = () => (seed = (seed * 48271) % 2147483647);
  for (let t = 0; t < 300; t++) {
    // Start from the true formula and nudge some coefficients, so near misses are common.
    const p = poly(...[0, 1, 2, 3].map((i) => { const base = gauss[i] ?? frac(0); return next() % 3 === 0 ? frac(base.n * 2n + BigInt((next() % 5) - 2), base.d * 2n) : base; }));
    const r = induction(p), right = polyEqual(p, gauss);
    assert.equal(r.verdict === 'proved', right, showPoly(p));
    assert.equal(r.firstWrong === null, right);
    if (r.firstWrong !== null) {
      const rows = compareValues(p, r.firstWrong);
      assert.ok(rows.slice(0, -1).every((x) => x.same) && !rows.at(-1)!.same, `first wrong really is first: ${showPoly(p)}`);
    }
    // The step claim is an identity: it must agree with plain arithmetic at many k.
    const ks = Array.from({ length: 30 }, (_, k) => k + 1);
    const numerically = ks.every((k) => { const d = polySub(polyShift(p), p); const v = polyAt(d, k); return v.d === 1n && v.n === BigInt(k + 1); });
    assert.equal(r.stepHolds, numerically, showPoly(p));
    proved += +right;
  }
  assert.ok(proved > 5 && proved < 290, `${proved} of 300 were the true formula`);
});

// ---- The mission --------------------------------------------------------------------------

const done = (s: ProofState) => PROOF_MISSION.steps.map((st) => st.done(s));
const run = (s: ProofState, id: string, upTo: number) => s.searches.push(search(claimById(id), upTo));

test('mission: played from its own hints, each step ticking only when it is done', () => {
  const s = PROOF_MISSION.setup();
  assert.deepEqual(done(s), [false, false, false, false]);
  run(s, 'euler', 39);
  assert.deepEqual(done(s), [true, false, false, false]);
  run(s, 'euler', 40);
  assert.deepEqual(done(s), [true, true, false, false]);
  run(s, 'fermat', 5);
  assert.deepEqual(done(s), [true, true, true, false]);
  s.verdicts = { gauss: 'proved', 'plus-one': 'base-fails' };
  assert.equal(done(s)[3], false, 'one formula still has no verdict');
  s.verdicts.square = 'step-fails';
  assert.deepEqual(done(s), [true, true, true, true]);
});

test('mission: tempting shortcuts do not pass', () => {
  let s = blankProof();
  run(s, 'euler', 10);
  assert.equal(sawEulerHold(s), false, 'ten cases is not the run of passes the step is about');
  run(s, 'euler', 2000);
  assert.equal(sawEulerHold(s), false, 'jumping straight past 40 skips seeing it hold');
  assert.equal(sawEulerBreak(s), true);
  s = blankProof();
  run(s, 'fermat', 4);
  assert.equal(sawFermatBreak(s), false);
  run(s, 'power', 3);
  assert.equal(sawFermatBreak(s), false, 'a counterexample to a different claim');
  assert.equal(sawEulerBreak(s), false);
  // The bench: every wrong assignment of verdicts fails, and exactly one of the 27 passes.
  const all: Verdict[] = ['proved', 'base-fails', 'step-fails'];
  let passing = 0;
  for (const a of all) for (const b of all) for (const c of all) {
    const t = blankProof();
    t.verdicts = { 'plus-one': a, square: b, gauss: c };
    passing += +allVerdictsRight(t);
  }
  assert.equal(passing, 1);
  const tempted = blankProof();
  tempted.verdicts = { 'plus-one': 'proved', square: 'proved', gauss: 'proved' };
  assert.equal(verdictRight(tempted, 'plus-one'), false, 'a flawless step does not make it proved');
  assert.equal(verdictRight(tempted, 'square'), false, 'two right values do not make it proved');
  assert.equal(verdictRight(tempted, 'gauss'), true);
  assert.throws(() => verdictRight(tempted, 'nope'), /no formula called nope/);
});

test('the right formula is not the first one listed, so "pick the top one" is not the answer', () => {
  assert.notEqual(FORMULAS[0].id, 'gauss');
  for (const f of FORMULAS) assert.equal(showPoly(f.f).length > 0, true);
  // The labels the lab shows describe the polynomials it checks.
  assert.ok(polyEqual(byId('gauss').f, poly(0, frac(1, 2), frac(1, 2))));
  assert.ok(polyEqual(byId('plus-one').f, poly(1, frac(1, 2), frac(1, 2))));
  assert.ok(polyEqual(byId('square').f, poly(1, -1, 1)));
});

// Review M1-12. The original failure: the lesson sent the learner to the lab to see that
// "2^n is at least n²" fails only at 3 and holds from 4 on, and the lab could not show the
// second half, because a search stops at its first failure: every test of that claim ended
// at n = 3. The same claim starting from 4 is now there to be tested.
test('the claim 2^n >= n² from 4 up is in the lab and passes all the way', () => {
  const from1 = search(claimById('power'), 2000);
  assert.equal(from1.tested, 3);
  assert.equal(from1.counter?.n, 3);
  const from4 = claimById('power-from-4');
  assert.equal(from4.from, 4);
  assert.match(from4.text, /from 4 up/);
  const r = search(from4, from4.max);
  assert.equal(r.counter, null);
  assert.equal(r.tested, from4.max - 3);
  // Worked out again without the lab's checker.
  for (let n = 4; n <= from4.max; n++) assert.ok(2n ** BigInt(n) >= BigInt(n * n), `n = ${n}`);
  assert.throws(() => search(from4, 3), /from 4 to 2000/);
  // Passing it must not tick a mission step meant for another claim.
  const s = blankProof();
  s.searches.push(r);
  assert.equal(sawEulerHold(s) || sawEulerBreak(s) || sawFermatBreak(s), false);
});

// The Mod Clock Lab's engine, against the definitions by brute force, against the full
// powers worked out exactly, and against real Python's % and pow(). Then the mission,
// right and wrong. Fails rather than skips without Python.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  bezout, calc, euclid, gcd, inverse, MAX_M, mod, modPow, powerCycle, sawHours, sawInverse, sawLastDigit, sawNoInverse, timesRow, type ModState, type Op,
} from '../src/lib/math/modular.ts';
import { MOD_MISSION } from '../src/lib/math/discrete-missions.ts';
import { python, runPython } from './helpers/python.ts';

python();
const py = (src: string) => { const r = runPython(src); assert.equal(r.status, 0, r.stderr); return r.stdout.trim(); };

test('mod is the remainder a clock gives: always from 0 to m - 1, and a - mod is a multiple of m', () => {
  for (let m = 1n; m <= 30n; m++) for (let a = -100n; a <= 100n; a++) {
    const r = mod(a, m);
    assert.ok(r >= 0n && r < m);
    assert.equal((a - r) % m, 0n);
  }
  assert.equal(mod(-7n, 3n), 2n);
  assert.equal(-7n % 3n, -1n, 'which is not what JavaScript\'s own % gives');
  assert.equal(-7 % 3, -1);
  assert.equal(((-7 % 3) + 3) % 3, 2, 'the repair the lesson gives');
  assert.throws(() => mod(5n, 0n), /at least 1/);
});

test('mod agrees with real Python\'s % on negatives, and Python disagrees with JavaScript there', () => {
  const pairs: [number, number][] = [];
  for (let a = -40; a <= 40; a += 3) for (let m = 1; m <= 13; m++) pairs.push([a, m]);
  const out = py(`print(" ".join(str(a % m) for a, m in ${JSON.stringify(pairs)}))`).split(' ').map(BigInt);
  pairs.forEach(([a, m], i) => assert.equal(mod(BigInt(a), BigInt(m)), out[i], `${a} % ${m}`));
  assert.equal(py('print(-7 % 3, -13 % 5, 7 % -3)'), '2 2 -2');
});

test('gcd against the definition: the largest number dividing both', () => {
  for (let a = 0; a <= 60; a++) for (let b = 0; b <= 60; b++) {
    let want = 0;
    for (let d = 1; d <= Math.max(a, b); d++) if (a % d === 0 && b % d === 0) want = d;
    assert.equal(gcd(BigInt(a), BigInt(b)), BigInt(want), `gcd(${a}, ${b})`);
  }
  assert.equal(gcd(-12n, 18n), 6n);
});

test('Euclid\'s lines are each true, and the worked example is the one the lesson prints', () => {
  const { gcd: g, steps } = euclid(1071n, 462n);
  assert.equal(g, 21n);
  assert.deepEqual(steps.map((s) => `${s.a} = ${s.q} × ${s.b} + ${s.r}`), ['1071 = 2 × 462 + 147', '462 = 3 × 147 + 21', '147 = 7 × 21 + 0']);
  for (let a = 0n; a <= 80n; a += 7n) for (let b = 0n; b <= 80n; b += 3n) {
    for (const s of euclid(a, b).steps) { assert.equal(s.a, s.q * s.b + s.r); assert.ok(s.r >= 0n && s.r < s.b); }
  }
  assert.equal(euclid(26n, 7n).steps.length, 4);
  assert.throws(() => euclid(-1n, 3n), /at least 0/);
});

test('bezout: a × x + b × y really is the gcd', () => {
  for (let a = 0n; a <= 70n; a++) for (let b = 0n; b <= 70n; b++) {
    const { gcd: g, x, y } = bezout(a, b);
    assert.equal(g, gcd(a, b));
    assert.equal(a * x + b * y, g, `${a}, ${b}`);
  }
});

test('every inverse on every clock the lab allows, against a search of the whole clock', () => {
  let withInverse = 0, without = 0;
  for (let m = 2n; m <= BigInt(MAX_M); m++) for (let a = 0n; a < m; a++) {
    const found: bigint[] = [];
    for (let b = 0n; b < m; b++) if ((a * b) % m === 1n) found.push(b);
    assert.ok(found.length <= 1, 'an inverse is unique');
    assert.equal(inverse(a, m), found[0] ?? null, `${a} mod ${m}`);
    assert.equal(found.length === 1, gcd(a, m) === 1n, 'an inverse exists exactly when no factor is shared');
    assert.equal(timesRow(a, m).includes(1n), found.length === 1, 'and exactly when a 1 shows in the row the lab prints');
    found.length ? withInverse++ : without++;
  }
  assert.ok(withInverse > 1000 && without > 500);
  assert.equal(inverse(7n, 26n), 15n);
  assert.equal(7n * 15n, 105n);
  assert.equal(105n - 4n * 26n, 1n);
  assert.equal(inverse(2n, 26n), null);
  assert.equal(inverse(13n, 26n), null);
  assert.equal(inverse(38n, 97n), 23n, 'the example in the Python docs');
  assert.equal(inverse(-7n, 26n), inverse(19n, 26n));
});

test('on a clock of 26, times 2 sends two different numbers to the same place', () => {
  const row = timesRow(2n, 26n);
  assert.equal(row.length, 25);
  assert.equal(new Set(row).size < row.length, true);
  assert.equal(mod(2n * 3n, 26n), mod(2n * 16n, 26n));
  assert.equal(mod(2n * 16n, 26n), 6n);
  assert.equal(mod(2n * 13n, 26n), 0n);
  assert.equal(new Set(timesRow(7n, 26n)).size, 25, 'times 7 sends every number somewhere different');
});

test('modPow against the whole power worked out exactly', () => {
  for (let m = 1n; m <= 40n; m += 3n) for (let a = 0n; a <= 30n; a += 2n) for (let e = 0n; e <= 60n; e += 5n) {
    assert.equal(modPow(a, e, m).value, (a ** e) % m, `${a}^${e} mod ${m}`);
  }
  assert.equal(modPow(5n, 0n, 1n).value, 0n, 'on a clock of 1 everything is 0, even an empty product');
  assert.throws(() => modPow(2n, -1n, 7n), /at least 0/);
});

test('modPow takes one step per binary digit of the exponent, not one per multiplication', () => {
  const { value, steps } = modPow(7n, 2026n, 10n);
  assert.equal(value, 9n);
  assert.equal(steps.length, (2026).toString(2).length);
  assert.equal(steps.length, 11);
  assert.equal(steps.map((s) => s.bit).reverse().join(''), (2026).toString(2));
});

test('the last digit of 7^2026, from the real 1,713-digit number', () => {
  const whole = 7n ** 2026n;
  assert.equal(String(whole).length, 1713);
  assert.equal(whole % 10n, 9n);
  const cycle = powerCycle(7n, 10n);
  assert.deepEqual(cycle, { values: [7n, 9n, 3n, 1n], start: 0, period: 4 });
  assert.equal(2026 % 4, 2);
  assert.equal(cycle.values[(2026 - 1) % 4], 9n);
});

test('powerCycle: the values are the powers, and the repeat is where it says', () => {
  for (let m = 2n; m <= 40n; m++) for (let a = 0n; a < m; a++) {
    const c = powerCycle(a, m);
    c.values.forEach((v, i) => assert.equal(v, (a ** BigInt(i + 1)) % m));
    assert.equal(new Set(c.values).size, c.values.length, 'nothing repeats inside the list');
    assert.equal((a ** BigInt(c.values.length + 1)) % m, c.values[c.start], 'the next power is the one at start');
    assert.equal(c.period, c.values.length - c.start);
  }
  assert.deepEqual(powerCycle(2n, 12n), { values: [2n, 4n, 8n], start: 1, period: 2 }, 'a power need not come back to where it began');
  assert.deepEqual(powerCycle(3n, 7n).values, [3n, 2n, 6n, 4n, 5n, 1n]);
});

test('modPow and pow agree with real Python, including the three-argument form', () => {
  const cases: [number, number, number][] = [[7, 2026, 10], [3, 200, 13], [2, 1000, 1000007], [5, 117, 19], [38, 96, 97], [4, 13, 497]];
  const out = py(`print(" ".join(str(pow(a, e, m)) for a, e, m in ${JSON.stringify(cases)}))`).split(' ').map(BigInt);
  cases.forEach(([a, e, m], i) => assert.equal(modPow(BigInt(a), BigInt(e), BigInt(m)).value, out[i], `${a}^${e} mod ${m}`));
  assert.equal(py('print(pow(7, 2026, 10), 7 ** 2026 % 10, pow(7, -1, 26), pow(38, -1, 97))'), '9 9 15 23');
});

test('Fermat\'s little theorem and the toy key exchange in the Go deeper section', () => {
  for (const p of [2n, 3n, 5n, 7n, 11n, 13n, 23n, 97n]) for (let a = 1n; a < p; a++) {
    assert.equal(modPow(a, p - 1n, p).value, 1n, `${a}^(${p}-1) mod ${p}`);
    assert.equal(modPow(a, p - 2n, p).value, inverse(a, p), 'so a^(p-2) is the inverse');
  }
  assert.equal(modPow(2n, 14n, 15n).value, 4n, 'and it can fail for a clock that is not prime');
  // Review M1-04: "it fails for moduli that aren't prime" was too strong. It is only not guaranteed.
  assert.equal(modPow(4n, 14n, 15n).value, 1n, 'but it does not always fail');
  assert.equal(modPow(2n, 340n, 341n).value, 1n, '341 = 11 × 31');
  // p = 23, g = 5, secrets 6 and 15.
  const A = modPow(5n, 6n, 23n).value, B = modPow(5n, 15n, 23n).value;
  assert.deepEqual([A, B], [8n, 19n]);
  assert.equal(modPow(B, 6n, 23n).value, 2n);
  assert.equal(modPow(A, 15n, 23n).value, 2n);
});

test('the GPS week counter: 10 bits, 1,024 weeks, and the dates the memo gives', () => {
  assert.equal(2 ** 10, 1024);
  assert.equal(1024 * 7, 7168);
  const start = Date.UTC(1980, 0, 6), day = 86_400_000;
  // GPS time has no leap seconds, so these are midnights in GPS's own time: the end of the UTC dates the memo names.
  assert.equal(new Date(start + 7168 * day).toISOString().slice(0, 10), '1999-08-22');
  assert.equal(new Date(start + 2 * 7168 * day).toISOString().slice(0, 10), '2019-04-07');
  assert.equal(new Date(start + 3 * 7168 * day).toISOString().slice(0, 10), '2038-11-21');
  assert.equal((7168 / 365.25).toFixed(1), '19.6');
  assert.equal(mod(1024n, 1024n), 0n);
  assert.equal(mod(2047n, 1024n), 1023n);
  assert.equal(mod(2048n, 1024n), 0n);
});

// ---- The lab's calculation and the mission ---------------------------------------------------

const done = (s: ModState) => MOD_MISSION.steps.map((st) => st.done(s));
const go = (s: ModState, op: Op, m: number, a: number, b: number) => { const c = calc(op, BigInt(m), BigInt(a), BigInt(b)); s.calcs.push(c); return c; };

test('calc: the three operations, and the limits it refuses', () => {
  assert.deepEqual(calc('add', 12n, 9n, 100n), { op: 'add', m: 12n, a: 9n, b: 100n, full: 109n, result: 1n });
  assert.equal(109 - 9 * 12, 1);
  assert.deepEqual(calc('times', 26n, 7n, 15n), { op: 'times', m: 26n, a: 7n, b: 15n, full: 105n, result: 1n });
  assert.deepEqual(calc('power', 10n, 7n, 4n), { op: 'power', m: 10n, a: 7n, b: 4n, full: 2401n, result: 1n });
  assert.equal(calc('power', 10n, 7n, 2026n).full, null, 'too long to print, and not needed');
  assert.equal(calc('power', 10n, 7n, 2026n).result, 9n);
  assert.throws(() => calc('add', 1n, 2n, 3n), /from 2 to 60/);
  assert.throws(() => calc('add', 61n, 2n, 3n), /from 2 to 60/);
  assert.throws(() => calc('add', 12n, -1n, 3n), /from 0 to 1,000,000/);
  assert.throws(() => calc('power', 12n, 2n, 1_000_001n), /from 0 to 1,000,000/);
});

test('mission: played from its own hints, each step ticking only when it is done', () => {
  const s = MOD_MISSION.setup();
  assert.deepEqual(done(s), [false, false, false, false]);
  assert.equal(go(s, 'add', 12, 9, 100).result, 1n);
  assert.deepEqual(done(s), [true, false, false, false]);
  go(s, 'times', 26, 7, 3);
  assert.equal(done(s)[1], false, '7 × 3 is 21, not 1');
  go(s, 'times', 26, 7, 15);
  assert.deepEqual(done(s), [true, true, false, false]);
  go(s, 'times', 26, 2, 5);
  assert.deepEqual(done(s), [true, true, true, false]);
  assert.equal(go(s, 'power', 10, 7, 2026).result, 9n);
  assert.deepEqual(done(s), [true, true, true, true]);
});

test('mission: differently shaped right answers pass', () => {
  const s: ModState = { calcs: [] };
  go(s, 'add', 12, 100, 9);
  assert.ok(sawHours(s));
  go(s, 'times', 26, 15, 7);
  assert.ok(sawInverse(s));
  go(s, 'times', 26, 7, 41); // 41 is 15 again, one lap later
  assert.ok(sawInverse({ calcs: [s.calcs.at(-1)!] }));
  go(s, 'times', 26, 13, 1);
  assert.ok(sawNoInverse({ calcs: [s.calcs.at(-1)!] }));
});

test('mission: tempting shortcuts do not pass', () => {
  const one = (op: Op, m: number, a: number, b: number): ModState => { const s: ModState = { calcs: [] }; go(s, op, m, a, b); return s; };
  assert.equal(sawHours(one('add', 24, 9, 100)), false, 'a 24-hour clock is a different question');
  assert.equal(sawHours(one('times', 12, 9, 100)), false);
  assert.equal(sawHours(one('add', 12, 9, 4)), false, '100 is 4 on this clock, but the step asks you to let the lab find that');
  assert.equal(sawInverse(one('times', 26, 1, 1)), false, '1 × 1 is 1 and has nothing to do with 7');
  assert.equal(sawInverse(one('times', 26, 3, 9)), false, '27 lands on 1, for 3 not for 7');
  assert.equal(sawInverse(one('times', 27, 7, 4)), false, 'the wrong clock');
  assert.equal(sawInverse(one('times', 26, 7, 4)), false, '28 lands on 2');
  assert.equal(sawNoInverse(one('times', 26, 7, 2)), false, '7 can be undone');
  assert.equal(sawNoInverse(one('times', 26, 0, 5)), false, 'times 0 is not the interesting case');
  assert.equal(sawNoInverse(one('times', 26, 26, 5)), false, '26 is 0 on this clock');
  assert.equal(sawNoInverse(one('times', 12, 2, 5)), false, 'the wrong clock');
  assert.equal(sawLastDigit(one('power', 10, 7, 2)), false, 'the same answer, 9, from a different question');
  assert.equal(sawLastDigit(one('power', 20, 7, 2026)), false);
  assert.equal(sawLastDigit(one('times', 10, 7, 2026)), false);
});

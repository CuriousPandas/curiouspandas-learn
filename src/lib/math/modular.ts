// Modular arithmetic for the lesson math/modular-arithmetic and its Mod Clock Lab:
// remainders, the greatest common divisor, inverses, and powers. No DOM. BigInt
// throughout, so 7^2026 is the real number when a test wants it and not a rounded one.
//
// Ground truth, in tests/math-a-modular.test.ts: mod and gcd against the definitions by
// brute force, every inverse against a search of the whole clock, modPow against the full
// power worked out exactly, and all of it against real Python's % and pow().

/**
 * a mod m, always in 0..m-1. JavaScript's % keeps the sign of a, so -7 % 3 is -1 there;
 * this gives 2, as Python does and as a clock does.
 */
export function mod(a: bigint, m: bigint): bigint {
  if (m <= 0n) throw new Error('the modulus must be a whole number of at least 1');
  return ((a % m) + m) % m;
}

export type EuclidStep = { a: bigint; b: bigint; q: bigint; r: bigint };
/** Euclid's algorithm, keeping each line a = q × b + r so the lesson can show them. */
export function euclid(a: bigint, b: bigint): { gcd: bigint; steps: EuclidStep[] } {
  if (a < 0n || b < 0n) throw new Error('euclid needs whole numbers of at least 0');
  const steps: EuclidStep[] = [];
  while (b !== 0n) {
    steps.push({ a, b, q: a / b, r: a % b });
    [a, b] = [b, a % b];
  }
  return { gcd: a, steps };
}
export const gcd = (a: bigint, b: bigint) => euclid(a < 0n ? -a : a, b < 0n ? -b : b).gcd;

/** Whole numbers x and y with a × x + b × y = gcd(a, b). */
export function bezout(a: bigint, b: bigint): { gcd: bigint; x: bigint; y: bigint } {
  let [r0, r1] = [a, b], [x0, x1] = [1n, 0n], [y0, y1] = [0n, 1n];
  while (r1 !== 0n) {
    const q = r0 / r1;
    [r0, r1] = [r1, r0 - q * r1];
    [x0, x1] = [x1, x0 - q * x1];
    [y0, y1] = [y1, y0 - q * y1];
  }
  return { gcd: r0, x: x0, y: y0 };
}

/** The number that undoes "times a" on the clock of size m, or null when there is none. */
export function inverse(a: bigint, m: bigint): bigint | null {
  const { gcd: g, x } = bezout(mod(a, m), m);
  // m = 1 has one number, 0, and 0 × 0 is 0, which is 1 on that clock. Not worth a lesson.
  return g === 1n ? mod(x, m) : null;
}

export type PowStep = { bit: 0 | 1; square: bigint; result: bigint };
/**
 * base^exp mod m by repeated squaring: one squaring for each binary digit of exp, so
 * a few dozen multiplications where multiplying exp times would take forever.
 */
export function modPow(base: bigint, exp: bigint, m: bigint): { value: bigint; steps: PowStep[] } {
  if (exp < 0n) throw new Error('this needs an exponent of at least 0');
  let result = mod(1n, m), square = mod(base, m);
  const steps: PowStep[] = [];
  for (let e = exp; e > 0n; e >>= 1n) {
    const bit = (e & 1n) === 1n;
    if (bit) result = mod(result * square, m);
    steps.push({ bit: bit ? 1 : 0, square, result });
    square = mod(square * square, m);
  }
  return { value: result, steps };
}

/**
 * a^1, a^2, a^3, ... on the clock of size m, up to the first value that has been seen
 * before. `start` is where the repeating part begins (0 when the powers come straight
 * back to a), and the repeating part is `values.slice(start)`.
 */
export function powerCycle(a: bigint, m: bigint): { values: bigint[]; start: number; period: number } {
  const values: bigint[] = [], at = new Map<bigint, number>();
  let v = mod(a, m);
  while (!at.has(v)) {
    at.set(v, values.length);
    values.push(v);
    v = mod(v * a, m);
  }
  const start = at.get(v)!;
  return { values, start, period: values.length - start };
}

/** a × 1, a × 2, ..., a × (m − 1) on the clock. a has an inverse exactly when a 1 appears. */
export function timesRow(a: bigint, m: bigint): bigint[] {
  return Array.from({ length: Number(m) - 1 }, (_, i) => mod(a * BigInt(i + 1), m));
}

// ---- The lab's state ----------------------------------------------------------------------

export type Op = 'add' | 'times' | 'power';
export type Calc = { op: Op; m: bigint; a: bigint; b: bigint; full: bigint | null; result: bigint };
export const MAX_M = 60, MAX_VALUE = 1_000_000;

/** One calculation as the lab shows it. `full` is the unreduced answer where it is small enough to show. */
export function calc(op: Op, m: bigint, a: bigint, b: bigint): Calc {
  if (m < 2n || m > BigInt(MAX_M)) throw new Error(`the clock size must be from 2 to ${MAX_M}`);
  for (const v of [a, b]) if (v < 0n || v > BigInt(MAX_VALUE)) throw new Error(`numbers must be from 0 to ${MAX_VALUE.toLocaleString('en-GB')}`);
  if (op === 'add') return { op, m, a, b, full: a + b, result: mod(a + b, m) };
  if (op === 'times') return { op, m, a, b, full: a * b, result: mod(a * b, m) };
  // The full power is shown only when it fits on a line; the remainder never needs it.
  return { op, m, a, b, full: b <= 40n && a ** b < 10n ** 15n ? a ** b : null, result: modPow(a, b, m).value };
}

export type ModState = { calcs: Calc[] };
/** 100 hours after 9 o'clock, on a 12-hour clock. Either order of the two numbers counts. */
export const sawHours = (s: ModState) => s.calcs.some((c) => c.op === 'add' && c.m === 12n && ((c.a === 9n && c.b === 100n) || (c.a === 100n && c.b === 9n)));
/** Found what undoes "times 7" on a clock of 26: some b with 7 × b landing on 1. */
export const sawInverse = (s: ModState) => s.calcs.some((c) => c.op === 'times' && c.m === 26n && c.result === 1n && (mod(c.a, 26n) === 7n || mod(c.b, 26n) === 7n));
/** Looked at "times a" on a clock of 26 for an a that shares a factor with 26, where no inverse exists. */
export const sawNoInverse = (s: ModState) => s.calcs.some((c) => c.op === 'times' && c.m === 26n && mod(c.a, 26n) !== 0n && gcd(c.a, 26n) !== 1n);
/** The last digit of 7^2026: a power on the clock of 10. */
export const sawLastDigit = (s: ModState) => s.calcs.some((c) => c.op === 'power' && c.m === 10n && c.a === 7n && c.b === 2026n);

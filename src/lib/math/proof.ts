// What the lesson math/proof and its Proof Lab compute. Two things, kept apart because
// the lesson is about the difference between them:
//
//   search()   tries a claim on one number after another and reports the first that
//              breaks it. Finding none is evidence. It is never proof, and nothing here
//              may word it as one.
//   induction  for a claimed formula for 1 + 2 + ... + n, checks the two halves of an
//              induction proof. The step is checked as an identity between polynomials,
//              with exact fractions, so "the step holds" here really is for every k,
//              not for the ones that happened to be tried.
//
// All integers are BigInt: 2^(2^5) + 1 is past what a JavaScript number holds exactly,
// and that number is the point of one of the claims. No DOM.

// ---- Claims to test ------------------------------------------------------------------

/** The smallest factor above 1, by trial division. Fine for the sizes the lab allows. */
export function smallestFactor(n: bigint): bigint {
  if (n < 2n) throw new Error('smallestFactor needs a whole number of at least 2');
  if (n % 2n === 0n) return 2n;
  for (let d = 3n; d * d <= n; d += 2n) if (n % d === 0n) return d;
  return n;
}
export const isPrime = (n: bigint) => n >= 2n && smallestFactor(n) === n;

export type Check = { ok: boolean; detail: string };
export type Claim = {
  id: string;
  /** The claim in words, as the lab shows it. */
  text: string;
  from: number;
  /** The furthest the lab will test. Chosen so the slowest device still answers at once. */
  max: number;
  /** A checker to be called with from, from + 1, ... in order. Some keep a running total. */
  checker: () => (n: number) => Check;
};

const fmt = (n: bigint) => n.toLocaleString('en-GB');

export const CLAIMS: Claim[] = [
  {
    id: 'euler', text: 'n² + n + 41 is prime, for every whole number n from 0 up', from: 0, max: 2000,
    checker: () => (n) => {
      const v = BigInt(n) * BigInt(n) + BigInt(n) + 41n, f = smallestFactor(v);
      return f === v ? { ok: true, detail: `${fmt(v)} is prime` } : { ok: false, detail: `${n}² + ${n} + 41 = ${fmt(v)} = ${fmt(f)} × ${fmt(v / f)}` };
    },
  },
  {
    id: 'fermat', text: '2^(2^n) + 1 is prime, for every whole number n from 0 up', from: 0, max: 6,
    checker: () => (n) => {
      const v = 2n ** (2n ** BigInt(n)) + 1n, f = smallestFactor(v);
      return f === v ? { ok: true, detail: `${fmt(v)} is prime` } : { ok: false, detail: `2^(2^${n}) + 1 = ${fmt(v)} = ${fmt(f)} × ${fmt(v / f)}` };
    },
  },
  {
    id: 'odd-sum', text: 'The first n odd numbers add up to n², for every n from 1 up', from: 1, max: 5000,
    // Adds the next odd number each time: the sum is really summed, never taken from the formula.
    checker: () => { let sum = 0n; return (n) => { sum += BigInt(2 * n - 1); const sq = BigInt(n) * BigInt(n); return sum === sq ? { ok: true, detail: `sum ${fmt(sum)}` } : { ok: false, detail: `the first ${n} odd numbers add up to ${fmt(sum)}, and ${n}² is ${fmt(sq)}` }; }; },
  },
  {
    id: 'power', text: '2^n is at least n², for every n from 1 up', from: 1, max: 2000,
    checker: () => (n) => {
      const a = 2n ** BigInt(n), b = BigInt(n) * BigInt(n);
      return a >= b ? { ok: true, detail: `${n}: fine` } : { ok: false, detail: `2^${n} = ${fmt(a)}, which is less than ${n}² = ${fmt(b)}` };
    },
  },
  {
    // The same claim with its one failure, n = 3, left out of what is claimed. A search
    // stops at the first failure, so without this the lab could never show that the
    // claim above holds from 4 on, which is what the lesson says about it.
    id: 'power-from-4', text: '2^n is at least n², for every n from 4 up', from: 4, max: 2000,
    checker: () => (n) => {
      const a = 2n ** BigInt(n), b = BigInt(n) * BigInt(n);
      return a >= b ? { ok: true, detail: `${n}: fine` } : { ok: false, detail: `2^${n} = ${fmt(a)}, which is less than ${n}² = ${fmt(b)}` };
    },
  },
  {
    id: 'cube', text: 'n³ − n divides exactly by 6, for every whole number n from 0 up', from: 0, max: 5000,
    checker: () => (n) => {
      const v = BigInt(n) ** 3n - BigInt(n);
      return v % 6n === 0n ? { ok: true, detail: `${n}: fine` } : { ok: false, detail: `${n}³ − ${n} = ${fmt(v)}, which leaves ${v % 6n} over` };
    },
  },
];
export const claimById = (id: string) => {
  const c = CLAIMS.find((x) => x.id === id);
  if (!c) throw new Error(`no claim called ${id}`);
  return c;
};

export type SearchResult = { claim: string; from: number; upTo: number; tested: number; counter: { n: number; detail: string } | null };
/** Tests from the claim's start up to and including upTo, stopping at the first failure. */
export function search(claim: Claim, upTo: number): SearchResult {
  if (!Number.isInteger(upTo) || upTo < claim.from || upTo > claim.max) throw new Error(`${claim.id} can be tested from ${claim.from} to ${claim.max}, not to ${upTo}`);
  const check = claim.checker();
  let tested = 0;
  for (let n = claim.from; n <= upTo; n++) {
    tested++;
    const c = check(n);
    if (!c.ok) return { claim: claim.id, from: claim.from, upTo, tested, counter: { n, detail: c.detail } };
  }
  return { claim: claim.id, from: claim.from, upTo, tested, counter: null };
}

// ---- Exact polynomials, for the induction step --------------------------------------------

export type Frac = { n: bigint; d: bigint };
const gcd = (a: bigint, b: bigint): bigint => (b === 0n ? (a < 0n ? -a : a) : gcd(b, a % b));
export function frac(n: bigint | number, d: bigint | number = 1): Frac {
  let N = BigInt(n), D = BigInt(d);
  if (D === 0n) throw new Error('a fraction cannot have 0 underneath');
  if (D < 0n) { N = -N; D = -D; }
  const g = gcd(N, D) || 1n;
  return { n: N / g, d: D / g };
}
const add = (a: Frac, b: Frac) => frac(a.n * b.d + b.n * a.d, a.d * b.d);
const mul = (a: Frac, b: Frac) => frac(a.n * b.n, a.d * b.d);
const isZero = (a: Frac) => a.n === 0n;

/** Coefficients, lowest power first: [1, 0, 2] is 1 + 2n². */
export type Poly = Frac[];
const trim = (p: Poly): Poly => { const q = [...p]; while (q.length > 1 && isZero(q[q.length - 1])) q.pop(); return q; };
export const poly = (...coeffs: (Frac | number)[]): Poly => trim(coeffs.map((c) => (typeof c === 'number' ? frac(c) : c)));
export const polyAdd = (a: Poly, b: Poly): Poly => trim(Array.from({ length: Math.max(a.length, b.length) }, (_, i) => add(a[i] ?? frac(0), b[i] ?? frac(0))));
export const polyScale = (a: Poly, by: Frac): Poly => trim(a.map((c) => mul(c, by)));
export const polySub = (a: Poly, b: Poly): Poly => polyAdd(a, polyScale(b, frac(-1)));
export const polyEqual = (a: Poly, b: Poly) => polySub(a, b).every(isZero);
export function polyAt(p: Poly, x: bigint | number): Frac {
  // Horner's rule, highest power first.
  return [...p].reverse().reduce((acc, c) => add(mul(acc, frac(x)), c), frac(0));
}
/** p(n + 1) as a polynomial in n, by expanding each (n + 1)^i with Pascal's triangle. */
export function polyShift(p: Poly): Poly {
  let out: Poly = [frac(0)];
  let row: bigint[] = [1n];
  p.forEach((c, i) => {
    if (i > 0) row = [1n, ...row.slice(1).map((x, j) => x + row[j]), 1n];
    out = polyAdd(out, row.map((b) => mul(c, frac(b))));
  });
  return out;
}

const showFrac = (f: Frac) => (f.d === 1n ? `${f.n}` : `${f.n}/${f.d}`);
/** Written highest power first in the letter given: "1/2 k² + 1/2 k", "2k", "k + 1". */
export function showPoly(p: Poly, letter = 'n'): string {
  const parts: string[] = [];
  for (let i = p.length - 1; i >= 0; i--) {
    const c = p[i];
    if (isZero(c)) continue;
    const negative = c.n < 0n, mag = frac(negative ? -c.n : c.n, c.d);
    const power = i === 0 ? '' : i === 1 ? letter : `${letter}${'⁰¹²³⁴⁵⁶⁷⁸⁹'[i] ?? `^${i}`}`;
    const one = mag.n === 1n && mag.d === 1n;
    const body = i === 0 ? showFrac(mag) : one ? power : mag.d === 1n ? `${showFrac(mag)}${power}` : `${showFrac(mag)} ${power}`;
    parts.push(parts.length ? `${negative ? '−' : '+'} ${body}` : `${negative ? '−' : ''}${body}`);
  }
  return parts.length ? parts.join(' ') : '0';
}

// ---- Induction on a claimed formula for 1 + 2 + ... + n -------------------------------------

export type Formula = { id: string; label: string; f: Poly };
/**
 * Three candidates for 1 + 2 + ... + n. One is right. One has a step that works and a
 * base that fails. One has a base that works, and even agrees at n = 2, and a step that fails.
 */
export const FORMULAS: Formula[] = [
  { id: 'plus-one', label: 'n(n + 1)/2 + 1', f: poly(1, frac(1, 2), frac(1, 2)) },
  { id: 'square', label: 'n² − n + 1', f: poly(1, -1, 1) },
  { id: 'gauss', label: 'n(n + 1)/2', f: poly(0, frac(1, 2), frac(1, 2)) },
];

export type Verdict = 'proved' | 'base-fails' | 'step-fails';
export type Induction = {
  /** f(1), which has to equal the sum of the first one number: 1. */
  baseValue: Frac;
  baseHolds: boolean;
  /** f(k + 1) − f(k) as a polynomial in k. The step holds exactly when this is k + 1. */
  stepDifference: Poly;
  stepHolds: boolean;
  verdict: Verdict;
  /** The first n at which the formula gives the wrong sum, or null if induction proves there is none. */
  firstWrong: number | null;
};

const K_PLUS_1 = poly(1, 1);
export function induction(f: Poly): Induction {
  const baseValue = polyAt(f, 1);
  const baseHolds = baseValue.n === 1n && baseValue.d === 1n;
  const stepDifference = polySub(polyShift(f), f);
  const stepHolds = polyEqual(stepDifference, K_PLUS_1);
  let firstWrong: number | null = null;
  if (!(baseHolds && stepHolds)) {
    // Two polynomials of degree d that agree at d + 1 points are equal, so a wrong formula
    // shows itself within degree + 1 values. The bound makes this loop a search that must end.
    const limit = Math.max(f.length, 3) + 1;
    let sum = 0n;
    for (let n = 1; n <= limit && firstWrong === null; n++) {
      sum += BigInt(n);
      const v = polyAt(f, n);
      if (!(v.d === 1n && v.n === sum)) firstWrong = n;
    }
    if (firstWrong === null) throw new Error('a formula failed induction but matched every value tried');
  }
  return { baseValue, baseHolds, stepDifference, stepHolds, verdict: !baseHolds ? 'base-fails' : !stepHolds ? 'step-fails' : 'proved', firstWrong };
}

/** The formula's first few values beside the real sums, for the lab's table. */
export function compareValues(f: Poly, upTo: number): { n: number; formula: string; sum: string; same: boolean }[] {
  let sum = 0n;
  return Array.from({ length: upTo }, (_, i) => {
    const n = i + 1;
    sum += BigInt(n);
    const v = polyAt(f, n);
    return { n, formula: showFrac(v), sum: `${sum}`, same: v.d === 1n && v.n === sum };
  });
}

// ---- The lab's state ----------------------------------------------------------------------

export type ProofState = { searches: SearchResult[]; verdicts: Record<string, Verdict | undefined> };
export const blankProof = (): ProofState => ({ searches: [], verdicts: {} });

/** Tested Euler's polynomial a fair way, stopped short of 40, and found nothing. */
export const sawEulerHold = (s: ProofState) => s.searches.some((r) => r.claim === 'euler' && r.upTo >= 20 && r.counter === null);
export const sawEulerBreak = (s: ProofState) => s.searches.some((r) => r.claim === 'euler' && r.counter?.n === 40);
export const sawFermatBreak = (s: ProofState) => s.searches.some((r) => r.claim === 'fermat' && r.counter?.n === 5);
export const verdictRight = (s: ProofState, id: string) => {
  const f = FORMULAS.find((x) => x.id === id);
  if (!f) throw new Error(`no formula called ${id}`);
  return s.verdicts[id] === induction(f.f).verdict;
};
export const allVerdictsRight = (s: ProofState) => FORMULAS.every((f) => verdictRight(s, f.id));

// Probability on a finite sample space, exactly. Every probability here is a fraction of
// whole numbers (bigint), never a float, so "independent" can be decided by equality instead
// of by "close enough". A lab that called two events independent because 0.02777 looked
// like 0.02778 would be teaching the wrong test.
//
// The random generator is seeded. A lesson check can then assert on a simulated number, and
// the page can say truthfully "seed 7 gives this, every time".

// ---- exact fractions ---------------------------------------------------------------------

export type Frac = { n: bigint; d: bigint };

const gcd = (a: bigint, b: bigint): bigint => { a = a < 0n ? -a : a; b = b < 0n ? -b : b; while (b) [a, b] = [b, a % b]; return a; };

export function frac(n: bigint | number, d: bigint | number = 1n): Frac {
  let N = BigInt(n), D = BigInt(d);
  // Loud, not NaN: a zero denominator here is always a caller's bug (conditioning on an
  // impossible event is handled before it reaches this point).
  if (D === 0n) throw new Error('fraction with denominator 0');
  if (D < 0n) { N = -N; D = -D; }
  const g = gcd(N, D) || 1n;
  return { n: N / g, d: D / g };
}
export const add = (a: Frac, b: Frac) => frac(a.n * b.d + b.n * a.d, a.d * b.d);
export const sub = (a: Frac, b: Frac) => frac(a.n * b.d - b.n * a.d, a.d * b.d);
export const mul = (a: Frac, b: Frac) => frac(a.n * b.n, a.d * b.d);
export const div = (a: Frac, b: Frac) => frac(a.n * b.d, a.d * b.n);
export const eq = (a: Frac, b: Frac) => a.n === b.n && a.d === b.d;
export const cmp = (a: Frac, b: Frac) => { const x = a.n * b.d - b.n * a.d; return x < 0n ? -1 : x > 0n ? 1 : 0; };
export const num = (a: Frac) => Number(a.n) / Number(a.d);
export const show = (a: Frac) => (a.d === 1n ? String(a.n) : `${a.n}/${a.d}`);
export const ZERO = frac(0), ONE = frac(1);
export function pow(a: Frac, k: number): Frac { let r = ONE; for (let i = 0; i < k; i++) r = mul(r, a); return r; }
/** A percentage with `places` decimals, rounded half up from the exact fraction (no float in between). */
export function percent(a: Frac, places = 1): string {
  const scale = 10n ** BigInt(places);
  const neg = a.n < 0n;
  const q = ((neg ? -a.n : a.n) * 100n * scale * 2n + a.d) / (a.d * 2n);
  const whole = q / scale, part = q % scale;
  return `${neg && q !== 0n ? '-' : ''}${whole}${places ? '.' + String(part).padStart(places, '0') : ''}%`;
}

// ---- a seeded generator ------------------------------------------------------------------

/** mulberry32: small, fast, and good enough for a classroom simulation. Not for security. */
export class Rng {
  s: number;
  constructor(seed: number) { this.s = (Math.floor(seed) >>> 0) || 1; }
  /** Uniform in [0, 1). */
  next(): number {
    this.s = (this.s + 0x6d2b79f5) | 0;
    let t = Math.imul(this.s ^ (this.s >>> 15), 1 | this.s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  /** A whole number from 0 to n - 1, each equally likely (to within 2^-32). */
  int(n: number): number { return Math.floor(this.next() * n); }
  /** One roll of a fair die with `sides` faces: 1 to sides. */
  die(sides = 6): number { return 1 + this.int(sides); }
}

// ---- two dice ----------------------------------------------------------------------------

export type Roll = readonly [number, number];
/** The sample space: all 36 ordered results of a first and a second die. */
export const TWO_DICE: Roll[] = Array.from({ length: 36 }, (_, i) => [1 + Math.floor(i / 6), 1 + (i % 6)] as const);

export type EventDef = { id: string; label: string; has: (r: Roll) => boolean };
// The order is the order of the lab's menus. Labels are short on purpose: they sit inside a
// <select> on a phone.
export const EVENTS: EventDef[] = [
  { id: 'first6', label: 'First die is 6', has: ([a]) => a === 6 },
  { id: 'sum7', label: 'Sum is 7', has: ([a, b]) => a + b === 7 },
  { id: 'sum8', label: 'Sum is 8', has: ([a, b]) => a + b === 8 },
  { id: 'sum10plus', label: 'Sum is 10 or more', has: ([a, b]) => a + b >= 10 },
  { id: 'double', label: 'A double', has: ([a, b]) => a === b },
  { id: 'any6', label: 'At least one 6', has: ([a, b]) => a === 6 || b === 6 },
  { id: 'firsteven', label: 'First die is even', has: ([a]) => a % 2 === 0 },
  { id: 'secondeven', label: 'Second die is even', has: ([, b]) => b % 2 === 0 },
  { id: 'sumeven', label: 'Sum is even', has: ([a, b]) => (a + b) % 2 === 0 },
  { id: 'firstlow', label: 'First die is 1 or 2', has: ([a]) => a <= 2 },
  { id: 'sum13', label: 'Sum is 13', has: ([a, b]) => a + b === 13 },
];
export const eventById = (id: string): EventDef => {
  const e = EVENTS.find((x) => x.id === id);
  if (!e) throw new Error(`no event called ${id}`);
  return e;
};

export type Pair = {
  a: string; b: string;
  nA: number; nB: number; nBoth: number; nEither: number;
  pA: Frac; pB: Frac; pBoth: Frac; pEither: Frac;
  /** P(A given B). null when B cannot happen: there is nothing to condition on. */
  aGivenB: Frac | null;
  bGivenA: Frac | null;
  independent: boolean;
  exclusive: boolean;
};

/** Everything the lab shows about two events, by counting outcomes. */
export function compare(aId: string, bId: string): Pair {
  const A = eventById(aId), B = eventById(bId);
  let nA = 0, nB = 0, nBoth = 0, nEither = 0;
  for (const r of TWO_DICE) {
    const a = A.has(r), b = B.has(r);
    if (a) nA++;
    if (b) nB++;
    if (a && b) nBoth++;
    if (a || b) nEither++;
  }
  const pA = frac(nA, 36), pB = frac(nB, 36), pBoth = frac(nBoth, 36), pEither = frac(nEither, 36);
  return {
    a: aId, b: bId, nA, nB, nBoth, nEither, pA, pB, pBoth, pEither,
    aGivenB: nB ? frac(nBoth, nB) : null,
    bGivenA: nA ? frac(nBoth, nA) : null,
    // The definition, with no division, so it also covers events of probability 0.
    independent: eq(pBoth, mul(pA, pB)),
    exclusive: nBoth === 0,
  };
}

/** A sentence for the lab's verdict line. Every number in it comes from `compare`. */
export function verdict(p: Pair): string {
  const A = eventById(p.a).label, B = eventById(p.b).label;
  if (p.a === p.b) return `A and B are the same event, so knowing B settles A completely. An event is independent of itself only when its probability is 0 or 1.`;
  if (p.nA === 0 || p.nB === 0) return `"${p.nA === 0 ? A : B}" can't happen: no outcome is in it. An impossible event is independent of everything by the definition, which is correct and tells you nothing.`;
  const given = p.aGivenB!;
  if (p.independent) return `Independent. P(A and B) = ${show(p.pBoth)}, and P(A) × P(B) = ${show(p.pA)} × ${show(p.pB)} = ${show(mul(p.pA, p.pB))}. Knowing B happened leaves A where it was: P(A given B) = ${show(given)} = P(A).`;
  // No superlative here. This once read "as far from it as two events get", which is false:
  // "Sum is 7" and "A double" exclude each other, yet learning that one did NOT happen barely
  // moves the other (1/6 to 1/5). An event and its opposite are the pair settled both ways.
  if (p.exclusive) return `Not independent: they can't both happen, so knowing B happened drops A from ${show(p.pA)} to 0. Mutually exclusive is not the same as independent.`;
  const dir = cmp(given, p.pA) > 0 ? 'raises' : 'lowers';
  return `Not independent. P(A and B) = ${show(p.pBoth)}, but P(A) × P(B) = ${show(mul(p.pA, p.pB))}. Knowing B happened ${dir} A from ${show(p.pA)} to ${show(given)}.`;
}

export type Tally = { rolls: number; a: number; b: number; both: number };
/** Roll two dice `rolls` times and count. One random run: a different seed gives different counts. */
export function rollMany(aId: string, bId: string, rolls: number, seed: number): Tally {
  const A = eventById(aId), B = eventById(bId), rng = new Rng(seed);
  const t: Tally = { rolls, a: 0, b: 0, both: 0 };
  for (let i = 0; i < rolls; i++) {
    const r: Roll = [rng.die(), rng.die()];
    const a = A.has(r), b = B.has(r);
    if (a) t.a++;
    if (b) t.b++;
    if (a && b) t.both++;
  }
  return t;
}

// ---- the classic exact answers the lesson quotes ------------------------------------------

/** P(at least one success in `tries` independent tries, each succeeding with probability p). */
export const atLeastOne = (p: Frac, tries: number): Frac => sub(ONE, pow(sub(ONE, p), tries));

/** P(no two of `k` items share a slot), `slots` equally likely slots, items placed independently. */
export function allDifferent(k: number, slots: number): Frac {
  let p = ONE;
  for (let i = 0; i < k; i++) p = mul(p, frac(slots - i, slots));
  return p;
}
/** P(at least two of k share a slot): the birthday problem with `slots` days. */
export const sharedSlot = (k: number, slots: number): Frac => sub(ONE, allDifferent(k, slots));
/** The smallest group in which a shared slot is more likely than not. */
export function birthdayThreshold(slots: number): number {
  let p = 1;
  for (let k = 1; ; k++) { p *= (slots - (k - 1)) / slots; if (1 - p > 0.5) return k; }
}

// ---- the lab ------------------------------------------------------------------------------

/** What the Sample Space Lab has shown so far. The mission reads this, never the clicks. */
export class ChanceLab {
  // The opening pair is dependent the dull way (B lowers A), so no mission step is true
  // before the learner has done anything.
  a = 'sum8';
  b = 'firstlow';
  seen: Pair[] = [];
  tallies: { pair: Pair; tally: Tally; seed: number }[] = [];
  constructor() { this.look(); }
  pair(): Pair { return compare(this.a, this.b); }
  look() { this.seen.push(this.pair()); }
  set(which: 'a' | 'b', id: string) { eventById(id); this[which] = id; this.look(); }
  roll(rolls: number, seed: number): Tally {
    const tally = rollMany(this.a, this.b, rolls, seed);
    this.tallies.push({ pair: this.pair(), tally, seed });
    return tally;
  }
}

const proper = (p: Pair) => p.a !== p.b && p.nA > 0 && p.nB > 0 && p.nA < 36 && p.nB < 36;
export const sawEvidence = (l: ChanceLab) => l.seen.some((p) => proper(p) && p.aGivenB !== null && cmp(p.aGivenB, p.pA) > 0);
export const sawExclusive = (l: ChanceLab) => l.seen.some((p) => proper(p) && p.exclusive);
export const sawIndependent = (l: ChanceLab) => l.seen.some((p) => proper(p) && p.independent);
export const sawBigRun = (l: ChanceLab) => l.tallies.some((t) => proper(t.pair) && t.pair.independent && t.tally.rolls >= 1000);

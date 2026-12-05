// Counting for the lesson math/counting and its Counting Lab: how many ways to pick k
// things from n, under the two questions that decide the formula (does order matter, may
// a thing repeat), plus the pigeonhole bound and inclusion-exclusion. No DOM.
//
// Counts are BigInt, because 52! has 68 digits and a JavaScript number is exact only to
// about 16. Every formula here is also checked against arrangements() in
// tests/math-a-counting.test.ts: the brute-force list is the ground truth, and the
// formula has to give its length.

export function factorial(n: number): bigint {
  if (!Number.isInteger(n) || n < 0) throw new Error('factorial needs a whole number of at least 0');
  let out = 1n;
  for (let i = 2; i <= n; i++) out *= BigInt(i);
  return out;
}

/** Ordered picks of k different things from n: n × (n − 1) × ... for k factors. */
export function permutations(n: number, k: number): bigint {
  check(n, k);
  let out = 1n;
  for (let i = 0; i < k; i++) out *= BigInt(n - i);
  return out; // 0 when k > n: a factor of 0 turns up, and there really are none
}

/** Unordered picks of k different things from n: the ordered count with each group's k! orders merged. */
export function combinations(n: number, k: number): bigint {
  check(n, k);
  return permutations(n, k) / factorial(k);
}

export type Pick = { n: number; k: number; ordered: boolean; repeats: boolean };
const check = (n: number, k: number) => {
  if (!Number.isInteger(n) || !Number.isInteger(k) || n < 0 || k < 0) throw new Error('n and k must be whole numbers of at least 0');
};

export function count({ n, k, ordered, repeats }: Pick): bigint {
  check(n, k);
  if (ordered && repeats) return BigInt(n) ** BigInt(k);
  if (ordered) return permutations(n, k);
  if (!repeats) return combinations(n, k);
  // k things from n kinds, repeats allowed, order ignored. Picking nothing is one way even
  // from no kinds at all; picking something from no kinds is none.
  return n === 0 ? (k === 0 ? 1n : 0n) : combinations(n + k - 1, k);
}

/** The formula as a learner would write it, with this n and k in place. */
export function formula({ n, k, ordered, repeats }: Pick): string {
  if (ordered && repeats) return `n^k = ${n}^${k}`;
  if (ordered) return k === 0 ? 'an empty product = 1' : k > n ? `no way to pick ${k} different things from ${n}` : `n × (n − 1) × ... for k factors = ${Array.from({ length: k }, (_, i) => n - i).join(' × ')}`;
  if (!repeats) return k > n ? `no way to pick ${k} different things from ${n}` : `(ordered count) ÷ k! = ${permutations(n, k).toLocaleString('en-GB')} ÷ ${factorial(k).toLocaleString('en-GB')}`;
  // With n = 0 the general formula reads "choose 0 from -1". count() treats this case apart, and so must the words.
  if (n === 0) return k === 0 ? 'nothing to pick from, and picking nothing is the one way to do that' : 'nothing to pick from';
  return `choose k from n + k − 1 = choose ${k} from ${n + k - 1}`;
}

/**
 * Every pick, written out, as lists of item indexes 0..n-1. The ground truth for count().
 * Unordered picks are listed once, in non-decreasing order. Refuses lists too long to show.
 */
export function arrangements(p: Pick, limit = 5000): number[][] {
  if (count(p) > BigInt(limit)) throw new Error(`that is ${count(p)} picks, more than the ${limit} this will list`);
  const out: number[][] = [];
  const grow = (sofar: number[]) => {
    if (sofar.length === p.k) { out.push(sofar); return; }
    for (let i = 0; i < p.n; i++) {
      if (!p.repeats && sofar.includes(i)) continue;
      if (!p.ordered && sofar.length && i < sofar[sofar.length - 1]) continue;
      grow([...sofar, i]);
    }
  };
  grow([]);
  return out;
}

/** The lab lists every pick when there are at most this many. */
export const LIST_LIMIT = 120;
/** The lab names things 0 to 9 or A to Z, so it can only write out picks from this many. */
export const NAMEABLE = 26;
/**
 * What the lab does about listing. 'no-names' is kept apart from 'too-many' because the
 * reasons differ: 30 picks of one thing from 30 are few enough to list, and telling the
 * learner they are too many would be false.
 */
export type Listing = 'nothing' | 'list' | 'too-many' | 'no-names';
export function listing(p: Pick): Listing {
  const total = count(p);
  if (total === 0n) return 'nothing';
  if (total > BigInt(LIST_LIMIT)) return 'too-many';
  return p.n > NAMEABLE ? 'no-names' : 'list';
}

/** With `items` things in `boxes` boxes, some box holds at least this many. */
export function pigeonhole(items: number, boxes: number): number {
  if (!Number.isInteger(items) || !Number.isInteger(boxes) || items < 0 || boxes < 1) throw new Error('needs whole numbers, with at least one box');
  return Math.ceil(items / boxes);
}

/** |A ∪ B ∪ C| from the sizes of the sets and of their overlaps. */
export function unionOfThree(a: number, b: number, c: number, ab: number, ac: number, bc: number, abc: number): number {
  return a + b + c - ab - ac - bc + abc;
}

export const group = (n: bigint) => n.toLocaleString('en-GB');

// ---- The lab's state ----------------------------------------------------------------------

export type CountingState = { seen: Pick[] };
export const sawPick = (s: CountingState, want: Pick) => s.seen.some((p) => p.n === want.n && p.k === want.k && p.ordered === want.ordered && p.repeats === want.repeats);

/** What the mission asks for, in order. The tests work each out by listing or a second formula. */
export const TARGETS = {
  pin: { n: 10, k: 4, ordered: true, repeats: true },
  podium: { n: 8, k: 3, ordered: true, repeats: false },
  team: { n: 8, k: 3, ordered: false, repeats: false },
  hand: { n: 52, k: 5, ordered: false, repeats: false },
} satisfies Record<string, Pick>;

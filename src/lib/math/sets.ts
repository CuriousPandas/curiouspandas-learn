// Finite sets, relations and functions for the lesson math/sets-and-functions and its
// Relation Lab. No DOM. Everything is small and exhaustive on purpose: each property is
// decided by looking at every element or pair, and when one fails the answer names the
// witness, because "not transitive" teaches nothing until you see the missing pair.
//
// Ground truth, in tests/math-a-sets.test.ts: every one of the 65,536 relations on a
// four-element set is run through these checks and through definitions written a second
// way (matrix powers, partitions), and every function grid the lab can show is counted
// against the closed forms.

export type Pair = [string, string];
/** A relation from A to B: which ordered pairs are in it. Use on A = B for "a relation on A". */
export type Relation = { from: string[]; to: string[]; pairs: Set<string> };

export const key = (a: string, b: string) => `${a},${b}`;
export const has = (r: Relation, a: string, b: string) => r.pairs.has(key(a, b));
export function relation(from: string[], to: string[], pairs: Pair[] = []): Relation {
  const r: Relation = { from, to, pairs: new Set() };
  for (const [a, b] of pairs) {
    if (!from.includes(a) || !to.includes(b)) throw new Error(`(${a}, ${b}) is not a pair from these sets`);
    r.pairs.add(key(a, b));
  }
  return r;
}
export function toggle(r: Relation, a: string, b: string) {
  if (!r.from.includes(a) || !r.to.includes(b)) throw new Error(`(${a}, ${b}) is not a pair from these sets`);
  if (!r.pairs.delete(key(a, b))) r.pairs.add(key(a, b));
}

// ---- Sets ----------------------------------------------------------------------------

export const union = <T>(a: T[], b: T[]) => [...new Set([...a, ...b])];
export const intersection = <T>(a: T[], b: T[]) => [...new Set(a)].filter((x) => b.includes(x));
export const difference = <T>(a: T[], b: T[]) => [...new Set(a)].filter((x) => !b.includes(x));
export const isSubset = <T>(a: T[], b: T[]) => a.every((x) => b.includes(x));
/** Every subset, the empty one first. A set of n things has 2^n of them. */
export function powerSet<T>(a: T[]): T[][] {
  const items = [...new Set(a)];
  return Array.from({ length: 2 ** items.length }, (_, mask) => items.filter((_, i) => (mask >> i) & 1));
}
export const cartesian = <A, B>(a: A[], b: B[]): [A, B][] => a.flatMap((x) => b.map((y): [A, B] => [x, y]));

// ---- Properties of a relation on one set ------------------------------------------------

export type Verdict = { holds: boolean; why: string };
const yes = (why: string): Verdict => ({ holds: true, why });
const no = (why: string): Verdict => ({ holds: false, why });
const p = (a: string, b: string) => `(${a}, ${b})`;
const onOneSet = (r: Relation) => {
  if (r.from.join() !== r.to.join()) throw new Error('this property is only defined for a relation on one set');
  return r.from;
};

export function reflexive(r: Relation): Verdict {
  const missing = onOneSet(r).find((a) => !has(r, a, a));
  return missing === undefined ? yes('Every element is related to itself.') : no(`${p(missing, missing)} is missing.`);
}

export function symmetric(r: Relation): Verdict {
  const A = onOneSet(r);
  for (const a of A) for (const b of A) if (has(r, a, b) && !has(r, b, a)) return no(`${p(a, b)} is in, but ${p(b, a)} is not.`);
  return yes('Every pair that is in has its mirror image in too.');
}

export function antisymmetric(r: Relation): Verdict {
  const A = onOneSet(r);
  for (const a of A) for (const b of A) if (a !== b && has(r, a, b) && has(r, b, a)) return no(`${p(a, b)} and ${p(b, a)} are both in, and ${a} is not ${b}.`);
  return yes('No two different elements are related in both directions.');
}

export function transitive(r: Relation): Verdict {
  const A = onOneSet(r);
  for (const a of A) for (const b of A) for (const c of A) {
    if (has(r, a, b) && has(r, b, c) && !has(r, a, c)) return no(`${p(a, b)} and ${p(b, c)} are in, but ${p(a, c)} is not.`);
  }
  return yes('Whenever two pairs chain, the shortcut pair is in too.');
}

export const isEquivalence = (r: Relation) => reflexive(r).holds && symmetric(r).holds && transitive(r).holds;
export const isPartialOrder = (r: Relation) => reflexive(r).holds && antisymmetric(r).holds && transitive(r).holds;

/**
 * The groups an equivalence relation sorts its set into. Null when the relation is not
 * an equivalence: then "everything related to a" need not be a consistent group at all.
 */
export function classes(r: Relation): string[][] | null {
  if (!isEquivalence(r)) return null;
  const out: string[][] = [];
  for (const a of r.from) if (!out.some((c) => c.includes(a))) out.push(r.from.filter((b) => has(r, a, b)));
  return out;
}

// ---- A relation as a function ------------------------------------------------------------

/** A function gives each input exactly one output. Zero is as wrong as two. */
export function isFunction(r: Relation): Verdict {
  for (const a of r.from) {
    const outs = r.to.filter((b) => has(r, a, b));
    if (outs.length === 0) return no(`${a} has no output.`);
    if (outs.length > 1) return no(`${a} has ${outs.length} outputs: ${outs.join(' and ')}.`);
  }
  return yes('Every input has exactly one output.');
}

const outputOf = (r: Relation, a: string) => r.to.find((b) => has(r, a, b))!;
const notAFunction = no('Not a function, so the question does not apply yet.');

/** One-to-one: no two inputs share an output. */
export function injective(r: Relation): Verdict {
  if (!isFunction(r).holds) return notAFunction;
  for (const b of r.to) {
    const ins = r.from.filter((a) => outputOf(r, a) === b);
    if (ins.length > 1) return no(`${ins.join(' and ')} both go to ${b}.`);
  }
  return yes('No two inputs share an output.');
}

/** Onto: every element of the codomain is hit. */
export function surjective(r: Relation): Verdict {
  if (!isFunction(r).holds) return notAFunction;
  const missed = r.to.filter((b) => !r.from.some((a) => outputOf(r, a) === b));
  return missed.length ? no(`Nothing goes to ${missed.join(' or ')}.`) : yes('Every possible output is hit by some input.');
}

export const bijective = (r: Relation) => injective(r).holds && surjective(r).holds;

/**
 * What counting alone already settles, before anyone looks at the arrows. More inputs
 * than outputs forces a shared output: that is the pigeonhole principle of math/counting.
 */
export function sizeLimits(inputs: number, outputs: number): { injectivePossible: boolean; surjectivePossible: boolean } {
  return { injectivePossible: inputs <= outputs, surjectivePossible: inputs >= outputs };
}

// ---- The lab's state ----------------------------------------------------------------------

export const REL_SET = ['1', '2', '3', '4'];
export const FN_INPUTS = ['a', 'b', 'c'];
export const FN_OUTPUT_SIZES = [2, 3, 4];
export const fnOutputs = (n: number) => ['1', '2', '3', '4'].slice(0, n);

/** What the learner has built so far, by name. Each is set when the grid really was in that state. */
export type Achievement = 'reflexive-symmetric-not-transitive' | 'two-classes' | 'order' | 'injective-not-onto' | 'onto-not-injective' | 'bijection';

export class RelationLab {
  rel = relation(REL_SET, REL_SET);
  /** One grid per codomain size, so switching size and back does not wipe the work. */
  fns = new Map(FN_OUTPUT_SIZES.map((n) => [n, relation(FN_INPUTS, fnOutputs(n))]));
  outputs = 4;
  seen = new Set<Achievement>();

  get fn(): Relation { return this.fns.get(this.outputs)!; }

  toggleRel(a: string, b: string) { toggle(this.rel, a, b); this.note(); }
  toggleFn(a: string, b: string) { toggle(this.fn, a, b); this.note(); }
  setOutputs(n: number) {
    if (!this.fns.has(n)) throw new Error(`no grid with ${n} outputs`);
    this.outputs = n;
    this.note();
  }
  clearRel() { this.rel.pairs.clear(); }
  clearFn() { this.fn.pairs.clear(); }

  private note() {
    const r = this.rel;
    if (reflexive(r).holds && symmetric(r).holds && !transitive(r).holds) this.seen.add('reflexive-symmetric-not-transitive');
    if (classes(r)?.length === 2) this.seen.add('two-classes');
    // An order that orders something: the bare diagonal passes all three tests and compares nothing.
    // Only once the grouping step is behind: the diagonal plus one pair is an order too, and the
    // learner passes through it on the way to the first step without having meant one.
    if (this.seen.has('two-classes') && isPartialOrder(r) && r.pairs.size > r.from.length) this.seen.add('order');
    const f = this.fn;
    if (injective(f).holds && !surjective(f).holds) this.seen.add('injective-not-onto');
    if (surjective(f).holds && !injective(f).holds) this.seen.add('onto-not-injective');
    if (bijective(f)) this.seen.add('bijection');
  }
}

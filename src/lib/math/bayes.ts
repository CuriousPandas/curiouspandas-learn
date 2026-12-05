// Bayes' rule for a yes/no test, exactly. Inputs and outputs are fractions (see prob.ts), so
// the lab's "9.02%" is the rounded form of an exact number and not the end of a chain of
// float roundings.
//
// Words used the way medicine uses them:
//   prevalence   P(has it)                       the base rate
//   sensitivity  P(positive given has it)
//   specificity  P(negative given does not)      so the false positive rate is 1 - specificity
//   PPV          P(has it given positive)        the number the patient wants

import { Rng, ONE, ZERO, add, cmp, div, frac, mul, sub, type Frac } from './prob.ts';

export type Test = { prevalence: Frac; sensitivity: Frac; specificity: Frac };

export type Table = {
  /** Shares of the whole population. The four add up to exactly 1: this is the joint distribution. */
  truePos: Frac; falseNeg: Frac; falsePos: Frac; trueNeg: Frac;
  /** The marginals: P(positive) and P(negative). */
  positive: Frac; negative: Frac;
  /** P(has it given positive). null when nobody can test positive. */
  ppv: Frac | null;
  /** P(does not have it given negative). null when nobody can test negative. */
  npv: Frac | null;
};

export function table(t: Test): Table {
  for (const [k, v] of Object.entries(t)) if (cmp(v, ZERO) < 0 || cmp(v, ONE) > 0) throw new Error(`${k} must be a probability from 0 to 1`);
  const well = sub(ONE, t.prevalence);
  const truePos = mul(t.prevalence, t.sensitivity);
  const falseNeg = mul(t.prevalence, sub(ONE, t.sensitivity));
  const falsePos = mul(well, sub(ONE, t.specificity));
  const trueNeg = mul(well, t.specificity);
  const positive = add(truePos, falsePos), negative = add(falseNeg, trueNeg);
  return {
    truePos, falseNeg, falsePos, trueNeg, positive, negative,
    ppv: positive.n === 0n ? null : div(truePos, positive),
    npv: negative.n === 0n ? null : div(trueNeg, negative),
  };
}

/**
 * The chance of having it after `positives` positive results in a row, each from a fresh run
 * of the same test. This ASSUMES the results are conditionally independent: given whether
 * the person really has it, one result tells you nothing about the next. A test that is
 * wrong for a reason that stays with the person (a cross-reacting antibody, say) breaks
 * that, and the second positive is then worth much less than this says.
 */
export function afterPositives(t: Test, positives: number): Frac | null {
  let p: Frac | null = t.prevalence;
  for (let i = 0; i < positives && p; i++) p = table({ ...t, prevalence: p }).ppv;
  return p;
}

/** Odds form: posterior odds = prior odds × likelihood ratio. The same rule, one multiplication. */
export function likelihoodRatio(t: Test): Frac | null {
  const fpr = sub(ONE, t.specificity);
  return fpr.n === 0n ? null : div(t.sensitivity, fpr);
}

export type Town = { people: number; seed: number; truePos: number; falseNeg: number; falsePos: number; trueNeg: number };
/** Draw a town at random: each person has it with the prevalence, then is tested. One random run. */
export function simulate(t: Test, people: number, seed: number): Town {
  const rng = new Rng(seed);
  const prev = Number(t.prevalence.n) / Number(t.prevalence.d);
  const sens = Number(t.sensitivity.n) / Number(t.sensitivity.d);
  const spec = Number(t.specificity.n) / Number(t.specificity.d);
  const town: Town = { people, seed, truePos: 0, falseNeg: 0, falsePos: 0, trueNeg: 0 };
  for (let i = 0; i < people; i++) {
    const ill = rng.next() < prev;
    const u = rng.next();
    if (ill) { if (u < sens) town.truePos++; else town.falseNeg++; }
    else if (u < spec) town.trueNeg++;
    else town.falsePos++;
  }
  return town;
}

// ---- the lab's menus ----------------------------------------------------------------------

// Menus, not sliders: each choice is an exact fraction, and a phone gets a native picker.
export const PREVALENCES: { id: string; label: string; value: Frac }[] = [
  { id: '10000', label: '1 in 10,000', value: frac(1, 10000) },
  { id: '1000', label: '1 in 1,000', value: frac(1, 1000) },
  { id: '100', label: '1 in 100', value: frac(1, 100) },
  { id: '10', label: '1 in 10', value: frac(1, 10) },
  { id: '2', label: '1 in 2', value: frac(1, 2) },
];
export const SENSITIVITIES: { id: string; label: string; value: Frac }[] = [
  { id: '70', label: '70%', value: frac(70, 100) },
  { id: '90', label: '90%', value: frac(90, 100) },
  { id: '99', label: '99%', value: frac(99, 100) },
  { id: '100', label: '100%', value: frac(1) },
];
export const SPECIFICITIES: { id: string; label: string; value: Frac }[] = [
  { id: '91', label: '91%', value: frac(91, 100) },
  { id: '95', label: '95%', value: frac(95, 100) },
  { id: '99', label: '99%', value: frac(99, 100) },
  { id: '99.9', label: '99.9%', value: frac(999, 1000) },
  { id: '99.99', label: '99.99%', value: frac(9999, 10000) },
];
const pick = <T extends { id: string }>(list: T[], id: string): T => {
  const x = list.find((o) => o.id === id);
  if (!x) throw new Error(`no option ${id}`);
  return x;
};

export type Seen = { prev: string; sens: string; spec: string; ppv: Frac | null };

/** What the Bayes Lab has shown. The mission reads this. */
export class BayesLab {
  prev = '100';
  sens = '90';
  spec = '91';
  seen: Seen[] = [];
  retests: Seen[] = [];
  towns: (Seen & { town: Town })[] = [];
  constructor() { this.look(); }
  test(): Test { return { prevalence: pick(PREVALENCES, this.prev).value, sensitivity: pick(SENSITIVITIES, this.sens).value, specificity: pick(SPECIFICITIES, this.spec).value }; }
  now(): Seen { return { prev: this.prev, sens: this.sens, spec: this.spec, ppv: table(this.test()).ppv }; }
  look() { this.seen.push(this.now()); }
  set(which: 'prev' | 'sens' | 'spec', id: string) {
    pick(which === 'prev' ? PREVALENCES : which === 'sens' ? SENSITIVITIES : SPECIFICITIES, id);
    this[which] = id;
    this.look();
  }
  retest(): Frac | null { this.retests.push(this.now()); return afterPositives(this.test(), 2); }
  town(people: number, seed: number): Town {
    const town = simulate(this.test(), people, seed);
    this.towns.push({ ...this.now(), town });
    return town;
  }
}

const HALF = frac(1, 2);
const is99 = (s: Seen) => s.sens === '99' && s.spec === '99';
export const sawHeadline = (l: BayesLab) => l.seen.some((s) => s.prev === '1000' && is99(s));
/** The same 99%/99% test made trustworthy by who gets tested, not by a better test. */
export const sawBaseRateFix = (l: BayesLab) => l.seen.some((s) => is99(s) && s.ppv !== null && cmp(s.ppv, HALF) >= 0);
/** At 1 in 1,000, a positive that is more likely right than wrong. Sensitivity alone never gets there: specificity 99.99% does, and so does 99.9% together with sensitivity 100%. */
export const sawSpecificityFix = (l: BayesLab) => l.seen.some((s) => s.prev === '1000' && s.ppv !== null && cmp(s.ppv, HALF) > 0);
export const sawRetest = (l: BayesLab) => l.retests.some((s) => s.prev === '1000' && is99(s));
export const sawTown = (l: BayesLab) => l.towns.some((s) => s.prev === '1000' && is99(s) && s.town.people >= 100000);

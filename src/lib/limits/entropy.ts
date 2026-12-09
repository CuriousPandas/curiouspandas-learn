// The information lesson's lab: surprise in bits, entropy as average surprise, and yes/no
// questions as the thing a bit measures.
//
// Probabilities are whole-number weights over their total, so "1/8" on screen is exactly 1/8.
// Bits are logarithms and are shown rounded; where a comparison decides something (a mission
// step, "is this the maximum?") it is made with a tolerance and the tests check the cases
// against closed forms and against every weighting on the lab's sliders.

/** Surprise of an outcome with probability p, in bits: how many halvings take 1 down to p. */
export function surprise(p: number): number {
  if (!(p > 0 && p <= 1)) throw new Error(`a surprise needs a probability above 0 and at most 1, not ${p}`);
  return p === 1 ? 0 : -Math.log2(p);
}

/** Probabilities from weights. Weights must be whole, not negative, and not all zero. */
export function probabilities(weights: number[]): number[] {
  if (weights.some((w) => !Number.isInteger(w) || w < 0)) throw new Error('weights are whole numbers, 0 or more');
  const total = weights.reduce((a, b) => a + b, 0);
  if (total === 0) throw new Error('at least one outcome needs a weight above 0');
  return weights.map((w) => w / total);
}

/** Entropy in bits: each outcome's surprise, weighted by how often it happens. An outcome that never happens adds nothing. */
export function entropy(weights: number[]): number {
  return probabilities(weights).reduce((h, p) => (p > 0 ? h + p * surprise(p) : h), 0);
}

/** Entropy of one yes/no answer that is "yes" with probability p. */
export const binaryEntropy = (p: number): number => (p <= 0 || p >= 1 ? 0 : p * surprise(p) + (1 - p) * surprise(1 - p));

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
/** A weight over the total, in lowest terms. */
export function fraction(w: number, total: number): string {
  if (w === 0) return '0';
  const g = gcd(w, total);
  return total / g === 1 ? '1' : `${w / g}/${total / g}`;
}

export const SAME = 1e-9;

/** Average number of yes/no questions if you ask "is it the likeliest? the next likeliest? ..." in turn.
 *  The last two outcomes left need one question between them. Outcomes of weight 0 are never asked about. */
export function inTurnQuestions(weights: number[]): number {
  const p = probabilities(weights).filter((x) => x > 0).sort((a, b) => b - a);
  if (p.length === 1) return 0;
  return p.reduce((t, x, i) => t + x * Math.min(i + 1, p.length - 1), 0);
}

/** Questions needed if every question splits the outcomes still possible into two halves by count
 *  (ignoring how likely each is). The worst case, and for a power of two the only case. */
export function halvingQuestions(outcomes: number): number {
  if (!Number.isInteger(outcomes) || outcomes < 1) throw new Error('count the outcomes with a whole number, 1 or more');
  return Math.ceil(Math.log2(outcomes));
}

/** How the bench words that figure. Only a power of two can be halved every time; otherwise some
 *  split is uneven, the outcomes on its smaller side are found a question sooner, and the figure
 *  is the most it can take. The page once printed "takes 2" for three outcomes, where the cost is
 *  1 question for one outcome and 2 for the other two, as if 2 were the cost (review finding L2-11). */
export function halvingSentence(outcomes: number): string {
  const most = halvingQuestions(outcomes);
  return 2 ** most === outcomes
    ? `Halving the list of outcomes each time takes ${most}.`
    : `Halving the list of outcomes each time takes up to ${most}: ${outcomes} outcomes can't be split into equal halves every time, so some are found sooner.`;
}

export type Row = { name: string; weight: number; p: number; shown: string; bits: number | null; share: number };
export type Bench = { rows: Row[]; entropy: number; max: number; live: number; inTurn: number; halving: number };

export const OUTCOMES = ['A', 'B', 'C', 'D'];

/** Everything the bench shows for one setting of the four sliders. */
export function bench(weights: number[]): Bench {
  if (weights.length !== OUTCOMES.length) throw new Error(`the bench has ${OUTCOMES.length} outcomes`);
  const p = probabilities(weights), total = weights.reduce((a, b) => a + b, 0);
  const rows = p.map((x, i) => ({ name: OUTCOMES[i], weight: weights[i], p: x, shown: fraction(weights[i], total), bits: x > 0 ? surprise(x) : null, share: x > 0 ? x * surprise(x) : 0 }));
  const live = p.filter((x) => x > 0).length;
  return { rows, entropy: entropy(weights), max: Math.log2(live), live, inTurn: inTurnQuestions(weights), halving: halvingQuestions(live) };
}

/** A small seeded generator (mulberry32), so a round can be replayed and checked. Not for secrets. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export const GAME_SIZE = 16;

export type Asked = {
  /** The question was "is it m or less?". */
  m: number;
  /** How many numbers were still possible before it, and how many of those the question's "yes" covered. */
  before: number; yesCount: number;
  answer: boolean;
  after: number;
  /** Bits this answer gave: log2(before / after). */
  bits: number;
  /** Bits the question gives on average over both answers. 1 exactly when it halves what is left. */
  average: number;
};

/** One round of "which of 16 numbers is it?", played with questions of the form "is it m or less?". */
export class GuessRound {
  secret: number;
  lo = 1;
  hi = GAME_SIZE;
  asked: Asked[] = [];
  constructor(seed: number) { this.secret = 1 + Math.floor(rng(seed)() * GAME_SIZE); }
  get left() { return this.hi - this.lo + 1; }
  get found() { return this.left === 1; }
  /** Bits gathered so far. Always log2(16 / left), whatever was asked. */
  get bits() { return Math.log2(GAME_SIZE / this.left); }
  ask(m: number): Asked {
    if (this.found) throw new Error(`the number is already known: it is ${this.lo}`);
    if (!Number.isInteger(m) || m < this.lo || m >= this.hi) throw new Error(`ask about a number from ${this.lo} to ${this.hi - 1}: any other question has an answer you already know`);
    const before = this.left, yesCount = m - this.lo + 1, answer = this.secret <= m;
    if (answer) this.hi = m; else this.lo = m + 1;
    const a = { m, before, yesCount, answer, after: this.left, bits: Math.log2(before / this.left), average: binaryEntropy(yesCount / before) };
    this.asked.push(a);
    return a;
  }
}

export type Preset = { id: string; label: string; weights: number[] };
export const PRESETS: Preset[] = [
  { id: 'coin', label: 'A fair coin', weights: [1, 1, 0, 0] },
  { id: 'bent', label: 'A coin that lands A nine times in ten', weights: [9, 1, 0, 0] },
  { id: 'four', label: 'Four equally likely', weights: [1, 1, 1, 1] },
  { id: 'skew', label: 'Mostly A', weights: [13, 1, 1, 1] },
];
export const MAX_WEIGHT = 16;

/** What the learner has done in the lab. */
export class InfoLab {
  seed = 1;
  round = new GuessRound(1);
  finished: GuessRound[] = [];
  weights = [1, 1, 0, 0];
  seen: number[][] = [[1, 1, 0, 0]];

  newRound(): GuessRound {
    this.seed += 1;
    this.round = new GuessRound(this.seed);
    return this.round;
  }
  ask(m: number): Asked {
    const a = this.round.ask(m);
    if (this.round.found) this.finished.push(this.round);
    return a;
  }
  setWeights(weights: number[]): Bench {
    if (weights.some((w) => w > MAX_WEIGHT)) throw new Error(`weights go up to ${MAX_WEIGHT}`);
    const b = bench(weights);
    this.weights = [...weights];
    this.seen.push([...weights]);
    return b;
  }
  setWeight(i: number, w: number): Bench { const next = [...this.weights]; next[i] = w; return this.setWeights(next); }
  now(): Bench { return bench(this.weights); }
  /** Every question ever asked, in finished rounds and the current one. */
  questions(): Asked[] { return [...this.finished.flatMap((r) => r.asked), ...(this.round.found ? [] : this.round.asked)]; }
}

/** A finished round in which every question split what was left exactly in half. Luck cannot do this:
 *  it is judged on the questions, not on the answers. Such a round always takes exactly 4 questions. */
export const halvedEveryTime = (l: InfoLab) => l.finished.some((r) => r.asked.every((a) => a.yesCount * 2 === a.before));
/** Asked a lopsided question: one whose two answers were so unequal that it is worth under 0.55 bits on average. */
export const askedLopsided = (l: InfoLab) => l.questions().some((a) => a.average < 0.55);
const sawBench = (l: InfoLab, ok: (b: Bench) => boolean) => l.seen.some((w) => ok(bench(w)));
/** A two-outcome source worth less than half a bit per outcome. */
export const sawPredictable = (l: InfoLab) => sawBench(l, (b) => b.live === 2 && b.entropy < 0.5);
/** Four outcomes carrying all the entropy four outcomes can: 2 bits. */
export const sawMaximum = (l: InfoLab) => sawBench(l, (b) => b.live === 4 && Math.abs(b.entropy - 2) < SAME);
/** Four outcomes, not equally likely, where asking in turn costs exactly the entropy. */
export const sawExactFit = (l: InfoLab) => sawBench(l, (b) => b.live === 4 && Math.abs(b.inTurn - b.entropy) < SAME);

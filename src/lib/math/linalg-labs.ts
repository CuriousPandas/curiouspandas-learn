// State and missions for the Vector Lab, the Matrix Lab and the Ratings Lab.
// Each lab records what the learner actually produced, and the mission steps
// read that record, so any route to the right thing counts and a lucky state
// passed through on the way to something else is judged the same as a deliberate
// one. Played to the end, with the tempting wrong answers, in tests/math-c-labs.test.ts.

import type { Mission } from '../missions.ts';
import { add, cosine, det2, dot, isZero, matEqual, matMul, norm, scale, type Mat, type Vec } from './linalg.ts';
import { RATINGS, maxAbsDiff, rankK, smallestRankWithin, svd, type Svd } from './svd.ts';

const EPS = 1e-9;

// ---- Vector Lab ---------------------------------------------------------------

export const VECTOR_TARGET: Vec = [5, 5];
export type VectorTag = 'perpendicular' | 'same-way' | 'reached' | 'stuck-on-a-line';

export class VectorLab {
  a: Vec = [3, 1];
  b: Vec = [1, 2];
  s = 1;
  t = 1;
  seen = new Set<VectorTag>();

  get combo(): Vec { return add(scale(this.s, this.a), scale(this.t, this.b)); }
  /** Zero when a and b lie along one line (or one of them is the zero vector). */
  get cross(): number { return det2([[this.a[0], this.b[0]], [this.a[1], this.b[1]]]); }
  // The tolerance is relative to both lengths, because the cross product scales with
  // them: against a fixed 1e-9, a = (0.00001, 0) and b = (0, 0.00001), which are at
  // right angles, were reported as lying along one line. A zero vector is never
  // independent of anything (its cross product is exactly 0).
  get independent(): boolean { return Math.abs(this.cross) > EPS * norm(this.a) * norm(this.b); }
  /** Whether any s and t at all could reach the target with the current a and b. */
  get targetReachable(): boolean {
    if (this.independent) return true;
    const dir = isZero(this.a) ? this.b : this.a;
    if (isZero(dir)) return isZero(VECTOR_TARGET);
    return Math.abs(dir[0] * VECTOR_TARGET[1] - dir[1] * VECTOR_TARGET[0]) <= EPS * norm(dir) * norm(VECTOR_TARGET);
  }

  /**
   * Call after any change; `tried` says the change was to s or t.
   * Each tag is only recorded once the one before it has been: typing a vector one
   * number at a time passes through states nobody chose (b = (6, 2) on the way
   * to step 2 is already "stuck on a line"), and the mission would otherwise
   * tick a later step the learner has not read yet.
   */
  observe(tried = false) {
    const { a, b, seen } = this;
    if (!isZero(a) && !isZero(b)) {
      // The zero vector has dot product 0 with everything, and a learner who zeroes one
      // out has not found a right angle.
      // Relative for the same reason as `independent`: two very short arrows at 45 degrees
      // have a dot product under any fixed tolerance.
      if (Math.abs(dot(a, b)) <= EPS * norm(a) * norm(b)) seen.add('perpendicular');
      if (seen.has('perpendicular') && cosine(a, b) > 1 - EPS && Math.abs(norm(a) - norm(b)) > EPS) seen.add('same-way');
      // Only an attempt counts: the step is to try s and t and find them useless.
      if (seen.has('reached') && tried && !this.independent && !this.targetReachable) seen.add('stuck-on-a-line');
    }
    const c = this.combo;
    if (seen.has('same-way') && this.independent && Math.abs(c[0] - VECTOR_TARGET[0]) <= EPS && Math.abs(c[1] - VECTOR_TARGET[1]) <= EPS) seen.add('reached');
  }

  set(field: 'ax' | 'ay' | 'bx' | 'by' | 's' | 't', value: number) {
    if (!Number.isFinite(value)) throw new Error('that is not a number');
    if (field === 'ax') this.a = [value, this.a[1]];
    else if (field === 'ay') this.a = [this.a[0], value];
    else if (field === 'bx') this.b = [value, this.b[1]];
    else if (field === 'by') this.b = [this.b[0], value];
    else if (field === 's') this.s = value;
    else this.t = value;
    this.observe(field === 's' || field === 't');
  }
}

export type VectorState = { lab: VectorLab };
export const VECTOR_MISSION: Mission<VectorState> = {
  id: 'math-vector-lab', title: 'Angles, shadows and reach', xp: 60,
  setup: () => ({ lab: new VectorLab() }),
  steps: [
    {
      text: 'Make a and b meet at a right angle. Neither may be (0, 0)', hint: 'Try a = (3, 1) and b = (-1, 3). What is the dot product?',
      done: (s) => s.lab.seen.has('perpendicular'),
      why: (s) => (isZero(s.lab.a) || isZero(s.lab.b) ? 'One of them is (0, 0). Its dot product with anything is 0, but it points nowhere, so there is no angle to speak of.' : `The dot product is ${dot(s.lab.a, s.lab.b)}. A right angle makes it exactly 0.`),
    },
    {
      text: 'Make b point the same way as a, but with a different length. Read the cosine', hint: 'b = 2 × a, for example a = (3, 1) and b = (6, 2)',
      done: (s) => s.lab.seen.has('same-way'),
      why: (s) => (!isZero(s.lab.a) && !isZero(s.lab.b) && cosine(s.lab.a, s.lab.b) > 1 - EPS ? 'They point the same way and are the same length. Make one longer.' : 'They point the same way when one is a positive multiple of the other.'),
    },
    {
      text: `Go back to two arrows that don't lie along one line. Then choose s and t so that s × a + t × b lands on the target (${VECTOR_TARGET.join(', ')})`, hint: 'With a = (3, 1) and b = (1, 2): s = 1, t = 2',
      done: (s) => s.lab.seen.has('reached'),
      why: (s) => (!s.lab.independent ? 'a and b lie along one line at the moment, so every combination stays on that line.' : `s × a + t × b is (${s.lab.combo.map((x) => Number(x.toFixed(2))).join(', ')}) now.`),
    },
    {
      text: 'Now make a and b lie along one line again, and try to reach the target by changing s or t. Read what the lab says', hint: 'a = (3, 1), b = (6, 2), then change s or t to anything you like',
      done: (s) => s.lab.seen.has('stuck-on-a-line'),
      why: (s) => (!s.lab.independent && !s.lab.targetReachable && !isZero(s.lab.a) && !isZero(s.lab.b) ? 'They are along one line now. Change s or t and watch where the sum goes.' : 'Make b a multiple of a, with neither of them (0, 0), on a line that misses the target.'),
    },
  ],
  debrief: 'The dot product did three jobs. Zero meant a right angle. Divided by both lengths it became the cosine, which ignores length and keeps only direction, and that is why search engines for meaning compare vectors by cosine. And the last two steps were about reach: two arrows that do not lie along one line can be scaled and added to land anywhere on the plane, so they are a basis for it. Two arrows along one line are stuck on that line however you scale them. That second arrow added nothing new, which is what "linearly dependent" means.',
};

// ---- Matrix Lab ---------------------------------------------------------------

export type MatrixTag = 'quarter-turn' | 'shear' | 'flat' | 'order-matters';
export const QUARTER_TURN: Mat = [[0, -1], [1, 0]];

export class MatrixLab {
  a: Mat = [[1, 0], [0, 1]];
  /** A mirror in the x axis. */
  b: Mat = [[1, 0], [0, -1]];
  /** Which way round the lab is drawing the pair: A first, or B first. */
  order: 'a-first' | 'b-first' = 'a-first';
  seen = new Set<MatrixTag>();

  /** The one matrix that does both, in the order shown. Later goes on the left. */
  get both(): Mat { return this.order === 'a-first' ? matMul(this.b, this.a) : matMul(this.a, this.b); }
  get orderMatters(): boolean { return !matEqual(matMul(this.a, this.b), matMul(this.b, this.a), EPS); }

  /**
   * Each tag waits for the one before it, as in the Vector Lab: typing the
   * quarter turn one cell at a time passes through a matrix with determinant 0,
   * which is not a learner flattening the shape on purpose.
   */
  observe() {
    const a = this.a, seen = this.seen;
    if (matEqual(a, QUARTER_TURN, EPS)) seen.add('quarter-turn');
    // A shear along x: (1, 0) stays put, (0, 1) keeps its height and slides sideways.
    if (seen.has('quarter-turn') && Math.abs(a[0][0] - 1) <= EPS && Math.abs(a[1][0]) <= EPS && Math.abs(a[1][1] - 1) <= EPS && Math.abs(a[0][1]) > EPS) seen.add('shear');
    if (seen.has('shear') && Math.abs(det2(a)) <= EPS && a.flat().some((x) => Math.abs(x) > EPS)) seen.add('flat');
  }

  setA(i: number, j: number, value: number) { if (!Number.isFinite(value)) throw new Error('that is not a number'); this.a = this.a.map((row, r) => row.map((x, c) => (r === i && c === j ? value : x))); this.observe(); }
  setB(i: number, j: number, value: number) { if (!Number.isFinite(value)) throw new Error('that is not a number'); this.b = this.b.map((row, r) => row.map((x, c) => (r === i && c === j ? value : x))); this.observe(); }
  load(which: 'a' | 'b', m: Mat) { if (which === 'a') this.a = m.map((r) => [...r]); else this.b = m.map((r) => [...r]); this.observe(); }

  /** Swap which goes first. Only looking at both orders, while they differ, counts as seeing that order matters. */
  swapOrder() {
    this.order = this.order === 'a-first' ? 'b-first' : 'a-first';
    if (this.seen.has('flat') && this.orderMatters) this.seen.add('order-matters');
  }
}

export type MatrixState = { lab: MatrixLab };
export const MATRIX_MISSION: Mission<MatrixState> = {
  id: 'math-matrix-lab', title: 'Say where the corners go', xp: 60,
  setup: () => ({ lab: new MatrixLab() }),
  steps: [
    {
      text: 'Type a matrix A that turns the shape a quarter turn anticlockwise. Work out where (1, 0) and (0, 1) must land, and put those in the columns', hint: '(1, 0) lands on (0, 1) and (0, 1) lands on (-1, 0), so the columns are 0, 1 and -1, 0',
      done: (s) => s.lab.seen.has('quarter-turn'),
      why: (s) => (matEqual(s.lab.a, [[0, 1], [-1, 0]], EPS) ? 'That one turns it clockwise. Check where (1, 0) lands: it should go up, to (0, 1).' : 'Not a quarter turn anticlockwise yet. The first column is where (1, 0) lands, the second is where (0, 1) lands.'),
    },
    {
      text: 'Make a shear: leave (1, 0) where it is, and slide (0, 1) sideways without changing its height. Read the determinant', hint: 'First column 1, 0. Second column 1, 1',
      done: (s) => s.lab.seen.has('shear'),
      why: () => 'The first column must stay 1, 0. The second column needs a 1 at the bottom and something other than 0 on top.',
    },
    {
      text: 'Flatten the shape onto a single line, with a matrix that is not all zeros. Read what the lab says about undoing it', hint: 'Make the second column a multiple of the first, such as columns 1, 2 and 2, 4',
      done: (s) => s.lab.seen.has('flat'),
      why: (s) => `The determinant is ${Number(det2(s.lab.a).toFixed(3))}. A flattened shape has area 0.`,
    },
    {
      text: 'Set A back to the quarter turn and keep B as the mirror. Then press Swap the order and compare the two results', hint: 'Load "Quarter turn" into A, then press Swap the order',
      done: (s) => s.lab.seen.has('order-matters'),
      why: (s) => (s.lab.orderMatters ? 'These two do give different results in the two orders. Press Swap the order to see both.' : 'With this A and B, both orders give the same result. Pick a pair where they differ.'),
    },
  ],
  debrief: 'You never needed a formula for rotation. A 2 by 2 matrix is fully described by where it sends (1, 0) and (0, 1): those are its columns, and every other point follows, because each point is some amount of one plus some amount of the other. The determinant told you what happened to area: 1 for the shear, 0 when the shape went flat. A flattened shape can\'t be un-flattened, since many points landed on the same spot, so that matrix has no inverse. And turning then mirroring is not mirroring then turning: matrix multiplication cares about order, because doing things in a different order is a different thing to do.',
};

// ---- Ratings Lab --------------------------------------------------------------

export const RATINGS_TOLERANCE = 1;
export type RatingsLook = { k: number; edited: boolean; smallest: number; worst: number };

export class RatingsLab {
  table: Mat = RATINGS.map((r) => [...r]);
  k = 5;
  looks: RatingsLook[] = [];
  private cache: Svd | null = null;

  get svd(): Svd { return (this.cache ??= svd(this.table)); }
  get rebuilt(): Mat { return rankK(this.svd, this.k); }
  get worst(): number { return maxAbsDiff(this.table, this.rebuilt); }
  get edited(): boolean { return !matEqual(this.table, RATINGS); }
  get smallest(): number { return smallestRankWithin(this.table, RATINGS_TOLERANCE, this.svd); }

  private look() { this.looks.push({ k: this.k, edited: this.edited, smallest: this.smallest, worst: this.worst }); }

  setK(k: number) {
    if (!Number.isInteger(k) || k < 0 || k > this.svd.s.length) throw new Error(`the number of patterns must be a whole number from 0 to ${this.svd.s.length}`);
    this.k = k;
    this.look();
  }
  rate(person: number, film: number, stars: number) {
    if (!Number.isInteger(stars) || stars < 1 || stars > 5) throw new Error('a rating is a whole number of stars from 1 to 5');
    this.table = this.table.map((row, i) => row.map((x, j) => (i === person && j === film ? stars : x)));
    this.cache = null;
    this.look();
  }
  reset() { this.table = RATINGS.map((r) => [...r]); this.cache = null; this.k = 5; }
}

export type RatingsState = { lab: RatingsLab };
export const RATINGS_MISSION: Mission<RatingsState> = {
  id: 'math-ratings-lab', title: 'How few patterns will do?', xp: 70,
  setup: () => ({ lab: new RatingsLab() }),
  steps: [
    {
      text: 'Keep only 1 pattern. Read the rebuilt table and find the worst miss', hint: 'Move "Patterns kept" to 1',
      done: (s) => s.lab.looks.some((l) => !l.edited && l.k === 1),
    },
    {
      text: `Find the fewest patterns that rebuild every rating to within ${RATINGS_TOLERANCE} star. More than you need doesn't count`, hint: 'Go up from 1, one at a time, and stop at the first that says every cell is within 1 star',
      done: (s) => s.lab.looks.some((l) => !l.edited && l.k === l.smallest),
      why: (s) => (s.lab.edited ? 'The table has been changed. Press Reset table for this step.' : s.lab.k > s.lab.smallest ? `${s.lab.k} patterns do it, but so do fewer.` : `With ${s.lab.k}, the worst miss is ${Number(s.lab.worst.toFixed(2))} stars.`),
    },
    {
      text: 'Change one rating so that this number of patterns is no longer enough, then find the new fewest', hint: 'Give Fay 5 stars for Tears in Rain, then raise "Patterns kept" until every cell is within 1 star again',
      done: (s) => { const base = smallestRankWithin(RATINGS, RATINGS_TOLERANCE); return s.lab.looks.some((l) => l.edited && l.smallest > base && l.k === l.smallest); },
      why: (s) => { const base = smallestRankWithin(RATINGS, RATINGS_TOLERANCE); return !s.lab.edited ? 'Change a rating first: pick someone and give a film a score that goes against their taste.' : s.lab.smallest <= base ? `This table still needs only ${s.lab.smallest}. Try a rating that fits neither taste.` : `This table now needs ${s.lab.smallest}. Set "Patterns kept" to that.`; },
    },
  ],
  debrief: 'Thirty ratings were nearly two patterns. The strongest was plain: some people score high across the board and some low. The second was the interesting one, action against romance, with each person and each film given a score along it. Nobody told the decomposition what a genre is. It found that split from the numbers alone, and listed the patterns strongest first. Keeping only the strong patterns is the whole trick behind compressing a table, and behind guessing a rating nobody gave. Then one rating that fitted neither taste cost a whole extra pattern. That is the method\'s limit as well as its use: it stores what many rows share cheaply, and one-off surprises expensively.',
};

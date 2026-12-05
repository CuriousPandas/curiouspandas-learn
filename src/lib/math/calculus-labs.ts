// State and missions for the Slope Lab, the Slice Lab and the Knob Lab. As in
// the linear algebra labs, steps read a record of what the learner looked at.
// Played in tests/math-c-labs.test.ts, wrong answers included.

import type { Mission } from '../missions.ts';
import { STEP_SIZES, curve, exactArea, slices, slope, type Method, type Rule } from './calculus.ts';
import { KnobLab, divergesAbove, sawBothNudges, sawDescent, sawDivergence, sawFullBackward } from './gradient.ts';

// ---- Slope Lab ----------------------------------------------------------------

export type SlopeLook = { curve: string; x: number; h: number; method: Method; estimate: number; exact: number; error: number };

export class SlopeLab {
  curveId = 'square';
  x = 3;
  /** Index into STEP_SIZES: h = 10^-hIndex. */
  hIndex = 0;
  method: Method = 'forward';
  looks: SlopeLook[] = [];

  get h() { return STEP_SIZES[this.hIndex]; }
  /** False where the curve has no value at x, or at the points h either side: 1 / x at 0. */
  get defined(): boolean {
    const c = curve(this.curveId);
    return [this.x, this.x + this.h, this.x - this.h].every((p) => Number.isFinite(c.f(p))) && Number.isFinite(c.df(this.x));
  }
  get estimate() { return slope(curve(this.curveId).f, this.x, this.h, this.method); }
  get exact() { return curve(this.curveId).df(this.x); }
  get error() { return Math.abs(this.estimate - this.exact); }

  /** Call after any change. A point where the curve is undefined is not a look: there is nothing to read. */
  observe() {
    if (!this.defined) return;
    this.looks.push({ curve: this.curveId, x: this.x, h: this.h, method: this.method, estimate: this.estimate, exact: this.exact, error: this.error });
  }
  setCurve(id: string) { curve(id); this.curveId = id; this.observe(); }
  setX(x: number) { if (!Number.isFinite(x)) throw new Error('that is not a number'); this.x = x; this.observe(); }
  setH(i: number) { if (!Number.isInteger(i) || i < 0 || i >= STEP_SIZES.length) throw new Error('no such step size'); this.hIndex = i; this.observe(); }
  setMethod(m: Method) { this.method = m; this.observe(); }
}

export type SlopeState = { lab: SlopeLab };
export const SLOPE_MISSION: Mission<SlopeState> = {
  id: 'math-slope-lab', title: 'Shrink the step, then go too far', xp: 60,
  setup: () => ({ lab: new SlopeLab() }),
  steps: [
    {
      text: 'On x² at x = 3, with two points on one side, shrink h until the slope is within 0.005 of the exact 6', hint: 'Move h to 0.001',
      done: (s) => s.lab.looks.some((l) => l.curve === 'square' && l.x === 3 && l.method === 'forward' && l.error < 0.005),
      why: (s) => (s.lab.curveId !== 'square' || s.lab.x !== 3 ? 'Set the curve to x² and x to 3.' : s.lab.method !== 'forward' ? 'Use "Two points, one side" for this step.' : `The slope is off by ${Number(s.lab.error.toPrecision(2))}. Smaller h.`),
    },
    {
      text: 'Keep shrinking. Find an h so small that the answer is worse again: off by more than 0.001', hint: 'Go all the way down to 0.000000000000001',
      done: (s) => s.lab.looks.some((l) => l.h <= 1e-9 && l.error > 0.001),
      why: (s) => (s.lab.h > 1e-9 ? 'Smaller still. Watch the error column as you go.' : `At this h the slope is off by ${Number(s.lab.error.toPrecision(2))}.`),
    },
    {
      text: 'Switch to x³ - 3x at x = 2. With h no smaller than 0.01, get within 0.001 of the exact slope', hint: 'Choose "One point each side" and h = 0.01',
      done: (s) => s.lab.looks.some((l) => l.curve === 'cubic' && l.x === 2 && l.h >= 0.01 && l.error < 0.001),
      why: (s) => (s.lab.curveId !== 'cubic' || s.lab.x !== 2 ? 'Set the curve to x³ - 3x and x to 2.' : s.lab.h < 0.01 ? 'h has to stay at 0.01 or larger here. Change something else.' : `Off by ${Number(s.lab.error.toPrecision(2))} with this method.`),
    },
    {
      text: 'Still on x³ - 3x, find an x where the slope is exactly 0, and look at the curve there', hint: 'The rule gives 3x² - 3. Where is that 0?',
      done: (s) => s.lab.looks.some((l) => l.curve === 'cubic' && l.exact === 0),
      why: (s) => (s.lab.curveId !== 'cubic' ? 'Set the curve to x³ - 3x.' : `At x = ${s.lab.x} the exact slope is ${Number(s.lab.exact.toFixed(3))}.`),
    },
  ],
  debrief: 'A slope at a point is what the slope between two nearby points settles on as they close up. A program can\'t make h zero, since that divides by zero, so it picks a small h and accepts a small error. Smaller is better only up to a point: past it, the two heights are so close that the computer\'s rounding swamps their difference, and the answer gets worse. Taking one point each side cancels most of the error at the same h. And where the slope is 0 the curve is flat for an instant. On this curve those were the top of a hill and the bottom of a valley, and every hill top and valley bottom of a smooth curve is a flat spot, though not every flat spot is one of those: x³ is flat at 0 and climbs on both sides. Finding flat spots is what optimisation, and training a neural network, comes down to.',
};

// ---- Slice Lab ----------------------------------------------------------------

export const SLICE_COUNTS = [1, 2, 4, 8, 16, 32, 64, 128, 256, 512, 1024];
export type SliceLook = { curve: string; n: number; rule: Rule; estimate: number; exact: number; error: number };

export class SliceLab {
  curveId = 'square';
  nIndex = 0;
  rule: Rule = 'left';
  looks: SliceLook[] = [];

  get n() { return SLICE_COUNTS[this.nIndex]; }
  get estimate() { const c = curve(this.curveId); return slices(c.f, c.from, c.to, this.n, this.rule); }
  get exact() { return exactArea(curve(this.curveId)); }
  get error() { return Math.abs(this.estimate - this.exact); }

  observe() { this.looks.push({ curve: this.curveId, n: this.n, rule: this.rule, estimate: this.estimate, exact: this.exact, error: this.error }); }
  setCurve(id: string) { curve(id); this.curveId = id; this.observe(); }
  setN(i: number) { if (!Number.isInteger(i) || i < 0 || i >= SLICE_COUNTS.length) throw new Error('no such slice count'); this.nIndex = i; this.observe(); }
  setRule(r: Rule) { this.rule = r; this.observe(); }
}

export type SliceState = { lab: SliceLab };
export const SLICE_MISSION: Mission<SliceState> = {
  id: 'math-slice-lab', title: 'Thin slices, then smarter ones', xp: 60,
  setup: () => ({ lab: new SliceLab() }),
  steps: [
    {
      text: 'Under x² from 0 to 3, use 4 slices measured at their left edge. Is the estimate too big or too small?', hint: 'Curve x², rule Left edge, slices 4',
      done: (s) => s.lab.looks.some((l) => l.curve === 'square' && l.rule === 'left' && l.n === 4),
    },
    {
      text: 'Keep the left-edge rule and add slices until the estimate is within 0.1 of the exact 9', hint: 'Keep doubling. It takes 256',
      done: (s) => s.lab.looks.some((l) => l.curve === 'square' && l.rule === 'left' && l.error < 0.1),
      why: (s) => (s.lab.curveId !== 'square' || s.lab.rule !== 'left' ? 'Stay on x² with the Left edge rule for this step.' : `Off by ${Number(s.lab.error.toPrecision(2))} with ${s.lab.n} slices.`),
    },
    {
      text: 'Now get within 0.1 using 8 slices or fewer. The number of slices is fixed, so change how each one is measured', hint: 'Rule Midpoint, slices 8',
      done: (s) => s.lab.looks.some((l) => l.curve === 'square' && l.n <= 8 && l.error < 0.1),
      why: (s) => (s.lab.curveId !== 'square' ? 'Stay on x².' : s.lab.n > 8 ? '8 slices or fewer.' : `Off by ${Number(s.lab.error.toPrecision(2))} with this rule.`),
    },
    {
      text: 'Switch to 1 / x from 1 to 4, whose area has no formula in school algebra. Get it right to within 0.001', hint: 'Midpoint with 32 slices',
      done: (s) => s.lab.looks.some((l) => l.curve === 'recip' && l.error < 0.001),
      why: (s) => (s.lab.curveId !== 'recip' ? 'Set the curve to 1 / x.' : `Off by ${Number(s.lab.error.toPrecision(2))}.`),
    },
  ],
  debrief: 'An area under a curve is a sum of thin slices, and more slices means less error. The left-edge rule halved its error each time you doubled the slices, which is slow: 256 slices for one decimal place. Measuring each slice at its middle, or giving it a sloping top, made the error fall four times for each doubling, so 8 slices did the same job. Same idea, better bookkeeping. And for 1 / x there was no school formula to check against: the slices were the only way in. That is the normal case in real work. Most curves that come from data or from a simulation have no formula at all.',
};

// ---- Knob Lab -----------------------------------------------------------------

export type KnobState = { lab: KnobLab };
export const KNOB_MISSION: Mission<KnobState> = {
  id: 'math-knob-lab', title: 'One backward pass, every slope', xp: 70,
  setup: () => ({ lab: new KnobLab() }),
  steps: [
    {
      text: 'Run the calculation forward and read the loss', hint: 'Press Run forward',
      done: (s) => s.lab.events.some((e) => e.k === 'forward'),
    },
    {
      text: 'Measure each knob\'s slope the slow way: nudge w, then nudge b', hint: 'Press Nudge w and Nudge b',
      done: (s) => sawBothNudges(s.lab),
      why: () => 'Nudge both knobs without stepping or resetting in between, so the two slopes belong to the same settings.',
    },
    {
      text: 'Now get the same two numbers from one pass: walk backwards from the loss to the knobs', hint: 'Press Run forward, then Back one link until it reaches w',
      done: (s) => sawFullBackward(s.lab),
      why: (s) => `${s.lab.backDone} of 6 links walked.`,
    },
    {
      text: 'Take steps downhill until the loss is under 0.01', hint: 'Learning rate 0.05, then press Step downhill six times',
      done: (s) => sawDescent(s.lab),
      why: (s) => `The loss is ${Number(s.lab.values.loss.toPrecision(3))}.`,
    },
    {
      text: 'Reset, raise the learning rate until the loss grows instead, and take three steps to be sure', hint: 'Reset, learning rate 0.25, Step downhill three times',
      done: (s) => sawDivergence(s.lab),
      why: (s) => `For this example the loss grows when the rate is above ${divergesAbove(s.lab.ex)}. Exactly at it, the loss stays put.`,
    },
  ],
  debrief: 'Nudging gave you one slope per knob, and each nudge re-ran the whole calculation. That is fine for two knobs and hopeless for a billion. The backward pass gave every slope from one sweep, by multiplying small local slopes along the chain: that is the chain rule, and done on a network it is called backpropagation. The two methods agreed, which is how real code is checked. Then the slopes told you which way to turn each knob, and the learning rate decided how far. Too far, and each step overshot the bottom by more than it started with.',
};

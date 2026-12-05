// Gradients three ways, so each can check the others: by nudging one knob at a
// time, by the chain rule walked backwards through a computation (which is
// backpropagation), and by formula. Plus plain gradient descent.
//
// The Knob Lab's model is deliberately the smallest thing that has a chain in it:
// one input, two knobs, one example. src/lib/nn/mlp.ts is the same idea with
// layers, and tests/math-c-gradient.test.ts checks that network's own backward
// pass against the nudging method here.

export type Fn = (knobs: number[]) => number;

/**
 * Slope of f along each knob in turn, by nudging that knob both ways.
 * Costs two runs of f per knob, which is the whole reason backpropagation exists.
 */
export function numericGradient(f: Fn, at: number[], h = 1e-5): number[] {
  return at.map((_, i) => {
    const up = [...at], down = [...at];
    up[i] += h; down[i] -= h;
    return (f(up) - f(down)) / (2 * h);
  });
}

/** How far apart two gradients are, relative to their size. 0 when both are zero. */
export function relativeError(a: number[], b: number[]): number {
  let worst = 0;
  a.forEach((x, i) => {
    const scale = Math.max(Math.abs(x), Math.abs(b[i]));
    if (scale > 0) worst = Math.max(worst, Math.abs(x - b[i]) / scale);
  });
  return worst;
}

// ---- one neuron, one example, as a chain of small steps -------------------------

export type Example = { x: number; y: number };
export type Knobs = { w: number; b: number };

/** Every intermediate value, in the order a program computes them. */
export type Forward = { u: number; p: number; e: number; loss: number };
export function forward(k: Knobs, ex: Example): Forward {
  const u = k.w * ex.x;   // multiply
  const p = u + k.b;      // add: the prediction
  const e = p - ex.y;     // how far off
  return { u, p, e, loss: e * e };
}
export const lossOf = (k: Knobs, ex: Example) => forward(k, ex).loss;

/**
 * The backward pass, one link at a time. Each entry is "how much the loss moves
 * per unit of this value": the previous entry times one local slope.
 */
export type BackStep = { name: 'loss' | 'e' | 'p' | 'b' | 'u' | 'w'; local: string; value: number };
export function backward(k: Knobs, ex: Example): BackStep[] {
  const f = forward(k, ex);
  const dLoss = 1;
  const dE = dLoss * 2 * f.e;   // loss = e squared, so its slope is 2e
  const dP = dE * 1;            // e = p - y: e moves one for one with p
  const dB = dP * 1;            // p = u + b
  const dU = dP * 1;
  const dW = dU * ex.x;         // u = w times x: u moves x for each one of w
  return [
    { name: 'loss', local: 'the loss moves one for one with itself', value: dLoss },
    { name: 'e', local: 'loss = e², whose slope is 2e', value: dE },
    { name: 'p', local: 'e = p - y moves one for one with p', value: dP },
    { name: 'u', local: 'p = u + b moves one for one with u', value: dU },
    { name: 'b', local: 'p = u + b moves one for one with b', value: dB },
    { name: 'w', local: 'u = w × x moves x for each one of w', value: dW },
  ];
}
export function gradient(k: Knobs, ex: Example): Knobs {
  const b = backward(k, ex);
  return { w: b.find((s) => s.name === 'w')!.value, b: b.find((s) => s.name === 'b')!.value };
}

/** One step downhill: each knob moves against its own slope, scaled by the learning rate. */
export function step(k: Knobs, ex: Example, rate: number): Knobs {
  const g = gradient(k, ex);
  return { w: k.w - rate * g.w, b: k.b - rate * g.b };
}

/**
 * The learning rate at which this one-example model stops settling: each step
 * multiplies the miss e by (1 - 2 rate (x² + 1)), which shrinks only while that
 * factor is between -1 and 1.
 */
export const divergesAbove = (ex: Example) => 1 / (ex.x * ex.x + 1);

// ---- gradient descent on any function -----------------------------------------

export type DescentPoint = { at: number[]; value: number };
export function descend(f: Fn, grad: (at: number[]) => number[], start: number[], rate: number, steps: number): DescentPoint[] {
  let at = [...start];
  const path = [{ at, value: f(at) }];
  for (let i = 0; i < steps; i++) {
    const g = grad(at);
    at = at.map((x, j) => x - rate * g[j]);
    const value = f(at);
    path.push({ at, value });
    // Stop at the first non-finite number instead of filling the path with NaN, which would read as data.
    if (!Number.isFinite(value)) break;
  }
  return path;
}

/** A curve with two valleys of different depths: x⁴ - 3x² + x. The left one is the deeper. */
export const twoValleys = (x: number) => x ** 4 - 3 * x * x + x;
export const twoValleysSlope = (x: number) => 4 * x ** 3 - 6 * x + 1;

// ---- the Knob Lab -------------------------------------------------------------

export type KnobEvent =
  | { k: 'forward' }
  | { k: 'nudge'; knob: 'w' | 'b'; slope: number }
  | { k: 'back'; upTo: number }
  | { k: 'step'; rate: number; before: number; after: number }
  | { k: 'reset' };

export const KNOB_EXAMPLE: Example = { x: 2, y: 7 };
export const KNOB_START: Knobs = { w: 1, b: 0 };
export const NUDGE = 0.001;

export class KnobLab {
  ex: Example = KNOB_EXAMPLE;
  knobs: Knobs = { ...KNOB_START };
  /** How many backward links have been walked for the current knobs: 0 to 6. */
  backDone = 0;
  ranForward = false;
  nudged: { w?: number; b?: number } = {};
  events: KnobEvent[] = [];
  history: number[] = [];

  get values(): Forward { return forward(this.knobs, this.ex); }
  get back(): BackStep[] { return backward(this.knobs, this.ex); }

  runForward() { this.ranForward = true; this.events.push({ k: 'forward' }); }

  /** Turn one knob by NUDGE, measure the loss both sides, put the knob back. */
  nudge(knob: 'w' | 'b'): number {
    const f = (v: number[]) => lossOf({ w: v[0], b: v[1] }, this.ex);
    const g = numericGradient(f, [this.knobs.w, this.knobs.b], NUDGE);
    const s = knob === 'w' ? g[0] : g[1];
    this.nudged[knob] = s;
    this.events.push({ k: 'nudge', knob, slope: s });
    return s;
  }

  /** Walk one more link of the chain backwards. Returns false when there are none left. */
  backOne(): boolean {
    if (!this.ranForward) throw new Error('run forward first: the backward pass reuses the forward values');
    if (this.backDone >= 6) return false;
    this.backDone++;
    this.events.push({ k: 'back', upTo: this.backDone });
    return true;
  }

  stepDown(rate: number) {
    if (!(rate > 0) || !Number.isFinite(rate)) throw new Error('the learning rate must be a number above zero');
    const before = this.values.loss;
    this.knobs = step(this.knobs, this.ex, rate);
    const after = this.values.loss;
    if (!this.history.length) this.history.push(before);
    this.history.push(after);
    // New knobs mean new forward values, so the old backward numbers no longer describe them.
    this.backDone = 0; this.nudged = {}; this.ranForward = false;
    this.events.push({ k: 'step', rate, before, after });
  }

  reset() {
    this.knobs = { ...KNOB_START };
    this.backDone = 0; this.nudged = {}; this.ranForward = false; this.history = [];
    this.events.push({ k: 'reset' });
  }
}

/** Since the last reset or step: both knobs nudged. */
export const sawBothNudges = (lab: KnobLab) => {
  const seen = new Set<string>();
  for (const e of lab.events) {
    if (e.k === 'nudge') seen.add(e.knob);
    else if (e.k === 'step' || e.k === 'reset') seen.clear();
    if (seen.size === 2) return true;
  }
  return false;
};
/** Walked the whole chain backwards at some point. */
export const sawFullBackward = (lab: KnobLab) => lab.events.some((e) => e.k === 'back' && e.upTo === 6);
/** Reached a loss under `target` by steps that each made the loss smaller, with no reset in between. */
export function sawDescent(lab: KnobLab, target = 0.01): boolean {
  let run = 0;
  for (const e of lab.events) {
    if (e.k === 'reset') run = 0;
    else if (e.k === 'step') {
      run = e.after < e.before ? run + 1 : 0;
      if (run >= 1 && e.after < target) return true;
    }
  }
  return false;
}
/** Three steps in a row that each made the loss larger: the rate was too big. */
export function sawDivergence(lab: KnobLab): boolean {
  let run = 0;
  for (const e of lab.events) {
    if (e.k === 'reset') run = 0;
    else if (e.k === 'step') { run = e.after > e.before ? run + 1 : 0; if (run >= 3) return true; }
  }
  return false;
}

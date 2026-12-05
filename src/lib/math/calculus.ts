// Slopes and areas computed the way a program computes them, next to the exact
// answers a rule gives, so a lab can show the gap between the two and a test can
// hold the first to the second.

export type Fn = (x: number) => number;

export type Curve = {
  id: string;
  /** As a learner would write it. */
  label: string;
  f: Fn;
  /** The exact slope, from the rules. */
  df: Fn;
  /** A function whose slope is f, so the exact area from a to b is F(b) - F(a). */
  F: Fn;
  /** The rule's answer written out, for the lab's readout. */
  dLabel: string;
  /** The stretch of x the labs draw and integrate over. */
  from: number;
  to: number;
};

export const CURVES: Curve[] = [
  { id: 'square', label: 'x²', f: (x) => x * x, df: (x) => 2 * x, F: (x) => (x * x * x) / 3, dLabel: '2x', from: 0, to: 3 },
  { id: 'cubic', label: 'x³ - 3x', f: (x) => x * x * x - 3 * x, df: (x) => 3 * x * x - 3, F: (x) => (x ** 4) / 4 - (3 * x * x) / 2, dLabel: '3x² - 3', from: -2, to: 2 },
  { id: 'recip', label: '1 / x', f: (x) => 1 / x, df: (x) => -1 / (x * x), F: (x) => Math.log(x), dLabel: '-1 / x²', from: 1, to: 4 },
  { id: 'sine', label: 'sin x', f: Math.sin, df: Math.cos, F: (x) => -Math.cos(x), dLabel: 'cos x', from: 0, to: Math.PI },
];
export const curve = (id: string): Curve => {
  const c = CURVES.find((x) => x.id === id);
  if (!c) throw new Error(`no curve called ${id}`);
  return c;
};

/** Rounded on purpose for display: `dp` places, no trailing zeros, never "-0". */
export function show(x: number, dp = 4): string {
  if (!Number.isFinite(x)) return Number.isNaN(x) ? 'undefined' : x > 0 ? 'infinity' : '-infinity';
  const r = Number(x.toFixed(dp));
  return String(r === 0 ? 0 : r);
}
/**
 * A size that may be tiny, such as an error: three significant figures, so 1e-11 does not print as 0.
 * Both branches give three, less any trailing zeros. The small branch used toExponential(1), which is two, while the
 * lesson told the learner three (3.64648e-8 printed as "3.6 × 10^-8").
 */
export function showSmall(x: number): string {
  if (x === 0) return '0';
  const a = Math.abs(x);
  if (a >= 0.001 && a < 1e6) return String(Number(x.toPrecision(3)));
  const [m, e] = x.toExponential(2).split('e');
  return `${Number(m)} × 10^${Number(e)}`;
}

// ---- slopes -------------------------------------------------------------------

export type Method = 'forward' | 'central';

/** Slope of the straight line through two points on the curve, h apart. */
export const forwardSlope = (f: Fn, x: number, h: number) => (f(x + h) - f(x)) / h;
/** The same, with the two points on either side of x. */
export const centralSlope = (f: Fn, x: number, h: number) => (f(x + h) - f(x - h)) / (2 * h);
export const slope = (f: Fn, x: number, h: number, method: Method = 'forward') => (method === 'central' ? centralSlope(f, x, h) : forwardSlope(f, x, h));

/** The step sizes the Slope Lab offers: 1, 0.1, ... down to 10^-15. Index i is 10^-i. */
export const STEP_SIZES = Array.from({ length: 16 }, (_, i) => Number(`1e-${i}`));

// ---- areas --------------------------------------------------------------------

export type Rule = 'left' | 'right' | 'midpoint' | 'trapezoid';
export const RULES: { id: Rule; label: string }[] = [
  { id: 'left', label: 'Left edge' },
  { id: 'right', label: 'Right edge' },
  { id: 'midpoint', label: 'Midpoint' },
  { id: 'trapezoid', label: 'Trapezoid' },
];

/** Area under f from a to b as n slices of equal width. */
export function slices(f: Fn, a: number, b: number, n: number, rule: Rule): number {
  if (!Number.isInteger(n) || n < 1) throw new Error('the number of slices must be a whole number, 1 or more');
  const w = (b - a) / n;
  let total = 0;
  for (let i = 0; i < n; i++) {
    const x0 = a + i * w, x1 = a + (i + 1) * w;
    total += rule === 'left' ? f(x0) : rule === 'right' ? f(x1) : rule === 'midpoint' ? f((x0 + x1) / 2) : (f(x0) + f(x1)) / 2;
  }
  return total * w;
}

/** Area under straight lines joining measured points, which need not be evenly spaced. */
export function trapezoidPoints(xs: number[], ys: number[]): number {
  if (xs.length !== ys.length || xs.length < 2) throw new Error('need two or more points, with one y for each x');
  let total = 0;
  for (let i = 1; i < xs.length; i++) {
    if (xs[i] <= xs[i - 1]) throw new Error('the x values must increase');
    total += ((ys[i] + ys[i - 1]) / 2) * (xs[i] - xs[i - 1]);
  }
  return total;
}

export const exactArea = (c: Curve, a = c.from, b = c.to) => c.F(b) - c.F(a);

/** Simpson's rule, for the Go deeper section. n must be even. */
export function simpson(f: Fn, a: number, b: number, n: number): number {
  if (n % 2 !== 0 || n < 2) throw new Error("Simpson's rule needs an even number of slices");
  const w = (b - a) / n;
  let total = f(a) + f(b);
  for (let i = 1; i < n; i++) total += (i % 2 ? 4 : 2) * f(a + i * w);
  return (total * w) / 3;
}

// ---- step-by-step simulation --------------------------------------------------

/** Euler's method: follow the slope for a short time, then ask for the slope again. */
export function euler(rate: (t: number, y: number) => number, y0: number, t0: number, dt: number, steps: number): { t: number; y: number }[] {
  const out = [{ t: t0, y: y0 }];
  let y = y0;
  for (let i = 1; i <= steps; i++) {
    y += rate(t0 + (i - 1) * dt, y) * dt;
    // t0 + i * dt, not a running sum: adding 0.1 ten times is not 1.
    out.push({ t: t0 + i * dt, y });
  }
  return out;
}

// ---- Usain Bolt, Berlin, 16 August 2009 ---------------------------------------

/**
 * Seconds from the gun at each 20 m mark in the 100 m final, from the German
 * Athletics Federation's biomechanics report for the championships (page 5,
 * "Medal winners", row "Bolt Usain ... Fi"). The times include his 0.146 s
 * reaction time. Page 6 of the same report prints 2,89 and 1,75 for the first
 * two stretches (same 9,58 total); the lesson cites page 5 and uses page 5.
 */
export const BOLT = { marks: [0, 20, 40, 60, 80, 100], times: [0, 2.88, 4.64, 6.31, 7.92, 9.58], reaction: 0.146 };

/** Average speed over each 20 m stretch, in metres per second. */
export const boltSpeeds = () => BOLT.marks.slice(1).map((m, i) => (m - BOLT.marks[i]) / (BOLT.times[i + 1] - BOLT.times[i]));
export const boltAverage = () => 100 / BOLT.times[5];

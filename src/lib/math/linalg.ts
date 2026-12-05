// Vectors and small matrices for the linear algebra lessons. Plain arrays and
// loops, because the lessons say "a vector is a list of numbers" and the code a
// curious learner opens should say the same thing.
//
// Two kinds of number live here on purpose. Geometry (lengths, angles, rotations)
// is floating point and is only ever shown through show(), which rounds. Row
// reduction is exact fractions, because a learner following the steps on paper
// gets 1/3, and a screen that says 0.3333333333333333 teaches them to distrust
// one of the two.

export type Vec = number[];
export type Mat = number[][];

/**
 * A number as a learner should see it: rounded to `dp` places on purpose, with
 * no trailing zeros and never "-0". Without the rounding a quarter turn prints
 * cos 90 degrees as 6.123233995736766e-17, which reads as a wrong answer.
 */
export function show(x: number, dp = 2): string {
  if (!Number.isFinite(x)) return Number.isNaN(x) ? 'undefined' : x > 0 ? 'infinity' : '-infinity';
  const r = Number(x.toFixed(dp));
  return String(r === 0 ? 0 : r);
}
export const showVec = (v: Vec, dp = 2) => `(${v.map((x) => show(x, dp)).join(', ')})`;

const same = (a: Vec, b: Vec) => { if (a.length !== b.length) throw new Error(`vectors of different sizes: ${a.length} and ${b.length}`); };

export const add = (a: Vec, b: Vec): Vec => { same(a, b); return a.map((x, i) => x + b[i]); };
export const sub = (a: Vec, b: Vec): Vec => { same(a, b); return a.map((x, i) => x - b[i]); };
export const scale = (k: number, a: Vec): Vec => a.map((x) => k * x);
export const dot = (a: Vec, b: Vec): number => { same(a, b); return a.reduce((s, x, i) => s + x * b[i], 0); };
export const norm = (a: Vec): number => Math.sqrt(dot(a, a));
export const isZero = (a: Vec) => a.every((x) => x === 0);

/** Cosine of the angle between two vectors. Undefined (NaN) when either is the zero vector: it points nowhere. */
export function cosine(a: Vec, b: Vec): number {
  const d = norm(a) * norm(b);
  if (d === 0) return NaN;
  // Rounding can leave 1.0000000000000002, and acos of that is NaN.
  return Math.max(-1, Math.min(1, dot(a, b) / d));
}
export const angleDeg = (a: Vec, b: Vec): number => (Math.acos(cosine(a, b)) * 180) / Math.PI;

/** The shadow of `a` on the line through `b`. */
export function project(a: Vec, b: Vec): Vec {
  const bb = dot(b, b);
  if (bb === 0) throw new Error('cannot project onto the zero vector');
  return scale(dot(a, b) / bb, b);
}

/** A point part of the way from a to b: t = 0 is a, t = 1 is b. */
export const lerp = (a: Vec, b: Vec, t: number): Vec => add(scale(1 - t, a), scale(t, b));

/** A point on a Bezier curve by de Casteljau's method: mix neighbours until one point is left. */
export function bezier(points: Vec[], t: number): Vec {
  if (!points.length) throw new Error('a curve needs at least one control point');
  let p = points;
  while (p.length > 1) p = p.slice(1).map((q, i) => lerp(p[i], q, t));
  return p[0];
}

// ---- matrices ---------------------------------------------------------------

export const identity = (n: number): Mat => Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)));
export const transpose = (m: Mat): Mat => m[0].map((_, j) => m.map((row) => row[j]));
export const column = (m: Mat, j: number): Vec => m.map((row) => row[j]);

export function matVec(m: Mat, v: Vec): Vec {
  if (m[0].length !== v.length) throw new Error(`a matrix with ${m[0].length} columns cannot multiply a vector of ${v.length} numbers`);
  return m.map((row) => dot(row, v));
}

/** a times b: the matrix that does b first, then a. */
export function matMul(a: Mat, b: Mat): Mat {
  if (a[0].length !== b.length) throw new Error(`cannot multiply: ${a[0].length} columns against ${b.length} rows`);
  return a.map((row) => b[0].map((_, j) => row.reduce((s, x, k) => s + x * b[k][j], 0)));
}

export const det2 = (m: Mat): number => m[0][0] * m[1][1] - m[0][1] * m[1][0];

/** The inverse of a 2 by 2 matrix, or null when it squashes the plane flat and nothing can undo it. */
export function inverse2(m: Mat): Mat | null {
  const d = det2(m);
  if (d === 0) return null;
  return [[m[1][1] / d, -m[0][1] / d], [-m[1][0] / d, m[0][0] / d]];
}

/** Anticlockwise rotation, with the exact values at quarter turns so that 90 degrees is not 6e-17 away from itself. */
export function rotation(deg: number): Mat {
  const q = ((deg % 360) + 360) % 360;
  const exact: Record<number, [number, number]> = { 0: [1, 0], 90: [0, 1], 180: [-1, 0], 270: [0, -1] };
  const [c, s] = exact[q] ?? [Math.cos((q * Math.PI) / 180), Math.sin((q * Math.PI) / 180)];
  return [[c, -s], [s, c]];
}

export const matEqual = (a: Mat, b: Mat, eps = 0) => a.length === b.length && a.every((row, i) => row.length === b[i].length && row.every((x, j) => Math.abs(x - b[i][j]) <= eps));

// ---- exact fractions, for row reduction ---------------------------------------

export type Frac = { n: bigint; d: bigint };
const gcd = (a: bigint, b: bigint): bigint => { a = a < 0n ? -a : a; b = b < 0n ? -b : b; while (b) [a, b] = [b, a % b]; return a; };
export function frac(n: bigint | number, d: bigint | number = 1n): Frac {
  let N = BigInt(n), D = BigInt(d);
  if (D === 0n) throw new Error('a fraction cannot have zero underneath');
  if (D < 0n) { N = -N; D = -D; }
  const g = gcd(N, D) || 1n;
  return { n: N / g, d: D / g };
}
export const fAdd = (a: Frac, b: Frac) => frac(a.n * b.d + b.n * a.d, a.d * b.d);
export const fSub = (a: Frac, b: Frac) => frac(a.n * b.d - b.n * a.d, a.d * b.d);
export const fMul = (a: Frac, b: Frac) => frac(a.n * b.n, a.d * b.d);
export const fDiv = (a: Frac, b: Frac) => { if (b.n === 0n) throw new Error('division by zero'); return frac(a.n * b.d, a.d * b.n); };
export const fIsZero = (a: Frac) => a.n === 0n;
export const fStr = (a: Frac) => (a.d === 1n ? String(a.n) : `${a.n}/${a.d}`);
export const fNum = (a: Frac) => Number(a.n) / Number(a.d);

export type RowStep = { op: string; rows: Frac[][] };
export type Solution =
  | { kind: 'unique'; x: Frac[] }
  | { kind: 'none' }      // a row says 0 = something that is not 0
  | { kind: 'many' };     // fewer real equations than unknowns

/**
 * Gauss-Jordan elimination on an augmented matrix of whole numbers, one named
 * row operation at a time. Each step is a full copy, so a stepper can show them.
 */
export function rowReduce(augmented: number[][]): { steps: RowStep[]; solution: Solution } {
  for (const row of augmented) for (const x of row) if (!Number.isInteger(x)) throw new Error('row reduction here takes whole numbers, so that every step stays an exact fraction');
  const m = augmented.map((row) => row.map((x) => frac(x)));
  const rows = m.length, unknowns = m[0].length - 1;
  const steps: RowStep[] = [{ op: 'Start', rows: m.map((r) => [...r]) }];
  const snap = (op: string) => steps.push({ op, rows: m.map((r) => [...r]) });
  const name = (i: number) => `R${i + 1}`;
  let r = 0;
  const pivots: number[] = [];
  for (let c = 0; c < unknowns && r < rows; c++) {
    let p = r;
    while (p < rows && fIsZero(m[p][c])) p++;
    if (p === rows) continue;
    if (p !== r) { [m[p], m[r]] = [m[r], m[p]]; snap(`Swap ${name(r)} and ${name(p)}`); }
    const lead = m[r][c];
    if (!(lead.n === 1n && lead.d === 1n)) { m[r] = m[r].map((x) => fDiv(x, lead)); snap(`Divide ${name(r)} by ${fStr(lead)}`); }
    for (let i = 0; i < rows; i++) {
      if (i === r || fIsZero(m[i][c])) continue;
      const k = m[i][c];
      m[i] = m[i].map((x, j) => fSub(x, fMul(k, m[r][j])));
      const neg = k.n < 0n, mag = fStr(frac(neg ? -k.n : k.n, k.d));
      snap(`${neg ? 'Add' : 'Subtract'} ${mag === '1' ? '' : `${mag} times `}${name(r)} ${neg ? 'to' : 'from'} ${name(i)}`);
    }
    pivots.push(c);
    r++;
  }
  const broken = m.some((row) => row.slice(0, unknowns).every(fIsZero) && !fIsZero(row[unknowns]));
  if (broken) return { steps, solution: { kind: 'none' } };
  if (pivots.length < unknowns) return { steps, solution: { kind: 'many' } };
  return { steps, solution: { kind: 'unique', x: pivots.map((_, i) => m[i][unknowns]) } };
}

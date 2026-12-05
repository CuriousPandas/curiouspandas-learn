// Describing data: the summaries, each by its definition, and the two datasets the Data Lab
// lets a learner bend. Where statisticians disagree on a definition (quartiles; dividing a
// variance by n or by n - 1) both are here under their own names, because a lab that
// silently picked one would disagree with the learner's spreadsheet and never say why.

import { Rng } from './prob.ts';

const need = (xs: number[], what: string, min = 1) => { if (xs.length < min) throw new Error(`${what} needs at least ${min} value${min > 1 ? 's' : ''}`); };
const sorted = (xs: number[]) => [...xs].sort((a, b) => a - b);

export function mean(xs: number[]): number { need(xs, 'mean'); return xs.reduce((a, b) => a + b, 0) / xs.length; }

/** The middle value; with an even count, the average of the two middle values. */
export function median(xs: number[]): number {
  need(xs, 'median');
  const s = sorted(xs), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** The most common value or values, in ascending order. */
export function modes(xs: number[]): number[] {
  need(xs, 'mode');
  const c = new Map<number, number>();
  for (const x of xs) c.set(x, (c.get(x) ?? 0) + 1);
  const top = Math.max(...c.values());
  return [...c].filter(([, n]) => n === top).map(([x]) => x).sort((a, b) => a - b);
}

/**
 * The p-quantile, 0 <= p <= 1, by one of two common rules.
 *  inclusive: the smallest value is the 0th percentile and the largest the 100th; position
 *             (n - 1) p, interpolating. R's default (type 7), NumPy's "linear", and Python's
 *             statistics.quantiles(method="inclusive").
 *  exclusive: position (n + 1) p - 1, interpolating, clamped to the two end gaps. R's type 6
 *             and the default of Python's statistics.quantiles.
 */
export function quantile(xs: number[], p: number, method: 'inclusive' | 'exclusive' = 'inclusive'): number {
  need(xs, 'quantile', method === 'exclusive' ? 2 : 1);
  if (!(p >= 0 && p <= 1)) throw new Error('quantile needs 0 <= p <= 1');
  const s = sorted(xs), n = s.length;
  if (n === 1) return s[0];
  const h = method === 'inclusive' ? (n - 1) * p : (n + 1) * p - 1;
  // Python clamps the lower index and lets the weight run past 0 or 1, which extrapolates
  // beyond the data for tiny samples. Kept, so the two agree digit for digit.
  const j = Math.min(n - 2, Math.max(0, Math.floor(h)));
  return s[j] + (h - j) * (s[j + 1] - s[j]);
}
export const quartiles = (xs: number[], method: 'inclusive' | 'exclusive' = 'inclusive') =>
  [quantile(xs, 0.25, method), quantile(xs, 0.5, method), quantile(xs, 0.75, method)] as const;
/** Interquartile range: the 75th percentile minus the 25th. */
export const iqr = (xs: number[], method: 'inclusive' | 'exclusive' = 'inclusive') => quantile(xs, 0.75, method) - quantile(xs, 0.25, method);

/** Population variance: the mean squared distance from the mean, dividing by n. */
export function pvariance(xs: number[]): number { need(xs, 'pvariance'); const m = mean(xs); return xs.reduce((a, x) => a + (x - m) ** 2, 0) / xs.length; }
/** Sample variance: the same sum divided by n - 1 (Bessel's correction). */
export function variance(xs: number[]): number { need(xs, 'variance', 2); const m = mean(xs); return xs.reduce((a, x) => a + (x - m) ** 2, 0) / (xs.length - 1); }
export const pstdev = (xs: number[]) => Math.sqrt(pvariance(xs));
export const stdev = (xs: number[]) => Math.sqrt(variance(xs));

/** A frequency table: each distinct value with its count, ascending. */
export function frequencies(xs: number[]): [number, number][] {
  const c = new Map<number, number>();
  for (const x of xs) c.set(x, (c.get(x) ?? 0) + 1);
  return [...c].sort((a, b) => a[0] - b[0]);
}

export type Bin = { from: number; to: number; count: number };
/** `bins` equal-width bins from the smallest value to the largest. The largest value is in the last bin. */
export function histogram(xs: number[], bins = 10): Bin[] {
  need(xs, 'histogram');
  const lo = Math.min(...xs), hi = Math.max(...xs), w = (hi - lo) / bins;
  const out: Bin[] = Array.from({ length: bins }, (_, i) => ({ from: lo + i * w, to: i === bins - 1 ? hi : lo + (i + 1) * w, count: 0 }));
  for (const x of xs) out[w === 0 ? 0 : Math.min(bins - 1, Math.floor((x - lo) / w))].count++;
  return out;
}

export type Summary = {
  n: number; min: number; max: number; mean: number; median: number; q1: number; q3: number; iqr: number;
  /** Sample standard deviation (n - 1). */
  sd: number;
  /** How many values are strictly below the mean. */
  belowMean: number;
};
export function summary(xs: number[]): Summary {
  need(xs, 'summary', 2);
  const m = mean(xs), [q1, med, q3] = quartiles(xs);
  return { n: xs.length, min: Math.min(...xs), max: Math.max(...xs), mean: m, median: med, q1, q3, iqr: q3 - q1, sd: stdev(xs), belowMean: xs.filter((x) => x < m).length };
}

// ---- the lab's data --------------------------------------------------------------------------

// Invented: eleven yearly salaries at a made-up small firm. Round numbers so the sums can be
// checked in your head.
export const SALARIES = [24000, 26000, 27000, 28000, 30000, 31000, 33000, 35000, 38000, 42000, 46000];

// Invented: 200 page-load times in milliseconds, drawn once from a fixed seed so every
// visitor sees the same numbers. A floor of 120 ms plus an exponential tail: the lopsided
// shape real response times usually have, though no real system produced these.
export const LOAD_TIMES: number[] = (() => {
  const rng = new Rng(20261205);
  return Array.from({ length: 200 }, () => Math.round(120 + -Math.log(1 - rng.next()) * 180));
})();

export const DATASETS = {
  salaries: { label: 'Salaries at a small firm', unit: '', data: SALARIES },
  loads: { label: 'Page load times (ms)', unit: ' ms', data: LOAD_TIMES },
} as const;
export type DatasetId = keyof typeof DATASETS;

export type Snapshot = { dataset: DatasetId; added: number[]; now: Summary; base: Summary };

/** The Data Lab: a dataset, plus whatever the learner has added to it. The mission reads `seen`. */
export class DataLab {
  dataset: DatasetId = 'salaries';
  added: number[] = [];
  seen: Snapshot[] = [];
  constructor() { this.look(); }
  values(): number[] { return [...DATASETS[this.dataset].data, ...this.added]; }
  base(): Summary { return summary([...DATASETS[this.dataset].data]); }
  now(): Summary { return summary(this.values()); }
  look() { this.seen.push({ dataset: this.dataset, added: [...this.added], now: this.now(), base: this.base() }); }
  choose(id: DatasetId) { if (!(id in DATASETS)) throw new Error(`no dataset ${id}`); this.dataset = id; this.added = []; this.look(); }
  add(x: number) {
    if (!Number.isFinite(x)) throw new Error('not a number');
    // Far beyond this the sums of squares lose their small terms to rounding, and the
    // table would show a standard deviation that is arithmetic noise.
    if (Math.abs(x) > 1e12) throw new Error('too large');
    if (this.added.length >= 50) throw new Error('50 added values is the limit');
    this.added.push(x);
    this.look();
  }
  undo() { if (this.added.pop() !== undefined) this.look(); }
  reset() { this.added = []; this.look(); }
}

/** One added salary, and at least nine people in ten are now "below average". */
export const sawMeanDragged = (l: DataLab) => l.seen.some((s) => s.dataset === 'salaries' && s.added.length === 1 && s.now.belowMean / s.now.n >= 0.9);
/** The median moved by more than a tenth. One value cannot do that here; it takes several. */
export const sawMedianMoved = (l: DataLab) => l.seen.some((s) => s.dataset === 'salaries' && Math.abs(s.now.median - s.base.median) / s.base.median > 0.1);
/** One added load time at least doubled the standard deviation while the IQR moved under 10%. */
export const sawSpreadSplit = (l: DataLab) => l.seen.some((s) => s.dataset === 'loads' && s.added.length === 1 && s.now.sd >= 2 * s.base.sd && Math.abs(s.now.iqr - s.base.iqr) / s.base.iqr < 0.1);

// ---- Berkeley, 1973 ---------------------------------------------------------------------------

// R's UCBAdmissions table: applicants to the six largest graduate departments at Berkeley
// for fall 1973, as counts. Copied from R's own data file (see the lesson's sources) and
// checked in tests against the totals R's documentation prints: 2691 men, 1198 admitted;
// 1835 women, 557 admitted; 4526 in all.
export type DeptRow = { dept: string; menAdmitted: number; menRejected: number; womenAdmitted: number; womenRejected: number };
export const BERKELEY: DeptRow[] = [
  { dept: 'A', menAdmitted: 512, menRejected: 313, womenAdmitted: 89, womenRejected: 19 },
  { dept: 'B', menAdmitted: 353, menRejected: 207, womenAdmitted: 17, womenRejected: 8 },
  { dept: 'C', menAdmitted: 120, menRejected: 205, womenAdmitted: 202, womenRejected: 391 },
  { dept: 'D', menAdmitted: 138, menRejected: 279, womenAdmitted: 131, womenRejected: 244 },
  { dept: 'E', menAdmitted: 53, menRejected: 138, womenAdmitted: 94, womenRejected: 299 },
  { dept: 'F', menAdmitted: 22, menRejected: 351, womenAdmitted: 24, womenRejected: 317 },
];
export type Rates = { menApplied: number; menAdmitted: number; menRate: number; womenApplied: number; womenAdmitted: number; womenRate: number };
export function rates(rows: DeptRow[]): Rates {
  const menAdmitted = rows.reduce((a, r) => a + r.menAdmitted, 0), womenAdmitted = rows.reduce((a, r) => a + r.womenAdmitted, 0);
  const menApplied = menAdmitted + rows.reduce((a, r) => a + r.menRejected, 0), womenApplied = womenAdmitted + rows.reduce((a, r) => a + r.womenRejected, 0);
  return { menApplied, menAdmitted, menRate: menAdmitted / menApplied, womenApplied, womenAdmitted, womenRate: womenAdmitted / womenApplied };
}

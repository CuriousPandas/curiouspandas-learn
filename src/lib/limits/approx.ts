// The coping lesson's lab: one hard problem (the shortest round trip through every town),
// and five ways to live with it. Each method reports what it guarantees, because the
// difference between them is not speed alone:
//
//   everyOrdering   exact, and (n-1)! orderings of work
//   branchAndBound  exact, usually far less work, worst case still exponential
//   nearest         fast, no guarantee at all
//   twoOpt          fast improvement, no guarantee
//   treeDoubling    fast, and never more than twice the best (needs the triangle rule)
//
// All distances are whole numbers (straight-line distance rounded UP), so every sum
// here is exact and "the same length" means equal, not close. Rounding up keeps the
// triangle rule: d(a,c) <= d(a,b) + d(b,c), which the factor-of-two promise depends on.

export type Layout = {
  id: string;
  label: string;
  names: string[];
  /** Where each town is drawn, in a 100 by 100 box. */
  at: [number, number][];
  /** dist[a][b], symmetric, whole numbers. */
  dist: number[][];
  /** For the disguised puzzles: the roads of the original map. Each costs 1; every other pair costs 2. */
  roads?: [number, number][];
};

const letters = (n: number) => Array.from({ length: n }, (_, i) => String.fromCharCode(65 + i));

function plane(id: string, label: string, at: [number, number][]): Layout {
  const dist = at.map(([x1, y1]) => at.map(([x2, y2]) => Math.ceil(Math.hypot(x1 - x2, y1 - y2))));
  return { id, label, names: letters(at.length), at, dist };
}

const circle = (n: number, r: number, turn = 0): [number, number][] =>
  Array.from({ length: n }, (_, i) => { const a = turn + (i / n) * 2 * Math.PI - Math.PI / 2; return [Math.round(50 + r * Math.cos(a)), Math.round(50 + r * Math.sin(a))] as [number, number]; });

/** A map with roads, turned into a round-trip puzzle: a road costs 1, a missing road costs 2. */
function disguised(id: string, label: string, at: [number, number][], roads: [number, number][]): Layout {
  const n = at.length;
  const dist: number[][] = Array.from({ length: n }, (_, a) => Array.from({ length: n }, (_, b) => (a === b ? 0 : 2)));
  for (const [a, b] of roads) { dist[a][b] = 1; dist[b][a] = 1; }
  return { id, label, names: letters(n), at, dist, roads };
}

const EIGHT: [number, number][] = [[12, 20], [52, 70], [58, 26], [10, 62], [80, 58], [34, 8], [30, 90], [88, 12]];
const TEN: [number, number][] = [[8, 30], [92, 82], [62, 8], [12, 78], [26, 10], [58, 88], [90, 22], [44, 34], [36, 62], [74, 50]];
const FOURTEEN: [number, number][] = [[6, 14], [84, 92], [78, 6], [30, 66], [40, 8], [88, 62], [14, 50], [94, 30], [48, 88], [24, 30], [66, 70], [58, 22], [10, 84], [70, 42]];

/** Ten towns on a ring road with five cross-roads. A round trip along roads exists. */
const WHEEL_ROADS: [number, number][] = [...Array.from({ length: 10 }, (_, i) => [i, (i + 1) % 10] as [number, number]), [0, 5], [1, 6], [2, 7], [3, 8], [4, 9]];
/** The Petersen graph: outer ring A to E, inner star F to J. Every town has three roads, and no round trip along roads exists. */
const PETERSEN_ROADS: [number, number][] = [
  ...Array.from({ length: 5 }, (_, i) => [i, (i + 1) % 5] as [number, number]),
  ...Array.from({ length: 5 }, (_, i) => [i, i + 5] as [number, number]),
  ...Array.from({ length: 5 }, (_, i) => [5 + i, 5 + ((i + 2) % 5)] as [number, number]),
];

export const LAYOUTS: Layout[] = [
  plane('eight', '8 towns', EIGHT),
  plane('ten', '10 towns', TEN),
  plane('fourteen', '14 towns', FOURTEEN),
  disguised('wheel', 'Road map 1 in disguise', circle(10, 42), WHEEL_ROADS),
  disguised('petersen', 'Road map 2 in disguise', [...circle(5, 44), ...circle(5, 20)], PETERSEN_ROADS),
];
export const layoutById = (id: string): Layout => { const l = LAYOUTS.find((x) => x.id === id); if (!l) throw new Error(`no layout called ${id}`); return l; };

/** A tour is an order of all towns; the trip returns from the last to the first. */
export function tourLength(dist: number[][], tour: number[]): number {
  let t = 0;
  for (let i = 0; i < tour.length; i++) t += dist[tour[i]][tour[(i + 1) % tour.length]];
  return t;
}
export function isTour(n: number, tour: number[]): boolean {
  return tour.length === n && new Set(tour).size === n && tour.every((c) => Number.isInteger(c) && c >= 0 && c < n);
}

export const factorial = (n: number): number => { let f = 1; for (let i = 2; i <= n; i++) f *= i; return f; };
/** Orderings that start at town A: (n-1)!. Each round trip appears twice, once in each direction. */
export const orderings = (n: number) => factorial(n - 1);

export type Result = { method: string; tour: number[]; length: number; work: number; unit: string };

/** The most towns the page will try every ordering for. 9! = 362,880 orderings is quick; 13! is not. */
export const EVERY_LIMIT = 10;

/** Exact, by trying every ordering that starts at town 0. */
export function everyOrdering(dist: number[][]): Result {
  const n = dist.length;
  if (n > EVERY_LIMIT) throw new Error(`${n} towns have ${orderings(n).toLocaleString('en-GB')} orderings. This page stops at ${EVERY_LIMIT} towns (${orderings(EVERY_LIMIT).toLocaleString('en-GB')} orderings)`);
  const rest = Array.from({ length: n - 1 }, (_, i) => i + 1);
  let best = Infinity, bestTour: number[] = [], work = 0;
  const go = (k: number, len: number, last: number) => {
    if (k === rest.length) { work++; const total = len + dist[last][0]; if (total < best) { best = total; bestTour = [0, ...rest]; } return; }
    for (let i = k; i < rest.length; i++) {
      [rest[k], rest[i]] = [rest[i], rest[k]];
      go(k + 1, len + dist[last][rest[k]], rest[k]);
      [rest[k], rest[i]] = [rest[i], rest[k]];
    }
  };
  go(0, 0, 0);
  return { method: 'every', tour: bestTour, length: best, work, unit: 'orderings tried' };
}

/** Fast, and promises nothing: from the start, always go to the nearest town not yet visited. */
export function nearest(dist: number[][], start = 0): Result {
  const n = dist.length, seen = new Array<boolean>(n).fill(false), tour = [start];
  seen[start] = true;
  let work = 0;
  while (tour.length < n) {
    const from = tour[tour.length - 1];
    let pick = -1;
    for (let c = 0; c < n; c++) { if (seen[c]) continue; work++; if (pick < 0 || dist[from][c] < dist[from][pick]) pick = c; }
    seen[pick] = true; tour.push(pick);
  }
  return { method: 'nearest', tour, length: tourLength(dist, tour), work, unit: 'distances compared' };
}

/** Local search: while reversing some stretch of the tour makes it shorter, do it. Stops at a tour
 *  no single reversal improves, which need not be the best tour. */
export function twoOpt(dist: number[][], start: number[]): Result {
  const n = dist.length, tour = [...start];
  let work = 0, improved = true;
  while (improved) {
    improved = false;
    for (let i = 0; i < n - 1; i++) for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      work++;
      const a = tour[i], b = tour[i + 1], c = tour[j], d = tour[(j + 1) % n];
      if (dist[a][c] + dist[b][d] < dist[a][b] + dist[c][d]) {
        for (let lo = i + 1, hi = j; lo < hi; lo++, hi--) [tour[lo], tour[hi]] = [tour[hi], tour[lo]];
        improved = true;
      }
    }
  }
  return { method: 'twoopt', tour, length: tourLength(dist, tour), work, unit: 'swaps considered' };
}

/** The cheapest set of links joining every town with no loop, grown from town 0 by always
 *  adding the cheapest link to a town not yet joined. Returns each town's parent and the total. */
export function spanningTree(dist: number[][]): { parent: number[]; weight: number } {
  const n = dist.length, inTree = new Array<boolean>(n).fill(false), parent = new Array<number>(n).fill(-1), cost = new Array<number>(n).fill(Infinity);
  cost[0] = 0;
  let weight = 0;
  for (let step = 0; step < n; step++) {
    let v = -1;
    for (let c = 0; c < n; c++) if (!inTree[c] && (v < 0 || cost[c] < cost[v])) v = c;
    inTree[v] = true; weight += cost[v];
    for (let c = 0; c < n; c++) if (!inTree[c] && dist[v][c] < cost[c]) { cost[c] = dist[v][c]; parent[c] = v; }
  }
  return { parent, weight };
}

/** Fast, with a promise: walk round the cheapest spanning tree, skipping towns already seen.
 *  When distances obey the triangle rule the result is at most twice the tree, and the tree is
 *  no longer than the best round trip, so the result is at most twice the best. */
export function treeDoubling(dist: number[][]): Result & { tree: number } {
  const n = dist.length, { parent, weight } = spanningTree(dist);
  const kids: number[][] = Array.from({ length: n }, () => []);
  for (let c = 1; c < n; c++) kids[parent[c]].push(c);
  const tour: number[] = [];
  const walk = (v: number) => { tour.push(v); for (const k of kids[v]) walk(k); };
  walk(0);
  return { method: 'tree', tour, length: tourLength(dist, tour), work: n * n, unit: 'distances compared', tree: weight };
}

/** The most partial trips branch and bound may look at before it stops and says so. */
export const BOUND_LIMIT = 5_000_000;

/** Exact. Builds trips town by town, and abandons a partial trip as soon as even an optimistic
 *  estimate of finishing it is no better than the best complete trip found so far.
 *  The estimate: every town still to be left must be left by some link, so add each one's cheapest
 *  link to a town it could still go to. That never overestimates, so nothing better is ever thrown away. */
export function branchAndBound(dist: number[][]): Result {
  const n = dist.length;
  const first = twoOpt(dist, nearest(dist, 0).tour);
  let best = first.length, bestTour = first.tour, work = 0;
  const seen = new Array<boolean>(n).fill(false), path = [0];
  seen[0] = true;
  const order = dist.map((row, a) => row.map((_, b) => b).filter((b) => b !== a).sort((x, y) => row[x] - row[y]));
  const estimate = (last: number): number => {
    let e = 0;
    for (let v = 0; v < n; v++) {
      if (seen[v] && v !== last) continue;
      // v must still be left once. From `last` the next stop is an unvisited town (or home if none remain);
      // from an unvisited town it is another unvisited town or home.
      let m = Infinity;
      for (const u of order[v]) { if ((!seen[u] && u !== v) || (u === 0 && v !== 0 && (v !== last || path.length === n))) { m = dist[v][u]; break; } }
      if (m === Infinity) m = 0;
      e += m;
    }
    return e;
  };
  const go = (len: number) => {
    if (++work > BOUND_LIMIT) throw new Error(`branch and bound looked at ${BOUND_LIMIT.toLocaleString('en-GB')} partial trips without finishing, and stopped`);
    const last = path[path.length - 1];
    if (path.length === n) { const total = len + dist[last][0]; if (total < best) { best = total; bestTour = [...path]; } return; }
    if (len + estimate(last) >= best) return;
    for (const c of order[last]) {
      if (seen[c]) continue;
      seen[c] = true; path.push(c);
      go(len + dist[last][c]);
      path.pop(); seen[c] = false;
    }
  };
  go(0);
  return { method: 'bound', tour: bestTour, length: best, work, unit: 'partial trips looked at' };
}

/** A third exact method, for the tests only: dynamic programming over (set of towns visited, last town). */
export function heldKarp(dist: number[][]): number {
  const n = dist.length, full = 1 << (n - 1);
  const best = Array.from({ length: full }, () => new Array<number>(n - 1).fill(Infinity));
  for (let j = 0; j < n - 1; j++) best[1 << j][j] = dist[0][j + 1];
  for (let s = 1; s < full; s++) for (let j = 0; j < n - 1; j++) {
    if (!(s & (1 << j)) || best[s][j] === Infinity) continue;
    for (let k = 0; k < n - 1; k++) {
      if (s & (1 << k)) continue;
      const t = s | (1 << k), v = best[s][j] + dist[j + 1][k + 1];
      if (v < best[t][k]) best[t][k] = v;
    }
  }
  let out = Infinity;
  for (let j = 0; j < n - 1; j++) out = Math.min(out, best[full - 1][j] + dist[j + 1][0]);
  return out;
}

export const showTour = (l: Layout, tour: number[]) => [...tour, tour[0]].map((c) => l.names[c]).join(' → ');

/** What the learner has run, per layout. A method's row exists only if it was really run. */
export class TourLab {
  layout = 'eight';
  start = 0;
  results = new Map<string, Result>();
  refused = new Set<string>();
  /** The tour on screen: the last one any method produced for this layout. */
  shown: Result | null = null;
  /** Each press of "Improve with 2-opt": which trip it was given and what came back. Kept as pairs, because
   *  comparing the stored 2-opt row with the stored nearest-neighbour row would credit an improvement to a
   *  trip 2-opt was never run on. */
  improvements: { layout: string; method: string; from: number; to: number }[] = [];

  private key(method: string, layout = this.layout) { return `${layout}/${method}`; }
  get(method: string, layout = this.layout) { return this.results.get(this.key(method, layout)); }
  choose(id: string) { this.layout = layoutById(id).id; this.start = 0; this.shown = null; }
  setStart(town: number) { const n = layoutById(this.layout).names.length; if (!Number.isInteger(town) || town < 0 || town >= n) throw new Error(`there is no town ${town}`); this.start = town; }
  private keep(r: Result) { this.results.set(this.key(r.method), r); this.shown = r; return r; }
  every(): Result {
    try { return this.keep(everyOrdering(layoutById(this.layout).dist)); }
    catch (e) { this.refused.add(this.layout); throw e; }
  }
  bound(): Result { return this.keep(branchAndBound(layoutById(this.layout).dist)); }
  nearest(): Result { return this.keep(nearest(layoutById(this.layout).dist, this.start)); }
  tree(): Result { return this.keep(treeDoubling(layoutById(this.layout).dist)); }
  /** Improves the tour on screen. Refused when there is none. */
  improve(): Result {
    if (!this.shown) throw new Error('there is no trip on screen to improve: run nearest neighbour first');
    const before = this.shown, r = twoOpt(layoutById(this.layout).dist, before.tour);
    this.improvements.push({ layout: this.layout, method: before.method, from: before.length, to: r.length });
    return this.keep(r);
  }
  /** The proven best length for a layout, if an exact method has been run on it. */
  exact(layout = this.layout): number | null { return this.get('bound', layout)?.length ?? this.get('every', layout)?.length ?? null; }
}

export const ranEvery = (l: TourLab, layout: string) => !!l.get('every', layout);
/** Both exact methods run on one layout, agreeing, with branch and bound doing less work. */
export const sawPruning = (l: TourLab) => LAYOUTS.some((x) => { const a = l.get('every', x.id), b = l.get('bound', x.id); return !!a && !!b && a.length === b.length && b.work < a.work; });
/** Nearest neighbour run where the proven best is known, and it was longer. */
export const sawGreedyLose = (l: TourLab) => LAYOUTS.some((x) => { const best = l.exact(x.id), nn = l.get('nearest', x.id); return best !== null && !!nn && nn.length > best; });
/** 2-opt was given a nearest-neighbour trip and handed back a shorter one. */
export const sawImprove = (l: TourLab) => l.improvements.some((i) => i.method === 'nearest' && i.to < i.from);
/** On the layout too big for every ordering: the refusal seen, then the guaranteed method and the exact one compared. */
export const sawGuarantee = (l: TourLab) => l.refused.has('fourteen') && !!l.get('tree', 'fourteen') && !!l.get('bound', 'fourteen') && l.get('tree', 'fourteen')!.length <= 2 * l.get('bound', 'fourteen')!.length;
/** Both disguised road maps solved exactly: one comes out at 10, the other cannot. */
export const sawDisguise = (l: TourLab) => !!l.get('bound', 'wheel') && !!l.get('bound', 'petersen');

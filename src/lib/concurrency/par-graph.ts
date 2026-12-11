// A job as a graph of equal-sized steps, where a step can start only when the steps it depends
// on are done, and a schedule of that graph onto a number of cores. This is the speedup lab's
// whole model: no real cores, no real additions, and every step costs exactly one tick.
//
// The quantities are the standard ones. Work is the number of steps. Span (also called depth)
// is the longest chain of steps that depend on one another. tests/concurrency-b-speedup.test.ts
// checks the scheduler here against a search of every possible schedule, for every setting the
// lab offers.
//
// Left out on purpose: steps of different sizes, the cost of starting a thread or moving data
// between cores, caches, and cores that are busy with something else. The lesson's second half
// is about those.

export type Graph = { labels: string[]; deps: number[][] };
export type Shape = 'chain' | 'tree' | 'blocks';

/** Add up `n` numbers. Whatever the shape, that is n - 1 additions; only what depends on what changes. */
export function sumGraph(shape: Shape, n = 16, setup = 0): Graph {
  if (n < 2 || (n & (n - 1)) !== 0) throw new Error('the number of values must be a power of two, at least 2');
  const labels: string[] = [], deps: number[][] = [];
  const add = (label: string, d: number[]) => { labels.push(label); deps.push(d); return labels.length - 1; };
  // Setup is a chain no shape can split: each step needs the one before, and every addition needs the last.
  let gate: number[] = [];
  for (let i = 0; i < setup; i++) gate = [add(`s${i + 1}`, gate)];
  // A "value" is either an input (no step makes it) or the step that produced it.
  type V = number | null;
  const plus = (a: V, b: V) => add(`+${labels.length - setup + 1}`, [...gate, ...[a, b].filter((x): x is number => x !== null)]);
  const chain = (vs: V[]) => vs.reduce((acc, v) => plus(acc, v));
  const tree = (vs: V[]): V => { while (vs.length > 1) { const next: V[] = []; for (let i = 0; i < vs.length; i += 2) next.push(plus(vs[i], vs[i + 1])); vs = next; } return vs[0]; };
  const inputs: V[] = Array.from({ length: n }, () => null);
  if (shape === 'chain') chain(inputs);
  else if (shape === 'tree') tree(inputs);
  else {
    // Four equal blocks, each summed in order, then the four partial sums combined pairwise:
    // how a program really hands a long list to four threads.
    const size = n / 4;
    if (size < 1 || !Number.isInteger(size)) throw new Error('blocks need at least 4 values');
    tree([0, 1, 2, 3].map((b) => (size === 1 ? null : chain(inputs.slice(b * size, (b + 1) * size)))));
  }
  return { labels, deps };
}

export const work = (g: Graph) => g.labels.length;

/** For each step, the length of the longest chain that ends with it. */
function levels(g: Graph): number[] {
  const lv: number[] = [];
  // Steps are created after everything they depend on, so one pass in order is enough.
  g.deps.forEach((d, i) => { if (d.some((x) => x >= i)) throw new Error('a step depends on a later step'); lv[i] = 1 + Math.max(0, ...d.map((x) => lv[x])); });
  return lv;
}
export const span = (g: Graph) => Math.max(0, ...levels(g));

/** For each step, the longest chain that starts with it: how much still hangs on it. */
function tails(g: Graph): number[] {
  const t = g.labels.map(() => 1);
  for (let i = g.labels.length - 1; i >= 0; i--) for (const d of g.deps[i]) t[d] = Math.max(t[d], t[i] + 1);
  return t;
}

/** Tick by tick, which steps run. Each tick starts up to `cores` steps whose inputs are all
 *  done, taking first the ones with the longest chain still hanging on them. */
export function schedule(g: Graph, cores: number): number[][] {
  if (!Number.isInteger(cores) || cores < 1) throw new Error('at least one core');
  const tail = tails(g), done = new Set<number>(), ticks: number[][] = [];
  while (done.size < g.labels.length) {
    const ready = g.labels.map((_, i) => i).filter((i) => !done.has(i) && g.deps[i].every((d) => done.has(d)));
    const now = ready.sort((a, b) => tail[b] - tail[a] || a - b).slice(0, cores);
    if (!now.length) throw new Error('nothing can run: the graph has a cycle');
    for (const i of now) done.add(i);
    ticks.push(now);
  }
  return ticks;
}

/** No schedule on `cores` cores can finish sooner than this: there are only so many cores per
 *  tick, and the longest chain cannot be hurried. */
export const lowerBound = (g: Graph, cores: number) => Math.max(Math.ceil(work(g) / cores), span(g));

export type Measured = { work: number; span: number; cores: number; ticks: number; speedup: number; efficiency: number; limit: number; bound: number };
export function measure(g: Graph, cores: number): Measured {
  const w = work(g), s = span(g), ticks = schedule(g, cores).length;
  return { work: w, span: s, cores, ticks, speedup: w / ticks, efficiency: w / ticks / cores, limit: w / s, bound: lowerBound(g, cores) };
}

// ---- The formulas of the lesson's second half -------------------------------------------

/** Amdahl's formula: a share `p` of the job speeds up `n` times, the rest not at all. */
export const amdahl = (p: number, n: number) => 1 / ((1 - p) + p / n);

/** Gunther's Universal Scalability Law, as relative capacity: contention `alpha` is time spent
 *  queueing for something shared, coherency `beta` is time spent keeping copies in agreement. */
export const usl = (n: number, alpha: number, beta: number) => n / (1 + alpha * (n - 1) + beta * n * (n - 1));

/** The load at which the USL curve peaks. Past it, adding more makes throughput fall. */
export const uslPeak = (alpha: number, beta: number) => Math.sqrt((1 - alpha) / beta);

/** Amdahl's formula solved for the serial share: the share it would take to explain a measured
 *  speedup on `n` cores. If it climbs as cores are added, something other than a fixed serial
 *  part is eating the time. */
export const serialShare = (speedup: number, n: number) => (1 / speedup - 1 / n) / (1 - 1 / n);

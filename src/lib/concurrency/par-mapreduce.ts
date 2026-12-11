// MapReduce on a handful of lines: split, map, (combine), shuffle by key, reduce, with a
// master that re-runs a map task when its worker dies. One step at a time, in this page.
// Nothing is distributed and nothing runs in parallel; "workers" are rows in a table.
//
// The claim the lab makes is that the answer equals a plain loop on one machine however the
// input is split and whichever worker is lost, provided the combiner is a sound one.
// tests/concurrency-b-mapreduce.test.ts checks that for every way of dealing the lines out to
// up to four map tasks and every crash the lab allows, and checks that the unsound combiner
// (an average of averages) is wrong on exactly the splits the lesson says.
//
// Left out on purpose: files and disks, the network, sorting within a partition, slow
// workers and backup tasks, a master that can itself fail, and reduce tasks that crash half
// way through writing their output.

export type JobId = 'words' | 'temps';
/** `same`: the map task runs the reduce function on its own pairs before sending them.
 *  `sumcount`: for the average only, it sends a (sum, count) pair per key instead. */
export type Combiner = 'none' | 'same' | 'sumcount';
export type Val = number | [number, number];
export type Pair = [string, Val];

export const LINES: Record<JobId, string[]> = {
  words: [
    'the panda eats the bamboo',
    'the red panda sleeps',
    'bamboo grows in the rain',
    'the rain feeds the bamboo',
    'a panda sleeps in the bamboo',
    'the bamboo is the food',
  ],
  temps: ['oslo 2', 'oslo 4', 'oslo 6', 'cairo 30', 'oslo 8', 'cairo 34'],
};

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const num = (v: Val): number => { if (typeof v !== 'number') throw new Error('expected a plain number'); return v; };

/** The user's map function: one line in, a list of (key, value) pairs out. */
export function mapLine(job: JobId, line: string): Pair[] {
  if (job === 'words') return line.split(' ').filter(Boolean).map((w): Pair => [w, 1]);
  const [city, t] = line.split(' ');
  return [[city, Number(t)]];
}

/** The user's reduce function: one key and every value sent for it, one value out. */
export function reduceKey(job: JobId, values: Val[]): number {
  if (job === 'words') return values.reduce((a: number, v) => a + num(v), 0);
  // The average accepts either plain readings or (sum, count) pairs, never a mixture.
  if (values.every((v) => typeof v !== 'number')) {
    const [s, c] = (values as [number, number][]).reduce(([a, b], [x, y]) => [a + x, b + y], [0, 0]);
    return s / c;
  }
  return mean(values.map(num));
}

const grouped = (pairs: Pair[]) => {
  const g = new Map<string, Val[]>();
  for (const [k, v] of pairs) g.set(k, [...(g.get(k) ?? []), v]);
  return g;
};

/** One map task: map every line it was given, then combine if asked to. */
export function mapTask(job: JobId, lines: string[], combiner: Combiner): Pair[] {
  const pairs = lines.flatMap((l) => mapLine(job, l));
  if (combiner === 'none') return pairs;
  if (combiner === 'sumcount') {
    if (job !== 'temps') throw new Error('the (sum, count) combiner is for the average');
    return [...grouped(pairs)].map(([k, vs]): Pair => [k, [vs.reduce((a: number, v) => a + num(v), 0), vs.length]]);
  }
  return [...grouped(pairs)].map(([k, vs]): Pair => [k, reduceKey(job, vs)]);
}

/** Which reduce task a key goes to. Real systems hash the key; this one adds up its character
 *  codes, which is enough to send every copy of a key to the same place. */
export const partition = (key: string, reducers: number) => [...key].reduce((a, c) => a + c.charCodeAt(0), 0) % reducers;

/** Shuffle: every pair goes to its key's reduce task, and each task groups what it gets by key. */
export function shuffle(outputs: Pair[][], reducers: number): Map<string, Val[]>[] {
  const parts: Pair[][] = Array.from({ length: reducers }, () => []);
  for (const out of outputs) for (const p of out) parts[partition(p[0], reducers)].push(p);
  return parts.map((ps) => new Map([...grouped(ps)].sort(([a], [b]) => (a < b ? -1 : 1))));
}

export type Result = [string, number][];
const sorted = (r: Result): Result => [...r].sort(([a], [b]) => (a < b ? -1 : 1));

/** The whole job on a given dealing-out of lines to map tasks. */
export function runJob(job: JobId, splits: string[][], reducers: number, combiner: Combiner): Result {
  const parts = shuffle(splits.map((s) => mapTask(job, s, combiner)), reducers);
  return sorted(parts.flatMap((p) => [...p].map(([k, vs]): [string, number] => [k, reduceKey(job, vs)])));
}

/** The answer a plain loop on one machine gives, written without any of the functions above
 *  except the line format, so it can serve as the thing the job is checked against. */
export function oneMachine(job: JobId, lines: string[]): Result {
  const sum = new Map<string, number>(), count = new Map<string, number>();
  for (const line of lines) {
    const parts = line.split(' ').filter(Boolean);
    const items: [string, number][] = job === 'words' ? parts.map((w) => [w, 1]) : [[parts[0], Number(parts[1])]];
    for (const [k, v] of items) { sum.set(k, (sum.get(k) ?? 0) + v); count.set(k, (count.get(k) ?? 0) + 1); }
  }
  return sorted([...sum].map(([k, s]): [string, number] => [k, job === 'words' ? s : s / count.get(k)!]));
}

export const sameResult = (a: Result, b: Result) => a.length === b.length && a.every(([k, v], i) => k === b[i][0] && Math.abs(v - b[i][1]) < 1e-9);

/** Deal the lines out in order, as evenly as they go. */
export function split(lines: string[], tasks: number): string[][] {
  if (!Number.isInteger(tasks) || tasks < 1 || tasks > lines.length) throw new Error(`cannot split ${lines.length} lines into ${tasks} map tasks`);
  const out: string[][] = [];
  let at = 0;
  for (let i = 0; i < tasks; i++) { const size = Math.floor(lines.length / tasks) + (i < lines.length % tasks ? 1 : 0); out.push(lines.slice(at, at + size)); at += size; }
  return out;
}

export type Config = { job: JobId; mappers: number; reducers: number; combiner: Combiner };

export class MapReduceRun {
  readonly config: Config;
  readonly splits: string[][];
  /** Each map task's output, or null while it has not run or after its worker died. */
  mapOut: (Pair[] | null)[];
  /** Which worker holds each map task. Workers 1 to M at first; spares are numbered after the reducers. */
  mapWorker: number[];
  reduceIn: Map<string, Val[]>[] | null = null;
  reduceOut: (Result | null)[];
  log: string[] = [];
  /** Map tasks run a second time because the worker holding their output died. */
  reruns = 0;
  crashes = 0;
  pairsSent = 0;
  private spare: number;

  constructor(config: Config) {
    if (config.combiner === 'sumcount' && config.job !== 'temps') throw new Error('the (sum, count) combiner is for the average');
    if (!Number.isInteger(config.reducers) || config.reducers < 1) throw new Error('at least one reduce task');
    this.config = { ...config };
    this.splits = split(LINES[config.job], config.mappers);
    this.mapOut = this.splits.map(() => null);
    this.mapWorker = this.splits.map((_, i) => i + 1);
    this.reduceOut = Array.from({ length: config.reducers }, () => null);
    this.spare = config.mappers + config.reducers + 1;
  }

  get phase(): 'map' | 'shuffle' | 'reduce' | 'done' {
    if (this.reduceIn === null) return this.mapOut.some((o) => o === null) ? 'map' : 'shuffle';
    return this.reduceOut.some((o) => o === null) ? 'reduce' : 'done';
  }
  get finished() { return this.phase === 'done'; }
  result(): Result { if (!this.finished) throw new Error('the job has not finished'); return sorted(this.reduceOut.flatMap((r) => r!)); }
  truth(): Result { return oneMachine(this.config.job, LINES[this.config.job]); }
  get correct() { return sameResult(this.result(), this.truth()); }
  /** Pairs each reduce task was sent. */
  loads(): number[] { return (this.reduceIn ?? []).map((m) => [...m.values()].reduce((n, vs) => n + vs.length, 0)); }

  private say(line: string) { this.log.push(line); return line; }

  /** The next piece of work the master hands out. */
  step(): string {
    const { job, combiner, reducers } = this.config;
    if (this.phase === 'map') {
      const i = this.mapOut.findIndex((o) => o === null);
      this.mapOut[i] = mapTask(job, this.splits[i], combiner);
      return this.say(`Worker ${this.mapWorker[i]} ran map task ${i + 1} on ${this.splits[i].length} line${this.splits[i].length === 1 ? '' : 's'} and holds ${this.mapOut[i]!.length} pair${this.mapOut[i]!.length === 1 ? '' : 's'}${combiner === 'none' ? '' : ' after combining'}.`);
    }
    if (this.phase === 'shuffle') {
      const outs = this.mapOut.map((o) => o!);
      this.pairsSent = outs.reduce((n, o) => n + o.length, 0);
      this.reduceIn = shuffle(outs, reducers);
      return this.say(`Shuffle: ${this.pairsSent} pairs crossed the network, each to the reduce task its key belongs to. Reduce task${reducers === 1 ? '' : 's'} received ${this.loads().join(', ')}.`);
    }
    if (this.phase === 'reduce') {
      const r = this.reduceOut.findIndex((o) => o === null);
      this.reduceOut[r] = [...this.reduceIn![r]].map(([k, vs]): [string, number] => [k, reduceKey(job, vs)]);
      return this.say(`Worker ${this.config.mappers + r + 1} ran reduce task ${r + 1} over ${this.reduceIn![r].size} key${this.reduceIn![r].size === 1 ? '' : 's'} and wrote its output to shared storage.`);
    }
    throw new Error('the job has finished');
  }

  /** The worker holding map task `task` (counted from 1) dies. */
  crash(task: number): string {
    const i = task - 1;
    if (!(i >= 0 && i < this.mapOut.length)) throw new Error(`there is no map task ${task}`);
    if (this.finished) throw new Error('the job has finished');
    this.crashes++;
    const dead = this.mapWorker[i];
    // A modelling shortcut, and the message has to own up to it: the paper's master resets every
    // map task a failed worker completed, whether or not its output is still needed. The message
    // once read "nothing needs to be redone", which passed the shortcut off as how MapReduce works.
    if (this.reduceIn !== null) return this.say(`Worker ${dead} died. The reduce tasks had already fetched its pairs, so the answer no longer depends on it. (The paper's master would still mark its map task to be run again. This lab skips that.)`);
    const had = this.mapOut[i] !== null;
    this.mapOut[i] = null;
    this.mapWorker[i] = this.spare++;
    if (had) this.reruns++;
    return this.say(had
      ? `Worker ${dead} died, and the pairs from map task ${task} were on its own disk, so they are gone. The master gives the task to worker ${this.mapWorker[i]} to run again.`
      : `Worker ${dead} died before it ran map task ${task}. The master gives the task to worker ${this.mapWorker[i]}.`);
  }

  runAll() { while (!this.finished) this.step(); return this; }
}

// A single-threaded event loop, simulated on a made-up clock. Nothing here waits for real
// time and nothing runs in parallel: the "clock" is a number the simulator moves forward, so
// the same settings always give the same run, which is what lets a learner replay it turn by
// turn. tests/concurrency-b-evloop.test.ts checks every number against a second simulator
// that advances one millisecond at a time and shares no code with this one.
//
// What it leaves out, on purpose: real I/O, real timers (which fire late and never early),
// priorities between kinds of callback (a browser runs promise jobs before timers), more than
// one thread, and any cost for switching between tasks.

export type Step =
  | { k: 'cpu'; ms: number; what: string; op?: 'read' | 'write' }
  | { k: 'wait'; ms: number; what: string };
export type TaskSpec = { name: string; arrive: number; steps: Step[] };
/** `loop`: one thread, never sleeps while anything is ready. `blocking`: one thread that
 *  serves one task from start to finish and sleeps through its waits. */
export type Mode = 'loop' | 'blocking';
export type Slice = { from: number; to: number; task: string | null; kind: 'run' | 'sleep' | 'idle'; what: string };
export type TaskStatus = { name: string; arrive: number; state: 'not here yet' | 'ready' | 'waiting' | 'done'; until: number | null; done: number | null };

type Live = { spec: TaskSpec; pc: number; local: number; readyAt: number; seq: number; done: number | null; started: boolean };

export class LoopSim {
  clock = 0;
  /** The one variable every task can see: the counter of the third scenario. */
  shared = 0;
  slices: Slice[] = [];
  log: string[] = [];
  readonly mode: Mode;
  private tasks: Live[];
  private seq = 0;

  constructor(specs: TaskSpec[], mode: Mode) {
    this.mode = mode;
    for (const s of specs) {
      if (!Number.isInteger(s.arrive) || s.arrive < 0) throw new Error(`task ${s.name} arrives at ${s.arrive}`);
      for (const st of s.steps) if (!Number.isInteger(st.ms) || st.ms < 0 || (st.k === 'cpu' && st.ms === 0)) throw new Error(`task ${s.name} has a step of ${st.ms} ms`);
    }
    this.tasks = specs.map((spec) => ({ spec, pc: 0, local: 0, readyAt: spec.arrive, seq: this.seq++, done: null, started: false }));
  }

  get finished() { return this.tasks.every((t) => t.done !== null); }
  get total() { return this.finished ? Math.max(0, ...this.tasks.map((t) => t.done!)) : null; }
  doneAt(name: string) { return this.tasks.find((t) => t.spec.name === name)?.done ?? null; }
  /** Time from a task's arrival to its last step. */
  latency(name: string) { const t = this.tasks.find((x) => x.spec.name === name); return t && t.done !== null ? t.done - t.spec.arrive : null; }
  spent(kind: Slice['kind']) { return this.slices.filter((s) => s.kind === kind).reduce((n, s) => n + s.to - s.from, 0); }

  status(): TaskStatus[] {
    return this.tasks.map((t) => {
      const base = { name: t.spec.name, arrive: t.spec.arrive };
      if (t.done !== null) return { ...base, state: 'done' as const, until: null, done: t.done };
      if (!t.started && t.readyAt > this.clock) return { ...base, state: 'not here yet' as const, until: t.readyAt, done: null };
      if (t.readyAt > this.clock) return { ...base, state: 'waiting' as const, until: t.readyAt, done: null };
      return { ...base, state: 'ready' as const, until: null, done: null };
    });
  }

  /** The callbacks that could run now, in the order the loop will take them. */
  queue(): string[] {
    return this.pending().filter((t) => t.readyAt <= this.clock).map((t) => t.spec.name);
  }

  // Ready order: by the moment each became ready, and among those that became ready at the
  // same instant, by which was asked for first. A real loop makes the same kind of promise
  // (first in, first out) but may order ties differently; nothing in the lesson rests on a tie.
  private pending() {
    return this.tasks.filter((t) => t.done === null).sort((a, b) => a.readyAt - b.readyAt || a.seq - b.seq);
  }

  private run(t: Live, st: Extract<Step, { k: 'cpu' }>) {
    this.slices.push({ from: this.clock, to: this.clock + st.ms, task: t.spec.name, kind: 'run', what: st.what });
    this.clock += st.ms;
    if (st.op === 'read') t.local = this.shared;
    if (st.op === 'write') this.shared = t.local + 1;
  }

  /** One turn. On the loop: wake if need be, take one ready callback, run it until it waits or
   *  ends. Blocking: serve the next task from its first step to its last. Returns the log line. */
  turn(): string {
    if (this.finished) throw new Error('nothing left to run');
    const say: string[] = [];
    const next = this.mode === 'loop' ? this.pending()[0] : this.tasks.filter((t) => t.done === null).sort((a, b) => a.spec.arrive - b.spec.arrive || a.seq - b.seq)[0];
    if (next.readyAt > this.clock) {
      this.slices.push({ from: this.clock, to: next.readyAt, task: null, kind: 'idle', what: 'nothing is ready' });
      say.push(`${this.clock} ms: nothing is ready, so the thread rests until ${next.readyAt} ms.`);
      this.clock = next.readyAt;
    }
    const from = this.clock;
    const did: string[] = [];
    next.started = true;
    for (;;) {
      const st = next.spec.steps[next.pc];
      if (!st) { next.done = this.clock; break; }
      next.pc++;
      if (st.k === 'cpu') { this.run(next, st); did.push(st.what); continue; }
      if (this.mode === 'blocking') {
        // The thread has nothing else it is allowed to do, so the wait is spent asleep.
        if (st.ms > 0) this.slices.push({ from: this.clock, to: this.clock + st.ms, task: next.spec.name, kind: 'sleep', what: st.what });
        this.clock += st.ms;
        did.push(`sleep ${st.ms} ms (${st.what})`);
        continue;
      }
      next.readyAt = this.clock + st.ms;
      next.seq = this.seq++;
      did.push(st.ms > 0 ? `start "${st.what}" and hand back control (answer due at ${next.readyAt} ms)` : `hand back control (${st.what})`);
      break;
    }
    say.push(`${from} to ${this.clock} ms: ${next.spec.name}: ${did.join(', ')}${next.done !== null ? `. ${next.spec.name} is finished` : ''}.`);
    const line = say.join(' ');
    this.log.push(line);
    return line;
  }

  runAll() { let guard = 0; while (!this.finished) { this.turn(); if (++guard > 10000) throw new Error('the run did not end'); } return this; }
}

// ---- The three scenarios of the lab ------------------------------------------------------

const request = (name: string, arrive: number, wait: number): TaskSpec => ({
  name, arrive,
  steps: [{ k: 'cpu', ms: 2, what: 'read the request' }, { k: 'wait', ms: wait, what: 'ask the database' }, { k: 'cpu', ms: 2, what: 'send the reply' }],
});

/** Three requests at once. Each needs 4 ms of the thread and a database answer that takes far longer. */
export const orders = (): TaskSpec[] => [request('A', 0, 60), request('B', 0, 20), request('C', 0, 40)];

export type How = 'one' | 'chunks50' | 'chunks10' | 'worker';
export const REPORT_MS = 200;
/** One request that needs 200 ms of arithmetic, and two quick requests that arrive while it runs. */
export function report(how: How): TaskSpec[] {
  const size = how === 'chunks50' ? 50 : how === 'chunks10' ? 10 : REPORT_MS;
  const steps: Step[] = [];
  if (how === 'worker') steps.push({ k: 'cpu', ms: 1, what: 'hand the sums to a worker thread' }, { k: 'wait', ms: REPORT_MS, what: 'the worker does 200 ms of sums' }, { k: 'cpu', ms: 1, what: 'send the report' });
  else for (let done = 0; done < REPORT_MS; done += size) {
    if (done > 0) steps.push({ k: 'wait', ms: 0, what: 'let others have a turn' });
    steps.push({ k: 'cpu', ms: size, what: `${size} ms of sums` });
  }
  return [{ name: 'report', arrive: 0, steps }, request('quick 1', 5, 20), request('quick 2', 50, 20)];
}

/** Two requests that each add 1 to a shared counter: read it, (perhaps wait), write back one more. */
export function counter(gap: number, pause: boolean): TaskSpec[] {
  const add = (name: string, arrive: number): TaskSpec => ({
    name, arrive,
    steps: [
      { k: 'cpu', ms: 1, what: 'read the counter', op: 'read' },
      ...(pause ? [{ k: 'wait', ms: 10, what: 'write a log line to disk' } as Step] : []),
      { k: 'cpu', ms: 1, what: 'write back one more', op: 'write' },
    ],
  });
  return [add('first', 0), add('second', gap)];
}

/** Every value the shared counter can end on, whatever the timing: at each turn any task that
 *  has not finished may be the one whose callback runs next. This is the lab's ground truth for
 *  "a callback is never interrupted, but an await lets others in". */
export function everyOrder(specs: TaskSpec[]): number[] {
  const out = new Set<number>();
  const walk = (pc: number[], local: number[], shared: number) => {
    const open = specs.map((_, i) => i).filter((i) => pc[i] < specs[i].steps.length);
    if (!open.length) { out.add(shared); return; }
    for (const i of open) {
      const p = [...pc], l = [...local];
      let s = shared;
      // Skip a wait the task is parked on, then run its steps up to the next wait.
      if (specs[i].steps[p[i]].k === 'wait') p[i]++;
      while (p[i] < specs[i].steps.length && specs[i].steps[p[i]].k === 'cpu') {
        const st = specs[i].steps[p[i]++] as Extract<Step, { k: 'cpu' }>;
        if (st.op === 'read') l[i] = s;
        if (st.op === 'write') s = l[i] + 1;
      }
      walk(p, l, s);
    }
  };
  walk(specs.map(() => 0), specs.map(() => 0), 0);
  return [...out].sort((a, b) => a - b);
}

// ---- What the lab runs, and what a finished run is remembered as --------------------------

export type LabConfig = { scenario: 'orders' | 'report' | 'counter'; mode: Mode; how: How; gap: 0 | 20; pause: boolean };
export const build = (c: LabConfig): TaskSpec[] => c.scenario === 'orders' ? orders() : c.scenario === 'report' ? report(c.how) : counter(c.gap, c.pause);
export type Finished = LabConfig & { total: number; worstQuick: number; shared: number };
export function finishedRun(c: LabConfig, sim: LoopSim): Finished {
  if (!sim.finished) throw new Error('the run has not ended');
  const quick = c.scenario === 'report' ? Math.max(sim.latency('quick 1')!, sim.latency('quick 2')!) : 0;
  return { ...c, total: sim.total!, worstQuick: quick, shared: sim.shared };
}
/** The answer the quick requests must get within, in the lab's mission. */
export const QUICK_LIMIT = 30;

// Safety and liveness on programs small enough to check completely, for the lesson
// "Nothing bad, and something good, eventually".
//
// Two processes, A and B, run the same few lines for ever, each trying to get into a critical
// section that only one may be in at a time. One process takes one step at a time; who goes
// next is the learner's choice, or the search's. Nothing runs in parallel.
//
// Three questions are asked of each protocol, and the first two are a different kind of
// question from the third:
//   safety   - can both be in the critical section at once? can everything stop (deadlock)?
//              A "yes" is a finite run ending in the bad state.
//   liveness - does a process that keeps trying always get in in the end? A "no" is a run that
//              goes round a loop for ever, and no finite piece of it is wrong on its own.
// The search answers each by looking at every reachable state, and the tests answer them again
// by a different method (listing runs one by one) and compare.

export type State = { pc: [number, number]; v: number[] };
export type Line = { text: string; /** Where a process is while this is its next line. */ at: 'trying' | 'critical' };
export type Protocol = {
  id: string;
  label: string;
  /** Names of the shared variables, in the order of State.v. */
  vars: string[];
  init: number[];
  lines: Line[];
  /** The state after process `me` runs its next line, or null when that line is a wait whose condition is false. */
  step: (s: State, me: number) => State | null;
};

const other = (me: number) => 1 - me;
const to = (s: State, me: number, pc: number, v: number[] = s.v): State => {
  const next: [number, number] = [s.pc[0], s.pc[1]];
  next[me] = pc;
  return { pc: next, v };
};
const set = (v: number[], i: number, x: number) => v.map((old, j) => (j === i ? x : old));

export const PROTOCOLS: Protocol[] = [
  {
    id: 'none', label: 'No protection', vars: [], init: [],
    lines: [
      { text: 'enter the critical section', at: 'trying' },
      { text: 'leave it', at: 'critical' },
    ],
    step: (s, me) => to(s, me, s.pc[me] === 0 ? 1 : 0),
  },
  {
    id: 'check', label: 'Check the lock, then take it', vars: ['lock'], init: [0],
    lines: [
      { text: 'wait until lock == 0', at: 'trying' },
      { text: 'lock = 1, and enter', at: 'trying' },
      { text: 'leave: lock = 0', at: 'critical' },
    ],
    step: (s, me) => {
      const pc = s.pc[me];
      if (pc === 0) return s.v[0] === 0 ? to(s, me, 1) : null;
      if (pc === 1) return to(s, me, 2, [1]);
      return to(s, me, 0, [0]);
    },
  },
  {
    id: 'flags', label: 'Raise my flag, then wait for yours to drop', vars: ['flag A', 'flag B'], init: [0, 0],
    lines: [
      { text: 'my flag = 1', at: 'trying' },
      { text: 'wait until your flag == 0, then enter', at: 'trying' },
      { text: 'leave: my flag = 0', at: 'critical' },
    ],
    step: (s, me) => {
      const pc = s.pc[me];
      if (pc === 0) return to(s, me, 1, set(s.v, me, 1));
      if (pc === 1) return s.v[other(me)] === 0 ? to(s, me, 2) : null;
      return to(s, me, 0, set(s.v, me, 0));
    },
  },
  {
    id: 'polite', label: 'Raise my flag, and back off if yours is up', vars: ['flag A', 'flag B'], init: [0, 0],
    lines: [
      { text: 'my flag = 1', at: 'trying' },
      { text: 'if your flag == 0: enter. Otherwise go to line 4', at: 'trying' },
      { text: 'leave: my flag = 0', at: 'critical' },
      { text: 'my flag = 0, and start again', at: 'trying' },
    ],
    step: (s, me) => {
      const pc = s.pc[me];
      if (pc === 0) return to(s, me, 1, set(s.v, me, 1));
      if (pc === 1) return to(s, me, s.v[other(me)] === 0 ? 2 : 3);
      return to(s, me, 0, set(s.v, me, 0));
    },
  },
  {
    // As printed in Peterson's 1981 paper: "Q1 := true; TURN := 1; wait until not Q2 or TURN = 2".
    // TURN holds the name of whoever set it last, and that one is the one who waits. Many
    // textbooks store the opposite (the one allowed to go), which is the same algorithm.
    // In the paper the wait's condition "is not evaluated atomically". Here it is one step.
    id: 'peterson', label: "Peterson's algorithm", vars: ['flag A', 'flag B', 'turn (0 is A, 1 is B)'], init: [0, 0, 0],
    lines: [
      { text: 'my flag = 1', at: 'trying' },
      { text: 'turn = me', at: 'trying' },
      { text: 'wait until your flag == 0 or turn == you, then enter', at: 'trying' },
      { text: 'leave: my flag = 0', at: 'critical' },
    ],
    step: (s, me) => {
      const pc = s.pc[me];
      if (pc === 0) return to(s, me, 1, set(s.v, me, 1));
      if (pc === 1) return to(s, me, 2, set(s.v, 2, me));
      if (pc === 2) return s.v[other(me)] === 0 || s.v[2] === other(me) ? to(s, me, 3) : null;
      return to(s, me, 0, set(s.v, me, 0));
    },
  },
];
export const protocolById = (id: string): Protocol => {
  const p = PROTOCOLS.find((x) => x.id === id);
  if (!p) throw new Error(`no protocol ${id}`);
  return p;
};

export const NAMES = ['A', 'B'];
export const start = (p: Protocol): State => ({ pc: [0, 0], v: [...p.init] });
export const keyOf = (s: State) => `${s.pc[0]},${s.pc[1]}|${s.v.join(',')}`;
export const critical = (p: Protocol, s: State, me: number) => p.lines[s.pc[me]].at === 'critical';
export const bothIn = (p: Protocol, s: State) => critical(p, s, 0) && critical(p, s, 1);
export const stuck = (p: Protocol, s: State) => p.step(s, 0) === null && p.step(s, 1) === null;

/** Every state some run can reach, with the steps between them. */
export type Graph = { states: State[]; index: Map<string, number>; /** edges[i]: the steps possible in state i. */ edges: { by: number; to: number }[][]; /** The step that first reached each state, for reading a shortest run back. */ from: number[]; via: number[] };

export function explore(p: Protocol): Graph {
  const s0 = start(p);
  const g: Graph = { states: [s0], index: new Map([[keyOf(s0), 0]]), edges: [[]], from: [-1], via: [-1] };
  for (let i = 0; i < g.states.length; i++) {
    for (const by of [0, 1]) {
      const next = p.step(g.states[i], by);
      if (!next) continue;
      const k = keyOf(next);
      let j = g.index.get(k);
      if (j === undefined) {
        j = g.states.length;
        g.states.push(next);
        g.index.set(k, j);
        g.edges.push([]);
        g.from.push(i);
        g.via.push(by);
      }
      g.edges[i].push({ by, to: j });
    }
  }
  return g;
}

/** The steps (0 for A, 1 for B) of a shortest run from the start to state i. */
export function runTo(g: Graph, i: number): number[] {
  const run: number[] = [];
  for (let k = i; g.from[k] !== -1; k = g.from[k]) run.unshift(g.via[k]);
  return run;
}

export type Loop = { /** Steps from the start to the loop. */ lead: number[]; /** Steps that go once round it. */ cycle: number[]; /** Why the loop is fair to each process: it steps in the loop, or the loop passes a state where it cannot step. */ fair: string[] };
export type Report = {
  protocol: string;
  states: number;
  /** A shortest run to a state with both in the critical section, or null: no reachable state has that. */
  mutex: number[] | null;
  /** A shortest run to a state where neither can step, or null. */
  deadlock: number[] | null;
  /** For each process: a fair run in which it never gets in. `stops` when that run ends in the deadlock. Null when there is none. */
  starve: ({ who: number; loop: Loop | null; stops: number[] | null } | null)[];
};

/** Shortest path inside a set of states, as steps. */
function pathWithin(g: Graph, inside: Set<number>, a: number, b: number): { by: number; to: number }[] | null {
  if (a === b) return [];
  const prev = new Map<number, { at: number; e: { by: number; to: number } }>();
  const queue = [a];
  const seen = new Set([a]);
  while (queue.length) {
    const x = queue.shift()!;
    for (const e of g.edges[x]) {
      if (!inside.has(e.to) || seen.has(e.to)) continue;
      seen.add(e.to);
      prev.set(e.to, { at: x, e });
      if (e.to === b) {
        const path: { by: number; to: number }[] = [];
        for (let k = b; k !== a; k = prev.get(k)!.at) path.unshift(prev.get(k)!.e);
        return path;
      }
      queue.push(e.to);
    }
  }
  return null;
}

/** Strongly connected components of the states in `allowed`, by Tarjan's algorithm. */
function components(g: Graph, allowed: Set<number>): number[][] {
  const index = new Map<number, number>(), low = new Map<number, number>();
  const stack: number[] = [], on = new Set<number>(), out: number[][] = [];
  let n = 0;
  const visit = (v: number) => {
    index.set(v, n); low.set(v, n); n++;
    stack.push(v); on.add(v);
    for (const e of g.edges[v]) {
      if (!allowed.has(e.to)) continue;
      if (!index.has(e.to)) { visit(e.to); low.set(v, Math.min(low.get(v)!, low.get(e.to)!)); }
      else if (on.has(e.to)) low.set(v, Math.min(low.get(v)!, index.get(e.to)!));
    }
    if (low.get(v) === index.get(v)) {
      const c: number[] = [];
      for (;;) { const w = stack.pop()!; on.delete(w); c.push(w); if (w === v) break; }
      out.push(c);
    }
  };
  for (const v of allowed) if (!index.has(v)) visit(v);
  return out;
}

/**
 * A run on which process `who` never enters, and which is fair: no process that is able to
 * step is passed over for ever. (Without that condition every protocol fails: schedule only B,
 * and A never moves. That says nothing about the protocol.)
 *
 * Such a run must end up going round inside a set of states that are all reachable from each
 * other, none of them with `who` in the critical section. It is fair if each process either
 * takes a step somewhere in that set, or is unable to step in some state of it.
 */
function starvation(p: Protocol, g: Graph, who: number): Loop | null {
  const allowed = new Set<number>();
  g.states.forEach((s, i) => { if (!critical(p, s, who)) allowed.add(i); });
  for (const c of components(g, allowed)) {
    const inside = new Set(c);
    const inner = c.flatMap((i) => g.edges[i].filter((e) => inside.has(e.to)).map((e) => ({ at: i, e })));
    if (!inner.length) continue;
    // What the loop has to pass through, per process, to be fair to it.
    const stops: { at: number; e?: { by: number; to: number } }[] = [];
    const fair: string[] = [];
    let ok = true;
    for (const q of [0, 1]) {
      const stepBy = inner.find((x) => x.e.by === q);
      const blockedAt = c.find((i) => p.step(g.states[i], q) === null);
      if (stepBy) { stops.push(stepBy); fair.push(`${NAMES[q]} takes steps in the loop`); }
      else if (blockedAt !== undefined) { stops.push({ at: blockedAt }); fair.push(`${NAMES[q]} is waiting, and its wait is not over, at a point in the loop`); }
      else ok = false;
    }
    if (!ok) continue;
    // Join the stops into one closed walk.
    const cycle: number[] = [];
    let at = stops[0].at;
    const first = at;
    for (const stop of stops) {
      for (const e of pathWithin(g, inside, at, stop.at)!) { cycle.push(e.by); at = e.to; }
      if (stop.e) { cycle.push(stop.e.by); at = stop.e.to; }
    }
    for (const e of pathWithin(g, inside, at, first)!) cycle.push(e.by);
    if (!cycle.length) { const e = inner[0]; cycle.push(e.e.by); for (const x of pathWithin(g, inside, e.e.to, e.at)!) cycle.push(x.by); return { lead: runTo(g, e.at), cycle, fair }; }
    return { lead: runTo(g, first), cycle, fair };
  }
  return null;
}

export function check(p: Protocol): Report {
  const g = explore(p);
  const firstWhere = (f: (s: State) => boolean) => { const i = g.states.findIndex(f); return i < 0 ? null : runTo(g, i); };
  // explore() numbers states in breadth-first order, so the first match is one reached by a shortest run.
  const mutex = firstWhere((s) => bothIn(p, s));
  const deadlock = firstWhere((s) => stuck(p, s));
  const starve = [0, 1].map((who) => {
    const loop = starvation(p, g, who);
    const i = g.states.findIndex((s) => stuck(p, s) && !critical(p, s, who));
    const stops = i < 0 ? null : runTo(g, i);
    return loop || stops ? { who, loop, stops } : null;
  });
  return { protocol: p.id, states: g.states.length, mutex, deadlock, starve };
}

export const showRun = (run: number[]) => (run.length ? run.map((x) => NAMES[x]).join(' ') : '(no steps)');

// ---- the lab

export type Moved = { by: number; state: State; line: number };

export class PropsLab {
  protocol: Protocol = protocolById('check');
  state: State = start(this.protocol);
  /** States passed through, the start first, and the step that led to each later one. */
  path: State[] = [this.state];
  steps: number[] = [];
  reports = new Map<string, Report>();
  seen = {
    brokeMutex: new Set<string>(),
    deadlocked: new Set<string>(),
    looped: new Set<string>(),
    /** Per protocol: which processes the learner has stepped into the critical section. */
    entered: new Map<string, Set<number>>(),
  };
  /** The loop the last step closed, if it closed one: back to the state after step `back`, and what was wrong with it as a failure, if anything. */
  lastLoop: { back: number; fair: boolean; someoneIn: boolean } | null = null;

  choose(id: string) {
    this.protocol = protocolById(id);
    this.restart();
  }
  restart() {
    this.state = start(this.protocol);
    this.path = [this.state];
    this.steps = [];
    this.lastLoop = null;
  }

  canStep(me: number): boolean { return this.protocol.step(this.state, me) !== null; }

  /** One step by A (0) or B (1). Returns null, and changes nothing, when that process is waiting. */
  step(me: number): Moved | null {
    const p = this.protocol;
    const line = this.state.pc[me];
    const next = p.step(this.state, me);
    if (!next) return null;
    this.state = next;
    this.path.push(next);
    this.steps.push(me);
    if (critical(p, next, me)) this.seen.entered.set(p.id, new Set([...(this.seen.entered.get(p.id) ?? []), me]));
    if (bothIn(p, next)) this.seen.brokeMutex.add(p.id);
    if (stuck(p, next)) this.seen.deadlocked.add(p.id);
    // Has this state been passed before? The most recent time is the tightest loop.
    this.lastLoop = null;
    const k = keyOf(next);
    for (let i = this.path.length - 2; i >= 0; i--) {
      if (keyOf(this.path[i]) !== k) continue;
      const between = this.path.slice(i, this.path.length);
      const stepped = new Set(this.steps.slice(i));
      const fair = [0, 1].every((q) => stepped.has(q) || between.some((s) => p.step(s, q) === null));
      const someoneIn = between.some((s) => critical(p, s, 0) || critical(p, s, 1));
      this.lastLoop = { back: i, fair, someoneIn };
      if (fair && !someoneIn) this.seen.looped.add(p.id);
      break;
    }
    return { by: me, state: next, line };
  }

  search(): Report {
    const r = check(this.protocol);
    this.reports.set(this.protocol.id, r);
    return r;
  }
}

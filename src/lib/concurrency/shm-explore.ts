// Visits every state a program can reach, under every choice a scheduler could make. This
// is the ground truth for the shared-memory lessons: "can end at 1 or 2 and nothing else",
// "with the lock, always 2", "this lock order can deadlock, that one cannot" are all read
// off the result of this search, in the lab and in the tests.
//
// It is a search of a finite state graph, not a proof about real machines. It is exact for
// the program as written in the lab's language, within `limit` states, and says so when it
// stops early (`complete` false) instead of reporting a partial answer as the whole one.

import type { Program } from './shm-lang.ts';
import { actions, apply, initial, key, observed, observedText, status, stuckText, type Action, type State } from './shm-vm.ts';

export type Outcome = {
  kind: 'finished' | 'deadlock' | 'crashed';
  /** Shared variables, queues and watched locals at the end. */
  values: { name: string; value: string }[];
  text: string;
  /** Deadlock: who is stuck on what. Crash: what went wrong. */
  detail: string;
  /** A shortest schedule that ends here. */
  witness: Action[];
  /** How many different schedules end here, or null when a loop makes that number endless. */
  schedules: bigint | null;
};
export type Report = {
  complete: boolean;
  states: number;
  /** True when some schedule can go round a loop of states: a spinning lock, a retry. */
  loops: boolean;
  /** Every schedule that runs to an end, or null when `loops`. */
  schedules: bigint | null;
  outcomes: Outcome[];
};
export type ExploreOptions = { limit?: number; init?: Record<string, number>; wake?: 'first' | 'any' };

export function explore(p: Program, opts: ExploreOptions = {}): Report {
  const limit = opts.limit ?? 150_000, wake = opts.wake ?? 'any';
  const start = initial(p, opts.init);
  const ids = new Map<string, number>([[key(start), 0]]);
  const states: State[] = [start];
  const parent: { from: number; by: Action }[] = [{ from: -1, by: { t: 0, kind: 'step' } }];
  const succ: number[][] = [];
  let complete = true;

  // Breadth first, so the first route found to any state is a shortest one.
  for (let at = 0; at < states.length; at++) {
    const s = states[at];
    const out: number[] = [];
    for (const a of actions(p, s, wake)) {
      const n = apply(p, s, a).state;
      const k = key(n);
      let id = ids.get(k);
      if (id === undefined) {
        if (states.length >= limit) { complete = false; continue; }
        id = states.length;
        ids.set(k, id);
        states.push(n);
        parent.push({ from: at, by: a });
      }
      out.push(id);
    }
    succ.push(out);
  }

  // Count schedules: the number of different paths from the start to each end. Only
  // meaningful when no path can loop, so look for a loop first (three-colour depth first,
  // with its own stack because a recursive one would overflow on a long program).
  const colour = new Uint8Array(states.length);
  const order: number[] = [];
  let loops = false;
  const stack: [number, number][] = [[0, 0]];
  colour[0] = 1;
  while (stack.length) {
    const top = stack[stack.length - 1];
    const [node, i] = top;
    if (i < succ[node].length) {
      top[1]++;
      const n = succ[node][i];
      if (colour[n] === 1) loops = true;
      else if (colour[n] === 0) { colour[n] = 1; stack.push([n, 0]); }
    } else { colour[node] = 2; order.push(node); stack.pop(); }
  }
  let paths: bigint[] | null = null;
  if (!loops && complete) {
    paths = states.map(() => 0n);
    paths[0] = 1n;
    // Reverse finishing order is a topological order: every state after all the states that lead to it.
    for (let i = order.length - 1; i >= 0; i--) for (const n of succ[order[i]]) paths[n] += paths[order[i]];
  }

  const found = new Map<string, Outcome>();
  let total = 0n;
  states.forEach((s, id) => {
    const st = status(p, s);
    if (st === 'running') return;
    const text = observedText(p, s);
    const detail = st === 'deadlock' ? stuckText(p, s) : st === 'crashed' ? s.crash!.message : '';
    const k = `${st}|${text}|${detail}`;
    const n = paths ? paths[id] : null;
    if (n !== null) total += n;
    const have = found.get(k);
    if (have) { if (have.schedules !== null && n !== null) have.schedules += n; return; }
    const witness: Action[] = [];
    for (let at = id; parent[at].from >= 0; at = parent[at].from) witness.unshift(parent[at].by);
    found.set(k, { kind: st, values: observed(p, s), text, detail, witness, schedules: n });
  });
  const rank = { finished: 0, crashed: 1, deadlock: 2 };
  const outcomes = [...found.values()].sort((a, b) => rank[a.kind] - rank[b.kind] || (a.text < b.text ? -1 : a.text > b.text ? 1 : 0) || (a.detail < b.detail ? -1 : 1));
  return { complete, states: states.length, loops, schedules: paths ? total : null, outcomes };
}

/** Replays a schedule from the start. Throws if a step is not possible, so a stale witness can't pass quietly. */
export function replay(p: Program, trace: Action[], init?: Record<string, number>): State {
  let s = initial(p, init);
  for (const a of trace) s = apply(p, s, a).state;
  return s;
}

/**
 * The same count by brute force: walk every schedule one at a time, with no memory of states
 * seen. Far slower, and only for tests, where it checks `explore` against a second method.
 */
export function enumerate(p: Program, maxSchedules = 2_000_000, init?: Record<string, number>): Map<string, number> {
  const tally = new Map<string, number>();
  let seen = 0;
  const walk = (s: State, depth: number) => {
    if (depth > 400) throw new Error('a schedule ran past 400 steps: this program loops, and brute force cannot count it');
    const acts = actions(p, s, 'any');
    if (!acts.length) {
      if (++seen > maxSchedules) throw new Error('too many schedules to walk one by one');
      const k = `${status(p, s)}|${observedText(p, s)}`;
      tally.set(k, (tally.get(k) ?? 0) + 1);
      return;
    }
    for (const a of acts) walk(apply(p, s, a).state, depth + 1);
  };
  walk(initial(p, init), 0);
  return tally;
}

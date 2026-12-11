// The event loop lab against ground truth. The lab's simulator jumps its clock from event to
// event. The reference here shares no code with it and advances one millisecond at a time,
// keeping an explicit first-in-first-out queue, which is the model the lesson describes in
// words. Every scenario the lab offers and several hundred seeded random ones must agree on
// when each task finishes and on what the shared counter ends as. The claim about awaits
// ("no wait between read and write: always 2; a wait between them: 1 or 2") is checked by
// trying every order of turns, not by one run.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LoopSim, QUICK_LIMIT, REPORT_MS, build, counter, everyOrder, finishedRun, orders, report, type How, type LabConfig, type Mode, type Step, type TaskSpec } from '../src/lib/concurrency/evloop.ts';

/** Millisecond-by-millisecond reference. Returns each task's finish time and the counter. */
function reference(specs: TaskSpec[], mode: Mode) {
  const n = specs.length;
  const pc = specs.map(() => 0), local = specs.map(() => 0), done: (number | null)[] = specs.map(() => null);
  let shared = 0, now = 0;
  if (mode === 'blocking') {
    // One task at a time in arrival order; a wait is slept through.
    const order = specs.map((_, i) => i).sort((a, b) => specs[a].arrive - specs[b].arrive || a - b);
    for (const i of order) {
      while (now < specs[i].arrive) now++;
      for (const st of specs[i].steps) {
        for (let k = 0; k < st.ms; k++) now++;
        if (st.k === 'cpu' && st.op === 'read') local[i] = shared;
        if (st.k === 'cpu' && st.op === 'write') shared = local[i] + 1;
      }
      done[i] = now;
    }
    return { done, shared };
  }
  // The loop: `queue` holds tasks whose next callback is ready, oldest first. `wake[i]` is the
  // millisecond at which task i's arrival or answer happens; `asked[i]` orders ties.
  const wake: (number | null)[] = specs.map((s) => s.arrive);
  const asked = specs.map((_, i) => i);
  let nextAsk = n;
  const queue: number[] = [];
  let running: { i: number; left: number } | null = null;
  const enqueueDue = () => {
    const due = specs.map((_, i) => i).filter((i) => wake[i] !== null && wake[i]! <= now).sort((a, b) => wake[a]! - wake[b]! || asked[a] - asked[b]);
    for (const i of due) { queue.push(i); wake[i] = null; }
  };
  // Runs task i from its current step until it has to burn time, waits, or ends.
  const advance = (i: number): void => {
    for (;;) {
      const st: Step | undefined = specs[i].steps[pc[i]];
      if (!st) { done[i] = now; running = null; return; }
      if (st.k === 'cpu') { running = { i, left: st.ms }; return; }
      pc[i]++;
      wake[i] = now + st.ms; asked[i] = nextAsk++;
      running = null;
      return;
    }
  };
  for (let guard = 0; done.some((d) => d === null); guard++) {
    assert.ok(guard < 100000, 'the reference did not finish');
    enqueueDue();
    if (!running && queue.length) advance(queue.shift()!);
    // Idle for a millisecond only if nothing at all is due: a zero-length wait that has only
    // now been registered is due at this same millisecond and must not be made to wait for it.
    if (!running) { if (done.some((d) => d === null) && !queue.length && !wake.some((w) => w !== null && w <= now)) now++; continue; }
    // One millisecond of the current step.
    // `running` is assigned inside `advance`, which the type checker cannot follow.
    const cur = running as { i: number; left: number };
    now++; cur.left--;
    if (cur.left === 0) {
      const i = cur.i, st = specs[i].steps[pc[i]] as Extract<Step, { k: 'cpu' }>;
      if (st.op === 'read') local[i] = shared;
      if (st.op === 'write') shared = local[i] + 1;
      pc[i]++;
      // Things that became due while this callback ran join the queue before it carries on,
      // but it keeps the thread: a callback is never interrupted.
      enqueueDue();
      advance(i);
    }
  }
  return { done, shared };
}

const agree = (specs: TaskSpec[], mode: Mode, label: string) => {
  const sim = new LoopSim(specs, mode).runAll();
  const ref = reference(specs, mode);
  assert.deepEqual(specs.map((s) => sim.doneAt(s.name)), ref.done, `${label}: finish times`);
  assert.equal(sim.shared, ref.shared, `${label}: counter`);
  // The strip accounts for every millisecond up to the end, with no gaps or overlaps.
  let at = 0;
  for (const s of sim.slices) { assert.equal(s.from, at, `${label}: slice starts where the last ended`); assert.ok(s.to >= s.from); at = s.to; }
  assert.equal(at, sim.clock);
  assert.equal(sim.spent('run') + sim.spent('sleep') + sim.spent('idle'), sim.clock);
  assert.equal(sim.spent('run'), specs.reduce((n, s) => n + s.steps.reduce((m, st) => m + (st.k === 'cpu' ? st.ms : 0), 0), 0), `${label}: the work done is the work asked for`);
  return sim;
};

const HOWS: How[] = ['one', 'chunks50', 'chunks10', 'worker'];
const ALL: LabConfig[] = [
  ...(['blocking', 'loop'] as Mode[]).flatMap((mode) => [
    { scenario: 'orders' as const, mode, how: 'one' as How, gap: 0 as const, pause: true },
    ...HOWS.map((how) => ({ scenario: 'report' as const, mode, how, gap: 0 as const, pause: true })),
    ...([0, 20] as const).flatMap((gap) => [true, false].map((pause) => ({ scenario: 'counter' as const, mode, how: 'one' as How, gap, pause }))),
  ]),
];

test('every setting the lab offers agrees with the millisecond-by-millisecond reference', () => {
  assert.equal(ALL.length, 18);
  for (const c of ALL) agree(build(c), c.mode, JSON.stringify(c));
});

test('400 seeded random task sets agree with the reference, in both modes', () => {
  let seed = 20261211;
  const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
  for (let run = 0; run < 400; run++) {
    const specs: TaskSpec[] = Array.from({ length: 1 + rnd(4) }, (_, i) => {
      const steps: Step[] = [];
      const parts = 1 + rnd(5);
      for (let p = 0; p < parts; p++) {
        if (rnd(3) === 0 && p > 0) steps.push({ k: 'wait', ms: rnd(12), what: 'w' });
        else steps.push({ k: 'cpu', ms: 1 + rnd(6), what: 'c', op: ([undefined, 'read', 'write'] as const)[rnd(3)] });
      }
      return { name: `t${i}`, arrive: rnd(15), steps };
    });
    agree(specs, 'loop', `random ${run} loop`);
    agree(specs, 'blocking', `random ${run} blocking`);
  }
});

test('three requests: 132 ms one at a time, 64 ms on the loop, the same 12 ms of work', () => {
  const b = new LoopSim(orders(), 'blocking').runAll();
  assert.equal(b.total, 132);
  assert.deepEqual(['A', 'B', 'C'].map((n) => b.doneAt(n)), [64, 88, 132]);
  assert.deepEqual([b.spent('run'), b.spent('sleep'), b.spent('idle')], [12, 120, 0]);
  const l = new LoopSim(orders(), 'loop').runAll();
  assert.equal(l.total, 64);
  assert.deepEqual(['A', 'B', 'C'].map((n) => l.doneAt(n)), [64, 26, 48]);
  assert.deepEqual([l.spent('run'), l.spent('sleep'), l.spent('idle')], [12, 0, 52]);
  // All three queries were started within the first 6 ms, as the lesson says.
  assert.deepEqual(l.slices.slice(0, 3).map((s) => [s.from, s.to, s.task]), [[0, 2, 'A'], [2, 4, 'B'], [4, 6, 'C']]);
  // By hand: the loop's total is the longest wait plus the work before and after it.
  assert.equal(2 + 60 + 2, 64);
  assert.equal(3 * 4 + 60 + 20 + 40, 132);
});

test('the report: one piece starves the quick requests, small pieces or a worker do not', () => {
  const worst = (how: How) => finishedRun({ scenario: 'report', mode: 'loop', how, gap: 0, pause: true }, new LoopSim(report(how), 'loop').runAll()).worstQuick;
  assert.deepEqual(HOWS.map(worst), [219, 101, 29, 24]);
  assert.ok(worst('chunks10') <= QUICK_LIMIT && worst('worker') <= QUICK_LIMIT);
  assert.ok(worst('one') > QUICK_LIMIT && worst('chunks50') > QUICK_LIMIT);
  // Cutting the report up removes none of its work.
  for (const how of ['one', 'chunks50', 'chunks10'] as How[]) {
    const cpu = report(how)[0].steps.reduce((n, st) => n + (st.k === 'cpu' ? st.ms : 0), 0);
    assert.equal(cpu, REPORT_MS, how);
  }
  // In one piece nothing else runs for the first 200 ms.
  const one = new LoopSim(report('one'), 'loop').runAll();
  assert.deepEqual([one.slices[0].from, one.slices[0].to, one.slices[0].task], [0, 200, 'report']);
});

test('the counter: a wait between read and write loses an update, and spacing the requests only hides it', () => {
  const end = (gap: number, pause: boolean) => new LoopSim(counter(gap, pause), 'loop').runAll().shared;
  assert.equal(end(0, true), 1);
  assert.equal(end(0, false), 2);
  assert.equal(end(20, true), 2, 'arriving 20 ms apart happens to work');
  assert.equal(end(20, false), 2);
  // Every order of turns, whatever the timing.
  assert.deepEqual(everyOrder(counter(0, true)), [1, 2]);
  assert.deepEqual(everyOrder(counter(0, false)), [2]);
  // And every timing on a grid: any arrival gap from 0 to 15 ms, with the real 10 ms wait.
  const withWait = new Set<number>(), without = new Set<number>();
  for (let gap = 0; gap <= 15; gap++) { withWait.add(end(gap, true)); without.add(end(gap, false)); }
  assert.deepEqual([...withWait].sort(), [1, 2]);
  assert.deepEqual([...without], [2]);
  // The boundary is where it should be: the first request writes at 11 to 12 ms.
  assert.equal(end(11, true), 1);
  assert.equal(end(12, true), 2);
});

test('everyOrder is itself checked: three unprotected increments can end on 1, 2 or 3', () => {
  const add = (name: string): TaskSpec => ({ name, arrive: 0, steps: [{ k: 'cpu', ms: 1, what: 'r', op: 'read' }, { k: 'wait', ms: 1, what: 'w' }, { k: 'cpu', ms: 1, what: 'w', op: 'write' }] });
  assert.deepEqual(everyOrder([add('a'), add('b'), add('c')]), [1, 2, 3]);
  const safe = (name: string): TaskSpec => ({ name, arrive: 0, steps: [{ k: 'cpu', ms: 1, what: 'r', op: 'read' }, { k: 'cpu', ms: 1, what: 'w', op: 'write' }, { k: 'wait', ms: 1, what: 'w' }] });
  assert.deepEqual(everyOrder([safe('a'), safe('b'), safe('c')]), [3]);
});

test('a callback is never interrupted: no slice of one task begins inside a run of another', () => {
  for (const c of ALL.filter((x) => x.mode === 'loop')) {
    const sim = new LoopSim(build(c), 'loop');
    while (!sim.finished) {
      const before = sim.slices.length;
      sim.turn();
      const ran = sim.slices.slice(before).filter((s) => s.kind === 'run');
      assert.equal(new Set(ran.map((s) => s.task)).size, 1, 'one turn runs one task');
    }
  }
});

test('the simulator refuses what it cannot model, loudly', () => {
  assert.throws(() => new LoopSim([{ name: 'x', arrive: -1, steps: [] }], 'loop'), /arrives at -1/);
  assert.throws(() => new LoopSim([{ name: 'x', arrive: 0, steps: [{ k: 'cpu', ms: 0, what: 'nothing' }] }], 'loop'), /step of 0 ms/);
  assert.throws(() => new LoopSim(orders(), 'loop').runAll().turn(), /nothing left to run/);
  assert.throws(() => finishedRun({ scenario: 'orders', mode: 'loop', how: 'one', gap: 0, pause: true }, new LoopSim(orders(), 'loop')), /has not ended/);
});

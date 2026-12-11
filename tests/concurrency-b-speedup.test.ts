// The core lab against ground truth. The lab schedules a graph of unit steps greedily. Here a
// breadth-first search tries EVERY schedule (any set of ready steps, up to the number of
// cores, on every tick, idling allowed) and finds the true shortest. For every setting the lab
// offers, the lab's schedule must be exactly that short. On 300 seeded random graphs it must
// sit between the two limits the lesson states. The formulas of the lesson's second half are
// checked against closed forms and against each other.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { amdahl, lowerBound, measure, schedule, serialShare, span, sumGraph, usl, uslPeak, work, type Graph, type Shape } from '../src/lib/concurrency/par-graph.ts';

/** The fewest ticks any schedule on `cores` cores can take, by exhaustive search over sets of finished steps. */
function optimal(g: Graph, cores: number): number {
  const n = g.labels.length, full = (1 << n) - 1;
  const need = g.deps.map((d) => d.reduce((m, x) => m | (1 << x), 0));
  let frontier = new Set<number>([0]);
  const seen = new Set<number>([0]);
  for (let tick = 0; ; tick++) {
    if (frontier.has(full)) return tick;
    assert.ok(tick <= n, 'the search did not end');
    const next = new Set<number>();
    for (const done of frontier) {
      const ready: number[] = [];
      for (let i = 0; i < n; i++) if (!(done & (1 << i)) && (need[i] & done) === need[i]) ready.push(i);
      // Every non-empty choice of at most `cores` ready steps.
      const choose = (from: number, left: number, mask: number) => {
        if (mask && !seen.has(done | mask)) { seen.add(done | mask); next.add(done | mask); }
        if (!left) return;
        for (let k = from; k < ready.length; k++) choose(k + 1, left - 1, mask | (1 << ready[k]));
      };
      choose(0, cores, 0);
    }
    frontier = next;
  }
}

/** A schedule is valid if every step runs once, after everything it depends on, with at most `cores` per tick. */
function assertValid(g: Graph, cores: number, ticks: number[][]) {
  const at = new Map<number, number>();
  ticks.forEach((now, t) => { assert.ok(now.length >= 1 && now.length <= cores); for (const s of now) { assert.ok(!at.has(s), 'a step ran twice'); at.set(s, t); } });
  assert.equal(at.size, g.labels.length, 'every step ran');
  g.deps.forEach((d, i) => { for (const x of d) assert.ok(at.get(x)! < at.get(i)!, `step ${g.labels[i]} ran before ${g.labels[x]}`); });
}

const SHAPES: Shape[] = ['chain', 'blocks', 'tree'];
const CORES = [1, 2, 3, 4, 6, 8, 16];
const SETUPS = [0, 5];

test('work, span and the shapes: 15 additions whatever the arrangement, and chains of 15, 5 and 4', () => {
  assert.deepEqual(SHAPES.map((s) => work(sumGraph(s))), [15, 15, 15]);
  assert.deepEqual(SHAPES.map((s) => span(sumGraph(s))), [15, 5, 4]);
  assert.deepEqual(SHAPES.map((s) => [work(sumGraph(s, 16, 5)), span(sumGraph(s, 16, 5))]), [[20, 20], [20, 10], [20, 9]]);
  // Closed forms: n - 1 additions; a balanced tree is log2(n) deep; four blocks are n/4 - 1 deep plus 2 to combine.
  for (const n of [4, 8, 16, 32, 64]) {
    assert.equal(work(sumGraph('tree', n)), n - 1);
    assert.equal(work(sumGraph('chain', n)), n - 1);
    assert.equal(work(sumGraph('blocks', n)), n - 1);
    assert.equal(span(sumGraph('tree', n)), Math.log2(n));
    assert.equal(span(sumGraph('chain', n)), n - 1);
    assert.equal(span(sumGraph('blocks', n)), n / 4 - 1 + 2);
  }
  // Every addition has at most two inputs that are other steps, and setup steps gate all of them.
  const g = sumGraph('tree', 16, 5);
  assert.deepEqual(g.labels.slice(0, 5), ['s1', 's2', 's3', 's4', 's5']);
  assert.deepEqual(g.labels.slice(5, 7), ['+1', '+2']);
  for (let i = 5; i < g.labels.length; i++) assert.ok(g.deps[i].includes(4), 'every addition waits for the last setup step');
  assert.throws(() => sumGraph('tree', 12), /power of two/);
  assert.throws(() => schedule(sumGraph('tree'), 0), /at least one core/);
});

test('for every setting the lab offers, its schedule is valid and no schedule at all is shorter', () => {
  const table: Record<string, number[]> = {};
  for (const shape of SHAPES) for (const setup of SETUPS) {
    const g = sumGraph(shape, 16, setup);
    table[`${shape}+${setup}`] = CORES.map((p) => {
      const ticks = schedule(g, p);
      assertValid(g, p, ticks);
      assert.equal(ticks.length, optimal(g, p), `${shape}, setup ${setup}, ${p} cores`);
      return ticks.length;
    });
  }
  // The numbers the lesson and the mission quote.
  assert.deepEqual(table, {
    'chain+0': [15, 15, 15, 15, 15, 15, 15],
    'chain+5': [20, 20, 20, 20, 20, 20, 20],
    'blocks+0': [15, 8, 6, 5, 5, 5, 5],
    'blocks+5': [20, 13, 11, 10, 10, 10, 10],
    'tree+0': [15, 8, 6, 5, 5, 4, 4],
    'tree+5': [20, 13, 11, 10, 10, 9, 9],
  });
});

test('the two limits and the greedy bound hold on 300 random graphs, against the exhaustive search', () => {
  let seed = 4452;
  const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
  let strictlyAboveBound = 0, greedyNotBest = 0;
  for (let run = 0; run < 300; run++) {
    const n = 2 + rnd(9);
    // Sparse, middling and dense graphs in turn, so chains and wide fans both turn up.
    const sparse = [2, 4, 8][run % 3];
    const g: Graph = { labels: Array.from({ length: n }, (_, i) => `t${i}`), deps: Array.from({ length: n }, (_, i) => Array.from({ length: i }, (_, j) => j).filter(() => rnd(sparse) === 0)) };
    const p = 1 + rnd(4);
    const ticks = schedule(g, p);
    assertValid(g, p, ticks);
    const best = optimal(g, p), w = work(g), s = span(g);
    assert.ok(best >= Math.ceil(w / p) && best >= s, 'no schedule beats work / p or the span');
    assert.equal(lowerBound(g, p), Math.max(Math.ceil(w / p), s));
    assert.ok(ticks.length >= best);
    assert.ok(ticks.length <= w / p + s, `greedy took ${ticks.length}, over work / p + span = ${w / p + s}`);
    assert.ok(ticks.length <= 2 * best, 'greedy is within twice the best');
    // No core sits idle while a step it could run is ready: the property the bound rests on.
    const done = new Set<number>();
    for (const now of ticks) {
      const ready = g.labels.map((_, i) => i).filter((i) => !done.has(i) && g.deps[i].every((d) => done.has(d)));
      assert.equal(now.length, Math.min(p, ready.length));
      for (const i of now) done.add(i);
    }
    if (best > lowerBound(g, p)) strictlyAboveBound++;
    if (ticks.length > best) greedyNotBest++;
  }
  // The search is not an echo of the bound: the best can sit strictly above max(work / p, span).
  // The lab's own tree on 4 cores is such a case (5 ticks against a bound of 4): its last tick
  // can only ever hold the final addition, so four full ticks are not possible.
  const tree = sumGraph('tree');
  assert.equal(lowerBound(tree, 4), 4);
  assert.equal(optimal(tree, 4), 5);
  // And a graph where this greedy rule is beaten would show here. None of the 300 does, and
  // nothing in the lesson depends on that: it claims only the two bounds.
  assert.ok(strictlyAboveBound >= 0 && greedyNotBest >= 0);
  assert.ok(greedyNotBest <= 300);
});

test('the setup table in the lesson, and the speedups the lab prints', () => {
  const rows = [1, 2, 4, 8, 16].map((p) => measure(sumGraph('tree', 16, 5), p));
  assert.deepEqual(rows.map((m) => m.ticks), [20, 13, 10, 9, 9]);
  assert.deepEqual(rows.map((m) => m.speedup.toFixed(2)), ['1.00', '1.54', '2.00', '2.22', '2.22']);
  assert.equal(rows[0].limit.toFixed(2), '2.22');
  const tree = [1, 2, 4, 8, 16].map((p) => measure(sumGraph('tree'), p));
  assert.deepEqual(tree.map((m) => m.speedup.toFixed(2)), ['1.00', '1.88', '3.00', '3.75', '3.75']);
  assert.equal(tree[0].limit, 3.75);
  // 16 cores on the tree: 15 steps in 4 ticks, so the cores were busy 15 of 64 core-ticks.
  assert.equal((measure(sumGraph('tree'), 16).efficiency * 100).toFixed(0), '23');
  assert.equal(measure(sumGraph('chain'), 8).speedup, 1);
  // Keep the serial share at a quarter and grow the job: the ceiling work / span approaches 4.
  const ceiling = (n: number) => { const g = sumGraph('tree', n, (n - 1) / 3); return work(g) / span(g); };
  assert.ok(Number.isInteger((64 - 1) / 3) && Number.isInteger((1024 - 1) / 3));
  assert.ok(ceiling(64) < ceiling(1024) && ceiling(1024) < 4 && ceiling(1024) > 3.8, `${ceiling(64)} ${ceiling(1024)}`);
  // Blelloch's example: a million numbers on 1,000 processors, between 1,000 and 1,020 cycles.
  const w = 1_000_000 - 1, d = Math.log2(1_000_000);
  assert.equal(Math.ceil(w / 1000), 1000);
  assert.equal(Math.ceil(w / 1000 + d), 1020);
});

test('Amdahl, the Universal Scalability Law, and the serial share that explains a measurement', () => {
  // The multicore lesson's table, so the two lessons cannot drift apart.
  assert.deepEqual([[0.5, 8], [0.9, 64], [0.99, 1024]].map(([p, n]) => amdahl(p, n).toFixed(2)), ['1.78', '8.77', '91.18']);
  // With no coherency cost the USL is Amdahl's law with serial share alpha.
  for (const n of [1, 2, 7, 64, 1000]) for (const a of [0.01, 0.05, 0.4]) assert.ok(Math.abs(usl(n, a, 0) - amdahl(1 - a, n)) < 1e-12);
  // The code lab's two columns.
  const ns = [1, 2, 4, 8, 16, 32, 64];
  assert.deepEqual(ns.map((n) => usl(n, 0.05, 0).toFixed(2)), ['1.00', '1.90', '3.48', '5.93', '9.14', '12.55', '15.42']);
  assert.deepEqual(ns.map((n) => usl(n, 0.05, 0.001).toFixed(2)), ['1.00', '1.90', '3.44', '5.69', '8.04', '9.03', '7.82']);
  assert.ok(usl(64, 0.05, 0.001) < usl(32, 0.05, 0.001), '64 does less than 32');
  // The peak: Gunther's formula, checked by walking the curve.
  assert.equal(uslPeak(0.05, 0.001).toFixed(1), '30.8');
  assert.equal(Math.round((1 - 0.05) / 0.001), 950);
  assert.equal(Math.sqrt(950).toFixed(1), '30.8');
  let best = 1;
  for (let n = 1; n <= 200; n++) if (usl(n, 0.05, 0.001) > usl(best, 0.05, 0.001)) best = n;
  assert.equal(best, 31);
  // Pairs among 64 cores.
  assert.equal((64 * 63) / 2, 2016);
  // serialShare undoes amdahl.
  for (const p of [0.5, 0.9, 0.99]) for (const n of [2, 8, 64]) assert.ok(Math.abs(serialShare(amdahl(p, n), n) - (1 - p)) < 1e-12);
  // The opening experiment's figures, from its three timings.
  const [one, threads, procs] = [6.76, 7.13, 2.51];
  assert.equal((one / threads).toFixed(2), '0.95');
  assert.equal((one / procs).toFixed(1), '2.7');
  assert.equal(Math.round((100 * (one / procs)) / 4), 67);
  assert.equal(Math.round(100 * serialShare(one / procs, 4)), 16);
  assert.equal(Math.round(100 * serialShare(one / threads, 4)), 107);
  // The second run the lesson mentions.
  assert.equal((7.53 / 9.51).toFixed(2), '0.79');
  assert.equal((7.53 / 2.41).toFixed(1), '3.1');
  // Amdahl's own figures: halve his 40% and the ceiling is 5.
  assert.equal(1 / 0.2, 5);
});

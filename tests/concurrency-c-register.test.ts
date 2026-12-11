// The Partition Lab's two claims, searched for counter-examples.
//
// 1. The linearizability checker is right. It is written twice by different methods, and the
//    two are compared on every history of up to three operations over six instants (including
//    requests that never get an answer), and on a seeded sample of four-operation histories.
// 2. What the lesson says about the two designs is true of every sequence of up to five lab
//    actions: with a majority, every history is linearizable and a node that is cut off refuses;
//    answering from the nearest copy, nothing is ever refused and three actions are enough to
//    break linearizability. That is a search of this lab within those bounds, not a proof about
//    any database.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PyProgram } from '../src/lib/py/vm.ts';
import { HISTORIES, INITIAL, PartitionLab, Store, linearizable, linearizableByBruteForce, type Cut, type Mode, type Op } from '../src/lib/concurrency/dist-register.ts';
import { PARTITION_MISSION } from '../src/lib/concurrency/dist-missions.ts';
import type { Mission } from '../src/lib/missions.ts';
import { python, runPython } from './helpers/python.ts';

python();

test('the two checkers agree on every history of up to 3 operations, and on 20,000 of 4', () => {
  const T = 6;
  const spans: [number, number | null][] = [];
  for (let a = 0; a < T; a++) { for (let b = a + 1; b < T; b++) spans.push([a, b]); spans.push([a, null]); }
  let total = 0, yes = 0, disagreed = 0;
  const judge = (ops: Op[]) => {
    total++;
    const fast = linearizable(ops), slow = linearizableByBruteForce(ops);
    if (fast.ok !== slow) disagreed++;
    if (fast.ok) {
      yes++;
      // The order it reports must itself be a witness: legal for one register, and respecting "finished before".
      let value = INITIAL;
      const at = new Map(fast.order.map((id, i) => [id, i]));
      for (const id of fast.order) { const o = ops[id]; if (o.kind === 'write') value = o.value; else assert.equal(o.value, value); }
      for (const a of ops) for (const b of ops) if (a.end !== null && a.end < b.start && at.has(a.id) && at.has(b.id)) assert.ok(at.get(a.id)! < at.get(b.id)!);
      for (const o of ops) if (o.end !== null) assert.ok(at.has(o.id), 'an answered request was left out of the order');
    }
  };
  // Operation i is a write of its own value, or a read that returns the initial value or any value written.
  const build = (n: number, pick: (k: number) => number) => {
    const ops: Op[] = [];
    for (let i = 0; i < n; i++) {
      const kind = pick(1 + n + 1), [start, end] = spans[pick(spans.length)];
      ops.push(kind === 0 ? { id: i, client: `c${i}`, kind: 'write', value: String(i + 1), start, end } : { id: i, client: `c${i}`, kind: 'read', value: String(kind - 1), start, end });
    }
    return ops;
  };
  for (const n of [1, 2, 3]) {
    const sizes = Array.from({ length: n }, () => [1 + n + 1, spans.length]).flat();
    const digits = sizes.map(() => 0);
    for (;;) {
      let k = 0;
      judge(build(n, () => digits[k++]));
      let i = 0;
      while (i < digits.length && ++digits[i] === sizes[i]) digits[i++] = 0;
      if (i === digits.length) break;
    }
  }
  const exhaustive = total;
  let seed = 20261211;
  const rnd = (k: number) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % k; };
  for (let i = 0; i < 20000; i++) judge(build(4, rnd));
  assert.equal(disagreed, 0);
  // Pinned, so that a change which quietly shrank the comparison would fail here.
  // 63 histories of one operation, 7,056 of two and 1,157,625 of three: (kinds x 21 intervals) to the power n.
  assert.equal(exhaustive, 3 * 21 + (4 * 21) ** 2 + (5 * 21) ** 3);
  assert.deepEqual({ exhaustive, total, yes }, { exhaustive: 1164744, total: 1184744, yes: 329477 });
});

test('the three histories: only the overlapping stale read is linearizable', () => {
  const verdicts = Object.fromEntries(HISTORIES.map((h) => [h.id, [linearizable(h.ops).ok, linearizableByBruteForce(h.ops)]]));
  assert.deepEqual(verdicts, { overlap: [true, true], stale: [false, false], backwards: [false, false] });
  const overlap = linearizable(HISTORIES[0].ops);
  assert.deepEqual(overlap.ok && overlap.order, [1, 0], 'read 0, then write 1');
  // "backwards": each read alone is fine, and it is the pair that fails.
  const [w, r1, r2] = HISTORIES[2].ops;
  assert.ok(linearizable([w, r1]).ok && linearizable([w, r2]).ok);
  // "stale" is sequentially consistent, as Go deeper says: drop the real-time rule by making the two overlap.
  const [aw, br] = HISTORIES[1].ops;
  assert.ok(linearizable([aw, { ...br, start: aw.start }]).ok);
  // The first quiz: write 1..8, read 3..6 returning the old value is fine; a read starting after 8 is not.
  const quiz = (start: number, end: number): Op[] => [{ id: 0, client: 'Ana', kind: 'write', value: '5', start: 1, end: 8 }, { id: 1, client: 'Ben', kind: 'read', value: INITIAL, start, end }];
  assert.equal(linearizable(quiz(3, 6)).ok, true);
  assert.equal(linearizable(quiz(9, 10)).ok, false);
});

type Act = { t: 'w' | 'r'; node: number } | { t: 'cut'; cut: Cut };
const ACTS: Act[] = [...[0, 1, 2].flatMap((node): Act[] => [{ t: 'w', node }, { t: 'r', node }]), ...([-1, 0, 1, 2] as Cut[]).map((cut): Act => ({ t: 'cut', cut }))];
function run(mode: Mode, acts: Act[]) {
  const s = new Store(mode);
  for (const a of acts) { if (a.t === 'cut') s.setCut(a.cut); else if (a.t === 'w') s.write(a.node); else s.read(a.node); }
  return s;
}
function* sequences(depth: number, acts: Act[] = []): Generator<Act[]> {
  yield acts;
  if (acts.length < depth) for (const a of ACTS) yield* sequences(depth, [...acts, a]);
}

test('every sequence of up to 5 lab actions: majority is always linearizable and refuses when alone; nearest never refuses and breaks in 3', () => {
  const seen = { sequences: 0, majorityRefused: 0, nearestBroken: 0, nearestLost: 0, shortestBroken: Infinity, shortestLost: Infinity, laterLost: 0, shortestLaterLost: Infinity };
  for (const acts of sequences(5)) {
    seen.sequences++;
    const m = run('majority', acts);
    const v = m.check();
    assert.ok(v.ok, `majority design gave a history no single copy could: ${JSON.stringify(acts)}`);
    assert.ok(linearizableByBruteForce(m.history));
    assert.equal(m.lost.length, 0);
    if (m.refused.length) seen.majorityRefused++;
    // A refusal is only ever from a node that was cut off at the time, and every request to such a node is refused.
    let cut: Cut = -1, refusals = 0;
    for (const a of acts) { if (a.t === 'cut') cut = a.cut; else if (a.node === cut) refusals++; }
    assert.equal(m.refused.length, refusals);

    const n = run('nearest', acts);
    assert.equal(n.refused.length, 0, 'the nearest-copy design must answer every request');
    assert.equal(n.history.length, acts.filter((a) => a.t !== 'cut').length);
    const ok = n.check().ok;
    assert.equal(ok, linearizableByBruteForce(n.history));
    if (!ok) { seen.nearestBroken++; seen.shortestBroken = Math.min(seen.shortestBroken, acts.length); }
    if (n.lost.length) { seen.nearestLost++; seen.shortestLost = Math.min(seen.shortestLost, acts.length); }
    if (n.lost.some((l) => l.later)) { seen.laterLost++; seen.shortestLaterLost = Math.min(seen.shortestLaterLost, acts.length); }
    // With the network whole throughout, both designs are consistent and available: CAP forbids nothing then.
    if (!acts.some((a) => a.t === 'cut' && a.cut !== -1)) { assert.ok(ok); assert.equal(m.refused.length, 0); }
    // Eventual consistency: mend the network and every copy is the same.
    n.setCut(-1);
    assert.ok(n.converged());
    // A write reported lost is never the one that survived.
    for (const l of n.lost) assert.notEqual(l.value, n.copies[0].value);
    // The two kinds of discarded write. `later` is exactly "made after the write that was kept".
    for (const l of n.lost) assert.equal(l.later, Number(l.value) > Number(l.beatenBy.value));
    // A later write that was discarded is a loss the checker can see: if the copies now hold
    // something older than it, the next read gives a history no single copy could.
    // (Checked after the mend above, so every node answers the same.)
    const newest = Math.max(0, ...n.lost.filter((l) => l.later).map((l) => Number(l.value)));
    if (Number(n.copies[0].value) < newest) { n.read(0); assert.equal(n.check().ok, false, `a later write was lost and the checker did not notice: ${JSON.stringify(acts)}`); }
  }
  assert.deepEqual(seen, { sequences: 111111, majorityRefused: 34626, nearestBroken: 6870, nearestLost: 1332, shortestBroken: 3, shortestLost: 4, laterLost: 639, shortestLaterLost: 4 });
  // Both kinds of discarded write occur, and the shortest later loss needs no second write:
  // cut C off, write at C, write at A, mend. Equal stamps, and C's letter beats A's later write.
  const quick = run('nearest', [{ t: 'cut', cut: 2 }, { t: 'w', node: 2 }, { t: 'w', node: 0 }, { t: 'cut', cut: -1 }]);
  assert.deepEqual(quick.lost.map((l) => [l.value, l.beatenBy.value, l.later]), [['2', '1', true]]);
});

test('the shortest failures are the ones the lesson walks through', () => {
  // Cut, write, read: the proof of the CAP theorem, on three nodes.
  const s = run('nearest', [{ t: 'cut', cut: 2 }, { t: 'w', node: 0 }, { t: 'r', node: 2 }]);
  assert.deepEqual(s.history.map((o) => `${o.kind} ${o.value}`), ['write 1', 'read 0']);
  assert.equal(s.check().ok, false);
  // The same three actions against the majority design: the read is refused instead.
  const m = run('majority', [{ t: 'cut', cut: 2 }, { t: 'w', node: 0 }, { t: 'r', node: 2 }]);
  assert.deepEqual([m.history.length, m.refused.length, m.check().ok], [1, 1, true]);
  // Mended, the node that was cut off answers 1 while its own copy still says 0.
  m.setCut(-1);
  const r = m.read(2);
  assert.ok(r.ok && r.value === '1');
  assert.equal(m.copies[2].value, '0');
  // Any two of the three majorities share a node, which is why that read was right.
  const majorities = [[0, 1], [0, 2], [1, 2]];
  for (const a of majorities) for (const b of majorities) assert.ok(a.some((x) => b.includes(x)));
});

const lesson = readFileSync('src/content/lessons/concurrency/consistency-and-partitions.mdx', 'utf8').replace(/\r\n/g, '\n');

test('last writer wins: the code lab, real Python and the lab agree on which write is lost', () => {
  const labs = [...lesson.matchAll(/code=\{`([\s\S]*?)`\}/g)].map((m) => m[1]);
  assert.equal(labs.length, 1);
  const p = new PyProgram(labs[0]); p.run();
  assert.equal(p.status, 'done', `${p.error?.type}: ${p.error?.message}`);
  const r = runPython(labs[0]);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(p.stdout, r.stdout);
  assert.equal(p.stdout, 'kept: milk, eggs\nthrown away: bread\n');
  // The same story in the lab: C cut off, two writes at A, then one at C, then mend.
  const s = run('nearest', [{ t: 'cut', cut: 2 }, { t: 'w', node: 0 }, { t: 'w', node: 0 }, { t: 'w', node: 2 }, { t: 'cut', cut: -1 }]);
  assert.deepEqual(s.copies.map((c) => [c.value, c.stamp, c.by]), [['2', 2, 0], ['2', 2, 0], ['2', 2, 0]]);
  assert.deepEqual(s.lost.map((l) => [l.value, l.stamp, l.by]), [['3', 1, 2]], 'the write made last is the one that is lost');
  // "Change C's stamp to [2, "C"]": now the letter decides and A's list goes.
  const changed = labs[0].replace('[1, "C"]', '[2, "C"]');
  assert.notEqual(changed, labs[0]);
  const q = new PyProgram(changed); q.run();
  assert.equal(q.stdout, 'kept: bread\nthrown away: milk, eggs\n');
  assert.equal(runPython(changed).stdout, q.stdout);
  // And the third quiz: [3, A] against a later [1, C].
  const t = run('nearest', [{ t: 'cut', cut: 2 }, { t: 'w', node: 0 }, { t: 'w', node: 0 }, { t: 'w', node: 0 }, { t: 'w', node: 2 }, { t: 'cut', cut: -1 }]);
  assert.deepEqual([t.copies[2].stamp, t.copies[2].by, t.lost[0].stamp, t.lost[0].by], [3, 0, 1, 2]);
});

const ticked = <S>(m: Mission<S>, s: S) => { let n = 0; for (const st of m.steps) { if (!st.done(s)) break; n++; } return n; };

test('mission: the intended route, and the routes that must not count', () => {
  const s = PARTITION_MISSION.setup(), l = s.lab;
  assert.equal(ticked(PARTITION_MISSION, s), 0);
  // A read before any write shows nothing.
  l.read(2);
  assert.equal(ticked(PARTITION_MISSION, s), 0);
  l.write(0); l.read(2);
  assert.equal(ticked(PARTITION_MISSION, s), 1);
  // Cutting C off and reading on the majority side is still consistent.
  l.setCut(2); l.write(0); l.read(1);
  assert.equal(ticked(PARTITION_MISSION, s), 1);
  l.read(2);
  assert.equal(ticked(PARTITION_MISSION, s), 2);
  // Mending with a write on one side only loses nothing.
  l.setCut(-1);
  assert.equal(l.store.lost.length, 0);
  assert.equal(ticked(PARTITION_MISSION, s), 2);
  // One more write on each side, then mend. C's write is kept (same stamp, later letter) and
  // A's earlier one is discarded: a write a single copy would have overwritten too. This used
  // to tick the step. See the test below.
  l.setCut(2); l.write(0); l.write(2); l.setCut(-1);
  assert.deepEqual(l.store.lost.map((x) => x.later), [false]);
  l.read(0);
  assert.equal(ticked(PARTITION_MISSION, s), 2);
  assert.match(PARTITION_MISSION.steps[2].why!(s), /earlier of the two/);
  // Two writes at A, then one at C: the write made last has the lower stamp and goes.
  l.setCut(2); l.write(0); l.write(0); l.write(2); l.setCut(-1);
  assert.deepEqual(l.store.lost.map((x) => x.later), [false, true]);
  // Mending is not enough: the step asks what a client is then told.
  assert.equal(ticked(PARTITION_MISSION, s), 2);
  assert.match(PARTITION_MISSION.steps[2].why!(s), /Now read/);
  l.read(1);
  assert.equal(ticked(PARTITION_MISSION, s), 3);
  // The majority design: a refusal with the network whole cannot happen, and a read on the big side is not a refusal.
  l.setMode('majority');
  assert.match(PARTITION_MISSION.steps[3].why!(s), /Write on the side/);
  l.setCut(2); l.read(0);
  assert.equal(ticked(PARTITION_MISSION, s), 3);
  l.write(0);
  assert.match(PARTITION_MISSION.steps[3].why!(s), /cut off/);
  assert.equal(l.read(2).ok, false);
  assert.equal(ticked(PARTITION_MISSION, s), 4);
  // Reading at A after mending shows nothing new: A already holds the value.
  l.setCut(-1); l.read(0);
  assert.equal(ticked(PARTITION_MISSION, s), 4);
  l.read(2);
  assert.equal(ticked(PARTITION_MISSION, s), 5);
  // The tempting answers: "any old value is a violation" gets the first history wrong.
  assert.equal(l.answer('overlap', false).right, false);
  l.answer('stale', false); l.answer('backwards', false);
  assert.equal(ticked(PARTITION_MISSION, s), 5);
  assert.equal(l.answer('overlap', true).right, true);
  assert.equal(ticked(PARTITION_MISSION, s), 6);
  // And "both reads overlap the write, so both are fine" gets the third wrong.
  assert.equal(l.answer('backwards', true).right, false);
  assert.equal(ticked(PARTITION_MISSION, s), 5);
});

// The original failure (review finding C3-02): mission step 3 hinted "cut C, write at A, write
// at C, mend", ticked on it, and the lab printed a red "Lost: the write of 1 at A" directly
// under a verdict that the history was linearizable. Value 2 was written after value 1, so a
// single copy would hold 2 as well: nothing a client could see had been lost.
test('mission step 3: discarding the earlier of two writes is not a lost write, discarding the later one is', () => {
  const hinted = PARTITION_MISSION.setup(), a = hinted.lab;
  a.setCut(2); a.write(0); a.write(2); a.setCut(-1); a.read(0);
  assert.deepEqual(a.store.history.map((o) => `${o.kind} ${o.value}`), ['write 1', 'write 2', 'read 2']);
  assert.equal(a.store.check().ok, true, 'a single copy gives exactly these answers');
  assert.deepEqual(a.store.lost.map((x) => [x.value, x.beatenBy.value, x.later]), [['1', '2', false]]);
  assert.equal(a.seen.lostWrite, false, 'the old hinted route must not count as a lost write');
  assert.equal(PARTITION_MISSION.steps[2].done(hinted), false);

  const real = PARTITION_MISSION.setup(), b = real.lab;
  b.setCut(2); b.write(0); b.write(0); b.write(2); b.setCut(-1);
  assert.deepEqual(b.store.lost.map((x) => [x.value, x.beatenBy.value, x.later]), [['3', '2', true]]);
  assert.equal(b.seen.lostWrite, false, 'not until a client has been told the old value');
  b.read(2);
  assert.deepEqual(b.store.history.map((o) => `${o.kind} ${o.value}`), ['write 1', 'write 2', 'write 3', 'read 2']);
  assert.equal(b.store.check().ok, false, 'the last write vanished and the checker agrees');
  assert.equal(b.seen.lostWrite, true);
  assert.equal(PARTITION_MISSION.steps[2].done(real), true);
  // A write made after the loss hides it again: a read of that newer value shows nothing.
  const c = PARTITION_MISSION.setup().lab;
  c.setCut(2); c.write(0); c.write(0); c.write(2); c.setCut(-1); c.write(0); c.read(0);
  assert.equal(c.seen.lostWrite, false);
  // The step's own hint, followed from where step 2 leaves the lab, does it.
  const d = PARTITION_MISSION.setup(), e = d.lab;
  e.write(0); e.read(2); e.setCut(2); e.write(0); e.read(2);
  assert.equal(ticked(PARTITION_MISSION, d), 2);
  assert.equal(PARTITION_MISSION.steps[2].hint, 'Write at A, Write at C, Network: whole, Read at A');
  e.write(0); e.write(2); e.setCut(-1); e.read(0);
  assert.equal(ticked(PARTITION_MISSION, d), 3);
  // The page words the two cases differently.
  const page = readFileSync('src/components/PartitionLab.astro', 'utf8');
  assert.ok(page.includes('? `Lost: the write of') && page.includes(': `Discarded unseen: the write of'));
});

test('the lesson states CAP as Gilbert and Lynch do, and not as the slogan', () => {
  const says = (t: string) => assert.ok(lesson.includes(t), `the lesson no longer says: ${t}`);
  says('builds_on: [concurrency/logical-clocks, databases/replication]');
  says('> It is impossible in the asynchronous network model to implement a read/write data object that guarantees the following properties:');
  says('> in all fair executions (including those in which messages are lost).');
  says('"every request received by a non-failing node in the system must result in a response."');
  says('"Linearizability provides the illusion that each operation applied by concurrent processes takes effect instantaneously at some point between its invocation and its response"');
  says('"Connectivity between these locations was restored in 43 seconds, but this brief outage triggered a chain of events that led to 24 hours and 11 minutes of service degradation."');
  says('the shortest sequence that breaks linearizability is three actions long');
  says('every sequence of up to five actions');
  const body = lesson.replace(/<Quiz[\s\S]*?\/>/g, '');
  // The slogan may be quoted in order to be corrected, never asserted.
  assert.doesNotMatch(body, /you can (only )?(have|pick|choose) (any )?two/i);
  assert.doesNotMatch(body, /\bproved? (that )?(this|the) (lab|design|store) is (safe|correct)/i);
  assert.ok(!lesson.includes('—'), 'no em dashes');
  assert.doesNotMatch(lesson, /\bsimply\b/i);
  assert.doesNotMatch(lesson.replace(/"[^"\n]*"/g, ''), /\bjust\b/i);
  assert.equal((lesson.match(/<Quiz\b/g) ?? []).length, 3);
  for (const part of ['<GoDeeper', '<Callout kind="real"', '<Callout kind="trap"', '## What to remember', '<PartitionLab />']) says(part);
  assert.ok(new PartitionLab().store.mode === 'nearest');
});

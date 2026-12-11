// Logical clocks, checked against ground truth that uses no clock.
//
// For every run of three processes up to five actions long (a local event, a send, or the
// delivery of any message still in flight, in any order), "happened before" is worked out here
// by a transitive closure over the run's arrows, and the clocks are judged against it:
// Lamport's Clock Condition, Mattern's Theorems 10 and 11, and the failure of the converse
// that the lesson calls its trap. A clock rule that was wrong could not agree with a closure
// that never reads a clock.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PyProgram } from '../src/lib/py/vm.ts';
import { ClockLab, ClockSim, evName, totalOrder, vecLess, vectorVerdict } from '../src/lib/concurrency/dist-clocks.ts';
import { CLOCK_MISSION } from '../src/lib/concurrency/dist-missions.ts';
import type { Mission } from '../src/lib/missions.ts';
import { python, runPython } from './helpers/python.ts';

python();

type Act = { t: 'local'; p: number } | { t: 'send'; from: number; to: number } | { t: 'deliver'; m: number };
const play = (acts: Act[]) => {
  const s = new ClockSim(3);
  for (const a of acts) { if (a.t === 'local') s.local(a.p); else if (a.t === 'send') s.send(a.from, a.to); else s.deliver(a.m); }
  return s;
};
/** Happened-before by Warshall's closure over arrows this test derives itself from the events and messages. */
function closure(s: ClockSim): boolean[][] {
  const n = s.events.length;
  const r = Array.from({ length: n }, () => Array<boolean>(n).fill(false));
  for (let p = 0; p < 3; p++) {
    const mine = s.events.filter((e) => e.proc === p).sort((a, b) => a.seq - b.seq);
    for (let i = 1; i < mine.length; i++) r[mine[i - 1].id][mine[i].id] = true;
  }
  for (const m of s.msgs) if (m.received !== null) r[m.sent][m.received] = true;
  for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) if (r[i][k]) for (let j = 0; j < n; j++) if (r[k][j]) r[i][j] = true;
  return r;
}
function* runs(depth: number, acts: Act[] = []): Generator<Act[]> {
  yield acts;
  if (acts.length === depth) return;
  const s = play(acts);
  const next: Act[] = [];
  for (let p = 0; p < 3; p++) next.push({ t: 'local', p });
  for (let from = 0; from < 3; from++) for (let to = 0; to < 3; to++) if (from !== to) next.push({ t: 'send', from, to });
  for (const m of s.pending()) next.push({ t: 'deliver', m: m.id });
  for (const a of next) yield* runs(depth, [...acts, a]);
}

test('every run of up to 5 actions: the clocks agree with a closure that reads no clock', () => {
  let count = 0, pairs = 0, before = 0, concurrent = 0, misleading = 0, shortestMisleading = Infinity, reordered = 0;
  for (const acts of runs(5)) {
    count++;
    const s = play(acts), hb = closure(s), ev = s.events;
    for (const a of ev) for (const b of ev) {
      if (a.id === b.id) { assert.equal(hb[a.id][a.id], false, 'an event happened before itself'); continue; }
      pairs++;
      const ab = hb[a.id][b.id], ba = hb[b.id][a.id];
      assert.ok(!(ab && ba), 'two events each happened before the other');
      // The lab's own answer, found by search over its arrows, matches the closure.
      assert.equal(s.relation(a.id, b.id), ab ? 'before' : ba ? 'after' : 'concurrent');
      if (ab) {
        before++;
        // Lamport 1978, the Clock Condition.
        assert.ok(a.lamport < b.lamport, `Clock Condition broken for ${evName(a)} -> ${evName(b)}`);
        assert.ok(totalOrder(a, b) < 0, 'the total order must extend happened-before');
        const path = s.path(a.id, b.id)!;
        assert.equal(path[0], a.id); assert.equal(path.at(-1), b.id);
        for (let i = 1; i < path.length; i++) assert.ok(hb[path[i - 1]][path[i]]);
      } else assert.equal(s.path(a.id, b.id), null);
      // Mattern 1989, Theorem 10: e < e' iff C(e) < C(e'), and concurrent iff the vectors are incomparable.
      assert.equal(vecLess(a.vector, b.vector), ab);
      assert.equal(vectorVerdict(a.vector, b.vector), ab ? 'before' : ba ? 'after' : 'concurrent');
      // Theorem 11: if e occurs at process i then e < e' iff C(e)[i] <= C(e')[i].
      assert.equal(a.vector[a.proc] <= b.vector[a.proc], ab);
      assert.notEqual(totalOrder(a, b), 0, 'no two events tie in the total order');
      if (!ab && !ba) {
        concurrent++;
        if (a.lamport !== b.lamport) { misleading++; shortestMisleading = Math.min(shortestMisleading, acts.length); }
      }
    }
    if (s.msgs.some((m1) => s.msgs.some((m2) => m1.from === m2.from && m1.to === m2.to && m1.sent < m2.sent && m1.received !== null && m2.received !== null && m2.received < m1.received))) reordered++;
  }
  // The counts are pinned so that a change which quietly shrank the search would fail here.
  assert.deepEqual({ count, pairs, before, concurrent, misleading, reordered }, { count: 118222, pairs: 2273520, before: 456324, concurrent: 1360872, misleading: 754620, reordered: 276 });
  // Every ordered pair is "before", "after" or "concurrent", and "after" is "before" seen from the other end.
  assert.equal(pairs, 2 * before + concurrent);
  // The converse of the Clock Condition fails as soon as it can: A, A, B gives A2 (time 2) and B1 (time 1), concurrent.
  assert.equal(shortestMisleading, 3);
});

test('the receive rule is max + 1, the tick is one, and a late message makes the clock jump', () => {
  const s = new ClockSim(3);
  for (let i = 0; i < 8; i++) s.local(0);
  const m = s.send(0, 1);
  assert.equal(m.lamport, 9);
  for (let i = 0; i < 4; i++) s.local(1);
  assert.equal(s.lamport[1], 4);
  const e = s.deliver(m.id);
  // The third quiz: max(4, 9) + 1.
  assert.equal(e.lamport, 10);
  assert.equal(e.before, 4);
  assert.throws(() => s.deliver(m.id), /already delivered/);
  assert.throws(() => s.send(1, 1), /itself/);
});

test('the second quiz: [3, 1, 0] and [2, 4, 0] come from a real run and are concurrent', () => {
  const s = new ClockSim(3);
  const b1 = s.send(1, 0);
  s.local(0);
  const a2 = s.send(0, 1);
  const a3 = s.deliver(b1.id);
  s.local(1); s.local(1);
  const b4 = s.deliver(a2.id);
  assert.deepEqual(a3.vector, [3, 1, 0]);
  assert.deepEqual(b4.vector, [2, 4, 0]);
  assert.equal(s.relation(a3.id, b4.id), 'concurrent');
  assert.equal(vectorVerdict(a3.vector, b4.vector), 'concurrent');
  // The two wrong options: neither the sum nor the largest entry decides it.
  assert.ok(3 + 1 + 0 < 2 + 4 + 0);
});

const lesson = readFileSync('src/content/lessons/concurrency/logical-clocks.mdx', 'utf8').replace(/\r\n/g, '\n');

test('the code lab prints what the lab computes, and what real Python prints', () => {
  const labs = [...lesson.matchAll(/code=\{`([\s\S]*?)`\}/g)].map((m) => m[1]);
  assert.equal(labs.length, 1);
  const p = new PyProgram(labs[0]); p.run();
  assert.equal(p.status, 'done', `${p.error?.type}: ${p.error?.message}`);
  const r = runPython(labs[0]);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(p.stdout, r.stdout);
  // The same run in the lab's own engine: A acts, A sends, B acts, B receives. C acts alone.
  const s = new ClockSim(3);
  s.local(0);
  const m = s.send(0, 1);
  const b1 = s.local(1);
  const b2 = s.deliver(m.id);
  const c1 = s.local(2);
  const x = s.events[m.sent];
  assert.equal(p.stdout, `before the message, B reads ${b1.lamport}\nafter it, B reads ${b2.lamport}\nTrue False\nFalse False\n`);
  assert.deepEqual([x.vector, b2.vector, c1.vector], [[2, 0, 0], [2, 2, 0], [0, 0, 1]]);
  assert.equal(s.relation(x.id, c1.id), 'concurrent');
  // "Their Lamport times would be 2 and 1".
  assert.deepEqual([x.lamport, c1.lamport], [2, 1]);
});

const ticked = <S>(m: Mission<S>, s: S) => { let n = 0; for (const st of m.steps) { if (!st.done(s)) break; n++; } return n; };

test('mission: the intended route, and the routes that must not count', () => {
  const s = CLOCK_MISSION.setup(), l = s.lab;
  assert.equal(ticked(CLOCK_MISSION, s), 0);
  l.local(0); l.local(1);
  assert.equal(ticked(CLOCK_MISSION, s), 0);
  assert.match(CLOCK_MISSION.steps[0].why!(s), /No event yet on C/);
  l.local(2);
  assert.equal(ticked(CLOCK_MISSION, s), 1);
  // Sending is not delivering.
  const m1 = l.send(0, 1);
  assert.equal(ticked(CLOCK_MISSION, s), 1);
  // A delivery that only moves the receiver on by one is half of the next step, not all of it.
  l.local(1);
  const e1 = l.deliver(m1.id);
  assert.equal(e1.lamport - e1.before!, 1);
  assert.equal(ticked(CLOCK_MISSION, s), 2);
  assert.match(CLOCK_MISSION.steps[2].why!(s), /Send from a process whose clock is ahead/);
  l.local(0); l.local(0); l.local(0);
  const m2 = l.send(0, 2);
  assert.ok(l.deliver(m2.id).lamport - 1 > 1);
  assert.equal(ticked(CLOCK_MISSION, s), 3);
  // Two messages to different receivers delivered "out of order" are not a reordering.
  const m3 = l.send(0, 1), m4 = l.send(0, 2);
  l.deliver(m4.id); l.deliver(m3.id);
  assert.equal(ticked(CLOCK_MISSION, s), 3);
  const m5 = l.send(0, 1), m6 = l.send(0, 1);
  l.deliver(m6.id); l.deliver(m5.id);
  assert.equal(ticked(CLOCK_MISSION, s), 4);
  // Clearing a full lab keeps the progress.
  l.clear();
  assert.equal(l.sim.events.length, 0);
  assert.equal(ticked(CLOCK_MISSION, s), 4);
  // Two events on one process are ordered, but that is not the cross-process chain the step asks for.
  const a1 = l.local(0), a2 = l.local(0);
  l.compare(a1.id, a2.id);
  assert.equal(ticked(CLOCK_MISSION, s), 4);
  const m7 = l.send(0, 1);
  const b = l.deliver(m7.id);
  assert.equal(l.compare(a1.id, b.id).truth, 'before');
  assert.equal(ticked(CLOCK_MISSION, s), 5);
  // A concurrent pair with equal Lamport times is not the trap. Nor is an ordered pair with different ones.
  const c1 = l.local(2);
  const c = l.compare(a1.id, c1.id);
  assert.deepEqual([c.truth, c.lamport], ['concurrent', [1, 1]]);
  assert.equal(ticked(CLOCK_MISSION, s), 5);
  assert.match(CLOCK_MISSION.steps[5].why!(s), /times are equal/);
  const d = l.compare(a2.id, c1.id);
  assert.deepEqual([d.truth, d.lamport, d.byVector], ['concurrent', [2, 1], 'concurrent']);
  assert.equal(ticked(CLOCK_MISSION, s), 6);
});

test('the lesson says what the papers say, and not the converse', () => {
  const says = (t: string) => assert.ok(lesson.includes(t), `the lesson no longer says: ${t}`);
  says('builds_on: [concurrency/message-passing]');
  says('if a → b then C(a) < C(b)');
  says('It does **not** say that a smaller number means an earlier event');
  says('a → b   exactly when   V(a) < V(b)');
  says('"we cannot expect the converse condition to hold as well"');
  says('"The root cause of the bug that affected our DNS service was the belief that time cannot go backwards."');
  const body = lesson.replace(/<Quiz[\s\S]*?\/>/g, '');
  assert.doesNotMatch(body, /smaller (Lamport )?(time|number) (means|shows|proves) (it|the event) happened (first|before|earlier)/i);
  assert.ok(!lesson.includes('—'), 'no em dashes');
  assert.doesNotMatch(lesson, /\bsimply\b/i);
  assert.doesNotMatch(lesson.replace(/"[^"\n]*"/g, ''), /\bjust\b/i);
  assert.equal((lesson.match(/<Quiz\b/g) ?? []).length, 3);
  for (const part of ['<GoDeeper', '<Callout kind="real"', '<Callout kind="trap"', '## What to remember', '<LogicalClockLab />']) says(part);
  assert.ok(new ClockLab().sim.n === 3);
});

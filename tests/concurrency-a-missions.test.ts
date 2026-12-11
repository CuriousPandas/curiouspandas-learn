// The five shared-memory missions, played the way a learner would, step by step, checking
// after each move how far the checklist has got. Then the answers a learner is likely to
// try that must NOT pass: the wrong lock, the deleted thread, the constant, the buffers
// switched off. A mission that can be finished without doing the thing teaches nothing.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Mission } from '../src/lib/missions.ts';
import { ShmLab } from '../src/lib/concurrency/shm-lab.ts';
import { DEADLOCK_MISSION, LOCKS_MISSION, ORDER_MISSION, QUEUE_MISSION, RACE_MISSION, SHM_MISSIONS } from '../src/lib/concurrency/shm-missions.ts';
import type { LabKind } from '../src/lib/concurrency/shm-programs.ts';
import { ATOMIC, CV_BROADCAST, CV_TWO, CV_WHILE, LOCKED, PHIL_ORDERED, SB_FENCED, SB_ONE_FENCE, SB_TSO, SEM_FIXED, SEM_SWAPPED, TRANSFER, TRANSFER_ORDERED, prog, source } from './helpers/concurrency-a.ts';
import { explore } from '../src/lib/concurrency/shm-explore.ts';
import { apply, initial, status, stuckSentence, waitCircle } from '../src/lib/concurrency/shm-vm.ts';

/** How many steps are ticked, counting in order as the panel does. */
const ticks = (m: Mission<ShmLab>, l: ShmLab) => { let n = 0; while (n < m.steps.length && m.steps[n].done(l)) n++; return n; };
const why = (m: Mission<ShmLab>, l: ShmLab) => m.steps[ticks(m, l)]?.why?.(l) ?? '';
const step = (l: ShmLab, names: string) => {
  for (const tok of names.trim().split(/\s+/)) {
    const flush = tok.endsWith('~');
    const t = l.program!.threads.findIndex((x) => x.name === (flush ? tok.slice(0, -1) : tok));
    assert.ok(t >= 0, `no thread ${tok}`);
    assert.ok(l.step({ t, kind: flush ? 'flush' : 'step' }), `${tok} could not move (schedule so far: ${l.scheduleText()})`);
  }
};
const load = (l: ShmLab, src: string) => assert.ok(l.load(src), l.error?.message);
const replayRow = (l: ShmLab, pick: (text: string, kind: string) => boolean) => {
  const o = l.report!.outcomes.find((x) => pick(x.text, x.kind));
  assert.ok(o, 'no such row in the results');
  l.replay(o.witness);
};

test('every mission has an id nobody else uses, a debrief, and a hint on every step', () => {
  const ids = Object.values(SHM_MISSIONS).map((m) => m.id);
  assert.deepEqual(ids, ['conc-race-lab', 'conc-locks-lab', 'conc-deadlock-lab', 'conc-queue-lab', 'conc-order-lab']);
  for (const m of Object.values(SHM_MISSIONS)) {
    assert.ok(m.debrief.length > 200);
    assert.ok(!m.debrief.includes('—') && !/\bsimply\b|\bjust\b/i.test(m.debrief));
    for (const s of m.steps) assert.ok(s.hint && s.text.length > 20);
  }
});

test('a fresh lab has no step ticked in any mission', () => {
  for (const [kind, m] of Object.entries(SHM_MISSIONS)) assert.equal(ticks(m, new ShmLab(kind as LabKind)), 0, kind);
});

// ---- race ----------------------------------------------------------------------

test('race mission, played through', () => {
  const m = RACE_MISSION, l = new ShmLab('race');
  step(l, 'A A A B B B');
  assert.equal(l.status, 'finished');
  assert.equal(ticks(m, l), 1);
  l.restart();
  step(l, 'B B B A A A');
  assert.equal(ticks(m, l), 1, 'the other tidy order also ends at 2');
  assert.match(why(m, l), /ended at 2/);
  l.restart();
  step(l, 'A B A B A B');
  assert.equal(ticks(m, l), 2);
  assert.match(l.log.at(-1)!.k === 'end' ? (l.log.at(-1) as { values: string }).values : '', /counter = 1/);
  const r = l.check();
  assert.equal(r.schedules, 20n);
  assert.equal(ticks(m, l), 3);
  l.loadPreset('twice');
  l.check();
  replayRow(l, (t) => t === 'counter = 4');
  assert.equal(ticks(m, l), 3, 'ending at 4 is not the lowest');
  replayRow(l, (t) => t === 'counter = 2');
  assert.equal(ticks(m, l), 4);
  l.loadPreset('separate');
  assert.equal(ticks(m, l), 4);
  l.check();
  assert.equal(ticks(m, l), 5);
});

test('race mission: a replayed or random run does not count as choosing the order yourself', () => {
  const m = RACE_MISSION, l = new ShmLab('race');
  step(l, 'A A A B B B');
  l.check();
  replayRow(l, (t) => t === 'counter = 1');
  assert.equal(ticks(m, l), 1);
  assert.match(why(m, l), /not stepped by you/);
  for (let seed = 1; seed <= 30; seed++) l.random(seed);
  assert.ok(l.log.some((e) => e.k === 'end' && e.values === 'counter = 1'), 'some seed lost an update');
  assert.equal(ticks(m, l), 1);
  // Undo back to the start makes the run the learner's own again.
  while (l.undo());
  step(l, 'A B B B A A');
  assert.equal(ticks(m, l), 3, 'step 2 now, and step 3 because the check was already done');
});

test('race mission: the two-rounds puzzle can also be solved by stepping it yourself', () => {
  const m = RACE_MISSION, l = new ShmLab('race');
  step(l, 'A A A B B B'); l.restart(); step(l, 'A B A B A B'); l.check();
  l.loadPreset('twice');
  // A reads 0. B does a whole round. A writes 1 over it. B reads 1. A does its second round. B writes 2 over it.
  // (The repeat line is a step too: once to start each round and once to leave.)
  step(l, 'A A  B B B B  A A  B B  A A A A A  B B B');
  assert.equal(l.status, 'finished');
  assert.equal(l.state.shared[0], 2);
  assert.equal(ticks(m, l), 4);
});

// ---- locks ---------------------------------------------------------------------

test('locks mission, played through', () => {
  const m = LOCKS_MISSION, l = new ShmLab('locks');
  l.check();
  assert.equal(ticks(m, l), 0);
  assert.match(why(m, l), /as it came/);
  load(l, LOCKED);
  assert.match(why(m, l), /as it came/, 'loading is not checking');
  l.check();
  assert.equal(ticks(m, l), 1);
  step(l, 'A');
  assert.equal(ticks(m, l), 2, 'B is now stuck behind A');
  assert.equal(l.can({ t: 1, kind: 'step' }), false);
  l.loadPreset('spin');
  step(l, 'A B B');
  assert.equal(ticks(m, l), 2);
  step(l, 'B');
  assert.match(l.note, /exactly a state it was in earlier/);
  assert.equal(ticks(m, l), 3);
  load(l, ATOMIC);
  l.check();
  assert.equal(ticks(m, l), 4);
  l.loadPreset('twice');
  step(l, 'A A');
  assert.equal(l.status, 'deadlock');
  assert.equal(ticks(m, l), 5);
});

test('locks mission: wrong repairs are refused, each with its reason', () => {
  const m = LOCKS_MISSION;
  const tryIt = (src: string, re: RegExp) => {
    const l = new ShmLab('locks');
    load(l, src);
    l.check();
    assert.equal(ticks(m, l), 0, src);
    assert.match(why(m, l), re, src);
  };
  // A lock each is no lock.
  tryIt(LOCKED.replace('lock m', 'lock m, n').replace('lock(m)\n    b = counter', 'lock(n)\n    b = counter').replace('counter = b\n    unlock(m)', 'counter = b\n    unlock(n)'), /ends with counter = 1, not 2/);
  // Locking only the write.
  tryIt('shared counter = 0\nlock m\nthread A:\n    a = counter\n    a = a + 1\n    lock(m)\n    counter = a\n    unlock(m)\nthread B:\n    b = counter\n    b = b + 1\n    lock(m)\n    counter = b\n    unlock(m)\n', /ends with counter = 1, not 2/);
  // Forgetting to unlock.
  tryIt(LOCKED.replace('    counter = a\n    unlock(m)\n', '    counter = a\n'), /gets stuck: B is waiting for lock m, held by A/);
  // Writing the answer.
  tryIt('shared counter = 0\nlock m\nthread A:\n    lock(m)\n    counter = 2\n    unlock(m)\nthread B:\n    lock(m)\n    counter = 2\n    unlock(m)\n', /started from 5 it does not end at 7/);
  // Deleting a thread, and making the other do both.
  tryIt('shared counter = 0\nlock m\nthread A:\n    lock(m)\n    a = counter\n    a = a + 2\n    counter = a\n    unlock(m)\n', /Keep both threads/);
  // The atomic add, a right answer to a later step.
  tryIt(ATOMIC, /This step is about a lock/);
  // A lock declared and never used.
  tryIt(source('locks', 'counter').replace('shared counter = 0', 'shared counter = 0\nlock m'), /no lock\(m\) in the program yet/);
});

test('locks mission: the no-lock step refuses a lock, and accepts compare-and-swap', () => {
  const m = LOCKS_MISSION, l = new ShmLab('locks');
  load(l, LOCKED); l.check(); step(l, 'A');
  l.loadPreset('spin'); step(l, 'A B B B');
  assert.equal(ticks(m, l), 3);
  load(l, LOCKED); l.check();
  assert.equal(ticks(m, l), 3);
  assert.match(why(m, l), /no lock at all/);
  load(l, source('locks', 'cas').replace('ok = 0\n    while', 'ok = 0   # mine\n    while'));
  l.check();
  assert.equal(ticks(m, l), 4);
});

test('locks mission: a second thread that is there and does nothing is refused, with or without a lock', () => {
  // Review finding C1-13: the lock step passed with thread B hollowed out to "b = 0" and thread A
  // adding 2. It ended at 2 from 0 and at 7 from 5, used a lock and had two threads, so every
  // check the judge made was satisfied by a program in which nothing was ever shared.
  const m = LOCKS_MISSION;
  const hollow = 'shared counter = 0\nlock m\nthread A:\n    lock(m)\n    a = counter\n    a = a + 2\n    counter = a\n    unlock(m)\nthread B:\n    b = 0\n';
  assert.deepEqual(explore(prog(hollow)).outcomes.map((o) => o.text), ['counter = 2'], 'the dodge does end at 2, which is why the ending alone cannot judge it');
  const l = new ShmLab('locks');
  load(l, hollow); l.check();
  assert.equal(ticks(m, l), 0);
  assert.match(why(m, l), /A adds 2 to the counter when it runs with nobody else moving/);
  // B reading the counter, or writing back what it read, is still not adding to it.
  load(l, hollow.replace('    b = 0\n', '    lock(m)\n    b = counter\n    counter = b\n    unlock(m)\n')); l.check();
  assert.equal(ticks(m, l), 0);
  assert.match(why(m, l), /A adds 2 to the counter/);
  // The same hole in the step with no lock.
  load(l, LOCKED); l.check(); step(l, 'A');
  l.loadPreset('spin'); step(l, 'A B B B');
  load(l, 'shared counter = 0\nthread A:\n    atomic_add(counter, 2)\nthread B:\n    b = 0\n'); l.check();
  assert.equal(ticks(m, l), 3);
  assert.match(why(m, l), /A adds 2 to the counter/);
  load(l, ATOMIC); l.check();
  assert.equal(ticks(m, l), 4, 'and the honest answer still passes');
});

// ---- deadlock ------------------------------------------------------------------

test('deadlock mission, played through', () => {
  const m = DEADLOCK_MISSION, l = new ShmLab('deadlock');
  step(l, 'T1 T2');
  assert.equal(l.status, 'deadlock');
  assert.equal(l.moves().length, 0);
  assert.equal(ticks(m, l), 1);
  l.check();
  assert.equal(ticks(m, l), 2);
  assert.match(why(m, l), /as it came/);
  load(l, TRANSFER_ORDERED);
  l.check();
  assert.equal(ticks(m, l), 3);
  l.loadPreset('philosophers');
  l.check();
  assert.equal(ticks(m, l), 3);
  load(l, PHIL_ORDERED);
  l.check();
  assert.equal(ticks(m, l), 4);
  l.loadPreset('polite');
  step(l, 'T1 T2 T1 T2 T1 T2 T1 T2 T1 T2 T1');
  assert.equal(ticks(m, l), 4);
  step(l, 'T2');
  assert.equal(ticks(m, l), 5);
});

test('deadlock mission: a run that finishes is not stepping into the deadlock', () => {
  const m = DEADLOCK_MISSION, l = new ShmLab('deadlock');
  step(l, 'T1 T1 T1 T1 T1 T1 T1 T1 T2 T2 T2 T2 T2 T2 T2 T2');
  assert.equal(l.status, 'finished');
  assert.equal(ticks(m, l), 0);
});

test('deadlock mission: wrong repairs are refused, each with its reason', () => {
  const m = DEADLOCK_MISSION;
  const tryIt = (src: string, re: RegExp, at = 2) => {
    const l = new ShmLab('deadlock');
    step(l, 'T1 T2'); l.check();
    if (at === 3) { load(l, TRANSFER_ORDERED); l.check(); }
    load(l, src);
    l.check();
    assert.equal(ticks(m, l), at, src);
    assert.match(why(m, l), re, src);
  };
  // No locks: nothing sticks, and the balances come out wrong.
  tryIt(TRANSFER.split('\n').filter((x) => !/^\s*(un)?lock\(/.test(x)).join('\n'), /no longer takes lock a/);
  // Swapping the unlocks changes nothing that matters.
  tryIt(TRANSFER.replace('    unlock(a)\n    unlock(b)', '    unlock(b)\n    unlock(a)'), /gets stuck/);
  // One lock for T2 only.
  tryIt(TRANSFER.replace('    lock(b)\n    lock(a)\n    x = bob', '    lock(a)\n    x = bob').replace('    unlock(a)\n    unlock(b)\n', '    unlock(a)\n'), /T2 no longer takes lock b/);
  // Writing the balances as constants, in the right lock order.
  tryIt(TRANSFER_ORDERED.replace('alice = x - 10', 'alice = 110').replace('bob = y + 10', 'bob = 90').replace('bob = x - 20', 'bob = 90').replace('alice = y + 20', 'alice = 110'), /other starting balances/);
  // Philosophers: one big fork for everyone.
  tryIt('shared meals = 0\nlock fork1, fork2, fork3\nthread P1:\n    lock(fork1)\n    atomic_add(meals, 1)\n    unlock(fork1)\nthread P2:\n    lock(fork1)\n    atomic_add(meals, 1)\n    unlock(fork1)\nthread P3:\n    lock(fork1)\n    atomic_add(meals, 1)\n    unlock(fork1)\n', /P1 should still pick up fork1 and fork2/, 3);
});

test('deadlock mission: letting go of the first lock before taking the second also passes, and the lesson says what it costs', () => {
  // Breaking hold-and-wait is a real repair. T2 here never holds two locks at once.
  const src = TRANSFER.replace('    lock(b)\n    lock(a)\n    x = bob\n    bob = x - 20\n    y = alice\n    alice = y + 20\n    unlock(a)\n    unlock(b)', '    lock(b)\n    x = bob\n    bob = x - 20\n    unlock(b)\n    lock(a)\n    y = alice\n    alice = y + 20\n    unlock(a)');
  assert.notEqual(src, TRANSFER);
  const l = new ShmLab('deadlock');
  step(l, 'T1 T2'); l.check(); load(l, src); l.check();
  assert.equal(ticks(DEADLOCK_MISSION, l), 3);
});

// ---- the bounded queue -----------------------------------------------------------

test('queue mission, played through with two conditions', () => {
  const m = QUEUE_MISSION, l = new ShmLab('queue');
  const r = l.check();
  assert.equal(ticks(m, l), 0, 'checking is not yet replaying');
  replayRow(l, (_t, kind) => kind === 'finished');
  assert.equal(ticks(m, l), 0, 'a run that finishes is not the error');
  replayRow(l, (_t, kind) => kind === 'crashed');
  assert.equal(l.status, 'crashed');
  assert.match(l.state.crash!.message, /popped from q, which was empty/);
  assert.equal(ticks(m, l), 1);
  assert.ok(r.outcomes.length === 3);
  load(l, CV_WHILE);
  const w = l.check();
  assert.ok(w.outcomes.some((o) => o.kind === 'deadlock') && !w.outcomes.some((o) => o.kind === 'crashed'));
  assert.equal(ticks(m, l), 2);
  assert.match(why(m, l), /gets stuck: .*asleep on changed/);
  load(l, CV_TWO);
  l.check();
  assert.equal(ticks(m, l), 3);
  l.loadPreset('sem-swapped');
  l.check();
  assert.equal(ticks(m, l), 3);
  assert.match(why(m, l), /gets stuck/);
  load(l, SEM_FIXED);
  l.check();
  assert.equal(ticks(m, l), 4);
});

test('queue mission: broadcast is accepted too, and going straight to the full repair ticks both steps', () => {
  const m = QUEUE_MISSION, l = new ShmLab('queue');
  l.check(); replayRow(l, (_t, kind) => kind === 'crashed');
  load(l, CV_BROADCAST);
  l.check();
  assert.equal(ticks(m, l), 3);
});

test('the sleep nobody wakes from can be stepped into, with the lab waking the longest sleeper', () => {
  const l = new ShmLab('queue');
  load(l, CV_WHILE);
  // Both consumers sleep. P fills the queue and wakes C1, then goes round and sleeps on the full queue.
  // C1 empties it and its signal wakes C2, not P. C2 finds nothing and sleeps. Everyone is asleep.
  step(l, 'C1 C1 C1  C2 C2 C2  P P P P P P  P P P P  C1 C1 C1 C1 C1  C2 C2 C2');
  assert.equal(l.status, 'deadlock');
  assert.match(l.log.at(-1)!.k === 'end' ? (l.log.at(-1) as { detail: string }).detail : '', /P is asleep on changed.*C2 is asleep on changed/);
});

test('queue mission: wrong repairs are refused, each with its reason', () => {
  const m = QUEUE_MISSION;
  const tryIt = (src: string, re: RegExp, at: number) => {
    const l = new ShmLab('queue');
    l.check(); replayRow(l, (_t, kind) => kind === 'crashed');
    if (at >= 2) { load(l, CV_WHILE); l.check(); }
    if (at >= 3) { load(l, CV_TWO); l.check(); l.loadPreset('sem-swapped'); l.check(); }
    load(l, src);
    l.check();
    assert.equal(ticks(m, l), at, src);
    assert.match(why(m, l), re, src);
  };
  // Only two of the three ifs changed.
  tryIt(CV_WHILE.replace('    while len(q) == 0:\n        wait(changed, m)\n    y', '    if len(q) == 0:\n        wait(changed, m)\n    y'), /still an "if" in front of a wait/, 1);
  // Two conditions with the signals crossed: each side wakes its own kind.
  tryIt(CV_TWO.replaceAll('signal(not_full)', 'signal(not_empty)'), /gets stuck/, 2);
  // Dropping a consumer.
  tryIt(CV_WHILE.slice(0, CV_WHILE.indexOf('thread C2:')), /one producer, two consumers|Keep the one producer and both consumers/, 1);
  // Semaphores: loading the other, already correct program is not repairing this one.
  tryIt(source('queue', 'sem'), /Keep both producers and the consumer/, 3);
  // Semaphores: removing the mutex and a producer.
  tryIt(source('queue', 'sem-swapped').replace('    sem_wait(mutex)\n    sem_wait(slots)\n    push(q, 8)\n    sem_post(mutex)\n    sem_post(items)', '    x2 = 0'), /Keep both producers/, 3);
});

test('queue mission: a bigger queue is not a repair, in the condition step or the semaphore step', () => {
  // Review finding C1-17. Step 3 passed with "queue q[2]" and P testing "len(q) == 2": with two
  // items and room for two the producer never sleeps, so the misdirected signal that is still in
  // the program has no wrong sleeper to reach. Step 4 passed with "queue q[2]" and "slots = 2",
  // leaving P2 taking the mutex before the slot. Neither judge looked at the queue's size.
  const m = QUEUE_MISSION;
  const upTo = (n: number) => {
    const l = new ShmLab('queue');
    l.check(); replayRow(l, (_t, kind) => kind === 'crashed');
    load(l, CV_WHILE); l.check();
    if (n >= 3) { load(l, CV_TWO); l.check(); l.loadPreset('sem-swapped'); l.check(); }
    return l;
  };
  const roomy = CV_WHILE.replace('queue q[1]', 'queue q[2]').replace('while len(q) == 1', 'while len(q) == 2');
  assert.notEqual(roomy, CV_WHILE);
  const r3 = explore(prog(roomy));
  assert.ok(r3.complete && r3.outcomes.every((o) => o.kind === 'finished'), 'the dodge does finish in every schedule, which is why the judge has to look at the size');
  let l = upTo(2);
  load(l, roomy); l.check();
  assert.equal(ticks(m, l), 2);
  assert.match(why(m, l), /Keep the queue at one place/);

  const roomySem = SEM_SWAPPED.replace('queue q[1]', 'queue q[2]').replace('semaphore slots = 1', 'semaphore slots = 2');
  const r4 = explore(prog(roomySem));
  assert.ok(r4.complete && r4.outcomes.every((o) => o.kind === 'finished'));
  assert.ok(roomySem.includes('    sem_wait(mutex)\n    sem_wait(slots)\n    push(q, 8)'), 'the two lines are still in the wrong order');
  l = upTo(3);
  load(l, roomySem); l.check();
  assert.equal(ticks(m, l), 3);
  assert.match(why(m, l), /Keep the queue at one place/);
  // More slots than places is caught by the queue itself: two pushes into one place.
  load(l, SEM_SWAPPED.replace('semaphore slots = 1', 'semaphore slots = 2')); l.check();
  assert.equal(ticks(m, l), 3);
  assert.match(why(m, l), /already full/);
  // Found while fixing C1-17: taking the mutex out of P2 altogether also passed, because in the
  // lab a push is one step and cannot be corrupted. The step is "swap two lines", not "drop the lock".
  const bare = SEM_SWAPPED.replace('    sem_wait(mutex)\n    sem_wait(slots)\n    push(q, 8)\n    sem_post(mutex)\n', '    sem_wait(slots)\n    push(q, 8)\n');
  assert.notEqual(bare, SEM_SWAPPED);
  assert.ok(explore(prog(bare)).outcomes.every((o) => o.kind === 'finished'));
  load(l, bare); l.check();
  assert.equal(ticks(m, l), 3);
  assert.match(why(m, l), /P2 no longer waits on two semaphores/);
  load(l, SEM_FIXED); l.check();
  assert.equal(ticks(m, l), 4, 'and the honest answer still passes');
});

// ---- store buffers -------------------------------------------------------------

test('order mission, played through', () => {
  const m = ORDER_MISSION, l = new ShmLab('order');
  const direct = l.check();
  assert.equal(direct.outcomes.length, 3);
  assert.equal(ticks(m, l), 1);
  // With writes landing at once, no order of the four steps gives 0 and 0.
  step(l, 'A B A B');
  assert.equal(ticks(m, l), 1);
  l.loadPreset('sb-tso');
  step(l, 'A A B B');
  assert.equal(l.status, 'running', 'two writes are still buffered');
  assert.equal(ticks(m, l), 1);
  step(l, 'A~ B~');
  assert.equal(l.status, 'finished');
  assert.equal(ticks(m, l), 2);
  assert.equal(l.check().outcomes.length, 4);
  assert.equal(ticks(m, l), 3);
  load(l, SB_FENCED);
  assert.equal(l.check().outcomes.length, 3);
  assert.equal(ticks(m, l), 4);
  l.loadPreset('flags');
  l.check();
  assert.equal(ticks(m, l), 5);
});

test('order mission: wrong repairs are refused, each with its reason', () => {
  const m = ORDER_MISSION;
  const tryIt = (src: string, re: RegExp) => {
    const l = new ShmLab('order');
    l.check(); l.loadPreset('sb-tso'); step(l, 'A A B B A~ B~'); l.check();
    load(l, src);
    l.check();
    assert.equal(ticks(m, l), 3, src);
    assert.match(why(m, l), re, src);
  };
  tryIt(SB_ONE_FENCE, /still ends with r1 = 0 and r2 = 0/);
  tryIt(SB_TSO.replace('memory tso', 'memory direct'), /Keep "memory tso"/);
  // A fence after the read is too late.
  tryIt(SB_TSO.replace('    r1 = y\n', '    r1 = y\n    fence()\n').replace('    r2 = x\n', '    r2 = x\n    fence()\n'), /still ends with r1 = 0 and r2 = 0/);
  // Not reading at all.
  tryIt(SB_TSO.replace('    r1 = y\n', '    r1 = 1\n').replace('    r2 = x\n', '    r2 = 1\n'), /Each thread should still write its own variable and then read the other/);
  // Dropping a write: x stays 0.
  tryIt(SB_TSO.replace('    x = 1\n', '    r1 = 5\n'), /ends with x = 0, not 1/);
});

test('order mission: one lock that both threads take round their writes is accepted as a repair', () => {
  // Sound on real x86 too, even with a lock released by a plain write: the second thread cannot
  // take the lock until the first one's release has reached memory, and the store buffer is first
  // in, first out, so the first one's write to x or y is in memory by then.
  const src = SB_TSO.replace('watch r1, r2', 'watch r1, r2\nlock m').replace('    x = 1\n    r1 = y\n', '    lock(m)\n    x = 1\n    unlock(m)\n    r1 = y\n').replace('    y = 1\n    r2 = x\n', '    lock(m)\n    y = 1\n    unlock(m)\n    r2 = x\n');
  const l = new ShmLab('order');
  l.check(); l.loadPreset('sb-tso'); step(l, 'A A B B A~ B~'); l.check();
  load(l, src); l.check();
  assert.equal(ticks(ORDER_MISSION, l), 4);
});

test('order mission: a different lock round each write is refused, because only the unlock of this lab makes it look like a repair', () => {
  // Review finding C1-23: the fence step accepted thread A using lock m and thread B using lock n.
  // That is the "a lock each is no lock" mistake of the locks lesson, and it passed only because
  // every unlock in the lab empties the store buffer, which a real unlock need not do.
  const m = ORDER_MISSION;
  const tryIt = (src: string) => {
    const l = new ShmLab('order');
    l.check(); l.loadPreset('sb-tso'); step(l, 'A A B B A~ B~'); l.check();
    load(l, src); l.check();
    assert.equal(ticks(m, l), 3, src);
    assert.match(why(m, l), /one lock that both threads take/, src);
  };
  const locked = (a: string, b: string) => SB_TSO.replace('watch r1, r2', 'watch r1, r2\nlock m, n').replace('    x = 1\n    r1 = y\n', `    lock(${a})\n    x = 1\n    unlock(${a})\n    r1 = y\n`).replace('    y = 1\n    r2 = x\n', `    lock(${b})\n    y = 1\n    unlock(${b})\n    r2 = x\n`);
  const two = locked('m', 'n');
  assert.equal(explore(prog(two)).outcomes.length, 3, 'in the lab the dodge does remove the fourth ending, which is why the judge has to look at the locks');
  tryIt(two);
  // A lock in one thread and a fence in the other: the lock is still being used as a fence.
  tryIt(SB_TSO.replace('watch r1, r2', 'watch r1, r2\nlock m').replace('    x = 1\n    r1 = y\n', '    lock(m)\n    x = 1\n    unlock(m)\n    r1 = y\n').replace('    y = 1\n', '    y = 1\n    fence()\n'));

  // The reason, in the lab's own language: a lock each, taken with test_and_set and released by a
  // plain write, as the Linux spinlock in the x86-TSO paper is. Both threads can read 0.
  const plain = (fa: string, fb: string, loop: boolean) => {
    const take = (f: string) => `    got = test_and_set(${f})\n${loop ? `    while got == 1:\n        got = test_and_set(${f})\n` : ''}`;
    return `memory tso\nshared x = 0\nshared y = 0\n${[...new Set([fa, fb])].map((f) => `shared ${f} = 0\n`).join('')}watch r1, r2\n\nthread A:\n${take(fa)}    x = 1\n    ${fa} = 0\n    r1 = y\n\nthread B:\n${take(fb)}    y = 1\n    ${fb} = 0\n    r2 = x\n`;
  };
  const both0 = (src: string) => { const r = explore(prog(src)); assert.ok(r.complete); return r.outcomes.some((o) => /r1 = 0, r2 = 0$/.test(o.text)); };
  assert.equal(both0(plain('fa', 'fb', false)), true, 'a lock each, released by a plain write, lets both read 0');
  assert.equal(both0(plain('f', 'f', true)), false, 'one shared lock released by a plain write does not');
});

test('the lab keeps the word deadlock for a circle of lock-waits, and calls any other stuck state stuck', () => {
  // Review finding C1-16: the page said "this is a deadlock" for every state in which nothing could
  // move, including a thread waiting for a lock whose holder had finished and a parent waiting on a
  // semaphore nobody would post. The deadlock lesson defines the word by a circular wait.
  const stuckAfter = (src: string, names: string) => {
    const p = prog(src);
    let s = initial(p);
    for (const n of names.trim().split(/\s+/)) s = apply(p, s, { t: p.threads.findIndex((x) => x.name === n), kind: 'step' }).state;
    assert.equal(status(p, s), 'deadlock', 'nothing can move');
    return { circle: waitCircle(p, s)?.map((t) => p.threads[t].name).sort() ?? null, says: stuckSentence(p, s) };
  };
  const transfer = stuckAfter(TRANSFER, 'T1 T2');
  assert.deepEqual(transfer.circle, ['T1', 'T2']);
  assert.match(transfer.says, /this is a deadlock\.$/);
  const phil = stuckAfter(source('deadlock', 'philosophers'), 'P1 P2 P3');
  assert.deepEqual(phil.circle, ['P1', 'P2', 'P3']);
  const self = stuckAfter(source('locks', 'twice'), 'A A');
  assert.deepEqual(self.circle, ['A'], 'a thread waiting for itself is a circle of one');
  assert.match(self.says, /this is a deadlock\.$/);
  // No circle: the holder has finished without unlocking.
  const forgot = stuckAfter(LOCKED.replace('    counter = a\n    unlock(m)\n', '    counter = a\n'), 'A A A A');
  assert.equal(forgot.circle, null);
  assert.match(forgot.says, /stuck for good\.$/);
  assert.doesNotMatch(forgot.says, /deadlock/);
  // No circle: a parent waiting for a post that nobody is left to make.
  const join = source('queue', 'join');
  assert.notEqual(join.replace('    sem_post(done)\n', ''), join);
  const orphan = stuckAfter(join.replace('    sem_post(done)\n', ''), 'worker');
  assert.equal(orphan.circle, null);
  assert.doesNotMatch(orphan.says, /deadlock/);
  // No circle the lab can see: everyone asleep on a condition.
  const asleep = stuckAfter(CV_WHILE, 'C1 C1 C1  C2 C2 C2  P P P P P P  P P P P  C1 C1 C1 C1 C1  C2 C2 C2');
  assert.equal(asleep.circle, null);
  assert.doesNotMatch(asleep.says, /deadlock/);
});

// ---- the lab object ------------------------------------------------------------

test('a program that does not parse leaves the loaded one in place and reports the line', () => {
  const l = new ShmLab('race');
  step(l, 'A');
  assert.equal(l.load('shared counter = 0\nthread A:\n    counter = counter + 1\n'), false);
  assert.equal(l.error!.line, 3);
  assert.equal(l.preset, 'counter');
  assert.equal(l.trace.length, 1, 'the run in progress is untouched');
  assert.ok(l.load(source('race', 'counter') + '\n\n'));
  assert.equal(l.error, null);
  assert.equal(l.preset, 'counter', 'trailing blank lines do not make it a different program');
});

test('undo walks a run back one step at a time to the start', () => {
  const l = new ShmLab('race');
  step(l, 'A B A');
  assert.equal(l.scheduleText(), 'A B A');
  assert.ok(l.undo());
  assert.equal(l.scheduleText(), 'A B');
  assert.ok(l.undo() && l.undo());
  assert.equal(l.undo(), false);
  assert.equal(l.state.shared[0], 0);
});

// The five shared-memory missions. Every step reads the lab's log: what the learner stepped
// through and what an exhaustive check found for the program they wrote. A repair is never
// judged by its text. It is judged by searching every schedule of it for the failure, from
// two different starting values, so that a program which writes the expected answer as a
// constant, or deletes the work, does not pass. Played in tests/concurrency-a-missions.test.ts.

import type { Mission } from '../missions.ts';
import { uses, type Program } from './shm-lang.ts';
import { explore, type Report } from './shm-explore.ts';
import type { LabEvent, ShmLab } from './shm-lab.ts';
import { actions, apply, blocked, initial } from './shm-vm.ts';

type Check = Extract<LabEvent, { k: 'check' }>;
type End = Extract<LabEvent, { k: 'end' }>;
type Verdict = { ok: boolean; why: string };
const yes: Verdict = { ok: true, why: '' };
const no = (why: string): Verdict => ({ ok: false, why });

const checks = (l: ShmLab) => l.log.filter((e): e is Check => e.k === 'check');
const ends = (l: ShmLab) => l.log.filter((e): e is End => e.k === 'end');
const lastCheck = (l: ShmLab) => checks(l).at(-1);
const moments = (l: ShmLab, what: 'blocked' | 'revisit', when: (p: Program) => boolean) => l.log.filter((e) => e.k === 'moment' && e.what === what && when(e.program)).length;
const val = (o: { values: { name: string; value: string }[] }, name: string) => o.values.find((v) => v.name === name)?.value;

/** Every schedule finishes, and every one of them ends with exactly these values. */
function always(r: Report, want: Record<string, string>): Verdict {
  if (!r.complete) return no('This program has too many states for the page to check them all, so the check proves nothing. Make it smaller.');
  const stuck = r.outcomes.find((o) => o.kind === 'deadlock');
  if (stuck) return no(`A schedule gets stuck: ${stuck.detail}. Replay it from the results.`);
  const crash = r.outcomes.find((o) => o.kind === 'crashed');
  if (crash) return no(`A schedule stops with an error: ${crash.detail} Replay it from the results.`);
  for (const o of r.outcomes) for (const [name, value] of Object.entries(want)) {
    const got = val(o, name);
    if (got === undefined) return no(`The program no longer has ${name}.`);
    if (got !== value) return no(`A schedule ends with ${name} = ${got}, not ${value}. Replay it from the results and find the gap another thread got into.`);
  }
  return r.outcomes.length ? yes : no('No schedule reaches an end.');
}

// Judging explores the program a second time from other starting values. Cached, because
// the mission panel asks again after every click.
const cache = new Map<string, Verdict>();
const judged = (name: string, e: Check | undefined, f: (e: Check) => Verdict): Verdict => {
  if (!e) return no('Press "Check every schedule" on your program. The mission reads what the check finds.');
  const k = `${name}\n${e.source}`;
  let v = cache.get(k);
  if (!v) { v = f(e); cache.set(k, v); }
  return v;
};
const changed = (e: Check, what: string): Verdict | null => (e.preset ? no(`That check was of the program as it came. ${what}, press Load, then check.`) : null);

const shared = (p: Program, ...names: string[]) => names.every((n) => p.shared.some((v) => v.name === n));

/**
 * What one shared variable holds after thread `t` has run to its end with no other thread ever
 * scheduled, or null if it cannot finish that way. The endings of the whole program cannot tell
 * "each thread adds 1" from "one thread adds 2 and the other is an empty shell": both end at 2
 * from 0 and at 7 from 5. Running each thread with nobody else moving can.
 */
function alone(p: Program, t: number, name: string, init: Record<string, number>): number | null {
  let s = initial(p, init);
  // 400 steps is far past anything the 40-line limit allows a thread that is not looping for ever.
  for (let n = 0; n < 400 && blocked(p, s, t).kind !== 'done'; n++) {
    if (!actions(p, s).some((a) => a.t === t && a.kind === 'step')) return null;
    s = apply(p, s, { t, kind: 'step' }).state;
  }
  if (blocked(p, s, t).kind !== 'done') return null;
  // Under "memory tso" its last writes may still be in its buffer.
  while (s.threads[t].buf.length) s = apply(p, s, { t, kind: 'flush' }).state;
  return s.shared[p.shared.findIndex((v) => v.name === name)];
}

export function judgeCounter(e: Check | undefined, mode: 'lock' | 'atomic'): Verdict {
  return judged(`counter-${mode}`, e, (c) => {
    const p = c.program;
    if (!shared(p, 'counter')) return no('This mission is about the program with the shared counter. Load "Counter with no lock" and change that.');
    const stale = changed(c, mode === 'lock' ? 'Add a lock to it' : 'Change each thread to one atomic_add');
    if (stale) return stale;
    if (p.threads.length !== 2) return no('Keep both threads: the point is that two of them add 1 each.');
    if (mode === 'lock') {
      if (uses(p, 'atomic_add', 'cas', 'tas', 'semwait')) return no('This step is about a lock: use lock(m) and unlock(m). atomic_add comes later.');
      if (!uses(p, 'lock')) return no('There is no lock(m) in the program yet.');
    } else {
      if (uses(p, 'lock', 'trylock', 'tas', 'semwait')) return no('This step is the version with no lock at all. Take the lock out and use atomic_add(counter, 1).');
      if (!uses(p, 'atomic_add', 'cas')) return no('Use atomic_add(counter, 1) in each thread.');
    }
    const first = always(c.report, { counter: '2' });
    if (!first.ok) return first;
    // From 5 it must end at 7. A program that writes "counter = 2" passes the first test and fails this one.
    const again = always(explore(p, { init: { counter: 5 } }), { counter: '7' });
    if (!again.ok) return no('Started from 0 it ends at 2, but started from 5 it does not end at 7. Each thread should add 1 to whatever is there.');
    // Both threads must do their own share. Without this, one thread adding 2 beside a thread
    // that does nothing passed: the lock was there and nothing was shared for it to protect.
    for (let t = 0; t < p.threads.length; t++) {
      const got = alone(p, t, 'counter', { counter: 5 });
      if (got === null) return no(`${p.threads[t].name} can't reach its end with nobody else moving. Each thread should be able to add its 1 whether or not the other has started.`);
      if (got !== 6) return no(`${p.threads[t].name} adds ${got - 5} to the counter when it runs with nobody else moving. Each of the two threads should add exactly 1: the point is that they share the counter.`);
    }
    return yes;
  });
}

const locksTaken = (p: Program, t: number) => p.threads[t].code.flatMap((c) => (c.op === 'lock' ? [p.locks[c.m]] : []));

export function judgeTransfer(e: Check | undefined): Verdict {
  return judged('transfer', e, (c) => {
    const p = c.program;
    if (!shared(p, 'alice', 'bob')) return no('This step is about the two transfers. Load "Two transfers, two locks" and change that.');
    const stale = changed(c, 'Change the order T2 takes its locks in');
    if (stale) return stale;
    if (p.threads.length !== 2) return no('Keep both transfers.');
    for (let t = 0; t < 2; t++) for (const lock of ['a', 'b']) if (!locksTaken(p, t).includes(lock)) return no(`${p.threads[t].name} no longer takes lock ${lock}. Each transfer changes both accounts, so it needs both locks. Change the order, not the locks.`);
    const first = always(c.report, { alice: '110', bob: '90' });
    if (!first.ok) return first;
    const again = always(explore(p, { init: { alice: 7, bob: 50 } }), { alice: '17', bob: '40' });
    return again.ok ? yes : no('From 100 and 100 the money adds up, but from other starting balances it does not. Each transfer should move its amount, whatever the balances are.');
  });
}

export function judgePhilosophers(e: Check | undefined): Verdict {
  return judged('philosophers', e, (c) => {
    const p = c.program;
    if (!shared(p, 'meals') || p.locks.length !== 3) return no('This step is about the three philosophers and their three forks. Load "Three philosophers".');
    const stale = changed(c, 'Change the order one philosopher picks up their forks in');
    if (stale) return stale;
    if (p.threads.length !== 3) return no('Keep all three philosophers at the table.');
    // Each still needs their own two forks: P1 has 1 and 2, P2 has 2 and 3, P3 has 3 and 1.
    const want = [['fork1', 'fork2'], ['fork2', 'fork3'], ['fork1', 'fork3']];
    for (let t = 0; t < 3; t++) {
      const got = [...new Set(locksTaken(p, t))].sort();
      if (got.join() !== want[t].join()) return no(`${p.threads[t].name} should still pick up ${want[t].join(' and ')}, their own two forks. Only the order may change.`);
    }
    const first = always(c.report, { meals: '3' });
    if (!first.ok) return first;
    return always(explore(p, { init: { meals: 10 } }), { meals: '13' });
  });
}

const ifGuardsWait = (p: Program) => p.threads.some((t) => t.code.some((c, i) => c.op === 'branch' && c.kind === 'if' && t.code[i + 1]?.op === 'wait'));
const pushers = (p: Program) => p.threads.filter((t) => t.code.some((c) => c.op === 'push')).length;
const poppers = (p: Program) => p.threads.filter((t) => t.code.some((c) => c.op === 'pop')).length;

/** Step 2 of the queue mission: `while` in, crash gone, and the check has found the sleep nobody wakes from. */
export function judgeWhile(e: Check | undefined): Verdict {
  return judged('queue-while', e, (c) => {
    const p = c.program;
    if (!uses(p, 'wait') || p.threads.length !== 3) return no('This step is about the first program: one producer, two consumers, one condition. Change its "if" lines to "while".');
    if (ifGuardsWait(p)) return no('There is still an "if" in front of a wait(). Change every one of them to "while".');
    if (c.report.outcomes.some((o) => o.kind === 'crashed')) return no('A schedule still stops with an error. Replay it from the results.');
    return yes;
  });
}

export function judgeQueue(e: Check | undefined): Verdict {
  return judged('queue-cv', e, (c) => {
    const p = c.program;
    if (!uses(p, 'wait')) return no('This step is about the version with a lock and condition variables.');
    if (p.threads.length !== 3 || pushers(p) !== 1 || poppers(p) !== 2) return no('Keep the one producer and both consumers. A queue with one consumer hides the bug instead of fixing it.');
    if (ifGuardsWait(p)) return no('There is still an "if" in front of a wait().');
    if (!onePlace(p)) return no(ROOMY);
    return always(c.report, { q: '[]' });
  });
}

// With room for both items the producer never sleeps, so a signal has no wrong sleeper to reach
// and every schedule finishes with the misdirected signal still in the program. The same goes
// for the semaphore step: two places and two slots, and a producer asleep on the mutex is never
// seen. A judge that only reads the endings takes both for repairs.
const onePlace = (p: Program) => p.queues.length === 1 && p.queues[0].cap === 1;
const ROOMY = 'Keep the queue at one place: "queue q[1]". A bigger queue hides the bug until there is more to carry, and it is still in the program.';
const semsWaited = (p: Program, t: number) => new Set(p.threads[t].code.flatMap((c) => (c.op === 'semwait' ? [c.s] : []))).size;

export function judgeSemaphores(e: Check | undefined): Verdict {
  return judged('queue-sem', e, (c) => {
    const p = c.program;
    if (!uses(p, 'semwait') || uses(p, 'wait', 'lock')) return no('This step is about the semaphore version. Load "Two producers, two lines swapped".');
    if (pushers(p) !== 2 || poppers(p) !== 1) return no('Keep both producers and the consumer. Load "Two producers, two lines swapped" and change only the order of two lines.');
    if (!onePlace(p)) return no(ROOMY);
    // Every thread waits for its count and for the mutex. In the lab a push is one step, so a
    // producer with no mutex at all finishes in every schedule; in a real queue it would not be safe.
    for (let t = 0; t < p.threads.length; t++) if (semsWaited(p, t) < 2) return no(`${p.threads[t].name} no longer waits on two semaphores: one that counts (slots or items) and the mutex round the queue. In this lab a push is one step, so the check can't see what dropping the mutex would break. Change only the order of two lines.`);
    return always(c.report, { q: '[]' });
  });
}

export function judgeFence(e: Check | undefined): Verdict {
  return judged('fence', e, (c) => {
    const p = c.program;
    if (!shared(p, 'x', 'y') || !p.watch.some((w) => w.name === 'r1') || !p.watch.some((w) => w.name === 'r2')) return no('This step is about the two-thread program with x, y, r1 and r2. Load "The same, with store buffers".');
    if (!p.tso) return no('Keep "memory tso". Switching the store buffers off isn\'t something you can do to a real processor.');
    if (p.threads.length !== 2) return no('Keep both threads.');
    const r = c.report;
    const base = always(r, { x: '1', y: '1' });
    if (!base.ok) return base;
    if (r.outcomes.some((o) => val(o, 'r1') === '0' && val(o, 'r2') === '0')) return no('Some schedule still ends with r1 = 0 and r2 = 0. Replay it. Each thread\'s write has to be in memory before that thread reads.');
    // In this lab every unlock empties the store buffer, so "lock(m) x = 1 unlock(m)" in one thread
    // and the same with lock n in the other removes the fourth ending here. On a lock that releases
    // with a plain write (the Linux spinlock in the x86-TSO paper) it does not: the release waits
    // in the buffer behind x = 1 and both threads still read 0. One lock that BOTH threads take is
    // sound either way, because the second can't get in until the first one's release, and so
    // everything buffered before it, has reached memory. So locks are accepted only in that form.
    if (uses(p, 'lock', 'unlock', 'trylock', 'wait')) {
      const per = p.threads.map((t) => new Set(t.code.flatMap((i) => (i.op === 'lock' || i.op === 'unlock' || i.op === 'trylock' || i.op === 'wait' ? [i.m] : []))));
      if (new Set(per.flatMap((s) => [...s])).size !== 1 || per.some((s) => s.size === 0)) return no('In this lab an unlock empties the store buffer, so a lock of its own round each write looks like a repair. On a real processor an unlock can be an ordinary write that waits in the buffer like any other, and then both threads can still read 0. Use fence() after each write, or one lock that both threads take.');
    }
    // The three endings that writes landing at once allow, and all three: a thread that sets
    // r1 = 1 instead of reading y loses "r1 = 0", so a program that never reads is not a repair.
    const pairs = [...new Set(r.outcomes.map((o) => `${val(o, 'r1')},${val(o, 'r2')}`))].sort().join(' ');
    return pairs === '0,1 1,0 1,1' ? yes : no('Each thread should still write its own variable and then read the other one. With that, three endings stay possible: one thread sees the other\'s write, or the other way round, or both do.');
  });
}

const endOn = (l: ShmLab, f: (e: End) => boolean) => ends(l).some(f);
const checked = (l: ShmLab, preset: string) => checks(l).some((e) => e.preset === preset);
const lastEnd = (l: ShmLab) => ends(l).at(-1);

export const RACE_MISSION: Mission<ShmLab> = {
  id: 'conc-race-lab', title: 'Lose an update on purpose', xp: 60, setup: () => { throw new Error('the lab makes its own state'); },
  steps: [
    { text: 'You are the scheduler. Run all of thread A, then all of thread B, and read the counter', hint: 'Step A three times, then Step B three times', done: (l) => endOn(l, (e) => e.preset === 'counter' && e.manual && e.values === 'counter = 2') },
    {
      text: 'Start again. Both threads still do all three of their steps. Choose the order so the counter ends at 1', hint: 'Restart, then let B read before A has written: A, B, A, B, A, B',
      done: (l) => endOn(l, (e) => e.preset === 'counter' && e.manual && e.values === 'counter = 1'),
      why: (l) => (lastEnd(l)?.values === 'counter = 2' && lastEnd(l)?.manual ? 'That order ended at 2. Restart, and let one thread read the counter before the other has written it.' : lastEnd(l) && !lastEnd(l)!.manual ? 'That run was not stepped by you. Restart and choose each step yourself.' : ''),
    },
    { text: 'Press "Check every schedule" and read how many of the 20 orders lose an update', hint: 'Load "Two threads, one counter" and press Check every schedule', done: (l) => checked(l, 'counter') },
    { text: 'Load "Two rounds each": four additions in all. Find a schedule that ends at 2, the lowest it can go', hint: 'Check every schedule, press Replay on the row that ends at 2, then use Back to read it step by step', done: (l) => endOn(l, (e) => e.preset === 'twice' && e.values === 'counter = 2') },
    { text: 'Load "A counter each" and check every schedule. Read how many outcomes there are', hint: 'Choose it in the Program list, then Check every schedule', done: (l) => checked(l, 'separate') },
  ],
  debrief: 'Nothing was broken in either thread. Each did read, add, write, exactly as written, and the answer still depended on the order the steps happened to run in. That is a race condition. Of the 20 possible orders of those six steps only 2 give the right answer, the two where one thread finishes before the other starts. With two rounds each, the counter can end as low as 2 after four additions. And the two threads with a counter each had one outcome in all 20 orders, because steps that touch different things can be swapped without changing anything. Counting orders is not the same as measuring how often it goes wrong on a real machine, where a thread usually runs many steps in a row. That is what makes real races rare, and rare is what makes them hard to find by testing.',
};

export const LOCKS_MISSION: Mission<ShmLab> = {
  id: 'conc-locks-lab', title: 'Make it 2 in every schedule', xp: 70, setup: () => { throw new Error('the lab makes its own state'); },
  steps: [
    { text: 'Add a lock to the counter program so that every schedule ends at 2. Load your version, then check every schedule', hint: 'Add a line "lock m" under the first line. In each thread put lock(m) before the read and unlock(m) after the write. Press Load, then Check every schedule', done: (l) => checks(l).some((e) => judgeCounter(e, 'lock').ok), why: (l) => judgeCounter(lastCheck(l), 'lock').why },
    { text: 'Now see what the lock costs. With your locked program loaded, step until one thread is stuck waiting for the other', hint: 'Step A once so it holds the lock, then try to step B', done: (l) => moments(l, 'blocked', (p) => uses(p, 'lock') && p.shared.some((v) => v.name === 'counter')) > 0 },
    { text: 'Load "Spin lock from test_and_set". Let A take the flag, then step B round its loop until the lab says it is back where it was', hint: 'Step A once. Then Step B three times', done: (l) => moments(l, 'revisit', (p) => uses(p, 'tas')) > 0 },
    { text: 'Go back to the counter with no lock and repair it with no lock at all: one atomic_add in each thread. Load it and check', hint: 'Each thread becomes the single line atomic_add(counter, 1)', done: (l) => checks(l).some((e) => judgeCounter(e, 'atomic').ok), why: (l) => (lastCheck(l)?.program.shared.some((v) => v.name === 'counter') ? judgeCounter(lastCheck(l), 'atomic').why : '') },
    { text: 'Load "One thread, the same lock twice" and step it until it can go no further', hint: 'Step A twice', done: (l) => endOn(l, (e) => e.preset === 'twice' && e.status === 'deadlock') },
  ],
  debrief: 'A lock turns three steps into one as far as every other thread is concerned: nobody else can get between the read and the write. Your check went from 2 good schedules out of 20 to all of them. The price is waiting. One thread stood still while the other worked, and with a spin lock it burned steps asking again and again. The atomic add had no lock and no waiting, because the hardware did read, add and write as one step, but that only works when the whole job fits in one instruction. And a thread that asks for a lock it already holds waits for itself for ever, unless the lock is the reentrant kind that counts.',
};

export const DEADLOCK_MISSION: Mission<ShmLab> = {
  id: 'conc-deadlock-lab', title: 'Step into a deadlock, then design it out', xp: 70, setup: () => { throw new Error('the lab makes its own state'); },
  steps: [
    { text: 'Step T1 once, then T2 once. Read who holds what, and who is waiting for what', hint: 'Step T1, then Step T2. Neither can move again', done: (l) => endOn(l, (e) => e.preset === 'transfer' && e.manual && e.status === 'deadlock') },
    { text: 'Check every schedule. Read how many finish and how many get stuck', hint: 'Check every schedule', done: (l) => checked(l, 'transfer') },
    { text: 'Change T2 so both threads take a first and then b. Load it and check: nothing may get stuck, and the money must still add up', hint: 'In T2, swap the lines lock(b) and lock(a). Press Load, then Check every schedule', done: (l) => checks(l).some((e) => judgeTransfer(e).ok), why: (l) => (lastCheck(l) && shared(lastCheck(l)!.program, 'alice', 'bob') ? judgeTransfer(lastCheck(l)).why : '') },
    { text: 'Load "Three philosophers" and check it. Then change one philosopher to pick up their forks in the other order, and check again', hint: 'In P3, swap lock(fork3) and lock(fork1), so P3 takes fork1 first. Then every philosopher takes the lower-numbered fork first', done: (l) => checks(l).some((e) => judgePhilosophers(e).ok), why: (l) => (lastCheck(l) && shared(lastCheck(l)!.program, 'meals') ? judgePhilosophers(lastCheck(l)).why : '') },
    { text: 'Load "Too polite". Nobody here waits while holding a lock. Step it until the lab says the program is back where it was', hint: 'Step T1, T2, T1, T2, and keep alternating: each takes one lock, fails to get the other, and lets go', done: (l) => moments(l, 'revisit', (p) => uses(p, 'trylock')) > 0 },
  ],
  debrief: 'Two steps were enough: each thread held one lock and wanted the other, and neither would let go. Nothing crashed and nothing was wrong with either thread alone. The check found the stuck state without needing luck, and it found none after you made both threads take the locks in one agreed order. With an order, a loop of threads each waiting for the next can\'t form, because someone in the loop would have to be holding a later lock while asking for an earlier one. The polite version never got stuck either, and it could still go round for ever getting nothing done. That is livelock, and the check reported it as a loop.',
};

export const QUEUE_MISSION: Mission<ShmLab> = {
  id: 'conc-queue-lab', title: 'A queue that never breaks and never sticks', xp: 80, setup: () => { throw new Error('the lab makes its own state'); },
  steps: [
    { text: 'Check every schedule of the first program. Replay one that stops with an error, and read the steps that led there', hint: 'Check every schedule, then Replay on a row marked "stopped". Use Back to read it', done: (l) => endOn(l, (e) => e.preset === 'cv-if' && e.status === 'crashed') },
    { text: 'Change every "if" in front of a wait to "while". Load and check: the error is gone. Read what is there instead', hint: 'Three lines change: "if len(q) == 1:" in P and "if len(q) == 0:" in C1 and C2 become "while ..."', done: (l) => checks(l).some((e) => judgeWhile(e).ok), why: (l) => (lastCheck(l) && uses(lastCheck(l)!.program, 'wait') ? judgeWhile(lastCheck(l)).why : '') },
    { text: 'Now stop the sleep nobody wakes from. Use two conditions, one for "not full" and one for "not empty", or wake everyone with broadcast. Check until every schedule finishes', hint: 'Simplest: change each signal(changed) to broadcast(changed). Tidier: "cond not_full, not_empty"; P waits on not_full and signals not_empty, the consumers wait on not_empty and signal not_full', done: (l) => checks(l).some((e) => judgeQueue(e).ok), why: (l) => (lastCheck(l) && uses(lastCheck(l)!.program, 'wait') ? judgeQueue(lastCheck(l)).why : '') },
    { text: 'Load "Two producers, two lines swapped" and check it. Find the two lines that are in the wrong order, swap them, and check again', hint: 'In P2, sem_wait(slots) must come before sem_wait(mutex): never go to sleep holding the mutex', done: (l) => checks(l).some((e) => judgeSemaphores(e).ok), why: (l) => (lastCheck(l) && uses(lastCheck(l)!.program, 'semwait') ? judgeSemaphores(lastCheck(l)).why : '') },
  ],
  debrief: 'The first bug needed three threads and a gap: a consumer was woken because the queue had an item, and by the time it got the lock back another consumer had taken it. Being woken is a hint to look again, which is what "while" does. The second bug was a signal going to the wrong sleeper, a consumer waking a consumer, until everyone was asleep. Two conditions send each signal to the kind of thread that can use it. The semaphore version counts instead: one semaphore counts free slots, one counts items, and a third lets one thread at a time touch the queue. Its trap was the order: a producer that takes the mutex and then sleeps for a slot has locked out the only threads that could free one.',
};

export const ORDER_MISSION: Mission<ShmLab> = {
  id: 'conc-order-lab', title: 'Catch both threads reading 0', xp: 80, setup: () => { throw new Error('the lab makes its own state'); },
  steps: [
    { text: 'Check every schedule of "Writes land at once". Read the outcomes: is there one where r1 and r2 are both 0?', hint: 'Check every schedule', done: (l) => checked(l, 'sb-direct') },
    { text: 'Load "The same, with store buffers". Drive it yourself to r1 = 0 and r2 = 0: both reads have to happen before either write reaches memory', hint: 'Step A twice, Step B twice, and only then press the two "to memory" buttons', done: (l) => endOn(l, (e) => e.program.tso && e.manual && /\br1 = 0, r2 = 0$/.test(e.values)), why: (l) => (lastEnd(l) && lastEnd(l)!.program.tso && !lastEnd(l)!.manual ? 'That run was not stepped by you. Restart and choose each step yourself.' : '') },
    { text: 'Check every schedule of it. Count the outcomes now', hint: 'Check every schedule', done: (l) => checked(l, 'sb-tso') },
    { text: 'Repair it without switching the buffers off: put fence() after each write, load, and check until r1 = 0 with r2 = 0 is gone', hint: 'In A, add a line fence() between "x = 1" and "r1 = y". Do the same in B', done: (l) => checks(l).some((e) => judgeFence(e).ok), why: (l) => (lastCheck(l) && shared(lastCheck(l)!.program, 'x', 'y') ? judgeFence(lastCheck(l)).why : '') },
    { text: 'Load "A lock made of two flags" and check it. Read whether both threads can end up inside', hint: 'Look for the row where a_in = 1 and b_in = 1', done: (l) => checked(l, 'flags') },
  ],
  debrief: 'Each thread wrote, then read, in that order, and still neither saw the other\'s write. No line of either program moved. What changed is that a write sat in its own thread\'s store buffer for a while, visible to that thread and to nobody else. With writes landing at once there were three possible outcomes. With buffers there were four. fence() makes a thread wait for its own buffer to empty, which removed the fourth again, at the cost of the waiting the buffer was there to avoid. The lock made of two flags shows why this matters: an algorithm that is correct when writes land at once let both threads in. Real locks are built from instructions that empty the buffer for this reason.',
};

export const SHM_MISSIONS = { race: RACE_MISSION, locks: LOCKS_MISSION, deadlock: DEADLOCK_MISSION, queue: QUEUE_MISSION, order: ORDER_MISSION } as const;

// The shared-memory engine against ground truth. Every claim the five lessons make about
// "every schedule" is the result of shm-explore.ts, so this file checks that search three
// ways: against closed forms (the number of ways to interleave is a binomial), against a
// brute-force walk of every schedule with no memory of states, and, for store buffers,
// against a separate enumeration written here from the definition and sharing no code.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse } from '../src/lib/concurrency/shm-lang.ts';
import { actions, apply, initial, key, observedText, runSeeded, status } from '../src/lib/concurrency/shm-vm.ts';
import { enumerate, explore, replay, type Report } from '../src/lib/concurrency/shm-explore.ts';
import { LABS } from '../src/lib/concurrency/shm-programs.ts';
import { sample } from '../src/lib/concurrency/shm-lab.ts';
import { CV_BROADCAST, CV_TWO, CV_WHILE, LOCKED, PHIL, PHIL_ORDERED, SB_FENCED, SB_ONE_FENCE, SB_TSO, SEM_FIXED, SEM_SWAPPED, TRANSFER, TRANSFER_ORDERED, prog } from './helpers/concurrency-a.ts';

const preset = (lab: keyof typeof LABS, id: string) => prog(LABS[lab].find((p) => p.id === id)!.source);
/** kind + values (+ detail) -> schedule count, as plain numbers. */
const table = (r: Report) => Object.fromEntries(r.outcomes.map((o) => [`${o.kind}: ${o.text}${o.detail ? ` [${o.detail}]` : ''}`, o.schedules === null ? null : Number(o.schedules)]));
const kinds = (r: Report) => [...new Set(r.outcomes.map((o) => o.kind))].sort();
const texts = (r: Report) => r.outcomes.map((o) => `${o.kind}: ${o.text}`);
const choose = (n: number, k: number) => { let c = 1n; for (let i = 1; i <= k; i++) c = (c * BigInt(n - k + i)) / BigInt(i); return c; };

// ---- the language -------------------------------------------------------------

test('a line that reads and writes shared memory is refused, and the message says why', () => {
  const r = parse('shared counter = 0\nthread A:\n    counter = counter + 1\n');
  assert.ok(!r.ok);
  assert.equal(r.line, 3);
  assert.match(r.message, /touches shared memory 2 times \(reads counter, writes counter\)/);
  assert.match(r.message, /tmp = counter/);
});

test('parse errors name the line and the problem', () => {
  const bad = (src: string, line: number, re: RegExp) => { const r = parse(src); assert.ok(!r.ok, src); assert.equal(r.line, line, r.message); assert.match(r.message, re); };
  bad('thread A:\n    x = y\n', 2, /"y" has no value/);
  bad('shared x = 0\nthread A:\n\tx = 1\n', 3, /spaces, not tabs/);
  bad('shared x = 0\nthread A:\n    lock(m)\n', 3, /"m" is not a lock/);
  bad('shared x = 0\n', 2, /no threads/);
  bad('shared x = 0\nthread A:\n', 2, /has no steps/);
  bad('shared x = 0\nthread A:\n    if x == 0:\n    x = 1\n', 3, /needs at least one indented line/);
  bad('shared x = 0\nshared y = 0\nthread A:\n    if x == y:\n        x = 1\n', 4, /touches shared memory 2 times/);
  bad('queue q[1]\nshared x = 0\nthread A:\n    x = pop(q)\n', 4, /local variable/);
  bad('shared x = 0\nthread A:\n    repeat 9:\n        x = 1\n', 3, /from 1 to 4/);
  bad('shared x = 0\nthread A:\n    x = 1\nshared y = 0\n', 4, /before the first thread/);
  bad('shared lock = 0\nthread A:\n    lock = 1\n', 1, /word of this language/);
  bad('lock m\nthread A:\n    m = 1\n', 3, /"m" is a lock/);
  bad('shared x = 0\nthread A:\n    x = 1\nthread A:\n    x = 2\n', 4, /already a thread called A/);
  bad('memory fast\nshared x = 0\nthread A:\n    x = 1\n', 1, /memory tso/);
  bad('shared x = 0\nwatch nope\nthread A:\n    x = 1\n', 2, /no thread has a local variable called nope/);
  bad('shared x = 0\nthread A:\n    frobnicate(x)\n', 3, /There is no "frobnicate\(\)"/);
});

test('comments, blank lines and Windows line endings do not change the program', () => {
  const a = prog('shared x = 0\nthread A:\n    x = 1\n');
  const b = prog('# a note\r\nshared x = 0   # start\r\n\r\nthread A:   # the only one\r\n    x = 1\r\n\r\n');
  assert.deepEqual(table(explore(a)), table(explore(b)));
});

// ---- the first lesson's numbers --------------------------------------------------

test('two unlocked increments: 20 schedules, 2 end at 2, 18 end at 1, and nothing else', () => {
  const p = preset('race', 'counter');
  const r = explore(p);
  assert.ok(r.complete && !r.loops);
  assert.deepEqual(table(r), { 'finished: counter = 1': 18, 'finished: counter = 2': 2 });
  assert.equal(r.schedules, 20n);
  assert.equal(r.schedules, choose(6, 3), 'two threads of three steps interleave in 6-choose-3 ways');
  // The second method: walk all 20 one by one.
  assert.deepEqual(Object.fromEntries(enumerate(p)), { 'finished|counter = 1': 18, 'finished|counter = 2': 2 });
});

test('the number of schedules of independent threads is the multinomial, for several shapes', () => {
  const body = (n: number, v: string) => Array.from({ length: n }, () => `    ${v} = 1`).join('\n');
  const make = (...lens: number[]) => prog(lens.map((n, i) => `thread T${i}:\n${body(n, `v${i}`)}`).join('\n'));
  assert.equal(explore(make(2, 3)).schedules, choose(5, 2));
  assert.equal(explore(make(4, 4)).schedules, choose(8, 4));
  assert.equal(explore(make(1, 7)).schedules, 8n);
  assert.equal(explore(make(3, 3, 3)).schedules, choose(9, 3) * choose(6, 3)); // 1,680
  assert.equal(explore(make(2, 2, 2, 2)).schedules, 2520n); // 8! / (2!)^4
});

test('two rounds each: four additions can end at 2, 3 or 4, never 1, and 48,620 schedules in all', () => {
  const p = preset('race', 'twice');
  const r = explore(p);
  assert.deepEqual(table(r), { 'finished: counter = 2': 27648, 'finished: counter = 3': 19456, 'finished: counter = 4': 1516 });
  assert.equal(r.schedules, choose(18, 9), 'nine steps each: the repeat line runs three times, the body twice');
  assert.equal(r.schedules, 48620n);
  assert.deepEqual(Object.fromEntries(enumerate(p)), { 'finished|counter = 2': 27648, 'finished|counter = 3': 19456, 'finished|counter = 4': 1516 });
  // The witness really ends at 2 and really is a schedule of this program.
  const low = r.outcomes.find((o) => o.text === 'counter = 2')!;
  assert.equal(observedText(p, replay(p, low.witness)), 'counter = 2');
});

test('threads that share nothing have one outcome in every schedule', () => {
  assert.deepEqual(table(explore(preset('race', 'separate'))), { 'finished: left = 1, right = 1': 20 });
});

test('check-then-act: the last ticket can be sold twice', () => {
  const r = explore(preset('race', 'check-then-act'));
  assert.deepEqual(table(r), { 'finished: tickets = 0, sold = 1': 6, 'finished: tickets = 0, sold = 2': 60 });
  assert.equal(r.schedules, 66n);
});

test('counting schedules is not measuring odds: a seeded sample of 1,000 gives its own split, the same every time', () => {
  const p = preset('race', 'counter');
  const a = sample(p, 1000, 1), b = sample(p, 1000, 1);
  assert.deepEqual(a, b);
  assert.deepEqual(a.map((x) => x.text).sort(), ['counter = 1', 'counter = 2']);
  assert.equal(a.reduce((n, x) => n + x.count, 0), 1000);
  // Picking each next step evenly is not picking each schedule evenly, so this need not be 90%.
  const lost = a.find((x) => x.text === 'counter = 1')!.count;
  assert.ok(lost > 700 && lost < 950, `lost in ${lost} of 1000`);
});

// ---- locks ---------------------------------------------------------------------

test('with the lock around read, add and write, every schedule ends at 2', () => {
  const r = explore(prog(LOCKED));
  assert.deepEqual(table(r), { 'finished: counter = 2': 2 });
  assert.deepEqual(table(explore(prog(LOCKED), { init: { counter: 5 } })), { 'finished: counter = 7': 2 });
});

test('the tempting wrong locks still lose an update: two different locks, or a lock around the write only', () => {
  const two = LOCKED.replace('lock m', 'lock m, n').replace(/lock\(m\)\n    b = counter/, 'lock(n)\n    b = counter').replace(/counter = b\n    unlock\(m\)/, 'counter = b\n    unlock(n)');
  assert.ok(two.includes('lock(n)') && two.includes('unlock(n)'));
  assert.ok(texts(explore(prog(two))).includes('finished: counter = 1'));
  const writeOnly = `shared counter = 0\nlock m\nthread A:\n    a = counter\n    a = a + 1\n    lock(m)\n    counter = a\n    unlock(m)\nthread B:\n    b = counter\n    b = b + 1\n    lock(m)\n    counter = b\n    unlock(m)\n`;
  assert.ok(texts(explore(prog(writeOnly))).includes('finished: counter = 1'));
});

test('a forgotten unlock leaves the other thread stuck in some schedules', () => {
  const r = explore(prog(LOCKED.replace('    counter = a\n    unlock(m)\n', '    counter = a\n')));
  assert.deepEqual(kinds(r), ['deadlock', 'finished']);
  assert.match(r.outcomes.find((o) => o.kind === 'deadlock')!.detail, /B is waiting for lock m, held by A/);
});

test('the spin lock keeps the counter right in every state, and can spin for ever', () => {
  const r = explore(preset('locks', 'spin'));
  assert.ok(r.complete && r.loops);
  assert.equal(r.schedules, null);
  assert.deepEqual(texts(r), ['finished: counter = 2, flag = 0']);
});

test('the compare-and-swap loop always ends at 2 with no lock', () => {
  const r = explore(preset('locks', 'cas'));
  assert.deepEqual(texts(r), ['finished: counter = 2']);
  assert.ok(!r.loops, 'a failed compare_and_swap means the other thread succeeded, so it can fail only once here');
});

test('atomic_add needs no lock', () => {
  const p = prog('shared counter = 0\nthread A:\n    atomic_add(counter, 1)\nthread B:\n    atomic_add(counter, 1)\n');
  assert.deepEqual(table(explore(p)), { 'finished: counter = 2': 2 });
});

test('taking a lock you already hold is a deadlock with yourself', () => {
  const r = explore(preset('locks', 'twice'));
  assert.deepEqual(table(r), { 'deadlock: total = 0 [A is waiting for lock m, held by itself]': 1 });
});

test('unlocking a lock you do not hold stops the program', () => {
  const r = explore(prog('lock m\nshared x = 0\nthread A:\n    unlock(m)\n'));
  assert.deepEqual(kinds(r), ['crashed']);
  assert.match(r.outcomes[0].detail, /unlocked m without holding it/);
});

// ---- deadlock ------------------------------------------------------------------


test('opposite lock orders: 6 schedules, 2 of them stuck after two steps', () => {
  const p = preset('deadlock', 'transfer');
  const r = explore(p);
  assert.deepEqual(table(r), {
    'finished: alice = 110, bob = 90': 4,
    'deadlock: alice = 100, bob = 100 [T1 is waiting for lock b, held by T2; T2 is waiting for lock a, held by T1]': 2,
  });
  assert.equal(r.outcomes.find((o) => o.kind === 'deadlock')!.witness.length, 2);
  assert.deepEqual(Object.fromEntries(enumerate(p)), { 'finished|alice = 110, bob = 90': 4, 'deadlock|alice = 100, bob = 100': 2 });
});

test('one agreed lock order: no schedule gets stuck', () => {
  assert.notEqual(TRANSFER_ORDERED, TRANSFER);
  // Three, not two: when T2 goes first it releases a before b, and T1 can take a in that gap and then wait for b.
  assert.deepEqual(table(explore(prog(TRANSFER_ORDERED))), { 'finished: alice = 110, bob = 90': 3 });
});

test('no locks at all: nothing gets stuck, and money goes missing instead', () => {
  const bare = TRANSFER.split('\n').filter((l) => !/^\s*(un)?lock\(/.test(l)).join('\n');
  const r = explore(prog(bare));
  assert.deepEqual(kinds(r), ['finished']);
  assert.ok(r.outcomes.length > 1, 'more than one final balance');
  assert.ok(r.outcomes.some((o) => o.text !== 'alice = 110, bob = 90'));
});


test('three philosophers: 234 schedules, 6 stuck with everyone holding one fork', () => {
  const r = explore(preset('deadlock', 'philosophers'));
  assert.equal(r.schedules, 234n);
  assert.deepEqual(table(r), {
    'finished: meals = 3': 228,
    'deadlock: meals = 0 [P1 is waiting for lock fork2, held by P2; P2 is waiting for lock fork3, held by P3; P3 is waiting for lock fork1, held by P1]': 6,
  });
  assert.deepEqual(Object.fromEntries(enumerate(preset('deadlock', 'philosophers'))), { 'finished|meals = 3': 228, 'deadlock|meals = 0': 6 });
});

test('one philosopher reaching the other way round: no schedule gets stuck', () => {
  assert.notEqual(PHIL_ORDERED, PHIL);
  const r = explore(prog(PHIL_ORDERED));
  assert.deepEqual(texts(r), ['finished: meals = 3']);
});

test('the polite version never deadlocks, always can finish, and can go round for ever', () => {
  const p = preset('deadlock', 'polite');
  const r = explore(p);
  assert.ok(r.complete && r.loops);
  assert.deepEqual(texts(r), ['finished: done = 2']);
  // The loop a learner steps through: T1 and T2 alternate and return to the starting state.
  let s = initial(p);
  const seen = new Set([key(s)]);
  let back = -1;
  for (let i = 0; i < 40 && back < 0; i++) {
    s = apply(p, s, { t: i % 2, kind: 'step' }).state;
    if (seen.has(key(s))) back = i + 1;
    seen.add(key(s));
  }
  assert.equal(back, 12, 'strict alternation: one step each to set ok, then five each per round, and the round ends where it began');
  assert.equal(status(p, s), 'running');
});

// ---- the bounded queue ---------------------------------------------------------


test('if before wait: a woken consumer can pop from an empty queue', () => {
  const r = explore(preset('queue', 'cv-if'));
  assert.deepEqual(table(r), {
    'finished: q = []': 1952,
    'crashed: q = [] [C1 popped from q, which was empty.]': 148,
    'crashed: q = [] [C2 popped from q, which was empty.]': 148,
  });
});

test('while before wait: no pop from empty, but one condition for both kinds of waiter can leave everyone asleep', () => {
  assert.ok(!CV_WHILE.includes('if len(q)'));
  const r = explore(prog(CV_WHILE));
  assert.deepEqual(kinds(r), ['deadlock', 'finished']);
  const stuck = r.outcomes.filter((o) => o.kind === 'deadlock');
  assert.ok(stuck.every((o) => /asleep on changed/.test(o.detail)));
  // With the longest sleeper always woken first, as the lab does when you step it, the same sleep is reachable.
  assert.ok(explore(prog(CV_WHILE), { wake: 'first' }).outcomes.some((o) => o.kind === 'deadlock'));
});

test('two conditions, or broadcast: every schedule finishes with the queue empty, whichever sleeper a signal wakes', () => {
  assert.ok(CV_TWO.includes('wait(not_full, m)') && CV_TWO.includes('signal(not_empty)') && CV_TWO.includes('wait(not_empty, m)') && CV_TWO.includes('signal(not_full)') && !CV_TWO.includes('changed'));
  for (const src of [CV_TWO, CV_BROADCAST]) for (const wake of ['any', 'first'] as const) {
    const r = explore(prog(src), { wake });
    assert.ok(r.complete);
    assert.deepEqual(texts(r), ['finished: q = []'], `${wake}: ${JSON.stringify(table(r))}`);
  }
});

test('two conditions but still "if": the pop from empty is back', () => {
  const r = explore(prog(CV_TWO.replaceAll('    while len(q) == 0', '    if len(q) == 0')));
  assert.ok(kinds(r).includes('crashed'));
});

test('three semaphores: every schedule finishes', () => {
  assert.deepEqual(table(explore(preset('queue', 'sem'))), { 'finished: q = []': 72 });
});


test('mutex taken before the slot: a producer sleeps holding it, and the queue sticks', () => {
  const r = explore(preset('queue', 'sem-swapped'));
  assert.deepEqual(kinds(r), ['deadlock', 'finished']);
  assert.match(r.outcomes.find((o) => o.kind === 'deadlock')!.detail, /P2 is waiting on semaphore slots, which is 0; C is waiting on semaphore mutex, which is 0/);
  assert.notEqual(SEM_FIXED, SEM_SWAPPED);
  assert.deepEqual(texts(explore(prog(SEM_FIXED))), ['finished: q = []']);
});

test('a semaphore without the mutex: two producers and a queue of 2 still never overfill', () => {
  // slots counts free places, so it alone stops an overfull push. The mutex guards the queue's insides, which this model does not have.
  const p = prog('queue q[2]\nsemaphore slots = 2\nthread P1:\n    sem_wait(slots)\n    push(q, 1)\nthread P2:\n    sem_wait(slots)\n    push(q, 2)\nthread P3:\n    sem_wait(slots)\n    push(q, 3)\n');
  const r = explore(p);
  assert.ok(!kinds(r).includes('crashed'));
  assert.ok(kinds(r).includes('deadlock'), 'the third producer waits for a slot nobody frees');
});

// ---- store buffers -------------------------------------------------------------

/**
 * The store-buffering test, enumerated from the definition with none of the engine's code.
 * Each thread has three events: W (write into its buffer), F (the write reaches memory) and
 * R (read the other variable from memory). W comes before F and before R; nothing else is
 * ordered. Count every merged order of the six events by the pair of values read.
 */
function storeBufferingByDefinition(): Record<string, number> {
  const tally: Record<string, number> = {};
  const walk = (done: string[]) => {
    if (done.length === 6) {
      const at = (e: string) => done.indexOf(e);
      const r1 = at('Fb') < at('Ra') ? 1 : 0, r2 = at('Fa') < at('Rb') ? 1 : 0;
      const k = `r1 = ${r1}, r2 = ${r2}`;
      tally[k] = (tally[k] ?? 0) + 1;
      return;
    }
    for (const e of ['Wa', 'Fa', 'Ra', 'Wb', 'Fb', 'Rb']) {
      if (done.includes(e)) continue;
      if (e[0] !== 'W' && !done.includes(`W${e[1]}`)) continue;
      walk([...done, e]);
    }
  };
  walk([]);
  return tally;
}

test('store buffering: three outcomes when writes land at once, four with store buffers, matching an enumeration from the definition', () => {
  const direct = explore(preset('order', 'sb-direct'));
  assert.deepEqual(table(direct), {
    'finished: x = 1, y = 1, r1 = 0, r2 = 1': 1,
    'finished: x = 1, y = 1, r1 = 1, r2 = 0': 1,
    'finished: x = 1, y = 1, r1 = 1, r2 = 1': 4,
  });
  assert.equal(direct.schedules, choose(4, 2));
  const tso = explore(preset('order', 'sb-tso'));
  const byDef = storeBufferingByDefinition();
  assert.deepEqual(byDef, { 'r1 = 0, r2 = 0': 18, 'r1 = 0, r2 = 1': 22, 'r1 = 1, r2 = 0': 22, 'r1 = 1, r2 = 1': 18 });
  assert.deepEqual(table(tso), Object.fromEntries(Object.entries(byDef).map(([k, n]) => [`finished: x = 1, y = 1, ${k}`, n])));
  assert.equal(tso.schedules, 80n);
});


test('a fence after each write removes the fourth outcome, and a fence in one thread only does not', () => {
  assert.equal(SB_FENCED.match(/fence\(\)/g)!.length, 2);
  const both = explore(prog(SB_FENCED));
  assert.deepEqual(texts(both), ['finished: x = 1, y = 1, r1 = 0, r2 = 1', 'finished: x = 1, y = 1, r1 = 1, r2 = 0', 'finished: x = 1, y = 1, r1 = 1, r2 = 1']);
  const one = explore(prog(SB_ONE_FENCE));
  assert.ok(texts(one).includes('finished: x = 1, y = 1, r1 = 0, r2 = 0'));
});

test('a thread reads its own buffered write before memory has it', () => {
  const p = prog('memory tso\nshared x = 0\nwatch mine\nthread A:\n    x = 5\n    mine = x\n');
  let s = initial(p);
  s = apply(p, s, { t: 0, kind: 'step' }).state;
  assert.equal(s.shared[0], 0, 'memory has not seen the write');
  const r = apply(p, s, { t: 0, kind: 'step' });
  assert.match(r.note, /from its own store buffer and now has mine = 5/);
  assert.deepEqual(texts(explore(p)), ['finished: x = 5, mine = 5']);
});

test('a buffer drains in the order it was filled, so the later write wins', () => {
  const p = prog('memory tso\nshared x = 0\nthread A:\n    x = 1\n    x = 2\n');
  assert.deepEqual(texts(explore(p)), ['finished: x = 2']);
});

test('the lock made of two flags: sound when writes land at once, broken by store buffers', () => {
  const flags = LABS.order.find((p) => p.id === 'flags')!.source;
  const both = 'finished: want_a = 1, want_b = 1, a_in = 1, b_in = 1';
  assert.ok(texts(explore(prog(flags))).includes(both));
  assert.ok(!texts(explore(prog(flags.replace('memory tso', 'memory direct')))).includes(both));
});

test('store buffers keep one thread\'s writes in order: the reader never sees ready without the data', () => {
  const r = explore(preset('order', 'publish'));
  assert.deepEqual(texts(r), ['finished: data = 42, ready = 1']);
});

test('a real lock still works with store buffers on, and the unlocked counter still loses updates', () => {
  assert.deepEqual(texts(explore(prog(`memory tso\n${LOCKED}`))), ['finished: counter = 2']);
  assert.ok(texts(explore(prog(`memory tso\n${LABS.race[0].source}`))).includes('finished: counter = 1'));
});

// ---- the machinery itself ------------------------------------------------------

test('every preset parses, is checked completely, and every witness replays to the ending it is listed under', () => {
  for (const [lab, presets] of Object.entries(LABS)) for (const pr of presets) {
    const p = prog(pr.source);
    const r = explore(p);
    assert.ok(r.complete, `${lab}/${pr.id}`);
    assert.ok(r.states < 1000, `${lab}/${pr.id} has ${r.states} states: small enough to check on a phone`);
    for (const o of r.outcomes) {
      const end = replay(p, o.witness);
      assert.equal(status(p, end), o.kind, `${lab}/${pr.id}`);
      assert.equal(observedText(p, end), o.text, `${lab}/${pr.id}`);
    }
  }
});

test('apply never changes the state it is given, and the same choices give the same state', () => {
  const p = preset('queue', 'cv-if');
  const s = initial(p), before = key(s);
  for (const a of actions(p, s)) apply(p, s, a);
  assert.equal(key(s), before);
  const a = runSeeded(p, 7), b = runSeeded(p, 7), c = runSeeded(p, 8);
  assert.deepEqual(a.trace, b.trace);
  assert.equal(key(a.state), key(b.state));
  assert.notDeepEqual(a.trace, c.trace);
});

test('a search cut short says so and does not count schedules', () => {
  const r = explore(preset('race', 'twice'), { limit: 50 });
  assert.equal(r.complete, false);
  assert.equal(r.schedules, null);
  assert.equal(r.states, 50);
});

test('an impossible step is refused loudly', () => {
  const p = prog(LOCKED);
  const s = apply(p, initial(p), { t: 0, kind: 'step' }).state;
  assert.throws(() => apply(p, s, { t: 1, kind: 'step' }), /thread B cannot step here/);
  assert.throws(() => initial(p, { nope: 1 }), /no shared variable called nope/);
});

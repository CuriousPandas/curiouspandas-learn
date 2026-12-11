// What the five shared-memory lessons state, computed again. Every count of schedules or
// outcomes in the prose comes out of the explorer here, every ratio drawn from a table of
// measurements is recomputed from the table's own numbers, and every program a lesson tells
// the learner to load exists under the name the lesson uses. A sentence that drifts from the
// engine is a false statement to a learner, so it fails here first.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PyProgram } from '../src/lib/py/vm.ts';
import { explore } from '../src/lib/concurrency/shm-explore.ts';
import { apply, initial, key, stuckSentence } from '../src/lib/concurrency/shm-vm.ts';
import { ShmLab, sample } from '../src/lib/concurrency/shm-lab.ts';
import { LABS, type LabKind } from '../src/lib/concurrency/shm-programs.ts';
import { SHM_MISSIONS } from '../src/lib/concurrency/shm-missions.ts';
import { alternating, handovers, type Write } from '../src/lib/concurrency/shm-cache.ts';
import { TRACKS } from '../src/data/tracks.ts';
import { python, runPython } from './helpers/python.ts';
import { CV_BROADCAST, CV_IF, CV_TWO, CV_WHILE, LOCKED, prog, source } from './helpers/concurrency-a.ts';

python();

test('producers-and-consumers: the schedule counts quoted in the handoff and asserted on screen by the site check', () => {
  const count = (src: string) => explore(prog(src)).schedules;
  assert.equal(count(CV_IF), 2248n);
  assert.equal(count(CV_TWO), 3012n);
  assert.equal(count(CV_BROADCAST), 4692n);
  assert.equal(count(source('queue', 'sem-swapped')), 128n);
});

const LESSONS: { slug: string; lab: LabKind; builds: string; quiz: string }[] = [
  { slug: 'threads-and-races', lab: 'race', builds: '[databases/transactions]', quiz: 'conc-race' },
  { slug: 'locks', lab: 'locks', builds: '[concurrency/threads-and-races]', quiz: 'conc-locks' },
  { slug: 'deadlock', lab: 'deadlock', builds: '[concurrency/locks]', quiz: 'conc-deadlock' },
  { slug: 'producers-and-consumers', lab: 'queue', builds: '[concurrency/locks]', quiz: 'conc-queue' },
  { slug: 'memory-ordering', lab: 'order', builds: '[concurrency/locks, computer/caches]', quiz: 'conc-order' },
];
const read = (slug: string) => readFileSync(`src/content/lessons/concurrency/${slug}.mdx`, 'utf8');
const says = (slug: string, text: string) => assert.ok(read(slug).includes(text), `${slug} no longer says: ${text}`);
const table = (src: string, opts = {}) => Object.fromEntries(explore(prog(src), opts).outcomes.map((o) => [`${o.kind}: ${o.text}`, o.schedules === null ? null : Number(o.schedules)]));
const num = (s: string) => Number(s.replaceAll(',', ''));
const fact = (n: number) => { let f = 1n; for (let i = 2n; i <= BigInt(n); i++) f *= i; return f; };

for (const l of LESSONS) {
  const src = read(l.slug);

  test(`${l.slug}: follows the site's writing rules and the plan`, () => {
    assert.ok(!src.includes('—'), 'no em dashes');
    assert.doesNotMatch(src, /\bsimply\b/i);
    // "just" is allowed only inside a quotation from a source.
    assert.doesNotMatch(src.replace(/"[^"\n]*"/g, '').replace(/^> .*$/gm, ''), /\bjust\b/i);
    assert.doesNotMatch(src, /by hand/i, 'lessons never imply how they were made');
    assert.equal(/^builds_on: (\[.*\])$/m.exec(src)![1], l.builds);
    assert.equal(/^title: "?(.*?)"?$/m.exec(src)![1], TRACKS.find((t) => t.id === 'concurrency')!.lessons.find((x) => x.slug === l.slug)!.title);
    assert.equal(TRACKS.find((t) => t.id === 'concurrency')!.lessons.find((x) => x.slug === l.slug)!.status, 'ready');
    assert.match(src, /<GoDeeper/);
    assert.match(src, /## What to remember/);
    assert.match(src, /<Callout kind="real"/, 'says what the simulation leaves out');
    assert.match(src, /<Callout kind="trap"/);
    assert.ok(src.includes(`<InterleaveLab lab="${l.lab}" />`), 'has its lab');
    assert.ok((src.match(/^  - title:/gm) ?? []).length >= 3, 'at least three sources');
    assert.match(src, /Nothing (here|on this page) (happens at the same time|runs in parallel)|isn't run on this page|simulation/i);
  });

  test(`${l.slug}: three quizzes with this lesson's ids, each with a valid answer`, () => {
    const ids = [...src.matchAll(/<Quiz\s+id="([^"]+)"/g)].map((m) => m[1]);
    assert.deepEqual(ids, [1, 2, 3].map((n) => `${l.quiz}-${n}`));
    for (const q of src.matchAll(/<Quiz[\s\S]*?\/>/g)) {
      const options = /options=\{\[([\s\S]*?)\]\}/.exec(q[0])![1];
      const count = (options.match(/"(?:[^"\\]|\\.)*"/g) ?? []).length;
      const answer = Number(/answer=\{(\d)\}/.exec(q[0])![1]);
      assert.equal(count, 3, q[0].slice(0, 60));
      assert.ok(answer < count);
    }
  });

  test(`${l.slug}: no quiz depends on the GoDeeper section`, () => {
    const quizzes = [...src.matchAll(/<Quiz[\s\S]*?\/>/g)].map((m) => m[0]).join('\n');
    assert.doesNotMatch(quizzes, /partial order|banker|context switch|Hoare|Mesa|MFENCE|FIFO|two-phase|Zemaphore|sequential consistency|6 choose 3/i);
  });

  test(`${l.slug}: every program it tells the learner to load is in its lab under that name`, () => {
    const labels = LABS[l.lab].map((p) => p.label);
    const has = (name: string) => labels.some((x) => x === name || x.startsWith(`${name}:`) || x.startsWith(`${name} `));
    const asked = [...src.matchAll(/[Ll]oad \*\*([^*]+)\*\*/g)].map((m) => m[1]);
    for (const name of asked) assert.ok(has(name), `${l.slug} says Load "${name}", and the lab has: ${labels.join(' | ')}`);
    // And the mission's own "Load ..." instructions.
    for (const s of SHM_MISSIONS[l.lab].steps) for (const m of `${s.text} ${s.hint}`.matchAll(/Load "([^"]+)"/g)) assert.ok(has(m[1]), `mission says Load "${m[1]}"`);
  });

  test(`${l.slug}: every link to another lesson points at one that is ready`, () => {
    for (const m of src.matchAll(/\]\(\/learn\/([a-z-]+)\/([a-z-]+)\/\)/g)) {
      const lesson = TRACKS.find((t) => t.id === m[1])?.lessons.find((x) => x.slug === m[2]);
      assert.equal(lesson?.status, 'ready', `/learn/${m[1]}/${m[2]}/`);
    }
  });
}

// ---- threads-and-races ---------------------------------------------------------

test('threads-and-races: 20 orders, 2 right, 18 lost, and the sample of 1,000 from seed 1', () => {
  const r = explore(prog(source('race', 'counter')));
  assert.equal(r.schedules, 20n);
  assert.deepEqual(table(source('race', 'counter')), { 'finished: counter = 1': 18, 'finished: counter = 2': 2 });
  says('threads-and-races', 'all 20, and reports each way the program can end. Only 2 of the 20 end at 2');
  says('threads-and-races', 'The other 18 lose an update');
  const lost = sample(prog(source('race', 'counter')), 1000, 1).find((x) => x.text === 'counter = 1')!.count;
  assert.equal(lost, 761);
  says('threads-and-races', 'starting from seed 1, 761 of 1,000 randomly chosen schedules end at 1');
});

test('threads-and-races: the Python figures quoted give the range of loss stated', () => {
  const src = read('threads-and-races');
  const printed = /it printed ([\d,]+), then ([\d,]+), ([\d,]+), ([\d,]+) and ([\d,]+)\./.exec(src)!.slice(1).map(num);
  assert.equal(printed.length, 5);
  assert.equal(new Set(printed).size, 5, 'never the same number twice');
  assert.ok(printed.every((n) => n < 2_000_000));
  const lost = printed.map((n) => (2_000_000 - n) / 2_000_000 * 100);
  assert.equal(Math.round(Math.min(...lost)), 23);
  assert.equal(Math.round(Math.max(...lost)), 31);
  says('threads-and-races', 'lost between 23% and 31% of its additions');
});

test('threads-and-races: the counting in Go deeper', () => {
  assert.equal(fact(6) / (fact(3) * fact(3)), 20n);
  assert.equal(fact(18) / (fact(9) * fact(9)), 48620n);
  assert.equal(explore(prog(source('race', 'twice'))).schedules, 48620n);
  says('threads-and-races', '`18! / (9! × 9!) = 48,620`');
  says('threads-and-races', 'two threads of nine steps have 48,620');
  const three = fact(27) / (fact(9) * fact(9) * fact(9));
  assert.equal(three, 227_873_431_500n);
  says('threads-and-races', 'over 227 billion');
});

test('threads-and-races: the lowest count is 2 for two, three and four rounds each', () => {
  for (const rounds of [2, 3, 4]) {
    const r = explore(prog(source('race', 'twice').replaceAll('repeat 2:', `repeat ${rounds}:`)));
    assert.ok(r.complete, `${rounds} rounds`);
    const ends = r.outcomes.map((o) => Number(o.text.replace('counter = ', ''))).sort((a, b) => a - b);
    assert.deepEqual(ends, Array.from({ length: 2 * rounds - 1 }, (_, i) => i + 2), `${rounds} rounds`);
  }
  says('threads-and-races', 'the same lowest value, 2, for three rounds each and for four');
});

test('threads-and-races: the replay Go deeper describes is the one the lab plays for "counter = 2"', () => {
  // Review finding C1-01: the lesson narrated a different schedule (A reads 0, B does a round, A
  // writes 1 over it ...). That one is valid and also ends at 2, but it is not what a learner sees
  // on pressing Replay, which is the check's shortest witness. Pinned here step by step.
  const l = new ShmLab('race');
  l.loadPreset('twice');
  const row = l.check().outcomes.find((o) => o.text === 'counter = 2')!;
  l.replay(row.witness);
  assert.equal(l.scheduleText(), 'A A A A A A A B B B B B B B B A A B');
  const p = l.program!, a = p.threads[0].locals.indexOf('a');
  const after = (n: number) => ({ counter: l.states[n].shared[0], a: l.states[n].threads[0].locals[a] });
  assert.deepEqual(after(4), { counter: 1, a: 1 }, 'A finishes its first round');
  assert.deepEqual(after(7), { counter: 1, a: 2 }, 'then reads that 1 and adds one, holding a 2 it has not written');
  assert.deepEqual(after(15), { counter: 3, a: 2 }, 'B does both its rounds, taking the counter to 3');
  assert.deepEqual(after(16), { counter: 2, a: 2 }, 'A writes its 2 over the lot');
  assert.equal(l.state.shared[0], 2);
  says('threads-and-races', "A finishes its first round, then reads that 1 and adds one, holding a 2 it hasn't written yet. B does both its rounds, taking the counter to 3. Then A writes its 2 over the lot.");
});

test('threads-and-races: last ticket and a counter each', () => {
  assert.deepEqual(table(source('race', 'check-then-act')), { 'finished: tickets = 0, sold = 1': 6, 'finished: tickets = 0, sold = 2': 60 });
  assert.deepEqual(table(source('race', 'separate')), { 'finished: left = 1, right = 1': 20 });
  says('threads-and-races', 'The same six steps, 20 orders again, and one outcome');
});

test('threads-and-races: last ticket still sells twice with a lock round every single access, so it is a race with no data race', () => {
  // Review finding C1-02: the lesson offered Last ticket as "not a data race" while the preset is
  // full of them. The claim it now makes instead is this one, computed.
  const guarded = source('race', 'check-then-act')
    .replace('shared sold = 0\n', 'shared sold = 0\nlock m\n')
    .replace('    a = tickets\n', '    lock(m)\n    a = tickets\n    unlock(m)\n')
    .replace('        tickets = a - 1\n', '        lock(m)\n        tickets = a - 1\n        unlock(m)\n')
    .replace('    b = tickets\n', '    lock(m)\n    b = tickets\n    unlock(m)\n')
    .replace('        tickets = b - 1\n', '        lock(m)\n        tickets = b - 1\n        unlock(m)\n');
  assert.equal(guarded.split('lock(m)').length - 1, 8, 'four locks and four unlocks went in');
  const p = prog(guarded);
  // Every read and write of tickets is between a lock(m) and its unlock(m).
  for (const th of p.threads) th.code.forEach((c, i) => {
    const touches = c.op === 'assign' && (c.dst.k === 'shared' || c.a.k === 'shared');
    if (touches) assert.ok(th.code[i - 1].op === 'lock' && th.code[i + 1].op === 'unlock', `line ${c.line}`);
  });
  assert.deepEqual(table(guarded), { 'finished: tickets = 0, sold = 1': 10, 'finished: tickets = 0, sold = 2': 260 });
  says('threads-and-races', '260 of its 270 schedules sell the ticket twice');
  says('threads-and-races', 'This program has data races too');
});

test('threads-and-races: the Python program runs on real Python and prints one whole number no bigger than 2,000,000', () => {
  // Not a test of the race: whether an update is lost on this machine today is luck.
  const code = /```python\n([\s\S]*?)```/.exec(read('threads-and-races'))![1];
  const r = runPython(code);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout.trim(), /^\d+$/);
  assert.ok(Number(r.stdout) >= 2 && Number(r.stdout) <= 2_000_000);
});

// ---- locks -----------------------------------------------------------------------

test('locks: 20 schedules become 2, and the home-made lock still loses an update', () => {
  assert.equal(explore(prog(LOCKED)).schedules, 2n);
  says('locks', 'The unlocked version had 20 schedules. The locked one has 2');
  const home = explore(prog(source('locks', 'homemade')));
  assert.ok(home.outcomes.some((o) => o.text === 'counter = 1, flag = 0'));
  says('locks', 'the counter can still end at 1');
  assert.deepEqual(explore(prog(source('locks', 'spin'))).outcomes.map((o) => o.text), ['counter = 2, flag = 0']);
  says('locks', 'the check confirms the counter always ends at 2');
});

test('locks: a lock from ordinary variables is possible when writes land at once, and the lesson no longer says it is not', () => {
  // Review finding C1-07: the lesson said the way out "needs help from the hardware" and that every
  // lock is built on a hardware instruction, while the fifth lesson's two-flag preset is a lock
  // protocol made of plain writes and reads that never lets both in on direct memory.
  const flags = source('order', 'flags');
  const direct = explore(prog(flags.replace('memory tso', 'memory direct')));
  assert.ok(direct.complete && !direct.outcomes.some((o) => /a_in = 1, b_in = 1/.test(o.text)));
  assert.ok(explore(prog(flags)).outcomes.some((o) => /a_in = 1, b_in = 1/.test(o.text)));
  const src = read('locks');
  assert.doesNotMatch(src, /every lock is built on|The way out needs help from the hardware/);
  says('locks', 'A lock *can* be made from ordinary variables');
});

test('locks and deadlock: the word deadlock means a circle in both lessons and in the lab', () => {
  // Review finding C1-16. The locks lesson used to define deadlock as any wait for something that
  // can never happen, the deadlock lesson by a circular wait, and the lab used the word for both.
  const p = prog(source('locks', 'twice'));
  let s = initial(p);
  for (let i = 0; i < 2; i++) s = apply(p, s, { t: 0, kind: 'step' }).state;
  assert.match(stuckSentence(p, s), /this is a deadlock\.$/);
  says('locks', 'here a circle of one');
  says('deadlock', 'says "deadlock" only if they form a loop');
});

test('locks: the ratios drawn from the timing table are the table\'s own', () => {
  const src = read('locks');
  const row = (label: string) => {
    const m = new RegExp(`\\| ${label} \\|[^|]*\\| ([\\d.]+) to ([\\d.]+) s \\|`).exec(src);
    assert.ok(m, `no row: ${label}`);
    return [Number(m[1]), Number(m[2])];
  };
  const bare1 = row('No lock, one thread doing all two million');
  const lock1 = row('With the lock, one thread doing all two million');
  const lock2 = row('With the lock, two threads, a million each');
  // The widest and narrowest each ratio can be, given the ranges measured.
  const span = (slow: number[], fast: number[]) => [slow[0] / fast[1], slow[1] / fast[0]];
  const alone = span(lock1, bare1), fought = span(lock2, lock1), all = span(lock2, bare1);
  assert.ok(alone[0] > 2.9 && alone[1] < 5, `lock alone ${alone}`);
  says('locks', 'three to five times slower');
  assert.ok(fought[0] > 10, `contention ${fought}`);
  says('locks', 'more than ten times slower again');
  assert.equal(Math.round(all[0]), 36);
  assert.equal(Math.round(all[1]), 53);
  says('locks', 'took 36 to 53 times as long');
  const wrong = /wrong: ([\d,]+) to ([\d,]+)/.exec(src)!.slice(1).map(num);
  assert.ok(wrong[0] < wrong[1] && wrong[1] < 2_000_000);
});

test('locks: the Python program is valid Python, and with its lock it adds up', () => {
  const code = /```python\n([\s\S]*?)```/.exec(read('locks'))![1];
  // A small run: 2 threads of 20,000. With the lock held round each addition, the total can't be anything else.
  const r = runPython(`${code}\nts = [threading.Thread(target=add, args=(20000,)) for _ in range(2)]\nfor t in ts:\n    t.start()\nfor t in ts:\n    t.join()\nprint(counter)\n`);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), '40000');
});

// ---- deadlock --------------------------------------------------------------------

test('deadlock: 6 schedules, 4 finish, 2 stick, and the polite loop closes after twelve steps on the state after two', () => {
  assert.deepEqual(table(source('deadlock', 'transfer')), { 'finished: alice = 110, bob = 90': 4, 'deadlock: alice = 100, bob = 100': 2 });
  says('deadlock', 'The check counted 6 schedules for this program, 4 that finish and 2 that stick');
  says('deadlock', '4 finish and 2 stick');
  const p = prog(source('deadlock', 'polite'));
  let s = initial(p);
  const keys = [key(s)];
  for (let i = 0; i < 12; i++) { s = apply(p, s, { t: i % 2, kind: 'step' }).state; keys.push(key(s)); }
  assert.equal(keys.indexOf(keys[12]), 2, 'the state after twelve steps first appeared after two');
  says('deadlock', 'After twelve steps the program is in exactly the state it was in after two');
  const r = explore(p);
  assert.ok(r.loops && !r.outcomes.some((o) => o.kind === 'deadlock'));
  says('deadlock', 'no schedule gets stuck');
});

test('deadlock: the figures from the bug study add up', () => {
  const m = /One study of (\d+) concurrency bugs in four large open-source programs[\s\S]*?found that (\d+) were deadlocks\. Nearly all of the other (\d+)/.exec(read('deadlock'))!;
  assert.equal(Number(m[2]) + Number(m[3]), Number(m[1]));
});

// ---- producers-and-consumers -------------------------------------------------------

test('producers-and-consumers: 28 of 4,552 schedules of the while version end with everyone asleep', () => {
  const r = explore(prog(CV_WHILE));
  assert.equal(r.schedules, 4552n);
  const stuck = r.outcomes.filter((o) => o.kind === 'deadlock').reduce((n, o) => n + o.schedules!, 0n);
  assert.equal(stuck, 28n);
  assert.ok(!r.outcomes.some((o) => o.kind === 'crashed'));
  says('producers-and-consumers', 'It finds 28 schedules, out of 4,552, that end with everyone asleep');
});

test('producers-and-consumers: with one producer and one consumer, "if" and one condition work in every schedule', () => {
  const one = `${CV_IF.slice(0, CV_IF.indexOf('thread C1:'))}thread C1:\n    repeat 2:\n        lock(m)\n        if len(q) == 0:\n            wait(changed, m)\n        x = pop(q)\n        signal(changed)\n        unlock(m)\n`;
  const p = prog(one);
  assert.equal(p.threads.length, 2);
  const r = explore(p);
  assert.ok(r.complete);
  assert.deepEqual(r.outcomes.map((o) => `${o.kind}: ${o.text}`), ['finished: q = []']);
  says('producers-and-consumers', 'With one producer and one consumer, the `if` version and the single condition both work, in every schedule');
  // Review finding C1-19: true of the lab's model, which has no spurious wake-ups, and now said so.
  says('producers-and-consumers', 'In this lab, each of these bugs needs at least three threads');
});

test('producers-and-consumers: a semaphore that starts at 0 makes the parent wait, and without it the parent can read too early', () => {
  assert.deepEqual(Object.keys(table(source('queue', 'join'))), ['finished: result = 42, seen = 42']);
  const bare = source('queue', 'join').replace('    sem_wait(done)\n', '');
  assert.notEqual(bare, source('queue', 'join'));
  assert.deepEqual(Object.keys(table(bare)).sort(), ['finished: result = 42, seen = 0', 'finished: result = 42, seen = 42']);
  assert.deepEqual(Object.keys(table(source('queue', 'sem'))), ['finished: q = []']);
});

test('producers-and-consumers: the Python queue program prints 5050 on real Python', () => {
  const code = /```python\n([\s\S]*?)```/.exec(read('producers-and-consumers'))![1];
  const r = runPython(code);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), '5050');
  assert.equal((100 * 101) / 2, 5050);
  says('producers-and-consumers', 'it printed 5050 in each of five runs, the sum of 1 to 100');
});

// ---- memory-ordering ---------------------------------------------------------------

test('memory-ordering: three outcomes, then four, and the reasoning in the opening', () => {
  assert.equal(explore(prog(source('order', 'sb-direct'))).outcomes.length, 3);
  assert.equal(explore(prog(source('order', 'sb-tso'))).outcomes.length, 4);
  says('memory-ordering', 'Three outcomes when writes land at once, and four with **store buffers**');
  // The opening's program is the lab's program.
  const src = read('memory-ordering');
  for (const line of ['x = 1', 'r1 = y', 'y = 1', 'r2 = x']) assert.ok(src.includes(line) && source('order', 'sb-direct').includes(`    ${line}\n`));
});

test('memory-ordering: the false-sharing sample prints the same in the lab and in real Python, and agrees with a second implementation and the closed form', () => {
  const code = /<CodeLab code=\{`([\s\S]*?)`\}/.exec(read('memory-ordering'))![1];
  const real = runPython(code);
  assert.equal(real.status, 0, real.stderr);
  const p = new PyProgram(code);
  p.run();
  assert.equal(p.status, 'done', `${p.error?.type}: ${p.error?.message}`);
  assert.equal(p.stdout, real.stdout);
  assert.equal(p.stdout, 'same line: 7\na line each: 0\n');
  const writes: Write[] = alternating(4, ['A', 'left'], ['B', 'right']);
  assert.equal(writes.length, 8);
  assert.equal(handovers(writes, { left: 0, right: 0 }), 7);
  assert.equal(handovers(writes, { left: 0, right: 1 }), 0);
  says('memory-ordering', 'Eight writes, and seven of them had to fetch the line from the other core');
  // Two cores taking turns on one line: every write but the first is a hand-over.
  for (const n of [1, 2, 5, 50]) assert.equal(handovers(alternating(n, ['A', 'left'], ['B', 'right']), { left: 3, right: 3 }), 2 * n - 1);
  // One core doing all its writes first, then the other: a single hand-over, same line or not.
  const blocks: Write[] = [...Array(4).fill(['A', 'left']), ...Array(4).fill(['B', 'right'])];
  assert.equal(handovers(blocks, { left: 0, right: 0 }), 1);
  assert.throws(() => handovers([['A', 'nowhere']], {}), /no cache line given/);
});

test('memory-ordering: publishing in order is safe on this model, and the lesson says the model is the limit', () => {
  assert.deepEqual(Object.keys(table(source('order', 'publish'))), ['finished: data = 42, ready = 1']);
  says('memory-ordering', 'the check never fails');
  says('memory-ordering', 'It still isn\'t safe code');
  says('memory-ordering', 'It doesn\'t model the weaker orderings of ARM or POWER processors');
});

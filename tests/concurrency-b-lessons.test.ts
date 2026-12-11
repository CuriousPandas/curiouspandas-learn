// What the four lessons state, computed. Every code-lab sample is run by the site's Python and
// by real Python and must print the same. Every sample of real Python or JavaScript that a
// lesson shows with its output is run here for real and must print what the lesson says it
// printed. Every number in the prose and tables is recomputed from src/lib/concurrency or from
// first principles, because a number that drifts from its source is a false statement to a
// learner. Fails rather than skips without Python.
//
// What is NOT checked here and cannot be: the three timings in the speedup lesson's opening
// table. They are one measurement on one machine, the lesson says so, and only the arithmetic
// done on them is recomputed (in concurrency-b-speedup.test.ts).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PyProgram } from '../src/lib/py/vm.ts';
import { TRACKS } from '../src/data/tracks.ts';
import { LoopSim, counter, everyOrder, orders, report } from '../src/lib/concurrency/evloop.ts';
import { explore, NO_OPTIONS } from '../src/lib/concurrency/msg.ts';
import { measure, schedule, sumGraph } from '../src/lib/concurrency/par-graph.ts';
import { LINES, MapReduceRun, partition } from '../src/lib/concurrency/par-mapreduce.ts';
import { python, runPython } from './helpers/python.ts';

python();

const LESSONS = ['async-and-event-loops', 'message-passing', 'speedup', 'map-reduce'];
const read = (slug: string) => readFileSync(`src/content/lessons/concurrency/${slug}.mdx`, 'utf8').replace(/\r\n/g, '\n');
const labsOf = (slug: string) => [...read(slug).matchAll(/code=\{`([\s\S]*?)`\}/g)].map((m) => m[1]);
const outOf = (code: string) => { const p = new PyProgram(code); p.run(); assert.equal(p.status, 'done', `${p.error?.type}: ${p.error?.message}\n${code}`); return p.stdout; };
const prose = (slug: string) => read(slug).replace(/\*\*/g, '');
const says = (slug: string, text: string) => assert.ok(prose(slug).includes(text), `${slug} no longer says: ${text}`);
const fences = (slug: string, lang: string) => [...read(slug).matchAll(new RegExp('```' + lang + '\\n([\\s\\S]*?)```', 'g'))].map((m) => m[1]);
/** Runs a program from a real file, as a learner would: Python's multiprocessing cannot start workers for a program read from stdin. */
const runFile = (cmd: string, name: string, src: string) => {
  const file = join(mkdtempSync(join(tmpdir(), 'cp-concurrency-b-')), name);
  writeFileSync(file, src);
  const r = spawnSync(cmd, [file], { encoding: 'utf8', timeout: 120000 });
  assert.equal(r.status, 0, `${r.stderr}\n${src}`);
  return r.stdout.replace(/\r\n/g, '\n');
};

const LAB = { 'async-and-event-loops': 'EventLoopLab', 'message-passing': 'MessageLab', speedup: 'CoreLab', 'map-reduce': 'MapReduceLab' } as Record<string, string>;
const QUIZ = { 'async-and-event-loops': 'evloop', 'message-passing': 'msg', speedup: 'speedup', 'map-reduce': 'mapreduce' } as Record<string, string>;

for (const slug of LESSONS) {
  const src = read(slug);

  test(`${slug}: every code-lab sample prints the same in the lab and in real Python`, () => {
    const labs = labsOf(slug);
    assert.equal(labs.length, 2, 'each lesson has the learner compute something, twice');
    for (const code of labs) {
      const r = runPython(code);
      assert.equal(r.status, 0, `${r.stderr}\n${code}`);
      assert.equal(outOf(code), r.stdout, `differs for:\n${code}`);
      assert.doesNotMatch(code, /\bimport\b/, 'the lab has no import');
      assert.doesNotMatch(code, /\$\{/, 'an unescaped ${ would stop the build');
    }
  });

  test(`${slug}: follows the site's writing rules and has the parts a lesson needs`, () => {
    assert.ok(!src.includes('—'), 'no em dashes');
    assert.doesNotMatch(src, /\bsimply\b/i);
    // Quoted sources keep their own words; the lesson's own sentences don't use "just".
    assert.doesNotMatch(src.replace(/"[^"\n]*"/g, ''), /\bjust\b/i, 'no "just"');
    assert.doesNotMatch(src, /by hand/i, 'lessons never imply how they were made');
    assert.match(src, /^builds_on: \[.*\]$/m);
    assert.match(src, /<GoDeeper/);
    assert.match(src, /## What to remember/);
    assert.equal((src.match(/<Quiz\b/g) ?? []).length, 3);
    assert.match(src, /<Callout kind="real"/, 'says where the lab differs from the real thing');
    assert.match(src, /<Callout kind="trap"/);
    assert.match(src, /^tiers: \[browser\]$/m);
    const urls = [...src.matchAll(/^    url: (\S+)$/gm)].map((m) => m[1]);
    assert.ok(urls.length >= 4 && urls.every((u) => u.startsWith('https://')), urls.join(' '));
    assert.equal(new Set(urls).size, urls.length);
    assert.equal((src.match(new RegExp(`<${LAB[slug]} />`, 'g')) ?? []).length, 1, 'exactly one purpose-built lab, placed in the lesson');
    assert.equal((src.match(/<(EventLoopLab|MessageLab|CoreLab|MapReduceLab) \/>/g) ?? []).length, 1);
    // Code in other languages, and real Python the page cannot run, is said to be shown and not run.
    if (/```(js|go|python)\n/.test(src)) assert.match(src, /shown, not run|shown and not run|shown here with the output/);
  });

  test(`${slug}: the title is the one in tracks.ts, the lesson is ready, and each quiz is well formed`, () => {
    const plan = TRACKS.find((t) => t.id === 'concurrency')!.lessons.find((l) => l.slug === slug)!;
    assert.equal(plan.status, 'ready');
    assert.equal(/^title: "?(.*?)"?$/m.exec(src)![1], plan.title);
    const deeper = /<GoDeeper[\s\S]*?<\/GoDeeper>/.exec(src)![0];
    const main = src.replace(deeper, '');
    for (const q of src.matchAll(/<Quiz[\s\S]*?\/>/g)) {
      const options = /options=\{\[([\s\S]*?)\]\}/.exec(q[0])![1];
      const count = (options.match(/"(?:[^"\\]|\\.)*"/g) ?? []).length;
      const answer = Number(/answer=\{(\d+)\}/.exec(q[0])![1]);
      assert.equal(count, 3);
      assert.ok(answer >= 0 && answer < count);
      assert.match(q[0], new RegExp(`id="conc-${QUIZ[slug]}-[123]"`));
      assert.ok(!deeper.includes(q[0]), 'no quiz sits inside Go deeper');
    }
    // No quiz leans on a word that only Go deeper explains.
    const quizzes = [...src.matchAll(/<Quiz[\s\S]*?\/>/g)].map((m) => m[0]).join('\n');
    for (const word of ['microtask', 'rendezvous', 'actor', 'epoll', 'associative', 'commutative', 'retrograde', 'coroutine', 'idempotent', 'stub']) {
      if (new RegExp(`\\b${word}`, 'i').test(quizzes)) assert.match(main.replace(/<Quiz[\s\S]*?\/>/g, ''), new RegExp(`\\b${word}`, 'i'), `a quiz uses "${word}", which the main text never explains`);
    }
  });
}

test('builds_on matches the plan, and every internal link goes to a ready lesson or to this trail', () => {
  const b = (slug: string) => /^builds_on: (\[.*\])$/m.exec(read(slug))![1];
  assert.equal(b('async-and-event-loops'), '[concurrency/threads-and-races]');
  assert.equal(b('message-passing'), '[concurrency/threads-and-races]');
  assert.equal(b('speedup'), '[concurrency/threads-and-races]');
  assert.equal(b('map-reduce'), '[concurrency/speedup]');
  const status = new Map<string, string>(TRACKS.flatMap((t) => t.lessons.map((l) => [`${t.id}/${l.slug}`, l.status] as [string, string])));
  const outside = new Set<string>();
  for (const slug of LESSONS) for (const m of read(slug).matchAll(/\]\(\/learn\/([a-z-]+\/[a-z-]+)\/\)/g)) {
    assert.ok(status.has(m[1]), `${slug} links to ${m[1]}, which is not in tracks.ts`);
    if (m[1].startsWith('concurrency/')) { if (status.get(m[1]) !== 'ready') outside.add(m[1]); }
    else assert.equal(status.get(m[1]), 'ready', `${slug} links to ${m[1]}, which is not written`);
  }
  // The one lesson of this trail linked here that another writer (concurrency-a) is producing.
  // While it is unwritten these links are dead, and check-site says so page by page. Nothing
  // outside this list may be linked before it exists; the list passes unchanged once it is ready.
  assert.deepEqual([...outside].filter((id) => id !== 'concurrency/threads-and-races'), []);
});

// ---- async-and-event-loops -------------------------------------------------------------------

test('event loop: the code labs print what the lesson describes', () => {
  const [button, loop] = labsOf('async-and-event-loops').map(outOf);
  assert.equal(button, 'nothing has run yet, state is idle\nclick: start the download\n(a click was logged)\nclick: ignored while loading\n(a click was logged)\narrived: show the file\nclick: ignored while done\n(a click was logged)\nstate is done\n');
  assert.equal(loop, '2 ms: A asks the database\n4 ms: B asks the database\n6 ms: C asks the database\n26 ms: B replied\n48 ms: C replied\n64 ms: A replied\nall done at 64 ms\n');
  // The hand-built loop and the lab agree, request by request.
  const sim = new LoopSim(orders(), 'loop').runAll();
  assert.deepEqual(['B', 'C', 'A'].map((n) => sim.doneAt(n)), [26, 48, 64]);
  says('async-and-event-loops', 'It prints the same 64 ms.');
  // The suggested experiment does delay C and A.
  const slow = outOf(labsOf('async-and-event-loops')[1].replace('        work(2)\n        print(clock, "ms:", name, "replied")', '        work(100 if name == "B" else 2)\n        print(clock, "ms:", name, "replied")'));
  assert.match(slow, /124 ms: B replied\n126 ms: C replied\n128 ms: A replied\n/);
});

test('event loop: the figures in the prose are the lab\'s', () => {
  const b = new LoopSim(orders(), 'blocking').runAll(), l = new LoopSim(orders(), 'loop').runAll();
  says('async-and-event-loops', 'the last reply goes out at 132 ms, and the thread was asleep for 120 of them');
  assert.deepEqual([b.total, b.spent('sleep')], [132, 120]);
  says('async-and-event-loops', 'Twelve milliseconds of real work in all.');
  assert.equal(b.spent('run'), 12);
  says('async-and-event-loops', 'finish at 64 ms, not 132');
  assert.equal(l.total, 64);
  says('async-and-event-loops', 'all within the first 6 ms');
  says('async-and-event-loops', 'Notice the order they finished in: B, C, A.');
  assert.deepEqual(['A', 'B', 'C'].sort((x, y) => l.doneAt(x)! - l.doneAt(y)!), ['B', 'C', 'A']);
  const worst = (how: Parameters<typeof report>[0]) => { const s = new LoopSim(report(how), 'loop').runAll(); return Math.max(s.latency('quick 1')!, s.latency('quick 2')!); };
  says('async-and-event-loops', 'the slower quick request takes 219 ms to do a job that needs 4 ms of the thread and a 20 ms database answer: 24 ms if nothing were in the way. Cut into 50 ms pieces it still takes 101 ms. Cut into 10 ms pieces it takes 29 ms. Handed to a worker thread, 24 ms.');
  assert.deepEqual([worst('one'), worst('chunks50'), worst('chunks10'), worst('worker')], [219, 101, 29, 24]);
  says('async-and-event-loops', 'With a wait between the read and the write, the counter can end on 1 or 2. With none, it ends on 2 in every order.');
  assert.deepEqual([everyOrder(counter(0, true)), everyOrder(counter(0, false))], [[1, 2], [2]]);
  // Kegel's sum: a 2 MB stack each in 1 GB of address space.
  says('async-and-event-loops', 'running out at 512 threads');
  assert.equal(2 ** 30 / 2 ** 21, 512);
  // The state table matches what the button program does.
  for (const row of ['| idle | click | start the download | loading |', '| loading | click | ignored | loading |', '| loading | arrived | show the file | done |', '| done | click | ignored | done |']) says('async-and-event-loops', row);
});

test('event loop: the JavaScript sample really prints 1, 2, 3, 4 in that order', () => {
  const [js] = fences('async-and-event-loops', 'js');
  assert.equal(runFile(process.execPath, 'loop.mjs', js), '1 start\n2 end of script\n3 promise job\n4 timer fired\n');
  says('async-and-event-loops', 'they printed `1 start`, `2 end of script`, `3 promise job`, `4 timer fired`, in that order');
});

test('event loop: both asyncio samples print, on real Python, exactly what the lesson shows', () => {
  const py = fences('async-and-event-loops', 'python'), text = fences('async-and-event-loops', 'text');
  assert.equal(py.length, 2);
  assert.equal(text.length, 2);
  // Neither depends on a race: asyncio runs one task at a time, and the sleeps differ by 100 ms.
  assert.equal(runPython(py[0]).stdout, text[0]);
  assert.equal(runPython(py[1]).stdout, text[1]);
  assert.match(text[1], /await between read and write: 1\nno await between them: +2\n/);
  // "0.3 seconds, not 0.6": timed here with a generous margin for a busy machine.
  const timed = runPython(py[0].replace('asyncio.run(main())', 'import time\nstart = time.perf_counter()\nasyncio.run(main())\nprint("ELAPSED", time.perf_counter() - start)'));
  const elapsed = Number(/ELAPSED (\S+)/.exec(timed.stdout)![1]);
  assert.ok(elapsed >= 0.3 && elapsed < 0.55, `three overlapping waits took ${elapsed} s`);
});

// ---- message-passing --------------------------------------------------------------------------

test('messages: the code labs print what the lesson describes', () => {
  const [orders20, bank] = labsOf('message-passing').map(outOf);
  assert.equal(orders20, '20 orders: ends on 1 in 18 and on 2 in 2\n2 orders of two adds: [2, 2]\n');
  assert.equal(bank, 'no memory: 25\nremembers request numbers: 15\n');
  says('message-passing', 'Twenty orders, and 18 of them lose an update.');
  // The lab's own search gives the same 18 and 2.
  assert.deepEqual(explore('getset', NO_OPTIONS, { lose: false }).map((o) => [o.value, o.ways]), [[1, 18], [2, 2]]);
});

test('messages: the figures in the prose are the lab\'s, with their bounds stated', () => {
  const taken = (o: Partial<typeof NO_OPTIONS>) => [...new Set(explore('pay', { ...NO_OPTIONS, ...o }).map((x) => x.value))].sort((a, b) => a - b);
  says('message-passing', 'the bank can end having taken 0, 10, 20 or 30 for one 10 payment');
  assert.deepEqual(taken({ retry: true }), [0, 10, 20, 30]);
  says('message-passing', 'the bank ends having taken 0 or 10, never more, and that whenever the shop got its "ok" the bank had taken exactly 10');
  assert.deepEqual(taken({ retry: true, ids: true }), [0, 10]);
  assert.deepEqual([...new Set(explore('pay', { ...NO_OPTIONS, retry: true, ids: true }).filter((x) => x.phase === 'ok').map((x) => x.value))], [10]);
  // The claim is bounded, and says so.
  says('message-passing', 'That search covers one payment, up to three sends, and every sequence of delivering, losing and timing out. It is a check within those bounds, not a proof for every system.');
  // The three-worlds table.
  for (const row of ['| The request was lost | no answer, timeout | nothing |', '| The request arrived, the answer was lost | no answer, timeout | took the money |']) says('message-passing', row);
  says('message-passing', 'A timeout tells you that no answer has arrived yet. It does not tell you that the request failed.');
  // The lesson establishes what the next writer's lesson builds on, in these words.
  for (const word of ['delayed', 'reordered', 'lost']) assert.match(prose('message-passing'), new RegExp(`- ${word}`));
});

test('messages: the real Python queue sample prints 400000, and nothing in it is a race', () => {
  const [py] = fences('message-passing', 'python');
  assert.equal(runFile(python(), 'chan.py', py), '400000\n');
  says('message-passing', 'it printed `400000`');
  assert.equal(4 * 100_000, 400000);
  // The Go sample is shown, never run, and the lesson says so.
  assert.equal(fences('message-passing', 'go').length, 1);
  says('message-passing', 'It is shown, not run by this page.');
});

// ---- speedup ----------------------------------------------------------------------------------

test('speedup: the code labs print what the lesson describes', () => {
  const [uslOut, share] = labsOf('speedup').map(outOf);
  assert.equal(uslOut, 'cores, queueing only, with the cost of agreeing\n1 1.0 1.0\n2 1.9 1.9\n4 3.48 3.44\n8 5.93 5.69\n16 9.14 8.04\n32 12.55 9.03\n64 15.42 7.82\n');
  says('speedup', 'The last column peaks and then falls: 64 cores do less than 32.');
  assert.equal(share, 'four threads\n  speedup 0.95 efficiency 24 %\n  as if 107 % of the job were serial\nfour processes\n  speedup 2.69 efficiency 67 %\n  as if 16 % of the job were serial\n');
  says('speedup', 'The four processes behave as if 16% of the job were serial.');
  says('speedup', 'The four threads come out above 100%');
  says('speedup', 'about 2.7, an efficiency of 67%. The four threads reached 0.95.');
});

test('speedup: the tables and figures in the prose are the lab\'s', () => {
  for (const [p, ticks, speed] of [[1, 20, '1.00'], [2, 13, '1.54'], [4, 10, '2.00'], [8, 9, '2.22'], [16, 9, '2.22']] as const) {
    const m = measure(sumGraph('tree', 16, 5), p);
    assert.deepEqual([m.ticks, m.speedup.toFixed(2)], [ticks, speed]);
    says('speedup', `| ${p} | ${ticks} | ${speed} |`);
  }
  says('speedup', 'Now the work is 20 and the longest chain is 5 + 4 = 9.');
  says('speedup', 'the speedup stalls at 20 / 9 = 2.22');
  says('speedup', 'For one running total, `work / span` is 15 / 15 = 1.');
  assert.equal(measure(sumGraph('chain'), 1000).speedup, 1);
  says('speedup', 'For pairs of pairs, it is 15 / 4 = 3.75, reached at 8 cores. The lab\'s 16 cores finish in the same 4 ticks, and half of them never do anything.');
  assert.deepEqual([measure(sumGraph('tree'), 8).ticks, measure(sumGraph('tree'), 16).ticks, measure(sumGraph('tree'), 8).speedup], [4, 4, 3.75]);
  // "Half of them never do anything": the first tick has 8 additions ready and no later tick has more.
  assert.equal(Math.max(...schedule(sumGraph('tree'), 16).map((t) => t.length)), 8);
  says('speedup', 'Two cores have 1 pair. Sixty-four have 2,016.');
  says('speedup', '| One after another | 6.76 s | |');
  says('speedup', '| Four threads | 7.13 s | 0.95 times as fast |');
  says('speedup', '| Four processes | 2.51 s | 2.7 times as fast |');
  says('speedup', 'Running the whole program a second time gave 0.79 and 3.1.');
  // The lesson never claims the lab's scheduler is proved best in general, only checked.
  says('speedup', 'The page\'s tests check it against every possible schedule for each setting on offer, and none is shorter.');
});

test('speedup: the benchmark the lesson shows is a real program that runs and prints three timings', () => {
  const [py] = fences('speedup', 'python');
  assert.match(py, /N = 20_000_000/);
  // Run for real with a far smaller count: this checks the program, not the machine. Its
  // timings are not asserted on, because how four threads compare with four processes on a
  // loaded CI runner is exactly the kind of thing the lesson says varies.
  const out = runFile(python(), 'gil.py', py.replace('N = 20_000_000', 'N = 20_000'));
  assert.match(out, /^one_after_another \d+\.\d+ s\nfour_threads \d+\.\d+ s\nfour_processes \d+\.\d+ s\n$/);
  says('speedup', 'each the fastest of three tries');
  assert.match(py, /def fastest_of_three\(job\):[\s\S]*return min\(times\)/);
});

// ---- map-reduce -------------------------------------------------------------------------------

test('map-reduce: the code labs print what the lesson describes', () => {
  const [mr, avg] = labsOf('map-reduce').map(outOf);
  assert.equal(mr, "{'bamboo': 2, 'eats': 1, 'grows': 1, 'in': 1, 'panda': 2, 'rain': 1, 'red': 1, 'sleeps': 1, 'the': 4}\n{'bamboo': [1, 3], 'eats': [1], 'grows': [3], 'in': [3], 'panda': [1, 2], 'rain': [3], 'red': [2], 'sleeps': [2], 'the': [1, 2, 3]}\n");
  assert.equal(avg, 'one machine: 5.0\naverage of averages: 5.666666666666667\npartial sums and counts: [(6, 2), (6, 1), (8, 1)]\nsum and count: 5.0\n');
});

test('map-reduce: the figures in the prose are the lab\'s and the paper\'s arithmetic', () => {
  const run = (c: Partial<ConstructorParameters<typeof MapReduceRun>[0]>) => new MapReduceRun({ job: 'words', mappers: 3, reducers: 2, combiner: 'none', ...c }).runAll();
  says('map-reduce', '30 pairs make the trip, 9 of them saying `(the, 1)`');
  assert.equal(run({}).pairsSent, 30);
  assert.deepEqual(run({}).result().find(([k]) => k === 'the'), ['the', 9]);
  says('map-reduce', 'with three map tasks it cuts the lab\'s 30 pairs to 20');
  assert.equal(run({ combiner: 'same' }).pairsSent, 20);
  says('map-reduce', 'Three map tasks see them as 2 and 4, then 6, then 8. They send on 3, 6 and 8, and the reduce task averages those to 5.67.');
  const wrong = run({ job: 'temps', combiner: 'same' });
  assert.equal(wrong.result().find(([k]) => k === 'oslo')![1].toFixed(2), '5.67');
  assert.equal(wrong.correct, false);
  says('map-reduce', 'With one map task the same code gives 5, so a small test would pass.');
  assert.ok(run({ job: 'temps', combiner: 'same', mappers: 1 }).correct);
  says('map-reduce', 'one task receives 22 of the 30 pairs and another receives 2');
  assert.deepEqual(run({ reducers: 3 }).loads(), [22, 6, 2]);
  // The paper's own percentages, recomputed from its seconds.
  says('map-reduce', 'took 891 seconds');
  says('map-reduce', 'That run took 933 seconds, 5% longer.');
  assert.equal(Math.round((933 / 891 - 1) * 100), 5);
  assert.equal(Math.round((1283 / 891 - 1) * 100), 44);
  assert.equal(10 ** 10 * 100, 10 ** 12, '10 billion records of 100 bytes is a terabyte');
  // Go deeper's two averages.
  // Go deeper's averages. It once set one grouping against the three-way average, which does
  // not test associativity; both groupings of the same two-number average are needed (C2-05).
  assert.deepEqual([((2 + 4) / 2 + 6) / 2, (2 + (4 + 6) / 2) / 2, (2 + 4 + 6) / 3], [4.5, 3.5, 4]);
  says('map-reduce', 'the average of (the average of 2 and 4) and 6 is 4.5, the average of 2 and (the average of 4 and 6) is 3.5, and the average of all three is 4');
  // Skew: the lab's key rule is itself uneven over keys, and the lesson now says so (C2-16).
  {
    const words = LINES.words.flatMap((l) => l.split(' '));
    const keys = [...new Set(words)];
    assert.equal(keys.length, 13);
    assert.deepEqual([0, 1, 2].map((r) => keys.filter((k) => partition(k, 3) === r).length), [7, 5, 1]);
    assert.equal(words.filter((w) => w === 'the' || w === 'bamboo').length, 14);
    assert.equal(partition('the', 3), partition('bamboo', 3));
    says('map-reduce', 'Fourteen of the 22 are for two words, `the` and `bamboo`.');
    says('map-reduce', 'deals the 13 different words out unevenly, 7, 5 and 1');
  }
  // An average of averages can be right with unequal groups, so "only when" was wrong (C2-02).
  assert.equal(((2 + 4) / 2 + 3) / 2, (2 + 4 + 3) / 3);
  says('map-reduce', 'An average of averages is only guaranteed to equal the true average when every group is the same size.');
  // The time for a quick request with nothing in the way is 24 ms, not 4 (C2-06).
  assert.equal(2 + 20 + 2, 24);
  // The bounds of the lab's check are stated.
  says('map-reduce', 'That is a check on six lines, within those bounds, and not a proof about clusters.');
});

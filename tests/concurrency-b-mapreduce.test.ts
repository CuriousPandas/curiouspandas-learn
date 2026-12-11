// The MapReduce lab against ground truth. The truth is a count made here in the test with a
// plain Map, sharing nothing with the lab. Against it:
//   - both jobs, for EVERY way of dealing the six lines out to up to four map tasks (4^6 =
//     4,096 dealings each), with 1, 2 and 3 reduce tasks, with no combiner and with a sound one;
//   - the unsound combiner (an average of averages), which must be wrong on exactly the
//     dealings where a city's readings land in groups of different sizes or values;
//   - every crash the lab allows, at every step of a run, alone and in pairs.
// A lab that taught "an average can be combined" or "a crash loses data" would be the worst
// kind of failure, so each is pinned by name.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LINES, MapReduceRun, mapTask, oneMachine, partition, runJob, sameResult, shuffle, split, type Combiner, type Config, type JobId, type Result } from '../src/lib/concurrency/par-mapreduce.ts';

/** Counted here, with no help from the lab's code. */
function truth(job: JobId): Result {
  const acc = new Map<string, number[]>();
  for (const line of LINES[job]) {
    const words = line.split(' ');
    if (job === 'words') for (const w of words) acc.set(w, [...(acc.get(w) ?? []), 1]);
    else acc.set(words[0], [...(acc.get(words[0]) ?? []), Number(words[1])]);
  }
  return [...acc].map(([k, vs]): [string, number] => [k, job === 'words' ? vs.length : vs.reduce((a, b) => a + b, 0) / vs.length]).sort(([a], [b]) => (a < b ? -1 : 1));
}

/** Every way to put each of the lines into one of up to `tasks` map tasks, order kept within a task. */
function* dealings(lines: string[], tasks: number): Generator<string[][]> {
  const total = tasks ** lines.length;
  for (let code = 0; code < total; code++) {
    const out: string[][] = Array.from({ length: tasks }, () => []);
    let c = code;
    for (const line of lines) { out[c % tasks].push(line); c = Math.floor(c / tasks); }
    yield out.filter((x) => x.length > 0);
  }
}

test('the two answers, counted directly', () => {
  assert.deepEqual(truth('words'), [['a', 1], ['bamboo', 5], ['eats', 1], ['feeds', 1], ['food', 1], ['grows', 1], ['in', 2], ['is', 1], ['panda', 3], ['rain', 2], ['red', 1], ['sleeps', 2], ['the', 9]]);
  assert.deepEqual(truth('temps'), [['cairo', 32], ['oslo', 5]]);
  assert.equal(truth('words').reduce((n, [, v]) => n + v, 0), 30, '30 words in all, so 30 pairs');
  for (const job of ['words', 'temps'] as JobId[]) assert.ok(sameResult(oneMachine(job, LINES[job]), truth(job)));
});

test('with no combiner or a sound one, every dealing of the lines gives the one-machine answer', () => {
  let checked = 0;
  for (const job of ['words', 'temps'] as JobId[]) {
    const want = truth(job);
    const sound: Combiner[] = job === 'words' ? ['none', 'same'] : ['none', 'sumcount'];
    for (const splits of dealings(LINES[job], 4)) for (const reducers of [1, 2, 3]) for (const combiner of sound) {
      const got = runJob(job, splits, reducers, combiner);
      if (!sameResult(got, want)) assert.fail(`${job}, ${combiner}, ${reducers} reducers, dealt as ${JSON.stringify(splits)}: ${JSON.stringify(got)}`);
      checked++;
    }
  }
  assert.equal(checked, 2 * 4096 * 3 * 2);
});

test('the average of averages is wrong exactly when a city\'s groups differ, and never raises an error', () => {
  const want = truth('temps');
  let wrong = 0, right = 0;
  for (const splits of dealings(LINES.temps, 4)) {
    const got = runJob('temps', splits, 2, 'same');
    // Worked out here: for each city, the mean of the per-task means.
    const expect = ['cairo', 'oslo'].map((city): [string, number] => {
      const means = splits.map((s) => s.filter((l) => l.startsWith(city)).map((l) => Number(l.split(' ')[1]))).filter((v) => v.length).map((v) => v.reduce((a, b) => a + b, 0) / v.length);
      return [city, means.reduce((a, b) => a + b, 0) / means.length];
    });
    assert.ok(sameResult(got, expect), JSON.stringify(splits));
    if (sameResult(got, want)) right++; else wrong++;
  }
  assert.equal(wrong + right, 4096);
  assert.ok(wrong > 1000 && right > 100, `${wrong} wrong, ${right} right`);
  // The dealings the lab itself uses: right with one map task, wrong with two, three or four.
  const lab = (mappers: number) => new MapReduceRun({ job: 'temps', mappers, reducers: 2, combiner: 'same' }).runAll();
  assert.deepEqual([1, 2, 3, 4].map((m) => lab(m).correct), [true, false, false, false]);
  assert.deepEqual(lab(3).result(), [['cairo', 32], ['oslo', 17 / 3]]);
  assert.equal((17 / 3).toFixed(2), '5.67');
  assert.deepEqual(split(LINES.temps, 3), [['oslo 2', 'oslo 4'], ['oslo 6', 'cairo 30'], ['oslo 8', 'cairo 34']]);
  assert.deepEqual(lab(2).result(), [['cairo', 32], ['oslo', 6]]);
});

test('every crash the lab allows, at every step, alone and in pairs, leaves the answer unchanged', () => {
  const configs: Config[] = [
    { job: 'words', mappers: 3, reducers: 2, combiner: 'none' },
    { job: 'words', mappers: 4, reducers: 3, combiner: 'same' },
    { job: 'temps', mappers: 3, reducers: 2, combiner: 'sumcount' },
    { job: 'temps', mappers: 2, reducers: 1, combiner: 'none' },
  ];
  let runs = 0, reran = 0;
  for (const config of configs) {
    const steps = new MapReduceRun(config).runAll().log.length;
    const want = truth(config.job);
    // A crash is (after how many steps, which map task). Try every single crash and every ordered pair.
    const points: [number, number][] = [];
    for (let at = 0; at < steps; at++) for (let task = 1; task <= config.mappers; task++) points.push([at, task]);
    const play = (crashes: [number, number][]) => {
      const run = new MapReduceRun(config);
      let done = 0;
      for (;;) {
        for (const [at, task] of crashes) if (at === done && !run.finished) run.crash(task);
        if (run.finished) break;
        run.step(); done++;
        assert.ok(done < 200);
      }
      assert.ok(sameResult(run.result(), want), `${JSON.stringify(config)} crashes ${JSON.stringify(crashes)}`);
      assert.ok(run.correct);
      runs++; reran += run.reruns;
      return run;
    };
    for (const p of points) play([p]);
    for (const p of points) for (const q of points) play([p, q]);
  }
  assert.ok(runs > 1000, `${runs} runs`);
  assert.ok(reran > 100, 'crashes after a finished map task do cause re-execution');
});

test('what a crash does and does not redo', () => {
  const run = new MapReduceRun({ job: 'words', mappers: 3, reducers: 2, combiner: 'none' });
  // Before its task has run: nothing to redo, the task moves to a spare.
  assert.match(run.crash(2), /^Worker 2 died before it ran map task 2\. The master gives the task to worker 6\.$/);
  assert.equal(run.reruns, 0);
  run.step();
  const first = JSON.stringify(run.mapOut[0]);
  // After it finished and before the shuffle: its pairs are gone and the task is run again.
  assert.match(run.crash(1), /the pairs from map task 1 were on its own disk, so they are gone\. The master gives the task to worker 7 to run again\.$/);
  assert.equal(run.mapOut[0], null);
  assert.equal(run.reruns, 1);
  run.step();
  assert.equal(JSON.stringify(run.mapOut[0]), first, 'the second run emits exactly what the first did');
  assert.deepEqual(run.mapWorker, [7, 6, 3]);
  while (run.phase === 'map') run.step();
  run.step();
  assert.equal(run.phase, 'reduce');
  // After the shuffle: the reduce tasks already hold the pairs.
  // The message used to end "so nothing needs to be redone", as if that were MapReduce's rule.
  // The paper's master resets a failed worker's completed map tasks regardless (review C2-15),
  // so the lab says its answer no longer depends on the worker and owns up to the shortcut.
  const late = run.crash(3);
  assert.ok(late.endsWith("had already fetched its pairs, so the answer no longer depends on it. (The paper's master would still mark its map task to be run again. This lab skips that.)"), late);
  assert.ok(!late.includes('nothing needs to be redone'));
  assert.equal(run.reruns, 1);
  run.runAll();
  assert.ok(run.correct);
  assert.throws(() => run.crash(1), /has finished/);
  assert.throws(() => run.step(), /has finished/);
  assert.throws(() => new MapReduceRun({ job: 'words', mappers: 3, reducers: 2, combiner: 'none' }).crash(9), /no map task 9/);
});

test('the shuffle: every copy of a key reaches one reduce task, and the numbers the lesson quotes', () => {
  for (const reducers of [1, 2, 3]) for (const job of ['words', 'temps'] as JobId[]) {
    const parts = shuffle(split(LINES[job], 3).map((s) => mapTask(job, s, 'none')), reducers);
    const home = new Map<string, number>();
    parts.forEach((p, r) => { for (const k of p.keys()) { assert.ok(!home.has(k), `${k} went to two reduce tasks`); home.set(k, r); assert.equal(partition(k, reducers), r); } });
    assert.equal(parts.reduce((n, p) => n + [...p.values()].reduce((m, v) => m + v.length, 0), 0), job === 'words' ? 30 : 6, 'no pair is dropped or duplicated');
  }
  const sent = (combiner: Combiner, mappers: number) => new MapReduceRun({ job: 'words', mappers, reducers: 2, combiner }).runAll().pairsSent;
  assert.equal(sent('none', 3), 30);
  assert.equal(sent('same', 3), 20);
  assert.deepEqual([1, 2, 3, 4].map((m) => sent('same', m)), [13, 19, 20, 22]);
  // (the, 1) nine times without a combiner; the first map task alone holds three of them.
  const first = mapTask('words', split(LINES.words, 3)[0], 'none');
  assert.equal(first.filter(([k]) => k === 'the').length, 3);
  assert.deepEqual(mapTask('words', split(LINES.words, 3)[0], 'same').find(([k]) => k === 'the'), ['the', 3]);
  // Skew: with three reduce tasks one receives 22 of the 30 pairs and another 2.
  assert.deepEqual(new MapReduceRun({ job: 'words', mappers: 3, reducers: 3, combiner: 'none' }).runAll().loads(), [22, 6, 2]);
  assert.deepEqual(new MapReduceRun({ job: 'words', mappers: 3, reducers: 2, combiner: 'none' }).runAll().loads(), [15, 15]);
});

test('the lab refuses what makes no sense, in words', () => {
  assert.throws(() => new MapReduceRun({ job: 'words', mappers: 3, reducers: 2, combiner: 'sumcount' }), /is for the average/);
  assert.throws(() => new MapReduceRun({ job: 'words', mappers: 7, reducers: 2, combiner: 'none' }), /cannot split 6 lines into 7 map tasks/);
  assert.throws(() => new MapReduceRun({ job: 'words', mappers: 3, reducers: 0, combiner: 'none' }), /at least one reduce task/);
  assert.throws(() => new MapReduceRun({ job: 'words', mappers: 3, reducers: 2, combiner: 'none' }).result(), /has not finished/);
  // A run goes map, map, map, shuffle, reduce, reduce and its log says so.
  const run = new MapReduceRun({ job: 'words', mappers: 3, reducers: 2, combiner: 'none' }).runAll();
  assert.equal(run.log.length, 6);
  assert.match(run.log[3], /^Shuffle: 30 pairs crossed the network, each to the reduce task its key belongs to\. Reduce tasks received 15, 15\.$/);
});

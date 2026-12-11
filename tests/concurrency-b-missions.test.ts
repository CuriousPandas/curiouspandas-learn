// The four labs' missions, played. For each: nothing is ticked before the learner acts, the
// intended route ticks every step in order, and the tempting wrong route does not pass the
// step it is tempting on. Records are produced by running the real lab logic, never typed in,
// so a mission cannot pass here on a state the lab could not reach.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Mission } from '../src/lib/missions.ts';
import { EVENT_LOOP_MISSION, MAPREDUCE_MISSION, MESSAGE_MISSION, SPEEDUP_MISSION, type GraphRun, type LoopState, type MapReduceState, type MsgState, type SpeedupState } from '../src/lib/concurrency/b-missions.ts';
import { LoopSim, build, finishedRun, report, type LabConfig } from '../src/lib/concurrency/evloop.ts';
import { MsgWorld, NO_OPTIONS, type Move, type Options, type ScenarioId } from '../src/lib/concurrency/msg.ts';
import { measure, schedule, sumGraph, type Shape } from '../src/lib/concurrency/par-graph.ts';
import { MapReduceRun, type Config } from '../src/lib/concurrency/par-mapreduce.ts';

/** Steps ticked, counted in order the way mountMission shows them. */
const ticked = <S>(m: Mission<S>, s: S) => { let n = 0; for (const st of m.steps) { if (!st.done(s)) break; n++; } return n; };
const whyOf = <S>(m: Mission<S>, s: S) => m.steps[ticked(m, s)]?.why?.(s) ?? '';

test('every mission starts with nothing ticked, has hints, and says what happened at the end', () => {
  for (const m of [EVENT_LOOP_MISSION, MESSAGE_MISSION, SPEEDUP_MISSION, MAPREDUCE_MISSION] as Mission<unknown>[]) {
    assert.equal(ticked(m, m.setup()), 0, m.id);
    assert.ok(m.steps.length >= 5);
    for (const st of m.steps) assert.ok(st.hint, `${m.id}: every step has a hint`);
    assert.ok(m.debrief.length > 200);
    assert.match(m.id, /^conc-/);
    assert.ok(!m.debrief.includes('—') && !/\bsimply\b|\bjust\b/i.test(m.debrief + m.steps.map((s) => s.text + s.hint).join(' ')));
  }
  assert.deepEqual([EVENT_LOOP_MISSION.id, MESSAGE_MISSION.id, SPEEDUP_MISSION.id, MAPREDUCE_MISSION.id], ['conc-event-loop', 'conc-message-lab', 'conc-speedup-lab', 'conc-mapreduce-lab']);
});

// ---- Event loop --------------------------------------------------------------------------------

const loopRun = (s: LoopState, c: Partial<LabConfig>) => {
  const cfg: LabConfig = { scenario: 'orders', mode: 'loop', how: 'one', gap: 0, pause: true, ...c };
  s.runs.push(finishedRun(cfg, new LoopSim(build(cfg), cfg.mode).runAll()));
};

test('event loop: the intended route, and the routes that must not pass', () => {
  const m = EVENT_LOOP_MISSION, s = m.setup();
  // The loop first does not tick step 1, which asks for one at a time.
  loopRun(s, { scenario: 'orders', mode: 'loop' });
  assert.equal(ticked(m, s), 0);
  loopRun(s, { scenario: 'orders', mode: 'blocking' });
  assert.equal(ticked(m, s), 2, 'the loop run made earlier now counts for step 2');
  // The report served one at a time is not the report on the loop.
  loopRun(s, { scenario: 'report', mode: 'blocking', how: 'one' });
  assert.equal(ticked(m, s), 2);
  loopRun(s, { scenario: 'report', how: 'one' });
  assert.equal(ticked(m, s), 3);
  // 50 ms pieces are not small enough, and the mission says why.
  loopRun(s, { scenario: 'report', how: 'chunks50' });
  assert.equal(ticked(m, s), 3);
  assert.equal(whyOf(m, s), 'That run kept a quick request waiting 101 ms. Each piece of the report still holds the thread for as long as the piece lasts.');
  loopRun(s, { scenario: 'report', how: 'chunks10' });
  assert.equal(ticked(m, s), 4);
  // Spacing the requests gives 2 and passes neither counter step.
  loopRun(s, { scenario: 'counter', gap: 20, pause: true });
  assert.equal(ticked(m, s), 4);
  loopRun(s, { scenario: 'counter', gap: 0, pause: true });
  assert.equal(ticked(m, s), 5);
  assert.equal(whyOf(m, s), '', 'the last run was the honest one, so no scolding');
  loopRun(s, { scenario: 'counter', gap: 20, pause: true });
  assert.equal(ticked(m, s), 5);
  assert.match(whyOf(m, s), /happened to arrive after the first had finished/);
  loopRun(s, { scenario: 'counter', gap: 0, pause: false });
  assert.equal(ticked(m, s), 6);
  // The worker thread is the other accepted answer to step 4.
  const t = m.setup();
  for (const c of [{ mode: 'blocking' as const }, {}, { scenario: 'report' as const }, { scenario: 'report' as const, how: 'worker' as const }]) loopRun(t, c);
  assert.equal(ticked(m, t), 4);
  // The figures the debrief quotes.
  assert.match(m.debrief, /from 132 ms to 64/);
  assert.match(m.debrief, /200 ms of sums in one piece kept every other customer waiting until it was over/);
  // The debrief once said the report "held every other customer for 200 ms". Neither was held
  // that long: they arrive at 5 and 50 ms and are first served at 200 and 202 (review C2-17).
  assert.ok(!m.debrief.includes('for 200 ms'));
  {
    const s = new LoopSim(report('one'), 'loop').runAll();
    const firstServed = (name: string) => parseInt(s.log.find((l) => l.includes(`${name}: read the request`))!, 10);
    assert.deepEqual([firstServed('quick 1') - 5, firstServed('quick 2') - 50], [195, 152]);
  }
});

// ---- Messages ----------------------------------------------------------------------------------

function msgRun(s: MsgState, scenario: ScenarioId, o: Partial<Options>, script: string[]) {
  const w = new MsgWorld(scenario, { ...NO_OPTIONS, ...o });
  for (const line of script) {
    if (line === 'timeout') { w.apply({ k: 'timeout' }); continue; }
    const [verb, ...rest] = line.split(' ');
    const want = rest.join(' ');
    const msg = w.net.find((x) => `${x.from}:${MsgWorld.text(x)}` === want || MsgWorld.text(x) === want);
    assert.ok(msg, `no message "${want}" in flight`);
    w.apply({ k: verb, id: msg.id } as Move);
  }
  assert.ok(w.finished, `the run "${script.join(', ')}" is not over`);
  s.runs.push({ scenario: w.scenario, opt: { ...w.opt }, value: w.value, lost: w.lost, handled: w.handled, phase: w.shop.phase });
}

test('messages: the intended route, and the routes that must not pass', () => {
  const m = MESSAGE_MISSION, s = m.setup();
  // In order is not the task; neither is losing "set 2".
  msgRun(s, 'letters', {}, ['deliver set 1', 'deliver set 2']);
  msgRun(s, 'letters', {}, ['deliver set 1', 'lose set 2']);
  assert.equal(ticked(m, s), 0);
  msgRun(s, 'letters', {}, ['deliver set 2', 'deliver set 1']);
  assert.equal(ticked(m, s), 1);
  // One client completely before the other gives 2. Losing a set gives 1 by cheating.
  msgRun(s, 'getset', {}, ['deliver client 1:get', 'deliver value is 0', 'deliver set 1', 'deliver client 2:get', 'deliver value is 1', 'deliver set 2']);
  msgRun(s, 'getset', {}, ['deliver client 1:get', 'deliver value is 0', 'deliver set 1', 'lose client 2:get']);
  assert.equal(ticked(m, s), 1);
  msgRun(s, 'getset', {}, ['deliver client 1:get', 'deliver client 2:get', 'deliver value is 0', 'deliver value is 0', 'deliver set 1', 'deliver set 1']);
  assert.equal(ticked(m, s), 2);
  // Exploring some other scenario is not exploring "add".
  s.explored.push('getset');
  assert.equal(ticked(m, s), 2);
  s.explored.push('add');
  assert.equal(ticked(m, s), 3);
  // Losing the request (not the answer) and retrying takes the money once: not step 4.
  msgRun(s, 'pay', { retry: true }, ['lose pay 10 (request 1)', 'timeout', 'deliver pay 10 (request 1)', 'deliver ok (request 1)']);
  assert.equal(ticked(m, s), 3);
  const twice = ['deliver pay 10 (request 1)', 'lose ok (request 1)', 'timeout', 'deliver pay 10 (request 1)', 'deliver ok (request 1)'];
  msgRun(s, 'pay', { retry: true }, twice);
  assert.equal(ticked(m, s), 4);
  // Turning the retry off avoids the double charge and does not pass, and the mission says why.
  msgRun(s, 'pay', { retry: false }, ['deliver pay 10 (request 1)', 'lose ok (request 1)', 'timeout']);
  assert.equal(ticked(m, s), 4);
  assert.match(whyOf(m, s), /left not knowing whether it was taken at all\. Keep the retry\./);
  // Request numbers on, but a run where only one request ever reached the bank proves nothing.
  msgRun(s, 'pay', { retry: true, ids: true }, ['deliver pay 10 (request 1)', 'deliver ok (request 1)']);
  assert.equal(ticked(m, s), 4);
  assert.match(whyOf(m, s), /Only one request reached the bank in that run/);
  msgRun(s, 'pay', { retry: true, ids: true }, twice);
  assert.equal(ticked(m, s), 5);
  // The impatient shop (nothing lost) is another accepted way to be charged twice.
  const t = m.setup();
  msgRun(t, 'pay', { retry: true }, ['timeout', 'deliver pay 10 (request 1)', 'deliver pay 10 (request 1)', 'deliver ok (request 1)', 'deliver ok (request 1)']);
  assert.ok(m.steps[3].done(t));
});

// ---- Speedup -----------------------------------------------------------------------------------

const graphRun = (s: SpeedupState, shape: Shape, setup: number, cores: number): GraphRun => {
  const x = measure(sumGraph(shape, 16, setup), cores);
  const r = { shape, setup, cores, ticks: x.ticks, work: x.work, span: x.span };
  s.runs.push(r);
  return r;
};

test('speedup: the intended route, and the routes that must not pass', () => {
  const m = SPEEDUP_MISSION, s = m.setup();
  graphRun(s, 'tree', 0, 1);
  assert.equal(ticked(m, s), 0, 'the tree on one core is not the running total on one core');
  assert.equal(graphRun(s, 'chain', 0, 1).ticks, 15);
  assert.equal(ticked(m, s), 1);
  assert.equal(graphRun(s, 'chain', 0, 8).ticks, 15);
  assert.equal(ticked(m, s), 2);
  // Four blocks on 8 cores take 5 ticks, and the mission says why that is not 4.
  assert.equal(graphRun(s, 'blocks', 0, 8).ticks, 5);
  assert.equal(ticked(m, s), 2);
  assert.equal(whyOf(m, s), 'Four blocks take 5 ticks on 8 cores: each block is still a chain of 3, and only 4 of the 8 cores have anything to do.');
  // Check that sentence: in the blocks schedule on 8 cores no tick uses more than 4.
  assert.equal(Math.max(...schedule(sumGraph('blocks'), 8).map((t) => t.length)), 4);
  // The tree with setup on 8 cores takes 9, not 4.
  graphRun(s, 'tree', 5, 8);
  assert.equal(ticked(m, s), 2);
  assert.equal(graphRun(s, 'tree', 0, 8).ticks, 4);
  assert.equal(ticked(m, s), 3);
  assert.equal(graphRun(s, 'tree', 0, 16).ticks, 4);
  assert.equal(ticked(m, s), 4);
  const last = graphRun(s, 'tree', 5, 16);
  assert.equal(ticked(m, s), 5);
  // The debrief's figures.
  assert.deepEqual([last.work, last.span, last.ticks], [20, 9, 9]);
  assert.match(m.debrief, /fell to 20 \/ 9, about 2\.2/);
  assert.equal((20 / 9).toFixed(1), '2.2');
  assert.match(m.debrief, /a chain of 15/);
});

// ---- MapReduce ---------------------------------------------------------------------------------

function mrRun(s: MapReduceState, c: Partial<Config>, crashAfter?: { steps: number; task: number }) {
  const config: Config = { job: 'words', mappers: 3, reducers: 2, combiner: 'none', ...c };
  const run = new MapReduceRun(config);
  if (crashAfter) { for (let i = 0; i < crashAfter.steps; i++) run.step(); run.crash(crashAfter.task); }
  run.runAll();
  s.runs.push({ ...run.config, correct: run.correct, reruns: run.reruns, pairsSent: run.pairsSent });
  return run;
}

test('map-reduce: the intended route, and the routes that must not pass', () => {
  const m = MAPREDUCE_MISSION, s = m.setup();
  mrRun(s, { mappers: 2 });
  assert.equal(ticked(m, s), 0, 'two map tasks is not the three asked for');
  assert.equal(mrRun(s, {}).pairsSent, 30);
  assert.equal(ticked(m, s), 1);
  assert.equal(mrRun(s, { combiner: 'same' }).pairsSent, 20);
  assert.equal(ticked(m, s), 2);
  // Killing a worker that has done nothing, or after the shuffle, re-runs nothing.
  mrRun(s, {}, { steps: 0, task: 1 });
  assert.equal(ticked(m, s), 2);
  assert.match(whyOf(m, s), /No map task had to be run again in that job/);
  mrRun(s, {}, { steps: 4, task: 1 });
  assert.equal(ticked(m, s), 2);
  mrRun(s, {}, { steps: 1, task: 1 });
  assert.equal(ticked(m, s), 3);
  // The average with the reduce function as combiner: wrong with 3 map tasks, and "right" with 1.
  mrRun(s, { job: 'temps', combiner: 'same', mappers: 1 });
  assert.equal(ticked(m, s), 3);
  mrRun(s, { job: 'temps', combiner: 'same' });
  assert.equal(ticked(m, s), 4);
  // Two ways to get the right averages that do not pass the last step.
  mrRun(s, { job: 'temps', combiner: 'none' });
  assert.equal(ticked(m, s), 4);
  assert.match(whyOf(m, s), /every reading crossed the network\. Keep a combiner\./);
  mrRun(s, { job: 'temps', combiner: 'sumcount', mappers: 1 });
  assert.equal(ticked(m, s), 4);
  assert.match(whyOf(m, s), /With one map task there is nothing to combine across/);
  mrRun(s, { job: 'temps', combiner: 'sumcount' });
  assert.equal(ticked(m, s), 5);
});

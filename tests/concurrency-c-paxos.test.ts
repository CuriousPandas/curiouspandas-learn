// The Consensus Lab claims that single-decree Paxos never chooses two values. This file
// searches for a counter-example and fails to find one, within these bounds, which the lesson
// states in the same numbers:
//
//   A. 3 acceptors, 2 proposers, one proposal number each. Every order of delivery, every
//      message delivered any number of times or never, every moment a proposer could start.
//      Searched twice: every state as it stands, and with states that differ only by renaming
//      acceptors merged. The two must agree, which is what licenses the merging below.
//   B. As A, and any machine (acceptor or proposer) may also stop for good at any step.
//   C. 3 acceptors, proposer X may use two proposal numbers and Y one, so X can start again
//      at any moment after Y has got in its way.
//   D. 5 acceptors, 2 proposers, one number each. Proposers are never told their proposal was
//      accepted, so they never stop: that leaves more runs than the full model, not fewer.
//
// With either rule switched off the same search must find a run that chooses two values, and
// that run must replay. A search that cannot fail proves nothing by passing.
//
// What none of this covers: more proposal numbers than stated, more machines, machines that
// restart, machines that lie, or the liveness of the protocol. It is a bounded search, not a proof.
//
// CONC_C_DEEP=1 adds two larger searches (minutes, and several GB of memory for the second).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PyProgram } from '../src/lib/py/vm.ts';
import { LAB, PAGE_SEARCH, PAXOS, PaxosLab, VALUES, broken, chosenValues, duel, initial, majority, moves, msgKey, play, search, step, type Action, type Config, type Found, type Rules } from '../src/lib/concurrency/dist-paxos.ts';
import { CONSENSUS_MISSION } from '../src/lib/concurrency/dist-missions.ts';
import type { Mission } from '../src/lib/missions.ts';
import { python, runPython } from './helpers/python.ts';

python();

const NO_ADOPT: Rules = { adopt: false, promise: true };
const NO_PROMISE: Rules = { adopt: true, promise: false };
const NEITHER: Rules = { adopt: false, promise: false };
const n = (x: number) => x.toLocaleString('en-GB');
const lesson = readFileSync('src/content/lessons/concurrency/consensus.mdx', 'utf8').replace(/\r\n/g, '\n');
const says = (t: string) => assert.ok(lesson.includes(t), `the lesson no longer says: ${t}`);
const clean = (f: Found, what: string) => {
  assert.equal(f.gaveUp, false, `${what}: the search hit its limit, so "no violation" would mean nothing`);
  assert.equal(f.violation, null, `${what}: ${f.violation?.what}\n${f.violation?.notes.join('\n')}`);
  // Something must actually be choosable, or "never two values" would be true of a protocol that does nothing.
  assert.deepEqual(f.outcomes, ['', 'X', 'Y'], `${what}: outcomes`);
};

const A: Config = { acceptors: 3, proposers: 2, rounds: 1 };

test('A. 3 acceptors, one number each: no run chooses two values, searched with and without merging renamed acceptors', () => {
  assert.deepEqual(PAGE_SEARCH, A);
  const full = search(PAXOS, A, { symmetric: false }), merged = search(PAXOS, A);
  clean(full, 'full'); clean(merged, 'merged');
  assert.deepEqual([full.states, full.steps, full.depth], [31329, 101361, 22]);
  assert.deepEqual([merged.states, merged.steps, merged.depth], [5489, 17884, 22]);
  // Merging can only make a search smaller, and by no more than the 3! = 6 ways to rename three acceptors.
  assert.ok(merged.states <= full.states && full.states <= 6 * merged.states);
  says(`${n(merged.states)} situations`); says(`${n(merged.steps)} steps`); says(`${n(full.states)}`);
});

test('with a rule switched off, the same search finds a run that chooses two values, and it replays', () => {
  for (const [rules, name] of [[NO_ADOPT, 'adopt off'], [NO_PROMISE, 'promise off'], [NEITHER, 'both off']] as const) {
    for (const symmetric of [false, true]) {
      const f = search(rules, A, { symmetric });
      assert.ok(f.violation, `${name}: nothing found`);
      assert.equal(f.violation.what, 'two values are chosen: X and Y');
      // Breadth-first, so no shorter run does it. 14 with or without merging.
      assert.equal(f.violation.trace.length, 14, name);
      const again = play(f.violation.trace, rules, A);
      assert.equal(again.ignored.length, 0, 'every step of the run it found does something');
      assert.deepEqual(chosenValues(again.state, A), [0, 1]);
      assert.equal(broken(again.state, A), 'two values are chosen: X and Y');
      assert.deepEqual(again.notes, f.violation.notes);
      // The same steps under Paxos's rules never choose two values. (Some steps may now be ignored.)
      assert.ok(chosenValues(play(f.violation.trace, PAXOS, A).state, A).length <= 1);
    }
  }
  says('14 steps');
  // Five acceptors: the shortest disagreement needs three acceptances each, so more steps.
  const five = search(NO_ADOPT, { acceptors: 5, proposers: 2, rounds: 1, learn: false });
  assert.equal(five.violation?.trace.length, 20);
});

test('B. any machine may stop at any step: still no run chooses two values', () => {
  const f = search(PAXOS, { ...A, crashes: true });
  clean(f, 'with crashes');
  assert.deepEqual([f.states, f.steps, f.depth], [171344, 706528, 27]);
  says(n(f.states));
  // A stopped acceptor really is stopped: deliveries to it change nothing, in every state the lab can reach.
  let s = initial(LAB);
  s = step(s, { t: 'start', p: 0 }, PAXOS, LAB).state;
  s = step(s, { t: 'crashA', a: 0 }, PAXOS, LAB).state;
  const o = step(s, { t: 'deliver', key: msgKey({ kind: 'prepare', ballot: 1, acceptor: 0 }) }, PAXOS, LAB);
  assert.deepEqual([o.changed, o.ignored, o.note], [false, true, 'acceptor 1 has stopped']);
  assert.ok(!moves(s, PAXOS, LAB).some((m) => m.action.t === 'deliver' && m.action.key.endsWith(':0')));
});

test('C. X may start a second proposal at any moment: still no run chooses two values', () => {
  const f = search(PAXOS, { acceptors: 3, proposers: 2, rounds: [2, 1] });
  clean(f, 'X twice');
  assert.deepEqual([f.states, f.steps, f.depth], [216213, 709411, 31]);
  says(n(f.states));
});

test('D. five acceptors: no run chooses two values', () => {
  const f = search(PAXOS, { acceptors: 5, proposers: 2, rounds: 1, learn: false });
  clean(f, 'five');
  assert.deepEqual([f.states, f.steps, f.depth], [25686, 99050, 28]);
  says(n(f.states));
  // "learn: false" leaves out only deliveries to proposers, and so leaves proposers free for longer:
  // on the small configuration it reaches every outcome the full model does.
  const small = search(PAXOS, { ...A, learn: false });
  clean(small, 'small, proposers never told');
  assert.ok(small.states < 5489);
});

test('deep searches, when asked for', { skip: process.env.CONC_C_DEEP ? false : 'set CONC_C_DEEP=1 (and --max-old-space-size=8000) to run' }, () => {
  const five = search(PAXOS, { acceptors: 5, proposers: 2, rounds: 1 }, { limit: 12_000_000 });
  clean(five, 'five, full');
  assert.deepEqual([five.states, five.steps, five.depth], [851820, 4569939, 34]);
  const twice = search(PAXOS, { acceptors: 3, proposers: 2, rounds: 2, learn: false }, { limit: 12_000_000 });
  clean(twice, 'two numbers each');
  assert.deepEqual([twice.states, twice.steps, twice.depth], [1389661, 3747415, 36]);
});

test('the duel uses up every proposal number and chooses nothing, however many numbers there are', () => {
  for (let rounds = 1; rounds <= 8; rounds++) {
    const cfg: Config = { ...LAB, rounds };
    const d = play(duel(cfg), PAXOS, cfg);
    assert.deepEqual(chosenValues(d.state, cfg), [], `${rounds} rounds`);
    assert.equal(broken(d.state, cfg), null);
    assert.deepEqual(d.state.prop.map((p) => p.rounds), [rounds, rounds]);
    // Every accept request but the very last proposal's was ignored: 5 acceptors x (2 x rounds - 1) proposals.
    assert.equal(d.notes.filter((t) => /promised to accept nothing numbered below/.test(t)).length, 5 * (2 * rounds - 1));
    assert.ok(d.state.msgs.every((m) => m.kind !== 'accepted'), 'nothing was ever accepted');
  }
  // Left alone, one proposer does get its value chosen: nothing is wrong with the protocol, only with the schedule.
  const lab = new PaxosLab();
  lab.start(0);
  for (const kind of ['prepare', 'promise', 'accept', 'accepted'] as const) lab.deliverGroup(kind, 1);
  assert.deepEqual(lab.chosen(), ['X']);
  assert.equal(lab.state.prop[0].phase, 'done');
});

test('majorities: the table, the code lab and real Python agree', () => {
  const labs = [...lesson.matchAll(/code=\{`([\s\S]*?)`\}/g)].map((m) => m[1]);
  assert.equal(labs.length, 1);
  const p = new PyProgram(labs[0]); p.run();
  assert.equal(p.status, 'done', `${p.error?.type}: ${p.error?.message}`);
  const r = runPython(labs[0]);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(p.stdout, r.stdout);
  const lines = p.stdout.trimEnd().split('\n');
  for (let k = 1; k <= 7; k++) assert.equal(lines[k - 1], `${k} machines: majority ${majority(k)}, survives ${k - majority(k)} stopped`);
  // All 10 ways to pick 3 of 5, and all 100 ordered pairs of them, counted here a different way.
  const groups: number[][] = [];
  for (let mask = 0; mask < 32; mask++) { const g = [0, 1, 2, 3, 4].filter((i) => mask & (1 << i)); if (g.length === 3) groups.push(g); }
  const sharing = groups.flatMap((g) => groups.map((h) => g.some((x) => h.includes(x)))).filter(Boolean).length;
  assert.deepEqual([groups.length, sharing], [10, 100]);
  assert.equal(lines[7], '10 majorities, 100 pairs, 100 share a machine');
  // The table in the lesson.
  for (const k of [1, 2, 3, 4, 5, 6, 7]) says(`| ${k} | ${majority(k)} | ${k - majority(k)} |`);
  // Two groups of 2 out of 4 can miss each other, which is why half is not enough.
  assert.ok(![0, 1].some((x) => [2, 3].includes(x)));
});

const ticked = <S>(m: Mission<S>, s: S) => { let k = 0; for (const st of m.steps) { if (!st.done(s)) break; k++; } return k; };
const group = (l: PaxosLab, ballot: number, kinds: readonly ('prepare' | 'promise' | 'accept' | 'accepted')[]) => { for (const k of kinds) l.deliverGroup(k, ballot); };

test('mission: the intended route, and the routes that must not count', () => {
  const s = CONSENSUS_MISSION.setup(), l = s.lab;
  assert.equal(ticked(CONSENSUS_MISSION, s), 0);
  // Getting X chosen under Paxos's own rules is not step 1: the step is about the rule being off.
  l.start(0); group(l, 1, ['prepare', 'promise', 'accept']);
  assert.deepEqual(l.chosen(), ['X']);
  assert.equal(ticked(CONSENSUS_MISSION, s), 0);
  assert.match(CONSENSUS_MISSION.steps[0].why!(s), /Change it first/);
  // And under Paxos's rules a second proposer cannot get Y chosen.
  l.start(1); group(l, 2, ['prepare', 'promise', 'accept']);
  assert.deepEqual(l.chosen(), ['X']);
  assert.match(l.log.find((e) => /must propose X/.test(e.note))!.note, /proposer Y has promises from a majority\. One of them had accepted proposal 1 with value X\. So it must propose X, not its own Y/);

  l.reset(NO_ADOPT);
  l.start(0); group(l, 1, ['prepare', 'promise', 'accept']);
  assert.deepEqual(l.chosen(), ['X']);
  assert.equal(ticked(CONSENSUS_MISSION, s), 1);
  assert.equal(l.canReplay(), false);
  l.start(1); group(l, 2, ['prepare', 'promise', 'accept']);
  assert.deepEqual(l.chosen(), ['X', 'Y']);
  assert.equal(ticked(CONSENSUS_MISSION, s), 2);
  const steps = l.log.length;
  const r = l.replay();
  assert.deepEqual(r.values, ['X']);
  assert.equal(l.log.length, steps, 'the replay takes the same steps');
  assert.deepEqual(l.rules, PAXOS);
  assert.equal(ticked(CONSENSUS_MISSION, s), 3);
  // Searching only with Paxos's rules is not enough: the learner has to see the search find something.
  assert.equal(l.searchAll().violation, null);
  assert.equal(ticked(CONSENSUS_MISSION, s), 3);
  assert.match(CONSENSUS_MISSION.steps[3].why!(s), /rule switched off first/);
  l.reset(NO_PROMISE);
  assert.equal(l.searchAll().violation?.trace.length, 14);
  assert.equal(ticked(CONSENSUS_MISSION, s), 4);

  // The duel. One side losing is not a duel.
  l.reset(PAXOS);
  l.start(0); group(l, 1, ['prepare', 'promise']);
  l.start(1); group(l, 2, ['prepare', 'promise']);
  group(l, 1, ['accept']);
  assert.equal(l.log.filter((e) => e.ignored).length, 5);
  assert.equal(ticked(CONSENSUS_MISSION, s), 4);
  l.start(0); group(l, 3, ['prepare', 'promise']);
  group(l, 2, ['accept']);
  assert.deepEqual(l.chosen(), []);
  assert.equal(ticked(CONSENSUS_MISSION, s), 5);

  // Two stopped: three of five is still a majority.
  l.reset(PAXOS);
  l.crash(4);
  l.start(0); group(l, 1, ['prepare', 'promise', 'accept']);
  assert.deepEqual(l.chosen(), ['X']);
  assert.equal(ticked(CONSENSUS_MISSION, s), 5, 'one stopped is not two');
  l.reset(PAXOS);
  l.crash(3); l.crash(4);
  l.start(0); group(l, 1, ['prepare', 'promise', 'accept']);
  assert.deepEqual(l.chosen(), ['X']);
  assert.equal(ticked(CONSENSUS_MISSION, s), 6);
  // A third stops. Starting is not enough: the round has to be played out to show it goes nowhere.
  l.crash(2);
  l.start(1);
  assert.equal(ticked(CONSENSUS_MISSION, s), 6);
  group(l, 2, ['prepare', 'promise']);
  assert.equal(l.state.prop[1].promises.length, 2);
  assert.equal(l.state.prop[1].phase, 'preparing');
  assert.equal(ticked(CONSENSUS_MISSION, s), 7);
  // And the value chosen before the third stop is still the one chosen.
  assert.deepEqual(l.chosen(), ['X']);
  assert.equal(broken(l.state, l.cfg), null);
});

test('the lesson states the papers as they are, and the bounds of the search', () => {
  says('builds_on: [concurrency/consistency-and-partitions]');
  says('"no completely asynchronous consensus protocol can tolerate even a single unannounced process death"');
  says('"a typical cluster of five servers can tolerate the failure of any two servers."');
  says('"Only a single value is chosen, and"');
  says('That is a search, not a proof');
  const body = lesson.replace(/<Quiz[\s\S]*?\/>/g, '');
  assert.doesNotMatch(body, /\b(we|this lab|the lab|the page|the tests?) (have |has )?prove[sd]?\b/i);
  assert.doesNotMatch(body, /Paxos (always|is guaranteed to) (terminates?|finish(es)?|choose[s]? a value)/i);
  assert.ok(!lesson.includes('—'), 'no em dashes');
  assert.doesNotMatch(lesson, /\bsimply\b/i);
  assert.doesNotMatch(lesson.replace(/"[^"\n]*"/g, ''), /\bjust\b/i);
  assert.equal((lesson.match(/<Quiz\b/g) ?? []).length, 3);
  for (const part of ['<GoDeeper', '<Callout kind="real"', '<Callout kind="trap"', '## What to remember', '<ConsensusLab />']) says(part);
  assert.equal(VALUES[0], 'X');
  const a: Action = { t: 'start', p: 0 };
  assert.equal(step(initial(LAB), a, PAXOS, LAB).changed, true);
});

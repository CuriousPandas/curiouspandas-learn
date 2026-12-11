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
//      accepted. With one number each that changes nothing an acceptor can do: it skips only the
//      bookkeeping of what each proposer has heard. So this row checks "one value" over the same
//      acceptor behaviour as the full model, and does not check the third requirement
//      ("never learns a value was chosen unless it was").
//
// With either rule switched off the same search must find a run that chooses two values, and
// that run must replay. A search that cannot fail proves nothing by passing.
//
// What none of this covers: more proposal numbers than stated, more machines, machines that
// restart, machines that lie, or the liveness of the protocol. It is a bounded search, not a proof.
//
// The acceptor here treats accepting proposal n as a promise for n, which the paper's wording
// does not spell out. Every run of it is a run of the paper's acceptor with a promise lost, so
// "no two values" for the paper's acceptor would imply it here, and not the other way round:
// the paper's acceptor has further runs that these searches do not cover. The lesson says so.
//
// CONC_C_DEEP=1 adds two larger searches. Run 2026-12-11 on Node 24 at its default heap limit,
// with no --max-old-space-size: the gated test passed in 147 s. One at a time: five acceptors in
// full, 78 s and 0.85 GB peak; two numbers each, 173 s and 1.5 GB peak. (An earlier note here
// said several GB and asked for an 8 GB heap. Neither was measured.)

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
  // "learn: false" leaves out only deliveries to proposers: on the small configuration it
  // reaches every outcome the full model does, in fewer states.
  const small = search(PAXOS, { ...A, learn: false });
  clean(small, 'small, proposers never told');
  assert.ok(small.states < 5489);
  says('proposers never told');
});

test('deep searches, when asked for', { skip: process.env.CONC_C_DEEP ? false : 'set CONC_C_DEEP=1 to run' }, () => {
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
  // The lesson tells the learner how to see that: three edits, spelled out, and the line they
  // print. (It used to say "change the 3-machine groups to groups of 2 out of 4", which no
  // single number in the code does.)
  const lines2 = labs[0].split('\n');
  const edited = lines2.filter((line) => !line.includes('for c in')).join('\n').replace('for a in range(5)', 'for a in range(4)').replace('for b in range(a + 1, 5)', 'for b in range(a + 1, 4)').replace('[a, b, c]', '[a, b]');
  assert.equal(lines2.length - edited.split('\n').length, 1);
  assert.ok(edited.includes('for a in range(4)') && edited.includes('for b in range(a + 1, 4)') && edited.includes('groups.append([a, b])') && !edited.includes('5)'));
  const half = new PyProgram(edited); half.run();
  assert.equal(half.status, 'done', `${half.error?.type}: ${half.error?.message}`);
  assert.equal(half.stdout, runPython(edited).stdout);
  assert.equal(half.stdout.trimEnd().split('\n').at(-1), '6 majorities, 36 pairs, 30 share a machine');
  says('"6 majorities, 36 pairs, 30 share a machine"');
  says('delete the `for c` line, change the `5` to `4` in the two `for` lines that are left, and append `[a, b]`');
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
  // The original failure (review finding C3-07): the step ticked when X was chosen with all
  // five running and two were stopped afterwards, so three-of-five was never exercised.
  l.reset(PAXOS);
  l.start(0); group(l, 1, ['prepare', 'promise', 'accept']);
  assert.deepEqual(l.chosen(), ['X']);
  l.crash(3); l.crash(4);
  assert.equal(l.down(), 2);
  assert.equal(l.seen.survivedTwo, false, 'chosen first, stopped afterwards: not what the step asks');
  assert.equal(ticked(CONSENSUS_MISSION, s), 5);
  assert.match(CONSENSUS_MISSION.steps[5].why!(s), /not in that order/);
  // Nor when the two stopped acceptors cast two of the three votes before stopping.
  l.reset(PAXOS);
  l.start(0); group(l, 1, ['prepare', 'promise']);
  l.deliver(msgKey({ kind: 'accept', ballot: 1, acceptor: 3 })); l.deliver(msgKey({ kind: 'accept', ballot: 1, acceptor: 4 }));
  l.crash(3); l.crash(4);
  l.deliver(msgKey({ kind: 'accept', ballot: 1, acceptor: 0 }));
  assert.deepEqual(l.chosen(), ['X']);
  assert.equal(ticked(CONSENSUS_MISSION, s), 5, 'two of the three votes came from acceptors that then stopped');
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

// The original failure (review finding C3-08): an acceptor that had seen no prepare at all
// accepted proposal 2, was then handed prepare 1, and the lab said "acceptor 5 has already
// answered a prepare numbered 2, so it ignores 1". It had answered none. The behaviour (an
// acceptance counts as a promise) is kept; the sentence and the lesson now say what it is.
test('an acceptor that accepted without a prepare is not said to have answered one', () => {
  const key = (kind: 'prepare' | 'promise' | 'accept', ballot: number, acceptor: number) => msgKey({ kind, ballot, acceptor });
  const l = new PaxosLab();
  l.start(0); l.start(1);
  for (const a of [0, 1, 2]) l.deliver(key('prepare', 2, a));
  for (const a of [0, 1, 2]) l.deliver(key('promise', 2, a));
  const took = l.deliver(key('accept', 2, 4));
  assert.equal(took.note, 'acceptor 5 accepts proposal 2 with value Y');
  assert.ok(!l.state.msgs.some((m) => m.kind === 'promise' && m.acceptor === 4), 'acceptor 5 has answered no prepare');
  assert.equal(l.state.acc[4].promised, 2, 'accepting 2 counts as promising 2');
  const lower = l.deliver(key('prepare', 1, 4));
  assert.deepEqual([lower.changed, lower.ignored], [false, true]);
  assert.doesNotMatch(lower.note, /answered a prepare/);
  assert.equal(lower.note, 'acceptor 5 has accepted proposal 2, and accepting counts as a promise to go no lower, so it ignores 1');
  assert.equal(l.deliver(key('prepare', 2, 4)).note, 'acceptor 5 has already accepted proposal 2, so this prepare comes too late to matter');
  // An acceptor that did answer a prepare is still described that way.
  assert.equal(l.deliver(key('prepare', 1, 0)).note, 'acceptor 1 has already answered a prepare numbered 2, so it ignores 1');
  assert.equal(l.deliver(key('prepare', 2, 0)).note, 'acceptor 1 has already answered this');
  // And the lesson states the rule the lab follows.
  says('accepting proposal `n` also counts as promising `n`');
  // The state the lab's acceptor is in is the one the paper's acceptor reaches when prepare 2
  // arrives first and its promise is lost: same promised number, same accepted proposal.
  const paper = new PaxosLab();
  paper.start(0); paper.start(1);
  for (const a of [0, 1, 2, 4]) paper.deliver(key('prepare', 2, a));
  for (const a of [0, 1, 2]) paper.deliver(key('promise', 2, a));
  paper.deliver(key('accept', 2, 4));
  assert.deepEqual(paper.state.acc[4], l.state.acc[4]);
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

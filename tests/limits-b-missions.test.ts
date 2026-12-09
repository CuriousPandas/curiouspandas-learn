// The five labs' missions, played. For each: nothing is ticked before the learner acts, the
// intended route finishes it, the tempting wrong route for a step leaves that step open, and
// a differently shaped right answer also counts. Every number a debrief states is recomputed.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Mission } from '../src/lib/missions.ts';
import { COMPRESSION_MISSION, COPING_MISSION, HALTING_MISSION, INFO_MISSION, NP_MISSION } from '../src/lib/limits/b-missions.ts';
import { CHECKERS, SAMPLES, checkerById, report } from '../src/lib/limits/halting.ts';
import { graphById, search } from '../src/lib/limits/np.ts';
import { factorial } from '../src/lib/limits/approx.ts';
import { entropy } from '../src/lib/limits/entropy.ts';
import { squeezeAll, shorterFiles } from '../src/lib/limits/huffman.ts';

/** Steps ticked, counted in order the way mountMission shows them. */
function ticked<S>(m: Mission<S>, s: S): number {
  let n = 0;
  for (const st of m.steps) { if (!st.done(s)) break; n++; }
  return n;
}
const whyOf = <S>(m: Mission<S>, s: S) => m.steps[ticked(m, s)]?.why?.(s) ?? '';

test('ids, XP and shape: five missions, unique ids under limits-, each with a debrief and hints', () => {
  const all = [HALTING_MISSION, NP_MISSION, COPING_MISSION, INFO_MISSION, COMPRESSION_MISSION];
  assert.deepEqual(all.map((m) => m.id), ['limits-halting-lab', 'limits-np-lab', 'limits-coping-lab', 'limits-info-lab', 'limits-compression-lab']);
  for (const m of all) {
    assert.ok(m.xp >= 50 && m.xp <= 80);
    assert.ok(m.debrief.length > 200);
    assert.ok(m.steps.length >= 4);
    assert.equal(ticked(m as Mission<unknown>, m.setup()), 0, `${m.id}: a step is already ticked on load`);
    for (const st of m.steps) assert.ok(st.hint, `${m.id}: every step has a hint`);
    assert.ok(!m.debrief.includes('—') && !/\bjust\b|\bsimply\b/i.test(m.debrief));
  }
});

test('halting: the intended route, in order', () => {
  const s = HALTING_MISSION.setup(), l = s.lab;
  l.run('collatz', 27, 1000);
  assert.equal(ticked(HALTING_MISSION, s), 1);
  // A run that hits the limit on a program that never halts is not the lesson of step 2.
  l.run('forever', 1, 1000);
  assert.equal(ticked(HALTING_MISSION, s), 1);
  assert.match(whyOf(HALTING_MISSION, s), /does stop in the end/);
  l.run('power', 20, 1000);
  assert.equal(ticked(HALTING_MISSION, s), 2);
  // Raising the limit on some other program does not answer step 3.
  l.run('countdown', 500, 2_000_000);
  assert.equal(ticked(HALTING_MISSION, s), 2);
  l.run('power', 20, 2_000_000);
  assert.equal(ticked(HALTING_MISSION, s), 3);
  // Looking at a checker that never runs anything is not looking at a timeout.
  l.view('yes'); l.view('text');
  assert.equal(ticked(HALTING_MISSION, s), 3);
  l.view('run1000-loops');
  assert.equal(ticked(HALTING_MISSION, s), 4);
  // Asking without running beats nothing.
  l.ask('run1000-loops');
  assert.equal(ticked(HALTING_MISSION, s), 4);
  assert.match(whyOf(HALTING_MISSION, s), /Now run the program/);
  l.runContrary('run1000-loops');
  assert.equal(ticked(HALTING_MISSION, s), 5);
  // Beating some other checker is not "more patience".
  l.ask('yes'); l.runContrary('yes');
  assert.equal(ticked(HALTING_MISSION, s), 5);
  l.ask('run100-loops'); l.runContrary('run100-loops');
  assert.equal(ticked(HALTING_MISSION, s), 6);
  assert.match(whyOf(HALTING_MISSION, s), /3 of 6 beaten/);
  for (const c of CHECKERS) { l.ask(c.id); l.runContrary(c.id); }
  assert.equal(ticked(HALTING_MISSION, s), 7);
});

test('halting: another honest route counts (a different slow program, the 100-step checker first)', () => {
  const s = HALTING_MISSION.setup(), l = s.lab;
  l.run('collatz', 27, 2_000_000);
  l.run('countdown', 5000, 1000); l.run('countdown', 5000, 2_000_000);
  l.view('run100-loops'); l.ask('run100-loops'); l.runContrary('run100-loops');
  assert.equal(ticked(HALTING_MISSION, s), 5);
});

test('colouring: a clash, a blank and a search do not pass for a colouring', () => {
  const s = NP_MISSION.setup(), l = s.lab;
  [0, 1, 2, 1, 2, 1].forEach((c, i) => l.paint(i, c));
  assert.equal(ticked(NP_MISSION, s), 0);
  assert.match(whyOf(NP_MISSION, s), /1 exams still have no colour/);
  l.paint(6, 1);
  assert.match(whyOf(NP_MISSION, s), /2 lines clash/);
  l.search();
  assert.equal(ticked(NP_MISSION, s), 0, 'the search finding one is not the learner finding one');
  l.paint(6, 2);
  assert.equal(ticked(NP_MISSION, s), 2, 'coloured, and the search was already run');
  // Four colours on the 12 exams is not the three-colour step.
  l.choose('twelve'); l.setColours(4);
  for (let i = 0; i < 12; i++) l.paint(i, i % 4);
  assert.equal(ticked(NP_MISSION, s), 2);
  assert.match(whyOf(NP_MISSION, s), /Choose the 12 exams and three colours/);
  l.setColours(3); l.clear();
  for (let i = 0; i < 12; i++) l.paint(i, i % 3);
  assert.equal(ticked(NP_MISSION, s), 3);
  // Searching the 11 exams with four colours finds one, which is not the "no" the step asks for.
  l.choose('grotzsch'); l.setColours(4); l.search();
  assert.equal(ticked(NP_MISSION, s), 3);
  l.setColours(3); l.search();
  assert.equal(ticked(NP_MISSION, s), 4);
  l.setColours(4);
  [0, 1, 0, 1, 2, 3, 3, 3, 3, 3, 0].forEach((c, i) => l.paint(i, c));
  assert.equal(ticked(NP_MISSION, s), 5);
});

test('colouring: the debrief\'s numbers', () => {
  assert.match(NP_MISSION.debrief, /12, 24 or 20 comparisons/);
  assert.deepEqual(['seven', 'twelve', 'grotzsch'].map((id) => graphById(id).edges.length), [12, 24, 20]);
  assert.match(NP_MISSION.debrief, /276 colourings of the 7 exams/);
  assert.equal(search(graphById('seven'), 3).triedBeforeFound, 276);
  assert.match(NP_MISSION.debrief, /all 177,147/);
  assert.equal(3 ** 11, 177147);
});

test('round trips: the intended route, and nearest neighbour from a lucky start does not tick "it loses"', () => {
  const s = COPING_MISSION.setup(), l = s.lab;
  l.bound();
  assert.equal(ticked(COPING_MISSION, s), 0, 'branch and bound first does not tick "every ordering"');
  l.every();
  assert.equal(ticked(COPING_MISSION, s), 2);
  l.nearest();
  assert.equal(ticked(COPING_MISSION, s), 2, 'from town A nearest neighbour finds the best trip');
  assert.match(whyOf(COPING_MISSION, s), /Try another starting town/);
  // 2-opt on a trip that is already the best improves nothing, and does not tick the step after.
  l.improve();
  l.setStart(6); l.nearest();
  assert.equal(ticked(COPING_MISSION, s), 3);
  assert.match(whyOf(COPING_MISSION, s), /has to make a nearest-neighbour trip shorter/);
  l.improve();
  assert.equal(ticked(COPING_MISSION, s), 4);
  l.choose('fourteen'); l.tree(); l.bound();
  assert.equal(ticked(COPING_MISSION, s), 4, 'the refusal has not been seen');
  assert.match(whyOf(COPING_MISSION, s), /read why the page won't/);
  assert.throws(() => l.every());
  assert.equal(ticked(COPING_MISSION, s), 5);
  l.choose('wheel'); l.bound();
  assert.equal(ticked(COPING_MISSION, s), 5, 'one road map is not both');
  l.choose('petersen'); l.bound();
  assert.equal(ticked(COPING_MISSION, s), 6);
});

test('round trips: with no exact answer to compare with, nearest neighbour cannot be said to lose', () => {
  const s = COPING_MISSION.setup(), l = s.lab;
  l.every();
  l.choose('ten'); l.nearest();
  assert.equal(ticked(COPING_MISSION, s), 1);
  l.choose('eight'); l.bound();
  l.choose('ten');
  assert.match(whyOf(COPING_MISSION, s), /Run an exact method on this layout first/);
  l.bound();
  assert.equal(ticked(COPING_MISSION, s), 3, 'a different layout is another honest way to see it lose');
  assert.match(COPING_MISSION.debrief, /6,227,020,800/);
  assert.equal(factorial(13), 6227020800);
});

test('information: luck does not pass for halving, and the bench steps need the right number of outcomes', () => {
  const s = INFO_MISSION.setup(), l = s.lab;
  // Seed 1 hides 11. A lucky pair of lopsided questions finds it in two, and must not tick step 1.
  assert.equal(l.round.secret, 11);
  l.ask(10); l.ask(11);
  assert.ok(l.round.found && l.round.asked.length === 2);
  assert.equal(ticked(INFO_MISSION, s), 0);
  // A round that starts well and then stops halving does not count either.
  l.newRound();
  l.ask(8);
  const r = l.round; l.ask(r.lo);
  assert.match(whyOf(INFO_MISSION, s), /did not split what was left in half/);
  while (!l.round.found) l.ask(l.round.lo);
  assert.equal(ticked(INFO_MISSION, s), 0);
  l.newRound();
  while (!l.round.found) l.ask(Math.floor((l.round.lo + l.round.hi - 1) / 2));
  assert.equal(l.round.asked.length, 4);
  assert.equal(ticked(INFO_MISSION, s), 2, 'the lopsided questions asked earlier already answer step 2');
  // Three outcomes, however lopsided, are not a two-outcome source.
  l.setWeights([14, 1, 1, 0]);
  assert.equal(ticked(INFO_MISSION, s), 2);
  assert.match(whyOf(INFO_MISSION, s), /exactly two outcomes/);
  l.setWeights([3, 1, 0, 0]);
  assert.match(whyOf(INFO_MISSION, s), /0\.811 bits/);
  l.setWeights([9, 1, 0, 0]);
  assert.equal(ticked(INFO_MISSION, s), 3);
  // Two equal outcomes are at their own maximum, 1 bit, and that is not four outcomes at 2.
  l.setWeights([5, 5, 0, 0]);
  assert.equal(ticked(INFO_MISSION, s), 3);
  l.setWeights([5, 5, 5, 4]);
  assert.match(whyOf(INFO_MISSION, s), /1\.99\d bits/);
  l.setWeights([7, 7, 7, 7]);
  assert.equal(ticked(INFO_MISSION, s), 4);
  // Equal weights do not answer the last step: asking in turn costs 2.25 there.
  assert.match(whyOf(INFO_MISSION, s), /costs 2\.250 questions on average and the entropy is 2\.000 bits/);
  // Three live outcomes at 1/2, 1/4, 1/4 fit exactly too, and are not four.
  l.setWeights([2, 1, 1, 0]);
  assert.equal(ticked(INFO_MISSION, s), 4);
  l.setWeights([3, 12, 3, 6]);
  assert.equal(ticked(INFO_MISSION, s), 5, 'any order and any multiple of 4:2:1:1 counts');
});

test('information: the debrief\'s numbers', () => {
  assert.match(INFO_MISSION.debrief, /cost 1\.75 questions on average, exactly the entropy/);
  assert.equal(entropy([8, 4, 2, 2]), 1.75);
  assert.match(INFO_MISSION.debrief, /Four outcomes carry the most, 2 bits/);
  assert.equal(entropy([1, 1, 1, 1]), 2);
});

test('compression: any tree is a code, only the lightest-first tree is the best, and the squeezer steps need real files', () => {
  const s = COMPRESSION_MISSION.setup(), l = s.lab;
  // Left to right, heaviest first.
  let last = l.merge(0, 1);
  for (const id of [2, 3, 4, 5]) last = l.merge(last.id, id);
  assert.equal(ticked(COMPRESSION_MISSION, s), 1);
  assert.match(whyOf(COMPRESSION_MISSION, s), /took 80 bits\. A shorter one exists/);
  // The best code for some other text does not answer for this one.
  l.load('abcdefghabcdefgh', 'flat');
  while (!l.bench.finished) l.mergeLightest();
  assert.equal(ticked(COMPRESSION_MISSION, s), 1);
  l.load('she sells sea shells', 'shells');
  while (!l.bench.finished) l.mergeLightest();
  assert.equal(ticked(COMPRESSION_MISSION, s), 3, 'the flat text was already done properly');
  l.squeeze('000000000000');
  assert.equal(ticked(COMPRESSION_MISSION, s), 3);
  assert.match(whyOf(COMPRESSION_MISSION, s), /one that comes out longer/);
  l.squeeze('111111111111');
  assert.equal(ticked(COMPRESSION_MISSION, s), 3, 'two files that shrink are not one of each');
  l.squeeze('010011000111');
  assert.equal(ticked(COMPRESSION_MISSION, s), 4);
  l.squeezeAll();
  assert.equal(ticked(COMPRESSION_MISSION, s), 5);
});

test('compression: a different best tree counts, and the debrief\'s numbers are the lab\'s', () => {
  // Ties broken the other way: merge e with l before a with h.
  const s = COMPRESSION_MISSION.setup(), l = s.lab;
  const id = (sym: string) => l.bench.forest.find((t) => t.symbol === sym)!.id;
  const el = l.merge(id('e'), id('l'));
  const ah = l.merge(id('h'), id('a'));
  const ahs = l.merge(id(' '), ah.id);
  const top = l.merge(ahs.id, id('s'));
  l.merge(top.id, el.id);
  assert.equal(ticked(COMPRESSION_MISSION, s), 2);
  assert.match(COMPRESSION_MISSION.debrief, /49 bits against 60 for a fixed three bits per character/);
  assert.match(COMPRESSION_MISSION.debrief, /about 48\.2/);
  const t = squeezeAll(12);
  assert.match(COMPRESSION_MISSION.debrief, /shortened 98 of the 4,096 files and lengthened the other 3,998/);
  assert.deepEqual([t.shorter, t.files, t.longer, t.same], [98, 4096, 3998, 0]);
  assert.match(COMPRESSION_MISSION.debrief, /only 4,095 shorter files/);
  assert.equal(shorterFiles(12), 4095);
});

test('the halting debrief claims only what the lab computed', () => {
  assert.match(HALTING_MISSION.debrief, /each lost to one particular program/);
  assert.match(HALTING_MISSION.debrief, /halts a few steps after the checker gives up/);
  // "It is wrong on the diagonal" is the lab's table; "any checker at all" is attributed to the lesson's argument, not the lab.
  assert.match(HALTING_MISSION.debrief, /The lesson's argument is that this is not a fact about these six/);
});

test('halting step 4 asks only for what the page can judge, and what it says about the table is true (review finding L2-10)', () => {
  // The step once read 'Find a sample it gets wrong' and ticked as soon as a "say it loops" checker was chosen:
  // nothing had been found, and the page had no way to know whether anything had. It now asks the learner to
  // choose the checker and read its table, which is what choosing it puts on screen.
  const step = HALTING_MISSION.steps[3];
  assert.doesNotMatch(step.text, /\bfind\b/i);
  assert.match(step.text, /^Choose a checker that runs the program for a while and then says "loops", and read its table/);
  const s = HALTING_MISSION.setup();
  assert.equal(step.done(s), false, 'not before a checker of that kind is on screen');
  s.lab.view('run1000-halts'); s.lab.view('no');
  assert.equal(step.done(s), false, 'a checker that says "halts" on giving up, or never runs anything, is not the one asked for');
  s.lab.view('run100-loops');
  assert.equal(step.done(s), true);
  // What the step tells the learner the table shows: wrong on exactly the samples that halt after more steps than it waits.
  for (const [id, limit] of [['run100-loops', 100], ['run1000-loops', 1000]] as const) {
    const cases = report(checkerById(id));
    assert.equal(cases.length, SAMPLES.reduce((n, x) => n + x.inputs.length, 0));
    let slow = 0;
    for (const c of cases) {
      const isSlow = c.truth.halts === true && c.truth.steps > limit;
      assert.equal(c.right === false, isSlow, `${id} on ${c.program} ${c.input}`);
      if (isSlow) slow++;
    }
    assert.ok(slow >= 1, 'the table has a wrong row to read');
  }
});

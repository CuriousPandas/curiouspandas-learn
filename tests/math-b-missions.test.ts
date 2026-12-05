// The six labs' missions, played. For each: nothing is ticked before the learner acts, the
// intended route finishes it, the tempting wrong route for a step leaves that step open,
// and a differently shaped right answer also counts.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Mission } from '../src/lib/missions.ts';
import { AB_MISSION, BAYES_MISSION, CHANCE_MISSION, DATA_MISSION, REGRESSION_MISSION, SHAPE_MISSION } from '../src/lib/math/prob-missions.ts';
import { EVENTS, compare } from '../src/lib/math/prob.ts';
import { DEGREES } from '../src/lib/math/regression.ts';

/** Steps ticked, counted in order the way mountMission shows them. */
function ticked<S>(m: Mission<S>, s: S): number {
  let n = 0;
  for (const st of m.steps) { if (!st.done(s)) break; n++; }
  return n;
}
const whyOf = <S>(m: Mission<S>, s: S) => m.steps[ticked(m, s)]?.why?.(s) ?? '';

test('ids, XP and shape: six missions, unique ids under math-, each with a debrief', () => {
  const all = [CHANCE_MISSION, BAYES_MISSION, SHAPE_MISSION, DATA_MISSION, AB_MISSION, REGRESSION_MISSION];
  assert.deepEqual(all.map((m) => m.id), ['math-chance-lab', 'math-bayes-lab', 'math-rv-lab', 'math-data-lab', 'math-ab-lab', 'math-regression-lab']);
  for (const m of all) {
    assert.ok(m.xp >= 50 && m.xp <= 80);
    assert.ok(m.debrief.length > 200);
    assert.ok(m.steps.length >= 3);
    assert.equal(ticked(m as Mission<unknown>, m.setup()), 0, `${m.id}: a step is already ticked on load`);
    for (const st of m.steps) assert.ok(st.hint, `${m.id}: every step has a hint`);
  }
});

test('chance: the intended route, and exclusive events do not pass for independent ones', () => {
  const s = CHANCE_MISSION.setup(), l = s.lab;
  // The menus change one at a time, so the pair in between is on screen too and counts if
  // it happens to answer a step. This route is ordered so that none does early.
  l.set('b', 'first6'); l.set('a', 'sum10plus');
  assert.equal(ticked(CHANCE_MISSION, s), 1);
  // An impossible event has no outcome in common with anything, and must not count as "exclusive".
  l.set('a', 'sum13');
  assert.equal(ticked(CHANCE_MISSION, s), 1);
  assert.match(whyOf(CHANCE_MISSION, s), /Sum is 13/);
  l.set('b', 'double'); l.set('a', 'sum7');
  assert.equal(ticked(CHANCE_MISSION, s), 2, 'exclusive found, and it is not independent');
  // Rolling now does not finish the last step: the pair on screen is not independent.
  l.roll(10000, 1);
  // The same event twice is not an independent pair either.
  l.set('b', 'sum7');
  assert.equal(ticked(CHANCE_MISSION, s), 2);
  l.set('b', 'first6');
  assert.equal(ticked(CHANCE_MISSION, s), 3);
  l.roll(100, 1);
  assert.equal(ticked(CHANCE_MISSION, s), 3, '100 rolls is not 1,000');
  l.roll(1000, 1);
  assert.equal(ticked(CHANCE_MISSION, s), 4);
});

test('chance: every hint names a pair that does what its step asks, and other right answers count', () => {
  assert.ok(compare('sum10plus', 'first6').aGivenB!.n * compare('sum10plus', 'first6').pA.d > compare('sum10plus', 'first6').pA.n * compare('sum10plus', 'first6').aGivenB!.d);
  assert.ok(compare('sum7', 'double').exclusive);
  assert.ok(compare('sum7', 'first6').independent);
  // A different route through all four steps.
  const s = CHANCE_MISSION.setup(), l = s.lab;
  l.set('a', 'any6'); l.set('b', 'sum10plus');
  l.set('a', 'firstlow'); l.set('b', 'first6');
  l.set('a', 'firsteven'); l.set('b', 'sumeven');
  l.roll(10000, 42);
  assert.equal(ticked(CHANCE_MISSION, s), 4);
  // There are enough independent and exclusive pairs on the menu that the steps are findable.
  const proper = EVENTS.filter((e) => e.id !== 'sum13');
  const pairs = proper.flatMap((a) => proper.filter((b) => b.id !== a.id).map((b) => compare(a.id, b.id)));
  assert.ok(pairs.filter((p) => p.independent).length >= 10);
  assert.ok(pairs.filter((p) => p.exclusive).length >= 6);
  assert.ok(pairs.every((p) => !(p.independent && p.exclusive)));
});

test('bayes: the intended route, and a perfect sensitivity does not rescue the rare case', () => {
  const s = BAYES_MISSION.setup(), l = s.lab;
  l.set('prev', '1000'); l.set('sens', '99'); l.set('spec', '99');
  assert.equal(ticked(BAYES_MISSION, s), 1);
  // Wrong for step 2: improving the test instead of changing who is tested.
  l.set('spec', '99.99');
  assert.equal(ticked(BAYES_MISSION, s), 1);
  l.set('spec', '99'); l.set('prev', '100');
  assert.equal(ticked(BAYES_MISSION, s), 3, 'the earlier 99.99% view already answered step 3: any order of honest work counts');
});

test('bayes: step 3 in order, and the last two steps need the headline test on screen', () => {
  const s = BAYES_MISSION.setup(), l = s.lab;
  l.set('prev', '1000'); l.set('sens', '99'); l.set('spec', '99');
  l.set('prev', '100');
  assert.equal(ticked(BAYES_MISSION, s), 2);
  assert.match(whyOf(BAYES_MISSION, s), /back to 1 in 1,000/);
  l.set('prev', '1000'); l.set('sens', '100');
  assert.equal(ticked(BAYES_MISSION, s), 2, 'sensitivity 100% leaves a positive at 9.1%');
  assert.match(whyOf(BAYES_MISSION, s), /catches every real case/);
  l.set('sens', '99'); l.set('spec', '99.9');
  assert.equal(ticked(BAYES_MISSION, s), 2, '99.9% gives 49.8%, still more likely wrong than right');
  l.set('spec', '99.99');
  assert.equal(ticked(BAYES_MISSION, s), 3);
  l.retest(); l.town(100000, 1);
  assert.equal(ticked(BAYES_MISSION, s), 3, 'retest and town on some other test do not count');
  l.set('spec', '99');
  l.retest();
  assert.equal(ticked(BAYES_MISSION, s), 4);
  l.town(100000, 7);
  assert.equal(ticked(BAYES_MISSION, s), 5);
});

test('random variables: the intended route, in order', () => {
  const s = SHAPE_MISSION.setup(), l = s.lab;
  l.draw('die', 1, 10000, 1);
  assert.equal(ticked(SHAPE_MISSION, s), 0, '10,000 first does not tick "100 rolls"');
  l.draw('die', 1, 100, 1);
  assert.equal(ticked(SHAPE_MISSION, s), 2);
  l.draw('wait', 30, 1000, 1);
  assert.equal(ticked(SHAPE_MISSION, s), 2, 'the averaged shape before the raw one does not tick step 3');
  l.draw('wait', 1, 1000, 1);
  assert.equal(ticked(SHAPE_MISSION, s), 4);
  l.draw('card', 1, 1000, 1);
  assert.equal(ticked(SHAPE_MISSION, s), 4, '1,000 cards is not 10,000');
  l.draw('card', 1, 10000, 1);
  assert.equal(ticked(SHAPE_MISSION, s), 5);
});

test('data: one value drags the mean; the median needs several; sd and IQR part company', () => {
  const s = DATA_MISSION.setup(), l = s.lab;
  l.add(50000);
  assert.equal(ticked(DATA_MISSION, s), 0, 'a merely large salary does not put 9 in 10 below the mean');
  l.reset(); l.add(1000000);
  assert.equal(ticked(DATA_MISSION, s), 1);
  // The tempting move for step 2: make the one value even bigger.
  l.reset(); l.add(1e12);
  assert.equal(ticked(DATA_MISSION, s), 1);
  assert.match(whyOf(DATA_MISSION, s), /3\.2% away.*Adding more of them will/);
  l.add(1e12); l.add(1e12);
  assert.equal(ticked(DATA_MISSION, s), 1, 'three is not enough: 9.7%');
  l.add(1e12);
  assert.equal(ticked(DATA_MISSION, s), 2);
  l.choose('loads');
  l.add(2000);
  assert.equal(ticked(DATA_MISSION, s), 2, 'a slow request, not a hung one: sd has not doubled');
  l.undo(); l.add(60000);
  assert.equal(ticked(DATA_MISSION, s), 3);
});

test('data: low values work for the median too, and the limits are loud', () => {
  const s = DATA_MISSION.setup(), l = s.lab;
  l.add(5000000);
  l.reset();
  for (let i = 0; i < 5; i++) l.add(0);
  assert.equal(ticked(DATA_MISSION, s), 2);
  assert.throws(() => l.add(NaN), /not a number/);
  for (let i = 0; i < 45; i++) l.add(1);
  assert.throws(() => l.add(1), /limit/);
});

test('A/B: the intended route; peeking cannot stand in for power', () => {
  const s = AB_MISSION.setup(), l = s.lab;
  l.batch(1000, 0.1, true, 1);
  assert.equal(ticked(AB_MISSION, s), 0, 'peeking first does not tick the honest A/A step');
  l.batch(1000, 0.1, false, 1);
  assert.equal(ticked(AB_MISSION, s), 2);
  l.batch(1000, 0.12, false, 1);
  assert.equal(ticked(AB_MISSION, s), 3);
  // Tempting: peek at 5,000 with a real difference, which "finds" it 93% of the time.
  l.batch(5000, 0.12, true, 1);
  assert.equal(ticked(AB_MISSION, s), 3);
  assert.match(whyOf(AB_MISSION, s), /Peeking doesn't count/);
  l.batch(5000, 0.12, false, 1);
  assert.equal(ticked(AB_MISSION, s), 4);
  l.strip(1000, 1);
  assert.equal(ticked(AB_MISSION, s), 5);
});

test('A/B: a bigger effect is another honest way to get power', () => {
  const s = AB_MISSION.setup(), l = s.lab;
  l.batch(200, 0.1, false, 3); l.batch(200, 0.1, true, 3);
  l.batch(200, 0.15, false, 3);
  assert.equal(ticked(AB_MISSION, s), 3, '15% against 10% at 200 visitors is found 33% of the time');
  l.batch(1000, 0.15, false, 3);
  assert.equal(ticked(AB_MISSION, s), 4);
});

test('regression: the sliders, the quartet, and degree 8 is refused', () => {
  const s = REGRESSION_MISSION.setup(), l = s.lab;
  l.move({ slope: 0.3, intercept: 5 });
  assert.equal(ticked(REGRESSION_MISSION, s), 0);
  assert.match(whyOf(REGRESSION_MISSION, s), /times the smallest possible/);
  l.move({ slope: 0.5, intercept: 3 });
  assert.equal(ticked(REGRESSION_MISSION, s), 1);
  l.choose('a2'); l.choose('a3');
  assert.equal(ticked(REGRESSION_MISSION, s), 1);
  l.choose('a4');
  assert.equal(ticked(REGRESSION_MISSION, s), 2);
  assert.throws(() => l.commit(), /noisy curve/);
  l.choose('curve');
  for (const d of DEGREES) l.setDegree(d);
  assert.equal(ticked(REGRESSION_MISSION, s), 3);
  l.commit();
  assert.equal(l.chosen, 8);
  assert.equal(ticked(REGRESSION_MISSION, s), 3, 'the lowest training error is not the answer');
  assert.match(whyOf(REGRESSION_MISSION, s), /Degree 8 is not the one/);
  l.setDegree(1); l.commit();
  assert.equal(ticked(REGRESSION_MISSION, s), 3);
  l.setDegree(2); l.commit();
  assert.equal(ticked(REGRESSION_MISSION, s), 4);
});

test('regression: a near-miss line counts, a line good on another dataset does not, and degrees seen elsewhere do not', () => {
  const s = REGRESSION_MISSION.setup(), l = s.lab;
  l.choose('a2'); l.move({ slope: 0.5, intercept: 3 });
  l.choose('a1');
  assert.equal(ticked(REGRESSION_MISSION, s), 0, 'a good line on Anscombe II says nothing about I');
  l.move({ slope: 0.52, intercept: 2.8 });
  assert.ok(l.ratio() <= 1.05, String(l.ratio()));
  assert.equal(ticked(REGRESSION_MISSION, s), 1);
  for (const d of DEGREES) l.setDegree(d);
  l.choose('a2'); l.choose('a3'); l.choose('a4');
  assert.equal(ticked(REGRESSION_MISSION, s), 2, 'degrees tried on the quartet are not degrees tried on the curve');
  assert.throws(() => l.setDegree(4), /not on offer/);
});

// ---- wording pinned by the accuracy review (Maths review part 2) ------------------------------

test('bayes step 3 does not claim one number alone does it: 100% with 99.9% passes where 99.9% alone fails (M2-12)', () => {
  // Original failure: the step read "Only one of its two numbers can get you there" and the
  // debrief "Sensitivity could not rescue it", while sensitivity 100% + specificity 99.9%
  // ticks the step (50.03%) and specificity 99.9% on its own does not (49.77%). A learner on
  // that route needed both numbers and was told one was irrelevant.
  const both = BAYES_MISSION.setup();
  both.lab.set('prev', '1000'); both.lab.set('sens', '99'); both.lab.set('spec', '99');
  both.lab.set('prev', '100'); both.lab.set('prev', '1000');
  both.lab.set('spec', '99.9');
  assert.equal(ticked(BAYES_MISSION, both), 2, 'specificity 99.9% alone: 49.77%');
  both.lab.set('sens', '100');
  assert.equal(ticked(BAYES_MISSION, both), 3, 'with sensitivity 100% as well: 50.03%');
  const step = BAYES_MISSION.steps[2].text;
  assert.doesNotMatch(step, /only one/i);
  assert.match(step, /Sensitivity alone can't get you there/);
  assert.doesNotMatch(BAYES_MISSION.debrief, /Sensitivity could not rescue/);
  assert.match(BAYES_MISSION.debrief, /Sensitivity alone could not rescue it/);
  // And the claim that is made stays true: no sensitivity on the menu passes with specificity 99%.
  for (const sens of ['70', '90', '99', '100']) {
    const s = BAYES_MISSION.setup();
    s.lab.set('prev', '1000'); s.lab.set('spec', '99'); s.lab.set('sens', sens);
    assert.ok(!BAYES_MISSION.steps[2].done(s), `sensitivity ${sens}% alone passed`);
  }
});

test('the A/B debrief does not assert a count the learner may not have drawn (M2-09)', () => {
  // Original failure: "about 95 of your 100 intervals contained the true rate", whatever was
  // drawn. At 200 visitors, where the lesson sends the learner, seed 1 draws 86 of 100 and the
  // recipe's exact coverage is 92.7%.
  const s = AB_MISSION.setup();
  const strip = s.lab.strip(200, 1);
  assert.equal(strip.covered, 86);
  assert.equal((strip.exact * 100).toFixed(1), '92.7');
  assert.doesNotMatch(AB_MISSION.debrief, /about 95 of/);
  assert.match(AB_MISSION.debrief, /most of your 100 intervals contained the true rate/);
  // "Most" holds for every size and the first twenty seeds; "under 95% when the sample is small" holds at 200.
  for (const n of [200, 1000, 5000]) for (let seed = 1; seed <= 20; seed++) assert.ok(AB_MISSION.setup().lab.strip(n, seed).covered > 75);
  assert.ok(strip.exact < 0.95);
});

test('the random-variables debrief names the variable by its menu label (M2-08)', () => {
  // Original failure: "The waiting-time variable is lopsided", when the lab's menu has a
  // different variable labelled exactly "Waiting time" (exponential, standard deviation 1).
  assert.doesNotMatch(SHAPE_MISSION.debrief, /waiting-time/i);
  assert.match(SHAPE_MISSION.debrief, /"Rolls until a 6" is lopsided/);
});

test('the chance debrief does not call exclusive events the opposite of independent (M2-07)', () => {
  assert.doesNotMatch(CHANCE_MISSION.debrief, /are the opposite/);
});

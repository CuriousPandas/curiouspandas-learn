// The Automaton Lab's engine, held to things that share no code with it: plain functions of
// the string, brute force over every string up to a length, and every run of a guessing
// machine tried one at a time. Then the mission, played right and played wrong.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  acceptsDfa, AutomatonLab, BITS, blankMachine, closure, determinise, dfaProblem, difference, explainCheck, inputProblem, kthFromEnd, MAX_STATES, minimalSize, reachable, runDfa, runNfa, setName, table,
  TARGETS, targetById, type Dfa, type Nfa,
} from '../src/lib/limits/automata.ts';
import { AUTOMATON_MISSION } from '../src/lib/limits/models-missions.ts';

/** Every string over 0 and 1 up to a length, shortest first, in alphabet order. */
const words = (max: number): string[] => {
  const out = [''];
  for (let i = 0; i < out.length; i++) if (out[i].length < max) out.push(out[i] + '0', out[i] + '1');
  return out;
};
const WORDS_12 = words(12);

// A small seeded generator, so a failure names a machine that can be built again.
function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 2 ** 32; };
}
const randomDfa = (r: () => number, n: number): Dfa => table(
  Array.from({ length: n }, () => [Math.floor(r() * n), Math.floor(r() * n)] as [number, number]),
  Array.from({ length: n }, (_, i) => i).filter(() => r() < 0.4),
);

test('there are 8,191 strings of 0s and 1s up to length 12, and the list has each once', () => {
  assert.equal(WORDS_12.length, 2 ** 13 - 1);
  assert.equal(new Set(WORDS_12).size, WORDS_12.length);
});

// ---- The targets: each reference machine against a plain function of the string -------------------

for (const t of TARGETS) {
  test(`${t.id}: the reference machine does what its sentence says, on every string up to length 12`, () => {
    assert.equal(dfaProblem(t.machine), null);
    for (const w of WORDS_12) assert.equal(acceptsDfa(t.machine, w), t.spec(w), `${t.id} on "${w}"`);
  });

  test(`${t.id}: the reference machine is the smallest there is`, () => {
    assert.equal(minimalSize(t.machine), t.machine.states.length);
  });
}

test('the specs themselves, on cases written out here', () => {
  const spec = (id: string) => targetById(id)!.spec;
  assert.deepEqual(['', '0', '1', '11', '101', '111'].map(spec('even-ones')), [true, true, false, true, true, false]);
  assert.deepEqual(['', '1', '01', '001', '010', '0101', '10'].map(spec('ends-01')), [false, false, true, true, false, true, false]);
  assert.deepEqual(['', '1', '101', '110', '0110', '1010101'].map(spec('no-11')), [true, true, true, false, false, true]);
  // 0, 3, 6, 9, 12 and 21 divide by 3; 1, 2, 4, 5 and 7 do not.
  assert.deepEqual(['', '0', '11', '110', '1001', '1100', '10101'].map(spec('div3')), [true, true, true, true, true, true, true]);
  assert.deepEqual(['1', '10', '100', '101', '111'].map(spec('div3')), [false, false, false, false, false]);
  // Leading zeros change nothing.
  assert.equal(spec('div3')('000110'), true);
});

test('div3: the machine tracks the remainder, checked against arithmetic on numbers up to 2^16', () => {
  const m = targetById('div3')!.machine;
  for (let n = 0; n < 65536; n++) {
    const end = runDfa(m, n.toString(2)).path.at(-1);
    assert.equal(end, `q${n % 3}`, `after ${n}`);
  }
});

test('runDfa lists the start state and then one state per symbol', () => {
  const even = targetById('even-ones')!.machine;
  assert.deepEqual(runDfa(even, '10110'), { path: ['q0', 'q1', 'q1', 'q0', 'q1', 'q1'], accepted: false });
  assert.deepEqual(runDfa(even, ''), { path: ['q0'], accepted: true });
  assert.deepEqual(runDfa(targetById('ends-01')!.machine, '0101').path, ['q0', 'q1', 'q2', 'q1', 'q2']);
});

test('a symbol outside the alphabet is refused by name, and a broken table is named', () => {
  assert.equal(inputProblem(BITS, '0110'), null);
  assert.match(inputProblem(BITS, '0120')!, /"2" \(symbol 3\) is not in this machine's alphabet, which is \{0, 1\}/);
  const d = blankMachine();
  delete (d.next.q0 as Record<string, string>)['1'];
  assert.match(dfaProblem(d)!, /State q0 has no move for the symbol 1/);
});

// ---- difference(): exact comparison, against brute force -------------------------------------------

test('difference: null exactly when brute force over every string up to |a| x |b| symbols finds nothing, and otherwise the shortest such string', () => {
  const r = rng(20261205);
  let same = 0, differ = 0;
  for (let i = 0; i < 400; i++) {
    const a = randomDfa(r, 1 + (i % 4)), b = randomDfa(r, 1 + ((i >> 2) % 4));
    // Two machines that differ at all differ on a string shorter than the product of their sizes.
    const brute = words(Math.min(12, a.states.length * b.states.length)).find((w) => acceptsDfa(a, w) !== acceptsDfa(b, w));
    const got = difference(a, b);
    if (brute === undefined) { assert.equal(got, null); same++; continue; }
    differ++;
    assert.ok(got);
    assert.equal(got.word, brute, 'the shortest, and the first in alphabet order among the shortest');
    assert.equal(got.a, acceptsDfa(a, brute));
    assert.equal(got.b, acceptsDfa(b, brute));
    assert.notEqual(got.a, got.b);
  }
  assert.ok(same >= 20 && differ >= 200, `${same} equal pairs and ${differ} different ones`);
});

test('difference: a machine equals itself, and equals a bloated copy of itself', () => {
  for (const t of TARGETS) assert.equal(difference(t.machine, t.machine), null);
  // Even number of 1s with four states: the count of 1s mod 4, accepting 0 and 2.
  const bloated = table([[0, 1], [1, 2], [2, 3], [3, 0]], [0, 2]);
  assert.equal(difference(bloated, targetById('even-ones')!.machine), null);
  assert.equal(minimalSize(bloated), 2);
});

test('difference: a machine wrong only on long strings is still caught', () => {
  // Accepts everything except strings with exactly seven 1s.
  const seven = table([[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 0]], [0, 1, 2, 3, 4, 5, 6]);
  const all = table([[0, 0]], [0]);
  assert.deepEqual(difference(seven, all), { word: '1111111', a: false, b: true });
});

// ---- minimalSize(): against telling states apart by brute force -------------------------------------

test('minimalSize: equals the number of reachable states that some string up to n symbols can tell apart', () => {
  const r = rng(77);
  for (let i = 0; i < 300; i++) {
    const d = randomDfa(r, 1 + (i % 6));
    const live = reachable(d);
    // Two states behave the same on every string iff they do on every string shorter than the state count.
    const probe = words(d.states.length);
    const behaviour = (s: string) => probe.map((w) => (acceptsDfa({ ...d, start: s }, w) ? '1' : '0')).join('');
    assert.equal(minimalSize(d), new Set(live.map(behaviour)).size);
  }
});

// ---- Guessing machines ---------------------------------------------------------------------------

/** Acceptance by trying every run one at a time: no sets, so it shares nothing with runNfa. */
// `free` is the states already passed through without reading anything: coming back to one
// of them on the same run gains nothing, and without this a loop of free moves never ends.
function someRunAccepts(n: Nfa, state: string, input: string, free: string[] = []): boolean {
  if (input === '' && n.accept.includes(state)) return true;
  for (const to of n.next[state]?.[''] ?? []) if (to !== state && !free.includes(to) && someRunAccepts(n, to, input, [...free, state])) return true;
  if (input === '') return false;
  for (const to of n.next[state]?.[input[0]] ?? []) if (someRunAccepts(n, to, input.slice(1))) return true;
  return false;
}

for (let k = 1; k <= 6; k++) {
  test(`the "${k} from the end is 1" guessing machine: sets, single runs, the converted machine and the plain rule all agree`, () => {
    const n = kthFromEnd(k);
    assert.equal(n.states.length, k + 1);
    const { dfa, subsets } = determinise(n);
    assert.equal(dfaProblem(dfa), null);
    for (const w of words(10)) {
      const want = w.length >= k && w[w.length - k] === '1';
      assert.equal(runNfa(n, w).accepted, want, `sets on "${w}"`);
      assert.equal(someRunAccepts(n, n.start, w), want, `runs on "${w}"`);
      assert.equal(acceptsDfa(dfa, w), want, `converted on "${w}"`);
    }
    // The lesson's count: an ordinary machine needs one state per possible last-k symbols.
    assert.equal(dfa.states.length, 2 ** k);
    assert.equal(minimalSize(dfa), 2 ** k);
    for (const s of dfa.states) assert.equal(setName(subsets[s]), s);
  });
}

test('the numbers the lesson and the mission debrief give for the guessing machine', () => {
  assert.equal(kthFromEnd(3).states.length, 4);
  assert.equal(determinise(kthFromEnd(3)).dfa.states.length, 8);
  assert.equal(kthFromEnd(5).states.length, 6);
  assert.equal(determinise(kthFromEnd(5)).dfa.states.length, 32);
  assert.deepEqual([2, 3, 4, 5].map((k) => determinise(kthFromEnd(k)).dfa.states.length), [4, 8, 16, 32]);
  assert.deepEqual(runNfa(kthFromEnd(3), '111').sets, [['q0'], ['q0', 'q1'], ['q0', 'q1', 'q2'], ['q0', 'q1', 'q2', 'q3']]);
  assert.deepEqual(runNfa(kthFromEnd(3), '1011').sets.at(-1), ['q0', 'q1', 'q2']);
  assert.equal(runNfa(kthFromEnd(3), '1011').accepted, false);
  assert.equal(runNfa(kthFromEnd(3), '0100').accepted, true);
});

test('moves that read nothing are followed before and after each symbol', () => {
  // a? then b, written with a free move round the a.
  const n: Nfa = { states: ['s', 't', 'u'], alphabet: ['a', 'b'], start: 's', accept: ['u'], next: { s: { a: ['t'], '': ['t'] }, t: { b: ['u'] }, u: {} } };
  assert.deepEqual(closure(n, ['s']), ['s', 't']);
  for (const [w, want] of [['b', true], ['ab', true], ['', false], ['a', false], ['aab', false], ['abb', false]] as const) {
    assert.equal(runNfa(n, w).accepted, want, w);
    assert.equal(someRunAccepts(n, 's', w), want, w);
    assert.equal(acceptsDfa(determinise(n).dfa, w), want, w);
  }
  // Every guess can die: the set goes empty and stays empty.
  assert.deepEqual(runNfa(n, 'bb').sets, [['s', 't'], ['u'], []]);
});

test('random guessing machines: sets, single runs and the converted machine agree on every string up to length 7', () => {
  const r = rng(4242);
  for (let i = 0; i < 150; i++) {
    const size = 2 + (i % 4);
    const states = Array.from({ length: size }, (_, j) => `s${j}`);
    const pick = () => states.filter(() => r() < 0.3);
    const n: Nfa = { states, alphabet: [...BITS], start: 's0', accept: states.filter(() => r() < 0.35), next: Object.fromEntries(states.map((s) => [s, { '0': pick(), '1': pick(), '': r() < 0.3 ? pick() : [] }])) };
    const { dfa } = determinise(n);
    assert.ok(dfa.states.length <= 2 ** size);
    for (const w of words(7)) {
      const want = someRunAccepts(n, 's0', w);
      assert.equal(runNfa(n, w).accepted, want, `machine ${i}, sets, "${w}"`);
      assert.equal(acceptsDfa(dfa, w), want, `machine ${i}, converted, "${w}"`);
    }
  }
});

// ---- The lab and its mission ------------------------------------------------------------------------

const build = (lab: AutomatonLab, target: string, rows: [number, number][], accept: number[]) => {
  lab.setTarget(target);
  lab.reset();
  while (lab.machine.states.length < rows.length) lab.addState();
  rows.forEach(([a, b], i) => { lab.setMove(`q${i}`, '0', `q${a}`); lab.setMove(`q${i}`, '1', `q${b}`); lab.setAccept(`q${i}`, accept.includes(i)); });
  return lab.check()!;
};
const stepsDone = (s: { lab: AutomatonLab }) => { let n = 0; for (const st of AUTOMATON_MISSION.steps) { if (!st.done(s)) break; n++; } return n; };

test('mission: played as the hints say, every step ticks in order', () => {
  const s = AUTOMATON_MISSION.setup();
  assert.equal(stepsDone(s), 0);
  assert.ok(!('error' in s.lab.run('10110')));
  assert.equal(stepsDone(s), 1);
  assert.equal(build(s.lab, 'ends-01', [[1, 0], [1, 2], [1, 0]], [2]).ok, true);
  assert.equal(stepsDone(s), 2);
  assert.equal(build(s.lab, 'no-11', [[0, 1], [0, 2], [2, 2]], [0, 1]).ok, true);
  assert.equal(stepsDone(s), 3);
  s.lab.setK(3);
  s.lab.runNfa('111');
  assert.equal(stepsDone(s), 4);
  assert.equal(s.lab.convert().dfa.states.length, 8);
  assert.equal(stepsDone(s), 4, 'one conversion is half the step');
  s.lab.setK(5);
  assert.equal(s.lab.convert().dfa.states.length, 32);
  assert.equal(stepsDone(s), 5);
  assert.equal(AUTOMATON_MISSION.steps.length, 5);
});

test('mission: the tempting wrong machines do not pass, and each is shown the string it gets wrong', () => {
  const s = AUTOMATON_MISSION.setup();
  s.lab.run('10110');
  // "Ends in 01" with the commonest slip: after 01, a 0 goes back to the start and the 0 is forgotten.
  let c = build(s.lab, 'ends-01', [[1, 0], [1, 2], [0, 0]], [2]);
  assert.deepEqual([c.ok, c.word, c.yours], [false, '0101', false]);
  assert.match(explainCheck(c), /Shortest string it gets wrong: "0101"\. Your machine rejects it, and it should accept it\./);
  assert.equal(AUTOMATON_MISSION.steps[1].why!(s), explainCheck(c));
  // Two states only: "the last symbol was 1" is not enough.
  c = build(s.lab, 'ends-01', [[0, 1], [0, 1]], [1]);
  assert.deepEqual([c.ok, c.word, c.yours], [false, '1', true]);
  // A machine that passes the obvious tests 01, 001, 10, 11 and is wrong on 0101.
  assert.equal(stepsDone(s), 1);
  // "Never two 1s in a row" without the trap: the bad state lets a 0 take it home again.
  c = build(s.lab, 'no-11', [[0, 1], [0, 2], [0, 2]], [0, 1]);
  assert.deepEqual([c.ok, c.word, c.yours], [false, '110', true]);
  // An untouched blank machine accepts nothing, and nothing-read should be accepted here.
  c = build(s.lab, 'no-11', [[0, 0]], []);
  assert.match(explainCheck(c), /the empty string \(nothing read at all\)\. Your machine rejects it, and it should accept it/);
  assert.equal(stepsDone(s), 1);
});

test('mission: step one needs the ready-made machine unchanged and a real input', () => {
  const s = AUTOMATON_MISSION.setup();
  s.lab.run('10');
  assert.equal(stepsDone(s), 0, 'two symbols is not three');
  assert.ok('error' in s.lab.run('1012'));
  assert.equal(stepsDone(s), 0);
  s.lab.setAccept('q1', true);
  s.lab.run('10110');
  assert.equal(stepsDone(s), 0, 'a changed machine is not the one the step is about');
  s.lab.reset();
  s.lab.run('000');
  assert.equal(stepsDone(s), 1);
});

test('mission: a correct machine with spare states passes, and is told the smallest size', () => {
  const lab = new AutomatonLab();
  // Ends in 01, remembering the last two symbols in full: five states where three will do.
  const c = build(lab, 'ends-01', [[1, 2], [1, 3], [4, 2], [4, 2], [1, 3]], [3]);
  assert.equal(c.ok, true);
  assert.match(explainCheck(c), /It uses 5 states, and the smallest machine for this needs 3\./);
  assert.match(explainCheck(build(lab, 'ends-01', [[1, 0], [1, 2], [1, 0]], [2])), /It uses 3 states, and no machine for this can use fewer\./);
});

test('the lab: states are capped, removing one repoints its moves, and each target keeps its own machine', () => {
  const lab = new AutomatonLab();
  lab.setTarget('div3');
  for (let i = 0; i < 20; i++) lab.addState();
  assert.equal(lab.machine.states.length, MAX_STATES);
  assert.equal(lab.addState(), false);
  lab.setMove('q0', '1', 'q7');
  lab.setAccept('q7', true);
  assert.equal(lab.removeState(), true);
  assert.equal(lab.machine.next.q0['1'], 'q0');
  assert.deepEqual(lab.machine.accept, []);
  assert.equal(dfaProblem(lab.machine), null);
  lab.setTarget('even-ones');
  assert.equal(lab.machine.states.length, 2);
  lab.setTarget('div3');
  assert.equal(lab.machine.states.length, 7);
  while (lab.removeState());
  assert.equal(lab.machine.states.length, 1);
  // Free play has no target, so there is nothing to check against and it says so by returning null.
  lab.setTarget('free');
  assert.equal(lab.check(), null);
  // The stretch target can be built and checked too.
  assert.equal(build(lab, 'div3', [[0, 1], [2, 0], [1, 2]], [0]).ok, true);
  // "Ends in 0" is not "divides by 3": 10 is the number 2.
  assert.equal(build(lab, 'div3', [[0, 1], [0, 1]], [0]).word, '10');
});

test('the lab: only positions 2 to 5 are offered for the guessing machine', () => {
  const lab = new AutomatonLab();
  for (const bad of [1, 6, 2.5, NaN]) { lab.setK(bad); assert.equal(lab.k, 3); }
  lab.setK(2);
  assert.equal(lab.convert().dfa.states.length, 4);
  assert.ok('error' in lab.runNfa('10a'));
});

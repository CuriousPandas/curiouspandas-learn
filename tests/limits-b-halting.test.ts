// The halting lab, held to what can be known for certain. The lab must never pretend to
// decide halting, so these tests pin the three kinds of statement apart: "halted after k"
// is checked by running, "never halts" is checked by the argument each sample gives for it,
// and "still running" is never allowed to turn into either. The diagonal (each checker
// against its own contrary program) is computed by really running both, here as in the page.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CHECKERS, HaltingLab, Meter, OutOfSteps, RUN_LIMIT, SAMPLES, checkerById, collatzSteps, contrary, duel, judge, report, runFor,
  sampleById, type Checker, type Program,
} from '../src/lib/limits/halting.ts';

test('every "halts after k steps" in the truth column is what a run gives, exactly', () => {
  for (const s of SAMPLES) for (const n of s.inputs) {
    const t = s.truth(n);
    if (t.halts !== true) continue;
    const r = runFor(s, n, 2_000_000);
    assert.deepEqual(r, { halted: true, steps: t.steps }, `${s.id}(${n})`);
  }
  // The figures the lesson and the mission quote.
  assert.deepEqual([6, 27, 97, 871].map(collatzSteps), [8, 111, 118, 178]);
  assert.equal(sampleById('power').truth(20).halts === true && (sampleById('power').truth(20) as { steps: number }).steps, 1_048_576);
});

test('collatz by an independent route: the whole sequence from 27, written out', () => {
  const seq = [27];
  while (seq[seq.length - 1] !== 1) { const n = seq[seq.length - 1]; seq.push(n % 2 === 0 ? n / 2 : 3 * n + 1); }
  assert.equal(seq.length - 1, 111);
  assert.equal(Math.max(...seq), 9232);
  assert.deepEqual([6, 3, 10, 5, 16, 8, 4, 2, 1], (() => { const s = [6]; while (s[s.length - 1] !== 1) { const n = s[s.length - 1]; s.push(n % 2 === 0 ? n / 2 : 3 * n + 1); } return s; })());
});

test('every "never halts" is backed by its stated reason, not by a long wait', () => {
  // skip(n) for odd n: the reason given is "n stays odd". Check the invariant itself for many steps.
  let n = 11;
  for (let i = 0; i < 100_000; i++) { assert.equal(Math.abs(n % 2), 1); assert.notEqual(n, 0); n -= 2; }
  assert.match((sampleById('skip').truth(11) as { why: string }).why, /stays odd|keeps it odd/);
  // forever: the run is sitting on the exitless loop when the meter stops it.
  const r = runFor(sampleById('forever'), 1, 50_000);
  assert.deepEqual(r, { halted: false, steps: 50_000, line: 'while True: pass' });
  // And a long run agrees, for what that is worth: it is evidence, and the lab never calls it proof.
  for (const s of SAMPLES) for (const input of s.inputs) if (s.truth(input).halts === false) assert.equal(runFor(s, input, 3_000_000).halted, false);
  // Every sample's truth is one of the two certain kinds: none is left as 'unknown' and then scored.
  for (const s of SAMPLES) for (const input of s.inputs) assert.notEqual(s.truth(input).halts, 'unknown');
});

test('a run that hits its limit reports only that', () => {
  const r = runFor(sampleById('power'), 20, 1000);
  assert.equal(r.halted, false);
  assert.equal(r.steps, 1000);
  // The same program does halt, later: the limit was the only thing that stopped it.
  assert.deepEqual(runFor(sampleById('power'), 20, 2_000_000), { halted: true, steps: 1_048_576 });
});

test('a nested simulation charges every meter above it, and the outermost empty one stops the run', () => {
  const outer = new Meter(5), inner = new Meter(100, outer);
  let stopped: Meter | null = null;
  try { for (;;) inner.tick(); } catch (e) { assert.ok(e instanceof OutOfSteps); stopped = e.meter; }
  assert.equal(stopped, outer);
  assert.equal(outer.used, 6); assert.equal(inner.used, 6);
  const a = new Meter(100), b = new Meter(3, a);
  try { for (;;) b.tick(); } catch (e) { assert.ok(e instanceof OutOfSteps); stopped = e.meter; }
  assert.equal(stopped, b);
  assert.equal(a.used, 4);
});

test('every checker on the menu always answers: on every sample, and on every contrary program', () => {
  assert.equal(CHECKERS.length, 6);
  assert.equal(new Set(CHECKERS.map((c) => c.id)).size, 6);
  for (const c of CHECKERS) {
    for (const k of report(c)) assert.ok(k.verdict === 'halts' || k.verdict === 'loops');
    for (const other of CHECKERS) {
      const d = contrary(other);
      const v = c.decide(d, d, new Meter(RUN_LIMIT));
      assert.ok(v === 'halts' || v === 'loops', `${c.id} on contrary(${other.id})`);
    }
  }
});

test('the diagonal: every checker is wrong about the program built against it', () => {
  const got = Object.fromEntries(CHECKERS.map((c) => { const d = duel(c); return [c.id, `${d.verdict}/${d.behaviour}/${d.steps}/${d.right}`]; }));
  assert.deepEqual(got, {
    yes: `halts/looping/${RUN_LIMIT}/false`,
    no: 'loops/halted/3/false',
    text: 'loops/halted/3/false',
    'run100-loops': 'loops/halted/104/false',
    'run1000-loops': 'loops/halted/1004/false',
    'run1000-halts': `halts/looping/${RUN_LIMIT}/false`,
  });
});

test('off the diagonal a checker can be right, and "right" is decided by what the program did', () => {
  let right = 0;
  for (const a of CHECKERS) for (const b of CHECKERS) {
    const d = judge(a, b);
    // The program's behaviour is the same whoever is judging it.
    assert.equal(d.behaviour, duel(b).behaviour);
    assert.equal(d.right, (d.verdict === 'halts') === (d.behaviour === 'halted'));
    if (d.right) right++;
  }
  assert.equal(right, 36 - 15, 'the full table the lab shows: 6 wrong on the diagonal, 9 off it');
  // More patience gets the less patient checker's contrary right, and still loses to its own.
  assert.equal(judge(checkerById('run1000-loops'), checkerById('run100-loops')).right, true);
  assert.equal(judge(checkerById('run100-loops'), checkerById('run1000-loops')).right, false);
});

test('"looping" is claimed for a contrary program only when it is sitting in its exitless loop', () => {
  for (const c of CHECKERS) {
    const d = contrary(c), r = runFor(d, d, RUN_LIMIT);
    if (!r.halted) assert.equal(r.line, 'while True: pass', c.id);
    // The text the learner reads says what the run does: the loop is there, and the call names this checker.
    assert.ok(d.source.some((l) => l.includes(c.call)));
    assert.ok(d.source.some((l) => l.includes('while True')));
  }
});

test('the construction beats checkers that are not on the menu: forty arbitrary rules, each wrong about its own contrary', () => {
  // Any rule that looks at a program's text and answers. The seed changes the rule.
  const hash = (s: string, seed: number) => { let h = seed; for (const ch of s) h = (Math.imul(h, 31) + ch.charCodeAt(0)) | 0; return h; };
  for (let seed = 1; seed <= 40; seed++) {
    const c: Checker = { id: `r${seed}`, label: `rule ${seed}`, how: '', call: `rule_${seed}`, decide(p: Program, _i, meter) { meter.tick(); return hash(p.source.join('\n'), seed) % 2 === 0 ? 'halts' : 'loops'; } };
    assert.equal(duel(c).right, false, `rule ${seed}`);
  }
  // And ones that run their input for a while before guessing, either way.
  for (const n of [1, 7, 250]) for (const guess of ['halts', 'loops'] as const) {
    const c: Checker = {
      id: `p${n}${guess}`, label: '', how: '', call: `patient_${n}_${guess}`,
      decide(p, input, meter) { meter.tick(); const mine = new Meter(n, meter); try { p.run(input, mine); return 'halts'; } catch (e) { if (e instanceof OutOfSteps && e.meter === mine) return guess; throw e; } },
    };
    assert.equal(duel(c).right, false);
  }
});

test('a give-up-and-say-loops checker is never wrong when it says "halts", and wrong exactly on the slow', () => {
  for (const [id, n] of [['run100-loops', 100], ['run1000-loops', 1000]] as const) {
    for (const k of report(checkerById(id))) {
      const t = k.truth;
      if (k.verdict === 'halts') assert.equal(t.halts, true);
      assert.equal(k.right === false, t.halts === true && t.steps > n, `${id} on ${k.program}(${k.input})`);
    }
  }
  // The optimistic one errs the other way: wrong exactly where the program never halts.
  for (const k of report(checkerById('run1000-halts'))) assert.equal(k.right === false, k.truth.halts === false);
  // What the mission step relies on.
  assert.deepEqual(report(checkerById('run1000-loops')).filter((k) => k.right === false).map((k) => `${k.program}(${k.input})`), ['countdown(5000)', 'power(10)', 'power(20)', 'skip(5000)']);
});

test('the lab refuses a comparison with nothing on record, and inputs that are not on its menus', () => {
  const lab = new HaltingLab();
  assert.throws(() => lab.runContrary('yes'), /ask the checker first/);
  assert.throws(() => lab.run('collatz', 28, 1000), /not on the menu/);
  assert.throws(() => lab.run('collatz', 27, 5000), /limit 5000 is not on the menu/);
  assert.throws(() => lab.view('nope'), /no checker/);
  lab.ask('yes');
  assert.deepEqual(lab.beaten(), [], 'asking alone beats nothing');
  lab.runContrary('yes');
  assert.deepEqual(lab.beaten(), ['yes']);
});

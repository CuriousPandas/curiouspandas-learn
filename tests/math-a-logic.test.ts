// The Truth Table Lab's engine, held to three things that share no code with it: tables
// written out in this file, the NAND circuit simulator of the computer trail, and real
// Python. Then the mission, played right and played wrong. Fails rather than skips
// without Python.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  assignments, classify, cnf, compare, contrapositive, converse, counterexamples, dnf, evaluate, inverse, MAX_VARS, operators, parse, press, show, showTerms, truthTable, variables,
  sawAsNotOr, sawContrapositive, sawConverseDiffers, sawImpliesTable, sawNegation, type Expr, type TruthState,
} from '../src/lib/math/logic.ts';
import { TRUTH_MISSION } from '../src/lib/math/discrete-missions.ts';
import { truthTable as circuitTable, validate, type Circuit, type GateInst } from '../src/lib/cs/logic.ts';
import { python, runPython } from './helpers/python.ts';

python();

const P = (text: string): Expr => {
  const r = parse(text);
  assert.ok(r.ok, `${text}: ${!r.ok && r.error}`);
  return (r as { expr: Expr }).expr;
};
const column = (text: string) => truthTable(P(text)).rows.map((r) => (r.value ? 'T' : 'F')).join('');
const equivalent = (a: string, b: string) => compare(P(a), P(b)).equivalent;

// A small seeded generator, so a failure names a formula that can be run again.
function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 2 ** 32; };
}
function randomExpr(r: () => number, depth: number, vars: string[]): Expr {
  if (depth === 0 || r() < 0.2) return r() < 0.06 ? { k: 'const', v: r() < 0.5 } : { k: 'var', name: vars[Math.floor(r() * vars.length)] };
  const pick = r();
  if (pick < 0.2) return { k: 'not', a: randomExpr(r, depth - 1, vars) };
  const k = (['and', 'or', 'xor', 'implies', 'iff'] as const)[Math.floor(r() * 5)];
  return { k, a: randomExpr(r, depth - 1, vars), b: randomExpr(r, depth - 1, vars) };
}
const SAMPLE = (() => { const r = rng(20261205); return Array.from({ length: 400 }, (_, i) => randomExpr(r, 1 + (i % 5), ['p', 'q', 'r', 's'].slice(0, 1 + (i % 4)))); })();

// ---- Tables written out here, not computed ------------------------------------------------

test('the five tables, row by row, in the order FF FT TF TT', () => {
  assert.equal(column('p and q'), 'FFFT');
  assert.equal(column('p or q'), 'FTTT');
  assert.equal(column('p xor q'), 'FTTF');
  assert.equal(column('p implies q'), 'TTFT', 'false only when p is true and q is false');
  assert.equal(column('p iff q'), 'TFFT');
  assert.equal(column('not p'), 'TF');
});

test('rows come false first with the last variable changing fastest, as the lesson prints them', () => {
  assert.deepEqual(assignments(['p', 'q']), [{ p: false, q: false }, { p: false, q: true }, { p: true, q: false }, { p: true, q: true }]);
  assert.equal(assignments(['p', 'q', 'r']).length, 8);
  assert.deepEqual(assignments([]), [{}]);
});

test('symbols and words mean the same thing', () => {
  for (const [a, b] of [['p -> q', 'p implies q'], ['p => q', 'p implies q'], ['p → q', 'p implies q'], ['p <-> q', 'p iff q'], ['p ↔ q', 'p iff q'], ['p <=> q', 'p iff q'],
    ['~p', 'not p'], ['!p', 'not p'], ['¬p', 'not p'], ['p & q', 'p and q'], ['p ∧ q', 'p and q'], ['p | q', 'p or q'], ['p ∨ q', 'p or q'], ['p ^ q', 'p xor q'], ['P AND Q', 'p and q']]) {
    assert.deepEqual(P(a), P(b), `${a} vs ${b}`);
  }
});

test('precedence: not, then and, then or, then implies, then iff, and implies groups to the right', () => {
  assert.deepEqual(P('not p and q'), P('(not p) and q'));
  assert.deepEqual(P('p or q and r'), P('p or (q and r)'));
  assert.deepEqual(P('not p or q'), P('(not p) or q'));
  assert.deepEqual(P('p and q implies r or s'), P('(p and q) implies (r or s)'));
  assert.deepEqual(P('p implies q implies r'), P('p implies (q implies r)'));
  assert.deepEqual(P('p implies q iff not q implies not p'), P('(p implies q) iff ((not q) implies (not p))'));
  assert.deepEqual(P('not not p'), { k: 'not', a: { k: 'not', a: { k: 'var', name: 'p' } } });
  // The grouping matters: the two readings of a chain of implies differ on a row.
  assert.equal(equivalent('p implies (q implies r)', '(p implies q) implies r'), false);
});

test('a formula that cannot be read is refused in words, never guessed at', () => {
  const bad = (text: string, re: RegExp) => { const r = parse(text); assert.equal(r.ok, false, text); assert.match((r as { error: string }).error, re, text); };
  bad('', /Type a formula/);
  bad('   ', /Type a formula/);
  bad('p and', /stops too soon/);
  bad('p q', /should have ended/);
  bad('(p or q', /never closed/);
  bad('p or q)', /closing bracket with nothing open/);
  bad('and p', /needs something on its left/);
  bad('p adn q', /"adn" is not a word this lab knows/);
  bad('p implis q', /not a word/);
  bad('p + q', /"\+" is not something this lab understands/);
  bad('p and 1', /"1" is not something/);
  bad('a and b and c and d and e and f', /6 variables.*64 rows/);
  assert.equal(parse('a and b and c and d and e').ok, true, `${MAX_VARS} variables are allowed`);
});

// ---- Against the circuit simulator ----------------------------------------------------------

// Compiles a formula to the computer trail's sealed parts, which flatten to NAND gates.
// implies and iff are wired from their definitions here, independently of evaluate().
function toCircuit(e: Expr, vars: string[]): Circuit {
  const gates: GateInst[] = [];
  let n = 0;
  const wire = (x: Expr): string => {
    if (x.k === 'var') return x.name;
    if (x.k === 'const') return x.v ? '1' : '0';
    const id = `g${n++}`;
    if (x.k === 'not') gates.push({ id, part: 'NOT', in: [wire(x.a)] });
    else if (x.k === 'and') gates.push({ id, part: 'AND', in: [wire(x.a), wire(x.b)] });
    else if (x.k === 'or') gates.push({ id, part: 'OR', in: [wire(x.a), wire(x.b)] });
    else if (x.k === 'xor') gates.push({ id, part: 'XOR', in: [wire(x.a), wire(x.b)] });
    else if (x.k === 'implies') { const na = `g${n++}`; gates.push({ id: na, part: 'NOT', in: [wire(x.a)] }, { id, part: 'OR', in: [na, wire(x.b)] }); }
    else { const xo = `g${n++}`; gates.push({ id: xo, part: 'XOR', in: [wire(x.a), wire(x.b)] }, { id, part: 'NOT', in: [xo] }); }
    return id;
  };
  const from = wire(e);
  return { inputs: vars, gates, outputs: [{ name: 'out', from }] };
}

test('400 random formulas: the same table as the same formula built from NAND gates', () => {
  let checkedRows = 0;
  for (const e of SAMPLE) {
    const vars = variables(e);
    if (!vars.length) continue; // a circuit needs at least one input
    const c = toCircuit(e, vars);
    assert.deepEqual(validate(c), [], show(e));
    const gates = circuitTable(c).map((r) => r.outputs.out === 1);
    const ours = truthTable(e).rows.map((r) => r.value);
    assert.deepEqual(ours, gates, show(e));
    checkedRows += ours.length;
  }
  assert.ok(checkedRows > 1500, `only ${checkedRows} rows compared`);
});

// ---- Against real Python ------------------------------------------------------------------

const toPython = (e: Expr): string => {
  switch (e.k) {
    case 'var': return e.name;
    case 'const': return e.v ? 'True' : 'False';
    case 'not': return `(not ${toPython(e.a)})`;
    case 'and': case 'or': return `(${toPython(e.a)} ${e.k} ${toPython(e.b)})`;
    case 'xor': return `(${toPython(e.a)} != ${toPython(e.b)})`;
    // The lesson's own translation, which is what the learner is told to type in Python.
    case 'implies': return `((not ${toPython(e.a)}) or ${toPython(e.b)})`;
    case 'iff': return `(${toPython(e.a)} == ${toPython(e.b)})`;
  }
};

test('400 random formulas: the same table as real Python gives for the lesson\'s translation', () => {
  const lines = SAMPLE.map((e) => {
    const vars = variables(e);
    const loops = vars.map((v, i) => `${'    '.repeat(i)}for ${v} in [False, True]:\n`).join('');
    return `row = ""\n${loops}${'    '.repeat(vars.length)}row += "T" if ${toPython(e)} else "F"\nprint(row)\n`;
  });
  const r = runPython(lines.join(''));
  assert.equal(r.status, 0, r.stderr);
  const got = r.stdout.trim().split('\n');
  assert.equal(got.length, SAMPLE.length);
  SAMPLE.forEach((e, i) => assert.equal(truthTable(e).rows.map((x) => (x.value ? 'T' : 'F')).join(''), got[i], show(e)));
});

// ---- Printing and normal forms --------------------------------------------------------------

test('show() writes a formula that parses back to the same tree', () => {
  for (const e of SAMPLE) assert.deepEqual(P(show(e)), e, show(e));
  assert.equal(show(P('(not p) or q')), 'not p or q');
  assert.equal(show(P('not (p or q)')), 'not (p or q)');
  assert.equal(show(P('(p implies q) implies r')), '(p implies q) implies r');
  assert.equal(show(P('p implies (q implies r)')), 'p implies q implies r');
  assert.equal(show(P('p and (q or r)')), 'p and (q or r)');
});

test('normal forms: read off the table, equivalent to the formula, and in the stated shape', () => {
  const literalsOnly = (e: Expr, inner: 'and' | 'or', outer: 'and' | 'or'): boolean => {
    const lit = (x: Expr) => x.k === 'var' || (x.k === 'not' && x.a.k === 'var');
    const term = (x: Expr): boolean => lit(x) || (x.k === inner && term(x.a) && term(x.b));
    const top = (x: Expr): boolean => term(x) || (x.k === outer && top(x.a) && top(x.b));
    return top(e);
  };
  let n = 0;
  for (const e of SAMPLE) {
    const d = dnf(e), c = cnf(e);
    if (!variables(e).length) { assert.equal(d, null); assert.equal(c, null); continue; }
    assert.ok(compare(e, d!).equivalent, `dnf of ${show(e)}`);
    assert.ok(compare(e, c!).equivalent, `cnf of ${show(e)}`);
    assert.ok(literalsOnly(d!, 'and', 'or'), `dnf shape: ${show(d!)}`);
    assert.ok(literalsOnly(c!, 'or', 'and'), `cnf shape: ${show(c!)}`);
    n++;
  }
  assert.ok(n > 300);
  // The lesson's worked example.
  assert.equal(show(dnf(P('p implies q'))!), 'not p and not q or not p and q or p and q');
  assert.equal(show(cnf(P('p implies q'))!), 'not p or q');
  assert.equal(show(dnf(P('p xor q'))!), 'not p and q or p and not q');
  assert.equal(show(dnf(P('p and not p'))!), 'p and not p');
});

// ---- The laws the lesson states -------------------------------------------------------------

test('what the lesson says is equivalent is, and what it says is not is not', () => {
  for (const [a, b] of [
    ['p implies q', 'not p or q'],
    ['p implies q', 'not q implies not p'],
    ['not (p implies q)', 'p and not q'],
    ['q implies p', 'not p implies not q'],
    ['not (p and q)', 'not p or not q'],
    ['not (p or q)', 'not p and not q'],
    ['p iff q', '(p implies q) and (q implies p)'],
    ['p xor q', 'not (p iff q)'],
    ['p and (q or r)', '(p and q) or (p and r)'],
    ['p or (q and r)', '(p or q) and (p or r)'],
    ['not not p', 'p'],
    ['(p and q) implies r', 'p implies (q implies r)'],
  ]) assert.equal(equivalent(a, b), true, `${a} and ${b}`);
  for (const [a, b] of [
    ['p implies q', 'q implies p'],
    ['p implies q', 'not p implies not q'],
    ['not (p implies q)', 'not p implies not q'],
    ['not (p and q)', 'not p and not q'],
    ['p or q', 'p xor q'],
  ]) assert.equal(equivalent(a, b), false, `${a} and ${b}`);
});

test('p implies q and its converse differ on exactly the two rows where p and q differ', () => {
  const c = compare(P('p implies q'), P('q implies p'));
  assert.deepEqual(c.differing, [{ p: false, q: true }, { p: true, q: false }]);
});

test('converse, inverse and contrapositive are built as the lesson defines them', () => {
  const e = P('p implies q') as Expr & { k: 'implies' };
  assert.equal(show(converse(e)), 'q implies p');
  assert.equal(show(inverse(e)), 'not p implies not q');
  assert.equal(show(contrapositive(e)), 'not q implies not p');
  for (const x of SAMPLE.filter((s): s is Expr & { k: 'implies' } => s.k === 'implies')) {
    assert.ok(compare(x, contrapositive(x)).equivalent);
    assert.ok(compare(converse(x), inverse(x)).equivalent, 'the inverse is the contrapositive of the converse');
  }
});

test('tautology, contradiction and neither', () => {
  assert.equal(classify(P('p or not p')), 'tautology');
  assert.equal(classify(P('p and not p')), 'contradiction');
  assert.equal(classify(P('p implies q')), 'contingent');
  assert.equal(classify(P('((p implies q) and p) implies q')), 'tautology', 'modus ponens as one formula');
  assert.equal(classify(P('((p implies q) and q) implies p')), 'contingent', 'affirming the consequent is not a rule');
  assert.equal(classify(P('true')), 'tautology');
  assert.equal(classify(P('false implies p')), 'tautology', 'a false start makes any implication true');
});

test('valid arguments have no counterexample, and the two famous fallacies each have one', () => {
  const args = (premises: string[], conclusion: string) => counterexamples(premises.map(P), P(conclusion));
  assert.deepEqual(args(['p implies q', 'p'], 'q'), [], 'modus ponens');
  assert.deepEqual(args(['p implies q', 'not q'], 'not p'), [], 'modus tollens');
  assert.deepEqual(args(['p implies q', 'q implies r'], 'p implies r'), [], 'chaining');
  assert.deepEqual(args(['p or q', 'not p'], 'q'), [], 'elimination');
  assert.deepEqual(args(['p implies q', 'q'], 'p'), [{ p: false, q: true }], 'affirming the consequent');
  assert.deepEqual(args(['p implies q', 'not p'], 'not q'), [{ p: false, q: true }], 'denying the antecedent');
});

test('the Wason cards: only the 8 and the red card can break the rule', () => {
  // Rule: if a card shows an even number on one face, its other face is blue.
  const rule = P('e implies b');
  const canBreak = (known: Partial<Record<'e' | 'b', boolean>>) =>
    assignments(['b', 'e']).some((env) => Object.entries(known).every(([k, v]) => env[k] === v) && !evaluate(rule, env));
  assert.equal(canBreak({ e: false }), false, 'the 3: odd, so the rule says nothing about it');
  assert.equal(canBreak({ e: true }), true, 'the 8: even, so its back must be blue');
  assert.equal(canBreak({ b: true }), false, 'the blue card: any number is allowed behind blue');
  assert.equal(canBreak({ b: false }), true, 'the red card: an even number behind it breaks the rule');
});

test('operators() lists what a formula uses', () => {
  assert.deepEqual([...operators(P('not p or q'))].sort(), ['not', 'or']);
  assert.deepEqual([...operators(P('p'))], []);
  assert.deepEqual([...operators(P('p implies (q and not r)'))].sort(), ['and', 'implies', 'not']);
});

// ---- The lab's Compare button and the mission ----------------------------------------------

const fresh = (): TruthState => TRUTH_MISSION.setup();
const done = (s: TruthState) => TRUTH_MISSION.steps.map((st) => st.done(s));
const go = (s: TruthState, a: string, b = '') => { const r = press(s, a, b); assert.ok(r.ok, `${a} | ${b}: ${!r.ok && r.error}`); };

test('press: an unreadable box records nothing and says which box', () => {
  const s = fresh();
  assert.deepEqual(press(s, 'p implies', ''), { ok: false, side: 'a', error: 'The formula stops too soon: something is missing at the end.' });
  const r = press(s, 'p', 'q adn r');
  assert.equal(r.ok, false);
  assert.equal((r as { side: string }).side, 'b');
  assert.equal(s.shown.length, 0);
  const wide = press(s, 'a and b and c', 'd and e and f');
  assert.equal(wide.ok, false);
  assert.match((wide as { error: string }).error, /Together those use 6 variables/);
  assert.equal(s.shown.length, 0);
});

test('mission: played from its own hints, each step ticking only when it is done', () => {
  const s = fresh();
  assert.deepEqual(done(s), [false, false, false, false, false]);
  go(s, 'p implies q');
  assert.deepEqual(done(s), [true, false, false, false, false]);
  go(s, 'p implies q', 'q implies p');
  assert.deepEqual(done(s), [true, true, false, false, false]);
  go(s, 'p implies q', 'not p or q');
  assert.deepEqual(done(s), [true, true, true, false, false]);
  go(s, 'p implies q', 'not q implies not p');
  assert.deepEqual(done(s), [true, true, true, true, false]);
  go(s, 'not (p implies q)', 'p and not q');
  assert.deepEqual(done(s), [true, true, true, true, true]);
});

test('mission: differently shaped right answers pass', () => {
  const s = fresh();
  go(s, 'q implies p', 'p -> q'); // either box, either spelling
  assert.ok(sawImpliesTable(s) && sawConverseDiffers(s));
  go(s, 'q or not p', 'p implies q');
  assert.ok(sawAsNotOr(s));
  go(s, '~q -> ~p', 'p implies q');
  assert.ok(sawContrapositive(s));
  go(s, 'not q and p', 'not (p implies q)');
  assert.ok(sawNegation(s));
  const t = fresh();
  go(t, 'not (p implies q)', 'not (not p) and not q'); // clumsy, still only and and not
  assert.ok(sawNegation(t));
});

test('mission: the tempting wrong answers do not pass', () => {
  const tries: [string, string, (s: TruthState) => boolean, string][] = [
    ['p implies q', 'p implies q', sawAsNotOr, 'the same formula twice is not a rewrite'],
    ['p implies q', 'q implies p', sawAsNotOr, 'the converse is not equivalent'],
    ['p implies q', 'p or not q', sawAsNotOr, 'the not on the wrong side'],
    ['p implies q', 'not (p and not q)', sawAsNotOr, 'right, but it uses and'],
    ['p implies q', 'not p', sawAsNotOr, 'no or in it, and not equivalent'],
    ['p implies q', 'not p implies not q', sawContrapositive, 'that is the inverse: negated, not swapped'],
    ['p implies q', 'q implies p', sawContrapositive, 'that is the converse'],
    ['p implies q', 'not p or q', sawContrapositive, 'equivalent, but not the contrapositive'],
    ['r implies s', 'not s implies not r', sawContrapositive, 'the step is about p and q'],
    ['not (p implies q)', 'not p and not q', sawNegation, 'negating both sides is the commonest guess'],
    ['not (p implies q)', 'not p implies not q', sawNegation, 'the negation of an implication is not an implication'],
    ['not (p implies q)', 'p and not q or false', sawNegation, 'it has to use only and and not'],
    ['p and not q', 'p and not q', sawNegation, 'the implication has to be on the page to be compared'],
    ['p and q', 'q and p', sawConverseDiffers, 'and has no converse to differ from'],
    ['p iff q', 'q iff p', sawConverseDiffers, 'iff reads the same both ways'],
  ];
  for (const [a, b, check, why] of tries) {
    const s = fresh();
    go(s, a, b);
    assert.equal(check(s), false, why);
  }
  // Typing the answer into one box, with nothing to compare it with, proves nothing.
  const lone = fresh();
  go(lone, 'not p or q');
  go(lone, 'not q implies not p');
  assert.deepEqual(done(lone), [false, false, false, false, false]);
});

test('mission: every hint names something the lab can read', () => {
  for (const text of ['p implies q', 'q implies p', 'not p or q', 'not q implies not p', 'not (p implies q)', 'p and not q']) assert.equal(parse(text).ok, true, text);
  const hints = TRUTH_MISSION.steps.map((s) => s.hint).join(' ');
  for (const text of ['p implies q', 'q implies p', 'not p or q', 'not q implies not p', 'p and not q']) assert.ok(hints.includes(text), text);
});

// ---- Fixes from the accuracy review -----------------------------------------------------------

// Review M1-14. The original failure: the mission accepted `not not p implies not not q` as
// the contrapositive. It is equivalent to p implies q, an implication, and both sides start
// with not, which was all the check asked. Nothing in it is swapped.
test('mission: a double negation of both sides is not the contrapositive', () => {
  for (const wrong of ['not not p implies not not q', 'not false implies not (p and not q)']) {
    const s = fresh();
    const r = press(s, 'p implies q', wrong);
    assert.ok(r.ok, wrong);
    assert.equal(sawContrapositive(s), false, wrong);
  }
  for (const right of ['not q implies not p', '(not q) -> (not p)', '¬q → ¬p', '!q => !p']) {
    const s = fresh();
    press(s, right, 'p implies q');
    assert.ok(sawContrapositive(s), right);
  }
});

// Review M1-13. The original failure: the lab printed the rebuilt formula as
// `not p and q or p and not q`, which can only be read by someone who already knows that
// and is done before or. The lesson shows it with a bracket round each row.
test('the rebuilt formula is shown with a bracket round each row', () => {
  assert.equal(showTerms(dnf(P('p xor q'))!), '(not p and q) or (p and not q)');
  assert.equal(showTerms(dnf(P('p implies q'))!), '(not p and not q) or (not p and q) or (p and q)');
  // One row, or rows of a single letter, need no brackets.
  assert.equal(showTerms(dnf(P('p and q'))!), 'p and q');
  assert.equal(showTerms(dnf(P('not p'))!), 'not p');
  assert.equal(showTerms(dnf(P('p or not p'))!), 'not p or p');
  assert.equal(showTerms(dnf(P('p and not p'))!), 'p and not p');
  // The brackets change how it looks and never what it says.
  for (const text of ['p xor q', 'p implies q', 'p iff (q or r)', '(a or b) and not c', 'p', 'a xor b xor c xor d']) {
    const d = dnf(P(text))!, back = parse(showTerms(d));
    assert.ok(back.ok && compare(back.expr, d).equivalent, text);
  }
});

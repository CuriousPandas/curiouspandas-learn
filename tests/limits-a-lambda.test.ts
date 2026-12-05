// The Lambda Lab's engine, held to things that share no code with it: a second reducer that
// has no variable names at all (de Bruijn indices, so capture cannot happen in it), integer
// arithmetic, truth tables written out here, and real Python running the same Church
// numerals as Python lambdas. Then the mission, played right and played wrong.
// Fails rather than skips without Python.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  asBoolean, asNumber, BUDGET, describe, FALSE, free, LambdaLab, MAX_LENGTH, MAX_NUMERAL, NAMES, numeral, parse, reduce, reduceOnce, sameTerm, show, size, substitute, TRUE,
  sawFalse, sawFive, sawForEver, sawOrderMatter, wroteOr, type Order, type Term,
} from '../src/lib/limits/lambda.ts';
import { LAMBDA_MISSION } from '../src/lib/limits/models-missions.ts';
import { python, runPython } from './helpers/python.ts';

python();

const P = (text: string): Term => { const r = parse(text); assert.ok(r.ok, `${text}: ${!r.ok && r.error}`); return (r as { term: Term }).term; };
const nf = (text: string, order: Order = 'normal') => { const r = reduce(P(text), order); assert.equal(r.how, 'normal-form', text); return r.last; };

// ---- A second reducer: de Bruijn indices ---------------------------------------------------------------
// A variable is the number of λs between it and the one that binds it. Free variables keep
// their names. There is nothing to rename, so this reducer cannot make a capture mistake.

type DB = { k: 'idx'; i: number } | { k: 'free'; name: string } | { k: 'lam'; body: DB } | { k: 'app'; fn: DB; arg: DB };
const toDB = (t: Term, env: string[] = []): DB => {
  if (t.k === 'var') { const i = env.lastIndexOf(t.name); return i < 0 ? { k: 'free', name: t.name } : { k: 'idx', i: env.length - 1 - i }; }
  if (t.k === 'lam') return { k: 'lam', body: toDB(t.body, [...env, t.param]) };
  return { k: 'app', fn: toDB(t.fn, env), arg: toDB(t.arg, env) };
};
const shift = (t: DB, by: number, cutoff = 0): DB => (t.k === 'idx' ? (t.i >= cutoff ? { k: 'idx', i: t.i + by } : t) : t.k === 'free' ? t
  : t.k === 'lam' ? { k: 'lam', body: shift(t.body, by, cutoff + 1) } : { k: 'app', fn: shift(t.fn, by, cutoff), arg: shift(t.arg, by, cutoff) });
const subst = (t: DB, j: number, s: DB): DB => (t.k === 'idx' ? (t.i === j ? s : t) : t.k === 'free' ? t
  : t.k === 'lam' ? { k: 'lam', body: subst(t.body, j + 1, shift(s, 1)) } : { k: 'app', fn: subst(t.fn, j, s), arg: subst(t.arg, j, s) });
const beta = (body: DB, arg: DB): DB => shift(subst(body, 0, shift(arg, 1)), -1);
function dbStep(t: DB, order: Order): DB | null {
  if (t.k === 'idx' || t.k === 'free') return null;
  if (t.k === 'lam') { const b = dbStep(t.body, order); return b ? { k: 'lam', body: b } : null; }
  if (order === 'normal' && t.fn.k === 'lam') return beta(t.fn.body, t.arg);
  const fn = dbStep(t.fn, order);
  if (fn) return { k: 'app', fn, arg: t.arg };
  const arg = dbStep(t.arg, order);
  if (arg) return { k: 'app', fn: t.fn, arg };
  return t.fn.k === 'lam' ? beta(t.fn.body, t.arg) : null;
}
const dbRun = (t: DB, order: Order, budget: number): { steps: number; done: boolean; last: DB } => {
  let cur = t;
  for (let steps = 0; ; steps++) {
    if (steps >= budget) return { steps, done: false, last: cur };
    const next = dbStep(cur, order);
    if (!next) return { steps, done: true, last: cur };
    cur = next;
  }
};
const dbShow = (t: DB): string => (t.k === 'idx' ? String(t.i) : t.k === 'free' ? t.name : t.k === 'lam' ? `(λ ${dbShow(t.body)})` : `(${dbShow(t.fn)} ${dbShow(t.arg)})`);

function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 2 ** 32; };
}
/** A random term over a few variable names, reused on purpose so that shadowing and capture come up. */
function randomTerm(r: () => number, depth: number): Term {
  const names = ['x', 'y', 'z'];
  const pick = () => names[Math.floor(r() * names.length)];
  if (depth === 0 || r() < 0.22) return { k: 'var', name: pick() };
  // Self-application, so that some terms never finish: most random terms otherwise do.
  if (r() < 0.07) return { k: 'lam', param: 'x', body: { k: 'app', fn: { k: 'var', name: 'x' }, arg: { k: 'var', name: 'x' } } };
  if (r() < 0.45) return { k: 'lam', param: pick(), body: randomTerm(r, depth - 1) };
  return { k: 'app', fn: randomTerm(r, depth - 1), arg: randomTerm(r, depth - 1) };
}

// ---- Reading and printing --------------------------------------------------------------------------------

test('a term is read with application grouping to the left and a function body running as far right as it can', () => {
  assert.equal(show(P('a b c')), 'a b c');
  assert.equal(show(P('a (b c)')), 'a (b c)');
  assert.equal(show(P('\\x. x y')), 'λx. x y');
  assert.equal(show(P('(\\x. x) y')), '(λx. x) y');
  assert.equal(show(P('λx y. x')), 'λx. λy. x', 'two variables after one λ is short for two functions');
  assert.equal(show(P('f (λx. x)')), 'f (λx. x)');
  assert.deepEqual(P('a b c'), { k: 'app', fn: { k: 'app', fn: { k: 'var', name: 'a' }, arg: { k: 'var', name: 'b' } }, arg: { k: 'var', name: 'c' } });
  // Printing and reading back gives the same term.
  const r = rng(5);
  for (let i = 0; i < 300; i++) { const t = randomTerm(r, 5); assert.deepEqual(P(show(t)), t, show(t)); }
});

test('numbers and names stand for terms, and every name is a term with no free variable', () => {
  assert.equal(show(P('0')), 'λf. λx. x');
  assert.equal(show(P('3')), 'λf. λx. f (f (f x))');
  assert.equal(show(P('TRUE')), 'λt. λf. t');
  assert.equal(show(P('NOT')), 'λb. b (λt. λf. f) (λt. λf. t)');
  for (const name of Object.keys(NAMES)) assert.equal(free(P(name)).size, 0, name);
  for (let n = 0; n <= MAX_NUMERAL; n++) assert.equal(asNumber(numeral(n)), n);
  assert.equal(size(numeral(3)), 2 + 3 * 2 + 1);
});

test('what cannot be read is refused by name', () => {
  const bad = (t: string, banned: string[] = []) => { const r = parse(t, banned); assert.equal(r.ok, false, t); return (r as { error: string }).error; };
  assert.match(bad(''), /There is no term here/);
  assert.match(bad('(λx. x'), /A \( is never closed/);
  assert.match(bad('x)'), /A \) closes nothing/);
  assert.match(bad('λ. x'), /A λ has to be followed by the name of its variable/);
  assert.match(bad('λx x'), /After λx x there has to be a dot/);
  assert.match(bad('λX. X'), /"X" cannot be a function's variable/);
  assert.match(bad('x + y'), /"\+" \(character 3\) is not part of a term/);
  assert.match(bad('OR TRUE FALSE'), /"OR" is not a name this lab knows\. Its names are ID, TRUE, FALSE, NOT, AND/);
  assert.match(bad('OR', ['OR']), /OR is the term you are being asked to write/);
  assert.match(bad('31'), /31 is a bigger number than this lab writes out\. It builds numerals up to 30/);
  assert.match(bad('x . y'), /A dot can only come straight after the variable of a λ/);
  assert.match(bad('x'.repeat(MAX_LENGTH + 1)), /up to 400 characters, and this one has 401/);
  assert.equal('OR' in NAMES, false, 'OR is left for the learner');
});

// ---- Substitution without capture ---------------------------------------------------------------------------

test('the capture trap: (λx. λy. x) y keeps the y that was passed in', () => {
  const r = reduce(P('(λx. λy. x) y'), 'normal');
  assert.equal(show(r.last), 'λy1. y');
  assert.ok(free(r.last).has('y'), 'the y passed in is still free');
  // The wrong answer, λy. y, is the identity: a different function altogether.
  assert.equal(sameTerm(r.last, P('λy. y')), false);
  assert.equal(sameTerm(r.last, P('λz. y')), true);
  // Applied on: a function that returns its first argument still does.
  assert.equal(show(nf('(λx. λy. x) y w')), 'y');
});

test('substitution, on cases written out', () => {
  const s = (body: string, name: string, value: string) => show(substitute(P(body), name, P(value)));
  assert.equal(s('x y', 'x', 'a'), 'a y');
  assert.equal(s('λx. x', 'x', 'a'), 'λx. x', 'a bound x is not the x being replaced');
  assert.equal(s('λy. x y', 'x', 'a b'), 'λy. a b y');
  assert.equal(s('λy. x y', 'x', 'y'), 'λy1. y y1', 'renamed, because the value has a free y');
  assert.equal(s('λy. y', 'x', 'y'), 'λy. y', 'no renaming when the variable does not occur');
  assert.equal(s('λy. λy1. x y y1', 'x', 'y y1'), 'λy2. λy3. y y1 y2 y3');
});

test('sameTerm ignores the names of bound variables and nothing else', () => {
  assert.equal(sameTerm(P('λx. x'), P('λy. y')), true);
  assert.equal(sameTerm(P('λx. λy. x'), P('λa. λb. a')), true);
  assert.equal(sameTerm(P('λx. λy. x'), P('λa. λb. b')), false);
  assert.equal(sameTerm(P('λx. y'), P('λx. z')), false, 'free variables are compared by name');
  assert.equal(sameTerm(P('λx. x'), P('λx. x x')), false);
  assert.equal(sameTerm(P('λx. λx. x'), P('λa. λb. b')), true, 'the inner x is the one meant');
});

// ---- Against the second reducer --------------------------------------------------------------------------------

test('both orders agree with a reducer that has no variable names, step for step, on 1,500 random terms', () => {
  const r = rng(20261205);
  let finished = 0, unfinished = 0, renamed = 0;
  for (let i = 0; i < 1500; i++) {
    const t = randomTerm(r, 3 + (i % 4));
    for (const order of ['normal', 'applicative'] as const) {
      const mine = reduce(t, order, 120, 0);
      if (mine.how === 'too-big') continue;
      const theirs = dbRun(toDB(t), order, 120);
      assert.equal(mine.how === 'normal-form', theirs.done, `${order}: ${show(t)}`);
      assert.equal(mine.steps, theirs.steps, `${order}: ${show(t)}`);
      // The same term, whatever the bound variables came to be called.
      assert.equal(dbShow(toDB(mine.last)), dbShow(theirs.last), `${order}: ${show(t)}`);
      if (theirs.done) finished++; else unfinished++;
      if (/\d/.test(show(mine.last))) renamed++;
    }
  }
  assert.ok(finished > 2000 && unfinished > 20 && renamed > 20, `${finished} finished, ${unfinished} did not, ${renamed} needed a renaming`);
});

test('when both orders finish, they finish on the same term', () => {
  const r = rng(808);
  let both = 0, onlyNormal = 0;
  for (let i = 0; i < 1500; i++) {
    // Every tenth term is handed an endless argument it never uses, which random terms almost never contain.
    const inner = randomTerm(r, 3 + (i % 4));
    const t: Term = i % 10 === 0 ? { k: 'app', fn: { k: 'lam', param: 'unused', body: inner }, arg: P('OMEGA') } : inner;
    const a = reduce(t, 'normal', 150, 0), b = reduce(t, 'applicative', 150, 0);
    if (a.how === 'normal-form' && b.how === 'normal-form') { both++; assert.ok(sameTerm(a.last, b.last), show(t)); }
    if (a.how === 'normal-form' && b.how === 'budget') onlyNormal++;
    // The other way round would contradict the theorem the lesson quotes: leftmost finds a normal form if there is one.
    assert.ok(!(b.how === 'normal-form' && a.how === 'budget'), show(t));
  }
  assert.ok(both > 1000 && onlyNormal >= 100, `${both} finished both ways, ${onlyNormal} only outermost-first`);
});

// ---- Arithmetic and logic, against the real things ----------------------------------------------------------------

test('Church arithmetic is arithmetic: SUCC, PLUS, MULT and PRED on every pair up to 6, in both orders', () => {
  for (const order of ['normal', 'applicative'] as const) for (let m = 0; m <= 6; m++) {
    assert.equal(asNumber(nf(`SUCC ${m}`, order)), m + 1);
    assert.equal(asNumber(nf(`PRED ${m}`, order)), Math.max(0, m - 1));
    assert.equal(asBoolean(nf(`ISZERO ${m}`, order)), m === 0);
    for (let n = 0; n <= 6; n++) {
      assert.equal(asNumber(nf(`PLUS ${m} ${n}`, order)), m + n, `${m} + ${n}`);
      assert.equal(asNumber(nf(`MULT ${m} ${n}`, order)), m * n, `${m} x ${n}`);
    }
  }
  assert.equal(asNumber(nf('PLUS (MULT 3 4) (SUCC 2)')), 15);
});

test('the truth tables, written out here', () => {
  const B = (x: boolean) => (x ? 'TRUE' : 'FALSE');
  for (const a of [true, false]) {
    assert.equal(asBoolean(nf(`NOT ${B(a)}`)), !a);
    for (const b of [true, false]) {
      assert.equal(asBoolean(nf(`AND ${B(a)} ${B(b)}`)), a && b);
      assert.equal(show(nf(`IF ${B(a)} p q`)), a ? 'p' : 'q');
    }
  }
  assert.equal(show(nf('FIRST (PAIR a b)')), 'a');
  assert.equal(show(nf('SECOND (PAIR a b)')), 'b');
  assert.equal(show(nf('ID w')), 'w');
  assert.ok(sameTerm(TRUE, P('λa. λb. a')) && sameTerm(FALSE, P('λa. λb. b')));
});

test('FALSE and the numeral 0 are one term, and the lab says so', () => {
  assert.ok(sameTerm(FALSE, numeral(0)));
  assert.equal(describe(nf('NOT TRUE')), 'That is FALSE. It is also the numeral 0: the two are the same term.');
  assert.equal(describe(nf('NOT FALSE')), 'That is TRUE.');
  assert.equal(describe(nf('PLUS 2 3')), 'That is the numeral 5: f applied 5 times.');
  assert.equal(describe(nf('SUCC 0')), 'That is the numeral 1: f applied once.');
  assert.equal(describe(P('λx. x')), '');
});

test('real Python, computing with the same definitions as Python lambdas, gets the same numbers', () => {
  const pairs: [number, number][] = [[0, 0], [2, 3], [3, 4], [5, 1], [6, 6], [0, 7]];
  const program = `SUCC = lambda n: lambda f: lambda x: f(n(f)(x))
PLUS = lambda m: lambda n: lambda f: lambda x: m(f)(n(f)(x))
MULT = lambda m: lambda n: lambda f: m(n(f))
def church(k):
    n = lambda f: lambda x: x
    for _ in range(k):
        n = SUCC(n)
    return n
to_int = lambda n: n(lambda k: k + 1)(0)
for m, n in ${JSON.stringify(pairs)}:
    print(to_int(PLUS(church(m))(church(n))), to_int(MULT(church(m))(church(n))))
`;
  const r = runPython(program);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(r.stdout.trim().split('\n'), pairs.map(([m, n]) => `${asNumber(nf(`PLUS ${m} ${n}`))} ${asNumber(nf(`MULT ${m} ${n}`))}`));
});

// ---- Order of evaluation ---------------------------------------------------------------------------------------------

test('OMEGA rewrites to itself; outermost-first throws it away unread, arguments-first never returns', () => {
  const omega = P('OMEGA');
  assert.ok(sameTerm(reduceOnce(omega, 'normal')!, omega));
  assert.deepEqual([reduce(omega, 'normal').how, reduce(omega, 'normal').steps], ['budget', BUDGET]);
  assert.equal(reduce(omega, 'applicative').how, 'budget');
  const t = P('(λx. y) OMEGA');
  const lazy = reduce(t, 'normal'), eager = reduce(t, 'applicative');
  assert.deepEqual([lazy.how, lazy.steps, show(lazy.last)], ['normal-form', 1, 'y']);
  assert.deepEqual([eager.how, eager.steps], ['budget', BUDGET]);
  assert.equal(show(eager.last), show(t), 'after 2,000 steps it is exactly where it started');
});

test('a term that grows is stopped for its size, which is reported as that and not as an answer', () => {
  // Applied to itself, this leaves a longer term at every step.
  const r = reduce(P('(λx. x x x x x x) (λx. x x x x x x)'), 'normal');
  assert.equal(r.how, 'too-big');
  assert.ok(r.steps < BUDGET);
});

test('recursion with nothing but functions: Y finds the factorial of 3 in 646 steps, outermost first', () => {
  const fact = 'Y (λr. λn. ISZERO n 1 (MULT n (r (PRED n))))';
  const r = reduce(P(`${fact} 3`), 'normal');
  assert.deepEqual([r.how, r.steps, asNumber(r.last)], ['normal-form', 646, 6]);
  assert.equal(asNumber(nf(`${fact} 0`)), 1);
  assert.equal(asNumber(nf(`${fact} 2`)), 2);
  // Arguments first, the same term never finishes: Y unfolds for ever before it is ever asked to stop.
  assert.equal(reduce(P(`${fact} 3`), 'applicative').how === 'normal-form', false);
});

// ---- The lab and its mission -----------------------------------------------------------------------------------------

const done = (s: { lab: LambdaLab }) => { let n = 0; for (const st of LAMBDA_MISSION.steps) { if (!st.done(s)) break; n++; } return n; };

test('mission: played as the hints say, every step ticks in order', () => {
  const s = LAMBDA_MISSION.setup();
  const a = s.lab.run('NOT TRUE', 'normal');
  assert.ok(!('error' in a) && a.run.steps === 3);
  assert.equal(done(s), 1);
  s.lab.run('PLUS 2 3', 'normal');
  assert.equal(done(s), 2);
  s.lab.run('OMEGA', 'normal');
  assert.equal(done(s), 3);
  s.lab.run('(\\x. y) OMEGA', 'applicative');
  assert.equal(done(s), 3, 'one of the two runs is half the step');
  s.lab.run('(\\x. y) OMEGA', 'normal');
  assert.equal(done(s), 4);
  const c = s.lab.checkOr('λa. λb. a TRUE b');
  assert.ok(!('error' in c) && c.ok);
  assert.equal(done(s), 5);
  assert.equal(LAMBDA_MISSION.steps.length, 5);
});

test('mission: the routes that should not count do not', () => {
  const s = LAMBDA_MISSION.setup();
  // Typing the answer is not reducing to it, and TRUE is not FALSE.
  s.lab.run('FALSE', 'normal');
  s.lab.run('NOT FALSE', 'normal');
  assert.equal(sawFalse(s.lab), false);
  s.lab.run('AND TRUE FALSE', 'applicative');
  assert.equal(done(s), 1, 'another route to FALSE counts');
  // The numeral 5 typed in is not a sum, and 6 is not 5.
  s.lab.run('5', 'normal');
  s.lab.run('PLUS 3 3', 'normal');
  assert.equal(sawFive(s.lab), false);
  s.lab.run('SUCC 4', 'normal');
  assert.equal(done(s), 2);
  // A term stopped for its size did not run to the step limit, so it is not the endless one.
  s.lab.run('(λx. x x x x x x) (λx. x x x x x x)', 'normal');
  assert.equal(sawForEver(s.lab), false);
  // Two different terms, or the order that finishes alone, are not "the same term both ways".
  s.lab.run('(λx. y) OMEGA', 'normal');
  assert.equal(sawOrderMatter(s.lab), false);
  s.lab.run('(λx. z) OMEGA', 'applicative');
  assert.equal(sawForEver(s.lab), true);
  assert.equal(sawOrderMatter(s.lab), false);
  s.lab.run('(λx. y) OMEGA', 'applicative');
  assert.equal(done(s), 4);
  // OR: the tempting wrong terms, each told the pair it gets wrong.
  const wrong = (text: string) => { const c = s.lab.checkOr(text); assert.ok(!('error' in c) && !c.ok, text); return c.why; };
  assert.equal(wrong('λa. λb. a b TRUE'), 'Applied to TRUE and FALSE it gives FALSE. OR should give TRUE.');
  assert.equal(wrong('AND'), 'Applied to TRUE and FALSE it gives FALSE. OR should give TRUE.');
  assert.equal(wrong('λa. λb. a'), 'Applied to FALSE and TRUE it gives FALSE. OR should give TRUE.');
  assert.equal(wrong('λa. λb. TRUE'), 'Applied to FALSE and FALSE it gives TRUE. OR should give FALSE.');
  assert.match(wrong('λa. λb. a a'), /Applied to TRUE and TRUE it gives .*which is neither TRUE nor FALSE\. OR should give TRUE\./);
  assert.match(wrong('λa. λb. OMEGA'), /it gives no answer within the step limit/);
  assert.equal(LAMBDA_MISSION.steps[4].why!(s), 'Applied to TRUE and TRUE it gives no answer within the step limit. OR should give TRUE.');
  assert.ok('error' in s.lab.checkOr('OR'));
  assert.equal(wroteOr(s.lab), false);
  // Differently shaped right answers.
  for (const right of ['λa. λb. b TRUE a', 'λa. λb. NOT (AND (NOT a) (NOT b))', 'λa. λb. λt. λf. a t (b t f)', '\\a b. a a b']) {
    const c = s.lab.checkOr(right);
    assert.ok(!('error' in c) && c.ok, right);
  }
  assert.equal(done(s), 5);
});

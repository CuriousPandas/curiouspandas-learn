// Propositional logic for the lesson math/logic and its Truth Table Lab: parse a formula
// the learner typed, build its truth table, and compare two formulas row by row. No DOM.
//
// The formula is parsed to a tree and walked. It is never handed to JavaScript as code,
// which is the site's promise (tests/sandbox.test.ts) and also why `implies` can exist
// here at all: neither JavaScript nor Python has that operator.
//
// Ground truth, in tests/math-a-logic.test.ts: every table is checked against a second
// evaluator that shares no code with this one (the formula is compiled to NAND gates and
// run by the circuit simulator in src/lib/cs/logic.ts), and against real Python.

export type Expr =
  | { k: 'var'; name: string }
  | { k: 'const'; v: boolean }
  | { k: 'not'; a: Expr }
  | { k: 'and' | 'or' | 'xor' | 'implies' | 'iff'; a: Expr; b: Expr };

export type Parsed = { ok: true; expr: Expr } | { ok: false; error: string };
export type Env = Record<string, boolean>;

/** More than this many variables and the table stops being something a person reads. */
export const MAX_VARS = 5;

type Tok = { t: 'var' | 'const' | 'not' | 'and' | 'or' | 'xor' | 'implies' | 'iff' | '(' | ')'; text: string; at: number };

const WORDS: Record<string, Tok['t']> = { not: 'not', and: 'and', or: 'or', xor: 'xor', implies: 'implies', iff: 'iff', true: 'const', false: 'const' };
// Longest first, so '<->' is not read as '<' followed by '->'.
const SYMBOLS: [string, Tok['t']][] = [
  ['<->', 'iff'], ['<=>', 'iff'], ['->', 'implies'], ['=>', 'implies'],
  ['↔', 'iff'], ['→', 'implies'], ['¬', 'not'], ['∧', 'and'], ['∨', 'or'], ['⊕', 'xor'],
  ['~', 'not'], ['!', 'not'], ['&', 'and'], ['|', 'or'], ['^', 'xor'], ['(', '('], [')', ')'],
];

function tokens(text: string): Tok[] | string {
  const out: Tok[] = [];
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    if (/\s/.test(c)) { i++; continue; }
    const word = /^[A-Za-z]+/.exec(text.slice(i))?.[0];
    if (word) {
      const lower = word.toLowerCase();
      if (lower in WORDS) out.push({ t: WORDS[lower], text: lower, at: i });
      // One letter per variable. A longer word is far more likely a typo of an operator
      // ("adn", "implis") than a name, and reading it as a new variable would quietly
      // build a table for a formula the learner did not mean.
      else if (word.length === 1) out.push({ t: 'var', text: lower, at: i });
      else return `"${word}" is not a word this lab knows. Variables are single letters such as p and q. The operators are not, and, or, xor, implies and iff.`;
      i += word.length;
      continue;
    }
    const sym = SYMBOLS.find(([s]) => text.startsWith(s, i));
    if (!sym) return `"${c}" is not something this lab understands. Use letters, brackets, and the words not, and, or, xor, implies and iff.`;
    out.push({ t: sym[1], text: sym[0], at: i });
    i += sym[0].length;
  }
  return out;
}

/**
 * Loosest to tightest: iff, implies, or, xor, and, not. `and` before `or` is Python's
 * order too. `implies` groups to the right, so p implies q implies r is
 * p implies (q implies r), the usual convention.
 */
export function parse(text: string): Parsed {
  const toks = tokens(text);
  if (typeof toks === 'string') return { ok: false, error: toks };
  if (!toks.length) return { ok: false, error: 'Type a formula, such as p implies q.' };
  let pos = 0;
  const peek = () => toks[pos];
  const fail = (msg: string): never => { throw new Error(msg); };
  const binary = (ops: Tok['t'][], next: () => Expr, rightAssoc = false) => (): Expr => {
    let left = next();
    while (peek() && ops.includes(peek().t)) {
      const op = toks[pos++].t as 'and' | 'or' | 'xor' | 'implies' | 'iff';
      if (rightAssoc) return { k: op, a: left, b: binary(ops, next, true)() };
      left = { k: op, a: left, b: next() };
    }
    return left;
  };
  const atom = (): Expr => {
    const t = toks[pos++];
    if (!t) return fail('The formula stops too soon: something is missing at the end.');
    if (t.t === 'var') return { k: 'var', name: t.text };
    if (t.t === 'const') return { k: 'const', v: t.text === 'true' };
    if (t.t === 'not') return { k: 'not', a: atom() };
    if (t.t === '(') {
      const inner = iff();
      if (toks[pos++]?.t !== ')') fail('A bracket was opened and never closed.');
      return inner;
    }
    if (t.t === ')') return fail('There is a closing bracket with nothing open before it.');
    return fail(`"${t.text}" needs something on its left.`);
  };
  const and = binary(['and'], atom), xor = binary(['xor'], and), or = binary(['or'], xor);
  const implies = binary(['implies'], or, true);
  const iff: () => Expr = binary(['iff'], implies);
  try {
    const expr = iff();
    if (pos < toks.length) {
      const t = toks[pos];
      fail(t.t === ')' ? 'There is a closing bracket with nothing open before it.' : `"${t.text}" is where the formula should have ended. Is an operator missing before it?`);
    }
    const n = variables(expr).length;
    if (n > MAX_VARS) fail(`That uses ${n} variables, which is ${2 ** n} rows. This lab stops at ${MAX_VARS} variables.`);
    return { ok: true, expr };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** Variable names in alphabetical order, which is the order the table's columns use. */
export function variables(...exprs: Expr[]): string[] {
  const seen = new Set<string>();
  const walk = (e: Expr) => {
    if (e.k === 'var') seen.add(e.name);
    else if (e.k === 'not') walk(e.a);
    else if (e.k !== 'const') { walk(e.a); walk(e.b); }
  };
  exprs.forEach(walk);
  return [...seen].sort();
}

export function evaluate(e: Expr, env: Env): boolean {
  switch (e.k) {
    case 'var': {
      if (!(e.name in env)) throw new Error(`no value given for ${e.name}`);
      return env[e.name];
    }
    case 'const': return e.v;
    case 'not': return !evaluate(e.a, env);
    case 'and': return evaluate(e.a, env) && evaluate(e.b, env);
    case 'or': return evaluate(e.a, env) || evaluate(e.b, env);
    case 'xor': return evaluate(e.a, env) !== evaluate(e.b, env);
    // The whole lesson: false only when the first part is true and the second is false.
    case 'implies': return !evaluate(e.a, env) || evaluate(e.b, env);
    case 'iff': return evaluate(e.a, env) === evaluate(e.b, env);
  }
}

/** Every assignment, false first, the last variable changing fastest: FF, FT, TF, TT. */
export function assignments(vars: string[]): Env[] {
  return Array.from({ length: 2 ** vars.length }, (_, row) =>
    Object.fromEntries(vars.map((v, i) => [v, ((row >> (vars.length - 1 - i)) & 1) === 1])));
}

export type Table = { vars: string[]; rows: { env: Env; value: boolean }[] };
export function truthTable(e: Expr, vars = variables(e)): Table {
  return { vars, rows: assignments(vars).map((env) => ({ env, value: evaluate(e, env) })) };
}

export type Kind = 'tautology' | 'contradiction' | 'contingent';
export function classify(e: Expr): Kind {
  const values = truthTable(e).rows.map((r) => r.value);
  return values.every(Boolean) ? 'tautology' : values.some(Boolean) ? 'contingent' : 'contradiction';
}

export type Comparison = { vars: string[]; equivalent: boolean; differing: Env[] };
/** Two formulas are logically equivalent when no assignment tells them apart. */
export function compare(a: Expr, b: Expr): Comparison {
  const vars = variables(a, b);
  const differing = assignments(vars).filter((env) => evaluate(a, env) !== evaluate(b, env));
  return { vars, equivalent: differing.length === 0, differing };
}

/**
 * An argument is valid when no assignment makes every premise true and the conclusion
 * false. The assignments returned are the ones that break it.
 */
export function counterexamples(premises: Expr[], conclusion: Expr): Env[] {
  return assignments(variables(...premises, conclusion))
    .filter((env) => premises.every((p) => evaluate(p, env)) && !evaluate(conclusion, env));
}

const RANK: Record<Expr['k'], number> = { iff: 1, implies: 2, or: 3, xor: 4, and: 5, not: 6, var: 7, const: 7 };
/** Written back in the lab's own words, with only the brackets the precedence needs. */
export function show(e: Expr): string {
  const wrap = (x: Expr, need: number) => (RANK[x.k] < need ? `(${show(x)})` : show(x));
  switch (e.k) {
    case 'var': return e.name;
    case 'const': return e.v ? 'true' : 'false';
    case 'not': return `not ${wrap(e.a, RANK.not)}`;
    // implies groups to the right, so only its left side needs brackets at equal rank.
    case 'implies': return `${wrap(e.a, RANK.implies + 1)} implies ${wrap(e.b, RANK.implies)}`;
    default: return `${wrap(e.a, RANK[e.k])} ${e.k} ${wrap(e.b, RANK[e.k] + 1)}`;
  }
}

/**
 * A formula that is an `or` of several terms, written with a bracket round each term that
 * is itself built with an operator: (not p and q) or (p and not q). show() leaves those
 * brackets out because precedence does not need them, and a learner who has not been told
 * that `and` is done before `or` then cannot read the lab's rebuilt formula. Anything
 * that is not an `or` at the top is written as show() writes it.
 */
export function showTerms(e: Expr): string {
  if (e.k !== 'or') return show(e);
  const terms: Expr[] = [];
  const flatten = (x: Expr) => { if (x.k === 'or') { flatten(x.a); flatten(x.b); } else terms.push(x); };
  flatten(e);
  return terms.map((t) => (t.k === 'var' || t.k === 'const' || t.k === 'not' ? show(t) : `(${show(t)})`)).join(' or ');
}

const join = (op: 'and' | 'or', parts: Expr[]): Expr => parts.reduce((a, b) => ({ k: op, a, b }));
const literal = (name: string, positive: boolean): Expr => (positive ? { k: 'var', name } : { k: 'not', a: { k: 'var', name } });

/**
 * Disjunctive normal form, read straight off the table: one AND term for each true row,
 * all joined by OR. It is the sum-of-products recipe of computer/gates. Null when the
 * formula has no variables, where there are no rows to read.
 */
export function dnf(e: Expr): Expr | null {
  const t = truthTable(e);
  if (!t.vars.length) return null;
  const terms = t.rows.filter((r) => r.value).map((r) => join('and', t.vars.map((v) => literal(v, r.env[v]))));
  // No true row: any contradiction will do, and this is the shortest.
  return terms.length ? join('or', terms) : { k: 'and', a: literal(t.vars[0], true), b: literal(t.vars[0], false) };
}

/** Conjunctive normal form: one OR clause ruling out each false row, all joined by AND. */
export function cnf(e: Expr): Expr | null {
  const t = truthTable(e);
  if (!t.vars.length) return null;
  const clauses = t.rows.filter((r) => !r.value).map((r) => join('or', t.vars.map((v) => literal(v, !r.env[v]))));
  return clauses.length ? join('and', clauses) : { k: 'or', a: literal(t.vars[0], true), b: literal(t.vars[0], false) };
}

const neg = (e: Expr): Expr => ({ k: 'not', a: e });
/** The three statements built from "if P then Q". Only the contrapositive says the same thing. */
export const converse = (e: Expr & { k: 'implies' }): Expr => ({ k: 'implies', a: e.b, b: e.a });
export const inverse = (e: Expr & { k: 'implies' }): Expr => ({ k: 'implies', a: neg(e.a), b: neg(e.b) });
export const contrapositive = (e: Expr & { k: 'implies' }): Expr => ({ k: 'implies', a: neg(e.b), b: neg(e.a) });

/** Which operators a formula uses, for missions that ask for one "using only not and or". */
export function operators(e: Expr): Set<Expr['k']> {
  const out = new Set<Expr['k']>();
  const walk = (x: Expr) => {
    if (x.k === 'var' || x.k === 'const') return;
    out.add(x.k);
    walk(x.a);
    if (x.k !== 'not') walk(x.b);
  };
  walk(e);
  return out;
}

// ---- The lab's state and its mission checks ------------------------------------------

/** One press of Compare: what was typed on each side, parsed, and what the table said. */
export type Shown = { a: Expr; b: Expr | null; result: Comparison | null };
export type TruthState = { shown: Shown[] };

export type Pressed = { ok: true; shown: Shown } | { ok: false; side: 'a' | 'b'; error: string };
/**
 * What pressing Compare does: parse both boxes, and only if both read cleanly, record what
 * was shown. A second box left empty means "just the table for the first".
 */
export function press(s: TruthState, aText: string, bText: string): Pressed {
  const a = parse(aText);
  if (!a.ok) return { ok: false, side: 'a', error: a.error };
  if (!bText.trim()) {
    const shown: Shown = { a: a.expr, b: null, result: null };
    s.shown.push(shown);
    return { ok: true, shown };
  }
  const b = parse(bText);
  if (!b.ok) return { ok: false, side: 'b', error: b.error };
  const result = compare(a.expr, b.expr);
  // The limit is on the table drawn, and two formulas can each fit while their union does not.
  if (result.vars.length > MAX_VARS) return { ok: false, side: 'b', error: `Together those use ${result.vars.length} variables, which is ${2 ** result.vars.length} rows. This lab stops at ${MAX_VARS}.` };
  const shown: Shown = { a: a.expr, b: b.expr, result };
  s.shown.push(shown);
  return { ok: true, shown };
}

const same = (x: Expr, text: string) => {
  const want = parse(text);
  return want.ok && compare(x, want.expr).equivalent && variables(x).join() === variables(want.expr).join();
};
const onlyUses = (e: Expr, allowed: Expr['k'][]) => [...operators(e)].every((k) => allowed.includes(k));
/** Each side in turn as "the implication" and the other as "the candidate". */
const pairs = (s: Shown): [Expr, Expr][] => (s.b ? [[s.a, s.b], [s.b, s.a]] : []);
// The formula itself, in any spelling, and not merely something equivalent: the
// contrapositive is equivalent too, and typing it must not count as having looked at this.
const isPQ = (e: Expr) => e.k === 'implies' && e.a.k === 'var' && e.a.name === 'p' && e.b.k === 'var' && e.b.name === 'q';

export const sawImpliesTable = (s: TruthState) => s.shown.some((x) => isPQ(x.a) || (!!x.b && isPQ(x.b)));
/** Compared p implies q with its converse, and saw that they differ. */
export const sawConverseDiffers = (s: TruthState) => s.shown.some((x) => !!x.result && !x.result.equivalent
  && pairs(x).some(([imp, other]) => isPQ(imp) && same(other, 'q implies p')));
/** An equivalent of p implies q written with nothing but not and or. */
export const sawAsNotOr = (s: TruthState) => s.shown.some((x) => !!x.result?.equivalent
  && pairs(x).some(([imp, other]) => isPQ(imp) && onlyUses(other, ['not', 'or']) && operators(other).has('or')));
// Exactly `not <name>`. "Starts with not" is not enough: `not not p implies not not q`
// starts with not on both sides, is equivalent to p implies q, and swaps nothing.
const isNot = (e: Expr, name: string) => e.k === 'not' && e.a.k === 'var' && e.a.name === name;
/** The contrapositive itself, not q implies not p in any spelling, shown equivalent. */
export const sawContrapositive = (s: TruthState) => s.shown.some((x) => !!x.result?.equivalent
  && pairs(x).some(([imp, other]) => isPQ(imp) && other.k === 'implies' && isNot(other.a, 'q') && isNot(other.b, 'p')));
/** The negation of p implies q, written with only and and not. */
export const sawNegation = (s: TruthState) => s.shown.some((x) => !!x.result?.equivalent
  && pairs(x).some(([imp, other]) => same(imp, 'not (p implies q)') && operators(imp).has('implies')
    && onlyUses(other, ['not', 'and']) && operators(other).has('and')));

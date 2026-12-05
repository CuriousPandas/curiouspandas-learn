// The lambda calculus for limits/lambda-calculus: three kinds of term (a variable, a function
// of one argument, an application) and one rule, substitution. A term typed by the learner
// is parsed to a tree and rewritten step by step. Nothing is ever run as code.
//
// Two orders of evaluation are offered, and they differ only in which reducible part is
// rewritten next:
//   'normal'       the leftmost one, which is the outermost: arguments are passed unevaluated
//   'applicative'  arguments first: the leftmost reducible part that has none inside it
// When both reach an answer it is the same answer. Only the first is sure to reach one
// whenever there is one, and the lab shows a term where the second runs for ever.
//
// Substitution renames bound variables when it must, so a free variable is never captured.
// tests/limits-a-lambda.test.ts holds this to a second reducer that has no variable names
// at all (de Bruijn indices), to integer arithmetic, and to truth tables written out.

export type Term = { k: 'var'; name: string } | { k: 'lam'; param: string; body: Term } | { k: 'app'; fn: Term; arg: Term };
export type Parsed = { ok: true; term: Term } | { ok: false; error: string };

const v = (name: string): Term => ({ k: 'var', name });
const lam = (param: string, body: Term): Term => ({ k: 'lam', param, body });
const app = (fn: Term, arg: Term): Term => ({ k: 'app', fn, arg });

/** The Church numeral for n: a function that applies f to x, n times. */
export function numeral(n: number): Term {
  let body: Term = v('x');
  for (let i = 0; i < n; i++) body = app(v('f'), body);
  return lam('f', lam('x', body));
}
export const MAX_NUMERAL = 30;

/** The names the lab knows, each standing for a term. OR is left out on purpose: the mission has the learner write it. */
export const NAMES: Record<string, string> = {
  ID: 'λx. x',
  TRUE: 'λt. λf. t',
  FALSE: 'λt. λf. f',
  NOT: 'λb. b FALSE TRUE',
  AND: 'λa. λb. a b FALSE',
  IF: 'λc. λa. λb. c a b',
  SUCC: 'λn. λf. λx. f (n f x)',
  PLUS: 'λm. λn. λf. λx. m f (n f x)',
  MULT: 'λm. λn. λf. m (n f)',
  ISZERO: 'λn. n (λx. FALSE) TRUE',
  PRED: 'λn. λf. λx. n (λg. λh. h (g f)) (λu. x) (λu. u)',
  PAIR: 'λa. λb. λs. s a b',
  FIRST: 'λp. p TRUE',
  SECOND: 'λp. p FALSE',
  OMEGA: '(λx. x x) (λx. x x)',
  Y: 'λf. (λx. f (x x)) (λx. f (x x))',
};

export const MAX_LENGTH = 400;

type Tok = { t: 'lam' | 'dot' | 'open' | 'close' } | { t: 'name'; text: string; at: number };

/**
 * Reads a term. Written as  λx. body  or  \x. body ; application is two terms side by side
 * and groups to the left; a number is its Church numeral; a name in capitals is one of NAMES.
 * `banned` names are refused by name, so a challenge to write OR cannot be met by typing OR.
 */
export function parse(text: string, banned: string[] = []): Parsed {
  if ([...text].length > MAX_LENGTH) return { ok: false, error: `This lab reads terms of up to ${MAX_LENGTH} characters, and this one has ${[...text].length}.` };
  const toks: Tok[] = [];
  const chars = [...text];
  for (let i = 0; i < chars.length;) {
    const c = chars[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === 'λ' || c === '\\') { toks.push({ t: 'lam' }); i++; continue; }
    if (c === '.') { toks.push({ t: 'dot' }); i++; continue; }
    if (c === '(') { toks.push({ t: 'open' }); i++; continue; }
    if (c === ')') { toks.push({ t: 'close' }); i++; continue; }
    if (/[A-Za-z0-9_]/.test(c)) {
      let j = i;
      while (j < chars.length && /[A-Za-z0-9_']/.test(chars[j])) j++;
      toks.push({ t: 'name', text: chars.slice(i, j).join(''), at: i });
      i = j;
      continue;
    }
    return { ok: false, error: `"${c}" (character ${i + 1}) is not part of a term. A term is made of names, λ or \\ for a function, a dot, and brackets.` };
  }
  let p = 0;
  class Refuse extends Error {}
  const fail = (msg: string): never => { throw new Refuse(msg); };
  // A name is read by parsing its own definition. No definition mentions itself, so this ends.
  const expand = (name: string): Term => {
    if (banned.includes(name)) return fail(`${name} is the term you are being asked to write, so the lab will not fill it in for you.`);
    const inner = parse(NAMES[name], banned);
    return inner.ok ? inner.term : fail(inner.error);
  };
  const atom = (): Term => {
    const t = toks[p];
    if (!t) return fail('The term stops where another part was expected.');
    if (t.t === 'open') {
      p++;
      const inside = term();
      if (toks[p]?.t !== 'close') return fail('A ( is never closed with a ).');
      p++;
      return inside;
    }
    if (t.t === 'lam') {
      p++;
      const params: string[] = [];
      while (toks[p]?.t === 'name') {
        const n = toks[p] as { text: string };
        if (!/^[a-z][a-z0-9_']*$/.test(n.text)) return fail(`"${n.text}" cannot be a function's variable. Use a name that starts with a small letter, such as x.`);
        params.push(n.text);
        p++;
      }
      if (!params.length) return fail('A λ has to be followed by the name of its variable, as in λx. x');
      if (toks[p]?.t !== 'dot') return fail(`After λ${params.join(' ')} there has to be a dot, then the body of the function.`);
      p++;
      // The body runs as far to the right as it can.
      const body = term();
      return params.reduceRight((b, name) => lam(name, b), body);
    }
    if (t.t === 'name') {
      p++;
      if (/^[0-9]+$/.test(t.text)) {
        const n = Number(t.text);
        if (n > MAX_NUMERAL) return fail(`${t.text} is a bigger number than this lab writes out. It builds numerals up to ${MAX_NUMERAL}.`);
        return numeral(n);
      }
      if (/^[a-z]/.test(t.text)) return v(t.text);
      if (t.text in NAMES || banned.includes(t.text)) return expand(t.text);
      return fail(`"${t.text}" is not a name this lab knows. Its names are ${Object.keys(NAMES).join(', ')}. A variable starts with a small letter.`);
    }
    return fail(t.t === 'close' ? 'A ) closes nothing.' : 'A dot can only come straight after the variable of a λ.');
  };
  const term = (): Term => {
    let out = atom();
    while (p < toks.length && toks[p].t !== 'close') {
      if (toks[p].t === 'dot') return fail('A dot can only come straight after the variable of a λ.');
      out = app(out, atom());
    }
    return out;
  };
  try {
    if (!toks.length) return { ok: false, error: 'There is no term here. Try (λx. x) y' };
    const out = term();
    if (p < toks.length) return { ok: false, error: 'A ) closes nothing.' };
    return { ok: true, term: out };
  } catch (e) {
    if (e instanceof Refuse) return { ok: false, error: e.message };
    throw e;
  }
}

/** A term as text, with only the brackets it needs. */
export function show(t: Term): string {
  if (t.k === 'var') return t.name;
  if (t.k === 'lam') return `λ${t.param}. ${show(t.body)}`;
  const fn = t.fn.k === 'lam' ? `(${show(t.fn)})` : show(t.fn);
  const arg = t.arg.k === 'var' ? show(t.arg) : `(${show(t.arg)})`;
  return `${fn} ${arg}`;
}

export function size(t: Term): number { return t.k === 'var' ? 1 : t.k === 'lam' ? 1 + size(t.body) : 1 + size(t.fn) + size(t.arg); }

export function free(t: Term, into = new Set<string>(), bound: string[] = []): Set<string> {
  if (t.k === 'var') { if (!bound.includes(t.name)) into.add(t.name); } else if (t.k === 'lam') free(t.body, into, [...bound, t.param]); else { free(t.fn, into, bound); free(t.arg, into, bound); }
  return into;
}

const allNames = (t: Term, into = new Set<string>()): Set<string> => {
  if (t.k === 'var') into.add(t.name); else if (t.k === 'lam') { into.add(t.param); allNames(t.body, into); } else { allNames(t.fn, into); allNames(t.arg, into); }
  return into;
};
const fresh = (base: string, taken: Set<string>): string => { const stem = base.replace(/\d+$/, ''); for (let i = 1; ; i++) if (!taken.has(`${stem}${i}`)) return `${stem}${i}`; };

/**
 * body with every free `name` replaced by `value`. If a function inside `body` uses a
 * variable that is free in `value`, that function's variable is renamed first. Without the
 * renaming, (λx. λy. x) y would become λy. y: the y passed in would be captured by the
 * inner λy, and a function that returns its first argument would return its second.
 */
export function substitute(body: Term, name: string, value: Term): Term {
  if (body.k === 'var') return body.name === name ? value : body;
  if (body.k === 'app') return app(substitute(body.fn, name, value), substitute(body.arg, name, value));
  if (body.param === name) return body;
  const inValue = free(value);
  if (!inValue.has(body.param) || !free(body.body).has(name)) return lam(body.param, substitute(body.body, name, value));
  const renamed = fresh(body.param, new Set([...inValue, ...allNames(body.body), name]));
  return lam(renamed, substitute(substitute(body.body, body.param, v(renamed)), name, value));
}

export type Order = 'normal' | 'applicative';
const isRedex = (t: Term): t is { k: 'app'; fn: { k: 'lam'; param: string; body: Term }; arg: Term } => t.k === 'app' && t.fn.k === 'lam';
const contract = (t: { fn: { param: string; body: Term }; arg: Term }) => substitute(t.fn.body, t.fn.param, t.arg);

/** One rewrite, or null when nothing in the term can be rewritten: it is in normal form. */
export function reduceOnce(t: Term, order: Order): Term | null {
  if (t.k === 'var') return null;
  if (t.k === 'lam') { const body = reduceOnce(t.body, order); return body ? lam(t.param, body) : null; }
  if (order === 'normal') {
    if (isRedex(t)) return contract(t);
    const fn = reduceOnce(t.fn, order);
    if (fn) return app(fn, t.arg);
    const arg = reduceOnce(t.arg, order);
    return arg ? app(t.fn, arg) : null;
  }
  // Arguments first: anything reducible inside comes before the application itself.
  const fn = reduceOnce(t.fn, order);
  if (fn) return app(fn, t.arg);
  const arg = reduceOnce(t.arg, order);
  if (arg) return app(t.fn, arg);
  return isRedex(t) ? contract(t) : null;
}

export const BUDGET = 2000;
export const MAX_SIZE = 20_000;
export type Run = { how: 'normal-form' | 'budget' | 'too-big'; steps: number; trace: Term[]; last: Term };

/** Rewrites until nothing is left to rewrite, or until the budget. `keep` is how many of the first terms are kept for showing. */
export function reduce(t: Term, order: Order, budget = BUDGET, keep = 60): Run {
  const trace = [t];
  let cur = t;
  for (let steps = 0; ; steps++) {
    if (steps >= budget) return { how: 'budget', steps, trace, last: cur };
    const next = reduceOnce(cur, order);
    if (!next) return { how: 'normal-form', steps, trace, last: cur };
    if (size(next) > MAX_SIZE) return { how: 'too-big', steps: steps + 1, trace, last: next };
    cur = next;
    if (trace.length < keep) trace.push(cur);
  }
}

/** True when two terms differ at most in the names of their bound variables. */
export function sameTerm(a: Term, b: Term, ea: string[] = [], eb: string[] = []): boolean {
  if (a.k === 'var' && b.k === 'var') {
    const ia = ea.lastIndexOf(a.name), ib = eb.lastIndexOf(b.name);
    return ia < 0 && ib < 0 ? a.name === b.name : ia === ib && ea.length === eb.length;
  }
  if (a.k === 'lam' && b.k === 'lam') return sameTerm(a.body, b.body, [...ea, a.param], [...eb, b.param]);
  if (a.k === 'app' && b.k === 'app') return sameTerm(a.fn, b.fn, ea, eb) && sameTerm(a.arg, b.arg, ea, eb);
  return false;
}

/** The number a term stands for, if it has exactly the shape of a Church numeral. */
export function asNumber(t: Term): number | null {
  if (t.k !== 'lam' || t.body.k !== 'lam' || t.param === t.body.param) return null;
  const f = t.param, x = t.body.param;
  let n = 0, cur = t.body.body;
  while (cur.k === 'app' && cur.fn.k === 'var' && cur.fn.name === f) { n++; cur = cur.arg; }
  return cur.k === 'var' && cur.name === x ? n : null;
}

const T = (text: string): Term => { const r = parse(text); if (!r.ok) throw new Error(r.error); return r.term; };
export const TRUE = T('TRUE');
export const FALSE = T('FALSE');
export const asBoolean = (t: Term): boolean | null => (sameTerm(t, TRUE) ? true : sameTerm(t, FALSE) ? false : null);

/** What a finished term is, in words, when it is one of the things the lesson has named. */
export function describe(t: Term): string {
  const b = asBoolean(t);
  if (b === true) return 'That is TRUE.';
  // One term, two readings: a function that ignores its first argument and returns its second.
  if (b === false) return 'That is FALSE. It is also the numeral 0: the two are the same term.';
  const n = asNumber(t);
  if (n !== null) return `That is the numeral ${n}: f applied ${n === 1 ? 'once' : `${n} times`}.`;
  return '';
}

// ---- The lab --------------------------------------------------------------------------------------------

export type Shown = { text: string; order: Order; run: Run };
export type OrCase = { a: boolean; b: boolean; got: string; ok: boolean };
export type OrCheck = { ok: boolean; cases: OrCase[]; why: string };

/** What the Lambda Lab holds. The mission reads `runs` and `or`, never the text typed. */
export class LambdaLab {
  runs: Shown[] = [];
  or: OrCheck | null = null;

  run(text: string, order: Order): Shown | { error: string } {
    const r = parse(text);
    if (!r.ok) return { error: r.error };
    const shown: Shown = { text, order, run: reduce(r.term, order) };
    this.runs.push(shown);
    return shown;
  }

  /**
   * Judges a term offered as OR by applying it to all four pairs of TRUE and FALSE. That is
   * every input OR has, so a term that passes is OR on booleans, however it is written.
   */
  checkOr(text: string): OrCheck | { error: string } {
    const r = parse(text, ['OR']);
    if (!r.ok) return { error: r.error };
    const cases: OrCase[] = [];
    for (const a of [true, false]) for (const b of [true, false]) {
      const out = reduce(app(app(r.term, a ? TRUE : FALSE), b ? TRUE : FALSE), 'normal');
      const val = out.how === 'normal-form' ? asBoolean(out.last) : null;
      const got = out.how !== 'normal-form' ? 'no answer within the step limit' : val === null ? `${show(out.last)}, which is neither TRUE nor FALSE` : val ? 'TRUE' : 'FALSE';
      cases.push({ a, b, got, ok: val === (a || b) });
    }
    const bad = cases.find((c) => !c.ok);
    const name = (x: boolean) => (x ? 'TRUE' : 'FALSE');
    this.or = { ok: !bad, cases, why: bad ? `Applied to ${name(bad.a)} and ${name(bad.b)} it gives ${bad.got}. OR should give ${name(bad.a || bad.b)}.` : 'Applied to all four pairs of TRUE and FALSE it gives what OR should. Those four are every input there is, so this is OR.' };
    return this.or;
  }
}

const finished = (s: Shown) => s.run.how === 'normal-form';
export const sawFalse = (lab: LambdaLab) => lab.runs.some((s) => finished(s) && s.run.steps >= 2 && asBoolean(s.run.last) === false);
export const sawFive = (lab: LambdaLab) => lab.runs.some((s) => finished(s) && s.run.steps >= 1 && asNumber(s.run.last) === 5);
export const sawForEver = (lab: LambdaLab) => lab.runs.some((s) => s.run.how === 'budget');
/** The same text run both ways, finishing one way and not the other. */
export const sawOrderMatter = (lab: LambdaLab) => lab.runs.some((a) => a.order === 'applicative' && a.run.how === 'budget' && lab.runs.some((b) => b.order === 'normal' && b.text.trim() === a.text.trim() && finished(b)));
export const wroteOr = (lab: LambdaLab) => !!lab.or?.ok;

// A regular-expression engine for limits/regex-engine, written for this site. A pattern is
// parsed to a tree, the tree is compiled to a machine with free moves (Thompson's
// construction), and the machine is then run in two ways over the same states:
//
//   follow()     keeps the set of states the machine could be in, one pass over the text
//   backtrack()  tries one path at a time and backs up when it fails, as many engines do
//
// Both always answer the same question: does the WHOLE text match the WHOLE pattern? They
// differ only in how much work they do, and both count it the same way, so the lab can show
// the difference. Nothing typed is ever handed to JavaScript's own RegExp: that engine is
// used only in tests/limits-a-regex.test.ts, as an independent check on these two.
//
// fool() is the lesson's second half. Any pattern here becomes a machine with a fixed number
// of states, so two different runs of a's must leave it in the same set of states, and it
// then cannot tell "as many b's as a's" from "one count off". fool() finds those two runs
// and returns the string the pattern gets wrong.

export type Matcher = { kind: 'lit'; ch: string } | { kind: 'any' } | { kind: 'set'; neg: boolean; items: (string | [string, string])[] };
export type Node =
  | { k: 'char'; m: Matcher; at: number; len: number }
  | { k: 'empty' }
  | { k: 'cat'; parts: Node[] }
  | { k: 'alt'; options: Node[] }
  | { k: 'star' | 'plus' | 'opt'; of: Node };

export type ParseResult = { ok: true; node: Node } | { ok: false; error: string; at: number };

const CLASSES: Record<string, (string | [string, string])[]> = {
  d: [['0', '9']],
  w: [['a', 'z'], ['A', 'Z'], ['0', '9'], '_'],
  s: [' ', '\t', '\n', '\r', '\f', '\v'],
};
export const MAX_PATTERN = 200;

export function test(m: Matcher, c: string): boolean {
  if (m.kind === 'lit') return m.ch === c;
  if (m.kind === 'any') return true;
  const hit = m.items.some((it) => (typeof it === 'string' ? it === c : it[0] <= c && c <= it[1]));
  return hit !== m.neg;
}

/**
 * Reads a pattern. What this lab does not have is refused by name with the place it was
 * found, never skipped: a silently ignored `{3}` or `\1` would match something else.
 */
export function parse(pattern: string): ParseResult {
  const p = [...pattern];
  let i = 0;
  // Written without a parameter property: the tests run this file through Node's type stripping.
  class Refuse extends Error { at: number; constructor(msg: string, at: number) { super(msg); this.at = at; } }
  const fail = (msg: string, at = i): never => { throw new Refuse(msg, at); };
  if (p.length > MAX_PATTERN) return { ok: false, error: `This lab reads patterns of up to ${MAX_PATTERN} characters, and this one has ${p.length}.`, at: MAX_PATTERN };

  const escape = (): Matcher => {
    const start = i;
    i++;
    const c = p[i];
    if (c === undefined) return fail('A backslash at the very end has nothing to escape.', start);
    i++;
    if (c in CLASSES) return { kind: 'set', neg: false, items: CLASSES[c] };
    if (/[0-9]/.test(c)) return fail(`\\${c} is a backreference: "whatever group ${c} matched, again". That goes beyond regular expressions, as the lesson explains, and this engine does not have it.`, start);
    if (/[a-zA-Z]/.test(c)) return fail(`\\${c} is not an escape this lab knows. It has \\d (a digit), \\w (a letter, digit or underscore) and \\s (a space), and a backslash before any punctuation mark makes it literal.`, start);
    return { kind: 'lit', ch: c };
  };

  const set = (): Matcher => {
    const start = i;
    i++;
    const neg = p[i] === '^';
    if (neg) i++;
    const items: (string | [string, string])[] = [];
    let first = true;
    for (;;) {
      const c = p[i];
      if (c === undefined) return fail('This [ is never closed with a ].', start);
      if (c === ']' && !first) { i++; break; }
      first = false;
      let lo: string;
      if (c === '\\') {
        const m = escape();
        if (m.kind === 'set') { items.push(...m.items); continue; }
        lo = (m as { ch: string }).ch;
      } else { lo = c; i++; }
      if (p[i] === '-' && p[i + 1] !== undefined && p[i + 1] !== ']') {
        i++;
        let hi = p[i];
        if (hi === '\\') { const m = escape(); if (m.kind !== 'lit') return fail('A range cannot end in a class like \\d.', i - 2); hi = m.ch; } else i++;
        if (hi < lo) return fail(`The range ${lo}-${hi} runs backwards.`, i - 3);
        items.push([lo, hi]);
      } else items.push(lo);
    }
    return { kind: 'set', neg, items };
  };

  const atom = (): Node => {
    const c = p[i], at = i;
    if (c === '(') {
      if (p[i + 1] === '?') return fail('Groups that start with (? are extensions this lab does not have. Plain brackets group.', i);
      i++;
      const inner = alternation();
      if (p[i] !== ')') return fail('This ( is never closed with a ).', at);
      i++;
      return inner;
    }
    if (c === '[') { const m = set(); return { k: 'char', m, at, len: i - at }; }
    if (c === '.') { i++; return { k: 'char', m: { kind: 'any' }, at, len: 1 }; }
    if (c === '\\') { const m = escape(); return { k: 'char', m, at, len: i - at }; }
    if (c === '*' || c === '+' || c === '?') return fail(`This ${c} has nothing before it to repeat.`);
    if (c === '{') return fail('Counted repeats like {3} are not in this lab. Write the thing out that many times.');
    if (c === '^' || c === '$') return fail(`${c} anchors a match to one end of the text. This lab always matches the whole text against the whole pattern, so it has no ${c}. To match a real ${c}, write \\${c}.`);
    if (c === ']' || c === '}') return fail(`This ${c} closes nothing. To match a real ${c}, write \\${c}.`);
    i++;
    return { k: 'char', m: { kind: 'lit', ch: c }, at, len: 1 };
  };

  const repeat = (): Node => {
    let node = atom();
    for (;;) {
      const c = p[i];
      if (c !== '*' && c !== '+' && c !== '?') break;
      i++;
      if (p[i] === '?' || p[i] === '+') return fail(`${c}${p[i]} is a lazy or possessive repeat, an extension this lab does not have.`, i - 1);
      if (p[i] === '*') return fail(`${c}* is two repeat marks in a row. If you mean it, put brackets round the first: (a${c})*`, i - 1);
      node = { k: c === '*' ? 'star' : c === '+' ? 'plus' : 'opt', of: node };
    }
    if (p[i] === '{') return fail('Counted repeats like {3} are not in this lab. Write the thing out that many times.');
    return node;
  };

  const sequence = (): Node => {
    const parts: Node[] = [];
    while (i < p.length && p[i] !== '|' && p[i] !== ')') parts.push(repeat());
    return parts.length === 0 ? { k: 'empty' } : parts.length === 1 ? parts[0] : { k: 'cat', parts };
  };

  function alternation(): Node {
    const options = [sequence()];
    while (p[i] === '|') { i++; options.push(sequence()); }
    return options.length === 1 ? options[0] : { k: 'alt', options };
  }

  try {
    const node = alternation();
    if (i < p.length) return { ok: false, error: 'This ) closes nothing. To match a real ), write \\).', at: i };
    return { ok: true, node };
  } catch (e) {
    if (e instanceof Refuse) return { ok: false, error: e.message, at: e.at };
    throw e;
  }
}

// ---- The machine ----------------------------------------------------------------------------------

export type State =
  | { t: 'char'; m: Matcher; out: number; at: number; len: number }
  | { t: 'split'; out: number; out1: number }
  | { t: 'match' };
export type Machine = { states: State[]; start: number; pattern: string };

/**
 * Thompson's construction: each piece of the pattern becomes a few states, joined by moves
 * that read nothing. A character is one state. A choice or a repeat is one `split` state
 * with two ways out. Every state but the last comes from its own character of the pattern,
 * so there are never more states than the pattern's length plus one.
 */
export function compile(node: Node, pattern = ''): Machine {
  const states: State[] = [{ t: 'match' }];
  const build = (n: Node, next: number): number => {
    switch (n.k) {
      case 'empty': return next;
      case 'char': states.push({ t: 'char', m: n.m, out: next, at: n.at, len: n.len }); return states.length - 1;
      case 'cat': return n.parts.reduceRight((after, part) => build(part, after), next);
      case 'alt': return n.options.reduceRight((other, option, idx) => {
        const here = build(option, next);
        if (idx === n.options.length - 1) return here;
        states.push({ t: 'split', out: here, out1: other });
        return states.length - 1;
      }, next);
      case 'opt': { const body = build(n.of, next); states.push({ t: 'split', out: body, out1: next }); return states.length - 1; }
      case 'star': case 'plus': {
        // The loop state is made first so the body can point back at it.
        const loop = states.length;
        states.push({ t: 'split', out: -1, out1: next });
        const body = build(n.of, loop);
        (states[loop] as { out: number }).out = body;
        return n.k === 'star' ? loop : body;
      }
    }
  };
  const start = build(node, 0);
  return { states, start, pattern };
}

export type Compiled = { ok: true; machine: Machine; node: Node } | { ok: false; error: string; at: number };
export function build(pattern: string): Compiled {
  const r = parse(pattern);
  return r.ok ? { ok: true, machine: compile(r.node, pattern), node: r.node } : r;
}

/** One moment of a run: the character states the machine is waiting in, and whether it could stop here and accept. */
export type Moment = { waiting: number[]; accepting: boolean };
export type Followed = { matched: boolean; steps: number; moments: Moment[] };

/** Every state reachable from `from` by free moves, added to `into`. Each visit is one step. */
function spread(m: Machine, from: number, into: Set<number>, count: { steps: number }) {
  const stack = [from];
  while (stack.length) {
    const s = stack.pop()!;
    count.steps++;
    if (into.has(s)) continue;
    into.add(s);
    const st = m.states[s];
    // out is pushed last so it is explored first: the same order backtrack() tries them in.
    if (st.t === 'split') stack.push(st.out1, st.out);
  }
}

const momentOf = (m: Machine, set: Set<number>): Moment => ({ waiting: [...set].filter((s) => m.states[s].t === 'char').sort((a, b) => a - b), accepting: set.has(0) });

/**
 * Runs the machine by keeping every state it could be in. One pass over the text, and the
 * work per character is bounded by the number of states, whatever the pattern.
 */
export function follow(m: Machine, text: string): Followed {
  const count = { steps: 0 };
  let now = new Set<number>();
  spread(m, m.start, now, count);
  const moments = [momentOf(m, now)];
  for (const c of text) {
    const next = new Set<number>();
    for (const s of now) {
      const st = m.states[s];
      if (st.t !== 'char') continue;
      count.steps++;
      if (test(st.m, c)) spread(m, st.out, next, count);
    }
    now = next;
    moments.push(momentOf(m, now));
  }
  return { matched: now.has(0), steps: count.steps, moments };
}

export const BACKTRACK_BUDGET = 5_000_000;
export type Backtracked = { matched: boolean; steps: number; gaveUp: false } | { matched: null; steps: number; gaveUp: true };

/**
 * Runs the same machine one path at a time: at each split take the first way out, and come
 * back for the second only if the first fails. Each state visited is one step, counted the
 * same way as in follow(). Stops at the budget and says so: "gave up" is not "no match".
 */
export function backtrack(m: Machine, text: string, budget = BACKTRACK_BUDGET): Backtracked {
  const t = [...text];
  let steps = 0;
  // States entered at this position since the last character was read. Coming back to one
  // of them without having read anything is a loop of free moves, which can never help.
  const open = new Set<number>();
  class OverBudget extends Error {}
  const go = (s: number, i: number): boolean => {
    if (++steps > budget) throw new OverBudget();
    const st = m.states[s];
    if (st.t === 'match') return i === t.length;
    if (st.t === 'char') {
      if (i >= t.length || !test(st.m, t[i])) return false;
      const saved = [...open];
      open.clear();
      const ok = go(st.out, i + 1);
      for (const x of saved) open.add(x);
      return ok;
    }
    if (open.has(s)) return false;
    open.add(s);
    const ok = go(st.out, i) || go(st.out1, i);
    open.delete(s);
    return ok;
  };
  try {
    return { matched: go(m.start, 0), steps, gaveUp: false };
  } catch (e) {
    if (e instanceof OverBudget) return { matched: null, steps: budget, gaveUp: true };
    throw e;
  }
}

/** The two patterns the lesson uses to show the blow-up, at a size the learner picks. */
export const optionalAs = (n: number) => ({ pattern: 'a?'.repeat(n) + 'a'.repeat(n), text: 'a'.repeat(n) });

// ---- What no pattern can match ---------------------------------------------------------------------

export type Fooled = {
  /** Two different counts of a's after which the machine is in exactly the same set of states. */
  i: number; j: number;
  /** a^i b^i, which is balanced, and a^j b^i, which is not. The machine cannot tell them apart. */
  balanced: string; lopsided: string;
  /** What the pattern does with both of them (it has to be the same). */
  accepts: boolean;
  /** The one of the two it therefore gets wrong. */
  wrong: string;
  states: number;
};

const setKey = (s: Set<number>) => [...s].sort((a, b) => a - b).join(',');

/**
 * Finds a string of a's and b's that the pattern misjudges, where the right answer is
 * "accept exactly ab, aabb, aaabbb and so on". It always finds one, for every pattern.
 * The machine has finitely many states, so the sets of states after a, aa, aaa, ... must
 * repeat. Take two counts i < j that give the same set. Whatever is read next, the machine
 * behaves identically from both, so it gives a^i b^i and a^j b^i the same verdict, and one
 * of those is balanced and the other is not.
 */
export function fool(m: Machine): Fooled {
  const count = { steps: 0 };
  let now = new Set<number>();
  spread(m, m.start, now, count);
  const first = new Map<string, number>([[setKey(now), 0]]);
  for (let n = 1; ; n++) {
    const next = new Set<number>();
    for (const s of now) { const st = m.states[s]; if (st.t === 'char' && test(st.m, 'a')) spread(m, st.out, next, count); }
    now = next;
    const k = setKey(now);
    const before = first.get(k);
    if (before !== undefined) {
      // Zero a's and zero b's is the empty text, which is not one of the balanced strings.
      // The sets repeat with period n - before from there on, so shift both counts by one period.
      const period = n - before;
      const i = before === 0 ? before + period : before, j = i + period;
      const balanced = 'a'.repeat(i) + 'b'.repeat(i), lopsided = 'a'.repeat(j) + 'b'.repeat(i);
      const accepts = follow(m, balanced).matched;
      return { i, j, balanced, lopsided, accepts, wrong: accepts ? lopsided : balanced, states: m.states.length };
    }
    first.set(k, n);
  }
}

/** True for ab, aabb, aaabbb, ...: some a's, then exactly as many b's. */
export const isBalanced = (s: string) => { const n = s.length / 2; return n >= 1 && Number.isInteger(n) && s === 'a'.repeat(n) + 'b'.repeat(n); };

/** Every string of a's and b's up to a length, shortest first. */
export function abStrings(max: number): string[] {
  const out = [''];
  for (let i = 0; i < out.length; i++) if (out[i].length < max) out.push(out[i] + 'a', out[i] + 'b');
  return out;
}

// ---- The lab ----------------------------------------------------------------------------------------

export type Shown = { pattern: string; text: string; usesOperator: boolean; follow: Followed; back: Backtracked };
export type Attempt = { pattern: string; fooled: Fooled; rightOnShort: boolean; acceptsFirstThree: boolean };
export const SHORT = 6;
/** backtrack() is recursive, one level per character at least, so the lab keeps texts short. */
export const MAX_TEXT = 80;

const hasOperator = (n: Node): boolean => n.k === 'alt' || n.k === 'star' || n.k === 'plus' || n.k === 'opt' || (n.k === 'cat' && n.parts.some(hasOperator));

/** What the Regex Lab holds. The mission reads `runs` and `attempts`, never the text typed. */
export class RegexLab {
  runs: Shown[] = [];
  attempts: Attempt[] = [];
  /** Set when a run was stepped or run through to its last character with the fingers on show. */
  watched: Shown[] = [];

  /** Runs both engines. An unreadable pattern runs nothing and is reported. */
  run(pattern: string, text: string): Shown | { error: string; at: number } {
    const c = build(pattern);
    if (!c.ok) return { error: c.error, at: c.at };
    if ([...text].length > MAX_TEXT) return { error: `This lab matches texts of up to ${MAX_TEXT} characters, and this one has ${[...text].length}.`, at: -1 };
    const shown: Shown = { pattern, text, usesOperator: hasOperator(c.node), follow: follow(c.machine, text), back: backtrack(c.machine, text) };
    this.runs.push(shown);
    return shown;
  }

  /** Called by the widget when the learner has walked a run to its end. */
  sawEnd(s: Shown) { this.watched.push(s); }

  /** Tests a pattern against "some a's then as many b's" and finds the string it gets wrong. */
  attempt(pattern: string): Attempt | { error: string; at: number } {
    const c = build(pattern);
    if (!c.ok) return { error: c.error, at: c.at };
    const ok = (s: string) => follow(c.machine, s).matched;
    const a: Attempt = {
      pattern, fooled: fool(c.machine),
      acceptsFirstThree: ['ab', 'aabb', 'aaabbb'].every(ok),
      rightOnShort: abStrings(SHORT).every((s) => ok(s) === isBalanced(s)),
    };
    this.attempts.push(a);
    return a;
  }
}

export const sawMatch = (lab: RegexLab) => lab.watched.some((s) => s.usesOperator && s.follow.matched && s.text.length >= 3);
export const sawBlowUp = (lab: RegexLab) => lab.runs.some((s) => (s.back.gaveUp || s.back.steps > 1_000_000) && s.follow.steps < 100_000);
export const sawFooled = (lab: RegexLab) => lab.attempts.some((a) => a.acceptsFirstThree);
export const sawFooledExact = (lab: RegexLab) => lab.attempts.some((a) => a.rightOnShort);

/** The sentences the lab shows for an attempt. */
export function explainFooled(a: Attempt): string {
  const f = a.fooled;
  const times = (n: number, c: string) => `${n} ${c}${n === 1 ? '' : "'s"}`;
  return `After ${times(f.i, 'a')} and after ${times(f.j, 'a')}, this pattern's machine is in exactly the same set of states. It has ${f.states} states, so it had to repeat itself sooner or later. From there it cannot tell the two apart, so it gives the same verdict to "${f.balanced}" (balanced) and "${f.lopsided}" (not balanced): it ${f.accepts ? 'accepts' : 'rejects'} both. So it is wrong about "${f.wrong}", which it ${f.accepts ? 'accepts and should reject' : 'rejects and should accept'}.`;
}

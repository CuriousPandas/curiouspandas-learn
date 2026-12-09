// Context-free grammars for limits/grammars: read a grammar from text, count and build the
// parse trees of a string, and run the one-symbol-lookahead stack machine that parses it.
//
// Counting is exact. count(A, i, j) is the number of different trees with A at the top whose
// leaves are symbols i to j of the text, worked out from smaller spans and remembered. A
// grammar in which a name can turn back into itself without using up any text would give
// some strings endlessly many trees, so such a grammar is refused by name before anything
// is counted. tests/limits-a-grammar.test.ts holds the counts to two things that share no
// code with this file: a search over every derivation, and the Catalan numbers.

export type Rule = { head: string; body: string[] };
export type Grammar = { start: string; names: string[]; rules: Rule[] };
export type Read = { ok: true; grammar: Grammar } | { ok: false; error: string };

/** A terminal that stands for any one of 0 to 9. Everything else on a right side that is not a name is one literal character. */
export const DIGIT = 'digit';
export const EMPTY = 'ε';
export const MAX_RULES = 40;
export const MAX_TEXT = 24;

const isDigit = (c: string) => c.length === 1 && c >= '0' && c <= '9';
export const fits = (terminal: string, c: string) => (terminal === DIGIT ? isDigit(c) : terminal === c);

/**
 * Reads lines like `E -> E - T | T`. A name is whatever appears on the left of an arrow.
 * Anything else has to be a single character or the word `digit`, so a misspelt name is
 * caught here instead of quietly becoming a symbol that never matches.
 */
export function readGrammar(text: string): Read {
  const lines = text.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
  if (!lines.length) return { ok: false, error: 'There is no grammar here. Write at least one rule, such as S -> a S b | ε' };
  const raw: { head: string; alts: string[][] }[] = [];
  for (const line of lines) {
    const m = /^(\S+)\s*(?:->|→|::=|:=)\s*(.*)$/.exec(line);
    if (!m) return { ok: false, error: `"${line}" is not a rule. A rule is a name, an arrow, and what the name can become: S -> a S b | ε` };
    const head = m[1];
    if (!/^[A-Za-z][A-Za-z0-9_']*$/.test(head) || head === DIGIT || head === 'empty') return { ok: false, error: `"${head}" cannot be the name on the left of a rule. Use a word such as S, E or Term.` };
    const alts = m[2].split('|').map((a) => a.trim().split(/\s+/).filter(Boolean));
    raw.push({ head, alts });
  }
  const names = [...new Set(raw.map((r) => r.head))];
  const rules: Rule[] = [];
  for (const { head, alts } of raw) for (const alt of alts) {
    const body = alt.filter((s) => s !== EMPTY && s !== 'empty');
    if (body.length !== alt.length && body.length) return { ok: false, error: `In a rule for ${head}, ${EMPTY} is mixed with other symbols. ${EMPTY} stands for "nothing at all" and goes on its own.` };
    if (!alt.length) return { ok: false, error: `A rule for ${head} has an empty choice. To say "${head} can be nothing at all", write ${EMPTY} (or the word empty).` };
    for (const s of body) {
      if (names.includes(s) || s === DIGIT) continue;
      if ([...s].length !== 1) return { ok: false, error: `"${s}" in a rule for ${head} is not a name defined by any rule here, and it is too long to be a symbol of the text. Symbols are single characters, or the word digit for any of 0 to 9. Put spaces between symbols.` };
    }
    if (rules.some((r) => r.head === head && r.body.join(' ') === body.join(' '))) return { ok: false, error: `The rule ${showRule({ head, body })} is written twice. Every string it helps to build would count as having two trees.` };
    rules.push({ head, body });
  }
  if (rules.length > MAX_RULES) return { ok: false, error: `This lab reads grammars of up to ${MAX_RULES} choices, and this one has ${rules.length}.` };
  const g: Grammar = { start: raw[0].head, names, rules };
  const loop = selfLoop(g);
  if (loop) return { ok: false, error: `${loop} can turn back into ${loop} without using up any of the text, so some strings would have endlessly many trees. This lab cannot count those.` };
  return { ok: true, grammar: g };
}

export const showRule = (r: Rule) => `${r.head} -> ${r.body.length ? r.body.join(' ') : EMPTY}`;
export const isName = (g: Grammar, s: string) => g.names.includes(s);
export const rulesFor = (g: Grammar, head: string) => g.rules.filter((r) => r.head === head);

/** The names that can become nothing at all. */
export function nullable(g: Grammar): Set<string> {
  const out = new Set<string>();
  for (let changed = true; changed;) {
    changed = false;
    for (const r of g.rules) if (!out.has(r.head) && r.body.every((s) => out.has(s))) { out.add(r.head); changed = true; }
  }
  return out;
}

/** A name that can become itself again with everything around it becoming nothing, or null. */
function selfLoop(g: Grammar): string | null {
  const nul = nullable(g);
  const edges = new Map<string, Set<string>>(g.names.map((n) => [n, new Set<string>()]));
  for (const r of g.rules) r.body.forEach((s, i) => {
    if (isName(g, s) && r.body.every((o, k) => k === i || nul.has(o))) edges.get(r.head)!.add(s);
  });
  for (const from of g.names) {
    const seen = new Set<string>(), stack = [...edges.get(from)!];
    while (stack.length) {
      const n = stack.pop()!;
      if (n === from) return from;
      if (!seen.has(n)) { seen.add(n); stack.push(...edges.get(n)!); }
    }
  }
  return null;
}

// ---- Trees ---------------------------------------------------------------------------------------

export type Tree = { name: string; rule: Rule; kids: (Tree | string)[] };
export type Parsed = { count: bigint; trees: Tree[] };

/** Every parse tree is counted; up to `keep` of them are built. */
export function parseAll(g: Grammar, text: string, keep = 2): Parsed {
  const t = [...text];
  const n = t.length;
  // How many ways each name can become nothing. Finite because readGrammar refused the loops.
  const emptyMemo = new Map<string, bigint>();
  const nul = nullable(g);
  const emptyCount = (a: string): bigint => {
    // Only names that can be nothing are followed, and only through rules made wholly of such
    // names. Without this, S -> S S would send the count of "S as nothing" round for ever.
    if (!nul.has(a)) return 0n;
    const had = emptyMemo.get(a);
    if (had !== undefined) return had;
    let total = 0n;
    for (const r of rulesFor(g, a)) {
      if (!r.body.every((s) => nul.has(s))) continue;
      let ways = 1n;
      for (const s of r.body) { ways *= emptyCount(s); if (ways === 0n) break; }
      total += ways;
    }
    emptyMemo.set(a, total);
    return total;
  };
  const emptyTail = (r: Rule, pos: number): bigint => {
    let ways = 1n;
    for (let k = pos; k < r.body.length && ways !== 0n; k++) ways *= isName(g, r.body[k]) ? emptyCount(r.body[k]) : 0n;
    return ways;
  };

  const memo = new Map<string, bigint>();
  const count = (a: string, i: number, j: number): bigint => {
    if (i === j) return emptyCount(a);
    const key = `${a} ${i} ${j}`;
    const had = memo.get(key);
    if (had !== undefined) return had;
    let total = 0n;
    for (const r of rulesFor(g, a)) total += ways(r, 0, i, j);
    memo.set(key, total);
    return total;
  };
  const waysMemo = new Map<string, bigint>();
  /** The ways symbols pos onward of a rule can produce text i to j. */
  const ways = (r: Rule, pos: number, i: number, j: number): bigint => {
    if (i === j) return emptyTail(r, pos);
    if (pos === r.body.length) return 0n;
    const key = `${g.rules.indexOf(r)} ${pos} ${i} ${j}`;
    const had = waysMemo.get(key);
    if (had !== undefined) return had;
    const s = r.body[pos];
    let total = 0n;
    if (!isName(g, s)) total = fits(s, t[i]) ? ways(r, pos + 1, i + 1, j) : 0n;
    else for (let m = i; m <= j; m++) {
      // Whichever side takes none of the text is worked out first. It needs no span of its
      // own, and when it comes to zero the other side, which may be this same span, is skipped.
      if (m === j) { const right = emptyTail(r, pos + 1); if (right !== 0n) total += count(s, i, j) * right; continue; }
      const left = count(s, i, m);
      if (left !== 0n) total += left * ways(r, pos + 1, m, j);
    }
    waysMemo.set(key, total);
    return total;
  };

  function* emptyTrees(a: string): Generator<Tree> {
    for (const r of rulesFor(g, a)) {
      if (!r.body.every((s) => isName(g, s)) || emptyTail(r, 0) === 0n) continue;
      for (const kids of emptySeq(r, 0)) yield { name: a, rule: r, kids };
    }
  }
  function* emptySeq(r: Rule, pos: number): Generator<Tree[]> {
    if (pos === r.body.length) { yield []; return; }
    for (const first of emptyTrees(r.body[pos])) for (const rest of emptySeq(r, pos + 1)) yield [first, ...rest];
  }
  function* trees(a: string, i: number, j: number): Generator<Tree> {
    if (i === j) { yield* emptyTrees(a); return; }
    for (const r of rulesFor(g, a)) {
      if (ways(r, 0, i, j) === 0n) continue;
      for (const kids of seq(r, 0, i, j)) yield { name: a, rule: r, kids };
    }
  }
  function* seq(r: Rule, pos: number, i: number, j: number): Generator<(Tree | string)[]> {
    if (pos === r.body.length) { if (i === j) yield []; return; }
    if (ways(r, pos, i, j) === 0n) return;
    const s = r.body[pos];
    if (!isName(g, s)) { if (i < j && fits(s, t[i])) for (const rest of seq(r, pos + 1, i + 1, j)) yield [t[i], ...rest]; return; }
    for (let m = i; m <= j; m++) {
      if (count(s, i, m) === 0n) continue;
      if (m === j ? emptyTail(r, pos + 1) === 0n : ways(r, pos + 1, m, j) === 0n) continue;
      for (const first of trees(s, i, m)) for (const rest of seq(r, pos + 1, m, j)) yield [first, ...rest];
    }
  }

  const total = count(g.start, 0, n);
  const built: Tree[] = [];
  if (total > 0n) for (const tree of trees(g.start, 0, n)) { built.push(tree); if (built.length >= keep) break; }
  return { count: total, trees: built };
}

export const leaves = (t: Tree | string): string => (typeof t === 'string' ? t : t.kids.map(leaves).join(''));
/** The tree with brackets round every name's part, e.g. ((8-3)-2). Two trees are the same exactly when this and their rules agree. */
export const bracketed = (t: Tree | string): string => (typeof t === 'string' ? t : t.kids.length === 1 ? bracketed(t.kids[0]) : `(${t.kids.map(bracketed).join('')})`);
export const sameTree = (a: Tree | string, b: Tree | string): boolean => (typeof a === 'string' || typeof b === 'string' ? a === b
  : a.rule === b.rule && a.kids.length === b.kids.length && a.kids.every((k, i) => sameTree(k, b.kids[i])));

/** The tree as an indented outline, one name or symbol per line. */
export function outline(t: Tree | string, indent = ''): string[] {
  if (typeof t === 'string') return [`${indent}${t}`];
  if (!t.kids.length) return [`${indent}${t.name}: ${EMPTY}`];
  if (t.kids.length === 1 && typeof t.kids[0] === 'string') return [`${indent}${t.name}: ${t.kids[0]}`];
  return [`${indent}${t.name}`, ...t.kids.flatMap((k) => outline(k, `${indent}   `))];
}

/**
 * The tree read as arithmetic, when it has that shape: a digit, a bracketed part, one part
 * alone, or two parts with + - * or / between them. Null for any other shape. Fractions are
 * kept exact as a pair of whole numbers, and dividing by zero gives null.
 */
export function valueOf(t: Tree | string): { num: bigint; den: bigint } | null {
  if (typeof t === 'string') return isDigit(t) ? { num: BigInt(t), den: 1n } : null;
  const k = t.kids;
  if (k.length === 1) return valueOf(k[0]);
  if (k.length === 3 && k[0] === '(' && k[2] === ')') return valueOf(k[1]);
  if (k.length === 3 && typeof k[1] === 'string' && '+-*/'.includes(k[1])) {
    const a = valueOf(k[0]), b = valueOf(k[2]);
    if (!a || !b) return null;
    const r = k[1] === '+' ? { num: a.num * b.den + b.num * a.den, den: a.den * b.den }
      : k[1] === '-' ? { num: a.num * b.den - b.num * a.den, den: a.den * b.den }
      : k[1] === '*' ? { num: a.num * b.num, den: a.den * b.den }
      : { num: a.num * b.den, den: a.den * b.num };
    if (r.den === 0n) return null;
    const gcd = (x: bigint, y: bigint): bigint => (y === 0n ? (x < 0n ? -x : x) : gcd(y, x % y));
    const d = gcd(r.num, r.den) * (r.den < 0n ? -1n : 1n);
    return { num: r.num / d, den: r.den / d };
  }
  return null;
}
export const showValue = (v: { num: bigint; den: bigint }) => (v.den === 1n ? String(v.num) : `${v.num}/${v.den}`);

// ---- The stack machine ------------------------------------------------------------------------------

export const END = 'end of text';
export type Table = { ok: true; pick: Map<string, Rule> } | { ok: false; error: string };

/** For each name: the symbols a string made from it can start with. */
export function firstSets(g: Grammar): Map<string, Set<string>> {
  const nul = nullable(g);
  const first = new Map<string, Set<string>>(g.names.map((n) => [n, new Set<string>()]));
  for (let changed = true; changed;) {
    changed = false;
    for (const r of g.rules) for (const s of r.body) {
      const before = first.get(r.head)!.size;
      if (isName(g, s)) for (const x of first.get(s)!) first.get(r.head)!.add(x); else first.get(r.head)!.add(s);
      if (first.get(r.head)!.size !== before) changed = true;
      if (!isName(g, s) || !nul.has(s)) break;
    }
  }
  return first;
}

/** For each name: the symbols that can come straight after a string made from it, with END for "nothing more". */
export function followSets(g: Grammar): Map<string, Set<string>> {
  const nul = nullable(g), first = firstSets(g);
  const follow = new Map<string, Set<string>>(g.names.map((n) => [n, new Set<string>()]));
  follow.get(g.start)!.add(END);
  for (let changed = true; changed;) {
    changed = false;
    for (const r of g.rules) r.body.forEach((s, i) => {
      if (!isName(g, s)) return;
      const into = follow.get(s)!, before = into.size;
      let reachedEnd = true;
      for (const next of r.body.slice(i + 1)) {
        if (isName(g, next)) for (const x of first.get(next)!) into.add(x); else into.add(next);
        if (!isName(g, next) || !nul.has(next)) { reachedEnd = false; break; }
      }
      if (reachedEnd) for (const x of follow.get(r.head)!) into.add(x);
      if (into.size !== before) changed = true;
    });
  }
  return follow;
}

const startsOf = (g: Grammar, body: string[], first: Map<string, Set<string>>, nul: Set<string>) => {
  const out = new Set<string>();
  let canBeEmpty = true;
  for (const s of body) {
    if (isName(g, s)) for (const x of first.get(s)!) out.add(x); else out.add(s);
    if (!isName(g, s) || !nul.has(s)) { canBeEmpty = false; break; }
  }
  return { out, canBeEmpty };
};

/** Two terminals clash when some character fits both: a literal digit and the word digit do. */
const clash = (a: string, b: string) => a === b || (a === DIGIT && isDigit(b)) || (b === DIGIT && isDigit(a));

/**
 * The table a one-symbol-lookahead stack machine needs: for each name and each next symbol,
 * the single rule to use. If two rules fit the same name and symbol, there is no such table,
 * and the reason names the two rules.
 */
export function lookaheadTable(g: Grammar): Table {
  const nul = nullable(g), first = firstSets(g), follow = followSets(g);
  const pick = new Map<string, Rule>();
  const owners: { name: string; on: string; rule: Rule }[] = [];
  for (const r of g.rules) {
    const { out, canBeEmpty } = startsOf(g, r.body, first, nul);
    const on = new Set(out);
    if (canBeEmpty) for (const x of follow.get(r.head)!) on.add(x);
    for (const x of on) {
      const other = owners.find((o) => o.name === r.head && o.rule !== r && clash(o.on, x));
      if (other) {
        const recursive = [other.rule, r].find((q) => q.body[0] === q.head);
        const why = recursive ? ` ${showRule(recursive)} begins with ${recursive.head} itself, which is called left recursion: to use it the machine would have to expand ${recursive.head} again before reading anything, with no end.` : '';
        return { ok: false, error: `When it has to make a ${r.head} and the next symbol is ${x === END ? 'the end of the text' : x}, two rules fit: ${showRule(other.rule)} and ${showRule(r)}. One symbol of lookahead cannot choose between them.${why}` };
      }
      owners.push({ name: r.head, on: x, rule: r });
      pick.set(`${r.head} ${x}`, r);
    }
  }
  return { ok: true, pick };
}

export type Move = { stack: string[]; rest: string; does: string };
export type StackRun = { ok: true; accepted: boolean; moves: Move[]; deepest: number; used: Rule[] } | { ok: false; error: string };

/**
 * Parses with nothing but a stack and one symbol of lookahead. The stack starts as the start
 * name. A name on top is replaced by the right side of the rule the table picks. A symbol
 * on top has to equal the next symbol of the text, and both are then removed.
 */
export function stackParse(g: Grammar, text: string): StackRun {
  const table = lookaheadTable(g);
  if (!table.ok) return table;
  const t = [...text];
  const stack = [g.start];
  const moves: Move[] = [];
  const used: Rule[] = [];
  let i = 0, deepest = 1;
  const note = (does: string) => { moves.push({ stack: [...stack].reverse(), rest: t.slice(i).join(''), does }); deepest = Math.max(deepest, stack.length); };
  note(`Start with ${g.start} on the stack.`);
  const lookup = (name: string, c: string | undefined) => {
    if (c === undefined) return table.pick.get(`${name} ${END}`);
    return table.pick.get(`${name} ${c}`) ?? (isDigit(c) ? table.pick.get(`${name} ${DIGIT}`) : undefined);
  };
  // Every move either reads a symbol or expands a name, and with one rule per name and symbol
  // a name cannot be expanded for ever without reading. The cap is a guard, not a limit met in use.
  for (let guard = 0; stack.length && guard < 5000; guard++) {
    const top = stack.pop()!;
    const c = t[i];
    if (isName(g, top)) {
      const r = lookup(top, c);
      if (!r) { note(`${top} is on top and the next symbol is ${c ?? 'the end of the text'}. No rule for ${top} can start that way: rejected.`); return { ok: true, accepted: false, moves, deepest, used }; }
      used.push(r);
      for (let k = r.body.length - 1; k >= 0; k--) stack.push(r.body[k]);
      note(`${top} is on top, next symbol ${c ?? 'the end of the text'}: use ${showRule(r)}.`);
    } else if (c !== undefined && fits(top, c)) {
      i++;
      note(`${top} is on top and the text has ${c}: they match, remove both.`);
    } else {
      stack.push(top);
      note(`${top} is on top, and the text has ${c ?? 'run out'}: rejected.`);
      return { ok: true, accepted: false, moves, deepest, used };
    }
  }
  if (i < t.length) { note(`The stack is empty and the text still has ${t.slice(i).join('')} left: rejected.`); return { ok: true, accepted: false, moves, deepest, used }; }
  note('The stack is empty and so is the text: accepted.');
  return { ok: true, accepted: true, moves, deepest, used };
}

/** The rules of a tree in the order a leftmost derivation uses them: top first, then left to right. */
export const leftmostRules = (t: Tree | string): Rule[] => (typeof t === 'string' ? [] : [t.rule, ...t.kids.flatMap(leftmostRules)]);

// ---- The lab ----------------------------------------------------------------------------------------

export const PRESETS = [
  { id: 'brackets', title: 'Balanced brackets', text: `S -> ( S ) S | ${EMPTY}`, sample: '(()())' },
  { id: 'minus', title: 'Subtraction, as first written', text: 'E -> E - E | digit', sample: '8-3-2' },
  { id: 'anbn', title: "Some a's, then as many b's", text: `S -> a S b | ${EMPTY}`, sample: 'aaabbb' },
  { id: 'sums', title: 'Sums and products, in layers', text: 'E -> E + T | E - T | T\nT -> T * F | F\nF -> ( E ) | digit', sample: '2+3*4' },
] as const;

/** Every string of the given symbols up to a length, shortest first. */
export function strings(symbols: string[], max: number): string[] {
  const out = [''];
  for (let i = 0; i < out.length; i++) if (out[i].length < max) for (const s of symbols) out.push(out[i] + s);
  return out;
}

/** Every string of digits and minus signs up to this many symbols is tried. 9 symbols is five numbers. */
export const CHECK_LENGTH = 9;
/** Beyond the sweep, one subtraction of each size up to this many numbers is tried, with three near misses of it. */
export const CHECK_NUMBERS = 24;
/** A digit, then any number of "minus digit". The language the subtraction grammar has to keep. */
export const isSubtraction = (s: string) => /^\d(-\d)*$/.test(s);
export type Repair = { ok: boolean; why: string; checked: number };

/**
 * Judges a repaired subtraction grammar. It has to accept exactly the same strings as the
 * original on every string of digits and minus signs up to CHECK_LENGTH symbols, give each
 * exactly one tree, and group from the left, so that 8-3-2 is 3. Then the same three things
 * are asked of one subtraction of every size up to CHECK_NUMBERS numbers.
 *
 * This is a check up to a size, not a proof for every length, and the lab says so: there is
 * no method that decides whether two grammars accept the same strings in general. The sweep
 * once stopped at 7 symbols, and a grammar that listed the subtractions of up to four numbers
 * and nothing longer passed it. The sizes are as large as stays quick on a phone: the sweep
 * doubles with each symbol, and a parse costs roughly the cube of the text's length. At 11
 * symbols and 30 numbers a right answer took 3.7 seconds in a browser slowed fourfold,
 * and at these sizes 2.4.
 */
export function checkRepair(g: Grammar): Repair {
  const all = strings(['5', '-'], CHECK_LENGTH);
  const no = (why: string): Repair => ({ ok: false, checked: all.length, why });
  for (const s of all) {
    const p = parseAll(g, s, 1);
    if (isSubtraction(s) && p.count === 0n) return no(`It no longer accepts ${s}, which the original grammar does.`);
    if (!isSubtraction(s) && p.count > 0n) return no(`It now accepts ${s === '' ? 'the empty text' : s}, which is not a subtraction.`);
    if (p.count > 1n) return no(`${s} still has ${p.count} trees.`);
  }
  /** Exactly one tree, and that tree worth `want`: null when so, otherwise what to tell the learner. */
  const grouped = (s: string, said: string, want: bigint): string | null => {
    const p = parseAll(g, s, 1);
    // The sweep above used one digit, 5, to stand for them all. A grammar that spells out 5 instead of saying digit passes it and fails here.
    if (p.count === 0n) return s.length <= CHECK_LENGTH ? `It does not accept ${said}. Use the word digit where any digit may go.` : `It no longer accepts ${said}, which the original grammar does.`;
    if (p.count > 1n) return `${cap(said)} still has ${p.count} trees.`;
    const v = valueOf(p.trees[0]);
    if (!v) {
      // E -> digit R, R -> - digit R | ε is the textbook answer to left recursion and is refused here. Say that it is not wrong, only unreadable by this check.
      const runs = lookaheadTable(g).ok ? ' The stack machine below will run this grammar, and its shape is the one a parser that looks one symbol ahead needs. This check reads the order of the subtractions off the tree, though, and it can only do that for the shapes just named.' : '';
      return `${cap(said)} has one tree now, but not one this lab can read as arithmetic. Keep each rule to a digit, a single name, or two parts with the minus between them.${runs}`;
    }
    if (v.den !== 1n || v.num !== want) return `${cap(said)} has exactly one tree now, and that tree gives ${showValue(v)}. Subtraction is done from the left, so it should give ${want}. Your grammar groups from the right.`;
    return null;
  };
  for (const [s, want] of [['8-3-2', 3n], ['9-1-1-1', 6n], ['7-2', 5n], ['4', 4n]] as const) {
    const bad = grouped(s, s, want);
    if (bad) return no(bad);
  }
  // 9 and then 1s: taking the 1s away from the left gives 9 less their number, and every other way of
  // grouping adds at least one of them back, so the value alone says whether the whole tree leans left.
  for (let k = 1; k <= CHECK_NUMBERS; k++) {
    const s = `9${'-1'.repeat(k - 1)}`;
    // A text the learner could paste into the lab is shown whole. A longer one would not wrap on a phone.
    const fits = s.length < MAX_TEXT;
    const said = fits ? s : `a subtraction of ${k} numbers (9-1-1 and so on)`;
    const bad = grouped(s, said, BigInt(10 - k));
    if (bad) return no(bad);
    const misses: [string, string][] = [[`${s}1`, fits ? `${s}1` : `${said} with one digit too many on the end`], [`${s}-`, fits ? `${s}-` : `${said} with a minus sign left on the end`]];
    if (k > 1) misses.push(['1'.repeat(s.length), fits ? '1'.repeat(s.length) : `a row of ${s.length} digits with no minus sign`]);
    for (const [miss, name] of misses) if (parseAll(g, miss, 0).count > 0n) return no(`It now accepts ${name}, which is not a subtraction.`);
  }
  return { ok: true, checked: all.length, why: `On all ${all.length.toLocaleString('en-GB')} strings of digits and minus signs up to ${CHECK_LENGTH} symbols it accepts exactly the subtractions, gives each one tree, and 8-3-2 comes to 3. The same holds for one subtraction of each size up to ${CHECK_NUMBERS} numbers, and near misses of each are refused.` };
}
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

const bracketDepth = (s: string) => { let d = 0, max = 0; for (const c of s) { d += c === '(' ? 1 : -1; if (d < 0) return -1; max = Math.max(max, d); } return d === 0 ? max : -1; };

/** What the Grammar Lab holds. The mission reads `seen` and `repair`, never the text typed. */
export class GrammarLab {
  seen = new Set<string>();
  repair: Repair | null = null;

  private read(grammar: string, text: string): { g: Grammar } | { error: string } {
    const r = readGrammar(grammar);
    if (!r.ok) return { error: r.error };
    if ([...text].length > MAX_TEXT) return { error: `This lab parses texts of up to ${MAX_TEXT} symbols, and this one has ${[...text].length}.` };
    if (/\s/.test(text)) return { error: 'The text has a space in it. Type the symbols with nothing between them.' };
    return { g: r.grammar };
  }

  parse(grammar: string, text: string): (Parsed & { values: (string | null)[] }) | { error: string } {
    const r = this.read(grammar, text);
    if ('error' in r) return r;
    const p = parseAll(r.g, text, 2);
    const values = p.trees.map((t) => { const v = valueOf(t); return v ? showValue(v) : null; });
    if (p.count === 1n && bracketDepth(text) >= 2 && text.length >= 6) this.seen.add('one-tree-brackets');
    if (p.count >= 2n && values.length === 2 && values[0] !== null && values[1] !== null && values[0] !== values[1]) this.seen.add('two-values');
    return { ...p, values };
  }

  check(grammar: string): Repair | { error: string } {
    const r = readGrammar(grammar);
    if (!r.ok) return { error: r.error };
    this.repair = checkRepair(r.grammar);
    if (this.repair.ok) this.seen.add('repaired');
    return this.repair;
  }

  /** `error` means nothing could be read. `conflict` means the grammar was read and the machine cannot be built for it. */
  stack(grammar: string, text: string): Extract<StackRun, { ok: true }> | { conflict: string } | { error: string } {
    const r = this.read(grammar, text);
    if ('error' in r) return r;
    const run = stackParse(r.g, text);
    if (!run.ok) { this.seen.add('conflict'); return { conflict: run.error }; }
    if (run.accepted && text.length >= 6 && run.deepest >= 4) this.seen.add('stack-accepted');
    return run;
  }
}

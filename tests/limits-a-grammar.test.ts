// The Grammar Lab's engine, held to things that share no code with it: a search over every
// leftmost derivation (one per parse tree), the Catalan numbers, a counter-based bracket
// checker, and real Python's arithmetic. Then the mission, played right and played wrong.
// Fails rather than skips without Python.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  bracketed, CHECK_LENGTH, CHECK_NUMBERS, checkRepair, DIGIT, END, firstSets, fits, followSets, GrammarLab, isName, isSubtraction, leaves, leftmostRules, lookaheadTable, MAX_TEXT, nullable,
  outline, parseAll, PRESETS, readGrammar, sameTree, showRule, showValue, stackParse, strings, valueOf, type Grammar,
} from '../src/lib/limits/grammar.ts';
import { GRAMMAR_MISSION } from '../src/lib/limits/models-missions.ts';
import { python, runPython } from './helpers/python.ts';

python();

const G = (text: string): Grammar => { const r = readGrammar(text); assert.ok(r.ok, `${text}: ${!r.ok && r.error}`); return (r as { grammar: Grammar }).grammar; };
const preset = (id: string) => PRESETS.find((p) => p.id === id)!;
const count = (g: Grammar, s: string) => parseAll(g, s, 0).count;

/**
 * The number of leftmost derivations of `target`, found by expanding the leftmost name in
 * every possible way. Each parse tree has exactly one leftmost derivation, so this is the
 * number of trees. Only for grammars with no rule that makes nothing: there a form never
 * gets shorter, so any form longer than the target can be dropped.
 */
function derivations(g: Grammar, target: string): bigint {
  assert.ok(g.rules.every((r) => r.body.length > 0), 'the search needs a grammar with no empty rule');
  const t = [...target];
  let total = 0n;
  const go = (form: string[]) => {
    if (form.length > t.length) return;
    const at = form.findIndex((s) => isName(g, s));
    // Everything before the leftmost name is final, so it has to agree with the target already.
    const fixed = at < 0 ? form.length : at;
    for (let k = 0; k < fixed; k++) if (!fits(form[k], t[k])) return;
    if (at < 0) { if (form.length === t.length) total++; return; }
    for (const r of g.rules) if (r.head === form[at]) go([...form.slice(0, at), ...r.body, ...form.slice(at + 1)]);
  };
  // A rule like E -> E - E grows the form by two each time, so the length test above ends the search.
  // A chain of single-name rules would not grow it; none of the grammars searched here has one that loops.
  go([g.start]);
  return total;
}

const catalan = (n: number): bigint => { let c = 1n; for (let i = 0; i < n; i++) c = (c * BigInt(2 * (2 * i + 1))) / BigInt(i + 2); return c; };
const balanced = (s: string) => { let d = 0; for (const c of s) { d += c === '(' ? 1 : c === ')' ? -1 : NaN; if (!(d >= 0)) return false; } return d === 0; };

// ---- Reading a grammar ------------------------------------------------------------------------------

test('a grammar is read as rules; a name is whatever stands on the left of an arrow', () => {
  const g = G('E -> E + T | T\nT -> ( E ) | digit');
  assert.equal(g.start, 'E');
  assert.deepEqual(g.names, ['E', 'T']);
  assert.deepEqual(g.rules.map(showRule), ['E -> E + T', 'E -> T', 'T -> ( E )', 'T -> digit']);
  assert.deepEqual(G('S → a S b | ε').rules.map(showRule), ['S -> a S b', 'S -> ε']);
  assert.deepEqual(G('S ::= a S b | empty').rules.map(showRule), ['S -> a S b', 'S -> ε']);
  assert.deepEqual(G('# brackets\n\nS -> ( S ) S | ε\n').rules.length, 2);
  for (const p of PRESETS) assert.ok(readGrammar(p.text).ok, p.id);
});

test('what cannot be read is refused by name', () => {
  const bad = (t: string) => { const r = readGrammar(t); assert.equal(r.ok, false, t); return (r as { error: string }).error; };
  assert.match(bad(''), /There is no grammar here/);
  assert.match(bad('E = E - E'), /"E = E - E" is not a rule/);
  assert.match(bad('E -> E - Term | digit'), /"Term" in a rule for E is not a name defined by any rule here/);
  assert.match(bad('E -> E-E | digit'), /"E-E" in a rule for E is not a name/);
  assert.match(bad('S -> a S b |'), /has an empty choice[\s\S]*write ε/);
  assert.match(bad('S -> a ε b'), /ε is mixed with other symbols/);
  assert.match(bad('S -> a | a'), /The rule S -> a is written twice/);
  assert.match(bad('digit -> 1'), /"digit" cannot be the name on the left/);
  assert.match(bad('S -> S S | ε'), /S can turn back into S without using up any of the text/);
  assert.match(bad('A -> B\nB -> A | x'), /A can turn back into A/);
  assert.match(bad('S -> S'), /S can turn back into S/);
  // Left recursion that uses up text is fine: it is only the free loop that is refused.
  assert.ok(readGrammar('E -> E - E | digit').ok);
  assert.ok(readGrammar('S -> S S | ( S ) | ( )').ok);
});

// ---- Counting trees: against a search over derivations, and closed forms --------------------------------

test('E -> E - E | digit: a string with n minus signs has Catalan(n) trees', () => {
  const g = G(preset('minus').text);
  // 1, 1, 2, 5, 14, 42, 132, 429, 1430: written out, not computed.
  const want = [1n, 1n, 2n, 5n, 14n, 42n, 132n, 429n, 1430n];
  for (let n = 0; n <= 8; n++) {
    const s = Array.from({ length: n + 1 }, (_, i) => String((i * 7 + 3) % 10)).join('-');
    assert.equal(count(g, s), want[n], s);
    assert.equal(catalan(n), want[n]);
  }
  // Eleven minus signs: 58,786 trees, counted without building one.
  assert.equal(count(g, '1-2-3-4-5-6-7-8-9-0-1-2'), 58786n);
  assert.equal(catalan(11), 58786n);
});

test('counts agree with a search over every leftmost derivation, on every short string', () => {
  const cases: [string, string[], number][] = [
    ['E -> E - E | digit', ['5', '-'], 7],
    ['E -> E - T | T\nT -> digit', ['5', '-'], 7],
    ['E -> E + E | E * E | ( E ) | digit', ['5', '+', '*', '(', ')'], 5],
    ['E -> E + T | E - T | T\nT -> T * F | F\nF -> ( E ) | digit', ['5', '+', '*', '(', ')'], 5],
    ['S -> S S | ( S ) | ( )', ['(', ')'], 8],
    ['S -> a S b | a b', ['a', 'b'], 8],
    ['S -> a S a | b S b | a | b | a a | b b', ['a', 'b'], 8],
    ['S -> A B\nA -> a A | a\nB -> b B | b | a', ['a', 'b'], 7],
    ['S -> i S | i S e S | x', ['i', 'e', 'x'], 6],
  ];
  let checked = 0, many = 0;
  for (const [text, symbols, max] of cases) {
    const g = G(text);
    for (const s of strings(symbols, max)) {
      const want = derivations(g, s);
      assert.equal(count(g, s), want, `${text.replace('\n', '; ')} on "${s}"`);
      checked++;
      if (want > 1n) many++;
    }
  }
  assert.ok(checked > 8000 && many >= 10, `${checked} strings, ${many} of them with more than one tree`);
});

test('grammars with a rule that makes nothing: brackets against a counter, and a^n b^n against the plain rule', () => {
  const br = G(preset('brackets').text);
  for (const s of strings(['(', ')'], 10)) assert.equal(count(br, s), balanced(s) ? 1n : 0n, s);
  const ab = G(preset('anbn').text);
  for (const s of strings(['a', 'b'], 10)) {
    const n = s.length / 2;
    assert.equal(count(ab, s), Number.isInteger(n) && s === 'a'.repeat(n) + 'b'.repeat(n) ? 1n : 0n, s);
  }
  // Two names that can each be nothing, in two ways: the empty text has 2 x 2 trees.
  assert.equal(count(G('S -> A A\nA -> B | C\nB -> ε\nC -> ε'), ''), 4n);
  assert.deepEqual([...nullable(G('S -> A b\nA -> ε | a'))], ['A']);
});

test('the trees that are built are real: right leaves, right count, all different', () => {
  const g = G(preset('minus').text);
  const p = parseAll(g, '8-3-2', 10);
  assert.equal(p.count, 2n);
  assert.equal(p.trees.length, 2);
  assert.deepEqual(p.trees.map(leaves), ['8-3-2', '8-3-2']);
  assert.deepEqual(p.trees.map(bracketed).sort(), ['((8-3)-2)', '(8-(3-2))']);
  const five = parseAll(g, '1-2-3-4', 10);
  assert.equal(five.trees.length, 5);
  for (let a = 0; a < 5; a++) for (let b = a + 1; b < 5; b++) assert.equal(sameTree(five.trees[a], five.trees[b]), false);
  assert.equal(new Set(five.trees.map(bracketed)).size, 5);
  assert.equal(parseAll(g, '8-3-2', 1).trees.length, 1, 'only as many as asked for are built');
  assert.deepEqual(parseAll(g, '8--2', 2), { count: 0n, trees: [] });
  assert.deepEqual(outline(parseAll(G(preset('brackets').text), '()', 1).trees[0]), ['S', '   (', '   S: ε', '   )', '   S: ε']);
});

// ---- Reading a tree as arithmetic: against real Python ----------------------------------------------------

test('the two trees of 8-3-2 give 3 and 7, and every tree\'s value is what Python gives for the same brackets', () => {
  const g = G('E -> E + E | E - E | E * E | E / E | ( E ) | digit');
  const exprs = ['8-3-2', '2+3*4', '8/4/2', '9-4+1', '2*3-4*5', '(2+3)*4', '7-(2-1)', '6/3*2', '1-2-3-4'];
  const lines: string[] = [], got: string[] = [];
  for (const e of exprs) for (const t of parseAll(g, e, 20).trees) {
    const v = valueOf(t);
    assert.ok(v, e);
    lines.push(`print(Fraction(1) * ${bracketed(t).replace(/\d/g, (d) => `Fraction(${d})`)})`);
    got.push(showValue(v));
  }
  assert.equal(lines.length, 22);
  const r = runPython(`from fractions import Fraction\n${lines.join('\n')}\n`);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(got, r.stdout.trim().split('\n'));
  const two = parseAll(G(preset('minus').text), '8-3-2', 2).trees.map((t) => showValue(valueOf(t)!)).sort();
  assert.deepEqual(two, ['3', '7']);
  assert.equal(8 - 3 - 2, 3);
  assert.equal(8 - (3 - 2), 7);
  // Dividing by zero has no value, and a shape that is not arithmetic has none either.
  assert.equal(valueOf(parseAll(g, '1/0', 1).trees[0]), null);
  assert.equal(valueOf(parseAll(G(preset('anbn').text), 'ab', 1).trees[0]), null);
});

// ---- The stack machine ---------------------------------------------------------------------------------------

test('first and follow sets for the layered grammar, written out', () => {
  const g = G('E -> T R\nR -> + T R | ε\nT -> ( E ) | digit');
  const show = (m: Map<string, Set<string>>) => Object.fromEntries([...m].map(([k, v]) => [k, [...v].sort()]));
  assert.deepEqual(show(firstSets(g)), { E: ['(', DIGIT], R: ['+'], T: ['(', DIGIT] });
  assert.deepEqual(show(followSets(g)), { E: [')', END], R: [')', END], T: [')', '+', END] });
  assert.ok(lookaheadTable(g).ok);
});

test('the stack machine accepts exactly the strings that have a tree, and uses the tree\'s rules in leftmost order', () => {
  const cases: [string, string[], number][] = [
    [preset('brackets').text, ['(', ')'], 10],
    [preset('anbn').text, ['a', 'b'], 10],
    ['E -> T R\nR -> + T R | ε\nT -> ( E ) | digit', ['5', '+', '(', ')'], 6],
    ['S -> a S | b', ['a', 'b'], 8],
  ];
  let accepted = 0, rejected = 0;
  for (const [text, symbols, max] of cases) {
    const g = G(text);
    for (const s of strings(symbols, max)) {
      const run = stackParse(g, s);
      assert.ok(run.ok, text);
      const p = parseAll(g, s, 1);
      assert.ok(p.count <= 1n, 'a grammar with a lookahead table gives no string two trees');
      assert.equal(run.accepted, p.count === 1n, `${text.replace(/\n/g, '; ')} on "${s}"`);
      if (run.accepted) { accepted++; assert.deepEqual(run.used.map(showRule), leftmostRules(p.trees[0]).map(showRule)); } else rejected++;
      assert.match(run.moves.at(-1)!.does, run.accepted ? /accepted\.$/ : /rejected\.$/);
    }
  }
  assert.ok(accepted > 60 && rejected > 3000, `${accepted} accepted, ${rejected} rejected`);
});

test('the trace of aaabbb: the stack grows while a\'s arrive and shrinks as b\'s match', () => {
  const run = stackParse(G(preset('anbn').text), 'aaabbb');
  assert.ok(run.ok && run.accepted);
  assert.deepEqual(run.moves.map((m) => `${m.stack.join(' ') || '(empty)'} | ${m.rest || '(none)'}`), [
    'S | aaabbb', 'a S b | aaabbb', 'S b | aabbb', 'a S b b | aabbb', 'S b b | abbb', 'a S b b b | abbb', 'S b b b | bbb', 'b b b | bbb', 'b b | bb', 'b | b', '(empty) | (none)', '(empty) | (none)',
  ]);
  assert.equal(run.deepest, 5);
  assert.match(run.moves[1].does, /S is on top, next symbol a: use S -> a S b\./);
  assert.match(run.moves[7].does, /S is on top, next symbol b: use S -> ε\./);
  const bad = stackParse(G(preset('anbn').text), 'aabbb');
  assert.ok(bad.ok && !bad.accepted);
  assert.match(bad.moves.at(-1)!.does, /The stack is empty and the text still has b left: rejected\./);
  const short = stackParse(G(preset('anbn').text), 'aab');
  assert.ok(short.ok && !short.accepted);
  assert.match(short.moves.at(-1)!.does, /b is on top, and the text has run out: rejected\./);
});

test('grammars that one symbol of lookahead cannot parse are refused with the two rules named', () => {
  const why = (text: string) => { const t = lookaheadTable(G(text)); assert.equal(t.ok, false, text); return (t as { error: string }).error; };
  assert.match(why('E -> E - T | T\nT -> digit'), /When it has to make a E and the next symbol is digit, two rules fit: E -> E - T and E -> T\. One symbol of lookahead cannot choose between them\. E -> E - T begins with E itself, which is called left recursion/);
  assert.match(why(preset('minus').text), /two rules fit: E -> E - E and E -> digit/);
  assert.match(why('S -> a S b | a b'), /next symbol is a, two rules fit: S -> a S b and S -> a b\. One symbol of lookahead cannot choose between them\.$/);
  assert.match(why('S -> A | B\nA -> 5\nB -> digit'), /two rules fit/);
  assert.match(why(preset('sums').text), /left recursion/);
  // The same subtraction language written so that one symbol is enough.
  const g = G('E -> digit R\nR -> - digit R | ε');
  assert.ok(lookaheadTable(g).ok);
  for (const s of strings(['5', '-'], 7)) assert.equal((stackParse(g, s) as { accepted: boolean }).accepted, isSubtraction(s), s);
});

// ---- The repair check ------------------------------------------------------------------------------------------

test('repair: the two usual right answers pass, and the check says how far it looked', () => {
  for (const text of ['E -> E - digit | digit', 'E -> E - T | T\nT -> digit', 'Sum -> Sum - N | N\nN -> digit']) {
    const r = checkRepair(G(text));
    assert.equal(r.ok, true, `${text}: ${r.why}`);
    assert.equal(r.checked, 2 ** (CHECK_LENGTH + 1) - 1);
    assert.match(r.why, /^On all 1,023 strings of digits and minus signs up to 9 symbols it accepts exactly the subtractions, gives each one tree, and 8-3-2 comes to 3\. The same holds for one subtraction of each size up to 24 numbers, and near misses of each are refused\.$/);
  }
});

test('repair: the tempting wrong answers are refused, each with its own reason', () => {
  const why = (text: string) => { const r = checkRepair(G(text)); assert.equal(r.ok, false, text); return r.why; };
  // One tree each, and the wrong one: grouped from the right.
  assert.match(why('E -> digit - E | digit'), /8-3-2 has exactly one tree now, and that tree gives 7\. Subtraction is done from the left, so it should give 3\. Your grammar groups from the right\./);
  assert.match(why('E -> T - E | T\nT -> digit'), /gives 7/);
  // Untouched.
  assert.match(why('E -> E - E | digit'), /5-5-5 still has 2 trees\./);
  // Lost part of the language, or gained strings.
  assert.match(why('E -> digit - digit | digit'), /It no longer accepts 5-5-5, which the original grammar does\./);
  assert.match(why('E -> E - E2 | E2\nE2 -> digit | ε'), /It now accepts the empty text, which is not a subtraction\./);
  assert.match(why('E -> E - digit | digit | - digit'), /It now accepts -5, which is not a subtraction\./);
  // Spelt out one digit, which the sweep's stand-in digit cannot see.
  assert.match(why('E -> E - 5 | 5'), /It does not accept 8-3-2\. Use the word digit/);
  // Right language and one tree each, in a shape that cannot be read as left-grouped arithmetic.
  assert.match(why('E -> digit R\nR -> - digit R | ε'), /not one this lab can read as arithmetic/);
  // Review finding L1-07: that grammar is the standard cure for left recursion, and the refusal used to stop at "not one this lab can read".
  assert.match(why('E -> digit R\nR -> - digit R | ε'), /The stack machine below will run this grammar, and its shape is the one a parser that looks one symbol ahead needs\. This check reads the order of the subtractions off the tree, though/);
  assert.ok(lookaheadTable(G('E -> digit R\nR -> - digit R | ε')).ok);
  // A grammar the stack machine cannot run is not told that it can.
  assert.doesNotMatch(why('E -> E - digit Z | digit\nZ -> ε'), /stack machine/);
});

// Review finding L1-04. The sweep used to stop at 7 symbols, which is four numbers, and each of
// the reviewer's four grammars below came back ok: true and ticked the mission step.
test('repair: wrong answers built to be right on every string up to 7 symbols are refused now', () => {
  const why = (text: string) => { const r = checkRepair(G(text)); assert.equal(r.ok, false, text); return r.why; };
  // A finite language: at most four numbers.
  assert.match(why('E -> digit | A | B | C\nA -> digit - digit\nB -> A - digit\nC -> B - digit'), /It no longer accepts 5-5-5-5-5, which the original grammar does\./);
  // Ambiguous from nine symbols on.
  assert.match(why('E -> E - digit | digit | F - digit\nF -> digit - digit - digit - digit'), /5-5-5-5-5 still has 2 trees\./);
  // Extra strings from nine symbols on: nine digits in a row.
  assert.match(why(`E -> E - digit | digit | X\nX -> ${Array(9).fill('digit').join(' ')}`), /It now accepts 555555555, which is not a subtraction\./);
  // Groups from the left up to four numbers, and from the right from five.
  assert.match(why('E -> A | W\nA -> digit | B\nB -> digit - digit | C\nC -> B2 - digit | D\nB2 -> digit - digit\nD -> C2 - digit\nC2 -> B2 - digit\nW -> digit - digit - digit - digit - V\nV -> digit - V | digit'), /9-1-1-1-1 has one tree now, but not one this lab can read as arithmetic/);
});

/** Ak -> A(k-1) - digit | digit, down to A1 -> digit: every subtraction of up to k numbers, one tree each, grouped from the left, and nothing longer. */
const atMost = (k: number) => Array.from({ length: k }, (_, i) => k - i).map((n) => (n === 1 ? 'A1 -> digit' : `A${n} -> A${n - 1} - digit | digit`)).join('\n');
const numbers = (k: number) => Array(k).fill('digit').join(' - ');

test('repair: the same tricks one size up, out of the sweep\'s reach, are caught by the longer subtractions', () => {
  const why = (text: string) => { const r = checkRepair(G(text)); assert.equal(r.ok, false, text); return r.why; };
  assert.deepEqual([CHECK_LENGTH, CHECK_NUMBERS], [9, 24]);
  // Each of these is right on every string of up to 9 symbols (five numbers), and on the four fixed subtractions, so the sweep cannot see it.
  assert.match(why(atMost(6)), /It no longer accepts 9-1-1-1-1-1-1, which the original grammar does\./);
  // 20 numbers is as far as this shape goes inside the lab's limit of 40 choices, and 24 are tried.
  assert.match(why(atMost(20)), /It no longer accepts a subtraction of 21 numbers \(9-1-1 and so on\), which the original grammar does\./);
  assert.equal(readGrammar(atMost(21)).ok, false);
  // Ambiguous from seven numbers on.
  assert.match(why(`E -> E - digit | digit | F - digit\nF -> ${numbers(6)}`), /9-1-1-1-1-1-1 still has 2 trees\./);
  // Grouped from the right from seven numbers on, in a shape the lab can read: 9-(1-(1-...)) comes to 9.
  const lean = `E -> A6 | R\n${atMost(6)}\nR -> digit - R6\nR6 -> digit - R5\nR5 -> digit - R4\nR4 -> digit - R3\nR3 -> digit - R2\nR2 -> digit - R1\nR1 -> digit - R1 | digit`;
  assert.match(why(lean), /9-1-1-1-1-1-1 has exactly one tree now, and that tree gives 9\. Subtraction is done from the left, so it should give 3\. Your grammar groups from the right\./);
  // Extra strings out of the sweep's reach: a doubled digit, a minus left hanging, digits with no minus.
  assert.match(why(`E -> E - digit | digit | F digit\nF -> ${numbers(7)}`), /It now accepts 9-1-1-1-1-1-11, which is not a subtraction\./);
  assert.match(why(`E -> E - digit | digit | F -\nF -> ${numbers(7)}`), /It now accepts 9-1-1-1-1-1-1-, which is not a subtraction\./);
  assert.match(why(`E -> E - digit | digit | ${Array(13).fill('digit').join(' ')}`), /It now accepts 1111111111111, which is not a subtraction\./);
  assert.match(why(`E -> E - digit | digit | ${Array(47).fill('digit').join(' ')}`), /It now accepts a row of 47 digits with no minus sign, which is not a subtraction\./);
});

test('repair: it is still a check up to a size, and a grammar that is wrong only beyond it passes', () => {
  // 61 digits in a row is longer than anything the check tries. This is why the lab says "not a proof".
  const g = G(`E -> E - digit | digit | ${Array(61).fill('digit').join(' ')}`);
  assert.equal(checkRepair(g).ok, true);
  assert.equal(parseAll(g, '1'.repeat(61), 1).count, 1n);
});

// ---- The lab and its mission -------------------------------------------------------------------------------------

const done = (s: { lab: GrammarLab }) => { let n = 0; for (const st of GRAMMAR_MISSION.steps) { if (!st.done(s)) break; n++; } return n; };

test('mission: played as the hints say, every step ticks in order', () => {
  const s = GRAMMAR_MISSION.setup();
  const a = s.lab.parse(preset('brackets').text, '(()())');
  assert.ok(!('error' in a) && a.count === 1n);
  assert.equal(done(s), 1);
  const b = s.lab.parse(preset('minus').text, '8-3-2');
  assert.ok(!('error' in b));
  assert.deepEqual([b.count, [...b.values].sort()], [2n, ['3', '7']]);
  assert.equal(done(s), 2);
  assert.equal((s.lab.check('E -> E - digit | digit') as { ok: boolean }).ok, true);
  assert.equal(done(s), 3);
  const run = s.lab.stack(preset('anbn').text, 'aaabbb');
  assert.ok('accepted' in run && run.accepted);
  assert.equal(done(s), 4);
  const refused = s.lab.stack('E -> E - digit | digit', '8-3-2');
  assert.ok('conflict' in refused && /left recursion/.test(refused.conflict));
  assert.equal(done(s), 5);
  assert.equal(GRAMMAR_MISSION.steps.length, 5);
});

test('mission: the routes that should not count do not', () => {
  const s = GRAMMAR_MISSION.setup();
  // Too short, not nested, or not brackets.
  for (const t of ['()', '()()()', 'aabb']) s.lab.parse(t === 'aabb' ? preset('anbn').text : preset('brackets').text, t);
  assert.equal(done(s), 0);
  s.lab.parse(preset('brackets').text, '((()))');
  assert.equal(done(s), 1);
  // Two trees with the same value are not the lesson: 1+2+3 is 6 either way.
  s.lab.parse('E -> E + E | digit', '1+2+3');
  assert.equal(done(s), 1);
  // One tree is not two.
  s.lab.parse('E -> E - digit | digit', '8-3-2');
  assert.equal(done(s), 1);
  s.lab.parse(preset('minus').text, '9-4-1');
  assert.equal(done(s), 2);
  // The right-grouping repair is refused, and the step shows why.
  s.lab.check('E -> digit - E | digit');
  assert.equal(done(s), 2);
  assert.match(GRAMMAR_MISSION.steps[2].why!(s), /groups from the right/);
  s.lab.check('E -> E - T | T\nT -> digit');
  assert.equal(done(s), 3);
  // A rejected text, or a text too short to show the stack at work, is not the stack step.
  s.lab.stack(preset('anbn').text, 'aabbb');
  s.lab.stack(preset('anbn').text, 'ab');
  assert.equal(done(s), 3);
  // An unreadable grammar, or a text with a space or too long, records nothing.
  assert.ok('error' in s.lab.stack('E => 1', '1'));
  assert.match((s.lab.parse(preset('minus').text, '8 - 3') as { error: string }).error, /has a space in it/);
  assert.match((s.lab.parse(preset('minus').text, '1-'.repeat(13)) as { error: string }).error, new RegExp(`up to ${MAX_TEXT} symbols, and this one has 26`));
  assert.equal(done(s), 3);
});

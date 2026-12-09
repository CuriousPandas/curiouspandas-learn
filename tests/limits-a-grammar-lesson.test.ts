// What limits/grammars states, computed again from the engine. The rules every lesson
// follows (writing rules, links, sources, quiz ids, code samples against real Python) are in
// tests/limits-a-lessons.test.ts.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PyProgram } from '../src/lib/py/vm.ts';
import { CHECK_LENGTH, CHECK_NUMBERS, checkRepair, lookaheadTable, MAX_TEXT, parseAll, PRESETS, readGrammar, showValue, stackParse, strings, valueOf, type Grammar } from '../src/lib/limits/grammar.ts';

const src = readFileSync('src/content/lessons/limits/grammars.mdx', 'utf8');
const G = (text: string): Grammar => { const r = readGrammar(text); assert.ok(r.ok, text); return (r as { grammar: Grammar }).grammar; };
const values = (grammar: string, text: string) => parseAll(G(grammar), text, 10).trees.map((t) => showValue(valueOf(t)!)).sort();
const labs = [...src.matchAll(/code=\{`([\s\S]*?)`\}/g)].map((m) => m[1]);
const run = (code: string) => { const p = new PyProgram(code); p.run(); assert.equal(p.status, 'done', p.error?.message); return p.stdout; };

test('the opening: 8 - 3 - 2 is three one way and seven the other, and the first grammar gives both', () => {
  assert.equal(8 - 3 - 2, 3);
  assert.equal(8 - (3 - 2), 7);
  assert.match(src, /Start from the right, and it's 8 take away 1, which is 7/);
  assert.deepEqual(values('E -> E - E | digit', '8-3-2'), ['3', '7']);
  assert.match(src, /The left tree subtracts 3 from 8 first, and gives 3\. The right tree subtracts 2 from 3 first, and gives 7/);
});

test('every grammar printed in the prose is one the lab reads', () => {
  for (const g of ['S -> a S b | ε', 'E -> E - E | digit', 'E -> E - digit | digit']) {
    assert.ok(src.includes(`\`\`\`text\n${g}\n\`\`\``), g);
    assert.ok(readGrammar(g).ok, g);
  }
  // The presets the prose and the mission name.
  assert.deepEqual(PRESETS.map((p) => p.title), ['Balanced brackets', 'Subtraction, as first written', "Some a's, then as many b's", 'Sums and products, in layers']);
  for (const p of PRESETS) assert.ok(parseAll(G(p.text), p.sample, 1).count >= 1n, `${p.id}: its own sample parses`);
});

test('the derivation sample prints the forms the prose describes', () => {
  assert.equal(run(labs[0]), 'aSb\naaSbb\naaaSbbb\naaabbb\n');
  assert.match(src, /Three uses of the first choice, then one of the second, gives `aaabbb`/);
  assert.equal(parseAll(G('S -> a S b | ε'), 'aaabbb', 1).count, 1n);
});

test('the repaired grammar: one tree for 8-3-2, grouped from the left, and it passes the lab\'s check', () => {
  assert.deepEqual(values('E -> E - digit | digit', '8-3-2'), ['3']);
  assert.equal(checkRepair(G('E -> E - digit | digit')).ok, true);
  // "Its repair check tries every string of digits and minus signs up to 9 symbols, 1,023 of them, then one subtraction of each size up to 24 numbers"
  assert.match(src, /up to 9 symbols, 1,023 of them, then one subtraction of each size up to 24 numbers with a few near misses of each/);
  assert.deepEqual([CHECK_LENGTH, CHECK_NUMBERS], [9, 24]);
  assert.equal(strings(['5', '-'], CHECK_LENGTH).length, 1023);
  // "A grammar that goes wrong only on longer strings would pass it."
  assert.match(src, /A grammar that goes wrong only on longer strings would pass it/);
  assert.equal(checkRepair(G(`E -> E - digit | digit | ${Array(61).fill('digit').join(' ')}`)).ok, true);
  assert.match(src, /texts of up to 24 symbols/);
  assert.equal(MAX_TEXT, 24);
});

test('the layered grammar multiplies first, as the prose says of 2 + 3 * 4', () => {
  const sums = PRESETS.find((p) => p.id === 'sums')!.text;
  assert.deepEqual(values(sums, '2+3*4'), ['14']);
  assert.deepEqual(values(sums, '8-3-2'), ['3']);
  assert.deepEqual(values(sums, '(2+3)*4'), ['20']);
  // Quiz 1: without layers the same text has a tree for each answer.
  assert.deepEqual(values('E -> E + E | E * E | digit', '2+3*4'), ['14', '20']);
});

test('quiz 2: the left-repeating and right-repeating grammars accept the same strings and disagree on 9-4-1', () => {
  const left = G('E -> E - digit | digit'), right = G('E -> digit - E | digit');
  for (const s of strings(['5', '-'], 7)) {
    assert.equal(parseAll(left, s, 0).count, parseAll(right, s, 0).count, s);
    assert.ok(parseAll(left, s, 0).count <= 1n);
  }
  assert.deepEqual(values('E -> E - digit | digit', '9-4-1'), ['4']);
  assert.deepEqual(values('E -> digit - E | digit', '9-4-1'), ['6']);
  assert.equal(9 - 4 - 1, 4);
  assert.equal(9 - (4 - 1), 6);
});

test('the stack machine: easy for a^n b^n, and refused for the repaired grammar for the reason the prose gives', () => {
  const ab = stackParse(G('S -> a S b | ε'), 'aaabbb');
  assert.ok(ab.ok && ab.accepted);
  // "On aaabbb you can watch it push a b for each a it reads": after the third a, three b's wait under the S.
  assert.ok(ab.moves.some((m) => m.stack.join(' ') === 'S b b b' && m.rest === 'bbb'));
  const t = lookaheadTable(G('E -> E - digit | digit'));
  assert.ok(!t.ok && /two rules fit/.test(t.error) && /left recursion/.test(t.error));
});

test('the bracket sample prints the stack after each symbol, then the verdicts', () => {
  assert.equal(run(labs[1]), '{ {\n[ {[\n( {[(\n) {[\n] {\n} \nTrue\n( (\n[ ([\nFalse\n');
});

test('the Catalan numbers the Go deeper section lists are the tree counts', () => {
  assert.match(src, /the Catalan numbers 1, 1, 2, 5, 14, 42, and so on/);
  const g = G('E -> E - E | digit');
  assert.deepEqual([0, 1, 2, 3, 4, 5].map((n) => parseAll(g, Array(n + 1).fill('1').join('-'), 0).count), [1n, 1n, 2n, 5n, 14n, 42n]);
});

// What limits/regex-engine states, computed again from the engine. The rules every lesson
// follows (writing rules, links, sources, quiz ids) are in tests/limits-a-lessons.test.ts.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { abStrings, backtrack, BACKTRACK_BUDGET, build, follow, fool, isBalanced, optionalAs, SHORT } from '../src/lib/limits/regex.ts';
import { REGEX_STARTER } from '../src/lib/limits/models-code-missions.ts';
import { measureGrowth } from '../src/lib/py/lab.ts';

const src = readFileSync('src/content/lessons/limits/regex-engine.mdx', 'utf8');
const machine = (pattern: string) => { const c = build(pattern); assert.ok(c.ok, pattern); return (c as Extract<typeof c, { ok: true }>).machine; };
const tableAfter = (heading: string): string[][] => {
  const at = src.indexOf(heading);
  assert.ok(at >= 0, `no table headed ${heading}`);
  const lines = src.slice(at).split('\n');
  const end = lines.findIndex((l) => !l.startsWith('|'));
  return lines.slice(0, end < 0 ? lines.length : end).map((l) => l.split('|').slice(1, -1).map((c) => c.trim()));
};

test('the table of steps is what the two engines count, and the last row is the closed form the tests hold them to', () => {
  const rows = tableAfter('| n | Backtracking | Following every path at once |').slice(2);
  assert.deepEqual(rows.map((r) => r[0]), ['5', '10', '15', '18', '20']);
  for (const [n, back, fol] of rows) {
    const { pattern, text } = optionalAs(Number(n));
    const m = machine(pattern);
    assert.equal(follow(m, text).steps.toLocaleString('en-GB'), fol, `following at n = ${n}`);
    assert.equal(((Number(n) + 6) * 2 ** (Number(n) - 1) - 2).toLocaleString('en-GB'), back, `the closed form at n = ${n}`);
    const b = backtrack(m, text);
    if (Number(n) <= 18) assert.equal(b.steps.toLocaleString('en-GB'), back, `backtracking at n = ${n}`);
    else assert.equal(b.gaveUp, true, 'n = 20 is past the budget, as the prose says');
  }
  assert.match(src, /stops at 5,000,000 steps, so at n = 20 it gives up/);
  assert.equal(BACKTRACK_BUDGET, 5_000_000);
});

test('the figures quoted from Cloudflare are consistent with each other, and the seven characters behave as described', () => {
  assert.match(src, /23 steps to match `x=x`, 33 for `x=xx`, 45 for `x=xxx`, and 555 with twenty x's/);
  // Not a claim the lesson makes, only a check that the four quoted figures hang together:
  // all four lie on one quadratic, n² + 7n + 15 for n x's after the equals sign.
  for (const [n, steps] of [[1, 23], [2, 33], [3, 45], [20, 555]]) assert.equal(n * n + 7 * n + 15, steps);
  assert.match(src, /13:42/);
  assert.match(src, /27 minutes/);
  assert.match(src, /```text\n\.\*\.\*=\.\*\n```/);
  assert.equal('.*.*=.*'.length, 7);
  assert.match(src, /boils the dangerous part down to seven characters/);
  const m = machine('.*.*=.*');
  assert.equal(follow(m, 'x=x').matched, true);
  assert.equal(follow(m, 'xxxx').matched, false);
});

test('the shorthand the prose gives means what it says', () => {
  const same = (a: string, b: string) => { for (const t of abStrings(7)) assert.equal(follow(machine(a), t).matched, follow(machine(b), t).matched, `${a} vs ${b} on "${t}"`); };
  same('a+', 'aa*');
  same('a?', '(a|)');
  same('a|b', '[ab]');
  assert.equal(follow(machine('(ab)*'), 'abab').matched, true);
  assert.equal(follow(machine('ab*'), 'abab').matched, false);
  assert.equal(follow(machine('ab*'), 'abbb').matched, true);
  assert.equal(follow(machine('cat|dog'), 'dog').matched, true);
  assert.equal(follow(machine('a*'), '').matched, true);
});

test('the code lab\'s growth is what the prose says: each doubling multiplies the work by four to five', () => {
  const solved = REGEX_STARTER.replace(/    # The pattern is c\*[\s\S]*?    return match\(rest, text\)\n/,
    '    if match(rest, text):\n        return True\n    if text != "" and (c == "." or c == text[0]):\n        return match_star(c, rest, text[1:])\n    return False\n');
  assert.notEqual(solved, REGEX_STARTER);
  const sizes = /sizes="([\d,]+)"/.exec(src)![1].split(',').map(Number);
  assert.deepEqual(sizes, [10, 20, 40, 80]);
  const points = measureGrowth(solved, 'slow', sizes, (n) => [n]);
  for (let i = 1; i < points.length; i++) {
    const ratio = points[i].ops! / points[i - 1].ops!;
    assert.ok(ratio > 3.5 && ratio < 5.5, `${sizes[i - 1]} to ${sizes[i]}: x${ratio.toFixed(2)}`);
  }
  assert.match(src, /multiplied the work by between about four and five/);
  assert.match(src, /<CodeLab mission="limits-regex-star" grow="slow" growArg="n"/);
});

test('what the prose says about the balanced strings', () => {
  const f = fool(machine('ab|aabb|aaabbb'));
  assert.match(src, /`ab\|aabb\|aaabbb` is right about every string up to six characters and wrong about `aaaabbbb`/);
  assert.equal(SHORT, 6);
  assert.ok(abStrings(SHORT).every((t) => follow(machine('ab|aabb|aaabbb'), t).matched === isBalanced(t)));
  assert.equal(f.wrong, 'aaaabbbb');
  // Quiz 3's pattern never says yes wrongly, and misses five a's and five b's.
  const q3 = machine('ab|aabb|aaabbb|aaaabbbb');
  assert.ok(abStrings(10).every((t) => !follow(q3, t).matched || isBalanced(t)));
  assert.equal(fool(q3).wrong, 'aaaaabbbbb');
  assert.match(src, /misses every balanced string with five or more a's/);
  // Cox's backreference example is refused by name here, as the callout says.
  const refused = build('(cat|dog)\\1');
  assert.ok(!refused.ok && /backreference/.test(refused.error));
  // "A pattern with n characters gives a machine with at most n + 1 states in this lab."
  assert.match(src, /at most n \+ 1 states/);
  for (const p of ['(a|b)*c', 'a?a?aa', '[a-z]+@[a-z]+', '.*.*=.*', '', 'a']) assert.ok(machine(p).states.length <= p.length + 1, p);
});

// Review finding L1-02: the trap callout named (a*)* as the dangerous repeat inside a repeat,
// and the lab's own backtracker, which will not go round a loop that read nothing, was linear on it.
test('the dangerous pattern the callout names really does blow up in the lab, and the one it used to name does not', () => {
  assert.match(src, /a repeat inside a repeat, such as `\(a\+\)\+`\. In the lab, `\(a\+\)\+b` against ten a's costs the backtracking engine 5,116 steps and the other one 70, and at twenty a's the backtracking engine gives up\./);
  const m = machine('(a+)+b');
  assert.deepEqual([backtrack(m, 'a'.repeat(10)).steps, follow(m, 'a'.repeat(10)).steps], [5116, 70]);
  assert.equal(backtrack(m, 'a'.repeat(20)).gaveUp, true);
  assert.equal(follow(m, 'a'.repeat(20)).matched, false);
  // "(a*)*b is quick here": the lab's backtracker grows by 5 steps a character on it.
  assert.match(src, /refuses to go round a loop that has read nothing, which real backtracking engines such as Python's `re` don't all do: `\(a\*\)\*b` is quick here and slow there/);
  assert.doesNotMatch(src, /such as `\(a\*\)\*`/);
  const old = machine('(a*)*b');
  assert.deepEqual([10, 20, 25].map((n) => backtrack(old, 'a'.repeat(n)).steps), [55, 105, 130]);
});

// Review finding L1-08: "one for each state they visit" was not what follow() counts.
test('what a step is: an entry to a state, and for the path-following engine a character tested as well', () => {
  assert.match(src, /one each time the engine enters a state of the machine\. The engine that follows every path also counts one each time it tests a character/);
  assert.match(src, /one per state entered and, for the engine that follows every path, one more per character tested/);
  // a?a on a: backtracking enters 5 states. Following enters 5 and tests 2 waiting states against the a.
  const m = machine('a?a');
  assert.deepEqual([backtrack(m, 'a').steps, follow(m, 'a').steps], [5, 7]);
});

// Review finding L1-09: the four Cloudflare figures are for text that matches, and the mission ran text that does not.
test('the Cloudflare figure for text with no equals sign is quoted beside the four for text that matches', () => {
  assert.match(src, /Those four are for text that matches\. For the case your engine was given, twenty x's and no `=` at all, the account's figure is 4,067 steps "to find the pattern doesn't match"\./);
});

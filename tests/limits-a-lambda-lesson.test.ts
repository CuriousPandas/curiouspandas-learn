// What limits/lambda-calculus states, computed again from the engine. The rules every
// lesson follows (writing rules, links, sources, quiz ids, code samples against real Python)
// are in tests/limits-a-lessons.test.ts.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PyProgram } from '../src/lib/py/vm.ts';
import { asBoolean, asNumber, BUDGET, MAX_SIZE, NAMES, numeral, parse, reduce, sameTerm, show, type Term } from '../src/lib/limits/lambda.ts';

const src = readFileSync('src/content/lessons/limits/lambda-calculus.mdx', 'utf8');
const P = (text: string): Term => { const r = parse(text); assert.ok(r.ok, `${text}: ${!r.ok && r.error}`); return (r as { term: Term }).term; };
const once = (text: string) => { const r = reduce(P(text), 'normal', 1); return show(r.last); };
const labs = [...src.matchAll(/code=\{`([\s\S]*?)`\}/g)].map((m) => m[1]);
const run = (code: string) => { const p = new PyProgram(code); p.run(); assert.equal(p.status, 'done', p.error?.message); return p.stdout; };
const fenced = [...src.matchAll(/```text\n([\s\S]*?)```/g)].map((m) => m[1]);

test('the three worked rewrites are what one step of the rule gives', () => {
  const rows = fenced[0].trim().split('\n').map((l) => l.split(/\s+becomes\s+/));
  assert.equal(rows.length, 3);
  for (const [from, to] of rows) assert.equal(once(from.trim()), to.trim(), from);
});

test('every definition printed in the lesson is the lab\'s own', () => {
  const defs = fenced.flatMap((block) => block.split('\n')).map((l) => /^([A-Z0-9]+)\s+=\s+(.*?)(?:\s{3,}.*)?$/.exec(l.trim())).filter((m): m is RegExpExecArray => !!m);
  const seen: string[] = [];
  for (const [, name, body] of defs) {
    seen.push(name);
    const want = /^\d+$/.test(name) ? numeral(Number(name)) : P(name);
    assert.ok(sameTerm(P(body), want), `${name} = ${body}`);
    if (!/^\d+$/.test(name)) assert.equal(body, NAMES[name], `${name} is written exactly as the lab lists it`);
  }
  assert.deepEqual(seen, ['TRUE', 'FALSE', 'NOT', 'AND', '0', '1', '2', '3', 'SUCC', 'PLUS', 'OMEGA', 'Y']);
  // The Go deeper definitions, printed inline.
  for (const name of ['PAIR', 'FIRST', 'SECOND']) assert.ok(src.includes(`\`${name} = ${NAMES[name]}\``), name);
});

test('the glosses beside the definitions are true of them', () => {
  // "TRUE takes two things, keeps the first", and c p q chooses.
  assert.equal(show(reduce(P('TRUE p q'), 'normal').last), 'p');
  assert.equal(show(reduce(P('FALSE p q'), 'normal').last), 'q');
  for (const b of [true, false]) {
    const B = b ? 'TRUE' : 'FALSE';
    assert.equal(asBoolean(reduce(P(`NOT ${B}`), 'normal').last), !b);
    assert.ok(sameTerm(reduce(P(`NOT ${B}`), 'normal').last, reduce(P(`${B} FALSE TRUE`), 'normal').last), 'if b then FALSE else TRUE');
    for (const c of [true, false]) {
      const C = c ? 'TRUE' : 'FALSE';
      assert.ok(sameTerm(reduce(P(`AND ${B} ${C}`), 'normal').last, reduce(P(`${B} ${C} FALSE`), 'normal').last), 'if a then b else FALSE');
    }
  }
  // "They're the same term": FALSE and the numeral 0.
  assert.ok(sameTerm(P('FALSE'), P('0')));
  assert.match(src, /Look at `FALSE` and the numeral `0` above\. They're the same term/);
});

test('the two Python samples print what the prose says', () => {
  assert.equal(run(labs[0]), '7 15\n6\n[4, 5, 6]\n');
  assert.equal(run(labs[1]), '2 3 5\n*****\n');
  // And the lab's reducer gets the same sums from the same definitions.
  assert.equal(asNumber(reduce(P('PLUS 2 3'), 'normal').last), 5);
  assert.equal(asNumber(reduce(P('SUCC (SUCC 0)'), 'normal').last), 2);
});

test('the capture trap, as the callout tells it', () => {
  assert.match(src, /the lab gives `λy1\. y`/);
  assert.equal(show(reduce(P('(λx. λy. x) y'), 'normal').last), 'λy1. y');
  assert.equal(sameTerm(reduce(P('(λx. λy. x) y'), 'normal').last, P('λy. y')), false);
});

test('the order section: OMEGA rewrites to itself, and (λx. y) OMEGA is one step one way and endless the other', () => {
  assert.equal(once('OMEGA'), show(P('OMEGA')));
  const lazy = reduce(P('(λx. y) OMEGA'), 'normal');
  assert.deepEqual([lazy.how, lazy.steps, show(lazy.last)], ['normal-form', 1, 'y']);
  assert.match(src, /the answer is `y` in one step/);
  assert.equal(reduce(P('(λx. y) OMEGA'), 'applicative').how, 'budget');
});

test('the numbers in the callout and the Go deeper section', () => {
  assert.match(src, /stops after 2,000 steps or when a term passes 20,000 symbols/);
  assert.deepEqual([BUDGET, MAX_SIZE], [2000, 20_000]);
  const fact = /`(Y \(λr\.[^`]*\) 3)`/.exec(src)![1];
  const r = reduce(P(fact), 'normal');
  assert.match(src, /reaches the numeral 6 in 646 steps/);
  assert.deepEqual([r.how, r.steps, asNumber(r.last)], ['normal-form', 646, 6]);
  assert.equal(3 * 2 * 1, 6);
  assert.notEqual(reduce(P(fact), 'applicative').how, 'normal-form');
  // "Y g rewrites to g (Y g), in effect": two steps from Y g, and one from there to the same place.
  const yg = reduce(P('Y g'), 'normal', 2).last;
  assert.equal(show(yg), 'g ((λx. g (x x)) (λx. g (x x)))');
  assert.equal(show(reduce(P('Y g'), 'normal', 1).last), '(λx. g (x x)) (λx. g (x x))');
});

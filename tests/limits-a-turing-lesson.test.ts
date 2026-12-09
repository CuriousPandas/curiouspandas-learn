// What limits/turing-machines states, computed again from the engine. The rules every
// lesson follows (writing rules, links, sources, quiz ids, code samples against real Python)
// are in tests/limits-a-lessons.test.ts.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PyProgram } from '../src/lib/py/vm.ts';
import { ADD_ONE, ADD_ONE_BROKEN, AN_BN, AN_BN_CN, BUDGET, inputProblem, LOOP_TAPE, MAX_INPUT, PRESETS, readMachine, run, type Machine } from '../src/lib/limits/turing.ts';

const src = readFileSync('src/content/lessons/limits/turing-machines.mdx', 'utf8');
const M = (text: string): Machine => { const r = readMachine(text); assert.ok(r.ok, text); return (r as { machine: Machine }).machine; };
const rulesOnly = (text: string) => text.split('\n').filter((l) => l && !l.startsWith('#')).join('\n');

test('the table printed in the lesson is the lab\'s opening machine, hole and all', () => {
  const printed = /```text\n(right 0[\s\S]*?)\n```/.exec(src)![1];
  assert.equal(printed, rulesOnly(ADD_ONE_BROKEN));
  assert.equal(PRESETS[0].text, ADD_ONE_BROKEN);
  assert.equal(PRESETS[0].input, '1011');
  // "On the input 1011 it takes 8 steps and leaves 1100. That's 11 plus one, which is 12."
  const r = run(M(printed), '1011');
  assert.deepEqual([r.how, r.steps, r.tape], ['accept', 8, '1100']);
  assert.match(src, /On the input `1011` it takes 8 steps and leaves `1100`\. That's 11 plus one, which is 12\./);
  assert.equal(0b1011, 11);
  assert.equal(0b1100, 12);
  // The hole: a number made only of 1s.
  assert.equal(run(M(printed), '111').how, 'reject');
});

test('the Python simulator in the lesson prints what the lab\'s engine gives for the same table', () => {
  const code = /code=\{`([\s\S]*?)`\}/.exec(src)![1];
  const p = new PyProgram(code);
  p.run();
  assert.equal(p.status, 'done', p.error?.message);
  const a = run(M(ADD_ONE), '1011'), b = run(M(ADD_ONE), '111');
  assert.equal(p.stdout, `('${a.how}', ${a.steps}, '${a.tape}')\n('${b.how}', ${b.steps}, '${b.tape}')\n`);
  assert.equal(p.stdout, "('accept', 8, '1100')\n('accept', 8, '1000')\n");
  // Its table is the lab's full adding machine, rule for rule.
  const m = M(ADD_ONE);
  const move = { L: -1, R: 1, S: 0 };
  for (const r of m.rules.values()) assert.ok(code.includes(`("${r.state}", "${r.read}"): ("${r.write}", ${move[r.move]}, "${r.next}")`), `${r.state} ${r.read}`);
  assert.equal((code.match(/\): \(/g) ?? []).length, m.rules.size);
});

test('the step counts quoted for the a\'s and b\'s machine, and the ratios drawn from them', () => {
  const steps = (n: number) => run(M(AN_BN), 'a'.repeat(n) + 'b'.repeat(n)).steps;
  assert.match(src, /takes 61 steps on five of each and 841 steps on twenty of each: four times the input, about fourteen times the work/);
  assert.equal(steps(5), 61);
  assert.equal(steps(20), 841);
  assert.equal(20 / 5, 4);
  assert.equal(Math.round(841 / 61), 14);
  // Review finding L1-03: the lesson once quoted forty of each, 80 symbols, which the lab refuses to load.
  for (const n of [5, 20]) assert.equal(inputProblem('a'.repeat(n) + 'b'.repeat(n)), null, `the lab takes ${n} of each`);
  assert.match(inputProblem('a'.repeat(40) + 'b'.repeat(40))!, /up to 40 symbols, and this one has 80/);
});

test('the lab\'s limits are the ones the lesson states', () => {
  assert.match(src, /stops a run at 10,000 steps, takes inputs of up to 40 symbols, and looks for a repeated configuration only while at most 40 squares are in use/);
  assert.deepEqual([BUDGET, MAX_INPUT, LOOP_TAPE], [10_000, 40, 40]);
  assert.match(src, /gives up on a machine after 10,000 steps/);
});

test('the machine for a\'s, b\'s and c\'s never changes a square outside its input, as the Go deeper section says', () => {
  const m = M(AN_BN_CN);
  for (const w of ['abc', 'aabbcc', 'aaabbbccc', 'aabbc', 'abcabc', 'aabbccc', 'cba', 'aab']) {
    const r = run(m, w);
    assert.ok(r.how === 'accept' || r.how === 'reject');
    for (const i of r.config.tape.keys()) assert.ok(i >= 0 && i < w.length, `${w}: wrote on square ${i}`);
  }
});

test('the lesson defines the words the halting and complexity lessons build on', () => {
  for (const word of ['tape', 'head', 'state', 'transition table', 'halts', 'accepts', 'rejects', 'decides', 'recognises', 'universal machine', 'thesis']) assert.ok(src.includes(`**${word}**`), `${word} is not introduced in bold`);
  assert.match(src, /That's why it's called a \*\*thesis\*\* and not a theorem/);
});

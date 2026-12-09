// The Turing Lab's engine, held to things that share no code with it: a second interpreter
// written a different way (an array for the tape and a nested table for the rules), a
// simulator run in real Python, and plain functions of the input. Then the mission, played
// right and played wrong. Fails rather than skips without Python.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ACCEPT, ADD_ONE, ADD_ONE_BROKEN, AN_BN, AN_BN_CN, BACK_AND_FORTH, begin, binaryStrings, BLANK, BUDGET, CHECK_DIGITS, checkAddOne, halted, inputProblem, longNumbers, LOOP_TAPE, MAX_INPUT, plusOne, PRESETS,
  readMachine, reading, run, snapshot, step, tapeText, THREE_SWEEP, TuringLab, WRITES_FOR_EVER, type Machine,
} from '../src/lib/limits/turing.ts';
import { TURING_MISSION } from '../src/lib/limits/models-missions.ts';
import { python, runPython } from './helpers/python.ts';

python();

const M = (text: string): Machine => { const r = readMachine(text); assert.ok(r.ok, `${text}\n${!r.ok && r.error}`); return (r as { machine: Machine }).machine; };
const words = (alphabet: string, max: number): string[] => {
  const out = [''];
  for (let i = 0; i < out.length; i++) if (out[i].length < max) for (const c of alphabet) out.push(out[i] + c);
  return out;
};

/**
 * A second interpreter. It parses the rule text itself with split(), keeps the tape as an
 * array with a fixed origin in the middle, and looks rules up in nested objects. Returns the
 * same four facts the engine reports.
 */
function second(text: string, input: string, budget: number): { how: string; steps: number; tape: string } {
  const table: Record<string, Record<string, [string, number, string]>> = {};
  let state = '';
  for (const raw of text.split('\n')) {
    const line = raw.split('#')[0].trim();
    if (line === '') continue;
    const [left, right] = line.split('->').map((s) => s.trim().split(/\s+/));
    table[left[0]] ??= {};
    table[left[0]][left[1]] = [right[0], right[1] === 'L' ? -1 : right[1] === 'R' ? 1 : 0, right[2]];
    if (state === '') state = left[0];
  }
  const SIZE = 2 * budget + 200, ORIGIN = budget + 100;
  const tape: string[] = Array(SIZE).fill('_');
  [...input].forEach((c, i) => { tape[ORIGIN + i] = c; });
  let head = ORIGIN, steps = 0;
  for (;;) {
    if (state === 'accept' || state === 'reject') break;
    const rule = table[state]?.[tape[head]];
    if (rule === undefined) { state = 'reject'; break; }
    if (steps >= budget) return { how: 'budget', steps, tape: tape.join('').replace(/^_+|_+$/g, '') };
    tape[head] = rule[0];
    head += rule[1];
    state = rule[2];
    steps++;
  }
  return { how: state, steps, tape: tape.join('').replace(/^_+|_+$/g, '') };
}

// ---- Reading a machine ---------------------------------------------------------------------------------

test('a machine is read from five-part rules; the first rule\'s state is the start', () => {
  const m = M(ADD_ONE);
  assert.equal(m.start, 'right');
  assert.equal(m.rules.size, 6);
  assert.deepEqual(m.states, ['right', 'carry', ACCEPT]);
  assert.deepEqual(m.symbols.sort(), ['0', '1', BLANK]);
  assert.deepEqual({ ...m.rules.get('carry 1')!, line: 0 }, { state: 'carry', read: '1', write: '0', move: 'L', next: 'carry', line: 0 });
  assert.equal(M('go 1 → 0 r go').rules.get('go 1')!.move, 'R', 'the arrow character and a small letter are read too');
  for (const p of PRESETS) assert.ok(readMachine(p.text).ok, p.id);
});

test('what cannot be read is refused by name, with its line', () => {
  const bad = (t: string) => { const r = readMachine(t); assert.equal(r.ok, false, t); return (r as { error: string }).error; };
  assert.match(bad(''), /There are no rules here/);
  assert.match(bad('# only a comment'), /There are no rules here/);
  assert.match(bad('go 1 -> 0 R'), /Line 1: "go 1 -> 0 R" is not a rule\. A rule has five parts/);
  assert.match(bad('go 1 -> 0 R go\ngo 11 -> 0 R go'), /Line 2: the symbol read is "11"\. A square of the tape holds one character/);
  assert.match(bad('go 1 -> 00 R go'), /the symbol to write is "00"/);
  assert.match(bad('go 1 -> 0 X go'), /the move is "X"\. It has to be L \(one square left\), R \(one square right\) or S \(stay\)/);
  assert.match(bad('go 1 -> 0 R go\n\ngo 1 -> 1 L go'), /Line 3: there is already a rule for state go reading 1, on line 1/);
  assert.match(bad('accept 1 -> 1 R accept'), /accept is a halting state/);
  assert.match(bad('go 1 -> 0 R gone'), /Line 1: the next state is gone, and no rule starts from gone/);
  // The mission's broken machine is readable: a missing rule is not a malformed table.
  assert.ok(readMachine(ADD_ONE_BROKEN).ok);
  assert.equal(M(ADD_ONE_BROKEN).rules.size, 5);
});

test('an input the tape cannot start with is refused in words', () => {
  assert.equal(inputProblem('1011'), null);
  assert.equal(inputProblem(''), null);
  assert.match(inputProblem('10 11')!, /has a space in it/);
  assert.match(inputProblem('10_1')!, /which is the blank/);
  assert.match(inputProblem('1'.repeat(MAX_INPUT + 1))!, /up to 40 symbols, and this one has 41/);
});

// ---- One step at a time ------------------------------------------------------------------------------------

test('adding one to 1011, step by step, as written out here', () => {
  const m = M(ADD_ONE), c = begin(m, '1011');
  const seen: string[] = [];
  for (;;) {
    seen.push(`${c.state} ${c.head} ${tapeText(c)} ${reading(c)}`);
    if (!step(m, c)) break;
  }
  assert.deepEqual(seen, [
    'right 0 1011 1', 'right 1 1011 0', 'right 2 1011 1', 'right 3 1011 1', 'right 4 1011 _',
    'carry 3 1011 1', 'carry 2 1010 1', 'carry 1 1000 0', 'accept 1 1100 1',
  ]);
  assert.equal(c.steps, 8);
  assert.deepEqual(halted(m, c), { verdict: 'accept', why: 'It is in the state accept.' });
  assert.equal(step(m, c), null, 'a halted machine does not move');
  assert.equal(c.steps, 8);
});

test('writing a blank really empties the square, and blanks inside the used part are shown', () => {
  const m = M('go a -> _ R go\ngo b -> b R go\ngo _ -> _ S accept');
  const r = run(m, 'abab');
  assert.equal(r.tape, 'b_b');
  assert.equal(r.config.tape.size, 2);
  assert.equal(run(m, 'aaa').tape, '');
  assert.equal(snapshot(begin(m, 'ab')), 'go|0|0:a,1:b');
});

// ---- Against a second interpreter, and plain functions -------------------------------------------------------

test('the engine and a second interpreter agree on outcome, step count and tape, for every preset on every short input', () => {
  let runs = 0;
  for (const [text, alphabet, max] of [[ADD_ONE, '01', 9], [ADD_ONE_BROKEN, '01', 9], [AN_BN, 'ab', 9], [AN_BN_CN, 'abc', 7], [WRITES_FOR_EVER, '1', 3]] as const) {
    const m = M(text);
    for (const w of words(alphabet, max)) {
      const a = run(m, w, 300), b = second(text, w, 300);
      assert.deepEqual([a.how, a.steps, a.tape], [b.how, b.steps, b.tape], `${text.split('\n')[0]} on "${w}"`);
      runs++;
    }
  }
  assert.ok(runs > 5000, `${runs} runs compared`);
});

test('adding one: right on every binary number up to 12 digits, against arithmetic', () => {
  const m = M(ADD_ONE);
  for (const bits of binaryStrings(12)) {
    const r = run(m, bits);
    assert.equal(r.how, 'accept', bits);
    assert.equal(r.tape, plusOne(bits), bits);
    assert.equal(BigInt(`0b${r.tape}`), BigInt(`0b${bits}`) + 1n);
  }
  assert.equal(binaryStrings(12).length, 2 ** 13 - 2);
  assert.deepEqual(['0', '1', '1011', '111', '0011', '0111'].map(plusOne), ['1', '10', '1100', '1000', '0100', '1000']);
});

test('a^n b^n and a^n b^n c^n: each machine halts on every short string, accepting exactly the right ones', () => {
  const two = M(AN_BN), three = M(AN_BN_CN);
  for (const w of words('ab', 12)) {
    const n = w.length / 2;
    const want = Number.isInteger(n) && w === 'a'.repeat(n) + 'b'.repeat(n);
    assert.equal(run(two, w).how, want ? 'accept' : 'reject', w);
  }
  let accepted = 0;
  for (const w of words('abc', 9)) {
    const n = w.length / 3;
    const want = Number.isInteger(n) && w === 'a'.repeat(n) + 'b'.repeat(n) + 'c'.repeat(n);
    assert.equal(run(three, w).how, want ? 'accept' : 'reject', w);
    if (want) accepted++;
  }
  assert.equal(accepted, 4, 'the empty string, abc, aabbcc and aaabbbccc');
  // The work grows faster than the input: each pair crossed off costs a trip along the tape.
  const steps = [5, 10, 20, 40].map((n) => run(two, 'a'.repeat(n) + 'b'.repeat(n)).steps);
  assert.deepEqual(steps, [5, 10, 20, 40].map((n) => 2 * n * n + 2 * n + 1));
});

// ---- Against real Python --------------------------------------------------------------------------------------

test('the same tables run by a simulator in real Python give the same outcome, steps and tape', () => {
  const cases: [string, string][] = [[ADD_ONE, '1011'], [ADD_ONE, '111'], [ADD_ONE, '0'], [ADD_ONE_BROKEN, '111'], [AN_BN, 'aaabbb'], [AN_BN, 'aabbb'], [AN_BN_CN, 'aabbcc'], [AN_BN_CN, 'aabbc'], [AN_BN_CN, 'abcabc']];
  const program = `import json, sys
def run(text, tape_in, budget):
    rules, state = {}, None
    for line in text.split("\\n"):
        line = line.split("#")[0].strip()
        if not line: continue
        left, right = line.split("->")
        s, r = left.split()
        w, mv, nxt = right.split()
        rules[(s, r)] = (w, {"L": -1, "R": 1, "S": 0}[mv], nxt)
        if state is None: state = s
    tape = {i: c for i, c in enumerate(tape_in)}
    head = steps = 0
    while state not in ("accept", "reject"):
        key = (state, tape.get(head, "_"))
        if key not in rules:
            state = "reject"
            break
        if steps >= budget:
            state = "budget"
            break
        w, mv, state = rules[key]
        if w == "_": tape.pop(head, None)
        else: tape[head] = w
        head += mv
        steps += 1
    cells = sorted(tape)
    out = "".join(tape.get(i, "_") for i in range(cells[0], cells[-1] + 1)) if cells else ""
    return [state, steps, out]
print(json.dumps([run(t, i, 5000) for t, i in json.loads(sys.stdin.readline())]))
`;
  // The program reads its cases from a second line of stdin, after the program text itself.
  const r = runPython(program.replace('json.loads(sys.stdin.readline())', JSON.stringify(cases).replace(/\\n/g, '\\n')));
  assert.equal(r.status, 0, r.stderr);
  const got = JSON.parse(r.stdout);
  cases.forEach(([text, input], i) => {
    const o = run(M(text), input, 5000);
    assert.deepEqual(got[i], [o.how, o.steps, o.tape], `${text.split('\n')[0]} on ${input}`);
  });
});

// ---- The four endings ---------------------------------------------------------------------------------------------

test('the four ways a run ends are told apart, and each says what it does and does not show', () => {
  const add = run(M(ADD_ONE), '1011');
  assert.deepEqual([add.how, add.steps, add.tape, add.why], ['accept', 8, '1100', 'It is in the state accept.']);
  const stuck = run(M(ADD_ONE_BROKEN), '111');
  assert.deepEqual([stuck.how, stuck.steps, stuck.tape], ['reject', 7, '000']);
  assert.equal(stuck.why, 'There is no rule for state carry reading a blank, so it stops and rejects.');
  assert.match(run(M(AN_BN), 'ba').why, /There is no rule for state start reading b/);
  const said = run(M('go 1 -> 1 R go\ngo _ -> _ S reject'), '11');
  assert.deepEqual([said.how, said.why], ['reject', 'It is in the state reject.']);
  const writes = run(M(WRITES_FOR_EVER), '');
  assert.equal(writes.how, 'budget');
  assert.equal(writes.steps, BUDGET);
  assert.equal(writes.tape, '1'.repeat(BUDGET));
  assert.match(writes.why, /The lab stopped it after 10,000 steps\. That is the lab's limit, not an answer: it says nothing about whether the machine would ever halt\./);
  const loops = run(M(BACK_AND_FORTH), '');
  assert.deepEqual([loops.how, loops.steps], ['loop', 2]);
  assert.match(loops.why, /After 2 steps it is in exactly the configuration it was in after 0: same state, same head position, same tape\. From there it can only repeat, so it will never halt\./);
});

test('a loop is claimed only for an exact repeat: every loop verdict is confirmed by running on and seeing the configuration come round again', () => {
  // Random small machines over a two-symbol tape. Most halt or wander; some loop.
  let s = 12345;
  const r = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 2 ** 32; };
  let loops = 0, halts = 0, budgets = 0;
  for (let i = 0; i < 400; i++) {
    const states = ['p', 'q', 'r'].slice(0, 2 + (i % 2));
    const lines: string[] = [];
    for (const st of states) for (const sym of ['_', '1']) if (r() < 0.85) lines.push(`${st} ${sym} -> ${r() < 0.5 ? '1' : '_'} ${'LRS'[Math.floor(r() * 3)]} ${r() < 0.08 ? 'accept' : states[Math.floor(r() * states.length)]}`);
    const read = readMachine(lines.join('\n'));
    if (!read.ok) continue;
    const m = read.machine;
    const o = run(m, '', 600);
    const b = second(lines.join('\n'), '', 600);
    if (o.how === 'loop') {
      loops++;
      // The second interpreter has no loop detection: it must still be running at the budget.
      assert.equal(b.how, 'budget', lines.join('; '));
      const c = begin(m, '');
      const at = new Map<string, number>();
      let period = 0;
      for (let k = 0; k <= o.steps + 5 && !period; k++) { const snap = snapshot(c); if (at.has(snap)) period = k - at.get(snap)!; at.set(snap, k); step(m, c); }
      assert.ok(period > 0, lines.join('; '));
    } else {
      assert.equal(o.how, b.how, lines.join('; '));
      if (o.how === 'budget') budgets++; else halts++;
    }
  }
  assert.ok(loops > 20 && halts > 50 && budgets > 5, `${loops} loops, ${halts} halts, ${budgets} stopped at the budget`);
});

test('a repeat is looked for only while the tape in use is short, and a machine that keeps writing is never called a loop', () => {
  assert.equal(LOOP_TAPE, 40);
  assert.equal(run(M(WRITES_FOR_EVER), '').how, 'budget');
  // Writes fifty 1s on the way out, comes back, and bounces at the two ends for ever: a real
  // loop on a tape wider than the lab compares, so the lab can only report that it stopped watching.
  const wide = M('out _ -> 1 R out\nout 1 -> 1 R out');
  assert.equal(run(wide, '', 3000).how, 'budget');
});

// ---- The adding check ---------------------------------------------------------------------------------------------

test('the check passes the intended fix and other right answers, and says how far it looked', () => {
  const fixed = checkAddOne(M(ADD_ONE));
  assert.deepEqual(fixed, { ok: true, checked: 2196, why: 'On all 2,046 binary numbers of up to 10 digits, and on 150 longer ones of up to 40 digits, it halts in accept with the right answer on the tape.' });
  assert.equal(binaryStrings(CHECK_DIGITS).length, 2046);
  // The rule written with a move, and a machine built quite differently, are right too.
  assert.equal(checkAddOne(M(`${ADD_ONE_BROKEN}\ncarry _ -> 1 R accept`)).ok, true);
  assert.equal(checkAddOne(M(`${ADD_ONE_BROKEN}\ncarry _ -> 1 L accept`)).ok, true);
  assert.equal(checkAddOne(M('r 0 -> 0 R r\nr 1 -> 1 R r\nr _ -> _ L c\nc 1 -> 0 L c\nc 0 -> 1 L home\nc _ -> 1 S accept\nhome 0 -> 0 L home\nhome 1 -> 1 L home\nhome _ -> _ R accept')).ok, true);
});

test('the check refuses the tempting wrong fixes, naming the first number each gets wrong', () => {
  const why = (text: string) => { const c = checkAddOne(M(text)); assert.equal(c.ok, false, text); return c.why; };
  assert.equal(why(ADD_ONE_BROKEN), 'On 1 it stops without accepting, leaving 0. There is no rule for state carry reading a blank, so it stops and rejects.');
  // Accepts without writing the carry.
  assert.equal(why(`${ADD_ONE_BROKEN}\ncarry _ -> _ S accept`), 'On 1 it accepts and leaves 0 on the tape. 1 plus one is 10.');
  // Writes a 0 where the 1 belongs.
  assert.equal(why(`${ADD_ONE_BROKEN}\ncarry _ -> 0 S accept`), 'On 1 it accepts and leaves 00 on the tape. 1 plus one is 10.');
  // Waits on the blank square for ever: a loop the lab can prove.
  assert.match(why(`${ADD_ONE_BROKEN}\ncarry _ -> _ S carry`), /^On 1 it does not halt: it repeats a configuration\.$/);
  // Right for 1011 and for every number with a 0 in it, which is all the visible example shows.
  assert.equal(run(M(ADD_ONE_BROKEN), '1011').tape, '1100');
});

// Review finding L1-05. The check used to stop at 8 digits, and a machine that counts the
// digits in its states (r0 to r8), adds correctly up to 8 and rejects anything longer, passed
// it and ticked the mission step.
const countsDigits = (most: number) => {
  let t = '';
  for (let i = 0; i < most; i++) t += `r${i} 0 -> 0 R r${i + 1}\nr${i} 1 -> 1 R r${i + 1}\n${i > 0 ? `r${i} _ -> _ L carry\n` : ''}`;
  return `${t}r${most} _ -> _ L carry\nr${most} 0 -> 0 S reject\nr${most} 1 -> 1 S reject\ncarry 1 -> 0 L carry\ncarry 0 -> 1 S accept\ncarry _ -> 1 S accept`;
};

test('the check refuses a machine that adds correctly only up to a number of digits it counts in its states', () => {
  const why = (text: string) => { const c = checkAddOne(M(text)); assert.equal(c.ok, false, text); return c.why; };
  assert.deepEqual([CHECK_DIGITS, MAX_INPUT], [10, 40]);
  // The reviewer's machine: right on all 510 numbers of up to 8 digits.
  for (const bits of binaryStrings(8)) assert.equal(run(M(countsDigits(8)), bits).tape, plusOne(bits), bits);
  assert.equal(why(countsDigits(8)), 'On 000000000 it stops without accepting, leaving 000000000. It is in the state reject.');
  // One size up, right on everything the sweep tries: the longer numbers catch it.
  assert.equal(why(countsDigits(10)), 'On 11111111111 it stops without accepting, leaving 11111111111. It is in the state reject.');
  assert.equal(why(countsDigits(39)), `On ${'1'.repeat(40)} it stops without accepting, leaving ${'1'.repeat(40)}. It is in the state reject.`);
  // Counting to 40 is right on every input the lab will take, so there is nothing left for the lab to object to.
  assert.equal(checkAddOne(M(countsDigits(40))).ok, true);
  assert.equal(inputProblem('1'.repeat(41)), 'This lab takes inputs of up to 40 symbols, and this one has 41.');
});

test('the longer numbers the check tries: five of each length past the sweep, up to the longest input the lab takes', () => {
  const long = longNumbers();
  assert.equal(long.length, 150);
  assert.equal(new Set(long).size, 150);
  for (let n = CHECK_DIGITS + 1; n <= MAX_INPUT; n++) {
    const these = long.filter((b) => b.length === n);
    assert.equal(these.length, 5, `length ${n}`);
    // The carry running the whole way, not at all, and stopping one square short of the far end, are all there.
    assert.ok(these.includes('1'.repeat(n)) && these.includes(`1${'0'.repeat(n - 1)}`) && these.includes(`0${'1'.repeat(n - 1)}`), `length ${n}`);
  }
  assert.ok(long.every((b) => /^[01]+$/.test(b) && inputProblem(b) === null));
  for (const bits of long) assert.equal(run(M(ADD_ONE), bits).tape, plusOne(bits), bits);
  // Past 10 digits it is a sample, not every number: this one, for instance, is never tried.
  assert.ok(!long.includes('1100'.repeat(5)));
});

// ---- The lab and its mission ----------------------------------------------------------------------------------------

const done = (s: { lab: TuringLab }) => { let n = 0; for (const st of TURING_MISSION.steps) { if (!st.done(s)) break; n++; } return n; };
const play = (s: { lab: TuringLab }, rules: string, input: string) => { const o = run(M(rules), input); s.lab.finished(rules, input, o); return o; };

test('mission: played as the hints say, every step ticks in order', () => {
  const s = TURING_MISSION.setup();
  play(s, ADD_ONE_BROKEN, '1011');
  assert.equal(done(s), 1);
  play(s, ADD_ONE_BROKEN, '111');
  assert.equal(done(s), 2);
  const c = s.lab.checkAdd(`${ADD_ONE_BROKEN}\ncarry _ -> 1 S accept`);
  assert.ok(!('error' in c) && c.ok);
  assert.equal(done(s), 3);
  play(s, WRITES_FOR_EVER, '');
  assert.equal(done(s), 4);
  play(s, BACK_AND_FORTH, '');
  assert.equal(done(s), 5);
  play(s, AN_BN_CN, 'aabbcc');
  assert.equal(done(s), 5, 'one of the two runs is half the step');
  play(s, AN_BN_CN, 'aabbc');
  assert.equal(done(s), 6);
  assert.equal(TURING_MISSION.steps.length, 6);
});

test('mission: the routes that should not count do not', () => {
  const s = TURING_MISSION.setup();
  // Another input, or a machine that leaves something else, is not "1011 became 1100".
  play(s, ADD_ONE_BROKEN, '1010');
  play(s, 'go 1 -> 1 R go\ngo 0 -> 0 R go\ngo _ -> _ S accept', '1011');
  assert.equal(done(s), 0);
  play(s, ADD_ONE, '1011');
  assert.equal(done(s), 1);
  // A reject by a rule that says reject, or on an input with a 0 in it, is not the missing rule.
  play(s, 'go 1 -> 1 R go\ngo _ -> _ S reject', '111');
  play(s, AN_BN, 'ba');
  assert.equal(done(s), 1);
  play(s, ADD_ONE_BROKEN, '11');
  assert.equal(done(s), 2);
  // A wrong fix leaves the step open and says why.
  const c = s.lab.checkAdd(`${ADD_ONE_BROKEN}\ncarry _ -> 0 S accept`);
  assert.ok(!('error' in c) && !c.ok);
  assert.equal(done(s), 2);
  assert.match(TURING_MISSION.steps[2].why!(s), /On 1 it accepts and leaves 00 on the tape\. 1 plus one is 10\./);
  assert.ok('error' in s.lab.checkAdd('carry _ -> 1'));
  s.lab.checkAdd(ADD_ONE);
  assert.equal(done(s), 3);
  // A loop is not the budget, and the budget is not a loop.
  play(s, BACK_AND_FORTH, '');
  assert.equal(done(s), 3);
  play(s, WRITES_FOR_EVER, '');
  assert.equal(done(s), 5);
  // A machine that accepts everything, or the two-letter machine, cannot tick the three-letter step.
  play(s, 'go a -> a R go\ngo b -> b R go\ngo c -> c R go\ngo _ -> _ S accept', 'aabbcc');
  play(s, AN_BN, 'aabbc');
  // Too short, or no c in it.
  play(s, AN_BN_CN, 'abc');
  play(s, AN_BN_CN, 'aabb');
  assert.equal(done(s), 5);
  play(s, AN_BN_CN, 'aaabbbccc');
  play(s, AN_BN_CN, 'abcabc');
  assert.equal(done(s), 6);
});

// Review finding L1-06. The guard on the three-letter step tried strings of up to 6 symbols
// only, and ten rules that walk over the empty input, abc and aabbcc, crossing nothing off,
// passed it and ticked the step with the hinted inputs.
/** A machine that accepts a^n b^n c^n for n up to `most` by listing them: one state for each beginning of each. */
const listsThem = (most: number) => {
  const state = (p: string) => `q${p}`;
  const rules: string[] = [], had = new Set<string>();
  for (let n = 0; n <= most; n++) {
    const w = 'a'.repeat(n) + 'b'.repeat(n) + 'c'.repeat(n);
    for (let i = 0; i < w.length; i++) {
      const rule = `${state(w.slice(0, i))} ${w[i]} -> ${w[i]} R ${state(w.slice(0, i + 1))}`;
      if (!had.has(rule)) { had.add(rule); rules.push(rule); }
    }
    rules.push(`${state(w)} _ -> _ S accept`);
  }
  // The start state has to own the first rule.
  return rules.sort((x, y) => Number(y.startsWith('q ')) - Number(x.startsWith('q '))).join('\n');
};

test('the three-letter step: a machine that only lists the short cases does not tick it', () => {
  const ten = 's a -> a R a1\ns _ -> _ S accept\na1 a -> a R a2\na1 b -> b R x1\nx1 c -> c R end\na2 b -> b R b2\nb2 b -> b R c2\nc2 c -> c R c1\nc1 c -> c R end\nend _ -> _ S accept';
  for (const [name, rules, firstWrong] of [['the reviewer\'s ten rules', ten, 'aaabbbccc'], ['listed to 2', listsThem(2), 'aaabbbccc'], ['listed to 5', listsThem(5), 'a'.repeat(6) + 'b'.repeat(6) + 'c'.repeat(6)], ['listed to 12', listsThem(12), 'a'.repeat(13) + 'b'.repeat(13) + 'c'.repeat(13)]] as const) {
    const s = TURING_MISSION.setup();
    // It does give the two answers the hint asks for, and it is right on every string of up to 6 symbols.
    assert.equal(play(s, rules, 'aabbcc').how, 'accept', name);
    assert.equal(play(s, rules, 'aabbc').how, 'reject', name);
    for (const w of words('abc', 6)) assert.equal(run(M(rules), w).how === 'accept', /^(|abc|aabbcc)$/.test(w), `${name}: ${w}`);
    assert.equal(run(M(rules), firstWrong).how, 'reject', name);
    assert.ok(!s.lab.seen.has('three-yes') && !s.lab.seen.has('three-no'), name);
    assert.equal(TURING_MISSION.steps[5].done(s), false, name);
  }
  assert.equal(THREE_SWEEP, 7);
  // Listed all the way to 13 of each, it is right on every input the lab takes, and it counts.
  const s = TURING_MISSION.setup();
  play(s, listsThem(13), 'aabbcc');
  play(s, listsThem(13), 'aabbc');
  assert.equal(TURING_MISSION.steps[5].done(s), true);
  assert.equal(inputProblem('a'.repeat(14) + 'b'.repeat(14) + 'c'.repeat(14)), 'This lab takes inputs of up to 40 symbols, and this one has 42.');
});

test('the three-letter step: near misses of the long cases are part of the guard', () => {
  // The real machine, copied four times over so that its states also count the a's crossed off, up to
  // three. With three or more it lets one extra c through. So it is right on every string of up to 7
  // symbols and on every a^n b^n c^n, and wrong about aaabbbcccc.
  const level = (rule: string, n: number) => rule.replace(/^(\S+) (\S) -> (\S) (\S) (\S+)$/, (_, st, rd, wr, mv, nx) => `${st}${n} ${rd} -> ${wr} ${mv} ${nx === 'accept' ? nx : `${nx}${st === 'start' && rd === 'a' ? Math.min(n + 1, 3) : n}`}`);
  const real = AN_BN_CN.split('\n').filter((l) => !l.startsWith('#'));
  const extraC = `${[0, 1, 2, 3].flatMap((n) => real.map((l) => level(l, n))).join('\n')}\ncheck3 c -> c R last\nlast _ -> _ S accept`;
  const m = M(extraC);
  for (const w of words('abc', 7)) assert.equal(run(m, w).how, run(M(AN_BN_CN), w).how, w);
  assert.equal(run(m, 'aaabbbcccc').how, 'accept');
  const s = TURING_MISSION.setup();
  play(s, extraC, 'aabbcc');
  play(s, extraC, 'aabbc');
  assert.equal(TURING_MISSION.steps[5].done(s), false);
});

// The Regex Lab's engine, held to things that share no code with it. JavaScript's own RegExp
// is the oracle for whether a pattern matches (it is never used by the site for this lesson,
// only here). Real Python's re.fullmatch is the oracle for the code mission's expected
// answers. The step counts are held to closed forms. Then both missions, played right and
// played wrong. Fails rather than skips without Python.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  abStrings, backtrack, BACKTRACK_BUDGET, build, explainFooled, follow, fool, isBalanced, MAX_PATTERN, MAX_TEXT, optionalAs, parse, RegexLab,
  sawBlowUp, sawFooled, sawFooledExact, sawMatch, SHORT, type Machine,
} from '../src/lib/limits/regex.ts';
import { REGEX_MISSION } from '../src/lib/limits/models-missions.ts';
import { LIMITS_A_CODE_MISSIONS, PLAIN_CASES, REGEX_STARTER, STAR_CASES } from '../src/lib/limits/models-code-missions.ts';
import { CODE_MISSIONS } from '../src/lib/cs/missions.ts';
import { classify, measureGrowth, runAll } from '../src/lib/py/lab.ts';
import { python, runPython } from './helpers/python.ts';

python();

const M = (pattern: string): Machine => { const c = build(pattern); assert.ok(c.ok, `${pattern}: ${!c.ok && c.error}`); return (c as { machine: Machine }).machine; };
const oracle = (pattern: string, text: string) => new RegExp(`^(?:${pattern})$`, 's').test(text);

function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 2 ** 32; };
}
/** A random pattern over a, b and c, written as text, using everything the lab's syntax has. */
function randomPattern(r: () => number, depth: number): string {
  const atom = (): string => {
    const p = r();
    if (depth > 0 && p < 0.22) return `(${randomPattern(r, depth - 1)})`;
    if (p < 0.3) return '.';
    if (p < 0.36) return '[ab]';
    if (p < 0.4) return '[^a]';
    if (p < 0.43) return '[a-b]';
    return 'abc'[Math.floor(r() * 3)];
  };
  const piece = () => atom() + (r() < 0.35 ? '*+?'[Math.floor(r() * 3)] : '');
  const seq = () => Array.from({ length: Math.floor(r() * 4) }, piece).join('');
  return r() < 0.3 ? `${seq()}|${seq()}` : seq();
}
const texts = (alphabet: string, max: number): string[] => {
  const out = [''];
  for (let i = 0; i < out.length; i++) if (out[i].length < max) for (const c of alphabet) out.push(out[i] + c);
  return out;
};

// ---- Does it match: both engines against JavaScript's RegExp ------------------------------------------

test('both engines agree with JavaScript\'s RegExp on 700 random patterns, each against every string of a, b, c up to length 5', () => {
  const r = rng(20261205);
  const all = texts('abc', 5);
  assert.equal(all.length, 364);
  let checked = 0, matched = 0;
  const seen = new Set<string>();
  for (let i = 0; i < 700; i++) {
    const pattern = randomPattern(r, 2);
    seen.add(pattern);
    const m = M(pattern);
    assert.ok(m.states.length <= [...pattern].length + 1, `${pattern}: ${m.states.length} states`);
    for (const t of all) {
      const want = oracle(pattern, t);
      const f = follow(m, t), b = backtrack(m, t);
      assert.equal(f.matched, want, `follow: /${pattern}/ on "${t}"`);
      assert.equal(b.matched, want, `backtrack: /${pattern}/ on "${t}"`);
      // One pass: the work for each character is bounded by the machine's size.
      assert.ok(f.steps <= 3 * m.states.length * (t.length + 1), `/${pattern}/ on "${t}" took ${f.steps} steps`);
      assert.equal(f.moments.length, t.length + 1);
      checked++;
      if (want) matched++;
    }
  }
  assert.ok(seen.size > 400 && matched > 10000 && checked - matched > 100000, `${seen.size} distinct patterns, ${matched} matches of ${checked}`);
});

test('patterns written out here, with answers written out here', () => {
  const cases: [string, string, boolean][] = [
    ['cat', 'cat', true], ['cat', 'cats', false], ['cat', 'ca', false], ['', '', true], ['', 'a', false],
    ['c.t', 'cut', true], ['c.t', 'ct', false], ['a|b', 'b', true], ['a|b', 'ab', false], ['ab|cd', 'cd', true],
    ['a*', '', true], ['a*', 'aaaa', true], ['a+', '', false], ['a+', 'a', true], ['colou?r', 'color', true], ['colou?r', 'colour', true], ['colou?r', 'colouur', false],
    ['(ab)*', 'ababab', true], ['(ab)*', 'aba', false], ['(a|b)*c', 'abbac', true], ['[0-9]+', '2026', true], ['[0-9]+', '20x6', false],
    ['\\d\\d:\\d\\d', '09:30', true], ['\\w+@\\w+\\.com', 'ana@example.com', true], ['\\w+@\\w+\\.com', 'ana@examplexcom', false],
    ['[^ab]', 'c', true], ['[^ab]', 'a', false], ['a\\*', 'a*', true], ['a\\*', 'aa', false], ['[.]', '.', true], ['[.]', 'x', false], ['[]a]', ']', true],
    ['.*.*=.*', 'x=x', true], ['.*.*=.*', 'xxx', false], ['x|', '', true], ['(|a)b', 'b', true], ['()', '', true],
  ];
  for (const [p, t, want] of cases) {
    assert.equal(follow(M(p), t).matched, want, `follow /${p}/ "${t}"`);
    assert.equal(backtrack(M(p), t).matched, want, `backtrack /${p}/ "${t}"`);
  }
});

test('loops of free moves end: a star of something that can be empty', () => {
  for (const p of ['(a*)*', '(a|)*', '()*', '(a*b*)*', '(a?)+', '((a*)*)*', '(a*)*b']) {
    const m = M(p);
    for (const t of texts('ab', 6)) {
      const want = oracle(p, t);
      assert.equal(follow(m, t).matched, want, `follow /${p}/ "${t}"`);
      assert.equal(backtrack(m, t).matched, want, `backtrack /${p}/ "${t}"`);
    }
  }
});

test('the moments of a run: where the machine is waiting, by position in the pattern', () => {
  const m = M('(a|b)*c');
  const at = (ids: number[]) => ids.map((s) => (m.states[s] as { at: number }).at).sort((x, y) => x - y);
  const f = follow(m, 'abc');
  // Before anything is read and after each of a and b, it could read an a (index 1), a b (3) or the c (6).
  for (const i of [0, 1, 2]) { assert.deepEqual(at(f.moments[i].waiting), [1, 3, 6]); assert.equal(f.moments[i].accepting, false); }
  assert.deepEqual(f.moments[3], { waiting: [], accepting: true });
  // Every guess can die: nothing waiting and not accepting.
  assert.deepEqual(follow(m, 'ca').moments.at(-1), { waiting: [], accepting: false });
});

// ---- What the lab refuses, by name --------------------------------------------------------------------

test('what the lab does not have is refused by name, with the place', () => {
  const bad = (p: string) => { const r = parse(p); assert.equal(r.ok, false, p); return r as { error: string; at: number }; };
  assert.match(bad('(a)\\1').error, /\\1 is a backreference[\s\S]*beyond regular expressions/);
  assert.equal(bad('(a)\\1').at, 3);
  assert.match(bad('a{3}').error, /Counted repeats like \{3\} are not in this lab/);
  assert.match(bad('^a').error, /\^ anchors a match to one end[\s\S]*always matches the whole text/);
  assert.match(bad('a$').error, /\$ anchors/);
  assert.match(bad('*a').error, /This \* has nothing before it to repeat/);
  assert.match(bad('a|*').error, /nothing before it/);
  assert.match(bad('a*?').error, /\*\? is a lazy or possessive repeat/);
  assert.match(bad('a**').error, /two repeat marks in a row/);
  assert.match(bad('(ab').error, /This \( is never closed/);
  assert.equal(bad('x(ab').at, 1);
  assert.match(bad('ab)').error, /This \) closes nothing/);
  assert.match(bad('[ab').error, /This \[ is never closed/);
  assert.match(bad('[b-a]').error, /The range b-a runs backwards/);
  assert.match(bad('(?:a)').error, /\(\? are extensions/);
  assert.match(bad('\\q').error, /\\q is not an escape this lab knows/);
  assert.match(bad('a\\').error, /backslash at the very end/);
  assert.match(bad('a'.repeat(MAX_PATTERN + 1)).error, /up to 200 characters, and this one has 201/);
  // JavaScript refuses the doubled star too: the oracle and the lab agree on what is a pattern.
  assert.throws(() => new RegExp('a**'));
  const lab = new RegexLab();
  assert.match((lab.run('a*', 'a'.repeat(MAX_TEXT + 1)) as { error: string }).error, /up to 80 characters, and this one has 81/);
  assert.equal(lab.runs.length, 0, 'a refused run is not a run');
});

// ---- How much work: closed forms -------------------------------------------------------------------------

test('a?ⁿaⁿ against aⁿ: backtracking takes (n + 6) x 2^(n-1) - 2 steps, and following takes 3n² + 3n + 1', () => {
  for (let n = 1; n <= 18; n++) {
    const { pattern, text } = optionalAs(n);
    assert.equal(pattern, 'a?'.repeat(n) + 'a'.repeat(n));
    assert.equal(text.length, n);
    const m = M(pattern);
    assert.equal(m.states.length, 3 * n + 1);
    const f = follow(m, text), b = backtrack(m, text);
    assert.equal(f.matched, true);
    assert.equal(b.matched, true);
    assert.equal(f.steps, 3 * n * n + 3 * n + 1, `follow at n = ${n}`);
    assert.equal(b.steps, (n + 6) * 2 ** (n - 1) - 2, `backtrack at n = ${n}`);
  }
});

test('past its budget the backtracking engine says it gave up, which is not "no match"', () => {
  const { pattern, text } = optionalAs(19);
  assert.ok((19 + 6) * 2 ** 18 - 2 > BACKTRACK_BUDGET);
  const b = backtrack(M(pattern), text);
  assert.deepEqual(b, { matched: null, steps: BACKTRACK_BUDGET, gaveUp: true });
  assert.equal(follow(M(pattern), text).matched, true);
  assert.equal(follow(M(pattern), text).steps, 1141);
  assert.deepEqual(backtrack(M('(a|b)*c'), 'ababab', 5), { matched: null, steps: 5, gaveUp: true });
});

test('the outage pattern .*.*=.* on a text with no = in it: backtracking grows with the square of the length, following in step with it', () => {
  const m = M('.*.*=.*');
  const back = (n: number) => backtrack(m, 'x'.repeat(n)).steps, fol = (n: number) => follow(m, 'x'.repeat(n)).steps;
  for (const n of [5, 10, 20, 40, 80]) {
    assert.equal(backtrack(m, 'x'.repeat(n)).matched, false);
    // Fitted to the engine and then held here: a change to how steps are counted has to change the lesson's table too.
    assert.equal(back(n), (3 * n * n + 13 * n + 10) / 2, `backtrack at ${n}`);
    assert.equal(fol(n), 9 * n + 5, `follow at ${n}`);
  }
  assert.ok(back(80) / back(40) > 3.5 && fol(80) / fol(40) < 2.01);
});

// ---- fool(): the string every pattern gets wrong ------------------------------------------------------------

test('fool: for every pattern tried, the string it names really is misjudged, by this engine and by JavaScript\'s', () => {
  const r = rng(99);
  const patterns = ['a*b*', 'ab|aabb|aaabbb', '(ab)*', 'a+b+', 'aa*bb*', '(a|b)*', 'ab', '', 'a?a?a?b?b?b?', '(aa)*(bb)*', '(aaa)*b*', 'a*', 'b*', '.*', '[ab]*', 'a|aabb|b', '(a|aa)*b(b|bb)*',
    ...Array.from({ length: 400 }, () => randomPattern(r, 2).replaceAll('c', 'b'))];
  for (const p of patterns) {
    const m = M(p);
    const f = fool(m);
    assert.ok(f.i >= 1 && f.j > f.i, `${p}: i = ${f.i}, j = ${f.j}`);
    assert.equal(f.balanced, 'a'.repeat(f.i) + 'b'.repeat(f.i));
    assert.equal(f.lopsided, 'a'.repeat(f.j) + 'b'.repeat(f.i));
    assert.equal(isBalanced(f.balanced), true);
    assert.equal(isBalanced(f.lopsided), false);
    // The whole argument: one verdict for both.
    assert.equal(oracle(p, f.balanced), f.accepts, `/${p}/ on ${f.balanced}`);
    assert.equal(oracle(p, f.lopsided), f.accepts, `/${p}/ on ${f.lopsided}`);
    assert.equal(backtrack(m, f.lopsided).matched, f.accepts);
    assert.equal(f.wrong, f.accepts ? f.lopsided : f.balanced);
    assert.notEqual(oracle(p, f.wrong), isBalanced(f.wrong), `/${p}/ is wrong about ${f.wrong}`);
    // The counts are within reach of the machine's size: the sets of states had to repeat.
    assert.ok(f.j <= 2 ** Math.min(m.states.length, 30) + 1);
  }
});

test('fool: the cases the lesson and the mission hints name', () => {
  assert.deepEqual(fool(M('a*b*')), { i: 1, j: 2, balanced: 'ab', lopsided: 'aab', accepts: true, wrong: 'aab', states: 5 });
  const listed = fool(M('ab|aabb|aaabbb'));
  assert.deepEqual([listed.i, listed.j, listed.accepts, listed.wrong], [4, 5, false, 'aaaabbbb']);
  // Even counts only: the two runs are two apart, and the lopsided one is accepted.
  assert.deepEqual([fool(M('(aa)*(bb)*')).i, fool(M('(aa)*(bb)*')).j, fool(M('(aa)*(bb)*')).wrong], [2, 4, 'aaaabb']);
  assert.equal(isBalanced(''), false, 'nothing at all is not "some a\'s then as many b\'s"');
  assert.deepEqual(abStrings(3).filter(isBalanced), ['ab']);
  assert.deepEqual(abStrings(SHORT).filter(isBalanced), ['ab', 'aabb', 'aaabbb']);
  assert.equal(abStrings(SHORT).length, 127);
});

test('fool: listing more cases only moves the failure further out', () => {
  for (let k = 1; k <= 8; k++) {
    const p = Array.from({ length: k }, (_, n) => 'a'.repeat(n + 1) + 'b'.repeat(n + 1)).join('|');
    const f = fool(M(p));
    assert.equal(f.wrong, 'a'.repeat(k + 1) + 'b'.repeat(k + 1), `listing up to ${k}`);
  }
});

// ---- The lab's mission ---------------------------------------------------------------------------------------

const done = (s: { lab: RegexLab }) => { let n = 0; for (const st of REGEX_MISSION.steps) { if (!st.done(s)) break; n++; } return n; };

test('mission: played as the hints say, every step ticks in order', () => {
  const s = REGEX_MISSION.setup();
  const shown = s.lab.run('(a|b)*c', 'abbac');
  assert.ok(!('error' in shown));
  assert.equal(done(s), 0, 'running is not yet watching it to the end');
  s.lab.sawEnd(shown);
  assert.equal(done(s), 1);
  const { pattern, text } = optionalAs(17);
  const slow = s.lab.run(pattern, text);
  assert.ok(!('error' in slow));
  assert.equal(slow.back.steps, 1507326);
  assert.equal(slow.follow.steps, 919);
  assert.equal(done(s), 2);
  const first = s.lab.attempt('a*b*');
  assert.ok(!('error' in first));
  assert.equal(first.rightOnShort, false);
  assert.equal(done(s), 3);
  const second = s.lab.attempt('ab|aabb|aaabbb');
  assert.ok(!('error' in second));
  assert.equal(second.rightOnShort, true);
  assert.equal(done(s), 4);
  assert.equal(REGEX_MISSION.steps.length, 4);
  assert.match(explainFooled(first), /After 1 a and after 2 a's, this pattern's machine is in exactly the same set of states\. It has 5 states[\s\S]*"ab" \(balanced\) and "aab" \(not balanced\): it accepts both\. So it is wrong about "aab", which it accepts and should reject\./);
  assert.match(explainFooled(second), /After 4 a's and after 5 a's[\s\S]*it rejects both\. So it is wrong about "aaaabbbb", which it rejects and should accept\./);
});

test('mission: the routes that should not count do not', () => {
  const s = REGEX_MISSION.setup();
  // A plain word has no operator in it; a rejected text is not a match; two characters is not three.
  for (const [p, t] of [['abc', 'abc'], ['a*b', 'aac'], ['a*', 'aa']]) { const r = s.lab.run(p, t); assert.ok(!('error' in r)); s.lab.sawEnd(r); }
  assert.equal(sawMatch(s.lab), false);
  // n = 16 is under a million steps.
  const { pattern, text } = optionalAs(16);
  s.lab.run(pattern, text);
  assert.equal(sawBlowUp(s.lab), false);
  // A pattern that does not even accept the three short balanced strings is not an attempt at the job.
  for (const p of ['ab', 'b*a*', '(ab)*', '']) s.lab.attempt(p);
  assert.equal(sawFooled(s.lab), false);
  // Accepting too much is an attempt, and is not "right on every short string".
  s.lab.attempt('a+b+');
  assert.equal(sawFooled(s.lab), true);
  assert.equal(sawFooledExact(s.lab), false);
  // An unreadable pattern is reported and records nothing.
  const before = s.lab.attempts.length;
  assert.ok('error' in s.lab.attempt('(a'));
  assert.equal(s.lab.attempts.length, before);
  // The giving-up route counts for the blow-up step, as the hint says.
  const big = optionalAs(22);
  const r = s.lab.run(big.pattern, big.text);
  assert.ok(!('error' in r) && r.back.gaveUp);
  assert.equal(sawBlowUp(s.lab), true);
});

// ---- The code mission: write the star ---------------------------------------------------------------------------

const MISSION = LIMITS_A_CODE_MISSIONS['limits-regex-star'];
const SOLUTION = REGEX_STARTER.replace(/    # The pattern is c\* followed by rest\.\n    # This version only ever tries zero copies of c\. Finish it\.\n    return match\(rest, text\)\n/,
  '    if match(rest, text):\n        return True\n    if text != "" and (c == "." or c == text[0]):\n        return match_star(c, rest, text[1:])\n    return False\n');
// A loop in place of recursion: a differently shaped right answer.
const LOOP = REGEX_STARTER.replace(/    # The pattern is c\*[\s\S]*?    return match\(rest, text\)\n/,
  '    while True:\n        if match(rest, text):\n            return True\n        if text == "" or (c != "." and c != text[0]):\n            return False\n        text = text[1:]\n');
// The tempting wrong answer: take every copy there is, then never give one back.
const GREEDY = REGEX_STARTER.replace(/    # The pattern is c\*[\s\S]*?    return match\(rest, text\)\n/,
  '    while text != "" and (c == "." or c == text[0]):\n        text = text[1:]\n    return match(rest, text)\n');
// Another: exactly one copy or none.
const ONCE = REGEX_STARTER.replace(/    # The pattern is c\*[\s\S]*?    return match\(rest, text\)\n/,
  '    if match(rest, text):\n        return True\n    return text != "" and (c == "." or c == text[0]) and match(rest, text[1:])\n');

const play = (src: string, measure = false) => {
  const s = MISSION.setup();
  s.runs.push(runAll(src));
  if (measure) {
    const points = measureGrowth(src, 'slow', [10, 20, 40, 80], (n) => [n]);
    s.growth.push({ src, fn: 'slow', points, shape: classify(points) });
  }
  let n = 0;
  for (const st of MISSION.steps) { if (!st.done(s)) break; n++; }
  return { s, n };
};

test('code mission: it is in the code lab\'s registry under its own id', () => {
  assert.equal(CODE_MISSIONS['limits-regex-star'], MISSION);
  assert.equal(MISSION.id, 'limits-regex-star');
  assert.notEqual(SOLUTION, REGEX_STARTER);
  for (const v of [LOOP, GREEDY, ONCE]) assert.notEqual(v, REGEX_STARTER);
});

test('code mission: every expected answer is what real Python\'s re.fullmatch gives', () => {
  const cases = [...PLAIN_CASES, ...STAR_CASES];
  const program = `import re\nfor p, t in ${JSON.stringify(cases.map((c) => c.args))}:\n    print(re.fullmatch(p, t) is not None)\n`;
  const r = runPython(program);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(r.stdout.trim().split('\n'), cases.map((c) => c.want));
});

test('code mission: the starter runs, prints what the first step says, and passes only step one', () => {
  const { s, n } = play(REGEX_STARTER, true);
  assert.equal(s.runs[0].stdout, 'True True False\nTrue False\n');
  assert.equal(n, 1);
  assert.match(MISSION.steps[1].why!(s), /match\('a\*b', 'aaab'\) returned False; expected True/);
  // And real Python prints the same from the same program.
  assert.equal(runPython(REGEX_STARTER).stdout, s.runs[0].stdout);
});

test('code mission: the intended answer and a differently shaped one both finish it', () => {
  for (const src of [SOLUTION, LOOP]) {
    assert.equal(play(src).n, 2, 'not finished until the growth is measured');
    const { s, n } = play(src, true);
    assert.equal(n, 3);
    assert.equal(s.runs[0].stdout, 'True True False\nTrue True\n');
    assert.equal(runPython(src).stdout, s.runs[0].stdout);
    assert.ok(['quadratic', 'cubic or worse'].includes(s.growth[0].shape), s.growth[0].shape);
    assert.ok(s.growth[0].points.every((p) => p.ops !== null), 'every size finished inside the step budget');
  }
});

test('code mission: the tempting wrong answers print True True and still do not pass', () => {
  for (const [src, failing] of [[GREEDY, /match\('a\*a', 'aaa'\) returned False; expected True/], [ONCE, /match\('a\*b', 'aaab'\) returned False; expected True/]] as const) {
    const { s, n } = play(src, true);
    assert.equal(n, 1);
    assert.match(MISSION.steps[1].why!(s), failing);
  }
  // The greedy one passes both visible examples, which is why the hidden cases exist.
  assert.equal(runAll(GREEDY).stdout, 'True True False\nTrue True\n');
});

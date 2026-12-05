// ---- limits: models of computation (writer limits-a)
// Code-lab missions for the models-of-computation lessons. A step calls the learner's
// function on patterns and texts they never saw, and compares with what real Python's
// re.fullmatch says (tests/limits-a-regex.test.ts checks every `want` below against it), so
// a matcher that handles only the visible examples does not pass.

import type { Mission } from '../missions.ts';
import { checkCases, type GrowthPoint, type GrowthShape, type RunResult } from '../py/lab.ts';

type CodeRun = { runs: RunResult[]; growth: { src: string; fn: string; points: GrowthPoint[]; shape: GrowthShape }[] };
type CodeMission = Mission<CodeRun> & { starter?: string; stdin?: string[]; given?: string };
const blank = (): CodeRun => ({ runs: [], growth: [] });
const last = (s: CodeRun) => s.runs.at(-1);
const passes = (s: CodeRun, fn: string, cases: { args: unknown[]; want: string }[]) => { const r = last(s); return !!r && checkCases(r, fn, cases).ok; };
const why = (s: CodeRun, fn: string, cases: { args: unknown[]; want: string }[]) => { const r = last(s); return r ? checkCases(r, fn, cases).why : 'Press Run first.'; };

/** What the starter already gets right: letters and the dot. A finished matcher must not break them. */
export const PLAIN_CASES = [
  { args: ['cat', 'cat'], want: 'True' },
  { args: ['c.t', 'cut'], want: 'True' },
  { args: ['cat', 'cart'], want: 'False' },
  { args: ['cat', 'ca'], want: 'False' },
  { args: ['', ''], want: 'True' },
  { args: ['...', 'ab'], want: 'False' },
];
/** The star. "a*a" and ".*c" are here because a matcher that grabs every copy and never gives one back fails them. */
export const STAR_CASES = [
  { args: ['a*b', 'b'], want: 'True' },
  { args: ['a*b', 'aaab'], want: 'True' },
  { args: ['a*b', 'aaac'], want: 'False' },
  { args: ['a*', ''], want: 'True' },
  { args: ['a*', 'aaaa'], want: 'True' },
  { args: ['a*', 'aab'], want: 'False' },
  { args: ['a*a', 'aaa'], want: 'True' },
  { args: ['.*c', 'abcabc'], want: 'True' },
  { args: ['.*c', 'abcab'], want: 'False' },
  { args: ['ab*c', 'ac'], want: 'True' },
  { args: ['a*b*', 'aabbb'], want: 'True' },
  { args: ['a*b*', 'aba'], want: 'False' },
  { args: ['x.*y.*z', 'xaybzcz'], want: 'True' },
  { args: ['.*.*=.*', 'x=x'], want: 'True' },
  { args: ['.*.*=.*', 'xxx'], want: 'False' },
];

export const REGEX_STARTER = `def match(pattern, text):
    # Does the whole text match the whole pattern?
    if pattern == "":
        return text == ""
    if len(pattern) >= 2 and pattern[1] == "*":
        return match_star(pattern[0], pattern[2:], text)
    if text != "" and (pattern[0] == "." or pattern[0] == text[0]):
        return match(pattern[1:], text[1:])
    return False

def match_star(c, rest, text):
    # The pattern is c* followed by rest.
    # This version only ever tries zero copies of c. Finish it.
    return match(rest, text)

def slow(n):
    return match(".*.*=.*", "x" * n)

print(match("cat", "cat"), match("c.t", "cut"), match("cat", "cart"))
print(match("a*b", "b"), match("a*b", "aaab"))
`;

const bad = new Set<GrowthShape>(['quadratic', 'cubic or worse', 'exponential or worse']);

export const LIMITS_A_CODE_MISSIONS: Record<string, CodeMission> = {
  'limits-regex-star': {
    id: 'limits-regex-star', title: 'Write the star', xp: 70, setup: blank, starter: REGEX_STARTER,
    steps: [
      { text: 'Run it. Letters and the dot already work. The last line should say True True, and it does not', hint: 'Press Run and compare the two lines of output', done: (s) => s.runs.some((r) => r.status === 'done') },
      { text: 'Finish match_star, so that c* can stand for no copies of c, or one, or as many as it takes', hint: 'First try the rest of the pattern here: if match(rest, text) is True, return True. Otherwise, if the text starts with a character that c matches, drop that character and call match_star again. Otherwise return False', done: (s) => passes(s, 'match', PLAIN_CASES) && passes(s, 'match', STAR_CASES), why: (s) => why(s, 'match', [...PLAIN_CASES, ...STAR_CASES]) },
      { text: 'Now measure your own engine on the pattern from the outage. Press Measure growth: it times slow(n), which matches .*.*=.* against n x\'s with no = among them', hint: 'Press Measure growth and read what happens to the steps each time n doubles', done: (s) => { const g = s.growth.at(-1); return !!g && bad.has(g.shape) && passes(s, 'match', STAR_CASES) && last(s)!.src === g.src; } },
    ],
    debrief: 'You wrote a regular-expression engine, and it has the fault that took a large part of the web offline for 27 minutes. Your match_star tries a number of copies, and when the rest of the pattern fails it comes back and tries another: that is backtracking. With one star that costs little. With two stars in front of a character that never arrives, every split of the text between the two has to be tried before the answer can be "no", so doubling the text far more than doubles the work. The engine is correct. It is the method that does not scale, and the lab below runs the same patterns a different way.',
  },
};

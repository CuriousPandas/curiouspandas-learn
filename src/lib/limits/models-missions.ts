// ---- limits: models of computation (writer limits-a)
// The missions of the five models-of-computation labs. Each step reads what the lab was
// really made to do, never the words typed, so any route that does the thing counts. Each is
// played to the end in tests/limits-a-*.test.ts, along with the tempting wrong answers.

import type { Mission } from '../missions.ts';
import { AutomatonLab, explainCheck, lastCheck } from './automata.ts';
import { RegexLab, sawBlowUp, sawFooled, sawFooledExact, sawMatch } from './regex.ts';

export type AutomatonState = { lab: AutomatonLab };

const whyNot = (target: string) => (s: AutomatonState) => {
  const c = lastCheck(s.lab, target);
  return c && !c.ok ? explainCheck(c) : '';
};

export const AUTOMATON_MISSION: Mission<AutomatonState> = {
  id: 'limits-automata-build', title: 'Build machines that only remember a state', xp: 70,
  setup: () => ({ lab: new AutomatonLab() }),
  steps: [
    { text: 'The lab opens on a finished machine for "an even number of 1s". Run it on an input of at least three symbols and follow the state after each one', hint: 'Type 10110 in the input box and press Run, or press Step five times', done: (s) => s.lab.seen.has('ran-built') },
    { text: 'Choose "Ends in 01" and build a machine for it. Press Check: it passes only when no string of any length tells your machine from a correct one', hint: 'Three states. q0: nothing useful yet. q1: the last symbol was 0. q2: the last two were 01, and it accepts. From q2 a 0 goes to q1, not back to q0', done: (s) => s.lab.seen.has('built:ends-01'), why: whyNot('ends-01') },
    { text: 'Choose "Never two 1s in a row" and build it. This one needs a state the machine can never leave', hint: 'q0: last symbol was not a 1. q1: last symbol was a 1. q2: two 1s in a row have happened, and both moves loop back to q2. q0 and q1 accept', done: (s) => s.lab.seen.has('built:no-11'), why: whyNot('no-11') },
    { text: 'In the guessing machine below, run an input that leaves it holding three or more states at once', hint: 'With "3rd from the end", try 111', done: (s) => s.lab.seen.has('nfa-three') },
    { text: 'Convert the "3rd from the end" guessing machine into an ordinary one and count its states. Then do the same for "5th from the end"', hint: 'Set the position to 3 and press Convert, then set it to 5 and press Convert', done: (s) => s.lab.seen.has('converted:3') && s.lab.seen.has('converted:5') },
  ],
  debrief: 'Each state you made was one fact about everything read so far, and it was the only thing the machine kept: "the last symbol was 0", "two 1s have already happened". The check was not a sample of test strings. It walked every pair of states your machine and a correct one can be in together, which settles every string of every length. The guessing machine looked more powerful, and it is not: tracking the set of states it could be in is an ordinary machine again. What it bought was size. Six states for "5th from the end" became 32, because an ordinary machine has to remember all of the last five symbols, and there are 2 x 2 x 2 x 2 x 2 ways those can be.',
};

export type RegexState = { lab: RegexLab };

export const REGEX_MISSION: Mission<RegexState> = {
  id: 'limits-regex-lab', title: 'One pass, and the pattern nobody can write', xp: 70,
  setup: () => ({ lab: new RegexLab() }),
  steps: [
    { text: 'Match a pattern that uses a star, a plus, a question mark or a bar against a text of three or more characters that it accepts. Step to the end and watch where the fingers sit', hint: 'Pattern (a|b)*c, text abbac, then press Step until the text runs out', done: (s) => sawMatch(s.lab) },
    { text: 'Load the slow example and raise n until the backtracking engine needs more than a million steps. Read what the other engine needed for the same job', hint: 'Set n to 17 or 18 and press Load the slow example. From 19 up the backtracking engine gives up at its limit, which counts too', done: (s) => sawBlowUp(s.lab) },
    { text: 'Now the impossible job: a pattern that accepts some a\'s followed by exactly as many b\'s, and nothing else. Write one that at least accepts ab, aabb and aaabbb, and press Find the string it gets wrong', hint: 'a*b* accepts all three. So does ab|aabb|aaabbb', done: (s) => sawFooled(s.lab) },
    { text: 'Try to beat it: a pattern that is right about every string of a\'s and b\'s up to six characters. Then press the button again', hint: 'ab|aabb|aaabbb is right on all 127 of them', done: (s) => sawFooledExact(s.lab) },
  ],
  debrief: 'The first engine you met backs up and tries again. The second moves a set of fingers along the pattern and never backs up, so its work for each character of the text is bounded by the pattern\'s size. On most patterns you would not notice a difference. On the wrong pattern it is the difference between a thousand steps and millions. Then the limit that no engine can fix. A pattern is a finite machine, and "exactly as many b\'s as there were a\'s" needs a count that can grow without bound. Whatever you wrote, some two different counts of a\'s left it in the same condition, and from there it had to treat a balanced string and a lopsided one alike. Listing more cases only moved the failure further out.',
};

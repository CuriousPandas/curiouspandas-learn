// ---- limits: models of computation (writer limits-a)
// The missions of the five models-of-computation labs. Each step reads what the lab was
// really made to do, never the words typed, so any route that does the thing counts. Each is
// played to the end in tests/limits-a-*.test.ts, along with the tempting wrong answers.

import type { Mission } from '../missions.ts';
import { AutomatonLab, explainCheck, lastCheck } from './automata.ts';
import { GrammarLab } from './grammar.ts';
import { LambdaLab, sawFalse, sawFive, sawForEver, sawOrderMatter, wroteOr } from './lambda.ts';
import { TuringLab } from './turing.ts';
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

export type GrammarState = { lab: GrammarLab };

export const GRAMMAR_MISSION: Mission<GrammarState> = {
  id: 'limits-grammar-lab', title: 'One string, two meanings, and a stack', xp: 70,
  setup: () => ({ lab: new GrammarLab() }),
  steps: [
    { text: 'With the brackets grammar, parse a balanced string of six or more brackets that nests at least two deep. Read its one tree', hint: 'Choose "Balanced brackets", type (()()) and press Parse', done: (s) => s.lab.seen.has('one-tree-brackets') },
    { text: 'Choose "Subtraction, as first written" and parse a subtraction of three numbers. Find two trees that give different answers', hint: '8-3-2', done: (s) => s.lab.seen.has('two-values') },
    { text: 'Rewrite that grammar so every subtraction has exactly one tree, and 8-3-2 comes to 3. Press Check my subtraction grammar', hint: 'Let only the left side repeat: E -> E - digit | digit', done: (s) => s.lab.seen.has('repaired'), why: (s) => (s.lab.repair && !s.lab.repair.ok ? s.lab.repair.why : '') },
    { text: 'Choose "Some a\'s, then as many b\'s" and run the stack machine on a string of six or more symbols that it accepts. Watch the stack remember the a\'s', hint: 'aaabbb, then press Run the stack machine', done: (s) => s.lab.seen.has('stack-accepted') },
    { text: 'Now give the stack machine your repaired subtraction grammar, and read why it cannot start', hint: 'Put E -> E - digit | digit in the grammar box, 8-3-2 in the text box, and press Run the stack machine', done: (s) => s.lab.seen.has('conflict') },
  ],
  debrief: 'A grammar builds a tree, and the tree is the meaning. The first subtraction grammar gave 8-3-2 two trees, one worth 3 and one worth 7, so a program reading with it would have had to pick. You repaired it by letting only one side repeat, which is how real language definitions settle the question. The stack machine then did what no finite automaton could: each a it read left a b waiting on the stack, so the stack was the count. And your repaired grammar, correct as it is, stopped that machine before it began, because a rule that starts with its own name gives a machine that looks one symbol ahead nothing to choose by. That is why the parser in the tiny compiler lesson used a loop for its minus signs.',
};

export type TuringState = { lab: TuringLab };

export const TURING_MISSION: Mission<TuringState> = {
  id: 'limits-turing-lab', title: 'A tape, a head and a table', xp: 80,
  setup: () => ({ lab: new TuringLab() }),
  steps: [
    { text: 'The lab opens on a machine that adds one to a binary number. Run it on 1011 and read the tape when it halts', hint: 'Press Run, or press Step to watch the head walk right and then carry back', done: (s) => s.lab.seen.has('added') },
    { text: 'Now run it on a number made only of 1s, and read why it stops', hint: 'Input 111, then Run', done: (s) => s.lab.seen.has('missing-rule') },
    { text: 'Add the one rule it lacks, then press Check my adding machine: it has to be right on every number of up to 10 digits, and on a sample of longer ones', hint: 'The carry has run off the left end onto a blank square. Write a 1 there and accept: carry _ -> 1 S accept', done: (s) => s.lab.seen.has('add-fixed'), why: (s) => (s.lab.check && !s.lab.check.ok ? s.lab.check.why : '') },
    { text: 'Load "Writes 1s for ever" and run it. Read exactly what the lab claims about it, and what it does not claim', hint: 'Choose it from the list and press Run', done: (s) => s.lab.seen.has('budget') },
    { text: 'Load "Back and forth for ever" and run it. This time the lab can say more. Read why', hint: 'Choose it from the list and press Run', done: (s) => s.lab.seen.has('loop') },
    { text: 'Load the machine for equal numbers of a\'s, b\'s and c\'s, the job one stack could not do. Run it on a string of five or more symbols that it accepts, and on one with a c that it rejects', hint: 'aabbcc is accepted. aabbc is rejected', done: (s) => s.lab.seen.has('three-yes') && s.lab.seen.has('three-no') },
  ],
  debrief: 'Everything this machine did was one kind of step: look at one square, and from that and the state, write a symbol, move one square and change state. Adding, comparing three counts and running for ever all came out of tables of such steps. Two of your runs did not end by themselves, and the lab treated them differently for a reason. The machine that went back and forth returned to a configuration it had already been in, so its future was settled: it can only repeat. The machine that kept writing never repeated, so all the lab could honestly report was that it had stopped watching. Telling those two cases apart for every machine is the subject of a later lesson, and the answer there is that no program can.',
};

export type LambdaState = { lab: LambdaLab };

export const LAMBDA_MISSION: Mission<LambdaState> = {
  id: 'limits-lambda-lab', title: 'Compute by substituting', xp: 80,
  setup: () => ({ lab: new LambdaLab() }),
  steps: [
    { text: 'Reduce NOT TRUE to the end and read what is left. There are no truth values in this lab: follow how a function ends up choosing', hint: 'Type NOT TRUE and press Step until it stops, or press Run', done: (s) => sawFalse(s.lab), why: (s) => orderHint(s.lab) },
    { text: 'Add 2 and 3 without any numbers: reduce a term whose answer is the numeral 5', hint: 'PLUS 2 3', done: (s) => sawFive(s.lab) },
    { text: 'Run OMEGA, a term that rewrites to itself. Read what the lab says, and what it does not say', hint: 'Type OMEGA and press Run', done: (s) => sawForEver(s.lab) },
    { text: 'Reduce (λx. y) OMEGA with "arguments first", then the very same term with "outermost first". One of them never needed the argument', hint: 'Type (\\x. y) OMEGA, choose Arguments first and press Run. Then choose Outermost first and press Run again', done: (s) => sawOrderMatter(s.lab) },
    { text: 'Write OR yourself, as a term that takes two of this lab\'s truth values. Press Check my OR', hint: 'TRUE picks its first argument and FALSE its second. If a is TRUE the answer is TRUE already, and otherwise it is whatever b is: λa. λb. a TRUE b', done: (s) => wroteOr(s.lab), why: (s) => (s.lab.or && !s.lab.or.ok ? s.lab.or.why : '') },
  ],
  debrief: 'Every step you watched was the same step: find a function applied to an argument, and put the argument in wherever the function\'s variable stood. There were no numbers in the machine, no true or false, no if. TRUE is a function that keeps its first argument, a number is a function that applies something that many times, and adding is fitting two of those together. Which part you rewrite first never changed an answer, but it did decide whether you got one: taking the outermost part first threw the endless argument away unread, and working on arguments first never came back. Your OR was checked on all four inputs it can have, which is all there is to know about it.',
};

/** The first step is easy to do in a way that does not count: say which. */
function orderHint(lab: LambdaLab): string {
  const last = lab.runs.at(-1);
  if (!last || sawFalse(lab)) return '';
  if (last.run.how !== 'normal-form') return 'That one did not reach an end, so there is nothing to read yet.';
  return '';
}

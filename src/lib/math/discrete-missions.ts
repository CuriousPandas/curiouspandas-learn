// ---- math: discrete maths (writer math-a)
// The missions of the five discrete-maths labs. Each step reads what the lab was really
// made to show, never the words typed, so any route that does the thing counts. Each is
// played to the end in tests/math-a-*.test.ts, along with the tempting wrong answers.

import type { Mission } from '../missions.ts';
import { sawAsNotOr, sawContrapositive, sawConverseDiffers, sawImpliesTable, sawNegation, type TruthState } from './logic.ts';
import { RelationLab } from './sets.ts';
import { allVerdictsRight, blankProof, sawEulerBreak, sawEulerHold, sawFermatBreak, type ProofState } from './proof.ts';
import { sawPick, TARGETS, type CountingState } from './counting.ts';
import { sawHours, sawInverse, sawLastDigit, sawNoInverse, type ModState } from './modular.ts';

export const TRUTH_MISSION: Mission<TruthState> = {
  id: 'math-logic-implies', title: 'Find what implies really says', xp: 60,
  setup: () => ({ shown: [] }),
  steps: [
    { text: 'Build the table for p implies q, and find its one false row', hint: 'Type p implies q in the first box and press Compare', done: sawImpliesTable },
    { text: 'Test the tempting belief: is p implies q the same as q implies p? Compare them and read the rows that differ', hint: 'First box: p implies q. Second box: q implies p', done: sawConverseDiffers },
    { text: 'Write a formula using only not and or that matches p implies q on every row', hint: 'It is false only when p is true and q is false. Try not p or q', done: sawAsNotOr },
    { text: 'Now the one that does say the same thing: swap the two sides and negate both', hint: 'Second box: not q implies not p', done: sawContrapositive },
    { text: 'What does it take for p implies q to be broken? Put not (p implies q) in one box, and match it using only and and not', hint: 'Second box: p and not q', done: sawNegation },
  ],
  debrief: 'An implication makes one promise: when p is true, q is true. So only one row can break it, p true with q false, and that row is its whole negation: p and not q. When p is false the promise was never tested, and logic counts an untested promise as kept. Turning it round gives the converse, which is a different claim, and mixing the two up is the commonest mistake in reasoning. Turning it round and negating both sides gives the contrapositive, which is the same claim in other words. You checked each of those by trying every row, which is a proof: with two variables there are only four cases, and you looked at all of them.',
};

export type RelationState = { lab: RelationLab };
export const RELATION_MISSION: Mission<RelationState> = {
  id: 'math-sets-relations', title: 'Build relations to order', xp: 60,
  setup: () => ({ lab: new RelationLab() }),
  steps: [
    { text: 'On the relation grid, build a relation that is reflexive and symmetric but not transitive', hint: 'Tick the whole diagonal, then (1, 2), (2, 1), (2, 3) and (3, 2). 1 reaches 2 and 2 reaches 3, and (1, 3) is missing', done: (s) => s.lab.seen.has('reflexive-symmetric-not-transitive') },
    { text: 'Repair it into an equivalence relation that sorts the four numbers into exactly two groups', hint: 'Keep the diagonal. Tick every pair inside {1, 2} and inside {3, 4}, and nothing between them', done: (s) => s.lab.seen.has('two-classes') },
    { text: 'Clear it and build an order, like "is at most": reflexive, antisymmetric and transitive, with at least one pair off the diagonal', hint: 'Tick (a, b) whenever a is at most b: the diagonal and everything above it', done: (s) => s.lab.seen.has('order') },
    { text: 'On the function grid, with 4 outputs, build a function that is one-to-one. Read why it cannot be onto', hint: 'One tick in each row, each in a different column', done: (s) => s.lab.seen.has('injective-not-onto') },
    { text: 'Change to 2 outputs and build a function that is onto. Read why it cannot be one-to-one', hint: 'One tick in each row, using both columns', done: (s) => s.lab.seen.has('onto-not-injective') },
    { text: 'Change to 3 outputs and build a bijection: one-to-one and onto at once', hint: 'One tick in each row and one in each column', done: (s) => s.lab.seen.has('bijection') },
  ],
  debrief: 'A relation is only a set of pairs, and the properties are questions about which pairs are in it. Three of them together, reflexive, symmetric and transitive, are exactly what it takes to sort a set into groups with nothing left over and nothing in two groups. Swap symmetric for antisymmetric and you get an order instead. A function is a relation with a rule: one tick in every row. Whether it can be one-to-one or onto was settled before you ticked anything, by the sizes of the two sets, and a bijection needs them equal. That is why pairing things off is a way to compare sizes without counting.',
};

export const PROOF_MISSION: Mission<ProofState> = {
  id: 'math-proof-claims', title: 'Evidence is not proof', xp: 70,
  setup: blankProof,
  steps: [
    { text: 'Test "n² + n + 41 is prime" on every n from 0 up to somewhere between 20 and 39', hint: 'Choose the first claim, set "test up to" to 39 and press Test', done: sawEulerHold },
    { text: 'Forty passes in a row. Now test one further', hint: 'Set "test up to" to 40', done: sawEulerBreak },
    { text: 'Find where "2^(2^n) + 1 is prime" breaks', hint: 'Choose the second claim and test up to 5', done: sawFermatBreak },
    { text: 'On the induction bench, give the right verdict on all three formulas for 1 + 2 + ... + n', hint: 'A proof by induction needs both halves. A formula with a working step and a failed base is not proved, however good its step looks', done: allVerdictsRight },
  ],
  debrief: 'Checking cases can only ever do one of two things: find a counterexample, which settles the claim as false, or fail to find one, which settles nothing. Euler\'s polynomial passes 40 times and then fails. An induction proof is a different kind of thing. The base case is one check. The step is an argument about every k at once, which is why the bench could show it as algebra: for n(n + 1)/2 + 1 the step is flawless, and every value is wrong, because nothing ever got it started. And n² − n + 1 is right at 1 and at 2, with a step that is false. You need both halves, and then you have every number, with no case left to test.',
};

export const COUNTING_MISSION: Mission<CountingState> = {
  id: 'math-counting-dials', title: 'Two questions, four answers', xp: 60,
  setup: () => ({ seen: [] }),
  steps: [
    { text: 'A 4-digit PIN: each digit is any of 0 to 9. Set the lab up to count them', hint: 'n = 10, k = 4. Order matters (1234 is not 4321), and a digit may repeat', done: (s) => sawPick(s, TARGETS.pin) },
    { text: 'Gold, silver and bronze among 8 runners. How many possible podiums?', hint: 'n = 8, k = 3. Order matters, and nobody wins two medals', done: (s) => sawPick(s, TARGETS.podium) },
    { text: 'Now pick a team of 3 from the same 8, with no medals. How many teams?', hint: 'Same n and k. Untick "order matters", and compare the two counts', done: (s) => sawPick(s, TARGETS.team) },
    { text: 'A hand of 5 cards from a pack of 52. Too many to list: count them anyway', hint: 'n = 52, k = 5. Order does not matter and no card repeats', done: (s) => sawPick(s, TARGETS.hand) },
  ],
  debrief: 'Every answer came from two questions: does the order matter, and may a thing be picked twice? The PIN says yes to both, so it is ten choices four times over: 10,000. The podium cannot repeat a runner, so the choices shrink: 8 × 7 × 6 = 336. The team is the podium with the order thrown away. Each team of three can stand on a podium in 3 × 2 × 1 = 6 ways, so there are 336 ÷ 6 = 56 teams. The card hand is the same sum with bigger numbers: 2,598,960, counted without listing a single hand. For the small ones the lab did list them all, and the list was as long as the formula said.',
};

export const MOD_MISSION: Mission<ModState> = {
  id: 'math-mod-clock', title: 'Round the clock', xp: 60,
  setup: () => ({ calcs: [] }),
  steps: [
    { text: 'It is 9 o\'clock. What will a 12-hour clock show in 100 hours?', hint: 'Clock size 12, operation add, 9 and 100', done: sawHours },
    { text: 'On a clock of 26, multiplying by 7 scrambles the numbers. Find the number that undoes it: 7 times what lands on 1?', hint: 'Clock size 26, operation times, first number 7. The row under the clock shows every product: look for the 1', done: sawInverse },
    { text: 'Still on 26: find a multiplier that cannot be undone, and read why', hint: 'Try times 2, or times 13. No product ever lands on 1', done: sawNoInverse },
    { text: 'What is the last digit of 7^2026? Nobody can write that number out, and you do not need to', hint: 'The last digit is the remainder on dividing by 10. Clock size 10, operation power, 7 and 2026', done: sawLastDigit },
  ],
  debrief: 'On a clock, only the remainder matters, and you may take it whenever you like: before adding, after multiplying, at every step of a power. That is why 7^2026 was easy. Its last digits run 7, 9, 3, 1 and repeat, and 2026 leaves 2 when divided by 4, so the answer is the second in the cycle: 9. Multiplying by 7 on a clock of 26 can be undone, by 15, because 7 and 26 share no factor. Multiplying by 2 cannot, because 2 and 26 share the factor 2, so two different numbers land in the same place and nothing can pull them apart again. The cipher and key-exchange lessons planned for the Security Foundations trail will lean on both facts: powers that are quick to compute, and multiplications that can be undone only when no factor is shared.',
};

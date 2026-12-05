// Missions for the probability and statistics lessons of the Maths trail. Every step reads
// what the lab actually showed or drew, so any route that really does the thing counts, and
// the tempting wrong route for each step is named in a comment and played in
// tests/math-b-missions.test.ts.

import type { Mission } from '../missions.ts';
import { ChanceLab, sawBigRun, sawEvidence, sawExclusive, sawIndependent } from './prob.ts';
import { BayesLab, sawBaseRateFix, sawHeadline, sawRetest, sawSpecificityFix, sawTown } from './bayes.ts';
import { ShapeLab, sawBell, sawCard, sawFewDice, sawLopsided, sawManyDice } from './dist.ts';
import { DataLab, sawMeanDragged, sawMedianMoved, sawSpreadSplit } from './stats.ts';
import { ABLab, sawAA, sawPeeking, sawPowered, sawStrip, sawUnderpowered } from './inference.ts';
import { RegressionLab, choseHonestly, sawCloseFit, sawEveryDegree, sawQuartet } from './regression.ts';

export const CHANCE_MISSION: Mission<{ lab: ChanceLab }> = {
  id: 'math-chance-lab', title: 'Does knowing B change A?', xp: 60,
  setup: () => ({ lab: new ChanceLab() }),
  steps: [
    { text: 'Find an A and a B where learning that B happened makes A more likely', hint: 'A: Sum is 10 or more. B: First die is 6', done: (s) => sawEvidence(s.lab), why: () => 'Read the "A given B" row. It has to be bigger than the "A" row.' },
    // The tempting belief: "they have nothing in common, so they're independent".
    { text: 'Find two events that can never both happen, and read whether they are independent', hint: 'A: Sum is 7. B: A double', done: (s) => sawExclusive(s.lab), why: () => 'You need two events with no outcome in common: the "A and B" row reads 0/36. An impossible event like "Sum is 13" doesn\'t count.' },
    { text: 'Find two events that really are independent', hint: 'A: Sum is 7. B: First die is 6', done: (s) => sawIndependent(s.lab), why: () => 'Independent means P(A and B) equals P(A) × P(B) exactly. Events that can\'t both happen fail this, and so does an event paired with itself.' },
    { text: 'With that independent pair showing, roll at least 1,000 times and compare the counts with the exact fractions', hint: 'Pick 1,000 or 10,000 rolls, then Roll', done: (s) => sawBigRun(s.lab), why: () => 'Roll 1,000 times or more while an independent pair is selected.' },
  ],
  debrief: 'You never needed a formula sheet. You counted outcomes: how many are in A, how many in B, how many in both. Conditioning on B throws away every outcome outside B and counts again inside what is left. Independence is the special case where that changes nothing. Events that exclude each other are not independent: one happening tells you the other certainly didn\'t. And the dice you rolled landed near the exact fractions, not on them, which is what a random run does.',
};

export const BAYES_MISSION: Mission<{ lab: BayesLab }> = {
  id: 'math-bayes-lab', title: 'What a positive result is worth', xp: 70,
  setup: () => ({ lab: new BayesLab() }),
  steps: [
    { text: 'Set up the headline test: 1 person in 1,000 has the condition, sensitivity 99%, specificity 99%. Read the chance that a positive is real', hint: 'How common: 1 in 1,000. Sensitivity: 99%. Specificity: 99%', done: (s) => sawHeadline(s.lab) },
    { text: 'Keep the test at 99% and 99%. Change only who gets tested until a positive is at least 50% likely to be real', hint: 'How common: 1 in 100, or more', done: (s) => sawBaseRateFix(s.lab), why: () => 'Leave sensitivity and specificity at 99% and raise how common the condition is among the people tested.' },
    // The tempting fix: push sensitivity to 100%. It catches every case and barely moves the answer.
    // The text says "sensitivity alone", not "only one of its two numbers": sensitivity 100% with
    // specificity 99.9% also passes (50.03%) where 99.9% alone does not (49.77%), and a learner
    // on that route needed both numbers.
    { text: 'Back to 1 in 1,000. Improve the test until a positive is more likely real than not. Sensitivity alone can\'t get you there', hint: 'Specificity: 99.99%', done: (s) => sawSpecificityFix(s.lab), why: (s) => (s.lab.prev !== '1000' ? 'Set how common it is back to 1 in 1,000.' : s.lab.sens === '100' && s.lab.spec === '99' ? 'Sensitivity 100% catches every real case, and the positives are still nearly all false alarms. Look at where the false alarms come from.' : 'Count the false alarms in the table. Which number of the test controls them?') },
    { text: 'Set 1 in 1,000, 99% and 99% again, and test the positives a second time', hint: 'Press "Test the positives again"', done: (s) => sawRetest(s.lab), why: () => 'With 1 in 1,000, 99% and 99% selected, press "Test the positives again".' },
    { text: 'Still on that test, draw a random town of 100,000 people and compare it with the exact table', hint: 'Press "Draw a town"', done: (s) => sawTown(s.lab), why: () => 'With 1 in 1,000, 99% and 99% selected, press "Draw a town".' },
  ],
  debrief: 'A positive result has two sources: the few people who have the condition, nearly all of whom test positive, and the many who don\'t, a small share of whom test positive anyway. When the condition is rare, the second group is bigger. That is the whole of Bayes\' rule, and it is why the same test is close to useless for screening everyone and good for people who already have a reason to be tested. Sensitivity alone could not rescue it because sensitivity only acts on the small group. The second test helped because, after one positive, the person is no longer 1 in 1,000: the first result became the new starting point. That step assumed the two results are independent once you know the truth, which a real test may not honour.',
};

export const SHAPE_MISSION: Mission<{ lab: ShapeLab }> = {
  id: 'math-rv-lab', title: 'Watch the average settle', xp: 60,
  setup: () => ({ lab: new ShapeLab() }),
  steps: [
    { text: 'Roll one fair die 100 times and read the average of your rolls against the expected value', hint: 'One fair die, average of 1, 100 samples, Draw', done: (s) => sawFewDice(s.lab) },
    { text: 'Now 10,000 rolls. Read how far the average is from 3.5 this time', hint: 'Samples: 10,000, then Draw', done: (s) => sawManyDice(s.lab) },
    { text: 'Switch to "Rolls until a 6", still one value per sample, 1,000 samples or more. Look at the shape', hint: 'Rolls until a 6, average of 1, 1,000 samples', done: (s) => sawLopsided(s.lab) },
    { text: 'Same lopsided variable, but make each sample the average of 30 values. Look at the shape again', hint: 'Average of: 30, then Draw', done: (s) => sawBell(s.lab), why: () => 'Choose "Rolls until a 6", set "Average of" to 30 or more, with at least 1,000 samples.' },
    { text: 'Buy 10,000 scratch cards, one per sample, and read what a card is worth on average', hint: 'A scratch card, average of 1, 10,000 samples', done: (s) => sawCard(s.lab) },
  ],
  debrief: 'Three things happened. The average of your die rolls closed in on 3.5 as you rolled more: that is the law of large numbers, and 3.5 is a number no single roll can show. "Rolls until a 6" is lopsided, yet averages of 30 of them piled up in a bell shape around 6: that is the central limit theorem, and it is why the normal curve turns up wherever many small independent effects are added. And the scratch card showed what expected value is for: nine cards in ten lose 1, a few win, and over many cards the average per card heads for one fixed negative number. Nothing here says what your next card will do.',
};

export const DATA_MISSION: Mission<{ lab: DataLab }> = {
  id: 'math-data-lab', title: 'Break the average', xp: 60,
  setup: () => ({ lab: new DataLab() }),
  steps: [
    { text: 'On the salaries, add one new salary so large that at least 9 people in 10 earn less than the mean', hint: 'Add 1000000', done: (s) => sawMeanDragged(s.lab), why: (s) => (s.lab.dataset !== 'salaries' ? 'Switch to the salaries.' : s.lab.added.length > 1 ? 'Do it with a single added value: press "Remove all added" and add one.' : 'Add one value, and make it big.') },
    // The tempting belief: a big enough value moves any summary. It cannot move the median far.
    { text: 'Now move the median by more than 10%. Count how many values you have to add', hint: 'Add 1000000 four times', done: (s) => sawMedianMoved(s.lab), why: (s) => { const n = s.lab.now(), b = s.lab.base(); return s.lab.dataset !== 'salaries' ? 'Switch to the salaries.' : `The median is ${Math.round(n.median).toLocaleString('en-GB')}, which is ${(Math.abs(n.median - b.median) / b.median * 100).toFixed(1)}% away from where it started. Making your value bigger won't help. Adding more of them will.`; } },
    { text: 'Switch to the page load times. Add one value that at least doubles the standard deviation, and read what the IQR did', hint: 'Add 60000', done: (s) => sawSpreadSplit(s.lab), why: (s) => (s.lab.dataset !== 'loads' ? 'Switch to the page load times.' : s.lab.added.length > 1 ? 'Do it with a single added value: press "Remove all added" and add one.' : 'Add one value, and make it very large: a request that hung for a minute, say.') },
  ],
  debrief: 'The mean and the standard deviation use every value at its full size, so one extreme value can move them as far as you like. The median and the interquartile range only use the order of the values, so one extreme value moves them by at most one place in the queue. Neither kind is the right one. A mean answers "what is the total, shared out equally?", which is what a payroll budget needs. A median answers "what does the one in the middle get?", which is what "a typical salary" means. The lie is in reporting one when the listener hears the other.',
};

export const AB_MISSION: Mission<{ lab: ABLab }> = {
  id: 'math-ab-lab', title: 'Fool yourself, then stop', xp: 80,
  setup: () => ({ lab: new ABLab() }),
  steps: [
    { text: 'Make page B identical to page A (both 10%) and run 1,000 experiments. Count how many found a "significant" difference that isn\'t there', hint: 'B converts at: 10%. Check results: only at the end. Run 1,000 experiments', done: (s) => sawAA(s.lab), why: () => 'Set B to 10%, choose "only at the end", and press "Run 1,000 experiments".' },
    { text: 'Same identical pages, but now check the results 10 times along the way and stop the first time p is under 0.05', hint: 'Check results: 10 times, stop when significant', done: (s) => sawPeeking(s.lab), why: () => 'Keep B at 10% and switch "Check results" to 10 times.' },
    { text: 'Give B a real edge, 12% against 10%, with 1,000 visitors per page and no peeking. Read how often the experiment finds it', hint: 'B converts at: 12%. Visitors: 1,000. Only at the end', done: (s) => sawUnderpowered(s.lab), why: () => 'Run 1,000 experiments, with no peeking, where B really is better and the test still misses it more than half the time.' },
    { text: 'Change the experiment so that it finds a real difference at least 80% of the time, still without peeking', hint: 'Visitors: 5,000', done: (s) => sawPowered(s.lab), why: () => 'More visitors, or a bigger real difference. Peeking doesn\'t count: it buys its extra "wins" with false alarms.' },
    { text: 'Draw 100 confidence intervals for page A\'s rate and count how many miss the true 10%', hint: 'Press "Draw 100 intervals"', done: (s) => sawStrip(s.lab) },
  ],
  debrief: 'With identical pages, about 1 experiment in 20 still came out "significant". That is what the 0.05 threshold means: it is the rate of false alarms you agreed to, when there is nothing to find and you look once. Looking ten times and stopping at the first good-looking result broke that agreement, and the false alarms rose to nearly 1 in 5. In the other direction, a real improvement went unnoticed most of the time until the sample was big enough: a result that isn\'t significant is not evidence of no effect. And most of your 100 intervals contained the true rate, while a few missed it. The lab\'s "exact" line gives the long-run share for the sample size you chose: close to 95%, and under it when the sample is small. The 95% describes the method across many experiments. Any one interval either contains the truth or doesn\'t, and you don\'t get to know which.',
};

export const REGRESSION_MISSION: Mission<{ lab: RegressionLab }> = {
  id: 'math-regression-lab', title: 'Fit it, then doubt it', xp: 70,
  setup: () => ({ lab: new RegressionLab() }),
  steps: [
    { text: 'On Anscombe I, move the slope and intercept until your line\'s squared error is within 5% of the smallest possible', hint: 'Slope 0.5, intercept 3', done: (s) => sawCloseFit(s.lab), why: (s) => (s.lab.set !== 'a1' ? 'Switch to Anscombe I.' : `Your squared error is ${s.lab.ratio().toFixed(2)} times the smallest possible. Get it to 1.05 or under.`) },
    { text: 'Look at all four Anscombe datasets. Compare their numbers, then their pictures', hint: 'Choose Anscombe II, III and IV in turn', done: (s) => sawQuartet(s.lab) },
    { text: 'Switch to the noisy curve and try every degree. Watch both error columns', hint: 'Degree 1, 2, 3, 5 and 8', done: (s) => sawEveryDegree(s.lab), why: () => 'On the noisy curve, select each degree once.' },
    // The tempting choice: degree 8, which has the smallest error on the points it was fitted to.
    { text: 'Choose the degree you would trust on new points, and press "Use this degree"', hint: 'The degree with the smallest held-back error', done: (s) => choseHonestly(s.lab), why: (s) => (s.lab.chosen === null ? 'Pick a degree on the noisy curve and press "Use this degree".' : `Degree ${s.lab.chosen} is not the one that does best on points it wasn't fitted to. Read the held-back column.`) },
  ],
  debrief: 'Least squares has one job: make the sum of squared misses as small as it can be, and you got within a whisker of it with two sliders. The quartet shows what that number leaves out. Four datasets share the same line, the same correlation and the same R squared, and only one of them is a straight-line relationship with noise. Then the curve: a degree-8 polynomial hugged the points it was given more closely than anything else, and did worse than a parabola on points it hadn\'t seen. Error on the fitting points always falls as the model gets more flexible, so it can\'t choose the model. Held-back error can. The noisy curve also had a correlation near zero while plainly depending on x: r measures straight-line association and nothing else.',
};

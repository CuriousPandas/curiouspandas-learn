// Missions for the limits-and-information half of the Limits of Computing trail
// (writer limits-b). Every step reads what the lab computed and showed, so any route that
// really does the thing counts. The tempting wrong route for each step is named in a
// comment and played in tests/limits-b-missions.test.ts.

import type { Mission } from '../missions.ts';
import { HaltingLab, beat, beatAll, beatBothPatient, sawCollatz, sawLateHalt, sawNoVerdict, sawPatienceWrong } from './halting.ts';
import { ColourLab, colouredByHand, sawNoneValid, searched } from './np.ts';
import { TourLab, ranEvery, sawDisguise, sawGreedyLose, sawGuarantee, sawImprove, sawPruning } from './approx.ts';
import { InfoLab, askedLopsided, halvedEveryTime, sawExactFit, sawMaximum, sawPredictable } from './entropy.ts';
import { CompressionLab, builtAny, builtBest, builtFlat, madeLonger, madeShorter, triedThemAll } from './huffman.ts';

export const HALTING_MISSION: Mission<{ lab: HaltingLab }> = {
  id: 'limits-halting-lab', title: 'Beat every checker', xp: 70,
  setup: () => ({ lab: new HaltingLab() }),
  steps: [
    { text: 'Run "halve or triple-plus-one" on 27 and read how many steps it took', hint: 'Program: halve or triple-plus-one. Input: 27. Run', done: (s) => sawCollatz(s.lab) },
    { text: 'Run "count up to 2 to the power n" on 20 with the limit at 1,000 steps. Read what the page can and cannot tell you', hint: 'Program: count up to 2 to the power n. Input: 20. Limit: 1,000 steps', done: (s) => sawNoVerdict(s.lab), why: () => 'You need a run that hits the limit on a program that does stop in the end.' },
    { text: 'Raise the limit to 2,000,000 steps and run the same thing again', hint: 'Limit: 2,000,000 steps, then Run', done: (s) => sawLateHalt(s.lab), why: () => 'Run the same program and input that hit the limit, with the larger limit.' },
    // The tempting belief: a timeout is a halting checker. It is right about everything that stops in time and wrong about everything slower.
    // The step asks only for what the page can judge: the checker chosen and its table on screen. It used to say "Find a
    // sample it gets wrong" and ticked on the choice alone, with nothing found (review finding L2-10).
    { text: 'Choose a checker that runs the program for a while and then says "loops", and read its table: it is wrong about every sample that halts but takes longer than it waits', hint: 'Checker: Run it for 1,000 steps. Still going? Say it loops', done: (s) => sawPatienceWrong(s.lab) },
    { text: 'Put that checker against the program built to contradict it: ask the checker, then run the program', hint: 'Press "Ask the checker", then "Run contrary(contrary)"', done: (s) => beat(s.lab, 'run100-loops') || beat(s.lab, 'run1000-loops'), why: (s) => (s.lab.asked.size ? 'The checker has answered. Now run the program and compare.' : 'Ask the checker first, so its answer is on record.') },
    // The tempting fix: more patience. The contrary program waits exactly as long as the checker does, plus a little.
    { text: 'Try to fix it with more patience: beat both the 100-step and the 1,000-step checker', hint: 'Choose the other "Say it loops" checker and repeat', done: (s) => beatBothPatient(s.lab) },
    { text: 'Beat every checker on the menu, each with its own contrary program', hint: 'Six checkers: for each, Ask, then Run', done: (s) => beatAll(s.lab), why: (s) => `${s.lab.beaten().length} of 6 beaten so far.` },
  ],
  debrief: 'Running a program can show you that it halts. It can never show you that it doesn\'t: "still going" after any number of steps looks the same for a slow program and an endless one. Every checker on the menu was a real procedure that always answers, and each lost to one particular program: the one that asks that very checker about itself and then does the opposite. More patience did not help, because the contrary program built against a patient checker halts a few steps after the checker gives up. The table shows the pattern of the proof. A checker can be right about other checkers\' contrary programs. It is wrong on the diagonal, about its own. The lesson\'s argument is that this is not a fact about these six: any checker at all, written as a program, has a contrary program, so no checker is right about everything.',
};

export const NP_MISSION: Mission<{ lab: ColourLab }> = {
  id: 'limits-np-lab', title: 'Check it, then try to find it', xp: 70,
  setup: () => ({ lab: new ColourLab() }),
  steps: [
    { text: 'Give the 7 exams three colours so that no line joins two exams of the same colour', hint: 'Give A one colour, then alternate the other two round the ring: B, D, F one colour and C, E, G the other', done: (s) => colouredByHand(s.lab, 'seven', 3), why: (s) => { const c = s.lab.now(); return s.lab.graph !== 'seven' || s.lab.k !== 3 ? 'Choose the 7 exams and three colours.' : c.blank.length ? `${c.blank.length} exams still have no colour.` : `${c.clashes.length} lines clash.`; } },
    { text: 'Now make the page find one with no help: press "Try every colouring" and read how many it checked', hint: 'Try every colouring', done: (s) => searched(s.lab, 'seven', 3) },
    { text: 'Colour the 12 exams with three colours', hint: 'Go round in letter order: red, green, blue, red, green, blue and so on', done: (s) => colouredByHand(s.lab, 'twelve', 3), why: (s) => { const c = s.lab.now(); return s.lab.graph !== 'twelve' || s.lab.k !== 3 ? 'Choose the 12 exams and three colours.' : c.blank.length ? `${c.blank.length} exams still have no colour.` : `${c.clashes.length} lines clash.`; } },
    // The tempting belief: "I couldn't find one" means there isn't one. Only the full search says that here.
    { text: 'Choose the 11 exams and try every colouring with three colours. Read what it took to get a "no"', hint: 'Timetable: 11 exams. Colours: 3. Try every colouring', done: (s) => sawNoneValid(s.lab) },
    { text: 'Allow a fourth colour and colour the 11 exams yourself', hint: 'A and C red, B and D green, E blue. F, G, H, I and J yellow. K red', done: (s) => colouredByHand(s.lab, 'grotzsch', 4), why: (s) => { const c = s.lab.now(); return s.lab.graph !== 'grotzsch' || s.lab.k !== 4 ? 'Choose the 11 exams and four colours.' : c.blank.length ? `${c.blank.length} exams still have no colour.` : `${c.clashes.length} lines clash.`; } },
  ],
  debrief: 'Each time you finished a timetable, the page confirmed it by looking at every line once: 12, 24 or 20 comparisons. That is the easy direction, and it stays easy on a timetable of any size. Finding a colouring from nothing is the other direction. Trying them one by one, the page went through 276 colourings of the 7 exams before the first that worked, and for the 11 exams it had to try all 177,147 before it could say "none". A "yes" comes with a short proof anyone can check, the colouring itself. For the "no", this page had nothing to show you but the whole search. Nobody knows whether a method exists that always finds a three-colouring, or rules one out, in a number of steps that grows like a fixed power of the number of exams. Trying every colouring is far from the best method known, but no method known is guaranteed to finish in a number of steps like that.',
};

export const COPING_MISSION: Mission<{ lab: TourLab }> = {
  id: 'limits-coping-lab', title: 'Five ways to live with a hard problem', xp: 80,
  setup: () => ({ lab: new TourLab() }),
  steps: [
    { text: 'On the 8 towns, try every ordering and read how many there were', hint: 'Layout: 8 towns. Press "Every ordering"', done: (s) => ranEvery(s.lab, 'eight') },
    { text: 'Run branch and bound on the same towns. Compare its answer and its work with the last row', hint: 'Press "Branch and bound"', done: (s) => sawPruning(s.lab) },
    // The tempting belief: the obvious rule is good enough. From some starting towns it is, which is the trap.
    { text: 'Find a starting town from which "nearest neighbour" does not find the best trip', hint: '8 towns, start from G, press "Nearest neighbour"', done: (s) => sawGreedyLose(s.lab), why: (s) => (s.lab.exact() === null ? 'Run an exact method on this layout first, so there is a best trip to compare with.' : 'That start found the best trip. Try another starting town.') },
    { text: 'Improve that trip with 2-opt', hint: 'With the nearest-neighbour trip on screen, press "Improve with 2-opt"', done: (s) => sawImprove(s.lab), why: () => '2-opt has to make a nearest-neighbour trip shorter. Run nearest neighbour from a start where it loses, then improve it.' },
    { text: 'Switch to 14 towns. Ask for every ordering, then run tree-doubling and branch and bound, and compare', hint: 'Layout: 14 towns. Every ordering (refused), Tree-doubling, Branch and bound', done: (s) => sawGuarantee(s.lab), why: (s) => (!s.lab.refused.has('fourteen') ? 'Press "Every ordering" on the 14 towns and read why the page won\'t.' : 'Run both tree-doubling and branch and bound on the 14 towns.') },
    { text: 'Solve both disguised road maps exactly, and read what each answer says about its roads', hint: 'Road map 1 in disguise: Branch and bound. Then Road map 2 in disguise: Branch and bound', done: (s) => sawDisguise(s.lab) },
  ],
  debrief: 'Trying every ordering and branch and bound gave the same length, because both are exact. Branch and bound got there by refusing to finish trips that could no longer win, and it handled 14 towns where every ordering would have meant 6,227,020,800 trips. It is still exponential on its worst inputs. Nearest neighbour is fast and promises nothing: on the 8 towns it finds the best trip from some starting towns and misses it from others. 2-opt made a trip shorter, and stops when no single swap helps, which is not the same as best. Tree-doubling was the only fast method that came with a promise, never more than twice the best, and on these towns it did much better than its promise. The two road maps were a different problem wearing this one\'s clothes: a round trip that uses only roads exists exactly when the best trip costs 10, the number of towns. Solving the disguise answered the original question, which is all a reduction is.',
};

export const INFO_MISSION: Mission<{ lab: InfoLab }> = {
  id: 'limits-info-lab', title: 'Spend your questions well', xp: 70,
  setup: () => ({ lab: new InfoLab() }),
  steps: [
    // The tempting route: guess a number and get lucky. The step is judged on the questions, not the answers.
    { text: 'Find the hidden number with questions that each cut what is left exactly in half', hint: 'Is it 8 or less? Then the middle of whatever is left, each time', done: (s) => halvedEveryTime(s.lab), why: (s) => (s.lab.round.asked.some((a) => a.yesCount * 2 !== a.before) ? 'A question in this round did not split what was left in half. Finish it or press "New round", then halve every time.' : 'Keep halving until one number is left.') },
    { text: 'Start a new round and open with a lopsided question, such as "is it 1 or less?". Read how many bits it is worth on average', hint: 'New round, then ask: is it 1 or less?', done: (s) => askedLopsided(s.lab) },
    { text: 'On the bench, make a source with two outcomes that is worth less than half a bit', hint: 'A: 9, B: 1, C: 0, D: 0', done: (s) => sawPredictable(s.lab), why: (s) => { const b = s.lab.now(); return b.live !== 2 ? 'Give exactly two outcomes a weight above 0.' : `That is ${b.entropy.toFixed(3)} bits. Make one outcome much likelier than the other.`; } },
    { text: 'Give four outcomes as much entropy as four outcomes can have', hint: 'Make all four weights equal', done: (s) => sawMaximum(s.lab), why: (s) => { const b = s.lab.now(); return b.live !== 4 ? 'All four outcomes need a weight above 0.' : `That is ${b.entropy.toFixed(3)} bits. The most four outcomes can carry is 2.`; } },
    { text: 'Find four weights, not all equal, where asking "is it the likeliest? the next?" costs exactly the entropy', hint: 'A: 8, B: 4, C: 2, D: 2', done: (s) => sawExactFit(s.lab), why: (s) => { const b = s.lab.now(); return b.live !== 4 ? 'All four outcomes need a weight above 0.' : `Asking in turn costs ${b.inTurn.toFixed(3)} questions on average and the entropy is ${b.entropy.toFixed(3)} bits. Try weights that give every outcome a whole number of bits of surprise.`; } },
  ],
  debrief: 'Sixteen equally likely numbers hold 4 bits, and a question that halves what is left collects exactly 1 bit whichever way it is answered, so four of them always finish the job. A lopsided question can get lucky, but on average it collects less than a bit, and the bits you collect by the end always add up to 4. On the bench, a coin that nearly always lands one way is worth well under a bit per toss, because most tosses tell you what you expected. Four outcomes carry the most, 2 bits, when they are equally likely. And when the probabilities were 1/2, 1/4, 1/8 and 1/8, asking about the likeliest first cost 1.75 questions on average, exactly the entropy: each outcome took as many questions as it has bits of surprise. No way of asking yes/no questions can average fewer than the entropy. The next lesson builds the best way for any set of probabilities.',
};

export const COMPRESSION_MISSION: Mission<{ lab: CompressionLab }> = {
  id: 'limits-compression-lab', title: 'Build the code, then meet the wall', xp: 80,
  setup: () => ({ lab: new CompressionLab() }),
  steps: [
    { text: 'Merge nodes two at a time until "she sells sea shells" has a complete code', hint: 'Select any two nodes and press "Merge". Repeat until one tree is left', done: (s) => builtAny(s.lab) },
    // The tempting route: merge the big ones first, or left to right. Any order gives a working code; only some give the shortest.
    { text: 'Build a code for it that no other code can beat', hint: 'Start again, and each time merge the two lightest nodes on the bench', done: (s) => builtBest(s.lab), why: (s) => { const last = [...s.lab.built].reverse().find((b) => b.text === 'she sells sea shells'); return last ? `Your last finished code took ${last.yours} bits. A shorter one exists. Press "Start again" and look for the two lightest nodes each time.` : 'Finish a tree first.'; } },
    { text: 'Load the text where every character is equally common, build its best code, and compare it with the fixed-length row', hint: 'Text: Every character equally common. Merge the two lightest until done', done: (s) => builtFlat(s.lab) },
    { text: 'Give the squeezer a 12-bit file that comes out shorter, and one that comes out longer', hint: '000000000000, then 010101010101', done: (s) => madeShorter(s.lab) && madeLonger(s.lab), why: (s) => (madeShorter(s.lab) ? 'Now one that comes out longer: a file with short runs.' : madeLonger(s.lab) ? 'Now one that comes out shorter: a file with long runs.' : 'Type 12 bits and press "Squeeze".') },
    { text: 'Run the squeezer on every 12-bit file there is, and read the tally', hint: 'Press "Squeeze all 4,096 files"', done: (s) => triedThemAll(s.lab) },
  ],
  debrief: 'Any way of merging gave you a code that works: no character\'s code is the start of another\'s, so the bits decode without separators. Merging the two lightest each time gave the shortest, 49 bits against 60 for a fixed three bits per character, and within one bit of the floor that entropy sets for codes that give each character its own code, about 48.2. When every character was equally common the best code was the fixed-length one: there was no pattern to pay for. The squeezer showed the other half. It shortened 98 of the 4,096 files and lengthened the other 3,998. A cleverer squeezer would move which files win and shrink the damage. It could not make every file shorter, because there are 4,096 files of 12 bits and only 4,095 shorter files to turn them into. Compression works on real files because real files are a tiny, patterned corner of all the files there could be.',
};

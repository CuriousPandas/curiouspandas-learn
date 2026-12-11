// The missions of the four labs in this part of the trail (event loop, messages, speedup,
// map-reduce). Each lab reports every finished run to its mission state, and the steps read
// those records, so a step is ticked by what the learner made happen and not by which button
// they pressed. Each mission is played to the end, with the tempting wrong routes, in
// tests/concurrency-b-missions.test.ts.

import type { Mission } from '../missions.ts';
import { QUICK_LIMIT, type Finished } from './evloop.ts';
import type { Options, ScenarioId } from './msg.ts';
import type { Shape } from './par-graph.ts';
import type { Config } from './par-mapreduce.ts';

// ---- Event loop --------------------------------------------------------------------------

export type LoopState = { runs: Finished[] };
const loopRun = (s: LoopState, f: (r: Finished) => boolean) => s.runs.some(f);
const last = <T>(xs: T[]): T | undefined => xs[xs.length - 1];

export const EVENT_LOOP_MISSION: Mission<LoopState> = {
  id: 'conc-event-loop', title: 'One thread, three customers', xp: 70,
  setup: () => ({ runs: [] }),
  steps: [
    { text: 'Serve the three requests one at a time, to the end, and read the total', hint: 'Scenario "Three requests", thread "serves one request at a time", then Run to the end',
      done: (s) => loopRun(s, (r) => r.scenario === 'orders' && r.mode === 'blocking') },
    { text: 'Serve the same three on an event loop. The work is the same. Read the new total', hint: 'Change the thread to "runs an event loop" and run again',
      done: (s) => loopRun(s, (r) => r.scenario === 'orders' && r.mode === 'loop') },
    { text: 'Now the report. Run it in one piece on the event loop and read how long the quick requests waited', hint: 'Scenario "A report and two quick requests", report "in one piece"',
      done: (s) => loopRun(s, (r) => r.scenario === 'report' && r.mode === 'loop' && r.how === 'one') },
    { text: `Without removing any of the report's work, get both quick requests answered within ${QUICK_LIMIT} ms`, hint: 'Cut the report into pieces small enough, or hand it to a worker thread',
      done: (s) => loopRun(s, (r) => r.scenario === 'report' && r.mode === 'loop' && r.worstQuick <= QUICK_LIMIT),
      why: (s) => { const r = last(s.runs.filter((x) => x.scenario === 'report' && x.mode === 'loop' && x.how !== 'one')); return r && r.worstQuick > QUICK_LIMIT ? `That run kept a quick request waiting ${r.worstQuick} ms. Each piece of the report still holds the thread for as long as the piece lasts.` : ''; } },
    { text: 'The counter. Let both requests arrive together, with a wait between reading and writing, and read what the counter ends on', hint: 'Scenario "Two requests, one counter", second request "at the same moment", "waits between reading and writing"',
      done: (s) => loopRun(s, (r) => r.scenario === 'counter' && r.mode === 'loop' && r.gap === 0 && r.pause && r.shared === 1) },
    { text: 'Make it end on 2 when both arrive together. Spacing the requests apart only hides it', hint: 'Keep "at the same moment" and choose "reads and writes with no wait between"',
      done: (s) => loopRun(s, (r) => r.scenario === 'counter' && r.mode === 'loop' && r.gap === 0 && !r.pause && r.shared === 2),
      why: (s) => { const r = last(s.runs.filter((x) => x.scenario === 'counter')); return r && r.gap !== 0 && r.shared === 2 ? 'That gave 2 because the second request happened to arrive after the first had finished. Nothing stops them arriving together.' : ''; } },
  ],
  debrief: 'One thread did all of it. Waiting costs the thread nothing if it hands back control while it waits, so three 60, 20 and 40 ms waits overlapped and the total fell from 132 ms to 64. The price is that nothing interrupts a callback: 200 ms of sums in one piece kept every other customer waiting until it was over. And a callback that runs from start to finish with no wait in it can\'t be interleaved with another, which is why moving the wait out from between the read and the write fixed the counter with no lock at all. Put a wait back in there and the race is back.',
};

// ---- Messages ----------------------------------------------------------------------------

export type MsgRun = { scenario: ScenarioId; opt: Options; value: number; lost: number; handled: number; phase: string };
export type MsgState = { runs: MsgRun[]; explored: string[] };
const msgRun = (s: MsgState, f: (r: MsgRun) => boolean) => s.runs.some(f);

export const MESSAGE_MISSION: Mission<MsgState> = {
  id: 'conc-message-lab', title: 'Be the network', xp: 70,
  setup: () => ({ runs: [], explored: [] }),
  steps: [
    { text: 'Two messages, "set 1" then "set 2". Deliver them so the receiver ends on 1, the older value', hint: 'Scenario "Two messages in a row", ordered channel off: deliver "set 2" first',
      done: (s) => msgRun(s, (r) => r.scenario === 'letters' && !r.opt.fifo && r.lost === 0 && r.value === 1) },
    { text: 'Two clients each read the counter and write back one more. Lose nothing, and make it end on 1', hint: 'Scenario "Two clients: get, then set": deliver both "get" messages before either "set"',
      done: (s) => msgRun(s, (r) => r.scenario === 'getset' && r.lost === 0 && r.value === 1) },
    { text: 'Now each client sends "add 1" and the counter does the adding. Have the page try every delivery order', hint: 'Scenario "Two clients: add 1", then Try every schedule',
      done: (s) => s.explored.includes('add') },
    { text: 'A payment, where the shop sends again after a timeout. Get the bank to take the money twice', hint: 'Scenario "A remote call: pay 10", "sends again" on, request numbers off. Deliver the request, lose the "ok", press Time out, then deliver everything',
      done: (s) => msgRun(s, (r) => r.scenario === 'pay' && !r.opt.ids && r.value >= 20) },
    { text: 'Keep the shop sending again, and make the same run end with the money taken once', hint: 'Turn on "the bank remembers request numbers" and repeat: deliver, lose the "ok", Time out, deliver everything',
      done: (s) => msgRun(s, (r) => r.scenario === 'pay' && r.opt.retry && r.opt.ids && r.handled >= 2 && r.value === 10 && r.phase === 'ok'),
      why: (s) => { const r = last(s.runs.filter((x) => x.scenario === 'pay')); return r && !r.opt.retry && r.value <= 10 ? 'With no second send the money can\'t be taken twice, but the shop is left not knowing whether it was taken at all. Keep the retry.' : r && r.opt.retry && r.opt.ids && r.handled < 2 ? 'Only one request reached the bank in that run, so its memory of request numbers was never tested.' : ''; } },
  ],
  debrief: 'Nothing was shared, and there was still a race: "get" then "set" is the same read-then-write as two threads on one variable, spread over two messages. Sending the whole intention in one message ("add 1") removed it, because the counter handles one message at a time. The payment shows what a remote call can\'t hide. A timeout tells the shop that no answer came. It doesn\'t say whether the request was lost, the answer was lost, or the bank is merely slow, and the bank\'s balance is different in each case. Sending again is safe only when doing the request twice is the same as doing it once, which is what the request number bought.',
};

// ---- Speedup -----------------------------------------------------------------------------

export type GraphRun = { shape: Shape; setup: number; cores: number; ticks: number; work: number; span: number };
export type SpeedupState = { runs: GraphRun[] };
const graphRun = (s: SpeedupState, f: (r: GraphRun) => boolean) => s.runs.some(f);

export const SPEEDUP_MISSION: Mission<SpeedupState> = {
  id: 'conc-speedup-lab', title: 'The cores that did not help', xp: 70,
  setup: () => ({ runs: [] }),
  steps: [
    { text: 'Add the 16 numbers one after another on 1 core, and count the ticks', hint: 'Shape "one running total", no setup, 1 core, Run',
      done: (s) => graphRun(s, (r) => r.shape === 'chain' && r.setup === 0 && r.cores === 1) },
    { text: 'Give the same job 8 cores', hint: 'Keep "one running total", choose 8 cores, Run',
      done: (s) => graphRun(s, (r) => r.shape === 'chain' && r.setup === 0 && r.cores === 8) },
    { text: 'Same 15 additions, same answer: rearrange them so that 8 cores finish in 4 ticks', hint: 'Shape "pairs, then pairs of pairs"',
      done: (s) => graphRun(s, (r) => r.setup === 0 && r.cores === 8 && r.ticks === 4),
      why: (s) => { const r = last(s.runs); return r && r.shape === 'blocks' && r.cores === 8 ? `Four blocks take ${r.ticks} ticks on 8 cores: each block is still a chain of 3, and only 4 of the 8 cores have anything to do.` : ''; } },
    { text: 'Now give that arrangement 16 cores, and read the time again', hint: 'Keep "pairs, then pairs of pairs", choose 16 cores',
      done: (s) => graphRun(s, (r) => r.shape === 'tree' && r.setup === 0 && r.cores === 16) },
    { text: 'Add 5 steps of setup that nothing can start before, and run on 16 cores. Read the speedup', hint: 'Setup "5 steps", shape "pairs, then pairs of pairs", 16 cores',
      done: (s) => graphRun(s, (r) => r.shape === 'tree' && r.setup === 5 && r.cores === 16) },
  ],
  debrief: 'The work never changed: 15 additions, 15 ticks on one core. What changed was the longest chain of steps that each wait for the one before. One running total is a chain of 15, so 8 cores had nothing to do and the speedup was exactly 1. Pairs of pairs is a chain of 4, so no number of cores gets under 4 ticks, and 16 cores did no better than 8. Five steps of setup made the chain 9 and the work 20, so the best possible speedup fell to 20 / 9, about 2.2, on any machine at all. That ceiling, work divided by longest chain, is Amdahl\'s argument in its general form.',
};

// ---- MapReduce ---------------------------------------------------------------------------

export type MrRun = Config & { correct: boolean; reruns: number; pairsSent: number };
export type MapReduceState = { runs: MrRun[] };
const mrRun = (s: MapReduceState, f: (r: MrRun) => boolean) => s.runs.some(f);

export const MAPREDUCE_MISSION: Mission<MapReduceState> = {
  id: 'conc-mapreduce-lab', title: 'Lose a worker, keep the answer', xp: 70,
  setup: () => ({ runs: [] }),
  steps: [
    { text: 'Count the words with 3 map tasks and 2 reduce tasks, a step at a time, to the end', hint: 'Job "count words", 3 map tasks, 2 reduce tasks, no combiner, then Next step until it finishes',
      done: (s) => mrRun(s, (r) => r.job === 'words' && r.mappers === 3 && r.reducers === 2 && r.correct) },
    { text: 'Run it again with a combiner, and read how many pairs crossed the network this time', hint: 'Combiner "the reduce function"',
      done: (s) => mrRun(s, (r) => r.job === 'words' && r.combiner === 'same' && r.mappers >= 2 && r.correct) },
    { text: 'Start again. Let a map task finish, kill its worker before the shuffle, then finish the job', hint: 'Next step once, then "Kill the worker holding map task 1", then Run to the end',
      done: (s) => mrRun(s, (r) => r.reruns >= 1 && r.correct),
      why: (s) => { const r = last(s.runs); return r && r.reruns === 0 ? 'No map task had to be run again in that job. Kill a worker after its map task has finished and before the shuffle.' : ''; } },
    { text: 'The average temperature per city, with 3 map tasks and the reduce function as the combiner. Finish it and compare with one machine', hint: 'Job "average temperature", 3 map tasks, combiner "the reduce function"',
      done: (s) => mrRun(s, (r) => r.job === 'temps' && r.combiner === 'same' && r.mappers >= 2 && !r.correct) },
    { text: 'Keep 3 map tasks and keep a combiner, and get the right averages', hint: 'Combiner "send a sum and a count"',
      done: (s) => mrRun(s, (r) => r.job === 'temps' && r.combiner === 'sumcount' && r.mappers >= 2 && r.correct),
      why: (s) => { const r = last(s.runs); return r && r.job === 'temps' && r.correct && r.mappers < 2 ? 'With one map task there is nothing to combine across, so the fault can\'t show. Keep 3 map tasks.' : r && r.job === 'temps' && r.correct && r.combiner === 'none' ? 'Right answer, but every reading crossed the network. Keep a combiner.' : ''; } },
  ],
  debrief: 'You wrote no code for splitting, routing or recovery. The two functions did all the work that is about the problem, and everything else was the same for both jobs. Killing a worker changed nothing in the answer because these map tasks have no memory: run it again on the same lines and it emits the same pairs. The combiner is where the model bites. Summing partial sums gives the sum, so word count can combine with its own reduce function. An average of averages is not reliably the average unless every group is the same size, so the average has to travel as a sum and a count until the very end.',
};

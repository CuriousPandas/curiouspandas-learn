// The halting lesson's lab. Nothing here decides whether a program halts, and nothing
// pretends to. There are three separate kinds of statement, and the lab keeps them apart:
//
//   1. "Halted after k steps": found by running it. Always true when reported.
//   2. "Still running after L steps": found by running it. Says nothing about forever.
//   3. "Never halts": never found by running. Stated only where a short argument about
//      the program's own text gives it (a loop with no exit, a number that stays odd).
//
// A "checker" is a real, total procedure that answers halts/loops about a program and an
// input. Each one on the menu is beaten by the program built against it (`contrary`), and
// that defeat is computed by running both, not asserted: tests/limits-b-halting.test.ts.

export type Verdict = 'halts' | 'loops';

/** Thrown when a step meter runs out. `meter` says whose budget it was, so a simulation
 *  can tell its own budget ending (give up, answer) from an outer one ending (pass it on). */
export class OutOfSteps extends Error {
  meter: Meter;
  constructor(meter: Meter) { super('out of steps'); this.meter = meter; }
}

/** Counts steps. A simulation inside a simulation charges every meter above it too,
 *  because simulated work is still work for whoever is simulating. */
export class Meter {
  used = 0;
  limit: number;
  parent?: Meter;
  constructor(limit: number, parent?: Meter) { this.limit = limit; this.parent = parent; }
  tick(): void {
    // Charge the whole chain first, then let the outermost exhausted meter stop the run:
    // if an outer budget is gone, the inner simulation's opinion no longer matters.
    let out: Meter | undefined;
    for (let m: Meter | undefined = this; m; m = m.parent) { m.used++; if (m.used > m.limit) out = m; }
    if (out) throw new OutOfSteps(out);
  }
}

/** Where a top-level run currently is, for "it is sitting in a loop with no exit". */
export type Probe = { line: string };

export type Input = number | Program;

export interface Program {
  id: string;
  label: string;
  /** Python-like text, for the learner and for checkers that read text. Never executed. */
  source: string[];
  run(input: Input, meter: Meter, probe?: Probe): void;
}

export type Truth = { halts: true; steps: number } | { halts: false; why: string } | { halts: 'unknown'; why: string };

export interface Sample extends Program {
  inputs: number[];
  /** What is true, with the reason. For 'halts' the step count is a formula, checked against a run in the tests. */
  truth(n: number): Truth;
}

const num = (x: Input): number => { if (typeof x !== 'number') throw new Error('this program takes a number'); return x; };

/** Collatz steps, by a second route (no meter), for the tests and for the truth column. */
export function collatzSteps(n: number): number {
  let k = 0;
  while (n !== 1) { n = n % 2 === 0 ? n / 2 : 3 * n + 1; k++; if (!Number.isSafeInteger(n)) throw new Error('collatz left the safe integer range'); }
  return k;
}

export const SAMPLES: Sample[] = [
  {
    id: 'countdown', label: 'count down from n',
    source: ['def count_down(n):', '    while n > 0:', '        n = n - 1'],
    inputs: [5, 500, 5000],
    run(input, meter) { let n = num(input); while (n > 0) { meter.tick(); n -= 1; } },
    truth: (n) => ({ halts: true, steps: n }),
  },
  {
    id: 'collatz', label: 'halve or triple-plus-one until 1',
    source: ['def collatz(n):', '    while n != 1:', '        if n % 2 == 0:', '            n = n // 2', '        else:', '            n = 3 * n + 1'],
    inputs: [6, 27, 97, 871],
    run(input, meter) { let n = num(input); while (n !== 1) { meter.tick(); n = n % 2 === 0 ? n / 2 : 3 * n + 1; } },
    truth: (n) => ({ halts: true, steps: collatzSteps(n) }),
  },
  {
    id: 'power', label: 'count up to 2 to the power n',
    source: ['def count_to_power(n):', '    i = 0', '    while i < 2 ** n:', '        i = i + 1'],
    inputs: [5, 10, 20],
    run(input, meter) { const top = 2 ** num(input); let i = 0; while (i < top) { meter.tick(); i += 1; } },
    truth: (n) => ({ halts: true, steps: 2 ** n }),
  },
  {
    id: 'skip', label: 'take 2 off until exactly 0',
    source: ['def step_down_in_twos(n):', '    while n != 0:', '        n = n - 2'],
    inputs: [10, 11, 5000],
    run(input, meter) { let n = num(input); while (n !== 0) { meter.tick(); n -= 2; } },
    truth: (n) => (n % 2 === 0 ? { halts: true, steps: n / 2 } : { halts: false, why: 'n starts odd and taking 2 off keeps it odd, so it steps over 0 and never equals it' }),
  },
  {
    id: 'forever', label: 'loop with no exit',
    source: ['def forever(n):', '    while True:', '        pass'],
    inputs: [1],
    run(_input, meter, probe) { if (probe) probe.line = 'while True: pass'; for (;;) meter.tick(); },
    truth: () => ({ halts: false, why: 'the loop has no exit: nothing inside it can end it' }),
  },
];

export const sampleById = (id: string): Sample => { const s = SAMPLES.find((x) => x.id === id); if (!s) throw new Error(`no sample program ${id}`); return s; };

export type RunResult = { halted: true; steps: number } | { halted: false; steps: number; line: string };

/** Runs a program for at most `limit` steps. "Not halted" means only that. */
export function runFor(p: Program, input: Input, limit: number): RunResult {
  const meter = new Meter(limit), probe: Probe = { line: '' };
  try { p.run(input, meter, probe); return { halted: true, steps: meter.used }; }
  catch (e) { if (e instanceof OutOfSteps && e.meter === meter) return { halted: false, steps: limit, line: probe.line }; throw e; }
}

export interface Checker {
  id: string;
  label: string;
  /** How it decides, in one sentence. */
  how: string;
  /** The line of Python-like text that stands for it inside the contrary program. */
  call: string;
  decide(p: Program, input: Input, meter: Meter): Verdict;
}

/** "Run it for n steps." What it says when the n steps run out is the whole design choice. */
function patience(n: number, onGiveUp: Verdict): Checker {
  const id = `run${n}-${onGiveUp}`;
  return {
    id,
    label: `Run it for ${n.toLocaleString('en-GB')} steps. Still going? Say it ${onGiveUp === 'loops' ? 'loops' : 'halts'}`,
    how: `It runs the program on the input for up to ${n.toLocaleString('en-GB')} steps. If the program finishes in that time it says "halts". If not, it gives up and says "${onGiveUp}".`,
    call: `run_for_${n}_steps_else_say_${onGiveUp}`,
    decide(p, input, meter) {
      meter.tick();
      const mine = new Meter(n, meter);
      try { p.run(input, mine); return 'halts'; }
      catch (e) { if (e instanceof OutOfSteps && e.meter === mine) return onGiveUp; throw e; }
    },
  };
}

export const CHECKERS: Checker[] = [
  { id: 'yes', label: 'Always say it halts', how: 'It ignores the program and says "halts" every time.', call: 'always_say_halts', decide(_p, _i, meter) { meter.tick(); return 'halts'; } },
  { id: 'no', label: 'Always say it loops', how: 'It ignores the program and says "loops" every time.', call: 'always_say_loops', decide(_p, _i, meter) { meter.tick(); return 'loops'; } },
  {
    id: 'text', label: 'Read the text: "while True" means it loops',
    how: 'It never runs anything. It reads the program\'s text and says "loops" if the words "while True" appear in it, and "halts" if they don\'t.',
    call: 'look_for_while_true',
    decide(p, _i, meter) { meter.tick(); return p.source.some((l) => l.includes('while True')) ? 'loops' : 'halts'; },
  },
  patience(100, 'loops'),
  patience(1000, 'loops'),
  patience(1000, 'halts'),
];

export const checkerById = (id: string): Checker => { const c = CHECKERS.find((x) => x.id === id); if (!c) throw new Error(`no checker ${id}`); return c; };

/** The program built against one checker: ask the checker about the input run on itself, then do the opposite. */
export function contrary(c: Checker): Program {
  return {
    id: `contrary-${c.id}`,
    label: `contrary, built against "${c.label}"`,
    source: ['def contrary(program):', `    if ${c.call}(program, program) == "halts":`, '        while True:', '            pass', '    else:', '        return'],
    run(input, meter, probe) {
      if (typeof input === 'number') throw new Error('contrary takes a program');
      meter.tick();
      if (probe) probe.line = `asking ${c.call}`;
      const v = c.decide(input, input, meter);
      meter.tick();
      if (v === 'halts') { if (probe) probe.line = 'while True: pass'; for (;;) meter.tick(); }
      if (probe) probe.line = 'return';
    },
  };
}

/** How many steps the page allows the checker and the contrary program. Far more than any checker on the menu needs. */
export const RUN_LIMIT = 100_000;

export type Duel = {
  checker: string;
  /** What the checker says contrary(contrary) will do. */
  verdict: Verdict;
  /** What contrary(contrary) did when run. `looping` is claimed only when the run was sitting in the exitless loop. */
  behaviour: 'halted' | 'looping';
  steps: number;
  /** True when the checker's verdict matches what happened. For a checker and its own contrary this has never been true. */
  right: boolean;
};

/** One checker judging the contrary built against `against`, compared with what that program does. */
export function judge(checker: Checker, against: Checker): Duel {
  const d = contrary(against);
  const verdict = checker.decide(d, d, new Meter(RUN_LIMIT));
  const r = runFor(d, d, RUN_LIMIT);
  if (!r.halted && r.line !== 'while True: pass') throw new Error(`${d.id} ran out of steps outside its endless loop, at "${r.line}": the page cannot say what it does`);
  const behaviour = r.halted ? 'halted' : 'looping';
  return { checker: checker.id, verdict, behaviour, steps: r.steps, right: (verdict === 'halts') === r.halted };
}

/** The checker against its own contrary: the diagonal. */
export const duel = (c: Checker): Duel => judge(c, c);

export type Case = { program: string; input: number; verdict: Verdict; truth: Truth; right: boolean | null };

/** A checker's answers on the sample programs, beside what is true. */
export function report(c: Checker): Case[] {
  return SAMPLES.flatMap((s) => s.inputs.map((input) => {
    const verdict = c.decide(s, input, new Meter(RUN_LIMIT * 100));
    const truth = s.truth(input);
    return { program: s.id, input, verdict, truth, right: truth.halts === 'unknown' ? null : (verdict === 'halts') === truth.halts };
  }));
}

/** What the learner has done in the lab. Only things that were computed and shown are recorded. */
export class HaltingLab {
  runs: { program: string; input: number; limit: number; result: RunResult }[] = [];
  viewed = new Set<string>();
  asked = new Map<string, Verdict>();
  duels = new Map<string, Duel>();

  run(programId: string, input: number, limit: number): RunResult {
    const s = sampleById(programId);
    if (!s.inputs.includes(input)) throw new Error(`${input} is not on the menu for ${programId}`);
    if (![1000, 2_000_000].includes(limit)) throw new Error(`the limit ${limit} is not on the menu`);
    const result = runFor(s, input, limit);
    this.runs.push({ program: programId, input, limit, result });
    return result;
  }
  view(checkerId: string): Case[] { const c = checkerById(checkerId); this.viewed.add(c.id); return report(c); }
  /** Step one of a duel: what does the checker say about its contrary run on itself? */
  ask(checkerId: string): Verdict {
    const c = checkerById(checkerId), d = contrary(c);
    const v = c.decide(d, d, new Meter(RUN_LIMIT));
    this.asked.set(c.id, v);
    return v;
  }
  /** Step two: run it. Refused until the checker has gone on record, or there is nothing to compare. */
  runContrary(checkerId: string): Duel {
    const c = checkerById(checkerId);
    if (!this.asked.has(c.id)) throw new Error('ask the checker first, so its answer is on record before the run');
    const d = duel(c);
    this.duels.set(c.id, d);
    return d;
  }
  beaten(): string[] { return [...this.duels.values()].filter((d) => !d.right).map((d) => d.checker); }
}

const ranOn = (l: HaltingLab, program: string, input: number) => l.runs.filter((r) => r.program === program && r.input === input);

/** Ran collatz on 27 to the end. */
export const sawCollatz = (l: HaltingLab) => ranOn(l, 'collatz', 27).some((r) => r.result.halted);
/** Saw a run give up on a program that does halt: the limit was too small, and the page could not say so. */
export const sawNoVerdict = (l: HaltingLab) => l.runs.some((r) => !r.result.halted && sampleById(r.program).truth(r.input).halts === true);
/** Then saw the same program and input halt under the larger limit. */
export const sawLateHalt = (l: HaltingLab) => l.runs.some((r) => !r.result.halted && l.runs.some((q) => q.program === r.program && q.input === r.input && q.result.halted));
/** Looked at how a give-up-and-say-loops checker does on the samples, where it is wrong about a slow program. */
export const sawPatienceWrong = (l: HaltingLab) => ['run100-loops', 'run1000-loops'].some((id) => l.viewed.has(id) && report(checkerById(id)).some((c) => c.right === false));
export const beat = (l: HaltingLab, id: string) => l.beaten().includes(id);
/** More patience did not help: both the 100-step and the 1,000-step checker lost to their own contrary. */
export const beatBothPatient = (l: HaltingLab) => beat(l, 'run100-loops') && beat(l, 'run1000-loops');
export const beatAll = (l: HaltingLab) => CHECKERS.every((c) => beat(l, c.id));

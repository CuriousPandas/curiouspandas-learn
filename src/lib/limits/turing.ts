// Turing machines for limits/turing-machines: read a machine from a table of rules, run it
// one step at a time on a tape that is blank in both directions, and say honestly how the
// run ended.
//
// There are four ways a run can end here, and they are never confused:
//   accept   the machine entered the state `accept`
//   reject   it entered `reject`, or no rule fits its state and the symbol it is reading
//   loop     it came back to a configuration it had been in before, so it will never halt
//   budget   the lab stopped it after a fixed number of steps. This says nothing about
//            whether it would have halted, and the lab says so in those words.
//
// tests/limits-a-turing.test.ts holds this engine to a second interpreter written a
// different way, to a simulator run in real Python, and to plain functions of the input.

export type Move = 'L' | 'R' | 'S';
export type Rule = { state: string; read: string; write: string; move: Move; next: string; line: number };
export type Machine = { start: string; rules: Map<string, Rule>; states: string[]; symbols: string[] };
export type ReadMachine = { ok: true; machine: Machine } | { ok: false; error: string };

export const BLANK = '_';
export const ACCEPT = 'accept';
export const REJECT = 'reject';
export const BUDGET = 10_000;
/** Configurations are compared only while this few squares are in use: writing the whole tape down at every step of a machine that fills ten thousand squares would stall the page. */
export const LOOP_TAPE = 40;
export const MAX_INPUT = 40;
const key = (state: string, symbol: string) => `${state} ${symbol}`;

/**
 * Reads rules written one per line as:  state symbol -> write move next
 * for example  carry 1 -> 0 L carry.  `_` is the blank. The first rule's state is where the
 * machine starts. Two rules for the same state and symbol are refused: this machine never
 * has a choice to make.
 */
export function readMachine(text: string): ReadMachine {
  const rules = new Map<string, Rule>();
  const states: string[] = [], symbols: string[] = [BLANK];
  const lines = text.split('\n');
  let start = '';
  for (let n = 0; n < lines.length; n++) {
    const line = lines[n].replace(/#.*$/, '').trim();
    if (!line) continue;
    const where = `Line ${n + 1}`;
    const m = /^(\S+)\s+(\S+)\s*(?:->|→)\s*(\S+)\s+(\S+)\s+(\S+)$/.exec(line);
    if (!m) return { ok: false, error: `${where}: "${line}" is not a rule. A rule has five parts: state, symbol read, an arrow, then symbol to write, a move and the next state. For example: carry 1 -> 0 L carry` };
    const [, state, read, write, moveText, next] = m;
    const move = moveText.toUpperCase();
    if ([...read].length !== 1) return { ok: false, error: `${where}: the symbol read is "${read}". A square of the tape holds one character. Write _ for a blank square.` };
    if ([...write].length !== 1) return { ok: false, error: `${where}: the symbol to write is "${write}". A square of the tape holds one character. Write _ for a blank square.` };
    if (move !== 'L' && move !== 'R' && move !== 'S') return { ok: false, error: `${where}: the move is "${moveText}". It has to be L (one square left), R (one square right) or S (stay).` };
    if (state === ACCEPT || state === REJECT) return { ok: false, error: `${where}: ${state} is a halting state. The machine stops when it gets there, so it cannot have a rule of its own.` };
    const had = rules.get(key(state, read));
    if (had) return { ok: false, error: `${where}: there is already a rule for state ${state} reading ${read}, on line ${had.line}. One state and one symbol can have only one rule.` };
    rules.set(key(state, read), { state, read, write, move, next, line: n + 1 });
    if (!start) start = state;
    for (const s of [state, next]) if (!states.includes(s)) states.push(s);
    for (const s of [read, write]) if (!symbols.includes(s)) symbols.push(s);
  }
  if (!start) return { ok: false, error: 'There are no rules here. Write at least one, such as: go 1 -> 0 R go' };
  for (const r of rules.values()) {
    if (r.next !== ACCEPT && r.next !== REJECT && ![...rules.values()].some((o) => o.state === r.next))
      return { ok: false, error: `Line ${r.line}: the next state is ${r.next}, and no rule starts from ${r.next}. If the machine should stop there, send it to accept or reject. Otherwise check the spelling.` };
  }
  return { ok: true, machine: { start, rules, states, symbols } };
}

export type Config = { state: string; tape: Map<number, string>; head: number; steps: number };
export type Halt = { verdict: 'accept' | 'reject'; why: string };

export function begin(m: Machine, input: string): Config {
  const tape = new Map<number, string>();
  [...input].forEach((c, i) => { if (c !== BLANK) tape.set(i, c); });
  return { state: m.start, tape, head: 0, steps: 0 };
}

export const reading = (c: Config) => c.tape.get(c.head) ?? BLANK;

/** Why the machine cannot move from here, or null if it can. */
export function halted(m: Machine, c: Config): Halt | null {
  if (c.state === ACCEPT) return { verdict: 'accept', why: 'It is in the state accept.' };
  if (c.state === REJECT) return { verdict: 'reject', why: 'It is in the state reject.' };
  if (!m.rules.has(key(c.state, reading(c)))) return { verdict: 'reject', why: `There is no rule for state ${c.state} reading ${reading(c) === BLANK ? 'a blank' : reading(c)}, so it stops and rejects.` };
  return null;
}

/** One move, changing the configuration in place. Returns the rule used, or null if the machine had already halted. */
export function step(m: Machine, c: Config): Rule | null {
  if (halted(m, c)) return null;
  const r = m.rules.get(key(c.state, reading(c)))!;
  if (r.write === BLANK) c.tape.delete(c.head); else c.tape.set(c.head, r.write);
  c.head += r.move === 'L' ? -1 : r.move === 'R' ? 1 : 0;
  c.state = r.next;
  c.steps++;
  return r;
}

/** The tape from its first to its last non-blank square, with blanks between shown as _. Empty when the tape is blank. */
export function tapeText(c: Config): string {
  if (!c.tape.size) return '';
  const at = [...c.tape.keys()];
  const lo = Math.min(...at), hi = Math.max(...at);
  let out = '';
  for (let i = lo; i <= hi; i++) out += c.tape.get(i) ?? BLANK;
  return out;
}

/** Everything that decides the machine's future, as one string: state, head position and tape. */
export function snapshot(c: Config): string {
  const at = [...c.tape.keys()].sort((a, b) => a - b);
  return `${c.state}|${c.head}|${at.map((i) => `${i}:${c.tape.get(i)}`).join(',')}`;
}

export type Outcome = { how: 'accept' | 'reject' | 'loop' | 'budget'; steps: number; tape: string; why: string; config: Config };

/**
 * Runs to the end, or to the budget. Configurations are remembered while the tape in use is
 * short (LOOP_TAPE squares), so a machine that returns to one is caught: from the same state,
 * head and tape it can only do the same thing again. A machine that never repeats itself,
 * such as one that keeps writing, is not caught, and comes back as 'budget'.
 */
export function run(m: Machine, input: string, budget = BUDGET, from?: Config): Outcome {
  const c = from ?? begin(m, input);
  const seen = new Map<string, number>([[snapshot(c), c.steps]]);
  for (;;) {
    const h = halted(m, c);
    if (h) return { how: h.verdict, steps: c.steps, tape: tapeText(c), why: h.why, config: c };
    if (c.steps >= budget) return { how: 'budget', steps: c.steps, tape: tapeText(c), why: `The lab stopped it after ${budget.toLocaleString('en-GB')} steps. That is the lab's limit, not an answer: it says nothing about whether the machine would ever halt.`, config: c };
    step(m, c);
    if (c.tape.size > LOOP_TAPE) continue;
    const snap = snapshot(c);
    const before = seen.get(snap);
    if (before !== undefined) return { how: 'loop', steps: c.steps, tape: tapeText(c), why: `After ${c.steps} steps it is in exactly the configuration it was in after ${before}: same state, same head position, same tape. From there it can only repeat, so it will never halt.`, config: c };
    seen.set(snap, c.steps);
  }
}

/** Null when the input can be put on the tape, otherwise why not. */
export function inputProblem(input: string): string | null {
  if ([...input].length > MAX_INPUT) return `This lab takes inputs of up to ${MAX_INPUT} symbols, and this one has ${[...input].length}.`;
  if (/\s/.test(input)) return 'The input has a space in it. Type the symbols with nothing between them.';
  if (input.includes(BLANK)) return 'The input has a _ in it, which is the blank. Start the tape with ordinary symbols only.';
  return null;
}

// ---- The lab's machines -------------------------------------------------------------------------------

/** Adds one to a binary number. The mission's version leaves out the rule marked below. */
export const ADD_ONE = `# Walk right to the end of the number
right 0 -> 0 R right
right 1 -> 1 R right
right _ -> _ L carry
# Add one, carrying leftwards
carry 1 -> 0 L carry
carry 0 -> 1 S accept
carry _ -> 1 S accept`;
export const ADD_ONE_BROKEN = ADD_ONE.replace('\ncarry _ -> 1 S accept', '');

export const AN_BN = `# Cross off one a and one b at a time
start a -> X R findb
start Y -> Y R check
start _ -> _ S accept
findb a -> a R findb
findb Y -> Y R findb
findb b -> Y L back
back a -> a L back
back Y -> Y L back
back X -> X R start
# No a's left: only crossed-off b's may remain
check Y -> Y R check
check _ -> _ S accept`;

export const AN_BN_CN = `# Cross off one a, one b and one c at a time
start a -> X R findb
start Y -> Y R check
start _ -> _ S accept
findb a -> a R findb
findb Y -> Y R findb
findb b -> Y R findc
findc b -> b R findc
findc Z -> Z R findc
findc c -> Z L back
back a -> a L back
back b -> b L back
back Y -> Y L back
back Z -> Z L back
back X -> X R start
# No a's left: only crossed-off b's and c's may remain
check Y -> Y R check
check Z -> Z R check
check _ -> _ S accept`;

export const WRITES_FOR_EVER = `# Writes a 1 and moves right, with no way to stop
go _ -> 1 R go
go 1 -> 1 R go`;

export const BACK_AND_FORTH = `# Steps right, then left, then right again
ping _ -> _ R pong
pong _ -> _ L ping`;

export const PRESETS = [
  { id: 'add-one', title: 'Add one to a binary number (one rule missing)', text: ADD_ONE_BROKEN, input: '1011' },
  { id: 'anbn', title: "Some a's, then as many b's", text: AN_BN, input: 'aabb' },
  { id: 'anbncn', title: "As many a's, b's and c's, in that order", text: AN_BN_CN, input: 'aabbcc' },
  { id: 'for-ever', title: 'Writes 1s for ever', text: WRITES_FOR_EVER, input: '' },
  { id: 'back-and-forth', title: 'Back and forth for ever', text: BACK_AND_FORTH, input: '' },
] as const;

/** What adding one should leave on the tape: the same number of digits, or one more when every digit was 1. */
export const plusOne = (bits: string) => (BigInt(`0b${bits}`) + 1n).toString(2).padStart(bits.length, '0');

/** Every binary string from 1 to `max` digits, shortest first. */
export function binaryStrings(max: number): string[] {
  const out: string[] = [];
  for (let n = 1; n <= max; n++) for (let v = 0; v < 2 ** n; v++) out.push(v.toString(2).padStart(n, '0'));
  return out;
}

export const CHECK_DIGITS = 10;
export type AddCheck = { ok: boolean; checked: number; why: string };

/**
 * Five numbers of every length from one more than CHECK_DIGITS up to MAX_INPUT, the longest
 * input the lab takes: all 1s (the carry runs the whole way and off the end), a 1 and then 0s
 * (no carry), a 0 and then 1s (the carry stops on the last square), 1010..., and a fixed
 * scramble. The same list every time, so a verdict never depends on luck.
 */
export function longNumbers(): string[] {
  const out: string[] = [];
  let seed = 20261205;
  for (let n = CHECK_DIGITS + 1; n <= MAX_INPUT; n++) {
    // Begins 11 and ends 00, so it cannot by chance be one of the four patterns beside it.
    let mixed = '11';
    while (mixed.length < n - 2) { seed = (seed * 48271) % 2147483647; mixed += seed & 256 ? '1' : '0'; }
    mixed += '00';
    out.push('1'.repeat(n), `1${'0'.repeat(n - 1)}`, `0${'1'.repeat(n - 1)}`, '10'.repeat(n).slice(0, n), mixed);
  }
  return out;
}

/**
 * Judges an adding machine on every binary number of up to CHECK_DIGITS digits, and on the
 * longNumbers() beyond that: it has to halt in accept with exactly the right digits on the
 * tape. The first failure is named. Every number up to a length and a sample of longer ones,
 * not a proof, and the lab says so.
 *
 * The check once stopped at 8 digits with no longer numbers, and a machine that counted the
 * digits in its states and rejected a ninth passed it. Now such a machine has to count to
 * MAX_INPUT, and then it is right about every number the lab will take.
 */
export function checkAddOne(m: Machine): AddCheck {
  const swept = binaryStrings(CHECK_DIGITS), long = longNumbers();
  const all = [...swept, ...long];
  for (const bits of all) {
    const r = run(m, bits);
    const want = plusOne(bits);
    const shown = r.tape === '' ? 'a blank tape' : r.tape;
    if (r.how === 'budget' || r.how === 'loop') return { ok: false, checked: all.length, why: `On ${bits} it does not halt: ${r.how === 'loop' ? 'it repeats a configuration' : `it was still running after ${BUDGET.toLocaleString('en-GB')} steps`}.` };
    if (r.how === 'reject') return { ok: false, checked: all.length, why: `On ${bits} it stops without accepting, leaving ${shown}. ${r.why}` };
    if (r.tape !== want) return { ok: false, checked: all.length, why: `On ${bits} it accepts and leaves ${shown} on the tape. ${bits} plus one is ${want}.` };
  }
  return { ok: true, checked: all.length, why: `On all ${swept.length.toLocaleString('en-GB')} binary numbers of up to ${CHECK_DIGITS} digits, and on ${long.length} longer ones of up to ${MAX_INPUT} digits, it halts in accept with the right answer on the tape.` };
}

/** How long the strings are that the three-letter step's guard tries exhaustively: 3,280 of them at 7. */
export const THREE_SWEEP = 7;

/** What the Turing Lab holds. The mission reads `seen` and `check`, never the text typed. */
export class TuringLab {
  seen = new Set<string>();
  check: AddCheck | null = null;

  /** Records what a finished run showed. Called by the widget once a run has reached its end, by Run or by stepping. */
  finished(rules: string, input: string, o: Outcome) {
    if (o.how === 'accept' && input === '1011' && o.tape === '1100') this.seen.add('added');
    if (o.how === 'reject' && /^There is no rule/.test(o.why) && /^1+$/.test(input)) this.seen.add('missing-rule');
    if (o.how === 'budget') this.seen.add('budget');
    if (o.how === 'loop') this.seen.add('loop');
    const n = input.length / 3;
    const three = Number.isInteger(n) && n >= 1 && input === 'a'.repeat(n) + 'b'.repeat(n) + 'c'.repeat(n);
    // Only a machine that really does this job counts, so a machine that accepts everything cannot tick the step.
    if (/c/.test(input) && input.length >= 5 && this.decidesThree(rules)) {
      if (three && o.how === 'accept') this.seen.add('three-yes');
      if (!three && o.how === 'reject') this.seen.add('three-no');
    }
  }

  private judged = new Map<string, boolean>();

  /** True when the rules behave as a machine for a^n b^n c^n on everything judgeThree tries. */
  private decidesThree(rules: string): boolean {
    const had = this.judged.get(rules);
    if (had !== undefined) return had;
    const verdict = this.judgeThree(rules);
    this.judged.set(rules, verdict);
    return verdict;
  }

  /**
   * Every string of a, b and c up to THREE_SWEEP symbols, then each longer a^n b^n c^n that
   * fits the lab's input with six near misses of it. A sweep to 6 symbols alone was not
   * enough: ten rules that accept the empty input, abc and aabbcc by walking over them, with
   * no crossing-off at all, passed it and ticked the step. A machine that lists the cases now
   * has to list all of them up to 13 of each letter, which is every input the lab takes.
   */
  private judgeThree(rules: string): boolean {
    const r = readMachine(rules);
    if (!r.ok) return false;
    const right = (w: string, want: boolean) => {
      const o = run(r.machine, w);
      return o.how === (want ? 'accept' : 'reject');
    };
    let words = [''];
    for (let len = 0; len <= THREE_SWEEP; len++) {
      for (const w of words) {
        const n = w.length / 3;
        if (!right(w, Number.isInteger(n) && w === 'a'.repeat(n) + 'b'.repeat(n) + 'c'.repeat(n))) return false;
      }
      words = words.flatMap((w) => ['a', 'b', 'c'].map((c) => w + c));
    }
    for (let n = 3; 3 * n <= MAX_INPUT; n++) {
      const a = 'a'.repeat(n), b = 'b'.repeat(n), c = 'c'.repeat(n);
      if (!right(a + b + c, true)) return false;
      for (const miss of [a + b + c.slice(1), `${a}${b}${c}c`, a + b.slice(1) + c, `${a}${b}b${c}`, a.slice(1) + b + c, a + c + b]) if (!right(miss, false)) return false;
    }
    return true;
  }

  checkAdd(rules: string): AddCheck | { error: string } {
    const r = readMachine(rules);
    if (!r.ok) return { error: r.error };
    this.check = checkAddOne(r.machine);
    if (this.check.ok) this.seen.add('add-fixed');
    return this.check;
  }
}

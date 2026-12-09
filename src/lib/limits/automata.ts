// Finite automata for limits/finite-automata (and reused by limits/regex-engine): machines
// that read a string one symbol at a time and remember only which state they are in.
//
// Everything here is exact. Two machines are compared by walking every pair of states they
// can reach together, so "equivalent" means equal on every string of every length, not on a
// sample: a learner's machine that is wrong on one long string is still caught, with the
// shortest such string. tests/limits-a-automata.test.ts holds each function to something
// that shares no code with it (brute force over every string up to a length, and every run
// of a guessing machine tried one by one).

/** A deterministic machine: from each state, each symbol leads to exactly one state. */
export type Dfa = { states: string[]; alphabet: string[]; start: string; accept: string[]; next: Record<string, Record<string, string>> };
/** A machine that may guess: a symbol can lead to several states or none. The key '' is a move that reads nothing. */
export type Nfa = { states: string[]; alphabet: string[]; start: string; accept: string[]; next: Record<string, Record<string, string[]>> };

/** Null when every character of the input is in the alphabet, otherwise a sentence naming the first that is not. */
export function inputProblem(alphabet: string[], input: string): string | null {
  const at = [...input].findIndex((c) => !alphabet.includes(c));
  if (at < 0) return null;
  return `"${[...input][at]}" (symbol ${at + 1}) is not in this machine's alphabet, which is {${alphabet.join(', ')}}.`;
}

/** What is wrong with a machine's definition, or null. A missing move would otherwise read as "rejects". */
export function dfaProblem(d: Dfa): string | null {
  if (!d.states.length) return 'A machine needs at least one state.';
  if (new Set(d.states).size !== d.states.length) return 'Two states share a name.';
  if (!d.states.includes(d.start)) return `The start state ${d.start} is not one of the states.`;
  for (const a of d.accept) if (!d.states.includes(a)) return `The accepting state ${a} is not one of the states.`;
  for (const s of d.states) for (const c of d.alphabet) {
    const to = d.next[s]?.[c];
    if (to === undefined) return `State ${s} has no move for the symbol ${c}.`;
    if (!d.states.includes(to)) return `State ${s} moves to ${to} on ${c}, and ${to} is not one of the states.`;
  }
  return null;
}

/** The states visited, starting with the start state: one more than the symbols read. */
export function runDfa(d: Dfa, input: string): { path: string[]; accepted: boolean } {
  const path = [d.start];
  for (const c of input) path.push(d.next[path[path.length - 1]][c]);
  return { path, accepted: d.accept.includes(path[path.length - 1]) };
}

export const acceptsDfa = (d: Dfa, input: string) => runDfa(d, input).accepted;

/** The states that can be reached from the start state at all, in the order they are first met. */
export function reachable(d: Dfa): string[] {
  const seen = [d.start];
  for (let i = 0; i < seen.length; i++) for (const c of d.alphabet) { const to = d.next[seen[i]][c]; if (!seen.includes(to)) seen.push(to); }
  return seen;
}

/**
 * Null when the two machines accept exactly the same strings. Otherwise the shortest string
 * they disagree on (the first in alphabet order among the shortest), and what each does with it.
 * It walks pairs of states breadth first. There are at most |a| x |b| pairs, so it always ends.
 */
export function difference(a: Dfa, b: Dfa): null | { word: string; a: boolean; b: boolean } {
  if (a.alphabet.join('\u0000') !== b.alphabet.join('\u0000')) throw new Error('difference: the two machines must have the same alphabet');
  const key = (p: string, q: string) => `${p}\u0000${q}`;
  const queue: { p: string; q: string; word: string }[] = [{ p: a.start, q: b.start, word: '' }];
  const seen = new Set([key(a.start, b.start)]);
  for (let i = 0; i < queue.length; i++) {
    const { p, q, word } = queue[i];
    const pa = a.accept.includes(p), qb = b.accept.includes(q);
    if (pa !== qb) return { word, a: pa, b: qb };
    for (const c of a.alphabet) {
      const np = a.next[p][c], nq = b.next[q][c];
      if (!seen.has(key(np, nq))) { seen.add(key(np, nq)); queue.push({ p: np, q: nq, word: word + c }); }
    }
  }
  return null;
}

/**
 * How many states the smallest machine for the same language has. Unreachable states are
 * dropped, then states are split into groups until no symbol can tell two members of a
 * group apart (Moore's method). The number of groups is the answer.
 */
export function minimalSize(d: Dfa): number {
  const live = reachable(d);
  let group = new Map(live.map((s) => [s, d.accept.includes(s) ? 1 : 0]));
  for (;;) {
    const signature = new Map<string, number>();
    const next = new Map<string, number>();
    for (const s of live) {
      const sig = [group.get(s), ...d.alphabet.map((c) => group.get(d.next[s][c]))].join(',');
      if (!signature.has(sig)) signature.set(sig, signature.size);
      next.set(s, signature.get(sig)!);
    }
    const before = new Set(group.values()).size;
    group = next;
    if (signature.size === before) return signature.size;
  }
}

// ---- Machines that guess ------------------------------------------------------------------------

const inOrder = (n: Nfa, set: Iterable<string>) => { const s = new Set(set); return n.states.filter((x) => s.has(x)); };

/** The set, plus every state reachable from it by moves that read nothing. */
export function closure(n: Nfa, set: string[]): string[] {
  const out = [...set];
  for (let i = 0; i < out.length; i++) for (const to of n.next[out[i]]?.[''] ?? []) if (!out.includes(to)) out.push(to);
  return inOrder(n, out);
}

/** One symbol read from every state in the set at once. */
export function stepNfa(n: Nfa, set: string[], symbol: string): string[] {
  const out = new Set<string>();
  for (const s of set) for (const to of n.next[s]?.[symbol] ?? []) out.add(to);
  return closure(n, [...out]);
}

/** The set of states the machine could be in after each symbol. An empty set means every guess has died. */
export function runNfa(n: Nfa, input: string): { sets: string[][]; accepted: boolean } {
  const sets = [closure(n, [n.start])];
  for (const c of input) sets.push(stepNfa(n, sets[sets.length - 1], c));
  return { sets, accepted: sets[sets.length - 1].some((s) => n.accept.includes(s)) };
}

export const setName = (set: string[]) => `{${set.join(', ')}}`;

/**
 * The subset construction: a deterministic machine whose states are the sets of states the
 * guessing machine could be in. Only sets that can really arise are built. `subsets` maps
 * each new state's name back to the set it stands for.
 */
export function determinise(n: Nfa): { dfa: Dfa; subsets: Record<string, string[]> } {
  const start = closure(n, [n.start]);
  const order = [start];
  const subsets: Record<string, string[]> = { [setName(start)]: start };
  const next: Record<string, Record<string, string>> = {};
  for (let i = 0; i < order.length; i++) {
    const from = setName(order[i]);
    next[from] = {};
    for (const c of n.alphabet) {
      const to = stepNfa(n, order[i], c);
      const name = setName(to);
      if (!(name in subsets)) { subsets[name] = to; order.push(to); }
      next[from][c] = name;
    }
  }
  const states = order.map(setName);
  return { dfa: { states, alphabet: [...n.alphabet], start: setName(start), accept: states.filter((s) => subsets[s].some((x) => n.accept.includes(x))), next }, subsets };
}

/**
 * "The k-th symbol from the end is 1", as a guessing machine with k + 1 states. It waits in
 * q0, and on any 1 it may guess "this is the one" and then counts k - 1 more symbols.
 */
export function kthFromEnd(k: number): Nfa {
  if (!Number.isInteger(k) || k < 1) throw new Error('kthFromEnd: k must be a whole number from 1 up');
  const states = Array.from({ length: k + 1 }, (_, i) => `q${i}`);
  const next: Nfa['next'] = {};
  for (const s of states) next[s] = {};
  next.q0 = { '0': ['q0'], '1': ['q0', 'q1'] };
  for (let i = 1; i < k; i++) next[`q${i}`] = { '0': [`q${i + 1}`], '1': [`q${i + 1}`] };
  return { states, alphabet: ['0', '1'], start: 'q0', accept: [`q${k}`], next };
}

// ---- The lab ------------------------------------------------------------------------------------

export const BITS = ['0', '1'];
export const MAX_STATES = 8;
const q = (i: number) => `q${i}`;

/** A machine from a table: one row per state, the move on 0 then the move on 1, by state number. */
export function table(rows: [number, number][], accept: number[]): Dfa {
  const states = rows.map((_, i) => q(i));
  return { states, alphabet: [...BITS], start: q(0), accept: accept.map(q), next: Object.fromEntries(rows.map(([a, b], i) => [q(i), { '0': q(a), '1': q(b) }])) };
}

export type Target = {
  id: string; title: string;
  /** What the machine has to accept, in a sentence. */
  says: string;
  /** The same thing as a plain function of the string, used by the tests to check `machine`. */
  spec: (word: string) => boolean;
  /** A correct machine. The learner never sees it: their machine is compared with it. */
  machine: Dfa;
  /** True for the one target that starts already built. */
  built?: boolean;
};

export const TARGETS: Target[] = [
  {
    id: 'even-ones', title: 'An even number of 1s', built: true,
    says: 'Accept when the number of 1s read so far is even. Nothing read yet counts as zero 1s, and zero is even.',
    spec: (w) => [...w].filter((c) => c === '1').length % 2 === 0,
    machine: table([[0, 1], [1, 0]], [0]),
  },
  {
    id: 'ends-01', title: 'Ends in 01',
    says: 'Accept when the last two symbols read are 0 then 1.',
    spec: (w) => w.endsWith('01'),
    machine: table([[1, 0], [1, 2], [1, 0]], [2]),
  },
  {
    id: 'no-11', title: 'Never two 1s in a row',
    says: 'Accept as long as the string has not had a 1 straight after a 1. Once it has, nothing read later can fix it.',
    spec: (w) => !w.includes('11'),
    machine: table([[0, 1], [0, 2], [2, 2]], [0, 1]),
  },
  {
    id: 'div3', title: 'A binary number that divides by 3',
    says: 'Read the string as a number written in binary, biggest digit first, and accept when 3 divides it exactly. Nothing read yet counts as 0, which 3 divides.',
    // BigInt, so the check does not depend on the remainder trick the machine itself uses.
    spec: (w) => (w === '' ? 0n : BigInt(`0b${w}`)) % 3n === 0n,
    machine: table([[0, 1], [2, 0], [1, 2]], [0]),
  },
];

export const targetById = (id: string) => TARGETS.find((t) => t.id === id);
/** One state, looping on everything, accepting nothing: the starting point for a machine the learner builds. */
export const blankMachine = (): Dfa => table([[0, 0]], []);
const copy = (d: Dfa): Dfa => ({ states: [...d.states], alphabet: [...d.alphabet], start: d.start, accept: [...d.accept], next: Object.fromEntries(d.states.map((s) => [s, { ...d.next[s] }])) });

export type Check = { target: string; ok: boolean; states: number; smallest: number; word?: string; yours?: boolean };

/**
 * What the Automaton Lab holds. `seen` records what was really done, and the mission reads
 * only that: a machine counts as built when it has been compared with the target and no
 * string of any length tells them apart.
 */
export class AutomatonLab {
  target = 'even-ones';
  machines = new Map<string, Dfa>();
  seen = new Set<string>();
  checks: Check[] = [];
  k = 3;

  get machine(): Dfa {
    if (!this.machines.has(this.target)) this.machines.set(this.target, targetById(this.target)?.built ? copy(targetById(this.target)!.machine) : blankMachine());
    return this.machines.get(this.target)!;
  }

  setTarget(id: string) { if (targetById(id) || id === 'free') this.target = id; }

  addState(): boolean {
    const d = this.machine;
    if (d.states.length >= MAX_STATES) return false;
    const s = q(d.states.length);
    d.states.push(s);
    d.next[s] = { '0': s, '1': s };
    return true;
  }

  /** Removes the last state. Moves that pointed at it are sent back to the start state, and the lab says so. */
  removeState(): boolean {
    const d = this.machine;
    if (d.states.length <= 1) return false;
    const gone = d.states.pop()!;
    delete d.next[gone];
    d.accept = d.accept.filter((a) => a !== gone);
    for (const s of d.states) for (const c of d.alphabet) if (d.next[s][c] === gone) d.next[s][c] = d.start;
    return true;
  }

  setMove(state: string, symbol: string, to: string) { const d = this.machine; if (d.states.includes(state) && d.states.includes(to) && d.alphabet.includes(symbol)) d.next[state][symbol] = to; }
  setAccept(state: string, on: boolean) { const d = this.machine; d.accept = d.states.filter((s) => (s === state ? on : d.accept.includes(s))); }
  /** Puts the current target's machine back to how it started. */
  reset() { this.machines.delete(this.target); }

  /** Runs the machine on a whole input. Null plus a reason when the input has a symbol the machine cannot read. */
  run(input: string): { path: string[]; accepted: boolean } | { error: string } {
    const bad = inputProblem(this.machine.alphabet, input);
    if (bad) return { error: bad };
    const r = runDfa(this.machine, input);
    // The first mission step is about watching the ready-made machine, unchanged, on a real input.
    if (this.target === 'even-ones' && input.length >= 3 && difference(this.machine, targetById('even-ones')!.machine) === null) this.seen.add('ran-built');
    return r;
  }

  /** Compares the learner's machine with the target on every string there is. */
  check(): Check | null {
    const t = targetById(this.target);
    if (!t) return null;
    const diff = difference(this.machine, t.machine);
    const c: Check = { target: t.id, ok: diff === null, states: this.machine.states.length, smallest: minimalSize(t.machine), ...(diff ? { word: diff.word, yours: diff.a } : {}) };
    this.checks.push(c);
    if (c.ok) this.seen.add(`built:${t.id}`);
    return c;
  }

  setK(k: number) { if (Number.isInteger(k) && k >= 2 && k <= 5) this.k = k; }
  get nfa(): Nfa { return kthFromEnd(this.k); }

  runNfa(input: string): { sets: string[][]; accepted: boolean } | { error: string } {
    const bad = inputProblem(BITS, input);
    if (bad) return { error: bad };
    const r = runNfa(this.nfa, input);
    if (r.sets.some((s) => s.length >= 3)) this.seen.add('nfa-three');
    return r;
  }

  convert(): { dfa: Dfa; subsets: Record<string, string[]>; smallest: number } {
    const r = determinise(this.nfa);
    this.seen.add(`converted:${this.k}`);
    return { ...r, smallest: minimalSize(r.dfa) };
  }
}

/** What a failed check says: the string, what the learner's machine did, and what it should have done. */
export function explainCheck(c: Check): string {
  if (c.ok) {
    const extra = c.states > c.smallest ? ` It uses ${c.states} states, and the smallest machine for this needs ${c.smallest}.` : ` It uses ${c.states} ${c.states === 1 ? 'state' : 'states'}, and no machine for this can use fewer.`;
    return `Correct on every string there is, of any length: no input makes your machine and the target disagree.${extra}`;
  }
  const shown = c.word === '' ? 'the empty string (nothing read at all)' : `"${c.word}"`;
  return `Not yet. Shortest string it gets wrong: ${shown}. Your machine ${c.yours ? 'accepts' : 'rejects'} it, and it should ${c.yours ? 'reject' : 'accept'} it.`;
}

export const lastCheck = (lab: AutomatonLab, target: string) => lab.checks.filter((c) => c.target === target).at(-1);

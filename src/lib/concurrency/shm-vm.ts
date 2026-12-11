// Runs a parsed program one step at a time. There is no scheduler in here and no clock:
// whoever calls `apply` chooses which thread moves next, and the same choices always give
// the same state. That is the whole design. A race a learner can replay teaches more than
// one that turns up once in a thousand runs, and it lets shm-explore.ts visit every state.
//
// What this leaves out, and the lessons say so: real schedulers (time slices, priorities,
// cores), real memory beyond the store buffer, interrupts, and how long anything takes.

import type { Cond, Instr, Operand, Program } from './shm-lang.ts';

export type ThreadState = {
  pc: number;
  locals: number[];
  /** Asleep on this condition variable, or -1. */
  asleep: number;
  /** Woken from a wait and needing this lock back before it can go on, or -1. */
  reacquire: number;
  /** Store buffer, oldest first: writes this thread has made that memory has not seen. */
  buf: [number, number][];
};
export type State = {
  shared: number[];
  /** Thread index holding each lock, or -1. */
  owner: number[];
  /** Threads asleep on each condition variable, longest sleeper first. */
  sleepers: number[][];
  sems: number[];
  queues: number[][];
  threads: ThreadState[];
  crash: { thread: number; line: number; message: string } | null;
};
/** `wake` picks which sleeper a signal wakes (an index into the sleepers list). 0, the longest sleeper, when absent. */
export type Action = { t: number; kind: 'step' | 'flush'; wake?: number };
export type Blocked =
  | { kind: 'ready' }
  | { kind: 'done' }
  | { kind: 'lock'; lock: number; holder: number }
  | { kind: 'sem'; sem: number }
  | { kind: 'asleep'; cond: number }
  | { kind: 'woken'; lock: number; holder: number };

export function initial(p: Program, init: Record<string, number> = {}): State {
  for (const k of Object.keys(init)) if (!p.shared.some((v) => v.name === k)) throw new Error(`no shared variable called ${k}`);
  const s: State = {
    shared: p.shared.map((v) => init[v.name] ?? v.init),
    owner: p.locks.map(() => -1),
    sleepers: p.conds.map(() => []),
    sems: p.sems.map((x) => x.init),
    queues: p.queues.map(() => []),
    threads: p.threads.map((t) => ({ pc: 0, locals: t.locals.map(() => 0), asleep: -1, reacquire: -1, buf: [] })),
    crash: null,
  };
  p.threads.forEach((_, t) => settle(p, s, t));
  return s;
}

const clone = (s: State): State => ({
  shared: s.shared.slice(),
  owner: s.owner.slice(),
  sleepers: s.sleepers.map((x) => x.slice()),
  sems: s.sems.slice(),
  queues: s.queues.map((x) => x.slice()),
  threads: s.threads.map((t) => ({ pc: t.pc, locals: t.locals.slice(), asleep: t.asleep, reacquire: t.reacquire, buf: t.buf.map((b) => [b[0], b[1]] as [number, number]) })),
  crash: s.crash,
});

/** One string per distinct state: what the explorer remembers having seen. */
export const key = (s: State): string =>
  [s.shared.join(','), s.owner.join(','), s.sleepers.map((x) => x.join('.')).join(','), s.sems.join(','), s.queues.map((x) => x.join('.')).join(','),
    s.threads.map((t) => `${t.pc}:${t.locals.join('.')}:${t.asleep}:${t.reacquire}:${t.buf.map((b) => b.join('=')).join('.')}`).join('|'), s.crash ? `!${s.crash.thread}:${s.crash.line}` : ''].join(';');

// A jump is the bottom of a loop going back to its top. It is not a step anyone schedules.
function settle(p: Program, s: State, t: number) {
  const code = p.threads[t].code, th = s.threads[t];
  while (th.pc < code.length && code[th.pc].op === 'jump') th.pc = (code[th.pc] as { to: number }).to;
}

export function blocked(p: Program, s: State, t: number): Blocked {
  const th = s.threads[t], code = p.threads[t].code;
  if (th.asleep >= 0) return { kind: 'asleep', cond: th.asleep };
  if (th.reacquire >= 0) return s.owner[th.reacquire] < 0 ? { kind: 'ready' } : { kind: 'woken', lock: th.reacquire, holder: s.owner[th.reacquire] };
  if (th.pc >= code.length) return { kind: 'done' };
  const ins = code[th.pc];
  if (ins.op === 'lock' && s.owner[ins.m] >= 0) return { kind: 'lock', lock: ins.m, holder: s.owner[ins.m] };
  if (ins.op === 'semwait' && s.sems[ins.s] <= 0) return { kind: 'sem', sem: ins.s };
  return { kind: 'ready' };
}

export type Status = 'running' | 'finished' | 'deadlock' | 'crashed';
export function status(p: Program, s: State): Status {
  if (s.crash) return 'crashed';
  if (actions(p, s).length) return 'running';
  return s.threads.every((_, t) => blocked(p, s, t).kind === 'done') ? 'finished' : 'deadlock';
}

/** Every move the scheduler may make next. With wake 'any', a signal with several sleepers is one action per sleeper. */
export function actions(p: Program, s: State, wake: 'first' | 'any' = 'first'): Action[] {
  if (s.crash) return [];
  const out: Action[] = [];
  s.threads.forEach((th, t) => {
    if (blocked(p, s, t).kind === 'ready') {
      const ins = th.reacquire >= 0 ? undefined : p.threads[t].code[th.pc];
      const n = ins?.op === 'signal' ? s.sleepers[ins.c].length : 0;
      if (wake === 'any' && n > 1) for (let w = 0; w < n; w++) out.push({ t, kind: 'step', wake: w });
      else out.push({ t, kind: 'step' });
    }
    if (th.buf.length) out.push({ t, kind: 'flush' });
  });
  return out;
}

export const sameAction = (a: Action, b: Action) => a.t === b.t && a.kind === b.kind && (a.wake ?? 0) === (b.wake ?? 0);

const holds = (c: Cmp, a: number, b: number) => (c === '==' ? a === b : c === '!=' ? a !== b : c === '<' ? a < b : c === '<=' ? a <= b : c === '>' ? a > b : a >= b);
type Cmp = Cond['cmp'];

/** Applies one action and says, in a sentence, what it did. Never changes the state it is given. */
export function apply(p: Program, before: State, a: Action): { state: State; note: string } {
  if (!actions(p, before, 'any').some((x) => x.t === a.t && x.kind === a.kind) ) throw new Error(`thread ${p.threads[a.t]?.name ?? a.t} cannot ${a.kind} here`);
  const s = clone(before);
  const th = s.threads[a.t], def = p.threads[a.t], me = def.name;
  const name = (x: number) => p.shared[x].name;
  const read = (x: number) => { for (let i = th.buf.length - 1; i >= 0; i--) if (th.buf[i][0] === x) return th.buf[i][1]; return s.shared[x]; };
  const val = (o: Operand): number => (o.k === 'const' ? o.v : o.k === 'local' ? th.locals[o.i] : o.k === 'shared' ? read(o.i) : s.queues[o.q].length);
  const say = (o: Operand): string => (o.k === 'const' ? String(o.v) : o.k === 'local' ? def.locals[o.i] : o.k === 'shared' ? name(o.i) : `len(${p.queues[o.q].name})`);
  const crash = (line: number, message: string) => { s.crash = { thread: a.t, line, message }; return { state: s, note: `${me} stopped the program: ${message}` }; };
  const wakeUp = (c: number, at: number, lock: string) => { const w = s.sleepers[c].splice(at, 1)[0]; s.threads[w].asleep = -1; return `${p.threads[w].name} is awake and needs ${lock} back before it can go on`; };

  if (a.kind === 'flush') {
    const [x, v] = th.buf.shift()!;
    s.shared[x] = v;
    return { state: s, note: `${me}'s oldest buffered write reached memory: ${name(x)} is now ${v}.` };
  }
  if (th.reacquire >= 0) {
    const m = th.reacquire;
    s.owner[m] = a.t; th.reacquire = -1; th.pc++;
    settle(p, s, a.t);
    return { state: s, note: `${me} took ${p.locks[m]} back and carries on after its wait.` };
  }
  const ins: Instr = def.code[th.pc];
  // Everything except a plain read, write or local sum waits for this thread's own buffered
  // writes to reach memory first, as an x86 LOCK-prefixed instruction or MFENCE does. Without
  // this, a lock would not protect what it guards once store buffers are switched on.
  let drained = '';
  if (th.buf.length && !['assign', 'branch', 'repeat', 'assert'].includes(ins.op)) {
    const n = th.buf.length;
    for (const [x, v] of th.buf) s.shared[x] = v;
    th.buf = [];
    drained = ` First its ${n} buffered write${n === 1 ? '' : 's'} reached memory.`;
  }
  const next = () => { th.pc++; settle(p, s, a.t); };
  const done = (note: string) => { next(); return { state: s, note: note + drained }; };

  switch (ins.op) {
    case 'assign': {
      const x = val(ins.a), y = ins.b ? val(ins.b) : 0;
      const v = !ins.bop ? x : ins.bop === '+' ? x + y : ins.bop === '-' ? x - y : x * y;
      if (!Number.isSafeInteger(v) || Math.abs(v) > 1e12) return crash(ins.line, 'a number grew too large for this lab.');
      const rhs = ins.bop ? `${say(ins.a)} ${ins.bop} ${say(ins.b!)}` : say(ins.a);
      if (ins.dst.k === 'local') {
        th.locals[ins.dst.i] = v;
        const from = [ins.a, ins.b].find((o) => o && (o.k === 'shared' || o.k === 'len'));
        if (from && from.k === 'shared') {
          const own = th.buf.some((b) => b[0] === from.i);
          return done(`${me} read ${name(from.i)}${own ? ' from its own store buffer' : ''} and now has ${def.locals[ins.dst.i]} = ${v}.`);
        }
        if (from && from.k === 'len') return done(`${me} read how many items ${p.queues[from.q].name} holds and now has ${def.locals[ins.dst.i]} = ${v}.`);
        return done(`${me} worked out ${def.locals[ins.dst.i]} = ${rhs}, which is ${v}. Nothing shared was touched.`);
      }
      if (p.tso) {
        th.buf.push([ins.dst.i, v]);
        return done(`${me} put "${name(ins.dst.i)} = ${v}" in its store buffer. Memory still says ${name(ins.dst.i)} is ${s.shared[ins.dst.i]}, and that is what other threads read.`);
      }
      s.shared[ins.dst.i] = v;
      return done(`${me} wrote ${v} to ${name(ins.dst.i)}.`);
    }
    case 'atomic_add': {
      s.shared[ins.x] += val(ins.by);
      return done(`${me} added ${val(ins.by)} to ${name(ins.x)} in one step that nothing can split. It is now ${s.shared[ins.x]}.`);
    }
    case 'tas': {
      const old = s.shared[ins.x];
      s.shared[ins.x] = 1; th.locals[ins.dst] = old;
      return done(old === 0 ? `${me} ran test_and_set: ${name(ins.x)} was 0 and is now 1, in one step. ${me} has it.` : `${me} ran test_and_set: ${name(ins.x)} was already 1, so ${me} did not get it.`);
    }
    case 'cas': {
      const old = val(ins.old), nw = val(ins.nw);
      const ok = s.shared[ins.x] === old;
      const saw = s.shared[ins.x];
      if (ok) s.shared[ins.x] = nw;
      th.locals[ins.dst] = ok ? 1 : 0;
      return done(ok ? `${me} ran compare_and_swap: ${name(ins.x)} was still ${old}, so it is now ${nw}.` : `${me} ran compare_and_swap: it expected ${name(ins.x)} to be ${old}, but found ${saw}. Nothing was written.`);
    }
    case 'trylock': {
      const free = s.owner[ins.m] < 0;
      if (free) s.owner[ins.m] = a.t;
      th.locals[ins.dst] = free ? 1 : 0;
      return done(free ? `${me} tried ${p.locks[ins.m]} and took it.` : `${me} tried ${p.locks[ins.m]}: ${p.threads[s.owner[ins.m]].name} holds it, so ${me} got 0 back and did not wait.`);
    }
    case 'lock':
      s.owner[ins.m] = a.t;
      return done(`${me} took lock ${p.locks[ins.m]}.`);
    case 'unlock':
      if (s.owner[ins.m] !== a.t) return crash(ins.line, `${me} unlocked ${p.locks[ins.m]} without holding it.`);
      s.owner[ins.m] = -1;
      return done(`${me} released lock ${p.locks[ins.m]}.`);
    case 'wait':
      if (s.owner[ins.m] !== a.t) return crash(ins.line, `${me} called wait without holding ${p.locks[ins.m]}.`);
      s.owner[ins.m] = -1; s.sleepers[ins.c].push(a.t); th.asleep = ins.c; th.reacquire = ins.m;
      // pc stays on the wait: the thread still has to take the lock back before it moves on.
      return { state: s, note: `${me} released ${p.locks[ins.m]} and went to sleep on ${p.conds[ins.c]}, in one step.${drained}` };
    case 'signal': {
      const n = s.sleepers[ins.c].length;
      if (!n) return done(`${me} signalled ${p.conds[ins.c]}, but nobody was asleep on it. A signal is not remembered.`);
      const at = a.wake ?? 0;
      if (at < 0 || at >= n) throw new Error(`no sleeper ${at} on ${p.conds[ins.c]}`);
      const sleeper = s.sleepers[ins.c][at];
      return done(`${me} signalled ${p.conds[ins.c]}: ${wakeUp(ins.c, at, p.locks[s.threads[sleeper].reacquire])}.`);
    }
    case 'broadcast': {
      const n = s.sleepers[ins.c].length;
      if (!n) return done(`${me} broadcast on ${p.conds[ins.c]}, but nobody was asleep on it.`);
      const woke: string[] = [];
      while (s.sleepers[ins.c].length) { woke.push(p.threads[s.sleepers[ins.c][0]].name); wakeUp(ins.c, 0, ''); }
      return done(`${me} broadcast on ${p.conds[ins.c]}: ${woke.join(' and ')} ${woke.length === 1 ? 'is' : 'are'} awake, and each needs the lock back before it can go on.`);
    }
    case 'semwait':
      s.sems[ins.s]--;
      return done(`${me} took 1 from ${p.sems[ins.s].name}, which is now ${s.sems[ins.s]}.`);
    case 'sempost':
      s.sems[ins.s]++;
      return done(`${me} added 1 to ${p.sems[ins.s].name}, which is now ${s.sems[ins.s]}.`);
    case 'push': {
      const q = p.queues[ins.q];
      if (s.queues[ins.q].length >= q.cap) return crash(ins.line, `${me} pushed onto ${q.name}, which was already full (${q.cap} of ${q.cap}).`);
      s.queues[ins.q].push(val(ins.v));
      return done(`${me} pushed ${val(ins.v)} onto ${q.name}, which now holds ${s.queues[ins.q].length} of ${q.cap}.`);
    }
    case 'pop': {
      const q = p.queues[ins.q];
      if (!s.queues[ins.q].length) return crash(ins.line, `${me} popped from ${q.name}, which was empty.`);
      th.locals[ins.dst] = s.queues[ins.q].shift()!;
      return done(`${me} popped ${th.locals[ins.dst]} from ${q.name}, which now holds ${s.queues[ins.q].length} of ${q.cap}.`);
    }
    case 'fence':
      return drained ? done(`${me} reached fence().`) : done(`${me} reached fence() with nothing in its store buffer.`);
    case 'assert': {
      const x = val(ins.cond.a), y = val(ins.cond.b);
      if (!holds(ins.cond.cmp, x, y)) return crash(ins.line, `${me}'s check "${ins.cond.text}" was false: ${say(ins.cond.a)} was ${x}${ins.cond.b.k === 'const' ? '' : ` and ${say(ins.cond.b)} was ${y}`}.`);
      return done(`${me} checked "${ins.cond.text}" and it holds.`);
    }
    case 'branch': {
      const yes = holds(ins.cond.cmp, val(ins.cond.a), val(ins.cond.b));
      if (yes) return done(`${me} tested "${ins.cond.text}": true, so it goes into the block.`);
      th.pc = ins.to; settle(p, s, a.t);
      return { state: s, note: `${me} tested "${ins.cond.text}": false, so it ${ins.kind === 'while' ? 'leaves the loop' : 'skips the block'}.` };
    }
    case 'repeat': {
      if (th.locals[ins.ctr] < ins.n) { th.locals[ins.ctr]++; return done(`${me} starts round ${th.locals[ins.ctr]} of ${ins.n}.`); }
      th.locals[ins.ctr] = 0; th.pc = ins.to; settle(p, s, a.t);
      return { state: s, note: `${me} has done its ${ins.n} rounds.` };
    }
    case 'jump':
      throw new Error('a jump is never a step');
  }
}

/** Why a thread is not moving, for the learner. Empty when it can move. */
export function blockedText(p: Program, s: State, t: number): string {
  const b = blocked(p, s, t), th = s.threads[t];
  const who = (h: number) => (h === t ? 'itself' : p.threads[h].name);
  switch (b.kind) {
    case 'ready': return '';
    case 'done': return th.buf.length ? `finished, with ${th.buf.length} write${th.buf.length === 1 ? '' : 's'} still in its store buffer` : 'finished';
    case 'lock': return `waiting for lock ${p.locks[b.lock]}, held by ${who(b.holder)}`;
    case 'sem': return `waiting on semaphore ${p.sems[b.sem].name}, which is 0`;
    case 'asleep': return `asleep on ${p.conds[b.cond]}, until someone signals it`;
    case 'woken': return `awake, waiting to take ${p.locks[b.lock]} back from ${who(b.holder)}`;
  }
}

/** The values an outcome is made of: shared variables, queues, and any watched locals. */
export function observed(p: Program, s: State): { name: string; value: string }[] {
  return [
    ...p.shared.map((v, i) => ({ name: v.name, value: String(s.shared[i]) })),
    ...p.queues.map((q, i) => ({ name: q.name, value: `[${s.queues[i].join(', ')}]` })),
    ...p.watch.map((w) => ({ name: w.name, value: String(s.threads[w.thread].locals[w.local]) })),
  ];
}
export const observedText = (p: Program, s: State) => observed(p, s).map((o) => `${o.name} = ${o.value}`).join(', ');

/** What is stuck and on what, when nothing can move and not everyone has finished. */
export const stuckText = (p: Program, s: State) =>
  p.threads.map((t, i) => ({ t, why: blockedText(p, s, i), kind: blocked(p, s, i).kind })).filter((x) => x.kind !== 'done').map((x) => `${x.t.name} is ${x.why}`).join('; ');

/**
 * The threads in a circle of lock-waits, each waiting for a lock the next one holds, or null.
 * A thread waiting for a lock it holds itself is a circle of one. Only locks have a holder to
 * point at: a thread asleep on a condition or waiting on a semaphore has no arrow, because
 * nothing in the state says who was supposed to wake it.
 */
export function waitCircle(p: Program, s: State): number[] | null {
  const next = (t: number) => { const b = blocked(p, s, t); return b.kind === 'lock' || b.kind === 'woken' ? b.holder : -1; };
  for (let from = 0; from < s.threads.length; from++) {
    const seen: number[] = [];
    let t = from;
    while (t >= 0 && !seen.includes(t)) { seen.push(t); t = next(t); }
    if (t >= 0) return seen.slice(seen.indexOf(t));
  }
  return null;
}

/**
 * What the page says when nothing can move and not every thread has finished. "Deadlock" is
 * kept for the case the deadlock lesson defines, a circular wait. Saying it of a thread waiting
 * for a lock whose holder has finished, or for a signal nobody is left to send, would use the
 * word for states that fail the lesson's own fourth condition. The other sentence does not say
 * "this is not a deadlock" either: with semaphores there can be a circle this function cannot see.
 */
export const stuckSentence = (p: Program, s: State) =>
  `Nothing can move, and not every thread has finished: ${waitCircle(p, s) ? 'this is a deadlock.' : 'the program is stuck for good.'}`;

/** A small seeded generator (mulberry32), so a "random" schedule can be run again exactly. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Runs to the end with a seeded scheduler that picks evenly among the moves on offer. */
export function runSeeded(p: Program, seed: number, maxSteps = 2000, from?: State): { state: State; trace: Action[]; cutOff: boolean } {
  const next = rng(seed);
  let s = from ?? initial(p);
  const trace: Action[] = [];
  for (let n = 0; n < maxSteps; n++) {
    const acts = actions(p, s);
    if (!acts.length) return { state: s, trace, cutOff: false };
    const a = acts[Math.floor(next() * acts.length)];
    s = apply(p, s, a).state;
    trace.push(a);
  }
  return { state: s, trace, cutOff: true };
}

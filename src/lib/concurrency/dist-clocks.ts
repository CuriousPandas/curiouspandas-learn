// Logical clocks for the "No clock agrees, so count events instead" lesson.
//
// Nothing here runs in parallel. A run is a list of events that the learner (or a test)
// creates one at a time: a local event, the sending of a message, or the delivery of a
// message that was sent earlier. Messages may be delivered in any order, or never.
//
// Two things are computed for every event, by Lamport's rules IR1 and IR2 (1978) and by the
// vector rule of Fidge and Mattern (1988-89). A third thing is computed without looking at
// either clock: whether one event happened before another, by following the arrows of the
// run. The clocks are judged against that, here in the lab and in the tests, so a mistake
// in a clock rule cannot agree with itself and pass.

export type Kind = 'local' | 'send' | 'recv';
export type Ev = {
  id: number;
  proc: number;
  /** 1 for the process's first event, 2 for its second... */
  seq: number;
  kind: Kind;
  lamport: number;
  vector: number[];
  /** The message sent or received, for send and recv events. */
  msg?: number;
  /** For a recv: the receiver's Lamport clock before the message arrived. */
  before?: number;
};
export type Msg = { id: number; from: number; to: number; lamport: number; vector: number[]; sent: number; received: number | null };
export type Relation = 'same' | 'before' | 'after' | 'concurrent';

export const PROC_NAMES = ['A', 'B', 'C', 'D', 'E'];
export const evName = (e: Ev) => `${PROC_NAMES[e.proc]}${e.seq}`;

export class ClockSim {
  n: number;
  events: Ev[] = [];
  msgs: Msg[] = [];
  /** Each process's Lamport clock, and its vector. Both start at zero. */
  lamport: number[];
  vector: number[][];

  constructor(n = 3) {
    this.n = n;
    this.lamport = Array(n).fill(0);
    this.vector = Array.from({ length: n }, () => Array(n).fill(0));
  }

  private add(proc: number, kind: Kind, extra: Partial<Ev> = {}): Ev {
    const seq = this.events.filter((e) => e.proc === proc).length + 1;
    const e: Ev = { id: this.events.length, proc, seq, kind, lamport: this.lamport[proc], vector: [...this.vector[proc]], ...extra };
    this.events.push(e);
    return e;
  }

  /** IR1: a process increments its clock between any two successive events. */
  private tick(proc: number) {
    this.lamport[proc] += 1;
    this.vector[proc][proc] += 1;
  }

  local(proc: number): Ev {
    this.tick(proc);
    return this.add(proc, 'local');
  }

  /** IR2(a): the message carries the sender's clock at the send event. */
  send(from: number, to: number): Msg {
    if (from === to) throw new Error('a process does not send a message to itself in this lab');
    this.tick(from);
    const id = this.msgs.length;
    const e = this.add(from, 'send', { msg: id });
    const m: Msg = { id, from, to, lamport: e.lamport, vector: [...e.vector], sent: e.id, received: null };
    this.msgs.push(m);
    return m;
  }

  /** IR2(b): on receipt the clock is set later than the message's timestamp. max + 1 is the usual way to do that. */
  deliver(msgId: number): Ev {
    const m = this.msgs[msgId];
    if (!m) throw new Error(`no message ${msgId}`);
    if (m.received !== null) throw new Error(`message ${msgId} was already delivered`);
    const p = m.to;
    const before = this.lamport[p];
    this.lamport[p] = Math.max(this.lamport[p], m.lamport) + 1;
    for (let i = 0; i < this.n; i++) this.vector[p][i] = Math.max(this.vector[p][i], m.vector[i]);
    this.vector[p][p] += 1;
    const e = this.add(p, 'recv', { msg: msgId, before });
    m.received = e.id;
    return e;
  }

  pending(): Msg[] { return this.msgs.filter((m) => m.received === null); }

  /** The arrows of the run: each event to the next on its own process, and each send to its receipt. Uses no clock. */
  arrows(): [number, number][] {
    const out: [number, number][] = [];
    const last: (number | undefined)[] = Array(this.n).fill(undefined);
    for (const e of this.events) {
      const prev = last[e.proc];
      if (prev !== undefined) out.push([prev, e.id]);
      last[e.proc] = e.id;
    }
    for (const m of this.msgs) if (m.received !== null) out.push([m.sent, m.received]);
    return out;
  }

  /** Lamport's "happened before": is there a path of arrows from a to b? Found by search, never by a clock. */
  happenedBefore(a: number, b: number): boolean { return this.path(a, b) !== null; }

  /** A shortest chain of events from a to b along the arrows, or null when there is none. */
  path(a: number, b: number): number[] | null {
    if (a === b) return null;
    const next = new Map<number, number[]>();
    for (const [x, y] of this.arrows()) next.set(x, [...(next.get(x) ?? []), y]);
    const from = new Map<number, number>([[a, -1]]);
    const queue = [a];
    while (queue.length) {
      const x = queue.shift()!;
      for (const y of next.get(x) ?? []) {
        if (from.has(y)) continue;
        from.set(y, x);
        if (y === b) {
          const chain = [b];
          for (let c = x; c !== -1; c = from.get(c)!) chain.unshift(c);
          return chain;
        }
        queue.push(y);
      }
    }
    return null;
  }

  relation(a: number, b: number): Relation {
    if (a === b) return 'same';
    if (this.happenedBefore(a, b)) return 'before';
    if (this.happenedBefore(b, a)) return 'after';
    return 'concurrent';
  }
}

/** u <= v in every position. */
export const vecLeq = (u: number[], v: number[]) => u.every((x, i) => x <= v[i]);
/** Mattern's Definition 4: u < v when u <= v and u differs from v. */
export const vecLess = (u: number[], v: number[]) => vecLeq(u, v) && u.some((x, i) => x !== v[i]);
/** What two vectors say on their own, with no access to the run. */
export function vectorVerdict(u: number[], v: number[]): Relation {
  if (u.every((x, i) => x === v[i])) return 'same';
  if (vecLess(u, v)) return 'before';
  if (vecLess(v, u)) return 'after';
  return 'concurrent';
}

/** Lamport's total order: by clock, ties broken by a fixed order of the processes. Negative when a comes first. */
export const totalOrder = (a: Ev, b: Ev) => a.lamport - b.lamport || a.proc - b.proc;

/** What the lab says about a pair the learner picked, and what the mission reads. */
export type Comparison = {
  a: number; b: number;
  truth: Relation;
  byVector: Relation;
  /** The pair's Lamport times, in the order (a, b). */
  lamport: [number, number];
  crossProcess: boolean;
};

export class ClockLab {
  sim = new ClockSim(3);
  compared: Comparison[] = [];
  /** What has been seen so far. Kept when the learner clears the run, so a full lab does not cost them their progress. */
  seen = { everyone: false, delivered: false, jump: false, level: false, reorder: false };

  local(proc: number): Ev { return this.note(this.sim.local(proc)); }
  send(from: number, to: number): Msg { const m = this.sim.send(from, to); this.note(this.sim.events[m.sent]); return m; }
  deliver(msgId: number): Ev { return this.note(this.sim.deliver(msgId)); }
  /** Clear the run and keep what was learned from it. */
  clear() { this.sim = new ClockSim(3); }

  private note(e: Ev): Ev {
    const sim = this.sim;
    if (Array.from({ length: sim.n }, (_, p) => p).every((p) => sim.events.some((x) => x.proc === p))) this.seen.everyone = true;
    if (e.kind === 'recv') {
      this.seen.delivered = true;
      // A delivery that pulled the receiver's clock forward: the message's time was ahead of it.
      if (e.lamport - e.before! > 1) this.seen.jump = true;
      // And one that did not: the receiver was already at or past the message's time, so it only ticked.
      else this.seen.level = true;
      // Two messages from one process to another, delivered in the opposite order to the one they were sent in.
      if (sim.msgs.some((m1) => sim.msgs.some((m2) => m1.from === m2.from && m1.to === m2.to && m1.sent < m2.sent && m1.received !== null && m2.received !== null && m2.received < m1.received))) this.seen.reorder = true;
    }
    return e;
  }

  compare(a: number, b: number): Comparison {
    const ea = this.sim.events[a], eb = this.sim.events[b];
    if (!ea || !eb) throw new Error('no such event');
    const c: Comparison = { a, b, truth: this.sim.relation(a, b), byVector: vectorVerdict(ea.vector, eb.vector), lamport: [ea.lamport, eb.lamport], crossProcess: ea.proc !== eb.proc };
    this.compared.push(c);
    return c;
  }
}

export const everyoneActed = (l: ClockLab) => l.seen.everyone;
export const delivered = (l: ClockLab) => l.seen.delivered;
export const sawJump = (l: ClockLab) => l.seen.jump;
export const sawLevel = (l: ClockLab) => l.seen.level;
export const sawReorder = (l: ClockLab) => l.seen.reorder;
/** Compared a pair linked across two processes by a chain of messages. */
export const comparedCausal = (l: ClockLab) => l.compared.some((c) => c.crossProcess && (c.truth === 'before' || c.truth === 'after'));
/** Compared a concurrent pair whose Lamport times differ: the pair that a Lamport time on its own gets wrong. */
export const comparedMisleading = (l: ClockLab) => l.compared.some((c) => c.truth === 'concurrent' && c.lamport[0] !== c.lamport[1]);

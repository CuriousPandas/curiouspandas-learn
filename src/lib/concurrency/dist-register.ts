// One value kept on three machines, and a checker that says whether what the clients saw
// could have come from a single copy. For "Linearizable, eventual, and the network that split".
//
// Two separate things live here.
//
// 1. A linearizability checker for histories of reads and writes on one register, after
//    Herlihy and Wing (1990). It is written twice, by two different methods, and the tests
//    compare the two on every small history, because a checker that is wrong makes every
//    verdict in the lab wrong.
// 2. A three-node store with a network the learner can cut, in two designs: one that answers
//    from the nearest copy, and one that answers only with a majority. Requests in this lab
//    never overlap: each finishes before the next begins. Real requests overlap, and the
//    fixed histories in HISTORIES are there to show what the definition says then.

export type Op = {
  id: number;
  client: string;
  kind: 'write' | 'read';
  /** The value written, or the value the read returned. */
  value: string;
  /** When the request was made and when its answer came back. `end: null` is a request that never got an answer. */
  start: number;
  end: number | null;
};

export const INITIAL = '0';

/** a finished before b began: the order that a linearization has to keep. */
const precedes = (a: Op, b: Op) => a.end !== null && a.end < b.start;

export type Verdict = { ok: true; order: number[] } | { ok: false; tried: number };

/**
 * Is there an order of the operations, one at a time, that (1) keeps every "finished before
 * the other began", and (2) is a correct history of a single register: each read returns the
 * latest write before it? A request with no answer may have taken effect or not, so it may be
 * placed anywhere after its start, or left out.
 *
 * Method: build the order from the front. At each point, any operation may come next if no
 * other unplaced, answered operation finished before it began. Dead ends are remembered.
 */
export function linearizable(ops: Op[], initial = INITIAL): Verdict {
  const n = ops.length;
  if (n > 20) throw new Error('this checker is for small histories');
  const dead = new Set<string>();
  let tried = 0;
  const order: number[] = [];
  const go = (placed: number, value: string): boolean => {
    // Done when every answered operation is placed. Unanswered ones may be left out.
    let allAnswered = true;
    for (let i = 0; i < n; i++) if (!(placed & (1 << i)) && ops[i].end !== null) allAnswered = false;
    if (allAnswered) return true;
    const key = `${placed}|${value}`;
    if (dead.has(key)) return false;
    for (let i = 0; i < n; i++) {
      if (placed & (1 << i)) continue;
      const o = ops[i];
      // o may come next only if no unplaced operation finished before o began.
      let minimal = true;
      for (let j = 0; j < n; j++) if (j !== i && !(placed & (1 << j)) && precedes(ops[j], o)) { minimal = false; break; }
      if (!minimal) continue;
      // A read with no answer returned nothing, so it constrains nothing: leave it out.
      if (o.kind === 'read' && o.end === null) continue;
      if (o.kind === 'read' && o.value !== value) continue;
      tried++;
      order.push(o.id);
      if (go(placed | (1 << i), o.kind === 'write' ? o.value : value)) return true;
      order.pop();
    }
    dead.add(key);
    return false;
  };
  return go(0, initial) ? { ok: true, order: [...order] } : { ok: false, tried };
}

/**
 * The same question answered the slow way: try every subset of the unanswered operations and
 * every order of the rest. Kept apart from `linearizable` on purpose; the tests compare them.
 */
export function linearizableByBruteForce(ops: Op[], initial = INITIAL): boolean {
  const answered = ops.filter((o) => o.end !== null);
  const open = ops.filter((o) => o.end === null && o.kind === 'write');
  for (let mask = 0; mask < 1 << open.length; mask++) {
    const chosen = [...answered, ...open.filter((_, i) => mask & (1 << i))];
    if (anyOrderWorks(chosen, [], initial)) return true;
  }
  return false;
}
function anyOrderWorks(left: Op[], done: Op[], initial: string): boolean {
  if (!left.length) {
    for (let i = 0; i < done.length; i++) for (let j = i + 1; j < done.length; j++) if (precedes(done[j], done[i])) return false;
    let value = initial;
    for (const o of done) { if (o.kind === 'write') value = o.value; else if (o.value !== value) return false; }
    return true;
  }
  return left.some((o, i) => anyOrderWorks([...left.slice(0, i), ...left.slice(i + 1)], [...done, o], initial));
}

// ---- the three-node store

export type Mode = 'nearest' | 'majority';
export const NODES = ['A', 'B', 'C'];
/** -1: the network is whole. Otherwise the index of the one node that is cut off from the other two. */
export type Cut = -1 | 0 | 1 | 2;
export type Copy = { value: string; /** nearest: a Lamport counter. majority: a version number. */ stamp: number; /** The node whose write this is: the tie-break. */ by: number; /** The value this write replaced on the node that took it. */ parent: string | null };
export type Result =
  | { ok: true; kind: 'write' | 'read'; node: number; value: string; op: Op }
  | { ok: false; kind: 'write' | 'read'; node: number; why: string };
/**
 * A write that some client was told had succeeded, discarded at a merge in favour of a write
 * whose writer never saw it. `later` says which of the two was confirmed last, and the two
 * cases must never be shown as the same thing:
 * - later: the discarded write was made after the one kept. A single copy would hold it now,
 *   so the next read returns something no single copy could: a loss by any measure.
 * - not later: the kept write was made afterwards, and on a single copy it would have replaced
 *   the discarded one as well. No read can show the difference. What went wrong is that
 *   nobody chose to replace it: the stamps did.
 */
export type Lost = { value: string; by: number; stamp: number; beatenBy: Copy; later: boolean };

export class Store {
  mode: Mode;
  cut: Cut = -1;
  copies: Copy[] = NODES.map(() => ({ value: INITIAL, stamp: 0, by: -1, parent: null }));
  /** Answered requests, in order. Requests never overlap here: each takes two ticks of the lab's own counter. */
  history: Op[] = [];
  refused: { kind: 'write' | 'read'; node: number; at: number }[] = [];
  lost: Lost[] = [];
  /** What each written value replaced, so a merge can tell "overwritten by a write that saw it" from "thrown away unseen". */
  private parentOf = new Map<string, string | null>();
  private clock = 0;
  private writes = 0;

  constructor(mode: Mode) { this.mode = mode; }

  /** The nodes this node can exchange messages with, itself included. */
  reach(node: number): number[] {
    if (this.cut === -1) return [0, 1, 2];
    return node === this.cut ? [node] : [0, 1, 2].filter((i) => i !== this.cut);
  }

  private newer(a: Copy, b: Copy) { return a.stamp > b.stamp || (a.stamp === b.stamp && a.by > b.by); }

  private record(kind: 'write' | 'read', node: number, value: string): Op {
    const op: Op = { id: this.history.length, client: `client at ${NODES[node]}`, kind, value, start: this.clock, end: this.clock + 1 };
    this.clock += 2;
    this.history.push(op);
    return op;
  }

  private refuse(kind: 'write' | 'read', node: number): Result {
    this.refused.push({ kind, node, at: this.clock });
    this.clock += 2;
    return { ok: false, kind, node, why: `${NODES[node]} can reach only itself, which is 1 of 3 and not a majority` };
  }

  /** The next value a write will store: 1, 2, 3... so that every write in a history is different. */
  nextValue(): string { return String(this.writes + 1); }

  write(node: number): Result {
    const group = this.reach(node);
    if (this.mode === 'majority' && group.length < 2) return this.refuse('write', node);
    const value = String(++this.writes);
    // Both designs stamp the write one past the highest stamp the writer can see. In the
    // nearest-copy design "can see" is its own copy; with a majority it is the whole group.
    const seen = this.mode === 'majority' ? Math.max(...group.map((i) => this.copies[i].stamp)) : this.copies[node].stamp;
    const copy: Copy = { value, stamp: seen + 1, by: node, parent: this.copies[node].value };
    this.parentOf.set(value, copy.parent);
    for (const i of group) if (this.newer(copy, this.copies[i])) this.copies[i] = { ...copy };
    return { ok: true, kind: 'write', node, value, op: this.record('write', node, value) };
  }

  read(node: number): Result {
    const group = this.reach(node);
    if (this.mode === 'majority' && group.length < 2) return this.refuse('read', node);
    // nearest: whatever this node holds. majority: the newest copy held by the nodes it can reach.
    const from = this.mode === 'majority' ? group.map((i) => this.copies[i]).reduce((a, b) => (this.newer(b, a) ? b : a)) : this.copies[node];
    return { ok: true, kind: 'read', node, value: from.value, op: this.record('read', node, from.value) };
  }

  /**
   * Cut one node off, or mend the network. In the nearest-copy design, nodes that can now
   * reach each other exchange copies and all keep the one with the higher stamp: "last writer
   * wins", where "last" means the higher stamp and not the later moment.
   * In the majority design nothing is exchanged: a node that was cut off stays behind until
   * the next write reaches it, and no read can return its old copy, because every read asks a majority.
   */
  setCut(cut: Cut) {
    this.cut = cut;
    if (this.mode !== 'nearest') return;
    const groups = cut === -1 ? [[0, 1, 2]] : [[cut], [0, 1, 2].filter((i) => i !== cut)];
    for (const g of groups) {
      const best = g.map((i) => this.copies[i]).reduce((a, b) => (this.newer(b, a) ? b : a));
      // Everything the winning write was built on: itself, what it replaced, and so on back.
      const kept = new Set<string>();
      for (let v: string | null | undefined = best.value; v != null; v = this.parentOf.get(v)) kept.add(v);
      for (const i of g) {
        const old = this.copies[i];
        // A copy outside that chain is a write some client was told had succeeded, and that
        // the winner never saw. Replacing it here is where it stops existing.
        // Values are 1, 2, 3... in the order the writes were confirmed, and requests never
        // overlap here, so the bigger value is the write made later.
        if (!kept.has(old.value) && !this.lost.some((l) => l.value === old.value)) this.lost.push({ value: old.value, by: old.by, stamp: old.stamp, beatenBy: { ...best }, later: Number(old.value) > Number(best.value) });
        this.copies[i] = { ...best };
      }
    }
  }

  converged(): boolean { return this.copies.every((c) => c.value === this.copies[0].value); }
  check(): Verdict { return linearizable(this.history); }
}

// ---- three fixed histories with overlapping requests, for the learner to judge

export type Puzzle = { id: string; title: string; ops: Op[]; why: string };
const op = (id: number, client: string, kind: 'write' | 'read', value: string, start: number, end: number | null): Op => ({ id, client, kind, value, start, end });

export const HISTORIES: Puzzle[] = [
  {
    id: 'overlap', title: 'A read that overlaps a write returns the old value',
    ops: [op(0, 'Ana', 'write', '1', 1, 8), op(1, 'Ben', 'read', '0', 2, 5)],
    why: 'Ben\'s read was in flight while Ana\'s write was. The write may take effect at any instant between its start and its end, so it is allowed to land after the read. One order explains everything: read 0, then write 1.',
  },
  {
    id: 'stale', title: 'A read that starts after the write finished returns the old value',
    ops: [op(0, 'Ana', 'write', '1', 1, 4), op(1, 'Ben', 'read', '0', 5, 8)],
    why: 'Ana had her answer at time 4. Ben asked at time 5 and was told 0. The write has to come before the read, because it finished first, and then a single copy would have said 1. No order explains it.',
  },
  {
    id: 'backwards', title: 'Two reads during one write: the first sees the new value, the second the old',
    ops: [op(0, 'Ana', 'write', '1', 1, 10), op(1, 'Ben', 'read', '1', 2, 5), op(2, 'Cy', 'read', '0', 6, 9)],
    why: 'Each read on its own would be fine, since both overlap the write. Together they are not. Ben\'s read finished before Cy\'s began, so it comes first, and it saw 1: the write had landed. A single copy cannot then go back to 0 for Cy.',
  },
];

/** The lab state the mission reads. */
export class PartitionLab {
  store = new Store('nearest');
  /** Things seen, kept across resets and changes of design. */
  seen = {
    freshRead: false, staleRead: false,
    /**
     * A write made later was discarded in favour of an earlier one, and a read then returned
     * a value older than it. Not set by a merge that discards the earlier of two writes: a
     * single copy would have overwritten that one too, and the checker calls such a history
     * linearizable, so ticking a "lost write" step for it would contradict the lab's own verdict.
     */
    lostWrite: false,
    refusedInMinority: false, servedByMajority: false, healedRead: false,
  };
  /** The learner's latest answer to each fixed history: true means "one copy could have done this". */
  answers = new Map<string, boolean>();

  setMode(mode: Mode) { this.store = new Store(mode); }

  write(node: number): Result { return this.after(this.store.write(node)); }
  read(node: number): Result { return this.after(this.store.read(node)); }
  setCut(cut: Cut) { this.store.setCut(cut); }

  private after(r: Result): Result {
    const s = this.store;
    if (s.mode === 'nearest') {
      if (r.ok && r.kind === 'read' && s.cut === -1 && s.history.some((o) => o.kind === 'write') && s.check().ok) this.seen.freshRead = true;
      // A stale read is judged by the checker, not by which button was pressed.
      if (r.ok && r.kind === 'read' && !s.check().ok) this.seen.staleRead = true;
      if (r.ok && r.kind === 'read' && s.lost.some((l) => l.later && Number(r.value) < Number(l.value))) this.seen.lostWrite = true;
    } else {
      if (!r.ok && s.cut !== -1) this.seen.refusedInMinority = true;
      if (r.ok && r.kind === 'write' && s.cut !== -1) this.seen.servedByMajority = true;
      // After mending, the node that was cut off answers with a write it never received itself.
      if (r.ok && r.kind === 'read' && s.cut === -1 && this.seen.refusedInMinority && this.seen.servedByMajority && s.copies[r.node].value !== r.value) this.seen.healedRead = true;
    }
    return r;
  }

  answer(id: string, yes: boolean): { right: boolean; verdict: Verdict } {
    const p = HISTORIES.find((h) => h.id === id);
    if (!p) throw new Error(`no history ${id}`);
    this.answers.set(id, yes);
    const verdict = linearizable(p.ops);
    return { right: verdict.ok === yes, verdict };
  }
  judgedAll(): boolean { return HISTORIES.every((h) => this.answers.has(h.id) && this.answers.get(h.id) === linearizable(h.ops).ok); }
}

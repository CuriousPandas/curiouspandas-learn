// Single-decree Paxos, after "Paxos Made Simple" (Lamport, 2001), for the lesson
// "Getting five machines to agree on one thing".
//
// One departure from the paper's wording, which the lesson states. The paper's acceptor
// raises its promise only when it answers a prepare. This one also treats accepting proposal n
// as a promise for n. That is the state the paper's acceptor is in when prepare n reached it
// first and its reply was lost, so every run here is a run of the paper's algorithm; but the
// paper's acceptor, read to the letter, has runs this one does not (accept n with no prepare
// n, then answer a prepare below n), and the searches below do not cover those.
//
// One pure step function is used three ways: by the lab, where the learner chooses which
// message arrives next; by `search`, which tries every choice; and by the tests. A rule can be
// switched off, so the search has something to find: a checker that has never reported a
// violation has not shown it can.
//
// What is modelled. Proposers and acceptors that take one step at a time. A message, once
// sent, may be delivered at any later moment, in any order, any number of times, or never
// (which is loss). A machine may stop for good at any point.
// What is not. Machines that restart, with or without their memory. Machines that lie
// (Byzantine faults). Clocks and timeouts. Changing the set of machines. A log of many
// values, which is what Multi-Paxos and Raft add on top of this.

export const VALUES = ['X', 'Y', 'Z'];

export type Rules = {
  /** Phase 2a: a proposer that hears of an accepted proposal must propose that value, not its own. */
  adopt: boolean;
  /** Phase 2b: an acceptor ignores an accept request numbered below a prepare it has answered. */
  promise: boolean;
};
export const PAXOS: Rules = { adopt: true, promise: true };

export type Config = { acceptors: number; proposers: number; /** How many proposal numbers each proposer may use: one figure for all, or one per proposer. */ rounds: number | number[]; /** Let machines stop as explicit steps of their own. */ crashes?: boolean; /** false: the search never tells a proposer that its proposal was accepted. Fewer states, because the bookkeeping of what each proposer has heard is skipped. Nothing an acceptor can do is lost: with one number each a finished proposer could not have started again anyway, and with more, a proposer that never learns it is finished stays free to start again. So "only one value is chosen" is still checked over every run of the full model. "A proposer never believes an unchosen value chosen" is not exercised. */ learn?: boolean };

export type MsgKind = 'prepare' | 'promise' | 'accept' | 'accepted';
/** A message is named by its kind, its proposal number and the acceptor at one end: no two messages share all three. */
export type Msg = { kind: MsgKind; ballot: number; acceptor: number; /** accept, accepted: the value. promise: the value of the highest proposal this acceptor had accepted, or -1. */ value: number; /** promise only: the number of that proposal, or 0. */ had: number };
export const msgKey = (m: { kind: MsgKind; ballot: number; acceptor: number }) => `${m.kind}:${m.ballot}:${m.acceptor}`;

export type Acceptor = { /** The number below which it accepts nothing: the highest prepare request answered, or the proposal it accepted if that is higher. */ promised: number; /** The proposal accepted most recently: its number (0 for none) and value. Under Paxos's rules that is also the highest-numbered one. */ ballot: number; value: number; up: boolean };
export type Proposer = {
  /** The proposal number in use, 0 before the first. */
  ballot: number;
  rounds: number;
  phase: 'idle' | 'preparing' | 'accepting' | 'done';
  /** Promises received for the current number. */
  promises: { acceptor: number; had: number; value: number }[];
  /** The value in this proposer's accept requests, once it has sent them. */
  value: number;
  acks: number[];
  up: boolean;
};
export type State = { acc: Acceptor[]; prop: Proposer[]; msgs: Msg[] };

export type Action =
  | { t: 'start'; p: number }
  | { t: 'deliver'; key: string }
  | { t: 'crashA'; a: number }
  | { t: 'crashP'; p: number };

export const majority = (n: number) => Math.floor(n / 2) + 1;
/** Proposers draw their numbers from disjoint sets: with two proposers, the first uses 1, 3, 5... and the second 2, 4, 6... */
export const ballotOf = (cfg: Config, p: number, round: number) => round * cfg.proposers + p + 1;
export const proposerOf = (cfg: Config, ballot: number) => (ballot - 1) % cfg.proposers;
export const roundsOf = (cfg: Config, p: number) => (typeof cfg.rounds === 'number' ? cfg.rounds : cfg.rounds[p]);
const maxRounds = (cfg: Config) => (typeof cfg.rounds === 'number' ? cfg.rounds : Math.max(...cfg.rounds));

export function initial(cfg: Config): State {
  return {
    acc: Array.from({ length: cfg.acceptors }, () => ({ promised: 0, ballot: 0, value: -1, up: true })),
    prop: Array.from({ length: cfg.proposers }, () => ({ ballot: 0, rounds: 0, phase: 'idle' as const, promises: [], value: -1, acks: [], up: true })),
    msgs: [],
  };
}

// Copies only the machine that is about to change. Everything else is shared with the
// state before, which is never written to again.
const withAcc = (s: State, i: number, a: Acceptor, sent?: Msg): State => ({ acc: s.acc.map((x, j) => (j === i ? a : x)), prop: s.prop, msgs: sent ? [...s.msgs, sent] : s.msgs });
const withProp = (s: State, i: number, p: Proposer, sent: Msg[] = []): State => ({ acc: s.acc, prop: s.prop.map((x, j) => (j === i ? p : x)), msgs: sent.length ? [...s.msgs, ...sent] : s.msgs });

/** What a step did, in words the lab can show. `changed: false` means the state is exactly as it was. */
export type Outcome = { state: State; changed: boolean; note: string; ignored?: boolean };

/** `quiet` skips writing the sentences, for the search, which takes millions of steps and reads none of them. */
export function step(s: State, a: Action, rules: Rules, cfg: Config, quiet = false): Outcome {
  const say = (f: () => string) => (quiet ? '' : f());
  const same = (note: () => string, ignored = false): Outcome => ({ state: s, changed: false, note: say(note), ignored });
  if (a.t === 'crashA') {
    if (!s.acc[a.a].up) return same(() => 'already stopped');
    return { state: withAcc(s, a.a, { ...s.acc[a.a], up: false }), changed: true, note: say(() => `acceptor ${a.a + 1} stops`) };
  }
  if (a.t === 'crashP') {
    if (!s.prop[a.p].up) return same(() => 'already stopped');
    return { state: withProp(s, a.p, { ...s.prop[a.p], up: false }), changed: true, note: say(() => `proposer ${VALUES[a.p]} stops`) };
  }
  if (a.t === 'start') {
    const p = s.prop[a.p];
    if (!p.up) return same(() => 'this proposer has stopped');
    if (p.phase === 'done') return same(() => 'this proposer already knows a value was chosen');
    if (p.rounds >= roundsOf(cfg, a.p)) return same(() => 'this proposer has used all its proposal numbers');
    const ballot = ballotOf(cfg, a.p, p.rounds);
    const sent: Msg[] = Array.from({ length: cfg.acceptors }, (_, i) => ({ kind: 'prepare' as const, ballot, acceptor: i, value: -1, had: 0 }));
    return { state: withProp(s, a.p, { ballot, rounds: p.rounds + 1, phase: 'preparing', promises: [], value: -1, acks: [], up: true }, sent), changed: true, note: say(() => `proposer ${VALUES[a.p]} asks every acceptor to prepare for proposal ${ballot}`) };
  }
  const key = a.key;
  const m = s.msgs.find((x) => msgKey(x) === key);
  if (!m) return same(() => 'no such message');
  return deliver(s, m, rules, cfg, quiet);
}

// The search asks "would this delivery change anything?" millions of times and reads only the
// yes or no, so in quiet mode every "no" is this one object.
const NOTHING: Outcome = { state: { acc: [], prop: [], msgs: [] }, changed: false, note: '' };

function deliver(s: State, m: Msg, rules: Rules, cfg: Config, quiet: boolean): Outcome {
  const say = (f: () => string) => (quiet ? '' : f());
  const same = (note: () => string, ignored = false): Outcome => (quiet ? NOTHING : { state: s, changed: false, note: note(), ignored });
  const pi = proposerOf(cfg, m.ballot);
  const who = m.acceptor + 1;
  if (m.kind === 'prepare' || m.kind === 'accept') {
    const acc = s.acc[m.acceptor];
    if (!acc.up) return same(() => `acceptor ${who} has stopped`, true);
    // `promised` can have got where it is two ways: by answering prepare `promised`, or by
    // accepting proposal `promised` with no prepare for it ever arriving. The sentences below
    // must say which. They used to say "has already answered a prepare" in both cases, which
    // was false of an acceptor that had seen no prepare at all.
    const answered = () => s.msgs.some((x) => x.kind === 'promise' && x.ballot === acc.promised && x.acceptor === m.acceptor);
    if (m.kind === 'prepare') {
      // Phase 1b. Answer only a prepare numbered above every one already answered, and above the proposal accepted.
      if (m.ballot <= acc.promised) return same(() => (m.ballot === acc.promised
        ? (answered() ? `acceptor ${who} has already answered this` : `acceptor ${who} has already accepted proposal ${m.ballot}, so this prepare comes too late to matter`)
        : answered() ? `acceptor ${who} has already answered a prepare numbered ${acc.promised}, so it ignores ${m.ballot}`
          : `acceptor ${who} has accepted proposal ${acc.promised}, and accepting counts as a promise to go no lower, so it ignores ${m.ballot}`), m.ballot < acc.promised);
      const reply: Msg = { kind: 'promise', ballot: m.ballot, acceptor: m.acceptor, value: acc.value, had: acc.ballot };
      return { state: withAcc(s, m.acceptor, { ...acc, promised: m.ballot }, reply), changed: true, note: say(() => `acceptor ${who} promises to accept nothing numbered below ${m.ballot}` + (acc.ballot ? `, and reports that it has accepted proposal ${acc.ballot} with value ${VALUES[acc.value]}` : ', and has accepted nothing yet')) };
    }
    // Phase 2b. Accept unless a prepare with a greater number has been answered.
    if (rules.promise && m.ballot < acc.promised) return same(() => (answered() ? `acceptor ${who} promised to accept nothing numbered below ${acc.promised}, so it ignores proposal ${m.ballot}` : `acceptor ${who} has accepted proposal ${acc.promised}, and accepting counts as a promise to go no lower, so it ignores proposal ${m.ballot}`), true);
    if (acc.ballot === m.ballot) return same(() => `acceptor ${who} has already accepted proposal ${m.ballot}`);
    // With the promise rule off an acceptor can accept the same proposal a second time, after
    // accepting a lower one in between. Its "accepted" message was sent the first time.
    const already = s.msgs.some((x) => x.kind === 'accepted' && x.ballot === m.ballot && x.acceptor === m.acceptor);
    const reply: Msg | undefined = already ? undefined : { kind: 'accepted', ballot: m.ballot, acceptor: m.acceptor, value: m.value, had: 0 };
    // Math.max: accepting n counts as promising n (see the note at the top of this file).
    return { state: withAcc(s, m.acceptor, { ...acc, promised: Math.max(acc.promised, m.ballot), ballot: m.ballot, value: m.value }, reply), changed: true, note: say(() => `acceptor ${who} accepts proposal ${m.ballot} with value ${VALUES[m.value]}`) };
  }
  const p = s.prop[pi];
  const name = VALUES[pi];
  if (!p.up) return same(() => `proposer ${name} has stopped`, true);
  if (m.ballot !== p.ballot) return same(() => `proposer ${name} has moved on from proposal ${m.ballot}`, true);
  const need = majority(cfg.acceptors);
  if (m.kind === 'promise') {
    if (p.phase !== 'preparing') return same(() => `proposer ${name} already has the promises it needed`);
    if (p.promises.some((x) => x.acceptor === m.acceptor)) return same(() => 'already counted');
    const promises = [...p.promises, { acceptor: m.acceptor, had: m.had, value: m.value }].sort((x, y) => x.acceptor - y.acceptor);
    if (promises.length < need) return { state: withProp(s, pi, { ...p, promises }), changed: true, note: say(() => `proposer ${name} has ${promises.length} of the ${need} promises it needs`) };
    // Phase 2a. The value of the highest-numbered proposal among the responses, or its own if none was reported.
    const best = promises.reduce((x, y) => (y.had > x.had ? y : x));
    const adopted = rules.adopt && best.had > 0;
    const value = adopted ? best.value : pi;
    const sent: Msg[] = Array.from({ length: cfg.acceptors }, (_, i) => ({ kind: 'accept' as const, ballot: p.ballot, acceptor: i, value, had: 0 }));
    return {
      state: withProp(s, pi, { ...p, promises, value, phase: 'accepting' }, sent), changed: true,
      note: say(() => {
        const heard = best.had > 0 ? `One of them had accepted proposal ${best.had} with value ${VALUES[best.value]}. ` : 'None of them had accepted anything. ';
        const does = adopted ? `So it must propose ${VALUES[best.value]}, not its own ${name}` : best.had > 0 ? `It keeps its own value ${name} all the same` : `So it is free to propose its own value ${name}`;
        return `proposer ${name} has promises from a majority. ${heard}${does}: it asks every acceptor to accept proposal ${p.ballot} with value ${VALUES[value]}`;
      }),
    };
  }
  // accepted
  if (p.phase !== 'accepting') return same(() => `proposer ${name} is not waiting for this`);
  if (p.acks.includes(m.acceptor)) return same(() => 'already counted');
  const acks = [...p.acks, m.acceptor].sort((x, y) => x - y);
  if (acks.length < need) return { state: withProp(s, pi, { ...p, acks }), changed: true, note: say(() => `proposer ${name} knows of ${acks.length} acceptances of proposal ${p.ballot}`) };
  return { state: withProp(s, pi, { ...p, acks, phase: 'done' }), changed: true, note: say(() => `proposer ${name} has heard a majority accept proposal ${p.ballot}: it knows ${VALUES[p.value]} is chosen`) };
}

/** Proposals accepted by a majority, read from the "accepted" messages ever sent. An acceptor that later accepts something else does not undo it. */
export function chosen(s: State, cfg: Config): { ballot: number; value: number }[] {
  const count = new Map<number, { value: number; n: number }>();
  for (const m of s.msgs) if (m.kind === 'accepted') {
    const c = count.get(m.ballot) ?? { value: m.value, n: 0 };
    c.n += 1;
    count.set(m.ballot, c);
  }
  return [...count].filter(([, c]) => c.n >= majority(cfg.acceptors)).map(([ballot, c]) => ({ ballot, value: c.value })).sort((a, b) => a.ballot - b.ballot);
}
export const chosenValues = (s: State, cfg: Config): number[] => [...new Set(chosen(s, cfg).map((c) => c.value))].sort();

/** The three safety requirements of "Paxos Made Simple", section 2.1, checked on one state. Null when all hold. */
export function broken(s: State, cfg: Config): string | null {
  const values = chosenValues(s, cfg);
  if (values.length > 1) return `two values are chosen: ${values.map((v) => VALUES[v]).join(' and ')}`;
  if (values.some((v) => v < 0 || v >= cfg.proposers)) return 'a value that nobody proposed is chosen';
  for (const [i, p] of s.prop.entries()) if (p.phase === 'done' && !values.includes(p.value)) return `proposer ${VALUES[i]} believes ${VALUES[p.value]} is chosen and it is not`;
  return null;
}

/**
 * A state as a string, for "have I been here before". With `symmetric`, two states that differ
 * only in which acceptor is called 1, 2, 3... get the same string. Every acceptor follows the
 * same rule and a majority is counted, not named, so such states have the same futures up to
 * the same renaming. The tests run the search both ways on the small configuration and compare.
 */
export function encode(s: State, cfg: Config, symmetric: boolean): string {
  const top = cfg.proposers * maxRounds(cfg);
  const cols: string[][] = s.acc.map((a) => [`${a.promised},${a.ballot},${a.value},${a.up ? 1 : 0}`, ...Array(top * 2).fill('-')]);
  const accepts: string[] = Array(top).fill('-');
  for (const m of s.msgs) {
    if (m.kind === 'promise') cols[m.acceptor][1 + (m.ballot - 1) * 2] = `${m.had}.${m.value}`;
    else if (m.kind === 'accepted') cols[m.acceptor][2 + (m.ballot - 1) * 2] = `${m.value}`;
    else if (m.kind === 'accept') accepts[m.ballot - 1] = `${m.value}`;
  }
  // Which of an acceptor's replies its proposer has counted so far.
  for (const p of s.prop) {
    for (const x of p.promises) cols[x.acceptor].push(`p${p.ballot}`);
    for (const a of p.acks) cols[a].push(`k${p.ballot}`);
  }
  const acc = cols.map((c) => c.join(' '));
  if (symmetric) acc.sort();
  return acc.join(';') + '|' + s.prop.map((p) => `${p.ballot},${p.rounds},${p.phase[0]},${p.value},${p.up ? 1 : 0}`).join(';') + '|' + accepts.join(',');
}

/** Every step that could be taken from here. Deliveries that would change nothing are left out: taking one leads back to the same state. */
export function moves(s: State, rules: Rules, cfg: Config, quiet = false): { action: Action; out: Outcome }[] {
  const out: { action: Action; out: Outcome }[] = [];
  const keep = (action: Action, o: Outcome) => { if (o.changed) out.push({ action, out: o }); };
  for (let p = 0; p < cfg.proposers; p++) { const action: Action = { t: 'start', p }; keep(action, step(s, action, rules, cfg, quiet)); }
  for (const m of s.msgs) { if (cfg.learn === false && m.kind === 'accepted') continue; const o = deliver(s, m, rules, cfg, quiet); if (o.changed) out.push({ action: { t: 'deliver', key: msgKey(m) }, out: o }); }
  if (cfg.crashes) {
    for (let a = 0; a < cfg.acceptors; a++) { const action: Action = { t: 'crashA', a }; keep(action, step(s, action, rules, cfg, quiet)); }
    for (let p = 0; p < cfg.proposers; p++) { const action: Action = { t: 'crashP', p }; keep(action, step(s, action, rules, cfg, quiet)); }
  }
  return out;
}

export type Found = {
  /** Distinct states reached. With `symmetric`, states that differ only by renaming acceptors count once. */
  states: number;
  /** Steps tried from those states. */
  steps: number;
  /** The longest run, in steps, before nothing more could happen. */
  depth: number;
  /** A shortest run that breaks a safety requirement, or null when every reachable state is safe. */
  violation: { what: string; trace: Action[]; notes: string[] } | null;
  /** Every set of chosen values seen in some reachable state, e.g. "", "X", "Y". */
  outcomes: string[];
  /** True when the search stopped at `limit` states without finishing. Then "no violation" means only "none found so far". */
  gaveUp: boolean;
};

/**
 * Breadth-first search of every reachable state: every order of deliveries, every message
 * delivered or not, every moment at which a proposer could start again, and (with
 * cfg.crashes) every moment at which a machine could stop. Stops at the first unsafe state,
 * which is then one reached by a shortest run.
 */
export function search(rules: Rules, cfg: Config, opts: { limit?: number; symmetric?: boolean } = {}): Found {
  const limit = opts.limit ?? 5_000_000, symmetric = opts.symmetric ?? true;
  const start = initial(cfg);
  const seen = new Set<string>([encode(start, cfg, symmetric)]);
  // Kept per state so the run that reached it can be read back: where it came from and by which step.
  const from: number[] = [-1];
  const via: (Action | null)[] = [null];
  let frontier: State[] = [start];
  let frontierIds: number[] = [0];
  let steps = 0, depth = 0;
  const outcomes = new Set<string>();
  const traceTo = (id: number): Action[] => { const t: Action[] = []; for (let i = id; from[i] !== -1; i = from[i]) t.unshift(via[i]!); return t; };
  const describe = (trace: Action[]): string[] => { let s = start; return trace.map((a) => { const o = step(s, a, rules, cfg); s = o.state; return o.note; }); };
  const done = (violation: Found['violation'], gaveUp: boolean): Found => ({ states: seen.size, steps, depth, violation, outcomes: [...outcomes].sort(), gaveUp });
  while (frontier.length) {
    const next: State[] = [], nextIds: number[] = [];
    for (let k = 0; k < frontier.length; k++) {
      const s = frontier[k];
      outcomes.add(chosenValues(s, cfg).map((v) => VALUES[v]).join(''));
      for (const { action, out } of moves(s, rules, cfg, true)) {
        steps++;
        const key = encode(out.state, cfg, symmetric);
        if (seen.has(key)) continue;
        seen.add(key);
        const id = from.length;
        from.push(frontierIds[k]);
        via.push(action);
        const what = broken(out.state, cfg);
        if (what) { depth += 1; const trace = traceTo(id); return done({ what, trace, notes: describe(trace) }, false); }
        if (seen.size >= limit) return done(null, true);
        next.push(out.state);
        nextIds.push(id);
      }
    }
    if (next.length) depth += 1;
    frontier = next;
    frontierIds = nextIds;
  }
  return done(null, false);
}

/** Plays a list of steps from the start. Used by the lab's replay and by the tests. */
export function play(actions: Action[], rules: Rules, cfg: Config): { state: State; notes: string[]; ignored: Action[] } {
  let state = initial(cfg);
  const notes: string[] = [], ignored: Action[] = [];
  for (const a of actions) {
    const o = step(state, a, rules, cfg);
    state = o.state;
    notes.push(o.note);
    if (!o.changed) ignored.push(a);
  }
  return { state, notes, ignored };
}

/**
 * The duel of "Paxos Made Simple", section 2.4, for a given number of rounds each: each
 * proposer finishes phase 1 with a higher number just before the other's accept requests
 * arrive, so those are ignored. Uses up every proposal number and chooses nothing.
 */
export function duel(cfg: Config): Action[] {
  const out: Action[] = [];
  const all = (kind: MsgKind, ballot: number) => Array.from({ length: cfg.acceptors }, (_, acceptor) => ({ t: 'deliver' as const, key: msgKey({ kind, ballot, acceptor }) }));
  let previous = 0;
  for (let round = 0; round < maxRounds(cfg); round++) for (let p = 0; p < cfg.proposers; p++) {
    if (round >= roundsOf(cfg, p)) continue;
    const b = ballotOf(cfg, p, round);
    out.push({ t: 'start', p }, ...all('prepare', b), ...all('promise', b));
    if (previous) out.push(...all('accept', previous));
    previous = b;
  }
  return out;
}

// ---- the lab

export const LAB: Config = { acceptors: 5, proposers: 2, rounds: 3 };
/** What the page searches when asked: small enough to finish in a moment on a phone. The tests search more. */
export const PAGE_SEARCH: Config = { acceptors: 3, proposers: 2, rounds: 1 };

export type Entry = { action: Action; note: string; changed: boolean; ignored: boolean };

export class PaxosLab {
  cfg: Config = LAB;
  rules: Rules = { ...PAXOS };
  state: State = initial(LAB);
  log: Entry[] = [];
  /** Messages the learner has delivered or thrown away. A message can be delivered again in the model; the lab offers each once. */
  handled = new Set<string>();
  dropped = new Set<string>();
  searches = new Map<string, Found>();
  seen = {
    /** With "adopt" off: one value chosen, then two. */
    oneChosenUnsafe: false, twoChosen: false,
    /** The steps that chose two values, replayed with the rule on, chose one. */
    replayedSafe: false,
    foundByMachine: false, clearedByMachine: false,
    /** With both rules on: each proposer has had an accept request ignored because of the other's later prepare. */
    duelled: false,
    /** With both rules on: a value chosen with two of five acceptors stopped, and a round that got nowhere with three stopped. */
    survivedTwo: false, stuckAtThree: false,
  };
  /** The last run that chose two values, kept for the replay. */
  private unsafeRun: Action[] | null = null;

  reset(rules: Rules = this.rules) {
    this.rules = { ...rules };
    this.state = initial(this.cfg);
    this.log = [];
    this.handled.clear();
    this.dropped.clear();
  }

  /** Messages sent and not yet delivered or dropped, oldest first. */
  waiting(): Msg[] { return this.state.msgs.filter((m) => !this.handled.has(msgKey(m)) && !this.dropped.has(msgKey(m))); }
  down(): number { return this.state.acc.filter((a) => !a.up).length; }
  chosen(): string[] { return chosenValues(this.state, this.cfg).map((v) => VALUES[v]); }

  act(action: Action): Entry {
    const nothingChosen = this.chosen().length === 0;
    const o = step(this.state, action, this.rules, this.cfg);
    this.state = o.state;
    if (action.t === 'deliver') this.handled.add(action.key);
    const entry: Entry = { action, note: o.note, changed: o.changed, ignored: !!o.ignored };
    this.log.push(entry);
    this.observe(nothingChosen);
    return entry;
  }
  start(p: number) { return this.act({ t: 'start', p }); }
  deliver(key: string) { return this.act({ t: 'deliver', key }); }
  /** Deliver every waiting message of one kind and proposal number, lowest acceptor first. */
  // (Each delivery goes through act(), so observe() sees the state before and after every single one.)
  deliverGroup(kind: MsgKind, ballot: number): Entry[] { return this.waiting().filter((m) => m.kind === kind && m.ballot === ballot).map((m) => this.deliver(msgKey(m))); }
  drop(key: string) { this.dropped.add(key); }
  crash(a: number) { return this.act({ t: 'crashA', a }); }

  /** `nothingChosen`: no value was chosen before the step just taken. */
  private observe(nothingChosen: boolean) {
    const values = this.chosen();
    const both = this.rules.adopt && this.rules.promise;
    if (!this.rules.adopt && values.length === 1) this.seen.oneChosenUnsafe = true;
    if (!this.rules.adopt && values.length > 1) { this.seen.twoChosen = true; this.unsafeRun = this.log.map((e) => e.action); }
    if (!both) return;
    // Accept requests ignored because the acceptor had answered a later prepare: whose were they?
    const losers = new Set<number>();
    for (const e of this.log) if (e.ignored && e.action.t === 'deliver' && e.action.key.startsWith('accept:') && /promised to accept nothing/.test(e.note)) losers.add(proposerOf(this.cfg, Number(e.action.key.split(':')[1])));
    if (losers.size >= 2 && values.length === 0) this.seen.duelled = true;
    // The step just taken is the one that chose the value, exactly two acceptors were already
    // stopped when it was taken (a stop chooses nothing, so it cannot be this step), and none
    // of the acceptances that chose it came from a stopped acceptor. Without all three, this
    // was set by choosing a value with five acceptors running and stopping two afterwards.
    if (nothingChosen && values.length === 1 && this.down() === 2) {
      const by = chosen(this.state, this.cfg)[0].ballot;
      if (this.state.msgs.every((m) => m.kind !== 'accepted' || m.ballot !== by || this.state.acc[m.acceptor].up)) this.seen.survivedTwo = true;
    }
    if (this.down() >= 3) {
      // A round begun after the third acceptor stopped, with every one of its messages delivered, and still no majority of promises.
      let stopped = 0, third = -1;
      this.log.forEach((e, i) => { if (e.action.t === 'crashA' && e.changed && ++stopped === 3) third = i; });
      const begun = this.log.findIndex((e, i) => i > third && e.action.t === 'start' && e.changed);
      const p = begun >= 0 ? this.state.prop[(this.log[begun].action as { p: number }).p] : null;
      const left = p ? this.waiting().filter((m) => m.ballot === p.ballot).length : 0;
      if (p && p.phase === 'preparing' && left === 0 && p.promises.length === this.cfg.acceptors - this.down()) this.seen.stuckAtThree = true;
    }
  }

  canReplay(): boolean { return this.unsafeRun !== null; }
  /** Replays the run that chose two values, step for step, with both rules on. */
  replay(): { values: string[]; notes: string[] } {
    if (!this.unsafeRun) throw new Error('nothing to replay yet');
    const run = this.unsafeRun;
    this.reset(PAXOS);
    for (const a of run) this.act(a);
    const values = this.chosen();
    if (values.length === 1) this.seen.replayedSafe = true;
    return { values, notes: this.log.map((e) => e.note) };
  }

  /** Searches every run of the small configuration under the rules now set. */
  searchAll(): Found {
    const f = search(this.rules, PAGE_SEARCH);
    this.searches.set(`${this.rules.adopt}${this.rules.promise}`, f);
    if (f.violation) this.seen.foundByMachine = true;
    else if (!f.gaveUp && this.rules.adopt && this.rules.promise) this.seen.clearedByMachine = true;
    return f;
  }
}

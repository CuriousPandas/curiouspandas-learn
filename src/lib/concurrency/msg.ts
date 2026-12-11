// Processes that share nothing and talk only by messages, with a network the learner plays:
// every message in flight can be delivered now, delivered later (by delivering something else
// first) or lost. Nothing here is a real network and nothing runs at the same time as anything
// else. The same moves always give the same result.
//
// `explore` walks every sequence of moves there is, and the lesson's claims about what can and
// cannot happen ("always 2", "never charged twice") are that walk's results, within the bounds
// stated beside each claim. tests/concurrency-b-msg.test.ts checks the walk itself against an
// independent enumeration.
//
// Left out on purpose: real clocks (a timeout here is a move the learner makes, at any moment
// they like, which is exactly the point), duplicated or corrupted messages, crashes that lose a
// process's memory, more than one payment, and any cost for sending.

export type ScenarioId = 'letters' | 'add' | 'getset' | 'pay';
/** `fifo`: the channel hands over one sender's messages in the order sent, and resends what is
 *  lost, as TCP does. `retry`: after a timeout the client sends the request again.
 *  `ids`: the server remembers which request numbers it has already carried out. */
export type Options = { fifo: boolean; retry: boolean; ids: boolean };
export type Msg = { id: number; from: string; to: string; body: 'set' | 'add' | 'get' | 'value' | 'pay' | 'ok'; arg: number; req: number };
export type Move = { k: 'deliver'; id: number } | { k: 'lose'; id: number } | { k: 'timeout' };
export type Phase = 'waiting' | 'ok' | 'gave up' | 'idle';
type Client = { name: string; phase: Phase; sends: number; view: string[] };

/** The client sends at most this many times in all: the first try and two more. */
export const MAX_SENDS = 3;
export const PRICE = 10;
export const NO_OPTIONS: Options = { fifo: false, retry: false, ids: false };

export class MsgWorld {
  readonly scenario: ScenarioId;
  readonly opt: Options;
  net: Msg[] = [];
  log: string[] = [];
  lost = 0;
  delivered = 0;
  /** The number only the receiving process holds: the receiver's value, the counter, or the bank balance. */
  value = 0;
  /** Request numbers the bank has carried out (only kept when `ids` is on). */
  seen: number[] = [];
  /** How many pay requests reached the bank, repeats included. */
  handled = 0;
  clients: Client[];
  private nextId = 1;

  constructor(scenario: ScenarioId, opt: Options = NO_OPTIONS) {
    this.scenario = scenario;
    this.opt = { ...opt };
    const c = (name: string, phase: Phase = 'idle'): Client => ({ name, phase, sends: 0, view: [] });
    if (scenario === 'letters') {
      this.clients = [c('sender')];
      this.send('sender', 'receiver', 'set', 1);
      this.send('sender', 'receiver', 'set', 2);
    } else if (scenario === 'add') {
      this.clients = [c('client 1'), c('client 2')];
      for (const cl of this.clients) this.send(cl.name, 'counter', 'add', 1);
    } else if (scenario === 'getset') {
      this.clients = [c('client 1'), c('client 2')];
      for (const cl of this.clients) this.send(cl.name, 'counter', 'get', 0);
    } else {
      this.clients = [c('shop', 'waiting')];
      this.pay();
    }
  }

  get owner() { return this.scenario === 'letters' ? 'receiver' : this.scenario === 'pay' ? 'bank' : 'counter'; }
  get shop() { return this.clients[0]; }
  /** Nothing in flight, and nobody still waiting for an answer they could time out on. */
  get finished() { return this.net.length === 0 && !(this.scenario === 'pay' && this.shop.phase === 'waiting'); }

  private send(from: string, to: string, body: Msg['body'], arg: number, req = 0) {
    this.net.push({ id: this.nextId++, from, to, body, arg, req });
  }
  private pay() {
    const shop = this.shop;
    shop.sends++;
    // Every send carries the same request number. A retry is the same request, not a new one,
    // and the number is the only way the bank could ever know that.
    this.send('shop', 'bank', 'pay', PRICE, 1);
    shop.view.push(shop.sends === 1 ? `sent "pay ${PRICE}" (request 1)` : `sent "pay ${PRICE}" (request 1) again`);
  }

  static text(m: Msg) {
    return m.body === 'set' ? `set ${m.arg}` : m.body === 'add' ? `add ${m.arg}` : m.body === 'get' ? 'get' : m.body === 'value' ? `value is ${m.arg}` : m.body === 'pay' ? `pay ${m.arg} (request ${m.req})` : `ok (request ${m.req})`;
  }

  canDeliver(id: number) {
    const m = this.net.find((x) => x.id === id);
    if (!m) return false;
    // An ordered channel only ever hands over the oldest message from that sender.
    return !this.opt.fifo || !this.net.some((x) => x.from === m.from && x.to === m.to && x.id < m.id);
  }
  /** An ordered, reliable channel resends what the wire drops, so from outside nothing is lost. */
  canLose(id: number) { return !this.opt.fifo && this.net.some((x) => x.id === id); }
  get canTimeout() { return this.scenario === 'pay' && this.shop.phase === 'waiting'; }

  moves(): Move[] {
    const out: Move[] = [];
    for (const m of this.net) {
      if (this.canDeliver(m.id)) out.push({ k: 'deliver', id: m.id });
      if (this.canLose(m.id)) out.push({ k: 'lose', id: m.id });
    }
    if (this.canTimeout) out.push({ k: 'timeout' });
    return out;
  }

  apply(mv: Move): string {
    const line = mv.k === 'timeout' ? this.timeout() : mv.k === 'lose' ? this.lose(mv.id) : this.deliver(mv.id);
    this.log.push(line);
    return line;
  }

  private take(id: number) {
    const i = this.net.findIndex((x) => x.id === id);
    if (i < 0) throw new Error(`no message ${id} in flight`);
    return this.net.splice(i, 1)[0];
  }

  private lose(id: number) {
    if (!this.canLose(id)) throw new Error('this channel does not lose messages');
    const m = this.take(id);
    this.lost++;
    return `Lost on the way: "${MsgWorld.text(m)}" from ${m.from} to ${m.to}. Nobody is told.`;
  }

  private timeout() {
    if (!this.canTimeout) throw new Error('nobody is waiting');
    const shop = this.shop;
    shop.view.push('no answer yet: timed out');
    if (this.opt.retry && shop.sends < MAX_SENDS) {
      this.pay();
      return 'The shop stops waiting and sends the same request again.';
    }
    shop.phase = 'gave up';
    shop.view.push('gave up');
    return this.opt.retry ? `The shop stops waiting. It has sent ${MAX_SENDS} times and gives up.` : 'The shop stops waiting and gives up. It does not know whether the bank took the money.';
  }

  private deliver(id: number) {
    if (!this.canDeliver(id)) throw new Error('an ordered channel delivers the oldest message first');
    const m = this.take(id);
    this.delivered++;
    const head = `Delivered "${MsgWorld.text(m)}" from ${m.from} to ${m.to}.`;
    if (m.body === 'set') { this.value = m.arg; return `${head} The ${m.to} now holds ${this.value}.`; }
    if (m.body === 'add') { this.value += m.arg; return `${head} The counter adds ${m.arg} and now holds ${this.value}.`; }
    if (m.body === 'get') { this.send(m.to, m.from, 'value', this.value); return `${head} The counter replies "value is ${this.value}".`; }
    if (m.body === 'value') { this.send(m.to, m.from, 'set', m.arg + 1); return `${head} ${m.to} adds 1 in its own memory and sends "set ${m.arg + 1}".`; }
    if (m.body === 'pay') {
      this.handled++;
      const repeat = this.opt.ids && this.seen.includes(m.req);
      if (!repeat) { this.value += m.arg; if (this.opt.ids) this.seen.push(m.req); }
      this.send('bank', 'shop', 'ok', 0, m.req);
      return repeat
        ? `${head} The bank has already carried out request ${m.req}, so it takes nothing and answers "ok" again. Balance taken: ${this.value}.`
        : `${head} The bank takes ${m.arg} and answers "ok". Balance taken: ${this.value}.`;
    }
    const shop = this.shop;
    if (shop.phase === 'waiting') { shop.phase = 'ok'; shop.view.push('got "ok"'); return `${head} The shop has its answer.`; }
    shop.view.push(shop.phase === 'ok' ? 'another "ok" arrived, ignored' : '"ok" arrived after giving up');
    return `${head} The shop was no longer waiting for it.`;
  }

  clone(): MsgWorld {
    const w = new MsgWorld(this.scenario, this.opt);
    w.net = this.net.map((m) => ({ ...m }));
    w.log = [...this.log];
    w.lost = this.lost; w.delivered = this.delivered; w.value = this.value; w.seen = [...this.seen]; w.handled = this.handled;
    w.clients = this.clients.map((c) => ({ ...c, view: [...c.view] }));
    w.nextId = this.nextId;
    return w;
  }

  /** Everything that decides what can happen next, and nothing that only records the past. */
  key() {
    return JSON.stringify([this.value, this.seen, this.handled, this.lost, this.clients.map((c) => [c.phase, c.sends]), this.net.map((m) => [m.from, m.to, m.body, m.arg, m.req])]);
  }
}

export type Outcome = { value: number; phase: Phase; lost: number; handled: number; ways: number };

/** Every way a run can go, to its end. `lose: false` keeps the network honest about delivery and
 *  free only to reorder. `ways` counts the distinct sequences of moves that end in that outcome. */
export function explore(scenario: ScenarioId, opt: Options, rules: { lose: boolean } = { lose: true }): Outcome[] {
  const memo = new Map<string, Map<string, Outcome>>();
  const walk = (w: MsgWorld): Map<string, Outcome> => {
    const k = w.key();
    const had = memo.get(k);
    if (had) return had;
    const out = new Map<string, Outcome>();
    const moves = w.moves().filter((m) => rules.lose || m.k !== 'lose');
    if (w.finished || !moves.length) {
      const o: Outcome = { value: w.value, phase: w.clients[0].phase, lost: w.lost, handled: w.handled, ways: 1 };
      out.set(JSON.stringify([o.value, o.phase, o.lost, o.handled]), o);
    } else for (const mv of moves) {
      const next = w.clone();
      next.apply(mv);
      for (const [key, o] of walk(next)) {
        const have = out.get(key);
        if (have) have.ways += o.ways; else out.set(key, { ...o });
      }
    }
    memo.set(k, out);
    return out;
  };
  return [...walk(new MsgWorld(scenario, opt)).values()].sort((a, b) => a.value - b.value || a.phase.localeCompare(b.phase) || a.lost - b.lost || a.handled - b.handled);
}

const uniq = (xs: number[]) => [...new Set(xs)].sort((a, b) => a - b);
const list = (xs: number[]) => xs.length === 1 ? String(xs[0]) : `${xs.slice(0, -1).join(', ')} or ${xs[xs.length - 1]}`;

/** What "try every schedule" tells the learner, in words. Tested word for word. */
export function exploreSummary(scenario: ScenarioId, opt: Options): string {
  if (scenario !== 'pay') {
    const all = explore(scenario, opt, { lose: false });
    const total = all.reduce((n, o) => n + o.ways, 0);
    const who = scenario === 'letters' ? 'receiver' : 'counter';
    const values = uniq(all.map((o) => o.value));
    const orders = `${total} delivery order${total === 1 ? '' : 's'} with nothing lost`;
    if (total === 1) return `Only 1 delivery order is possible on this channel. The ${who} ends on ${values[0]}.`;
    if (values.length === 1) return `Tried all ${orders}. The ${who} ends on ${values[0]} in every one.`;
    return `Tried all ${orders}. The ${who} ends on ${values.map((v) => `${v} in ${all.filter((o) => o.value === v).reduce((n, o) => n + o.ways, 0)}`).join(' and on ')}.`;
  }
  const all = explore('pay', opt);
  const of = (phase: Phase) => uniq(all.filter((o) => o.phase === phase).map((o) => o.value));
  return `Tried every sequence of delivering, losing and timing out${opt.retry ? `, with up to ${MAX_SENDS} sends` : ''}. The bank can end having taken ${list(uniq(all.map((o) => o.value)))}. When the shop got "ok", the bank had taken ${list(of('ok'))}. When the shop gave up, the bank had taken ${list(of('gave up'))}.`;
}

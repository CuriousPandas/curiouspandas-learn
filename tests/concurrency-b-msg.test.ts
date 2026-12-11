// The message lab against ground truth. The lab's `explore` walks every sequence of moves on
// its own world model. Here the same questions are answered a second way that shares no code
// with it: delivery orders are generated as plain interleavings and replayed on a few lines of
// arithmetic, and the payment is model-checked on a state made only of counts. The lesson's
// claims ("18 of 20", "0, 10, 20 or 30", "never more than 10 with request numbers", "a timeout
// looks the same in three different worlds") are asserted on both.
//
// The bounds of every claim about the payment: one shop, one payment of 10, at most 3 sends,
// a network that may deliver, delay, reorder or lose but not duplicate, and a bank that never
// forgets. Nothing here is a proof beyond those bounds, and the lesson says so.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_SENDS, MsgWorld, NO_OPTIONS, PRICE, explore, exploreSummary, type Move, type Options } from '../src/lib/concurrency/msg.ts';

const opt = (o: Partial<Options> = {}): Options => ({ ...NO_OPTIONS, ...o });
const interleavings = <T>(a: T[], b: T[]): T[][] => !a.length ? [b] : !b.length ? [a] : [...interleavings(a.slice(1), b).map((r) => [a[0], ...r]), ...interleavings(a, b.slice(1)).map((r) => [b[0], ...r])];
const tally = (xs: number[]) => Object.fromEntries([...new Set(xs)].sort().map((v) => [v, xs.filter((x) => x === v).length]));
const ways = (scenario: Parameters<typeof explore>[0], o: Options) => Object.fromEntries(explore(scenario, o, { lose: false }).map((x) => [x.value, x.ways]));

/** Plays the lab's world by picking, at each step, the message that matches a description. */
function play(w: MsgWorld, script: string[]) {
  for (const s of script) {
    if (s === 'timeout') { w.apply({ k: 'timeout' }); continue; }
    const [verb, ...rest] = s.split(' ');
    const want = rest.join(' ');
    const m = w.net.find((x) => `${x.from}:${MsgWorld.text(x)}` === want || MsgWorld.text(x) === want);
    assert.ok(m, `no message "${want}" in flight; have ${w.net.map((x) => `${x.from}:${MsgWorld.text(x)}`).join(' | ')}`);
    w.apply({ k: verb as 'deliver' | 'lose', id: m.id } as Move);
  }
  return w;
}

test('two messages in a row: either order without an ordered channel, one order with it', () => {
  assert.deepEqual(ways('letters', opt()), { 1: 1, 2: 1 });
  assert.deepEqual(ways('letters', opt({ fifo: true })), { 2: 1 });
  assert.equal(play(new MsgWorld('letters'), ['deliver set 2', 'deliver set 1']).value, 1);
  assert.equal(play(new MsgWorld('letters'), ['deliver set 1', 'deliver set 2']).value, 2);
  const w = new MsgWorld('letters', opt({ fifo: true }));
  const [first, second] = w.net;
  assert.ok(w.canDeliver(first.id) && !w.canDeliver(second.id), 'the newer message is held back');
  assert.ok(!w.canLose(first.id) && !w.canLose(second.id), 'an ordered, reliable channel loses nothing');
  assert.throws(() => w.apply({ k: 'deliver', id: second.id }), /oldest message first/);
  assert.throws(() => w.apply({ k: 'lose', id: first.id }), /does not lose/);
  assert.equal(exploreSummary('letters', opt()), 'Tried all 2 delivery orders with nothing lost. The receiver ends on 1 in 1 and on 2 in 1.');
  assert.equal(exploreSummary('letters', opt({ fifo: true })), 'Only 1 delivery order is possible on this channel. The receiver ends on 2.');
});

test('get then set: 20 delivery orders, 18 lose an update. The count is made a second way', () => {
  // Each client's three deliveries happen in order; the two clients interleave freely.
  type Ev = [string, 'get' | 'value' | 'set'];
  const chain = (who: string): Ev[] => [[who, 'get'], [who, 'value'], [who, 'set']];
  const all = interleavings(chain('a'), chain('b'));
  assert.equal(all.length, 20);
  const ends = all.map((order) => {
    let counter = 0;
    const reply: Record<string, number> = {}, seen: Record<string, number> = {};
    for (const [who, what] of order) {
      if (what === 'get') reply[who] = counter;
      else if (what === 'value') seen[who] = reply[who];
      else counter = seen[who] + 1;
    }
    return counter;
  });
  assert.deepEqual(tally(ends), { 1: 18, 2: 2 });
  assert.deepEqual(ways('getset', opt()), { 1: 18, 2: 2 });
  assert.equal(exploreSummary('getset', opt()), 'Tried all 20 delivery orders with nothing lost. The counter ends on 1 in 18 and on 2 in 2.');
  // The same 20 and 18 as two threads doing read, add, write on one variable: C(6,3) orders,
  // of which only the two with no overlap are right.
  assert.equal((6 * 5 * 4) / (3 * 2 * 1), 20);
  // The two right orders are exactly "one client completely before the other".
  const right = all.filter((_, i) => ends[i] === 2).map((o) => o.map(([w]) => w).join(''));
  assert.deepEqual(right.sort(), ['aaabbb', 'bbbaaa']);
  // And by hand on the lab's own world.
  const lost = play(new MsgWorld('getset'), ['deliver client 1:get', 'deliver client 2:get', 'deliver value is 0', 'deliver value is 0', 'deliver set 1', 'deliver set 1']);
  assert.ok(lost.finished);
  assert.deepEqual([lost.value, lost.lost], [1, 0]);
  const fine = play(new MsgWorld('getset'), ['deliver client 1:get', 'deliver value is 0', 'deliver set 1', 'deliver client 2:get', 'deliver value is 1', 'deliver set 2']);
  assert.equal(fine.value, 2);
});

test('add 1: the counter ends on 2 in every delivery order', () => {
  assert.deepEqual(ways('add', opt()), { 2: 2 });
  assert.equal(exploreSummary('add', opt()), 'Tried all 2 delivery orders with nothing lost. The counter ends on 2 in every one.');
  // With losses allowed it can of course end lower: a lost message is a lost increment.
  assert.deepEqual([...new Set(explore('add', opt()).map((o) => o.value))].sort(), [0, 1, 2]);
  // Three and four senders, counted directly: every order of n "add 1" messages gives n.
  const perms = <T>(xs: T[]): T[][] => xs.length <= 1 ? [xs] : xs.flatMap((x, i) => perms([...xs.slice(0, i), ...xs.slice(i + 1)]).map((r) => [x, ...r]));
  for (const n of [3, 4]) assert.deepEqual(tally(perms(Array.from({ length: n }, () => 1)).map((p) => p.reduce((a, b) => a + b, 0))), { [n]: [6, 24][n - 3] });
});

// ---- The payment, model-checked independently ------------------------------------------------

type Pay = { taken: number; carried: boolean; reqs: number; oks: number; phase: 'waiting' | 'ok' | 'gave up'; sends: number };
/** Every (taken, phase) a run can end in, from a state made only of counts. Also returns the
 *  largest amount ever taken in any reachable state, and whether "ok" was ever held with a
 *  different amount than `PRICE`. */
function modelCheck(retry: boolean, ids: boolean) {
  const ends = new Set<string>(), seen = new Set<string>();
  let most = 0;
  const okAmounts = new Set<number>();
  const walk = (s: Pay) => {
    const key = JSON.stringify(s);
    if (seen.has(key)) return;
    seen.add(key);
    most = Math.max(most, s.taken);
    if (s.phase === 'ok') okAmounts.add(s.taken);
    const next: Pay[] = [];
    if (s.reqs > 0) {
      next.push({ ...s, reqs: s.reqs - 1 });   // lost
      const act = !(ids && s.carried);
      next.push({ ...s, reqs: s.reqs - 1, oks: s.oks + 1, taken: s.taken + (act ? PRICE : 0), carried: s.carried || ids });
    }
    if (s.oks > 0) {
      next.push({ ...s, oks: s.oks - 1 });     // lost
      next.push({ ...s, oks: s.oks - 1, phase: s.phase === 'waiting' ? 'ok' : s.phase });
    }
    if (s.phase === 'waiting') next.push(retry && s.sends < MAX_SENDS ? { ...s, sends: s.sends + 1, reqs: s.reqs + 1 } : { ...s, phase: 'gave up' });
    if (!next.length) ends.add(`${s.taken}:${s.phase}`);
    for (const n of next) walk(n);
  };
  walk({ taken: 0, carried: false, reqs: 1, oks: 0, phase: 'waiting', sends: 1 });
  return { ends: [...ends].sort(), most, okAmounts: [...okAmounts].sort((a, b) => a - b), states: seen.size };
}

test('the payment: the lab\'s search and an independent model check reach the same ends, for all four settings', () => {
  for (const retry of [false, true]) for (const ids of [false, true]) {
    const lab = [...new Set(explore('pay', opt({ retry, ids })).map((o) => `${o.value}:${o.phase}`))].sort();
    const mc = modelCheck(retry, ids);
    assert.deepEqual(lab, mc.ends, `retry ${retry}, ids ${ids}`);
    assert.ok(mc.states > 5);
  }
});

test('the payment: what each setting can and cannot do, within the stated bounds', () => {
  const ends = (retry: boolean, ids: boolean) => modelCheck(retry, ids);
  // Give up after one try: at most once. The money is taken 0 or 1 times.
  assert.deepEqual(ends(false, false).ends, ['0:gave up', '10:gave up', '10:ok']);
  assert.equal(ends(false, false).most, 10);
  // Send again, no request numbers: at least once, and up to once for each send.
  assert.deepEqual(ends(true, false).ends, ['0:gave up', '10:gave up', '10:ok', '20:gave up', '20:ok', '30:gave up', '30:ok']);
  assert.equal(ends(true, false).most, MAX_SENDS * PRICE);
  // Send again with request numbers: never more than once in ANY reachable state, and exactly once whenever the shop holds an "ok".
  assert.deepEqual(ends(true, true).ends, ['0:gave up', '10:gave up', '10:ok']);
  assert.equal(ends(true, true).most, 10);
  assert.deepEqual(ends(true, true).okAmounts, [10]);
  // Without request numbers an "ok" does not mean "taken once".
  assert.deepEqual(ends(true, false).okAmounts, [10, 20, 30]);
  // The sentences the lab shows, word for word, and the lesson's figures.
  assert.equal(exploreSummary('pay', opt({ retry: true })), 'Tried every sequence of delivering, losing and timing out, with up to 3 sends. The bank can end having taken 0, 10, 20 or 30. When the shop got "ok", the bank had taken 10, 20 or 30. When the shop gave up, the bank had taken 0, 10, 20 or 30.');
  assert.equal(exploreSummary('pay', opt({ retry: true, ids: true })), 'Tried every sequence of delivering, losing and timing out, with up to 3 sends. The bank can end having taken 0 or 10. When the shop got "ok", the bank had taken 10. When the shop gave up, the bank had taken 0 or 10.');
  assert.equal(exploreSummary('pay', opt()), 'Tried every sequence of delivering, losing and timing out. The bank can end having taken 0 or 10. When the shop got "ok", the bank had taken 10. When the shop gave up, the bank had taken 0 or 10.');
});

test('a timeout looks the same to the shop in three different worlds', () => {
  const lostRequest = play(new MsgWorld('pay'), ['lose pay 10 (request 1)', 'timeout']);
  const lostAnswer = play(new MsgWorld('pay'), ['deliver pay 10 (request 1)', 'lose ok (request 1)', 'timeout']);
  const slow = play(new MsgWorld('pay'), ['timeout']);
  // What the shop has seen is identical, word for word.
  assert.deepEqual(lostRequest.shop.view, lostAnswer.shop.view);
  assert.deepEqual(lostRequest.shop.view, slow.shop.view);
  assert.deepEqual(lostRequest.shop.view, ['sent "pay 10" (request 1)', 'no answer yet: timed out', 'gave up']);
  // What the bank did is not.
  assert.deepEqual([lostRequest.value, lostAnswer.value, slow.value], [0, 10, 0]);
  // And the slow world is not over: the request is still on its way and will be carried out.
  assert.ok(lostRequest.finished && lostAnswer.finished && !slow.finished);
  play(slow, ['deliver pay 10 (request 1)']);
  assert.equal(slow.value, 10);
  play(slow, ['deliver ok (request 1)']);
  assert.ok(slow.finished);
  assert.deepEqual(slow.shop.view.slice(-1), ['"ok" arrived after giving up']);
});

test('charged twice, two ways, and once with request numbers on the same schedules', () => {
  const lostOk = ['deliver pay 10 (request 1)', 'lose ok (request 1)', 'timeout', 'deliver pay 10 (request 1)', 'deliver ok (request 1)'];
  // Nothing lost at all: the shop was only impatient.
  const impatient = ['timeout', 'deliver pay 10 (request 1)', 'deliver pay 10 (request 1)', 'deliver ok (request 1)', 'deliver ok (request 1)'];
  for (const script of [lostOk, impatient]) {
    const plain = play(new MsgWorld('pay', opt({ retry: true })), script);
    assert.ok(plain.finished);
    assert.deepEqual([plain.value, plain.handled, plain.shop.phase], [20, 2, 'ok']);
    const ids = play(new MsgWorld('pay', opt({ retry: true, ids: true })), script);
    assert.ok(ids.finished);
    assert.deepEqual([ids.value, ids.handled, ids.shop.phase, ids.seen], [10, 2, 'ok', [1]]);
  }
  // The retry carries the same request number: that is the only thing the bank can match on.
  const w = play(new MsgWorld('pay', opt({ retry: true })), ['timeout', 'timeout']);
  assert.deepEqual(w.net.map((m) => [m.body, m.req]), [['pay', 1], ['pay', 1], ['pay', 1]]);
  assert.equal(w.shop.sends, MAX_SENDS);
  play(w, ['timeout']);
  assert.equal(w.shop.phase, 'gave up', 'after the last send, a timeout gives up');
});

test('the world keeps its books: clones are independent and moves are refused when they make no sense', () => {
  const w = new MsgWorld('pay', opt({ retry: true }));
  const c = w.clone();
  c.apply({ k: 'timeout' });
  assert.equal(w.net.length, 1);
  assert.equal(c.net.length, 2);
  assert.notEqual(w.key(), c.key());
  assert.throws(() => new MsgWorld('add').apply({ k: 'timeout' }), /nobody is waiting/);
  assert.throws(() => new MsgWorld('add').apply({ k: 'deliver', id: 99 }), /oldest message first|no message 99/);
  // Every move the world offers can be applied, in every scenario, to the end.
  for (const s of ['letters', 'add', 'getset', 'pay'] as const) {
    const x = new MsgWorld(s, opt({ retry: true }));
    for (let i = 0; i < 50 && !x.finished; i++) x.apply(x.moves()[0]);
    assert.ok(x.finished, s);
    assert.equal(x.log.length, x.delivered + x.lost + (s === 'pay' ? x.shop.view.filter((v) => v.includes('timed out')).length : 0));
  }
});

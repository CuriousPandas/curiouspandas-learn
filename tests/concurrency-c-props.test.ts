// The Safety and Liveness Lab reports, for five small protocols, whether two processes can be
// in the critical section together, whether everything can stop, and whether a process can be
// kept out for ever by a fair scheduler. Each answer is checked here by a second method that
// shares no code with the lab's search:
//
//   safety   - every sequence of steps up to 16 long is tried one by one (no remembering of
//              states), and the shortest bad run it meets must be the one the lab reports;
//   liveness - from every state those sequences reach, every walk of up to 12 steps that
//              returns to where it began is examined for "this process never gets in, and the
//              walk is fair". The lab says a protocol can starve a process exactly when such a
//              walk exists.
//
// Those are the bounds: two processes, these five protocols, 16 and 12 steps.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PyProgram } from '../src/lib/py/vm.ts';
import { NAMES, PROTOCOLS, PropsLab, bothIn, check, critical, explore, keyOf, protocolById, showRun, start, stuck, type Protocol, type State } from '../src/lib/concurrency/dist-props.ts';
import { PROPS_MISSION } from '../src/lib/concurrency/dist-missions.ts';
import type { Mission } from '../src/lib/missions.ts';
import { python, runPython } from './helpers/python.ts';

python();

/** Every run of up to `depth` steps, with no memory of states seen: the slow, obviously right way. */
function bruteForce(p: Protocol, depth: number) {
  let shortestBoth = Infinity, shortestStuck = Infinity, runs = 0;
  const reached = new Map<string, State>();
  const go = (s: State, n: number) => {
    runs++;
    reached.set(keyOf(s), s);
    if (bothIn(p, s)) shortestBoth = Math.min(shortestBoth, n);
    if (stuck(p, s)) shortestStuck = Math.min(shortestStuck, n);
    if (n === depth) return;
    for (const who of [0, 1]) { const next = p.step(s, who); if (next) go(next, n + 1); }
  };
  go(start(p), 0);
  return { shortestBoth, shortestStuck, reached, runs };
}

/** Is there a walk of up to `depth` steps from s back to s on which `who` never gets in, fair to both? */
function fairLoopExists(p: Protocol, from: State, who: number, depth: number): boolean {
  const home = keyOf(from);
  const go = (s: State, n: number, stepped: number, blocked: number): boolean => {
    if (critical(p, s, who)) return false;
    for (const q of [0, 1]) if (p.step(s, q) === null) blocked |= 1 << q;
    if (n > 0 && keyOf(s) === home && ((stepped | blocked) & 3) === 3) return true;
    if (n === depth) return false;
    for (const q of [0, 1]) { const next = p.step(s, q); if (next && go(next, n + 1, stepped | (1 << q), blocked)) return true; }
    return false;
  };
  return go(from, 0, 0, 0);
}

const EXPECT: Record<string, { states: number; mutex: string | null; deadlock: string | null; starves: boolean }> = {
  none: { states: 4, mutex: 'A B', deadlock: null, starves: false },
  check: { states: 13, mutex: 'A B A B', deadlock: null, starves: true },
  flags: { states: 8, mutex: null, deadlock: 'A B', starves: true },
  polite: { states: 15, mutex: null, deadlock: null, starves: true },
  peterson: { states: 20, mutex: null, deadlock: null, starves: false },
};

for (const p of PROTOCOLS) {
  test(`${p.id}: the lab's verdicts match a brute-force search that shares no code with it`, () => {
    const r = check(p), e = EXPECT[p.id];
    const brute = bruteForce(p, 16);
    // The same states, found two ways.
    assert.equal(r.states, e.states);
    assert.deepEqual([...brute.reached.keys()].sort(), explore(p).states.map(keyOf).sort());
    // Safety: the shortest bad run, or none within 16 steps.
    assert.equal(r.mutex ? showRun(r.mutex) : null, e.mutex);
    assert.equal(r.deadlock ? showRun(r.deadlock) : null, e.deadlock);
    assert.equal(r.mutex ? r.mutex.length : Infinity, brute.shortestBoth);
    assert.equal(r.deadlock ? r.deadlock.length : Infinity, brute.shortestStuck);
    // A reported run must really end where it says.
    const end = (run: number[]) => run.reduce((s, who) => p.step(s, who)!, start(p));
    if (r.mutex) assert.ok(bothIn(p, end(r.mutex)));
    if (r.deadlock) assert.ok(stuck(p, end(r.deadlock)));
    // Liveness: a fair loop that keeps a process out exists exactly when the lab reports one.
    for (const who of [0, 1]) {
      const exists = [...brute.reached.values()].some((s) => fairLoopExists(p, s, who, 12));
      const reported = r.starve[who];
      assert.equal(!!reported?.loop, exists, `${p.id}, ${NAMES[who]}: fair loop`);
      assert.equal(!!reported, e.starves, `${p.id}, ${NAMES[who]}: starves`);
      if (reported?.loop) {
        // The loop it prints: lead to a state, go round, arrive back, never in, fair.
        const at = end(reported.loop.lead);
        let s = at, stepped = 0, blocked = 0;
        for (const q of reported.loop.cycle) {
          assert.equal(critical(p, s, who), false);
          for (const x of [0, 1]) if (p.step(s, x) === null) blocked |= 1 << x;
          s = p.step(s, q)!;
          stepped |= 1 << q;
        }
        assert.equal(keyOf(s), keyOf(at), 'the loop does not close');
        assert.equal((stepped | blocked) & 3, 3, 'the loop is not fair');
        assert.equal(reported.loop.fair.length, 2);
      }
      if (reported?.stops) assert.ok(stuck(p, end(reported.stops)) && !critical(p, end(reported.stops), who));
    }
  });
}

test('without the fairness condition every protocol fails, which is why the condition is there', () => {
  // B runs alone for ever and A never moves: a loop that keeps A out of Peterson's algorithm, and is not fair.
  const p = protocolById('peterson');
  let s = start(p);
  // Once round to get past the start (B's first lap leaves turn pointing at B), then the loop proper.
  for (let i = 0; i < 4; i++) s = p.step(s, 1)!;
  const home = keyOf(s);
  for (let i = 0; i < 4; i++) { assert.equal(critical(p, s, 0), false); assert.notEqual(p.step(s, 0), null, 'A could step the whole time'); s = p.step(s, 1)!; }
  assert.equal(keyOf(s), home);
  assert.equal(check(p).starve.filter(Boolean).length, 0);
});

test('Peterson as printed in 1981: the last to set turn is the one who waits', () => {
  const p = protocolById('peterson');
  // "Q1 := true; TURN := 1; wait until not Q2 or TURN = 2"
  assert.deepEqual(p.lines.map((l) => l.text), ['my flag = 1', 'turn = me', 'wait until your flag == 0 or turn == you, then enter', 'leave: my flag = 0']);
  // Both raise flags, A sets turn, then B sets turn: B set it last, so B waits and A goes.
  let s = start(p);
  for (const who of [0, 1, 0, 1]) s = p.step(s, who)!;
  assert.deepEqual(s, { pc: [2, 2], v: [1, 1, 1] });
  assert.equal(p.step(s, 1), null);
  assert.ok(critical(p, p.step(s, 0)!, 0));
});

const lesson = readFileSync('src/content/lessons/concurrency/safety-and-liveness.mdx', 'utf8').replace(/\r\n/g, '\n');
const says = (t: string) => assert.ok(lesson.includes(t), `the lesson no longer says: ${t}`);

test('the code lab counts the bad orders the lab finds, and real Python agrees', () => {
  const labs = [...lesson.matchAll(/code=\{`([\s\S]*?)`\}/g)].map((m) => m[1]);
  assert.equal(labs.length, 1);
  const py = new PyProgram(labs[0]); py.run();
  assert.equal(py.status, 'done', `${py.error?.type}: ${py.error?.message}`);
  const r = runPython(labs[0]);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(py.stdout, r.stdout);
  // The same six orders in the lab's own model: two steps of A and two of B, in every order.
  const p = protocolById('check');
  const orders: number[][] = [];
  const build = (a: number, b: number, sofar: number[]) => { if (!a && !b) { orders.push(sofar); return; } if (a) build(a - 1, b, [...sofar, 0]); if (b) build(a, b - 1, [...sofar, 1]); };
  build(2, 2, []);
  const bad = orders.filter((o) => { let s = start(p), both = false; for (const who of o) { s = p.step(s, who) ?? s; both ||= bothIn(p, s); } return both; });
  assert.deepEqual([orders.length, bad.length], [6, 4]);
  assert.equal(py.stdout, bad.map((o) => `both inside: ${showRun(o)}\n`).join('') + '4 of 6 orders break it\n');
  says('four of the six');
});

const ticked = <S>(m: Mission<S>, s: S) => { let k = 0; for (const st of m.steps) { if (!st.done(s)) break; k++; } return k; };
const steps = (l: PropsLab, run: string) => { for (const c of run.replace(/ /g, '')) l.step(c === 'A' ? 0 : 1); };

test('mission: the intended route, and the routes that must not count', () => {
  const s = PROPS_MISSION.setup(), l = s.lab;
  assert.equal(l.protocol.id, 'check');
  assert.equal(ticked(PROPS_MISSION, s), 0);
  // Taking turns properly never breaks it.
  steps(l, 'AAA BBB');
  assert.equal(ticked(PROPS_MISSION, s), 0);
  // A waiting process cannot be stepped, and trying changes nothing.
  l.restart(); steps(l, 'AA');
  assert.equal(l.step(1), null);
  assert.equal(l.steps.length, 2);
  l.restart(); steps(l, 'ABAB');
  assert.equal(ticked(PROPS_MISSION, s), 1);
  // Breaking "no protection" is not the deadlock step, and one raised flag is not a deadlock.
  l.choose('none'); steps(l, 'AB');
  assert.ok(l.seen.brokeMutex.has('none'));
  l.choose('flags'); steps(l, 'AAA');
  assert.equal(ticked(PROPS_MISSION, s), 1);
  l.restart(); steps(l, 'AB');
  assert.ok(stuck(l.protocol, l.state));
  assert.equal(l.step(0), null);
  assert.equal(ticked(PROPS_MISSION, s), 2);
  // A loop in which somebody got in is the protocol working.
  l.choose('polite'); steps(l, 'AAA');
  assert.deepEqual(l.lastLoop, { back: 0, fair: false, someoneIn: true });
  assert.equal(ticked(PROPS_MISSION, s), 2);
  assert.match(PROPS_MISSION.steps[2].why!(s), /someone in the critical section/);
  l.restart(); steps(l, 'ABABAB');
  assert.deepEqual(l.lastLoop, { back: 0, fair: true, someoneIn: false });
  assert.equal(ticked(PROPS_MISSION, s), 3);
  // Checking some other protocol is not checking this one.
  l.choose('flags'); l.search();
  assert.equal(ticked(PROPS_MISSION, s), 3);
  l.choose('polite');
  const r = l.search();
  assert.ok(r.starve[0]?.loop && !r.mutex && !r.deadlock);
  assert.equal(ticked(PROPS_MISSION, s), 4);
  // Peterson: only A getting in is half the step.
  l.choose('peterson'); steps(l, 'AAA');
  assert.equal(ticked(PROPS_MISSION, s), 4);
  assert.match(PROPS_MISSION.steps[4].why!(s), /1 of the two/);
  steps(l, 'A BBB');
  assert.equal(ticked(PROPS_MISSION, s), 5);
  l.search();
  assert.equal(ticked(PROPS_MISSION, s), 6);
  // The debrief's number.
  assert.match(PROPS_MISSION.debrief, /every one of its 20 reachable states/);
  assert.equal(check(protocolById('peterson')).states, 20);
});

test('an unfair loop is told apart from a liveness failure', () => {
  const l = new PropsLab();
  // "Check the lock": B alone goes round and round while A, able to step at the start, is never chosen.
  l.choose('none');
  l.step(1); l.step(1);
  assert.deepEqual(l.lastLoop, { back: 0, fair: false, someoneIn: true });
  assert.equal(l.seen.looped.size, 0);
});

test('the lesson gives the definitions as their authors do', () => {
  says('builds_on: [concurrency/deadlock]');
  says('"A safety property is one which states that something will not happen."');
  says('"A liveness property is one which states that something must happen."');
  says('"Every property P is the intersection of a safety property and a liveness property."');
  says('"no partial execution is irremediable: it always remains possible for the required');
  // The table of verdicts, rebuilt from the lab's own search.
  for (const id of ['check', 'flags', 'polite', 'peterson']) {
    const r = check(protocolById(id));
    const live = !r.starve.some(Boolean) ? 'holds, if scheduling is fair' : r.starve[0]?.loop ? 'broken by a loop' : 'broken: it stops';
    says(`- **${protocolById(id).label}** (${r.states} states). Never both inside: ${r.mutex ? `broken in ${r.mutex.length} steps` : 'holds'}. Never stuck: ${r.deadlock ? `broken in ${r.deadlock.length} steps` : 'holds'}. Whoever tries gets in: ${live}.`);
  }
  says('the largest protocol here has 20');
  const body = lesson.replace(/<Quiz[\s\S]*?\/>/g, '');
  // Deadlock freedom is a safety property (Alpern and Schneider list it as one). The lesson must not call deadlock a liveness failure.
  assert.doesNotMatch(body, /deadlock (is|are) (a |an )?liveness/i);
  assert.ok(!lesson.includes('—'), 'no em dashes');
  assert.doesNotMatch(lesson, /\bsimply\b/i);
  assert.doesNotMatch(lesson.replace(/"[^"\n]*"/g, ''), /\bjust\b/i);
  assert.equal((lesson.match(/<Quiz\b/g) ?? []).length, 3);
  for (const part of ['<GoDeeper', '<Callout kind="real"', '<Callout kind="trap"', '## What to remember', '<SafeLiveLab />']) says(part);
});

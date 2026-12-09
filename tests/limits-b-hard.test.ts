// The two labs about hard problems, held to ground truth: closed forms where one exists,
// exhaustive enumeration where it does not, and a second or third independent method for
// every "best" the labs report. An exact method that is quietly not exact, or a guarantee
// that quietly does not hold, would teach the opposite of these lessons.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COLOURS, ColourLab, GRAPHS, SEARCH_LIMIT, backtrack, check, colouredByHand, graphById, search, type Graph } from '../src/lib/limits/np.ts';
import {
  BOUND_LIMIT, EVERY_LIMIT, LAYOUTS, TourLab, branchAndBound, everyOrdering, factorial, heldKarp, isTour, layoutById, nearest, orderings,
  spanningTree, tourLength, treeDoubling, twoOpt,
} from '../src/lib/limits/approx.ts';

/** A small seeded generator for the random cases (mulberry32). */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// ---- colouring ------------------------------------------------------------------------------

/** Counts valid colourings by recursion over exams, a different route from search()'s odometer. */
function countColourings(g: Graph, k: number): number {
  const c = new Array<number>(g.names.length).fill(-1);
  const go = (i: number): number => {
    if (i === c.length) return 1;
    let n = 0;
    for (let col = 0; col < k; col++) {
      if (g.edges.some(([a, b]) => (a === i && c[b] === col) || (b === i && c[a] === col))) continue;
      c[i] = col; n += go(i + 1); c[i] = -1;
    }
    return n;
  };
  return go(0);
}

test('the three graphs are what the lesson says they are', () => {
  assert.deepEqual(GRAPHS.map((g) => [g.id, g.names.length, g.edges.length]), [['seven', 7, 12], ['twelve', 12, 24], ['grotzsch', 11, 20]]);
  for (const g of GRAPHS) {
    const keys = g.edges.map(([a, b]) => { assert.notEqual(a, b); return a < b ? `${a}-${b}` : `${b}-${a}`; });
    assert.equal(new Set(keys).size, keys.length, `${g.id} has a repeated line`);
    assert.equal(g.at.length, g.names.length);
    for (const [x, y] of g.at) assert.ok(x >= 0 && x <= 100 && y >= 0 && y <= 100);
    // No two exams drawn on the same spot.
    assert.equal(new Set(g.at.map((p) => p.join(','))).size, g.at.length);
  }
  // The Grötzsch graph: no three exams all clash with one another, every exam has at least three lines, and K has five.
  const g = graphById('grotzsch'), adj = (a: number, b: number) => g.edges.some(([x, y]) => (x === a && y === b) || (x === b && y === a));
  for (let a = 0; a < 11; a++) for (let b = a + 1; b < 11; b++) for (let c = b + 1; c < 11; c++) assert.ok(!(adj(a, b) && adj(b, c) && adj(a, c)), 'a triangle');
  const degree = g.names.map((_, i) => g.edges.filter((e) => e.includes(i)).length);
  assert.deepEqual(degree, [4, 4, 4, 4, 4, 3, 3, 3, 3, 3, 5]);
});

test('the search counts match closed forms and an independent count', () => {
  // Hub plus a ring of six: k choices for the hub, then a six-ring in k - 1 colours, which has (k-2)^6 + (k-2) colourings.
  const wheel = (k: number) => k * ((k - 2) ** 6 + (k - 2));
  assert.deepEqual([search(graphById('seven'), 3).valid, search(graphById('seven'), 4).valid], [wheel(3), wheel(4)]);
  assert.deepEqual([wheel(3), wheel(4)], [6, 264]);
  for (const g of GRAPHS) for (const k of [1, 2, 3, 4]) {
    if (k ** g.names.length > SEARCH_LIMIT) { assert.throws(() => search(g, k), /more than this page will try/); continue; }
    const s = search(g, k);
    assert.equal(s.total, k ** g.names.length);
    assert.equal(s.valid, countColourings(g, k), `${g.id} with ${k}`);
    assert.equal(s.first === null, s.valid === 0);
    if (s.first) assert.ok(check(g, s.first).valid);
    else assert.equal(s.triedBeforeFound, s.total);
    // Backtracking, a third route, agrees on whether any colouring exists.
    const b = backtrack(g, k);
    assert.equal(b.found === null, s.valid === 0);
    if (b.found) assert.ok(check(g, b.found).valid);
  }
  // The figures the lesson, the lab's debrief and the second lesson's code lab quote.
  assert.deepEqual([search(graphById('seven'), 3).triedBeforeFound, search(graphById('seven'), 3).total], [276, 2187]);
  assert.equal(search(graphById('twelve'), 3).valid, 6);
  assert.deepEqual([search(graphById('grotzsch'), 3).valid, search(graphById('grotzsch'), 3).total, search(graphById('grotzsch'), 4).valid > 0], [0, 177147, true]);
  assert.deepEqual([backtrack(graphById('grotzsch'), 3).tried, backtrack(graphById('grotzsch'), 4).tried], [1416, 22]);
  assert.equal(4 ** 12, 16777216);
  assert.throws(() => search(graphById('twelve'), 4), /16,777,216 colourings is more than this page will try/);
});

test('search and backtracking agree on 200 random graphs', () => {
  const r = rng(7);
  for (let t = 0; t < 200; t++) {
    const n = 3 + Math.floor(r() * 6), edges: [number, number][] = [];
    for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) if (r() < 0.45) edges.push([a, b]);
    const g: Graph = { id: 'r', label: 'r', names: Array.from({ length: n }, (_, i) => String(i)), edges, at: [] };
    for (const k of [2, 3]) {
      const s = search(g, k), b = backtrack(g, k);
      assert.equal(s.valid > 0, b.found !== null);
      assert.equal(s.valid, countColourings(g, k));
      if (b.found) assert.ok(check(g, b.found).valid);
    }
  }
});

test('the checker looks at every line once, and says what is wrong', () => {
  const g = graphById('seven');
  const blank = check(g, new Array(7).fill(-1));
  assert.deepEqual([blank.looked, blank.clashes.length, blank.blank.length, blank.valid], [12, 0, 7, false]);
  // Two blanks never clash with each other, and a full colouring with one clash is not valid.
  const oneClash = check(g, [0, 0, 2, 1, 2, 1, 2]);
  assert.deepEqual(oneClash.clashes, [[0, 1]]);
  assert.equal(oneClash.valid, false);
  assert.ok(check(g, [0, 1, 2, 1, 2, 1, 2]).valid);
  assert.throws(() => check(g, [0, 1]), /7 exams, and 2 colours/);
});

test('the colourings the mission hints describe are valid', () => {
  const [R, G, B, Y] = [0, 1, 2, 3];
  assert.deepEqual(COLOURS.slice(0, 4), ['red', 'green', 'blue', 'yellow']);
  // "Give A one colour, then alternate the other two round the ring."
  assert.ok(check(graphById('seven'), [R, G, B, G, B, G, B]).valid);
  // "Go round in letter order: red, green, blue, ..."
  assert.ok(check(graphById('twelve'), Array.from({ length: 12 }, (_, i) => i % 3)).valid);
  // "A and C red, B and D green, E blue. F to J yellow. K red."
  assert.ok(check(graphById('grotzsch'), [R, G, R, G, B, Y, Y, Y, Y, Y, R]).valid);
});

test('the colouring lab: only painting solves, the search colours nothing, and a dropped colour is wiped', () => {
  const lab = new ColourLab();
  lab.search();
  assert.equal(colouredByHand(lab, 'seven', 3), false, 'a search is not the learner colouring it');
  assert.ok(lab.colours.every((c) => c === -1));
  [0, 1, 2, 1, 2, 1].forEach((c, i) => lab.paint(i, c));
  assert.equal(colouredByHand(lab, 'seven', 3), false, 'one exam is still blank');
  lab.paint(6, 1);
  assert.equal(colouredByHand(lab, 'seven', 3), false, 'G clashes with B');
  lab.paint(6, 2);
  assert.equal(colouredByHand(lab, 'seven', 3), true);
  // Cycling goes blank, red, green, blue, blank with three colours.
  lab.choose('twelve');
  assert.deepEqual([0, 1, 2, 3, 4].map(() => { lab.cycle(0); return lab.colours[0]; }), [0, 1, 2, -1, 0]);
  lab.setColours(4); lab.paint(1, 3); lab.setColours(3);
  assert.equal(lab.colours[1], -1, 'yellow is wiped when the fourth colour goes');
  assert.throws(() => lab.paint(1, 3), /not on offer/);
  assert.throws(() => lab.paint(12, 0), /no exam 12/);
  assert.throws(() => lab.setColours(5), /not on offer/);
});

// ---- round trips ----------------------------------------------------------------------------

test('every layout has whole-number, symmetric distances that obey the triangle rule', () => {
  for (const l of LAYOUTS) {
    const n = l.names.length, d = l.dist;
    assert.equal(l.at.length, n);
    for (let a = 0; a < n; a++) {
      assert.equal(d[a][a], 0);
      for (let b = 0; b < n; b++) {
        assert.ok(Number.isInteger(d[a][b]) && d[a][b] === d[b][a]);
        if (a !== b) assert.ok(d[a][b] > 0);
        for (let c = 0; c < n; c++) assert.ok(d[a][c] <= d[a][b] + d[b][c], `${l.id}: ${a} ${b} ${c}`);
      }
    }
    // On the plane layouts a distance is the straight line rounded up, never down.
    if (!l.roads) for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) {
      const straight = Math.hypot(l.at[a][0] - l.at[b][0], l.at[a][1] - l.at[b][1]);
      assert.ok(d[a][b] >= straight && d[a][b] < straight + 1);
    }
  }
});

test('three exact methods agree on every layout, and every result is a real tour of the stated length', () => {
  const best: Record<string, number> = {};
  for (const l of LAYOUTS) {
    const n = l.names.length, b = branchAndBound(l.dist), hk = heldKarp(l.dist);
    assert.ok(isTour(n, b.tour));
    assert.equal(tourLength(l.dist, b.tour), b.length);
    assert.equal(b.length, hk, l.id);
    if (n <= EVERY_LIMIT) {
      const e = everyOrdering(l.dist);
      assert.equal(e.length, hk);
      assert.equal(e.work, orderings(n));
      assert.ok(isTour(n, e.tour));
      assert.ok(b.work < e.work, 'pruning did less work than trying everything');
    } else {
      assert.throws(() => everyOrdering(l.dist), /14 towns have 6,227,020,800 orderings\. This page stops at 10 towns \(362,880 orderings\)/);
    }
    assert.ok(b.work < BOUND_LIMIT / 100);
    best[l.id] = b.length;
  }
  // The figures the lesson and the debrief quote.
  assert.deepEqual(best, { eight: 276, ten: 339, fourteen: 390, wheel: 10, petersen: 11 });
  assert.deepEqual([everyOrdering(layoutById('eight').dist).work, branchAndBound(layoutById('fourteen').dist).work], [5040, 2572]);
  assert.deepEqual([factorial(7), factorial(9), factorial(13), factorial(19)], [5040, 362880, 6227020800, 121645100408832000]);
});

test('on 300 random layouts: exact methods agree, the tree bounds hold, and no heuristic beats the best', () => {
  const r = rng(11);
  for (let t = 0; t < 300; t++) {
    const n = 4 + Math.floor(r() * 6);
    const at = Array.from({ length: n }, () => [Math.floor(r() * 100), Math.floor(r() * 100)]);
    const d = at.map(([x, y]) => at.map(([u, v]) => Math.ceil(Math.hypot(x - u, y - v))));
    const best = heldKarp(d);
    assert.equal(branchAndBound(d).length, best);
    assert.equal(everyOrdering(d).length, best);
    const tree = treeDoubling(d);
    assert.ok(isTour(n, tree.tour));
    assert.equal(tree.tree, spanningTree(d).weight);
    // tree <= best <= tree-doubling's trip <= 2 x tree, which gives the factor of two.
    assert.ok(tree.tree <= best && best <= tree.length && tree.length <= 2 * tree.tree, `case ${t}: ${tree.tree} ${best} ${tree.length}`);
    for (let s = 0; s < n; s++) {
      const nn = nearest(d, s), opt = twoOpt(d, nn.tour);
      assert.ok(isTour(n, nn.tour) && isTour(n, opt.tour));
      assert.ok(nn.length >= best && opt.length >= best && opt.length <= nn.length);
    }
  }
});

test('the spanning tree is the cheapest: checked against every spanning tree of small layouts', () => {
  const r = rng(3);
  for (let t = 0; t < 40; t++) {
    const n = 3 + Math.floor(r() * 4);
    const at = Array.from({ length: n }, () => [Math.floor(r() * 50), Math.floor(r() * 50)]);
    const d = at.map(([x, y]) => at.map(([u, v]) => Math.ceil(Math.hypot(x - u, y - v))));
    // Every choice of a parent for each town except 0; keep the ones that reach 0 from everywhere.
    let best = Infinity;
    const parent = new Array<number>(n).fill(0);
    const go = (i: number) => {
      if (i === n) {
        for (let v = 1; v < n; v++) { let at = v, hops = 0; while (at !== 0 && hops <= n) { at = parent[at]; hops++; } if (at !== 0) return; }
        let w = 0; for (let v = 1; v < n; v++) w += d[v][parent[v]];
        best = Math.min(best, w); return;
      }
      for (let p = 0; p < n; p++) { if (p === i) continue; parent[i] = p; go(i + 1); }
    };
    go(1);
    assert.equal(spanningTree(d).weight, best);
  }
});

test('the numbers the coping lesson quotes for its heuristics', () => {
  const eight = layoutById('eight').dist, fourteen = layoutById('fourteen').dist;
  const fromEach = eight.map((_, s) => nearest(eight, s).length);
  assert.deepEqual(fromEach, [276, 276, 276, 361, 276, 293, 390, 276]);
  assert.equal(fromEach.filter((x) => x === 276).length, 5);
  assert.equal(Math.round((390 / 276 - 1) * 100), 41);
  const nn = nearest(fourteen, 0), better = twoOpt(fourteen, nn.tour), tree = treeDoubling(fourteen);
  assert.deepEqual([nn.length, better.length, tree.tree, tree.length, 2 * tree.tree], [503, 404, 332, 535, 664]);
  assert.equal(Math.round((535 / 390 - 1) * 100), 37);
  // The trap callout: on these towns the method with no promise beat the method with one.
  assert.ok(better.length < tree.length && better.length > 390);
  // Nearest neighbour from town A on the 8 towns happens to be the best trip, which is what quiz 2 describes.
  assert.equal(nearest(eight, 0).length, branchAndBound(eight).length);
});

test('the disguised road maps: the reduction answers the road-trip question, checked directly', () => {
  /** Is there a round trip using only roads? By trying every ordering, with no distances involved. */
  const roadTrip = (n: number, roads: [number, number][]) => {
    const has = new Set(roads.flatMap(([a, b]) => [`${a}-${b}`, `${b}-${a}`]));
    const rest = Array.from({ length: n - 1 }, (_, i) => i + 1);
    const go = (k: number, last: number): boolean => {
      if (k === rest.length) return has.has(`${last}-0`);
      for (let i = k; i < rest.length; i++) {
        [rest[k], rest[i]] = [rest[i], rest[k]];
        const ok = has.has(`${last}-${rest[k]}`) && go(k + 1, rest[k]);
        [rest[k], rest[i]] = [rest[i], rest[k]];
        if (ok) return true;
      }
      return false;
    };
    return go(0, 0);
  };
  for (const id of ['wheel', 'petersen']) {
    const l = layoutById(id), n = l.names.length;
    assert.equal(n, 10);
    assert.ok(l.roads);
    for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) if (a !== b) assert.equal(l.dist[a][b], l.roads!.some(([x, y]) => (x === a && y === b) || (x === b && y === a)) ? 1 : 2);
    assert.equal(branchAndBound(l.dist).length === n, roadTrip(n, l.roads!), id);
  }
  assert.equal(roadTrip(10, layoutById('wheel').roads!), true);
  assert.equal(roadTrip(10, layoutById('petersen').roads!), false);
  // The second map is the Petersen graph: 15 roads, three at every town.
  const p = layoutById('petersen');
  assert.equal(p.roads!.length, 15);
  for (let v = 0; v < 10; v++) assert.equal(p.roads!.filter((e) => e.includes(v)).length, 3);
  // The same reduction on 60 random road maps of 6 towns.
  const r = rng(5);
  for (let t = 0; t < 60; t++) {
    const roads: [number, number][] = [];
    for (let a = 0; a < 6; a++) for (let b = a + 1; b < 6; b++) if (r() < 0.5) roads.push([a, b]);
    const d = Array.from({ length: 6 }, (_, a) => Array.from({ length: 6 }, (_, b) => (a === b ? 0 : roads.some(([x, y]) => (x === a && y === b) || (x === b && y === a)) ? 1 : 2)));
    assert.equal(heldKarp(d) === 6, roadTrip(6, roads));
  }
});

test('the round trip lab keeps results per layout, refuses loudly, and never improves a trip that is not there', () => {
  const lab = new TourLab();
  assert.throws(() => lab.improve(), /no trip on screen/);
  lab.every(); lab.bound();
  assert.equal(lab.exact(), 276);
  lab.choose('fourteen');
  assert.equal(lab.exact(), null, 'nothing exact has been run on this layout yet');
  assert.equal(lab.shown, null);
  assert.throws(() => lab.every(), /This page stops at 10 towns/);
  assert.ok(lab.refused.has('fourteen'));
  assert.equal(lab.get('every'), undefined, 'a refusal leaves no result behind');
  assert.throws(() => lab.setStart(14), /no town 14/);
  lab.setStart(3);
  assert.equal(lab.nearest().length, nearest(layoutById('fourteen').dist, 3).length);
  assert.throws(() => lab.choose('nowhere'), /no layout/);
});

// ---- claims the review found wrong, pinned by running them ---------------------------------------

/** Every round trip from town 0 with its length, by trying every ordering. Small inputs only. */
function everyTrip(dist: number[][]): { trip: number[]; length: number }[] {
  const n = dist.length, out: { trip: number[]; length: number }[] = [];
  const go = (trip: number[]) => {
    if (trip.length === n) { out.push({ trip, length: tourLength(dist, trip) }); return; }
    for (let t = 1; t < n; t++) if (!trip.includes(t)) go([...trip, t]);
  };
  go([0]);
  return out;
}

test('towns on one straight road: a shortest round trip need not visit them in order (review finding L2-01)', () => {
  // The lesson once said sorting reduces to the salesman's problem by placing the numbers along a road, because
  // "the shortest round trip visits them in order". Every trip that goes out and back without doubling back is
  // as short as any other, so a solver may hand back an order that is not sorted.
  const onRoad = (xs: number[]) => xs.map((a) => xs.map((b) => Math.abs(a - b)));
  const sortedRound = (xs: number[], trip: number[]) => {
    const seq = trip.map((i) => xs[i]), k = seq.indexOf(Math.min(...seq)), turn = [...seq.slice(k), ...seq.slice(0, k)];
    const up = [...seq].sort((a, b) => a - b);
    return turn.join() === up.join() || [turn[0], ...turn.slice(1).reverse()].join() === up.join();
  };
  for (const [xs, shortest, inOrder] of [[[1, 2, 3, 4], 4, 2], [[3, 1, 4, 15, 9, 2], 16, 2]] as const) {
    const all = everyTrip(onRoad([...xs])), best = Math.min(...all.map((t) => t.length));
    assert.equal(best, 2 * (Math.max(...xs) - Math.min(...xs)));
    assert.equal(best, heldKarp(onRoad([...xs])));
    const winners = all.filter((t) => t.length === best);
    assert.equal(winners.length, shortest);
    assert.equal(winners.filter((t) => sortedRound([...xs], t.trip)).length, inOrder);
  }
  // The plainest case: 1, 3, 4, 2 is as short as 1, 2, 3, 4.
  const d = onRoad([1, 2, 3, 4]);
  assert.equal(tourLength(d, [0, 2, 3, 1]), tourLength(d, [0, 1, 2, 3]));
  // And it is the rule, not an accident of two lists: with four or more towns there is always an unsorted winner.
  const r = rng(11);
  for (let trial = 0; trial < 100; trial++) {
    const xs = new Set<number>(); const want = 4 + Math.floor(r() * 4);
    while (xs.size < want) xs.add(Math.floor(r() * 100));
    const list = [...xs], all = everyTrip(onRoad(list)), best = Math.min(...all.map((t) => t.length));
    assert.ok(all.some((t) => t.length === best && !sortedRound(list, t.trip)), list.join());
  }
});

test('hardness of approximation: a missing road of n + 2 separates the cases, and n + 1 does not (review finding L2-03)', () => {
  // The Go deeper section once used n + 1 and said "exactly n, or at least 2n, so a factor-two method tells them
  // apart". A factor-two method may answer 2n on a map that has a round trip, and 2n is also the best on a map
  // that has none, so the two cases can give the same number. With n + 2 they cannot.
  const table = (n: number, roads: number[][], missing: number) => Array.from({ length: n }, (_, a) => Array.from({ length: n }, (_, b) => (a === b ? 0 : roads.some(([x, y]) => (x === a && y === b) || (x === b && y === a)) ? 1 : missing)));
  const ringAndChord = [[0, 1], [1, 2], [2, 3], [3, 0], [0, 2]], path = [[0, 1], [1, 2], [2, 3]];
  const lengths = (roads: number[][], missing: number) => [...new Set(everyTrip(table(4, roads, missing)).map((t) => t.length))].sort((a, b) => a - b);
  // n + 1 = 5: the map with a round trip has a trip of cost 8 = 2n, within a factor of two of its best, 4.
  assert.deepEqual(lengths(ringAndChord, 5), [4, 8]);
  // The map with none has 8 as its best. Same number, opposite answers.
  assert.deepEqual(lengths(path, 5), [8, 12, 16]);
  // n + 2 = 6: nothing a factor-two method may return on the first map (at most 8) is possible on the second.
  assert.deepEqual(lengths(ringAndChord, 6), [4, 9]);
  assert.deepEqual(lengths(path, 6), [9, 14, 19]);
  // In general, on random maps of 4 to 8 towns: best is n with a round trip on roads, and at least 2n + 1 without.
  const r = rng(12);
  let yes = 0, no = 0;
  for (let trial = 0; trial < 120; trial++) {
    const n = 4 + Math.floor(r() * 5), roads: number[][] = [];
    for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) if (r() < 0.45) roads.push([a, b]);
    const hasRoadTrip = heldKarp(table(n, roads, 2)) === n, best = heldKarp(table(n, roads, n + 2));
    if (hasRoadTrip) { yes++; assert.equal(best, n); } else { no++; assert.ok(best >= 2 * n + 1, `${best} on ${n} towns`); }
  }
  assert.ok(yes >= 20 && no >= 20, `both kinds of map were tried: ${yes} with a round trip, ${no} without`);
});

test('2-opt in the lab only ever takes a swap that shortens the trip, so on whole-number distances it stops', () => {
  // The lesson says this about the lab and claims nothing about other inputs (review finding L2-05).
  const r = rng(13);
  for (const l of LAYOUTS) {
    for (const row of l.dist) for (const x of row) assert.ok(Number.isInteger(x));
    for (let trial = 0; trial < 20; trial++) {
      const start = Array.from({ length: l.dist.length }, (_, i) => i);
      for (let i = start.length - 1; i > 1; i--) { const j = 1 + Math.floor(r() * i); [start[i], start[j]] = [start[j], start[i]]; }
      const before = tourLength(l.dist, start), after = twoOpt(l.dist, start);
      assert.ok(isTour(l.dist.length, after.tour) && after.length <= before);
    }
  }
});

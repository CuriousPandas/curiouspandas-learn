// What the six linear algebra and calculus lessons state, run for real. Every code
// sample goes through real Python and through the page's own interpreter and must
// print the same. Every number the prose quotes is computed again here, from the
// library or from the sample's own output, because a number typed into a lesson
// from memory is how earlier lessons ended up wrong.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PyProgram } from '../src/lib/py/vm.ts';
import { TRACKS } from '../src/data/tracks.ts';
import { BOLT, boltSpeeds, curve, slices } from '../src/lib/math/calculus.ts';
import { rowReduce, fStr, matMul, matVec, det2 } from '../src/lib/math/linalg.ts';
import { pageRank } from '../src/lib/math/svd.ts';
import { python, runPython } from './helpers/python.ts';

python();

const LESSONS = ['vectors', 'matrices', 'what-a-matrix-does-best', 'rates-of-change', 'adding-up-slices', 'many-knobs'];
const read = (slug: string) => readFileSync(`src/content/lessons/math/${slug}.mdx`, 'utf8');
const samples = (slug: string) => [...read(slug).matchAll(/code=\{`([\s\S]*?)`\}/g)].map((m) => m[1]);
function lab(code: string) {
  const p = new PyProgram(code);
  p.run();
  assert.equal(p.status, 'done', `${p.error?.type}: ${p.error?.message}\n${code}`);
  return p.stdout;
}
function py(code: string) {
  const r = runPython(code);
  assert.equal(r.status, 0, `${r.stderr}\n${code}`);
  return r.stdout.replace(/\r\n/g, '\n');
}
/** Runs in both, insists they agree, returns the output. */
function both(code: string) {
  const a = lab(code), b = py(code);
  assert.equal(a, b, `the page and real Python print different things for:\n${code}`);
  return a;
}

test('all six lessons are marked ready, with the titles the plan fixed', () => {
  const math = TRACKS.find((t) => t.id === 'math')!;
  for (const slug of LESSONS) {
    const l = math.lessons.find((x) => x.slug === slug)!;
    assert.equal(l.status, 'ready', slug);
    const title = /^title: (.*)$/m.exec(read(slug))![1].replace(/^"|"$/g, '');
    assert.equal(title, l.title, `${slug}: the lesson's title must be the one in tracks.ts`);
  }
});

test('builds_on matches the plan', () => {
  const b = (slug: string) => /^builds_on: (\[.*\])$/m.exec(read(slug))![1];
  assert.equal(b('vectors'), '[]');
  assert.equal(b('matrices'), '[math/vectors]');
  assert.equal(b('what-a-matrix-does-best'), '[math/matrices]');
  assert.equal(b('rates-of-change'), '[]');
  assert.equal(b('adding-up-slices'), '[math/rates-of-change]');
  assert.equal(b('many-knobs'), '[math/rates-of-change, ml/what-is-learning]');
});

for (const slug of LESSONS) {
  const src = read(slug);

  test(`${slug}: every code-lab sample prints the same in the page and in real Python`, () => {
    const all = samples(slug);
    assert.ok(all.length >= 2, 'each lesson has code the learner runs');
    for (const code of all) assert.ok(both(code).length > 0);
  });

  test(`${slug}: follows the site's writing rules`, () => {
    assert.ok(!src.includes('—'), 'no em dashes');
    assert.doesNotMatch(src, /\bsimply\b/i);
    assert.doesNotMatch(src, /by hand/i, 'lessons never imply how they were made');
    assert.match(src, /<GoDeeper/);
    assert.match(src, /## What to remember/);
    assert.ok((src.match(/<Quiz\b/g) ?? []).length >= 3);
    assert.match(src, /<Callout kind="real"/, 'says where the lab differs from the real thing');
    assert.match(src, /<Callout kind="trap"/);
    assert.match(src, /<(VectorLab|MatrixLab|RatingsLab|SlopeLab|SliceLab|KnobLab) \/>/, 'has its lab');
    // Limits notation stays out of the main path.
    const main = src.replace(/<GoDeeper[\s\S]*?<\/GoDeeper>/g, '');
    assert.doesNotMatch(main, /\blim\b|→ 0|∫|∂|∇|Σ/, 'calculus notation belongs in Go deeper');
  });

  test(`${slug}: no quiz depends on the Go deeper section`, () => {
    const quizzes = [...src.matchAll(/<Quiz[\s\S]*?\/>/g)].map((m) => m[0]).join('\n');
    assert.doesNotMatch(quizzes, /Taylor|Lagrange|convex|Riemann|Simpson|orthonormal|Eckart|homogeneous|Cauchy|low-rank|saddle|antiderivative/i);
  });

  test(`${slug}: links to other lessons point at lessons that are written`, () => {
    const ready = new Set(TRACKS.flatMap((t) => t.lessons.filter((l) => l.status === 'ready').map((l) => `/learn/${t.id}/${l.slug}/`)));
    for (const m of src.matchAll(/\]\((\/learn\/[^)]+)\)/g)) assert.ok(ready.has(m[1]), `${slug} links to ${m[1]}, which is not a ready lesson`);
  });
}

// ---- vectors ---------------------------------------------------------------------

test('vectors: the toy word arithmetic prints what the lesson says', () => {
  const out = both(samples('vectors')[0]);
  assert.equal(out, 'king - man + woman = [0.9, 0.0, 0.9]\nqueen 0.995\napple 0.5\n');
  // "Make apple ten times longer and its cosine doesn't move."
  const longer = both(samples('vectors')[0].replace('"apple": [0.0, 0.2, 0.2]', '"apple": [0.0, 2.0, 2.0]'));
  assert.match(longer, /apple 0\.5\n/);
  // "Remove the round calls and see what the subtraction really leaves in the middle."
  const raw = both(samples('vectors')[0].replace('[round(x, 2) for x in target]', 'target'));
  assert.doesNotMatch(raw.split('\n')[0], /, 0\.0,/, 'the middle entry is not exactly 0 before rounding');
});

test('vectors: the Bezier sample passes through (2, 2) at the halfway mark and ends where it should', () => {
  const out = both(samples('vectors')[1]);
  assert.deepEqual(out.trim().split('\n'), ['0 [0, 0]', '0.25 [1.0, 1.5]', '0.5 [2.0, 2.0]', '0.75 [3.0, 1.5]', '1 [4, 0]']);
});

test('vectors: the worked numbers in the prose', () => {
  const src = read('vectors');
  assert.ok(src.includes('(3, 1) + (1, 2) = (4, 3)') && src.includes('2 × (3, 1) = (6, 2)') && src.includes('(3, 1) - (1, 2) = (2, -1)'));
  assert.equal(3 * 1 + 1 * 2, 5); assert.equal(-3 + 3, 0); assert.equal(Math.hypot(3, 4), 5);
  assert.ok(src.includes('3 × 1 + 1 × 2 = 5'));
});

// ---- matrices --------------------------------------------------------------------

test('matrices: the worked example, the columns rule and the two orders', () => {
  const m = [[2, 1], [0, 3]];
  assert.deepEqual(matVec(m, [4, 5]), [13, 15]);
  assert.deepEqual(matVec(m, [1, 0]), [2, 0]);
  assert.deepEqual(matVec(m, [0, 1]), [1, 3]);
  const out = both(samples('matrices')[0]);
  assert.equal(out, 'turn, then mirror: [[0, -1], [-1, 0]]\nmirror, then turn: [[0, 1], [1, 0]]\n[[19, 22], [43, 50]]\n');
  // "Each is the other turned half way round."
  assert.deepEqual(matMul([[-1, 0], [0, -1]], [[0, -1], [-1, 0]]), [[0, 1], [1, 0]]);
  // The table of determinants in the prose.
  assert.deepEqual([[[2, 0], [0, 2]], [[0, -1], [1, 0]], [[1, 1], [0, 1]], [[1, 0], [0, -1]], [[1, 2], [2, 4]]].map(det2), [4, 1, 1, -1, 0]);
  // Quiz 1.
  assert.deepEqual(matVec([[0, 3], [2, 0]], [1, 1]), [3, 2]);
});

test('matrices: the row reduction printed in the lesson is the library\'s, step for step', () => {
  const src = read('matrices');
  const { steps } = rowReduce([[2, 1, 5], [1, 3, 10]]);
  assert.deepEqual(steps.map((s) => s.rows.map((r) => r.map(fStr).join(' '))), [
    ['2 1 5', '1 3 10'], ['1 1/2 5/2', '1 3 10'], ['1 1/2 5/2', '0 5/2 15/2'], ['1 1/2 5/2', '0 1 3'], ['1 0 1', '0 1 3'],
  ]);
  for (const row of ['[ 1  1/2 | 5/2 ]', '[ 0  5/2 | 15/2 ]', '[ 0  1   | 3   ]', '[ 1  0 | 1 ]', '[ 0  1 | 3 ]']) assert.ok(src.includes(row), row);
  assert.equal(2 * 1 + 3, 5); assert.equal(1 + 3 * 3, 10);
});

test('matrices: the elimination program, its None, and the tiny pivot that ruins it', () => {
  const code = samples('matrices')[1];
  const out = both(code);
  assert.equal(out, '[[1.0, 0.5, 2.5], [0.0, 2.5, 7.5]]\n[[1.0, 0.0, 1.0], [0.0, 1.0, 3.0]]\n[1.0, 3.0]\n[[1.0, 2.0, 3.0], [0.0, 0.0, 0.0]]\nNone\n');
  // "Change the 6 to a 7 and no answer fits at all": the program still says None, as the lesson's sentence implies.
  assert.match(both(code.replace('[2, 4, 6]', '[2, 4, 7]')), /None\n$/);
  const tiny = both(code.replace(/print\(solve\(\[\[1, 2, 3\], \[2, 4, 6\]\]\)\)/, 'print(solve([[1e-20, 1, 1], [1, 1, 2]]))'));
  assert.match(tiny, /\[0\.0, 1\.0\]\n$/);
  const swapped = both(code.replace(/print\(solve\(\[\[1, 2, 3\], \[2, 4, 6\]\]\)\)/, 'print(solve([[1, 1, 2], [1e-20, 1, 1]]))'));
  assert.match(swapped, /\[1\.0, 1\.0\]\n$/);
});

// ---- eigenvectors and SVD ---------------------------------------------------------

test('what-a-matrix-does-best: power iteration climbs to 3 and settles on (0.707, 0.707)', () => {
  const code = samples('what-a-matrix-does-best')[0];
  const lines = both(code).trim().split('\n');
  assert.equal(lines.length, 8);
  assert.equal(lines[0], '1 2.2361 [0.894, 0.447]');
  assert.equal(lines[7], '8 3.0 [0.707, 0.707]');
  // Starting on the other eigenvector: after the first round the stretch reads 1.0 every time.
  const other = both(code.replace('v = [1, 0]', 'v = [1, -1]')).trim().split('\n');
  assert.equal(other[0], '1 1.4142 [0.707, -0.707]');
  for (const l of other.slice(1)) assert.match(l, /^\d 1\.0 \[0\.707, -0\.707\]$/);
  // Starting a hair off it, with 20 rounds, the strong direction wins.
  const near = both(code.replace('v = [1, 0]', 'v = [1, -0.999]').replace('range(8)', 'range(20)')).trim().split('\n');
  assert.equal(near[19], '20 3.0 [0.707, 0.707]');
  assert.notEqual(near[7].split(' ')[1], '3.0', 'eight rounds are not enough from there');
});

test('what-a-matrix-does-best: the four-page web ranks as the lesson says, and agrees with the library', () => {
  const out = both(samples('what-a-matrix-does-best')[1]);
  assert.equal(out, 'home 0.373\nnews 0.196\nshop 0.394\nblog 0.038\ntotal 1.0\n');
  const lib = pageRank([[1, 2], [2], [0], [2]], 0.85, 50).at(-1)!;
  assert.deepEqual(lib.map((x) => x.toFixed(3)), ['0.373', '0.196', '0.394', '0.038']);
  // Go deeper: the formula as the paper prints it, (1 - d) + d * (...), gives scores that add up to the number of pages.
  let r = [1, 1, 1, 1];
  const links = [[1, 2], [2], [0], [2]];
  for (let s = 0; s < 200; s++) { const n = [0.15, 0.15, 0.15, 0.15]; links.forEach((out, i) => out.forEach((j) => { n[j] += (0.85 * r[i]) / out.length; })); r = n; }
  assert.ok(Math.abs(r.reduce((a, b) => a + b, 0) - 4) < 1e-9);
  // ...and the same ranking.
  r.forEach((x, i) => assert.ok(Math.abs(x / 4 - lib[i]) < 1e-6));
});

test('what-a-matrix-does-best: the one-pattern table and the Go deeper numbers', () => {
  const people = [2, 1, 3], films = [1, 2];
  assert.deepEqual(people.map((p) => films.map((f) => p * f)), [[2, 4], [1, 2], [3, 6]]);
  // lambda^2 - 4 lambda + 3 = 0 has roots 3 and 1.
  assert.equal(3 * 3 - 4 * 3 + 3, 0); assert.equal(1 - 4 + 3, 0);
  assert.ok(Math.abs(Math.sqrt(45) * Math.sqrt(5) - 15) < 1e-12);
});

// ---- derivatives -----------------------------------------------------------------

test('rates-of-change: the table of gaps, and the algebra that explains it', () => {
  const src = read('rates-of-change');
  for (const [h, x2, height, s] of [[1, 4, 16, 7], [0.1, 3.1, 9.61, 6.1], [0.01, 3.01, 9.0601, 6.01], [0.001, 3.001, 9.006001, 6.001]]) {
    assert.ok(Math.abs((3 + h) - x2) < 1e-12 && Math.abs(x2 * x2 - height) < 1e-9 && Math.abs((x2 * x2 - 9) / h - s) < 1e-6);
    assert.ok(src.includes(`| ${h} | \`x = ${x2}\`, height ${height} | ${s} |`), `row for h = ${h}`);
  }
});

test('rates-of-change: every row of the Bolt table is the report\'s times and the speeds they give', () => {
  const src = read('rates-of-change');
  BOLT.marks.slice(1).forEach((m, i) => {
    const took = BOLT.times[i + 1] - BOLT.times[i];
    const row = `| ${BOLT.marks[i]} to ${m} m | ${BOLT.times[i + 1]} s | ${took.toFixed(2)} s | ${boltSpeeds()[i].toFixed(2)} m/s |`;
    assert.ok(src.includes(row), row);
  });
  assert.ok(src.includes('10.44 metres a second, about 37.6 km/h') && src.includes('12.42 metres a second, about 44.7 km/h') && src.includes('0.146 seconds'));
  assert.equal(BOLT.reaction, 0.146);
});

test('rates-of-change: the rule check and the gap that is too small', () => {
  const first = both(samples('rates-of-change')[0]);
  assert.equal(first, '-2 8.994 9\n-1 -0.003 0\n0 -3.0 -3\n1 0.003 0\n2 9.006 9\n');
  const second = both(samples('rates-of-change')[1]).trim().split('\n');
  assert.equal(second[0], '1 7.0');
  assert.match(second[1], /^0\.001 6\.000999/);
  assert.match(second.at(-1)!, /^1e-15 5\.329/);
  // The invented car: distance 2t², velocity 4t, acceleration 4.
  const c = (t: number) => 2 * t * t;
  for (const t of [0, 1, 2]) assert.ok(Math.abs((c(t + 1e-6) - c(t - 1e-6)) / 2e-6 - 4 * t) < 1e-6);
  // Quiz 2.
  assert.equal(3 * 2 ** 2, 12);
});

// ---- integrals -------------------------------------------------------------------

test('adding-up-slices: the error table, and the slice counts the trap quotes', () => {
  const src = read('adding-up-slices'), f = curve('square').f;
  const sig = (x: number) => String(Number(x.toPrecision(3)));
  for (const n of [4, 8, 16, 32]) {
    const left = Math.abs(slices(f, 0, 3, n, 'left') - 9), mid = Math.abs(slices(f, 0, 3, n, 'midpoint') - 9);
    assert.ok(src.includes(`| ${n} | ${sig(left)} | ${sig(mid)} |`), `row for ${n}: ${sig(left)} ${sig(mid)}`);
  }
  assert.ok(src.includes('the estimate is 5.90625'));
  // Left edge within 0.000001 needs about 13.5 million slices; midpoint needs 1,500.
  const leftErr = (n: number) => 13.5 / n - 4.5 / (n * n), midErr = (n: number) => 2.25 / (n * n);
  assert.ok(leftErr(13_500_000) < 1e-6 && leftErr(13_000_000) > 1e-6);
  assert.ok(midErr(1500) <= 1e-6 + 1e-18 && midErr(1400) > 1e-6);
});

test('adding-up-slices: the three programs print what the lesson says', () => {
  const [points, running, tea] = samples('adding-up-slices');
  assert.equal(both(points), '0 to 30 : 195.0\n30 to 60 : 225.0\n60 to 120 : 360.0\ntotal 780.0\n');
  assert.equal(both(running), 'area up to 1.0 is 0.3333 and x cubed over 3 is 0.3333\narea up to 2.0 is 2.6667 and x cubed over 3 is 2.6667\narea up to 3.0 is 9.0 and x cubed over 3 is 9.0\n');
  assert.equal(both(tea), '1 40.0\n2 20.0\n3 10.0\n4 5.0\n5 2.5\n');
  // "Change dt to 0.1 and range(5) to range(50), and it ends at about 6.16."
  const fine = both(tea.replace('dt = 1 ', 'dt = 0.1 ').replace('range(5)', 'range(50)')).trim().split('\n');
  assert.equal(fine.length, 50);
  const end = Number(fine.at(-1)!.split(' ')[1]);
  assert.equal(end.toFixed(2), '6.16');
  // Go deeper: the true value, and the error falling tenfold with the step.
  const truth = 80 * Math.exp(-2.5);
  assert.equal(truth.toFixed(2), '6.57');
  assert.equal((truth - end).toFixed(2), '0.41');
  assert.equal((truth - 80 * 0.995 ** 500).toFixed(3), '0.041');
});

// ---- gradients -------------------------------------------------------------------

test('many-knobs: partial derivatives of a² + 3ab at (1, 2) are 8 and 3', () => {
  const f = (a: number, b: number) => a * a + 3 * a * b;
  assert.ok(Math.abs((f(1 + 1e-6, 2) - f(1 - 1e-6, 2)) / 2e-6 - 8) < 1e-6);
  assert.ok(Math.abs((f(1, 2 + 1e-6) - f(1, 2 - 1e-6)) / 2e-6 - 3) < 1e-6);
  // "Nudging a up by 0.01 raises f by about 0.08, and nudging b by the same raises it by about 0.03."
  assert.equal((f(1.01, 2) - f(1, 2)).toFixed(2), '0.08');
  assert.equal((f(1, 2.01) - f(1, 2)).toFixed(2), '0.03');
});

test('many-knobs: nudging and the chain rule agree, and six steps quarter the loss each time', () => {
  const code = samples('many-knobs')[0];
  const out = both(code).trim().split('\n');
  assert.equal(out[0], 'nudging: [-20.0, -10.0]');
  assert.equal(out[1], 'chain rule: [-20, -10]');
  assert.deepEqual(out.slice(2), ['1 2.0 0.5 6.25', '2 2.5 0.75 1.5625', '3 2.75 0.875 0.3906', '4 2.875 0.9375 0.0977', '5 2.9375 0.9688 0.0244', '6 2.9688 0.9844 0.0061']);
  // The trap: delete the "* x" and training still makes progress, only slower.
  const wrong = both(code.replace('back_w = back_e * x ', 'back_w = back_e ')).trim().split('\n');
  const losses = wrong.slice(2).map((l) => Number(l.split(' ')[3]));
  for (let i = 1; i < losses.length; i++) assert.ok(losses[i] < losses[i - 1]);
  assert.ok(losses[5] > 0.0061 * 10, 'and it is clearly worse than the correct pass');
  assert.equal(wrong[1], 'chain rule: [-10, -10]');
});

test('many-knobs: two starts, two valleys', () => {
  assert.equal(both(samples('many-knobs')[1]), 'from -2 to -1.301 where f is -3.51\nfrom 2 to 1.131 where f is -1.07\n');
});

test('many-knobs: the learning-rate table', () => {
  const src = read('many-knobs');
  for (const [rate, factor] of [[0.05, 0.5], [0.1, 0], [0.2, -1], [0.25, -1.5]]) {
    assert.ok(Math.abs(1 - 10 * rate - factor) < 1e-12);
    assert.ok(src.includes(`| ${rate} | ${factor} |`), `row for ${rate}`);
  }
  assert.equal(2 * (2 * 2 + 1), 10);
});

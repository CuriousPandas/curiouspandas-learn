// What the five limits-and-information lessons state, computed. Every code-lab sample is run
// by the site's Python and by real Python and must print the same; every number in the prose
// and tables is recomputed here from src/lib/limits or from first principles, because a number
// that drifts from its source is a false statement to a learner. The statements this subject is
// most often got wrong on (P versus NP is open, NP is not "not polynomial", NP-hard is not
// "unsolvable", the halting lab decides nothing) are pinned by name. Fails rather than skips
// without Python.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PyProgram } from '../src/lib/py/vm.ts';
import { TRACKS } from '../src/data/tracks.ts';
import { collatzSteps, duel, checkerById } from '../src/lib/limits/halting.ts';
import { backtrack, graphById, search } from '../src/lib/limits/np.ts';
import { branchAndBound, factorial, heldKarp, layoutById, nearest, treeDoubling, twoOpt } from '../src/lib/limits/approx.ts';
import { entropy, surprise } from '../src/lib/limits/entropy.ts';
import { CodeBench, filesSaving, shorterFiles, squeezeAll } from '../src/lib/limits/huffman.ts';
import { python, runPython } from './helpers/python.ts';

python();

const LESSONS = ['halting', 'p-vs-np', 'coping-with-hard-problems', 'information', 'compression'];
const read = (slug: string) => readFileSync(`src/content/lessons/limits/${slug}.mdx`, 'utf8').replace(/\r\n/g, '\n');
const labsOf = (slug: string) => [...read(slug).matchAll(/code=\{`([\s\S]*?)`\}/g)].map((m) => m[1]);
const outOf = (code: string) => { const p = new PyProgram(code); p.run(); assert.equal(p.status, 'done', `${p.error?.type}: ${p.error?.message}\n${code}`); return p.stdout; };
/** The text of a lesson with markdown emphasis removed, for "the prose says X" checks. */
const prose = (slug: string) => read(slug).replace(/\*\*/g, '');
const says = (slug: string, text: string) => assert.ok(prose(slug).includes(text), `${slug} no longer says: ${text}`);
/** Checked on the lesson without its quizzes, whose wrong options state the misreadings on purpose. A plain
 *  assert.ok, so a failure names the pattern instead of printing the whole lesson. */
const never = (slug: string, re: RegExp) => { const m = re.exec(prose(slug).replace(/<Quiz[\s\S]*?\/>/g, '')); assert.ok(!m, `${slug} must not say ${re}, and says: ${m?.[0]}`); };

for (const slug of LESSONS) {
  const src = read(slug);

  test(`${slug}: every code-lab sample prints the same in the lab and in real Python`, () => {
    const labs = labsOf(slug);
    assert.ok(labs.length >= 2, 'each lesson has the learner compute something, twice');
    for (const code of labs) {
      const r = runPython(code);
      assert.equal(r.status, 0, `${r.stderr}\n${code}`);
      assert.equal(outOf(code), r.stdout, `differs for:\n${code}`);
      assert.doesNotMatch(code, /\bimport\b/, 'the lab has no import');
    }
  });

  test(`${slug}: follows the site's writing rules and has the parts a lesson needs`, () => {
    assert.ok(!src.includes('—'), 'no em dashes');
    assert.doesNotMatch(src, /\bsimply\b/i);
    // Quoted sources keep their own words; the lesson's own sentences don't use "just".
    assert.doesNotMatch(src.replace(/"[^"\n]*"/g, ''), /\bjust\b/i, 'no "just"');
    assert.doesNotMatch(src, /by hand/i, 'lessons never imply how they were made');
    assert.match(src, /^builds_on: \[.*\]$/m);
    assert.match(src, /<GoDeeper/);
    assert.match(src, /## What to remember/);
    assert.equal((src.match(/<Quiz\b/g) ?? []).length, 3);
    assert.match(src, /<Callout kind="real"/, 'says where the lab differs from the real thing');
    assert.match(src, /<Callout kind="trap"/);
    assert.match(src, /^tiers: \[browser\]$/m);
    // Every source is an https URL, and none is cited twice.
    const urls = [...src.matchAll(/^    url: (\S+)$/gm)].map((m) => m[1]);
    assert.ok(urls.length >= 4 && urls.every((u) => u.startsWith('https://')));
    assert.equal(new Set(urls).size, urls.length);
    // Exactly one purpose-built lab, placed in the lesson.
    assert.equal((src.match(/<(HaltingLab|ColourLab|TourLab|SurpriseLab|HuffmanLab) \/>/g) ?? []).length, 1);
  });

  test(`${slug}: the title is the one in tracks.ts, the lesson is ready, and each quiz's answer index is in range`, () => {
    const plan = TRACKS.find((t) => t.id === 'limits')!.lessons.find((l) => l.slug === slug)!;
    assert.equal(plan.status, 'ready');
    assert.equal(/^title: (.*)$/m.exec(src)![1], plan.title);
    for (const q of src.matchAll(/<Quiz[\s\S]*?\/>/g)) {
      const options = /options=\{\[([\s\S]*?)\]\}/.exec(q[0])![1];
      const count = (options.match(/"(?:[^"\\]|\\.)*"/g) ?? []).length;
      const answer = Number(/answer=\{(\d+)\}/.exec(q[0])![1]);
      assert.equal(count, 3);
      assert.ok(answer >= 0 && answer < count);
      assert.match(q[0], /id="limits-(halting|pnp|coping|info|compression)-[123]"/);
    }
  });
}

test('builds_on matches the plan, and every internal link goes to a ready lesson or to this trail', () => {
  const b = (slug: string) => /^builds_on: (\[.*\])$/m.exec(read(slug))![1];
  assert.equal(b('halting'), '[limits/turing-machines]');
  assert.equal(b('p-vs-np'), '[algorithms/growth-classes, limits/turing-machines]');
  assert.equal(b('coping-with-hard-problems'), '[limits/p-vs-np]');
  assert.equal(b('information'), '[math/chance]');
  assert.equal(b('compression'), '[limits/information, algorithms/greedy]');
  const status = new Map<string, string>(TRACKS.flatMap((t) => t.lessons.map((l) => [`${t.id}/${l.slug}`, l.status] as [string, string])));
  const outside = new Set<string>();
  for (const slug of LESSONS) for (const m of read(slug).matchAll(/\]\(\/learn\/([a-z-]+\/[a-z-]+)\/\)/g)) {
    assert.ok(status.has(m[1]), `${slug} links to ${m[1]}, which is not in tracks.ts`);
    if (m[1].startsWith('limits/')) { if (status.get(m[1]) !== 'ready') outside.add(m[1]); }
    else assert.equal(status.get(m[1]), 'ready', `${slug} links to ${m[1]}, which is not written`);
  }
  // Lessons of this trail that writer limits-a is producing. While they are unwritten these
  // links are dead, and check-site says so page by page. Nothing outside this list may be
  // linked before it exists; the list passes unchanged once they are ready.
  const awaited = ['limits/finite-automata', 'limits/turing-machines'];
  assert.deepEqual([...outside].filter((id) => !awaited.includes(id)), []);
});

// ---- halting ------------------------------------------------------------------------------

test('halting: the opening search, the 42 solution and the Collatz figures', () => {
  const [a, b] = labsOf('halting').map(outOf);
  assert.equal(a, '(1, 1, 3)\n(-1, -1, 2)\n42\n');
  // The three numbers, with exact integers.
  const [x, y, z] = [-80538738812075974n, 80435758145817515n, 12602123297335631n];
  assert.equal(x ** 3n + y ** 3n + z ** 3n, 42n);
  says('halting', 'the numbers have 17 digits');
  assert.deepEqual([x, y, z].map((v) => String(v < 0n ? -v : v).length), [17, 17, 17]);
  says('halting', 'For 65 years'); assert.equal(2019 - 1954, 65);
  // No sum of three cubes leaves remainder 4 or 5 on division by 9, because a cube leaves 0, 1 or 8.
  says('halting', 'a cube leaves a remainder of 0, 1 or 8 when divided by 9');
  const cubes = new Set(Array.from({ length: 9 }, (_, i) => (i ** 3) % 9));
  assert.deepEqual([...cubes].sort(), [0, 1, 8]);
  const sums = new Set([...cubes].flatMap((p) => [...cubes].flatMap((q) => [...cubes].map((r) => (p + q + r) % 9))));
  assert.ok(!sums.has(4) && !sums.has(5));
  // find(4) really does run out of budget in the lab, as the lesson tells the learner it will.
  const edited = labsOf('halting')[0].replace('print(find(6))', 'print(find(4))');
  const p = new PyProgram(edited); p.run();
  assert.equal(p.status, 'budget');
  assert.match(readFileSync('src/components/CodeLab.astro', 'utf8'), /Either this is slow, or it would never finish, and from out here those two look the same\./);
  says('halting', 'Either this is slow, or it would never finish, and from out here those two look the same.');
  says('halting', 'Starting from 6 it goes 3, 10, 5, 16, 8, 4, 2, 1 and stops after 8 steps'); assert.equal(collatzSteps(6), 8);
  // The second sample: the checker says False and the program stops.
  assert.equal(b, 'checker says it halts: False\nwhat it did: stopped\n');
  // And with True, as the lesson tells the learner to try, the lab runs out of steps inside the loop.
  const flipped = new PyProgram(labsOf('halting')[1].replace('return False', 'return True')); flipped.run();
  assert.equal(flipped.status, 'budget');
  assert.equal(flipped.stdout, 'checker says it halts: True\n');
});

test('halting: the lab figures quoted, the finite-memory arithmetic, and what the lesson must not claim', () => {
  says('halting', 'was still going at 1,000 steps and halted at 1,048,576'); assert.equal(2 ** 20, 1048576);
  says('halting', 'The lab has six checkers');
  says('halting', 'A single kilobyte is 8,192 bits, and `2⁸¹⁹²` is a number with 2,467 digits');
  assert.equal(1024 * 8, 8192); assert.equal(String(2n ** 8192n).length, 2467);
  // The diagonal table in the lesson is an illustration, and says so; its last row is the diagonal, flipped.
  says('halting', 'This corner of it is made up, to show the pattern');
  const rows = [...read('halting').matchAll(/^\| (A|B|C|D|contrary) \|(.*)\|$/gm)].map((m) => m[2].split('|').map((c) => c.replace(/\*/g, '').trim()));
  assert.equal(rows.length, 5);
  for (let i = 0; i < 4; i++) assert.notEqual(rows[4][i], rows[i][i]);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) assert.ok(['halts', 'loops'].includes(rows[i][j]));
  // The contrary built against a patient checker halts soon after the checker gives up: what "more patience" buys.
  assert.deepEqual([duel(checkerById('run100-loops')).steps, duel(checkerById('run1000-loops')).steps], [104, 1004]);
  // The lab is never said to prove the theorem, and the thesis is never called a theorem.
  says('halting', 'It does not show that every possible checker loses: only the proof does that');
  says('halting', 'is the Church-Turing thesis, which is a claim about the world that has survived every test so far and is not a theorem');
  says('halting', 'Turing did not use the terms \'halt\' or \'halting\' in any of his published works, including his 1936 paper.');
  // The usual telling appears once, in quotation marks, as the telling the lesson corrects.
  says('halting', '"Turing proved the halting problem undecidable in 1936" is how the story is usually told, and the careful version is');
  never('halting', /(?<!")Turing (proved|showed) (that )?the halting problem/i);
  // "Thesis" is kept for the claim about every method whatever. That a Turing machine can do what a program does is
  // a theorem, proved by simulation, and the lesson once cited the thesis for it (L2-13).
  says('halting', 'anything a program can compute a Turing machine can too, and the other way round, since each can be made to imitate the other step by step');
  never('halting', /by the Church-Turing thesis from that lesson/);
  // Rice's theorem is claimed only for questions about input and output. "Reaches line 40" is not one, and is
  // undecidable by the wrapper argument, which is what the lesson now cites for it (L2-12).
  says('halting', "For questions about a program's input and output, the general result is Rice's theorem");
  // Read with the quizzes left in: the sentence was in a quiz explanation, which never() does not look at.
  assert.ok(!read('halting').includes("so by Rice's theorem it is undecidable"));
  says('halting', "(If a crash counts as an output, Rice's theorem says the same.)");
  // Two conditions that were missing: recursion loops as well as loops do, and only a sound checker never misses (L2-14).
  says('halting', 'If a language has no unbounded loops and no recursion, every program in it halts');
  says('halting', 'A sound type checker works this way');
});

// ---- P versus NP ----------------------------------------------------------------------------

test('p-vs-np: the dormitory count, the growth table and the colouring program', () => {
  const [a, b] = labsOf('p-vs-np').map(outOf);
  const choose = (n: bigint, k: bigint) => { let t = 1n; for (let i = 1n; i <= k; i++) t = t * (n - k + i) / i; return t; };
  const ways = choose(400n, 100n);
  assert.equal(a, `${ways}\n97 digits\n4950 pairs to look up when checking one list\n`);
  assert.equal(String(ways).length, 97); assert.equal(choose(100n, 2n), 4950n);
  says('p-vs-np', 'looking up 4,950 pairs. The number of lists you might have to try has 97 digits');
  // More than 10^80, the usual round figure for atoms in the observable universe, which is Clay's comparison and not ours.
  assert.ok(ways > 10n ** 80n);
  const src = read('p-vs-np');
  const year = 365.25 * 86400;
  for (const [n, pairs, shown, time] of [[10, 45, '59,049', 'instant'], [20, 190, '3,486,784,401', '3.5 seconds'], [40, 780, 'about 1.2 × 10¹⁹', '385 years'], [80, '3,160', 'about 1.5 × 10³⁸', '4.7 × 10²¹ years']] as const) {
    assert.ok(src.includes(`| ${n} | ${pairs} | ${shown} | ${time} |`), `table row for ${n}`);
    assert.equal(n * (n - 1) / 2, Number(String(pairs).replace(',', '')));
  }
  assert.equal((3 ** 10).toLocaleString('en-GB'), '59,049'); assert.equal((3 ** 20).toLocaleString('en-GB'), '3,486,784,401');
  assert.equal((3 ** 20 / 1e9).toFixed(1), '3.5');
  assert.equal((3 ** 40).toExponential(1), '1.2e+19'); assert.equal((3 ** 40 / 1e9 / year).toFixed(0), '385');
  assert.equal((3 ** 80).toExponential(1), '1.5e+38'); assert.equal((3 ** 80 / 1e9 / year).toExponential(1), '4.7e+21');
  // The program is the lab's 7-exam graph, and prints the lab's numbers.
  const seven = graphById('seven'), s3 = search(seven, 3), s2 = search(seven, 2);
  assert.equal(b, `(${s3.triedBeforeFound}, ${s3.valid}, ${s3.total})\n(None, ${s2.valid}, ${s2.total})\n`);
  assert.equal(b, '(276, 6, 2187)\n(None, 0, 128)\n');
  const lines = [...labsOf('p-vs-np')[1].matchAll(/\("([A-G])", "([A-G])"\)/g)].map((m) => [m[1], m[2]].sort().join(''));
  assert.deepEqual([...lines].sort(), seven.edges.map(([x, y]) => [seven.names[x], seven.names[y]].sort().join('')).sort());
  says('p-vs-np', 'the first colouring that works is the 276th of 2,187, and 6 work in all. With two colours none of the 128 works');
  says('p-vs-np', 'The page confirmed that by trying all 177,147 colourings'); assert.equal(search(graphById('grotzsch'), 3).valid, 0);
});

test('p-vs-np: the poll figures, and the statements that must stay hedged', () => {
  says('p-vs-np', '109 of 124 respondents, 88%, said P ≠ NP. It was 83% in 2012 and 61% in 2002');
  assert.equal(Math.round(109 / 124 * 100), 88); assert.equal(109 + 15, 124); assert.equal(Math.round(126 / 152 * 100), 83);
  // Open, and said to be open; believed, and said to be believed.
  // "Most", as everywhere else in the lesson: the poll is 88%, and the lesson once said "nearly everyone" here (L2-15).
  says('p-vs-np', 'Most people who have studied it think not. Nobody has proved it.');
  never('p-vs-np', /nearly everyone/i);
  // A certificate has a length limit, which is what makes "try them all" finish, and the program that reduces an NP
  // problem to halting has to be told to loop when the certificates run out, or it halts on a no as well (L2-08).
  says('p-vs-np', 'there is a piece of evidence, no longer than a fixed power of the input\'s size, that lets the yes be *checked* in polynomial time');
  says('p-vs-np', 'Certificates have a limit on their length, so there are finitely many to try.');
  says('p-vs-np', 'and loops forever if it runs out of certificates without one passing. It halts exactly when the answer is yes');
  says('p-vs-np', 'Whether it is in P is unknown.');
  says('p-vs-np', 'Believed by most researchers, and not proved:');
  says('p-vs-np', 'Whether P = NP.');
  says('p-vs-np', 'A vote is not a proof');
  // NP is not "not polynomial", and every problem in P is in NP.
  says('p-vs-np', 'NP does not mean \'not polynomial\'');
  says('p-vs-np', 'The notation NP stands for \'nondeterministic polynomial time\'');
  says('p-vs-np', 'Every decision problem in P is also in NP.');
  // NP-complete is not "unsolvable" and not "needs exponential time".
  says('p-vs-np', '"NP-complete problems can\'t be solved." They can.');
  says('p-vs-np', '"NP-complete problems take exponential time." Nobody has proved that.');
  says('p-vs-np', 'It is not known to be in P, and it is not known to be NP-complete either.');
  says('p-vs-np', 'P ≠ NP would not by itself make any particular scheme safe.');
  // The lab is never offered as evidence of hardness.
  says('p-vs-np', 'Nothing in it is evidence that three-colouring is hard');
  for (const slug of ['p-vs-np', 'coping-with-hard-problems']) {
    never(slug, /(it is|it has been|we know|is known|was) proved that P (≠|!=|=) NP/i);
    never(slug, /stands for "?not polynomial/i);
    never(slug, /NP-(complete|hard) problems (require|need) exponential time/i);
    // The one place the sentence appears is as a quoted misreading, followed at once by "They can."
    never(slug, /NP-(complete|hard) problems (cannot|can't) be solved(?!\." They can\.)/i);
  }
  // What the qubits lesson says, which this lesson repeats.
  assert.match(readFileSync('src/content/lessons/computer/qubits.mdx', 'utf8'), /Neither solves every hard problem\./);
});

// ---- coping ---------------------------------------------------------------------------------

test('coping: the 85,900-point count, the orderings table and the backtracking program', () => {
  // (n-1)!/2 round trips through 85,900 points: its number of digits, from a sum of logarithms.
  let log10 = -Math.log10(2);
  for (let i = 2; i <= 85899; i++) log10 += Math.log10(i);
  says('coping-with-hard-problems', 'has 386,522 digits'); assert.equal(Math.floor(log10) + 1, 386522);
  says('coping-with-hard-problems', '52 years later'); assert.equal(2006 - 1954, 52);
  const src = read('coping-with-hard-problems'), year = 365.25 * 86400;
  for (const row of ['| 8 | 5,040 | instant |', '| 10 | 362,880 | instant |', '| 14 | 6,227,020,800 | 6 seconds |', '| 20 | 121,645,100,408,832,000 | 3.9 years |', '| 25 | about 6.2 × 10²³ | 20 million years |']) assert.ok(src.includes(row), row);
  assert.deepEqual([7, 9, 13].map((n) => factorial(n).toLocaleString('en-GB')), ['5,040', '362,880', '6,227,020,800']);
  let f19 = 1n; for (let i = 2n; i <= 19n; i++) f19 *= i;
  assert.equal(f19.toLocaleString('en-GB'), '121,645,100,408,832,000');
  assert.equal((factorial(13) / 1e9).toFixed(0), '6'); assert.equal((Number(f19) / 1e9 / year).toFixed(1), '3.9');
  assert.equal(factorial(24).toExponential(1), '6.2e+23'); assert.equal((factorial(24) / 1e9 / year / 1e6).toFixed(0), '20');
  // Dynamic programming over sets of towns: n² × 2ⁿ at 20 towns.
  says('coping-with-hard-problems', 'For 20 towns that is about 420 million, against the 1.2 × 10¹⁷ orderings');
  assert.equal(20 * 20 * 2 ** 20, 419430400); assert.equal(Number(f19).toExponential(1), '1.2e+17');
  // The reduction, run: a ring of five towns has a round trip on its roads, and the star-shaped map does not.
  const [reduction, code] = labsOf('coping-with-hard-problems'), g = graphById('grotzsch');
  assert.equal(outOf(reduction), '5 True\n7 False\n');
  const asTable = (roads: number[][]) => Array.from({ length: 5 }, (_, a) => Array.from({ length: 5 }, (_, b) => (a === b ? 0 : roads.some(([x, y]) => (x === a && y === b) || (x === b && y === a)) ? 1 : 2)));
  assert.deepEqual([heldKarp(asTable([[0, 1], [1, 2], [2, 3], [3, 4], [4, 0]])), heldKarp(asTable([[0, 1], [0, 2], [0, 3], [0, 4], [1, 2]]))], [5, 7]);
  says('coping-with-hard-problems', 'The ring comes out at 5, the number of towns, so it has a round trip on its roads. The second map comes out at 7');
  // The backtracking program is the lab's 11-exam graph and prints the library's counts.
  const lines = [...code.matchAll(/\("([A-K])", "([A-K])"\)/g)].map((m) => [m[1], m[2]].sort().join(''));
  assert.deepEqual([...lines].sort(), g.edges.map(([x, y]) => [g.names[x], g.names[y]].sort().join('')).sort());
  assert.equal(outOf(code), `3 colours: False after ${backtrack(g, 3).tried} tries, out of 177147 colourings\n4 colours: True after ${backtrack(g, 4).tried} tries, out of 4194304 colourings\n`);
  says('coping-with-hard-problems', 'after 1,416 single colour choices where the plain search checked 177,147 whole colourings');
  assert.equal(backtrack(g, 3).tried, 1416);
});

test('coping: the lab figures quoted, the reduction arithmetic, and the hedges', () => {
  const eight = layoutById('eight').dist, fourteen = layoutById('fourteen').dist;
  says('coping-with-hard-problems', 'branch and bound proves the best trip is 390 after looking at 2,572 partial trips');
  assert.deepEqual([branchAndBound(fourteen).length, branchAndBound(fourteen).work], [390, 2572]);
  says('coping-with-hard-problems', 'it finds the best trip, 276, from five of the eight starting towns, and from town G it produces 390, which is 41% longer');
  assert.equal(nearest(eight, 6).length, 390); assert.equal(layoutById('eight').names[6], 'G');
  says('coping-with-hard-problems', "it takes nearest neighbour's 503 down to 404. The best is 390");
  assert.deepEqual([nearest(fourteen, 0).length, twoOpt(fourteen, nearest(fourteen, 0).tour).length], [503, 404]);
  says('coping-with-hard-problems', 'the tree weighs 332'); says('coping-with-hard-problems', "tree-doubling's trip is at most 664. The trip it finds is 535, which is 37% over the true best of 390");
  assert.deepEqual([treeDoubling(fourteen).tree, treeDoubling(fourteen).length], [332, 535]);
  // Quiz 3: 1,000 <= 2 x best, and best <= 1,000.
  assert.equal(1000 / 2, 500);
  // The reduction: n legs cost at least n, and a trip with one missing road at distance n + 2 costs at least 2n + 1,
  // which a factor-two answer on a yes-map (at most 2n) can never equal. The cases are run in limits-b-hard.test.ts.
  for (const n of [5, 10, 50]) assert.equal((n - 1) + (n + 2), 2 * n + 1);
  says('coping-with-hard-problems', 'give a missing road the distance `n + 2` in place of 2');
  says('coping-with-hard-problems', 'which is `2n + 1`');
  never('coping-with-hard-problems', /`n \+ 1`/);
  // With distances of only 1 and 2 the triangle rule holds.
  for (const a of [1, 2]) for (const b of [1, 2]) for (const c of [1, 2]) assert.ok(a <= b + c);
  // NP-hard is never "unsolvable", exact methods are never promised to be fast, and the record is the page's claim.
  // NP-hard is defined as in p-vs-np, with "no method is known" as a consequence and not as the meaning (L2-04).
  says('coping-with-hard-problems', '"NP-hard" means at least as hard as every problem in NP. As things stand, that comes with a consequence: no method is known that is exact and fast on *every* input.');
  says('coping-with-hard-problems', 'says anything about *this* input.');
  says('coping-with-hard-problems', '- NP-hard means at least as hard as every problem in NP.');
  never('coping-with-hard-problems', /NP-hard"? (says|means) no method is known/);
  // Local search is not promised to be fast: the lesson has no source for that, and says so (L2-05).
  says('coping-with-hard-problems', '| Heuristic or local search | no | nearest neighbour yes; local search with no promise |');
  says('coping-with-hard-problems', 'This lesson makes no claim about how many swaps local search can need on other inputs.');
  never('coping-with-hard-problems', /local search stay fast/);
  says('coping-with-hard-problems', 'It is still exponential in the worst case.');
  says('coping-with-hard-problems', 'If P ≠ NP, no row can say "yes, yes" for an NP-hard problem on all inputs.');
  // The record is given with the later ones from the same site, each under the qualifier its own page uses (L2-02).
  says('coping-with-hard-problems', '"has a claim as the largest test instance of the TSP to be solved to exact optimality"');
  says('coping-with-hard-problems', 'A tour of 109,399 stars'); says('coping-with-hard-problems', 'the full set of 119,614 stars "was also solved optimally"');
  says('coping-with-hard-problems', 'A walking tour of 81,998 bars in South Korea, computed "between December 2024 and March 2025", is "the largest road-map instance of the TSP that has been solved to provable optimality"');
  says('coping-with-hard-problems', 'That was the record when the page was written.');
  for (const u of ['https://www.math.uwaterloo.ca/tsp/star/hyg.html', 'https://www.math.uwaterloo.ca/tsp/korea/index.html']) assert.ok(read('coping-with-hard-problems').includes(`    url: ${u}\n`), u);
  // Outside the pages' own quoted words, nothing is called the largest without saying of what.
  never('coping-with-hard-problems', /(?<!")the largest (solved )?instance(?! of the TSP)/i);
  // The wrong-way reduction is one that is true. The lesson once said towns on a straight road come back in sorted
  // order from a salesman solver, which they do not (L2-01, run in limits-b-hard.test.ts).
  says('coping-with-hard-problems', 'Finding the smallest number in a list can be reduced to sorting: sort the list, then take the first.');
  never('coping-with-hard-problems', /Sorting can be reduced to the salesman/i);
  says('coping-with-hard-problems', 'To prove that problem A is NP-hard, reduce a known NP-hard problem to A.');
  never('coping-with-hard-problems', /NP-hard (problems )?(cannot|can't) be solved/i);
});

// ---- information ------------------------------------------------------------------------------

test('information: every figure in the prose and tables, and both programs', () => {
  const [a, b] = labsOf('information').map(outOf);
  assert.equal(a, '4 4 4.0\n1 15 8.4375\n');
  says('information', 'anything from 1 to 15, and 8.4375 on average');
  assert.equal(b, 'A probability 8 / 16 surprise 1 bits\nB probability 4 / 16 surprise 2 bits\nC probability 2 / 16 surprise 3 bits\nD probability 2 / 16 surprise 3 bits\nentropy 1.75 bits\n');
  assert.equal(entropy([8, 4, 2, 2]), 1.75);
  assert.equal(Math.log2(26).toFixed(1), '4.7');
  const src = read('information');
  for (const [p, shown] of [[1, '0 bits'], [1 / 2, '1 bit'], [1 / 4, '2 bits'], [1 / 16, '4 bits'], [1 / 1000, '9.97 bits'], [9 / 10, '0.15 bits']] as const) {
    assert.ok(src.includes(`| ${shown} |`), shown);
    assert.equal(Number(surprise(p).toFixed(2)), Number(shown.split(' ')[0]));
  }
  says('information', 'a surprise of 2.585 bits. A double six has probability 1/36, and its surprise is 5.17 bits, exactly twice as much');
  assert.equal(surprise(1 / 6).toFixed(3), '2.585'); assert.equal(surprise(1 / 36).toFixed(2), '5.17');
  says('information', '0.9 × 0.152 + 0.1 × 3.322 = 0.469 bits');
  assert.equal((0.9 * 0.152 + 0.1 * 3.322).toFixed(3), '0.469'); assert.equal(entropy([9, 1]).toFixed(3), '0.469');
  says('information', '1 bit for two, 2 bits for four');
  says('information', 'took 1.75 questions on average, and the entropy was 1.75 bits');
  says('information', 'has about 60 bits'); assert.equal(Math.log2(1e18).toFixed(0), '60');
  says('information', 'A 6-digit code has a million possibilities'); assert.equal(Math.log2(1e6).toFixed(1), '19.9');
  says('information', 'Eight random lower-case letters come to 37.6 bits'); assert.equal((8 * Math.log2(26)).toFixed(1), '37.6');
  says('information', '1 nat is about 1.443 bits'); assert.equal((1 / Math.LN2).toFixed(3), '1.443');
  // The figure quoted from the energy lesson is there, and is what the bench gives for weights 1 and 3.
  assert.match(readFileSync('src/content/lessons/computer/energy.mdx', 'utf8'), /has an entropy of about 0\.811 bits/);
  assert.equal(entropy([1, 3]).toFixed(3), '0.811');
  // Quizzes.
  assert.equal(surprise(1 / 256), 8); assert.equal(surprise(255 / 256).toFixed(3), '0.006');
  assert.equal(0.5 * 1 + 0.25 * 2 + 0.125 * 3 + 0.125 * 3, 1.75);
  assert.equal(Math.log2(64) * 10, 60);
  // Shannon's "roughly 75%" and "about three quarters" agree, and the lesson does not turn an estimate into a fact.
  says('information', 'So about three quarters of what is on this page is');
  says('information', 'His "one bit" is a rough figure with a range around it');
  // 4.7 and 4.14 are Shannon's 26-letter figures; the guessing experiment behind "one bit" used 27 symbols (L2-16).
  says('information', 'The 4.7 and 4.14 are for 26 letters, and the guessing experiment counted the space as a 27th.');
  // Entropy is given to sources and never to one string, which the same callout says two lines later (L2-07).
  says('information', 'A source of fair coin tosses has the highest entropy any source of 0s and 1s can have');
  never('information', /highest entropy a string/);
});

// ---- compression ------------------------------------------------------------------------------

test('compression: the worked merge, the programs, the counting, and the claims about what Huffman is best at', () => {
  const [a, b] = labsOf('compression').map(outOf);
  assert.equal(a, '20 characters: 49 bits\n16 characters: 48 bits\n16 characters: 16 bits\n');
  says('compression', 'the counts are s 6, e 4, l 4, space 3, h 2, a 1');
  says('compression', '3 + 6 + 8 + 12 + 20 = 49 bits'); assert.equal(3 + 6 + 8 + 12 + 20, 49);
  const bench = new CodeBench('she sells sea shells'); while (!bench.finished) bench.mergeLightest();
  const s = bench.summary();
  says('compression', '60 bits. One byte per character is 160. And the last lesson\'s floor, applied to this text, is its length times the entropy of its characters: 48.2 bits. It is a floor for codes that give each character its own code, for a text with these character counts.');
  assert.deepEqual([s.yours, s.fixed, s.bytes, s.floor.toFixed(1)], [49, 60, 160, '48.2']);
  says('compression', 'the floor for codes that give each character its own code is 5.4 bits for the whole text. Huffman\'s code uses 16');
  // Length times entropy is a floor for one code per character and not for the text: told the counts, a code for the
  // whole text names one arrangement of its characters, and goes under it. The lesson once called it "the floor" with no
  // condition and said block methods "get closer" to it (L2-06).
  const fact = (k: number): bigint => { let f = 1n; for (let i = 2n; i <= BigInt(k); i++) f *= i; return f; };
  const arrangements = (cs: number[]) => cs.reduce((t, c) => t / fact(c), fact(cs.reduce((x, y) => x + y, 0)));
  const bitsFor = (ways: bigint) => (ways - 1n).toString(2).length;
  assert.equal(arrangements([6, 4, 4, 3, 2, 1]), 488864376000n); assert.equal(bitsFor(488864376000n), 39);
  assert.equal(arrangements([15, 1]), 16n); assert.equal(bitsFor(16n), 4);
  assert.ok(39 < 20 * entropy([6, 4, 4, 3, 2, 1]) && 4 < 16 * entropy([15, 1]));
  says('compression', 'can be arranged in 16 ways, so 4 bits say where the `b` is, against the 5.4 above');
  says('compression', 'can be arranged in 488,864,376,000 ways, so 39 bits pick out the text, against 48.2');
  // Every sentence of the lesson that names a floor says what it is a floor for, or points at the sentence that does.
  for (const sentence of prose('compression').split(/(?<=[.:?!])\s+/).filter((x) => /\bfloor\b/.test(x))) {
    const m = [sentence];
    assert.match(m[0], /each character its own code|one code per character|last lesson's floor|It is a floor for/, `a floor named without its condition: ${m[0]}`);
  }
  never('compression', /several characters at once get closer/);
  assert.match(readFileSync('src/components/HuffmanLab.astro', 'utf8'), /<th scope="row">The entropy floor for one code per character<\/th>/);
  // Quiz 1: most other merge orders are longer, not all. Of the 2,700 orders for these counts 12 reach 49, and 11 of
  // those break "the two lightest" somewhere (L2-17).
  let orders = 0, best = 0, offRule = 0;
  const merge = (forest: number[], cost: number, onRule: boolean) => {
    if (forest.length === 1) { orders++; if (cost === 49) { best++; if (!onRule) offRule++; } return; }
    const two = [...forest].sort((x, y) => x - y).slice(0, 2);
    for (let i = 0; i < forest.length; i++) for (let j = i + 1; j < forest.length; j++) {
      const pair = [forest[i], forest[j]].sort((x, y) => x - y);
      merge([...forest.filter((_, k) => k !== i && k !== j), pair[0] + pair[1]], cost + pair[0] + pair[1], onRule && pair[0] === two[0] && pair[1] === two[1]);
    }
  };
  merge([6, 4, 4, 3, 2, 1], 0, true);
  assert.deepEqual([orders, best, offRule], [2700, 12, 11]);
  says('compression', 'Other orders still give a code that works, and most give a longer total');
  says('compression', 'And it quotes *Byte* magazine\'s last word, from November 1995');
  assert.equal((16 * entropy([15, 1])).toFixed(1), '5.4');
  // Quiz 3's 0.34 bits per character is that text.
  assert.equal(entropy([15, 1]).toFixed(2), '0.34');
  assert.equal(b, '4096 files of 12 bits, and 4095 files shorter than that\nat least 1 bits shorter: room for 4095 of the 4096\nat least 2 bits shorter: room for 2047 of the 4096\nat least 4 bits shorter: room for 511 of the 4096\nat least 8 bits shorter: room for 31 of the 4096\n');
  says('compression', '1 + 2 + 4 + ... + 2,048 = 4,095'); assert.equal(shorterFiles(12), 4095);
  says('compression', 'Only 31 files are 8 or more bits shorter than 12 bits'); assert.equal(filesSaving(12, 8), 31);
  const t = squeezeAll(12);
  says('compression', 'it lengthens 3,998 of the 4,096 files'); assert.equal(t.longer, 3998);
  // Optimal among prefix codes with one code per character, and said so; never "the best compression".
  says('compression', 'Best among *prefix codes that give each character its own code*.');
  never('compression', /Huffman('s)? (code|coding|rule) (is|gives) the best (possible )?compression/i);
  says('compression', 'No lossless compressor makes every file shorter.');
  says('compression', 'Everything here is about lossless compression');
  // Kolmogorov complexity is in Go deeper, and is said to be uncomputable.
  const deeper = read('compression').split('<GoDeeper')[1];
  assert.match(deeper, /Kolmogorov complexity/); assert.match(deeper, /no program can compute it/);
});

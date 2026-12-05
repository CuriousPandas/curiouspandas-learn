// What the six probability and statistics lessons state, computed. Every code-lab sample is
// run by the site's Python and by real Python and must print the same; every number in the
// prose and tables is recomputed here from src/lib/math or from first principles, because a
// number that drifts from its source is a false statement to a learner. Fails rather than
// skips without Python.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PyProgram } from '../src/lib/py/vm.ts';
import { TRACKS } from '../src/data/tracks.ts';
import { TWO_DICE, compare, frac, num, show, verdict } from '../src/lib/math/prob.ts';
import { BayesLab, afterPositives, table } from '../src/lib/math/bayes.ts';
import { CARD, binomial, cdf, geometricVariance, kindById, mean as pmfMean, normalCdf, normalPdf, run, zQuantile } from '../src/lib/math/dist.ts';
import { BERKELEY, LOAD_TIMES, SALARIES, pstdev, pvariance, quantile, quartiles, rates, stdev, summary } from '../src/lib/math/stats.ts';
import { RATE_A, abTest, exactCoverage, exactPeeking, exactSignificant, waldInterval, wilsonInterval } from '../src/lib/math/inference.ts';
import { ANSCOMBE, CURVE, crossValidate, degreeTable, facts, leastSquares, mse, pearson, polyFit, sse } from '../src/lib/math/regression.ts';
import { python, runPython } from './helpers/python.ts';

python();

const LESSONS = ['chance', 'bayes', 'random-variables', 'describing-data', 'samples-and-tests', 'correlation-and-regression'];
const read = (slug: string) => readFileSync(`src/content/lessons/math/${slug}.mdx`, 'utf8').replace(/\r\n/g, '\n');
const labsOf = (slug: string) => [...read(slug).matchAll(/code=\{`([\s\S]*?)`\}/g)].map((m) => m[1]);
const outOf = (code: string) => { const p = new PyProgram(code); p.run(); assert.equal(p.status, 'done', `${p.error?.type}: ${p.error?.message}\n${code}`); return p.stdout; };
/** The text of a lesson with tags and markdown emphasis removed, for "the prose says X" checks. */
const prose = (slug: string) => read(slug).replace(/\*\*/g, '');
const says = (slug: string, text: string) => assert.ok(prose(slug).includes(text), `${slug} no longer says: ${text}`);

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
  });

  test(`${slug}: the title is the one in tracks.ts, the lesson is ready, and each quiz's answer index is in range`, () => {
    const plan = TRACKS.find((t) => t.id === 'math')!.lessons.find((l) => l.slug === slug)!;
    assert.equal(plan.status, 'ready');
    assert.equal(/^title: (.*)$/m.exec(src)![1], plan.title);
    for (const q of src.matchAll(/<Quiz[\s\S]*?\/>/g)) {
      const options = /options=\{\[([\s\S]*?)\]\}/.exec(q[0])![1];
      const count = (options.match(/"(?:[^"\\]|\\.)*"/g) ?? []).length;
      const answer = Number(/answer=\{(\d+)\}/.exec(q[0])![1]);
      assert.equal(count, 3);
      assert.ok(answer >= 0 && answer < count);
      assert.match(q[0], /id="math-(chance|bayes|rv|data|tests|regression)-[123]"/);
    }
  });
}

test('builds_on matches the plan, and every internal link goes to a ready lesson or to this trail', () => {
  const b = (slug: string) => /^builds_on: (\[.*\])$/m.exec(read(slug))![1];
  assert.equal(b('chance'), '[math/counting]');
  assert.equal(b('bayes'), '[math/chance]');
  assert.equal(b('random-variables'), '[math/chance]');
  assert.equal(b('describing-data'), '[math/random-variables]');
  assert.equal(b('samples-and-tests'), '[math/describing-data]');
  assert.equal(b('correlation-and-regression'), '[math/describing-data]');
  const status = new Map<string, string>(TRACKS.flatMap((t) => t.lessons.map((l) => [`${t.id}/${l.slug}`, l.status] as [string, string])));
  const outside = new Set<string>();
  for (const slug of LESSONS) for (const m of read(slug).matchAll(/\]\(\/learn\/([a-z-]+\/[a-z-]+)\/\)/g)) {
    assert.ok(status.has(m[1]), `${slug} links to ${m[1]}, which is not in tracks.ts`);
    if (m[1].startsWith('math/')) { if (status.get(m[1]) !== 'ready') outside.add(m[1]); }
    else assert.equal(status.get(m[1]), 'ready', `${slug} links to ${m[1]}, which is not written`);
  }
  // Lessons of this trail that other writers are producing. While they are unwritten these
  // five links are dead, and check-site says so page by page. Nothing outside this list may
  // be linked before it exists; the list passes unchanged once they are ready.
  const awaited = ['math/adding-up-slices', 'math/counting', 'math/matrices', 'math/rates-of-change', 'math/what-a-matrix-does-best'];
  assert.deepEqual([...outside].filter((id) => !awaited.includes(id)), []);
});

// ---- chance ------------------------------------------------------------------------------

test('chance: the opening bets, the worked conditional probabilities and the trap callout', () => {
  const [a, b] = labsOf('chance').map(outOf);
  assert.equal(a, '671 of 1296\n0.5177469135802469\n0.5177469135802468\n0.4914038761309034\n0.5055315462383783\n');
  says('chance', '671/1296, about 0.518'); says('chance', 'you have 0.491'); says('chance', 'it would be 0.506');
  assert.equal((1 - (35 / 36) ** 24).toFixed(3), '0.491'); assert.equal((1 - (35 / 36) ** 25).toFixed(3), '0.506');
  assert.equal(4 / 6, 24 / 36, 'the tempting argument gives the same two thirds for both bets');
  // "Sum is 8" given a first die of 6; "sum is 7" given the same.
  assert.deepEqual([show(compare('sum8', 'first6').pA), show(compare('sum8', 'first6').aGivenB!)], ['5/36', '1/6']);
  assert.deepEqual([show(compare('sum7', 'first6').pA), show(compare('sum7', 'first6').aGivenB!)], ['1/6', '1/6']);
  assert.equal(compare('sum7', 'first6').independent, true); assert.equal(compare('sum8', 'first6').independent, false);
  says('chance', 'P(A given B) is 5/6. Swap them and P(B given A) is 5/11');
  assert.deepEqual([show(compare('any6', 'sum10plus').aGivenB!), show(compare('sum10plus', 'any6').aGivenB!)], ['5/6', '5/11']);
  says('chance', 'the chance that all three happen is 9/36');
  assert.equal(TWO_DICE.filter(([x, y]) => x % 2 === 0 && y % 2 === 0 && (x + y) % 2 === 0).length, 9);
  // Birthdays and buckets.
  assert.equal(b, '10 0.1169\n22 0.4757\n23 0.5073\n40 0.8912\n70 0.9992\n23\n38\n');
  says('chance', '23 people make 253 pairs'); assert.equal(23 * 22 / 2, 253);
  says('chance', 'with a million buckets, 1,178'); says('chance', 'about 1.18 times it');
  assert.equal(Math.sqrt(2 * Math.LN2).toFixed(2), '1.18');
  says('chance', 'about 2.7 billion billion');
  // Quiz 1: first die 6 given the sum is 10 or more.
  assert.equal(show(compare('first6', 'sum10plus').aGivenB!), '1/2');
  assert.equal(compare('first6', 'sum10plus').nB, 6);
});

// ---- bayes -------------------------------------------------------------------------------

test('bayes: the people-count, the code output, the second test and the quizzes', () => {
  const t = { prevalence: frac(1, 1000), sensitivity: frac(99, 100), specificity: frac(99, 100) };
  says('bayes', '99 + 999 = 1,098'); says('bayes', "That's 99 in 1,098, about 9%");
  assert.equal((99 / 1098 * 100).toFixed(0), '9');
  const [a, b] = labsOf('bayes').map(outOf);
  assert.equal(a, '0.0902\n0.0917\n0.0001 0.0098\n0.001 0.0902\n0.01 0.5\n0.1 0.9167\n0.5 0.99\n');
  says('bayes', 'the same positive means 92%'); says('bayes', 'a positive means under 1%');
  // "99.9% accurate" for a test that always says negative.
  says('bayes', '99.9% accurate, with a sensitivity of 0'); assert.equal(999 / 1000, 0.999);
  // A second positive: 9% becomes about 91%, a positive is 1.1% likely overall and 9.8% likely after a first one.
  assert.equal((num(afterPositives(t, 2)!) * 100).toFixed(0), '91');
  const tb = table(t), ppv = num(tb.ppv!);
  assert.equal((num(tb.positive) * 100).toFixed(1), '1.1');
  assert.equal(((ppv * 0.99 + (1 - ppv) * 0.01) * 100).toFixed(1), '9.8');
  says('bayes', 'no longer 1 in 1,000 but about 1 in 11'); assert.equal((1 / ppv).toFixed(0), '11');
  assert.equal(b, '0.8824\n0.9956\n0.375\n0.9615\n');
  // GoDeeper: odds, and the parameter counts.
  says('bayes', '99 to 999, which is 11 to 111, or 11 in 122'); assert.equal(show(tb.ppv!), '11/122');
  says('bayes', "With 20 tests it's 2,097,151 numbers against 41"); assert.equal(2 ** 21 - 1, 2097151); assert.equal(1 + 2 * 20, 41);
  assert.equal(2 ** 3 - 1, 7); assert.equal(1 + 2 * 2, 5);
  // Quiz 1: fraud.
  says('bayes', 'So 95 of 10,094 flags are fraud: 0.94%');
  assert.equal(999900 * 0.01, 9999); assert.equal((95 / (95 + 9999) * 100).toFixed(2), '0.94');
  // Quiz 2.
  says('bayes', 'moves the answer from 9.0% to 9.1%');
  assert.equal((num(table({ ...t, sensitivity: frac(1) }).ppv!) * 100).toFixed(1), '9.1');
  assert.equal((num(table({ ...t, specificity: frac(9999, 10000) }).ppv!) * 100).toFixed(0), '91');
  // The opening: guessing among four choices scores 25%, and the best answer is about 1 in 10.
  assert.equal((num(table({ prevalence: frac(1, 100), sensitivity: frac(9, 10), specificity: frac(91, 100) }).ppv!) * 10).toFixed(1), '0.9');
});

// ---- random variables --------------------------------------------------------------------

test('random variables: the problem of points, the table, the code and the lab numbers quoted', () => {
  // The leader loses only if the other player wins two fair rounds in a row.
  says('random-variables', 'the fair shares are 48 and 16'); assert.deepEqual([64 * 3 / 4, 64 / 4], [48, 16]);
  const row = /\| Outcomes out of 36 \|(.*)\|/.exec(read('random-variables'))![1].split('|').map((x) => Number(x.trim()));
  const counts = Array.from({ length: 11 }, (_, i) => TWO_DICE.filter(([a, b]) => a + b === i + 2).length);
  assert.deepEqual(row, counts);
  const [a, b] = labsOf('random-variables').map(outOf);
  assert.equal(a, '3.5 2.9167\n7.0 5.8333\n-0.46 4.6721\n');
  says('random-variables', 'the variance is 35/12, about 2.92, and the standard deviation about 1.71');
  assert.equal((35 / 12).toFixed(2), '2.92'); assert.equal(Math.sqrt(35 / 12).toFixed(2), '1.71');
  assert.equal(pmfMean(CARD).toFixed(2), '-0.46');
  assert.match(b, /first die 1 -> expected sum 4\.5\n[\s\S]*first die 6 -> expected sum 9\.5\n/);
  // Named distributions: the table's formulas against the pmfs.
  const bin = binomial(12, 0.3);
  assert.equal(pmfMean(bin).toFixed(6), (12 * 0.3).toFixed(6));
  assert.equal(((6 - 1 + 1) ** 2 - 1) / 12, 35 / 12, 'the uniform variance formula gives the die');
  says('random-variables', 'about 5%'); assert.equal(Math.exp(-3).toFixed(2), '0.05');
  says('random-variables', 'About 68.3% of it lies within one standard deviation of the mean, 95.4% within two and 99.7% within three');
  assert.deepEqual([1, 2, 3].map((k) => ((normalCdf(k) - normalCdf(-k)) * 100).toFixed(1)), ['68.3', '95.4', '99.7']);
  // The lab's seed-1 numbers.
  // Written to three decimals because that is what the lab prints (review M2-13: the page
  // said 3.36 and 3.4856 beside a screen showing 3.360 and 3.486).
  says('random-variables', "the lab's first 100 die rolls average 3.360 and its 10,000 rolls average 3.486");
  assert.equal(run('die', 1, 100, 1).grand.toFixed(3), '3.360'); assert.equal(run('die', 1, 10000, 1).grand.toFixed(3), '3.486');
  says('random-variables', 's is about 5.48, so averages of 30 have a standard error of exactly 1');
  assert.equal(Math.sqrt(geometricVariance(1 / 6)).toFixed(2), '5.48'); assert.ok(Math.abs(run('wait', 30, 10, 1).standardError - 1) < 1e-12);
  // The trap callout and the quizzes.
  says('random-variables', 'nine buyers in ten do worse than it'); assert.equal(cdf(CARD, -1), 0.9);
  says('random-variables', 'lift the expected proportion of heads to 50.25%'); assert.equal(((5 + 500) / 1005 * 100).toFixed(2), '50.25');
  assert.equal(3.5 - 2, 1.5);
  assert.equal(Math.sqrt(400) / Math.sqrt(100), 2);
});

// ---- describing data ---------------------------------------------------------------------

test('describing data: the Berkeley table, the salaries, the percentiles and the callouts', () => {
  const src = read('describing-data');
  for (const r of BERKELEY) {
    const x = rates([r]);
    const line = `| ${r.dept} | ${x.menApplied} | ${Math.round(x.menRate * 100)}% | ${x.womenApplied} | ${Math.round(x.womenRate * 100)}% |`;
    assert.ok(src.includes(line), `table row should read: ${line}`);
  }
  assert.ok(src.includes('| **All six** | **2,691** | **44.5%** | **1,835** | **30.4%** |'));
  const all = rates(BERKELEY), easy = rates(BERKELEY.slice(0, 2));
  says('describing-data', 'had 4,526 applicants between them'); assert.equal(all.menApplied + all.womenApplied, 4526);
  says('describing-data', '51% of the men applied to them, against 7% of the women');
  assert.deepEqual([(easy.menApplied / all.menApplied * 100).toFixed(0), (easy.womenApplied / all.womenApplied * 100).toFixed(0)], ['51', '7']);
  says('describing-data', 'Departments A and B admitted nearly two thirds of their applicants');
  assert.equal(((easy.menAdmitted + easy.womenAdmitted) / (easy.menApplied + easy.womenApplied) * 100).toFixed(0), '64');
  says('describing-data', 'Nowhere is there anything like the 14 points'); assert.equal(((all.menRate - all.womenRate) * 100).toFixed(0), '14');
  // The two departments where men did better: by three or four points.
  const gaps = BERKELEY.map((r) => rates([r])).filter((x) => x.menRate > x.womenRate).map((x) => Math.round((x.menRate - x.womenRate) * 100));
  assert.deepEqual(gaps, [3, 4]);
  const [a, b] = labsOf('describing-data').map(outOf);
  assert.equal(a, 'A 62 82\nB 63 68\nC 37 34\nD 33 35\nE 28 24\nF 6 7\n2691 44.5\n1835 30.4\n');
  assert.equal(b, '11 values\n mean 32727 median 31000\n quartiles 27500.0 36500.0\n standard deviation 6944\n12 values\n mean 113333 median 32000.0\n quartiles 27750.0 39000.0\n standard deviation 279306\n');
  // The printed list is the lab's data.
  assert.ok(src.includes(SALARIES.map((s) => s.toLocaleString('en-GB')).join('  ')));
  says('describing-data', 'Here 360,000 / 11, about 32,727');
  says('describing-data', "it's 36,500 - 27,500 = 9,000"); assert.deepEqual(quartiles(SALARIES), [27500, 31000, 36500]);
  says('describing-data', 'the two standard deviations are 6,621 and 6,944'); assert.deepEqual([Math.round(pstdev(SALARIES)), Math.round(stdev(SALARIES))], [6621, 6944]);
  says('describing-data', 'it gives quartiles of 27,000 and 38,000 where type 7 gives 27,500 and 36,500');
  assert.deepEqual([quantile(SALARIES, 0.25, 'exclusive'), quantile(SALARIES, 0.75, 'exclusive')], [27000, 38000]);
  says('describing-data', '12 people at a mean of 113,333 really do cost 1,360,000'); assert.equal(360000 + 1000000, 1360000);
  // Load times.
  const s = summary(LOAD_TIMES);
  says('describing-data', 'have a mean of 307 ms and a median of 241 ms, while the 95th percentile is 665 ms and the 99th is 1,084 ms');
  assert.deepEqual([s.mean.toFixed(0), s.median, quantile(LOAD_TIMES, 0.95).toFixed(0), quantile(LOAD_TIMES, 0.99).toFixed(0)], ['307', 241, '665', '1084']);
  const hung = summary([...LOAD_TIMES, 60000]);
  says('describing-data', 'nearly doubles the mean (307 to 604) and multiplies the standard deviation by more than 19, while the median goes from 241 to 242');
  assert.equal(hung.mean.toFixed(0), '604'); assert.ok(hung.sd / s.sd > 19 && hung.sd / s.sd < 20); assert.equal(hung.median, 242);
  // GoDeeper: two dice as a sample of 2. Dividing by n averages 35/24; by n - 1, 35/12.
  const byN = TWO_DICE.reduce((t, [x, y]) => t + pvariance([x, y]), 0) / 36, byN1 = TWO_DICE.reduce((t, [x, y]) => t + (x - y) ** 2 / 2, 0) / 36;
  assert.ok(Math.abs(byN - 35 / 24) < 1e-12 && Math.abs(byN1 - 35 / 12) < 1e-12);
});

// ---- samples and tests -------------------------------------------------------------------

test('samples and tests: every number in the prose, from the library', () => {
  const [a, b, c] = labsOf('samples-and-tests').map(outOf);
  // MAP, computed by the learner (review M2-03: it was only described, in GoDeeper). With a
  // prior shaped like a buyers in b visitors the peak is (k + a) / (n + b), exactly.
  assert.equal(c, '7 of 20:   maximum likelihood 0.35 MAP 0.225\n70 of 200: maximum likelihood 0.35 MAP 0.327\n');
  assert.deepEqual([(7 + 2) / (20 + 20), ((70 + 2) / (200 + 20)).toFixed(3), 7 / 20, 70 / 200], [0.225, '0.327', 0.35, 0.35]);
  says('samples-and-tests', 'from 0.35 down to 0.225, which is 9 buyers in 40'); says('samples-and-tests', 'it only reaches 0.327, which is 72 in 220');
  says('samples-and-tests', 'p^2 × (1 - p)^18, which peaks at 10%'); assert.equal(2 / 20, 0.1);
  { // The prior's own peak, found the way the lab finds things.
    let best = 0, at = 0;
    for (let i = 1; i < 1000; i++) { const p = i / 1000, v = p ** 2 * (1 - p) ** 18; if (v > best) { best = v; at = p; } }
    assert.equal(at, 0.1);
  }
  assert.equal(a, '(8.1, 11.9)\n(4.1, 15.9)\n(9.4, 10.6)\n1.43 beyond 1.96? False\n3.2 beyond 1.96? True\n');
  assert.equal(b, '0.35\n0.1 0.011\n0.2 0.296\n0.35 1.0\n0.5 0.401\n0.7 0.006\n');
  says('samples-and-tests', 'which is 0.0095'); assert.equal(Math.sqrt(0.1 * 0.9 / 1000).toFixed(4), '0.0095');
  const w = waldInterval(100, 1000);
  says('samples-and-tests', "that's 8.1% to 11.9%"); assert.deepEqual([(w.lo * 100).toFixed(1), (w.hi * 100).toFixed(1)], ['8.1', '11.9']);
  says('samples-and-tests', 'gives intervals of ±5.9, ±1.9 and ±0.6 points');
  assert.deepEqual([100, 1000, 10000].map((n) => (1.96 * Math.sqrt(0.09 / n) * 100).toFixed(1)), ['5.9', '1.9', '0.6']);
  const t = abTest(100, 1000, 120, 1000);
  says('samples-and-tests', 'the z-score is 1.43, and the p-value that goes with it is 0.153'); assert.deepEqual([t.z.toFixed(2), t.p.toFixed(3)], ['1.43', '0.153']);
  says('samples-and-tests', 'gives z = 3.20'); assert.equal(abTest(500, 5000, 600, 5000).z.toFixed(2), '3.20');
  says('samples-and-tests', 'at 1,000 visitors per page is 5.0%'); assert.equal((exactSignificant(1000, RATE_A, 0.1) * 100).toFixed(1), '5.0');
  says('samples-and-tests', 'come out "significant" 19.4% of the time'); assert.equal((exactPeeking(1000, 10, RATE_A, 0.1) * 100).toFixed(1), '19.4');
  says('samples-and-tests', 'found it only 29.8% of the time'); assert.equal((exactSignificant(1000, RATE_A, 0.12) * 100).toFixed(1), '29.8');
  says('samples-and-tests', 'With 5,000 visitors per page the power is 89.2%'); assert.equal((exactSignificant(5000, RATE_A, 0.12) * 100).toFixed(1), '89.2');
  says('samples-and-tests', '16 × 0.09 / 0.02² = 3,600 per page, and the exact power of this lesson\'s test at that size works out to 77.5%');
  assert.equal(Math.round(16 * 0.09 / 0.02 ** 2), 3600); assert.equal((exactSignificant(3600, RATE_A, 0.12) * 100).toFixed(1), '77.5');
  says('samples-and-tests', '1 - 0.95^20, which is 64%'); assert.equal(((1 - 0.95 ** 20) * 100).toFixed(0), '64');
  says('samples-and-tests', 'contains the truth 92.7% of the time at that size. With 20 visitors it would be 87.6%');
  assert.deepEqual([(exactCoverage(200, RATE_A) * 100).toFixed(1), (exactCoverage(20, RATE_A) * 100).toFixed(1)], ['92.7', '87.6']);
  says('samples-and-tests', 'manages 95.6% in the 200-visitor case'); assert.equal((exactCoverage(200, RATE_A, wilsonInterval) * 100).toFixed(1), '95.6');
  says('samples-and-tests', 'For a 99% interval the multiplier is 2.58'); assert.equal(zQuantile(0.995).toFixed(2), '2.58');
  says('samples-and-tests', 'about 19% of the time');
});

// ---- correlation and regression ----------------------------------------------------------

test('correlation and regression: the opening table, what each Anscombe set is said to look like, and the degree table', () => {
  const src = read('correlation-and-regression');
  for (const p of ANSCOMBE) {
    const f = facts(p);
    assert.deepEqual([(p.xs.reduce((a, b) => a + b, 0) / 11), (p.ys.reduce((a, b) => a + b, 0) / 11).toFixed(2), stdev(p.ys).toFixed(2), f.r.toFixed(2), f.line.intercept.toFixed(2), f.line.slope.toFixed(2)], [9, '7.50', '2.03', '0.82', '3.00', '0.50']);
  }
  assert.ok(src.includes('| Correlation of x and y | 0.82 | 0.82 | 0.82 | 0.82 |'));
  // Set II: a degree-2 curve fits it almost exactly; residuals from the line are positive in the middle and negative at both ends.
  const [one, two, three, four] = ANSCOMBE;
  assert.ok(mse(two, polyFit(two, 2).predict) < 1e-5);
  const l2 = leastSquares(two), res = (x: number) => two.ys[two.xs.indexOf(x)] - (l2.intercept + l2.slope * x);
  assert.ok(res(4) < 0 && res(14) < 0 && res(9) > 0 && res(10) > 0);
  // Set III: without (13, 12.74) the other ten are on a line to within 0.01, and the fitted line is tilted away from them.
  const ten = { xs: three.xs.filter((x) => x !== 13), ys: three.ys.filter((_, i) => three.xs[i] !== 13) };
  const l10 = leastSquares(ten);
  assert.ok(Math.max(...ten.xs.map((x, i) => Math.abs(ten.ys[i] - (l10.intercept + l10.slope * x)))) < 0.01);
  assert.ok(Math.abs(l10.slope - leastSquares(three).slope) > 0.1);
  // Set IV: ten points at x = 8, and without the eleventh there is no line.
  assert.equal(four.xs.filter((x) => x === 8).length, 10);
  assert.throws(() => leastSquares({ xs: four.xs.filter((x) => x === 8), ys: four.ys.filter((_, i) => four.xs[i] === 8) }), /every x is the same/);
  const [a, b] = labsOf('correlation-and-regression').map(outOf);
  assert.equal(a, 'r 0.816\nline: y = 3.0 + 0.5 x\nleast squares: 13.76\na line by eye: 14.97\nonly the mean: 41.27\nR squared 0.667 0.667\n');
  assert.equal(sse(one, { slope: 0.6, intercept: 2 }).toFixed(2), '14.97');
  // The second sample is leave-one-out cross-validation, which the library computes with k = n.
  assert.equal(b, 'held-back error, the line:     1.87\nheld-back error, only the mean: 4.54\nerror on its own points, the line: 1.25\n');
  assert.deepEqual([crossValidate(one, 1, 11).toFixed(2), crossValidate(one, 0, 11).toFixed(2), (facts(one).sse / 11).toFixed(2)], ['1.87', '4.54', '1.25']);
  // The trap callout's two examples.
  assert.ok(Math.abs(pearson({ xs: [-2, -1, 0, 1, 2], ys: [4, 1, 0, 1, 4] })) < 1e-12);
  says('correlation-and-regression', 'r is 0.04'); assert.equal(pearson(CURVE).toFixed(2), '0.04');
  // In standard units the least-squares slope is r.
  for (const p of [...ANSCOMBE, CURVE]) assert.ok(Math.abs(leastSquares(p).slope * stdev(p.xs) / stdev(p.ys) - pearson(p)) < 1e-12);
  // The degree table.
  for (const r of degreeTable(CURVE)) assert.ok(src.includes(`| ${r.degree} | ${r.train.toFixed(2)} | ${r.held.toFixed(2)} |`), `degree ${r.degree}`);
  says('correlation-and-regression', "These are the lab's figures for its 24 points"); assert.equal(CURVE.xs.length, 24);
  says('correlation-and-regression', 'had the lowest error on its own points (0.28) and nearly the worst on held-back points (1.03), while degree 2 had the best held-back error (0.38)');
  says('correlation-and-regression', 'the chance that at least one does is 1 - 0.95^20, which is 64%'); assert.equal(((1 - 0.95 ** 20) * 100).toFixed(0), '64');
  says('correlation-and-regression', 'A curve of degree 2 has three, and a curve of degree 8 has nine');
});

// ---- fixes from the accuracy review (Maths review part 2) -----------------------------------
// Each test names the statement that was wrong or unsupported, and recomputes what replaced it.

test('M2-01 bayes: the second-test figures are tied to the test they belong to', () => {
  // Original failure: "Press Test the positives again and the 9% becomes about 91%", on a lab
  // that opens on the gynaecologists' numbers, where the same press gives 9.17% then 50.25%.
  const lab = new BayesLab();
  assert.deepEqual([lab.prev, lab.sens, lab.spec], ['100', '90', '91'], 'the lab still opens on the gynaecologists\' numbers');
  assert.equal((num(lab.now().ppv!) * 100).toFixed(2), '9.17');
  assert.equal((num(lab.retest()!) * 100).toFixed(2), '50.25');
  says('bayes', 'Set the lab to the test from the people-count, 1 in 1,000 with 99% and 99%, then press Test the positives again: the 9% becomes about 91%');
  says('bayes', 'the same press only reaches 50%, because that test\'s false positive rate is nine times higher');
  assert.equal(Math.round((1 - 0.91) / (1 - 0.99)), 9);
  assert.ok(!prose('bayes').includes('Press Test the positives again in the lab and the 9%'));
});

test('M2-07 chance: exclusive events are dependent, and not "as dependent as two events can be"', () => {
  // Original failure: the lesson and the lab's verdict both used the superlative. Learning that
  // "A double" did NOT happen moves "Sum is 7" only from 1/6 to 1/5; an event and its opposite
  // are settled in both directions.
  const notDouble = TWO_DICE.filter(([x, y]) => x !== y);
  assert.equal(notDouble.filter(([x, y]) => x + y === 7).length / notDouble.length, 1 / 5);
  assert.doesNotMatch(read('chance'), /as dependent as two events can be/);
  assert.doesNotMatch(verdict(compare('sum7', 'double')), /as far from it/);
  assert.match(verdict(compare('sum7', 'double')), /^Not independent: they can't both happen, so knowing B happened drops A from 1\/6 to 0\./);
  says('chance', 'That makes them strongly dependent: if one happened, the other certainly didn\'t.');
});

test('M2-04, M2-06, M2-08 random variables: continuous mean and variance, the quicksort caveat, and which variable has s = 5.48', () => {
  // The uniform on 0 to 1 by a midpoint sum, against the 1/2 and 1/12 the lesson states.
  const N = 100000; let m = 0, m2 = 0;
  for (let i = 0; i < N; i++) { const x = (i + 0.5) / N; m += x / N; m2 += x * x / N; }
  assert.ok(Math.abs(m - 1 / 2) < 1e-9 && Math.abs(m2 - 1 / 3) < 1e-9 && Math.abs(m2 - m * m - 1 / 12) < 1e-9);
  says('random-variables', 'Its mean is 1/2 and its variance is 1/12'); says('random-variables', '1/3 - 1/4 = 1/12');
  // The exponential the lab calls "Waiting time": mean 1, variance 1, by the same kind of sum.
  const exp = kindById('exp');
  assert.deepEqual([exp.label, exp.mean, exp.variance], ['Waiting time', 1, 1]);
  let em = 0, em2 = 0; const h = 1e-3;
  for (let x = h / 2; x < 60; x += h) { const f = Math.exp(-x) * h; em += x * f; em2 += x * x * f; }
  assert.ok(Math.abs(em - 1) < 1e-5 && Math.abs(em2 - em * em - 1) < 1e-5);
  says('random-variables', 'Its mean and its variance are both 1. This is the lab\'s "Waiting time".');
  // Original failure (M2-08): "For the waiting time, s is about 5.48", which a learner checks
  // against the menu entry "Waiting time" and finds 1.00.
  says('random-variables', 'For rolls until a 6, s is about 5.48');
  assert.equal(kindById('wait').label, 'Rolls until a 6');
  assert.ok(!prose('random-variables').includes('For the waiting time'));
  // Original failure (M2-06): "for any input", which the sorting lesson contradicts.
  says('random-variables', 'for any fixed input whose values are all different');
  assert.match(readFileSync('src/content/lessons/algorithms/sorting.mdx', 'utf8'), /all the same number\*\* in the lab: 1,000 items cost 499,500 comparisons at every seed/);
});

test('M2-05, M2-11, M2-16 samples and tests: what the 16 rule aims at, the base-rate count, and one-sided p-values', () => {
  // The rule n = 16 s^2 / d^2 puts d at sqrt(8) standard errors when both arms have variance
  // s^2, so the power of a two-sided 5% test is the normal area below sqrt(8) - 1.96.
  const aim = normalCdf(Math.sqrt(8) - zQuantile(0.975));
  assert.ok(aim > 0.80 && aim < 0.81, `the rule aims at ${aim}`);
  says('samples-and-tests', 'it gives about 80% when both pages have the variance you put in');
  says('samples-and-tests', "Miller's page doesn't say what power the rule aims for");
  says('samples-and-tests', 'page B\'s is larger: 0.12 × 0.88 = 0.1056'); assert.equal((0.12 * 0.88).toFixed(4), '0.1056'); assert.equal((0.1 * 0.9).toFixed(2), '0.09');
  // Fed the larger variance for both arms the rule asks for more visitors, and at that size the exact power is over 80%.
  const n = Math.round(16 * 0.1056 / 0.02 ** 2);
  assert.equal(n, 4224); assert.ok(exactSignificant(n, RATE_A, 0.12) > 0.8);
  // The trap callout now stands on the chance lesson (in the builds_on chain), with its own count.
  says('samples-and-tests', 'You get 15 true "significant" results, and 5% of the 950 duds give about 48 false ones. Three "significant" results in four are then false alarms.');
  assert.equal(50 * 0.3, 15); assert.equal(950 * 0.05, 47.5); assert.equal((47.5 / (47.5 + 15)).toFixed(2), '0.76');
  assert.match(read('chance'), /\*\*Given runs one way\.\*\*/);
  // One-sided: half the two-sided value on the side you named, and above a half on the other.
  const t = abTest(100, 1000, 120, 1000);
  const upper = 1 - normalCdf(t.z), lower = normalCdf(t.z);
  assert.ok(Math.abs(upper - t.p / 2) < 1e-12 && Math.abs(lower - (1 - t.p / 2)) < 1e-12 && lower > 0.5);
  says('samples-and-tests', 'halves the p-value when the result falls on the side you named');
  // M2-09: the quiz no longer asserts a count.
  assert.ok(!prose('samples-and-tests').includes('about 95 of 100 intervals'));
});

test('M2-03, M2-10 regression: least squares is the maximum likelihood line under equal-spread normal errors, and r = -1', () => {
  // Likelihood of Anscombe I under y = a + b x + normal noise of standard deviation s, as a
  // product of densities. On a grid around the least-squares line, and for three different s,
  // the most likely line is the least-squares one.
  const one = ANSCOMBE[0], ls = leastSquares(one);
  const logLik = (a: number, b: number, s: number) => one.xs.reduce((t, x, i) => t + Math.log(normalPdf(one.ys[i], a + b * x, s)), 0);
  for (const s of [0.5, 1.24, 3]) {
    let best = -Infinity, at = [NaN, NaN];
    for (let i = -20; i <= 20; i++) for (let j = -20; j <= 20; j++) {
      const a = ls.intercept + i * 0.05, b = ls.slope + j * 0.005, v = logLik(a, b, s);
      if (v > best) { best = v; at = [i, j]; }
    }
    assert.deepEqual(at, [0, 0], `with s = ${s} the most likely line is not the least-squares line`);
  }
  // With unequal spreads the claim fails, which is why the lesson states the assumption:
  // give the last four points ten times the spread and a different line is more likely.
  const spread = (i: number) => (i >= 7 ? 10 : 1);
  const logLikUnequal = (a: number, b: number) => one.xs.reduce((t, x, i) => t + Math.log(normalPdf(one.ys[i], a + b * x, spread(i))), 0);
  const firstSeven = leastSquares({ xs: one.xs.slice(0, 7), ys: one.ys.slice(0, 7) });
  assert.ok(logLikUnequal(firstSeven.intercept, firstSeven.slope) > logLikUnequal(ls.intercept, ls.slope));
  says('correlation-and-regression', 'the errors are independent, follow a normal (bell) curve, and have the same spread at every x');
  const main = read('correlation-and-regression').split('<GoDeeper')[0];
  assert.match(main, /The least-squares line is the maximum likelihood line/, 'stated in the main path, not only in GoDeeper');
  assert.match(read('samples-and-tests').split('<GoDeeper')[0], /maximum a posteriori/, 'MAP is computed in the main path');
  // M2-10. Original failure: "Unless r is 1": with r = -1 the prediction is as far out as x, on the other side.
  const down = { xs: [1, 2, 3, 4], ys: [8, 6, 4, 2] };
  assert.equal(pearson(down), -1);
  assert.equal(leastSquares(down).slope * stdev(down.xs) / stdev(down.ys), -1);
  says('correlation-and-regression', 'Unless r is exactly 1 or -1, predictions sit closer');
  // M2-02: the confounder example is a common cause, and Berkeley's department (a step on the path) is no longer it.
  const trap = /Something else drives both\.\*\*([^\n]*)/.exec(read('correlation-and-regression'))![1];
  assert.match(trap, /more traffic raises both/); assert.doesNotMatch(trap, /Berkeley|department/);
});

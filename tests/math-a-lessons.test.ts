// What the five discrete-maths lessons state, run for real. Every code sample goes through
// real Python and through the lab and must print the same. Every table and every number in
// the prose is computed again here, because a figure that drifts from its source is a
// false statement to a learner. Fails rather than skips without Python.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PyProgram } from '../src/lib/py/vm.ts';
import { compare, parse, truthTable, type Expr } from '../src/lib/math/logic.ts';
import { combinations, count, factorial, pigeonhole } from '../src/lib/math/counting.ts';
import { inverse, mod, modPow } from '../src/lib/math/modular.ts';
import { python, runPython } from './helpers/python.ts';
import { TRACKS } from '../src/data/tracks.ts';

python();

const LESSONS = ['logic', 'sets-and-functions', 'proof', 'counting', 'modular-arithmetic'];
const read = (slug: string) => readFileSync(`src/content/lessons/math/${slug}.mdx`, 'utf8');
const labsOf = (slug: string) => [...read(slug).matchAll(/code=\{`([\s\S]*?)`\}/g)].map((m) => m[1]);
const lab = (code: string) => {
  const p = new PyProgram(code);
  p.run();
  assert.equal(p.status, 'done', `${p.error?.type}: ${p.error?.message}\n${code}`);
  return p.stdout;
};
const P = (text: string): Expr => { const r = parse(text); assert.ok(r.ok, text); return (r as { expr: Expr }).expr; };

for (const slug of LESSONS) {
  const src = read(slug);

  test(`${slug}: every code-lab sample prints the same in the lab and in real Python`, () => {
    const samples = labsOf(slug);
    assert.ok(samples.length >= 2, `${slug} has ${samples.length} code labs: the trail promises "always in code"`);
    for (const code of samples) {
      const r = runPython(code);
      assert.equal(r.status, 0, `${r.stderr}\n${code}`);
      assert.ok(r.stdout.length > 0);
      assert.equal(lab(code), r.stdout, `differs for:\n${code}`);
    }
  });

  test(`${slug}: follows the site's writing rules`, () => {
    assert.ok(!src.includes('—'), 'no em dashes');
    assert.doesNotMatch(src, /\bsimply\b/i);
    assert.doesNotMatch(src, /\bjust\b/i);
    assert.doesNotMatch(src, /by hand/i, 'lessons never imply how they were made');
    assert.match(src, /<GoDeeper/);
    assert.match(src, /## What to remember/);
    assert.ok((src.match(/<Quiz\b/g) ?? []).length >= 3);
    assert.match(src, /<Callout kind="real"/, 'says where the lab differs from the real thing');
    assert.match(src, /<Callout kind="trap"/);
    assert.match(src, /^tiers: \[browser\]$/m);
  });

  test(`${slug}: the title is the one in tracks.ts, and the lesson is marked ready`, () => {
    const plan = TRACKS.find((t) => t.id === 'math')!.lessons.find((l) => l.slug === slug)!;
    assert.equal(plan.status, 'ready');
    assert.equal(/^title: (.*)$/m.exec(src)![1], plan.title);
  });

  test(`${slug}: every link to another lesson points at a lesson that is ready`, () => {
    const ready = new Set(TRACKS.flatMap((t) => t.lessons.filter((l) => l.status === 'ready').map((l) => `/learn/${t.id}/${l.slug}/`)));
    const links = [...src.matchAll(/\]\((\/learn\/[^)]+)\)/g)].map((m) => m[1]);
    for (const link of links) assert.ok(ready.has(link), `${link} is not a ready lesson`);
  });

  test(`${slug}: sources are https links, each listed once`, () => {
    const urls = [...src.matchAll(/^ {4}url: (\S+)$/gm)].map((m) => m[1]);
    assert.ok(urls.length >= 4);
    assert.equal(new Set(urls).size, urls.length);
    for (const u of urls) assert.match(u, /^https:\/\//);
  });
}

test('builds_on matches the plan', () => {
  const b = (slug: string) => /^builds_on: (\[.*\])$/m.exec(read(slug))![1];
  assert.equal(b('logic'), '[]');
  assert.equal(b('sets-and-functions'), '[math/logic]');
  assert.equal(b('proof'), '[math/logic]');
  assert.equal(b('counting'), '[math/sets-and-functions]');
  assert.equal(b('modular-arithmetic'), '[math/counting]');
});

test('no quiz depends on the Go deeper sections: the words they introduce appear in no quiz', () => {
  for (const slug of LESSONS) {
    const quizzes = [...read(slug).matchAll(/<Quiz[\s\S]*?\/>/g)].map((m) => m[0]).join('\n');
    assert.doesNotMatch(quizzes, /modus|satisfiab|countabl|diagonal|Cantor|strong induction|well-ordering|structural|binomial|Pascal|stars and bars|B[ée]zout|Fermat|Diffie|key exchange/i, slug);
  }
});

test('quiz ids are unique and named for their lesson', () => {
  const ids = LESSONS.flatMap((slug) => [...read(slug).matchAll(/<Quiz\s+id="([^"]+)"/g)].map((m) => m[1]));
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(ids.length, 20);
  for (const id of ids) assert.match(id, /^math-(logic|sets|proof|counting|mod)-[1-4]$/);
});

// ---- A markdown table in a lesson, as rows of cells ---------------------------------------------

const tableAfter = (src: string, heading: string): string[][] => {
  const at = src.indexOf(heading);
  assert.ok(at >= 0, `no table headed ${heading}`);
  const lines = src.slice(at).split('\n');
  const end = lines.findIndex((l) => !l.startsWith('|'));
  return lines.slice(0, end < 0 ? lines.length : end).map((l) => l.split('|').slice(1, -1).map((c) => c.trim()));
};

// ---- logic ---------------------------------------------------------------------------------------

test('logic: the two truth tables in the prose are the ones the engine computes', () => {
  const src = read('logic');
  const first = tableAfter(src, '| p | q | p and q | p or q | p xor q | not p |');
  assert.deepEqual(first[0], ['p', 'q', 'p and q', 'p or q', 'p xor q', 'not p']);
  const rows = first.slice(2, 6);
  assert.equal(rows.length, 4);
  for (const [col, formula] of [[2, 'p and q'], [3, 'p or q'], [4, 'p xor q'], [5, 'not p']] as const) {
    const want = truthTable(P(formula), ['p', 'q']).rows.map((r) => (r.value ? 'T' : 'F'));
    assert.deepEqual(rows.map((r) => r[col]), want, formula);
  }
  assert.deepEqual(rows.map((r) => r[0] + r[1]), ['FF', 'FT', 'TF', 'TT']);
  const second = tableAfter(src, '| p | q | p implies q |').slice(2, 6);
  assert.deepEqual(second.map((r) => r.join('')), ['FFT', 'FTT', 'TFF', 'TTT']);
  assert.deepEqual(second.map((r) => r[2]), truthTable(P('p implies q')).rows.map((r) => (r.value ? 'T' : 'F')));
});

test('logic: the converse, inverse and contrapositive table says which are the same claim', () => {
  const rows = tableAfter(read('logic'), '| Name | Formula | Same as the original? |').slice(3);
  assert.equal(rows.length, 3);
  for (const [, formula, verdict] of rows) {
    const same = compare(P('p implies q'), P(formula.replaceAll('`', ''))).equivalent;
    assert.equal(/^Yes/.test(verdict), same, formula);
    assert.equal(/^No/.test(verdict), !same, formula);
  }
});

test('logic: the formulas the prose tells the learner to type do what it says', () => {
  const src = read('logic');
  const fenced = [...src.matchAll(/```text\n([\s\S]*?)```/g)].map((m) => m[1].trim());
  assert.deepEqual(fenced, ['((p implies q) and p) implies q', '((p implies q) and q) implies p', '(not p and q) or (p and not q)']);
  assert.ok(truthTable(P(fenced[0])).rows.every((r) => r.value), 'modus ponens: true on every row');
  assert.deepEqual(truthTable(P(fenced[1])).rows.filter((r) => !r.value).map((r) => r.env), [{ p: false, q: true }], 'false on one row: p false, q true');
  assert.ok(compare(P(fenced[2]), P('p xor q')).equivalent);
  assert.ok(compare(P('not p or q'), P('p implies q')).equivalent);
  assert.match(src, /stops at five variables, which is 32 rows/);
  assert.equal(2 ** 5, 32);
  assert.match(src, /twenty variables would be 1,048,576 rows/);
  assert.equal(2 ** 20, 1048576);
  // "Being even is necessary for being divisible by 4, and it isn't sufficient, as 6 shows."
  assert.ok([4, 8, 12, 100].every((n) => n % 2 === 0));
  assert.ok(6 % 2 === 0 && 6 % 4 !== 0);
});

test('logic: the quantifier samples print what the prose says they print', () => {
  const [, , third, fourth] = labsOf('logic');
  assert.equal(lab(third), 'False\nTrue\nTrue\nTrue\n');
  assert.equal(lab(fourth), 'True\nFalse\n', 'everyone has a drink they like, and no one drink suits everyone');
});

// ---- sets ----------------------------------------------------------------------------------------

test('sets: the numbers in the prose', () => {
  const src = read('sets-and-functions');
  assert.match(src, /among the first hundred numbers only ten are squares/);
  assert.equal(Array.from({ length: 100 }, (_, i) => i + 1).filter((n) => Number.isInteger(Math.sqrt(n))).length, 10);
  const squares = tableAfter(src, '| Number | 1 | 2 | 3 | 4 | 5 | 6 | ... |');
  assert.deepEqual(squares[2].slice(1, 7).map(Number), [1, 2, 3, 4, 5, 6].map((n) => n * n));
  assert.match(src, /2¹⁶ = 65,536/);
  assert.equal(2 ** 16, 65536);
  assert.match(src, /3 × 4 = 12 pairs/);
  assert.match(src, /A relation on a million elements has a trillion possible pairs/);
  assert.equal(1e6 * 1e6, 1e12);
  // "Is less than" on 1 to 4, as the prose lists it.
  const listed = /`\{(\(1, 2\)[^`]*)\}`/.exec(src)![1].match(/\((\d), (\d)\)/g)!;
  const want = [1, 2, 3, 4].flatMap((a) => [1, 2, 3, 4].filter((b) => a < b).map((b) => `(${a}, ${b})`));
  assert.deepEqual(listed, want);
  assert.match(read('sets-and-functions'), /A set has 10 elements[\s\S]*1,024/);
  assert.equal(2 ** 10, 1024);
});

test('sets: the samples print what the prose says', () => {
  const [ops, subsets, squares] = labsOf('sets-and-functions');
  assert.equal(lab(ops), '[1, 2, 3, 4, 5]\n[3, 4]\n[1, 2]\nTrue False\nTrue False\n2\n[0, 3, 6, 9, 12, 15, 18]\n');
  assert.match(lab(subsets), /^a 2\nb 4\nc 8\n/);
  assert.equal(lab(squares), 'True\nFalse\n9 9\n');
});

// ---- proof ---------------------------------------------------------------------------------------

test('proof: the numbers in the prose', () => {
  const src = read('proof');
  const first = [0, 1, 2, 3, 4, 5, 6, 7].map((n) => n * n + n + 41);
  assert.deepEqual(first, [41, 43, 47, 53, 61, 71, 83, 97]);
  for (const v of first) assert.ok(src.includes(String(v)));
  assert.equal(40 * 40 + 40 + 41, 1681);
  assert.equal(41 * 41, 1681);
  assert.match(src, /At `n = 40` it gives 1,681, which is 41 × 41/);
  // Review M1-05: MathWorld dates the conjecture to 1650, which is 82 years before 1732;
  // Sandifer's MAA column puts it in the 1630s and 1640s, "close to a hundred years". The
  // prose now says only what both support, so no exact count of years may come back.
  assert.match(src, /That's the best part of a century/);
  assert.doesNotMatch(src, /82 years/);
  assert.ok(1732 - 1650 > 75 && 1732 - 1630 <= 102);
  assert.match(src, /gives 3, 5, 17, 257 and 65,537 for `n` from 0 to 4/);
  assert.match(src, /4,294,967,297[\s\S]*641 × 6,700,417/);
  assert.equal(641n * 6700417n, 2n ** 32n + 1n);
  assert.match(src, /failed at their 41st case, their 6th, and somewhere past their 906 millionth/);
  assert.ok(906150257 > 906e6);
  assert.match(src, /`1 \+ 2 \+ 3 \+ 4 = 10`, and `4 × 5 \/ 2 = 10`/);
  // The induction step's algebra, checked at many k.
  for (let k = 1; k <= 500; k++) {
    assert.equal(k * (k + 1) / 2 + (k + 1), (k + 1) * (k / 2 + 1));
    assert.equal((k + 1) * (k / 2 + 1), (k + 1) * (k + 2) / 2);
  }
  // The contrapositive proof's algebra, and the square root of 2 argument's.
  for (let a = -50; a <= 50; a++) {
    assert.equal((2 * a + 1) ** 2, 2 * (2 * a * a + 2 * a) + 1);
    for (let b = -5; b <= 5; b++) assert.equal(2 * a + 1 + 2 * b + 1, 2 * (a + b + 1));
  }
  // Go deeper: 2k² ≥ (k + 1)² exactly when (k − 1)² ≥ 2.
  for (let k = 0; k <= 200; k++) assert.equal(2 * k * k >= (k + 1) ** 2, (k - 1) ** 2 >= 2);
  assert.equal(2 ** 4, 4 ** 2);
});

test('proof: the samples print what the prose says', () => {
  const [euler, recursion] = labsOf('proof');
  assert.equal(lab(euler), 'first failure at n = 40\n1681 is 41 x 41\n');
  assert.equal(lab(recursion), '5050 5050\n[0, 1, 1, 2, 3, 5, 8, 13, 21, 34, 55, 89]\nTrue\n');
  assert.match(read('proof'), /for 149 values and prints `True`/);
  assert.equal(Array.from({ length: 149 }, (_, i) => i + 1).length, [...Array(150).keys()].slice(1).length);
});

// ---- counting ------------------------------------------------------------------------------------

test('counting: the numbers in the prose', () => {
  const src = read('counting');
  assert.match(src, /\*\*4,294,967,296\*\*/);
  assert.equal((2n ** 32n).toLocaleString('en-GB'), '4,294,967,296');
  assert.ok(src.includes((2n ** 128n).toLocaleString('en-GB')), '2^128 written out');
  assert.match(src, /10 × 10 × 10 × 10 = 10,000/);
  assert.match(src, /8 × 7 × 6 = 336/);
  assert.match(src, /336 ÷ 6 = 56/);
  assert.equal(count({ n: 8, k: 3, ordered: true, repeats: false }), 336n);
  assert.equal(combinations(8, 3), 56n);
  assert.match(src, /9 × 10 × 10 × 10 = 9,000/);
  assert.match(src, /10 × 9 × 8 × 7 = 5,040/);
  assert.equal(count({ n: 10, k: 4, ordered: true, repeats: false }), 5040n);
  assert.match(src, /The first number has 68 digits/);
  assert.equal(String(factorial(52)).length, 68);
  assert.match(src, /26⁶ = 308,915,776/);
  assert.equal(26 ** 6, 308915776);
  assert.match(src, /26 × 25 × 24 × 23 × 22 × 21 = 165,765,600/);
  assert.equal(count({ n: 26, k: 6, ordered: true, repeats: false }), 165765600n);
  assert.match(src, /`C\(7, 3\) = 35`/);
  assert.equal(count({ n: 5, k: 3, ordered: false, repeats: true }), 35n);
  assert.equal(combinations(7, 3), 35n);
  // The London example: hair counts from 0 to 1,000,000 are 1,000,001 containers.
  assert.equal(pigeonhole(9_002_000, 1_000_001), 10);
  assert.equal(pigeonhole(367, 366), 2);
  assert.equal(pigeonhole(13, 12), 2);
  assert.equal(pigeonhole(70_000, 65_536), 2);
  assert.equal(18 + 15 - 30, 3);
  // Review M1-03: the sentence is in RFC 760 (January 1980) as well as RFC 791 (September
  // 1981), so "written in 1981" was wrong. February 2011 is 31 years from the first and
  // 29 from the second, and the prose says "about thirty" for both.
  assert.equal(Math.round(((2011 - 1981) * 12 + (2 - 9)) / 12), 29);
  assert.equal(Math.round(((2011 - 1980) * 12 + (2 - 1)) / 12), 31);
  const counting = read('counting');
  assert.doesNotMatch(counting, /written in 1981|nearly thirty years/);
  assert.match(counting, /January 1980 version, RFC 760/);
});

test('counting: the samples print what the prose says', () => {
  const [listing, formulas, overlap] = labsOf('counting');
  assert.match(lab(listing), /^60 60\n.*\n10 10\n/);
  const out = lab(formulas).split('\n');
  assert.equal(out[0], String(factorial(52)));
  assert.equal(out[1], '2598960');
  assert.equal(out[2], '56 56');
  assert.equal(out[3], '1024 1024');
  assert.equal(lab(overlap), '50 33 20\n103\n16 10 6\n3\n74\n74\n');
});

// ---- modular arithmetic ----------------------------------------------------------------------------

test('modular: the numbers in the prose', () => {
  const src = read('modular-arithmetic');
  assert.match(src, /2¹⁰ = 1,024 values/);
  assert.match(src, /1,024 weeks is 7,168 days, about 19\.6 years/);
  assert.equal(1024 * 7, 7168);
  assert.equal((7168 / 365.25).toFixed(1), '19.6');
  assert.match(src, /lands in November 2038/);
  assert.equal(new Date(Date.UTC(1980, 0, 6) + 3 * 7168 * 86_400_000).toISOString().slice(0, 7), '2038-11');
  assert.match(src, /7 × 15 = 105 = 4 × 26 \+ 1/);
  assert.equal(inverse(7n, 26n), 15n);
  assert.match(src, /2 × 3 and 2 × 16 both land on 6 mod 26/);
  assert.equal(mod(2n * 16n, 26n), 6n);
  assert.match(src, /The number itself has 1,713 digits/);
  assert.equal(String(7n ** 2026n).length, 1713);
  assert.match(src, /it takes 11 rounds, where multiplying one at a time would take 2,025/);
  assert.equal(modPow(7n, 2026n, 10n).steps.length, 11);
  assert.match(src, /is a number with 617 digits/);
  assert.equal(String(2n ** 2048n - 1n).length, 617);
  assert.equal(String(2n ** 2047n).length, 617);
  assert.match(src, /`7 × 15 − 26 × 4 = 1`/);
  assert.equal(7 * 15 - 26 * 4, 1);
  assert.equal(mod(-7n, 3n), 2n);
  assert.equal(mod(-3n, 8n), 5n);
  assert.equal(((-3 % 8) + 8) % 8, 5);
  assert.equal(-3 % 8, -3);
  assert.equal(mod(123456789n * 987654321n, 10n), 9n);
  assert.equal(mod(1030n, 1024n), 6n);
  assert.equal(inverse(9n, 26n), 3n);
  assert.equal(inverse(13n, 26n), null);
  assert.equal(inverse(4n, 26n), null);
  assert.equal(mod(255n + 1n, 256n), 0n);
  // The toy key exchange in Go deeper.
  assert.match(src, /`5⁶ mod 23 = 8`[\s\S]*`5¹⁵ mod 23 = 19`[\s\S]*`19⁶ mod 23 = 2`[\s\S]*`8¹⁵ mod 23 = 2`/);
  assert.equal(modPow(5n, 6n, 23n).value, 8n);
  assert.equal(modPow(5n, 15n, 23n).value, 19n);
  assert.equal(modPow(19n, 6n, 23n).value, 2n);
  assert.equal(modPow(8n, 15n, 23n).value, 2n);
  assert.equal(modPow(5n, 90n, 23n).value, 2n);
  assert.match(src, /`2¹⁴ mod 15` is 4, not 1/);
  assert.equal(modPow(2n, 14n, 15n).value, 4n);
});

test('modular: the samples print what the prose says', () => {
  const [remainders, reduce, euclid, powers] = labsOf('modular-arithmetic');
  assert.match(lab(remainders), /^2 2 0\n1\n1023 0 1\nweek 1023 is broadcast as 1023\nweek 1024 is broadcast as 0\nweek 2047 is broadcast as 1023\nweek 2048 is broadcast as 0\nweek 2400 is broadcast as 352\n$/);
  const r = lab(reduce).split('\n');
  assert.equal(r[0], r[2], 'reducing first gives the same remainder');
  assert.equal(r[0], String((1000003n * 999983n) % 7n));
  assert.equal(r[3].split(' ')[0], r[3].split(' ')[1]);
  assert.match(lab(euclid), /^1071 = 2 x 462 \+ 147\n462 = 3 x 147 \+ 21\n147 = 7 x 21 \+ 0\n21\n[\s\S]*\n1\n[\s\S]*\n2\n$/);
  assert.equal(lab(powers), '9\n9\n1713\n');
  assert.equal(runPython('print(pow(7, -1, 26))').stdout.trim(), '15');
});

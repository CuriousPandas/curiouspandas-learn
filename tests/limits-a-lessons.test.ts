// What the five models-of-computation lessons state, run for real. Every code sample goes
// through real Python and through the lab and must print the same. Every table and every
// number in the prose is computed again here from the engines, because a figure that drifts
// from its source is a false statement to a learner. Fails rather than skips without Python.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PyProgram } from '../src/lib/py/vm.ts';
import { determinise, kthFromEnd, runDfa, runNfa, targetById } from '../src/lib/limits/automata.ts';
import { python, runPython } from './helpers/python.ts';
import { TRACKS } from '../src/data/tracks.ts';

python();

const LESSONS = ['finite-automata', 'regex-engine', 'grammars', 'turing-machines', 'lambda-calculus'];
const read = (slug: string) => readFileSync(`src/content/lessons/limits/${slug}.mdx`, 'utf8');
const labsOf = (slug: string) => [...read(slug).matchAll(/code=\{`([\s\S]*?)`\}/g)].map((m) => m[1]);
const lab = (code: string) => {
  const p = new PyProgram(code);
  p.run();
  assert.equal(p.status, 'done', `${p.error?.type}: ${p.error?.message}\n${code}`);
  return p.stdout;
};
const BUILDS_ON: Record<string, string> = {
  'finite-automata': '[math/sets-and-functions]',
  'regex-engine': '[limits/finite-automata]',
  grammars: '[limits/regex-engine]',
  'turing-machines': '[limits/grammars]',
  'lambda-calculus': '[limits/turing-machines]',
};
const QUIZ_PREFIX: Record<string, string> = { 'finite-automata': 'limits-fa', 'regex-engine': 'limits-regex', grammars: 'limits-grammar', 'turing-machines': 'limits-tm', 'lambda-calculus': 'limits-lambda' };

for (const slug of LESSONS) {
  const src = read(slug);

  test(`${slug}: every code-lab sample prints the same in the lab and in real Python`, () => {
    const samples = labsOf(slug);
    assert.ok(samples.length >= 1 || /<CodeLab mission="/.test(src), `${slug} has no code lab`);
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

  test(`${slug}: the title is the one in tracks.ts, the lesson is marked ready, and builds_on is the plan's`, () => {
    const plan = TRACKS.find((t) => t.id === 'limits')!.lessons.find((l) => l.slug === slug)!;
    assert.equal(plan.status, 'ready');
    assert.equal(/^title: (.*)$/m.exec(src)![1].replace(/^"|"$/g, ''), plan.title);
    assert.equal(/^builds_on: (\[.*\])$/m.exec(src)![1], BUILDS_ON[slug]);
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

  test(`${slug}: quiz ids are unique and named for the lesson`, () => {
    const ids = [...src.matchAll(/<Quiz\s+id="([^"]+)"/g)].map((m) => m[1]);
    assert.equal(new Set(ids).size, ids.length);
    ids.forEach((id, i) => assert.equal(id, `${QUIZ_PREFIX[slug]}-${i + 1}`));
  });
}

test('no quiz depends on a Go deeper section: the words those sections introduce appear in no quiz', () => {
  for (const slug of LESSONS) {
    const quizzes = [...read(slug).matchAll(/<Quiz[\s\S]*?\/>/g)].map((m) => m[0]).join('\n');
    assert.doesNotMatch(quizzes, /5-tuple|Myhill|Nerode|transducer|Mealy|Moore|closed under|complement|ε|pumping|lemma|Kleene|Thompson|4-tuple|Catalan|leftmost|\bLL\b|\bLR\b|linear bounded|inherently|7-tuple|nondeterministic|Shannon|combinator|alpha conversion|bPAIRb|bPREDb|typed/i, slug);
  }
});

// ---- A markdown table in a lesson, as rows of cells ---------------------------------------------

export const tableAfter = (src: string, heading: string): string[][] => {
  const at = src.indexOf(heading);
  assert.ok(at >= 0, `no table headed ${heading}`);
  const lines = src.slice(at).split('\n');
  const end = lines.findIndex((l) => !l.startsWith('|'));
  return lines.slice(0, end < 0 ? lines.length : end).map((l) => l.split('|').slice(1, -1).map((c) => c.trim()));
};

// ---- finite-automata ------------------------------------------------------------------------------

test('finite-automata: the opening quotation lists eleven states', () => {
  const src = read('finite-automata');
  const quoted = /The states are: ([^"]*?)\."/.exec(src)![1];
  const names = quoted.replace('and the fictional state ', '').split(', ');
  assert.equal(names.length, 11);
  assert.match(src, /That's eleven states\./);
  assert.match(src, /follows a diagram of eleven states/);
});

test('finite-automata: the even-ones table and the first program are the lab\'s machine under other names', () => {
  const src = read('finite-automata');
  const rows = tableAfter(src, '| In state | Read 0, go to | Read 1, go to |').slice(2);
  assert.deepEqual(rows, [['even (start, accepts)', 'even', 'odd'], ['odd', 'odd', 'even']]);
  const m = targetById('even-ones')!.machine;
  const name = (s: string) => (s === 'q0' ? 'even' : 'odd');
  assert.deepEqual(['q0', 'q1'].map((s) => [name(m.next[s]['0']), name(m.next[s]['1'])]), rows.map((r) => r.slice(1)));
  const [first] = labsOf('finite-automata');
  const r = runDfa(m, '10110');
  assert.equal(lab(first), [...'10110'].map((c, i) => `${c} ${name(r.path[i + 1])}\n`).join('') + 'rejected\n');
  assert.match(src, /`10110` has three 1s, so the machine ends in `odd` and rejects it/);
  assert.equal([...'10110'].filter((c) => c === '1').length, 3);
});

test('finite-automata: the set-tracking program prints the sets the engine computes', () => {
  const [, second] = labsOf('finite-automata');
  const r = runNfa(kthFromEnd(3), '0110');
  const want = [...'0110'].map((c, i) => `${c} [${r.sets[i + 1].map((s) => `'${s}'`).join(', ')}]\n`).join('') + 'accepted\n';
  assert.equal(lab(second), want);
  assert.equal(r.accepted, true);
  assert.equal('0110'.at(-3), '1');
});

test('finite-automata: the table of guessing against ordinary machines is computed', () => {
  const rows = tableAfter(read('finite-automata'), '| Position from the end | Guessing machine | Ordinary machine |').slice(2);
  assert.deepEqual(rows.map((r) => r[0]), ['2nd', '3rd', '4th', '5th']);
  rows.forEach((r, i) => {
    const n = kthFromEnd(i + 2);
    assert.equal(r[1], `${n.states.length} states`);
    assert.equal(r[2], `${determinise(n).dfa.states.length} states`);
  });
  assert.match(read('finite-automata'), /2 × 2 × 2 × 2 × 2 = 32/);
});

test('finite-automata: the TCP program follows Figure 5 and stops where its table has no move', () => {
  const [, , third] = labsOf('finite-automata');
  const out = lab(third);
  assert.equal(out, 'active OPEN -> SYN-SENT\nrcv SYN,ACK -> ESTABLISHED\nCLOSE -> FIN-WAIT-1\nrcv ACK of FIN -> FIN-WAIT-2\nrcv FIN -> TIME-WAIT\ntimeout -> CLOSED\n\nactive OPEN -> SYN-SENT\nthis table has no move for rcv FIN in SYN-SENT\n');
  // Every state the program names is one of the eleven the standard lists.
  const src = read('finite-automata');
  const eleven = /The states are: ([^"]*?)\."/.exec(src)![1].replace('and the fictional state ', '').split(', ');
  const named = new Set([...third.matchAll(/\("([A-Z0-9-]+)", "[^"]+"\): "([A-Z0-9-]+)"/g)].flatMap((m) => [m[1], m[2]]));
  assert.equal(named.size, 6);
  for (const s of named) assert.ok(eleven.includes(s), s);
});

test('finite-automata: the other numbers in the prose', () => {
  const src = read('finite-automata');
  assert.match(src, /3 × 3 = 9 such pairs/);
  assert.match(src, /2⁶⁴ states, which is 18,446,744,073,709,551,616/);
  assert.equal((2n ** 64n).toLocaleString('en-GB'), '18,446,744,073,709,551,616');
  assert.match(src, /at most 1,024 states/);
  assert.equal(2 ** 10, 1024);
  assert.match(src, /at most 8 states and an alphabet of two symbols/);
});

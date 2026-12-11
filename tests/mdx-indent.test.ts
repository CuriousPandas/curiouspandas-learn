// Original failure: every code lab on the site showed Python indented by 2, 6
// and 10 spaces where the lesson's source says 4, 8 and 12. The MDX compiler
// strips up to two leading spaces from each continuation line of a prop, and
// does it inside template literals too. The code still ran, so no test and no
// browser check noticed for months. src/lib/mdx-indent.ts protects the
// indentation before the compiler runs; these tests hold it to that against the
// real compiler and every lesson on the site.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, globSync } from 'node:fs';
import { mdxToJs } from 'satteri';
import { keepTemplateIndent } from '../src/lib/mdx-indent.ts';

const compile = async (mdx: string) => (await mdxToJs(mdx)).code as string;
/** Undo the escapes the transform writes, and only those: at the start of a line. */
const cooked = (js: string) => js.replace(/^(?:\\x20|\\t)+/gm, (m) => m.replaceAll('\\x20', ' ').replaceAll('\\t', '\t'));
const body = (file: string) => readFileSync(file, 'utf8').replace(/\r\n/g, '\n').replace(/^---\n[\s\S]*?\n---\n/, '');
const literals = (mdx: string) => [...mdx.matchAll(/\w+=\{`((?:\\[\s\S]|[^`\\])*)`\}/g)].map((m) => m[1]);

const SAMPLE = 'Text\n\n<CodeLab code={`def f():\n    if True:\n        return 1\n  two\n\ttab`} />\n';

test('the compiler really does strip indentation, so the transform is still needed', async () => {
  // If this fails after an upgrade, the compiler has stopped stripping and the
  // transform in astro.config.mjs can probably go. Check a built page first.
  const js = await compile(SAMPLE);
  assert.ok(js.includes('def f():\n  if True:\n      return 1\ntwo\ntab'), js);
});

test('a protected literal reaches the compiled page with its indentation intact', async () => {
  const js = await compile(keepTemplateIndent(SAMPLE));
  assert.ok(cooked(js).includes('def f():\n    if True:\n        return 1\n  two\n\ttab'), js);
});

test('the transform changes leading whitespace inside prop literals and nothing else', () => {
  const k = keepTemplateIndent;
  assert.equal(k('<A code={`a\n  b`} />'), '<A code={`a\n\\x20\\x20b`} />');
  // Two props on one tag, the second opening on the line the first closes on.
  assert.equal(k('<A x={`a\n b`} y={`c\n d`} />'), '<A x={`a\n\\x20b`} y={`c\n\\x20d`} />');
  // An escaped backtick does not end the literal.
  assert.equal(k('<A x={`a \\` b\n c`} />'), '<A x={`a \\` b\n\\x20c`} />');
  // Prose, indented Markdown and fenced code are not props and stay as written.
  const plain = 'Some `inline` text.\n\n    indented\n\n```jsx\n<A x={`a\n  b`} />\n```\n\n- item\n  more\n';
  assert.equal(k(plain), plain);
  // Blank lines and line count are untouched, so error line numbers stay right.
  const blank = '<A x={`a\n\n    b\n`} />\nafter\n';
  assert.equal(k(blank).split('\n').length, blank.split('\n').length);
  assert.equal(k('<A x={`a\r\n  b`} />'), '<A x={`a\r\n\\x20\\x20b`} />');
});

test('what the transform cannot do safely stops the build instead of guessing', () => {
  assert.throws(() => keepTemplateIndent('<A x={`a ${b}\n c`} />', 'lesson.mdx'), /lesson\.mdx.*not supported/);
  assert.throws(() => keepTemplateIndent('<A x={`a\n b', 'lesson.mdx'), /lesson\.mdx.*never closed/);
  // The text "${" in a sample is written escaped, and that is fine.
  assert.equal(keepTemplateIndent('<A x={`echo \\${HOME}\n  x`} />'), '<A x={`echo \\${HOME}\n\\x20\\x20x`} />');
});

test('every multi-line prop in every lesson compiles with the indentation its source has', async () => {
  const files = globSync('src/content/lessons/**/*.mdx');
  let seen = 0, indented = 0;
  for (const file of files) {
    const mdx = body(file);
    const want = literals(mdx).filter((l) => l.includes('\n'));
    if (!want.length) continue;
    const js = cooked(await compile(keepTemplateIndent(mdx, file)));
    for (const l of want) {
      seen++;
      if (/\n[ \t]/.test(l)) indented++;
      assert.ok(js.includes(l), `${file}: a prop lost its indentation. Source has:\n${l.slice(0, 300)}`);
    }
  }
  // A pattern that silently matched nothing would pass every assertion above.
  assert.ok(seen > 150 && indented > 100, `only ${seen} literals found, ${indented} of them indented`);
});

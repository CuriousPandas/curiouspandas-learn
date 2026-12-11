/**
 * Keeps the indentation of multi-line template literals in MDX props.
 *
 * The MDX compiler strips up to two leading spaces, or a leading tab, from
 * every continuation line of a JSX attribute expression. It does that to the
 * inside of a template literal too, so
 *
 *     <CodeLab code={`def f():
 *         return 1`} />
 *
 * reached the page as "def f():\n  return 1". Every code lab on the site showed
 * Python indented by 2, then 6, then 10. It still ran, because the shift was
 * the same on every line, which is why nothing caught it. A sample indented by
 * two spaces (YAML, JSON, most JavaScript) would have been flattened outright.
 *
 * The lost spaces can't be put back afterwards: " x" and "  x" both arrive as
 * "x". So this runs on the source before the compiler sees it, and rewrites
 * each leading space inside such a literal as the escape \x20 (a tab as \t).
 * The literal's value is unchanged and there is no whitespace left to strip.
 * All of the leading whitespace is escaped, not only the first two characters,
 * so a compiler that strips a different amount changes nothing.
 *
 * Line count is preserved, so compile errors still point at the right line.
 */
export function keepTemplateIndent(source: string, file = 'MDX source'): string {
  let out = '';
  let i = 0;
  // The marker that opened the fenced code block we are inside, if any. A
  // lesson that teaches JSX may show ={` in a fence, where it is only text.
  let fence: string | null = null;
  while (i < source.length) {
    const eol = source.indexOf('\n', i);
    const end = eol === -1 ? source.length : eol + 1;
    const line = source.slice(i, end);
    const mark = /^\s*(`{3,}|~{3,})/.exec(line)?.[1];
    if (fence) {
      if (mark && mark[0] === fence[0] && mark.length >= fence.length && line.trim() === mark) fence = null;
      out += line; i = end; continue;
    }
    if (mark) { fence = mark; out += line; i = end; continue; }
    const at = line.indexOf('={`');
    if (at === -1) { out += line; i = end; continue; }

    let j = i + at + 3;
    out += source.slice(i, j);
    for (;;) {
      if (j >= source.length) throw new Error(`${file}: a template literal opened with ={\` is never closed.`);
      const c = source[j];
      // An escaped character, which includes \` and \${, is copied as it is.
      if (c === '\\') { out += source.slice(j, j + 2); j += 2; continue; }
      if (c === '`') { out += c; j++; break; }
      // Finding the end of a literal that has ${...} in it needs a JavaScript
      // parser, since the expression can hold more backticks. No lesson uses
      // one. Guessing would corrupt the lesson quietly, so stop the build.
      if (c === '$' && source[j + 1] === '{') {
        throw new Error(`${file}: \${...} inside a ={\`...\`} prop is not supported by src/lib/mdx-indent.ts. Write \\\${ if the text itself needs a dollar and a brace.`);
      }
      if (c === '\n') {
        out += c; j++;
        while (source[j] === ' ' || source[j] === '\t') { out += source[j] === ' ' ? '\\x20' : '\\t'; j++; }
        continue;
      }
      out += c; j++;
    }
    // Whatever follows the literal on its last line is looked at again from
    // here, so a second prop on the same line is handled too.
    i = j;
  }
  return out;
}

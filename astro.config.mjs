import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import { keepTemplateIndent } from './src/lib/mdx-indent.ts';

export default defineConfig({
  site: 'https://learn.curiouspandas.dev',
  integrations: [mdx()],
  // Static output only. There is no server to scale, secure or pay for - the
  // learner's browser does all the work. See src/pages/about/index.astro.
  output: 'static',
  trailingSlash: 'always',
  build: { format: 'directory' },
  // Astro's dev toolbar injects its own UI; the site check reads the page's
  // visible text, and the toolbar's text would be counted as ours.
  devToolbar: { enabled: false },
  // Astro's default github-dark draws comments at 3:1, below WCAG AA, and the
  // comments are where the lessons put "leave this running in another terminal".
  markdown: { shikiConfig: { theme: 'github-dark-default' } },
  // The MDX compiler strips leading spaces inside multi-line template literals
  // in props, which shifted every code lab's indentation. This rewrites them
  // before the compiler runs; src/lib/mdx-indent.ts has the whole story. It
  // must see the file before the MDX plugin does: if it ran after, it would be
  // handed compiled JavaScript and do nothing, and tests/mdx-indent.test.ts and
  // the site check's indentation assertion are what would notice.
  vite: {
    plugins: [{
      name: 'curiouspandas:keep-template-indent',
      enforce: 'pre',
      transform: {
        filter: { id: /\.mdx$/ },
        handler(code, id) {
          const kept = keepTemplateIndent(code, id);
          return kept === code ? null : { code: kept, map: null };
        },
      },
    }],
  },
  // Removed lessons keep their URL alive, so a bookmark or a link someone shared
  // lands on the lesson that absorbed it instead of the 404 panda. Progress
  // follows separately, through src/lib/progress-renames.ts.
  redirects: {
    '/learn/frontiers/agents': '/learn/agents/what-is-an-agent/',
  },
});

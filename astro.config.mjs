import { defineConfig } from 'astro/config';

// Published on GitHub Pages as a project site: https://basilliy.github.io/versalo-landing/
export default defineConfig({
  site: 'https://basilliy.github.io',
  base: '/versalo-landing',
  trailingSlash: 'always',
  compressHTML: true,
  build: {
    // One HTML response, no render-blocking stylesheet request.
    inlineStylesheets: 'always',
  },
});

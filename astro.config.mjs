// @ts-check
import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import sitemap from '@astrojs/sitemap';
import { unified } from '@astrojs/markdown-remark';
import { docsPlugin, docsShikiTransformer } from './src/plugins/docs.mjs';
import { SITE } from './src/lib/site.mjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));

export { SITE };

/** 代码高亮：浅/深双主题，具体配色由 CSS 变量与 data-theme 联动 */
const shikiConfig = {
  themes: {
    light: 'github-light-default',
    dark: 'github-dark-default',
  },
  wrap: false,
  transformers: [docsShikiTransformer()],
  // Shiki 无 grit 语法（官方站点亦不高亮），降级为纯文本
  langAlias: { grit: 'text', gritql: 'text' },
  langs: ['bash', 'shell', 'sh', 'json', 'jsonc', 'json5', 'js', 'jsx', 'ts', 'tsx', 'css', 'html', 'markdown', 'yaml', 'toml', 'ini', 'diff', 'text', 'vue'],
};


/**
 * 旧地址重定向：映射照搬上游 manual-redirects.ts（站内不再提供单独译文的路径）。
 * 目标落到上游站点的（规则/操作详情页、以及 `#rule-sources` 等锚点）直接写绝对地址，
 * 其余指向本站新结构下的对应页面。
 */
const LANGS = ['javascript', 'css', 'json', 'graphql', 'html', 'markdown', 'yaml'];
const UPSTREAM = 'https://biomejs.dev';
const redirects = {
  '/reference/reporters': '/reference/cli/#reporter-flags',
  '/internals/credits': '/internals/people-and-credits/',
  '/guides/editors/first-party-extensions': '/configuration/editors/',
  '/guides/editors/third-party-extensions': '/configuration/editors/#other-editors',
  '/editors/introduction': '/reference/language-server/',
  '/editors/first-party-extensions': '/configuration/editors/',
  '/editors/third-party-extensions': '/configuration/editors/#other-editors',
  '/guides/editors/create-an-extension': '/reference/language-server/',
  '/guides/editors/create-a-extension': '/reference/language-server/',
  '/editors/create-an-extension': '/reference/language-server/',
  '/guides/getting-started': '/installation/quick-start/',
  '/guides/manual-installation': '/installation/install-biome/',
  '/guides/migrate-eslint-prettier': '/installation/migrate-from-other-tools/',
  '/installation/migrate-eslint-prettier': '/installation/migrate-from-other-tools/',
  '/guides/upgrade-to-biome-v2': '/installation/upgrade-to-biome-v2/',
  '/guides/configure-biome': '/configuration/configure-biome/',
  '/guides/integrate-in-vcs': '/configuration/integrate-with-vcs/',
  '/guides/big-projects': '/configuration/big-projects/',
  '/internals/language-support': '/introduction/language-support/',
  '/formatter': '/guides/formatter/',
  '/formatter/option-philosophy': '/guides/formatter/#why-biome-has-few-options',
  '/formatter/differences-with-prettier': '/introduction/comparison-with-other-tools/#formatting-differences',
  '/linter': '/guides/linter/',
  '/linter/plugins': '/guides/plugins/',
  '/assist': '/guides/assist/',
  '/analyzer': '/guides/linter/',
  '/analyzer/import-sorting': '/guides/assist/#sort-imports',
  '/analyzer/suppressions': '/guides/suppressions/',
  '/guides/investigate-slowness': '/guides/troubleshooting/',
  '/community-plugins': '/guides/plugins/#community-plugins',
  '/recipes/continuous-integration': '/configuration/continuous-integration/',
  '/recipes/git-hooks': '/configuration/integrate-with-vcs/#run-biome-in-git-hooks',
  '/recipes/renovate': '/installation/upgrade-biome/#automate-upgrades',
  '/internals/versioning': '/installation/upgrade-biome/#versioning',
  '/linter/rules': `${UPSTREAM}/linter/rules/`,
  '/assist/actions': `${UPSTREAM}/assist/actions/`,
  '/linter/rules-sources': `${UPSTREAM}/linter/rules/#rule-sources`,
  '/assist/rules-sources': `${UPSTREAM}/assist/actions/#action-sources`,
  ...Object.fromEntries(LANGS.flatMap((lang) => [
    [`/linter/${lang}/rules`, `${UPSTREAM}/linter/rules/#${lang}`],
    [`/linter/${lang}/sources`, `${UPSTREAM}/linter/rules/#rule-sources`],
    [`/assist/${lang}/actions`, ['markdown', 'yaml'].includes(lang) ? `${UPSTREAM}/assist/actions/` : `${UPSTREAM}/assist/actions/#${lang}`],
    [`/assist/${lang}/sources`, `${UPSTREAM}/assist/actions/#action-sources`],
  ])),
};

export default defineConfig({
  site: SITE,
  trailingSlash: 'ignore',
  output: 'static',
  redirects,
  integrations: [
    mdx({
      extendMarkdownConfig: true,
      shikiConfig,
    }),
    sitemap({
      filter: (p) => !p.endsWith('/404/'),
    }),
  ],
  markdown: {
    shikiConfig,
    processor: unified({
      remarkPlugins: [docsPlugin],
      rehypePlugins: [],
      smartypants: false,
      gfm: true,
    }),
  },
  vite: {
    resolve: {
      alias: { '@': path.join(root, 'src') },
    },
  },
});

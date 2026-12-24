// 构建期管线模块：不做 JS 类型检查（tsconfig checkJs=false），入口类型由调用方保证
/**
 * 侧栏信息架构：分组与顺序照搬官方站的文档结构（规则详情页除外），
 * 标题在构建期取每篇译文自己的 frontmatter.title，避免两处维护。
 */

/** @type {{title: string, tone?: string, ids: string[]}[]} */
export const GROUPS = [
  {
    title: '简介',
    ids: [
      'introduction/why-biome',
      'introduction/comparison-with-other-tools',
      'introduction/language-support',
    ],
  },
  {
    title: '安装',
    ids: [
      'installation/quick-start',
      'installation/install-biome',
      'installation/migrate-from-other-tools',
      'installation/upgrade-biome',
      'installation/upgrade-to-biome-v2',
    ],
  },
  {
    title: '配置',
    ids: [
      'configuration/configure-biome',
      'configuration/editors',
      'configuration/integrate-with-vcs',
      'configuration/continuous-integration',
      'configuration/big-projects',
    ],
  },
  {
    title: '使用指南',
    ids: [
      'guides/formatter',
      'guides/linter',
      'guides/assist',
      'guides/suppressions',
      'guides/plugins',
      'guides/publish-packages',
      'guides/troubleshooting',
    ],
  },
  {
    title: '规则与操作',
    ids: [
      'linter/domains',
    ],
  },
  {
    title: '参考文档',
    ids: [
      'reference/configuration',
      'reference/cli',
      'reference/diagnostics',
      'reference/environment-variables',
      'reference/gritql',
      'reference/javascript-plugins',
      'reference/vscode',
      'reference/zed',
      'reference/language-server',
      'reference/daemon',
    ],
  },
  {
    title: '配方',
    ids: [
      'recipes/gritql-plugins',
      'recipes/badges',
    ],
  },
  {
    title: '项目内部',
    ids: [
      'internals/philosophy',
      'internals/architecture',
      'internals/people-and-credits',
    ],
  },
];

/** entry.id → 站内路径 */
export function routeOf(id) {
  const clean = id.replace(/^404$/, '404');
  if (clean.endsWith('/index')) return '/' + clean.slice(0, -6) + '/';
  return '/' + clean + '/';
}

/** 扁平顺序（上一篇/下一篇用） */
export const ORDER = GROUPS.flatMap(g => g.ids);

/** @param {string} id */
export function groupOf(id) {
  return GROUPS.find(g => g.ids.includes(id))?.title ?? '文档';
}

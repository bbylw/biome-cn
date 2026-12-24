/**
 * pull-docs.mjs — 拉取 biomejs/website 最新英文文档到 pipeline/en，并写 manifest.json / source.json
 *
 * 旧版走 GitHub API（匿名每小时 60 次，CI 与本地都容易撞限速），改为 shallow sparse clone：
 * 只检出文档、组件与元数据目录，随后复制需要的文档。也可用 WEBSITE_DIR 指向已有的本地克隆。
 * 说明：所有路径相对脚本所在目录，任意 cwd 下都可运行。
 */
import { mkdirSync, writeFileSync, readFileSync, readdirSync, statSync, cpSync, rmSync, mkdtempSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = 'https://github.com/biomejs/website.git';
const DOCS_EN = 'src/content/docs/en';

/** 这些文档单独处理或不在站内收录范围内 */
const drop = (rel) =>
  rel === '404.md' || rel === 'index.mdx' ||
  rel.includes('/rules/') || rel.includes('/actions/') || rel.includes('/schemas/') ||
  rel.includes('changelog') || rel.endsWith('/sources.mdx') || rel.endsWith('/rules.mdx');

let work;
let cleanup = false;
if (process.env.WEBSITE_DIR && existsSync(path.join(process.env.WEBSITE_DIR, DOCS_EN))) {
  work = process.env.WEBSITE_DIR;
} else {
  work = mkdtempSync(path.join(os.tmpdir(), 'biome-website-'));
  cleanup = true;
  execFileSync('git', ['clone', '--depth', '1', '--filter=blob:none', '--sparse', REPO, work], { stdio: 'inherit' });
  execFileSync('git', ['-C', work, 'sparse-checkout', 'set', DOCS_EN, 'src/components', 'src/content'], { stdio: 'inherit' });
}

try {
  const docsRoot = path.join(work, DOCS_EN);
  const walk = (dir, prefix = '') => {
    const out = [];
    for (const name of readdirSync(dir)) {
      const full = path.join(dir, name);
      const rel = prefix ? `${prefix}/${name}` : name;
      if (statSync(full).isDirectory()) out.push(...walk(full, rel));
      else if (/\.mdx?$/.test(name) && !drop(rel)) out.push({ rel, full, size: statSync(full).size });
    }
    return out;
  };
  const files = walk(docsRoot).sort((a, b) => a.rel.localeCompare(b.rel));

  const enDir = path.join(HERE, 'en');
  rmSync(enDir, { recursive: true, force: true });
  for (const f of files) {
    const dest = path.join(enDir, f.rel);
    mkdirSync(path.dirname(dest), { recursive: true });
    cpSync(f.full, dest);
  }

  // 组件/数据目录在预处理阶段读取，先复制一份到 meta/，避免后续重复请求网络
  const metaDir = path.join(HERE, 'meta');
  mkdirSync(metaDir, { recursive: true });
  for (const rel of ['src/content/team.json', 'src/content/plugins.yaml']) {
    const from = path.join(work, rel);
    if (existsSync(from)) cpSync(from, path.join(metaDir, path.basename(rel)));
  }

  const manifest = files.map(f => ({ path: `${DOCS_EN}/${f.rel}`, rel: f.rel, size: f.size }));
  writeFileSync(path.join(HERE, 'manifest.json'), JSON.stringify(manifest, null, 1) + '\n');

  let commit = '';
  let date = '';
  try {
    commit = execFileSync('git', ['-C', work, 'log', '-1', '--format=%H'], { encoding: 'utf8' }).trim();
    date = execFileSync('git', ['-C', work, 'log', '-1', '--format=%cI'], { encoding: 'utf8' }).trim();
  } catch { /* 不是 git 仓库时留空 */ }
  writeFileSync(path.join(HERE, 'source.json'), JSON.stringify({ repo: 'biomejs/website', commit, date, fetchedAt: new Date().toISOString() }, null, 2) + '\n');

  console.log(`docs=${files.length} bytes=${files.reduce((a, b) => a + b.size, 0)}`);
  console.log(`upstream=${commit.slice(0, 7) || 'unknown'} (${date || 'unknown'})`);
  console.log(manifest.map(m => `${m.rel}  ${m.size}`).join('\n'));
} finally {
  if (cleanup) rmSync(work, { recursive: true, force: true });
}

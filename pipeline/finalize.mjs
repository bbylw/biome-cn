/**
 * finalize.mjs — 校验译文 → 注入 MDX 组件 import → 落到 biome-cn/src/content/docs
 *
 * 用法：
 *   node pipeline/finalize.mjs            # 写入已翻译的文档并报告问题
 *   node pipeline/finalize.mjs --prune    # 同时删除新结构之外的历史文档
 *
 * 校验规则见 pipeline/lib.mjs 顶部说明；校验失败的篇目仍会写入，但退出码为 1。
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, unlinkSync, rmdirSync } from 'node:fs';
import path from 'node:path';
import { EN, ZH, DEST, manifest, SKIP, rels, verify, render, BIOME_VERSION } from './lib.mjs';

/* ---------- assemble ---------- */

function loadZh(rel) {
  const direct = path.join(ZH, rel);
  if (existsSync(direct)) return readFileSync(direct, 'utf8');
  const parts = [];
  for (let k = 1; k <= 9; k++) {
    const p = path.join(ZH, '_split', `${rel}.part${k}.mdx`);
    if (existsSync(p)) parts.push(readFileSync(p, 'utf8'));
  }
  if (!parts.length) return null;
  return parts.map((p, i) => (i === 0 ? p : p.replace(/^\s+/, '').replace(/\s+$/, ''))).join('\n\n');
}

const problems = [];
const warns = [];
let written = 0;
const expected = new Set();

for (const rel of rels) {
  const enText = readFileSync(path.join(EN, rel), 'utf8');
  const zhRaw = loadZh(rel);
  if (!zhRaw) { problems.push(`${rel}: 缺译文`); continue; }
  const v = verify(rel, enText, zhRaw);
  problems.push(...v.problems);
  warns.push(...v.warns);

  const outName = rel.replace(/\.md$/, '.mdx');
  expected.add(outName);
  const out = render(rel, zhRaw);
  const dest = path.join(DEST, outName);
  mkdirSync(path.dirname(dest), { recursive: true });
  writeFileSync(dest, out, 'utf8');
  written++;
}

if (process.argv.includes('--prune')) {
  const walk = (dir, prefix = '') => {
    let entries = [];
    try { entries = readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const full = path.join(dir, e.name);
      const rel = prefix ? `${prefix}/${e.name}` : e.name;
      if (e.isDirectory()) {
        walk(full, rel);
        try { if (readdirSync(full).length === 0) rmdirSync(full); } catch { /* 忽略 */ }
      } else if (/\.mdx?$/.test(e.name) && !expected.has(rel)) {
        unlinkSync(full);
        console.log(`prune: ${rel}`);
      }
    }
  };
  walk(DEST);
}

console.log(`写入 ${written}/${rels.length} 篇（Biome ${BIOME_VERSION}，上游文档 ${manifest.length} 篇）`);
console.log('\n=== 硬校验失败 ===');
console.log(problems.length ? problems.join('\n') : '（无）');
console.log('\n=== 待人工复核 ===');
console.log(warns.length ? warns.join('\n') : '（无）');
process.exitCode = problems.length ? 1 : 0;

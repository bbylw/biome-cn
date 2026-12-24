/**
 * check.mjs — 只校验、不写文件；供翻译过程中单文件自检
 *
 * 用法：
 *   node pipeline/check.mjs                          # 校验全部已存在的译文
 *   node pipeline/check.mjs reference/cli.mdx        # 校验整篇（或自动拼接全部分片）
 *   node pipeline/check.mjs reference/cli.mdx#2      # 只校验第 2 个分片（配合 split.mjs）
 */
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { EN, ZH, SKIP, rels, verify, loadZh } from './lib.mjs';

const args = process.argv.slice(2).filter(a => !a.startsWith('-'));
const targets = args.length ? args : rels;
let bad = 0;
let checked = 0;

for (const target of targets) {
  const partMatch = /^(.+)#(\d+)$/.exec(target);
  if (partMatch) {
    const rel = partMatch[1];
    const n = partMatch[2];
    const enPart = path.join(EN, '_split', `${rel}.part${n}.mdx`);
    const zhPart = path.join(ZH, '_split', `${rel}.part${n}.mdx`);
    if (!existsSync(enPart)) { console.log(`${rel}#${n}: 英文分片不存在`); bad++; continue; }
    if (!existsSync(zhPart)) { console.log(`${rel}#${n}: 缺译文分片（${zhPart}）`); bad++; continue; }
    const { problems, warns } = verify(`${rel}#${n}`, readFileSync(enPart, 'utf8'), readFileSync(zhPart, 'utf8'));
    checked++;
    if (problems.length) { bad++; console.log(`✗ ${rel}#${n}`); for (const p of problems) console.log(`  - ${p}`); }
    else console.log(`✓ ${rel}#${n}${warns.length ? `（${warns.length} 条待复核）` : ''}`);
    for (const w of warns) console.log(`  ! ${w}`);
    continue;
  }

  const rel = target;
  if (SKIP.has(rel)) continue;
  const enPath = path.join(EN, rel);
  if (!existsSync(enPath)) { console.log(`${rel}: 英文源不存在`); bad++; continue; }
  const zhRaw = loadZh(rel);
  if (!zhRaw) { console.log(`${rel}: 缺译文（work/zh/${rel} 或 work/zh/_split/${rel}.part*.mdx）`); bad++; continue; }
  const { problems, warns } = verify(rel, readFileSync(enPath, 'utf8'), zhRaw);
  checked++;
  if (problems.length) { bad++; console.log(`✗ ${rel}`); for (const p of problems) console.log(`  - ${p}`); }
  else console.log(`✓ ${rel}${warns.length ? `（${warns.length} 条待复核）` : ''}`);
  for (const w of warns) console.log(`  ! ${w}`);
}
console.log(`\n校验 ${checked} 篇，${bad} 篇有问题`);
process.exitCode = bad ? 1 : 0;

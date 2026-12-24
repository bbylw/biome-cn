/**
 * preprocess.mjs — 把 Biome 官方英文 MDX 转成「翻译安全」的中间格式
 *
 * 产物 pipeline/work/en/<rel>：
 * - frontmatter 只保留 title / description / anchors + 原样透传键
 * - 删除构建用 import 与动态版本表达式（只处理代码围栏之外，围栏内的示例代码原样保留）
 * - <NumberOfRules /> → 真实数字（从上游 codegen 产物读取，当前 linter 903 / assist 13）
 * - <DiagnosticX /> → <Diag label="X"> + ```text 代码块（拉取官方生成样例并去 HTML）
 * - <DefaultConfiguration /> → 官方生成的 biome.json 代码块
 * - <LinterExample /> → 官方终端输出（去 HTML 的 text 代码围栏）
 * - <LanguageSupportStatus /> / <LanguageSupportLegend /> 留给站内同名组件渲染
 * - <ListPlugins /> → 官方 plugins.yaml 生成的表格
 * - <Maintainers /> / <CoreContributors /> / <Contributors /> → 静态头像墙
 * - <EditorSettings> 对象 props → 字符串 props；<Image> → <img>
 * - 计算标题锚点表（英文 GitHub slug），写进 frontmatter.anchors
 * - 写 meta.json：文档对应的 Biome 版本、规则计数、上游提交
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const RAW = 'https://raw.githubusercontent.com/biomejs/website/main/';
const manifest = JSON.parse(readFileSync(path.join(HERE, 'manifest.json'), 'utf8'));
const source = existsSync(path.join(HERE, 'source.json')) ? JSON.parse(readFileSync(path.join(HERE, 'source.json'), 'utf8')) : {};

const cache = new Map();
async function fetchText(relPath) {
  if (!cache.has(relPath)) {
    for (let i = 0; i < 4; i++) {
      try {
        const r = await fetch(RAW + relPath);
        if (!r.ok) throw new Error('HTTP ' + r.status);
        cache.set(relPath, await r.text());
        break;
      } catch (e) {
        if (i === 3) throw new Error(`拉取 ${relPath} 失败: ${e}`);
        await new Promise(r => setTimeout(r, 700));
      }
    }
  }
  return cache.get(relPath);
}

/* ---------- 版本与规则计数：全部取上游产物 ---------- */

const defaultConfigRaw = await fetchText('src/components/generated/DefaultConfiguration.mdx');
const version = /schemas\/([^/]+)\/schema\.json/.exec(defaultConfigRaw)?.[1] ?? '2.6.12';
const linterRules = (await fetchText('src/components/generated/linter/NumberOfRules.astro')).match(/\d+/)?.[0] ?? '903';
const assistActions = (await fetchText('src/components/generated/assist/NumberOfRules.astro')).match(/\d+/)?.[0] ?? '13';
const NUM = { linter: linterRules, assist: assistActions };
const UPSTREAM_VERSION = version;

/* ---------- helpers ---------- */

function splitFrontmatter(src) {
  const trimmed = src.replace(/^[\s]*/, '');
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(trimmed);
  if (!m) return { fm: '', body: trimmed };
  return { fm: m[1], body: trimmed.slice(m[0].length) };
}

function decodeEntities(s) {
  const named = { '&gt;': '>', '&lt;': '<', '&amp;': '&', '&quot;': '"', '&#39;': "'", '&#x27;': "'", '&apos;': "'", '&nbsp;': ' ' };
  return s
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, h) => { try { return String.fromCodePoint(parseInt(h, 16)); } catch { return _m; } })
    .replace(/&#(\d+);/g, (_m, d) => { try { return String.fromCodePoint(parseInt(d, 10)); } catch { return _m; } })
    .replace(/&(gt|lt|amp|quot|#39|#x27|apos|nbsp);/g, m => named[m] ?? m);
}

function stripHtml(s) {
  return decodeEntities(s.replace(/<[^>]+>/g, ''));
}

// 与官方（Starlight/GitHub slug）对齐：保留下划线
function slugify(text) {
  return text
    .toLowerCase()
    .replace(/[`*[\]()]/g, '')
    .replace(/[^\u4e00-\u9fa5\w\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-');
}

/** 逐行标记是否处于代码围栏内（含围栏起止行） */
function markFences(lines) {
  const flags = [];
  let fence = null;
  for (const line of lines) {
    const open = /^\s{0,3}(`{3,}|~{3,})/.exec(line);
    if (fence) {
      flags.push(true);
      if (line.trimStart().startsWith(fence)) fence = null;
      continue;
    }
    if (open) { fence = open[1]; flags.push(true); continue; }
    flags.push(false);
  }
  return flags;
}

/* ---------- 贡献者 / 插件 / 示例数据 ---------- */

const team = JSON.parse(readFileSync(path.join(HERE, 'meta', 'team.json'), 'utf8'));
const avatarRow = (items) =>
  '<div class="avatar-row">\n' +
  items.map(i => `  <a href="${i.url}"><img src="${i.avatar}" alt="${i.login}" width="57" height="57" loading="lazy" /></a>`).join('\n') +
  '\n</div>';
const teamRow = (type) => avatarRow(
  Object.entries(team)
    .filter(([, v]) => v.type === type)
    .map(([login, v]) => ({
      login,
      url: `https://github.com/${login}`,
      avatar: `https://avatars.githubusercontent.com/u/${v.id}?v=4&size=57`,
    })),
);

function pluginTable(yaml) {
  const blocks = yaml.split(/\n(?=- id: )/).filter(b => /^- id:/.test(b));
  const rows = blocks.map(block => {
    const id = /^- id:\s*(.+?)\s*$/m.exec(block)?.[1] ?? '';
    const desc = /^\s+description:\s*(.+?)\s*$/m.exec(block)?.[1] ?? '';
    const repository = /^\s+repository:\s*(.+?)\s*$/m.exec(block)?.[1] ?? '';
    const website = /^\s+website:\s*(.+?)\s*$/m.exec(block)?.[1] ?? '';
    const links = [
      repository ? `[Repository](${repository})` : '',
      website ? `[Website](${website})` : '',
    ].filter(Boolean).join(' · ');
    return `| \`${id}\` | ${desc.replace(/\|/g, '\\|')} | ${links} |`;
  });
  return [
    '| Plugin | Description | Links |',
    '| --- | --- | --- |',
    ...rows,
  ].join('\n');
}

const pluginsYaml = readFileSync(path.join(HERE, 'meta', 'plugins.yaml'), 'utf8');

/** 把多行内容缩进到指定空白后（空白行不加） */
function indentBlock(content, indent) {
  if (!indent) return content;
  return content.split('\n').map(l => (l.trim() ? indent + l : l)).join('\n');
}

/* ---------- transforms ---------- */

async function transform(rel, src) {
  const { fm, body } = splitFrontmatter(src);
  let text = body;

  // 1. 删除代码围栏之外的构建期 import 与动态版本表达式；围栏内的示例代码一字不动
  {
    const lines = text.split(/\r?\n/);
    const flags = markFences(lines);
    const kept = [];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (!flags[i] && /^import\s/.test(line)) {
        // 跳过多行 import，直到遇到分号或带 from 的单行结束
        let j = i;
        while (j < lines.length && !/;\s*$/.test(lines[j]) && !/\bfrom\s+["'][^"']+["']\s*;?\s*$/.test(lines[j])) j++;
        if (j < lines.length && /\bfrom\s+["'][^"']+["']/.test(lines[j])) { i = j; continue; }
        // 单行 import 无分号
        if (/\bfrom\s+["'][^"']+["']/.test(line)) continue;
        i = j; continue;
      }
      if (!flags[i] && /^export const version = await getLatestVersion\([^)]*\);?\s*$/.test(line)) continue;
      kept.push(line);
    }
    text = kept.join('\n');
  }

  // 2. 动态版本 → 站内锁定的官方稳定版
  text = text.split('${version}').join(UPSTREAM_VERSION);

  // 3. NumberOfRules
  const group = src.includes('generated/assist/NumberOfRules')
    ? 'assist'
    : src.includes('generated/linter/NumberOfRules') ? 'linter' : '';
  text = text.replace(/<NumberOfRules\s*\/>/g, `**${NUM[group] ?? NUM.linter}**`);

  // 4. Diagnostic* 生成样例 → <Diag>
  const diagNames = [...src.matchAll(/^import\s+(\w+)\s+from\s+"@\/components\/generated\/diagnostics\/(\w+)\.md"/gm)]
    .map(m => m[2]);
  for (const name of diagNames) {
    const raw = await fetchText(`src/components/generated/diagnostics/${name}.md`);
    const inner = raw.replace(/^<pre[^>]*><code[^>]*>/, '').replace(/<\/code><\/pre>\s*$/, '');
    const plain = stripHtml(inner).replace(/^\r?\n/, '').replace(/\s+$/, '');
    const label = name.replace(/^Diagnostic/, '').replace(/([a-z])([A-Z])/g, '$1 $2').toUpperCase();
    const repl = `<Diag label="${label}">\n\n\`\`\`text\n${plain}\n\`\`\`\n\n</Diag>`;
    text = text.replace(new RegExp(`<${name}\\s*\\/>`, 'g'), repl);
  }

  // 5. 团队与贡献者：静态头像墙（核心贡献者 / 维护者 / 代码贡献者）
  if (/<CoreContributors\s*\/>/.test(text)) {
    text = text.replace(/<CoreContributors\s*\/>/g, teamRow('core'));
  }
  if (/<Maintainers\s*\/>/.test(text)) {
    text = text.replace(/<Maintainers\s*\/>/g, teamRow('maintainer'));
  }
  if (/<Contributors\s*\/>/.test(text)) {
    const raw = await fetchText('src/components/generated/Contributors.astro');
    const items = [...raw.matchAll(/<li>[\s\S]*?<a href="([^"]+)">[\s\S]*?src="([^"]+)"[\s\S]*?alt="User ([^"]+)"/g)]
      .map(m => ({ url: m[1].replace(/\/commits\?author=.*$/, `/${m[3]}`), avatar: m[2], login: m[3] }))
      .slice(0, 30);
    text = text.replace(
      /<Contributors\s*\/>/g,
      `## Code contributors\n\n${avatarRow(items)}\n\n更多代码贡献者请见 [上游贡献者图表](https://github.com/biomejs/biome/graphs/contributors)。`,
    );
  }

  // 6. EditorSettings 对象 props → 字符串 props（官方为成对标签，一并吞掉结束标签）
  text = text.replace(/<EditorSettings\b[\s\S]*?(?:\/>|<\/EditorSettings>)/g, (tag) => {
    const read = (key) => {
      const m = new RegExp(`${key}=\\{\\{([\\s\\S]*?)\\}\\}`).exec(tag);
      if (!m) return null;
      const name = /name:\s*("(?:[^"\\]|\\.)*")/.exec(m[1])?.[1];
      const value = /value:\s*("(?:[^"\\]|\\.)*")/.exec(m[1])?.[1];
      if (!name || !value) return null;
      return { name: JSON.parse(name), value: JSON.parse(value) };
    };
    const a = read('zed');
    const b = read('vsCode') ?? read('vs_code');
    const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;');
    return `<EditorSettings${a ? ` zedName="${esc(a.name)}" zedValue="${esc(a.value)}"` : ''}${b ? ` vsName="${esc(b.name)}" vsValue="${esc(b.value)}"` : ''} />`;
  });

  // 7. 官方 <Image> 组件（import 已删）→ 原生 <img>
  text = text.replace(/<Image\b/g, '<img');

  // 8. <ListPlugins /> → 上游 plugins.yaml 生成的表格
  if (/<ListPlugins\s*\/>/.test(text)) {
    text = text.replace(/<ListPlugins\s*\/>/g, pluginTable(pluginsYaml));
  }

  // 9. <DefaultConfiguration /> → 官方生成的 biome.json 代码块（保留所在列表缩进）
  if (/<DefaultConfiguration\s*\/>/.test(text)) {
    const conf = defaultConfigRaw.trim().replace(/\r\n/g, '\n');
    text = text.replace(/^([ \t]*)<DefaultConfiguration\s*\/>[ \t]*$/gm, (_m, indent) => indentBlock(conf, indent));
  }

  // 10. <LinterExample /> → 官方终端诊断示例（去 HTML，保留原文）
  if (/<LinterExample\s*\/>/.test(text)) {
    const raw = await fetchText('src/components/linter/example.md');
    const inner = raw.replace(/^<pre[^>]*><code[^>]*>/, '').replace(/<\/code><\/pre>\s*$/, '');
    const plain = stripHtml(inner).replace(/^\r?\n/, '').replace(/\s+$/, '');
    text = text.replace(/^([ \t]*)<LinterExample\s*\/>[ \t]*$/gm, (_m, indent) => indentBlock(`\`\`\`text\n${plain}\n\`\`\``, indent));
  }

  // 11. 压缩 transform 造成的空行
  text = text.replace(/\n{3,}/g, '\n\n');

  // 12. 锚点表：二级到四级标题（跳过代码围栏），同名小节追加 -n 保证唯一
  const anchors = [];
  const seen = new Map();
  {
    const lines = text.split(/\r?\n/);
    const flags = markFences(lines);
    lines.forEach((line, i) => {
      if (flags[i]) return;
      const m = /^#{2,4}\s+(.+?)\s*$/.exec(line);
      if (!m) return;
      const id = slugify(m[1]);
      const n = (seen.get(id) ?? 0) + 1;
      seen.set(id, n);
      anchors.push(n === 1 ? id : `${id}-${n}`);
    });
  }

  return { fm, anchors, text };
}

/* ---------- run ---------- */

const OUT = path.join(HERE, 'work', 'en');
const report = [];
const ALLOWED_TAGS = /^(Tabs|TabItem|Code|FileTree|Steps|Card|CardGrid|Icon|LanguageSupportStatus|LanguageSupportLegend|PackageManagerCommand|PackageManagerBiomeCommand|EditorAction|EditorSettings|Diag|Image|Video|Summary|Details|Badge|a|div|span|p|ul|li|h2|h3|h4|table|thead|tbody|tr|td|th|pre|code|kbd|del|ins|script|br|img)$/;

for (const item of manifest) {
  const rel = item.rel;
  const src = readFileSync(path.join(HERE, 'en', rel), 'utf8').replace(/^\uFEFF/, '');
  const { fm, anchors, text } = await transform(rel, src);
  const grab = (k) => {
    const m = new RegExp(`^${k}:[ \\t]*(.*)$`, 'm').exec(fm);
    return m ? m[1].trim().replace(/^["']|["']$/g, '') : '';
  };
  const titleVal = grab('title');
  const descVal = grab('description');
  const passthrough = fm
    .split(/\r?\n/)
    .filter(l => l.trim() && !/^title:|^description:/.test(l))
    .join('\n');
  const head = [
    '---',
    `title: ${titleVal}`,
    `description: ${descVal}`,
    `anchors: ${JSON.stringify(anchors)}`,
    passthrough,
    '---',
    '',
  ];
  mkdirSync(path.join(OUT, path.dirname(rel)), { recursive: true });
  writeFileSync(path.join(OUT, rel), head.join('\n') + text, 'utf8');

  const leftover = [];
  {
    const lines = text.split(/\r?\n/);
    const flags = markFences(lines);
    lines.forEach((line, i) => {
      if (flags[i]) return;
      const stripped = line.replace(/`[^`]*`/g, '');
      for (const m of stripped.matchAll(/<([A-Z][A-Za-z]*)/g)) leftover.push(m[1]);
    });
  }
  const unknown = [...new Set(leftover)].filter(t => !ALLOWED_TAGS.test(t));
  report.push({ rel, anchors: anchors.length, unknown: unknown.join(',') });
}

const meta = {
  biomeVersion: version,
  linterRules: Number(linterRules),
  assistActions: Number(assistActions),
  upstream: source,
};
writeFileSync(path.join(HERE, 'meta.json'), JSON.stringify(meta, null, 2) + '\n');

console.log(`version=${version} linter=${linterRules} assist=${assistActions}`);
console.log('file | anchors | 未知组件');
for (const r of report) console.log(`${r.rel} | ${r.anchors} | ${r.unknown}`);
console.log(`共 ${report.length} 个文件`);

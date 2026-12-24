/**
 * lib.mjs — 译文校验与 MDX 归一化的共享实现，供 finalize.mjs 与 check.mjs 复用
 *
 * 校验不变量（与英文源逐条比对）：
 *   A. frontmatter anchors 条数一致
 *   B. 标题数量与层级序列一致
 *   C. ``` 围栏计数一致
 *   D. 链接目标集合（含引用式定义 URL）一致
 *   E. 代码围栏外的组件标签多重集合一致
 *   F. 译文不得出现 — / —— / –
 *   G. 围栏外、无中字、含 4+ 连续英文单词的整行 → 疑似漏译告警
 */
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const HERE = path.dirname(fileURLToPath(import.meta.url));
export const EN = path.join(HERE, 'work', 'en');
export const ZH = path.join(HERE, 'work', 'zh');
export const DEST = path.resolve(HERE, '..', 'src', 'content', 'docs');

export const meta = existsSync(path.join(HERE, 'meta.json'))
  ? JSON.parse(readFileSync(path.join(HERE, 'meta.json'), 'utf8'))
  : { biomeVersion: '2.6.12', linterRules: 903, assistActions: 13 };
/** 站内正文对应的 Biome 版本（与官方生成的 biome.json schema 版本一致） */
export const BIOME_VERSION = meta.biomeVersion;
export const manifest = JSON.parse(readFileSync(path.join(HERE, 'manifest.json'), 'utf8'));
export const SKIP = new Set(['index.mdx', '404.md']);
export const rels = manifest.map(m => m.rel).filter(r => !SKIP.has(r));

/* ---------- 基础工具 ---------- */

export function readFenceAware(text) {
  const lines = text.split(/\r?\n/);
  const flags = [];
  let f = null;
  for (const l of lines) {
    const open = /^\s{0,3}(`{3,}|~{3,})/.exec(l);
    if (f) {
      flags.push(true);
      if (l.trimStart().startsWith(f)) f = null;
    } else if (open) { flags.push(true); f = open[1]; }
    else flags.push(false);
  }
  return { lines, flags };
}

export function splitFm(text) {
  const t = text.replace(/^\s*/, '');
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(t);
  return m ? { fm: m[0], body: t.slice(m[0].length) } : { fm: '', body: t };
}

export const anchorsOf = (fm) => {
  const m = /^anchors:[ \t]*(\[[^\]]*\]).*$/m.exec(fm);
  return m ? m[1] : '[]';
};

export const headingsOf = (text) => {
  const { lines, flags } = readFenceAware(text);
  const out = [];
  lines.forEach((l, i) => {
    if (flags[i]) return;
    const m = /^(#{1,6})\s+/.exec(l);
    if (m) out.push(m[1].length);
  });
  return out;
};

export const fencesOf = (text) => (text.match(/^\s{0,3}(`{3,}|~{3,})/gm) || []).length;

export const linkTargetsOf = (text) => {
  const out = [];
  for (const m of text.matchAll(/\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) out.push(m[1]);
  for (const m of text.matchAll(/^\[[^\]]+\]:\s*(\S+)\s*$/gm)) out.push(m[1]);
  return out.sort();
};

export const tagsOf = (text) => {
  const { lines, flags } = readFenceAware(text);
  const out = [];
  lines.forEach((l, i) => {
    if (flags[i]) return;
    const stripped = l.replace(/`[^`]*`/g, '');
    for (const m of stripped.matchAll(/<\/?([A-Za-z][A-Za-z0-9-]*)/g)) out.push(m[1]);
  });
  return out.sort();
};

export const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** 与官方（Starlight/GitHub slug）对齐：下划线保留，其余标点删除 */
export function slugify(text) {
  return String(text)
    .toLowerCase()
    .replace(/[`*[\]()]/g, '')
    .replace(/[^一-鿿\w\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-');
}

/**
 * 按文档序计算英文源的标题锚点（h2-h4），作为站内 id 的唯一真相。
 * 同名小节第 n 次出现追加 -n，避免同页重复 id 让目录与深链跳到错误位置。
 */
export function anchorsFrom(body) {
  const seen = new Map();
  const out = [];
  const { lines, flags } = readFenceAware(body);
  lines.forEach((l, i) => {
    if (flags[i]) return;
    const m = /^(#{2,4})\s+(.+?)\s*$/.exec(l);
    if (!m) return;
    const id = slugify(m[2]);
    const n = (seen.get(id) ?? 0) + 1;
    seen.set(id, n);
    out.push(n === 1 ? id : `${id}-${n}`);
  });
  return out;
}

/* ---------- MDX import 注入 ---------- */

export const IMPORT_MAP = {
  Tabs: 'mdx/Tabs.astro', TabItem: 'mdx/TabItem.astro', Code: 'mdx/Code.astro',
  Aside: 'mdx/Aside.astro',
  FileTree: 'mdx/FileTree.astro', Steps: 'mdx/Steps.astro',
  Card: 'mdx/Card.astro', CardGrid: 'mdx/CardGrid.astro', Icon: 'mdx/Icon.astro',
  Badge: 'mdx/Badge.astro', Diag: 'mdx/Diag.astro',
  LanguageSupportStatus: 'mdx/LanguageSupportStatus.astro',
  LanguageSupportLegend: 'mdx/LanguageSupportLegend.astro',
  PackageManagerCommand: 'mdx/PackageManagerCommand.astro',
  PackageManagerBiomeCommand: 'mdx/PackageManagerBiomeCommand.astro',
  EditorAction: 'mdx/EditorAction.astro',
  EditorSettings: 'mdx/EditorSettings.astro',
};

export function buildImports(body) {
  const used = new Set();
  for (const m of [...body.matchAll(/<\/?([A-Z][A-Za-z]*)/g)]) used.add(m[1]);
  const lines = [];
  for (const tag of [...used].sort()) {
    const mod = IMPORT_MAP[tag];
    if (!mod) continue;
    lines.push(`import ${tag} from "@/components/${mod}";`);
  }
  return lines;
}

/* ---------- 代码围栏元数据 ---------- */

/** 从 fence meta 中收集某个键的全部取值（支持多次出现、数字、集合、范围与字符串） */
function collectMeta(metaText, key) {
  const vals = [];
  const re = new RegExp(`\\b${key}=(?:\\{([^}]*)\\}|"([^"]*)"|'([^']*)')`, 'g');
  for (const m of metaText.matchAll(re)) vals.push((m[1] ?? m[2] ?? m[3] ?? '').trim());
  return vals.filter(Boolean).join(', ');
}

/* ---------- MDX 归一化 ---------- */

/**
 * 把构建期模板导出（export const name = `...`;）内联到 code={name}，并移除导出语句与顶层 //
 * 注释行。MDX 的 ESM 块对多行模板字面量解析不稳，直接内联成字符串字面量最稳妥。
 */
function inlineTemplateExports(text) {
  const lines = text.split(/\r?\n/);
  const flags = readFenceAware(text).flags;
  const defs = new Map();
  const keep = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (!flags[i]) {
      const m = /^export const (\w+) = `/.exec(l);
      if (m) {
        const buf = [l];
        let j = i;
        while (j < lines.length && !/`;\s*$/.test(lines[j])) { j++; if (j < lines.length) buf.push(lines[j]); }
        const joined = buf.join('\n');
        const start = joined.indexOf('`') + 1;
        const end = joined.lastIndexOf('`');
        defs.set(m[1], joined.slice(start, end));
        i = j;
        continue;
      }
      if (/^\/\/\s/.test(l)) continue;
    }
    keep.push(l);
  }
  let out = keep.join('\n');
  for (const [name, val] of defs) {
    out = out.replace(new RegExp(`code=\\{\\s*${name}\\s*\\}`, 'g'), `code={${JSON.stringify(val)}}`);
  }
  return out;
}

/**
 * :::type[标题] ... ::: → <Aside>（支持列表项内的缩进指令）
 * 属性式 <Code code={`...`} .../> → 围栏代码块
 * 带 title / ins / del 元数据的围栏 → <Code> 组件（保留所在行缩进）
 */
export function normalizeMdx(body) {
  body = inlineTemplateExports(body);
  const { lines, flags } = readFenceAware(body);
  /** @type {string[]} */
  const out = [];
  let open = null;      // { type, title, buf, indent }
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (flags[i]) { out.push(l); continue; }
    if (open) {
      const close = /^([ \t]*):::\s*$/.exec(l);
      if (close) {
        const t = open.title.replace(/"/g, '&quot;');
        out.push(`${open.indent}<Aside type="${open.type}"${open.title ? ` title="${t}"` : ''}>`, '', ...open.buf, '', `${open.indent}</Aside>`);
        open = null;
      } else {
        open.buf.push(l);
      }
      continue;
    }
    const m = /^([ \t]*):::([a-zA-Z]+)(?:\[([^\]]*)\])?\s*$/.exec(l);
    if (m) { open = { type: m[2].toLowerCase(), title: m[3] ?? '', buf: [], indent: m[1] }; continue; }
    out.push(l);
  }
  if (open) out.push(`${open.indent}:::${open.type}`, ...open.buf, `${open.indent}:::`);
  let text = out.join('\n');

  // 属性式 <Code code={`...`} .../> → 围栏
  text = text.replace(/<Code\b([^>]*?)code=\{`([\s\S]*?)`\}([^>]*?)\/>/g, (_all, pre, code, post) => {
    const attrs = pre + post;
    const lang = /lang="([^"]+)"/.exec(attrs)?.[1] ?? 'text';
    const title = /title="([^"]+)"/.exec(attrs)?.[1];
    const ins = collectMeta(attrs, 'ins');
    const del = collectMeta(attrs, 'del');
    const raw = code.replace(/^\r?\n/, '').replace(/\s+$/, '');
    const rows = raw.split(/\r?\n/);
    const indent = rows.filter(r => r.trim()).reduce((min, r) => Math.min(min, /^[\t ]*/.exec(r)[0].length), Infinity);
    const dedented = rows.map(r => r.slice(Number.isFinite(indent) ? indent : 0));
    const meta = [
      title ? `title="${title}"` : '',
      ins ? `ins={${ins}}` : '',
      del ? `del={${del}}` : '',
    ].filter(Boolean).join(' ');
    return `\n\n\`\`\`${lang}${meta ? ' ' + meta : ''}\n${dedented.join('\n')}\n\`\`\`\n\n`;
  });

  // <FileTree> 内是紧贴标签的 markdown 列表，补空行才能被 MDX 当 markdown 解析
  text = text.replace(/<FileTree>([\s\S]*?)<\/FileTree>/g, (_m, inner) =>
    `\n\n<FileTree>\n\n${inner.trim()}\n\n</FileTree>\n\n`);

  // 表达式兜底
  text = text.replace(/^export const version = await getLatestVersion\([^)]*\);\s*$/gm, '');
  text = text.split('${version}').join(BIOME_VERSION);

  // 带 title / ins / del 元数据的围栏转成 <Code> 组件（Astro 的 shiki 分支不透传这类属性）
  {
    const ls = text.split('\n');
    /** @type {string[]} */
    const acc = [];
    let inFence = false;
    for (let i = 0; i < ls.length; i++) {
      const line = ls[i];
      const m = /^([ \t]*)(`{3,}|~{3,})([a-zA-Z0-9+#._-]*)(.*)$/.exec(line);
      if (inFence) {
        if (m && !m[3] && !m[4].trim()) inFence = false;
        acc.push(line);
        continue;
      }
      if (m) {
        const indent = m[1];
        const lang = m[3] || 'text';
        const metaText = m[4] || '';
        if (/\b(title|ins|del)=/.test(metaText)) {
          const title = /title="([^"]*)"/.exec(metaText)?.[1];
          const ins = collectMeta(metaText, 'ins');
          const del = collectMeta(metaText, 'del');
          const blockLines = [];
          let j = i + 1;
          for (; j < ls.length; j++) {
            const c = /^[ \t]*(`{3,}|~{3,})\s*$/.exec(ls[j]);
            if (c) break;
            blockLines.push(ls[j]);
          }
          // 围栏内容在列表项里继承缩进，去掉与开围栏相同的缩进
          const body = blockLines.map(l => (indent && l.startsWith(indent) ? l.slice(indent.length) : l));
          const attrs = [
            `lang="${lang}"`,
            title ? `title="${(title ?? '').replace(/"/g, '&quot;')}"` : '',
            ins ? `ins="${ins}"` : '',
            del ? `del="${del}"` : '',
            `code={${JSON.stringify(body.join('\n'))}}`,
          ].filter(Boolean).join(' ');
          acc.push(`${indent}`, `${indent}<Code ${attrs} />`, `${indent}`);
          i = j;
          continue;
        }
        inFence = true;
      }
      acc.push(line);
    }
    text = acc.join('\n');
  }
  // 归一化因插入产生的多余空行
  text = text.replace(/\n{3,}/g, '\n\n');
  return text;
}

/** 读取译文：优先整篇 work/zh/<rel>，否则拼接 work/zh/_split/<rel>.partN.mdx */
export function loadZh(rel) {
  const direct = path.join(ZH, rel);
  if (existsSync(direct)) return readFileSync(direct, 'utf8');
  const parts = [];
  for (let k = 1; k <= 12; k++) {
    const p = path.join(ZH, '_split', `${rel}.part${k}.mdx`);
    if (existsSync(p)) parts.push(readFileSync(p, 'utf8'));
  }
  if (!parts.length) return null;
  return parts.map((p, i) => (i === 0 ? p : p.replace(/^\s+/, '').replace(/\s+$/, ''))).join('\n\n');
}

/* ---------- 校验 ---------- */

/**
 * 校验单个文件的译文
 * @param {string} rel 相对路径（如 reference/cli.mdx）
 * @param {string} enText
 * @param {string} zhRaw
 */
export function verify(rel, enText, zhRaw) {
  const problems = [];
  const warns = [];
  const en = splitFm(enText), zh = splitFm(zhRaw);

  if (JSON.parse(anchorsOf(en.fm)).length !== JSON.parse(anchorsOf(zh.fm)).length) {
    problems.push(`${rel}: anchors 条数不一致`);
  }
  const he = headingsOf(en.body), hz = headingsOf(zh.body);
  if (!eq(he, hz)) problems.push(`${rel}: 标题序列不一致 en=${he.length} zh=${hz.length}`);
  const fe = fencesOf(enText), fz = fencesOf(zhRaw);
  if (fe !== fz) problems.push(`${rel}: 围栏计数不一致 en=${fe} zh=${fz}`);
  const le = linkTargetsOf(en.body), lz = linkTargetsOf(zh.body);
  const miss = le.filter(x => !lz.includes(x)), add = lz.filter(x => !le.includes(x));
  if (miss.length) problems.push(`${rel}: 丢失链接目标 ${miss.slice(0, 4).join(' ')}`);
  if (add.length) problems.push(`${rel}: 多出链接目标 ${add.slice(0, 4).join(' ')}`);
  const te = tagsOf(en.body), tz = tagsOf(zh.body);
  if (!eq(te, tz)) {
    const d1 = te.filter((x, i) => x !== tz[i]);
    problems.push(`${rel}: 标签多重集合不一致 (${d1.slice(0, 6).join(',') || '顺序差异'})`);
  }
  const dash = zhRaw.match(/[—–]|(——)/g);
  if (dash) problems.push(`${rel}: 含破折号 ×${dash.length}`);

  const { lines, flags } = readFenceAware(zh.body);
  const suspect = [];
  lines.forEach((l, i) => {
    if (flags[i] || /^\s*[|:-]*\s*$/.test(l)) return;
    if (/[一-鿿]/.test(l)) return;
    if (/^\s*(import<\/?|---|<\s*\/?(div|a|img|span|p|ul|li|h2|h3|h4|table|thead|tbody|tr|td|th|kbd|details|summary|video|br)\b|<\/?$)/i.test(l)) return;
    if (/^\s*\[\d+\]:/.test(l)) return;
    if (/<\/?(Tabs|TabItem|Code|FileTree|Steps|Step|Card|CardGrid|Icon|Badge|Diag|LanguageSupportStatus|LanguageSupportLegend|PackageManagerCommand|PackageManagerBiomeCommand|EditorAction|EditorSettings)\b/i.test(l)) return;
    if (/\{\/\*|\*\/|<!--|-->/.test(l)) return;
    const words = (l.replace(/\(.*?\)/g, '').match(/[A-Za-z][A-Za-z'’-]*(?:\s+[A-Za-z][A-Za-z'’-]*){4}/g) || []);
    if (words.length) suspect.push(`${i + 1}: ${l.trim().slice(0, 110)}`);
  });
  if (suspect.length) warns.push(`${rel} 疑似漏译 ${suspect.length} 行\n    ` + suspect.slice(0, 6).join('\n    '));

  return { problems, warns, en, zh };
}

/** 生成最终写入的 MDX 文本（含 frontmatter 重写、import 注入与正文归一化） */
export function render(rel, zhRaw) {
  const enText = readFileSync(path.join(EN, rel), 'utf8');
  const { en, zh } = { en: splitFm(enText), zh: splitFm(zhRaw) };
  const body = normalizeMdx(zh.body).replace(/^\s+/, '');
  const imports = buildImports(body);
  const anchorList = anchorsFrom(en.body);
  const toc = [];
  {
    let ai = 0;
    const { lines, flags } = readFenceAware(body);
    lines.forEach((l, i) => {
      if (flags[i]) return;
      const m = /^(#{2,4})\s+(.+?)\s*$/.exec(l);
      if (!m) return;
      const id = anchorList[ai++] ?? '';
      if (m[1].length <= 3) toc.push({ level: m[1].length, text: m[2].replace(/[*_`]/g, ''), id });
    });
  }
  const fm = zh.fm.replace(/\r\n/g, '\n').replace(/^---\r?\n([\s\S]*?)\r?\n---\s*$/m, (_m, block) => {
    const keep = String(block).split(/\r?\n/).filter(l => /^(title|description):/.test(l));
    keep.push(`anchors: ${JSON.stringify(anchorList)}`, `toc: ${JSON.stringify(toc)}`);
    return `---\n${keep.join('\n')}\n---`;
  });
  return (fm + '\n' + (imports.length ? imports.join('\n') + '\n\n' : '') + body).replace(/^\n+/, '');
}

// UI 定量检查：可见文本的行文硬约束、CTA 单行、文字对比度、hero 视口适配、各节布局族。
// 这些是「靠肉眼很难发现、但一改样式就可能回退」的项，例如浅色档 --muted 一度只有 4.43:1。
// 动效类断言请勿在此脚本里做：它用 reducedMotion: 'reduce' 打开页面，
// 而 reduce 下很多动效是刻意关闭的（例如文档页阅读进度条）。
import { readFileSync, readdirSync } from 'node:fs';
import { launch, BASE } from './env.mjs';

const W = Number(process.env.W || 1440);
const THEME = process.env.THEME || 'light';

/* ---------- 1. 静态：破折号与单行多中间点（与 pipeline/glossary.md 同源） ---------- */
const files = [];
(function walk(d) {
  for (const e of readdirSync(d, { withFileTypes: true })) {
    const p = `${d}/${e.name}`;
    if (e.isDirectory()) walk(p);
    else if (p.endsWith('.html') && !p.endsWith('/og.html')) {
      // 跳转页（meta refresh）只有一行提示，不参与正文行文检查
      if (!/http-equiv="refresh"/.test(readFileSync(p, 'utf8'))) files.push(p);
    }
  }
})('dist');

// 代码示例里的中间点（如 diff 中表示空格的 ·）不属于行文，先剥掉 pre/code
const mainText = (html) => {
  const m = html.match(/<main[\s\S]*?<\/main>/i);
  return (m ? m[0] : html)
    .replace(/<script[\s\S]*?<\/script>/g, ' ')
    .replace(/<style[\s\S]*?<\/style>/g, ' ')
    .replace(/<pre[\s\S]*?<\/pre>/g, ' ')
    .replace(/<code[\s\S]*?<\/code>/g, ' ')
    .replace(/<[^>]+>/g, '\n');
};

const dashHits = [];
const dotHits = [];
for (const f of files) {
  const text = mainText(readFileSync(f, 'utf8'));
  const dashes = text.match(/[—–]/g);
  if (dashes) dashHits.push(`${f} ×${dashes.length}`);
  for (const line of text.split('\n')) {
    const dots = (line.match(/·/g) || []).length;
    if (dots > 1) dotHits.push(`${f} ×${dots}`);
  }
}
console.log('破折号（正文）:', dashHits.length ? dashHits.join(', ') : '0 处');
console.log('单行多中间点（正文）:', dotHits.length ? dotHits.join(', ') : '0 处');

/* ---------- 2. 运行时（首页） ---------- */
const browser = await launch();
const ctx = await browser.newContext({ viewport: { width: W, height: 900 }, reducedMotion: 'reduce' });
await ctx.addInitScript((t) => { try { localStorage.setItem('biome-cn:theme', t); } catch {} }, THEME);
const page = await ctx.newPage();
await page.goto(BASE + '/', { waitUntil: 'load' });
await page.waitForTimeout(400);

const report = await page.evaluate(() => {
  const lum = (rgb) => {
    const [r, g, b] = rgb.map(v => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a, b) => { const [l1, l2] = [lum(a), lum(b)].sort((x, y) => y - x); return (l1 + 0.05) / (l2 + 0.05); };

  // 计算值可能是 rgb()/rgba()，也可能是 color-mix 产生的 color(srgb r g b / a)
  const parse = (s) => {
    const v = String(s).trim();
    const hex = v.match(/^#([0-9a-f]{6})$/i);
    if (hex) {
      const h = hex[1];
      return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), 1];
    }
    const srgb = v.match(/color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\)/);
    if (srgb) return [srgb[1] * 255, srgb[2] * 255, srgb[3] * 255, srgb[4] === undefined ? 1 : +srgb[4]];
    const m = (v.match(/[\d.]+/g) || []).map(Number);
    return [m[0] || 0, m[1] || 0, m[2] || 0, m[3] === undefined ? 1 : m[3]];
  };

  // 从根到元素逐层把带透明度的底色叠到不透明背景上
  const bgOf = (el) => {
    const stack = [];
    for (let n = el; n; n = n.parentElement) stack.unshift(n);
    let bg = [255, 255, 255];
    for (const n of stack) {
      const c = parse(getComputedStyle(n).backgroundColor);
      if (c[3] > 0) bg = [0, 1, 2].map(i => Math.round(c[i] * c[3] + bg[i] * (1 - c[3])));
    }
    return bg;
  };

  // 行数取文本自身的矩形数：按钮高度含内边距，拿高度除以行高会得到假阳性
  const lineCount = (el) => {
    const r = document.createRange();
    r.selectNodeContents(el);
    const tops = [...r.getClientRects()].filter(x => x.width > 1).map(x => Math.round(x.top));
    return new Set(tops).size;
  };

  const ctas = [...document.querySelectorAll('.btn')].map(b => {
    const cs = getComputedStyle(b);
    const fg = parse(cs.color);
    return {
      text: b.textContent.trim(),
      lines: lineCount(b),
      contrast: +ratio(fg, bgOf(b)).toFixed(2),
    };
  });

  const samples = [
    ['.hero__lede', '首屏导语'],
    ['.band .sec-p', '分栏导语'],
    ['.gauge__d', '读数说明'],
    ['.tiles .note', '编辑器卡片正文'],
    ['.lanes .cmd', '通道命令条'],
    ['.find__btn', '搜索触发按钮'],
    ['.footer__note', '页脚说明'],
    ['.run__steps .k', '步骤小标题'],
    ['.swap__row > span', '迁移旧写法'],
    ['.lane__body', '通道描述'],
  ].map(([sel, label]) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const cs = getComputedStyle(el);
    return { sel, label, contrast: +ratio(parse(cs.color), bgOf(el)).toFixed(2), size: cs.fontSize };
  }).filter(Boolean);

  // 深色舞台与终端里的文字：底色由多层半透明叠加而来，统一走 bgOf 合成
  const surfaces = [
    ['.install .install__cmd', '首页安装条命令'],
    ['.core__id', '共享引擎面板标题'],
    ['.core__chip', '共享引擎状态徽标'],
    ['.core__file', '共享引擎源文件'],
    ['.core-lane__main em', '通道说明小字'],
    ['.lane__no', '通道编号'],
    ['.term__cmd', '终端标题命令'],
    ['.term__cap', '终端说明'],
    ['.term .t-dim', '终端弱化输出'],
    ['.gauge__n span', '读数单位'],
  ].map(([sel, label]) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const cs = getComputedStyle(el);
    return { label, sel, contrast: +ratio(parse(cs.color), bgOf(el)).toFixed(2), size: cs.fontSize };
  }).filter(Boolean);

  const h1 = document.querySelector('.hero__title');
  const lede = document.querySelector('.hero__lede');
  const cta = document.querySelector('.hero__cta');
  const hero = {
    h1Lines: lineCount(h1),
    ledeLines: lineCount(lede),
    ledeChars: lede.textContent.trim().length,
    ctaBottom: Math.round(cta.getBoundingClientRect().bottom),
    viewportH: innerHeight,
    textEls: document.querySelectorAll('.hero__copy > *').length,
  };

  const families = [...document.querySelectorAll('main > section')]
    .map(s => [...s.querySelectorAll('.wrap > *')].map(k => k.className.split(' ')[0]).join(','));

  return { ctas, samples, surfaces, hero, families };
});

console.log(`\nCTA（${THEME} / ${W}px）单行与对比度（AA 正文 4.5）：`);
for (const c of report.ctas) console.log(`  ${c.lines === 1 ? '通过' : '换行!'}  对比度 ${c.contrast}  「${c.text}」`);

console.log('\n正文/小字对比度：');
for (const s of report.samples) console.log(`  ${s.contrast >= 4.5 ? '通过' : (s.contrast >= 3 ? '仅达大字标准' : '不足')}  ${s.contrast}  ${s.sel} (${s.size}) ${s.label}`);

console.log('\n深色面板内文字对比度（小字同样按 4.5 要求）：');
for (const s of report.surfaces) console.log(`  ${s.contrast >= 4.5 ? '通过' : '不足'}  ${s.contrast}  ${s.label} (${s.size}) ${s.sel}`);

console.log('\nHero 视口适配：');
console.log(`  h1 ${report.hero.h1Lines} 行（≤2）  导语 ${report.hero.ledeLines} 行 / ${report.hero.ledeChars} 字  CTA 底边 ${report.hero.ctaBottom}px / 视口 ${report.hero.viewportH}px  hero 文案子元素 ${report.hero.textEls}（≤6）`);

console.log('\n各节顶部布局族（同一族不应出现两次）：');
report.families.forEach((f, i) => console.log(`  ${i + 1}. ${f}`));

await browser.close();

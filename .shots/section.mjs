// 单页局部截图：看首屏与关键组件的实际观感
import { mkdirSync } from 'node:fs';
import { launch, BASE } from './env.mjs';
mkdirSync('.shots/out/clip', { recursive: true });

const SHOTS = [
  ['/reference/configuration/', 'configuration', 'light', 1440, 0],
  ['/reference/configuration/', 'configuration-code', 'light', 1440, 1400],
  ['/reference/diagnostics/', 'diagnostics', 'dark', 1440, 200],
  ['/internals/people-and-credits/', 'people', 'light', 1440, 0],
  ['/guides/assist/', 'assist', 'light', 1440, 0],
  ['/linter/domains/', 'domains', 'dark', 1440, 0],
  ['/', 'home-mob', 'light', 390, 0],
  ['/installation/quick-start/', 'qs-mob', 'dark', 390, 0],
  ['/introduction/comparison-with-other-tools/', 'diff-table', 'light', 1440, 0],
  ['/configuration/integrate-with-vcs/', 'hooks', 'light', 1440, 300],
];

const browser = await launch({ args: ['--force-prefers-reduced-motion'] });
for (const [path, name, theme, width, scroll] of SHOTS) {
  const h = width < 500 ? 844 : 900;
  const ctx = await browser.newContext({ viewport: { width, height: h }, reducedMotion: 'reduce' });
  await ctx.addInitScript((t) => { try { localStorage.setItem('biome-cn:theme', t); } catch {} }, theme);
  const page = await ctx.newPage();
  await page.goto(BASE + path, { waitUntil: 'load' });
  await page.waitForTimeout(400);
  if (scroll) await page.evaluate(y => window.scrollTo(0, y), scroll);
  await page.waitForTimeout(200);
  await page.screenshot({ path: `.shots/out/clip/${name}--${theme}-${width}.png` });
  await ctx.close();
}
await browser.close();
console.log('ok');

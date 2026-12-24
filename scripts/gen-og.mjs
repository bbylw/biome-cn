// 由 public/og.html 渲染 1200×630 的 og.png
// 复用本机已装的 Chrome/Chromium：优先 CHROME_PATH，其次常见安装位置。
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const candidates = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/usr/bin/google-chrome',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean);
const chrome = candidates.find((p) => existsSync(p));
if (!chrome) {
  console.error('找不到 Chrome/Chromium，请通过 CHROME_PATH 指定可执行文件路径');
  process.exit(1);
}

const html = path.resolve('public/og.html');
const out = path.resolve('public/og.png');
const res = spawnSync(chrome, [
  '--headless',
  '--no-sandbox',
  '--disable-gpu',
  '--hide-scrollbars',
  '--force-device-scale-factor=1',
  '--window-size=1200,630',
  '--virtual-time-budget=2500',
  `--screenshot=${out}`,
  pathToFileURL(html).href,
], { stdio: 'inherit' });
if (res.status !== 0) process.exit(res.status ?? 1);
console.log('public/og.png 已生成');

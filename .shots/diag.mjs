import { launch, BASE } from './env.mjs';

const browser = await launch();
const page = await browser.newPage();
const logs = [];
page.on('console', m => logs.push(`[${m.type()}] ${m.text()}`));
page.on('pageerror', e => logs.push(`[pageerror] ${e.message}`));
page.on('requestfailed', r => logs.push(`[requestfailed] ${r.url()} ${r.failure()?.errorText}`));
await page.goto(BASE + '/installation/quick-start/', { waitUntil: 'networkidle' });
console.log('scripts in page:', await page.evaluate(() => [...document.querySelectorAll('script')].map(s => s.src || 'inline')));
console.log('tabsBtns:', await page.locator('.tabs__btn').count(), 'panels:', await page.locator('.tabs__panel').count());
console.log('html classList:', await page.evaluate(() => document.documentElement.className));
console.log('logs:\n' + logs.join('\n'));
await browser.close();

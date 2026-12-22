// End-to-end check of the built extension on the live feed (uses the .data/li-profile login).
// Checks: setup page works, feed is filtered, health is ok, learned authors hide posts.
// Usage: npm run build && node tools/smoke.mjs
import { chromium } from 'playwright';
const ROOT = new URL('..', import.meta.url).pathname;
const EXT = `${ROOT}dist/extension`;
const ok = (c, m) => { console.log(`${c ? '✔' : '✖'} ${m}`); if (!c) process.exitCode = 1; };

const ctx = await chromium.launchPersistentContext(`${ROOT}.data/li-profile`, {
  headless: false, viewport: { width: 1280, height: 1100 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
});
const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
const extId = new URL(sw.url()).host;
// Start clean so the run is repeatable.
await sw.evaluate(() => Promise.all([chrome.storage.sync.clear(), chrome.storage.local.clear()]));

// 1. Setup page
const setup = await ctx.newPage();
await setup.goto(`chrome-extension://${extId}/onboarding.html`);
ok((await setup.locator('.preset').count()) === 3, 'setup page shows 3 presets');
await setup.locator('.preset', { hasText: 'Only tech & jobs' }).click();
await setup.waitForTimeout(300);
ok(await setup.locator('.preset.on', { hasText: 'Only tech & jobs' }).count() === 1, 'preset selected');
await setup.screenshot({ path: `${ROOT}.data/smoke-setup.png`, fullPage: true });
const pagesBefore = ctx.pages().length;
const opened = ctx.waitForEvent('page');
await setup.getByRole('button', { name: /Done/ }).click();
await opened;
await new Promise((r) => setTimeout(r, 1500)); // the setup tab closes itself
ok(setup.isClosed(), 'setup tab closed');
const settings = await sw.evaluate(() => chrome.storage.sync.get('settings'));
ok(settings.settings?.onboarded === true, 'Done saves settings');
const feed = ctx.pages().find((p) => p.url().includes('linkedin.com')) ?? (await ctx.newPage());
ok(ctx.pages().length <= pagesBefore + 1, 'setup tab replaced by LinkedIn');

// 2. Feed filtering
if (!feed.url().includes('/feed')) await feed.goto('https://www.linkedin.com/feed/');
await feed.waitForTimeout(8000);
for (let i = 0; i < 4; i++) { await feed.mouse.move(640, 600); await feed.mouse.wheel(0, 1300); await feed.waitForTimeout(2000); }
const counts = await feed.evaluate(() => {
  const c = { show: 0, dim: 0, hide: 0 };
  document.querySelectorAll('[data-ff-action]').forEach((e) => c[e.getAttribute('data-ff-action')]++);
  return c;
});
console.log('  feed:', counts);
ok(counts.show + counts.dim + counts.hide > 3, 'posts were judged');
ok(counts.hide > 0, 'some posts hidden');
await feed.waitForTimeout(3500);
const { stats } = await sw.evaluate(() => chrome.storage.local.get('stats'));
ok(stats?.health === 'ok', `health reported ok (${stats?.health})`);

// 3. Learning: two 👎 on one author hides their posts
const target = await feed.evaluate(() => {
  for (const el of document.querySelectorAll('[data-ff-action="show"], [data-ff-action="dim"]')) {
    const b = [...el.querySelectorAll('button')].find((x) => /^Open control menu for post by /.test(x.getAttribute('aria-label') || ''));
    if (b) return b.getAttribute('aria-label').replace(/^Open control menu for post by /, '');
  }
  return null;
});
if (target) {
  await sw.evaluate((name) => chrome.storage.local.set({ authorVotes: { [`linkedin:${name.toLowerCase()}`]: -2 } }), target);
  await feed.waitForTimeout(1500);
  const action = await feed.evaluate((name) => {
    for (const el of document.querySelectorAll('[data-ff-action]')) {
      if ([...el.querySelectorAll('button')].some((x) => x.getAttribute('aria-label') === `Open control menu for post by ${name}`)) return el.getAttribute('data-ff-action');
    }
    return null;
  }, target);
  ok(action === 'hide', `author with two 👎 is hidden (${action})`);
} else ok(false, 'found a shown post to test learning on');

await feed.mouse.wheel(0, -99999);
await feed.waitForTimeout(1000);
await feed.screenshot({ path: `${ROOT}.data/smoke-feed.png` });
await sw.evaluate(() => Promise.all([chrome.storage.sync.clear(), chrome.storage.local.clear()]));
await ctx.close();

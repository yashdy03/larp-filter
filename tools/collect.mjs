// Saves posts from your LinkedIn feed to .data/posts.jsonl for labelling.
// Read-only: it scrolls and reads. It never clicks anything: likes, comments, or even "show more"
// (clicking scrolls the page back to the button and the feed stops loading).
// Usage: npm run collect -- [count=200]
import { chromium } from 'playwright';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { pageBundle } from './bundle.mjs';

const ROOT = new URL('..', import.meta.url).pathname;
const DATA = `${ROOT}.data`;
const OUT = `${DATA}/posts.jsonl`;
const want = Number(process.argv[2] ?? 200);
mkdirSync(DATA, { recursive: true });

const seen = new Set(existsSync(OUT) ? readFileSync(OUT, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l).id) : []);
const startCount = seen.size;
console.log(`${startCount} posts already saved; collecting up to ${want} new.`);

const ctx = await chromium.launchPersistentContext(`${DATA}/li-profile`, { headless: false, viewport: { width: 1280, height: 1000 } });
const page = ctx.pages()[0] ?? (await ctx.newPage());
await page.goto('https://www.linkedin.com/feed/');
const bundle = await pageBundle();

const deadline = Date.now() + 10 * 60_000;
while (!/linkedin\.com\/feed/.test(page.url())) {
  if (Date.now() > deadline) { console.log('Never reached the feed (log in in the window).'); process.exit(1); }
  await page.waitForTimeout(2000);
}
await page.waitForTimeout(5000);

const jitter = (a, b) => a + Math.random() * (b - a);
let added = 0, idle = 0, round = 0;
while (added < want && idle < 12) {
  round++;
  // Re-inject after LinkedIn's client-side navigations wipe globals.
  // Injected through DevTools (not eval), so LinkedIn's page security policy is untouched.
  if (!(await page.evaluate(() => !!window.__feedFilter?.Adapter))) await page.evaluate(`${bundle}\n;window.__feedFilter = FF; 1`);
  const fresh = await page.evaluate(() => {
    const FF = window.__feedFilter;
    const a = new FF.Adapter(FF.BUILTIN_RULES[0]);
    return a.findPosts(document).map((f) => {
      const p = a.extract(f);
      return { ...p, guess: FF.classifySync(p, FF.DEFAULT_PROFILE) };
    });
  });
  let n = 0;
  for (const p of fresh) {
    if (!p.text || seen.has(p.id)) continue;
    seen.add(p.id);
    appendFileSync(OUT, JSON.stringify({ ...p, collectedAt: new Date().toISOString() }) + '\n');
    n++; added++;
  }
  idle = n ? 0 : idle + 1;
  const pos = await page.evaluate(() => { const m = document.querySelector('main') ?? document.scrollingElement; return `${Math.round(m.scrollTop)}/${m.scrollHeight}`; });
  process.stdout.write(`\rround ${round}: on page ${fresh.length}, +${n}, ${added}/${want} new, scroll ${pos}`);
  // Wheel events go to what's under the pointer: keep it over the feed column.
  await page.mouse.move(640, 600);
  await page.mouse.wheel(0, jitter(1100, 1600));
  await page.waitForTimeout(jitter(1800, 3200));
  if (idle === 4) await page.screenshot({ path: `${DATA}/collect-stall.png` });
}
console.log(`\nSaved ${added} new posts (${seen.size} total) to .data/posts.jsonl`);

// Keep a snapshot of the page as a private regression fixture.
const stamp = new Date().toISOString().slice(0, 10);
mkdirSync(`${ROOT}test/fixtures/private`, { recursive: true });
writeFileSync(`${ROOT}test/fixtures/private/linkedin-feed-${stamp}.html`, await page.content());
await ctx.close();

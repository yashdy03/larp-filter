// Runs the LinkedIn adapter inside a real (headless) Chromium against saved pages.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { chromium, type Browser } from 'playwright';
// @ts-ignore plain JS helper
import { pageBundle } from '../tools/bundle.mjs';

let browser: Browser;
let bundle: string;
before(async () => { browser = await chromium.launch(); bundle = await pageBundle(); });
after(async () => { await browser?.close(); });

async function run(html: string) {
  const page = await browser.newPage();
  await page.route('**/*', (r) => r.abort());
  await page.setContent(html.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<meta[^>]+Content-Security-Policy[^>]*>/gi, ''), { waitUntil: 'domcontentloaded' });
  await page.addScriptTag({ content: bundle });
  const r = await page.evaluate(() => {
    // @ts-ignore injected global
    const a = new FF.Adapter(FF.BUILTIN_RULES[0]);
    // @ts-ignore injected global
    return { loaded: a.feedLoaded(document), posts: a.findPosts(document).map((f) => { const p = a.extract(f); return { ...p, v: FF.classifySync(p, FF.DEFAULT_PROFILE) }; }) };
  });
  await page.close();
  return r;
}

test('synthetic LinkedIn feed: finds, reads and classifies posts', async () => {
  const { loaded, posts } = await run(readFileSync(new URL('./fixtures/linkedin-synthetic.html', import.meta.url), 'utf8'));
  assert.equal(loaded, true);
  assert.equal(posts.length, 3);

  const [tech, moti, ad] = posts;
  assert.equal(tech.author, 'Dev Kumar');
  assert.match(tech.text, /^How we cut p99 latency/);
  assert.doesNotMatch(tech.text, /Staff Engineer|Follow|more/, 'header and buttons stay out of the body');
  assert.match(tech.header, /Asha Rao likes this/);
  assert.ok(tech.links.some((l: string) => l.includes('github.com')));
  assert.equal(tech.v.action, 'show');
  assert.equal(tech.v.label, 'technical');

  assert.doesNotMatch(moti.text, /Edited/);
  assert.equal(moti.media.image, true);
  assert.equal(moti.v.action, 'hide');

  assert.equal(ad.meta.promoted, true);
  assert.equal(ad.media.video, true);
  assert.equal(ad.text, 'Transform your business with our platform.', "video player text (time, buffer) isn't post text");
  assert.equal(ad.v.action, 'hide');
  assert.equal(ad.v.label, 'promo');
});

// Real saved feeds stay out of git (test/fixtures/private). Checked when present.
const priv = new URL('./fixtures/private/', import.meta.url);
const files = existsSync(priv) ? readdirSync(priv).filter((f) => f.endsWith('.html')) : [];
for (const f of files) {
  test(`saved feed ${f}: every post menu maps to one post with an author and text`, async () => {
    const html = readFileSync(new URL(f, priv), 'utf8');
    const menus = (html.match(/aria-label="Open control menu for post by /g) ?? []).length;
    const { loaded, posts } = await run(html);
    assert.equal(loaded, true);
    assert.ok(posts.length > 0);
    assert.equal(posts.length, menus);
    for (const p of posts) {
      assert.ok(p.author, 'author');
      assert.ok(p.text.length > 0, `text for ${p.author}`);
      assert.doesNotMatch(p.text, /^Feed post|Reaction button state/);
    }
  });
}

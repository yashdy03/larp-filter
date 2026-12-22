// Usage: node tools/inspect-fixture.mjs <saved-feed.html>  — shows what the adapter reads and how each post is classified.
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import { pageBundle } from './bundle.mjs';
const b = await chromium.launch(); const page = await b.newPage();
await page.route('**/*', (r) => r.abort());
await page.setContent(readFileSync(process.argv[2], 'utf8').replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<meta[^>]+Content-Security-Policy[^>]*>/gi, ''), { waitUntil: 'domcontentloaded' });
await page.addScriptTag({ content: await pageBundle() });
const out = await page.evaluate(() => {
  const a = new FF.Adapter(FF.BUILTIN_RULES[0]);
  return { loaded: a.feedLoaded(document), posts: a.findPosts(document).map((f) => { const p = a.extract(f); const v = FF.classifySync(p, FF.DEFAULT_PROFILE); return { author: p.author, header: p.header.slice(0, 90), text: p.text.slice(0, 160), len: p.text.length, media: p.media, meta: p.meta, links: p.links.slice(0,3), v: `${v.action} ${v.label} ${v.confidence.toFixed(2)} — ${v.reason}` }; }) };
});
console.log(JSON.stringify(out, null, 1));
await b.close();

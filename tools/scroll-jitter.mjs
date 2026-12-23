// Measures jitter while scrolling UP: frames where the scroll position moves the
// wrong way, plus which elements shifted. Compares with / without the extension.
// Usage: npm run build && node tools/scroll-jitter.mjs
import { chromium } from 'playwright';
const ROOT = new URL('..', import.meta.url).pathname;
const EXT = `${ROOT}dist/extension`;

async function run(withExt) {
  const ctx = await chromium.launchPersistentContext(`${ROOT}.data/li-profile`, {
    headless: false, viewport: { width: 1280, height: 1000 },
    args: withExt ? [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] : ['--disable-extensions'],
  });
  const page = ctx.pages()[0] ?? (await ctx.newPage());
  await page.goto('https://www.linkedin.com/feed/');
  await page.waitForTimeout(8000);
  // Down first, so there is something to scroll back up through.
  for (let i = 0; i < 30; i++) { await page.mouse.move(640, 600); await page.mouse.wheel(0, 900); await page.waitForTimeout(500); }
  await page.waitForTimeout(3000);

  await page.evaluate(() => {
    const sc = document.querySelector('main') ?? document.scrollingElement;
    const w = (window.__jit = { samples: [], shifts: [], mounts: 0 });
    const tick = () => { w.samples.push(sc.scrollTop); w.raf = requestAnimationFrame(tick); };
    tick();
    const describe = (n) => {
      if (!n || n.nodeType !== 1) return '?';
      const ff = n.closest?.('[data-ff-action]');
      return `${n.tagName.toLowerCase()}${ff ? `@post(${ff.getAttribute('data-ff-action')})` : ''}${n.closest?.('ff-bar') ? '@bar' : ''}`;
    };
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) for (const s of e.sources ?? []) {
        w.shifts.push({ v: e.value, node: describe(s.node), dy: Math.round(s.currentRect.y - s.previousRect.y), dh: Math.round(s.currentRect.height - s.previousRect.height) });
      }
    }).observe({ type: 'layout-shift' });
    // Do posts get re-mounted while scrolling up? Count anchors added.
    new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1 && (n.matches?.('[aria-label^="Open control menu for post by"]') || n.querySelector?.('[aria-label^="Open control menu for post by"]'))) w.mounts++; })
      .observe(document.body, { childList: true, subtree: true });
  });
  for (let i = 0; i < 30; i++) { await page.mouse.move(640, 600); await page.mouse.wheel(0, -900); await page.waitForTimeout(500); }
  const r = await page.evaluate(() => {
    const w = window.__jit;
    cancelAnimationFrame(w.raf);
    let wrong = 0, wrongPx = 0;
    for (let i = 1; i < w.samples.length; i++) { const d = w.samples[i] - w.samples[i - 1]; if (d > 0) { wrong++; wrongPx += d; } }
    const top = {};
    for (const s of w.shifts) top[s.node] = (top[s.node] ?? 0) + 1;
    return { frames: w.samples.length, wrongWayFrames: wrong, wrongWayPx: Math.round(wrongPx), shifts: w.shifts.length, remountedPosts: w.mounts,
      shiftSources: Object.entries(top).sort((a, b) => b[1] - a[1]).slice(0, 6), bigShifts: w.shifts.filter((s) => Math.abs(s.dy) > 50 || Math.abs(s.dh) > 50).slice(0, 8) };
  });
  await ctx.close();
  return r;
}

const which = process.argv[2] === 'with' ? [['with extension', true]] : [['without extension', false], ['with extension', true]];
for (const [name, ext] of which) {
  console.log(name, JSON.stringify(await run(ext), null, 1));
}

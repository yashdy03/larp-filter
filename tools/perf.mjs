// Measures scroll smoothness on the live feed with and without the extension:
// long tasks (main thread blocked > 50 ms) and layout shifts (content jumping).
// Usage: npm run build && node tools/perf.mjs
import { chromium } from 'playwright';
const ROOT = new URL('..', import.meta.url).pathname;
const EXT = `${ROOT}dist/extension`;

async function run(withExt, enabled = true) {
  const ctx = await chromium.launchPersistentContext(`${ROOT}.data/li-profile`, {
    headless: false, viewport: { width: 1280, height: 1000 },
    args: withExt ? [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] : ['--disable-extensions'],
  });
  if (withExt && !enabled) {
    const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
    await sw.evaluate(() => chrome.storage.sync.set({ settings: { enabled: false } }));
  }
  const page = ctx.pages()[0] ?? (await ctx.newPage());
  if (withExt) page.on('console', (m) => { if (m.text().startsWith('[ff-timing]')) console.log('   ', m.text()); });
  await page.addInitScript(() => {
    localStorage.setItem('ffDebug', '1');
    window.__perf = { long: [], shifts: 0, shiftCount: 0 };
    new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__perf.long.push(e.duration); }).observe({ type: 'longtask', buffered: true });
    new PerformanceObserver((l) => { for (const e of l.getEntries()) { window.__perf.shifts += e.value; window.__perf.shiftCount++; } }).observe({ type: 'layout-shift', buffered: true });
  });
  await page.goto('https://www.linkedin.com/feed/');
  await page.waitForTimeout(8000);
  await page.evaluate(() => { window.__perf.long = []; window.__perf.shifts = 0; window.__perf.shiftCount = 0; });
  // Scroll like a person: steady wheel steps for ~40 s.
  for (let i = 0; i < 60; i++) { await page.mouse.move(640, 600); await page.mouse.wheel(0, 500); await page.waitForTimeout(650); }
  const r = await page.evaluate(() => {
    const p = window.__perf;
    const posts = document.querySelectorAll('[data-ff-action]').length;
    const loaded = document.querySelectorAll('[aria-label^="Open control menu for post by"]').length;
    return { longTasks: p.long.length, longTotalMs: Math.round(p.long.reduce((a, b) => a + b, 0)), worstMs: Math.round(Math.max(0, ...p.long)), shiftScore: +p.shifts.toFixed(2), shifts: p.shiftCount, judged: posts, postsLoaded: loaded, frozenMsPerPost: Math.round(p.long.reduce((a, b) => a + b, 0) / Math.max(1, loaded)) };
  });
  if (withExt && !enabled) {
    const sw = ctx.serviceWorkers()[0];
    await sw?.evaluate(() => chrome.storage.sync.clear());
  }
  await ctx.close();
  return r;
}

const show = (name, r) => console.log(`${name.padEnd(22)} frozen ${String(r.longTotalMs).padStart(5)} ms in ${String(r.longTasks).padStart(2)} blocks · ${String(r.frozenMsPerPost).padStart(3)} ms/post · posts ${String(r.postsLoaded).padStart(3)} · jumps ${r.shiftScore} (${r.shifts})`);
show('without extension', await run(false));
show('extension switched off', await run(true, false));
show('extension on', await run(true));
show('extension on (again)', await run(true));

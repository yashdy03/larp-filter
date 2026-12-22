// Renders the extension icon (an original mark: a feed of cards, one kept, the rest faded)
// to the PNG sizes Chrome needs. Usage: node tools/make-icons.mjs
import { chromium } from 'playwright';
const OUT = new URL('../packages/extension/icons/', import.meta.url).pathname;
const svg = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
  <rect width="128" height="128" rx="28" fill="#0f766e"/>
  <rect x="26" y="22" width="76" height="18" rx="6" fill="#ffffff" opacity=".28"/>
  <rect x="20" y="48" width="88" height="32" rx="8" fill="#ffffff"/>
  <path d="M38 64 l8 8 l16 -16" fill="none" stroke="#0f766e" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
  <rect x="70" y="58" width="28" height="6" rx="3" fill="#0f766e" opacity=".35"/>
  <rect x="70" y="68" width="18" height="6" rx="3" fill="#0f766e" opacity=".35"/>
  <rect x="26" y="88" width="76" height="18" rx="6" fill="#ffffff" opacity=".28"/>
</svg>`;
const b = await chromium.launch();
const page = await b.newPage();
for (const size of [16, 32, 48, 128]) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<html><body style="margin:0;background:transparent">${svg.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body></html>`);
  await page.screenshot({ path: `${OUT}icon-${size}.png`, omitBackground: true });
}
await b.close();
console.log('icons written to', OUT);

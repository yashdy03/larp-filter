// Bundles the adapters + core into one IIFE (window.FF) for injecting into pages
// from Playwright (collector, tests). The extension has its own build.
import { build } from 'esbuild';
export async function pageBundle() {
  const r = await build({
    entryPoints: [new URL('../packages/extension/src/page-api.ts', import.meta.url).pathname],
    bundle: true, format: 'iife', globalName: 'FF', write: false, target: 'chrome120',
  });
  return r.outputFiles[0].text;
}

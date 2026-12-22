// Builds the extension into dist/extension. `--watch` rebuilds on change.
import { context, build } from 'esbuild';
import { cpSync, mkdirSync, rmSync } from 'node:fs';

const here = (p) => new URL(p, import.meta.url).pathname;
const out = here('../../dist/extension');
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync(here('manifest.json'), `${out}/manifest.json`);
for (const f of ['popup.html', 'onboarding.html', 'privacy.html']) cpSync(here(`src/${f}`), `${out}/${f}`);
cpSync(here('icons'), `${out}/icons`, { recursive: true });

const opts = {
  entryPoints: {
    content: here('src/content.ts'),
    background: here('src/background.ts'),
    popup: here('src/popup.ts'),
    onboarding: here('src/onboarding.ts'),
  },
  bundle: true, format: 'iife', target: 'chrome120', outdir: out, logLevel: 'info',
  // Store reviewers read the code: keep it readable.
  minify: false,
};
if (process.argv.includes('--watch')) await (await context(opts)).watch();
else await build(opts);

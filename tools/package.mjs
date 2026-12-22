// Builds and zips the extension for the Chrome Web Store: dist/feed-filter-<version>.zip
import { execFileSync } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
const ROOT = new URL('..', import.meta.url).pathname;
execFileSync('node', ['packages/extension/build.mjs'], { cwd: ROOT, stdio: 'inherit' });
const { version } = JSON.parse(readFileSync(`${ROOT}dist/extension/manifest.json`, 'utf8'));
const zip = `${ROOT}dist/larp-filter-${version}.zip`;
rmSync(zip, { force: true });
execFileSync('zip', ['-qr', '-X', zip, '.'], { cwd: `${ROOT}dist/extension` });
console.log(`\nReady to upload: dist/larp-filter-${version}.zip`);

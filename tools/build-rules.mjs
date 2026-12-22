// Writes docs/rules.json: the site rules the extension downloads to fix breakages
// without a store release. Bump an adapter's "version" when you change it, or
// installed extensions will keep their built-in copy.
import { cpSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
const ROOT = new URL('..', import.meta.url).pathname;
const dir = `${ROOT}packages/adapters/src/`;
const adapters = readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(dir + f, 'utf8')));
const { validateBundle } = await import(`${dir}validate.ts`);
const bundle = { publishedAt: new Date().toISOString(), adapters };
const err = validateBundle(bundle);
if (err) { console.error('Rules invalid:', err); process.exit(1); }
// docs/ is what GitHub Pages serves: the rules file and the privacy policy the store links to.
mkdirSync(`${ROOT}docs`, { recursive: true });
writeFileSync(`${ROOT}docs/rules.json`, JSON.stringify(bundle, null, 2));
cpSync(`${ROOT}packages/extension/src/privacy.html`, `${ROOT}docs/privacy.html`);
console.log(`docs/rules.json: ${adapters.map((a) => `${a.platform} v${a.version}`).join(', ')} (+ docs/privacy.html)`);

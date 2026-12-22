// Scores the classifier against your labels. The number that matters most:
// posts you WANT that it would hide. Junk getting through is the lesser evil.
// Usage: npm run eval [-- --verbose]
import { existsSync, readFileSync } from 'node:fs';
import { classifySync, DEFAULT_PROFILE, type Action, type Post, type Profile } from '../packages/core/src/index.ts';

const ROOT = new URL('..', import.meta.url).pathname;
const readJsonl = (f: string) => (existsSync(f) ? readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
const posts: Post[] = readJsonl(`${ROOT}.data/posts.jsonl`);
const labels = new Map<string, { target: Action; label: string | null }>();
for (const l of readJsonl(`${ROOT}.data/labels.jsonl`)) labels.set(l.id, l);
const profileFile = `${ROOT}.data/profile.json`;
const profile: Profile = existsSync(profileFile) ? { ...DEFAULT_PROFILE, ...JSON.parse(readFileSync(profileFile, 'utf8')) } : DEFAULT_PROFILE;
const verbose = process.argv.includes('--verbose');

const rows = posts.filter((p) => labels.has(p.id)).map((p) => ({ p, want: labels.get(p.id)!, got: classifySync(p, profile) }));
if (!rows.length) { console.log('No labelled posts yet. Run `npm run collect`, then `npm run label`.'); process.exit(0); }

const A: Action[] = ['show', 'dim', 'hide'];
const m: Record<Action, Record<Action, number>> = { show: { show: 0, dim: 0, hide: 0 }, dim: { show: 0, dim: 0, hide: 0 }, hide: { show: 0, dim: 0, hide: 0 } };
for (const r of rows) m[r.want.target][r.got.action]++;

const pct = (a: number, b: number) => (b ? `${((100 * a) / b).toFixed(0)}%` : '–');
const wanted = rows.filter((r) => r.want.target === 'show');
const junk = rows.filter((r) => r.want.target === 'hide');
const lostGood = wanted.filter((r) => r.got.action === 'hide');
const junkShown = junk.filter((r) => r.got.action === 'show');

console.log(`\n${rows.length} labelled posts\n`);
console.log('              filter →   show   dim  hide');
for (const w of A) console.log(`  you: ${w.padEnd(5)}         ${A.map((g) => String(m[w][g]).padStart(5)).join(' ')}`);
console.log(`\n  Wanted posts hidden:  ${lostGood.length}/${wanted.length} (${pct(lostGood.length, wanted.length)})   ← keep this near 0`);
console.log(`  Junk still shown:     ${junkShown.length}/${junk.length} (${pct(junkShown.length, junk.length)})`);
console.log(`  Junk hidden or dimmed: ${pct(junk.length - junkShown.length, junk.length)}`);
console.log(`  Exact match:          ${pct(rows.filter((r) => r.want.target === r.got.action).length, rows.length)}`);

const show = (title: string, list: typeof rows) => {
  if (!list.length) return;
  console.log(`\n${title}`);
  for (const r of list.slice(0, verbose ? 999 : 10)) console.log(`  - [${r.got.label} ${r.got.confidence.toFixed(2)}${r.want.label ? ` · you: ${r.want.label}` : ''}] ${r.p.author}: ${r.p.text.replace(/\s+/g, ' ').slice(0, 110)}`);
};
show('Wanted but hidden (fix these first):', lostGood);
show('Junk that got through:', junkShown);

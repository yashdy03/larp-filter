// Checks a rules file before it is used. Remote rules are data, never code:
// this rejects anything that isn't the expected shape or has a broken regex.
import type { AdapterRules } from './rules.ts';

const PLATFORMS = new Set(['linkedin', 'reddit', 'x', 'youtube', 'hn', 'generic']);
const MAX_PATTERN = 400;

function regexOk(src: unknown): src is string {
  if (typeof src !== 'string' || src.length > MAX_PATTERN) return false;
  try { new RegExp(src, 'iu'); return true; } catch { return false; }
}
const controlOk = (m: any) => m && typeof m === 'object' && (regexOk(m.label) || regexOk(m.text));
const listOk = (a: any) => Array.isArray(a) && a.length <= 30 && a.every(controlOk);

/** Returns the error, or null when the rules are usable. */
export function validateRules(r: any): string | null {
  if (!r || typeof r !== 'object') return 'not an object';
  if (!PLATFORMS.has(r.platform)) return `unknown platform ${r.platform}`;
  if (!Number.isInteger(r.version) || r.version < 1) return 'bad version';
  if (!regexOk(r.match?.host) || (r.match.path !== undefined && !regexOk(r.match.path))) return 'bad match';
  if (typeof r.controls !== 'string' || r.controls.length > 200) return 'bad controls selector';
  if (typeof document !== 'undefined') {
    try { document.createDocumentFragment().querySelector(r.controls); } catch { return 'controls selector does not parse'; }
  }
  if (!regexOk(r.post?.anchor?.label)) return 'bad post anchor';
  const css = r.post.anchor.css;
  if (css !== undefined) {
    if (typeof css !== 'string' || css.length > 200) return 'bad anchor css';
    if (typeof document !== 'undefined') { try { document.createDocumentFragment().querySelector(css); } catch { return 'anchor css does not parse'; } }
  }
  for (const k of ['bodyStart', 'bodyEnd', 'actionBar', 'feedLoaded']) if (!listOk(r[k])) return `bad ${k}`;
  if (!Array.isArray(r.strip) || !r.strip.every(regexOk)) return 'bad strip';
  if (r.ignore !== undefined && !listOk(r.ignore)) return 'bad ignore';
  if (typeof r.meta !== 'object') return 'bad meta';
  for (const m of Object.values<any>(r.meta)) for (const v of [m.header, m.body, m.control]) if (v !== undefined && !regexOk(v)) return 'bad meta pattern';
  return null;
}

/** Remote file format: a list of adapters plus a publish date. */
export interface RulesBundle { publishedAt: string; adapters: AdapterRules[] }

export function validateBundle(b: any): string | null {
  if (!b || !Array.isArray(b.adapters) || !b.adapters.length) return 'no adapters';
  for (const a of b.adapters) { const e = validateRules(a); if (e) return `${a?.platform}: ${e}`; }
  return null;
}

/** Built-in rules, replaced per platform by a remote file only when its version is newer. */
export function mergeRules(builtin: AdapterRules[], remote: AdapterRules[] | undefined): AdapterRules[] {
  const byPlatform = new Map(builtin.map((r) => [r.platform, r]));
  for (const r of remote ?? []) {
    const cur = byPlatform.get(r.platform);
    if (!cur || r.version > cur.version) byPlatform.set(r.platform, r);
  }
  return [...byPlatform.values()];
}

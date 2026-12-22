import { Adapter } from './engine.ts';
import type { AdapterRules } from './rules.ts';
import linkedin from './linkedin.json' with { type: 'json' };

export { Adapter, labelOf, postId } from './engine.ts';
export type { AdapterRules } from './rules.ts';

export const BUILTIN_RULES: AdapterRules[] = [linkedin as AdapterRules];

export function adapterFor(loc: { hostname: string; pathname: string }, rules = BUILTIN_RULES): Adapter | null {
  for (const r of rules) {
    const a = new Adapter(r);
    if (a.matches(loc)) return a;
  }
  return null;
}
export { validateRules, validateBundle, mergeRules, type RulesBundle } from './validate.ts';

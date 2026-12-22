import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BUILTIN_RULES, mergeRules, validateBundle, validateRules } from '../packages/adapters/src/index.ts';

const li = BUILTIN_RULES[0];

test('built-in rules pass validation', () => {
  for (const r of BUILTIN_RULES) assert.equal(validateRules(r), null, r.platform);
  assert.equal(validateBundle({ publishedAt: 'x', adapters: BUILTIN_RULES }), null);
});

test('rejects broken or hostile rules', () => {
  assert.match(validateRules({ ...li, platform: 'myspace' })!, /platform/);
  assert.match(validateRules({ ...li, version: 0 })!, /version/);
  assert.match(validateRules({ ...li, post: { anchor: { label: '([' } } })!, /anchor/);
  assert.match(validateRules({ ...li, bodyEnd: [{ label: 'x'.repeat(1000) }] })!, /bodyEnd/);
  assert.match(validateRules({ ...li, strip: [42] })!, /strip/);
  assert.notEqual(validateBundle({ adapters: [] }), null);
  assert.notEqual(validateBundle({ adapters: [{ ...li, match: null }] }), null);
});

test('remote rules replace built-in ones only when newer', () => {
  const newer = { ...li, version: li.version + 1 };
  const older = { ...li, version: li.version - 1 || 0 };
  assert.equal(mergeRules(BUILTIN_RULES, [newer])[0].version, li.version + 1);
  assert.equal(mergeRules(BUILTIN_RULES, [older])[0].version, li.version);
  assert.equal(mergeRules(BUILTIN_RULES, undefined)[0], li);
});

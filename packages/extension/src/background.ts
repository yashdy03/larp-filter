// Background worker: toolbar badge, first-run setup, and remote rule updates.
import { validateBundle, type RulesBundle } from '../../adapters/src/index.ts';
import { RULES_CHECK_HOURS, RULES_RETRY_MINUTES, RULES_URL } from './config.ts';
import type { Stats } from './settings.ts';

chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === 'install') chrome.tabs.create({ url: chrome.runtime.getURL('onboarding.html') });
  chrome.alarms.create('rules', { periodInMinutes: RULES_CHECK_HOURS * 60, delayInMinutes: 1 });
});
chrome.runtime.onStartup.addListener(() => { void updateRules('startup'); });
chrome.alarms.onAlarm.addListener((a) => { if (a.name === 'rules') void updateRules('schedule'); });

/** Fetch the hosted rules file; keep it only if it validates. Never runs fetched code. */
async function updateRules(why: string): Promise<void> {
  if (!RULES_URL) return;
  const { rulesCheckedAt = 0 } = await chrome.storage.local.get('rulesCheckedAt');
  if (why === 'broken' && Date.now() - (rulesCheckedAt as number) < RULES_RETRY_MINUTES * 60_000) return;
  await chrome.storage.local.set({ rulesCheckedAt: Date.now() });
  try {
    const res = await fetch(RULES_URL, { cache: 'no-cache' });
    if (!res.ok) return;
    const bundle = (await res.json()) as RulesBundle;
    const err = validateBundle(bundle);
    if (err) { console.warn('[feed-filter] remote rules rejected:', err); return; }
    await chrome.storage.local.set({ remoteRules: bundle });
  } catch (e) {
    console.warn('[feed-filter] rules update failed', e);
  }
}

chrome.runtime.onMessage.addListener((msg: { type: string; stats?: Stats }, sender) => {
  if (msg.type !== 'stats' || !msg.stats || !sender.tab?.id) return;
  const tabId = sender.tab.id;
  const s = msg.stats;
  if (s.health === 'broken') {
    void updateRules('broken');
    chrome.action.setBadgeBackgroundColor({ tabId, color: '#d93025' });
    chrome.action.setBadgeText({ tabId, text: '!' });
    chrome.action.setTitle({ tabId, title: `LARP Filter: can't find posts on ${s.platform}. The site probably changed; checking for a fix.` });
  } else {
    const hidden = s.counts.hide;
    chrome.action.setBadgeBackgroundColor({ tabId, color: '#5f6368' });
    chrome.action.setBadgeText({ tabId, text: hidden ? String(hidden) : '' });
    chrome.action.setTitle({ tabId, title: `LARP Filter: ${s.counts.show} shown, ${s.counts.dim} dimmed, ${hidden} hidden` });
  }
});

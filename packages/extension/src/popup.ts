import { loadAuthorVotes, loadSettings, saveSettings, type FeedbackItem, type Stats } from './settings.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

function showStats(s?: Stats) {
  const h = $('health');
  if (!s || Date.now() - s.at > 10 * 60_000) { h.className = 'health'; h.textContent = 'Open your LinkedIn feed to start.'; return; }
  h.className = `health ${s.health}`;
  h.textContent =
    s.health === 'ok' ? `Working on ${s.platform}.`
    : s.health === 'broken' ? `Can't find posts on ${s.platform}. The site probably changed; a fix is being looked for.`
    : `Waiting for the ${s.platform} feed to load…`;
  $('c-show').textContent = String(s.counts.show);
  $('c-dim').textContent = String(s.counts.dim);
  $('c-hide').textContent = String(s.counts.hide);
}

async function refreshFoot() {
  const [{ feedback = [] }, votes, { stats }] = await Promise.all([chrome.storage.local.get('feedback'), loadAuthorVotes(), chrome.storage.local.get('stats')]);
  const learned = Object.values(votes).filter((v) => Math.abs(v) >= 2).length;
  const v = chrome.runtime.getManifest().version;
  $('foot').textContent = `${(feedback as FeedbackItem[]).length} votes · ${learned} authors learned · v${v}${(stats as Stats | undefined)?.rulesVersion ? ` · rules ${(stats as Stats).rulesVersion}` : ''}`;
}

async function main() {
  const settings = await loadSettings();
  const en = $<HTMLInputElement>('enabled');
  en.checked = settings.enabled;
  en.onchange = async () => { const s = await loadSettings(); s.enabled = en.checked; await saveSettings(s); };

  $('settings').onclick = () => chrome.runtime.openOptionsPage();

  $('export').onclick = async () => {
    const { feedback = [] } = await chrome.storage.local.get('feedback');
    const blob = new Blob([(feedback as FeedbackItem[]).map((f) => JSON.stringify(f)).join('\n') + '\n'], { type: 'application/x-ndjson' });
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `larp-filter-votes-${new Date().toISOString().slice(0, 10)}.jsonl` });
    a.click();
  };

  $('forget').onclick = async () => {
    if (!confirm('Forget which authors you like or dislike? Your settings stay.')) return;
    await chrome.storage.local.set({ authorVotes: {} });
    void refreshFoot();
  };

  const { stats } = await chrome.storage.local.get('stats');
  showStats(stats as Stats | undefined);
  void refreshFoot();
  chrome.storage.onChanged.addListener((c, area) => {
    if (area === 'local' && c.stats) showStats(c.stats.newValue as Stats);
    if (area === 'local' && (c.feedback || c.authorVotes)) void refreshFoot();
  });
}

void main();

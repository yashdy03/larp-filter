// Runs on supported sites: finds posts, classifies them, hides / dims / shows.
import { Adapter, BUILTIN_RULES, mergeRules, validateBundle, type AdapterRules, type RulesBundle } from '../../adapters/src/index.ts';
import { classifySync, type Action, type Label, type Post, type Profile, type Verdict } from '../../core/src/index.ts';
import {
  authorKey, loadAuthorVotes, loadSettings, MAX_FEEDBACK,
  type AuthorVotes, type FeedbackItem, type Settings, type Stats,
} from './settings.ts';

const ATTR = 'data-ff-action';
const BAR = 'ff-bar';
const BROKEN_AFTER_MS = 8000;

let settings: Settings;
let profile: Profile;
let authorVotes: AuthorVotes = {};
let rules: AdapterRules[] = BUILTIN_RULES;
let adapter: Adapter | null = null;
let adapterFor = '';

/** Per post root: the post we read and what we decided (roots get reused when the feed re-renders). */
const state = new WeakMap<Element, { post: Post; verdict: Verdict }>();
/** Verdicts by post id, so a re-rendered post isn't re-scored. Cleared when settings change. */
const verdicts = new Map<string, Verdict>();
/** What you chose on a post (show / hide) this session; wins over everything. */
const overrides = new Map<string, Action>();
let loadedSince = 0;
let lastFound = 0;

// ---------- settings, learned authors, rules ----------

/** Your settings plus authors learned from votes. */
function effectiveProfile(): Profile {
  const n = settings.authorVotesToDecide;
  const show = [...settings.profile.alwaysShowAuthors];
  const hide = [...settings.profile.alwaysHideAuthors];
  if (n > 0) {
    const platform = adapter?.rules.platform ?? 'linkedin';
    for (const [k, v] of Object.entries(authorVotes)) {
      if (!k.startsWith(`${platform}:`)) continue;
      const name = k.slice(platform.length + 1);
      if (v >= n) show.push(name);
      else if (v <= -n) hide.push(name);
    }
  }
  return { ...settings.profile, alwaysShowAuthors: show, alwaysHideAuthors: hide };
}

async function loadRules() {
  const { remoteRules } = await chrome.storage.local.get('remoteRules');
  const bundle = remoteRules as RulesBundle | undefined;
  // Checked again here: the page is where a bad selector would hurt.
  rules = bundle && !validateBundle(bundle) ? mergeRules(BUILTIN_RULES, bundle.adapters) : BUILTIN_RULES;
  adapter = null;
  adapterFor = '';
}

function currentAdapter(): Adapter | null {
  const key = location.hostname + location.pathname;
  if (key === adapterFor) return adapter;
  adapterFor = key;
  adapter = null;
  for (const r of rules) {
    const a = new Adapter(r);
    if (a.matches(location)) { adapter = a; break; }
  }
  return adapter;
}

// ---------- UI ----------

function injectStyle() {
  if (document.getElementById('ff-style')) return;
  const s = document.createElement('style');
  s.id = 'ff-style';
  s.textContent = `
    [${ATTR}="hide"] > :not(${BAR}) { display: none !important; }
    [${ATTR}="dim"] > :not(${BAR}) { opacity: .45; max-height: 160px; overflow: hidden !important; transition: opacity .15s; }
    [${ATTR}="dim"]:hover > :not(${BAR}) { opacity: 1; }
    ${BAR} { display: block; }
  `;
  document.head.append(s);
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

function describe(v: Verdict, action: Action, fromYou: boolean): string {
  if (fromYou) return action === 'hide' ? 'Hidden by you' : '✓ shown by you';
  const why = v.stage === 'override' || v.stage === 'rules' ? v.reason : `${v.label}${v.confidence < profile.minConfidence ? ' (unsure)' : ''}`;
  return `${action === 'hide' ? 'Hidden' : action === 'dim' ? 'Dimmed' : '✓'} · ${why}`;
}

function renderBar(root: Element, post: Post, v: Verdict, action: Action, fromYou: boolean) {
  let bar = root.querySelector(`:scope > ${BAR}`) as HTMLElement | null;
  if (!settings.showLabels && action === 'show' && !fromYou) { bar?.remove(); return; }
  if (!bar) {
    bar = document.createElement(BAR);
    bar.attachShadow({ mode: 'open' });
    root.prepend(bar);
  }
  const hidden = action === 'hide';
  bar.shadowRoot!.innerHTML = `
    <style>
      :host { all: initial; }
      .b { font: 12px/1.4 -apple-system, system-ui, sans-serif; color: #666; display: flex; gap: 8px; align-items: center;
           padding: ${hidden ? '8px 12px' : '2px 12px'}; margin: ${hidden ? '0 0 8px' : '0'};
           background: ${hidden ? '#f3f2ef' : 'transparent'}; border-radius: 8px; }
      .why { flex: 1; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
      button { all: unset; cursor: pointer; padding: 0 4px; border-radius: 4px; }
      button:hover { background: #e0dfdc; color: #000; }
    </style>
    <div class="b">
      <span class="why">${escapeHtml(describe(v, action, fromYou))}${hidden && post.author ? ` · ${escapeHtml(post.author)}` : ''}</span>
      ${action === 'show' ? '' : '<button data-a="show">show</button>'}
      <button data-a="up" title="More like this">👍</button>
      <button data-a="down" title="Less like this">👎</button>
    </div>`;
  bar.shadowRoot!.querySelectorAll('button').forEach((b) =>
    b.addEventListener('click', (e) => { e.stopPropagation(); void onUserAction(root, (b as HTMLElement).dataset.a as 'show' | 'up' | 'down'); }),
  );
}

function apply(root: Element, post: Post, verdict: Verdict) {
  const mine = overrides.get(post.id);
  const action = mine ?? verdict.action;
  root.setAttribute(ATTR, action);
  renderBar(root, post, verdict, action, mine !== undefined);
}

// ---------- votes ----------

async function onUserAction(root: Element, a: 'show' | 'up' | 'down') {
  const st = state.get(root);
  if (!st) return;
  const { post, verdict } = st;
  overrides.set(post.id, a === 'down' ? 'hide' : 'show');
  apply(root, post, verdict);
  if (a === 'show') return;

  const item: FeedbackItem = {
    id: post.id, platform: post.platform, author: post.author, header: post.header, text: post.text.slice(0, 3000),
    links: post.links, media: post.media, meta: post.meta,
    verdict: { action: verdict.action, label: verdict.label, confidence: verdict.confidence, stage: verdict.stage },
    vote: a, at: Date.now(),
  };
  const { feedback = [] } = await chrome.storage.local.get('feedback');
  const list = (feedback as FeedbackItem[]).filter((f) => f.id !== item.id);
  list.push(item);

  if (post.author) {
    const k = authorKey(post.platform, post.author);
    authorVotes[k] = (authorVotes[k] ?? 0) + (a === 'up' ? 1 : -1);
  }
  await chrome.storage.local.set({ feedback: list.slice(-MAX_FEEDBACK), authorVotes });
  // An author may have just crossed the threshold: re-judge what's on screen.
  rejudge();
}

// ---------- scanning ----------

function scan() {
  const a = currentAdapter();
  if (!a || !settings?.enabled) return;
  injectStyle();
  const found = a.findPosts(document);
  lastFound = found.length;
  for (const f of found) {
    const post = a.extract(f);
    if (!post.text && !post.author) continue;
    const prev = state.get(f.root);
    if (prev && prev.post.id === post.id && f.root.hasAttribute(ATTR)) continue;
    let verdict = verdicts.get(post.id);
    if (!verdict) { verdict = classifySync(post, profile); verdicts.set(post.id, verdict); }
    state.set(f.root, { post, verdict });
    apply(f.root, post, verdict);
  }
  reportStats();
}

/** Forget verdicts (not your per-post choices) and score everything again. */
function rejudge() {
  profile = effectiveProfile();
  verdicts.clear();
  document.querySelectorAll(`[${ATTR}]`).forEach((el) => el.removeAttribute(ATTR));
  scan();
}

function clearAll() {
  document.querySelectorAll(`[${ATTR}]`).forEach((el) => {
    el.removeAttribute(ATTR);
    el.querySelector(`:scope > ${BAR}`)?.remove();
  });
}

let statsTimer = 0;
function reportStats() {
  clearTimeout(statsTimer);
  statsTimer = window.setTimeout(() => {
    const a = currentAdapter();
    if (!a) return;
    const loaded = a.feedLoaded(document);
    if (loaded && !loadedSince) loadedSince = Date.now();
    const health: Stats['health'] = !loaded ? 'waiting' : lastFound > 0 ? 'ok' : Date.now() - loadedSince > BROKEN_AFTER_MS ? 'broken' : 'waiting';
    const counts: Record<Action, number> = { show: 0, dim: 0, hide: 0 };
    const byLabel: Partial<Record<Label, number>> = {};
    for (const [id, v] of verdicts) {
      counts[overrides.get(id) ?? v.action]++;
      byLabel[v.label] = (byLabel[v.label] ?? 0) + 1;
    }
    const stats: Stats = { at: Date.now(), platform: a.rules.platform, health, counts, byLabel, rulesVersion: a.rules.version };
    void chrome.storage.local.set({ stats });
    chrome.runtime.sendMessage({ type: 'stats', stats }).catch(() => {});
  }, 500);
}

async function main() {
  [settings, authorVotes] = await Promise.all([loadSettings(), loadAuthorVotes()]);
  await loadRules();
  currentAdapter();
  profile = effectiveProfile();

  let t = 0;
  const schedule = () => { clearTimeout(t); t = window.setTimeout(scan, 250); };
  new MutationObserver((muts) => {
    // Ignore our own bar edits.
    if (muts.every((m) => (m.target as Element).closest?.(BAR) || [...m.addedNodes].every((n) => (n as Element).tagName?.toLowerCase() === BAR))) return;
    schedule();
  }).observe(document.body, { childList: true, subtree: true });
  // The health check needs a tick even when the page is quiet.
  setInterval(() => { if (adapter) reportStats(); }, 3000);

  chrome.storage.onChanged.addListener(async (changes, area) => {
    if (area === 'sync' && changes.settings) {
      settings = await loadSettings();
      if (!settings.enabled) { clearAll(); return; }
      clearAll();
      rejudge();
    }
    if (area === 'local' && changes.remoteRules) { await loadRules(); clearAll(); rejudge(); }
    if (area === 'local' && changes.authorVotes && !changes.feedback) { authorVotes = (changes.authorVotes.newValue ?? {}) as AuthorVotes; rejudge(); }
  });
  scan();
}

void main();

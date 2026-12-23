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

// ---------- debug timing (off unless localStorage.ffDebug = '1' on the page) ----------
const DEBUG = (() => { try { return localStorage.getItem('ffDebug') === '1'; } catch { return false; } })();
const timing: Record<string, { ms: number; n: number }> = {};
function timed<T>(name: string, f: () => T): T {
  if (!DEBUG) return f();
  const t0 = performance.now();
  try { return f(); } finally { const e = (timing[name] ??= { ms: 0, n: 0 }); e.ms += performance.now() - t0; e.n++; }
}
if (DEBUG) setInterval(() => console.log('[ff-timing]', JSON.stringify(Object.fromEntries(Object.entries(timing).map(([k, v]) => [k, `${v.ms.toFixed(0)}ms/${v.n}`])))), 5000);

// ---------- scanning ----------
// Work is incremental: a post is read when it appears or when something inside it
// changes, never on every page mutation. Decisions are made inside the mutation
// callback, before the browser paints, so posts don't appear and then collapse.

/** The post anchor for each post root we know about. */
const rootAnchor = new WeakMap<Element, Element>();
/** Post roots on the page we manage (pruned when they leave the DOM). */
const liveRoots = new Set<Element>();
/** Roots whose post hadn't rendered its text yet: retried when they change. */
const pending = new Set<Element>();
const seenAnchors = new WeakSet<Element>();
/** How many times each post root was re-judged after its first decision. */
const redecided = new WeakMap<Element, number>();
const MAX_REDECIDE = 3;
/** The last post judged per author, to re-apply instantly when the site rebuilds that post. */
const lastByAuthor = new Map<string, { post: Post; verdict: Verdict }>();

function needsBar(action: Action, fromYou: boolean) {
  return action !== 'show' || fromYou || settings.showLabels;
}

const dbg = (...x: unknown[]) => { if (DEBUG) console.log('[ff]', ...x); };

function processRoot(a: Adapter, root: Element) {
  let anchor = rootAnchor.get(root);
  if (!anchor || !root.contains(anchor)) {
    // The site re-rendered the post's header: find its anchor again.
    anchor = a.anchorsIn(root)[0];
    if (!anchor) return;
    rootAnchor.set(root, anchor);
  }
  // Don't judge a half-rendered post: a decision on partial text flips later and makes the feed jump.
  if (!a.isComplete(root)) {
    pending.add(root);
    // But if the site is rebuilding a post we already judged (it does this when you scroll back up),
    // re-apply that decision now, so it doesn't flash at full size and then collapse.
    const known = lastByAuthor.get(a.authorOf(anchor));
    dbg('incomplete', a.authorOf(anchor), 'known=', known?.verdict.action, 'hasAttr=', root.getAttribute(ATTR));
    if (known && !root.hasAttribute(ATTR)) {
      state.set(root, known);
      apply(root, known.post, known.verdict);
    }
    return;
  }
  const post = timed('extract', () => a.extract({ root, anchor: anchor as Element }));
  if (!post.text && !post.author) { pending.add(root); return; }
  pending.delete(root);

  const prev = state.get(root);
  if (prev && prev.post.id === post.id && root.hasAttribute(ATTR)) {
    // Same post, already decided. Only restore our bar if the site's re-render removed it.
    const mine = overrides.get(post.id);
    const action = mine ?? prev.verdict.action;
    if (needsBar(action, mine !== undefined) && !root.querySelector(`:scope > ${BAR}`)) apply(root, post, prev.verdict);
    return;
  }
  dbg('decide', post.author, post.id, 'prev=', prev?.post.id, prev?.verdict.action, 'len=', post.text.length, JSON.stringify(post.text.slice(0, 60)));
  // Stability: a post that only grew (same author, same start) keeps its decision, and no post
  // is re-judged more than MAX_REDECIDE times. Flipping hide ↔ show is what makes the feed jump.
  if (prev && prev.post.author === post.author) {
    const n = (redecided.get(root) ?? 0) + 1;
    redecided.set(root, n);
    const grew = post.text.startsWith(prev.post.text.slice(0, 120)) || prev.post.text.startsWith(post.text.slice(0, 120));
    if (grew || n > MAX_REDECIDE) {
      state.set(root, { post: { ...post, id: prev.post.id }, verdict: prev.verdict });
      if (!root.hasAttribute(ATTR)) apply(root, prev.post, prev.verdict);
      return;
    }
  }
  let verdict = verdicts.get(post.id);
  if (!verdict) { const v = timed('classify', () => classifySync(post, profile)); verdict = v; verdicts.set(post.id, v); }
  state.set(root, { post, verdict });
  if (post.author) lastByAuthor.set(post.author, { post, verdict });
  timed('apply', () => apply(root, post, verdict!));
}

function processAnchor(a: Adapter, anchor: Element) {
  seenAnchors.add(anchor);
  const root = timed('rootFor', () => a.rootFor(anchor));
  if (!root) return;
  rootAnchor.set(root, anchor);
  liveRoots.add(root);
  processRoot(a, root);
}

/** Full pass: only anchors we haven't seen. Cheap thanks to the anchor CSS hint. */
function sweep() { timed('sweep', sweepInner); }
function sweepInner() {
  const a = currentAdapter();
  if (!a || !settings?.enabled) return;
  injectStyle();
  for (const anchor of a.anchorsIn(document)) if (!seenAnchors.has(anchor)) processAnchor(a, anchor);
  reportStats();
}

function onMutations(muts: MutationRecord[]) { timed('mutations', () => onMutationsInner(muts)); }
function onMutationsInner(muts: MutationRecord[]) {
  const a = currentAdapter();
  if (!a || !settings?.enabled) return;
  const dirty = new Set<Element>();
  const fresh: Element[] = [];
  for (const m of muts) {
    for (const n of m.addedNodes) {
      if (n.nodeType !== 1 || (n as Element).tagName.toLowerCase() === BAR) continue;
      for (const anchor of timed('anchorsIn', () => a.anchorsIn(n as Element))) if (!seenAnchors.has(anchor)) fresh.push(anchor);
    }
    const t = (m.target.nodeType === 1 ? m.target : m.target.parentElement) as Element | null;
    if (!t || t.tagName.toLowerCase() === BAR) continue;
    const decided = t.closest(`[${ATTR}]`);
    if (decided) dirty.add(decided);
    else if (pending.size) for (const r of pending) if (r.contains(t)) dirty.add(r);
  }
  if (!fresh.length && !dirty.size) return;
  injectStyle();
  for (const anchor of fresh) processAnchor(a, anchor);
  if (DEBUG) { const e = (timing.dirtyRoots ??= { ms: 0, n: 0 }); e.n += dirty.size; }
  for (const root of dirty) if (root.isConnected) processRoot(a, root);
  reportStats();
}

/** Forget verdicts (not your per-post choices) and score everything again. */
function rejudge() {
  profile = effectiveProfile();
  verdicts.clear();
  lastByAuthor.clear();
  const a = currentAdapter();
  if (!a || !settings.enabled) return;
  for (const root of liveRoots) {
    if (!root.isConnected) { liveRoots.delete(root); continue; }
    state.delete(root);
    root.removeAttribute(ATTR);
    processRoot(a, root);
  }
  sweep();
}

function clearAll() {
  document.querySelectorAll(`[${ATTR}]`).forEach((el) => {
    el.removeAttribute(ATTR);
    el.querySelector(`:scope > ${BAR}`)?.remove();
    state.delete(el);
  });
}

let statsTimer = 0;
let lastStatsKey = '';
let lastStatsAt = 0;
function reportStats() {
  if (statsTimer) return;
  statsTimer = window.setTimeout(() => {
    statsTimer = 0;
    const a = currentAdapter();
    if (!a) return;
    for (const r of liveRoots) if (!r.isConnected) liveRoots.delete(r);
    const found = liveRoots.size;
    // Looking for "feed loaded" walks the page, so only do it while no posts are found.
    let health: Stats['health'] = 'ok';
    if (!found) {
      const loaded = a.feedLoaded(document);
      if (loaded && !loadedSince) loadedSince = Date.now();
      health = !loaded ? 'waiting' : Date.now() - loadedSince > BROKEN_AFTER_MS ? 'broken' : 'waiting';
    }
    const counts: Record<Action, number> = { show: 0, dim: 0, hide: 0 };
    const byLabel: Partial<Record<Label, number>> = {};
    for (const [id, v] of verdicts) {
      counts[overrides.get(id) ?? v.action]++;
      byLabel[v.label] = (byLabel[v.label] ?? 0) + 1;
    }
    const key = JSON.stringify([health, counts, a.rules.version]);
    // Write only when something changed (or once a minute, so the popup knows it's alive).
    if (key === lastStatsKey && Date.now() - lastStatsAt < 60_000) return;
    lastStatsKey = key;
    lastStatsAt = Date.now();
    const stats: Stats = { at: Date.now(), platform: a.rules.platform, health, counts, byLabel, rulesVersion: a.rules.version };
    void chrome.storage.local.set({ stats });
    chrome.runtime.sendMessage({ type: 'stats', stats }).catch(() => {});
  }, 1000);
}

async function main() {
  [settings, authorVotes] = await Promise.all([loadSettings(), loadAuthorVotes()]);
  await loadRules();
  currentAdapter();
  profile = effectiveProfile();

  new MutationObserver(onMutations).observe(document.body, { childList: true, subtree: true });
  // Safety net for anything the observer missed (and for the health check on quiet pages).
  setInterval(sweep, 3000);

  chrome.storage.onChanged.addListener(async (changes, area) => {
    if (area === 'sync' && changes.settings) {
      settings = await loadSettings();
      clearAll();
      if (settings.enabled) rejudge();
    }
    if (area === 'local' && changes.remoteRules) { await loadRules(); clearAll(); rejudge(); }
    if (area === 'local' && changes.authorVotes && !changes.feedback) { authorVotes = (changes.authorVotes.newValue ?? {}) as AuthorVotes; rejudge(); }
  });
  sweep();
}

void main();

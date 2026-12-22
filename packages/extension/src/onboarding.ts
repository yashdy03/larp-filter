// Setup page (opened on install) and full settings page (options).
import { LABEL_INFO, LABELS, PRESETS, type Action } from '../../core/src/index.ts';
import { loadSettings, saveSettings, type Settings } from './settings.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const lines = (s: string) => s.split('\n').map((x) => x.trim()).filter(Boolean);
const ACTIONS: Action[] = ['show', 'dim', 'hide'];

let settings: Settings;
let savedTimer = 0;

async function save() {
  await saveSettings(settings);
  const el = $('saved');
  el.classList.add('show');
  clearTimeout(savedTimer);
  savedTimer = window.setTimeout(() => el.classList.remove('show'), 1200);
}

function matchingPreset(): string | null {
  return PRESETS.find((p) => LABELS.every((l) => (settings.profile.actions[l] ?? settings.profile.defaultAction) === p.actions[l]))?.id ?? null;
}

function renderPresets() {
  const on = matchingPreset();
  $('presets').innerHTML = PRESETS.map((p) => `<button class="preset ${p.id === on ? 'on' : ''}" data-id="${p.id}"><b>${p.name}</b><span>${p.blurb}</span></button>`).join('');
}

function renderLabels() {
  $('labels').innerHTML = LABELS.map((l) => {
    const cur = settings.profile.actions[l] ?? settings.profile.defaultAction;
    return `<tr><td class="l"><b>${l}</b><span>${LABEL_INFO[l]}</span></td><td style="text-align:right"><span class="seg" data-l="${l}">${ACTIONS.map((a) => `<button data-a="${a}" class="${a === cur ? 'on' : ''}">${a}</button>`).join('')}</span></td></tr>`;
  }).join('');
}

async function main() {
  settings = await loadSettings();
  // First run: start from the focused preset unless the user already picked something.
  if (!settings.onboarded && !matchingPreset()) settings.profile.actions = { ...PRESETS[0].actions };
  renderPresets();
  renderLabels();

  $('presets').onclick = (e) => {
    const id = (e.target as HTMLElement).closest<HTMLElement>('.preset')?.dataset.id;
    const p = PRESETS.find((x) => x.id === id);
    if (!p) return;
    settings.profile.actions = { ...p.actions };
    renderPresets(); renderLabels(); void save();
  };
  $('labels').onclick = (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button[data-a]');
    const l = b?.closest<HTMLElement>('.seg')?.dataset.l as (typeof LABELS)[number] | undefined;
    if (!b || !l) return;
    settings.profile.actions[l] = b.dataset.a as Action;
    renderPresets(); renderLabels(); void save();
  };

  const interest = $<HTMLTextAreaElement>('interest');
  interest.value = settings.profile.interestTerms.join('\n');
  interest.onchange = () => { settings.profile.interestTerms = lines(interest.value); void save(); };
  const block = $<HTMLTextAreaElement>('block');
  block.value = settings.profile.blockTerms.join('\n');
  block.onchange = () => { settings.profile.blockTerms = lines(block.value); void save(); };

  const learn = $<HTMLInputElement>('learn');
  learn.checked = settings.authorVotesToDecide > 0;
  learn.onchange = () => { settings.authorVotesToDecide = learn.checked ? 2 : 0; void save(); };
  const sl = $<HTMLInputElement>('showLabels');
  sl.checked = settings.showLabels;
  sl.onchange = () => { settings.showLabels = sl.checked; void save(); };

  $('done').onclick = async () => {
    settings.onboarded = true;
    await saveSettings(settings);
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    await chrome.tabs.create({ url: 'https://www.linkedin.com/feed/' });
    if (tab?.id) chrome.tabs.remove(tab.id);
  };
}

void main();

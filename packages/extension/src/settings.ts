import { DEFAULT_PROFILE, type Action, type Label, type Profile, type Verdict } from '../../core/src/index.ts';

export interface Settings {
  enabled: boolean;
  /** Show the small "✓ job · 👍 👎" line on shown posts too. */
  showLabels: boolean;
  /** Set once the user finishes the setup page. */
  onboarded: boolean;
  /** Learn from votes: after this many 👎 (or 👍) on one author, hide (or show) all their posts. 0 = off. */
  authorVotesToDecide: number;
  profile: Profile;
}

export const DEFAULT_SETTINGS: Settings = { enabled: true, showLabels: false, onboarded: false, authorVotesToDecide: 2, profile: DEFAULT_PROFILE };

export async function loadSettings(): Promise<Settings> {
  const { settings } = await chrome.storage.sync.get('settings');
  const s = (settings ?? {}) as Partial<Settings>;
  return {
    ...DEFAULT_SETTINGS,
    ...s,
    profile: { ...DEFAULT_PROFILE, ...(s.profile ?? {}), actions: { ...DEFAULT_PROFILE.actions, ...(s.profile?.actions ?? {}) } },
  };
}

export async function saveSettings(s: Settings): Promise<void> {
  await chrome.storage.sync.set({ settings: s });
}

export interface Stats {
  at: number;
  platform: string;
  health: 'ok' | 'broken' | 'waiting';
  counts: Record<Action, number>;
  byLabel: Partial<Record<Label, number>>;
  rulesVersion: number;
}

export interface FeedbackItem {
  id: string;
  platform: string;
  author: string;
  header: string;
  text: string;
  links: string[];
  media: Record<string, boolean>;
  meta: Record<string, string | number | boolean>;
  verdict: Pick<Verdict, 'action' | 'label' | 'confidence' | 'stage'>;
  vote: 'up' | 'down';
  at: number;
}

export const MAX_FEEDBACK = 2000;

/** Net votes per author ("platform:name" → +n / -n), learned from 👍/👎. Kept on this device. */
export type AuthorVotes = Record<string, number>;
export const authorKey = (platform: string, author: string) => `${platform}:${author.trim().toLowerCase()}`;

export async function loadAuthorVotes(): Promise<AuthorVotes> {
  const { authorVotes } = await chrome.storage.local.get('authorVotes');
  return (authorVotes ?? {}) as AuthorVotes;
}

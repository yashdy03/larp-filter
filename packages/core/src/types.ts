// The shared post format. Adapters produce it; the core only ever sees this.

export type Platform = 'linkedin' | 'reddit' | 'x' | 'youtube' | 'hn' | 'generic';

export interface Post {
  platform: Platform;
  /** Stable within a session; built from author + body when the site gives no id. */
  id: string;
  author: string;
  /** The post's own words: no header, no buttons, no comments. */
  text: string;
  /** Author headline, "X likes this" line and similar; useful context, not content. */
  header: string;
  links: string[];
  media: { image: boolean; video: boolean; poll: boolean; document: boolean };
  /** Platform extras: promoted, repost, subreddit, flair, score... */
  meta: Record<string, string | number | boolean>;
}

export const LABELS = [
  'technical',
  'job',
  'educational',
  'career',
  'news',
  'meme',
  'motivational',
  'humblebrag',
  'promo',
  'engagement-bait',
  'personal',
  'other',
] as const;
export type Label = (typeof LABELS)[number];

export type Action = 'show' | 'dim' | 'hide';

export interface Verdict {
  action: Action;
  label: Label;
  /** 0..1, how sure the stage that decided was. */
  confidence: number;
  /** Which stage decided: rules, keywords, embeddings, llm, override. */
  stage: string;
  /** Short human reason, shown on the hidden-post bar. */
  reason: string;
  scores?: Partial<Record<Label, number>>;
}

export interface Profile {
  /** What to do with each label. Labels not listed use `defaultAction`. */
  actions: Partial<Record<Label, Action>>;
  defaultAction: Action;
  /** When the classifier is unsure, never hide: dim instead. */
  unsureAction: Action;
  /** Below this confidence a verdict counts as unsure. */
  minConfidence: number;
  /** A post you'd want is shown in full only above this confidence; below it, dimmed. */
  showConfidence: number;
  /** An unsure would-be-hidden post is dimmed instead when the labels you show score at least this. */
  rescueScore: number;
  alwaysShowAuthors: string[];
  alwaysHideAuthors: string[];
  /** Extra words that mark a post as wanted (your stack, your topics). */
  interestTerms: string[];
  /** Extra words that mark a post as unwanted. */
  blockTerms: string[];
  /** Per-platform overrides of `actions`. */
  platforms?: Partial<Record<Platform, Partial<Record<Label, Action>>>>;
}

export const DEFAULT_PROFILE: Profile = {
  actions: {
    technical: 'show',
    job: 'show',
    educational: 'show',
    career: 'dim',
    // Tuned on real labels (Dec 2026): unclear posts, news takes and stories were almost all unwanted.
    news: 'hide',
    personal: 'hide',
    other: 'hide',
    meme: 'hide',
    motivational: 'hide',
    humblebrag: 'hide',
    promo: 'hide',
    'engagement-bait': 'hide',
  },
  defaultAction: 'hide',
  unsureAction: 'dim',
  minConfidence: 0.55,
  showConfidence: 0.45,
  rescueScore: 3,
  alwaysShowAuthors: [],
  alwaysHideAuthors: [],
  interestTerms: [],
  blockTerms: [],
};

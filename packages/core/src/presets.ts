// Starting points offered on install. Users fine-tune per label afterwards.
import type { Action, Label } from './types.ts';

export interface Preset {
  id: string;
  name: string;
  blurb: string;
  actions: Record<Label, Action>;
}

const all = (a: Action): Record<Label, Action> => ({
  technical: a, job: a, educational: a, career: a, news: a, meme: a, motivational: a,
  humblebrag: a, promo: a, 'engagement-bait': a, personal: a, other: a,
});

export const PRESETS: Preset[] = [
  {
    id: 'focused',
    name: 'Only tech & jobs',
    blurb: 'Technical discussions, learning and real job openings. Everything else is hidden.',
    actions: { ...all('hide'), technical: 'show', job: 'show', educational: 'show', career: 'dim' },
  },
  {
    id: 'career',
    name: 'Tech, jobs & career',
    blurb: 'Adds career advice, interview talk and industry news.',
    actions: { ...all('hide'), technical: 'show', job: 'show', educational: 'show', career: 'show', news: 'dim', other: 'dim' },
  },
  {
    id: 'no-junk',
    name: 'Just remove the junk',
    blurb: 'Keeps your normal feed; hides ads, memes, motivation posts, humblebrags and engagement bait.',
    actions: { ...all('show'), meme: 'hide', motivational: 'hide', humblebrag: 'hide', promo: 'hide', 'engagement-bait': 'hide', other: 'show', personal: 'dim' },
  },
];

export const LABEL_INFO: Record<Label, string> = {
  technical: 'Technical discussions, engineering write-ups, code',
  job: 'Job openings (someone is hiring)',
  educational: 'Tutorials, explainers, guides',
  career: 'Career advice, interviews, salaries, job seekers',
  news: 'Industry and company news, market takes',
  meme: 'Memes and jokes',
  motivational: 'Motivation, mindset and hustle posts',
  humblebrag: '"Thrilled to announce", new jobs, certificates',
  promo: 'Ads and self-promotion (webinars, "DM me", courses)',
  'engagement-bait': '"Agree?", "Comment YES", repost-if posts, polls',
  personal: 'Personal stories and life updates',
  other: 'Anything that fits none of these',
};

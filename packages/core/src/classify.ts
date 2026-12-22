// The classifier pipeline. Cheap stages first; a stage either decides or
// passes. Later stages (embeddings, LLM) plug in through the same interface.
import { SIGNALS, type LabelSignals } from './signals.ts';
import { LABELS, type Action, type Label, type Post, type Profile, type Verdict } from './types.ts';

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Word-ish boundaries that also work when a term starts or ends with punctuation. */
const termRegex = (t: string) => new RegExp(`(?<![\\p{L}\\p{N}_])${escape(t)}(?![\\p{L}\\p{N}_])`, 'iu');

interface Compiled { terms: RegExp[]; patterns: RegExp[]; s: LabelSignals }
const compiled = new Map<Label, Compiled>();
function compile(label: Label): Compiled | undefined {
  if (compiled.has(label)) return compiled.get(label);
  const s = SIGNALS[label];
  if (!s) return undefined;
  const c = { s, terms: s.terms.map(termRegex), patterns: s.patterns.map((p) => new RegExp(p, 'imu')) };
  compiled.set(label, c);
  return c;
}

const TECH_LINK = /(github\.com|gitlab\.com|arxiv\.org|stackoverflow\.com|news\.ycombinator\.com|engineering\.|\/engineering\/|\.dev\/|martinfowler\.com|highscalability|infoq\.com|blog\.bytebytego)/i;

// Someone is hiring: specific phrasings only. Bare "hiring" is often about the market ("IT hiring: 0% growth").
const HIRING_INTENT = /\b((we'?re|we are|is|are|now|currently|actively|i'?m) hiring|hiring (an?|for|\d+)\b|#\s?hiring|open (roles?|positions?)|job openings?|apply (here|now|via|at|using|through)|(send|share|drop|dm) (me )?(your )?(resume|cv)|(growing|building|expanding) (the|my|our) .{0,40}team|join (my|our) team|looking for (an?|\d+) .{0,40}(engineer|developer|sde))\b|hiring@|careers@|jobs@|\bhiring\s*[|–—-]/i;
// Someone is looking for a job: a career post, not an opening.
const JOB_SEEKER = /\b(open to work|#opentowork|looking for (new |my next |a new )?(opportunit(y|ies)|roles?|a role|job)|lost my job|i (was|got) laid off|if (your|any) (team|company) is hiring|if you know (of )?anyone (hiring|looking))\b/i;

/** Labels whose posts you want to see; used to judge how "wanted" an unsure post looks. */
const wantedScore = (scores: Partial<Record<Label, number>>, post: Post, profile: Profile) =>
  (Object.entries(scores) as [Label, number][]).filter(([l]) => actionFor(l, post, profile) === 'show').reduce((a, [, n]) => a + n, 0);

/** Score every label from the post's own text plus structural hints. */
export function scorePost(post: Post, profile: Profile): Partial<Record<Label, number>> {
  const text = post.text;
  const scores: Partial<Record<Label, number>> = {};
  const add = (l: Label, n: number) => { scores[l] = (scores[l] ?? 0) + n; };

  for (const label of LABELS) {
    const c = compile(label);
    if (!c) continue;
    let hits = 0;
    for (const re of c.terms) if (re.test(text) && ++hits >= (c.s.maxTermHits ?? 99)) break;
    if (hits) add(label, hits * c.s.termWeight);
    for (const re of c.patterns) if (re.test(text)) add(label, c.s.patternWeight);
  }

  for (const t of profile.interestTerms) if (termRegex(t).test(text)) add('technical', 2);
  if (post.links.some((l) => TECH_LINK.test(l))) add('technical', 3);

  // Structure: a short line over an image reads as a meme or a brag, not a discussion.
  const words = text.split(/\s+/).filter(Boolean).length;
  if (post.media.image && words < 25) { add('meme', 2); add('humblebrag', 1); }
  if (/finds this funny/i.test(post.header)) add('meme', 2);
  if (/celebrates this/i.test(post.header)) add('humblebrag', 1.5);
  // "Broetry": many very short lines.
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  if (lines.length >= 8 && lines.reduce((a, l) => a + l.length, 0) / lines.length < 45) add('motivational', 2);
  if (post.media.poll) add('engagement-bait', 3);

  // A job post must say someone is hiring. Without that, job words (SDE, CTC, location)
  // just mean a career post: "I joined X", salary talk, job-market takes.
  if (JOB_SEEKER.test(text)) { if (scores.job) scores.job *= 0.3; add('career', 5); }
  else if (!HIRING_INTENT.test(text)) { if (scores.job) scores.job *= 0.3; }
  // A hiring post full of stack words is still a job post: let the job signal lead.
  else if ((scores.job ?? 0) >= 5 && (scores.technical ?? 0) > 0) scores.technical = (scores.technical ?? 0) * 0.5;
  return scores;
}

function actionFor(label: Label, post: Post, profile: Profile): Action {
  return profile.platforms?.[post.platform]?.[label] ?? profile.actions[label] ?? profile.defaultAction;
}

const verdict = (post: Post, profile: Profile, label: Label, confidence: number, stage: string, reason: string, scores?: Verdict['scores']): Verdict => {
  let action = actionFor(label, post, profile);
  if (action === 'show' && confidence < profile.showConfidence) {
    // Unsure and leaning towards something you want: show it smaller rather than in full.
    action = 'dim';
  } else if (confidence < profile.minConfidence) {
    // Unsure and leaning towards junk: only spare it if it has real signs of something you want.
    if (action === 'hide' && scores && wantedScore(scores, post, profile) >= profile.rescueScore) action = profile.unsureAction;
  }
  return { action, label, confidence, stage, reason, scores };
};

export type Stage = (post: Post, profile: Profile) => Verdict | null | Promise<Verdict | null>;

/** Stage 0: things you decided explicitly. Always wins. */
export const overrideStage: Stage = (post, profile) => {
  const a = post.author.toLowerCase();
  if (profile.alwaysShowAuthors.some((x) => x.toLowerCase() === a)) return { action: 'show', label: 'other', confidence: 1, stage: 'override', reason: `you always show ${post.author}` };
  if (profile.alwaysHideAuthors.some((x) => x.toLowerCase() === a)) return { action: 'hide', label: 'other', confidence: 1, stage: 'override', reason: `you always hide ${post.author}` };
  const blocked = profile.blockTerms.find((t) => termRegex(t).test(post.text));
  if (blocked) return { action: 'hide', label: 'other', confidence: 1, stage: 'override', reason: `contains “${blocked}”` };
  return null;
};

/** Stage 1: hard facts about the post (ads). */
export const factStage: Stage = (post, profile) => {
  if (post.meta.promoted) return verdict(post, profile, 'promo', 0.99, 'rules', 'promoted (ad)');
  return null;
};

/** Stage 2: keyword and pattern scores. Decides when one label clearly leads. */
export const keywordStage: Stage = (post, profile) => {
  const scores = scorePost(post, profile);
  const ranked = (Object.entries(scores) as [Label, number][]).sort((a, b) => b[1] - a[1]);
  if (!ranked.length) return verdict(post, profile, 'other', 0.3, 'keywords', 'no clear topic', scores);
  const [[top, s1], second] = ranked;
  const s2 = second?.[1] ?? 0;
  const confidence = Math.min(0.97, s1 / (s1 + s2 + 2));
  return verdict(post, profile, top, confidence, 'keywords', `${top} (${ranked.slice(0, 2).map(([l, s]) => `${l} ${s.toFixed(1)}`).join(', ')})`, scores);
};

export const DEFAULT_STAGES: Stage[] = [overrideStage, factStage, keywordStage];

/** Run stages in order; the first one that returns a verdict decides. */
export async function classify(post: Post, profile: Profile, stages: Stage[] = DEFAULT_STAGES): Promise<Verdict> {
  for (const stage of stages) {
    const v = await stage(post, profile);
    if (v) return v;
  }
  return { action: profile.unsureAction, label: 'other', confidence: 0, stage: 'none', reason: 'no stage decided' };
}

/** Sync version for the content script hot path (all default stages are sync). */
export function classifySync(post: Post, profile: Profile): Verdict {
  for (const stage of DEFAULT_STAGES) {
    const v = stage(post, profile) as Verdict | null;
    if (v) return v;
  }
  return { action: profile.unsureAction, label: 'other', confidence: 0, stage: 'none', reason: 'no stage decided' };
}

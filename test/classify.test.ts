import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifySync, DEFAULT_PROFILE, type Post, type Profile } from '../packages/core/src/index.ts';

const post = (text: string, extra: Partial<Post> = {}): Post => ({
  platform: 'linkedin', id: 'x', author: 'Someone', text, header: '', links: [],
  media: { image: false, video: false, poll: false, document: false }, meta: {}, ...extra,
});
const v = (text: string, extra?: Partial<Post>, profile: Profile = DEFAULT_PROFILE) => classifySync(post(text, extra), profile);

test('technical discussion is shown', () => {
  const r = v('We moved from a monolith to event-driven microservices. Kafka consumers with idempotency keys and the outbox pattern fixed our duplicate writes; p99 dropped to 40ms.');
  assert.equal(r.label, 'technical');
  assert.equal(r.action, 'show');
});

test('hiring post is a job even when it lists a stack', () => {
  const r = v("We're hiring Backend SDE-2 (3-5 years of experience). Stack: Java, Kafka, Postgres, Kubernetes. Location: Bangalore, hybrid. Apply here or send your resume to jobs@acme.dev");
  assert.equal(r.label, 'job');
  assert.equal(r.action, 'show');
});

test('motivational post is hidden', () => {
  const r = v('Success is a mindset.\nDiscipline beats motivation.\nWake up at 5am.\nNever give up.\nYour comfort zone is a trap.\nWinners keep going.\nHard work wins.\nAgree?');
  assert.equal(r.action, 'hide');
  assert.ok(['motivational', 'engagement-bait'].includes(r.label), r.label);
});

test('humblebrag is hidden', () => {
  const r = v("I'm thrilled to announce that I've completed my AWS certification! Grateful for this new chapter.");
  assert.equal(r.label, 'humblebrag');
  assert.equal(r.action, 'hide');
});

test('engagement bait is hidden', () => {
  assert.equal(v('Comment "AI" below and I\'ll DM you my free guide. ♻️ Repost to help others.').action, 'hide');
});

test('ads are hidden whatever they say', () => {
  const r = v('Learn system design with distributed systems experts.', { meta: { promoted: true } });
  assert.equal(r.label, 'promo');
  assert.equal(r.action, 'hide');
});

test('unsure posts: dimmed if they look wanted, hidden if they look like junk', () => {
  assert.equal(v('Haha so true', { header: 'X finds this funny' }).action, 'hide');
  assert.notEqual(v('Interesting take on cache invalidation and Postgres indexes in our migration.').action, 'hide');
});

test('job seekers are career posts, not openings', () => {
  const r = v('I lost my job after a restructuring. Background in RAG pipelines. If your team is hiring, please refer me! #Hiring #OpenToWork');
  assert.notEqual(r.label, 'job');
});

test('job-market commentary is not a job post', () => {
  assert.notEqual(v("India's IT hiring growth in 2026 was 0%. Overall IT hiring: 0% growth. AI/ML hiring increased by 19%.").action, 'show');
});

test('your topics and blocked words win', () => {
  const profile: Profile = { ...DEFAULT_PROFILE, interestTerms: ['temporal workflows'], blockTerms: ['crypto'] };
  assert.equal(v('Anyone running temporal workflows in production? Curious about retries.', {}, profile).action, 'show');
  assert.equal(v('Our crypto exchange uses Kafka and Postgres at scale', {}, profile).action, 'hide');
});

test('authors you pinned or muted', () => {
  const profile: Profile = { ...DEFAULT_PROFILE, alwaysShowAuthors: ['Fav Person'], alwaysHideAuthors: ['Loud Guy'] };
  assert.equal(classifySync(post('Success mindset hustle!', { author: 'Fav Person' }), profile).action, 'show');
  assert.equal(classifySync(post('Kafka internals deep dive', { author: 'Loud Guy' }), profile).action, 'hide');
});

test('hiring phrased loosely is still a job', () => {
  assert.equal(v("🚀 We’re # hiring! React developer, Abu Dhabi. Visa sponsorship.").label, 'job');
  assert.equal(v("I’m growing the Payments Infrastructure team here at Sierra. Rare chance to join a small team.").label, 'job');
});

test('"<Company> Hiring | role" is a job; "hiring is coming back" is not', () => {
  assert.equal(v('🚀 Autodesk Hiring | Software Engineer – Intelligent Experiences 📍 Bengaluru | On-site | Full-time. Expected CTC: 30 LPA').label, 'job');
  assert.notEqual(v('If you have been struggling to find work, hold on. Hiring is coming back! Lean teams that move fast with AI.').action, 'show');
});

test('"I joined X" is an announcement, not a job post', () => {
  assert.notEqual(v("After my M.Tech I have joined Lowe's as a Data Scientist. Grateful for this new chapter!").label, 'job');
});

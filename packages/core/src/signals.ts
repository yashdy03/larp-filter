// Stage-1 signals: plain data (strings only) so they can later ship as a
// remotely updated rules file. Patterns are case-insensitive regex sources.
import type { Label } from './types.ts';

export interface LabelSignals {
  /** Each distinct term found adds `termWeight`. Matched on word boundaries. */
  terms: string[];
  termWeight: number;
  /** Each pattern that matches adds `patternWeight`. */
  patterns: string[];
  patternWeight: number;
  /** Stop counting terms after this many, so long posts don't win by length. */
  maxTermHits?: number;
}

export const SIGNALS: Partial<Record<Label, LabelSignals>> = {
  technical: {
    termWeight: 1,
    maxTermHits: 8,
    terms: [
      'kafka', 'postgres', 'postgresql', 'mysql', 'redis', 'cassandra', 'dynamodb', 'mongodb', 'elasticsearch',
      'kubernetes', 'k8s', 'docker', 'terraform', 'grpc', 'protobuf', 'graphql', 'rest api', 'websocket',
      'latency', 'throughput', 'p99', 'p95', 'qps', 'rps', 'tail latency', 'backpressure', 'rate limit', 'rate limiting',
      'sharding', 'partitioning', 'replication', 'consensus', 'raft', 'paxos', 'quorum', 'eventual consistency',
      'consistency', 'idempotent', 'idempotency', 'distributed system', 'distributed systems', 'microservice', 'microservices',
      'monolith', 'event-driven', 'event sourcing', 'cqrs', 'message queue', 'pub/sub', 'outbox', 'saga',
      'cache', 'caching', 'cache invalidation', 'cdn', 'load balancer', 'consistent hashing', 'bloom filter',
      'index', 'indexes', 'b-tree', 'lsm', 'query planner', 'query plan', 'transaction', 'isolation level', 'deadlock',
      'mvcc', 'write-ahead log', 'wal', 'garbage collection', 'gc pause', 'jvm', 'heap', 'memory leak', 'thread pool',
      'concurrency', 'mutex', 'lock-free', 'async', 'coroutine', 'goroutine', 'event loop', 'virtual threads',
      'golang', 'rust', 'java', 'kotlin', 'typescript', 'python', 'c++', 'spring boot', 'node.js',
      'compiler', 'runtime', 'profiling', 'flame graph', 'benchmark', 'observability', 'tracing', 'opentelemetry',
      'postmortem', 'incident', 'outage', 'on-call', 'slo', 'sla', 'rollback', 'canary', 'feature flag',
      'system design', 'architecture', 'schema', 'migration', 'data pipeline', 'stream processing', 'flink', 'spark',
      'api design', 'pagination', 'oauth', 'jwt', 'tls', 'encryption', 'vulnerability', 'cve',
      'llm', 'inference', 'embeddings', 'vector database', 'fine-tuning', 'rag', 'transformer', 'gpu', 'cuda',
      'open source', 'pull request', 'refactor', 'code review', 'unit test', 'integration test', 'ci/cd',
      'algorithm', 'data structure', 'big o', 'time complexity',
    ],
    patternWeight: 3,
    patterns: [
      '```', '`[^`\\n]{2,40}`',
      '\\bO\\([n1]( log n|\\^2)?\\)',
      '\\b\\d+(\\.\\d+)?\\s?(ms|µs|ns|qps|rps|tps|gb|tb|mb/s|gb/s)\\b',
      '\\b(under the hood|how .{3,30} works|we (re)?built|we migrated|we moved from)\\b',
    ],
  },
  educational: {
    termWeight: 1.5,
    maxTermHits: 4,
    terms: [
      'how to', 'explained', 'tutorial', 'guide', 'step by step', 'step-by-step', 'deep dive', 'cheat sheet',
      'til', 'today i learned', 'paper', 'whitepaper', 'lecture', 'course notes', 'walkthrough', 'primer', 'roadmap',
    ],
    patternWeight: 3,
    patterns: ['\\bhere\'?s how\\b', '\\b(part|chapter) \\d+\\b', '^\\s*\\d+[.)]\\s.+\\n\\s*\\d+[.)]\\s'],
  },
  job: {
    termWeight: 1,
    maxTermHits: 5,
    terms: [
      'sde', 'sde-1', 'sde-2', 'sde-3', 'sde 2', 'backend engineer', 'software engineer', 'staff engineer',
      'senior engineer', 'engineering manager', 'yoe', 'ctc', 'notice period', 'job description', 'jd',
      'referral', 'refer', 'openings', 'opening', 'vacancy', 'location', 'onsite', 'hybrid', 'remote',
    ],
    patternWeight: 5,
    patterns: [
      '\\b(we\'?re|we are|i\'?m|is|now|currently|actively) hiring\\b',
      '\\bhiring (an?|for|\\d+)\\b',
      '#\\s?hiring\\b',
      '\\bhiring\\s*[|–—-]',
      '\\b(growing|building|expanding) (the|my|our) .{0,40}team\\b',
      '\\bjoin (my|our) team\\b',
      '\\bopen (roles?|positions?)\\b',
      '\\bjob opening',
      '\\bapply (here|now|via|at|using|through)\\b',
      '\\b(send|share|drop|dm) (me )?(your )?(resume|cv)\\b',
      '\\b\\d+\\s?\\+?\\s?(-\\s?\\d+\\s?)?(years|yrs)( of)? (experience|exp)\\b',
      'hiring@|careers@|jobs@',
    ],
  },
  career: {
    termWeight: 1.5,
    maxTermHits: 4,
    terms: [
      'interview', 'resume', 'salary', 'negotiation', 'negotiate', 'offer letter', 'promotion', 'appraisal',
      'layoff', 'layoffs', 'job switch', 'career advice', 'mentorship', 'leetcode', 'mock interview',
    ],
    patternWeight: 3,
    patterns: ['\\binterview (tips|experience|questions)\\b', '\\b(cracked|cleared) .{0,20}interview\\b'],
  },
  news: {
    termWeight: 1,
    maxTermHits: 4,
    terms: ['announced', 'acquires', 'acquisition', 'raises', 'funding', 'series a', 'series b', 'ipo', 'report', 'according to', 'quarter', 'revenue', 'market'],
    patternWeight: 3,
    patterns: ['\\braises? \\$?₹?\\d', '\\b(breaking|just in)\\b'],
  },
  meme: {
    termWeight: 1.5,
    maxTermHits: 3,
    terms: ['pov', 'relatable', 'meme', 'me after', 'when you', 'nobody:', 'be like', 'lol', 'lmao'],
    patternWeight: 3,
    patterns: ['[😂🤣😆😅💀]{1}', '#(meme|memes|humou?r|funny)\\b'],
  },
  motivational: {
    termWeight: 1.5,
    maxTermHits: 5,
    terms: [
      'mindset', 'hustle', 'discipline', 'consistency', 'grind', 'never give up', 'growth mindset', 'success',
      'motivation', 'resilience', 'believe in yourself', 'dream big', 'hard work', 'comfort zone', 'self-doubt',
      'keep going', 'your why', 'winners', 'champions', 'gratitude', 'life lesson', 'life lessons', 'universe',
    ],
    patternWeight: 4,
    patterns: [
      '\\b(5 ?am|wake up at \\d|morning routine)\\b',
      '\\b(changed my life|game changer|this one thing|stop doing|start doing)\\b',
      '\\b(successful people|most people never|high performers?)\\b',
      '#(motivation|success|mindset|leadership|hustle|growthmindset|inspiration)\\b',
      '\\b(lessons?|what) (i learned|it taught me|this taught me)\\b',
    ],
  },
  humblebrag: {
    termWeight: 1.5,
    maxTermHits: 3,
    terms: ['new chapter', 'new role', 'milestone', 'certified', 'certificate', 'badge', 'top voice', 'featured in', 'honored', 'honoured'],
    patternWeight: 5,
    patterns: [
      '\\b(thrilled|humbled|honou?red|excited|delighted|happy|proud|glad) to (announce|share|join|have|receive|be)\\b',
      '\\bstarting a new position\\b',
      '\\b(i have|i\'ve|have|just) joined\\b', '\\bjoined .{2,40} as (an? )?\\w', '\\b(signed|accepted) (with|an offer|the offer)\\b', '\\bi\'?m happy to share\\b', '\\b(promoted|promotion) to\\b',
      '\\b(just )?(completed|earned|achieved) (my|the|a) .{0,40}(certification|certificate|badge|course)\\b',
    ],
  },
  promo: {
    termWeight: 1.5,
    maxTermHits: 3,
    terms: ['webinar', 'masterclass', 'cohort', 'workshop', 'limited seats', 'early bird', 'discount', 'promo code', 'register', 'sign up', 'my course', 'my newsletter', 'my book', 'book a call'],
    patternWeight: 5,
    patterns: [
      '\\blink in (the )?(comments?|bio|first comment)\\b',
      '\\b(dm|message) me\\b',
      '\\bfree (guide|template|checklist|ebook|pdf|webinar|course|resources?)\\b',
      '\\buse (code|coupon)\\b',
    ],
  },
  'engagement-bait': {
    termWeight: 1,
    maxTermHits: 2,
    terms: ['agree?', 'thoughts?', 'follow for more', 'repost if', 'tag someone', 'tag a friend'],
    patternWeight: 5,
    patterns: [
      '\\bcomment ["\'“]?\\w+["\'”]? (below|to|and|if|for)\\b',
      '\\b(do you agree|agree or disagree|yes or no)\\?',
      '\\b(like|repost|share) (this )?if you\\b',
      '♻️',
      '\\bfollow (me )?for more\\b',
    ],
  },
  personal: {
    termWeight: 1.5,
    maxTermHits: 3,
    terms: ['my story', 'my journey', 'burnout', 'mental health', 'anxiety', 'rejected', 'fired', 'laid off', 'my father', 'my mother', 'wedding', 'grateful'],
    patternWeight: 3,
    patterns: ['\\b\\d+ years ago,? i\\b', '\\bi (was|got) (fired|rejected|laid off)\\b'],
  },
};

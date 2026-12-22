# LARP Filter

Shows the posts you care about and hides the rest. Starts with LinkedIn; built
so more sites are mostly a rules file.

## How it's put together

```
packages/
  core/        Post format + classifier. Knows nothing about any website.
  adapters/    One JSON rules file per site + one engine that reads them.
  extension/   Chrome/Brave extension (content script, popup, toolbar badge).
tools/         collect → label → eval loop for tuning on your real feed.
test/          node --test; real saved feeds go in test/fixtures/private (gitignored).
.data/         PRIVATE, gitignored: saved posts, labels, the test browser login.
```

**Finding posts survives redesigns.** Adapters never use the site's internal CSS
class names. On LinkedIn, a post is the largest block holding exactly one
"Open control menu for post by …" button. The body runs from Follow/Connect/the
timestamp down to "… more" or the reaction bar. These are accessibility labels
and visible text, which LinkedIn can't change casually. If the feed loads but no
posts are found for 8 seconds, the toolbar badge turns red (`!`) instead of
failing silently.

**Classifying.** Stages run cheapest first, and the first one to decide wins:
1. `override`: authors you always show/hide, words you always block.
2. `rules`: hard facts (ads).
3. `keywords`: weighted terms and patterns per label (`packages/core/src/signals.ts`, data only).
4. *(next)* embeddings against your 👍 examples, run in the browser.
5. *(next)* an optional small model for posts still unclear.

Every post gets one of three actions: **show**, **dim** (smaller and faded) or **hide**
(collapsed to a bar you can open). If it isn't sure, it never hides: it dims.

## Use it

```bash
npm install
npm run build            # → dist/extension
```
In Brave/Chrome: `brave://extensions` → Developer mode → Load unpacked → `dist/extension`.
A setup page opens on install (also reachable from the toolbar popup → Settings).
👍/👎 on a post overrides it at once; two votes the same way on one author hides or shows all their posts.
Votes can be exported from the popup.

**Remote rule fixes:** when LinkedIn changes, bump the adapter's `version`, run `npm run rules`
and push `docs/`. Installed copies fetch it (`RULES_URL` in `packages/extension/src/config.ts`),
validate it (data only, never code) and use it if it's newer than the built-in copy.

Publishing steps: see [LAUNCH.md](LAUNCH.md).

## Tune it on your own feed

```bash
npm run collect -- 200   # opens Chromium, scrolls your feed, saves posts to .data/posts.jsonl
npm run label            # http://127.0.0.1:4477: S = want, D = smaller is fine, H = don't want
npm run eval             # how often it hides posts you want (keep ≈ 0) and lets junk through
```
`.data/profile.json` (optional) overrides the default profile during eval.

## Develop

```bash
npm test                 # classifier tests + adapter run in headless Chromium on saved pages
npm run typecheck
node tools/inspect-fixture.mjs test/fixtures/private/<file>.html   # see what the adapter reads
node tools/smoke.mjs     # end-to-end on the live feed: setup page, filtering, health, learned authors
npm run package          # → dist/larp-filter-<version>.zip for the Chrome Web Store
npm run rules            # → docs/rules.json (remote rule updates) + docs/privacy.html
npm run icons            # re-render icons from the SVG in tools/make-icons.mjs
```

## Adding a site
Write `packages/adapters/src/<site>.json` (see `rules.ts` for the shape), add it to
`BUILTIN_RULES` and to `host_permissions`/`matches` in the manifest, then save a page
into `test/fixtures/private/` and check it with `inspect-fixture`.

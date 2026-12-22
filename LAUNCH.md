# Launch checklist

## Before you publish
- [ ] **Employment contract:** check the side-project / IP clauses of your current job before publishing publicly or charging. Build and publish from a personal machine and personal accounts.
- [x] **Name: LARP Filter** (listing title "LARP Filter: a clean feed for LinkedIn"). Never put "LinkedIn" first or use their logo.
- [ ] **Support email:** a new address for the project (not your personal one). Put it in `privacy.html` (`[support email]`).
- [ ] **Host `docs/` on GitHub Pages** (repo → Settings → Pages → branch `main`, folder `/docs`). That gives you:
  - privacy policy URL: `https://<you>.github.io/<repo>/privacy.html` (the store asks for it)
  - rules URL: `https://<you>.github.io/<repo>/rules.json` → put it in `packages/extension/src/config.ts` (`RULES_URL`)
- [ ] `npm test && npm run typecheck && npm run build && node tools/smoke.mjs` all green.
- [ ] `npm run package` → `dist/larp-filter-<version>.zip`.

## Chrome Web Store (covers Chrome, Brave, Edge, Arc users)
1. Developer account at the Chrome Web Store developer dashboard: one-time US$5 fee, identity verification.
2. New item → upload the zip.
3. **Store listing:** text from `docs/store-listing.md`; 128px icon (`packages/extension/icons/icon-128.png`); at least one 1280×800 screenshot (setup page + a filtered feed; blur other people's names/faces).
4. **Privacy practices tab:**
   - Single purpose: "Filters the user's LinkedIn feed to show the kinds of posts they choose."
   - Permission reasons: *host linkedin.com*: read and hide posts in the feed; *storage*: save settings and votes; *alarms*: periodically download the updated site-rules file.
   - Remote code: **No** (the rules file is JSON data; no code is fetched or evaluated).
   - Data usage: tick nothing collected; certify the disclosures.
5. **Visibility: Unlisted** first. Share the link with 10–20 people for a week.
6. Fix what they report, bump `version` in the manifest, re-upload, then switch to **Public**.

## When LinkedIn changes and it breaks
1. Badge shows `!` (users) / `node tools/smoke.mjs` fails (you).
2. `npm run collect -- 20` saves a fresh page snapshot to `test/fixtures/private/`; inspect it with `node tools/inspect-fixture.mjs <file>`.
3. Fix `packages/adapters/src/linkedin.json` and **bump its `version`**. `npm test`.
4. `npm run rules`, commit and push `docs/rules.json`. Installed copies pick it up within hours, with no store review.
5. Ship the same fix in the next store release so new installs get it built in.

## Later
- Firefox Add-ons (free; small manifest changes) and Microsoft Edge Add-ons (free; same zip).
- Launch posts: Product Hunt, Show HN, r/SideProject, and LinkedIn itself (a before/after screenshot of a feed works well).

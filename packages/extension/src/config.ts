// Release-time settings. Change these before publishing.

/**
 * Where the extension fetches updated site rules (JSON made by `npm run rules`).
 * Must be HTTPS and serve CORS (GitHub raw / GitHub Pages / Cloudflare do).
 * Empty = remote updates off; the rules built into the extension are used.
 */
export const RULES_URL = '';

/** How often to check for updated rules, and the soonest re-check after a breakage report. */
export const RULES_CHECK_HOURS = 6;
export const RULES_RETRY_MINUTES = 15;

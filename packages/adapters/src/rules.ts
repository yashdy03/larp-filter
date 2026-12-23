// An adapter is data: how to find posts and read them on one site.
// Everything is matched on what users see (button labels, visible text),
// never on the site's internal class names, so redesigns rarely break it.

/** A control on the page, matched by its accessible label (aria-label, else its text). */
export interface ControlMatch { label: string }
/** A text node in the post, matched by its trimmed text. */
export interface TextMatch { text: string }

export interface AdapterRules {
  platform: 'linkedin' | 'reddit' | 'x' | 'youtube' | 'hn' | 'generic';
  version: number;
  match: { host: string; path?: string };
  /** CSS for things that can be controls. Kept generic on purpose. */
  controls: string;
  post: {
    /** One per post. Its root is the largest ancestor holding exactly one anchor.
     *  `css` is an optional fast pre-filter (e.g. an aria-label prefix); `label` still decides. */
    anchor: ControlMatch & { css?: string };
    /** Capture group 1 of the anchor's label is the author. */
    authorGroup?: number;
  };
  /** The body starts after the LAST of these found before `bodyEnd`. */
  bodyStart: (ControlMatch | TextMatch)[];
  /** The body ends at the FIRST of these. */
  bodyEnd: ControlMatch[];
  /** The bar that ends the post (reactions); media sits between body end and here. */
  actionBar: ControlMatch[];
  /** Elements (by aria-label) whose whole subtree is not post text, e.g. a video player. */
  ignore?: ControlMatch[];
  /** Text removed from the body wherever it appears. */
  strip: string[];
  meta: Record<string, { header?: string; body?: string; control?: string }>;
  media: {
    image?: { imgAlt?: string; anyImg?: boolean };
    video?: ControlMatch;
    document?: ControlMatch;
    poll?: { text: string };
  };
  /** If this control exists the feed has loaded; used by the health check. */
  feedLoaded: ControlMatch[];
}

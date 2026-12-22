// Interprets an AdapterRules file against a live DOM. No site-specific code.
import type { Post } from '../../core/src/types.ts';
import type { AdapterRules, ControlMatch, TextMatch } from './rules.ts';

const BLOCK = new Set(['DIV', 'P', 'LI', 'UL', 'OL', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'SECTION', 'ARTICLE', 'BLOCKQUOTE', 'PRE', 'TR']);

export interface FoundPost { root: Element; anchor: Element }

export function labelOf(el: Element): string {
  return (el.getAttribute('aria-label') || el.textContent || '').replace(/\s+/g, ' ').trim();
}

export class Adapter {
  readonly rules: AdapterRules;
  private anchorRe: RegExp;
  private re = new Map<string, RegExp>();

  constructor(rules: AdapterRules) {
    this.rules = rules;
    this.anchorRe = new RegExp(rules.post.anchor.label, 'i');
  }

  private rx(src: string, flags = 'i'): RegExp {
    const k = flags + src;
    let r = this.re.get(k);
    if (!r) { r = new RegExp(src, flags); this.re.set(k, r); }
    return r;
  }

  matches(loc: { hostname: string; pathname: string }): boolean {
    const m = this.rules.match;
    return this.rx(m.host).test(loc.hostname) && (!m.path || this.rx(m.path).test(loc.pathname));
  }

  private controlsIn(root: ParentNode): Element[] {
    return [...root.querySelectorAll(this.rules.controls)];
  }

  private isControl(el: Element, m: ControlMatch): boolean {
    return this.rx(m.label).test(labelOf(el));
  }

  feedLoaded(doc: Document): boolean {
    return this.controlsIn(doc).some((c) => this.rules.feedLoaded.some((m) => this.isControl(c, m)));
  }

  /** Every post on the page: climb from each anchor to the largest ancestor with only that anchor. */
  findPosts(root: ParentNode): FoundPost[] {
    const anchors = this.controlsIn(root).filter((c) => this.anchorRe.test(labelOf(c)));
    const anchorSet = new Set(anchors);
    const countAnchors = (el: Element) => {
      let n = 0;
      for (const c of el.querySelectorAll(this.rules.controls)) if (anchorSet.has(c) && ++n > 1) break;
      return n;
    };
    const out: FoundPost[] = [];
    const seen = new Set<Element>();
    for (const anchor of anchors) {
      let el = anchor.parentElement;
      let best: Element | null = null;
      while (el && el.tagName !== 'BODY' && el.tagName !== 'MAIN') {
        if (countAnchors(el) === 1) best = el;
        else break;
        el = el.parentElement;
      }
      if (best && !seen.has(best)) { seen.add(best); out.push({ root: best, anchor }); }
    }
    return out;
  }

  /** Read one post into the shared format. */
  extract({ root, anchor }: FoundPost): Post {
    const r = this.rules;
    const controls = this.controlsIn(root);
    const controlSet = new Set(controls);
    const inControl = (n: Node) => {
      for (let p = n.parentElement; p && p !== root; p = p.parentElement) if (controlSet.has(p)) return true;
      return false;
    };

    // Walk the post in document order, keeping text, breaks and the controls we care about.
    type Tok = { kind: 'text'; node: Text; t: string } | { kind: 'br' } | { kind: 'block' } | { kind: 'ctl'; el: Element } | { kind: 'img'; el: Element };
    const toks: Tok[] = [];
    const walker = root.ownerDocument.createTreeWalker(root, 0x1 | 0x4 /* element | text */);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (n.nodeType === 3) {
        const t = n.textContent ?? '';
        if (t.trim() && !inControl(n)) toks.push({ kind: 'text', node: n as Text, t });
      } else {
        const el = n as Element;
        if (controlSet.has(el)) toks.push({ kind: 'ctl', el });
        else if (el.tagName === 'BR') toks.push({ kind: 'br' });
        else if (el.tagName === 'IMG') toks.push({ kind: 'img', el });
        else if (BLOCK.has(el.tagName)) toks.push({ kind: 'block' });
      }
    }

    const matchTok = (tok: Tok, m: ControlMatch | TextMatch) =>
      'label' in m ? tok.kind === 'ctl' && this.isControl(tok.el, m) : tok.kind === 'text' && this.rx(m.text).test(tok.t.trim());

    const anchorIdx = toks.findIndex((t) => t.kind === 'ctl' && t.el === anchor);
    let end = toks.findIndex((t) => r.bodyEnd.some((m) => matchTok(t, m)));
    if (end < 0) end = toks.length;
    let start = anchorIdx;
    for (let i = Math.max(0, anchorIdx); i < end; i++) if (r.bodyStart.some((m) => matchTok(toks[i], m))) start = i;
    let bar = toks.findIndex((t) => r.actionBar.some((m) => matchTok(t, m)));
    if (bar < 0) bar = toks.length;

    const strip = r.strip.map((s) => this.rx(s, 'giu'));
    const render = (from: number, to: number) => {
      let s = '';
      let prevParent: Element | null = null;
      for (let i = Math.max(0, from); i < to; i++) {
        const t = toks[i];
        if (t.kind === 'text') {
          // Strip rules see the trimmed node text so ^…$ anchors work; spacing is kept around it.
          let core = t.t.trim();
          for (const re of strip) core = core.replace(re, '');
          if (!core) continue;
          // Adjacent text from different elements (a link then text) needs a space between.
          const gap = /^\s/.test(t.t) || (prevParent !== null && prevParent !== t.node.parentElement && !/\s$/.test(s));
          s += (gap ? ' ' : '') + core + (/\s$/.test(t.t) ? ' ' : '');
          prevParent = t.node.parentElement;
        } else if (t.kind === 'br' || t.kind === 'block') s += '\n';
      }
      return s.replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    };

    const text = render(start + 1, end);
    const header = render(0, start + 1).replace(/\n+/g, ' · ');
    const authorM = this.anchorRe.exec(labelOf(anchor));
    const author = (authorM?.[r.post.authorGroup ?? 1] ?? '').trim();

    const links = [...new Set([...root.querySelectorAll('a[href]')].map((a) => (a as HTMLAnchorElement).href || a.getAttribute('href') || ''))]
      .filter((h) => h && !/linkedin\.com\/(in|company|feed|search|safety)\//.test(h));

    // Media sits below the header (avatars are above it) and above the action bar.
    const between = toks.slice(start + 1, bar);
    const media = {
      image: !!r.media.image && between.some((t) => t.kind === 'img' && (r.media.image!.anyImg || this.rx(r.media.image!.imgAlt ?? '$^').test(t.el.getAttribute('alt') ?? ''))),
      video: !!r.media.video && controls.some((c) => this.isControl(c, r.media.video!)),
      document: !!r.media.document && between.some((t) => t.kind === 'ctl' && this.isControl(t.el, r.media.document!)),
      poll: !!r.media.poll && this.rx(r.media.poll.text).test(render(end, bar)),
    };

    const meta: Post['meta'] = {};
    for (const [k, m] of Object.entries(r.meta)) {
      if ((m.header && this.rx(m.header).test(header)) || (m.body && this.rx(m.body).test(text)) || (m.control && controls.some((c) => this.rx(m.control!).test(labelOf(c))))) meta[k] = true;
    }

    return { platform: r.platform, id: postId(author, text), author, text, header, links, media, meta };
  }
}

/** FNV-1a over author + start of body: stable across re-renders, no site ids needed. */
export function postId(author: string, text: string): string {
  const s = `${author}\u0000${text.slice(0, 300)}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36);
}

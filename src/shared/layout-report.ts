// Layout reports: finding out when Tolerance can't see someone's feed at all.
//
// Sites serve different markup to different accounts and regions, and a scraper that
// finds nothing fails silently: the feed is simply unfiltered. When that happens on a
// site's home feed, the person is asked whether to send the page's layout so it can be
// fixed (content/layoutCheck.ts). Nothing is sent unless they agree.
//
// What is sent is the page's structure with everything a person wrote or would
// recognise taken out: text becomes a run of "x" of similar length, links keep only
// their shape (/x/status/x), images and every other attribute value are blanked. Tag
// names, class names, roles and test ids stay, because those are what the scrapers
// match on. The result is HTML, so a scraper can be run against it directly.
//
// Pure functions only, so they can be tested without a browser.

import type { HealthPlatform } from './scrape-health';
import { isLinkedInFeedPath } from '../content/linkedin/gate';

// ---- When to ask -------------------------------------------------------------------

// The main feed of each site: the one page where finding no posts can only mean the
// scraper is broken. Elsewhere (profiles, search, messages) an empty result is normal.
export function isHomeFeed(platform: HealthPlatform, pathname: string): boolean {
  const path = pathname.replace(/\/+$/, '') || '/';
  switch (platform) {
    case 'reddit': return path === '/' || /^\/(best|hot|new|top|rising)$/.test(path) || /^\/r\/(popular|all)$/.test(path);
    case 'twitter': return path === '/home';
    case 'youtube': return path === '/';
    case 'instagram': return path === '/';
    case 'facebook': return path === '/' || path === '/home.php';
    case 'linkedin': return isLinkedInFeedPath(path);
  }
}

export const LAYOUT_ASK_AFTER_MS = 15_000;   // time on the home feed before asking
export const LAYOUT_ASK_SCREENS = 2;         // how far down the person must have scrolled

export interface LayoutCheckState {
  onHomeFeed: boolean;
  msOnHomeFeed: number;
  postsFound: number;        // posts any scraper has found since the page loaded
  scrolledScreens: number;   // how far down the page is scrolled, in screens
  visible: boolean;
}

// A login page or an empty feed can't be scrolled two screens down, so the scroll
// depth is what tells "there is a feed here and we can't read it" from "there is no
// feed here".
export function shouldAskForLayout(s: LayoutCheckState): boolean {
  return s.onHomeFeed && s.visible && s.postsFound === 0 &&
    s.msOnHomeFeed >= LAYOUT_ASK_AFTER_MS && s.scrolledScreens >= LAYOUT_ASK_SCREENS;
}

// Asked at most once a week for each site, and again straight away in a new version (it
// may have the fix, and if it doesn't the report is worth having again). Once per
// version was the rule until December 2026: someone asked in November was then never
// asked when Twitter changed its markup in the same version. Kept in chrome.storage.local.
export const LAYOUT_ASK_AGAIN_MS = 7 * 24 * 60 * 60 * 1000;
export interface LayoutAskedRecord { version: string; at: number }
// site -> when it was last asked. A bare version string is the old format, with no time.
export type LayoutAsked = Partial<Record<HealthPlatform, LayoutAskedRecord | string>>;

export function alreadyAsked(asked: LayoutAsked | undefined, platform: HealthPlatform, version: string, now: number): boolean {
  const last = asked?.[platform];
  if (!last || typeof last === 'string') return false;
  return last.version === version && now - last.at < LAYOUT_ASK_AGAIN_MS;
}

// ---- What is sent ------------------------------------------------------------------

// The parts of a DOM node the builder reads, so tests can pass plain objects
export interface LayoutNode {
  nodeType: number;                 // 1 element, 3 text
  nodeName: string;
  nodeValue?: string | null;
  attributes?: ArrayLike<{ name: string; value: string }>;
  childNodes?: ArrayLike<LayoutNode>;
  shadowRoot?: { childNodes: ArrayLike<LayoutNode> } | null;
}

export const LAYOUT_MAX_CHARS = 1_500_000;

// Not layout: code, styles, and drawings (an icon's shape says nothing a scraper uses)
const SKIP_TAGS = new Set(['script', 'style', 'noscript', 'link', 'meta', 'template', 'iframe', 'canvas', 'path', 'g', 'defs', 'circle', 'rect', 'line', 'polygon', 'polyline', 'ellipse', 'use', 'clippath', 'mask', 'lineargradient', 'stop', 'title']);
const VOID_TAGS = new Set(['img', 'br', 'hr', 'input', 'source', 'track', 'wbr', 'area', 'col', 'embed']);

// Attributes whose values are structure, not content. Everything else keeps its name
// and loses its value.
const KEEP_VALUE = new Set(['class', 'role', 'type', 'slot', 'dir', 'aria-hidden', 'aria-current', 'aria-selected', 'aria-expanded', 'data-testid', 'data-pagelet', 'data-view-name', 'data-urn', 'data-id', 'data-e2e']);
const LINK_ATTRS = new Set(['href', 'action']);

// Path words that say what kind of page a link goes to. Any other part of a link (a
// username, a post id, a search) becomes "x".
const LINK_WORDS = new Set(['p', 'reel', 'reels', 'status', 'comments', 'r', 'u', 'user', 'watch', 'shorts', 'posts', 'feed', 'in', 'company', 'groups', 'photo', 'photos', 'video', 'videos', 'explore', 'stories', 'i', 'hashtag', 'channel', 'playlist', 'results', 'search', 'home', 'notifications', 'messages', 'direct', 'update', 'pulse', 'events', 'pages', 'marketplace', 'live', 'tv', 'tags', 'locations', 'communities', 'lists', 'topics', 'web', 'permalink', 'story', 'profile', 'school', 'jobs', 'analytics', 'gallery', 'media', 'submit', 'settings', 'accounts']);

const mask = (text: string, max: number): string => 'x'.repeat(Math.min(text.length, max));

// "/someone/status/123?s=20" -> "/x/status/x?s=x"; another site's address -> "https://x"
export function linkShape(href: string): string {
  const value = href.trim();
  if (!value) return '';
  if (value.startsWith('#')) return '#x';
  if (/^[a-z][a-z0-9+.-]*:/i.test(value) || value.startsWith('//')) {
    const sameSite = /^(https?:)?\/\/([a-z0-9-]+\.)*(reddit\.com|twitter\.com|x\.com|youtube\.com|instagram\.com|facebook\.com|linkedin\.com)(\/|$)/i.test(value);
    if (!sameSite) return `${value.split(':')[0].toLowerCase().replace(/[^a-z]/g, '') || 'https'}://x`;
    return linkShape(value.replace(/^(https?:)?\/\/[^/]+/i, '') || '/');
  }
  const [beforeHash] = value.split('#');
  const [path, query] = beforeHash.split('?');
  const shaped = path.split('/').map(part => !part ? '' : LINK_WORDS.has(part.toLowerCase()) ? part.toLowerCase() : 'x').join('/');
  if (!query) return shaped;
  const names = query.split('&').map(pair => `${pair.split('=')[0].replace(/[^\w.-]/g, '').slice(0, 20)}=x`);
  return `${shaped}?${names.slice(0, 8).join('&')}`;
}

// A kept value still loses anything that could name a person or a post: long numbers,
// and the account name Twitter puts in an avatar's test id.
function structural(name: string, value: string): string | null {
  if (value.length > 400) return null;
  if (!/^[\w:.\- ]*$/.test(value)) return null;
  let out = value.replace(/\d{4,}/g, '0');
  if (name === 'data-testid') out = out.replace(/^(UserAvatar-Container)-.*$/, '$1-x');
  // A name a developer chose is short. A long token is an encoded id (LinkedIn puts a
  // post's in a test id), so it is blanked like any other value.
  const tokens = out.split(/\s+/).filter(Boolean).map(token => token.length > 48 ? mask(token, 20) : token);
  return (name === 'class' ? tokens.slice(0, 40) : tokens).join(' ');
}

const escapeAttr = (value: string): string => value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

// One element's opening tag, with its attributes reduced as described above
export function layoutTag(node: LayoutNode): string {
  const tag = node.nodeName.toLowerCase();
  let out = `<${tag}`;
  const attrs = node.attributes ?? [];
  for (let i = 0; i < attrs.length && i < 60; i++) {
    const name = attrs[i].name.toLowerCase();
    if (!/^[a-z_:][\w:.-]*$/.test(name) || name.startsWith('on') || name === 'style') continue;
    const value = attrs[i].value ?? '';
    let kept: string;
    if (KEEP_VALUE.has(name)) kept = structural(name, value) ?? mask(value, 20);
    else if (LINK_ATTRS.has(name)) kept = linkShape(value);
    else kept = mask(value, 20);
    out += kept ? ` ${name}="${escapeAttr(kept)}"` : ` ${name}`;
  }
  return `${out}>`;
}

// The page's structure as HTML, at most maxChars long. Parts that don't fit are left
// out and marked, starting from the end of the page.
export function buildLayout(root: LayoutNode, maxChars = LAYOUT_MAX_CHARS): string {
  const parts: string[] = [];
  let size = 0;
  let cut = false;

  const emit = (text: string): void => { parts.push(text); size += text.length; };

  const children = (nodes: ArrayLike<LayoutNode> | undefined, depth: number): void => {
    if (!nodes) return;
    for (let i = 0; i < nodes.length; i++) {
      if (size >= maxChars) {
        if (!cut) { cut = true; emit('<!--cut-->'); }
        return;
      }
      walk(nodes[i], depth);
    }
  };

  const walk = (node: LayoutNode, depth: number): void => {
    if (node.nodeType === 3) {
      const text = (node.nodeValue ?? '').trim();
      if (text) emit(mask(text, 80));
      return;
    }
    if (node.nodeType !== 1) return;
    const tag = node.nodeName.toLowerCase();
    if (SKIP_TAGS.has(tag)) return;
    // Tolerance's own notices are not part of the site
    if (tag.startsWith('tolerance-')) return;
    const attrs = node.attributes ?? [];
    for (let i = 0; i < attrs.length; i++) {
      if (attrs[i].name === 'id' && attrs[i].value.startsWith('tolerance-')) return;
    }

    emit(layoutTag(node));
    if (VOID_TAGS.has(tag)) return;
    if (depth < 200) {
      if (node.shadowRoot) {
        emit('<template shadowrootmode="open">');
        children(node.shadowRoot.childNodes, depth + 1);
        emit('</template>');
      }
      children(node.childNodes, depth + 1);
    }
    emit(`</${tag}>`);
  };

  walk(root, 0);
  return parts.join('');
}

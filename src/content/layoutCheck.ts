// Notices when no posts are being found on a site's home feed, and asks whether to send
// the page's layout so the scraper can be fixed. The rules for when to ask and what is
// sent are in shared/layout-report.ts; nothing leaves the browser unless the person
// presses Send.
//
// Runs on every install (unlike the developer health check in scrapeHealth.ts, which
// only keeps local counts): this is the only way a layout Tolerance has never seen
// can come to light.
import type { HealthPlatform } from '../shared/scrape-health';
import { alreadyAsked, buildLayout, isHomeFeed, shouldAskForLayout, type LayoutAsked, type LayoutNode } from '../shared/layout-report';

const NOTICE_TAG = 'tolerance-layout-notice';
const STORAGE_KEY = 'layoutAsked';
const CHECK_MS = 5_000;

let platform: HealthPlatform | null = null;
let timer: ReturnType<typeof setInterval> | null = null;
let postsFound = 0;
let homeSince: number | null = null;

// How far the person has scrolled. The window's own position isn't enough: LinkedIn
// (December 2026) scrolls its feed somewhere the window and the page's elements don't
// report, so it read as 0 after several screens and the notice could never show. Also
// counted: the furthest any element has been scrolled, and the distance asked for by
// the wheel and the keyboard, which reach the window whatever does the scrolling.
let elementScrolled = 0;
let askedToScroll = 0;
let listening = false;
function listenForScrolling(): void {
  if (listening) return;
  listening = true;
  window.addEventListener('scroll', (e) => {
    const el = e.target as Element | null;
    if (el && 'scrollTop' in el) elementScrolled = Math.max(elementScrolled, (el as Element).scrollTop);
  }, { capture: true, passive: true });
  window.addEventListener('wheel', (e) => {
    if (e.deltaY > 0) askedToScroll += e.deltaMode === 1 ? e.deltaY * 40 : e.deltaMode === 2 ? e.deltaY * window.innerHeight : e.deltaY;
  }, { capture: true, passive: true });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'PageDown' || e.key === ' ') askedToScroll += window.innerHeight * 0.85;
    else if (e.key === 'ArrowDown') askedToScroll += 40;
  }, { capture: true, passive: true });
}

function stop(): void {
  if (timer) clearInterval(timer);
  timer = null;
}

// Call once the site's script is running with the site turned on
export function startLayoutCheck(site: HealthPlatform): void {
  if (platform) return;
  platform = site;
  if (postsFound > 0) return;
  listenForScrolling();
  timer = setInterval(tick, CHECK_MS);
}

// Call whenever a scraper finds posts. One post is enough to know the page is readable.
export function notePostsFound(count: number): void {
  if (count <= 0) return;
  postsFound += count;
  stop();
}

function tick(): void {
  let alive = false;
  try { alive = !!chrome.runtime?.id; } catch { /* reloaded under this page */ }
  if (!alive || !platform) { stop(); return; }

  const onHomeFeed = isHomeFeed(platform, location.pathname);
  if (!onHomeFeed) { homeSince = null; return; }
  homeSince ??= Date.now();

  const scrolled = Math.max(window.scrollY, document.scrollingElement?.scrollTop ?? 0, elementScrolled, askedToScroll);
  const ask = shouldAskForLayout({
    onHomeFeed,
    msOnHomeFeed: Date.now() - homeSince,
    postsFound,
    scrolledScreens: scrolled / Math.max(window.innerHeight, 1),
    visible: document.visibilityState === 'visible',
  });
  if (!ask) return;
  stop();
  void maybeAsk(platform);
}

async function maybeAsk(site: HealthPlatform): Promise<void> {
  try {
    const version = chrome.runtime.getManifest().version;
    const stored = await chrome.storage.local.get([STORAGE_KEY, 'settings']);
    // The site may have been turned off in the dashboard since this page loaded
    const settings = stored.settings as { platforms?: Partial<Record<HealthPlatform, boolean>> } | undefined;
    if (settings?.platforms?.[site] === false) return;
    const asked = stored[STORAGE_KEY] as LayoutAsked | undefined;
    const now = Date.now();
    if (alreadyAsked(asked, site, version, now)) return;
    await chrome.storage.local.set({ [STORAGE_KEY]: { ...asked, [site]: { version, at: now } } });
  } catch {
    return; // Extension context lost
  }
  show(site);
}

async function send(site: HealthPlatform): Promise<boolean> {
  try {
    const layout = buildLayout(document.body as unknown as LayoutNode);
    const answer = await chrome.runtime.sendMessage({
      type: 'LAYOUT_REPORT',
      platform: site,
      layout,
      path: location.pathname,
      width: window.innerWidth,
      height: window.innerHeight,
      lang: document.documentElement.lang || '',
    }) as { success?: boolean } | undefined;
    return answer?.success === true;
  } catch {
    return false;
  }
}

function show(site: HealthPlatform): void {
  if (document.querySelector(NOTICE_TAG)) return;
  const host = document.createElement(NOTICE_TAG);
  host.style.cssText = 'all: initial; position: fixed; right: 16px; bottom: 16px; z-index: 2147483647;';
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `
    <style>
      .card {
        position: relative;
        box-sizing: border-box; width: 300px; max-width: calc(100vw - 32px); padding: 14px 16px;
        background: #1a1a2e; color: #eee; border: 1px solid #4a4a8a; border-radius: 10px;
        box-shadow: 0 6px 24px rgba(0,0,0,0.45);
        font: 14px/1.45 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      }
      .title { font-weight: 600; margin: 0 22px 4px 0; }
      .body { color: #bbb; font-size: 13px; margin: 0 0 12px; }
      .go {
        border: 0; border-radius: 6px; padding: 7px 14px; cursor: pointer;
        background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: #fff;
        font: inherit; font-weight: 600;
      }
      .go:disabled { opacity: 0.6; cursor: default; }
      .no {
        border: 0; background: none; color: #999; cursor: pointer; padding: 7px 10px;
        font: inherit; font-size: 13px;
      }
      .no:hover { color: #ccc; }
      .close {
        position: absolute; top: 6px; right: 8px; border: 0; background: none; color: #888;
        font-size: 18px; line-height: 1; cursor: pointer; padding: 4px;
      }
      .close:hover { color: #ccc; }
    </style>
    <div class="card" role="status">
      <button class="close" type="button" aria-label="Close">×</button>
      <div class="title">Tolerance isn't finding posts here</div>
      <p class="body">This page may be laid out in a way Tolerance hasn't seen, so nothing is being filtered. Send us the page's layout so we can fix it? No text, names, links or images are sent.</p>
      <button class="go" type="button">Send layout</button>
      <button class="no" type="button">No thanks</button>
    </div>`;

  const body = root.querySelector('.body') as HTMLElement;
  const go = root.querySelector('.go') as HTMLButtonElement;
  const no = root.querySelector('.no') as HTMLButtonElement;

  go.addEventListener('click', async () => {
    go.disabled = true;
    go.textContent = 'Sending…';
    const sent = await send(site);
    if (sent) {
      body.textContent = 'Sent. Thank you, this is how it gets fixed.';
      go.remove();
      no.remove();
      setTimeout(() => host.remove(), 5_000);
    } else {
      body.textContent = 'That didn\'t go through. You can try again.';
      go.disabled = false;
      go.textContent = 'Send layout';
    }
  });
  no.addEventListener('click', () => host.remove());
  root.querySelector('.close')?.addEventListener('click', () => host.remove());
  (document.body ?? document.documentElement).appendChild(host);
}

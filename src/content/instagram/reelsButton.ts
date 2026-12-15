// Hide the Reels button in Instagram's menu (Settings: "Hide Instagram Reels button").
// On unless switched off. The button is a link to exactly /reels/ (a single reel's link
// is /reels/ID or /reel/ID, so posts are not touched). Its menu item is three levels up;
// that wrapper is hidden too so no gap is left, and the link itself on its own in case
// the wrapper changes.
//
// The style is hidden-by-default and switched off with a class, so the button is gone
// from the moment the script runs, before the settings have been read.
import type { Settings } from '../../shared/types';

export const SHOW_REELS_CLASS = 'tolerance-ig-show-reels';
const REELS_LINK = 'a[href="/reels/"]';

export function hideReelsCss(): string {
  const scope = `html:not(.${SHOW_REELS_CLASS})`;
  return [
    `div:has(> span > div > ${REELS_LINK})`,
    REELS_LINK,
  ].map(sel => `${scope} ${sel}`).join(',\n') + ' { display: none !important; }';
}

export function reelsButtonHidden(settings: Partial<Settings> | undefined): boolean {
  return settings?.hideInstagramReels !== false && settings?.platforms?.instagram !== false;
}

export function watchReelsButton(): void {
  const style = document.createElement('style');
  style.id = 'tolerance-ig-reels-style';
  style.textContent = hideReelsCss();
  (document.head ?? document.documentElement).appendChild(style);

  const update = (settings: Partial<Settings> | undefined): void => {
    document.documentElement.classList.toggle(SHOW_REELS_CLASS, !reelsButtonHidden(settings));
  };
  try {
    chrome.storage.local.get('settings', (result) => update(result?.settings as Partial<Settings> | undefined));
    chrome.storage.onChanged.addListener((changes) => {
      if (changes.settings?.newValue) update(changes.settings.newValue as Partial<Settings>);
    });
  } catch {
    // Extension context lost: leave the page as it is
  }
}

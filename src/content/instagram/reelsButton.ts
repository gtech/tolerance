// Hide the Reels button in Instagram's menu (Settings: "Hide Instagram Reels button").
// On unless switched off. The hiding is done by reels-button.css, which the manifest
// injects before the page renders; this script only switches it off, with a class on
// <html>, when the setting is off or Tolerance is off for Instagram.
import type { Settings } from '../../shared/types';

export const SHOW_REELS_CLASS = 'tolerance-ig-show-reels';

export function reelsButtonHidden(settings: Partial<Settings> | undefined): boolean {
  return settings?.hideInstagramReels !== false && settings?.platforms?.instagram !== false;
}

export function watchReelsButton(): void {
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

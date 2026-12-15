import { describe, it, expect } from 'vitest';
import { hideReelsCss, reelsButtonHidden, SHOW_REELS_CLASS } from '../src/content/instagram/reelsButton';

describe('reelsButtonHidden', () => {
  it('is on unless switched off', () => {
    expect(reelsButtonHidden(undefined)).toBe(true);
    expect(reelsButtonHidden({})).toBe(true);
    expect(reelsButtonHidden({ hideInstagramReels: false })).toBe(false);
  });

  it('leaves Instagram alone when Tolerance is off for it', () => {
    expect(reelsButtonHidden({ platforms: { instagram: false } } as never)).toBe(false);
  });
});

describe('hideReelsCss', () => {
  const css = hideReelsCss();

  it('hides only the menu link to the Reels feed, not links to single reels', () => {
    expect(css).toContain('a[href="/reels/"]');
    expect(css).not.toMatch(/href\^=|href\*=/);
  });

  it('is switched off by a class on the page', () => {
    for (const rule of css.split(',\n')) expect(rule.startsWith(`html:not(.${SHOW_REELS_CLASS})`)).toBe(true);
  });
});

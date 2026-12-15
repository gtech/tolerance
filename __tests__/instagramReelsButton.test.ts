import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { reelsButtonHidden, SHOW_REELS_CLASS } from '../src/content/instagram/reelsButton';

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

describe('reels-button.css', () => {
  const css = readFileSync(join(__dirname, '../src/content/instagram/reels-button.css'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '');
  const selectors = css.slice(0, css.indexOf('{')).split(',').map(s => s.trim());

  it('hides only the menu link to the Reels feed, not links to single reels', () => {
    expect(css).toContain('a[href="/reels/"]');
    expect(css).not.toMatch(/href\^=|href\*=/);
  });

  it('is switched off by the class the script sets', () => {
    for (const sel of selectors) expect(sel.startsWith(`html:not(.${SHOW_REELS_CLASS})`)).toBe(true);
  });
});

describe('manifests', () => {
  for (const file of ['manifest.json', 'manifest.firefox.json']) {
    it(`${file} injects the stylesheet on every Instagram page before it renders`, () => {
      const manifest = JSON.parse(readFileSync(join(__dirname, '..', file), 'utf8'));
      const entry = manifest.content_scripts.find((c: { css?: string[] }) => c.css?.includes('instagram-reels-button.css'));
      expect(entry.run_at).toBe('document_start');
      expect(entry.exclude_matches).toBeUndefined();
    });
  }
});

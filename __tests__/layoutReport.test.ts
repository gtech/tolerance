import { describe, it, expect } from 'vitest';
import {
  alreadyAsked, buildLayout, isHomeFeed, layoutTag, linkShape, shouldAskForLayout,
  LAYOUT_ASK_AFTER_MS, type LayoutNode,
} from '../src/shared/layout-report';

// Layout reports: the page structure sent, with the person's say-so, when no posts are
// found on a home feed. The point of these tests is what must never be in one.

const el = (name: string, attrs: Record<string, string> = {}, children: LayoutNode[] = []): LayoutNode => ({
  nodeType: 1,
  nodeName: name.toUpperCase(),
  attributes: Object.entries(attrs).map(([name, value]) => ({ name, value })),
  childNodes: children,
});
const text = (value: string): LayoutNode => ({ nodeType: 3, nodeName: '#text', nodeValue: value });

describe('isHomeFeed', () => {
  it('is each site\'s main feed', () => {
    expect(isHomeFeed('reddit', '/')).toBe(true);
    expect(isHomeFeed('reddit', '/r/popular/')).toBe(true);
    expect(isHomeFeed('twitter', '/home')).toBe(true);
    expect(isHomeFeed('youtube', '/')).toBe(true);
    expect(isHomeFeed('instagram', '/')).toBe(true);
    expect(isHomeFeed('facebook', '/home.php')).toBe(true);
    expect(isHomeFeed('linkedin', '/feed/')).toBe(true);
    expect(isHomeFeed('linkedin', '/feed/foryou/')).toBe(true);
  });

  it('is not messages, profiles, search or a single post', () => {
    expect(isHomeFeed('instagram', '/direct/inbox/')).toBe(false);
    expect(isHomeFeed('instagram', '/explore/')).toBe(false);
    expect(isHomeFeed('twitter', '/messages')).toBe(false);
    expect(isHomeFeed('twitter', '/someone')).toBe(false);
    expect(isHomeFeed('reddit', '/r/cats/comments/abc/title/')).toBe(false);
    expect(isHomeFeed('reddit', '/r/cats/')).toBe(false);
    expect(isHomeFeed('youtube', '/results')).toBe(false);
    expect(isHomeFeed('facebook', '/messages/t/123')).toBe(false);
    expect(isHomeFeed('linkedin', '/messaging/')).toBe(false);
  });
});

describe('shouldAskForLayout', () => {
  const stuck = { onHomeFeed: true, msOnHomeFeed: LAYOUT_ASK_AFTER_MS, postsFound: 0, scrolledScreens: 3, visible: true };

  it('asks when someone has scrolled a home feed and nothing was found', () => {
    expect(shouldAskForLayout(stuck)).toBe(true);
  });

  it('does not ask once any post has been found', () => {
    expect(shouldAskForLayout({ ...stuck, postsFound: 1 })).toBe(false);
  });

  it('does not ask on a page that can\'t be scrolled (a login page, an empty feed)', () => {
    expect(shouldAskForLayout({ ...stuck, scrolledScreens: 0.4 })).toBe(false);
  });

  it('does not ask early, off the home feed, or in a background tab', () => {
    expect(shouldAskForLayout({ ...stuck, msOnHomeFeed: 5_000 })).toBe(false);
    expect(shouldAskForLayout({ ...stuck, onHomeFeed: false })).toBe(false);
    expect(shouldAskForLayout({ ...stuck, visible: false })).toBe(false);
  });
});

describe('alreadyAsked', () => {
  const now = 1_800_000_000_000;
  const day = 24 * 60 * 60 * 1000;

  it('is once a week for each site', () => {
    expect(alreadyAsked(undefined, 'instagram', '0.1.47', now)).toBe(false);
    expect(alreadyAsked({ instagram: { version: '0.1.47', at: now - day } }, 'instagram', '0.1.47', now)).toBe(true);
    expect(alreadyAsked({ instagram: { version: '0.1.47', at: now - day } }, 'facebook', '0.1.47', now)).toBe(false);
    expect(alreadyAsked({ instagram: { version: '0.1.47', at: now - 8 * day } }, 'instagram', '0.1.47', now)).toBe(false);
  });

  it('asks again straight away in a new version', () => {
    expect(alreadyAsked({ instagram: { version: '0.1.46', at: now - day } }, 'instagram', '0.1.47', now)).toBe(false);
  });

  // Someone asked in November 2026 was never asked when Twitter changed in December
  it('does not count an ask recorded the old way, with no time', () => {
    expect(alreadyAsked({ twitter: '0.1.46' }, 'twitter', '0.1.46', now)).toBe(false);
  });
});

describe('linkShape', () => {
  it('keeps the kind of page and drops who and which', () => {
    expect(linkShape('/someone/status/1234567890')).toBe('/x/status/x');
    expect(linkShape('/p/CxYz_12/')).toBe('/p/x/');
    expect(linkShape('/r/cats/comments/1abcd/a_title/')).toBe('/r/x/comments/x/x/');
    expect(linkShape('/watch?v=dQw4w9WgXcQ&t=10')).toBe('/watch?v=x&t=x');
  });

  it('reads a full address on the same site as a path', () => {
    expect(linkShape('https://www.instagram.com/someone/reel/Abc123/')).toBe('/x/reel/x/');
  });

  it('says nothing about where an outside link goes', () => {
    expect(linkShape('https://example.com/an-article?id=7')).toBe('https://x');
    expect(linkShape('mailto:someone@example.com')).toBe('mailto://x');
  });
});

describe('layoutTag', () => {
  it('keeps class names, roles and test ids', () => {
    expect(layoutTag(el('article', { class: 'x1lliihq  x1n2onr6', role: 'presentation', 'data-testid': 'tweet' })))
      .toBe('<article class="x1lliihq x1n2onr6" role="presentation" data-testid="tweet">');
  });

  it('blanks every value that could be content', () => {
    const tag = layoutTag(el('img', { alt: 'Photo by Jane Doe', src: 'https://cdn.example/abc.jpg', 'aria-label': 'Jane Doe', title: 'Jane' }));
    expect(tag).not.toMatch(/Jane|Doe|cdn|abc/);
    expect(tag).toContain('alt="xxxxxxxxxxxxxxxxx"');
    expect(tag).toContain('src=');
  });

  it('blanks the attributes Reddit puts post details in', () => {
    const tag = layoutTag(el('shreddit-post', { 'post-title': 'A very private title', author: 'some_user', permalink: '/r/cats/comments/1abc/t/' }));
    expect(tag).not.toMatch(/private|some_user|cats/);
    expect(tag).toContain('post-title=');
    expect(tag).toContain('author=');
  });

  it('takes the account name out of Twitter\'s avatar test id', () => {
    expect(layoutTag(el('div', { 'data-testid': 'UserAvatar-Container-janedoe' })))
      .toBe('<div data-testid="UserAvatar-Container-x">');
  });

  it('takes long numbers out of kept values', () => {
    expect(layoutTag(el('div', { 'data-urn': 'urn:li:activity:7123456789012345678' })))
      .toBe('<div data-urn="urn:li:activity:0">');
  });

  it('blanks a long encoded id in a kept value', () => {
    const tag = layoutTag(el('div', { 'data-testid': 'EgsIgoDGtOn66PHQAQ-commentListHKFzFmjkXkwOznp3JucTZYQUENp9lflf7ezduqc_FeedType_MAIN' }));
    expect(tag).toBe('<div data-testid="xxxxxxxxxxxxxxxxxxxx">');
  });

  it('drops inline styles and handlers', () => {
    expect(layoutTag(el('div', { style: 'background: url(https://cdn.example/a.jpg)', onclick: 'x()' }))).toBe('<div>');
  });
});

describe('buildLayout', () => {
  const page = el('body', {}, [
    el('main', { role: 'main' }, [
      el('article', { class: 'post' }, [
        el('a', { href: '/janedoe/' }, [text('Jane Doe')]),
        el('span', {}, [text('  My secret plans for Saturday  ')]),
        el('img', { src: 'https://cdn.example/photo.jpg', alt: 'A photo of my house' }),
        el('script', {}, [text('window.user = "janedoe"')]),
      ]),
    ]),
  ]);

  it('keeps the structure', () => {
    const out = buildLayout(page);
    expect(out).toContain('<main role="main"><article class="post"><a href="/x/">');
    expect(out).toContain('</article></main></body>');
  });

  it('contains none of the page\'s words, names or addresses', () => {
    const out = buildLayout(page);
    expect(out).not.toMatch(/Jane|janedoe|secret|Saturday|house|cdn|photo\.jpg|window/i);
  });

  it('replaces text with a run of x about as long', () => {
    expect(buildLayout(el('p', {}, [text('Hello')]))).toBe('<p>xxxxx</p>');
    expect(buildLayout(el('p', {}, [text('y'.repeat(500))]))).toBe(`<p>${'x'.repeat(80)}</p>`);
  });

  it('includes open shadow roots, where Reddit keeps its posts', () => {
    const host: LayoutNode = { ...el('shreddit-feed'), shadowRoot: { childNodes: [el('slot')] } };
    expect(buildLayout(host)).toBe('<shreddit-feed><template shadowrootmode="open"><slot></slot></template></shreddit-feed>');
  });

  it('leaves out Tolerance\'s own notices', () => {
    const out = buildLayout(el('body', {}, [el('tolerance-layout-notice'), el('div', { id: 'tolerance-reload-notice' }), el('div')]));
    expect(out).toBe('<body><div></div></body>');
  });

  it('stops at the size limit and says so', () => {
    const many = el('body', {}, Array.from({ length: 1000 }, () => el('div', { class: 'row' }, [text('some words here')])));
    const out = buildLayout(many, 2_000);
    expect(out.length).toBeLessThan(2_200);
    expect(out).toContain('<!--cut-->');
    expect(out.endsWith('</body>')).toBe(true);
  });
});

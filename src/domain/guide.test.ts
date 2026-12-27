import { describe, expect, it } from 'vitest';
import { MODULE_HOME } from './modules';
import { chapterNamed, chapterOf, clock, GUIDE_CHAPTERS, guideFrame, guideLink, youtubeId } from './guide';

const ID = 'dQw4w9WgXcQ';

describe('the link of the film', () => {
  it('is read however YouTube gives it', () => {
    for (const typed of [
      ID,
      `  ${ID} `,
      `https://youtu.be/${ID}`,
      `https://youtu.be/${ID}?si=AbCdEf123&t=40`,
      `youtu.be/${ID}`,
      `https://www.youtube.com/watch?v=${ID}`,
      `https://www.youtube.com/watch?app=desktop&v=${ID}&list=PL1`,
      `HTTPS://M.YouTube.com/watch?v=${ID}`,
      `youtube.com/live/${ID}?feature=share`,
      `https://www.youtube.com/shorts/${ID}`,
      `https://www.youtube-nocookie.com/embed/${ID}?start=4`,
      `https://studio.youtube.com/video/${ID}/edit`,
    ])
      expect(youtubeId(typed), typed).toBe(ID);
  });

  it('is refused when it isn’t one', () => {
    for (const typed of [
      '',
      'khayt',
      'https://usekhayt.com/guide',
      'https://www.youtube.com/@khayt',
      'https://www.youtube.com/watch',
      'https://www.youtube.com/watch?v=short',
      `https://www.youtube.com/playlist?list=${ID}`,
      `https://youtube.com.example.com/watch?v=${ID}`,
      `https://example.com/?v=${ID}`,
      `https://youtu.be/${ID}extra`,
      `javascript:alert(1)//${ID}`,
      `https://studio.youtube.com/channel/${ID}`,
    ])
      expect(youtubeId(typed), typed).toBeNull();
  });

  it('goes to a moment of it, on YouTube and in a page', () => {
    expect(guideLink(ID)).toBe(`https://youtu.be/${ID}`);
    expect(guideLink(ID, 643)).toBe(`https://youtu.be/${ID}?t=643`);
    const arabic = new URL(guideFrame(ID, 643, 'ar')), english = new URL(guideFrame(ID, 0, 'en'));
    expect(arabic.origin + arabic.pathname).toBe(`https://www.youtube-nocookie.com/embed/${ID}`);
    expect([arabic.searchParams.get('start'), arabic.searchParams.get('hl'), arabic.searchParams.get('cc_load_policy')]).toEqual(['643', 'ar', null]);
    expect([english.searchParams.get('start'), english.searchParams.get('cc_lang_pref'), english.searchParams.get('cc_load_policy')]).toEqual(['0', 'en', '1']);
  });
});

describe('the chapters', () => {
  it('follow each other from the film’s start, each long enough for YouTube to show it', () => {
    expect(GUIDE_CHAPTERS[0].at).toBe(0);
    GUIDE_CHAPTERS.slice(1).forEach((c, i) => expect(c.at - GUIDE_CHAPTERS[i]!.at, c.key).toBeGreaterThanOrEqual(10));
    expect(GUIDE_CHAPTERS.every((c) => Number.isInteger(c.at))).toBe(true);
    expect([clock(0), clock(59), clock(60), clock(643)]).toEqual(['0:00', '0:59', '1:00', '10:43']);
  });

  it('explain the page they are asked from', () => {
    const asked = ['/dashboard', '/orders', '/orders/2310', '/take', '/studio/new', '/customers/0193', '/fittings', '/board', '/settings', '/settings/catalog', '/settings/team/new', '/settings/sections', '/finance', '/more'];
    expect(asked.map(chapterOf)).toEqual(['dashboard', 'orders', 'orders', 'orders', 'design', 'customers', 'pickup', 'workshop', 'shop', 'shop', 'staff', 'retail', 'dashboard', 'phone']);
    expect(['/', '/account', '/ordersomething'].map(chapterOf)).toEqual(['intro', 'intro', 'intro']);
  });

  it('are there for every section of the business', () => {
    for (const [name, home] of Object.entries(MODULE_HOME)) expect(chapterOf(home.href), name).toBe(name === 'einv' ? 'dashboard' : name);
  });

  it('are found by their name in an address, and only by it', () => {
    expect(chapterNamed('stock')).toBe('stock');
    expect([chapterNamed('nothing'), chapterNamed(undefined), chapterNamed(['stock'])]).toEqual(['intro', 'intro', 'intro']);
  });
});

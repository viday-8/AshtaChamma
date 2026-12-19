import { MemoryCatalog } from './catalog';
import { NO_SITE_THEME, cleanSiteTheme, themeForEveryone } from '../../src/net/siteTheme';

describe('The site theme', () => {
  it('starts with no theme', () => {
    expect(new MemoryCatalog().siteTheme()).toEqual(NO_SITE_THEME);
    expect(themeForEveryone(NO_SITE_THEME)).toBeNull();
  });

  it('players get the theme only when it is chosen AND published', () => {
    expect(themeForEveryone({ theme: 'doomsday', published: false })).toBeNull();
    expect(themeForEveryone({ theme: 'doomsday', published: true })).toBe('doomsday');
    expect(themeForEveryone({ theme: null, published: true })).toBeNull();
  });

  it('rubbish is cleaned: unknown themes are dropped and "published" needs a theme', () => {
    expect(cleanSiteTheme({ theme: 'hacked<script>', published: true })).toEqual(NO_SITE_THEME);
    expect(cleanSiteTheme({ theme: 'doomsday', published: 'yes' })).toEqual({ theme: 'doomsday', published: false });
    expect(cleanSiteTheme(null)).toEqual(NO_SITE_THEME);
  });

  it('the store keeps what the admin sets', () => {
    const s = new MemoryCatalog();
    s.setSiteTheme(cleanSiteTheme({ theme: 'doomsday', published: true }));
    expect(s.siteTheme()).toEqual({ theme: 'doomsday', published: true });
  });
});

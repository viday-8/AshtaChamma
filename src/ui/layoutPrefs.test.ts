import { DEVICES, LAYOUT_CHOICES, presetPrefs, setAll, setScale, deviceClassFor, groupOf, layoutCss, moveBy, resetItems, sanitize, scaleBy, ungroup, withGroup, EMPTY_LAYOUT } from './layoutPrefs';

describe('Custom layout', () => {
  it('tells phone, tablet and desktop apart by width', () => {
    expect(deviceClassFor(390)).toBe('phone');
    expect(deviceClassFor(820)).toBe('tablet');
    expect(deviceClassFor(1440)).toBe('desktop');
    expect(DEVICES.map((d) => d.id)).toEqual(['phone', 'tablet', 'desktop']);
  });

  it('moves and resizes elements, and keeps them on the screen and in a sensible size', () => {
    let p = moveBy(EMPTY_LAYOUT, ['throw', 'chat'], 10, -5);
    expect(p.items.throw).toEqual({ x: 10, y: -5, scale: 1 });
    p = moveBy(p, ['throw'], 500, 0);
    expect(p.items.throw.x).toBe(100);
    p = scaleBy(p, ['chat'], 10);
    expect(p.items.chat.scale).toBe(2);
    p = scaleBy(p, ['chat'], 0.01);
    expect(p.items.chat.scale).toBe(0.5);
  });

  it('groups elements so they move together, and ungroups them', () => {
    let p = groupOf(EMPTY_LAYOUT, ['home', 'sound', 'menu'], 'g1');
    expect(withGroup(p, 'sound')).toEqual(['home', 'sound', 'menu']);
    expect(withGroup(p, 'clock')).toEqual(['clock']);
    // Putting one in a new group takes it out of the old one; a group left with one member goes away.
    p = groupOf(p, ['home', 'clock'], 'g2');
    expect(p.groups.map((g) => g.members)).toEqual([['sound', 'menu'], ['home', 'clock']]);
    p = groupOf(p, ['sound', 'clock'], 'g3');
    expect(withGroup(p, 'menu')).toEqual(['menu']);
    p = ungroup(p, ['sound']);
    expect(withGroup(p, 'sound')).toEqual(['sound']);
    expect(groupOf(EMPTY_LAYOUT, ['home'], 'x')).toBe(EMPTY_LAYOUT);
  });

  it('writes CSS only for elements that changed, and outlines everything while editing', () => {
    const p = moveBy(EMPTY_LAYOUT, ['throw'], 4, 2);
    expect(layoutCss(p)).toBe('.throw-button{translate:4vw 2vh;scale:1;}');
    const edit = layoutCss(p, { selected: ['throw'] });
    expect(edit).toContain('body.layout-editing .throw-button');
    expect(edit).toContain('body.layout-editing .live-feed');
    expect(layoutCss(resetItems(p, ['throw']))).toBe('');
  });

  it('ignores bad saved data', () => {
    const p = sanitize({
      items: { throw: { x: 'a', y: 1, scale: 1 }, nope: { x: 1, y: 1, scale: 1 }, chat: { x: 5, y: 5, scale: 9 } },
      groups: [{ id: 'a', members: ['home'] }, { id: 'b', members: ['home', 'sound', 'fake'] }],
    });
    expect(Object.keys(p.items)).toEqual(['chat']);
    expect(p.items.chat.scale).toBe(2);
    expect(p.groups).toEqual([{ id: 'b', members: ['home', 'sound'] }]);
    expect(sanitize(null)).toEqual(EMPTY_LAYOUT);
  });
});

describe('Ready-made layouts and sizes', () => {
  it('Classic changes nothing, and every other layout works on every device', () => {
    for (const d of ['phone', 'tablet', 'desktop'] as const) {
      expect(layoutCss(presetPrefs('classic', d))).toBe('');
      for (const c of LAYOUT_CHOICES.filter((x) => x.id !== 'classic' && x.id !== 'custom')) {
        const p = presetPrefs(c.id, d);
        expect(sanitize(p), `${c.id} on ${d}`).toEqual(p);
        expect(layoutCss(p)).not.toBe('');
      }
    }
  });

  it('Left-handed swaps the home and menu buttons by the same distance', () => {
    const p = presetPrefs('lefty', 'phone');
    expect(p.items.home.x).toBeGreaterThan(0);
    expect(p.items.home.x).toBe(-p.items.menu.x);
    expect(p.items['player-0'].x).toBeLessThan(0);
  });

  it('sizes the whole layout, but never the board', () => {
    const p = setAll(EMPTY_LAYOUT, 1.5);
    const css = layoutCss(p);
    expect(css).toContain('.game-home{translate:0vw 0vh;scale:1.5;}');
    expect(css).not.toContain('.board-wrap');
    expect(setAll(setAll(EMPTY_LAYOUT, 1.5), 1)).toEqual(EMPTY_LAYOUT);
    expect(setAll(EMPTY_LAYOUT, 9).all).toBe(1.6);
    expect(setScale(EMPTY_LAYOUT, ['throw'], 1.4).items.throw.scale).toBe(1.4);
  });
});

describe('Layout storage', () => {
  beforeEach(() => window.localStorage.clear());

  it('is kept in the shared settings store, next to the other settings', async () => {
    const { loadSettings, saveSettings } = await import('../persist/store');
    const { saveLayout, loadLayout, saveChoice, loadChoice, moveBy: mv, EMPTY_LAYOUT: E } = await import('./layoutPrefs');
    saveLayout('phone', mv(E, ['throw'], 5, 5));
    saveChoice('phone', 'custom');
    const stored = loadSettings();
    expect(stored.layouts?.custom?.phone?.items.throw.x).toBe(5);
    expect(stored.layouts?.choice?.phone).toBe('custom');
    expect(window.localStorage.getItem('chintapikkala.layout.v1.phone')).toBeNull();
    // A settings screen with an old copy cannot wipe the layout.
    saveSettings({ ...stored, layouts: undefined, palette: 'mint' });
    expect(loadSettings().palette).toBe('mint');
    expect(loadLayout('phone').items.throw.x).toBe(5);
    expect(loadChoice('phone')).toBe('custom');
  });

  it('picks up a layout saved under the old keys, and moves it on the next save', async () => {
    const { loadLayout, saveLayout } = await import('./layoutPrefs');
    window.localStorage.setItem('chintapikkala.layout.v1.tablet', JSON.stringify({ items: { chat: { x: 3, y: 4, scale: 1 } }, groups: [] }));
    const got = loadLayout('tablet');
    expect(got.items.chat.x).toBe(3);
    saveLayout('tablet', got);
    expect(window.localStorage.getItem('chintapikkala.layout.v1.tablet')).toBeNull();
    expect(loadLayout('tablet').items.chat.y).toBe(4);
  });
});

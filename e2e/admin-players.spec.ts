import { expect, test } from '@playwright/test';

// Analytics: opening a registered player must not widen the page or break the screen (a wide table used to push it sideways).
const now = Date.now();
const players = Array.from({ length: 14 }, (_, i) => ({
  id: 'u' + i, displayName: i % 3 === 0 ? 'Venkata Satya Narayana Reddy' : 'Player ' + i, loginName: i % 3 === 0 ? 'venkata.satya.narayana.reddy.long' : 'player' + i,
  method: i % 2 ? 'google' : 'username', createdAt: now - i * 86400000, gamesPlayed: i * 3, totalSeconds: i * 900, lastPlayedAt: now - i * 3600000,
  emails: i % 4 === 0 ? [] : ['very.long.email.address.for.player' + i + '@example-company.com'], playSeconds: i * 1000, lastSeenAt: now - i * 7200000,
}));
const series = Array.from({ length: 24 }, (_, i) => ({ t: now - (24 - i) * 3600000, sessions: i % 5, games: i % 3, errors: i % 7 === 0 ? 1 : 0, playSeconds: i * 60 }));
const summary = {
  range: '7d', from: now - 7 * 86400000, to: now, bucketMs: 3600000,
  totals: { visitors: 120, newVisitors: 40, returningVisitors: 80, sessions: 300, games: 90, gamesFinished: 60, errors: 3, playSeconds: 54000 },
  series, hours: Array.from({ length: 24 }, (_, i) => i), byMode: { local: 10, online: 5 }, byDevice: { phone: 20, desktop: 10 }, byLanguage: { en: 20, te: 5 }, byScreen: { game: 30 },
  topErrors: [{ message: 'TypeError: x is undefined', count: 3, last: now }], avgTurnsPerGame: 40,
  registered: { total: 14, google: 7, username: 7, newInRange: 3 }, guests: { total: 50, inRange: 9 }, avgSecondsPerGame: 1500,
  live: { total: 4, local: 1, teamLocal: 1, online: 1, teamOnline: 1 }, counts: { reportsNew: 1, suggestionsNew: 2 },
};
const detail = (id: string) => ({ id, displayName: 'Player', loginName: 'player', method: 'google', emails: ['a@b.com'], createdAt: now - 5e9, firstSeenAt: now - 4e9, lastSeenAt: now, visits: 12, gamesStarted: 9, gamesFinished: 4, playSeconds: 4000,
  days: Array.from({ length: 30 }, (_, i) => ({ t: now - (30 - i) * 86400000, playSeconds: i * 30, games: i % 3 })), reports: [], suggestions: [] });
const hist = [{ id: 'g1', finishedAt: new Date(now).toISOString(), winnerName: 'Player 1', seatNames: ['Player 1', 'Player 2'], captures: [3, 1], turns: 55, seconds: 1800, mode: 'local' }];
for (const vp of [{ w: 360, h: 800 }, { w: 1280, h: 800 }]) {
  test(`analytics players tab opens a player cleanly at ${vp.w}`, async ({ page }) => {
    const crashes: string[] = [];
    page.on('pageerror', (e) => crashes.push(e.message));
    await page.setViewportSize({ width: vp.w, height: vp.h });
    await page.addInitScript((s) => { localStorage.setItem('chintapikkala.guest', '1'); localStorage.setItem('chintapikkala.admin', JSON.stringify(s)); }, { token: 'x.y', user: 'admin', expiresAt: Date.now() + 3600000, role: 'admin' });
    await page.route('**/api/**', async (route) => {
      const u = new URL(route.request().url()); const p = u.pathname;
      const j = (b: unknown) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b) });
      if (p === '/api/admin/summary') return j(summary);
      if (p === '/api/admin/players') return j(players);
      if (p === '/api/admin/player') return j(detail(u.searchParams.get('id')!));
      if (p === '/api/admin/player-history') return j(hist);
      if (p === '/api/admin/reports' || p === '/api/admin/suggestions') return j([]);
      return route.fulfill({ status: 404, body: '{}' });
    });
    await page.goto('/admin', { waitUntil: 'domcontentloaded' });
    await page.getByText('Registered players').first().click();
    await page.locator('.adm-player').first().click();
    await expect(page.getByText('Minutes played, last 30 days')).toBeVisible();
    const widths = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth, document.querySelector('.adm')!.scrollWidth, document.querySelector('.adm')!.clientWidth]);
    expect(widths[0]).toBeLessThanOrEqual(widths[1]);
    expect(widths[2]).toBeLessThanOrEqual(widths[3]);
    expect(crashes).toEqual([]);
  });
}

import { createHmac } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const viewports = [
  { name: '320x568', width: 320, height: 568 },
  { name: '360x800', width: 360, height: 800 },
  { name: '393x873', width: 393, height: 873 },
  { name: '430x932', width: 430, height: 932 },
  { name: '600x960', width: 600, height: 960 },
  { name: '768x1024', width: 768, height: 1024 },
  { name: '1024x1366', width: 1024, height: 1366 },
  { name: '1280x720', width: 1280, height: 720 },
  { name: '1440x900', width: 1440, height: 900 },
  { name: '1920x1080', width: 1920, height: 1080 },
] as const;

const routes = [
  { name: 'home', path: '/' },
  { name: 'setup', path: '/setup' },
  { name: 'team-pass-and-play', path: '/team-up' },
  { name: 'team-choice', path: '/team-up/choose' },
  { name: 'team-online', path: '/team-up/online' },
  { name: 'online', path: '/online' },
  { name: 'board-preview', path: '/board' },
  { name: 'history', path: '/history' },
  { name: 'rules', path: '/rules' },
  { name: 'about', path: '/about' },
  { name: 'how-to-play', path: '/how-to-play' },
  { name: 'practice', path: '/practice' },
  { name: 'sign-in', path: '/login' },
  { name: 'analytics-admin', path: '/admin', admin: true },
  { name: 'reaction-catalog', path: '/reactions', admin: true },
  { name: 'profile', path: '/profile' },
  { name: 'settings', path: '/settings' },
] as const;

function localAdminSession(): { token: string; user: string; expiresAt: number; role: 'admin' } | null {
  try {
    const vars = Object.fromEntries(readFileSync('server/.dev.vars', 'utf8').split(/\r?\n/).filter(Boolean).map((line) => {
      const at = line.indexOf('=');
      return [line.slice(0, at), line.slice(at + 1)];
    }));
    const username = vars.ADMIN_USERNAME;
    const secret = vars.ADMIN_TOKEN_SECRET;
    if (!username || !secret) return null;
    const expiresAt = Date.now() + 60 * 60 * 1000;
    const body = Buffer.from(JSON.stringify({ user: username, exp: expiresAt, role: 'admin', uid: 'admin' })).toString('base64url');
    const signature = createHmac('sha256', secret).update(body).digest('base64url');
    return { token: `${body}.${signature}`, user: 'admin', expiresAt, role: 'admin' };
  } catch {
    return null;
  }
}

async function useGuestSession(page: Page, admin = false): Promise<void> {
  await page.addInitScript((session) => {
    localStorage.setItem('chintapikkala.guest', '1');
    if (session) localStorage.setItem('chintapikkala.admin', JSON.stringify(session));
    else localStorage.removeItem('chintapikkala.admin');
  }, admin ? localAdminSession() : null);
}

async function assertNoViewportOverflow(page: Page, label: string): Promise<void> {
  const result = await page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    const height = document.documentElement.clientHeight;
    const documentWidth = document.documentElement.scrollWidth;
    const outside: string[] = [];
    const selectors = 'button, input, select, textarea, [role="button"], [role="dialog"], main';
    for (const el of document.querySelectorAll<HTMLElement>(selectors)) {
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      if (el.closest('.drawer') && !el.closest('.menu-wrap.open')) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) continue;
      let scrollsInside = false;
      for (let parent = el.parentElement; parent; parent = parent.parentElement) {
        const parentStyle = getComputedStyle(parent);
        const scrollable = /(auto|scroll)/.test(`${parentStyle.overflowY} ${parentStyle.overflowX}`);
        if (scrollable && (parent.scrollHeight > parent.clientHeight + 1 || parent.scrollWidth > parent.clientWidth + 1)) {
          scrollsInside = true;
          break;
        }
      }
      if (scrollsInside) continue;
      const label = el.getAttribute('aria-label') || el.id || el.className || el.tagName.toLowerCase();
      if (rect.left < -1 || rect.right > width + 1 || rect.top < -1 || rect.bottom > height + 1) outside.push(`${String(label).slice(0, 60)} [${Math.round(rect.left)},${Math.round(rect.top)},${Math.round(rect.right)},${Math.round(rect.bottom)}; viewport=${window.innerWidth}x${window.innerHeight}; client=${width}x${height}; appH=${getComputedStyle(document.documentElement).getPropertyValue('--app-h')}]`);
    }
    return { width, documentWidth, outside };
  });
  expect(result.documentWidth, `${label}: document horizontal overflow`).toBeLessThanOrEqual(result.width + 1);
  expect(result.outside, `${label}: controls or primary screen outside viewport`).toEqual([]);
}

test.describe('Responsive route screenshots and overflow audit', () => {
  for (const viewport of viewports) {
    test(`${viewport.name}: all routable screens`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      const screenshotDir = join('/private/tmp/chintapikkala-ui-audit', viewport.name);
      mkdirSync(screenshotDir, { recursive: true });

      for (const route of routes) {
        await useGuestSession(page, 'admin' in route && route.admin);
        await page.goto(route.path, { waitUntil: 'domcontentloaded' });
        await expect(page.locator('main').first()).toBeVisible();
        await page.waitForTimeout(100);
        await assertNoViewportOverflow(page, `${route.name} at ${viewport.name}`);
        await page.screenshot({ path: join(screenshotDir, `${route.name}.png`), animations: 'disabled' });
      }

      // The game route needs the live setup flow; a URL alone cannot reconstruct a local game.
      await useGuestSession(page);
      await page.goto('/setup', { waitUntil: 'domcontentloaded' });
      await page.getByRole('button', { name: 'Start game' }).click();
      await expect(page.locator('main.game-screen')).toBeVisible({ timeout: 15_000 });
      await page.waitForTimeout(100);
      await assertNoViewportOverflow(page, `game at ${viewport.name}`);
      await page.screenshot({ path: join(screenshotDir, 'game.png'), animations: 'disabled' });
      testInfo.annotations.push({ type: 'screenshots', description: screenshotDir });
    });
  }
});

test('home navigation and game setup remain interactive in Chromium', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await useGuestSession(page);
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'How to play' }).click();
  await expect(page.getByRole('heading', { name: 'How to play' })).toBeVisible();
  await page.locator('.guide-nav').getByRole('button', { name: 'Home' }).click();
  await page.getByRole('button', { name: 'Pass and play' }).click();
  await expect(page.locator('main.setup-page')).toBeVisible();
});

test('audio editor preview playhead advances with playback', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await useGuestSession(page, true);
  await page.goto('/reactions', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'Edit audio' }).first().click();
  const editor = page.locator('.adm-clip-editor').first();
  const timer = editor.locator('.adm-wave-toolbar > .muted.small');
  await expect(timer).toContainText('s');
  await editor.getByRole('button', { name: 'Preview' }).click();
  await expect(timer).toContainText(/\d+\.\d+s \/ \d+\.\d+s/);
  const before = await timer.textContent();
  const beforeSeconds = Number(before?.match(/^(\d+\.\d+)s/)?.[1]);
  await page.waitForTimeout(350);
  await page.screenshot({ path: '/private/tmp/chintapikkala-ui-audit/1024x768/reaction-editor-preview.png', animations: 'disabled' });
  const after = await timer.textContent();
  const afterSeconds = Number(after?.match(/^(\d+\.\d+)s/)?.[1]);
  expect(afterSeconds, `playhead should advance during preview: ${before} → ${after}`).toBeGreaterThan(beforeSeconds + 0.1);
});

test('pass-and-play throw and game menu remain usable', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await useGuestSession(page);
  await page.goto('/setup', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'Add a player' }).click();
  await page.getByRole('button', { name: 'Start game' }).click();
  await expect(page.locator('main.game-screen')).toBeVisible({ timeout: 15_000 });
  const gameTimer = page.getByRole('timer', { name: 'Game time' });
  const initialGameTime = await gameTimer.textContent();
  await page.waitForTimeout(1_100);
  expect(await gameTimer.textContent()).not.toBe(initialGameTime);
  const throwButton = page.getByRole('button', { name: 'Throw', exact: true });
  await expect(throwButton).toBeVisible({ timeout: 10_000 });
  await throwButton.click();
  await expect(page.locator('main.game-screen')).toBeVisible();
  const menuButton = page.getByRole('button', { name: 'Menu' });
  await menuButton.click();
  const drawer = page.locator('.menu-wrap .drawer');
  await expect(drawer).toBeVisible();
  await page.waitForTimeout(300);
  await page.screenshot({ path: '/private/tmp/chintapikkala-ui-audit/360x800/game-menu-open.png', animations: 'disabled' });
  const bounds = await drawer.boundingBox();
  const menuLayout = await page.evaluate(() => Object.fromEntries(['.menu-wrap', '.menu-button', '.drawer'].map((selector) => {
    const element = document.querySelector<HTMLElement>(selector)!;
    const rect = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    return [selector, { className: element.className, x: rect.x, y: rect.y, width: rect.width, right: rect.right, position: style.position, transform: style.transform, rightCss: style.right, widthCss: style.width }];
  })));
  expect(bounds).not.toBeNull();
  expect(bounds!.x).toBeGreaterThanOrEqual(0);
  expect(bounds!.x + bounds!.width, JSON.stringify(menuLayout)).toBeLessThanOrEqual(361);
  await page.mouse.click(4, 780);
  await expect(menuButton).toHaveAttribute('aria-expanded', 'false');
  await page.getByRole('button', { name: 'Enter fullscreen' }).click();
  await expect(page.getByRole('button', { name: 'Exit fullscreen' })).toBeVisible();
  await page.getByRole('button', { name: 'Exit fullscreen' }).click();
  await expect(page.getByRole('button', { name: 'Enter fullscreen' })).toBeVisible();
  await menuButton.click();
  await page.locator('.menu-wrap .menu-item').filter({ hasText: 'Settings' }).click();
  const settingsDialog = page.getByRole('dialog', { name: 'Settings' });
  await expect(settingsDialog).toBeVisible();
  const dialogBounds = await settingsDialog.boundingBox();
  expect(dialogBounds).not.toBeNull();
  expect(dialogBounds!.x).toBeGreaterThanOrEqual(0);
  expect(dialogBounds!.y).toBeGreaterThanOrEqual(0);
  expect(dialogBounds!.x + dialogBounds!.width).toBeLessThanOrEqual(361);
  expect(dialogBounds!.y + dialogBounds!.height).toBeLessThanOrEqual(801);
  await settingsDialog.getByRole('button', { name: 'Done' }).click();
});

for (const viewport of [
  { name: '568x320', width: 568, height: 320 },
  { name: '800x360', width: 800, height: 360 },
]) {
  test(`landscape gameplay at ${viewport.name}`, async ({ page }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await useGuestSession(page);
    await page.goto('/setup', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Add a player' }).click();
    await page.getByRole('button', { name: 'Start game' }).click();
    await expect(page.locator('main.game-screen')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('button', { name: 'Throw', exact: true })).toBeVisible({ timeout: 10_000 });
    await assertNoViewportOverflow(page, `landscape game ${viewport.name}`);
    const screenshotDir = join('/private/tmp/chintapikkala-ui-audit', viewport.name);
    mkdirSync(screenshotDir, { recursive: true });
    await page.screenshot({ path: join(screenshotDir, 'game.png'), animations: 'disabled' });
  });
}

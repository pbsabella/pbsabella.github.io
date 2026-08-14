import { expect, test } from '@playwright/test';
import { percySnapshot } from '@percy/playwright';

type Theme = 'light' | 'dark';

const LIGHT_WIDTHS = [375, 768, 1280];
const DARK_WIDTHS = [1280];

const setTheme = async (page: import('@playwright/test').Page, theme: Theme) => {
  await page.addInitScript((t: Theme) => {
    window.localStorage.setItem('theme', t);
  }, theme);
};

test.describe('Percy visual regression', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'Percy snapshots run in Chromium only.');
  test.skip(!process.env.PERCY_TOKEN, 'Percy only runs when PERCY_TOKEN is set');

  test('Homepage', async ({ page }) => {
    await setTheme(page, 'light');
    await page.goto('/');
    await expect(page.getByRole('navigation', { name: /main menu/i })).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await percySnapshot(page, 'Homepage', { widths: LIGHT_WIDTHS });
  });

  test('System Core', async ({ page }) => {
    await setTheme(page, 'light');
    await page.goto('/labs/core');
    await expect(page.getByRole('heading', { level: 1, name: /system core/i })).toBeVisible();
    await percySnapshot(page, 'System Core', { widths: LIGHT_WIDTHS });
  });

  test('Design System Build Notes', async ({ page }) => {
    await setTheme(page, 'light');
    await page.goto('/labs/design-system-build-notes');
    await expect(page.getByRole('heading', { level: 1, name: /the architecture/i })).toBeVisible();
    await percySnapshot(page, 'Design System Build Notes', { widths: LIGHT_WIDTHS });
  });

  test('Homepage - Dark Mode', async ({ page }) => {
    await setTheme(page, 'dark');
    await page.goto('/');
    await expect(page.getByRole('navigation', { name: /main menu/i })).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await percySnapshot(page, 'Homepage - Dark Mode', { widths: DARK_WIDTHS });
  });

  test('System Core - Dark Mode', async ({ page }) => {
    await setTheme(page, 'dark');
    await page.goto('/labs/core');
    await expect(page.getByRole('heading', { level: 1, name: /system core/i })).toBeVisible();
    await percySnapshot(page, 'System Core - Dark Mode', { widths: DARK_WIDTHS });
  });

  test('Design System Build Notes - Dark Mode', async ({ page }) => {
    await setTheme(page, 'dark');
    await page.goto('/labs/design-system-build-notes');
    await expect(page.getByRole('heading', { level: 1, name: /the architecture/i })).toBeVisible();
    await percySnapshot(page, 'Design System Build Notes - Dark Mode', { widths: DARK_WIDTHS });
  });
});

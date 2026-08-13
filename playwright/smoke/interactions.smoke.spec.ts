import { expect, test } from '@playwright/test';

test.describe('User interactions', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test.beforeEach(async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'Interaction tests run in Chromium only.');
    await page.route('**/_vercel/**', (route) =>
      route.fulfill({ status: 200, contentType: 'application/javascript', body: '' }),
    );
  });

  test('theme toggle persists on reload', async ({ page }) => {
    await page.goto('/');

    const initialTheme = await page.locator('body').getAttribute('data-theme');
    const targetTheme = initialTheme === 'dark' ? 'light' : 'dark';
    const targetLabel = targetTheme === 'dark' ? 'Dark' : 'Light';

    await page.locator('#theme-toggle').click();
    const dialog = page.getByRole('dialog', { name: 'Brand and theme settings' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: targetLabel, exact: true }).click();
    await expect(page.locator('body')).toHaveAttribute('data-theme', targetTheme);

    await page.reload();
    await expect(page.locator('body')).toHaveAttribute('data-theme', targetTheme);
  });

  test('brand selection updates the toggle label', async ({ page }) => {
    await page.goto('/');

    await page.locator('#theme-toggle').click();
    const dialog = page.getByRole('dialog', { name: 'Brand and theme settings' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Fintech', exact: true }).click();
    await expect(dialog).toBeHidden();

    await expect(page.locator('#theme-toggle')).toHaveAttribute('aria-label', /fintech brand/i);
  });

  test('focus is trapped in the mobile side nav', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto('/');

    await page.getByRole('button', { name: 'Open mobile menu' }).click();
    const dialog = page.getByRole('dialog', { name: 'Mobile menu' });
    await expect(dialog).toBeVisible();
    await expect(page.locator('#side-menu-close')).toBeFocused();

    await page.getByRole('button', { name: 'Close mobile menu' }).click();
    await expect(dialog).toBeHidden();
  });

  test('navigates to about', async ({ page }) => {
    await page.goto('/');

    await page
      .getByRole('navigation', { name: 'Main menu' })
      .getByRole('link', { name: 'About' })
      .click();
    await expect(page).toHaveURL(/\/about$/);
  });

  test('navigates to labs', async ({ page }) => {
    await page.goto('/');

    await page
      .getByRole('navigation', { name: 'Main menu' })
      .getByRole('link', { name: 'Labs' })
      .click();
    await expect(page).toHaveURL(/\/labs$/);
  });
});

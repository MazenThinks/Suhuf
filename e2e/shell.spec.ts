import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { localeRedirectScript } from '../src/i18n/chooser-script';
import { watchConsole } from './console';

test.describe('language chooser at /', () => {
  test.describe('Arabic browser', () => {
    test.use({ locale: 'ar-EG' });
    test('redirects to /ar/', async ({ page }) => {
      await page.goto('/');
      await expect(page).toHaveURL('/ar/');
    });
  });

  test.describe('English browser', () => {
    test.use({ locale: 'en-GB' });
    test('redirects to /en/', async ({ page }) => {
      await page.goto('/');
      await expect(page).toHaveURL('/en/');
    });
  });

  test.describe('other browser language', () => {
    test.use({ locale: 'fr-FR' });
    test('falls back to /en/', async ({ page }) => {
      await page.goto('/');
      await expect(page).toHaveURL('/en/');
    });
  });

  test.describe('without JavaScript', () => {
    test.use({ javaScriptEnabled: false });
    test('shows a link to each language', async ({ page }) => {
      await page.goto('/');
      await expect(page.getByRole('link', { name: 'العربية' })).toHaveAttribute('href', '/ar/');
      await expect(page.getByRole('link', { name: 'English' })).toHaveAttribute('href', '/en/');
    });
  });
});

test('Arabic and English pages set lang and dir', async ({ page }) => {
  await page.goto('/ar/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await page.goto('/en/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
});

test('language switch is client-side and keeps the theme', async ({ page }) => {
  const problems = watchConsole(page);
  await page.goto('/ar/');
  await page.getByRole('button', { name: 'الوضع الداكن' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

  // A marker on window survives only if there was no full page load.
  await page.evaluate(() => Object.assign(window, { __noReload: true }));
  await page.getByRole('link', { name: 'English' }).click();

  await expect(page).toHaveURL('/en/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Quran recitations');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.getByRole('button', { name: 'Dark theme' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  expect(await page.evaluate(() => (window as { __noReload?: boolean }).__noReload)).toBe(true);

  // The choice is remembered by the chooser at /.
  await page.goto('/');
  await expect(page).toHaveURL('/en/');
  expect(problems).toEqual([]);
});

test('theme choice persists across reloads', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/en/');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.getByRole('button', { name: 'Dark theme' }).click();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.getByRole('button', { name: 'Dark theme' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});

test('first visit follows the system theme', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/ar/');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

for (const path of ['/ar/', '/en/']) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test(`${path} in ${colorScheme}: no axe violations, no console problems`, async ({ page }) => {
      const problems = watchConsole(page);
      await page.emulateMedia({ colorScheme });
      await page.goto(path);
      await expect(page.locator('html')).toHaveAttribute('data-theme', colorScheme);
      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze();
      expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
      expect(problems).toEqual([]);
    });
  }
}

test('chooser has no axe violations', async ({ page }) => {
  // axe needs JavaScript, and with JavaScript the chooser redirects at once:
  // serve it without the redirect script to check what visitors without JavaScript see.
  await page.route(
    (url) => url.pathname === '/',
    async (route) => {
      const response = await route.fetch();
      const html = await response.text();
      expect(html).toContain(localeRedirectScript);
      await route.fulfill({ response, body: html.replace(localeRedirectScript, '') });
    },
  );
  await page.goto('/');
  await expect(page).toHaveURL('/');
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
});

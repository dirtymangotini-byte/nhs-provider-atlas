import { expect, test } from '@playwright/test';

// Phone routes: every page a reader can reach from the nav, plus one example
// trust and one example ICB.
const PHONE_ROUTES = [
  '/',
  '/atlas',
  '/explore',
  '/at-a-glance?icb=QPM',
  '/pressure?region=LDN',
  '/flow?trust=R0A&month=2026-06',
  '/trusts?trust=R0A',
  '/systems?icb=QPM',
  '/coverage',
  '/providers/1',
  '/at-a-glance',
  '/trusts',
  '/trusts/R0A',
  '/flow',
  '/pressure',
  '/systems',
  '/systems/QPM',
  '/watch',
  '/international',
  '/standards',
  '/postcode',
  '/downloads',
  '/freshness',
  '/api',
];

test('no page overflows a 390px phone', async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 390, height: 844 });

  const failures: string[] = [];
  for (const route of PHONE_ROUTES) {
    await page.goto(`/#${route}`);
    // Data pages fetch JSON after the shell renders; wait for the real heading.
    await expect(page.locator('h1').first()).toBeVisible({ timeout: 30_000 });
    const overflow = await page.evaluate(() => {
      const allowed = window.innerWidth + 1;
      return {
        document: document.documentElement.scrollWidth,
        body: document.body.scrollWidth,
        allowed,
      };
    });
    if (overflow.document > overflow.allowed || overflow.body > overflow.allowed) {
      failures.push(
        `${route}: document ${overflow.document}px, body ${overflow.body}px, viewport ${overflow.allowed}px`,
      );
    }
  }

  expect(failures, `Horizontal overflow at 390x844:\n${failures.join('\n')}`).toEqual([]);
});

test('a loaded directory region fits a 390px phone', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#/explore');
  await expect(page.getByLabel('Region', { exact: true }).locator('option[value="north-west"]')).toHaveCount(1);
  await page.getByLabel('Region', { exact: true }).selectOption('north-west');
  await expect(page.locator('.results-table tbody tr').first()).toBeVisible({ timeout: 60_000 });
  const overflow = await page.evaluate(() => ({
    document: document.documentElement.scrollWidth,
    body: document.body.scrollWidth,
    allowed: window.innerWidth + 1,
  }));
  expect(overflow.document).toBeLessThanOrEqual(overflow.allowed);
  expect(overflow.body).toBeLessThanOrEqual(overflow.allowed);
});

test('the brief uses the print stylesheet and fits A4', async ({ page }) => {
  await page.setViewportSize({ width: 794, height: 1123 });
  await page.emulateMedia({ media: 'print' });
  await page.goto('/#/trusts/R0A/brief');
  await expect(page.locator('.brief-page')).toBeVisible({ timeout: 30_000 });

  const print = await page.evaluate(() => ({
    matches: window.matchMedia('print').matches,
    header: getComputedStyle(document.querySelector('.site-header') as Element).display,
    body: getComputedStyle(document.body).backgroundColor,
    width: document.documentElement.scrollWidth,
    bodyWidth: document.body.scrollWidth,
    allowed: window.innerWidth + 1,
  }));

  // BriefPage.css @media print hides .site-header and sets the page white.
  expect(print.matches).toBe(true);
  expect(print.header).toBe('none');
  expect(print.body).toBe('rgb(255, 255, 255)');
  expect(
    print.width <= print.allowed && print.bodyWidth <= print.allowed,
    `print overflow: document ${print.width}px, body ${print.bodyWidth}px, viewport ${print.allowed}px`,
  ).toBe(true);
});

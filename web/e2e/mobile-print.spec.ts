import { expect, test } from '@playwright/test';

// Phone routes: every page a reader can reach from the nav, plus one example
// trust and one example ICB.
const PHONE_ROUTES = [
  '/',
  '/data',
  '/data/find?trust=R0A',
  '/data/compare?codes=R0A,R1H',
  '/data/league',
  '/data/sources',
  '/nof',
  '/nof/rankings',
  '/nof/rankings?tab=domain',
  '/nof/rankings?tab=metric',
  '/nof/providers',
  '/nof/providers/R0A',
  '/nof/compare?a=R0A&b=R1H',
  '/nof/verification',
  '/nof/reference',
  '/nof/about',
  '/insights',
  '/insights/time-series?trust=R0A&measure=ae_conversion',
  '/insights/comparisons?trust=R0A&measure=ae_4h',
  '/insights/similar?trust=R0A',
  '/insights/flow',
  '/hub',
  '/about',
  '/sitemap',
  '/triage',
  '/diagnose?trust=RNS',
  '/validate?trust=RNS',
  '/simulate?trust=RNS',
  '/choose',
  '/atlas',
  '/explore',
  '/at-a-glance?icb=QPM',
  '/pressure?region=LDN',
  '/flow?trust=R0A&month=2026-06',
  '/trusts?trust=R0A',
  '/systems?icb=QPM',
  '/catchments',
  '/capacity',
  '/waiting-times',
  '/site-outcomes',
  '/gp-list-sizes',
  '/deprivation',
  '/dspt',
  '/flowchain',
  '/coverage',
  '/exceptions',
  '/exceptions?tier=icb&icb=QYG',
  '/exceptions?tier=trust&trust=RYR',
  '/exceptions/RA7/beds_occupied_per_1000_population',
  '/coupling',
  '/escalation',
  '/escalation?trust=R0A&outcome=ae_12h',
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
  '/manifest',
  '/my-views',
  '/watchlist',
  '/docs',
  '/freshness',
  '/statistics',
  '/published',
  '/published/ukhsa',
  '/published/fingertips',
  '/published/ons',
  '/published/nhsbsa',
  '/published/nhs-england',
  '/published/nhs-digital',
  '/api',
  '/style',
];

test('no page overflows a 390px phone', async ({ page }) => {
  test.setTimeout(360_000);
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

test('coverage lists work areas and measures at 390px', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#/coverage');
  await expect(page.getByRole('heading', { name: 'What this build actually holds' })).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.locator('.workarea-table').locator('tbody tr')).toHaveCount(62);
  await expect(page.getByText(/of 86 Oversight Framework measures have a trust-level series/)).toBeVisible();
  const layout = await page.evaluate(() => ({
    document: document.documentElement.scrollWidth,
    body: document.body.scrollWidth,
    allowed: window.innerWidth + 1,
  }));
  expect(layout.document).toBeLessThanOrEqual(layout.allowed);
  expect(layout.body).toBeLessThanOrEqual(layout.allowed);
});

test('a loaded directory region fits a 390px phone', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#/explore');
  await expect(page.getByLabel('Region', { exact: true }).locator('option[value="NW"]')).toHaveCount(1);
  await page.getByLabel('Region', { exact: true }).selectOption('NW');
  await expect(page.locator('.results-table tbody tr').first()).toBeVisible({ timeout: 60_000 });
  const overflow = await page.evaluate(() => ({
    document: document.documentElement.scrollWidth,
    body: document.body.scrollWidth,
    allowed: window.innerWidth + 1,
  }));
  expect(overflow.document).toBeLessThanOrEqual(overflow.allowed);
  expect(overflow.body).toBeLessThanOrEqual(overflow.allowed);
});

test('large and empty trust site lists fit a 390px phone', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });

  await page.goto('/#/trusts/RW1');
  await expect(page.getByRole('heading', { name: 'Sites: 1,071' })).toBeVisible({ timeout: 30_000 });
  const filter = page.getByLabel('Filter sites');
  await expect(filter).toBeVisible();
  await filter.fill('RW194');
  await expect(page.locator('.sites-table tbody tr')).toHaveCount(1);
  await expect(page.getByRole('link', { name: 'ALTON COMMUNITY HOSPITAL', exact: true })).toBeVisible();
  const large = await page.evaluate(() => ({
    document: document.documentElement.scrollWidth,
    body: document.body.scrollWidth,
    allowed: window.innerWidth + 1,
  }));
  expect(large.document).toBeLessThanOrEqual(large.allowed);
  expect(large.body).toBeLessThanOrEqual(large.allowed);

  await page.goto('/#/trusts/TAD');
  await expect(page.getByRole('heading', { name: 'Sites: 0' })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/ODS holds no site records for this trust/)).toBeVisible();
  const empty = await page.evaluate(() => ({
    document: document.documentElement.scrollWidth,
    body: document.body.scrollWidth,
    allowed: window.innerWidth + 1,
  }));
  expect(empty.document).toBeLessThanOrEqual(empty.allowed);
  expect(empty.body).toBeLessThanOrEqual(empty.allowed);
});

test('a site opens its own scope and breadcrumbs up through its trust', async ({ page }) => {
  await page.goto('/#/trusts/RW1');
  await expect(page.getByRole('heading', { name: 'Sites: 1,071' })).toBeVisible({ timeout: 30_000 });
  await page.locator('.sites-table tbody tr').first().locator('.site-main > a').first().click();
  await expect(page).toHaveURL(/\/providers\?provider=\d+/);
  await expect(page.locator('h1').first()).toBeVisible({ timeout: 30_000 });
  await expect(
    page.locator('.scope-crumb').filter({ hasText: 'South East' }),
  ).toBeVisible();
  await expect(
    page
      .locator('.scope-crumb')
      .filter({ hasText: 'Hampshire and Isle of Wight Healthcare NHS Foundation Trust' }),
  ).toBeVisible();
});

test('the brief uses the print stylesheet and fits the A4 width', async ({ page }) => {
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

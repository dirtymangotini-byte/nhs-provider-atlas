import { expect, test } from '@playwright/test';

test('static build serves the directory screens', async ({ page }) => {
  await page.goto('/#/atlas');

  // Atlas: headline, map, legend, credit.
  await expect(page.getByRole('heading', { name: /Every health and care provider/ })).toBeVisible();
  await expect(page.getByRole('region', { name: /Map of \d+ providers/ })).toBeVisible();
  await page.getByLabel('Region to load').selectOption('north-west');
  await expect(page.locator('.map-count')).toContainText('loaded', { timeout: 30_000 });
  const legend = page.locator('.legend-item', { hasText: 'GP practices' }).first();
  await expect(legend).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.site-footer')).toContainText('Open Government Licence');

  // Hiding a type turns the legend entry off.
  await legend.click();
  await expect(legend).toHaveAttribute('aria-pressed', 'false');
  await legend.click();
  await expect(legend).toHaveAttribute('aria-pressed', 'true');

  // The canvas map keeps a text list of the same providers, so the map is
  // usable without a pointer and the test can check the provider link.
  await expect(page.locator('.leaflet-container')).toHaveAttribute('data-renderer', 'canvas');
  await page.locator('.map-data summary').click();
  await expect(page.locator('.map-data a').first()).toBeVisible();
  await expect(page.locator('.map-data a').first()).toHaveAttribute('href', /providers/);

  // Explore: filters, table, paging, row link.
  const nav = page.getByRole('navigation', { name: 'Sections' });
  await nav.getByRole('link', { name: 'Explore' }).click();
  await expect(page.getByRole('heading', { name: 'Find a provider' })).toBeVisible();
  await expect(page.locator('.sample-chip')).toContainText('Provider directory');
  await page.getByLabel('Region', { exact: true }).selectOption('NW');
  await expect(page.locator('.results-table tbody tr').first()).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.results-table tbody tr')).toHaveCount(25);

  const allCount = (await page.locator('.results-head .label').textContent()) ?? '';
  await page.getByLabel('Search', { exact: true }).fill('pharmacy');
  await expect(page.locator('.results-head .label')).not.toHaveText(allCount);

  await page.getByRole('button', { name: /Clear filters/ }).click();
  await page.getByLabel('Region', { exact: true }).selectOption('NW');
  await expect(page.locator('.results-head .label')).toHaveText(allCount);

  await page.getByRole('button', { name: /Next/ }).click();
  await expect(page.locator('.pager-label')).toContainText('Page 2 of');
  await expect(page.getByRole('button', { name: /Previous/ })).toBeEnabled();

  // Provider page from a row.
  await page.locator('.results-table tbody tr').first().click();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.locator('.panel-head').getByText('CQC rating')).toBeVisible();
  await expect(page.getByRole('link', { name: /Back to/ })).toBeVisible();
  await expect(page.locator('.meta')).toContainText(/status/i);

  // Coverage: charts and the rating mix.
  await nav.getByRole('link', { name: 'Coverage' }).click();
  await expect(page.getByRole('heading', { name: 'The shape of the atlas' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Providers by type' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Rating mix' })).toBeVisible();
  await expect(page.locator('.rating-mix .mix-segment').first()).toBeVisible();
  await expect(page.locator('.recharts-surface').first()).toBeVisible();
});

test('the style page documents the system', async ({ page }) => {
  await page.goto('/#/style');
  await expect(page.getByRole('heading', { name: 'The style system' })).toBeVisible();
  await expect(page.locator('.swatches li')).toHaveCount(8);
  await expect(page.locator('.chart-ramp li')).toHaveCount(8);
  await expect(page.getByRole('heading', { name: 'Type scale' })).toBeVisible();
});

test('the homepage starts with the journeys and the national figures', async ({ page }) => {
  await page.goto('/#/hub');
  await expect(page.getByRole('heading', { name: 'What do you want to do?' })).toBeVisible();
  await expect(page.locator('.journey')).toHaveCount(10);
  await expect(page.locator('.rank-table tbody tr')).toHaveCount(202);
  await expect(page.locator('.hub-stat')).toHaveCount(5);
  await expect(page.locator('.scope-bar')).toBeVisible();
});

test('static build serves the trust, standards, postcode, downloads and API pages', async ({
  page,
}) => {
  const nav = page.getByRole('navigation', { name: 'Sections' });
  await page.goto('/#/hub');

  // Trust index, then one trust page with its figures and its map.
  await nav.getByRole('link', { name: 'Trusts' }).click();
  await expect(page.getByRole('heading', { name: 'Every NHS provider in the atlas' })).toBeVisible();
  const firstTrust = page
    .locator('table tbody tr td a')
    .filter({ hasText: 'Barts Health NHS Trust' })
    .first();
  await expect(firstTrust).toBeVisible({ timeout: 15_000 });
  await firstTrust.click();
  await expect(page.locator('h1.display')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('heading', { name: 'Every figure we hold' })).toBeVisible();
  await expect(page.getByRole('application', { name: /^Map of / })).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('.back')).toBeVisible();

  // Standards: all three rules, with a ranked table each.
  await nav.getByRole('link', { name: 'Standards', exact: true }).click();
  await expect(page.getByRole('heading', { name: /How far is each trust/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'A&E seen within 4 hours' })).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByRole('heading', { name: 'RTT pathways within 18 weeks' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Cancer 62-day treatment' })).toBeVisible();

  // Postcode check: a real postcode returns the nearest trusts, or the saved table does.
  await nav.getByRole('link', { name: 'Postcode' }).click();
  await page.getByLabel('Postcode').fill('M1 1AA');
  await page.getByRole('button', { name: /Find trusts/ }).click();
  await expect(page.locator('.pc-results')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.pc-list').getByRole('link').first()).toBeVisible();

  // Downloads: the CSV of the A&E data.
  await nav.getByRole('link', { name: 'Downloads' }).click();
  await expect(page.getByRole('heading', { name: /Every dataset behind the site/ })).toBeVisible();
  await expect(page.locator('a[href$="ae.csv"]').first()).toBeVisible();
  await expect(page.getByText('Open Government Licence v3.0').first()).toBeVisible();

  // API page says plainly that the files are the API.
  await nav.getByRole('link', { name: 'API' }).click();
  await expect(page.getByRole('heading', { name: /The same data, as JSON/ })).toBeVisible();
  await expect(page.getByText('There is no hosted API.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'JSON files' })).toBeVisible();
});

import { expect, test } from '@playwright/test';

test('static build serves all four screens', async ({ page }) => {
  await page.goto('/');

  // Atlas: headline, map, legend, credit.
  await expect(page.getByRole('heading', { name: /Every health and care provider/ })).toBeVisible();
  await expect(page.getByRole('application', { name: 'Map of providers' })).toBeVisible();
  const legend = page.locator('.legend-item', { hasText: 'GP practices' }).first();
  await expect(legend).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('.map-count')).toContainText('of');
  await expect(page.locator('.site-footer')).toContainText('Open Government Licence');

  // Hiding a type turns the legend entry off.
  await legend.click();
  await expect(legend).toHaveAttribute('aria-pressed', 'false');
  await legend.click();
  await expect(legend).toHaveAttribute('aria-pressed', 'true');

  // Zooming re-queries by bounding box.
  const mapCountBefore = (await page.locator('.map-count').textContent()) ?? '';
  await page.locator('.leaflet-control-zoom-in').click();
  await page.locator('.leaflet-control-zoom-in').click();
  await expect(page.locator('.map-count')).not.toHaveText(mapCountBefore, { timeout: 15_000 });

  // A marker opens a card that names the provider and links to it.
  await page.locator('path.leaflet-interactive').first().click({ force: true });
  await expect(page.locator('.leaflet-popup-content a')).toBeVisible();
  await expect(page.locator('.leaflet-popup-content')).toContainText(/Open provider/i);
  await expect(page.locator('.leaflet-popup-content')).toContainText(/·/);

  // Explore: filters, table, paging, row link.
  const nav = page.getByRole('navigation', { name: 'Sections' });
  await nav.getByRole('link', { name: 'Explore' }).click();
  await expect(page.getByRole('heading', { name: 'Find a provider' })).toBeVisible();
  await expect(page.locator('.results-table tbody tr').first()).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('.sample-chip')).toContainText('Sample data');
  await expect(page.locator('.results-table tbody tr')).toHaveCount(25);

  const allCount = (await page.locator('.results-head .label').textContent()) ?? '';
  await page.getByLabel('Search').fill('pharmacy');
  await expect(page.locator('.results-head .label')).not.toHaveText(allCount);

  await page.getByLabel('Region').selectOption({ index: 1 });
  await page.getByRole('button', { name: /Clear filters/ }).click();
  await expect(page.locator('.results-head .label')).toHaveText(allCount);

  await page.getByRole('button', { name: /Next/ }).click();
  await expect(page.locator('.pager-label')).toContainText('Page 2 of');
  await expect(page.getByRole('button', { name: /Previous/ })).toBeEnabled();

  // Provider page from a row.
  await page.locator('.results-table tbody tr').first().click();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.locator('.panel-head').getByText('CQC rating')).toBeVisible();
  await expect(page.getByRole('link', { name: /Back to results/ })).toBeVisible();
  await expect(page.locator('.meta')).toContainText(/status/i);

  // Coverage: charts and the rating mix.
  await nav.getByRole('link', { name: 'Coverage' }).click();
  await expect(page.getByRole('heading', { name: 'The shape of the atlas' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Providers by type' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Rating mix' })).toBeVisible();
  await expect(page.locator('.rating-mix .mix-segment').first()).toBeVisible();
  await expect(page.locator('.recharts-surface').first()).toBeVisible();
});

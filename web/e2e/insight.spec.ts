import { expect, test } from '@playwright/test';

test('flow, pressure and a printable brief are on the static build', async ({ page }) => {
  await page.goto('/');
  const nav = page.getByRole('navigation', { name: 'Sections' });

  // Flow: the six stages in patient time order, the block sentence and the slider.
  await nav.getByRole('link', { name: 'Flow' }).click();
  await expect(page.getByRole('heading', { name: 'Where the flow is stuck.' })).toBeVisible();
  for (const label of [
    'A&E attendances',
    'Emergency admissions',
    'General and acute bed occupancy',
    'Discharged late',
    '12-hour waits from decision to admit',
    'Operations cancelled at the last minute',
  ]) {
    await expect(page.locator('.flow-label', { hasText: label }).first()).toBeVisible();
  }
  await expect(page.locator('.flow-callout')).toContainText(/block|Nothing looks blocked/);
  await expect(page.locator('.flow-controls input[type="range"]')).toBeVisible();
  await expect(page.getByText('not live data')).toBeVisible();

  // Pressure: the disclaimer, the rules and the ranked list.
  await nav.getByRole('link', { name: 'Pressure' }).click();
  await expect(
    page.getByRole('heading', { name: 'A monthly pressure score, trust by trust.' }),
  ).toBeVisible();
  await expect(page.locator('.pressure-note')).toContainText('not the live daily');
  await expect(page.locator('.pressure-rule-table tbody tr')).toHaveCount(4);
  await expect(page.locator('.pressure-table tbody tr').first()).toBeVisible();
  const before = await page.locator('.pressure-table tbody tr').count();
  await page.getByLabel('Search trusts').fill('zzzz');
  await expect(page.locator('.pressure-table tbody tr')).toHaveCount(1);
  await expect(page.locator('.pressure-table')).toContainText('No trust matches');
  await page.getByLabel('Search trusts').fill('');
  await expect(page.locator('.pressure-table tbody tr')).toHaveCount(before);

  // Brief: reached from a trust page, fits the page and offers print.
  await nav.getByRole('link', { name: 'Trusts' }).click();
  await expect(page.locator('table tbody tr td a').first()).toBeVisible({ timeout: 15_000 });
  await page.locator('table tbody tr td a').first().click();
  await page.getByRole('link', { name: /Print a one-page brief/ }).click();
  await expect(page.getByRole('heading', { name: 'Latest month and the year before' })).toBeVisible();
  await expect(page.locator('.brief-table thead')).toContainText('Same month last year');
  await expect(page.getByRole('heading', { name: 'The three biggest movers' })).toBeVisible();
  await expect(page.locator('.brief-movers li')).toHaveCount(3);
  await expect(page.getByRole('button', { name: 'Print this page' })).toBeVisible();
  await expect(page.locator('.brief-foot')).toContainText('Open Government Licence');
});

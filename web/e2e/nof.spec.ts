import { expect, test } from '@playwright/test';

test('the metric ontology states its coverage and its gaps at 390px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#/metrics');
  await expect(page.getByRole('heading', { name: 'What the scores can and cannot say' })).toBeVisible();
  await expect(page.locator('.nof-count').first()).toHaveText('112');
  await expect(page.locator('.nof-domain')).toHaveCount(7);
  await expect(page.getByText('not hold 75')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Financial Deficit Override' })).toBeVisible();
  await expect(page.getByText('applies the rule from the published deficit flag', { exact: false })).toBeVisible();

  const layout = await page.evaluate(() => ({
    document: document.documentElement.scrollWidth,
    body: document.body.scrollWidth,
    allowed: window.innerWidth + 1,
  }));
  expect(layout.document).toBeLessThanOrEqual(layout.allowed);
  expect(layout.body).toBeLessThanOrEqual(layout.allowed);
});

test('a trust shows scores by domain, then contextual measures apart, at 390px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#/trusts/R1H/domains');
  await expect(page.getByRole('heading', { name: 'Barts Health NHS Trust' })).toBeVisible();
  await expect(page.locator('.nof-trust-summary .nof-count').first()).not.toHaveText('Not scored');
  await expect(page.locator('.nof-domain-block')).not.toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Contextual measures' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Financial Deficit Override' })).toBeVisible();
  await expect(page.getByText('Published segment 3', { exact: false }).first()).toBeVisible();

  const layout = await page.evaluate(() => ({
    document: document.documentElement.scrollWidth,
    body: document.body.scrollWidth,
    allowed: window.innerWidth + 1,
  }));
  expect(layout.document).toBeLessThanOrEqual(layout.allowed);
  expect(layout.body).toBeLessThanOrEqual(layout.allowed);

  await page.getByRole('link', { name: /How these scores are built/ }).click();
  await expect(page).toHaveURL(/\/metrics/);
});

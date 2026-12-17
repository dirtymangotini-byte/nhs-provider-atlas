import { expect, test } from '@playwright/test';

test('systems, freshness and the trust extras are on the static build', async ({ page }) => {
  await page.goto('/#/hub');
  const nav = page.getByRole('navigation', { name: 'Sections' });

  // Systems: ICB rollup, spread and a region table.
  await nav.getByRole('link', { name: 'Systems' }).click();
  await expect(page.getByRole('heading', { name: 'The layer above the trust.' })).toBeVisible();
  await expect(page.locator('.sys-table tbody tr').first()).toBeVisible();
  await expect(page.getByText(/Organisation Data Service/).first()).toBeVisible();
  await expect(page.getByRole('heading', { name: /Spread inside the ICB/ })).toBeVisible();
  const firstIcb = page.locator('.sys-table tbody tr td a').first();
  await firstIcb.click();
  await expect(page.locator('h1.display')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('heading', { name: /Trusts in this area/ })).toBeVisible();
  await expect(page.locator('.sys-trusts tbody tr').first()).toBeVisible();
  await expect(page.getByText(/Rank \d+ of \d+/).first()).toBeVisible();

  // Freshness: every dataset, oldest first, with an overdue chip.
  await nav.getByRole('link', { name: 'Freshness' }).click();
  await expect(page.getByRole('heading', { name: 'How old is each dataset?' })).toBeVisible();
  await expect(page.getByText('Overdue').first()).toBeVisible();
  const rows = page.locator('.fresh-table tbody tr');
  await expect(rows.first()).toBeVisible();
  await expect(rows.first()).toContainText('Overdue');
  await expect(page.getByText('Ambulance quality indicators').first()).toBeVisible();

  // Trust page: ICB link, cost estimate and a not-held card.
  await page.goto('/#/trusts/R0A');
  await expect(page.getByRole('heading', { name: 'Manchester University NHS Foundation Trust' })).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.getByRole('link', { name: /Greater Manchester/ }).first()).toBeVisible();
  const cost = page.getByLabel('Cost of delayed discharge');
  await expect(cost).toBeVisible();
  await expect(cost).toContainText('Estimate');
  await expect(cost).toContainText('£562');
  await expect(cost).toContainText('National Audit Office');
  await expect(page.getByLabel('Patients who left without being seen')).toContainText('Not held');

  // Oversight mapping on the standards page.
  await nav.getByRole('link', { name: 'Standards', exact: true }).click();
  await expect(page.getByRole('heading', { name: /Oversight Framework mapping/ })).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByText('OF0013')).toBeVisible();
  await expect(page.getByText('OF0017')).toBeVisible();
});

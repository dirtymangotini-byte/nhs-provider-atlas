import { expect, test } from '@playwright/test';

test('rank every trust, and keep the sort in the address', async ({ page }) => {
  await page.goto('/#/hub');
  await expect(page.getByRole('heading', { name: 'Rank every trust' })).toBeVisible();
  const table = page.locator('.rank-table');
  await expect(table.locator('tbody tr')).toHaveCount(202);
  await expect(table.locator('tbody tr').first().locator('.rank-number')).toHaveText('1');
  await expect(table.locator('tbody tr').first().locator('.rank-pressure')).toHaveText('16');

  await page.locator('.rank-picker select').selectOption('ae_4h');
  await expect(page).toHaveURL(/\?sort=ae_4h&order=asc/);
  await expect(table.locator('th.rank-ae_4h')).toHaveAttribute('aria-sort', 'ascending');
  const first = Number.parseFloat(
    await table.locator('tbody tr').first().locator('td.rank-ae_4h').innerText(),
  );
  const second = Number.parseFloat(
    await table.locator('tbody tr').nth(1).locator('td.rank-ae_4h').innerText(),
  );
  expect(first).toBeLessThanOrEqual(second);

  await page.goto('/#/hub?sort=rtt_18_weeks&order=desc');
  await expect(page.locator('.rank-table th.rank-rtt_18_weeks')).toHaveAttribute(
    'aria-sort',
    'descending',
  );
  await expect(page.locator('.rank-table tbody tr').first().locator('.rank-rtt_18_weeks')).not.toHaveText(
    '—',
  );
});

test('look up a trust, and list the trusts from the last area', async ({ page }) => {
  await page.goto('/#/systems?icb=QPM');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.goto('/#/hub');

  await expect(page.locator('.home-last-area')).toBeVisible();
  await expect(page.locator('.home-last-area .label')).toContainText('Last area');
  await expect(page.locator('.home-last-area li').first()).toBeVisible();

  await page.getByLabel('Trust name or ODS code').fill('Barts Health');
  const hit = page
    .locator('.home-hits')
    .getByRole('link', { name: 'Barts Health NHS Trust', exact: true });
  await expect(hit).toBeVisible();
  await hit.click();
  await expect(page).toHaveURL(/\/trusts\/R1H/);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
});

test('look up an area, then find trusts near a postcode', async ({ page }) => {
  await page.goto('/#/hub');
  await page.getByLabel('Region or ICB').selectOption('icb:QPM');
  await page.getByRole('button', { name: 'Open area' }).click();
  await expect(page).toHaveURL(/\/systems\?icb=QPM/);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

  await page.goto('/#/hub');
  await page.getByLabel('Or a postcode').fill('M1 1AA');
  await page.getByRole('button', { name: 'Find trusts' }).click();
  await expect(page).toHaveURL(/\/postcode\?postcode=M1(\+|%20)1AA/);
  await expect(page.getByRole('heading', { name: 'What is near a postcode?' })).toBeVisible();
});

test('find a provider by name, then open the directory', async ({ page }) => {
  await page.goto('/#/hub');
  await page.getByLabel('Provider name or postcode').fill('Adlington Dental Practice');
  const hit = page.getByRole('link', { name: 'Adlington Dental Practice', exact: true });
  await expect(hit).toBeVisible({ timeout: 20_000 });
  await hit.click();
  await expect(page).toHaveURL(/\/providers\?provider=22/);

  await page.goto('/#/hub');
  await page.getByRole('button', { name: 'Browse matching providers' }).click();
  await expect(page).toHaveURL(/\/explore/);
  await expect(page.getByRole('heading', { name: 'Find a provider' })).toBeVisible();
});

test('find a provider by type and CQC rating', async ({ page }) => {
  await page.goto('/#/hub');
  await page.getByLabel('Provider region').selectOption('LDN');
  await page.getByLabel('Provider type').selectOption('dentist');
  await page.getByLabel('CQC rating').selectOption('Good');
  await page.getByRole('button', { name: 'Browse matching providers' }).click();

  await expect(page).toHaveURL(/\/explore\?region=LDN&type=dentist&rating=Good/);
  await expect(page.getByRole('heading', { name: 'Find a provider' })).toBeVisible();
  await expect(page.getByLabel('Service type')).toHaveValue('dentist');
  await expect(page.getByLabel('CQC rating')).toHaveValue('Good');
});

test('see who is struggling, the standards, and how England compares', async ({ page }) => {
  await page.goto('/#/hub');
  await page.getByRole('link', { name: /Open the watch list/ }).click();
  await expect(page).toHaveURL(/\/watch/);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

  await page.goto('/#/hub');
  await page.getByLabel('Worst performers by').selectOption('cancer_62d');
  await page.getByRole('button', { name: 'Show worst' }).click();
  await expect(page).toHaveURL(/\/trusts\?sort=cancer_62d&order=asc/);
  await expect(page.getByLabel('Rank by')).toHaveValue('cancer_62d');

  await page.goto('/#/hub');
  await page.getByRole('link', { name: /Open the standards page/ }).click();
  await expect(page).toHaveURL(/\/standards/);
  await expect(page.getByRole('heading', { name: /How far is each trust/ })).toBeVisible();

  await page.goto('/#/hub');
  await page.getByRole('link', { name: /Open the international page/ }).click();
  await expect(page).toHaveURL(/\/international/);
  await expect(page.getByRole('heading', { name: 'How England compares.' })).toBeVisible();
});

test('the homepage works on a 390px phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#/hub');
  await expect(page.locator('.rank-table tbody tr')).toHaveCount(202);

  const grid = await page.locator('.journey-grid').evaluate(
    (element) => getComputedStyle(element).gridTemplateColumns,
  );
  expect(grid.trim().split(/\s+/)).toHaveLength(1);

  const layout = await page.evaluate(() => ({
    document: document.documentElement.scrollWidth,
    body: document.body.scrollWidth,
    allowed: window.innerWidth + 1,
  }));
  expect(layout.document).toBeLessThanOrEqual(layout.allowed);
  expect(layout.body).toBeLessThanOrEqual(layout.allowed);

  await expect(page.locator('.rank-table .rank-trust').first()).toBeVisible();
  await expect(page.locator('.rank-table .rank-pressure').first()).toBeVisible();
  await expect(page.locator('.rank-table .rank-ae_4h').first()).toBeHidden();

  const header = await page
    .locator('.rank-table thead th')
    .first()
    .evaluate((element) => getComputedStyle(element).position);
  expect(header).toBe('sticky');

  const input = await page.getByLabel('Trust name or ODS code').boundingBox();
  expect(input?.height ?? 0).toBeGreaterThanOrEqual(44);
});

test('the ranking header stays sticky on a desktop', async ({ page }) => {
  await page.goto('/#/hub');
  await expect(page.locator('.rank-table tbody tr')).toHaveCount(202);
  const position = await page
    .locator('.rank-table thead th')
    .first()
    .evaluate((element) => getComputedStyle(element).position);
  expect(position).toBe('sticky');
});

import { expect, test } from '@playwright/test';

test('the signal explorer separates SPC rules and rank bands at 390px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#/signals');
  await expect(page.getByRole('heading', { name: 'A bad number is not always a signal.' })).toBeVisible();
  await expect(page.getByText(/SPC detects change. It does not explain it./i)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Signals by measure and rule set' })).toBeVisible();
  await expect(page.locator('.signal-totals[aria-label="Signals by rule set"] .signal-total')).toHaveCount(4);
  await expect(page.locator('.signal-correction .signal-total')).toHaveCount(4);
  await expect(page.getByRole('heading', { name: /trust comparison/ })).toBeVisible();
  await expect(page.locator('.signal-rank-table tbody tr').first()).toBeVisible();
  await expect(page.getByText(/Not a fixed league-table position/i)).toBeVisible();

  await page.getByRole('button', { name: 'Winsorised phi' }).click();
  await expect(page.getByRole('button', { name: 'Winsorised phi' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  const layout = await page.evaluate(() => ({
    document: document.documentElement.scrollWidth,
    body: document.body.scrollWidth,
    allowed: window.innerWidth + 1,
  }));
  expect(layout.document).toBeLessThanOrEqual(layout.allowed);
  expect(layout.body).toBeLessThanOrEqual(layout.allowed);
});

test('one trust signal states the rule set, the signal count and the caveat at 390px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#/signals/R1H/ae_4h/mdc');
  await expect(page.getByRole('heading', { name: 'Barts Health NHS Trust' })).toBeVisible();
  await expect(page.getByText(/What this signal does and does not mean/i)).toBeVisible();
  await expect(page.getByText(/not evidence that the trust caused harm/i)).toBeVisible();
  await expect(page.getByText(/A&E attendance and 4-hour coding vary/i)).toBeVisible();
  await expect(page.locator('.signal-counts button')).toHaveCount(3);
  await expect(page.locator('.recharts-surface').first()).toBeVisible();

  const ruleToggle = page.locator('.signal-toggle');
  await ruleToggle.getByRole('button', { name: 'IHI', exact: true }).click();
  await expect(page).toHaveURL(/\/signals\/R1H\/ae_4h\/ihi/);
  await expect(ruleToggle.getByRole('button', { name: 'IHI', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  const layout = await page.evaluate(() => ({
    document: document.documentElement.scrollWidth,
    body: document.body.scrollWidth,
    allowed: window.innerWidth + 1,
  }));
  expect(layout.document).toBeLessThanOrEqual(layout.allowed);
  expect(layout.body).toBeLessThanOrEqual(layout.allowed);
});

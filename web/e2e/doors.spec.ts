import { expect, test } from '@playwright/test';

test('the two doors and the Data pages work at 390px', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 390, height: 844 });

  await page.goto('/#/');
  await expect(page.getByRole('heading', { name: 'Two doors into NHS provider data.' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Enter the Data door/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Enter the Insights door/ })).toBeVisible();

  await page.getByRole('link', { name: /Enter the Data door/ }).click();
  await expect(page).toHaveURL(/\/data$/);
  await expect(page.getByRole('heading', { name: 'Provider metrics and rankings.' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Find my provider/ }).first()).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Acute provider performance comparison' })).toBeVisible();

  const doorSwitch = page.getByRole('navigation', { name: 'Switch front door' });
  await doorSwitch.getByRole('link', { name: 'Insights', exact: true }).click();
  await expect(page).toHaveURL(/\/insights$/);
  await expect(page.getByRole('heading', { name: 'Read the same data from new angles.' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Open time series & SPC/ })).toHaveAttribute(
    'href',
    /\/insights\/time-series$/,
  );
  await expect(page.getByRole('link', { name: /Open comparisons/ })).toHaveAttribute(
    'href',
    /\/insights\/comparisons$/,
  );
  await expect(page.getByRole('link', { name: /Open similar trusts/ })).toHaveAttribute(
    'href',
    /\/insights\/similar$/,
  );
  await expect(page.getByRole('link', { name: /Open system flow/ })).toHaveAttribute(
    'href',
    /\/insights\/flow$/,
  );

  await page.goto('/#/insights/time-series?trust=R0A&measure=ae_conversion');
  await expect(page.getByRole('heading', { name: 'Time series and SPC.' })).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByText('Rule used')).toBeVisible();
  await expect(page.getByText('Which measures can be charted for this trust')).toBeVisible();

  await page.goto('/#/insights/comparisons?trust=R0A&measure=ae_4h');
  await expect(page.getByRole('heading', { name: 'Comparisons.' })).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByRole('table').filter({ hasText: 'Peer group median' })).toBeVisible();
  await expect(page.getByText('How the peer group is defined')).toBeVisible();

  await page.goto('/#/insights/similar?trust=R0A');
  await expect(page.getByRole('heading', { name: 'Similar trusts.' })).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByText('How the groups were made')).toBeVisible();
  await expect(page.getByRole('table').filter({ hasText: 'Acute trusts with value' })).toBeVisible();

  await page.goto('/#/insights/flow');
  await expect(page.getByRole('heading', { name: 'Flow through hospital and the wider system.' })).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByRole('heading', { name: 'What this page cannot show' })).toBeVisible();

  await doorSwitch.getByRole('link', { name: 'Data', exact: true }).click();
  await expect(page).toHaveURL(/\/data$/);

  await page.goto('/#/data/find?trust=R0A');
  await expect(page.getByRole('heading', { level: 2, name: 'Manchester University NHS Foundation Trust' })).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByText('69.3%').first()).toBeVisible();
  await expect(page.getByText('Rank 1 of', { exact: false }).first()).toBeVisible();

  await page.goto('/#/data/find?trust=G6V2S');
  await expect(page.getByRole('heading', { name: 'No published measure is held for this trust.' })).toBeVisible({
    timeout: 30_000,
  });

  await page.goto('/#/data/compare?type=acute&codes=R0A,R1H');
  await expect(page.getByRole('heading', { name: 'Acute provider performance comparison' })).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByRole('table', { name: /Key metrics for 2 selected providers/ })).toBeVisible();
  await expect(page.getByText('69.3%').first()).toBeVisible();
  await expect(page.getByText('Rank 1 of', { exact: false }).first()).toBeVisible();

  await page.goto('/#/data/league');
  await expect(page.getByRole('heading', { name: 'League table and oversight.' })).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByRole('table', { name: /Trusts by published NOF segment and provider type/ })).toBeVisible();
  await page.getByLabel('Provider type').selectOption('acute');
  await expect(page.getByText('Showing 118 of 202 trusts.')).toBeVisible();

  await page.goto('/#/data/sources');
  await expect(page.getByRole('heading', { name: 'Sources and dataset counts.' })).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByRole('table', { name: /Source counts from the last nhs-public-data run/ })).toBeVisible();

  const overflow = await page.evaluate(() => ({
    document: document.documentElement.scrollWidth,
    body: document.body.scrollWidth,
    allowed: window.innerWidth + 1,
  }));
  expect(overflow.document).toBeLessThanOrEqual(overflow.allowed);
  expect(overflow.body).toBeLessThanOrEqual(overflow.allowed);
});

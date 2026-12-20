import { expect, test } from '@playwright/test';

test('the two doors and the Insights pages work at 390px', async ({ page }) => {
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
  await expect(page.getByRole('heading', { name: 'Compare providers' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'One metric across every provider' })).toBeVisible();
  await expect(page.getByRole('link', { name: /One metric across every provider/ })).toHaveAttribute(
    'href',
    /\/data\/metric$/,
  );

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
});

test('Find, Compare and One metric work at 390px with source, date and missing notes', async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 390, height: 844 });

  await page.goto('/#/data/find?trust=R0A');
  await expect(page.getByRole('heading', { level: 2, name: 'Manchester University NHS Foundation Trust' })).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByRole('heading', { name: 'What is held for this provider' })).toBeVisible();
  await expect(
    page.getByRole('table', {
      name: /Metrics for Manchester University NHS Foundation Trust in Urgent and emergency care/,
    }),
  ).toBeVisible();
  await expect(page.getByText('69.3%').first()).toBeVisible();
  await expect(page.getByText(/Not held:/).first()).toBeVisible();

  await page.goto('/#/data/find?provider=icb-QPM');
  await expect(page.getByRole('heading', { level: 2, name: 'NHS Northamptonshire Integrated Care Board' })).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByText('73.8%').first()).toBeVisible();

  await page.goto('/#/data/find');
  await page.getByLabel(/Search by provider name, code, postcode or region/).fill('QPM');
  await page.getByRole('button', { name: /NHS Northamptonshire Integrated Care Board/ }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'NHS Northamptonshire Integrated Care Board' })).toBeVisible();

  await page.goto('/#/data/find?provider=p-24706');
  await expect(page.getByRole('heading', { name: 'No metric is held for this provider in this build.' })).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByText(/Missing values are not shown as zero/)).toBeVisible();

  await page.goto('/#/data/compare?type=acute&codes=R0A,R1H');
  await expect(page.getByRole('heading', { name: 'Compare any providers.' })).toBeVisible({
    timeout: 30_000,
  });
  const comparison = page.getByRole('region', {
    name: /Stacked comparison for 2 selected providers/,
  });
  await expect(comparison).toBeVisible();
  await expect(comparison.getByText('69.3%').first()).toBeVisible();
  await expect(page.getByRole('checkbox', { name: /A&E patients seen within 4 hours/ })).toBeChecked();
  await page.getByLabel('Filter metrics by name or source').fill('beds');
  const bedsBox = page.getByRole('checkbox', { name: /^Beds occupied as a share of beds available/ });
  if (!(await bedsBox.isChecked())) await bedsBox.check();
  await expect(comparison).toContainText(/Beds occupied/);
  await page.getByLabel('Filter metrics by name or source').fill('');

  await page.goto('/#/data/compare?codes=trust-R0A,icb-QPM');
  await expect(page.getByRole('heading', { name: 'Compare any providers.' })).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByText(/Mixed provider types\./)).toBeVisible();
  const mixedComparison = page.getByRole('region', { name: /Stacked comparison for 2 selected providers/ });
  await expect(mixedComparison).toBeVisible();
  await expect(mixedComparison.getByText('73.8%').first()).toBeVisible();

  const compareOverflow = await page.evaluate(() => ({
    document: document.documentElement.scrollWidth,
    allowed: window.innerWidth + 1,
  }));
  expect(compareOverflow.document).toBeLessThanOrEqual(compareOverflow.allowed);

  await page.goto('/#/data/metric');
  await expect(page.getByRole('heading', { name: 'One metric across every provider.' })).toBeVisible({
    timeout: 30_000,
  });
  await page.getByLabel('Search metrics').fill('A&E patients seen within 4 hours');
  await expect(page.getByText(/1 of \d+ curated measures shown across 1 question group/)).toBeVisible();
  await page.getByLabel('Metric', { exact: true }).selectOption('ae_4h');
  const metricTable = page.getByRole('table', { name: 'Providers with data for A&E patients seen within 4 hours' });
  await expect(metricTable).toBeVisible({ timeout: 30_000 });
  const topRow = metricTable.locator('tbody tr').first();
  await expect(topRow).toContainText('%');
  const topHref = await topRow.locator('th a').getAttribute('href');
  expect(topHref).toMatch(/\/data\/find\?provider=/);
  await expect(page.getByRole('table', { name: 'Providers without data for A&E patients seen within 4 hours' })).toBeVisible();
  await expect(page.getByLabel('Sort providers')).toBeVisible();
  await page.getByLabel('Sort providers').selectOption('value-asc');
  const firstRow = metricTable.locator('tbody tr').first();
  await expect(firstRow.locator('td').first()).toHaveText('1');
  const providerLink = firstRow.locator('th a');
  const firstName = (await providerLink.innerText()).trim();
  await providerLink.click();
  await expect(page.getByRole('heading', { level: 2, name: firstName })).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByRole('heading', { name: 'What is held for this provider' })).toBeVisible();

  await page.goto('/#/data/league');
  await expect(page.getByRole('heading', { name: 'League table and oversight.' })).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByRole('link', { name: /See one metric across every provider/ })).toHaveAttribute('href', /\/data\/metric$/);
  await expect(page.getByRole('table', { name: /Trusts by published NOF segment and provider type/ })).toBeVisible();
  await page.getByLabel('Provider type', { exact: true }).selectOption('acute');
  await expect(page.getByText('Showing 118 of 202 trusts.')).toBeVisible();

  await page.goto('/#/data/sources');
  await expect(page.getByRole('heading', { name: 'Sources and dataset counts.' })).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByRole('table', { name: /Source counts from the last nhs-public-data run/ })).toBeVisible();

  await page.goto('/#/metrics');
  await expect(page.getByRole('link', { name: /See one metric across every provider/ })).toHaveAttribute('href', /\/data\/metric$/);
  await page.goto('/#/dictionary');
  await expect(page.getByRole('link', { name: /See one metric across every provider/ })).toHaveAttribute('href', /\/data\/metric$/);

  await page.goto('/#/data/metric?metric=ae_4h');
  await expect(page.getByRole('table', { name: 'Providers with data for A&E patients seen within 4 hours' })).toBeVisible({
    timeout: 30_000,
  });
  const overflow = await page.evaluate(() => ({
    document: document.documentElement.scrollWidth,
    body: document.body.scrollWidth,
    allowed: window.innerWidth + 1,
  }));
  expect(overflow.document).toBeLessThanOrEqual(overflow.allowed);
  expect(overflow.body).toBeLessThanOrEqual(overflow.allowed);
});

test('One metric ranking, map and breakdowns work for a provider-table metric at 390px', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 390, height: 844 });

  await page.goto('/#/data/metric?metric=shmi__shmi-rate');
  await expect(page.getByRole('heading', { level: 2, name: 'SHMI: RATE' })).toBeVisible({
    timeout: 60_000,
  });
  await expect(
    page.getByRole('table', { name: 'Providers with data for SHMI: RATE' }),
  ).toBeVisible();
  await expect(page.getByRole('note')).toContainText('Ordered by value only');
  await expect(page.getByRole('group', { name: 'Map legend for SHMI: RATE' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'By integrated care board (ICB)' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'By region' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Providers without data' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Export JSON' })).toBeVisible();
  const metricOverflow = await page.evaluate(() => ({
    document: document.documentElement.scrollWidth,
    body: document.body.scrollWidth,
    allowed: window.innerWidth + 1,
  }));
  expect(metricOverflow.document).toBeLessThanOrEqual(metricOverflow.allowed);
  expect(metricOverflow.body).toBeLessThanOrEqual(metricOverflow.allowed);
});

test('Bulk data summary and Insights bulk work at 390px with extract labels', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 390, height: 844 });

  await page.goto('/#/data/bulk');
  await expect(page.getByRole('heading', { level: 1, name: 'New bulk data from nhs-public-data.' })).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByText('5,307,022,696').first()).toBeVisible();
  await expect(page.getByRole('heading', { name: 'What is a full extract and what is summarised?' })).toBeVisible();
  await expect(page.getByRole('table', { name: /New datasets and rows by theme/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Mixed-sex accommodation, October 2026' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Summarised only or left out' })).toBeVisible();
  const summaryOverflow = await page.evaluate(() => ({
    document: document.documentElement.scrollWidth,
    body: document.body.scrollWidth,
    allowed: window.innerWidth + 1,
  }));
  expect(summaryOverflow.document).toBeLessThanOrEqual(summaryOverflow.allowed);
  expect(summaryOverflow.body).toBeLessThanOrEqual(summaryOverflow.allowed);

  await page.goto('/#/insights/bulk?trust=R0A&metric=bulk_ambulance_handovers_total');
  await expect(
    page.getByRole('heading', { level: 1, name: 'New bulk data: time series, comparisons and flows.' }),
  ).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('heading', { name: 'A trust across published periods' })).toBeVisible();
  await expect(page.getByRole('region', { name: /Time series for Manchester University NHS Foundation Trust/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Ambulance handover wait thresholds' })).toBeVisible();
  await expect(page.getByText(/not a patient-level pathway/)).toBeVisible();
  const insightsOverflow = await page.evaluate(() => ({
    document: document.documentElement.scrollWidth,
    body: document.body.scrollWidth,
    allowed: window.innerWidth + 1,
  }));
  expect(insightsOverflow.document).toBeLessThanOrEqual(insightsOverflow.allowed);
  expect(insightsOverflow.body).toBeLessThanOrEqual(insightsOverflow.allowed);

  await page.goto('/#/data/metric?metric=bulk_msa_breaches');
  await expect(page.getByRole('heading', { level: 2, name: 'Mixed-sex accommodation breaches' })).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByText('Full extract').first()).toBeVisible();
  await expect(page.getByText(/filtered to atlas trusts/).first()).toBeVisible();
  await expect(
    page.getByRole('table', { name: 'Providers with data for Mixed-sex accommodation breaches' }),
  ).toBeVisible();
});


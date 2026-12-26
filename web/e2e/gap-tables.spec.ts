import { readFileSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';

/** Click one CSV button, then check the file name, the stamped header and the first data column. */
async function expectCsvDownload(page: Page, button: Locator, filename: string, headerStart: string) {
  const [download] = await Promise.all([page.waitForEvent('download'), button.click()]);
  expect(download.suggestedFilename()).toBe(`${filename}.csv`);
  const path = await download.path();
  expect(path).toBeTruthy();
  const text = readFileSync(path as string, 'utf8');
  expect(text).toContain('# Source:');
  expect(text).toContain('# Atlas: v');
  expect(text).toContain(`\r\n${headerStart}`);
  const lines = text.trim().split(/\r?\n/);
  // At least the header plus two data rows.
  expect(lines.length).toBeGreaterThanOrEqual(3);
}

/** Find the hand-written CSV buttons for a table, ignoring the automatic table export button. */
function manualCsv(scope: Locator): Locator {
  return scope.locator('button.csv-button:not(.csv-auto-button)');
}

test.describe('gap extracts: RTT and GP tables', () => {
  test('RTT page shows peer columns and rollups, and its CSV buttons download', async ({ page }) => {
    await page.goto('/#/waiting-times');
    await expect(
      page.getByRole('heading', { name: 'How long people wait: a series, not a snapshot.' }),
    ).toBeVisible({ timeout: 15_000 });

    // Trust table: peer median and peer count columns with real values.
    const trustSection = page.locator('section[aria-label="Trust median waits"]');
    await expect(trustSection.getByRole('columnheader', { name: 'Peer median (weeks, same type)' })).toBeVisible();
    await expect(trustSection.getByRole('columnheader', { name: 'Peer trusts' })).toBeVisible();
    const firstTrustRow = trustSection.locator('tbody tr').first();
    await expect(firstTrustRow).toBeVisible();
    await expect(firstTrustRow.locator('td').nth(4)).toHaveText(/\d/);
    await expect(firstTrustRow.locator('td').nth(5)).toHaveText(/\d/);

    // Rollup table: both ICB and region rows render.
    const rollupSection = page.locator('section[aria-label="RTT ICB and region rollups"]');
    await expect(rollupSection.getByRole('columnheader', { name: 'Median of trust medians (weeks)' })).toBeVisible();
    await expect(rollupSection.locator('tbody tr').filter({ hasText: 'ICB' }).first()).toBeVisible();
    await expect(rollupSection.locator('tbody tr').filter({ hasText: 'Region' }).first()).toBeVisible();

    // The national and per-trust tables render their latest rows.
    await expect(
      page.locator('section[aria-label="National median wait over time"] tbody tr').first(),
    ).toBeVisible();

    await expectCsvDownload(
      page,
      manualCsv(page.locator('section[aria-label="National median wait over time"]')).last(),
      'rtt-national-recent-months',
      'Month,Median wait (weeks)',
    );
    await expectCsvDownload(
      page,
      manualCsv(trustSection),
      'rtt-trust-median-waits',
      'Trust code,Trust,Provider type',
    );
    await expectCsvDownload(
      page,
      manualCsv(rollupSection),
      'rtt-icb-region-rollups',
      'Area type,Area code,Area',
    );
  });

  test('GP list page shows resident context and rollups, and its CSV buttons download', async ({ page }) => {
    await page.goto('/#/gp-list-sizes');
    await expect(
      page.getByRole('heading', {
        name: 'Registered patients at each GP practice, and the core catchment it falls in.',
      }),
    ).toBeVisible({ timeout: 15_000 });

    const catchmentSection = page.locator('section[aria-label="GP list size by catchment"]');
    await expect(
      catchmentSection.getByRole('columnheader', { name: 'Resident population (core catchment)' }),
    ).toBeVisible();
    await expect(
      catchmentSection.getByRole('columnheader', { name: 'Registered list per 1,000 residents (context)' }),
    ).toBeVisible();
    const firstCatchmentRow = catchmentSection.locator('tbody tr').first();
    await expect(firstCatchmentRow).toBeVisible();
    await expect(firstCatchmentRow.locator('td').nth(2)).toHaveText(/\d/);
    await expect(firstCatchmentRow.locator('td').nth(3)).toHaveText(/\d/);

    const rollupSection = page.locator('section[aria-label="GP list ICB and region rollups"]');
    await expect(rollupSection.getByRole('columnheader', { name: 'List per 1,000 residents (context)' })).toBeVisible();
    await expect(rollupSection.locator('tbody tr').filter({ hasText: 'ICB' }).first()).toBeVisible();
    await expect(rollupSection.locator('tbody tr').filter({ hasText: 'Region' }).first()).toBeVisible();

    const practicesSection = page.locator('section[aria-label="GP practice list sizes"]');
    await expect(practicesSection.locator('tbody tr').first()).toBeVisible();

    await expectCsvDownload(
      page,
      manualCsv(catchmentSection),
      'gp-list-size-by-core-catchment',
      'Trust code,Trust,GP practices in core catchment',
    );
    await expectCsvDownload(
      page,
      manualCsv(rollupSection),
      'gp-list-icb-region-rollups',
      'Area type,Area code,Area',
    );
    await expectCsvDownload(
      page,
      manualCsv(practicesSection),
      'gp-practice-list-sizes-matching',
      'Practice code,Practice name',
    );
  });
});

test.describe('gap extracts: MSOA map and DSPT tables', () => {
  test('MSOA page draws the centroid map and its tables download', async ({ page }) => {
    await page.goto('/#/deprivation');
    await expect(
      page.getByRole('heading', { name: 'Deprivation at MSOA level, joined to provider postcodes.' }),
    ).toBeVisible({ timeout: 15_000 });

    // The map: one point per MSOA centroid, with its title and legend.
    const mapSection = page.locator('section[aria-label="MSOA deprivation map"]');
    const map = mapSection.locator('svg.gap-map');
    await expect(map).toBeVisible();
    await expect(map).toHaveAttribute('role', 'img');
    await expect(map.locator('title')).toHaveText('Map of derived MSOA deprivation deciles in England');
    await expect(mapSection.locator('.gap-map-legend')).toBeVisible();
    expect(await mapSection.locator('svg.gap-map circle').count()).toBe(6856);

    const methodSection = page.locator('section[aria-label="MSOA deprivation method"]');
    await expect(methodSection.locator('tbody tr')).toHaveCount(10);
    const allSection = page.locator('section[aria-label="All MSOAs"]');
    await expect(allSection.locator('tbody tr').first()).toBeVisible();
    expect(await allSection.locator('tbody tr').count()).toBe(100);

    await expectCsvDownload(
      page,
      manualCsv(methodSection),
      'msoa-imd-2025-top-ten-derived',
      'MSOA 2021 code,MSOA name,IMD score (derived)',
    );
    await expectCsvDownload(
      page,
      manualCsv(allSection),
      'msoa-imd-2025-derived',
      'MSOA 2021 code,MSOA name,IMD score (derived)',
    );
  });

  test('DSPT page shows its rollup table and its CSV buttons download', async ({ page }) => {
    await page.goto('/#/dspt');
    await expect(
      page.getByRole('heading', {
        name: 'Data Security and Protection Toolkit status, where published.',
      }),
    ).toBeVisible({ timeout: 15_000 });

    const rollupSection = page.locator('section[aria-label="DSPT ICB and region rollups"]');
    await expect(rollupSection.getByRole('columnheader', { name: '2025-26 share' })).toBeVisible();
    await expect(rollupSection.locator('tbody tr').filter({ hasText: 'ICB' }).first()).toBeVisible();
    await expect(rollupSection.locator('tbody tr').filter({ hasText: 'Region' }).first()).toBeVisible();

    await expectCsvDownload(
      page,
      page.locator('button.csv-button:not(.csv-auto-button)').first(),
      'dspt-status-nhs-trusts-and-icbs',
      'Code,Organisation,Sector',
    );
    await expectCsvDownload(
      page,
      manualCsv(rollupSection),
      'dspt-icb-region-rollups',
      'Area type,Area code,Area',
    );
  });
});

test.describe('gap extracts: workforce, capacity and trust panels', () => {
  test('CHPPD table shows peer medians and rollups, and its CSV buttons download', async ({ page }) => {
    await page.goto('/#/workforce');
    await expect(page.getByRole('heading', { name: 'People, work, and the gap between them.' })).toBeVisible({
      timeout: 15_000,
    });

    const section = page.locator('section[aria-label="Care hours per patient day"]');
    await expect(section).toBeVisible();
    // The trust table sits inside a closed details element, so open it first.
    await section.locator('details.workforce-chppd-details summary').click();
    await expect(section.getByRole('columnheader', { name: 'Peer median (same type)' })).toBeVisible();
    const firstRow = section.locator('details.workforce-chppd-details tbody tr').first();
    await expect(firstRow).toBeVisible();
    await expect(firstRow.locator('td').nth(2)).toHaveText(/\d/);

    await expect(section.getByRole('heading', { name: 'CHPPD ICB and region rollups' })).toBeVisible();
    await expect(
      section.locator('tbody tr').filter({ hasText: 'Region' }).first(),
    ).toBeVisible();

    await expectCsvDownload(
      page,
      manualCsv(section.locator('details.workforce-chppd-details')),
      'chppd-trust-level',
      'Trust code,Trust,Provider type,CHPPD overall,Peer median (same type)',
    );
    await expectCsvDownload(
      page,
      manualCsv(section).last(),
      'chppd-icb-region-rollups',
      'Area type,Area code,Area',
    );
  });

  test('capacity page shows care home staffing and its CSV downloads', async ({ page }) => {
    await page.goto('/#/capacity');
    const section = page.locator('section[aria-label="Care home staffing"]');
    await expect(section).toBeVisible({ timeout: 15_000 });
    await expect(section.getByRole('heading', { name: 'Care home staffing, regional and England' })).toBeVisible();
    await expect(section.locator('table.capacity-staffing-table tbody tr').first()).toBeVisible();

    await expectCsvDownload(
      page,
      manualCsv(section),
      'care-home-staffing-regions-england',
      'Area,Level,Service',
    );
  });

  test('trust page shows peer and resident context, and the RTT series CSV downloads', async ({ page }) => {
    await page.goto('/#/trusts/R0A');
    await expect(
      page.getByRole('heading', { name: 'Manchester University NHS Foundation Trust' }),
    ).toBeVisible({ timeout: 15_000 });

    const panels = page.locator('#trust-published-data');
    await expect(panels).toBeVisible({ timeout: 15_000 });
    const rttCard = panels.locator('section[aria-label="RTT median wait"]');
    await expect(rttCard).toContainText('peer median:');
    await expect(rttCard).toContainText('trusts of the same atlas type');

    const gpCard = panels.locator('section[aria-label="GP registered lists in core catchment"]');
    await expect(gpCard).toContainText('OHID core-catchment resident population');
    await expect(gpCard).toContainText('registered patients per 1,000 residents');

    await expectCsvDownload(
      page,
      manualCsv(rttCard),
      'rtt-trust-series-r0a',
      'Month,Median wait (weeks),92nd percentile (weeks)',
    );
  });
});

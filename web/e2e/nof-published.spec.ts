import { expect, test, type Page } from '@playwright/test';

async function expectNoOverflow(page: Page) {
  const layout = await page.evaluate(() => ({
    document: document.documentElement.scrollWidth,
    body: document.body.scrollWidth,
    allowed: window.innerWidth + 1,
  }));
  expect(layout.document).toBeLessThanOrEqual(layout.allowed);
  expect(layout.body).toBeLessThanOrEqual(layout.allowed);
}

test.describe('published NOF pages at 390px', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
  });

  test('overview: map is first on the phone, then segment filter and movers lead into the rankings', async ({ page }) => {
    await page.goto('/#/nof');
    await expect(page.getByRole('heading', { name: 'The Oversight Framework, trust by trust.' })).toBeVisible();
    const map = page.locator('.nofp-map-wrap .map');
    await expect(map).toHaveAttribute('data-marker-count', '199');
    await expect(map).toHaveAttribute('data-renderer', 'svg');
    await expect(map).toHaveAttribute('data-clustering', 'off');
    await expect(page.locator('.atlas-cluster')).toHaveCount(0);
    await expect(page.locator('.atlas-point')).toHaveCount(199);

    const mapBox = await map.boundingBox();
    expect(mapBox).not.toBeNull();
    const box = mapBox!;
    expect(box.y).toBeLessThanOrEqual(844 - 120);
    expect(box.height).toBeGreaterThanOrEqual(844 * 0.6);
    expect(box.height).toBeLessThanOrEqual(844 * 0.72);
    expect(box.x).toBeLessThanOrEqual(1);
    expect(box.x + box.width).toBeGreaterThanOrEqual(389);
    const statsBox = await page.locator('.nofp-stats').boundingBox();
    const quickBox = await page.locator('.nofp-quick').boundingBox();
    expect(statsBox).not.toBeNull();
    expect(quickBox).not.toBeNull();
    expect(box.y).toBeLessThan(statsBox!.y);
    expect(box.y).toBeLessThan(quickBox!.y);

    await expect(page.getByText('Showing 199 of 202 atlas trusts. 3 trusts (TAD, TAH, TAJ) have no coordinates in the atlas directory, so they are not on the map.')).toBeVisible();

    const segmentGroup = page.getByRole('group', { name: 'Filter map by segment' });
    await expect(segmentGroup.getByRole('button', { name: /Segment 1, 26 trusts on the map/ })).toContainText('26');
    await expect(segmentGroup.getByRole('button', { name: /Segment 2, 47 trusts on the map/ })).toContainText('47');
    await expect(segmentGroup.getByRole('button', { name: /Segment 3, 104 trusts on the map/ })).toContainText('104');
    await expect(segmentGroup.getByRole('button', { name: /Segment 4, 22 trusts on the map/ })).toContainText('22');
    await segmentGroup.getByRole('button', { name: /Segment 4/ }).click();
    await expect(page.locator('.map')).toHaveAttribute('data-marker-count', '22');
    await expect(page.getByText(/Showing 22 of 202 atlas trusts · Overall segment 4/)).toBeVisible();
    await expectNoOverflow(page);

    await page.getByRole('link', { name: 'See all 22 trusts in segment 4 →' }).click();
    await expect(page).toHaveURL(/\/nof\/rankings\?tab=overall&segment=4$/);
    await expect(page.getByRole('heading', { name: 'Rank every trust by segment, domain or metric.' })).toBeVisible();
    await expect(page.locator('.nofp-table--rank tbody tr')).toHaveCount(22);
    await expect(page.getByText(/Showing 22 of 201 trusts in this view/)).toBeVisible();
    const wrap = await page.locator('.nofp-table-wrap').first().evaluate((element) => ({
      scroll: element.scrollWidth,
      client: element.clientWidth,
    }));
    expect(wrap.scroll).toBeLessThanOrEqual(wrap.client + 1);
    await expectNoOverflow(page);
  });

  test('overview: map is visible in the first screen on desktop too', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/#/nof');
    await expect(page.getByRole('heading', { name: 'The Oversight Framework, trust by trust.' })).toBeVisible();
    const map = page.locator('.nofp-map-wrap .map');
    await expect(map).toBeVisible();
    await expect(map).toHaveAttribute('data-marker-count', '199');
    await expect(page.locator('.atlas-point')).toHaveCount(199);
    const box = await map.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.y).toBeLessThanOrEqual(900 - 120);
    expect(box!.width).toBeGreaterThan(700);
    await expectNoOverflow(page);
  });

  test('overview map: provider type filter updates dots and legend, and tapping a dot opens the trust page', async ({ page }) => {
    await page.goto('/#/nof');
    await expect(page.locator('.map')).toHaveAttribute('data-marker-count', '199');
    const typeGroup = page.getByRole('group', { name: 'Filter map by provider type' });
    const segmentGroup = page.getByRole('group', { name: 'Filter map by segment' });

    await typeGroup.getByRole('button', { name: 'Acute trusts' }).click();
    await expect(page.locator('.map')).toHaveAttribute('data-marker-count', '134');
    await expect(page.getByText(/Showing 134 of 202 atlas trusts · Acute trusts\./)).toBeVisible();
    await expect(segmentGroup.getByRole('button', { name: /Segment 1, 15 trusts on the map/ })).toBeVisible();
    await expect(segmentGroup.getByRole('button', { name: /Segment 4, 20 trusts on the map/ })).toBeVisible();

    await typeGroup.getByRole('button', { name: 'Ambulance trusts' }).click();
    await expect(page.locator('.map')).toHaveAttribute('data-marker-count', '10');
    await expect(page.locator('.atlas-point')).toHaveCount(10);
    await page.locator('.atlas-point').first().click({ force: true });
    await expect(page).toHaveURL(/\/nof\/providers\/[A-Z0-9]{3}$/);
    await expect(page.locator('h1')).toBeVisible();
    await expectNoOverflow(page);
  });

  test('Map tab opens the overview map straight from another NOF page', async ({ page }) => {
    await page.goto('/#/nof/rankings?tab=overall');
    await expect(page.getByRole('heading', { name: 'Rank every trust by segment, domain or metric.' })).toBeVisible();
    const nav = page.getByRole('navigation', { name: 'NHS Oversight Framework pages' });
    await nav.getByRole('link', { name: 'Map', exact: true }).click();
    await expect(page).toHaveURL(/\/nof\/map$/);
    await expect(nav.getByRole('link', { name: 'Map', exact: true })).toHaveClass(/is-active/);
    const map = page.locator('.nofp-map-wrap .map');
    await expect(map).toBeVisible();
    const box = await map.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.y).toBeGreaterThanOrEqual(0);
    expect(box!.y).toBeLessThan(400);
    await expectNoOverflow(page);
  });

  test('rankings: add and remove filters, domain breakdowns and a score-only metric', async ({ page }) => {
    await page.goto('/#/nof/rankings?tab=overall&segment=4');
    await expect(page.locator('.nofp-table--rank tbody tr')).toHaveCount(22);

    await page.getByRole('button', { name: 'Remove filter Overall segment: Segment 4' }).click();
    await expect(page.locator('.nofp-table--rank tbody tr')).toHaveCount(201);
    await expect(page.getByText(/Showing 201 of 201 trusts in this view/)).toBeVisible();

    await page.getByLabel('Region', { exact: true }).selectOption('London');
    await expect(page.getByRole('button', { name: 'Remove filter Region: London' })).toBeVisible();
    await expect(page.getByText(/Showing 31 of 201 trusts in this view\. Filters are applied; 31 of 201 trusts match\./)).toBeVisible();
    await expect(page.locator('.nofp-table--rank tbody tr')).toHaveCount(31);
    await expect(page.getByRole('heading', { name: 'The same view by region and by ICB' })).toBeVisible();
    await page.getByRole('button', { name: 'Remove filter Region: London' }).click();
    await expect(page.locator('.nofp-table--rank tbody tr')).toHaveCount(201);

    await page.getByRole('button', { name: 'Domain rankings' }).click();
    await expect(page.getByText(/Showing 198 of 198 trusts in this view/)).toBeVisible();
    await expect(page.getByRole('heading', { name: 'By region', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'By ICB', exact: true })).toBeVisible();
    await expect(page.locator('.nofp-table--rank tbody tr')).toHaveCount(198);

    await page.getByRole('button', { name: 'Metric rankings' }).click();
    await page.getByLabel('Published metric').selectOption('OF2020');
    await expect(page.getByText(/Showing 133 of 133 trusts in this view/)).toBeVisible();
    await expect(page.getByText(/no value rank published/).first()).toBeVisible();
    await expect(page.locator('.nofp-table--rank tbody tr')).toHaveCount(133);
    const manchesterRow = page.locator('.nofp-table--rank tbody tr', { hasText: 'Manchester University NHS Foundation Trust' });
    await expect(manchesterRow).toContainText('15');
    await expect(manchesterRow).toContainText('3.96');
    await expectNoOverflow(page);
  });

  test('provider: R0A shows overall position, domains, history and every published metric', async ({ page }) => {
    await page.goto('/#/nof/providers/R0A');
    await expect(page.getByRole('heading', { name: 'Manchester University NHS Foundation Trust' })).toBeVisible();
    await expect(page.locator('.nofp-hero-big')).toHaveText('2.28');
    await expect(page.locator('.nofp-domain-card')).toHaveCount(6);
    await expect(page.locator('.nofp-bar-col')).toHaveCount(6);
    await expect(page.locator('.nofp-metric-card')).toHaveCount(37);
    await expect(page.getByText(/2025\/26 technical specification rule · not the 2026\/27 rule · spec OF0003/).first()).toBeVisible();
    await expect(page.getByText(/No 2026\/27 technical metric specification was found as of 20 December 2026\./).first()).toBeVisible();
    await expect(page.getByText(/Atlas derivation check:/).first()).toBeVisible();
    await expectNoOverflow(page);

    await page.locator('#nofp-metric-search').fill('OF0003');
    await expect(page.locator('.nofp-metric-card')).toHaveCount(1);
    await expect(page.getByText(/Below the 1% target scores 1.00|Percentage of cases where a patient is waiting more than 52 weeks/).first()).toBeVisible();

    await page.goto('/#/nof/providers/TAD');
    await expect(page.getByRole('heading', { name: 'Bradford District Care NHS Foundation Trust' })).toBeVisible();
    const icbPanel = page.getByRole('region', { name: 'ICB and location source' });
    await expect(icbPanel).toContainText('NHS West Yorkshire Integrated Care Board (QWO)');
    await expect(icbPanel).toContainText('NHS England ODS care trusts report (ect)');
    await expect(icbPanel).toContainText('The source has no coordinates, so this trust is not on the map.');
    await expect(icbPanel).toContainText('BD18 3LD');
    await expectNoOverflow(page);

    await page.goto('/#/nof/providers/RVJ');
    await expect(page.getByRole('heading', { name: 'North Bristol NHS Trust' })).toBeVisible();
    await expect(page.getByText(/merged into Bristol NHS Foundation Trust \(RA7\)/).first()).toBeVisible();
    await expect(page.getByText(/Published metrics · Q1 2026\/27/).first()).toBeVisible();
    await expectNoOverflow(page);
  });

  test('compare: two trusts on overall position, six domains and all published metrics', async ({ page }) => {
    await page.goto('/#/nof/compare?a=R0A&b=R1H');
    await expect(page.getByRole('heading', { name: 'Compare published NOF positions.' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Barts Health NHS Trust' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Manchester University NHS Foundation Trust' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Domain comparison' }).locator('tbody tr')).toHaveCount(6);
    await expect(page.getByRole('region', { name: 'Metric comparison across selected trusts' })).toHaveCount(0);
    await expectNoOverflow(page);

    await page.getByRole('button', { name: /Show all \d+ published metrics/ }).click();
    const metricTable = page.getByRole('region', { name: 'Metric comparison across selected trusts' });
    await expect(metricTable).toBeVisible();
    expect(await metricTable.locator('tbody tr').count()).toBeGreaterThan(35);
    await expect(metricTable.getByText('0.84%')).toBeVisible();
    await expectNoOverflow(page);
  });

  test('directory: search a trust and open its page', async ({ page }) => {
    await page.goto('/#/nof/providers');
    await expect(page.getByText('Showing 202 of 202 trusts.')).toBeVisible();
    await expect(page.locator('.nofp-table--rank tbody tr')).toHaveCount(202);
    const wrap = await page.locator('.nofp-table-wrap').first().evaluate((element) => ({
      scroll: element.scrollWidth,
      client: element.clientWidth,
    }));
    expect(wrap.scroll).toBeLessThanOrEqual(wrap.client + 1);
    await page.getByLabel('Search trusts').fill('Barts');
    await expect(page.getByText('Showing 1 of 202 trusts.')).toBeVisible();
    await page.getByRole('link', { name: 'Barts Health NHS Trust' }).click();
    await expect(page).toHaveURL(/\/nof\/providers\/R1H$/);
    await expect(page.getByRole('heading', { name: 'Barts Health NHS Trust' })).toBeVisible();
    await expectNoOverflow(page);
  });

  test('verification: 154 codes, only 3 verified, filter by category', async ({ page }) => {
    await page.goto('/#/nof/verification');
    await expect(page.getByRole('heading', { name: '122 of 154 is not 122 verified codes' })).toBeVisible();
    await expect(page.locator('.nofp-verification-table tbody tr')).toHaveCount(154);
    await expect(page.locator('#nofp-ver-category')).toBeVisible();
    await page.locator('#nofp-ver-category').selectOption('derived_matched');
    await expect(page.getByText('Showing 3 of 154 published codes.')).toBeVisible();
    await expect(page.locator('.nofp-verification-table tbody tr')).toHaveCount(3);
    await page.locator('#nofp-ver-category').selectOption('score_rule_unverified');
    await expect(page.getByText('Showing 46 of 154 published codes.')).toBeVisible();
    await expect(page.locator('.nofp-verification-table tbody tr')).toHaveCount(46);
    await expectNoOverflow(page);
  });

  test('reference: thresholds, every code, search and all 36 source files', async ({ page }) => {
    await page.goto('/#/nof/reference');
    await expect(page.getByRole('heading', { name: 'Every threshold, code and source in one place.' })).toBeVisible();
    await expect(page.getByRole('heading', { name: '2026/27 fixed average-score thresholds' })).toBeVisible();
    await expect(page.locator('.nofp-ref-card')).toHaveCount(154);
    await expect(page.locator('.nofp-source-table tbody tr')).toHaveCount(36);
    await expectNoOverflow(page);

    await page.locator('#nofp-ref-search').fill('OF0003');
    await expect(page.locator('.nofp-ref-card')).toHaveCount(1);
    await expect(page.getByText(/Below the 1% target scores 1.00/)).toBeVisible();
    await expect(page.getByText(/2025\/26 technical specification rule · not the 2026\/27 rule · spec OF0003/)).toBeVisible();
    await expectNoOverflow(page);
  });

  test('about: rebuild method, limits and checks are visible on a phone', async ({ page }) => {
    await page.goto('/#/nof/about');
    await expect(page.getByRole('heading', { name: "NHS England's published NOF extract, kept honest." })).toBeVisible();
    await expect(page.getByText(/13,716 Q1 rows/)).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Kept out of scheduled runs' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Three atlas trusts have no map position; ICB from the ODS care trusts report' })).toBeVisible();
    await expectNoOverflow(page);
  });

  test('the NOF routes are reachable from the menu, NOF nav and sitemap', async ({ page }) => {
    await page.goto('/#/hub');
    await page.getByRole('button', { name: 'Menu' }).click();
    const nav = page.getByRole('navigation', { name: 'Sections' });
    await nav.getByRole('link', { name: 'NOF oversight' }).click();
    await expect(page).toHaveURL(/\/nof(\?.*)?$/);
    await expect(page.getByRole('heading', { name: 'The Oversight Framework, trust by trust.' })).toBeVisible();
    const nofNav = page.getByRole('navigation', { name: 'NHS Oversight Framework pages' });
    await expect(nofNav.getByRole('link', { name: 'Map', exact: true })).toBeVisible();
    await expect(nofNav.getByRole('link', { name: 'Rankings', exact: true })).toBeVisible();
    await nofNav.getByRole('link', { name: 'Rankings', exact: true }).click();
    await expect(page).toHaveURL(/\/nof\/rankings(\?.*)?$/);
    await expect(page.getByRole('heading', { name: 'Rank every trust by segment, domain or metric.' })).toBeVisible();
    await page.goto('/#/sitemap');
    await expect(page.getByRole('heading', { name: 'Every page in the atlas.' })).toBeVisible();
    await expect(page.locator('.sitemap-page').getByRole('link', { name: 'NOF compare' })).toHaveAttribute('href', /\/nof\/compare$/);
  });
});

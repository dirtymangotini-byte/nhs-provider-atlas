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

test.describe('purpose and user journeys at 390px', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
  });

  test('the hub role cards each open their journey', async ({ page }) => {
    await page.goto('/#/hub');
    await expect(page.getByRole('heading', { name: 'What do you want to do?' })).toBeVisible();
    const cards = page.locator('.role-card');
    await expect(cards).toHaveCount(8);

    const ceo = cards.filter({ hasText: 'Trust CEO / ops director' });
    await expect(ceo.getByRole('link', { name: /Triage the pressure/ })).toHaveAttribute('href', /\/triage$/);
    await expect(ceo).toContainText('The four-step working path starts here');

    const icb = cards.filter({ hasText: 'ICB or region' });
    await expect(icb.getByRole('link', { name: /Open the pressure table/ })).toHaveAttribute('href', /\/pressure$/);
    await expect(icb).toContainText('Set your ICB or region in the top scope bar');

    const national = cards.filter({ hasText: 'National team / analyst' });
    await expect(national.getByRole('link', { name: /See the national picture/ })).toHaveAttribute(
      'href',
      /\/at-a-glance\?scope=national$/,
    );
    await expect(national.getByRole('link', { name: /Validate the exception/ })).toHaveAttribute('href', /\/validate$/);

    const clinical = cards.filter({ hasText: 'Service or clinical director' });
    await expect(clinical.getByRole('link', { name: /Open diagnostic tests/ })).toHaveAttribute(
      'href',
      /\/diagnostics-tests$/,
    );

    const matron = cards.filter({ hasText: 'Matron or ward manager' });
    await expect(matron.getByRole('link', { name: /Sickness and staff/ })).toHaveAttribute('href', /\/staff$/);

    const patient = cards.filter({ hasText: 'Patient or GP' });
    await expect(patient.getByRole('link', { name: /Choose a nearby option/ })).toHaveAttribute('href', /\/choose$/);
    await expect(patient.getByRole('link', { name: /What is near a postcode\?/ })).toHaveAttribute('href', /\/postcode$/);

    await expect(page.getByText('Counts all 202 provider records in the atlas index, generated 12 December 2026')).toBeVisible();
    await expectNoOverflow(page);

    await ceo.getByRole('link', { name: /Triage the pressure/ }).click();
    await expect(page).toHaveURL(/\/triage$/);
    await expect(page.getByRole('region', { name: 'Four-step working path' })).toBeVisible();
    await expect(page.getByText('Counts the 150 trusts with a November 2026 pressure score')).toBeVisible();
    await expectNoOverflow(page);

    await page.goto('/#/hub');
    await cards.filter({ hasText: 'ICB or region' }).getByRole('link', { name: /Open the pressure table/ }).click();
    await expect(page).toHaveURL(/\/pressure$/);
    await expect(page.getByRole('heading', { name: 'The atlas pressure index, trust by trust.' })).toBeVisible();
    await expect(page.getByText('The count is the trusts with a November 2026 pressure score')).toBeVisible();

    await page.goto('/#/pressure?trust=RNS');
    await expect(
      page.getByText('The rank counts only the 118 trusts of the same published provider type with a November 2026 pressure score.'),
    ).toBeVisible();
    await expectNoOverflow(page);
  });

  test('the home page names the role path, links lookups and shows the latest data strip', async ({ page }) => {
    await page.goto('/#/');
    await expect(page.getByRole('heading', { name: 'Two doors into NHS provider data.' })).toBeVisible();

    const hubLink = page.locator('.door-header--entry').getByRole('link', { name: 'Find the path for your role' });
    await expect(hubLink).toHaveAttribute('href', /\/hub$/);
    await expect(page.locator('.entry-note').getByRole('link', { name: 'Find the path for your role' })).toHaveAttribute(
      'href',
      /\/hub$/,
    );

    const lookup = page.getByRole('region', { name: 'Look up one provider or postcode' });
    await expect(lookup).toBeVisible();
    await expect(lookup.getByRole('link', { name: /Find my provider/ })).toHaveAttribute('href', /\/data\/find$/);
    await expect(lookup.getByRole('link', { name: /What is near a postcode\?/ })).toHaveAttribute('href', /\/postcode$/);
    await expect(page.locator('.entry-note').getByRole('link', { name: 'About this project' })).toHaveAttribute(
      'href',
      /\/about$/,
    );

    const latest = page.getByRole('region', { name: 'Latest data' });
    await expect(latest).toBeVisible();
    await expect(latest).toContainText('Monthly trust figures');
    await expect(latest).toContainText('November 2026');
    await expect(latest).toContainText('Q2 2026/27 · published 15 Dec 2026');
    await expect(latest).toContainText('Generated 28 Dec 2026');
    await expect(latest).toContainText('Site build');
    await expectNoOverflow(page);

    await page.goto('/#/about');
    await expect(
      page.getByRole('heading', { name: 'A public atlas of NHS provider data, built from published sources.' }),
    ).toBeVisible();
    await expect(page.getByText(/clients and recruiters/)).toBeVisible();
    await expect(page.getByText(/Python data pipeline/).first()).toBeVisible();
    await expect(page.getByRole('link', { name: /Find the path for your role/ })).toHaveAttribute('href', /\/hub$/);
    await expect(page.getByRole('link', { name: /Open the manifest/ })).toHaveAttribute('href', /\/manifest$/);
    await expectNoOverflow(page);

    await page.goto('/#/docs');
    await expect(page.getByRole('link', { name: /About this project: what the atlas is/ })).toHaveAttribute(
      'href',
      /\/about$/,
    );
  });

  test('the trust code stays in the address through Diagnose, Validate and Simulate', async ({ page }) => {
    await page.goto('/#/triage');
    await expect(page.getByRole('heading', { name: 'Where is the pressure?' })).toBeVisible();
    const firstDiagnose = page.getByRole('link', { name: 'Diagnose →' }).first();
    await expect(firstDiagnose).toHaveAttribute('href', /\/diagnose\?trust=[A-Z0-9]+/);
    const href = await firstDiagnose.getAttribute('href');
    const code = new URLSearchParams((href ?? '').split('?')[1] ?? '').get('trust');
    expect(code).toBeTruthy();
    await firstDiagnose.click();
    await expect(page).toHaveURL(new RegExp(`/diagnose\\?trust=${code}$`));
    await expect(page.getByLabel('Trust carried from Triage')).toHaveValue(code!);

    const validateLink = page.getByRole('link', { name: 'Continue to Validate →' });
    await expect(validateLink).toHaveAttribute('href', new RegExp(`/validate\\?trust=${code}`));
    await validateLink.click();
    await expect(page).toHaveURL(new RegExp(`/validate\\?trust=${code}$`));
    await expect(page.getByLabel('Trust carried from Diagnose')).toHaveValue(code!);
    for (const step of ['diagnose', 'validate', 'simulate']) {
      await expect(page.locator('.route-step-link').filter({ hasText: new RegExp(`^${step}$`, 'i') })).toHaveAttribute(
        'href',
        new RegExp(`/${step}\\?trust=${code}`),
      );
    }

    const simulateLink = page.getByRole('link', { name: 'Continue to Simulate →' });
    await expect(simulateLink).toHaveAttribute('href', new RegExp(`/simulate\\?trust=${code}`));
    await page.goto('/#/simulate');
    await expect(page).toHaveURL(new RegExp(`/simulate\\?trust=[A-Z0-9]+$`));
    await page.goto(`/#/simulate?trust=${code}`);
    await expect(page.locator('.escalation-controls select').first()).toHaveValue(code!);
    await expect(page.locator('.escalation-trustline')).toContainText('Northampton General Hospital NHS Trust');

    await page.goto('/#/diagnose');
    await expect(page).toHaveURL(/\/diagnose\?trust=RNS$/);
    await expect(page.getByLabel('Trust carried from Triage')).toHaveValue('RNS');
    await page.goto('/#/validate');
    await expect(page).toHaveURL(/\/validate\?trust=RNS$/);
    await expect(page.getByLabel('Trust carried from Diagnose')).toHaveValue('RNS');
  });

  test('the NOF pages say what the 201 trust count covers and its period', async ({ page }) => {
    await page.goto('/#/nof');
    await expect(
      page.getByText(/Counts the 201 trusts in NHS England's published Q2 2026\/27 league table, published 15 Dec 2026\./),
    ).toBeVisible();
    await page.goto('/#/nof/rankings?tab=overall');
    await expect(
      page.getByText('The total counts the trusts in this view from the published Q2 2026/27 NOF tables, published 15 Dec 2026.'),
    ).toBeVisible();
    await expect(page.getByText(/Showing 201 of 201 trusts in this view/)).toBeVisible();
    await page.goto('/#/nof/providers');
    await expect(page.getByText(/Counts the 202 trust records in the atlas directory that appear in a published NOF league table/)).toBeVisible();
    await expectNoOverflow(page);
  });
});

test('the hub role cards and latest data strip also work on a desktop', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/#/hub');
  await expect(page.locator('.role-card')).toHaveCount(8);
  const grid = await page.locator('.role-cards').evaluate((element) => getComputedStyle(element).gridTemplateColumns);
  expect(grid.trim().split(/\s+/)).toHaveLength(4);
  await expect(page.locator('.role-card-button').first()).toBeVisible();
  await expectNoOverflow(page);

  await page.goto('/#/');
  await expect(page.getByRole('region', { name: 'Latest data' })).toBeVisible();
  const latest = await page.locator('.entry-latest-grid').evaluate((element) => getComputedStyle(element).gridTemplateColumns);
  expect(latest.trim().split(/\s+/)).toHaveLength(4);
  await expectNoOverflow(page);

  await page.goto('/#/about');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expectNoOverflow(page);
});

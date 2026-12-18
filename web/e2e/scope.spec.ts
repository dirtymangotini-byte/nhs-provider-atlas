import { expect, test } from '@playwright/test';

test('each scope pattern loads the right view', async ({ page }) => {
  await page.goto('/#/at-a-glance?icb=QPM');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Northamptonshire', {
    timeout: 30_000,
  });
  await expect(page.locator('.scope-bar')).toBeVisible();
  await expect(page.locator('.scope-crumb')).toContainText(['England', 'Midlands', 'Northamptonshire']);

  await page.goto('/#/pressure?region=LDN');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('London');
  await expect(page.locator('.pressure-table tbody tr').first()).toContainText('London');

  await page.goto('/#/flow?trust=R0A&month=2026-06');
  await expect(page.locator('.flow-month-name')).toHaveText('June 2026');
  await expect(
    page.locator('.scope-crumb').filter({ hasText: 'Manchester University NHS Foundation Trust' }),
  ).toBeVisible();
  await expect(page.getByText(/England-wide/).first()).toBeVisible();

  await page.goto('/#/trusts?trust=R0A');
  await expect(page.getByRole('heading', { name: 'Manchester University NHS Foundation Trust' })).toBeVisible({
    timeout: 30_000,
  });

  await page.goto('/#/systems?icb=QPM');
  await expect(page.getByRole('heading', { name: 'NHS Northamptonshire Integrated Care Board' })).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByRole('heading', { name: /Most and least pressure/ })).toBeVisible();

  await page.goto('/#/providers?provider=263320');
  await expect(page.getByRole('heading', { name: 'WINNICOTT CENTRE' })).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.locator('.related-links')).toContainText('Manchester University NHS Foundation Trust');
});

test('a copied scope URL reproduces the view', async ({ page }) => {
  await page.goto('/#/at-a-glance?icb=QPM');
  await expect(page.locator('h1').first()).toContainText('Northamptonshire', { timeout: 30_000 });
  await expect(page.locator('.scope-crumb')).toContainText(['England', 'Northamptonshire']);
  const first = await page.locator('h1').first().textContent();
  const crumbs = await page.locator('.scope-crumb').allTextContents();
  await page.reload();
  await expect(page.locator('h1').first()).toHaveText(first ?? '');
  await expect(page.locator('.scope-crumb')).toHaveText(crumbs);
});

test('the scope bar is on every page and reset keeps the page', async ({ page }) => {
  const routes = [
    '/hub',
    '/atlas',
    '/explore',
    '/coverage',
    '/at-a-glance',
    '/trusts',
    '/flow',
    '/pressure',
    '/systems',
    '/watch',
    '/international',
    '/standards',
    '/postcode',
    '/downloads',
    '/freshness',
    '/api',
    '/style',
  ];
  for (const route of routes) {
    await page.goto(`/#${route}`);
    await expect(page.locator('.scope-bar')).toBeVisible();
  }

  await page.goto('/#/pressure?region=LDN');
  await page.getByRole('button', { name: 'Reset', exact: true }).click();
  await expect(page).toHaveURL(/pressure\?scope=national/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('pressure');
});

test('related links resolve', async ({ page }) => {
  await page.goto('/#/trusts?trust=R0A');
  await page.getByRole('link', { name: /Its providers in the directory/ }).click();
  await expect(page.getByRole('heading', { name: 'Find a provider' })).toBeVisible();
  await expect(page.locator('.explore-trust')).toContainText('R0A', { timeout: 30_000 });

  await page.goto('/#/systems?icb=QPM');
  const extreme = page.locator('.related-figures').getByRole('link').first();
  await expect(extreme).toBeVisible();
  await extreme.click();
  await expect(page.locator('.scope-bar')).toBeVisible();
  await expect(page.locator('h1').first()).toBeVisible();

  await page.goto('/#/providers?provider=263320');
  await page
    .getByRole('region', { name: 'Related links' })
    .getByRole('link', { name: 'Manchester University NHS Foundation Trust' })
    .click();
  await expect(page.getByRole('heading', { name: 'Manchester University NHS Foundation Trust' })).toBeVisible();
});

test('the scope search finds a provider by name', async ({ page }) => {
  await page.goto('/#/at-a-glance?scope=national');
  const input = page.getByLabel('Search any provider, trust, ICB or region');
  await input.fill('Winnicott');
  await expect(page.locator('.scope-hit').first()).toContainText('WINNICOTT', { timeout: 30_000 });
  await input.fill('TQ2 7BA');
  const centre = page.locator('.scope-hit').filter({ hasText: 'WINNICOTT CENTRE' }).first();
  await expect(centre).toBeVisible({ timeout: 30_000 });
  await centre.click();
  await expect(page.getByRole('heading', { name: 'WINNICOTT CENTRE' })).toBeVisible();
});

test('the phone menu opens and closes without overflow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#/hub');
  const toggle = page.getByRole('button', { name: 'Menu' });
  await expect(toggle).toBeVisible();
  await toggle.click();
  await expect(page.getByRole('navigation', { name: 'Sections' })).toBeVisible();
  await page.getByRole('button', { name: 'Close menu' }).click();
  await expect(page.getByRole('navigation', { name: 'Sections' })).toBeHidden();

  await toggle.click();
  const overflow = await page.evaluate(() => ({
    document: document.documentElement.scrollWidth,
    body: document.body.scrollWidth,
    allowed: window.innerWidth + 1,
  }));
  expect(overflow.document).toBeLessThanOrEqual(overflow.allowed);
  expect(overflow.body).toBeLessThanOrEqual(overflow.allowed);
});

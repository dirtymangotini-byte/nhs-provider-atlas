import { expect, test } from '@playwright/test';

/**
 * Performance budget for the two widest pages on a phone.
 *
 * The speed work in v1.29.0 keeps these pages fast by loading one region,
 * one metric page and one trust page at a time, with a capped holder table.
 * This test records the numbers so a later change cannot quietly bring back
 * the 26-second page and 70,000-node DOM.
 */
const MAX_LOAD_MS = 5_000;
const MAX_DOM_NODES = 5_000;
const MAX_HOLDER_ROWS = 100;

async function settle(page: import('@playwright/test').Page) {
  await page.evaluate(
    () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
  );
}

test('phone pages stay inside the load, DOM-node and holder-row budget', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 390, height: 844 });

  // Widest metric page: 35,086 CQC overall rating holders.
  const metricStart = performance.now();
  await page.goto('/#/data/metric?metric=cqc_overall', { waitUntil: 'domcontentloaded' });
  const holders = page.locator(
    'table[aria-label="Providers with data for CQC overall rating"] tbody tr',
  );
  await expect(holders.first()).toBeVisible({ timeout: 30_000 });
  await settle(page);
  const metricMs = performance.now() - metricStart;
  const metric = await page.evaluate(() => ({
    nodes: document.querySelectorAll('*').length,
    rows: document.querySelectorAll(
      'table[aria-label="Providers with data for CQC overall rating"] tbody tr',
    ).length,
  }));
  console.log(
    `performance-budget cqc_overall: ${Math.round(metricMs)}ms, ${metric.nodes} nodes, ${metric.rows} rows`,
  );
  expect(metricMs, `cqc_overall took ${Math.round(metricMs)}ms`).toBeLessThan(MAX_LOAD_MS);
  expect(metric.nodes, `cqc_overall rendered ${metric.nodes} DOM nodes`).toBeLessThan(MAX_DOM_NODES);
  expect(metric.rows, `cqc_overall rendered ${metric.rows} holder rows`).toBeGreaterThan(0);
  expect(metric.rows, `cqc_overall rendered ${metric.rows} holder rows`).toBeLessThanOrEqual(
    MAX_HOLDER_ROWS,
  );

  // Long trust page: 35 measures, long site list and paginated tables.
  const trustStart = performance.now();
  await page.goto('/#/trusts/R0A', { waitUntil: 'domcontentloaded' });
  const summary = page.locator('.trust-summary-card').first();
  await expect(summary).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('main h1').first()).toBeVisible();
  await settle(page);
  const trustMs = performance.now() - trustStart;
  const trustNodes = await page.evaluate(() => document.querySelectorAll('*').length);
  console.log(
    `performance-budget trust R0A: ${Math.round(trustMs)}ms, ${trustNodes} nodes`,
  );
  expect(trustMs, `trust R0A took ${Math.round(trustMs)}ms`).toBeLessThan(MAX_LOAD_MS);
  expect(trustNodes, `trust R0A rendered ${trustNodes} DOM nodes`).toBeLessThan(MAX_DOM_NODES);
});

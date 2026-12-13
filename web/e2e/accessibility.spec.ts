import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

// Main routes a reader reaches from the nav. The check runs on the static
// build, not the dev server, so it sees the same files that Pages serves.
const ROUTES = [
  '/',
  '/manifest',
  '/my-views',
  '/watchlist',
  '/coverage',
  '/docs',
  '/downloads',
  '/freshness',
  '/at-a-glance',
  '/exceptions',
  '/postcode',
  '/choose',
];

test('main routes have no WCAG 2.2 A or AA axe violations', async ({ page }) => {
  test.setTimeout(240_000);
  const failures: string[] = [];

  for (const route of ROUTES) {
    await page.goto(`/#${route}`);
    await expect(page.locator('h1').first()).toBeVisible({ timeout: 30_000 });
    await page.waitForLoadState('networkidle');
    if (route === '/choose') {
      // The fit-bounds view settles after the choice file loads. Check the
      // stable cluster targets, not a frame from the map view change.
      await expect(page.locator('.atlas-cluster').first()).toBeVisible({ timeout: 15_000 });
      await page.waitForTimeout(300);
    }
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze();
    for (const violation of results.violations) {
      failures.push(
        `${route}: ${violation.id} (${violation.impact ?? 'unknown'}) — ${violation.help} — ${violation.nodes
          .slice(0, 3)
          .map((node) => node.target.join(' '))
          .join(', ')}`,
      );
    }
  }

  expect(failures, `axe-core WCAG 2.2 AA violations:\n${failures.join('\n')}`).toEqual([]);
});

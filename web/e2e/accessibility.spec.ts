import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { AUTOMATED_ROUTES } from '../src/lib/accessibility';

const VIEWPORTS = [
  { name: '390px', width: 390, height: 844 },
  { name: 'desktop', width: 1440, height: 900 },
];

// The full gate is the default. AXE_SLICE=0/3 lets a local run split the list
// into chunks when the shell has a short command timeout.
const SLICE = process.env.AXE_SLICE;
const ROUTES = (() => {
  if (!SLICE) return [...AUTOMATED_ROUTES];
  const [index, total] = SLICE.split('/').map(Number);
  if (!Number.isInteger(index) || !Number.isInteger(total) || total < 1 || index < 0 || index >= total) {
    throw new Error(`Invalid AXE_SLICE=${SLICE}; use index/total, for example 0/3`);
  }
  return AUTOMATED_ROUTES.filter((_, routeIndex) => routeIndex % total === index);
})();

test('main routes have no WCAG 2.2 A or AA axe violations', async ({ page }) => {
  test.setTimeout(600_000);
  const failures: string[] = [];

  for (const viewport of VIEWPORTS) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    for (const route of ROUTES) {
      await page.goto(`/#${route}`);
      try {
        await expect(page.locator('h1').first()).toBeVisible({ timeout: 30_000 });
      } catch (error) {
        failures.push(`${viewport.name} ${route}: no visible h1 — ${String(error).split('\n')[0]}`);
        continue;
      }
      await page.waitForLoadState('networkidle');
      if (route === '/choose') {
        // The fit-bounds view settles after the choice file loads. Check the
        // stable cluster targets, not a frame from the map view change.
        await expect(page.locator('.atlas-cluster').first()).toBeVisible({ timeout: 15_000 });
        await page.waitForTimeout(300);
      } else {
        await page.waitForTimeout(
          route === '/at-a-glance' || route === '/exceptions' || route === '/compare' ? 900 : 250,
        );
      }
      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze();
      for (const violation of results.violations) {
        failures.push(
          `${viewport.name} ${route}: ${violation.id} (${violation.impact ?? 'unknown'}) — ${violation.help} — ${violation.nodes
            .slice(0, 3)
            .map((node) => node.target.join(' '))
            .join(', ')}`,
        );
      }
    }
  }

  expect(failures, `axe-core WCAG 2.2 AA violations:\n${failures.join('\n')}`).toEqual([]);
});

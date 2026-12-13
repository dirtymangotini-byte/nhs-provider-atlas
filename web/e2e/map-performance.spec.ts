import { expect, test } from '@playwright/test';

test('the choose map draws the full option set on a mid-range phone', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 390, height: 844 });
  const start = Date.now();
  await page.goto('/#/choose');
  await expect(page.locator('h1')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.leaflet-container')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.atlas-cluster').first()).toBeVisible({ timeout: 30_000 });
  const readyMs = Date.now() - start;

  const map = page.locator('.leaflet-container');
  const markerCount = Number(await map.getAttribute('data-marker-count'));
  const canvasCount = await page.locator('.leaflet-overlay-pane canvas').count();
  const clusterCount = await page.locator('.atlas-cluster').count();

  expect(markerCount).toBeGreaterThanOrEqual(400);
  expect(canvasCount).toBeGreaterThan(0);
  expect(clusterCount).toBeGreaterThan(0);
  expect(await map.getAttribute('data-renderer')).toBe('canvas');
  expect(await map.getAttribute('data-clustering')).toBe('on');

  const box = await page.locator('.atlas-cluster').first().boundingBox();
  const clickStart = Date.now();
  if (box) {
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  }
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );
  const clickMs = Date.now() - clickStart;

  // The CI log is the measured record: marker count and the two timings.
  console.log(
    `map-performance markers=${markerCount} clusters=${clusterCount} canvas=${canvasCount} ready=${readyMs}ms interaction=${clickMs}ms`,
  );
});

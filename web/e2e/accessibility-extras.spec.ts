import { expect, test } from '@playwright/test';

/**
 * Automated checks for parts of the manual accessibility protocol that can be
 * reproduced in a browser. They add evidence; they do not replace a person.
 */
const KEY_ROUTES = ['/', '/trusts/R0A', '/data/metric?metric=cqc_overall', '/accessibility'];

test('key pages reflow at 200% zoom equivalent without page-level horizontal scroll', async ({
  page,
}) => {
  test.setTimeout(90_000);
  // 1280 x 720 at 200% browser zoom is 640 x 360 CSS pixels.
  await page.setViewportSize({ width: 640, height: 360 });
  for (const route of KEY_ROUTES) {
    await page.goto(`/#${route}`, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('h1').first()).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout(route === '/data/metric?metric=cqc_overall' ? 600 : 200);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(
      overflow,
      `${route} has ${overflow}px of page-level horizontal overflow at 640x360`,
    ).toBeLessThanOrEqual(1);
  }
});

test('forced-colours mode keeps primary content and focus outlines visible', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#/trusts/R0A', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('main h1').first()).toBeVisible({ timeout: 30_000 });

  const text = await page.evaluate(() => {
    const heading = document.querySelector('main h1') as HTMLElement | null;
    const link = document.querySelector('main a[href]') as HTMLElement | null;
    const styles = (element: HTMLElement | null) => {
      if (!element) return null;
      const computed = getComputedStyle(element);
      const box = element.getBoundingClientRect();
      return {
        width: box.width,
        height: box.height,
        color: computed.color,
        backgroundColor: computed.backgroundColor,
        visibility: computed.visibility,
        display: computed.display,
      };
    };
    return { heading: styles(heading), link: styles(link) };
  });
  expect(text.heading).not.toBeNull();
  expect(text.heading!.width).toBeGreaterThan(0);
  expect(text.heading!.height).toBeGreaterThan(0);
  expect(text.heading!.visibility).toBe('visible');
  expect(text.heading!.color).not.toBe('rgba(0, 0, 0, 0)');
  expect(text.link).not.toBeNull();
  expect(text.link!.width).toBeGreaterThan(0);
  expect(text.link!.height).toBeGreaterThan(0);

  const skip = page.getByRole('link', { name: 'Skip to content' });
  await skip.focus();
  await expect(skip).toBeFocused();
  const focus = await skip.evaluate((element) => {
    const computed = getComputedStyle(element);
    return {
      outlineStyle: computed.outlineStyle,
      outlineWidth: parseFloat(computed.outlineWidth || '0'),
    };
  });
  expect(focus.outlineStyle).not.toBe('none');
  expect(focus.outlineWidth).toBeGreaterThanOrEqual(1);
});

test('reduced-motion preference turns transitions and animations off', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/#/hub', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('main h1').first()).toBeVisible({ timeout: 30_000 });

  const motion = await page.evaluate(() => {
    const targets = [
      document.querySelector('a[href]'),
      document.querySelector('button'),
      document.querySelector('.site-header'),
    ].filter(Boolean) as HTMLElement[];
    return targets.map((element) => {
      const computed = getComputedStyle(element);
      return {
        tag: element.tagName,
        transitionDuration: computed.transitionDuration,
        animationDuration: computed.animationDuration,
        animationName: computed.animationName,
      };
    });
  });
  expect(motion.length).toBeGreaterThan(0);
  for (const item of motion) {
    expect(item.transitionDuration.split(',').every((value) => value.trim() === '0s')).toBe(true);
    expect(item.animationDuration.split(',').every((value) => value.trim() === '0s')).toBe(true);
  }
});

test('keyboard focus shows a visible outline on the skip link and a control', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#/hub', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('main h1').first()).toBeVisible({ timeout: 30_000 });

  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: 'Skip to content' });
  await expect(skip).toBeFocused();
  const skipOutline = await skip.evaluate((element) => {
    const computed = getComputedStyle(element);
    return {
      style: computed.outlineStyle,
      width: parseFloat(computed.outlineWidth || '0'),
    };
  });
  expect(skipOutline.style).not.toBe('none');
  expect(skipOutline.width).toBeGreaterThanOrEqual(2);

  const menu = page.getByRole('button', { name: 'Menu' });
  await menu.focus();
  await expect(menu).toBeFocused();
  const menuOutline = await menu.evaluate((element) => {
    const computed = getComputedStyle(element);
    return {
      style: computed.outlineStyle,
      width: parseFloat(computed.outlineWidth || '0'),
    };
  });
  expect(menuOutline.style).not.toBe('none');
  expect(menuOutline.width).toBeGreaterThanOrEqual(2);
});

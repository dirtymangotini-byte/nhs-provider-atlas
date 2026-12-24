import { expect, test } from '@playwright/test';

/**
 * Automated checks for parts of the manual accessibility protocol that can be
 * reproduced in a browser. They add evidence; they do not replace a person.
 */
const MAIN_ROUTES = [
  '/',
  '/data',
  '/data/find',
  '/data/compare',
  '/data/metric?metric=cqc_overall',
  '/insights',
  '/nof',
  '/nof/map',
  '/nof/rankings',
  '/trusts/R0A',
  '/providers/24706',
  '/coverage',
  '/capacity',
  '/workforce',
  '/waiting-times',
  '/site-outcomes',
  '/gp-list-sizes',
  '/deprivation',
  '/dspt',
  '/sitemap',
  '/accessibility',
];

test('main screens reflow at 200% zoom equivalent without page-level horizontal scroll', async ({
  page,
}) => {
  test.setTimeout(240_000);
  // 1280 x 720 at 200% browser zoom is 640 x 360 CSS pixels.
  await page.setViewportSize({ width: 640, height: 360 });
  const failures: string[] = [];
  for (const route of MAIN_ROUTES) {
    await page.goto(`/#${route}`, { waitUntil: 'domcontentloaded' });
    try {
      await expect(page.locator('h1').first()).toBeVisible({ timeout: 30_000 });
    } catch {
      failures.push(`${route}: no visible h1 at 640x360`);
      continue;
    }
    await page.waitForTimeout(route === '/data/metric?metric=cqc_overall' ? 600 : 350);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    if (overflow > 1) failures.push(`${route} has ${overflow}px of page-level horizontal overflow at 640x360`);
  }
  expect(failures, failures.join('\n')).toEqual([]);
});

test('forced-colours mode keeps primary content and focus outlines visible on main screens', async ({ page }) => {
  test.setTimeout(240_000);
  await page.emulateMedia({ forcedColors: 'active' });
  await page.setViewportSize({ width: 390, height: 844 });
  const failures: string[] = [];

  for (const route of MAIN_ROUTES) {
    await page.goto(`/#${route}`, { waitUntil: 'domcontentloaded' });
    try {
      await expect(page.locator('main h1').first()).toBeVisible({ timeout: 30_000 });
    } catch {
      failures.push(`${route}: no visible main h1 in forced-colours mode`);
      continue;
    }
    await page.waitForTimeout(route === '/data/metric?metric=cqc_overall' ? 600 : 250);
    const text = await page.evaluate(() => {
      const styles = (element: HTMLElement | null) => {
        if (!element) return null;
        const computed = getComputedStyle(element);
        const box = element.getBoundingClientRect();
        return {
          width: box.width,
          height: box.height,
          color: computed.color,
          visibility: computed.visibility,
          display: computed.display,
        };
      };
      return {
        heading: styles(document.querySelector('main h1')),
        link: styles(document.querySelector('main a[href]')),
        control: styles(document.querySelector('main button, main summary, main input, main select')),
      };
    });
    const heading = text.heading;
    if (
      !heading ||
      heading.width <= 0 ||
      heading.height <= 0 ||
      heading.visibility !== 'visible' ||
      heading.color === 'rgba(0, 0, 0, 0)'
    ) {
      failures.push(`${route}: heading is not visible in forced-colours mode`);
    }
    for (const [label, item] of [['link', text.link], ['control', text.control]] as const) {
      if (item && (item.width <= 0 || item.height <= 0 || item.visibility !== 'visible')) {
        failures.push(`${route}: primary ${label} is not visible in forced-colours mode`);
      }
    }
  }

  await page.goto('/#/trusts/R0A', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('main h1').first()).toBeVisible({ timeout: 30_000 });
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

  await page.goto('/#/nof', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('main h1').first()).toBeVisible({ timeout: 30_000 });
  const filter = page.getByRole('button', { name: /Segment 1, / }).first();
  await filter.focus();
  const filterFocus = await filter.evaluate((element) => {
    const computed = getComputedStyle(element);
    return {
      outlineStyle: computed.outlineStyle,
      outlineWidth: parseFloat(computed.outlineWidth || '0'),
    };
  });
  expect(filterFocus.outlineStyle).not.toBe('none');
  expect(filterFocus.outlineWidth).toBeGreaterThanOrEqual(1);
  expect(failures, failures.join('\n')).toEqual([]);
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

test('main screens expose named landmarks, headings and controls in the accessibility tree', async ({
  page,
}) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 390, height: 844 });
  const failures: string[] = [];
  const client = await page.context().newCDPSession(page);
  await client.send('Accessibility.enable');
  const interactiveRoles = new Set([
    'button',
    'link',
    'textbox',
    'searchbox',
    'combobox',
    'checkbox',
    'radio',
    'switch',
    'slider',
    'spinbutton',
    'tab',
    'menuitem',
    'menuitemcheckbox',
    'menuitemradio',
    'option',
    'DisclosureTriangle',
  ]);

  for (const route of MAIN_ROUTES) {
    await page.goto(`/#${route}`, { waitUntil: 'domcontentloaded' });
    try {
      await expect(page.locator('h1').first()).toBeVisible({ timeout: 30_000 });
    } catch {
      failures.push(`${route}: no visible h1 — accessibility tree not checked`);
      continue;
    }
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(route === '/data/metric?metric=cqc_overall' ? 600 : 300);
    const title = (await page.title()).trim();
    if (!title) failures.push(`${route}: empty document title`);
    const { nodes } = await client.send('Accessibility.getFullAXTree');
    const live = nodes.filter((node) => !node.ignored);
    const roleOf = (node: (typeof live)[number]) => String(node.role?.value ?? '');
    const nameOf = (node: (typeof live)[number]) => String(node.name?.value ?? '').trim();

    const mains = live.filter((node) => roleOf(node) === 'main');
    if (mains.length !== 1) failures.push(`${route}: expected one main landmark, got ${mains.length}`);
    const h1s = live.filter(
      (node) =>
        roleOf(node) === 'heading' &&
        (node.properties ?? []).some(
          (property) => property.name === 'level' && Number(property.value?.value) === 1,
        ),
    );
    if (h1s.length !== 1) failures.push(`${route}: expected one level-1 heading, got ${h1s.length}`);
    for (const node of live) {
      const role = roleOf(node);
      const name = nameOf(node);
      if (role === 'navigation' && !name) failures.push(`${route}: navigation landmark without an accessible name`);
      if (role === 'heading' && !name) failures.push(`${route}: heading without an accessible name`);
      if (interactiveRoles.has(role) && !name) {
        failures.push(`${route}: ${role} control without an accessible name`);
      }
    }
  }
  await client.detach();
  expect(failures, `Screen-reader label failures:\n${failures.join('\n')}`).toEqual([]);
});

test('keyboard-only walk through the Data door reaches every task and adds a provider to compare', async ({
  page,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 390, height: 844 });
  const problems: string[] = [];
  const focused = () =>
    page.evaluate(() => {
      const element = document.activeElement as HTMLElement | null;
      if (!element || element === document.body) return null;
      const computed = getComputedStyle(element);
      const box = element.getBoundingClientRect();
      return {
        tag: element.tagName,
        type: element.getAttribute('type'),
        id: element.id,
        className: typeof element.className === 'string' ? element.className : '',
        name: (element.getAttribute('aria-label') ?? element.textContent ?? '')
          .trim()
          .replace(/\s+/g, ' '),
        outlineStyle: computed.outlineStyle,
        outlineWidth: parseFloat(computed.outlineWidth || '0'),
        boxShadow: computed.boxShadow,
        visible: box.width > 0 && box.height > 0,
      };
    });
  const hasVisibleFocus = (item: NonNullable<Awaited<ReturnType<typeof focused>>>) =>
    item.visible &&
    ((item.outlineStyle !== 'none' && item.outlineWidth >= 2) ||
      (item.boxShadow !== '' && item.boxShadow !== 'none'));
  const checkFocus = (item: NonNullable<Awaited<ReturnType<typeof focused>>>, where: string) => {
    if (!hasVisibleFocus(item)) {
      problems.push(
        `${where}: ${item.tag} "${item.name.slice(0, 60)}" has outline ${item.outlineStyle} ${item.outlineWidth} and box-shadow ${item.boxShadow}`,
      );
    }
  };

  await page.goto('/#/data', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('h1').first()).toBeVisible({ timeout: 30_000 });
  await page.waitForLoadState('networkidle');
  const tasks = new Set<string>();
  let compareFocused = false;
  let skipSeen = false;
  for (let step = 0; step < 90; step += 1) {
    await page.keyboard.press('Tab');
    const item = await focused();
    if (!item) {
      problems.push(`Data door: focus left the page after ${step} tab presses`);
      break;
    }
    checkFocus(item, 'Data door');
    if (item.name.startsWith('Skip to content')) skipSeen = true;
    if (item.className.includes('tile-link')) {
      for (const task of [
        'Find my provider',
        'Compare providers',
        'One metric across every provider',
        'League table',
      ]) {
        if (item.name.startsWith(task)) tasks.add(task);
      }
      if (item.name.startsWith('Compare providers')) compareFocused = true;
      if (compareFocused && tasks.has('One metric across every provider')) break;
    }
  }
  expect(skipSeen, 'Skip link was not reached by Tab').toBe(true);
  expect(
    [...tasks],
    `Data door task links reached by keyboard: ${[...tasks].join(', ') || 'none'}`,
  ).toEqual(expect.arrayContaining(['Find my provider', 'Compare providers', 'One metric across every provider']));
  expect(compareFocused, 'Compare providers tile was not reached by Tab').toBe(true);

  await page.keyboard.press('Shift+Tab');
  const compareItem = await focused();
  expect(compareItem?.name.startsWith('Compare providers'), 'Shift+Tab should return to Compare providers').toBe(
    true,
  );
  if (compareItem) checkFocus(compareItem, 'Data door Shift+Tab');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#\/data\/compare/);
  await expect(page.getByRole('heading', { name: 'Compare any providers.', level: 1 })).toBeVisible({
    timeout: 30_000,
  });
  await page.waitForLoadState('networkidle');

  let searchFocused = false;
  for (let step = 0; step < 80; step += 1) {
    await page.keyboard.press('Tab');
    const item = await focused();
    if (!item) break;
    if (item.id === 'compare-provider-search') {
      searchFocused = true;
      checkFocus(item, 'Compare search');
      break;
    }
    checkFocus(item, 'Compare header');
  }
  expect(searchFocused, 'Compare provider search was not reached by Tab').toBe(true);

  await page.keyboard.type('Manchester');
  await expect(page.locator('.compare-options input[type="checkbox"]').first()).toBeVisible({
    timeout: 15_000,
  });
  let optionFocused = false;
  for (let step = 0; step < 40; step += 1) {
    await page.keyboard.press('Tab');
    const item = await focused();
    if (!item) break;
    if (item.tag === 'INPUT' && item.type === 'checkbox') {
      optionFocused = true;
      checkFocus(item, 'Compare option');
      break;
    }
    checkFocus(item, 'Compare controls');
  }
  expect(optionFocused, 'Provider checkbox was not reached by Tab').toBe(true);
  await page.keyboard.press('Space');
  await expect(page.getByRole('heading', { name: /Selected providers \(1 of 8\)/ })).toBeVisible({
    timeout: 15_000,
  });
  expect(problems, `Keyboard focus problems:\n${problems.join('\n')}`).toEqual([]);
});

# Accessibility audit record

## Scope

This record covers the NHS Provider Atlas static site at the current build (v1.30.0). It records automated evidence and the manual protocol that is still open. It is not a conformance certificate.

## Automated method

- Tool: axe-core through `@axe-core/playwright`, plus focused Playwright checks for reflow, forced colours, reduced motion and keyboard focus.
- Tags: `wcag2a`, `wcag2aa`, `wcag21aa`, `wcag22aa`.
- Viewports: 390 × 844, 1440 × 900, 640 × 360 (200% zoom equivalent for a 1280 × 720 screen) and 320 × 800 for reflow.
- Commands:
  - `cd web && npx playwright test e2e/accessibility.spec.ts`
  - `cd web && npx playwright test e2e/accessibility-extras.spec.ts`
- A violation fails the run. The axe route list is in `web/src/lib/accessibility.ts`; the accessibility page shows the current count.
- The latest axe run at 390px and 1440px reported zero automated A or AA violations.

The axe gate covers every route listed in `web/src/lib/accessibility.ts` (including the Sitemap and search pages). Dynamic detail routes outside the list are not covered. They are a known gap, not a pass.

## Manual protocol

| Check | Method | Status |
| --- | --- | --- |
| Screen reader | NVDA with Firefox on Windows, and VoiceOver with Safari on macOS or iOS. Read the home page, Atlas map and text list, one trust page, one chart with its data table, My views, and the accessibility page. | Not done |
| Keyboard only | Tab, Shift+Tab, Enter and Space through the header, menu, scope bar, filters, tables, map, saved views and dialogs. Confirm a visible focus ring and no trap. | Automated only: Playwright checks the skip link, menu and visible focus outline on key controls. A person has not done a full walkthrough. |
| 200% zoom | Browser zoom at 200% and a 320 CSS-pixel viewport. Check reflow, no page-level horizontal scroll, and no clipped text. | Automated only: Playwright checks no page-level horizontal scroll at 640 × 360 on `/`, `/trusts/R0A`, `/data/metric?metric=cqc_overall` and `/accessibility`, and at 320px on five routes. Browser zoom and every page are not checked by hand. |
| High contrast | Windows High Contrast and browser forced-colours mode. Check controls, status labels, charts and map markers. | Automated only: Axe contrast checks plus a Playwright forced-colours check on `/trusts/R0A` for visible content and focus outlines. Windows High Contrast and manual contrast review are not done. |
| Reduced motion | Set the operating-system reduced-motion preference. Check chart, map and menu motion. | Automated only: Playwright emulates reduced motion and confirms transitions and animations are off on key elements; CSS disables them globally. A person has not checked motion in each browser. |
| Non-text contrast | Check map markers, chart lines, focus rings and boundaries against WCAG 1.4.11. OpenStreetMap tiles are third-party content. | Not assessed |

## Known limits

- Axe and the focused browser checks do not test whether a page is understandable with a screen reader. No screen-reader walkthrough has been done.
- The map is a canvas. Atlas providers have a text list. Every map interaction has not been shown to have a full text equivalent.
- OpenStreetMap basemap labels are outside this site's palette. Their non-text contrast is not assessed.
- The automated forced-colours and reflow checks cover representative pages, not every route or every browser and operating-system setting.
- No person has signed off a manual review. Do not claim full WCAG 2.2 AA conformance before that happens.

## Sign-off

| Role | Name | Date | Result |
| --- | --- | --- | --- |
| Tester |  |  |  |
| Reviewer |  |  |  |

A blank row means the check is not complete.

# Accessibility audit record

## Scope

This record covers the NHS Provider Atlas static site at the current build (v1.32.0, 25 December 2026). It records automated evidence and the manual protocol that is still open. It is not a conformance certificate.

## Automated method

- Tool: axe-core through `@axe-core/playwright`, plus focused Playwright checks for reflow, forced colours, reduced motion and keyboard focus.
- Tags: `wcag2a`, `wcag2aa`, `wcag21aa`, `wcag22aa`.
- Viewports: 390 × 844, 1440 × 900, 640 × 360 (200% zoom equivalent for a 1280 × 720 screen) and 320 × 800 for reflow.
- Commands:
  - `cd web && npx playwright test e2e/accessibility.spec.ts`
  - `cd web && npx playwright test e2e/accessibility-extras.spec.ts`
- A violation fails the run. The axe route list is in `web/src/lib/accessibility.ts`; the accessibility page shows the current count.
- The latest axe run at 390px and 1440px reported zero automated A or AA violations.
- The axe gate covers every route listed in `web/src/lib/accessibility.ts` (including the Sitemap, search pages and the five new gap pages: `/waiting-times`, `/site-outcomes`, `/gp-list-sizes`, `/deprivation`, `/dspt`). Dynamic detail routes outside the list are not covered. They are a known gap, not a pass.

## Checks completed on 24 December 2026

- **Screen-reader labels on main screens:** the Chromium accessibility tree was inspected on 21 main screens at 390 × 844: `/`, `/data`, `/data/find`, `/data/compare`, `/data/metric?metric=cqc_overall`, `/insights`, `/nof`, `/nof/map`, `/nof/rankings`, `/trusts/R0A`, `/providers/24706`, `/coverage`, `/capacity`, `/workforce`, `/waiting-times`, `/site-outcomes`, `/gp-list-sizes`, `/deprivation`, `/dspt`, `/sitemap` and `/accessibility`. Each screen had one named main landmark, one level-1 heading, named navigation landmarks, and no unnamed buttons, links, text fields, combo boxes, checkboxes or headings. This checks labels only, not comprehension by ear.
- **Keyboard walk through the Data door:** starting at `/data` at 390 × 844, the Tab order reached the skip link and every task tile (`Find my provider`, `Compare providers`, `One metric across every provider`), with a visible focus ring at each step. Shift+Tab returned to `Compare providers`; Enter opened `/data/compare`; Tab reached the provider search, typing `Manchester` showed provider checkboxes, Tab reached the first checkbox, and Space added it (`Selected providers (1 of 8)`). A person has not done a full keyboard walkthrough of every page.
- **Layout at 200% zoom:** at 640 × 360 CSS pixels (the viewport at 200% zoom on a 1280 × 720 screen), all 21 main screens had no page-level horizontal scroll (overflow at most 1px). The five new data pages are included. Real browser zoom and clipped text were not checked by hand.
- **High contrast:** with Chromium forced-colours emulation active at 390 × 844, all 21 main screens kept a visible main heading, and primary links and controls stayed visible. The skip-link and NOF filter-button focus outlines remained visible in forced colours. Windows High Contrast and a manual contrast review were not done; axe checks normal-mode contrast separately.

## v1.32.0 additions

The follow-up release adds new tables (RTT recent months, RTT peer columns,
ICB and region rollups, GP resident-population context, top-ten MSOA CSV, DSPT
rollups, care-home staffing CSV, CHPPD peer columns and rollups) and an SVG
point map of MSOA centroids. The map has a title, description, text legend and
the same figures in tables; it does not rely on colour alone. All new tables
have CSV buttons. The automated axe, reflow and accessibility-tree checks must
be re-run on this build. The detailed human route list is now
`docs/manual-accessibility-checklist.md` and remains open.

## Manual protocol

| Check | Method | Status |
| --- | --- | --- |
| Screen reader | NVDA with Firefox on Windows, and VoiceOver with Safari on macOS or iOS. Read the home page, Atlas map and text list, one trust page, one chart with its data table, My views, and the accessibility page. | Automated only: Chromium accessibility-tree labels checked on 21 main screens; a person has not done a screen-reader walkthrough. |
| Keyboard only | Tab, Shift+Tab, Enter and Space through the header, menu, scope bar, filters, tables, map, saved views and dialogs. Confirm a visible focus ring and no trap. | Automated only: Playwright checks the skip link, menu, visible focus outline and a keyboard walk through the Data door. A person has not done a full walkthrough. |
| 200% zoom | Browser zoom at 200% and a 320 CSS-pixel viewport. Check reflow, no page-level horizontal scroll, and no clipped text. | Automated only: Playwright checks no page-level horizontal scroll at 640 × 360 on 21 main screens, and at 320px on five routes. Browser zoom and every page are not checked by hand. |
| High contrast | Windows High Contrast and browser forced-colours mode. Check controls, status labels, charts and map markers. | Automated only: Axe contrast checks plus a Playwright forced-colours check on 21 main screens for visible content and focus outlines. Windows High Contrast and manual contrast review are not done. |
| Reduced motion | Set the operating-system reduced-motion preference. Check chart, map and menu motion. | Automated only: Playwright emulates reduced motion and confirms transitions and animations are off on key elements; CSS disables them globally. A person has not checked motion in each browser. |
| Non-text contrast | Check map markers, chart lines, focus rings and boundaries against WCAG 1.4.11. OpenStreetMap tiles are third-party content. | Not assessed |

## Known limits

- Axe and the focused browser checks do not test whether a page is understandable with a screen reader. The accessibility-tree label check does not replace a screen-reader walkthrough, which has not been done.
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

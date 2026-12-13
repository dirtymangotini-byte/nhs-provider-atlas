# Accessibility audit record

## Scope

This record covers the NHS Provider Atlas static site at version 1.13.0. It records automated evidence and the manual protocol that is still open. It is not a conformance certificate.

## Automated method

- Tool: axe-core through `@axe-core/playwright`.
- Tags: `wcag2a`, `wcag2aa`, `wcag21aa`, `wcag22aa`.
- Viewports: 390 × 844 and desktop.
- Command: `cd web && npx playwright test e2e/accessibility.spec.ts`.
- A violation fails the run. The route list is in `web/src/lib/accessibility.ts`.
- The latest automated run at 390px and 1024px reported zero automated A or AA violations.

The automated run covers 52 routes. Dynamic detail routes outside the list are not covered. They are a known gap, not a pass.

## Manual protocol

| Check | Method | Status |
| --- | --- | --- |
| Screen reader | NVDA with Firefox on Windows, and VoiceOver with Safari on macOS or iOS. Read the home page, Atlas map and text list, one trust page, one chart with its data table, My views, and the accessibility page. | Not done |
| Keyboard only | Tab, Shift+Tab, Enter and Space through the header, menu, scope bar, filters, tables, map, saved views and dialogs. Confirm a visible focus ring and no trap. | Automated only |
| 200% zoom | Browser zoom at 200% and a 320 CSS-pixel viewport. Check reflow, no page-level horizontal scroll, and no clipped text. | Automated only |
| High contrast | Windows High Contrast and browser forced-colours mode. Check controls, status labels, charts and map markers. | Not tested |
| Reduced motion | Set the operating-system reduced-motion preference. Check chart, map and menu motion. | Not tested |
| Non-text contrast | Check map markers, chart lines, focus rings and boundaries against WCAG 1.4.11. OpenStreetMap tiles are third-party content. | Not assessed |

## Known limits

- Axe does not test whether the page is understandable with a screen reader.
- The map is a canvas. Atlas providers have a text list. Every map interaction has not been shown to have a full text equivalent.
- OpenStreetMap basemap labels are outside this site's palette. Their non-text contrast is not assessed.
- No person has signed off a manual review. Do not claim full WCAG 2.2 AA conformance before that happens.

## Sign-off

| Role | Name | Date | Result |
| --- | --- | --- | --- |
| Tester |  |  |  |
| Reviewer |  |  |  |

A blank row means the check is not complete.

# Manual accessibility checklist (not yet completed)

Status: **open — no person has completed this checklist.** The automated axe,
reflow, keyboard and accessibility-tree checks in `docs/accessibility-audit.md`
do not replace this. Do not mark the site WCAG 2.2 AA conformant until a person
completes and signs this record.

## Who and what

- Tester: a person who uses a screen reader (NVDA with Firefox on Windows, or
  VoiceOver with Safari on macOS or iOS), plus one keyboard-only reviewer.
- Build: the live site or a local preview at 390 × 844 px and a desktop width.
- Time: about 60–75 minutes for the routes below.

## Routes and tasks

1. **Home and Data door:** reach the Atlas map, the text provider list and the
   Data door by keyboard only. Confirm focus is visible and no focus trap.
2. **Search:** `#/search`. Search for "waiting times", "CHPPD" and "deprivation".
   Confirm page, trust and measure results are announced with type and link.
3. **Waiting times:** `#/waiting-times`. Read the national summary, then the
   trust table and the ICB/region rollup table. Confirm the peer-median column
   and "not ranked" text are read in context. Download the recent-month and
   trust-table CSV files by keyboard.
4. **SHMI:** `#/site-outcomes`. Find a "Not published" site and confirm it is
   announced as missing, not zero.
5. **GP lists:** `#/gp-list-sizes`. Confirm the registered-list caveat is read
   before the resident-population comparison, and download both new CSV files.
6. **Deprivation map:** `#/deprivation`. Check the SVG map has a name and
   description, that the legend explains darker blue = more deprived, and that
   the tables below give the same information. Download the top-ten CSV.
7. **DSPT:** `#/dspt`. Read one 2025-26 status and one older-year status. Confirm
   the rollup table says older years are not a current pass or fail. Download
   the rollup CSV.
8. **Capacity staffing:** `#/capacity`. Find "Care home staffing, regional and
   England", read the caveat and download its CSV.
9. **Workforce CHPPD:** `#/workforce`. Open "Show all ... trusts", read the peer
   median column and the ICB/region rollups, and download both CSV files.
10. **Trust page:** `#/trusts/R0A` (or another trust). In "Published extracts",
    read the RTT peer median, download the RTT series CSV, read the CHPPD peer
    median and the GP resident-population context.
11. **Freshness and source health:** `#/freshness` and `#/source-health`. Find
    the "Public-gap extracts" table and confirm each rule, expected date, status
    and source link is announced.
12. **Accessibility page:** `#/accessibility`. Confirm the open manual items
    match this checklist and the audit record.

## Checks

| Check | Pass? | Notes |
| --- | --- | --- |
| Screen reader reads headings, tables, captions and links in order |  |  |
| Screen reader announces peer medians and rollups as atlas calculations, not official figures |  |  |
| Map has a text alternative and the table gives the same facts |  |  |
| 200% browser zoom and 320 px width: no clipped text or lost controls |  |  |
| Windows High Contrast: map points, CSV buttons, table borders and focus rings visible |  |  |
| Keyboard-only: every CSV button reachable and activate; downloads named clearly |  |  |
| No colour-only meaning (map has legend text and tables; deciles also in text) |  |  |
| No unexplained abbreviation or ranking claim on the new tables |  |  |

## Result and sign-off

- Result (pass / fails found):
- Fails found and where:
- Tester name:
- Date:
- Reviewer name and date:

A blank field means the check was not done. Add any fail to the Data gaps page
or issue list with the route and step.

# NHS staff personas and journeys: a product review of the Provider Atlas

Date: 28 December 2026
Reviewed: live site at https://dirtymangotini-byte.github.io/nhs-provider-atlas/ and the
repository at version 1.34.0 (`web/package.json`).
Live build date: 28 December 2026. Atlas index generated: 24 December 2026.
Published data run: 26 December 2026.

This review reads the current screens, routes and committed data. It does not change
app code. All figures quoted are from the atlas data files or from public NHS sources
named with a link. Where a figure cannot be computed or is not held, this review says so.

## 1. What this builds on

I found no earlier persona or product review document in `docs/`. I read these earlier
documents first and built on them:

- `docs/nhs-at-a-glance.md` — the national figures, periods and data limits.
- `docs/nhs-public-data.md` — the separate published data pipeline, its 5,866 datasets,
  per-trust extracts, joins and known gaps.
- `docs/data-watchlist.md` — three gaps that are unverified and not built: a monthly
  trust finance return, trust-level bank spend and provider-level care-home staffing.
- `docs/user-testing-guide.md` — phone user testing has not been run.
- `research/programme3-limits-2026-12.md` — limits for the 2026/27 programme pages.
- `README.md` and the page code for the routes used below.

`research/programme3-limits-2026-12.md` refers to a research note
`trust-needs-2026-12.md`. That note is not in this repository, so I could not read it.

This review does not repeat the accessibility audit. It notes where a persona is affected
by a known limit, such as a page that is national only.

## 2. How the atlas is put together today

The atlas is a static, hash-routed React site. Pages load committed JSON files. There is
no server, no login, no alerting and no live operational feed.

- **Entry page (`#/`)**: "Two doors into NHS provider data". Door 01 is **Data**
  (`#/data`): metrics, rankings, provider lookup, comparisons, one metric across
  providers and the published Oversight Framework league table. Door 02 is **Insights**
  (`#/insights`): time series and control charts, comparisons, similar trusts, system
  flow and bulk data. The page also has a provider/postcode lookup and a "Latest data"
  strip.
- **Older hub (`#/hub`)**: "Find the path for your role". It has four role cards:
  Trust CEO / ops director, ICB or region, National team / analyst, and Patient or GP.
  It is linked from the entry page as "earlier atlas views". It is not in the short
  primary menu.
- **Scope bar**: under the header. It shows a breadcrumb (England › region › ICB › trust
  › provider) and a search box. The scope is in the web address. Pages such as
  `#/triage`, `#/pressure`, `#/watch`, `#/systems`, `#/exceptions` and the trust list
  respond to it. Many programme pages and reference pages do not; they are England-wide
  or need their own filter.
- **Four-step working path**: Triage (`#/triage`) → Diagnose (`#/diagnose`) → Validate
  (`#/validate`) → Simulate (`#/simulate`). The selected trust travels in the address.
  The page `#/exceptions` also calls itself "Validate · step 3 · Exception queue", so
  there are two different "step 3" pages today.
- **Main data**: 202 provider records in the atlas index (the published Oversight
  Framework universe, tagged by provider type: acute, mental health and community,
  specialist and ambulance), 46 measures in the index, 36 ICBs and 7 regions. The
  index has 150 providers with a monthly pressure score and 176 in the watch list.
- **NHS Oversight Framework (NOF) published extract**: Q2 2026/27, published
  15 December 2026, 201 providers (133 acute, 58 mental health and community, 10
  ambulance). Six published quarters are held. These are NHS England's published
  segments and scores, copied from its quarterly CSV files.
- **2026/27 programme pages**: standards floors, corridor care, discharge flow, winter
  week, diagnostic tests, cancer standards, handover delays, segment changes, sickness
  and staff, money in one frame, estate backlog.
- **Published data**: a catalogue of 5,866 datasets and 5,361,338,261 rows across 12
  sources, with 30 provider-level tables loaded one trust at a time. The browser never
  loads the full 63.3 GB release.
- **Data honesty**: missing or suppressed values are shown as "not held" or "not
  published", never as zero. The atlas pressure index is the atlas's own calculation
  (0 to 16 from four measures), not NHS England's live OPEL status. Projections are
  naive and paths to standards are straight-line arithmetic.

### 2.1 Data vintage and limits that affect every persona

- On 28 December 2026 the site-wide notice says **12 of 17 datasets are overdue for
  refresh**. The freshness page lists 17 legacy datasets. Examples: serious mental
  illness data is from October 2023, diagnostic imaging from December 2025, employee
  sickness and staff survey figures are from their own published periods. The notice is
  honest, but it makes the atlas feel out of date on first open.
- Latest main months held: A&E November 2026; RTT October 2026; diagnostics October
  2026; cancer September 2026; bed occupancy and critical care November 2026. NHS
  England published October 2026 cancer waiting times on 17 December 2026, so the atlas
  is one month behind on cancer.
- The legacy **standards** page (`#/standards`) uses the older national standards: A&E
  92% within 4 hours, RTT 18-week 92%, cancer 62-day 85%, cancer 28-day 75%, Talking
  Therapies reliable recovery 50%, and diagnostics 6+ weeks 1%. The separate **2026/27
  floors** page (`#/standards-2027`) uses the new planning floors: A&E 82%, RTT 18-week
  65% (minimum) and 70% (target), cancer 62-day 80%, cancer 31-day 94% (shown as not
  held), diagnostics 6+ weeks 14%, and Category 2 ambulance response 25 minutes. Both
  are in the same build.
- Data is monthly or quarterly. There is no daily bed state and no live OPEL. There is
  no ward-level or specialty-level view in the curated pages. There is no patient-level
  data and no causal model.

### 2.2 Three data conflicts found in the current build

These are factual differences between pages in the same build. NHS staff will see them
and lose confidence if they are not fixed.

1. **Cancer 62-day, September 2026.**
   - `#/at-a-glance`, the trust measures and `#/standards` show England at **70.5%**
     (70.52 in the data) for the 62-day standard. For Manchester University NHS
     Foundation Trust (R0A) the trust measure shows **71.8%** for September 2026.
   - `#/cancer-standards` shows England at **78.5%** and R0A at **79.3%** for the same
     September 2026 period. The 28-day national figure is 76.4% on `#/at-a-glance`
     and 76.2% on `#/cancer-standards`.
   - The two pages do not explain the difference. It may come from different columns or
     pathway definitions in the provider workbook and the national series, but I could
     not verify the cause.

2. **Cancer 31-day, September 2026.**
   - `#/standards-2027` says the 31-day standard is **not held**, and shows no value.
   - `#/cancer-standards` shows a 31-day value for 133 providers, with England at
     **88.3%** and a provider median of 97.8%. For R0A it shows **42.9%**, against a
     provider median of 97.8%.
   - The two pages contradict each other.

3. **Diagnostics, October 2026.**
   - `#/diagnostics-tests` says "England was at **20.8%**" waiting 6+ weeks. Its
     "national" figures (1,722,219 waiting; 358,026 waiting 6+ weeks) are exactly the
     sum of its 152 trust rows.
   - `#/at-a-glance` shows **1,835,222** patients waiting and **20.4%** waiting 6+ weeks
     for October 2026. The NHS England October 2026 Diagnostic Waiting Times and
     Activity report says 381,700 patients (20.4%) waited 6+ weeks. The at-a-glance
     figure matches the published England figure.
   - The "England" label on `#/diagnostics-tests` is therefore misleading. The gap
     between the two sums is 23,674 six-week waits. I could not verify which providers
     account for it.

These conflicts are the highest-priority fix in section 9.

## 3. Personas at a glance

| Persona | Main question | Best current entry | Biggest gap |
| --- | --- | --- | --- |
| 1. Trust COO / director of performance | Where is my trust off the 2026/27 floors, and is the change real? | `#/trusts/<code>` and `#/trusts/<code>/brief` | Two target regimes; conflicting cancer figures; no RTT referral/activity balance |
| 2. Service or clinical director | Where is my specialty pathway blocked? | `#/insights/time-series` and `#/diagnostics-tests` | No specialty or treatment-function view |
| 3. Operational / bed manager | Where is flow blocked this week? | `#/diagnose`, `#/flow`, `#/winter-week`, `#/corridor-care` | Monthly snapshot, not daily; no ward or site bed state |
| 4. Trust data analyst / BI lead | Can I trace, reproduce and export every number? | `#/dictionary`, `#/downloads`, `#/published`, `#/signals` | No live API; conflicting pages; stale legacy datasets |
| 5. Matron / ward manager | How is my ward staffed and how safe is it? | `#/workforce`, `#/site-outcomes`, NOF provider page | No ward-level data; CQC site matching is very thin |
| 6. ICB / system performance lead | Which trusts need a conversation, and what does the average hide? | `#/pressure`, `#/systems`, `#/exceptions`, `#/nof/rankings` | Only 7 measures rolled up; scope misses programme pages; no ICB NOF score |
| 7. Clinical governance / QI lead | Where are the safety and quality risks, and what is real? | `#/site-outcomes`, `#/exceptions`, NOF domains, `#/published/fingertips` | No trust CQC rating; SHMI often suppressed; one month of safety incidents |

## 4. Persona 1: Trust chief operating officer or director of performance

### Who they are, their day and their accountability

A chief operating officer (COO) or director of performance is an executive at an NHS
trust or foundation trust. They are accountable for urgent and emergency care, elective
recovery, cancer pathways, diagnostics, bed capacity, discharge and operational
resilience. The director of performance also owns the trust's performance report and
its evidence for NHS England oversight.

A typical day starts with a flow and bed call. The afternoon may include an elective
recovery meeting, a cancer pathway board, a winter planning call and a review of the
board report. Each month they prepare for the trust board and the NHS England oversight
conversation. Each quarter they look at the NHS Oversight Framework (NOF) segment.

Their targets and accountability include:

- **A&E four-hour performance**: the national standard is 92% of patients seen within
  four hours ([NHS England A&E statistics](https://www.england.nhs.uk/statistics/statistical-work-areas/ae-waiting-times-and-activity/)).
  The 2026/27 planning floor is 82% by March 2027 (`#/standards-2027`).
- **12-hour waits from decision to admit** and waits over four hours from decision to
  admit. These are in the monthly A&E collection.
- **Ambulance handover delays**: handovers over 60 minutes count against the standard
  (as shown on `#/handover-delays`); the 2026/27 Category 2 response floor is 25
  minutes (`#/standards-2027`; [ambulance quality indicators](https://england.nhs.uk/statistics/ambulance-quality-indicators/)).
- **Referral to treatment (RTT) waiting times**: the old standard is 92% of incomplete
  pathways within 18 weeks ([NHS England RTT statistics](https://www.england.nhs.uk/statistics/statistical-work-areas/rtt-waiting-times)).
  The 2026/27 floors are 65% minimum and 70% target.
- **Cancer waits**: 62-day treatment (old standard 85%, 2026/27 floor 80%), 28-day
  faster diagnosis (old standard 75%, 2026/27 floor 80%) and 31-day treatment (2026/27
  floor 94%) ([NHS England cancer waiting times](https://www.england.nhs.uk/statistics/statistical-work-areas/cancer-waiting-times)).
- **Diagnostics**: patients waiting and the share waiting 6+ weeks ([NHS England
  diagnostic waiting times](https://www.england.nhs.uk/statistics/statistical-work-areas/diagnostics-waiting-times-and-activity/)).
- **Bed occupancy**: the atlas marks the 85% RCEM threshold, the 90% NICE NG94
  threshold and the 92% NHS England planning ceiling.
- **Discharge delays**: bed days lost and the late-discharge share ([NHS England
  discharge delays](https://www.england.nhs.uk/statistics/statistical-work-areas/discharge-delays-acute-data/)).
- **Corridor care**: the 2026/27 plan target is fewer than 2,000 episodes a day across
  England by March 2027 (`#/corridor-care`).
- **Elective operations cancelled at the last minute** and **theatre usage**: the
  atlas holds quarterly cancellations. NHS England's cancelled operations collection
  also reports total operating theatres ([cancelled elective operations](https://england.nhs.uk/statistics/cancelled-elective-operations/)).
  The atlas does not show theatre utilisation.
- **NHS Oversight Framework segment**: published quarterly by NHS England
  ([NHS Oversight Framework](https://www.england.nhs.uk/nhs-oversight-framework); [2026/27
  framework](https://www.england.nhs.uk/long-read/nhs-oversight-framework-2026-27)).
- **Finance, workforce and estate**: annual accounts, the June 2026 plan variance,
  staff sickness against the national ambition of about 4.1%, CHPPD and the estate
  backlog.

### What they ask, in their own words

- "Where is my trust off the 2026/27 floors, and by how much?"
- "Is the A&E drop last month a real change or normal noise?"
- "Where does the flow break first: handover, 12-hour waits, occupancy or discharge?"
- "If our occupancy and late discharges were at the regional median, what would that
  mean for 12-hour waits?"
- "Which trusts in my region look like us, and what did they do?"
- "What do I put in the board report this month that is defensible?"
- "Why does one page say our 62-day cancer performance is 71.8% and another say 79.3%?"
- "How are we doing against the 2026/27 floors, not last year's standards?"
- "Can I show the cost of delayed discharge in the flow case?"

### What they want on first open, and what they need next

**First open:** a single scorecard for their own trust. It should show each
accountability measure, the latest value and period, the target that applies in
2026/27, the gap, the recent direction and whether the latest move is beyond normal
variation. It should also show the NOF segment and the two or three biggest risks.

**Next:** the evidence behind each gap. That means the flow chain, the pathway data,
the peer comparison, the exception and data-quality gate, a what-if estimate and a
printable brief.

### Journey through the current atlas

| Step | Address | What they do and see today | Result |
| --- | --- | --- | --- |
| 1 | `#/trusts` | Search by trust name or ODS code. Filter by region, ICB or provider type. Sort by any metric. | Finds their trust quickly. Good. |
| 2 | `#/trusts/<code>` | Summary, Overview, Capacity, Flow and waiting, Pressure, Finance/workforce/estate, Every figure we hold. Bed occupancy bands (85/90/92), flow chain, peers, monthly pressure, cost of delayed discharge, path to the standard, published extracts (RTT median, SHMI, CHPPD, DSPT, GP lists), CQC location ratings, catchment and the 2026/27 programme block. | Strong one-page trust record with sources, CSV buttons and "Cite" evidence buttons. Good. |
| 3 | `#/trusts/<code>/brief` | Print-ready brief: what moved, latest/previous/same month last year for every measure, the three biggest movers, 2026/27 programme figures. | Good for a board or performance meeting. |
| 4 | `#/triage` then `#/diagnose?trust=<code>` | With region or ICB scope set in the scope bar, rank trusts by the atlas pressure index. Open a row and carry the trust to Diagnose: flow chain (handover hours per handover, 12-hour waits per 1,000 attendances, occupancy, NCTR bed days per 1,000), local care capacity and coupling test. | Good for a first reading of where to look. The pressure index is an atlas index, not an NHS England measure. |
| 5 | `#/flow` and `#/flowchain?trust=<code>` | Seven flow stages with a month slider; four-stage flow chain against acute peer medians; "first breach" label. | Useful for the flow narrative. |
| 6 | `#/exceptions` → tier "Trust board" | Ranked exception queue with hard gates, held rows, corrected flags (Benjamini-Hochberg) and caveats. Another step 3 page: "Check the data before you act". | Useful for "is this real?" It is not the same page as `#/validate`. |
| 7 | `#/simulate?trust=<code>` | What-if estimates at the England, regional and ICB median; indicators at or near a ceiling. | Useful arithmetic, but it is not a forecast. The page says so. |
| 8 | `#/nof/providers/<code>` | Published NOF position for Q2 2026/27: segment, six domains, history, every published metric with score, threshold and source. | Strong official oversight context. |
| 9 | `#/standards` and `#/standards-2027` | Two separate target tables. The first ranks trusts against the old 92/85 standards with a straight-line path. The second picks one 2026/27 floor at a time and ranks trusts by gap, months left and monthly need. | Confusing. The trust page's "Path to the standard" uses the older standards. |
| 10 | `#/corridor-care`, `#/discharge-flow`, `#/handover-delays`, `#/winter-week` | 2026/27 programme pages with trust tables, source and limits. | Good evidence, but each is a separate page and most do not use the scope bar. |

### Where they hit walls or get confused

- **No single 2026/27 floor scorecard for their trust.** `#/standards-2027` shows one
  floor at a time across all trusts. The trust page shows the older standards under
  "Path to the standard". The COO has to visit the page seven times and pick the trust
  out of each table.
- **The two cancer figures and the 31-day contradiction.** See section 2.2. This is
  unacceptable for a board paper.
- **No RTT demand or activity balance.** The trust page holds the waiting list, the
  18-week share and the 52-week share, but the curated index does not show new RTT
  referrals received or completed pathways. The COO cannot tell from the atlas whether
  the list fell because activity rose or because referrals fell.
- **No specialty or service view.** RTT, cancer and diagnostics are trust totals. The
  RTT median series uses the Total treatment function row. A service-level problem is
  not visible.
- **No daily or live operational data.** The atlas is monthly; the pressure index is
  explicitly not live OPEL. It cannot replace the morning bed state.
- **No reasons for delay.** `#/discharge-flow` says days from discharge-ready to
  discharge, the share out by day 7 and the reason-for-delay breakdown are not held.
- **No monthly trust finance return, no bank spend by trust and no theatre
  utilisation.** The data watchlist records the first two as not published as open
  trust-level datasets. I did not find a public trust-level theatre utilisation dataset
  during this review.
- **The pressure index can be mistaken for an official score.** It appears in rankings
  and on the trust page. The caveat is present, but it is easy to copy the 0-16 score
  into a board slide without the caveat.
- **A trust brief does not include the 2026/27 floors or the NOF segment at the top.**
  The brief focuses on latest/previous/year-ago and programme figures. The COO must
  assemble the floors and the NOF position from other pages.
- **Several overlapping pages look similar.** `#/pressure` and `#/triage`;
  `#/standards` and `#/standards-2027`; `#/validate` and `#/exceptions`;
  `#/watch` and `#/watchlist`. The user has to learn which one is current.

### How the atlas supports their work and performance improvement

The atlas is a diagnostic and benchmarking tool, not a causal model. Used with local
operational data, it supports these decisions:

- **Set the monthly performance review agenda.** Start at the trust page and the brief.
  Use `#/exceptions` to separate a real signal from noise. Do not escalate a measure
  that fails the hard gate or loses significance after correction. That protects
  management time and avoids chasing random variation.
- **Make the flow case with a specific first breach.** `#/diagnose?trust=<code>` and
  `#/flowchain` label the first stage above the acute median. If the first breach is
  occupancy or NCTR bed days, the action is a discharge and bed-base plan. If it is
  handover, the action is an ambulance handover plan. The atlas gives the evidence for
  that choice.
- **Quantify peer headroom.** `#/simulate` shows what an outcome would be at the
  England, regional or ICB median, using the published month. It is arithmetic, not a
  forecast. It helps size a conversation: for example, "at the regional median
  occupancy, our 12-hour waits would be X". It does not prove that changing occupancy
  will produce X.
- **Use the 2026/27 floors to set the monthly ask.** `#/standards-2027` gives the gap,
  months left and monthly improvement needed for one trust on one floor. This is the
  right arithmetic for a recovery plan. It must be read with the source month and the
  straight-line caveat.
- **Prepare the board and oversight conversation.** The printable brief, the NOF
  provider page with the six published domains, and the CSV and "Cite" buttons make a
  sourced pack. The NOF page shows which domain (access, effectiveness, experience,
  safety, finance, people) drives the published segment. That helps align the
  improvement plan to the oversight conversation.
- **Show the cost of delay with the published assumption.** The trust page and
  `#/discharge-flow` use £562 a bed day, the NHS England estimate used by the National
  Audit Office. The NAO context is 408,350 bed days lost in April 2026 (14.7% of all
  bed days) and about £2 billion from August 2025 to April 2026. The figure is an
  estimate, not a trust accounting cost.
- **Track the 2026/27 programme.** Corridor care, handover delays and winter week give
  specific, period-stamped evidence for urgent and emergency care plans. For example,
  corridor care is 2,895.4 emergency department episodes a day in England in November
  2026, with 125 trusts reporting and 28 at zero. The target is fewer than 2,000 a day
  by March 2027.

### Not available today for this role

- Specialty-level RTT, cancer and diagnostic waits.
- RTT referrals received and completed pathways in the curated pages.
- Theatre utilisation and specialty-level theatre data.
- Daily bed state, live OPEL and site-level occupancy.
- Reasons for discharge delay and days from ready to discharge.
- Monthly trust finance return and trust-level bank spend.
- A single trust scorecard against all 2026/27 floors.

## 5. Persona 2: Service or clinical director for a specialty

### Who they are, their day and their accountability

A clinical director or service director leads a specialty (for example cardiology,
respiratory medicine, colorectal surgery, oncology or imaging). They are usually a
consultant or senior clinician with management sessions. Their week includes clinics,
theatre or procedure lists, multidisciplinary team meetings, waiting-list reviews,
incident and mortality reviews, and a monthly service performance meeting with the
divisional triumvirate.

They are accountable for access and quality in their service: RTT waits for their
patients, the 52-week position, cancer pathway waits, diagnostic waits, cancelled
operations, length of stay, readmissions, mortality and patient experience. The trust
board holds the overall numbers, but the clinical director has to turn them into
service actions.

Relevant NHS measures and sources:

- **RTT 18-week and 52-week waits** for the trust and, in the service, for the
  specialty or treatment function
  ([NHS England RTT statistics](https://www.england.nhs.uk/statistics/statistical-work-areas/rtt-waiting-times)).
  The source workbooks hold treatment function rows; the atlas trust median uses the
  Total treatment function row only.
- **Cancer standards**: 28-day faster diagnosis, 31-day treatment and 62-day referral
  to treatment ([NHS England cancer waiting times](https://www.england.nhs.uk/statistics/statistical-work-areas/cancer-waiting-times)).
- **Diagnostic tests and waits**: 15 DM01 test types and the share waiting 6+ weeks
  ([NHS England diagnostic waiting times](https://www.england.nhs.uk/statistics/statistical-work-areas/diagnostics-waiting-times-and-activity/)).
  The 2026/27 floor is 14% waiting 6+ weeks.
- **Cancelled elective operations** (quarterly) and **operating theatres**
  ([NHS England cancelled elective operations](https://england.nhs.uk/statistics/cancelled-elective-operations/)).
  The atlas holds cancellations, not theatre utilisation.
- **Mortality and quality**: SHMI at site level
  ([NHS England Digital SHMI](https://digital.nhs.uk/shmi)), NOF effectiveness,
  experience and safety domains, and CQC inpatient survey results inside the NOF
  published extract.
- **Patient experience**: the CQC national patient survey programme and the Friends and
  Family Test ([NHS England patient and staff surveys](https://www.england.nhs.uk/statistics/statistical-work-areas/patient-surveys)).
  The atlas does not hold the Friends and Family Test.

### What they ask, in their own words

- "How many of my patients are waiting over 18 weeks and over 52 weeks?"
- "Which diagnostic test is blocking the pathway for my patients?"
- "Which of the 15 tests accounts for most of our six-week breaches?"
- "Is the rise in our 62-day breaches last month a real signal or noise?"
- "Which trusts like mine are getting better on cancer waits, and who can I ring?"
- "How does our trust compare with the ICB, region and England on 62-day and
  diagnostics?"
- "What is the monthly change needed to reach the 2026/27 cancer floor?"
- "What are the waits for my specialty, not the whole trust?"

### What they want on first open, and what they need next

**First open:** the trust position on their pathway measures, with the latest month,
the direction, and the straight-line monthly change needed. They want a test-level and
pathway-level split if it exists.

**Next:** a peer conversation, a service-level trend that separates real change from
noise, and evidence they can cite in a business case for clinic, theatre or diagnostic
capacity.

### Journey through the current atlas

| Step | Address | What they do and see today | Result |
| --- | --- | --- | --- |
| 1 | `#/trusts` → `#/trusts/<code>` | Open the trust page. Use the section index to jump to "Flow and waiting", "Every figure we hold" and "Published extracts". See the RTT median series, 92nd percentile, waiting list and 18-week share. | Good trust-level view. Not specialty-level. |
| 2 | `#/insights/time-series?trust=<code>&measure=<key>` | Pick a trust and a measure. See an SPC (statistical process control) chart with a mean, control limits and Making Data Count signals. Measures without enough points are named. | Good for checking whether a change is real. |
| 3 | `#/signals/<trust>/<measure>` and `#/exceptions` | See signal flags by rule set (MDC, Anhoj, IHI), estimator sensitivity and the multiple-testing correction. The exception queue shows ranked and held rows with the hard gate named. | Strong statistical honesty. Useful before a governance meeting. |
| 4 | `#/diagnostics-tests` | Choose a trust, see the 15 DM01 tests, the trust's share of the six-week gap and the "biggest test". Rank trusts for one test. | Very relevant. It shows where the six-week breach count sits, not why. |
| 5 | `#/cancer-standards` | Three cancer standards side by side for September 2026, with each trust's floor, gap and national row. | Useful layout. But the 62-day and 31-day figures conflict with other pages and the month is one behind the published release. |
| 6 | `#/insights/comparisons?trust=<code>` | Compare the trust with its peer group, ICB, region and England on the measures held. Shows the gap, the rank and the peer definition. | Good for a service conversation. Only measures in the systems rollup are available. |
| 7 | `#/insights/similar?trust=<code>` | Group acute trusts by the pattern of their figures and show the 10 nearest trusts. Non-acute trusts are named as left out. | Good for finding peer trusts to call. Acute only. |
| 8 | `#/waiting-times` and `#/standards-2027` | National RTT median series from April 2007 to October 2026 (median 12.1 weeks and 92nd percentile 37.9 weeks). The 2026/27 floors page shows the gap, months left and monthly need. | Good for context. No specialty breakdown. |

### Where they hit walls or get confused

- **No specialty or treatment-function split.** The trust page, `#/waiting-times` and
  the RTT median series are trust totals. The RTT source has treatment function rows,
  but the atlas does not present them. Cancer waits are trust totals. Diagnostics are
  by test type at trust level, which is useful, but not by specialty or patient group.
- **No cancer figures for October 2026.** The atlas holds September 2026. NHS England
  published October 2026 on 17 December 2026.
- **Conflicting cancer numbers.** The same trust and month show different 62-day and
  31-day values on different pages (section 2.2). A clinical director cannot take these
  into a service review.
- **No theatre utilisation or list data.** The atlas holds cancelled operations only.
  It cannot show whether theatre capacity is used well or whether a list was cancelled
  because of bed pressure, staffing or kit.
- **No length of stay, readmission, specialty mortality or specialty patient
  experience.** SHMI is site-level, not specialty-level, and 620 of 816 sites are
  suppressed. Falls, pressure ulcers, infections and never events are not on the trust
  page. CQC inpatient survey results appear only inside the NOF published extract.
- **No outpatient first-versus-follow-up split.** The research note says the data
  check found no open trust-level first/follow-up wait split, so this was not built.
- **No referral demand.** The atlas shows the waiting list, not new referrals or
  completed pathways. It cannot show whether the service is failing to keep up or
  receiving more referrals.
- **The 2026/27 floors are not linked from the trust page's "Path to the standard".**
  That section uses the older 92/85 standards.

### How the atlas supports their work and performance improvement

- **Find the diagnostic bottleneck with the data held.** `#/diagnostics-tests` shows
  which of the 15 tests accounts for the largest share of the trust's six-week
  breaches. That is a direct basis for a capacity discussion with imaging or
  physiology. It does not show clinical priority or the cause of the wait.
- **Check whether a change is real before changing the service.** Use
  `#/insights/time-series` and `#/signals` to see special-cause signals and whether
  they survive the alternative rule sets. Use `#/exceptions` to see whether a row is
  held by the data-quality gate. This stops a service changing clinic templates or
  theatre lists in response to normal variation.
- **Benchmark with peers and the system.** `#/insights/comparisons` gives the trust's
  gap and rank against peer group, ICB, region and England. `#/insights/similar`
  gives 10 acute trusts with a similar pattern. Use that list to ask how another
  service manages the same pathway.
- **Frame a recovery plan.** `#/standards-2027` and the standards page show the gap and
  the monthly change needed, with a straight-line caveat. For example, the 2026/27
  cancer 62-day floor is 80% (not the old 85% standard). The service can see the
  arithmetic that a recovery plan must close.
- **Build a governed case with the NOF domains.** The NOF provider page shows the
  published effectiveness and experience domains and their metrics. This links the
  service's access problem to the trust's oversight position.
- **Use the trust brief for the service review.** The printable brief gives latest,
  previous and same month last year for every measure held. Add the test-level
  diagnostic table and the SPC signal. This is a consistent, sourced pack.
- **Know the limit.** The atlas can show a service-level conversation starter at trust
  level. It cannot prove that a change in one part of the pathway caused a change in
  the standard. It cannot replace local specialty data.

### Not available today for this role

- Specialty or treatment-function RTT waits and the 52-week count.
- Specialty-level cancer pathway waits and diagnostic waits.
- Outpatient first/follow-up waits.
- Theatre utilisation, list utilisation and specialty-level cancellation reasons.
- Length of stay, readmission and specialty-level mortality.
- Patient experience by service or ward.
- Referral demand and activity balance.

## 6. Persona 3: Operational manager, site manager or bed manager

### Who they are, their day and their accountability

An operational manager, site manager or bed manager works on the ground in a trust.
They run the daily bed and flow picture, escalation calls, discharge coordination,
outlier moves and ambulance handover. In winter they manage surge, flu and norovirus
pressure. A matron may hold the same operational role out of hours.

They are accountable for the safe flow of patients through the hospital day by day:
bed occupancy, stranded patients, discharge by the ready date, 12-hour waits, corridor
care, ambulance handover, cancelled operations and escalation. Their targets include
the A&E four-hour standard, 12-hour waits, bed occupancy thresholds (85% RCEM, 90%
NICE NG94, 92% NHS England planning ceiling), ambulance handover (the 60-minute count
is the standard on the atlas page), delayed discharges and the 2026/27 corridor care
plan target.

### What they ask, in their own words

- "Are we over 92% occupancy, and which wards are blocked?"
- "How many patients are waiting for a bed, and how many have waited over 12 hours?"
- "Where does the flow break first this month?"
- "How many bed days did we lose to delay, and what is that in money?"
- "How does our corridor care compare with the England average and our group?"
- "Is this week worse than the same week last winter?"
- "How many ambulance handovers waited over 60 minutes?"
- "How many beds are closed for infection, and can I see that in the score?"

### What they want on first open, and what they need next

**First open:** their trust's current operational picture in one place: occupancy,
12-hour waits, handover delays, corridor care, delayed discharge and the first flow
breach. They want it with the month and source visible.

**Next:** the weekly and seasonal comparison, the local care capacity that affects
discharge, and a what-if at peer median. They need to know which stage to take to the
daily or weekly flow meeting.

### Journey through the current atlas

| Step | Address | What they do and see today | Result |
| --- | --- | --- | --- |
| 1 | `#/pressure` with the scope bar set to their region, ICB or trust | Pressure league table, ranked by the atlas pressure index (A&E 4-hour, 12-hour share, bed occupancy and late-discharge share, each 0-4, total out of 16). Shows the bands and whether each band is a published threshold or an atlas choice. | Good first ranking. The index is the atlas's, not live OPEL. |
| 2 | `#/triage` → `#/diagnose?trust=<code>` | Pick a trust and see the four-stage flow chain against the acute median: handover hours per handover, 12-hour waits per 1,000 attendances, occupancy, NCTR bed days per 1,000. Also local care capacity: GP practices per 100,000 and care-home beds per 1,000 people aged 75+, against peer medians. | Good. The first-breach label is useful for the flow meeting. |
| 3 | `#/flow` and `#/flowchain` | Seven flow stages in patient time order with a month slider, plus a sentence naming the apparent block. Four-stage flow chain with trust, ICB and region scope. | Good for a monthly narrative. Not daily. |
| 4 | `#/winter-week` | One week (ending 6 December 2026) against the same week last year and a three-year range: occupancy, flu, norovirus and discharges. Trust table, sorted by the selected measure. | Good seasonal comparison. One week only. |
| 5 | `#/corridor-care` | November 2026 monthly average per day by trust: emergency department episodes a day, ward patients a day, group A to D. England average 2,895.4 episodes a day; 125 trusts reporting; 28 at zero; target fewer than 2,000 a day by March 2027. | Good and current. Experimental statistics; group assignments are from October. |
| 6 | `#/discharge-flow` | October 2026: bed days lost, delayed share and estimated cost at £562 a bed day. The NAO context is on the page. | Good for the money argument. Reasons for delay and days ready to discharge are not held. |
| 7 | `#/handover-delays` | Handover counts for the two weeks to 6 December 2026: 14,243 handovers, 1,873 over 60 minutes (13.2%), 4,907 over 30 minutes. | Good for an ambulance handover conversation. Not by site. |
| 8 | `#/trusts/<code>` | "Capacity" and "Bed occupancy" sections show the 85/90/92 bands and the count of months above 92% in the last 12. "Cost of delayed discharge" shows bed days and £ estimate. | Good trust context. |

### Where they hit walls or get confused

- **It is not a daily tool.** Data is monthly, except winter week and handover, which
  are weekly snapshots. There is no live bed state, no live OPEL, no daily discharge
  list and no ward view.
- **No site-level or ward-level flow.** Bed occupancy is trust-level general and acute
  beds. A bed manager works across sites and wards. The atlas cannot show which site or
  ward is blocked.
- **Beds closed for infection are left out of the pressure score.** The page explains
  why: the bed availability series repeats rows and cannot be reconciled with beds
  available. Winter week shows norovirus beds closed, but not by ward and not in the
  pressure score.
- **Reasons for delay and the discharge day distribution are not held.** The discharge
  flow page says so. A bed manager cannot use it to see whether the block is a care
  home bed, a package of care, transport or a family issue.
- **The monthly corridor care group is not a performance group.** Group A to D is the
  October 2026 assignment from the plan. The November data is shown beside it. A user
  may assume the group reflects November performance. The page says it does not.
- **Programme pages do not use the scope bar.** For example, `#/winter-week`,
  `#/corridor-care`, `#/discharge-flow` and `#/handover-delays` are not filtered by the
  top scope. The operational manager must find their trust in each table.
- **The pressure score is easy to mistake for an official escalation level.** The
  caveat is on the page, but the number looks like a score. It is not OPEL.
- **No staffing or bed availability in real time.** The atlas holds workforce and
  CHPPD at trust level, not the current shift roster. It cannot tell the operational
  manager whether a ward can take a patient today.

### How the atlas supports their work and performance improvement

- **Use it before the weekly flow meeting, not in place of the daily bed call.** Take
  the trust page and `#/diagnose`. Name the first breach and the local capacity
  context. This makes the meeting focus on the stage that is blocking.
- **Track corridor care against the national plan.** `#/corridor-care` gives the
  trust's monthly average per day, the England average (2,895.4 in November 2026) and
  the 2026/27 target (fewer than 2,000 a day by March 2027). The trust can see its
  distance from the target. The page also warns that a count is an episode, not a
  person, and that a day with no report is not zero.
- **Make the delayed discharge case.** `#/discharge-flow` gives the published bed days
  lost and an estimate at £562 a bed day, with the NAO context. This supports a
  business case for discharge support, care home capacity or a "home first" team. The
  cost is an estimate, not a ledger figure.
- **Prepare for winter.** `#/winter-week` compares this week with the same week in
  2023, 2024 and 2025. For example, England occupancy was 94.9% in the week to
  6 December 2026, against 94.5% in the same week last year; flu patients were 5,566.6
  against 2,550.6. Use the range to set the escalation trigger and the flu surge plan.
  The page warns the week is a snapshot and not a trend.
- **Use the handover page for the ambulance conversation.** The 60-minute count is the
  standard, and the page gives over-30 and over-60 counts and the mean. It does not
  show site-level handover.
- **Size the flow gap with `#/simulate`.** It shows the arithmetic at the England,
  regional and ICB median. This is useful for a "what if" conversation about
  discharge and bed base. It is not a forecast, and the page warns that clinical
  review is needed before acting.

### Not available today for this role

- Live or daily bed state, ward occupancy and site-level escalation.
- Daily OPEL or the trust's own escalation level.
- Reasons for discharge delay, days from ready to discharge and discharge by day 7.
- Ward and site staffing.
- Beds closed for infection in the pressure score.
- Site-level ambulance handover.

## 7. Persona 4: Trust data analyst or BI lead

### Who they are, their day and their accountability

A data analyst or business intelligence (BI) lead in a trust answers queries from the
board, performance and clinical teams, checks figures before submission to NHS
England, builds dashboards and validates FOI or board papers. They know the
definitions and they have to be able to defend every number.

They are accountable for data quality, timeliness, definitions and reproducibility.
They support every other persona in this review. They also own the trust's data
submissions, data security and protection toolkit (DSPT) status and the audit trail
for published returns.

Relevant obligations and sources:

- **Definitions and series**: NHS England statistical work areas
  ([statistical work areas](https://www.england.nhs.uk/statistics/statistical-work-areas/)), RTT guidance
  ([RTT user guidance](https://www.england.nhs.uk/statistics/statistical-work-areas/rtt-waiting-times/rtt-statistics-user-guidance)),
  A&E, cancer, diagnostics, bed occupancy, ambulance quality indicators and discharge
  delays.
- **NHS Oversight Framework**: the published quarterly CSV files and metadata
  ([Q2 2026/27 metadata](https://www.england.nhs.uk/long-read/nhs-oversight-framework-csv-metadata-file); [2026/27 framework](https://www.england.nhs.uk/long-read/nhs-oversight-framework-2026-27)).
- **DSPT**: the annual Data Security and Protection Toolkit self-assessment. The atlas
  holds the NHS England organisation search export. An older year is not a current
  pass or fail.
- **Data quality**: the atlas's own freshness page, source health, gaps and manifest.

### What they ask, in their own words

- "Where does this number come from, and what are its numerator, denominator, period
  and definition?"
- "Why do two pages show different cancer and diagnostic numbers for the same month?"
- "Is this change a real signal, and which rule set says so?"
- "Can I download the exact rows with the source, period and caveat?"
- "What is not held, suppressed or stale? Do not show me a zero for missing data."
- "Is the Oversight Framework metric the published score, or did the atlas derive it?"
- "Can I call this from an API, or must I use the static JSON and CSV?"
- "Which data is overdue, and by how many days?"

### What they want on first open, and what they need next

**First open:** a trustworthy data catalogue with period, source, definition,
denominator, suppression and caveat for every measure. They want a clear split between
official published values and atlas calculations.

**Next:** machine-readable downloads, a stable identifier for each metric, a change log
and a routine freshness check. They also want conflicts resolved before they build a
report on top.

### Journey through the current atlas

| Step | Address | What they do and see today | Result |
| --- | --- | --- | --- |
| 1 | `#/data`, `#/data/find`, `#/data/metric`, `#/data/compare` | Data door: find a provider profile, compare providers, follow one metric across every provider (11,774 metrics across 30 provider-level published tables, plus curated measures), see the map, ranking and breakdowns. | Strong data access. Good for "one metric across providers". |
| 2 | `#/dictionary`, `#/manifest`, `#/metrics`, `#/sources`, `#/data/sources` | Metric dictionary, manifest and source records; measure definitions with numerator, denominator, period, source and caveat in the manifest and metrics files. | Good provenance. Some pages overlap and use different names. |
| 3 | `#/downloads`, `#/data/bulk`, `#/insights/bulk` | Downloads page lists every dataset used by the site with source URL, licence, period range and a CSV of the figures the site holds. Bulk pages show the new public data. | Good for CSV. There is no single full data extract and no hosted API. |
| 4 | `#/published` | Catalogue of 5,866 datasets from the published pipeline, with rows, periods, source links, classification, parsing rule and reason where it is not a trust metric. | Very thorough. Large and hard to scan; it is a catalogue, not a report. |
| 5 | `#/signals`, `#/exceptions`, `#/validate`, `#/coupling` | SPC signals and the exception queue show the statistical rules (MDC, Anhoj, IHI), estimator sensitivity, the hard gates and the Benjamini-Hochberg correction. The coupling page tests whether two measures are linked, with limits. | Strong methods transparency. |
| 6 | `#/freshness`, `#/source-health`, `#/gaps`, `#/statistics` | Freshness shows the latest month, release rule, expected next date and days since. Source health and the gaps page show unparsed or rejected work areas. | Honest. But 12 of 17 are overdue on the live site. |
| 7 | `#/api` | Static JSON file list and examples. The page states that no API server is hosted. | Clear, but not a query service. |
| 8 | `#/dictionary` and `#/manifest` | Definition and checksum records. | Useful for audit. The conflicting figures and the multi-page duplication make reconciliation work. |

### Where they hit walls or get confused

- **Three unreconciled conflicts in the current build.** Cancer 62-day, the 31-day
  "not held" contradiction, and the diagnostics "England" label (section 2.2). A BI
  lead must fix these before the atlas can be a source for board reports.
- **Overlapping, similar pages.** Two doors, `#/hub`, "more views", many similarly
  named pages. The same measure can appear on `#/at-a-glance`, `#/standards`,
  `#/standards-2027`, `#/trusts/<code>`, the 2026/27 programme pages, the published
  pages and the trust brief. Each has its own period and sometimes its own definition.
  This is a maintenance risk as well as a user problem.
- **Legacy standards and 2026/27 floors share the site without one index.** A report
  can quote the wrong target.
- **NOF published metrics are not all verified.** The published extract holds 154
  published metric codes. The atlas verifies 3 derived codes and lists 151 as not
  verified: 46 score codes (the 2026/27 scoring rule is not published), 32 summary or
  domain transforms, 34 codes whose inputs are not built and 39 base codes not compared
  or from an earlier period. The published scores and segments are copied from NHS
  England. The atlas's own metric rules are from the 2025/26 technical specification
  because no 2026/27 specification was found on england.nhs.uk as of 20 December 2026.
  That needs a clear badge on every rule.
- **The static API is a set of JSON files, not a query endpoint.** There is no
  server-side filter, no authentication, no pagination API and no push notification.
- **Staleness is real.** The freshness page lists serious mental illness data at
  October 2023 (1,138 days since the month ended), diagnostic imaging at December
  2025 (346 days), and 12 of 17 legacy datasets flagged overdue. The banner is
  accurate, but it affects confidence.
- **Some "not held" items are not obvious on the trust page.** The two clearly greyed
  measures are emergency admissions as a share of all admissions and patients who left
  without being seen. Other missing items are spread across pages and notes.
- **There is no data quality dashboard for the trust's own returns.** DSPT is held,
  but not submission completeness, validation errors or local data quality.

### How the atlas supports their work and performance improvement

- **Use it as a triangulation layer and citation bank.** The CSV buttons, "Cite"
  evidence buttons, source URLs, periods and caveats make it easy to cite a figure in
  a board paper. Every chart page carries the source and method.
- **Use `#/exceptions` and `#/signals` for "is this real?".** The gating rules and
  multiple-testing correction are explicit. A BI lead can show why a flagged row is
  held and not act on it. That reduces wasted effort and false alarms.
- **Use the published data layer for deep queries.** `#/data/metric` has 11,774
  provider metrics across 30 published tables. `#/published` lists 5,866 datasets.
  The data door profiles let an analyst find a provider and see all metrics held,
  grouped by theme, with gaps stated.
- **Use the dictionary, manifest and freshness records for audit.** They record
  source, period and checksums. The `#/api` page states what can be fetched as static
  JSON. This helps build a reproducible report.
- **Use the gap register in conversations with NHS England and vendors.** It names
  what is not held, such as monthly trust finance return, trust bank spend,
  provider-level care-home staffing, emergency admissions share and left without being
  seen. It stops the team promising a figure the atlas cannot support.
- **Use the methods pages for governance.** SPC rules, occupancy bands, the pressure
  index, projections, the straight-line path and the delayed-discharge cost all state
  their assumptions.
- **A specific decision:** before any board report, run the measure through the pages
  that hold it and compare the period and definition. Until the conflicts in section
  2.2 are fixed, do not quote cancer or diagnostic England figures from
  `#/cancer-standards` or `#/diagnostics-tests` without the source workbook.

### Not available today for this role

- A hosted API or bulk database query service.
- A single reconciled view of each measure across all pages.
- A clear "official vs atlas calculation" badge on every rule and value.
- Trust-level data quality, submission completeness or validation error data.
- A full, unified download of the curated measures with a stable data model.
- Real-time refresh from the source files.

## 8. Persona 5: Matron or ward manager

### Who they are, their day and their accountability

A matron or ward manager leads a ward or a group of wards. They run a safety huddle,
check nurse staffing and fill rates, manage discharges and bed capacity on the ward,
plan the roster, manage sickness and vacancies, support staff and respond to incidents
and complaints. They report to the divisional nurse or general manager and to the
quality committee.

They are accountable for safe, effective and compassionate care on the ward. Relevant
measures include nurse staffing and care hours per patient day (CHPPD), staff sickness,
the NHS Staff Survey, patient experience (Friends and Family Test and CQC surveys),
CQC ratings for the location, patient safety incidents and harm, and site mortality
(SHMI). Many of these are not held at ward level in the public data.

### What they ask, in their own words

- "How many care hours per patient day does my ward have, and how does that compare
  with similar wards?"
- "What is our sickness rate, and how does it compare with the trust and the 4.1%
  ambition?"
- "What did staff say in the survey about engagement, advocacy and raising concerns?"
- "What is the site's SHMI, and what are the suppressed values?"
- "What did the CQC say about our locations, and when was the last rating?"
- "What are our patient safety incident numbers and harm incidents?"
- "Where are the patient experience scores for my ward?"
- "Which wards are short of staff today?"

### What they want on first open, and what they need next

**First open:** their own ward or site, not the trust average. They want staffing,
sickness, safety and patient experience at the level where they manage.

**Next:** peer ward comparison, trends, and a route into local incident and staffing
data.

### Journey through the current atlas

| Step | Address | What they do and see today | Result |
| --- | --- | --- | --- |
| 1 | `#/workforce` | Provider type defaults to acute. Table of staff in post (FTE, June 2026), headcount, change in FTE, sickness (July 2026) against region and England, A&E and imaging activity per 1,000 FTE, and "activity per person". CHPPD section with the September 2026 trust values and peer medians. | Useful trust-level context. No ward view. The CHPPD median (8.98 hours) is an atlas calculation, not an official England figure. |
| 2 | `#/trusts/<code>` → "Published extracts" | CHPPD overall, registered nurses and midwives, healthcare support workers and AHPs, with the peer median. | Trust-level only. |
| 3 | `#/staff` | July 2026 sickness absence for each trust against the national ambition of about 4.1%. England is at 5.5% in July 2026. Four scored staff survey measures from 2025 (staff engagement, staff advocacy, raising concerns, and education and training) with medians. | Useful trust-level view. No ward or staff group split. |
| 4 | `#/site-outcomes` | SHMI site-level extract, August 2025 to July 2026: 816 sites, 196 with a value, 620 suppressed. | Site-level, not ward. Most sites are suppressed. The page explains the threshold. |
| 5 | `#/nof/providers/<code>` | Six published NOF domains, including Patient safety, People and Experience of care. Metrics include the CQC inpatient survey satisfaction rate and NHS staff survey sub-scores where held. | Good trust-level oversight context. Not ward-level. |
| 6 | `#/trusts/<code>` → "CQC location ratings" | Counts matched CQC locations by rating, with a caveat that CQC rates locations, not the trust. | Very thin match. For R0A only 2 of 244 sites match by ODS site code. Across the 202 files, 293 of 40,255 sites match and 58 provider records have none. |
| 7 | `#/trusts/<code>` → "Every figure we hold" | Patient safety incidents for July 2026 (reported incidents, moderate/severe/fatal harm incidents, median days to report), plus maternity deliveries and other measures. | One month of safety counts. No rate, no ward, no never events. |
| 8 | `#/capacity`, `#/catchments`, `#/community` | Local care-home and GP capacity, catchment population and deprivation, community provider counts. | Context for discharge and population need. Not ward staffing. |

### Where they hit walls or get confused

- **No ward-level data at all.** Ward-level CHPPD is published by NHS England (the
  CHPPD data page links a ward-level workbook for September 2026:
  [CHPPD data](https://www.england.nhs.uk/publication/care-hours-per-patient-day-chppd-data)),
  but the atlas loads the trust-level workbook only. The matron cannot answer the most
  important question on this page.
- **No nurse staffing fill rates, bank or agency by ward.** The atlas has national
  agency and bank figures and annual accounts agency share by trust. Trust-level bank
  spend is on the data watchlist as not published.
- **CQC location matching is very thin.** The atlas has the full provider directory
  with 35,086 CQC overall ratings, but the trust page's CQC panel only counts sites
  whose ODS site code matches a CQC location. Across the 202 trust files, 293 of
  40,255 sites match, and 58 provider records have no matched site. A matron will see
  "0 of N sites match" or a tiny mix that is not representative. The page warns that
  this is not a trust rating. The warning is right, but the panel is close to empty
  for most trusts.
- **No trust-level CQC rating by design.** CQC rates locations, not trust head
  offices. The atlas correctly refuses to infer a trust rating. A matron still needs
  the location ratings, and the current match does not deliver them reliably.
- **Patient experience is mostly absent.** The FFT is not held. CQC patient survey results appear only inside the NOF published extract (for example, the CQC inpatient survey satisfaction rate). There is no ward-level patient experience.
- **SHMI is site-level and mostly suppressed.** 620 of 816 sites are suppressed under
  the 1,000-discharge threshold or the 35% single-clinical-area rule. It does not
  cover ward-level mortality.
- **Safety data is one month.** The trust files hold July 2026 patient safety incident
  counts only. There is no rate per 1,000 bed days, no severity breakdown beyond
  harm, no never events and no local investigation findings.
- **No mandatory training, appraisal, vacancy, roster or temporary staffing data.**
  The workforce page has FTE, headcount, change, sickness and CHPPD. The trust-level
  vacancy and fill-rate picture is not there.
- **The matron has no role card on `#/hub`.** The four hub roles are CEO/ops, ICB,
  national analyst and patient/GP. The matron has to find `#/workforce` and
  `#/site-outcomes` through the sitemap or search.

### How the atlas supports their work and performance improvement

- **Use trust CHPPD and sickness as the starting benchmark.** CHPPD overall, registered
  nurses, support workers and AHPs are shown with a peer median (atlas calculation).
  Combine that with the trust sickness rate against the 4.1% national ambition. If
  CHPPD is below the peer median and sickness is above the ambition, the matron has a
  clear, sourced case to take to the director of nursing for establishment or
  retention support.
- **Use the staff survey measures for a ward conversation.** The four scored measures
  (staff engagement, staff advocacy, raising concerns, and education and training, 2025)
  show whether staff feel able to raise concerns. That links to the "speak up" agenda and safe staffing.
- **Ask the governance team the right SHMI question.** The site-level SHMI view shows
  which sites have a value and which are suppressed. A matron can ask why their site
  is suppressed and what the local mortality review found. The atlas cannot answer that
  itself.
- **Link to the NOF People, Safety and Experience domains.** The NOF provider page
  shows the published domain scores and metrics. This helps the matron see where the
  trust's oversight risk sits and align a ward improvement plan to it.
- **Triangulate with local data.** The atlas supports a challenge or a business case.
  It does not replace the ward roster, incident system, patient experience system or
  local CQC report.

### Not available today for this role

- Ward-level CHPPD, nurse staffing fill rates, bank and agency by ward.
- Ward-level sickness, vacancy, turnover, mandatory training and appraisal.
- Ward-level CQC rating and patient experience.
- Ward or specialty mortality, falls, pressure ulcers, infections and never events.
- Current shift staffing and roster data.
- Patient safety rates and multi-month trends at ward level.

## 9. Persona 6: ICB or system performance lead

### Who they are, their day and their accountability

An integrated care board (ICB) or regional performance lead works at system level.
They run performance reviews with trusts, prepare the ICB board and the NHS England
oversight conversation, plan winter and urgent care, and commission services across
primary, community, mental health and acute care. They work with local authorities and
voluntary sector partners on discharge and population health.

They are accountable for the system's delivery and for oversight of its trusts:
A&E, ambulance, RTT, cancer, diagnostics, mental health and community waiting times,
discharge, finance and the Oversight Framework. The ICB has its own Oversight
Framework assessment. This atlas currently holds the published NOF extract for
providers, not an ICB NOF score.

### What they ask, in their own words

- "Which trusts in my ICB are under the most pressure, and which are improving?"
- "What does the ICB average hide? Where is the spread widest?"
- "How do my trusts compare with the region and England?"
- "Which trusts are at risk of moving to a worse NOF segment?"
- "Which trusts need a support conversation, and what evidence do I take?"
- "Are two trusts reporting the same thing in different ways?"
- "How do we compare with similar ICBs?"
- "Can I produce an ICB board pack that is sourced and dated?"

### What they want on first open, and what they need next

**First open:** their ICB or region, with every trust's position, the spread and the
direction of travel. They want to see which trust is the outlier and which trusts have
a common problem.

**Next:** the official NOF position and movements, the exception evidence, peer ICB
comparison and a shareable pack.

### Journey through the current atlas

| Step | Address | What they do and see today | Result |
| --- | --- | --- | --- |
| 1 | Scope bar → choose region or ICB | The scope bar sets the breadcrumb and keeps the scope across pages. | Good, where the pages use it. |
| 2 | `#/triage` and `#/pressure` with the ICB scope | Rank trusts in the ICB by the atlas pressure index, with band basis and CSV. | Good first pass. The index is not official. |
| 3 | `#/watch` with the ICB scope | Trusts ranked by the number of measures worse than the national figure for the same month. Top cards name the worst two. | Good triage. It counts, it does not score. |
| 4 | `#/systems` and `#/systems?icb=<code>` | Every measure rolled up to the ICB and region, ranked by the monthly pressure score, with the best and worst trust inside each area. Measure selector has 7 measures: A&E four-hour, 12-hour share, bed occupancy, delayed share, virtual ward occupancy, RTT waiting list and 52-week share. | Good for the spread. Only 7 measures are rolled up. No community waits, cancer or diagnostics in the ICB rollup. |
| 5 | `#/exceptions` → tier "ICB" | Exception queue for the ICB, with ranked and held rows, the gate and the method. | Good for choosing where to look. It is the other "step 3" page. |
| 6 | `#/nof/rankings` | Tabs for overall, domain and metric. Filter by region, ICB, provider type, segment and metric. Breakdown tables by region and ICB. | Strong official NOF view. It is provider-level NOF, not an ICB NOF score. |
| 7 | `#/nof/providers/<code>` and `#/nof/compare` | One trust's six domains, history, every published metric; compare two trusts' published positions. | Good for the performance conversation. |
| 8 | `#/standards` (ICB column) and `#/standards-2027` | `#/standards` shows the ICB beside each trust and highlights the scoped trust. `#/standards-2027` has no ICB filter. | Partial. The floors page cannot be scoped to an ICB. |
| 9 | `#/segment-changes` | Trust-level movement between Q4 2025/26 and Q1 2026/27, with the threshold crossed and the confidence caveat. | Useful, but the title's "who moved" is trust-level and needs filtering by ICB by eye. The page warns that quarterly flags start with Q2 2026/27. |
| 10 | `#/insights/comparisons`, `#/insights/similar`, `#/published/fingertips`, `#/published/ons` | Compare a trust with its ICB and region; find similar trusts; see OHID mortality indicators by ICB/local authority and ONS life expectancy and deaths. | Good context. These are separate pages and not connected to the ICB page. |

### Where they hit walls or get confused

- **The ICB rollup is only 7 measures.** The 36 ICBs have systems rollups for A&E,
  12-hour share, occupancy, delayed share, virtual ward occupancy, RTT waiting list
  and 52-week share. There is no ICB rollup for cancer waits, diagnostics, ambulance
  response, community waits, mental health, finance, workforce or NOF segment. The
  systems page says community waits are national only in this build, not by trust or
  ICB, so they are not rolled up.
- **There is no ICB-level NOF score or segment.** The published NOF extract is for
  providers. The NOF rankings breakdown shows counts and means by ICB, not the ICB's
  own published assessment.
- **Scope does not carry to the programme pages.** `#/corridor-care`,
  `#/discharge-flow`, `#/winter-week`, `#/diagnostics-tests`, `#/cancer-standards`,
  `#/handover-delays`, `#/segment-changes`, `#/staff`, `#/finance`, `#/estate` and
  `#/standards-2027` do not respond to the scope bar. The ICB lead has to find the ICB
  in each table.
- **NOF Q2 2026/27 covers 201 providers, not 202.** One atlas provider is not in the
  latest NOF quarter. The NOF pages flag this, but a system lead needs to know who is
  missing before comparing totals.
- **No ICB population health dashboard.** OHID Fingertips mortality indicators,
  ONS life expectancy and deaths, UKHSA infections and NHSBSA prescribing are in
  separate published pages. They are not joined to the ICB performance page. Community
  and primary care data is thin and record-based.
- **No saved views or sharing across a team.** Saved views and the watchlist are in the
  browser only. There is no account, no server copy and no alert. A system lead cannot
  send a team a "watch list" that updates.
- **No email or change notification.** A new month requires the user to come back and
  read the period. The atlas is static.
- **The pressure index and atlas counts can be mistaken for official ICB assessments.**
  The pressure index is the atlas's own, and the systems rollups are atlas calculations
  from trust values, not official area statistics.

### How the atlas supports their work and performance improvement

- **Use the spread, not the average.** `#/systems` shows the best and worst trust inside
  each ICB for the selected measure. This directly answers "what does the average
  hide?". Use it to pick the support conversation and to check whether a good ICB
  average is disguising one struggling hospital.
- **Use the exception queue for the oversight meeting.** `#/exceptions` at ICB tier
  separates rows that pass the hard gate from rows held back. That gives a defensible
  list of trusts to discuss, with the caveats attached. The held rows stay visible, so
  a discussion can note them without treating them as confirmed outliers.
- **Use the published NOF position and movement.** `#/nof/rankings` and
  `#/nof/providers/<code>` show the official published segment, six domains and every
  published metric. `#/segment-changes` shows trust moves and the thresholds crossed,
  but with the caveat that confidence flags were not published for that window. Use
  this for the oversight and support conversation, not the atlas pressure index.
- **Compare with the region and England.** `#/insights/comparisons` gives the trust
  against peer group, ICB, region and England. `#/triage` and `#/pressure` rank ICBs by
  pressure. `#/systems` compares ICBs on spread. This helps the ICB see whether a
  problem is local or regional.
- **Use the published pages for wider determinants.** `#/published/fingertips`,
  `#/published/ons` and `#/published/ukhsa` give population health, mortality and
  infection context at local authority, ICB or region level. That supports a
  prevention or discharge conversation. It does not provide a trust-level population
  health score.
- **Build a shared fact base.** The scope bar puts the ICB in the address, so a copied
  link returns the same view. That makes it a simple way to share a question in an
  email or paper. For a board pack, use the CSV and "Cite" buttons and state the
  period and source.

### Not available today for this role

- All-measure ICB rollup (cancer, diagnostics, ambulance, community waits, finance,
  workforce, NOF).
- ICB NOF assessment and segment.
- Community and primary care waits by ICB.
- Shared team watchlist, alerts or email digests.
- A single ICB board pack.
- Scope-aware programme pages.

## 10. Persona 7: Clinical governance or quality improvement lead

### Who they are, their day and their accountability

A clinical governance or quality improvement (QI) lead works in the medical director's
or chief nurse's office. They run the quality committee, mortality and morbidity
reviews, incident learning, CQC preparation, audit, NICE guidance tracking and the
quality account. They also handle complaints, patient experience and freedom to speak
up themes.

They are accountable for the trust's quality and safety assurance: CQC ratings for
locations, SHMI and mortality review, patient safety incidents and never events,
infection prevention and control, patient experience, complaints, staff survey and
the safety and effectiveness domains of the Oversight Framework.

Relevant measures and sources:

- **CQC ratings**: the CQC rates locations against five key questions and gives an
  overall rating of Outstanding, Good, Requires improvement or Inadequate
  ([CQC ratings and scores](https://www.cqc.org.uk/about-us/how-we-do-our-job/our-ratings-scores);
  [CQC data](https://www.cqc.org.uk/about-us/transparency/using-cqc-data)).
- **SHMI**: site-level mortality indicator, produced monthly by NHS England Digital
  ([SHMI](https://digital.nhs.uk/shmi)). The atlas holds August 2025 to July 2026:
  816 sites, 196 with a value and 620 suppressed. SHMI must not be used to rank
  trusts.
- **Patient safety incidents**: reported incidents and incidents with moderate,
  severe or fatal harm. The trust file holds only July 2026 for a trust.
- **NHS Oversight Framework**: 2026/27 published domains include Patient safety,
  Effectiveness of care and population health, and Experience of care. The published extract holds metrics such as the CQC inpatient survey satisfaction rate and NHS staff survey advocacy, raising concerns and engagement sub-scores.
- **Patient experience**: CQC national patient surveys and the Friends and Family Test
  ([NHS England patient and staff surveys](https://www.england.nhs.uk/statistics/statistical-work-areas/patient-surveys)).
  The atlas holds CQC patient survey results only inside the NOF published extract. It does not hold the Friends and Family Test or GP Patient Survey results.
- **Staff survey**: four scored measures in the 2025 survey on `#/staff`
  ([NHS Staff Survey](https://www.nhsstaffsurveys.com/)).
- **Local population health**: OHID Fingertips mortality profiles, ONS life
  expectancy and weekly deaths, and UKHSA infections in the published pages.
- **DSPT**: the annual Data Security and Protection Toolkit self-assessment.

### What they ask, in their own words

- "Which sites have a SHMI that is worse than expected, and which are suppressed?"
- "Is the rise in incidents or harm a real signal or noise?"
- "What did the CQC say about our locations, and when?"
- "What do patients say, and what do staff say about raising concerns?"
- "Which NOF safety, effectiveness and experience metrics are driving our segment?"
- "What is the local mortality and life expectancy context?"
- "Can we show the board a safety and quality position that is sourced and not
  over-claimed?"

### What they want on first open, and what they need next

**First open:** the trust's quality and safety position: SHMI sites, safety incidents
and harm, CQC locations, patient experience and staff voice, with the NOF domains
that relate to them.

**Next:** the exception and signal evidence, local population context, and clear gaps
where the atlas cannot answer a governance question.

### Journey through the current atlas

| Step | Address | What they do and see today | Result |
| --- | --- | --- | --- |
| 1 | `#/site-outcomes` | SHMI site extract, band labels, suppression reasons, threshold and source. Choose a trust or region. | Good site-level source. 620 of 816 sites are suppressed. |
| 2 | `#/trusts/<code>` → "Published extracts" → "Site outcomes (SHMI)" | The trust's site rows and SHMI values, or "not published". | Good, but easy to miss inside the long trust page. |
| 3 | `#/trusts/<code>` → "Every figure we hold" | Patient safety incidents reported (16,500 for R0A in July 2026), incidents with moderate, severe or fatal harm (1,087), and median days to report (0). Also maternity deliveries and other measures. | One month, counts only. No rate, trend, ward or never events. |
| 4 | `#/exceptions` and `#/signals` | Exception queue with gates and correction; signals by rule set. | Strong for "is this real?". A signal is not proof of cause. |
| 5 | `#/nof/providers/<code>` | Six published domains, including Patient safety, Effectiveness and Experience of care; published domain scores, segment and every metric with value, score, threshold and source. | Strong. It is the best quality domain view in the atlas. |
| 6 | `#/trusts/<code>` → "CQC location ratings" | Matched CQC location counts by rating, with the caveat that it is not a trust rating. | Very thin match. Across the 202 files, 293 of 40,255 sites match; 58 provider records have none. |
| 7 | `#/staff` | Sickness and four staff survey measures (2025). | Useful for staff voice and wellbeing. |
| 8 | `#/published/ukhsa`, `#/published/fingertips`, `#/published/ons` | Infections and vaccination by region; OHID mortality indicators by local authority and ICB; ONS healthy life expectancy, weekly deaths and suicides. | Good context. Mostly not at trust level. |
| 9 | `#/dspt`, `#/accessibility`, `#/freshness` | DSPT status; site accessibility record; freshness. | Useful assurance for information governance and data quality. |

### Where they hit walls or get confused

- **No trust-level CQC rating, and thin location matching.** The atlas correctly
  refuses to turn a location rating into a trust rating. But the location panel is
  nearly empty for many trusts because it matches only exact ODS site codes. A
  governance lead cannot use it for CQC assurance.
- **SHMI is mostly suppressed.** 196 of 816 sites have a value. It is site-level and
  not specialty-level. It must not be used to rank trusts.
- **Patient safety data is thin.** The trust file has July 2026 counts only. There is
  no rate per 1,000 bed days, no multi-month trend, no severity beyond harm, no never
  events and no local investigation outcome.
- **No patient experience series at trust or ward level.** The Friends and Family
  Test is not held. CQC patient survey results appear only as NOF metrics inside the published NOF extract. The GP Patient Survey is catalogued but not parsed.
- **No infection rates by trust.** UKHSA data on the published page is regional.
  MRSA, C. difficile and other trust-level infection measures are not on the trust
  page.
- **No mortality review, incident investigation, complaints, audit or NICE
  compliance data.** The atlas is not a quality management system.
- **SHMI is one year of site data, not a trend.** The extract covers August 2025 to
  July 2026. The trust page shows the sites, not a trend.
- **The NOF safety and experience domains are published scores and metrics, but the
  underlying definitions and rules need care.** The atlas shows metric rules from the
  2025/26 technical specification because no 2026/27 specification was found as of
  20 December 2026. A governance lead must not quote an atlas rule as the 2026/27
  rule.

### How the atlas supports their work and performance improvement

- **Start the mortality conversation with the sites that have a value.** `#/site-outcomes`
  shows which sites are worse than expected, as expected or better than expected, and
  which are suppressed. It can help the mortality review group choose which sites to
  discuss. The SHMI page says the indicator must not be used to rank trusts.
- **Separate signal from noise before the quality committee.** `#/exceptions` and
  `#/signals` apply fixed rules and a multiple-testing correction. A row held by the
  gate is not a confirmed outlier. This supports a proportionate response and protects
  teams from false alarms.
- **Use the NOF published domains for the oversight link.** The patient safety,
  effectiveness and experience domains show how the trust is scored in the published
  Oversight Framework. Align the quality improvement plan to the specific metrics and
  source thresholds on the NOF provider page.
- **Bring the local population context.** `#/published/fingertips` gives OHID mortality
  indicators for the local authority and ICB. `#/published/ons` gives life expectancy
  and weekly deaths. `#/published/ukhsa` gives regional infections and vaccination.
  Use this to frame inequality and prevention, not to infer trust-level outcomes.
- **Use the staff survey and sickness together.** `#/staff` shows the four scored
  staff survey measures and the July 2026 sickness rate for every trust. Staff voice
  is a leading indicator for safety culture. The 4.1% is a national ambition, not a
  trust target.
- **Use the published data catalogue to find the source that would close a gap.**
  `#/gaps` and `#/data-watchlist` name what is missing. The atlas does not pretend a
  regional infection rate is a trust rate or a suppressed SHMI is zero.
- **A specific decision:** do not use the trust-page CQC panel as a trust rating, and
  do not use SHMI to rank trusts. Use the location directory at `#/explore` and the
  official CQC source for assurance. Use the NOF published extract for official
  oversight scores.

### Not available today for this role

- Trust-level CQC rating and reliable location rating coverage.
- SHMI trend or specialty-level mortality.
- Never events, incident rates, investigations, complaints and audit.
- Friends and Family Test and CQC survey scores outside the NOF band metric.
- Trust-level infection rates.
- A quality and safety dashboard that joins these sources.

## 11. Cross-persona findings

1. **The site is rich but route-first, not role-first.** There are more than 100
   routes. The short menu holds the two doors and a few tasks. The role hub has four
   roles and is described as "earlier atlas views". A matron, clinical director or
   governance lead has no clear starting point.
2. **There are overlapping pages for the same job.** `#/pressure` and `#/triage`;
   `#/standards` and `#/standards-2027`; `#/validate` and `#/exceptions`;
   `#/at-a-glance` and `#/trusts/<code>`; `#/watch` and `#/watchlist`; `#/workforce`
   and `#/staff`; `#/finance` and `#/finance/oversight`; `#/published` and
   `#/data/sources`. The overlap is not just duplication; it creates the conflicts in
   section 2.2.
3. **The step 3 inconsistency.** The working-path stepper points to `#/validate`.
   `#/exceptions` calls itself "Validate · step 3 · Exception queue". Both are useful
   and different. The user cannot tell which is the official step 3.
4. **Scope is inconsistent.** Scope works well on triage, pressure, watch, systems,
   exceptions and the trust list. It does not work on most 2026/27 programme pages,
   `#/standards-2027`, or NOF rankings. Some pages say "latest published month" or
   "England", but the user must read the fine print.
5. **The site is honest about limits.** Missing and suppressed values are labelled.
   Methods and caveats are on the page. CSVs carry source, period and note. Evidence
   buttons give a citation. This is a strength that should be protected.
6. **The atlas is a monthly tool.** It is not a live operational system. The pressure
   index is not OPEL. It is not a forecast. It is not a causal model. Each persona
   should know this before they open it.
7. **CQC site matching is a data quality problem, not only a display problem.** 58
   provider records have no matched site. A location panel with 2 of 244 sites is not
   useful. The matching rule (exact ODS site code) could be improved or supplemented
   with a clear "unmatched sites" listing, without inventing a rating.
8. **The official NOF extract is a strong asset.** Q2 2026/27, 201 providers, six
   quarters, six domains, every published metric, comparison and verification. It
   is the closest thing to an official oversight scorecard in the atlas. The caveat
   is that most metric rules are 2025/26 rules and 151 of 154 codes are not verified.
9. **The site has no team features.** Saved views and the watchlist are local to one
   browser. There is no alert or email. A copied address is the sharing mechanism.
10. **The site-wide overdue notice is a first impression problem.** "12 of 17 datasets
    overdue" on every page is honest, but it makes a busy NHS manager doubt the data
    before they see the good parts.

## 12. Journeys that already work well today

These strengths are on record and should not be lost in a redesign.

- **The trust page and printable brief** (`#/trusts/<code>`, `#/trusts/<code>/brief`).
  They give a sourced, period-stamped record of every measure held, with bed occupancy
  bands, flow chain, peer comparison, cost of delayed discharge, path to the standard,
  published extracts (RTT median, SHMI, CHPPD, DSPT, GP lists), a printable brief and
  CSV and citation buttons. For a COO or governance lead, this is the best single
  output on the site.
- **The four-step working path** (`#/triage` → `#/diagnose` → `#/validate` or
  `#/exceptions` → `#/simulate`). The trust travels in the address. It is easy to move
  from "where is pressure" to "why" to "is it real" to "what if". The old page order
  is one of the site's best ideas; it needs one clear step 3.
- **The exception and signal method.** The hard gates, the three rule sets, estimator
  sensitivity and the Benjamini-Hochberg correction are transparent. Held rows stay
  visible. It does not hide bad numbers or turn a signal into a cause.
- **Comparative insight pages** (`#/insights/time-series`, `#/insights/comparisons`,
  `#/insights/similar`). They answer "is it real", "how do we compare" and "who is
  like us" with the method stated. The grouping excludes trusts that do not have
  complete data and names them.
- **The published NOF pages** (`#/nof`, `#/nof/map`, `#/nof/rankings`,
  `#/nof/providers/<code>`, `#/nof/compare`, `#/nof/verification`). They give the
  official Q2 2026/27 position, six domains, six quarters, every published metric and
  a clear split between published NOF and the atlas's own derived layer.
- **The 2026/27 programme pages.** Corridor care, discharge flow, winter week,
  diagnostic tests, cancer standards, handover delays, segment changes, sickness and
  staff, annual accounts and estate backlog each show a current, sourced number with
  its period and limits. The diagnostic test page and corridor care page are
  especially relevant to operational and clinical directors.
- **The data door** (`#/data/metric`, `#/data/compare`, `#/data/find`,
  `#/data/league`) and **published data catalogue** (`#/published`). The atlas can
  find a provider and show every metric held, compare any mix of providers, follow one
  metric across 11,774 metrics from 30 published tables and catalogue 5,866 datasets.
- **Provenance and access.** CSV buttons carry source, period and note. Evidence
  buttons cite a figure. The metric dictionary, manifest, downloads, freshness,
  source health, gaps and offline pages are all present. The site works without a
  server or an API.
- **The scope bar.** The breadcrumb and address make a view reproducible. A copied
  link returns the same region, ICB, trust, provider and month.
- **The systems view** (`#/systems`, `#/systems/<code>`). It shows the best and worst
  trust inside each ICB for the selected measure and states the rollup is an atlas
  calculation. This is exactly the "what does the average hide" view an ICB lead
  needs. It just needs more measures.
- **The public journeys** (`#/postcode`, `#/choose`) are not in this review's persona
  set but are a useful part of the same data foundation.

## 13. Prioritised improvements

Ordered by value across the seven personas. Effort is S (days), M (weeks) or L
(months or a data refresh). "Data support" says which data already exists in the
repo. A limit is stated where the data cannot carry the improvement alone.

### P0 — do first (trust, accuracy and first-use)

| Rank | Improvement | Personas | Effort | Data support | What the data cannot show |
| --- | --- | --- | --- | --- | --- |
| P0.1 | **Reconcile the three conflicts and add a "last checked" note.** Fix or explain the cancer 62-day/28-day/31-day differences and the diagnostics "England" label. Use the published England figure on the diagnostics page or relabel it "sum of the 152 trusts held". Make `#/standards-2027` and `#/cancer-standards` agree on the 31-day standard. | All; most urgent for COO, clinical director, governance, analyst | M | `at-a-glance.json`, `trusts/*.json`, `cancer-standards.json`, `diagnostics-tests.json`, `standards-2027.json`, official NHS England source files | The underlying cause of the cancer difference may be a definition difference; it must be confirmed with NHS England or the workbook columns. The atlas cannot resolve it by arithmetic alone. |
| P0.2 | **One trust scorecard against all 2026/27 floors.** Add a "2026/27 position" block to the trust page and brief: all seven floors, latest value, gap, months left, monthly need, and the legacy standard clearly labelled "legacy". Link each floor to `#/standards-2027`. | COO, clinical director, ICB, analyst | M | `standards-2027.json` (floors, rows, monthly need), trust standards and measures | The 31-day standard is not held there today. It must be reconciled with `#/cancer-standards` first. The straight line is arithmetic, not a forecast. |
| P0.3 | **Close the freshness gap and label it plainly.** Refresh cancer to the October 2026 release (published 17 December 2026) and check the other 11 overdue legacy datasets. On every measure show "held month" and "latest published month" when they differ. State why a legacy series is behind. | All | M/L | `freshness.json`, `gap-freshness.json`, source workflow, published sources | Some legacy work areas may no longer be published or may have changed format. The atlas must not fill a month it does not have. |
| P0.4 | **One role/task start page and one step 3.** Promote `#/hub` or replace it with an NHS staff start page for the seven personas and their top three tasks. Make `#/exceptions` and `#/validate` clearly different steps, or combine them. Mention the current target regime in the entry copy. | All; most urgent for matron and governance | M | `HubPage.tsx`, `navigation.ts`, `App.tsx`, `DiagnosticStepper.tsx`, existing route set | This is an information architecture change, not a data gap. It needs user testing with real staff. |

### P1 — build next (persona value)

| Rank | Improvement | Personas | Effort | Data support | What the data cannot show |
| --- | --- | --- | --- | --- | --- |
| P1.5 | **Service/specialty view.** Add RTT by treatment function (median, 18-week and 52-week), DM01 by test, and cancer by pathway where the source supports it. Show the specialty at trust level and let the user pick it. | Clinical director, COO | L | RTT provider workbooks (treatment function rows not currently presented), DM01 provider-by-test (15 tests held), cancer provider workbook | The current curated pages do not hold a specialty breakdown. The source workbooks may not give a clean 52-week specialty count or a specialty-to-trust map; test the source first. Theatre utilisation is not held. |
| P1.6 | **Ward/team staffing and quality view.** Add ward-level CHPPD and, if an open dataset is confirmed, nurse staffing fill rates, staff-group sickness and bank/agency by ward or trust. | Matron, COO, governance | L | Trust-level CHPPD (188 trusts, Sep 2026), sickness (Jul 2026), four staff survey measures (2025); NHS England publishes a ward-level CHPPD workbook | The atlas holds no ward data today. Ward-level CHPPD has to be matched to a stable ward/trust key. I did not verify an open trust-level nurse fill-rate dataset. Trust bank spend is not published (data watchlist). |
| P1.7 | **Quality, safety and CQC coverage.** Improve CQC location matching or list unmatched locations clearly; add SHMI site trends and reasons; add multi-month safety incident rates and harm share; surface CQC survey/FFT where published; add trust-level infection data if an open source exists. | Governance, matron, COO | M/L | SHMI site extract (196 values, 620 suppressed), patient safety Jul 2026 counts, NOF safety/effectiveness/experience domains, CQC directory (35,086 ratings), 293 of 40,255 sites matched | No trust-level CQC rating can be created from location ratings. SHMI is site-level and must not rank trusts. FFT is not held. Trust-level infection rates are not in the atlas. Never events and investigations are not held. |
| P1.8 | **ICB/system board view.** Roll up all held measures to ICB/region (currently 7), add NOF segment mix, community waits if published by ICB, population context and a printable ICB brief. Make scope work on the programme pages. | ICB lead, COO | M/L | `systems` rollups (36 ICBs, 7 measures), NOF rankings ICB breakdown, published ONS/Fingertips/UKHSA, capacity and catchments | No published ICB NOF score in the atlas. Community waits are national only in this build. Population health data is mostly local authority/ICB level, not trust level. |
| P1.9 | **A monthly "what changed for me" brief for a trust or ICB.** Combine the trust brief, NOF movement, the exception rows that pass the gate, and the data vintage. Make it printable and shareable by URL. State clearly that it is not an alert or email. | COO, ICB, analyst | M | `brief`, `ChangeDigest`, `exceptions`, NOF history, `freshness`, `segment-changes` | The site cannot send alerts or watch for changes. It is static. A saved view is local to one browser. |
| P1.10 | **Make scope honest and consistent.** On every page, show whether it respects the scope bar or is England-wide. Add the ICB and trust scope to the programme pages, or state "England only". | ICB, COO, operational manager | S/M | `scope.ts`, `withScope`, `ScopeBar`, page search params | Some programme tables are national by design and should keep that, with a clear label rather than a forced filter. |

### P2 — improve when capacity allows

| Rank | Improvement | Personas | Effort | Data support | What the data cannot show |
| --- | --- | --- | --- | --- | --- |
| P2.11 | **Explain differences and add "same measure on other pages".** Beside each figure, link to other pages that hold the same measure and state the definition, denominator and period. Add a badge for "official published" vs "atlas calculation". | Analyst, all | S | `manifest.json`, `metrics.json`, dictionary, page metadata | Some differences are definitional and need source reconciliation before a note can be written. |
| P2.12 | **Tidy the page set.** Retire or de-emphasise old duplicate pages (`#/pressure` vs `#/triage`, `#/standards` vs `#/standards-2027`, `#/validate` vs `#/exceptions`, `#/watch` vs `#/watchlist`, `#/workforce` vs `#/staff`). Keep redirects. Label legacy views. | All | S/M | `navigation.ts`, App routes, `HubPage`, sitemap | Not a data change. Must keep every existing link working or redirect it. |
| P2.13 | **Add the missing official series when they become available.** Monthly trust finance return, trust bank spend, provider-level care-home staffing, reasons for discharge delay, days ready-to-discharge, RTT referrals/completed activity, theatre utilisation, FFT and CQC survey scores, daily OPEL. | COO, operational manager, clinical director, governance | L | `data-watchlist.md` for finance, bank and care-home staffing; NHS England work areas for others | These are not open trust-level datasets today. The atlas must not scrape or invent them. For theatre utilisation I did not find an open trust-level dataset. Daily OPEL is not a public monthly series. |

### 13.1 Specific "what to build first" recommendation

If the team can do only four things before the next review:

1. Fix P0.1 (reconcile the cancer and diagnostics conflicts and the 31-day
   contradiction). Without this, the atlas cannot be trusted in a board paper.
2. Fix P0.2 (a single 2026/27 floor scorecard on the trust page and brief). This is the
   highest-value addition for the COO, clinical director and ICB lead.
3. Fix P0.3 (refresh cancer to October 2026 and label held vs published months).
4. Fix P0.4 (a role-first start page and one clear step 3). This makes the work above
   findable for the five personas that currently have no role card.

## 14. What the atlas can and cannot show today

| Measure family | Held in the curated atlas? | Where it is | Limit or gap |
| --- | --- | --- | --- |
| A&E four-hour, 12-hour waits, waits from decision to admit, attendances | Yes | Index, trust pages, `#/at-a-glance`, `#/pressure`, `#/triage`, `#/standards` | Monthly. The 12-hour count is from decision to admit. No daily data. |
| Ambulance response and handover | Partly | `#/handover-delays` (weekly handover), Category 2 measure in the index and `#/standards-2027` | Handover is trust-level, not site-level. No daily handover data. Ambulance response is not rolled up to ICB in the systems view. |
| RTT waiting list, 18-week share, 52-week share, median wait | Yes at trust level | Index, trust pages, `#/waiting-times`, `#/standards`, `#/standards-2027` | No specialty or treatment-function view in the curated pages. No RTT new referrals or completed pathways. Median series covers 150 trusts; 8 have no October row and are shown missing. |
| Cancer 28-day, 31-day, 62-day | Partly and inconsistently | `#/at-a-glance`, trust pages, `#/cancer-standards`, `#/standards-2027` | September 2026 held, October 2026 published on 17 December 2026. 62-day and 28-day differ between pages; 31-day is shown as not held on one page and held on another. No specialty or tumour-site breakdown. |
| Diagnostics waiting list, 6+ weeks, 15 test types, activity | Yes | Index, trust pages, `#/diagnostics-tests`, `#/at-a-glance` | October 2026. `#/diagnostics-tests` calls the sum of 152 trusts "England" (20.8%); the published England figure is 20.4% (381,700). No specialty view. |
| Bed occupancy, beds available, critical care occupancy, long-stay share, virtual ward occupancy | Yes at trust level | Trust pages, index, `#/pressure`, `#/winter-week` | General and acute beds only. No ward or site bed state. Beds void for infection are not in the pressure score. |
| Discharge delays and cost | Yes | Trust pages, `#/discharge-flow`, `#/at-a-glance` | Bed days and delayed share are held. Reasons for delay, days ready-to-discharge and share out by day 7 are not held. Cost is an estimate at £562 a bed day. |
| Cancelled elective operations | Yes, quarterly | Index, trust pages, `#/at-a-glance` | Quarterly. Last quarter held is to July 2026. No theatre utilisation or list data. |
| Corridor care | Yes, monthly | `#/corridor-care` | November 2026; experimental. Group A to D is the October 2026 plan assignment. The rate per 100 Type 1 attendances is not computed. |
| Winter virus and occupancy week | Yes, weekly snapshot | `#/winter-week` | One week (ending 6 December 2026). Not a trend. Flu in general and acute beds only. |
| Workforce: FTE, headcount, sickness, CHPPD | Yes at trust level | `#/workforce`, `#/staff`, trust pages, `#/chppd` data | FTE June 2026; sickness July 2026; CHPPD September 2026 (188 trusts). No ward-level CHPPD, fill rates or bank/agency by ward. Trust-level bank spend is not published. |
| Finance | Annual accounts plus June 2026 plan variance | `#/finance` (annual accounts), `#/finance/oversight` | Annual accounts 2024/25; plan variance June 2026. No monthly trust finance return. Trust-level agency share is annual. |
| Estate backlog | Yes, 2025/26 | `#/estate`, trust programme block | One year. Backlog is an estimate, not a bill. Not a safety rating. |
| NHS Oversight Framework published segment, domains and metrics | Yes | `#/nof/*` | Q2 2026/27, 201 providers, six quarters. Published values are official. 151 of 154 metric codes are not verified by the atlas; 46 are score codes whose 2026/27 rule is not published. No ICB NOF score. |
| Mortality (SHMI) | Yes, site level | `#/site-outcomes`, trust published extracts | August 2025 to July 2026. 816 sites, 196 with a value, 620 suppressed. Site-level, not specialty-level. Must not be used to rank trusts. |
| Patient safety incidents | Partly | Trust-page "Every figure we hold" | July 2026 only, counts and median reporting lag. No rate, trend, severity detail beyond harm, never events or investigations. |
| CQC ratings | Yes for locations; no trust rating | Full directory (`#/explore`, `#/coverage`), trust-page CQC panel | 35,086 CQC overall ratings in the directory. Trust pages match only 293 of 40,255 sites by exact ODS site code; 58 provider records have no matched site. CQC rates locations, not trusts. |
| Patient experience | Very limited | CQC inpatient survey satisfaction rate and other CQC survey metrics inside the NOF published extract | No Friends and Family Test. No CQC patient survey score series outside NOF. GP Patient Survey is catalogued but not parsed. |
| Staff survey | Partly | `#/staff`, NOF published metrics | Four scored measures from 2025. Not the whole survey. |
| Population health and wider determinants | Yes, area level | `#/published/fingertips`, `#/published/ons`, `#/published/ukhsa`, `#/deprivation`, `#/catchments` | Mostly local authority, ICB or region level, not trust level. Deprivation is a derived MSOA figure. Fingertips GP indicators are ICB level. GP Patient Survey not parsed. |
| Community waits | National only | `#/community`, `#/at-a-glance` | Not rolled up to trust or ICB; the site says so. |
| Infection rates by trust | No | UKHSA published page is regional | Not on the trust page. |
| Never events, falls, pressure ulcers, complaints, audit, NICE compliance | No | Not held | Not in the curated data. |
| Daily OPEL, live bed state, live A&E | No | Not held | Monthly or weekly published data only. The pressure index is not OPEL. |
| Theatre utilisation and outpatient first/follow-up split | No | Not held | The research note says no trust-level first/follow-up wait split was found; the data was not built. I did not find a trust-level theatre utilisation series. |

## 15. What I could not verify or confirm

- **The cause of the cancer 62-day difference.** I confirmed the values on the pages and
  in the data differ for the same month. I did not verify which workbook columns or
  definitions produce each figure.
- **The cause of the diagnostics gap.** The `#/diagnostics-tests` "national" values
  equal the sum of its 152 trust rows exactly. The published England figure is 381,700
  (20.4%). I did not verify which providers account for the missing 23,674 six-week
  waits or whether the data was intended to be a sum of trusts.
- **The 31-day contradiction.** I confirmed the two data files and pages disagree. I
  could not establish whether the 31-day values are from a different period, a
  different definition or an unlabelled source.
- **The NOF 2026/27 technical metric specification.** The repo says no 2026/27
  specification was found as of 20 December 2026 and that its metric rules come from
  the 2025/26 specification. I did not independently re-check england.nhs.uk for a
  later publication.
- **Theatre utilisation.** I did not find a public trust-level theatre utilisation
  dataset during this review. NHS England publishes cancelled elective operations and
  total operating theatres; that is not utilisation.
- **Nurse staffing fill rates and bank/agency by ward.** I did not verify an open
  trust-level or ward-level fill-rate dataset. The data watchlist says trust-level
  bank spend is not published.
- **The ward-level CHPPD workbook.** I saw the NHS England CHPPD page links a
  ward-level workbook for September 2026. I did not download or verify the ward
  matching keys.
- **Never events and trust-level infection rates.** I did not verify a public
  trust-level series to add. I state these as not held in the atlas.
- **Real user testing.** No NHS staff or phone users have tested this build. The repo's
  `docs/user-testing-guide.md` says the phone testing has not been run. The journeys
  here are a structured walk-through of the code and data, not observation of staff.
- **The live site.** I checked the live entry page and matching text on 28 December
  2026. I did not click every route on the live site. Detailed screen descriptions
  come from the repository code and committed JSON.
- **The missing research note.** `research/programme3-limits-2026-12.md` refers to
  `trust-needs-2026-12.md`. That file is not in this repository, so I could not read it.

## 16. Public sources used

All NHS data is published under the Open Government Licence v3.0.

- [NHS England statistical work areas](https://www.england.nhs.uk/statistics/statistical-work-areas/)
- [A&E attendances and emergency admissions](https://www.england.nhs.uk/statistics/statistical-work-areas/ae-waiting-times-and-activity/)
- [Referral to treatment (RTT) waiting times](https://www.england.nhs.uk/statistics/statistical-work-areas/rtt-waiting-times)
- [RTT user guidance](https://www.england.nhs.uk/statistics/statistical-work-areas/rtt-waiting-times/rtt-statistics-user-guidance)
- [Cancer waiting times](https://www.england.nhs.uk/statistics/statistical-work-areas/cancer-waiting-times)
- [Diagnostic waiting times and activity](https://www.england.nhs.uk/statistics/statistical-work-areas/diagnostics-waiting-times-and-activity/)
- [Diagnostic Waiting Times and Activity report, October 2026](https://www.england.nhs.uk/statistics/wp-content/uploads/sites/2/2026/12/DWTA-October-2026-Report.pdf)
- [Bed availability and occupancy](https://www.england.nhs.uk/statistics/bed-availability-and-occupancy/)
- [Ambulance quality indicators](https://england.nhs.uk/statistics/ambulance-quality-indicators/)
- [Cancelled elective operations](https://england.nhs.uk/statistics/cancelled-elective-operations/)
- [NHS Oversight Framework](https://www.england.nhs.uk/nhs-oversight-framework)
- [NHS Oversight Framework 2026/27](https://www.england.nhs.uk/long-read/nhs-oversight-framework-2026-27)
- [NHS Oversight Framework CSV metadata, Q2 2026/27](https://www.england.nhs.uk/long-read/nhs-oversight-framework-csv-metadata-file)
- [NHS Oversight Framework dashboards](https://data.england.nhs.uk/nhs-oversight-framework/overview)
- [Medium Term Planning Framework 2026/27 to 2028/29](https://www.england.nhs.uk/long-read/medium-term-planning-framework-delivering-change-together-2026-27-to-2028-29)
- [Eradicating corridor care plan](https://www.england.nhs.uk/long-read/eradicating-corridor-care-a-plan-for-safer-urgent-and-emergency-care/)
- [Care hours per patient day (CHPPD) data](https://www.england.nhs.uk/publication/care-hours-per-patient-day-chppd-data)
- [SHMI, NHS England Digital](https://digital.nhs.uk/shmi)
- [CQC ratings and scores](https://www.cqc.org.uk/about-us/how-we-do-our-job/our-ratings-scores)
- [CQC data](https://www.cqc.org.uk/about-us/transparency/using-cqc-data)
- [NHS Staff Survey](https://www.nhsstaffsurveys.com/)
- [National patient and staff surveys (including the Friends and Family Test)](https://www.england.nhs.uk/statistics/statistical-work-areas/patient-surveys)
- [National Audit Office, Managing the flow of patients through hospital from A&E](https://www.nao.org.uk/wp-content/uploads/2026/09/Managing-the-flow-of-patients-through-hospital-from-AE.pdf)
- [NHS England Estates Returns Information Collection 2025/26](https://digital.nhs.uk/data-and-information/publications/statistical/estates-returns-information-collection/summary-page-and-dataset-for-eric-2025-26)

Internal data and documents read for this review: `samples/public/data/index.json`,
`at-a-glance.json`, `trusts/*.json`, `cancer-standards.json`, `diagnostics-tests.json`,
`standards-2027.json`, `corridor-care.json`, `discharge-flow.json`, `winter-week.json`,
`handover-delays.json`, `staff.json`, `finance-accounts.json`, `estate.json`,
`nof-published/index.json`, `freshness.json`, `web/src/pages/*.tsx`,
`web/src/lib/navigation.ts`, and the docs named in section 1.

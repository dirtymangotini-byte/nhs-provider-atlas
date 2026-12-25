# Phone user-testing guide (not yet run)

Status: **not run.** No real phone users have tested this build. This guide is
for a future session with 3–5 people who use NHS health or care information.
Do not report these tasks as completed or quote invented findings.

## Setup

- Use the live static site on a phone: https://dirtymangotini-byte.github.io/nhs-provider-atlas/
- A moderator with a timer, a note-taker, and consent to record (screen and
  voice if the participant agrees).
- Ask each person to think aloud. Do not explain where a link is unless they are
  blocked for more than a minute.
- Remind them the site is a prototype, figures are published snapshots and it is
  not medical advice.
- Keep names and anything identifying out of the notes.

## Five tasks (about 20–25 minutes)

1. **Find a local waiting-time figure.** "You have been waiting for a hospital
   appointment. Find out how long people usually wait at a trust near you, and
   tell me whether you think the figure is a ranking." Look for: they find
   `#/waiting-times` or a trust page; they notice peer median and "not ranked".
2. **Compare a GP list with the local population.** "Find the GP registered list
   size for a trust's core catchment. Does the page tell you whether that is the
   same as the number of residents?" Look for: caveat read before the per-1,000
   figure; they do not call it a resident count.
3. **Read deprivation for an area.** "Find the deprivation score and decile for
   an MSOA, and say what the map colour means." Look for: map legend and table
   agree; they can search an MSOA; they understand it is a derived area figure.
4. **Check a trust's published extracts.** "Open a trust page and find its RTT
   median wait, CHPPD and GP list context. Download one CSV." Look for: they
   scroll to "Published extracts"; CSV downloads; no ranking claim.
5. **Check data freshness.** "Find out how old the waiting-times data is and when
   the next release is expected." Look for: `#/freshness` "Public-gap extracts";
   they see it is an estimate, not a promise; they find the source link.

## Questions after each task

- What did you think the figure meant?
- Was anything missing, confusing or too small to read?
- Did any number look like a ranking or a judgement about a place?
- What would you have done next?

## Record sheet

| Participant | Task | Completed unaided (Y/N) | Time | Confusion or blocker | Quote (short) |
| --- | --- | --- | --- | --- | --- |
| P1 | 1 |  |  |  |  |
| P1 | 2 |  |  |  |  |
| P1 | 3 |  |  |  |  |
| P1 | 4 |  |  |  |  |
| P1 | 5 |  |  |  |  |

After all sessions, group blockers into: wording, layout on 390px, missing
definition, wrong expectation. File each code or content fix against the page
and re-run the automated checks. A finding from 3–5 people is a prompt for a
fix, not proof of how everyone uses the site.

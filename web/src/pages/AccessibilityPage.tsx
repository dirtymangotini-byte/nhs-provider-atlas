import { Link } from 'react-router-dom';
import { AUTOMATED_ROUTES, MANUAL_CHECKS } from '../lib/accessibility';
import './AccessibilityPage.css';

export function AccessibilityPage() {
  return (
    <div className="container page accessibility-page">
      <header className="page-head">
        <p className="eyebrow">Accessibility</p>
        <h1 className="display">What was checked, and what was not.</h1>
        <p className="lede">
          Automated checks are useful evidence, not a certificate. This page separates the
          automated gate from the manual checks that still need a person.
        </p>
      </header>

      <section className="access-summary" aria-label="Automated accessibility result">
        <div>
          <b>{AUTOMATED_ROUTES.length}</b>
          <span>routes in the axe gate</span>
        </div>
        <div>
          <b>0</b>
          <span>automated A/AA violations in the last green run</span>
        </div>
        <div>
          <b>390px + desktop</b>
          <span>viewport widths in the gate</span>
        </div>
      </section>

      <section className="access-block" aria-labelledby="access-tested">
        <h2 className="label" id="access-tested">
          What the automated gate covers
        </h2>
        <p>
          The gate runs axe-core with the WCAG 2.2 A and AA tags on {AUTOMATED_ROUTES.length} routes
          at 390 pixels and at desktop width. It fails the build on a violation. Separate automated
          tests check the skip link, keyboard focus, target sizes, chart text tables, table scroll
          focus, accessibility-tree labels on 21 main screens, a keyboard-only walk through the
          Data door, reflow at 640 by 360 pixels (200% zoom equivalent) on 21 main screens and at
          320 pixels, forced-colours mode on 21 main screens, and the reduced-motion preference.
        </p>
        <details>
          <summary>Show the routes in the gate</summary>
          <ul className="access-routes">
            {AUTOMATED_ROUTES.map((route) => (
              <li key={route}>
                <span className="mono">{route}</span>
              </li>
            ))}
          </ul>
        </details>
        <p className="fine">
          Dynamic pages outside this list, such as one exception detail and one signal detail, are
          not in the automated gate. That is a coverage limit, not a pass.
        </p>
      </section>

      <section className="access-block" aria-labelledby="access-manual">
        <h2 className="label" id="access-manual">
          Manual checks
        </h2>
        <div className="table-wrap" tabIndex={0}>
          <table className="results-table access-table">
            <caption className="fine">
              Status of the checks that automated tests cannot settle. A blank sign-off is honest.
            </caption>
            <thead>
              <tr>
                <th scope="col">Check</th>
                <th scope="col">Status</th>
                <th scope="col">What this means</th>
              </tr>
            </thead>
            <tbody>
              {MANUAL_CHECKS.map((check) => (
                <tr key={check.id}>
                  <th scope="row">{check.label}</th>
                  <td>
                    <span
                      className={`access-status is-${check.status
                        .toLowerCase()
                        .replace(/\s+/g, '-')}`}
                    >
                      {check.status}
                    </span>
                  </td>
                  <td>{check.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="access-block" aria-labelledby="access-limits">
        <h2 className="label" id="access-limits">
          Limits and not assessed
        </h2>
        <ul className="access-limits">
          <li>
            Axe finds a subset of WCAG problems. It cannot judge whether a page makes sense to a
            screen-reader user.
          </li>
          <li>
            Criterion 1.4.11 non-text contrast inside OpenStreetMap tiles is not assessed. The tiles
            are third-party content.
          </li>
          <li>
            A person using NVDA or VoiceOver has not done a screen-reader walkthrough. The
            automated accessibility-tree check confirms labels and landmarks, not whether the pages
            are understandable by ear. Automated forced-colours and reflow checks are evidence
            only; a manual high-contrast, browser zoom and mobile screen-reader review is still
            open. No wider WCAG conformance claim is made.
          </li>
          <li>
            The map is a canvas. The same providers are listed in text on the Atlas page. Other
            maps have text lists or a trust list, but those alternatives are not a full equivalent
            for every map interaction.
          </li>
        </ul>
        <p className="fine">
          Read the method and the open manual protocol in the{' '}
          <Link to="/docs">docs page</Link>. The assurance position is on the{' '}
          <Link to="/coverage">Coverage page</Link>.
        </p>
      </section>
    </div>
  );
}

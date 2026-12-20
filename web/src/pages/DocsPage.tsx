import type { MouseEvent } from 'react';
import { Link } from 'react-router-dom';
import { APP_BUILD_DATE, APP_COMMIT, APP_VERSION, CHANGELOG, buildDateLabel } from '../lib/version';
import './DocsPage.css';

const RELEASES = CHANGELOG.filter((entry) => {
  const value = Number.parseFloat(entry.version);
  return value >= 1.6;
});

function jumpTo(event: MouseEvent<HTMLAnchorElement>, id: string) {
  event.preventDefault();
  document.getElementById(id)?.scrollIntoView({ block: 'start' });
}

export function DocsPage() {
  return (
    <div className="container page docs-page">
      <header className="page-head">
        <p className="eyebrow">Docs</p>
        <h1 className="display">How the atlas is built, and what each figure means.</h1>
        <p className="lede">
          A short technical record for the site: the pipeline, the provenance of a figure, how to
          add a metric, and the correction and suppression rules. It is written in plain English.
        </p>
        <p className="fine">
          Version v{APP_VERSION} · commit {APP_COMMIT} · built {buildDateLabel(APP_BUILD_DATE)}
        </p>
        <p className="fine">
          <Link to="/about">About this project: what the atlas is, who it is for and how it is built →</Link>
          <br />
          <Link to="/sitemap">Sitemap: every page in the atlas →</Link>
        </p>
      </header>

      <nav className="docs-nav" aria-label="On this page">
        <a href="#pipeline" onClick={(event) => jumpTo(event, 'pipeline')}>Pipeline</a>
        <a href="#provenance" onClick={(event) => jumpTo(event, 'provenance')}>Figure provenance</a>
        <a href="#add-metric" onClick={(event) => jumpTo(event, 'add-metric')}>Add a metric</a>
        <a href="#correction" onClick={(event) => jumpTo(event, 'correction')}>Correction and suppression</a>
        <a href="#tools" onClick={(event) => jumpTo(event, 'tools')}>Evidence and local tools</a>
        <a href="#changelog" onClick={(event) => jumpTo(event, 'changelog')}>Changelog</a>
      </nav>

      <section id="pipeline" className="docs-section">
        <p className="label">01 · Pipeline</p>
        <h2>From a published file to a page</h2>
        <ol className="docs-steps">
          <li>
            <b>Ingest.</b> A parser reads a published NHS England file into the local SQLite
            database. The file is cached under <span className="mono">data/cache/</span>, which is
            never committed.
          </li>
          <li>
            <b>Join.</b> Rows join to the 202 typed providers and the 36 statutory ICBs through the
            crosswalk. A row that cannot join stays out; it is not guessed into a trust.
          </li>
          <li>
            <b>Build measures.</b> Python builders calculate the published measure, period and
            denominator. No page calculates its own statistic.
          </li>
          <li>
            <b>Export.</b> Static JSON and CSV files are written to{' '}
            <span className="mono">samples/public/</span>. The manifest export adds a checksum,
            source and period for every file and metric.
          </li>
          <li>
            <b>Build the site.</b> Vite reads the exported files as static data. There is no
            database and no server at runtime.
          </li>
        </ol>
        <p className="fine">
          Build commands: <span className="mono">python -m pytest</span>,{' '}
          <span className="mono">cd web &amp;&amp; npm test</span>,{' '}
          <span className="mono">npx tsc -b</span>, <span className="mono">npm run build</span>.
          The GitHub Actions workflow runs the same checks before Pages deploys.
        </p>
      </section>

      <section id="provenance" className="docs-section">
        <p className="label">02 · Provenance</p>
        <h2>Where a figure comes from</h2>
        <p>
          Every figure on a page comes from a metric declaration in the{' '}
          <Link to="/manifest">manifest</Link>. The declaration gives the metric id and name, unit,
          numerator and denominator, source publication and URL, period, the build fetched time,
          the transform, the suppression rule, and the atlas version, commit and build id.
        </p>
        <p>
          A page must not show a metric that has no source and period. A Python test fails the build
          if a metric used by the site index has no declaration. The source link on a chart points
          to the publication, not to the atlas.
        </p>
        <p className="fine">
          The manifest is at <a href={`${import.meta.env.BASE_URL}data/manifest.json`}>data/manifest.json</a>. Each CSV has a
          companion <span className="mono">.meta.json</span> file with the same build stamp and
          checksum.
        </p>
      </section>

      <section id="add-metric" className="docs-section">
        <p className="label">03 · Add a metric</p>
        <h2>How to add a measure without inventing one</h2>
        <ol className="docs-steps">
          <li>Add the work area and parser under <span className="mono">atlas/</span>.</li>
          <li>
            Add the measure to <span className="mono">atlas/stats/measures.py</span> with its unit,
            direction, source and period. If the source does not publish a denominator, say so.
          </li>
          <li>Export it through <span className="mono">scripts/export_static.py</span> or the relevant builder.</li>
          <li>Add a card, chart or table only when the metric is declared in the site index.</li>
          <li>Run the manifest export and the traceability test. Fix the declaration before the page.</li>
          <li>Update the changelog below and bump the version.</li>
        </ol>
        <p className="fine">
          Do not add a threshold that the source does not publish. Do not fill a missing month. Say
          “not held” and name what would be needed to close the gap.
        </p>
      </section>

      <section id="correction" className="docs-section">
        <p className="label">04 · Rules</p>
        <h2>Correction and suppression</h2>
        <p>
          The exception queue uses three funnel dispersion models. A row is shown only after the
          hard data gates pass. The queue then applies the Benjamini-Hochberg correction across the
          tests in a measure and period. A row that does not survive the correction is held. Raw
          p-values are not used as a headline and are not shown on the watchlist.
        </p>
        <p>
          Materiality ranks a surviving row by the number of people affected, not by the size of a
          p-value. A statistically unusual row with no material gap is not presented as a call to
          act.
        </p>
        <p>
          Suppression follows the publisher. If a source suppresses a small count, the atlas keeps
          it missing. The atlas adds no second small-number rule to source counts. A site-level
          count below the published disclosure threshold is withheld where the source requires it,
          and the row says so.
        </p>
        <p className="fine">
          These rules are not a clinical safety case. This is a public-information dashboard built
          from published national statistics. It holds no patient-identifiable data and makes no
          clinical claim. Clinical decisions must not be made from it.
        </p>
      </section>

      <section id="tools" className="docs-section">
        <p className="label">05 · Evidence and local tools</p>
        <h2>Keep the source, compare fairly, and work offline</h2>
        <p>
          A <Link to="/evidence">trust evidence pack</Link> copies the latest figures, standards,
          not-held items, sources and build identity into JSON or a browser print. A “cite this
          figure” action on trust and national charts records the value, period, source and build
          for one figure. Neither adds a new number.
        </p>
        <p>
          <Link to="/compare">Compare</Link> keeps a group of up to eight providers in the address
          and in this browser. The national figure is the published funnel average where held. The
          page flags different periods and does not add case-mix adjustment. <Link to="/my-views">My
          views</Link> now records a local data snapshot and shows what changed since it was saved.
          It is not an alert and sends no email.
        </p>
        <p>
          <Link to="/source-health">Source health</Link> checks every work area against the
          freshness file. <Link to="/gaps">Data gaps</Link> lists missing sources, owners and
          priorities. Owner and priority are not held, so they are shown as not assigned and not
          set. <Link to="/changes">Provider changes</Link> compares snapshots only when a previous
          full snapshot exists; the committed file is a baseline, so it reports no change yet.
        </p>
        <p>
          The <Link to="/dictionary">metric dictionary</Link> and{' '}
          <a href={`${import.meta.env.BASE_URL}api/openapi.json`}>OpenAPI contract</a> describe the static files. The files are
          published with the site; no API server is hosted. The <Link to="/offline">offline field
          kit</Link> caches pages and data that you have opened. Map tiles and unvisited data still
          need a network.
        </p>
        <p className="fine">
          Travel times are opt-in. They send the postcode coordinate and up to five trust
          coordinates to the public OSRM demo service. They are car estimates, not public transport
          and not live traffic. If the service fails, no time is estimated.
        </p>
      </section>

      <section id="changelog" className="docs-section">
        <p className="label">06 · Changelog</p>
        <h2>v1.6.0 to v{APP_VERSION}</h2>
        <ol className="docs-changelog">
          {RELEASES.map((entry) => (
            <li key={entry.version}>
              <b>v{entry.version}</b>
              <span>{entry.text}</span>
            </li>
          ))}
        </ol>
      </section>

      <section className="method-block" aria-label="Still open">
        <h2 className="label">What remains open</h2>
        <p>
          Some Oversight Framework metrics have no trust-level series in this build. The atlas says
          so on each one. Closing those needs a new official data source, not a new calculation.
          Where a publication is late, the freshness page names the expected month and the days
          since the last release. The atlas does not fill the gap.
        </p>
        <p>
          A person has not completed a screen-reader walkthrough. The <Link to="/accessibility">accessibility
          page</Link> records what the automated gate covers and what is still manual. The atlas
          does not claim full WCAG 2.2 AA conformance before that review is signed off.
        </p>
        <p>
          The provider change page has a baseline only. A second full snapshot is needed before it
          can report openings, removals, renames or status changes. The page says so and does not
          show an empty result as “no change”.
        </p>
      </section>
    </div>
  );
}

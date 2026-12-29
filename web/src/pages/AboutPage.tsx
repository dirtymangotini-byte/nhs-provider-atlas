import { Link } from 'react-router-dom';
import { APP_BUILD_DATE, APP_COMMIT, APP_VERSION, buildDateLabel } from '../lib/version';
import './AboutPage.css';

const REPO_URL = 'https://github.com/dirtymangotini-byte/nhs-provider-atlas';

export function AboutPage() {
  return (
    <div className="container page about-page">
      <header className="page-head">
        <p className="eyebrow">About this project</p>
        <h1 className="display">A public atlas of NHS provider data, built from published sources.</h1>
        <p className="lede">
          Provider Atlas is a public website about health and care in England. It shows published
          figures for NHS trusts, integrated care boards (ICBs), and other health and care providers.
          Every figure keeps its source and period, and every gap is stated plainly.
        </p>
        <p className="fine">
          Version v{APP_VERSION} · commit {APP_COMMIT} · built {buildDateLabel(APP_BUILD_DATE)}
        </p>
      </header>

      <section className="about-grid" aria-label="What the atlas is and who it is for">
        <article className="about-card">
          <p className="label">What it is</p>
          <h2>One place to read the published picture</h2>
          <p>
            The atlas joins published national statistics with a directory of NHS providers. It
            does not publish new NHS figures. It puts existing published numbers in one place,
            names the publication behind each figure, and shows where data is missing.
          </p>
          <p>
            It is an independent project, not an NHS England product. It holds no
            patient-identifiable data and makes no clinical claim.
          </p>
        </article>

        <article className="about-card">
          <p className="label">Who it is for</p>
          <h2>Paths for NHS staff and the public, and a public record of the work</h2>
          <p>Each role has a short path on the hub:</p>
          <ul className="about-list">
            <li>Trust CEO or operations director: triage the pressure, then diagnose, validate and simulate.</li>
            <li>Service or clinical director: open diagnostic tests and cancer standards for the pathway.</li>
            <li>Operational or bed manager: diagnose the flow chain and compare the winter week.</li>
            <li>National team or analyst: read the national picture and check the evidence behind a flag.</li>
            <li>Matron or ward manager: read staff sickness and site outcomes.</li>
            <li>ICB or regional team: open the pressure table for your area and follow the trusts there.</li>
            <li>Clinical governance or QI lead: open the exception queue and the NOF domains.</li>
            <li>Patient or GP: choose a nearby option or find what is near a postcode.</li>
          </ul>
          <p>
            For clients and recruiters, the site is also a public record of the work behind it: a
            Python data pipeline, data analysis and automated checks, dashboard and map views, a
            static API contract, and a React and TypeScript front end.
          </p>
          <p className="about-links">
            <Link to="/hub">Find the path for your role →</Link>
            <a href={REPO_URL} target="_blank" rel="noreferrer">
              Source code on GitHub ↗
            </a>
          </p>
        </article>
      </section>

      <section className="about-section" aria-labelledby="about-data-title">
        <div className="chart-title">
          <h2 className="label" id="about-data-title">
            What data it holds
          </h2>
          <span className="fine">Published sources only, with the period on every figure</span>
        </div>
        <div className="about-grid">
          <article className="about-card">
            <h3>Monthly trust figures</h3>
            <p>
              NHS England monthly statistics for A&amp;E, waiting times, cancer, diagnostics,
              critical care, workforce, finance and local care capacity. The site index holds 202
              provider records, generated on 12 December 2026, with periods from August 2017 to
              November 2026.
            </p>
            <p className="about-links">
              <Link to="/at-a-glance?scope=national">National picture →</Link>
              <Link to="/triage">Triage the pressure →</Link>
            </p>
          </article>

          <article className="about-card">
            <h3>NHS Oversight Framework extract</h3>
            <p>
              A separate extract of NHS England&apos;s published quarterly NOF CSV files: six
              published quarters, 36 checksummed source files, and 201 trusts in the Q2 2026/27
              league table, published on 15 December 2026. The atlas independently derives and
              matches 3 of the 154 published codes; the other 151 are not verified and the site
              says so on each one.
            </p>
            <p className="about-links">
              <Link to="/nof">NOF overview and map →</Link>
              <Link to="/nof/about">How the NOF extract is built →</Link>
            </p>
          </article>

          <article className="about-card">
            <h3>Provider directory and ratings</h3>
            <p>
              Provider records from the NHS England Organisation Data Service and overall ratings
              from the Care Quality Commission. The directory holds GP practices, dentists,
              pharmacies, care homes, trusts and trust sites.
            </p>
            <p className="about-links">
              <Link to="/data/find">Find my provider →</Link>
              <Link to="/data/sources">Sources and dataset counts →</Link>
            </p>
          </article>

          <article className="about-card">
            <h3>Wider published data and international comparison</h3>
            <p>
              A catalogue of published national datasets from NHS England, NHS Digital, ONS,
              NHSBSA, UKHSA and OHID Fingertips, plus five international measures from the OECD.
            </p>
            <p className="about-links">
              <Link to="/published">Published data catalogue →</Link>
              <Link to="/international">How England compares →</Link>
            </p>
          </article>
        </div>
      </section>

      <section className="about-section" aria-labelledby="about-built-title">
        <div className="chart-title">
          <h2 className="label" id="about-built-title">
            How it is built
          </h2>
          <span className="fine">Python pipeline, static React site, published sources, checks</span>
        </div>
        <div className="about-steps">
          <article className="about-step">
            <span className="about-step-number" aria-hidden="true">
              01
            </span>
            <div>
              <h3>Python data pipeline</h3>
              <p>
                Parsers read published files into a local SQLite database. Builders calculate each
                published measure, period and denominator. The downloaded cache under{' '}
                <span className="mono">data/cache/</span> is never committed, and no page
                calculates its own statistic.
              </p>
            </div>
          </article>
          <article className="about-step">
            <span className="about-step-number" aria-hidden="true">
              02
            </span>
            <div>
              <h3>Static exports with a manifest</h3>
              <p>
                The pipeline writes static JSON and CSV files to{' '}
                <span className="mono">samples/public/</span>. A manifest records a checksum,
                source and period for every file and metric, and the static API contract describes
                the files in OpenAPI format.
              </p>
              <p className="about-links">
                <Link to="/manifest">Open the manifest →</Link>
                <Link to="/api">Open the API contract →</Link>
                <Link to="/dictionary">Metric dictionary →</Link>
              </p>
            </div>
          </article>
          <article className="about-step">
            <span className="about-step-number" aria-hidden="true">
              03
            </span>
            <div>
              <h3>Static React and TypeScript site</h3>
              <p>
                Vite builds a static React site from the exported files. There is no database and
                no API server at runtime. GitHub Pages publishes the built site, and the same
                static files serve the pages, maps, charts and offline field kit.
              </p>
              <p className="about-links">
                <Link to="/docs">Technical docs →</Link>
                <Link to="/offline">Offline field kit →</Link>
              </p>
            </div>
          </article>
          <article className="about-step">
            <span className="about-step-number" aria-hidden="true">
              04
            </span>
            <div>
              <h3>Published sources and stated gaps</h3>
              <p>
                Every figure names its source publication and period. Where a source is silent or
                a publication is late, the page says so. The data gaps register and freshness page
                list what is missing without filling it.
              </p>
              <p className="about-links">
                <Link to="/gaps">Data gaps →</Link>
                <Link to="/freshness">Freshness →</Link>
                <Link to="/data/sources">Sources →</Link>
              </p>
            </div>
          </article>
          <article className="about-step">
            <span className="about-step-number" aria-hidden="true">
              05
            </span>
            <div>
              <h3>Automated checks before publish</h3>
              <p>
                GitHub Actions runs Python tests, web unit tests, TypeScript checks, the production
                build and Playwright browser tests, including axe WCAG 2.2 AA checks on the main
                routes at phone and desktop widths. The accessibility page records what the
                automated gate covers and what is still a manual check.
              </p>
              <p className="about-links">
                <Link to="/accessibility">Accessibility record →</Link>
              </p>
            </div>
          </article>
        </div>
      </section>

      <section className="about-section" aria-labelledby="about-live-title">
        <div className="chart-title">
          <h2 className="label" id="about-live-title">
            See each part live
          </h2>
          <span className="fine">Pages on this site that show the pipeline, the data and the checks</span>
        </div>
        <ul className="about-live-links">
          <li>
            <Link to="/data/find">Find a provider</Link>
            <span>Provider directory and metrics</span>
          </li>
          <li>
            <Link to="/data/compare">Compare providers</Link>
            <span>Like-for-like comparison</span>
          </li>
          <li>
            <Link to="/data/metric">One metric across every provider</Link>
            <span>Ranking, map and area breakdowns</span>
          </li>
          <li>
            <Link to="/nof/map">NOF map</Link>
            <span>Published Oversight Framework segments</span>
          </li>
          <li>
            <Link to="/triage">Triage the pressure</Link>
            <span>The four-step working path</span>
          </li>
          <li>
            <Link to="/manifest">Manifest</Link>
            <span>Checksums, sources and periods</span>
          </li>
          <li>
            <Link to="/statistics">Statistics</Link>
            <span>Published source counts and dates</span>
          </li>
          <li>
            <Link to="/docs">Docs</Link>
            <span>Pipeline, provenance and rules</span>
          </li>
        </ul>
      </section>

      <section className="method-block" aria-label="What the atlas does not do">
        <h2 className="label">What it does not do</h2>
        <p>
          The atlas does not invent a threshold, fill a missing month, or turn a published count
          into a clinical judgement. It does not collect patient-identifiable data and it does not
          replace the official NHS England publications or dashboard. Where a value is not held,
          the page shows not held and says what would be needed to close the gap.
        </p>
        <p className="fine">
          Read the <Link to="/docs">technical docs</Link> for the rules, the{' '}
          <Link to="/accessibility">accessibility record</Link> for what is tested, and the{' '}
          <Link to="/gaps">data gaps register</Link> for what remains open.
        </p>
      </section>
    </div>
  );
}

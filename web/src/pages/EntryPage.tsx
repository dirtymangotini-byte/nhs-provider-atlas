import { Link } from 'react-router-dom';
import { LatestDataStrip } from '../components/LatestDataStrip';

export function EntryPage() {
  return (
    <div className="entry-page">
      <header className="entry-hero">
        <p className="entry-eyebrow">Provider Atlas</p>
        <h1>Two doors into NHS provider data.</h1>
        <p className="entry-lede">
          Choose the door that fits the task. The Data door shows published metrics and rankings.
          The Insights door reads the same figures for change, comparisons, similar trusts and flow.
        </p>
      </header>

      <section className="entry-doors" aria-label="Choose a door">
        <article className="entry-door entry-door--data" aria-labelledby="door-data-title">
          <div className="entry-door-top">
            <p className="entry-door-label">Door 01 · Data</p>
            <span className="entry-door-badge">Open now</span>
          </div>
          <h2 id="door-data-title">Metrics and rankings</h2>
          <p>
            A clean gateway to provider figures: find any provider we hold data for, compare any
            providers on a like-for-like basis, follow one metric across every provider, and read
            the NHS Oversight Framework league table and segments.
          </p>
          <div className="entry-door-visual entry-door-visual--data" aria-hidden="true">
            <span />
            <span />
            <span />
            <span />
          </div>
          <ul className="entry-door-list">
            <li>Find my provider: every provider type and held metric</li>
            <li>Compare any providers on a like-for-like basis</li>
            <li>One metric across every provider</li>
            <li>NOF league table &amp; oversight</li>
            <li>Sources and dataset counts</li>
          </ul>
          <Link to="/data" className="entry-door-button entry-door-button--data">
            Enter the Data door <span aria-hidden="true">→</span>
          </Link>
        </article>

        <article className="entry-door entry-door--insights" aria-labelledby="door-insights-title">
          <div className="entry-door-top">
            <p className="entry-door-label">Door 02 · Insights</p>
            <span className="entry-door-badge">Open now</span>
          </div>
          <h2 id="door-insights-title">Analysis and patterns</h2>
          <p>
            A different reading of the same data: time series with control charts, comparisons
            with peers and the wider system, groups of trusts that look alike, and patient flow.
          </p>
          <div className="entry-door-visual entry-door-visual--insights" aria-hidden="true">
            <span />
            <span />
            <span />
            <span />
          </div>
          <ul className="entry-door-list">
            <li>Time series and SPC</li>
            <li>Peer, ICB, region and England comparisons</li>
            <li>Similar trusts and clustering</li>
            <li>System flow and known gaps</li>
          </ul>
          <Link to="/insights" className="entry-door-button entry-door-button--insights">
            Enter the Insights door <span aria-hidden="true">→</span>
          </Link>
        </article>
      </section>

      <section className="entry-lookup" aria-labelledby="entry-lookup-title">
        <div>
          <h2 id="entry-lookup-title">Look up one provider or postcode</h2>
          <p>Two short cuts for one question. The two doors above stay the main way in.</p>
        </div>
        <div className="entry-lookup-links">
          <Link to="/data/find" className="entry-lookup-link">
            Find my provider <span aria-hidden="true">→</span>
          </Link>
          <Link to="/postcode" className="entry-lookup-link">
            What is near a postcode? <span aria-hidden="true">→</span>
          </Link>
        </div>
      </section>

      <LatestDataStrip />

      <p className="entry-note">
        The current targets are the 2026/27 planning floors on{' '}
        <Link to="/standards-2027">Standards floors</Link>. Older standards are labelled legacy.
        Every figure in the Data door keeps its period and source. Where a value is not held, the
        page says so. Looking for the earlier atlas views?{' '}
        <Link to="/hub">Find the path for your role</Link>.{' '}
        <Link to="/about">About this project</Link>.
      </p>
    </div>
  );
}

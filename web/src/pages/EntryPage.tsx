import { Link } from 'react-router-dom';

export function EntryPage() {
  return (
    <div className="entry-page">
      <header className="entry-hero">
        <p className="entry-eyebrow">Provider Atlas</p>
        <h1>Two doors into NHS provider data.</h1>
        <p className="entry-lede">
          Choose the door that fits the task. The Data door shows published metrics and rankings.
          The Insights door will hold analysis and grouping in the next piece.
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
            A clean gateway to provider figures: find a trust or provider, compare key measures
            side by side, and read the NHS Oversight Framework league table and segments.
          </p>
          <div className="entry-door-visual entry-door-visual--data" aria-hidden="true">
            <span />
            <span />
            <span />
            <span />
          </div>
          <ul className="entry-door-list">
            <li>Find my provider</li>
            <li>Compare providers with ranks</li>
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
            <span className="entry-door-badge entry-door-badge--next">Coming next</span>
          </div>
          <h2 id="door-insights-title">Analysis and patterns</h2>
          <p>
            A different reading of the same data: statistical analysis, SPC, correlations and
            groups of trusts that look alike. This door is a stub for now.
          </p>
          <div className="entry-door-visual entry-door-visual--insights" aria-hidden="true">
            <span />
            <span />
            <span />
            <span />
          </div>
          <ul className="entry-door-list">
            <li>Statistical analysis and SPC</li>
            <li>Correlations</li>
            <li>Trust grouping and clustering</li>
          </ul>
          <Link to="/insights" className="entry-door-button entry-door-button--insights">
            Preview the Insights door <span aria-hidden="true">→</span>
          </Link>
        </article>
      </section>

      <p className="entry-note">
        Every figure in the Data door keeps its period and source. Where a value is not held, the
        page says so. Looking for the earlier atlas views?{' '}
        <Link to="/hub">Open the full atlas tools</Link>.
      </p>
    </div>
  );
}

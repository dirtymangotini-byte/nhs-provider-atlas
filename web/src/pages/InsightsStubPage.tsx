import { Link } from 'react-router-dom';

export function InsightsStubPage() {
  return (
    <div className="insights-page">
      <header className="insights-hero">
        <p className="insights-eyebrow">Insights door</p>
        <h1>Coming in the next piece.</h1>
        <p className="insights-lede">
          This door is not open yet. Nothing on this page is a finding, and no figures are shown
          here.
        </p>
      </header>

      <section className="insights-panel" aria-labelledby="insights-planned">
        <h2 id="insights-planned">What this door will hold</h2>
        <p>
          The Insights door will read the same published data from different angles:
        </p>
        <ul className="insights-list">
          <li>Statistical analysis and SPC</li>
          <li>Correlations between measures</li>
          <li>Grouping trusts that look alike</li>
        </ul>
        <p className="insights-small">
          No analysis is built yet. Until it is, use the Data door for metrics and rankings.
        </p>
      </section>

      <p className="insights-actions">
        <Link to="/data" className="insights-link">
          Open the Data door <span aria-hidden="true">→</span>
        </Link>
        <Link to="/" className="insights-link insights-link--quiet">
          Back to all doors
        </Link>
      </p>
    </div>
  );
}

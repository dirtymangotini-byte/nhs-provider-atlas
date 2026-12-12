import { Link } from 'react-router-dom';
import { CANNOT_TELL, INTERNATIONAL_YEAR, MEASURES, UK_NOTE, type InternationalMeasure } from '../lib/international';
import './InternationalPage.css';

function formatValue(measure: InternationalMeasure, value: number): string {
  const number = value.toFixed(measure.decimals);
  if (measure.unit === '% of admissions') return `${number}%`;
  return number;
}

function MeasureBars({ measure }: { measure: InternationalMeasure }) {
  const max = Math.max(...measure.rows.map((row) => row.value));
  return (
    <article className="intl-measure" aria-label={measure.title}>
      <div className="intl-measure-head">
        <h2 className="label">{measure.title}</h2>
        <span className="fine">{measure.period}</span>
      </div>
      <table className="intl-table">
        <caption className="sr-only">
          {measure.title}, {measure.period}
        </caption>
        <thead>
          <tr>
            <th scope="col">Country</th>
            <th scope="col">Bar</th>
            <th scope="col">Figure</th>
          </tr>
        </thead>
        <tbody>
          {measure.rows.map((row) => (
            <tr key={`${measure.key}-${row.country}`} className={row.uk ? 'is-uk' : undefined}>
              <th scope="row">{row.country}</th>
              <td className="intl-bar-cell">
                <span
                  className="intl-bar"
                  style={{ width: `${Math.max(2, (row.value / max) * 100)}%` }}
                  aria-hidden="true"
                />
              </td>
              <td className="intl-value">
                {formatValue(measure, row.value)}
                <span className="intl-unit"> {measure.unit}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="intl-source">
        {measure.source}. {INTERNATIONAL_YEAR}.
      </p>
      {measure.standardisation && <p className="fine">{measure.standardisation}</p>}
      <p className="intl-takeaway">{measure.takeaway}</p>
    </article>
  );
}

export function InternationalPage() {
  return (
    <div className="container page intl-page">
      <header className="page-head">
        <p className="eyebrow">International</p>
        <h1 className="display">How England compares.</h1>
        <p className="lede">
          These are comparable international figures, and they set context. They do not measure the
          same thing as our monthly trust measures: they are standardised national figures for one
          year, not a trust's latest month.
        </p>
      </header>

      <p className="intl-note" role="note">
        {UK_NOTE}
      </p>

      <div className="intl-grid">
        {MEASURES.map((measure) => (
          <MeasureBars key={measure.key} measure={measure} />
        ))}
      </div>

      <section className="intl-limits" aria-label="What this page cannot tell you">
        <h2 className="label">What this page cannot tell you</h2>
        <ul>
          {CANNOT_TELL.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
        <p className="fine">
          Source for every figure on this page is the{' '}
          <a href="https://www.oecd.org/en/publications/health-at-a-glance-2025_15a55280-en/united-kingdom_82034050-en.html">
            OECD Health at a Glance 2025 country note for the United Kingdom
          </a>
          . Data year 2023. OECD content is CC BY 4.0.
        </p>
      </section>

      <p className="intl-back">
        <Link to="/at-a-glance">Back to the national monthly picture →</Link>
      </p>
    </div>
  );
}

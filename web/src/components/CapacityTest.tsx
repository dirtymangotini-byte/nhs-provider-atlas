import { Link } from 'react-router-dom';
import type { LocalCapacityTest } from '../api/types';
import './CapacityTest.css';

function value(value: number | null): string {
  return value === null ? 'Not available' : value.toFixed(1);
}

function pValue(value: number | null): string {
  return value === null ? 'not available' : value.toFixed(3);
}

export function CapacityTestPanel({
  test,
  linkToPage = false,
}: {
  test: LocalCapacityTest;
  linkToPage?: boolean;
}) {
  const metrics = [
    ['care_home_beds', test.metrics.care_home_beds],
    ['gp_practices', test.metrics.gp_practices],
  ] as const;

  return (
    <section className="capacity-test" aria-label="Back-door label and local capacity">
      <div className="chart-title">
        <h2 className="label">Does the back-door label match local capacity?</h2>
        <span className="fine">Two-sided test · one cross-section</span>
      </div>
      <p className="capacity-test-lede">
        The test compares the trusts labelled back-door block with the trusts labelled front-door
        pressure. It uses the same flow-chain label for the latest published month. It does not
        set a capacity threshold and it does not claim cause.
      </p>

      <div className="table-wrap" tabIndex={0}>
        <table className="results-table capacity-test-table">
          <thead>
            <tr>
              <th scope="col">Measure</th>
              <th scope="col">Back-door block</th>
              <th scope="col">Front-door pressure</th>
              <th scope="col">Test</th>
              <th scope="col">Result</th>
            </tr>
          </thead>
          <tbody>
            {metrics.map(([key, metric]) => (
              <tr key={key}>
                <th scope="row" className="name-cell">
                  {metric.label}
                  <span className="subline">{metric.unit}</span>
                </th>
                <td data-label="Back-door block">
                  <b>{value(metric.groups['back-door block'].median)}</b>
                  <span className="subline">n={metric.groups['back-door block'].n}</span>
                </td>
                <td data-label="Front-door pressure">
                  <b>{value(metric.groups['front-door pressure'].median)}</b>
                  <span className="subline">n={metric.groups['front-door pressure'].n}</span>
                </td>
                <td data-label="Test">
                  {metric.test.test}
                  <span className="subline">
                    U={metric.test.u ?? '—'} · p={pValue(metric.test.p)}
                  </span>
                </td>
                <td data-label="Result">
                  <span className={`capacity-result${metric.difference ? ' is-different' : ''}`}>
                    {metric.conclusion}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="capacity-test-lines">
        {metrics.map(([key, metric]) => (
          <p key={key} className="capacity-test-line">
            {metric.sentence}
          </p>
        ))}
      </div>

      <p className="capacity-test-summary">{test.summary}</p>

      {linkToPage && (
        <p className="fine">
          <Link to="/capacity">See every trust on the local capacity comparator →</Link>
        </p>
      )}

      <div className="capacity-caveats">
        <p className="label">What this test cannot say</p>
        <ul>
          {test.caveats.map((caveat) => (
            <li key={caveat}>{caveat}</li>
          ))}
        </ul>
      </div>
    </section>
  );
}

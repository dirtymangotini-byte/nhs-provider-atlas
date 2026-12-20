import { Link } from 'react-router-dom';
import { CsvTableButton } from './CsvButton';
import {
  formatRankingValue,
  ranksFor,
  sortRankingRows,
  worstFirstDirection,
  type RankDirection,
  type RankingMetric,
  type RankingRow,
} from '../lib/rankings';
import './TrustRanking.css';

type Props = {
  metrics: RankingMetric[];
  rows: RankingRow[];
  metricKey: string;
  direction: RankDirection;
  onSort: (metricKey: string, direction: RankDirection) => void;
  fullListHref?: string;
};

export function TrustRanking({
  metrics,
  rows,
  metricKey,
  direction,
  onSort,
  fullListHref,
}: Props) {
  const active = metrics.find((metric) => metric.key === metricKey) ?? metrics[0];
  const ordered = sortRankingRows(rows, active.key, direction);
  const ranks = ranksFor(ordered, active.key);
  const heldCount = ordered.filter((row) => row.values[active.key] !== null && row.values[active.key] !== undefined).length;
  const missingCount = ordered.length - heldCount;

  const choose = (key: string) => {
    const metric = metrics.find((item) => item.key === key);
    onSort(key, worstFirstDirection(metric));
  };

  return (
    <div className="rank-panel">
      <div className="rank-controls">
        <label className="field rank-picker">
          <span>Sort by</span>
          <select value={active.key} onChange={(event) => choose(event.target.value)}>
            {metrics.map((metric) => (
              <option key={metric.key} value={metric.key}>
                {metric.label}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="button-link rank-direction"
          onClick={() => onSort(active.key, direction === 'desc' ? 'asc' : 'desc')}
        >
          {direction === 'desc' ? 'Highest first ↓' : 'Lowest first ↑'}
        </button>
        {fullListHref && (
          <Link className="button-link rank-full-link" to={fullListHref}>
            Open the full trust list →
          </Link>
        )}
      </div>

      <div className="rank-table-wrap">
        <table className="results-table rank-table" id={`rank-table-${active.key}`}>
          <caption className="visually-hidden">
            All providers ranked within published provider type by {active.label},{' '}
            {direction === 'desc' ? 'highest first' : 'lowest first'}
          </caption>
          <thead>
            <tr>
              <th scope="col" className="rank-number-head">
                Rank
              </th>
              <th scope="col" className="rank-trust-head">
                Trust
              </th>
              {metrics.map((metric) => {
                const isActive = metric.key === active.key;
                return (
                  <th
                    key={metric.key}
                    scope="col"
                    className={`rank-metric rank-${metric.key}${isActive ? ' is-active' : ''}${
                      metric.key === 'pressure' ? ' rank-pressure' : ''
                    }`}
                    aria-sort={
                      isActive ? (direction === 'asc' ? 'ascending' : 'descending') : 'none'
                    }
                  >
                    <button
                      type="button"
                      className="rank-sort"
                      onClick={() =>
                        onSort(metric.key, isActive ? (direction === 'desc' ? 'asc' : 'desc') : worstFirstDirection(metric))
                      }
                      aria-label={`Sort by ${metric.label}`}
                    >
                      <abbr title={metric.label}>{metric.short}</abbr>
                      <span aria-hidden="true" className="rank-arrow">
                        {isActive ? (direction === 'desc' ? '↓' : '↑') : '↕'}
                      </span>
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {ordered.map((row) => (
              <tr key={row.trust.code}>
                <td className="rank-number">{ranks.get(row.trust.code) ?? '—'}</td>
                <td className="rank-trust">
                  <Link to={`/trusts/${row.trust.code}`}>{row.trust.name}</Link>
                  <span className="subline">
                    {row.trust.code}
                    {row.trust.provider_type_label ? ` · ${row.trust.provider_type_label}` : ''}
                    {row.trust.region ? ` · ${row.trust.region}` : ''}
                  </span>
                </td>
                {metrics.map((metric) => {
                  const isActive = metric.key === active.key;
                  return (
                    <td
                      key={metric.key}
                      className={`rank-metric rank-value rank-${metric.key}${
                        isActive ? ' is-active' : ''
                      }${metric.key === 'pressure' ? ' rank-pressure' : ''}`}
                    >
                      {formatRankingValue(metric, row.values[metric.key])}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="fine rank-coverage">
        <strong>Coverage.</strong> {heldCount} of {ordered.length} providers hold a value for{' '}
        {active.label} in their latest published period; {missingCount} are missing (not held and
        shown as a dash).
      </p>
      <div className="csv-action">
        <CsvTableButton
          tableId={`rank-table-${active.key}`}
          filename={`ranking-${active.key}`}
          meta={{
            source: 'Published NHS England statistics; atlas pressure index where shown',
            period: 'Latest published month held per provider for each measure',
            note: 'Ranks restart within each published provider type. The pressure score is an atlas index: four measures scored 0 to 4 with equal weights, total out of 16. It is not an NHS England published measure.',
          }}
        />
      </div>
      <p className="fine rank-note">
        Ranked by {active.label.toLowerCase()}, {direction === 'desc' ? 'highest' : 'lowest'} first,
        within the published provider type. Ranks restart in each type, so a community trust is
        never ranked against an acute trust. Each figure is the provider&apos;s latest published
        month for that measure. A dash means the measure is not held for that provider. Pressure
        is an atlas index: a banded composite of four measures, 0 to 4 each with equal weights,
        adding to 16. It is not an NHS England published measure and not a CQC rating.{' '}
        <Link to="/pressure">How the pressure score works →</Link>
      </p>
    </div>
  );
}

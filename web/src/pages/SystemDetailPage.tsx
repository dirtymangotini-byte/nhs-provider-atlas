import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { fetchSystem } from '../api/client';
import { PageBriefing } from '../components/PageBriefing';
import { regionForName } from '../lib/scope';
import './SystemDetailPage.css';

function signed(value: number | null | undefined, unit: string): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  const sign = value > 0 ? '+' : '';
  if (unit === '%') return `${sign}${value.toFixed(1)}%`;
  if (unit === 'per 1,000') return `${sign}${value.toFixed(1)}`;
  return `${sign}${new Intl.NumberFormat('en-GB').format(Math.round(value))}`;
}

function figure(value: number | null | undefined, unit: string): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  if (unit === '%') return `${value.toFixed(1)}%`;
  if (unit === 'per 1,000') return value.toFixed(1);
  return new Intl.NumberFormat('en-GB').format(Math.round(value));
}

export function SystemDetailPage({ code: given }: { code?: string } = {}) {
  const params = useParams();
  const code = given ?? params.code ?? '';
  const { data, isPending, isError } = useQuery({
    queryKey: ['system', code],
    queryFn: () => fetchSystem(code),
    enabled: Boolean(code),
    retry: false,
    staleTime: Infinity,
  });

  if (isPending) {
    return (
      <div className="container page">
        <p className="eyebrow">Systems</p>
        <p className="lede">Loading the area…</p>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="container page">
        <p className="eyebrow">Systems</p>
        <h1 className="display">No ICB or region with this code.</h1>
        <p className="lede">
          The code {code || '(none)'} is not in the rollup. Go back to the{' '}
          <Link to="/systems">system list</Link>.
        </p>
      </div>
    );
  }

  const kind = data.kind === 'icb' ? 'ICB' : 'Region';

  return (
    <div className="container page system-page">
      <Link to="/systems?scope=national" className="back">
        ← All ICBs and regions
      </Link>

      <header className="page-head">
        <p className="eyebrow">
          {kind} · {data.trust_count} trusts
        </p>
        <h1 className="display">{data.name}</h1>
        <p className="lede">
          {data.region ? `${data.region}. ` : ''}
          Rank {data.ranked} of {data.of} by average monthly pressure. The figures below are the
          latest month held for each measure.
        </p>
      </header>

      <PageBriefing page="systems" />

      <p className="sys-note" role="note">
        {data.note}
      </p>

      <nav className="trust-related" aria-label="Related pages">
        {data.region && regionForName(data.region) && (
          <Link to={`/systems?region=${regionForName(data.region)?.code}`}>
            Its region: {data.region}
          </Link>
        )}
        <Link to={`/pressure?${data.kind === 'icb' ? `icb=${data.code}` : `region=${regionForName(data.region)?.code ?? data.code}`}`}>
          Pressure league
        </Link>
        <Link to={`/at-a-glance?${data.kind === 'icb' ? `icb=${data.code}` : `region=${regionForName(data.region)?.code ?? data.code}`}`}>
          Its figures at a glance
        </Link>
        <Link to={`/systems?scope=national`}>All ICBs and regions</Link>
      </nav>

      <section aria-label="Area figures">
        <div className="chart-title">
          <h2 className="label">The area in one table</h2>
          <span className="fine">Best and worst trust behind each figure</span>
        </div>
        <div className="table-wrap" tabIndex={0}>
          <table className="results-table sys-detail-table">
            <thead>
              <tr>
                <th scope="col">Measure</th>
                <th scope="col">This area</th>
                <th scope="col">Best trust</th>
                <th scope="col">Worst trust</th>
              </tr>
            </thead>
            <tbody>
              {data.measures.map((measure) => (
                <tr key={measure.key}>
                  <td className="name-cell">
                    {measure.label}
                    <span className="subline">
                      {measure.trusts_reporting} of {data.trust_count} trusts report it
                    </span>
                  </td>
                  <td className="mono">{figure(measure.value, measure.unit)}</td>
                  <td>
                    {measure.best !== undefined && measure.best_code ? (
                      <Link to={`/trusts/${measure.best_code}`}>
                        {figure(measure.best, measure.unit)} · {measure.best_name}
                      </Link>
                    ) : (
                      <span className="muted">Not a trust-level figure</span>
                    )}
                  </td>
                  <td>
                    {measure.worst !== undefined && measure.worst_code ? (
                      <Link to={`/trusts/${measure.worst_code}`}>
                        {figure(measure.worst, measure.unit)} · {measure.worst_name}
                      </Link>
                    ) : (
                      <span className="muted">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-label="Change in the latest month">
        <div className="chart-title">
          <h2 className="label">Change in the latest month</h2>
          <span className="fine">Against the month before and the same month last year</span>
        </div>
        <div className="table-wrap" tabIndex={0}>
          <table className="results-table sys-trend-table">
            <thead>
              <tr>
                <th scope="col">Measure</th>
                <th scope="col">Latest</th>
                <th scope="col">Previous</th>
                <th scope="col">Change</th>
                <th scope="col">Same month last year</th>
                <th scope="col">Year on year</th>
              </tr>
            </thead>
            <tbody>
              {data.measures.map((measure) => (
                <tr key={measure.key}>
                  <td className="name-cell">{measure.label}</td>
                  <td className="mono">{figure(measure.value, measure.unit)}</td>
                  <td className="mono">{figure(measure.previous, measure.unit)}</td>
                  <td className="mono">{signed(measure.change, measure.unit)}</td>
                  <td className="mono">{figure(measure.year_ago, measure.unit)}</td>
                  <td className="mono">{signed(measure.yoy, measure.unit)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="fine">
          Same month last year is the same calendar month. A dash means the data does not hold that
          month. Change compares the latest month with the month before.
        </p>
      </section>

      {(() => {
        const scored = data.trusts
          .filter((trust) => trust.pressure)
          .sort((a, b) => (b.pressure?.score ?? 0) - (a.pressure?.score ?? 0));
        if (scored.length === 0) return null;
        const worst = scored[0];
        const best = scored[scored.length - 1];
        return (
          <section aria-label="Pressure extremes">
            <div className="chart-title">
              <h2 className="label">Most and least pressure in this area</h2>
              <span className="fine">Monthly pressure score, not live OPEL</span>
            </div>
            <div className="related-figures">
              <div>
                <span className="label">Most pressure</span>
                <p>
                  <Link to={`/trusts?trust=${worst.code}`}>{worst.name}</Link>
                </p>
                <span className="fine">
                  {worst.pressure?.score} of {worst.pressure?.max}
                </span>
              </div>
              <div>
                <span className="label">Least pressure</span>
                <p>
                  <Link to={`/trusts?trust=${best.code}`}>{best.name}</Link>
                </p>
                <span className="fine">
                  {best.pressure?.score} of {best.pressure?.max}
                </span>
              </div>
            </div>
          </section>
        );
      })()}

      <section aria-label="Trusts in this area">
        <div className="chart-title">
          <h2 className="label">Trusts in this area</h2>
          <span className="fine">{data.trusts.length} trusts</span>
        </div>
        <div className="table-wrap sys-trusts-wrap">
          <table className="results-table sys-detail-table sys-trusts">
            <thead>
              <tr>
                <th scope="col">Trust</th>
                {data.measures.map((measure) => (
                  <th scope="col" key={measure.key}>
                    {measure.label}
                  </th>
                ))}
                <th scope="col">Pressure</th>
              </tr>
            </thead>
            <tbody>
              {data.trusts.map((trust) => (
                <tr key={trust.code}>
                  <td className="name-cell">
                    <Link to={`/trusts?trust=${trust.code}`}>{trust.name}</Link>
                    <span className="subline">
                      {trust.code}
                      {trust.region ? ` · ${trust.region}` : ''}
                    </span>
                  </td>
                  {data.measures.map((measure) => (
                    <td className="mono" key={measure.key}>
                      {figure(trust.measures[measure.key], measure.unit)}
                    </td>
                  ))}
                  <td className="sys-pressure">
                    {trust.pressure ? (
                      <Link to={`/pressure?trust=${trust.code}`}>
                        {trust.pressure.score} of {trust.pressure.max}
                      </Link>
                    ) : (
                      'No score'
                    )}
                  </td>
                </tr>
              ))}
              {data.trusts.length === 0 && (
                <tr>
                  <td colSpan={2 + data.measures.length} className="empty">
                    No trust in this area holds figures in this build.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="fine">
          Pressure is our own monthly score, built from published figures. It is not live OPEL. See{' '}
          <Link to="/pressure">how the score is built</Link>.
        </p>
      </section>

      <p className="fine">
        Period: the latest month held for each measure. Source: NHS England statistics, Open
        Government Licence v3.0.
      </p>
    </div>
  );
}

import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { SystemDetailPage } from './SystemDetailPage';
import { PageBriefing } from '../components/PageBriefing';
import { resolveRegion } from '../lib/scope';
import { fetchSiteIndex } from '../api/client';
import type { SystemMeasure, SystemSummary } from '../api/types';
import { periodLabel } from '../lib/trusts';
import './SystemsPage.css';

function figure(value: number | null | undefined, unit: string): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  if (unit === '%') return `${value.toFixed(1)}%`;
  if (unit === 'per 1,000') return value.toFixed(1);
  return new Intl.NumberFormat('en-GB').format(Math.round(value));
}

function signed(value: number | null | undefined, unit: string): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  const sign = value > 0 ? '+' : '';
  if (unit === '%') return `${sign}${value.toFixed(1)}%`;
  if (unit === 'per 1,000') return `${sign}${value.toFixed(1)}`;
  return `${sign}${new Intl.NumberFormat('en-GB').format(Math.round(value))}`;
}

function pressureText(area: SystemSummary): string {
  if (area.pressure === null) return 'No score';
  return `${area.pressure.toFixed(1)} of ${area.pressure_max}`;
}

function SpreadCard({
  area,
  measure,
  low,
  high,
}: {
  area: SystemSummary;
  measure: SystemMeasure | undefined;
  low: number;
  high: number;
}) {
  if (!measure || measure.best === undefined || measure.worst === undefined) {
    return null;
  }
  const span = high - low || 1;
  const left = ((Math.min(measure.best, measure.worst) - low) / span) * 100;
  const width = Math.max(((Math.abs(measure.best - measure.worst) / span) * 100), 1);
  const marker = measure.value === null ? null : ((measure.value - low) / span) * 100;

  return (
    <article className="sys-spread-card" aria-label={`${area.name} spread`}>
      <div className="sys-spread-head">
                  <h3>
          <Link to={`/systems?icb=${area.code}`}>{area.name}</Link>
        </h3>
        <span className="mono">{figure(measure.value, measure.unit)}</span>
      </div>
      <div className="sys-bar" role="img" aria-label={`${measure.label}: ${figure(measure.worst, measure.unit)} to ${figure(measure.best, measure.unit)}`}>
        <span className="sys-bar-range" style={{ left: `${left}%`, width: `${width}%` }} />
        {marker !== null && <span className="sys-bar-marker" style={{ left: `${marker}%` }} />}
      </div>
      <p className="fine sys-spread-line">
        Best{' '}
        <Link to={`/trusts/${measure.best_code}`}>
          {figure(measure.best, measure.unit)} {measure.best_name}
        </Link>
        {' · '}Worst{' '}
        <Link to={`/trusts/${measure.worst_code}`}>
          {figure(measure.worst, measure.unit)} {measure.worst_name}
        </Link>
      </p>
    </article>
  );
}

export function SystemsPage() {
  const { data, isPending, isError } = useQuery({
    queryKey: ['site-index'],
    queryFn: fetchSiteIndex,
    staleTime: Infinity,
  });
  const [measureKey, setMeasureKey] = useState('ae_4h');
  const [searchParams] = useSearchParams();
  const scopedIcb = searchParams.get('icb');
  const scopedRegion = resolveRegion(searchParams.get('region'));

  const systems = data?.systems;
  const keys = systems?.icbs[0]?.measures ?? [];
  const chosen = keys.find((measure) => measure.key === measureKey) ?? keys[0];

  const scale = useMemo(() => {
    if (!chosen) return { low: 0, high: 100 };
    const values = (systems?.icbs ?? [])
      .flatMap((area) => area.measures)
      .filter((measure) => measure.key === chosen.key)
      .flatMap((measure) => [measure.best, measure.worst])
      .filter((value): value is number => value !== undefined);
    if (values.length === 0) return { low: 0, high: 100 };
    const low = Math.min(...values);
    const high = Math.max(...values);
    return high === low ? { low: low - 1, high: high + 1 } : { low, high };
  }, [chosen, systems]);

  if (scopedIcb) return <SystemDetailPage code={scopedIcb.toUpperCase()} />;
  if (scopedRegion) return <SystemDetailPage code={`region-${scopedRegion.slug}`} />;

  if (isPending) {
    return (
      <div className="container page">
        <p className="eyebrow">Systems</p>
        <p className="lede">Loading the ICB and region rollup…</p>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="container page">
        <p className="eyebrow">Systems</p>
        <h1 className="display">The system rollup is not available.</h1>
        <p className="lede">The exported data files are missing from this build.</p>
      </div>
    );
  }

  if (!systems || systems.icbs.length === 0) {
    return (
      <div className="container page">
        <p className="eyebrow">Systems</p>
        <h1 className="display">The system rollup is not in this build.</h1>
        <p className="lede">
          This build does not hold the ICB and region figures. Rebuild the export with{' '}
          <code>python scripts/export_public.py</code> to add them.
        </p>
      </div>
    );
  }

  return (
    <div className="container page systems-page">
      <header className="page-head">
        <p className="eyebrow">Systems</p>
        <h1 className="display">The layer above the trust.</h1>
        <p className="lede">
          Every measure rolled up to its integrated care board (ICB) and region, with the best and
          worst trust inside each area. The average hides a lot: a calm ICB can hold a struggling
          hospital, and the spread shows it.
        </p>
      </header>

      <PageBriefing page="systems" />

      <p className="sys-note" role="note">
        {systems.note}
      </p>
      <p className="fine">
        {systems.period ? `Figures are the latest month held for each measure. ` : ''}
        Mapping: {systems.mapping_source}
        {systems.mapping_fetched ? `, fetched ${systems.mapping_fetched}` : ''}.
      </p>

      <section aria-label="ICBs ranked">
        <div className="chart-title">
          <h2 className="label">ICBs, most pressure first</h2>
          <span className="fine">
            {systems.icbs.length} ICBs · average monthly pressure score
          </span>
        </div>
        <div className="table-wrap" tabIndex={0}>
          <table className="results-table sys-table">
            <thead>
              <tr>
                <th scope="col">Rank</th>
                <th scope="col">ICB</th>
                <th scope="col">Region</th>
                <th scope="col">Trusts</th>
                <th scope="col">Pressure</th>
                {keys.map((measure) => (
                  <th scope="col" className="sys-measure" key={measure.key}>
                    {measure.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {systems.icbs.map((area) => {
                const ae = area.measures.find((measure) => measure.key === 'ae_4h');
                return (
                  <tr key={area.code}>
                    <td className="mono sys-rank">{area.ranked}</td>
                    <td className="name-cell">
                      <Link to={`/systems?icb=${area.code}`}>{area.name}</Link>
                      <span className="subline">{area.code}</span>
                      <span className="sys-mobile">
                        {area.measures
                          .filter((measure) => measure.value !== null)
                          .map(
                            (measure) =>
                              `${measure.label}: ${figure(measure.value, measure.unit)}`,
                          )
                          .join(' · ')}
                        {ae && ae.best_name ? ` · A&E best ${ae.best_name}` : ''}
                      </span>
                    </td>
                    <td>{area.region ?? '—'}</td>
                    <td>{area.trust_count}</td>
                    <td className="sys-pressure">{pressureText(area)}</td>
                    {area.measures.map((measure) => (
                      <td className="mono sys-measure" key={measure.key}>
                        {figure(measure.value, measure.unit)}
                      </td>
                    ))}
                  </tr>
                );
              })}
              {systems.icbs.length === 0 && (
                <tr>
                  <td colSpan={5 + keys.length} className="empty">
                    No ICB holds a trust with figures in this build.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="fine">
          The pressure column is the average of the ICB&apos;s trust scores, each out of 16. Open an
          ICB to see the trusts behind the average.
        </p>
      </section>

      {systems.clusters && systems.clusters.length > 0 && (
        <section aria-label="Shared-leadership clusters">
          <div className="chart-title">
            <h2 className="label">Shared-leadership clusters</h2>
            <span className="fine">Management grouping, not statute</span>
          </div>
          <p className="fine">
            These are the nine published clusters covering 20 ICBs. Clustered ICBs remain separate
            legal entities with separate financial allocations. This is not a statutory geography
            and must not be read as one.
          </p>
          <div className="table-wrap" tabIndex={0}>
            <table className="results-table sys-table">
              <thead>
                <tr>
                  <th scope="col">Cluster</th>
                  <th scope="col">Member ICBs</th>
                  <th scope="col">Providers</th>
                  <th scope="col">Pressure</th>
                </tr>
              </thead>
              <tbody>
                {systems.clusters.map((cluster) => (
                  <tr key={cluster.code}>
                    <td className="name-cell">{cluster.name}</td>
                    <td className="fine">
                      {(cluster.members ?? []).map((member) => member.name).join(' · ')}
                    </td>
                    <td>{cluster.trust_count}</td>
                    <td className="sys-pressure">{pressureText(cluster)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {systems.cluster_source && (
            <p className="fine">
              Source:{' '}
              {systems.cluster_source_url ? (
                <a href={systems.cluster_source_url} target="_blank" rel="noreferrer">
                  {systems.cluster_source}
                </a>
              ) : (
                systems.cluster_source
              )}
              .
            </p>
          )}
        </section>
      )}

      <section aria-label="Spread inside the ICB">
        <div className="chart-title">
          <h2 className="label">Spread inside the ICB</h2>
          <span className="fine">Worst trust to best trust, one shared scale</span>
        </div>
        <label className="field sys-picker">
          <span>Measure</span>
          <select value={`${chosen?.key ?? ''}`} onChange={(event) => setMeasureKey(event.target.value)}>
            {keys.map((measure) => (
              <option key={measure.key} value={measure.key}>
                {measure.label}
              </option>
            ))}
          </select>
        </label>
        {chosen && (
          <p className="fine">
            {chosen.label}: bars run from each ICB&apos;s worst trust ({figure(scale.low, chosen.unit)})
            to its best ({figure(scale.high, chosen.unit)}). The marker is the ICB figure.
          </p>
        )}
        <div className="sys-spreads">
          {systems.icbs.map((area) => (
            <SpreadCard
              key={area.code}
              area={area}
              measure={area.measures.find((measure) => measure.key === chosen?.key)}
              low={scale.low}
              high={scale.high}
            />
          ))}
        </div>
      </section>

      <section aria-label="Regions ranked">
        <div className="chart-title">
          <h2 className="label">Regions</h2>
          <span className="fine">{systems.regions.length} NHS regions</span>
        </div>
        <div className="table-wrap" tabIndex={0}>
          <table className="results-table sys-table">
            <thead>
              <tr>
                <th scope="col">Rank</th>
                <th scope="col">Region</th>
                <th scope="col">Trusts</th>
                <th scope="col">Pressure</th>
                {keys.map((measure) => (
                  <th scope="col" className="sys-measure" key={measure.key}>
                    {measure.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {systems.regions.map((area) => (
                <tr key={area.code}>
                  <td className="mono sys-rank">{area.ranked}</td>
                  <td className="name-cell">
                    <Link to={`/systems?region=${area.code}`}>{area.name}</Link>
                    <span className="sys-mobile">
                      {area.measures
                        .filter((measure) => measure.value !== null)
                        .map(
                          (measure) =>
                            `${measure.label}: ${figure(measure.value, measure.unit)}`,
                        )
                        .join(' · ')}
                    </span>
                  </td>
                  <td>{area.trust_count}</td>
                  <td className="sys-pressure">{pressureText(area)}</td>
                  {area.measures.map((measure) => (
                    <td className="mono sys-measure" key={measure.key}>
                      {figure(measure.value, measure.unit)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-label="All trusts latest month and last year">
        <div className="chart-title">
          <h2 className="label">All trusts: latest month against the month before and last year</h2>
          <span className="fine">{systems.england?.length ?? 0} measures</span>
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
              {(systems.england ?? []).map((measure) => (
                <tr key={measure.key}>
                  <td className="name-cell">
                    {measure.label}
                    <span className="subline">{measure.trusts_reporting} trusts report it</span>
                  </td>
                  <td className="mono">{figure(measure.value, measure.unit)}</td>
                  <td className="mono">{figure(measure.previous, measure.unit)}</td>
                  <td className="mono">{signed(measure.change, measure.unit)}</td>
                  <td className="mono">{figure(measure.year_ago, measure.unit)}</td>
                  <td className="mono">{signed(measure.yoy, measure.unit)}</td>
                </tr>
              ))}
              {(systems.england?.length ?? 0) === 0 && (
                <tr>
                  <td colSpan={6} className="empty">
                    This build does not hold enough months to compare the latest month with last
                    year.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="fine">
          Same month last year is the same calendar month. A dash means the data does not hold that
          month.
        </p>
      </section>

      {systems.unmapped.length > 0 && (
        <section aria-label="Trusts without an ICB">
          <div className="chart-title">
            <h2 className="label">Not in an ICB</h2>
            <span className="fine">{systems.unmapped.length} providers</span>
          </div>
          <p className="fine">
            These providers have no ICB in the ODS mapping, so they appear in the region total only.
            They are mostly independent or community providers.
          </p>
          <ul className="sys-unmapped">
            {systems.unmapped.map((item) => (
              <li key={item.code}>
                <Link to={`/trusts/${item.code}`}>{item.name}</Link>{' '}
                <span className="mono">{item.code}</span> — {item.why}
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="fine">
        Period: {periodLabel(systems.period)}. Source: NHS England statistics, Open Government
        Licence v3.0. ICB mapping from the NHS England Organisation Data Service.
      </p>
    </div>
  );
}

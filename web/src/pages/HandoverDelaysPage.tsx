import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { fetchHandoverDelays } from '../api/client';
import type { HandoverDelays, HandoverRow } from '../api/programme2-types';
import { EvidenceButton } from '../components/EvidenceButton';
import { formatDate } from '../lib/format';
import { handoverFigure, numberText, weekLabel } from '../lib/programme2';
import './HandoverDelaysPage.css';

function shareText(value: number | null): string {
  return value === null || value === undefined ? 'Not held' : `${value.toFixed(1)}%`;
}

function EnglandFigure({ data }: { data: HandoverDelays }) {
  const england: HandoverRow = {
    code: 'ENG',
    name: 'England',
    region: 'England',
    all: data.national.all,
    over30: data.national.over30,
    over60: data.national.over60,
    share30: data.national.share30,
    share60: data.national.share60,
    mean_minutes: null,
  };
  return <EvidenceButton figure={handoverFigure(data, england)} />;
}

function DelayChart({ data }: { data: HandoverDelays }) {
  const rows = data.rows
    .filter((row) => row.mean_minutes !== null && row.share60 !== null)
    .slice(0, 20);
  if (rows.length === 0) {
    return <p className="fine">No mean handover time is held for this fortnight.</p>;
  }
  const values = rows.map((row) => row.mean_minutes ?? 0);
  const max = Math.max(60, Math.ceil(Math.max(...values) / 30) * 30);
  const low = Math.round(Math.min(...values));
  const high = Math.round(Math.max(...values));
  const label = `Mean handover time for the 20 trusts with the highest share of handovers over 60 minutes. Values run from ${low} to ${high} minutes. A dashed line marks 45 minutes. The table below gives every figure for every trust.`;
  return (
    <div className="hd-chart-wrap">
      <div className="hd-chart" role="img" aria-label={label}>
        <div className="hd-chart-key" aria-hidden="true">
          <span className="hd-key-bar" /> Mean handover time
          <span className="hd-key-line" /> 45 minutes
        </div>
        {rows.map((row) => {
          const value = row.mean_minutes ?? 0;
          return (
            <div className="hd-chart-row" key={row.code} aria-hidden="true">
              <span className="hd-chart-name">{row.name}</span>
              <span className="hd-chart-track">
                <span className="hd-chart-bar" style={{ width: `${(value / max) * 100}%` }} />
                <span className="hd-chart-marker" style={{ left: `${(data.line_minutes / max) * 100}%` }} />
              </span>
              <span className="hd-chart-value">{value.toFixed(1)} min</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function HandoverDelaysPage() {
  const { data, isPending, isError } = useQuery({
    queryKey: ['handover-delays'],
    queryFn: fetchHandoverDelays,
    staleTime: Infinity,
  });

  return (
    <div className="container page hd-page">
      <header className="page-head">
        <p className="eyebrow">2026/27 programme</p>
        <h1 className="display">Where an ambulance waits to hand over</h1>
        <p className="lede">
          Handovers at every NHS trust in the ambulance collection, for the fortnight from{' '}
          {formatDate(data?.week_start)} to {formatDate(data?.week_end)}. The count over 60 minutes
          is the one that matters. The mean time and the 45-minute line are context.
        </p>
      </header>

      {isPending && <p className="lede">Loading the handover figures…</p>}

      {isError && (
        <p className="lede">
          The handover collection is not available. Rebuild the data and try again.
        </p>
      )}

      {data && (
        <>
          <section className="hd-rule" aria-labelledby="hd-rule-heading">
            <h2 id="hd-rule-heading">The 60-minute count is the standard</h2>
            <p>{data.standard.text}</p>
            <p className="hd-rule-source">
              Rule source:{' '}
              <a href={data.standard.source_url}>{data.standard.source}</a> (
              {formatDate(data.standard.source_date)}).
            </p>
          </section>

          <section className="hd-national" aria-labelledby="hd-national-heading">
            <div className="hd-head">
              <h2 id="hd-national-heading" className="hd-title">
                England, {weekLabel(data.week_end)}
              </h2>
              <EnglandFigure data={data} />
            </div>
            <dl className="hd-cards">
              <div className="hd-card">
                <dt>All handovers</dt>
                <dd>{numberText(data.national.all)}</dd>
              </div>
              <div className="hd-card">
                <dt>Over 30 minutes</dt>
                <dd>
                  {numberText(data.national.over30)}
                  <span className="hd-card-note fine">
                    {shareText(data.national.share30)} of all handovers
                  </span>
                </dd>
              </div>
              <div className="hd-card hd-card-strong">
                <dt>Over 60 minutes</dt>
                <dd>
                  {numberText(data.national.over60)}
                  <span className="hd-card-note fine">
                    {shareText(data.national.share60)} of all handovers
                  </span>
                </dd>
              </div>
            </dl>
          </section>

          <DelayChart data={data} />

          <section className="hd-table-section" aria-labelledby="hd-table-heading">
            <div className="hd-head">
              <h2 id="hd-table-heading" className="hd-title">
                Every trust in the collection
              </h2>
              <p className="fine">
                Sorted by the share of handovers over 60 minutes, highest first. A trust with a
                missing mean says not held.
              </p>
            </div>
            <div className="table-wrap" tabIndex={0}>
              <table className="results-table hd-table">
                <caption className="hd-caption">
                  Handovers by trust, {data.week_start} to {data.week_end}. {data.source.name}.
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Trust</th>
                    <th scope="col">Region</th>
                    <th scope="col">All handovers</th>
                    <th scope="col">Over 30 minutes</th>
                    <th scope="col">Over 60 minutes</th>
                    <th scope="col">Share over 60</th>
                    <th scope="col">Mean minutes</th>
                    <th scope="col">Cite</th>
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((row) => (
                    <tr key={row.code}>
                      <td className="name-cell">
                        <Link to={`/trusts?trust=${row.code}`}>{row.name}</Link>
                        <span className="subline">{row.code}</span>
                      </td>
                      <td>{row.region}</td>
                      <td className="hd-nowrap">{numberText(row.all)}</td>
                      <td className="hd-nowrap">{numberText(row.over30)}</td>
                      <td className="hd-nowrap">{numberText(row.over60)}</td>
                      <td className="hd-nowrap">{shareText(row.share60)}</td>
                      <td className="hd-nowrap">
                        {row.mean_minutes === null ? 'Not held' : `${row.mean_minutes.toFixed(1)}`}
                      </td>
                      <td>
                        <EvidenceButton figure={handoverFigure(data, row)} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="hd-limits" aria-labelledby="hd-limits-heading">
            <h2 id="hd-limits-heading" className="hd-title">
              What this cannot tell you
            </h2>
            <ul>
              {data.limits.map((limit) => (
                <li key={limit}>{limit}</li>
              ))}
            </ul>
          </section>

          <p className="fine hd-source">
            Source:{' '}
            <a href={data.source.url}>{data.source.name}</a>, published{' '}
            {formatDate(data.source.published)}. Data build {data.generated}.
          </p>
        </>
      )}
    </div>
  );
}

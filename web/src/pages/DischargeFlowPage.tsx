import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { fetchDischargeFlow } from '../api/client';
import type { DischargeFlow, DischargeRow } from '../api/programme-types';
import { EvidenceButton } from '../components/EvidenceButton';
import { formatNumber } from '../lib/format';
import { dischargeFigure, valueText } from '../lib/programme';
import './DischargeFlowPage.css';

function money(value: number | null): string {
  return value === null || value === undefined ? 'Not held' : `£${formatNumber(value)}`;
}

function Summary({ data }: { data: DischargeFlow }) {
  const rows = data.rows;
  const bedDays = rows.reduce((total, row) => total + (row.bed_days_lost ?? 0), 0);
  const rate = rows.find((row) => row.cost_rate !== null)?.cost_rate ?? null;
  const cost = rate === null ? null : bedDays * rate;
  return (
    <section className="dis-summary" aria-label="Summary of the trusts held">
      <article>
        <span className="label">Trusts with a figure</span>
        <b>{formatNumber(rows.length)}</b>
        <span className="fine">{data.period ?? 'Period not held'}</span>
      </article>
      <article>
        <span className="label">Bed days lost</span>
        <b>{formatNumber(bedDays)}</b>
        <span className="fine">sum of the trusts held, not England</span>
      </article>
      <article>
        <span className="label">Estimated cost</span>
        <b>{money(cost)}</b>
        <span className="fine">
          estimated at the published £{rate === null ? '562' : formatNumber(rate)} a bed day
        </span>
      </article>
    </section>
  );
}

function NaoPanel({ data }: { data: DischargeFlow }) {
  const nao = data.nao ?? {};
  const href = nao.url || data.source_url;
  return (
    <section className="dis-nao" aria-label="National Audit Office method">
      <h2>How the NAO counts the loss</h2>
      <p>
        The National Audit Office counts the bed days used by people who no longer need hospital
        care. The atlas follows that method: it shows the published bed days lost, the delayed
        share of discharges, and a cost estimate at the published bed-day rate.
      </p>
      <ul>
        {nao.bed_days !== undefined && (
          <li>
            <b>{formatNumber(nao.bed_days)}</b> bed days in {nao.period ?? 'the published month'}.
          </li>
        )}
        {nao.share_of_bed_days !== undefined && (
          <li>
            <b>{nao.share_of_bed_days}%</b> of all bed days.
          </li>
        )}
        {nao.cost !== undefined && (
          <li>
            About <b>£{(nao.cost / 1_000_000_000).toFixed(1)}bn</b> of delay cost from{' '}
            {nao.cost_period ?? 'the published period'}.
          </li>
        )}
      </ul>
      <p className="fine">
        Source:{' '}
        <a href={href} target="_blank" rel="noreferrer">
          {nao.source ?? data.source} ↗
        </a>
        . {data.method.nao}
      </p>
    </section>
  );
}

function Row({ row, data }: { row: DischargeRow; data: DischargeFlow }) {
  return (
    <tr>
      <td className="name-cell">
        <Link to={`/trusts?trust=${row.trust_code}`}>{row.trust_name}</Link>
      </td>
      <td className="num">
        {row.bed_days_lost === null ? 'Not held' : valueText(row.bed_days_lost, 'bed days', 0)}
        <EvidenceButton figure={dischargeFigure(row, data, 'bed_days')} label="Cite bed days" />
      </td>
      <td className="num">
        {row.delayed_share === null ? 'Not held' : valueText(row.delayed_share, '%')}
        <EvidenceButton figure={dischargeFigure(row, data, 'delayed_share')} label="Cite share" />
      </td>
      <td className="num">
        {money(row.cost_estimate)}
        <EvidenceButton figure={dischargeFigure(row, data, 'cost')} label="Cite cost" />
      </td>
      <td className="dis-not-held">
        {row.days_ready_to_discharge === null ? 'Not held' : row.days_ready_to_discharge}
      </td>
      <td className="dis-not-held">
        {row.share_out_by_day7 === null ? 'Not held' : row.share_out_by_day7}
      </td>
    </tr>
  );
}

export function DischargeFlowPage() {
  const { data, isPending, isError } = useQuery({
    queryKey: ['discharge-flow'],
    queryFn: fetchDischargeFlow,
    staleTime: Infinity,
  });

  if (isPending) {
    return (
      <div className="container page">
        <p className="eyebrow">Discharge and bed flow</p>
        <p className="lede">Loading the discharge figures…</p>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="container page">
        <p className="eyebrow">Discharge and bed flow</p>
        <h1 className="display">The discharge file is not available.</h1>
        <p className="lede">Rebuild the public data and run the programme export.</p>
      </div>
    );
  }

  return (
    <div className="container page dis-page">
      <header className="page-head">
        <p className="eyebrow">Discharge and bed flow</p>
        <h1 className="display">Where delayed discharge holds a bed</h1>
        <p className="lede">
          Bed days lost to delayed discharge, the share of discharges that are late, and the cost
          at the published bed-day rate. The days from ready to discharge, the share out by day 7
          and the reason for each delay are not held, so this page does not show them.
        </p>
      </header>

      <NaoPanel data={data} />
      <Summary data={data} />

      <section aria-label="Bed days lost by trust">
        <div className="dis-table-head">
          <h2>Bed days lost by trust</h2>
          <span className="fine">
            {data.period ?? 'Period not held'} · source:{' '}
            <a href={data.source_url} target="_blank" rel="noreferrer">
              NHS England discharge delays ↗
            </a>
          </span>
        </div>
        <div className="table-wrap" tabIndex={0}>
          <table className="results-table dis-table">
            <caption className="dis-caption">
              Bed days lost, delayed share and estimated cost by trust. A missing value is not
              held, not zero.
            </caption>
            <thead>
              <tr>
                <th scope="col">Trust</th>
                <th scope="col">Bed days lost</th>
                <th scope="col">Delayed share</th>
                <th scope="col">Estimated cost</th>
                <th scope="col">Days ready to discharge</th>
                <th scope="col">Out by day 7</th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((row) => (
                <Row key={row.trust_code} row={row} data={data} />
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="dis-not-held-block" aria-label="Measures that are not held">
        <h2>Not held</h2>
        <p className="fine">
          These measures are named in the published collection, but the atlas does not hold them
          at trust level. They are shown as not held, never as zero.
        </p>
        <dl>
          {data.not_held.map((item) => (
            <div key={item.key}>
              <dt>{item.label}</dt>
              <dd>{item.why}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section aria-label="What this cannot tell you">
        <h2>What this cannot tell you</h2>
        <ul className="dis-limits">
          {data.limits.map((limit) => (
            <li key={limit}>{limit}</li>
          ))}
        </ul>
      </section>
    </div>
  );
}

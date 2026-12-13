import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchCorridorCare } from '../api/client';
import type { CorridorCare, CorridorRow } from '../api/programme-types';
import { EvidenceButton } from '../components/EvidenceButton';
import type { EvidenceFigure } from '../lib/evidence';
import { corridorFigure, publishableCorridorMonths } from '../lib/programme';
import { formatNumber } from '../lib/format';
import './CorridorCarePage.css';

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function monthLabel(period: string): string {
  const [year, month] = period.split('-').map(Number);
  if (!year || !month || !MONTHS[month - 1]) return period;
  return `${MONTHS[month - 1]} ${year}`;
}

function dayValue(value: number | null): string {
  return value === null ? 'Not held' : value.toFixed(1);
}

function EnglandFigure({ data }: { data: CorridorCare }) {
  const value = data.summary.england.ed_episodes_per_day;
  const figure: EvidenceFigure = {
    id: `corridor-care-england-${data.period}`,
    name: 'Corridor care episodes over 45 minutes in emergency departments, England',
    value,
    unit: 'episodes a day',
    period: data.period,
    source: `${data.source} (published ${data.published})`,
    sourceUrl: data.source_url,
    note: [
      data.definition,
      'The England figure is the published average per day for all acute trusts.',
      `Target by March 2027: fewer than ${data.target.episodes_per_day.toLocaleString('en-GB')} episodes a day.`,
      `Data build ${data.generated}.`,
    ].join(' '),
  };
  return <EvidenceButton figure={figure} label="Cite England figure" />;
}

function GroupTable({ data }: { data: CorridorCare }) {
  const groups = Object.entries(data.groups);
  const ungrouped = data.rows.filter((row) => row.group === null).length;
  return (
    <section aria-label="Corridor care groups">
      <div className="chart-title">
        <h2 className="label">The published A to D groups</h2>
        <span className="fine">October 2026 assignment</span>
      </div>
      <div className="table-wrap" tabIndex={0}>
        <table className="results-table corr-group-table">
          <caption className="corr-caption">
            Groups are fixed by the plan for October 2026. They are not a November 2026 score.
          </caption>
          <thead>
            <tr>
              <th scope="col">Group</th>
              <th scope="col">What the group means</th>
              <th scope="col">Trusts in the atlas</th>
            </tr>
          </thead>
          <tbody>
            {groups.map(([group, description]) => (
              <tr key={group}>
                <th scope="row">Group {group}</th>
                <td>{description}</td>
                <td className="num">{formatNumber(data.summary.group_counts[group] ?? 0)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="fine">
        {ungrouped} specialist trusts in the atlas are not in the plan annex, so they have no
        group. They are not placed in group A.
      </p>
    </section>
  );
}

function TrustTable({ data, rows }: { data: CorridorCare; rows: CorridorRow[] }) {
  if (rows.length === 0) {
    return <p className="fine">No trust matches this group.</p>;
  }
  return (
    <div className="table-wrap" tabIndex={0}>
      <table className="results-table corr-table">
        <caption className="corr-caption">
          Monthly average per day, November 2026. A trust that did not report is not a zero.
        </caption>
        <thead>
          <tr>
            <th scope="col">Trust</th>
            <th scope="col">Group</th>
            <th scope="col">ED episodes a day</th>
            <th scope="col">Ward patients a day</th>
            <th scope="col">Rate per 100 Type 1</th>
            <th scope="col">Evidence</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.trust_code}>
              <th scope="row" className="name-cell">
                <Link to={`/trusts?trust=${row.trust_code}`}>{row.trust_name}</Link>
                <span className="subline mono">{row.trust_code}</span>
              </th>
              <td>{row.group ? `Group ${row.group}` : 'Not in a group'}</td>
              <td className="num" data-label="ED episodes a day">
                {dayValue(row.ed_episodes_per_day)}
              </td>
              <td className="num" data-label="Ward patients a day">
                {dayValue(row.ward_patients_per_day)}
              </td>
              <td data-label="Rate per 100 Type 1">Not held</td>
              <td>
                {row.ed_episodes_per_day === null ? (
                  <span className="fine">Not held</span>
                ) : (
                  <EvidenceButton figure={corridorFigure(row, data)} />
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function CorridorCarePage() {
  const { data, isPending, isError } = useQuery({
    queryKey: ['corridor-care'],
    queryFn: fetchCorridorCare,
    staleTime: Infinity,
  });
  const [group, setGroup] = useState('');

  const rows = useMemo(() => {
    if (!data) return [];
    if (!group) return data.rows;
    return data.rows.filter((row) => row.group === group);
  }, [data, group]);

  const history = useMemo(
    () => (data ? publishableCorridorMonths(data.collection_start, data.history) : []),
    [data],
  );

  if (isPending) {
    return (
      <div className="container page">
        <p className="eyebrow">2026/27 programme</p>
        <p className="lede">Loading the November 2026 collection…</p>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="container page">
        <p className="eyebrow">2026/27 programme</p>
        <h1 className="display">The corridor care file did not load.</h1>
        <p className="lede">
          The page needs <span className="mono">corridor-care.json</span>. Open the{' '}
          <Link to="/coverage">coverage page</Link> to check the source state.
        </p>
      </div>
    );
  }

  const england = data.summary.england.ed_episodes_per_day;

  return (
    <div className="container page corridor-page">
      <header className="page-head">
        <p className="eyebrow">2026/27 programme</p>
        <h1 className="display">Corridor care in emergency departments</h1>
        <p className="lede">
          {data.definition} The collection began in {monthLabel(data.collection_start)}. This page
          shows the latest published month, {monthLabel(data.period)}.
        </p>
      </header>

      <p className="corr-warning" role="note">
        <strong>The definition changed.</strong> {data.change_note} This page shows no trend line
        before {monthLabel(data.collection_start)}.
      </p>

      <section className="corr-summary" aria-label="Corridor care summary">
        <div className="corr-stat">
          <span className="label">England</span>
          <b>{england === null ? 'Not held' : england.toFixed(1)}</b>
          <span className="fine">episodes a day, {monthLabel(data.period)}</span>
          <EnglandFigure data={data} />
        </div>
        <div className="corr-stat">
          <span className="label">March 2027 target</span>
          <b>Under {formatNumber(data.target.episodes_per_day)}</b>
          <span className="fine">episodes a day</span>
        </div>
        <div className="corr-stat">
          <span className="label">Providers at zero</span>
          <b>{formatNumber(data.summary.providers_at_zero)}</b>
          <span className="fine">
            of {data.target.providers_with_zero} expected by March 2027
          </span>
        </div>
        <div className="corr-stat">
          <span className="label">Providers reporting</span>
          <b>{formatNumber(data.summary.providers_reporting)}</b>
          <span className="fine">trusts with a November value</span>
        </div>
      </section>

      <p className="fine">
        Target source:{' '}
        <a href={data.target.source_url} target="_blank" rel="noreferrer">
          {data.target.source}
        </a>
        , {data.target.source_date}. The target is fewer than{' '}
        {formatNumber(data.target.episodes_per_day)} episodes a day by March 2027, with{' '}
        {data.target.providers_with_zero} providers reporting no corridor care.
      </p>

      <GroupTable data={data} />

      <section aria-label="Published months">
        <div className="chart-title">
          <h2 className="label">Published months</h2>
          <span className="fine">Current definition only</span>
        </div>
        <div className="table-wrap" tabIndex={0}>
          <table className="results-table corr-history-table">
            <thead>
              <tr>
                <th scope="col">Month</th>
                <th scope="col">England episodes a day</th>
                <th scope="col">England ward patients a day</th>
                <th scope="col">Published</th>
              </tr>
            </thead>
            <tbody>
              {history.map((point) => (
                <tr key={point.period}>
                  <th scope="row">{monthLabel(point.period)}</th>
                  <td className="num">{dayValue(point.ed_episodes_per_day)}</td>
                  <td className="num">{dayValue(point.ward_patients_per_day)}</td>
                  <td>{point.published}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="fine">
          Only months from {monthLabel(data.collection_start)} use the current definition. The page
          does not plot an earlier line, because it would compare different definitions.
        </p>
      </section>

      <section aria-label="Corridor care by trust">
        <div className="corr-filter">
          <label className="field" htmlFor="corr-group">
            <span>Corridor group</span>
            <select
              id="corr-group"
              value={group}
              onChange={(event) => setGroup(event.target.value)}
            >
              <option value="">All groups</option>
              {Object.keys(data.groups).map((key) => (
                <option key={key} value={key}>
                  Group {key}
                </option>
              ))}
            </select>
          </label>
          <span className="fine">
            {rows.length} of {data.rows.length} trusts shown · {data.period}
          </span>
        </div>
        <TrustTable data={data} rows={rows} />
      </section>

      <section className="corr-not-held" aria-label="Not held measures">
        <div className="chart-title">
          <h2 className="label">Not held</h2>
          <span className="fine">Left blank, not filled</span>
        </div>
        <ul>
          {data.not_held.map((item) => (
            <li key={item.key}>
              <strong>{item.label}:</strong> {item.why}
            </li>
          ))}
        </ul>
      </section>

      <section className="corr-limits" aria-label="What this cannot tell you">
        <h2 className="label">What this cannot tell you</h2>
        <ul>
          {data.limits.map((limit) => (
            <li key={limit}>{limit}</li>
          ))}
        </ul>
      </section>

      <p className="fine corr-foot">
        Source:{' '}
        <a href={data.source_url} target="_blank" rel="noreferrer">
          {data.source}
        </a>
        , published {data.published}. These are experimental statistics and the latest month can be
        revised.
      </p>
    </div>
  );
}

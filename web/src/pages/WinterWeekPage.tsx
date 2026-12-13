import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { fetchWinterWeek } from '../api/client';
import type { WinterMeasure, WinterRow, WinterStat, WinterWeek } from '../api/programme2-types';
import { EvidenceButton } from '../components/EvidenceButton';
import { formatDate } from '../lib/format';
import { changeText, numberText, weekLabel, winterFigure } from '../lib/programme2';
import './WinterWeekPage.css';

function statText(stat: WinterStat, unit: string): string {
  if (stat.value === null) return 'Not held';
  return unit === '%' ? `${numberText(stat.value, 1)}%` : `${numberText(stat.value, 1)} ${unit}`;
}

function lastYearText(stat: WinterStat, unit: string): string {
  if (stat.last_year === null) return 'Not held';
  return unit === '%' ? `${numberText(stat.last_year, 1)}%` : `${numberText(stat.last_year, 1)} ${unit}`;
}

function rangeText(stat: WinterStat, unit: string): string {
  if (stat.range_min === null || stat.range_max === null) return 'Not held';
  const low = numberText(stat.range_min, 1);
  const high = numberText(stat.range_max, 1);
  const years =
    stat.range_years.length > 1
      ? `${stat.range_years[0]}–${stat.range_years[stat.range_years.length - 1]}`
      : stat.range_years[0] ?? '';
  const suffix = unit === '%' ? '%' : ` ${unit}`;
  return `${low}${suffix} to ${high}${suffix} (${years})`;
}

function sortRows(rows: WinterRow[], key: WinterMeasure['key']): WinterRow[] {
  return [...rows].sort((left, right) => {
    const a = left[key].value;
    const b = right[key].value;
    if (a === null && b === null) return left.name.localeCompare(right.name);
    if (a === null) return 1;
    if (b === null) return -1;
    return b - a;
  });
}

function MeasureCard({
  data,
  measure,
}: {
  data: WinterWeek;
  measure: WinterMeasure;
}) {
  const stat = data.national[measure.key];
  return (
    <article className="wnt-card" aria-label={`England: ${measure.label}`}>
      <p className="eyebrow">{measure.label}</p>
      <p className="wnt-card-value">{statText(stat, measure.unit)}</p>
      <dl className="wnt-card-list">
        <div>
          <dt>Same week last year</dt>
          <dd>{lastYearText(stat, measure.unit)}</dd>
        </div>
        <div>
          <dt>Earlier range</dt>
          <dd>{rangeText(stat, measure.unit)}</dd>
        </div>
        <div>
          <dt>Change on last year</dt>
          <dd>{changeText(stat.value, stat.last_year, measure.unit)}</dd>
        </div>
      </dl>
      <EvidenceButton figure={winterFigure(data, 'ENG', measure.key)} />
    </article>
  );
}

function MeasureTable({
  data,
  measure,
}: {
  data: WinterWeek;
  measure: WinterMeasure;
}) {
  const rows = sortRows(data.rows, measure.key);
  const notHeld = data.not_held.find((item) => item.key === 'discharges_2023');
  return (
    <section className="wnt-section" aria-labelledby={`wnt-${measure.key}`}>
      <div className="wnt-section-head">
        <h2 id={`wnt-${measure.key}`}>{measure.label}</h2>
        <p className="fine">{measure.about}</p>
      </div>
      {measure.key === 'discharges' && notHeld && (
        <p className="wnt-note">
          <strong>{notHeld.label}.</strong> {notHeld.why}
        </p>
      )}
      <div className="table-wrap" tabIndex={0}>
        <table className="results-table wnt-table">
          <caption className="wnt-caption">
            {measure.label}, {weekLabel(data.week_end)}. Trusts are sorted by this week&apos;s
            value, with trusts that did not report last.
          </caption>
          <thead>
            <tr>
              <th scope="col">Trust</th>
              <th scope="col">This week</th>
              <th scope="col">Same week last year</th>
              <th scope="col">Earlier range</th>
              <th scope="col">Change</th>
              <th scope="col">Cite</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const stat = row[measure.key];
              return (
                <tr key={`${measure.key}-${row.code}`}>
                  <th scope="row" className="name-cell">
                    <Link to={`/trusts?trust=${row.code}`}>{row.name}</Link>
                    <span className="subline">
                      {row.code} · reported {stat.days} {stat.days === 1 ? 'day' : 'days'}
                    </span>
                  </th>
                  <td className="wnt-nowrap">{statText(stat, measure.unit)}</td>
                  <td className="wnt-nowrap">{lastYearText(stat, measure.unit)}</td>
                  <td className="wnt-nowrap">{rangeText(stat, measure.unit)}</td>
                  <td className="wnt-nowrap">
                    {changeText(stat.value, stat.last_year, measure.unit)}
                  </td>
                  <td>
                    <EvidenceButton figure={winterFigure(data, row.code, measure.key)} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function WinterWeekPage() {
  const { data, isPending, isError } = useQuery({
    queryKey: ['winter-week'],
    queryFn: fetchWinterWeek,
    staleTime: Infinity,
  });

  return (
    <div className="container page wnt-page">
      <header className="page-head">
        <p className="eyebrow">2026/27 programme</p>
        <h1 className="display">This week against the last three winters</h1>
        <p className="lede">
          {data ? weekLabel(data.week_end) : 'The latest winter week'}: bed occupancy, flu,
          norovirus and discharges for every trust. Each figure sits beside the same week last
          year and the range across the earlier winters.
        </p>
      </header>

      {isPending && <p className="lede">Loading the winter week…</p>}

      {isError && (
        <p className="lede">
          The winter week file is not available. Rebuild the data and try again.
        </p>
      )}

      {data && (
        <>
          <p className="wnt-source fine">
            Source:{' '}
            <a href={data.source.url}>{data.source.name}</a>, published{' '}
            {formatDate(data.source.published)}. Flu, norovirus and bed occupancy come from the
            urgent and emergency care sitrep. Discharges come from the{' '}
            <a href={data.discharge_source.url}>acute discharge weekly sitrep</a>, published{' '}
            {formatDate(data.discharge_source.published)}.
          </p>

          <section className="wnt-cards" aria-label="England this week">
            {data.measures.map((measure) => (
              <MeasureCard key={measure.key} data={data} measure={measure} />
            ))}
          </section>

          {data.measures.map((measure) => (
            <MeasureTable key={measure.key} data={data} measure={measure} />
          ))}

          <section className="wnt-limits" aria-labelledby="wnt-limits">
            <h2 id="wnt-limits">What this cannot tell you</h2>
            <ul>
              {data.limits.map((limit) => (
                <li key={limit}>{limit}</li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}

import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { fetchStaff } from '../api/client';
import type { StaffRow, SurveyMeasure } from '../api/programme3-types';
import { EvidenceButton } from '../components/EvidenceButton';
import { points, staffFigure, valueText } from '../lib/programme3';
import './Programme3.css';

function score(value: number | null | undefined, measure: SurveyMeasure): string {
  if (value === null || value === undefined) return 'Not held';
  return measure.unit === '%' ? `${valueText(value, 1)}%` : valueText(value, 2);
}

function gapText(value: number | null): string {
  if (value === null) return 'Not held';
  return points(value);
}

export function StaffPage() {
  const { data, isPending, isError } = useQuery({
    queryKey: ['staff'],
    queryFn: fetchStaff,
    staleTime: Infinity,
  });

  return (
    <div className="container page p3-page">
      <header className="page-head">
        <p className="eyebrow">2026/27 programme</p>
        <h1 className="display">Sickness and staff, trust by trust</h1>
        <p className="lede">
          The July 2026 sickness absence rate for each trust, beside the national ambition of
          about 4.1%. Four scored staff survey measures sit next to it.
        </p>
      </header>

      <p className="fine">
        This page covers sickness absence and the staff survey. For staff numbers, CHPPD, agency
        and bank, open <Link to="/workforce">Workforce</Link>.
      </p>

      {isPending && <p className="lede">Loading the staff files…</p>}
      {isError && (
        <p className="lede">The staff file is not available. Rebuild the data and try again.</p>
      )}

      {data && (
        <>
          <p className="p3-source fine">
            Sickness: <a href={data.sources.sickness.url}>{data.sources.sickness.label}</a>,
            published {data.sources.sickness.published}, fetched {data.sources.sickness.fetched}.
            Survey: <a href={data.sources.survey.url}>{data.sources.survey.label}</a>, published{' '}
            {data.sources.survey.published}, fetched {data.sources.survey.fetched}.
          </p>

          <section className="p3-cards" aria-label="National position">
            <article className="p3-card">
              <p className="eyebrow">England sickness absence</p>
              <p className="p3-card-value">
                {data.national.sickness === null ? 'Not held' : `${valueText(data.national.sickness, 1)}%`}
              </p>
              <p className="p3-card-note">July 2026, all NHS staff groups.</p>
            </article>
            <article className="p3-card">
              <p className="eyebrow">National ambition</p>
              <p className="p3-card-value">{valueText(data.ambition.value, 1)}%</p>
              <p className="p3-card-note">About the lowest recorded national average.</p>
            </article>
            <article className="p3-card">
              <p className="eyebrow">Gap to the ambition</p>
              <p className="p3-card-value">
                {data.national.sickness === null
                  ? 'Not held'
                  : points(data.national.sickness - data.ambition.value)}
              </p>
              <p className="p3-card-note">England, not a trust target.</p>
            </article>
            <article className="p3-card">
              <p className="eyebrow">Staff survey</p>
              <p className="p3-card-value">{data.national.survey_year}</p>
              <p className="p3-card-note">Four measures, each out of 10 or as a percentage.</p>
            </article>
          </section>

          <p className="p3-note">
            <strong>The 4.1% is a national ambition.</strong> {data.ambition.text} Source:{' '}
            <a href={data.ambition.source.url}>{data.ambition.source.label}</a>, published{' '}
            {data.ambition.source.published}.
          </p>

          <section className="p3-section" aria-labelledby="p3-staff-table">
            <h2 id="p3-staff-table">Trust by trust</h2>
            <p className="fine">
              Sorted by the highest sickness rate first. A trust with no published survey score
              for a measure shows not held, never zero.
            </p>
            <div className="table-wrap" tabIndex={0}>
              <table className="results-table p3-table">
                <caption className="p3-caption">
                  Sickness absence, July 2026. Staff survey scores, 2025. The median is the
                  published median across trusts.
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Trust</th>
                    <th scope="col">Sickness</th>
                    <th scope="col">Gap to 4.1%</th>
                    {data.survey_measures.map((measure) => (
                      <th scope="col" key={measure.key}>
                        {measure.label}
                        <span className="subline">
                          Median {score(measure.median, measure)}
                        </span>
                      </th>
                    ))}
                    <th scope="col">Cite</th>
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((row: StaffRow) => (
                    <tr key={row.code}>
                      <th scope="row" className="name-cell">
                        <Link to={`/trusts?trust=${row.code}`}>{row.name}</Link>
                        <span className="subline">{row.code}</span>
                      </th>
                      <td className="p3-nowrap">
                        {row.sickness === null ? 'Not held' : `${valueText(row.sickness, 2)}%`}
                      </td>
                      <td
                        className={
                          row.gap !== null && row.gap > 0
                            ? 'p3-bad p3-nowrap'
                            : 'p3-good p3-nowrap'
                        }
                      >
                        {gapText(row.gap)}
                      </td>
                      {data.survey_measures.map((measure) => (
                        <td className="p3-nowrap" key={measure.key}>
                          {score(row.survey[measure.key], measure)}
                        </td>
                      ))}
                      <td>
                        <EvidenceButton figure={staffFigure(data, row)} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="p3-limits" aria-labelledby="p3-staff-limits">
            <h2 id="p3-staff-limits">What this cannot tell you</h2>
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

import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { fetchEstate } from '../api/client';
import type { EstateRow } from '../api/programme3-types';
import { EvidenceButton } from '../components/EvidenceButton';
import { estateFigure, money, valueText } from '../lib/programme3';
import './Programme3.css';

function share(value: number | null, digits = 1): string {
  return value === null ? 'Not held' : `${valueText(value, digits)}%`;
}

export function EstatePage() {
  const { data, isPending, isError } = useQuery({
    queryKey: ['estate'],
    queryFn: fetchEstate,
    staleTime: Infinity,
  });

  return (
    <div className="container page p3-page">
      <header className="page-head">
        <p className="eyebrow">2026/27 programme</p>
        <h1 className="display">The estate backlog, trust by trust</h1>
        <p className="lede">
          The cost to clear overdue maintenance for 2025/26, and the share that carries high
          risk. Each trust sits beside the national position.
        </p>
      </header>

      {isPending && <p className="lede">Loading the estate file…</p>}
      {isError && (
        <p className="lede">The estate file is not available. Rebuild the data and try again.</p>
      )}

      {data && (
        <>
          <p className="p3-source fine">
            Source: <a href={data.source.url}>{data.source.label}</a>, published{' '}
            {data.source.published}, fetched {data.source.fetched}. Period 1 April 2025 to 31
            March 2026.
          </p>

          <section className="p3-cards" aria-label="National estate position">
            <article className="p3-card">
              <p className="eyebrow">National backlog</p>
              <p className="p3-card-value">£{valueText(data.national.backlog, 2)}bn</p>
              <p className="p3-card-note">Estimated cost to clear all risk categories.</p>
            </article>
            <article className="p3-card">
              <p className="eyebrow">High-risk backlog</p>
              <p className="p3-card-value">£{valueText(data.national.high, 2)}bn</p>
              <p className="p3-card-note">{share(data.national.high_share)} of the national total.</p>
            </article>
            <article className="p3-card">
              <p className="eyebrow">Trusts in the file</p>
              <p className="p3-card-value">{data.national.trusts}</p>
              <p className="p3-card-note">Trusts that returned ERIC for 2025/26.</p>
            </article>
          </section>

          <p className="p3-note">
            <strong>What a backlog figure is.</strong> {data.definition}{' '}
            <a href={data.source.url}>Source and definitions</a>.
          </p>

          <section className="p3-section" aria-labelledby="p3-estate-table">
            <h2 id="p3-estate-table">Trust by trust</h2>
            <p className="fine">
              Sorted by total backlog, largest first. High-risk share is the high-risk part
              divided by the trust total.
            </p>
            <div className="table-wrap" tabIndex={0}>
              <table className="results-table p3-table">
                <caption className="p3-caption">
                  ERIC 2025/26, trust level. Backlog is an estimate of the cost to clear work
                  that should already have been done.
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Trust</th>
                    <th scope="col">Backlog</th>
                    <th scope="col">High risk</th>
                    <th scope="col">High-risk share</th>
                    <th scope="col">Share of national</th>
                    <th scope="col">Cite</th>
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((row: EstateRow) => (
                    <tr key={row.code}>
                      <th scope="row" className="name-cell">
                        <Link to={`/trusts?trust=${row.code}`}>{row.name}</Link>
                        <span className="subline">{row.code}</span>
                      </th>
                      <td className="p3-nowrap">{money(row.backlog)}</td>
                      <td className="p3-nowrap">{money(row.high)}</td>
                      <td className="p3-nowrap">{share(row.high_share)}</td>
                      <td className="p3-nowrap">{share(row.share_of_national, 2)}</td>
                      <td>
                        <EvidenceButton figure={estateFigure(data, row)} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="p3-limits" aria-labelledby="p3-estate-limits">
            <h2 id="p3-estate-limits">What this cannot tell you</h2>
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

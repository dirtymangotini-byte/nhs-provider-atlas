import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { fetchFinanceAccounts } from '../api/client';
import type { FinanceRow } from '../api/programme3-types';
import { EvidenceButton } from '../components/EvidenceButton';
import { financeFigure, money, points, valueText } from '../lib/programme3';
import './Programme3.css';

function varianceText(row: FinanceRow): string {
  if (!row.variance_plan) return 'Not held';
  return points(row.variance_plan.value, 2);
}

export function FinanceAccountsPage() {
  const { data, isPending, isError } = useQuery({
    queryKey: ['finance-accounts'],
    queryFn: fetchFinanceAccounts,
    staleTime: Infinity,
  });

  return (
    <div className="container page p3-page">
      <header className="page-head">
        <p className="eyebrow">2026/27 programme</p>
        <h1 className="display">Money in one frame</h1>
        <p className="lede">
          Income, pay, agency share and surplus or deficit for every trust, from the audited
          accounts for 2024/25. The latest plan variance sits beside them, with its own date.
        </p>
      </header>

      {isPending && <p className="lede">Loading the accounts…</p>}
      {isError && (
        <p className="lede">The accounts file is not available. Rebuild the data and try again.</p>
      )}

      {data && (
        <>
          <p className="p3-source fine">
            Annual accounts:{' '}
            <a href={data.sources.accounts.url}>{data.sources.accounts.label}</a>, published{' '}
            {data.sources.accounts.published}, fetched {data.sources.accounts.fetched}. Plan
            variance: <a href={data.sources.framework.url}>{data.sources.framework.label}</a>,
            fetched {data.sources.framework.fetched}.
          </p>

          <p className="p3-note">
            <strong>These are annual accounts for {data.year}, not a monthly return.</strong>{' '}
            {data.accounts_note}
          </p>

          <section className="p3-cards" aria-label="National totals">
            <article className="p3-card">
              <p className="eyebrow">Income, {data.year}</p>
              <p className="p3-card-value">{money(data.summary.income)}</p>
              <p className="p3-card-note">Sum of {data.summary.providers} trusts in the file.</p>
            </article>
            <article className="p3-card">
              <p className="eyebrow">Pay cost, {data.year}</p>
              <p className="p3-card-value">{money(data.summary.pay)}</p>
              <p className="p3-card-note">Total staff costs.</p>
            </article>
            <article className="p3-card">
              <p className="eyebrow">Agency share, {data.year}</p>
              <p className="p3-card-value">
                {data.summary.agency_share === null
                  ? 'Not held'
                  : `${valueText(data.summary.agency_share, 1)}%`}
              </p>
              <p className="p3-card-note">{money(data.summary.agency)} of agency and contract pay.</p>
            </article>
            <article className="p3-card">
              <p className="eyebrow">Surplus or deficit, {data.year}</p>
              <p className="p3-card-value">{money(data.summary.surplus)}</p>
              <p className="p3-card-note">A negative figure is a deficit.</p>
            </article>
          </section>

          <section className="p3-section" aria-labelledby="p3-fin-table">
            <h2 id="p3-fin-table">Trust by trust</h2>
            <p className="fine">
              Sorted by income, largest first. All money is in pounds at one decimal place. The
              plan variance is a June 2026 in-year figure, not an annual outturn.
            </p>
            <div className="table-wrap" tabIndex={0}>
              <table className="results-table p3-table">
                <caption className="p3-caption">
                  Audited annual accounts, 1 April 2024 to 31 March 2025. Plan variance from
                  the Oversight Framework, June 2026.
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Trust</th>
                    <th scope="col">Income</th>
                    <th scope="col">Pay</th>
                    <th scope="col">Agency</th>
                    <th scope="col">Agency share</th>
                    <th scope="col">Surplus / deficit</th>
                    <th scope="col">
                      Plan variance
                      <span className="subline">Jun-26, % of income</span>
                    </th>
                    <th scope="col">Cite</th>
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((row) => (
                    <tr key={row.code}>
                      <th scope="row" className="name-cell">
                        <Link to={`/trusts?trust=${row.code}`}>{row.name}</Link>
                        <span className="subline">{row.code}</span>
                      </th>
                      <td className="p3-nowrap">{money(row.income)}</td>
                      <td className="p3-nowrap">{money(row.pay)}</td>
                      <td className="p3-nowrap">{money(row.agency)}</td>
                      <td className="p3-nowrap">
                        {row.agency_share === null
                          ? 'Not held'
                          : `${valueText(row.agency_share, 1)}%`}
                      </td>
                      <td className={row.surplus !== null && row.surplus < 0 ? 'p3-bad p3-nowrap' : 'p3-nowrap'}>
                        {money(row.surplus)}
                      </td>
                      <td
                        className={
                          row.variance_plan !== null && row.variance_plan.value < 0
                            ? 'p3-bad p3-nowrap'
                            : 'p3-nowrap'
                        }
                      >
                        {varianceText(row)}
                      </td>
                      <td>
                        <EvidenceButton figure={financeFigure(data, row)} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="p3-limits" aria-labelledby="p3-fin-limits">
            <h2 id="p3-fin-limits">What this cannot tell you</h2>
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

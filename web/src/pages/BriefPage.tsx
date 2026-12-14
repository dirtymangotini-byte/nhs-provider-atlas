import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { fetchTrust } from '../api/client';
import { TrustProgramme } from '../components/TrustProgramme';
import { briefRowsWithYear, formatSigned, moverSentence } from '../lib/insight';
import { formatFigure, periodLabel } from '../lib/trusts';
import './BriefPage.css';

export function BriefPage() {
  const params = useParams();
  const code = (params.code ?? '').toUpperCase();
  const { data, isPending, isError } = useQuery({
    queryKey: ['trust', code],
    queryFn: () => fetchTrust(code),
    enabled: Boolean(code),
    retry: false,
    staleTime: Infinity,
  });

  if (isPending) {
    return (
      <div className="container page">
        <p className="eyebrow">Trust brief</p>
        <p className="lede">Loading the brief…</p>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="container page">
        <p className="eyebrow">Trust brief</p>
        <h1 className="display">No trust with this code.</h1>
        <p className="lede">
          The code {code || '(none)'} is not in the atlas. Go back to the{' '}
          <Link to="/trusts">trust list</Link>.
        </p>
      </div>
    );
  }

  const brief = data.brief;
  const rows = brief ? briefRowsWithYear(brief.rows) : [];

  return (
    <div className="container page brief-page">
      <div className="brief-actions print-hide">
        <Link to={`/trusts/${code}`} className="back">
          ← Trust page
        </Link>
        <button type="button" className="brief-print" onClick={() => window.print()}>
          Print this page
        </button>
      </div>

      <header className="brief-head">
        <p className="eyebrow">Trust brief</p>
        <h1 className="display">{data.name}</h1>
        <p className="brief-meta">
          {code} · {data.region ?? 'England'} · {periodLabel(brief?.period ?? null)}
        </p>
        <p className="fine">Printed from the Provider Atlas. Figures are the latest published month.</p>
      </header>

      {!brief ? (
        <p className="lede">
          This trust has no brief data in the atlas. The published monthly files do not cover it,
          so there is no summary to print.
        </p>
      ) : (
        <>
          <section aria-label="What moved">
            {brief.headline.length === 0 ? (
              <p className="fine">
                Only one month is held for this trust, so there is no month-on-month movement to
                describe.
              </p>
            ) : (
              brief.headline.slice(0, 2).map((line) => (
                <p className="brief-line" key={line}>
                  {line}
                </p>
              ))
            )}
          </section>

          <section aria-label="Latest figures">
            <h2 className="label brief-section-title">Latest month and the year before</h2>
            <div className="brief-table-wrap">
              <table className="brief-table">
                <thead>
                  <tr>
                    <th scope="col">Measure</th>
                    <th scope="col">Month</th>
                    <th scope="col">Latest</th>
                    <th scope="col">Previous</th>
                    <th scope="col">Same month last year</th>
                    <th scope="col">Change</th>
                    <th scope="col">Year change</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.key}>
                      <th scope="row">{row.label}</th>
                      <td data-label="Month">{periodLabel(row.period)}</td>
                      <td data-label="Latest">{formatFigure(row.latest, row.unit)}</td>
                      <td data-label="Previous">{formatFigure(row.previous, row.unit)}</td>
                      <td data-label="Same month last year">{formatFigure(row.year_ago, row.unit)}</td>
                      <td data-label="Change">{formatSigned(row.change, row.unit)}</td>
                      <td data-label="Year change">{formatSigned(row.year_change, row.unit)}</td>
                    </tr>
                  ))}
                  {rows.length === 0 && (
                    <tr>
                      <td colSpan={7} className="empty">
                        No monthly figures are held for this trust.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <p className="fine">
              Change compares the latest month with the month before. Year change compares it with
              the same month one year earlier, where that month is held.
            </p>
          </section>

          <section aria-label="Biggest movers">
            <h2 className="label brief-section-title">The three biggest movers</h2>
            {brief.movers.length === 0 ? (
              <p className="fine">No measure moved enough to list.</p>
            ) : (
              <ol className="brief-movers">
                {brief.movers.slice(0, 3).map((mover) => (
                  <li key={mover.key}>
                    {moverSentence(mover)}
                    <span className="fine"> {formatSigned(mover.change, mover.unit)}</span>
                  </li>
                ))}
              </ol>
            )}
          </section>

          <TrustProgramme
            code={data.code}
            standards={data.standards}
            measures={data.measures}
            compact
          />

          <footer className="brief-foot">
            <p className="fine">{brief.note}</p>
            <p className="fine">
              Source: NHS England statistics, Open Government Licence v3.0. Rates and gaps are
              worked out from the published monthly files at build time.
            </p>
          </footer>
        </>
      )}
    </div>
  );
}

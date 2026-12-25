import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { fetchGapFreshness, fetchSiteIndex } from '../api/client';
import type { FreshnessRow } from '../api/types';
import { monthLabel } from '../lib/standards';
import { APP_BUILD_DATE, APP_COMMIT, APP_VERSION, buildDateLabel } from '../lib/version';
import './FreshnessPage.css';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function dateLabel(iso: string): string {
  const [year, month, day] = iso.split('-');
  const index = Number(month) - 1;
  if (!MONTHS[index]) return iso;
  return `${Number(day)} ${MONTHS[index]} ${year}`;
}

function FreshnessTable({ rows }: { rows: FreshnessRow[] }) {
  return (
    <div className="table-wrap fresh-table-wrap">
      <table className="results-table fresh-table">
        <thead>
          <tr>
            <th scope="col">Dataset</th>
            <th scope="col">Latest month</th>
            <th scope="col" className="fresh-optional">
              Months held
            </th>
            <th scope="col" className="fresh-optional">
              Cadence
            </th>
            <th scope="col">Expected next</th>
            <th scope="col">Days since month end</th>
            <th scope="col">Status</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key}>
              <td className="name-cell">
                {row.label}
                <span className="subline mono">{row.key}</span>
                <span className="subline">{row.rule}</span>
                {(row as FreshnessRow & { note?: string }).note && (
                  <span className="subline">{(row as FreshnessRow & { note?: string }).note}</span>
                )}
                {row.source_url && (
                  <a className="fresh-source" href={row.source_url} target="_blank" rel="noreferrer">
                    Source ↗
                  </a>
                )}
              </td>
              <td className="fresh-latest">{monthLabel(row.latest)}</td>
              <td className="fresh-optional">{row.months > 0 ? row.months : '—'}</td>
              <td className="fresh-optional">{row.cadence}</td>
              <td>
                {monthLabel(row.expected_period)}
                <span className="subline">from {dateLabel(row.expected)}</span>
              </td>
              <td className="fresh-days">{row.days_since.toLocaleString('en-GB')}</td>
              <td>
                <span className={`fresh-chip ${row.stale ? 'fresh-stale' : 'fresh-current'}`}>
                  {row.stale ? 'Overdue' : 'Current'}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function FreshnessPage() {
  const { data, isPending, isError } = useQuery({
    queryKey: ['site-index'],
    queryFn: fetchSiteIndex,
    staleTime: Infinity,
  });
  const { data: gapFreshness } = useQuery({
    queryKey: ['gap-freshness'],
    queryFn: fetchGapFreshness,
    staleTime: Infinity,
    retry: false,
  });

  if (isPending) {
    return (
      <div className="container page">
        <p className="eyebrow">Freshness</p>
        <p className="lede">Loading the dataset dates…</p>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="container page">
        <p className="eyebrow">Freshness</p>
        <h1 className="display">The freshness page is not available.</h1>
        <p className="lede">The exported data files are missing from this build.</p>
      </div>
    );
  }

  const rows = data.freshness ?? [];

  return (
    <div className="container page freshness-page">
      <header className="page-head">
        <p className="eyebrow">Freshness</p>
        <h1 className="display">How old is each dataset?</h1>
        <p className="lede">
          Every dataset behind the atlas, oldest first, so a stale file is easy to spot. The
          expected date is our estimate from the usual release rule, not a promise from the
          publisher.
        </p>
      </header>

      <div className="fresh-version">
        <span className="label">App version</span>
        <b className="mono">v{APP_VERSION}</b>
        <span className="fine">
          Commit {APP_COMMIT} · built {buildDateLabel(APP_BUILD_DATE)}
        </span>
        <span className="fine fresh-version-note">
          Data update times are in the table below. Source, period and checksum for every file are
          in the <Link to="/manifest">governance manifest</Link>.
        </span>
      </div>

      {rows.length === 0 ? (
        <p className="lede">
          This build does not hold freshness dates. Rebuild the export to add them.
        </p>
      ) : (
        <>
          <FreshnessTable rows={rows} />
          <p className="fine fresh-note">
            A dataset is overdue when the expected date has passed; it may still be late rather
            than missing. Days are counted from the end of the latest month held.
          </p>
          <p className="fine">
            Dates come from the facts table and the source page recorded for each dataset. Source:
            NHS England statistics, Open Government Licence v3.0.
          </p>
        </>
      )}

      {gapFreshness && gapFreshness.rows.length > 0 && (
        <section id="gap-extracts" aria-labelledby="gap-extracts-title">
          <div className="chart-title">
            <h2 className="label" id="gap-extracts-title">
              Public-gap extracts
            </h2>
            <span className="fine">
              {gapFreshness.rows.length} files · {gapFreshness.rows.filter((row) => row.stale).length} past the
              estimated date
            </span>
          </div>
          <p className="fine">
            These extracts are separate from the indexed facts table above. The expected date is an
            estimate from the stated release rule, not a promise from the publisher. {gapFreshness.note}
          </p>
          <FreshnessTable rows={gapFreshness.rows} />
          <p className="fine fresh-note">
            The RTT duplicate check and file-shape checks run monthly in the offline gap source
            monitor. They check the committed extract; a new source month still needs a rebuild from
            the raw source file.
          </p>
        </section>
      )}
    </div>
  );
}

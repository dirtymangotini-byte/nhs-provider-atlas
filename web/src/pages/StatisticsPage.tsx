import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { fetchNhseStatistics } from '../api/client';
import type { NhseAreaStatus } from '../api/nhse-types';
import './health-pages.css';
import './StatisticsPage.css';

const STATUS_LABEL: Record<NhseAreaStatus, string> = {
  ok: 'Held',
  empty: 'Not held',
  failed: 'Failed',
  skipped: 'Skipped',
};

const STATUS_CLASS: Record<NhseAreaStatus, string> = {
  ok: 'is-current',
  empty: 'is-not-held',
  failed: 'is-rejected',
  skipped: 'is-not-held',
};

const DISCOVERY_LABEL: Record<string, string> = {
  rest: 'the JSON index',
  html: 'the HTML pages',
  seed: 'the seed list',
  catalogue: 'a browser catalogue',
};

function number(value: number | null | undefined): string {
  return (value ?? 0).toLocaleString('en-GB');
}

function stamp(value: string | null | undefined, withTime = false): string {
  if (!value) return 'not held';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  const date = parsed.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
  if (!withTime) return date;
  const time = parsed.toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'UTC',
  });
  return `${date}, ${time} UTC`;
}

export function StatisticsPage() {
  const { data, isPending, isError } = useQuery({
    queryKey: ['nhse-statistics'],
    queryFn: fetchNhseStatistics,
    staleTime: Infinity,
  });

  if (isPending) {
    return (
      <div className="container page">
        <p className="eyebrow">NHS England statistics</p>
        <p className="lede">Loading the last ingest run report…</p>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="container page">
        <p className="eyebrow">NHS England statistics</p>
        <h1 className="display">The statistics run report is not available.</h1>
        <p className="lede">
          The static statistics file was not built for this copy of the site. The ingest itself is
          described in the <Link to="/docs">docs</Link>.
        </p>
      </div>
    );
  }

  const totals = data.totals;
  const excluded = data.excluded ?? { count: 0, names: [] };
  const discovery = data.run.discovery ? DISCOVERY_LABEL[data.run.discovery] ?? data.run.discovery : 'not held';
  const cards: [string, string][] = [
    [number(totals.areas), 'Areas in report'],
    [number(totals.ok), 'Held'],
    [number(totals.empty), 'Not held'],
    [number(totals.failed), 'Failed'],
    [number(totals.rows_out), 'Rows counted'],
    [number(totals.metrics), 'Metrics'],
  ];

  return (
    <div className="container page health-page statistics-page">
      <header className="page-head">
        <p className="eyebrow">NHS England statistics</p>
        <h1 className="display">What the monthly statistics ingest holds</h1>
        <p className="lede health-intro">
          Each month a workflow reads every NHS England statistics work area, finds the latest
          published period, and copies the files into one long table. This page reads the report of
          the last run. It is not a live feed.
        </p>
        <p className="fine">
          Source: <a href={data.run.base_url} target="_blank" rel="noreferrer">{data.source.title}</a>,{' '}
          <a href={data.source.licence_url} target="_blank" rel="noreferrer">{data.source.licence}</a>.
          Last run finished {stamp(data.run.finished_at, true)}. Areas were found through {discovery}.
        </p>
      </header>

      {data.status === 'failed' && (
        <section className="statistics-alert" role="alert" aria-label="Run problems">
          <h2 className="label">The last run reported a problem</h2>
          <ul className="statistics-list">
            {data.run.regression && (
              <li>
                The run exited with code {data.run.exit_code}. An area that worked on the previous
                run failed.
              </li>
            )}
            {data.failed.map((item) => (
              <li key={item.slug}>
                <b>{item.name}</b>: {item.error ?? 'no error text'}
              </li>
            ))}
            {data.changes.areas_missing.length > 0 && (
              <li>
                {data.changes.areas_missing.length} area(s) from the previous run are missing:{' '}
                {data.changes.areas_missing.join(', ')}.
              </li>
            )}
          </ul>
          <p className="fine">
            The workflow fails and opens an issue when a run reports a problem. Check the Actions
            tab for the workflow run that wrote this report.
          </p>
        </section>
      )}

      <section aria-label="Run totals">
        <div className="statistics-summary">
          {cards.map(([value, label]) => (
            <div className="statistics-card" key={label}>
              <b>{value}</b>
              <span>{label}</span>
            </div>
          ))}
        </div>
        <p className="fine statistics-meta">
          {number(totals.rows_in)} source rows were read to count {number(totals.rows_out)} output
          rows. {number(totals.files_fetched)} source files were fetched and{' '}
          {number(totals.files_cached)} were reused from the cache in this run.
        </p>
      </section>

      <section className="health-section" aria-label="Changes since the previous run">
        <div className="health-section-head">
          <h2 className="label">Since the previous run</h2>
          <span className="fine">Run {data.run.run_id ?? 'not held'}</span>
        </div>
        <p className="health-note">
          Compared with the previous run: {number(data.changes.new_files)} new or changed source
          files, {number(data.changes.new_periods)} new periods, and{' '}
          {number(data.changes.changed_values)} metrics whose values changed.
          {data.changes.areas_missing.length > 0
            ? ` ${number(data.changes.areas_missing.length)} area(s) from the previous run are missing.`
            : ' No area from the previous run is missing.'}
        </p>
      </section>

      <section className="health-section" aria-label="Work areas">
        <div className="health-section-head">
          <h2 className="label">Work areas in the last run</h2>
          <span className="fine">
            “Not held” means the run found no data file to copy for that area. It is not a zero.
          </span>
        </div>
        <div className="table-wrap" tabIndex={0} role="region" aria-label="Work areas in the last run">
          <table className="results-table health-table statistics-table">
            <caption className="fine">
              One row per NHS England statistics work area. Totals are counts from the run report.
            </caption>
            <thead>
              <tr>
                <th scope="col">Work area</th>
                <th scope="col">Status</th>
                <th scope="col">Latest period</th>
                <th scope="col">Files</th>
                <th scope="col">Rows</th>
                <th scope="col">Metrics</th>
                <th scope="col">Newest source file</th>
              </tr>
            </thead>
            <tbody>
              {data.areas.map((area) => (
                <tr key={area.slug}>
                  <th scope="row" className="health-name">
                    <a href={area.url} target="_blank" rel="noreferrer">
                      {area.name}
                    </a>
                    <span className="subline mono">{area.slug}</span>
                    {area.error && <span className="subline">{area.error}</span>}
                    {area.status === 'empty' && area.notes.length > 0 && (
                      <span className="subline">{area.notes.join(' ')}</span>
                    )}
                  </th>
                  <td>
                    <span className={`health-status ${STATUS_CLASS[area.status]}`}>
                      {STATUS_LABEL[area.status]}
                    </span>
                  </td>
                  <td className="health-date">{area.period ?? 'not held'}</td>
                  <td>{area.status === 'ok' ? number(area.files) : 'not held'}</td>
                  <td>{area.status === 'ok' ? number(area.rows_out) : 'not held'}</td>
                  <td>{area.status === 'ok' ? number(area.metrics) : 'not held'}</td>
                  <td className="statistics-source">
                    {area.latest_file?.url ? (
                      <>
                        <a
                          href={area.latest_file.url}
                          target="_blank"
                          rel="noreferrer"
                          title={area.latest_file.sha256 ?? undefined}
                        >
                          {area.latest_file.file_name ?? 'Source file'}
                        </a>
                        <span className="subline">
                          fetched {stamp(area.latest_file.fetched_at)}
                          {area.latest_file.sha256
                            ? ` · SHA-256 ${area.latest_file.sha256.slice(0, 12)}…`
                            : ''}
                        </span>
                      </>
                    ) : (
                      'not held'
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="health-section" aria-label="Provider names without a code">
        <div className="health-section-head">
          <h2 className="label">Provider names without a code</h2>
          <span className="fine">{number(data.unmatched.count)} names in this run</span>
        </div>
        <p className="health-note">
          The ingest matches each published provider name to the provider list. A name that matches
          no entry keeps its row with no code, and no code is guessed.{' '}
          {data.unmatched.count === 0
            ? 'Every name matched an entry in this run.'
            : 'The names are listed so a person can check them.'}
        </p>
        {data.unmatched.count > 0 && (
          <details className="statistics-details">
            <summary>Show the {number(data.unmatched.count)} unmatched names</summary>
            <div
              className="table-wrap"
              tabIndex={0}
              role="region"
              aria-label="Unmatched provider names"
            >
              <table className="results-table statistics-unmatched">
                <caption className="fine">
                  Published provider names that matched no entry in the provider list.
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Work area</th>
                    <th scope="col">Published name</th>
                    <th scope="col">Rows</th>
                  </tr>
                </thead>
                <tbody>
                  {data.unmatched.names.map((item, index) => (
                    <tr key={`${item.area}-${index}`}>
                      <td className="mono">{item.area}</td>
                      <td>{item.name}</td>
                      <td>{number(item.rows)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        )}
      </section>

      {excluded.count > 0 && (
        <section className="health-section" aria-label="Excluded names">
          <div className="health-section-head">
            <h2 className="label">Excluded names (not a provider or area)</h2>
            <span className="fine">{number(excluded.count)} names in this run</span>
          </div>
          <p className="health-note">
            These published labels and footnotes are not providers, ICBs or NHS England regions.
            They stay in the data with no code. They are not counted in the unmatched total.
          </p>
          <details className="statistics-details">
            <summary>Show the {number(excluded.count)} excluded names</summary>
            <div
              className="table-wrap"
              tabIndex={0}
              role="region"
              aria-label="Excluded names"
            >
              <table className="results-table statistics-unmatched">
                <caption className="fine">
                  Published names recorded as excluded, with the reason. No code is guessed.
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Work area</th>
                    <th scope="col">Published name</th>
                    <th scope="col">Rows</th>
                    <th scope="col">Reason</th>
                  </tr>
                </thead>
                <tbody>
                  {excluded.names.map((item, index) => (
                    <tr key={`${item.area}-${index}`}>
                      <td className="mono">{item.area}</td>
                      <td>{item.name}</td>
                      <td>{number(item.rows)}</td>
                      <td>{item.reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </section>
      )}

      {data.notes.length > 0 && (
        <section className="health-section" aria-label="Run notes">
          <div className="health-section-head">
            <h2 className="label">Run notes</h2>
          </div>
          <ul className="statistics-list">
            {data.notes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </section>
      )}

      <section className="health-section" aria-label="How to read this page">
        <div className="health-section-head">
          <h2 className="label">How to read this page</h2>
        </div>
        <p className="health-note">
          <b>Held</b> means the run found and read a data file for the latest period.{' '}
          <b>Not held</b> means the run found no data file to copy. A published cell that is blank
          or marked as not reported is left out of the table, never written as 0. The CSV rows sit
          in <span className="mono">data/ingest</span> on the <span className="mono">main</span>{' '}
          branch, and the run report is <span className="mono">data/ingest/report.md</span>.
        </p>
        <p className="health-links">
          <Link to="/source-health">Source health</Link>
          <Link to="/gaps">Data-gap register</Link>
          <Link to="/freshness">Dataset freshness</Link>
          <Link to="/docs">Docs</Link>
        </p>
      </section>
    </div>
  );
}

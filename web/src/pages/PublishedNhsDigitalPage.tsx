import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { fetchNhsPublicNhsDigital } from '../api/client';
import {
  FreshnessStrip,
  SourceLine,
  formatCount,
  formatDate,
  formatDateTime,
} from '../components/PublishedFreshness';
import './health-pages.css';
import './PublishedPages.css';

const SERIES_STATUS: Record<string, string> = {
  ok: 'With rows',
  empty: 'Empty',
};

function datasetStatus(
  dataset: { status: string; capped: boolean },
  cap: number | null,
): string {
  if (dataset.capped) {
    return cap ? `Capped at ${formatCount(cap)}` : 'At per-file tidy cap';
  }
  if (dataset.status === 'ok') return 'With rows';
  if (dataset.status === 'empty') return 'No numeric values at source';
  if (dataset.status === 'skipped_oversize') return 'Skipped: over 50 MB guard';
  if (dataset.status === 'failed') return 'Failed to parse';
  return dataset.status;
}

export function PublishedNhsDigitalPage() {
  const { data, isPending, isError } = useQuery({
    queryKey: ['nhs-public-nhs-digital'],
    queryFn: fetchNhsPublicNhsDigital,
    staleTime: Infinity,
  });

  if (isPending) {
    return (
      <div className="container page published-page">
        <p className="eyebrow">Published data · NHS Digital</p>
        <p className="lede">Loading the NHS Digital series from the pipeline…</p>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="container page published-page">
        <p className="eyebrow">Published data · NHS Digital</p>
        <h1 className="display">The NHS Digital data file is not available.</h1>
        <p className="lede">
          Check the <Link to="/published">published data catalogue</Link>.
        </p>
      </div>
    );
  }

  const source = data.source;
  const blocked = data.gaps.blocked;
  const oversize = data.gaps.oversize;
  const emptyNoNumeric = data.gaps.empty_no_numeric;
  const cappedFiles = data.gaps.capped_files;
  const seriesEmpty = data.gaps.series_empty;
  const cap = source.file_row_cap;
  const capLabel = cap ? formatCount(cap) : 'per-file';
  const guardLabel =
    source.file_size_guard_mb !== null
      ? `${formatCount(source.file_size_guard_mb)} MB`
      : 'higher than 50 MB';

  return (
    <div className="container page health-page published-page">
      <header className="page-head">
        <p className="eyebrow">Published data · NHS Digital</p>
        <h1 className="display">NHS Digital rows in the separate pipeline</h1>
        <p className="lede health-intro">
          NHS Digital is one of the sources collected by the separate{' '}
          <span className="mono">nhs-public-data</span> pipeline. This run holds{' '}
          {formatCount(source.rows)} rows across {formatCount(source.datasets)} datasets and{' '}
          {formatCount(source.series_total)} series ({formatCount(source.series_with_rows)} with
          rows, {formatCount(source.series_empty)} empty). The old 4,000,000 source row cap is
          gone. Each file now stops at a tidy cap of {capLabel} rows. Every figure keeps its source
          link, fetch date and licence.
        </p>
      </header>

      <FreshnessStrip />

      <section className="published-section" aria-label="NHS Digital totals">
        <div className="published-section-head">
          <h2 className="label">What Part 1 holds for NHS Digital</h2>
          <span className="fine">
            Last pipeline run {formatDateTime(source.manifest_run_date)}
          </span>
        </div>
        <div className="published-grid">
          <div className="published-card">
            <b>{formatCount(source.rows)}</b>
            <span>Rows held</span>
            <small>
              {source.files_capped > 0
                ? `No source row cap. ${formatCount(source.files_capped)} files stopped at the ${capLabel}-row tidy cap; their remaining rows were not parsed or counted.`
                : 'No source row cap.'}
            </small>
          </div>
          <div className="published-card">
            <b>{formatCount(source.datasets)}</b>
            <span>Datasets</span>
            <small>
              {formatCount(source.datasets_with_rows)} with rows,{' '}
              {formatCount(source.datasets_empty)} with no numeric values at source,{' '}
              {formatCount(source.datasets_skipped_oversize)} over guard,{' '}
              {formatCount(source.datasets_failed)} failed
            </small>
          </div>
          <div className="published-card">
            <b>{formatCount(source.series_total)}</b>
            <span>Series</span>
            <small>
              {formatCount(source.series_with_rows)} with rows, {formatCount(source.series_empty)}{' '}
              empty
            </small>
          </div>
          <div className="published-card">
            <b>{formatCount(source.parquet_files)}</b>
            <span>Parquet files</span>
            <small>{formatCount(source.areas)} areas · all checksum-checked by the loader</small>
          </div>
        </div>
        <SourceLine
          source={{
            source_urls: [source.manifest_url, source.report_url],
            fetched_at: source.last_fetch,
          }}
        />
        <p className="health-links">
          <a href={source.publication_url ?? undefined} target="_blank" rel="noreferrer">
            NHS Digital publication pages
          </a>
          <a href={source.repo_url} target="_blank" rel="noreferrer">
            nhs-public-data repository
          </a>
          <a href={source.manifest_url} target="_blank" rel="noreferrer">
            Manifest JSON
          </a>
          <a href={source.report_url} target="_blank" rel="noreferrer">
            Pipeline report JSON
          </a>
          {source.license_url && (
            <a href={source.license_url} target="_blank" rel="noreferrer">
              {source.license}
            </a>
          )}
        </p>

        <div className="published-gaps">
          {data.resolved_blocked && (
            <div className="published-gap">
              <b>Formerly blocked file now downloads and parses</b>
              <p>
                {data.resolved_blocked.file_name} (
                {formatCount(data.resolved_blocked.file_bytes)} bytes) now downloads through
                Playwright and parses.{' '}
                {formatCount(source.files_blocked)} files and {formatCount(source.series_blocked)}{' '}
                pages were blocked in this run.
              </p>
              <p>
                It holds {formatCount(data.resolved_blocked.rows)} tidy rows and stops at the{' '}
                {capLabel}-row tidy cap, so its remaining rows are not parsed or counted.
              </p>
              <p className="fine">
                {data.resolved_blocked.url && (
                  <a href={data.resolved_blocked.url} target="_blank" rel="noreferrer">
                    Formerly blocked file
                  </a>
                )}
                {data.resolved_blocked.url && ' · '}
                Fetch date in the manifest: {formatDateTime(source.last_fetch)} · Licence:{' '}
                {source.license}
              </p>
            </div>
          )}

          <div className="published-gap">
            <b>
              Per-file tidy cap: {formatCount(source.files_capped)} files stopped at {capLabel}{' '}
              rows
            </b>
            <p>
              The old 4,000,000 source row cap is gone. Each NHS Digital file now has a tidy cap of{' '}
              {capLabel} rows. {formatCount(source.files_capped)} files reached it, so their
              remaining rows were not parsed or counted. The {formatCount(source.rows)} rows shown
              do not include those unparsed rows.
            </p>
            <p className="fine">
              Threshold from the pipeline report: {capLabel} rows per file. Fetch date in the
              manifest: {formatDateTime(source.last_fetch)} · Licence: {source.license}
            </p>
          </div>

          <div className="published-gap">
            <b>Discovery came through a third-party mirror; files download direct</b>
            <p>
              Discovery used the public OpenPrescribing mirror of NHS Digital publications (
              <a
                href={source.discovery_proxy?.base ?? 'https://nhsd-proxy.openprescribing.net'}
                target="_blank"
                rel="noreferrer"
              >
                {source.discovery_proxy?.base ?? 'https://nhsd-proxy.openprescribing.net'}
              </a>
              ) for{' '}
              {source.discovery_proxy?.pages !== undefined
                ? `${formatCount(source.discovery_proxy.pages)} pages`
                : 'discovery'}
              . The mirror is a third-party service and its future availability is not guaranteed.
              Direct digital.nhs.uk pages returned an interactive Cloudflare challenge from
              GitHub-hosted runners. No CAPTCHA was clicked.
            </p>
            <p>
              Recorded source URLs stay on digital.nhs.uk. Data files download direct from
              files.digital.nhs.uk.
            </p>
            <p className="fine">
              Method: {source.method ?? 'not held'} · Source pages read:{' '}
              {formatCount(source.discovery_proxy?.pages)} · Browser requests:{' '}
              {formatCount(source.browser_requests)}
            </p>
          </div>

          {source.cells_left_out > 0 && (
            <div className="published-gap">
              <b>{formatCount(source.cells_left_out)} NHS Digital cells were left out, not invented</b>
              <p>
                {source.all_sources_cells_left_out !== null && (
                  <>
                    Across all sources, the pipeline left out{' '}
                    {formatCount(source.all_sources_cells_left_out)} cells.{' '}
                  </>
                )}
                In NHS Digital files, missing cells stay missing and are not shown as zero.
              </p>
              {source.cells_left_out_reasons.length > 0 && (
                <p className="fine">
                  Largest NHS Digital reasons:{' '}
                  {source.cells_left_out_reasons
                    .slice(0, 4)
                    .map((item) => `${item.reason} (${formatCount(item.count)})`)
                    .join('; ')}
                  .
                </p>
              )}
            </div>
          )}

          {emptyNoNumeric.length > 0 && (
            <div className="published-gap">
              <b>{formatCount(emptyNoNumeric.length)} files have no numeric values at source</b>
              <p>
                These files are genuinely empty at source, not fetch failures. They downloaded and
                parsed, but hold only metadata, notes or text with no numeric metric columns. They
                are listed under gaps and in the dataset table below.
              </p>
            </div>
          )}

          {data.large_files.length > 0 && (
            <div className="published-gap">
              <b>
                File guard: {guardLabel} · all {formatCount(data.large_files.length)} files over 50
                MB downloaded in full
              </b>
              <p>
                Other sources still use a 50 MB guard. The NHS Digital guard is {guardLabel}, so
                these files downloaded in full. A file can still stop at the {capLabel}-row tidy
                cap.
              </p>
              <ul className="published-list">
                {data.large_files.map((file) => (
                  <li key={file.file_name}>
                    {file.url ? (
                      <a href={file.url} target="_blank" rel="noreferrer">
                        {file.file_name}
                      </a>
                    ) : (
                      file.file_name
                    )}{' '}
                    ({formatCount(file.file_bytes)} bytes) —{' '}
                    {file.capped
                      ? `stopped at the ${capLabel}-row tidy cap`
                      : `parsed ${formatCount(file.rows)} rows`}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </section>

      <section className="published-section" aria-label="NHS Digital series">
        <div className="published-section-head">
          <h2 className="label">Series: with rows and empty</h2>
          <span className="fine">
            {formatCount(source.series_with_rows)} with rows, {formatCount(source.series_empty)}{' '}
            empty
          </span>
        </div>
        <p className="health-note">
          A series is one publication collected by the pipeline. Rows are the published counts in
          the tidy Parquet layer. An empty series has no rows in this run; the reason is shown in
          its notes and in the gaps below.
        </p>
        <div className="table-wrap" tabIndex={0} role="region" aria-label="NHS Digital series">
          <table className="results-table health-table published-table">
            <caption className="fine">
              One row per NHS Digital series in the pipeline report. Each row links to its NHS
              Digital source page. Fetch date for the source: {formatDateTime(source.last_fetch)}.
            </caption>
            <thead>
              <tr>
                <th scope="col">Series</th>
                <th scope="col">Status</th>
                <th scope="col" className="num">
                  Rows
                </th>
                <th scope="col" className="num">
                  Datasets
                </th>
                <th scope="col">Period</th>
                <th scope="col" className="num">
                  Files found
                </th>
                <th scope="col">Source</th>
              </tr>
            </thead>
            <tbody>
              {data.series.map((series) => (
                <tr key={series.slug}>
                  <th scope="row" className="health-name">
                    {series.title}
                    <span className="subline mono">{series.slug}</span>
                    {series.notes.map((note) => (
                      <span className="subline" key={note}>
                        {note}
                      </span>
                    ))}
                  </th>
                  <td>
                    <span
                      className={`health-status ${
                        series.rows > 0 ? 'is-current' : 'is-not-held'
                      }`}
                    >
                      {SERIES_STATUS[series.status] ?? (series.rows > 0 ? 'With rows' : 'Empty')}
                    </span>
                  </td>
                  <td className="num">{formatCount(series.rows)}</td>
                  <td className="num">{formatCount(series.datasets)}</td>
                  <td className="health-date">{series.period ?? 'not held'}</td>
                  <td className="num">{formatCount(series.files_found)}</td>
                  <td>
                    {series.edition_url && (
                      <span className="subline">
                        <a
                          href={series.edition_url}
                          target="_blank"
                          rel="noreferrer"
                          title={series.edition_url}
                        >
                          Edition page ↗
                        </a>
                      </span>
                    )}
                    {series.series_url && (
                      <span className="subline">
                        <a
                          href={series.series_url}
                          target="_blank"
                          rel="noreferrer"
                          title={series.series_url}
                        >
                          Series page ↗
                        </a>
                      </span>
                    )}
                    {!series.edition_url && !series.series_url && 'not held'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="published-section" aria-label="NHS Digital gaps">
        <div className="published-section-head">
          <h2 className="label">NHS Digital gaps in this run</h2>
          <span className="fine">
            {formatCount(blocked.length)} blocked · {formatCount(oversize.length)} over guard ·{' '}
            {formatCount(emptyNoNumeric.length)} no numeric values ·{' '}
            {formatCount(cappedFiles.length)} at per-file cap · {formatCount(seriesEmpty.length)}{' '}
            empty series
          </span>
        </div>
        <div className="published-gaps">
          {blocked.map((item) => (
            <div className="published-gap" key={`${item.dataset}-${item.url}`}>
              <b>{item.title}</b>
              <p>{item.reason}</p>
              <p className="fine">
                {item.area ?? 'NHS Digital'} · {item.dataset ?? 'not held'} ·{' '}
                {item.period ?? 'not held'}
              </p>
              <p className="fine">
                {item.url && (
                  <a href={item.url} target="_blank" rel="noreferrer">
                    Blocked file
                  </a>
                )}
                {item.url && item.source_url && ' · '}
                {item.source_url && (
                  <a href={item.source_url} target="_blank" rel="noreferrer">
                    Publication page
                  </a>
                )}
              </p>
            </div>
          ))}

          {cappedFiles.length > 0 && (
            <div className="published-gap">
              <b>
                Stopped at the {capLabel}-row tidy cap: {formatCount(cappedFiles.length)} files
              </b>
              <p>
                Each NHS Digital file has a tidy cap of {capLabel} rows. These files reached it.
                Their remaining rows were not parsed or counted, so the rows shown for them are not
                the full file content.
              </p>
              <ul className="published-list">
                {cappedFiles.map((item) => (
                  <li key={`${item.dataset}-${item.url}`}>
                    {item.url ? (
                      <a href={item.url} target="_blank" rel="noreferrer">
                        {item.file_name}
                      </a>
                    ) : (
                      item.file_name
                    )}{' '}
                    · {item.area ?? 'NHS Digital'} · {formatCount(item.rows)} rows
                  </li>
                ))}
              </ul>
              <p className="fine">
                Threshold from the pipeline report: {capLabel} rows per file. The dataset table
                below marks each of these files with its area, period, source link and status.
              </p>
            </div>
          )}

          {oversize.map((item) => (
            <div className="published-gap" key={`oversize-${item.dataset}-${item.url}`}>
              <b>Over the file guard: {item.file_name}</b>
              <p>{item.note}</p>
              <p className="fine">
                {item.area ?? 'NHS Digital'} · {item.dataset ?? 'not held'} ·{' '}
                {item.period ?? 'not held'}
                {item.file_bytes !== null && item.file_bytes !== undefined
                  ? ` · ${formatCount(item.file_bytes)} bytes`
                  : ''}
              </p>
              <p className="fine">
                {item.url && (
                  <a href={item.url} target="_blank" rel="noreferrer">
                    Source file
                  </a>
                )}
                {item.url && item.source_url && ' · '}
                {item.source_url && (
                  <a href={item.source_url} target="_blank" rel="noreferrer">
                    Publication page
                  </a>
                )}
              </p>
            </div>
          ))}

          {emptyNoNumeric.map((item) => (
            <div className="published-gap" key={`empty-${item.dataset}-${item.url}`}>
              <b>
                No numeric values at source (not a fetch failure): {item.file_name}
              </b>
              <p>{item.note}</p>
              <p className="fine">
                {item.area ?? 'NHS Digital'} · {item.dataset ?? 'not held'} ·{' '}
                {item.period ?? 'not held'}
              </p>
              <p className="fine">
                {item.url && (
                  <a href={item.url} target="_blank" rel="noreferrer">
                    Source file
                  </a>
                )}
                {item.url && item.source_url && ' · '}
                {item.source_url && (
                  <a href={item.source_url} target="_blank" rel="noreferrer">
                    Publication page
                  </a>
                )}
              </p>
            </div>
          ))}

          {seriesEmpty.map((item) => (
            <div className="published-gap" key={`series-${item.slug}`}>
              <b>Empty series: {item.title ?? item.slug}</b>
              <p>{item.note}</p>
              <p className="fine">
                Period {item.period ?? 'not held'} · {formatCount(item.files_found)} files found
              </p>
              {item.url && (
                <p className="fine">
                  <a href={item.url} target="_blank" rel="noreferrer">
                    Edition page
                  </a>
                </p>
              )}
            </div>
          ))}
        </div>
        <p className="health-note">
          These rows are missing. The atlas does not fill them and does not present capped or
          unparsed rows as complete.
        </p>
      </section>

      <section className="published-section" aria-label="NHS Digital datasets">
        <div className="published-section-head">
          <h2 className="label">All NHS Digital datasets</h2>
          <span className="fine">{formatCount(data.datasets.length)} datasets</span>
        </div>
        <p className="health-note">
          One row per dataset in the manifest. Rows are the published tidy row counts; a 0 is a
          file with no numeric values at source, not a fetch failure or an estimate. A file at{' '}
          {capLabel} rows stopped at the per-file tidy cap, so the rest of it was not parsed or
          counted. Source links open the digital.nhs.uk publication page and the
          files.digital.nhs.uk data file.
        </p>
        <div
          className="table-wrap"
          tabIndex={0}
          role="region"
          aria-label="All NHS Digital datasets"
        >
          <table className="results-table health-table published-table">
            <caption className="fine">
              NHS Digital datasets in the manifest, largest first. Fetch date for the source:{' '}
              {formatDateTime(source.last_fetch)}.
            </caption>
            <thead>
              <tr>
                <th scope="col">Dataset</th>
                <th scope="col">Area</th>
                <th scope="col">Period</th>
                <th scope="col" className="num">
                  Rows
                </th>
                <th scope="col">Status</th>
                <th scope="col">Last fetch</th>
                <th scope="col">Source links</th>
              </tr>
            </thead>
            <tbody>
              {data.datasets.map((dataset, index) => (
                <tr key={`${dataset.area}-${dataset.dataset}-${index}`}>
                  <th scope="row" className="health-name">
                    {dataset.file_name || dataset.dataset || 'not held'}
                    <span className="subline mono">{dataset.dataset ?? 'not held'}</span>
                    {dataset.note && <span className="subline">{dataset.note}</span>}
                  </th>
                  <td>{dataset.area ?? 'not held'}</td>
                  <td className="health-date">{dataset.period ?? 'not held'}</td>
                  <td className="num">{formatCount(dataset.rows)}</td>
                  <td>
                    <span
                      className={`health-status ${
                        dataset.status === 'ok' ? 'is-current' : 'is-not-held'
                      }`}
                    >
                      {datasetStatus(dataset, cap)}
                    </span>
                  </td>
                  <td className="health-date">{formatDate(dataset.last_fetch)}</td>
                  <td>
                    {dataset.area_url && (
                      <span className="subline">
                        <a
                          href={dataset.area_url}
                          target="_blank"
                          rel="noreferrer"
                          title={dataset.area_url}
                        >
                          Publication page ↗
                        </a>
                      </span>
                    )}
                    {dataset.source_urls.map((url) => (
                      <span className="subline" key={url}>
                        <a href={url} target="_blank" rel="noreferrer" title={url}>
                          Data file ↗
                        </a>
                      </span>
                    ))}
                    {!dataset.area_url && dataset.source_urls.length === 0 && 'not held'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="health-links">
          <Link to="/published">All published data</Link>
          <Link to="/published/nhs-england">NHS England series</Link>
          <Link to="/gaps">Data-gap register</Link>
          <Link to="/freshness">Dataset freshness</Link>
        </p>
      </section>
    </div>
  );
}

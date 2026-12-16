import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchNhsPublicOverview } from '../api/client';
import { FreshnessStrip, formatCount, formatDate } from '../components/PublishedFreshness';
import './health-pages.css';
import './PublishedPages.css';

const STATUS_LABEL: Record<string, string> = {
  ok: 'Held',
  failed: 'Failed to parse',
  empty: 'No numeric values',
  skipped_oversize: 'Over 50 MB guard',
};

export function PublishedDataPage() {
  const { data, isPending, isError } = useQuery({
    queryKey: ['nhs-public-overview'],
    queryFn: fetchNhsPublicOverview,
    staleTime: Infinity,
  });
  const [sourceFilter, setSourceFilter] = useState('all');
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    if (!data) return [];
    const term = search.trim().toLowerCase();
    return data.datasets.filter((dataset) => {
      if (sourceFilter !== 'all' && dataset.source !== sourceFilter) return false;
      if (!term) return true;
      return `${dataset.dataset ?? ''} ${dataset.area ?? ''} ${dataset.source_label}`
        .toLowerCase()
        .includes(term);
    });
  }, [data, sourceFilter, search]);

  if (isPending) {
    return (
      <div className="container page published-page">
        <p className="eyebrow">Published data</p>
        <p className="lede">Loading the published data catalogue…</p>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="container page published-page">
        <p className="eyebrow">Published data</p>
        <h1 className="display">The published data catalogue is not available.</h1>
        <p className="lede">
          The static data file was not built for this copy of the site. The ingest notes are in
          the <Link to="/docs">docs</Link>.
        </p>
      </div>
    );
  }

  const manifest = data.manifest;
  const joins = data.joins;
  const summary = data.report_summary;
  const ndFileCap = data.sources.find((source) => source.key === 'nhs-digital')?.file_row_cap;

  return (
    <div className="container page health-page published-page">
      <header className="page-head">
        <p className="eyebrow">Published data</p>
        <h1 className="display">What the separate pipeline publishes</h1>
        <p className="lede health-intro">
          A separate repository, <span className="mono">nhs-public-data</span>, collects public
          health and care data each month. This atlas reads its manifest, checks every Parquet
          file, and presents the real rows. Figures keep their source link and fetch date. Where a
          source has no series, the page says so.
        </p>
      </header>

      <FreshnessStrip />

      <section className="published-section" aria-label="Rows by source">
        <div className="published-section-head">
          <h2 className="label">Rows by source</h2>
          <span className="fine">From the manifest of the last run</span>
        </div>
        <div className="table-wrap" tabIndex={0} role="region" aria-label="Rows by source">
          <table className="results-table health-table published-table">
            <caption className="fine">
              One row per source in the manifest. A source that cannot be read is shown as not
              held, not as zero.
            </caption>
            <thead>
              <tr>
                <th scope="col">Source</th>
                <th scope="col" className="num">Rows</th>
                <th scope="col" className="num">Datasets</th>
                <th scope="col">Latest period in manifest</th>
                <th scope="col">Status</th>
                <th scope="col">Last fetch</th>
              </tr>
            </thead>
            <tbody>
              {data.sources.map((source) => (
                <tr key={source.key}>
                  <th scope="row" className="health-name">
                    {source.key === 'nhs-digital' ? (
                      <Link to="/published/nhs-digital">{source.label}</Link>
                    ) : (
                      source.label
                    )}
                    <span className="subline">{source.long_name}</span>
                    {source.error && <span className="subline">{source.error}</span>}
                  </th>
                  <td className="num">
                    {source.status === 'ok' ? formatCount(source.rows) : 'not held'}
                  </td>
                  <td className="num">
                    {source.status === 'ok' ? formatCount(source.datasets) : 'not held'}
                  </td>
                  <td className="health-date">
                    {source.status === 'ok' ? source.latest_period ?? 'not held' : 'not held'}
                  </td>
                  <td>
                    <span
                      className={`health-status ${
                        source.status === 'ok' ? 'is-current' : 'is-not-held'
                      }`}
                    >
                      {source.status === 'ok' ? 'Held' : 'Not held'}
                    </span>
                    {source.notes.map((note) => (
                      <span className="subline" key={note}>
                        {note}
                      </span>
                    ))}
                  </td>
                  <td className="health-date">{formatDate(source.last_fetch)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {summary && (
        <section className="published-section" aria-label="Pipeline totals and limits">
          <div className="published-section-head">
            <h2 className="label">Pipeline totals and limits</h2>
            <span className="fine">
              {formatCount(summary.files_total)} source files in the report
            </span>
          </div>
          <div className="published-grid">
            <div className="published-card">
              <b>{formatCount(summary.gaps_total)}</b>
              <span>Cells left out</span>
              <small>
                Blank cells, markers and non-numbers stay missing. They are not shown as zero or
                invented.
              </small>
            </div>
            <div className="published-card">
              <b>{formatCount(summary.files_blocked)}</b>
              <span>Blocked files</span>
              <small>Files the pipeline could not fetch in the final run.</small>
            </div>
            <div className="published-card">
              <b>{formatCount(summary.files_capped)}</b>
              <span>Files at tidy cap</span>
              <small>
                NHS Digital files stopped at the{' '}
                {ndFileCap ? `${formatCount(ndFileCap)}-row` : 'per-file'} tidy cap. Their
                remaining rows were not parsed or counted.
              </small>
            </div>
            <div className="published-card">
              <b>{formatCount(summary.files_skipped_no_period)}</b>
              <span>Files with no published period</span>
              <small>Skipped, not given a guessed date.</small>
            </div>
          </div>
          <p className="health-note">
            The report also records {formatCount(summary.files_failed)} failed file and{' '}
            {formatCount(summary.files_empty)} NHS Digital files with no numeric values. They are
            genuinely empty at source, not fetch failures. Gaps below list every dataset that
            failed, is empty, or was skipped, including files over the 50 MB guard on other
            sources.
            {summary.gaps_top.length > 0 && (
              <>
                {' '}
                Top cells left out:{' '}
                {summary.gaps_top
                  .slice(0, 4)
                  .map((item) => `${item.reason} (${formatCount(item.count)})`)
                  .join('; ')}
                .
              </>
            )}
          </p>
        </section>
      )}

      <section className="published-section" aria-label="Gaps in the published data">
        <div className="published-section-head">
          <h2 className="label">What is still missing</h2>
          <span className="fine">{data.gaps.length} gaps in this run</span>
        </div>
        <p className="health-note">
          These datasets are in the pipeline report but not in the tidy rows. The atlas keeps them
          as gaps and does not fill them with an estimate.
        </p>
        <div className="published-gaps">
          {data.gaps.map((gap) => (
            <div
              className="published-gap"
              key={`${gap.kind}-${gap.source}-${gap.area ?? ''}-${gap.dataset ?? gap.title}`}
            >
              <b>
                {gap.title}
                {gap.source_label ? ` · ${gap.source_label}` : ''}
              </b>
              <p>{gap.note || 'No note was published.'}</p>
              {gap.area && (
                <p className="fine mono">
                  {gap.area}
                  {gap.dataset ? ` · ${gap.dataset}` : ''}
                </p>
              )}
              {gap.url && (
                <p className="fine">
                  <a href={gap.url} target="_blank" rel="noreferrer">
                    {gap.url_label ?? 'Source file'}
                  </a>
                </p>
              )}
            </div>
          ))}
        </div>
      </section>

      <section className="published-section" aria-label="Joins to the atlas directory">
        <div className="published-section-head">
          <h2 className="label">Joins to the atlas directory</h2>
          <span className="fine">{formatCount(joins.trust_directory)} trusts in the atlas</span>
        </div>
        <div className="published-join">
          <b>
            UKHSA healthcare-associated infections:{' '}
            {joins.hcai.matched} of {joins.hcai.codes_in_data} trust codes matched
          </b>
          <p>{joins.hcai.method}</p>
          <p>{joins.hcai.note}</p>
          {joins.hcai.unmatched.length > 0 && (
            <p className="fine">No match: {joins.hcai.unmatched.join(', ')}</p>
          )}
        </div>
        <div className="published-join">
          <b>
            NHSBSA hospital prescribing: {joins.hospital_prescribing.matched} of{' '}
            {joins.hospital_prescribing.codes_in_data} trust codes matched
          </b>
          <p>{joins.hospital_prescribing.method}</p>
          <p>{joins.hospital_prescribing.note}</p>
          {joins.hospital_prescribing.unmatched.length > 0 && (
            <p className="fine">
              No match: {joins.hospital_prescribing.unmatched.join(', ')}
            </p>
          )}
        </div>
        {joins.nhs_digital && (
          <div className="published-join">
            <b>
              NHS Digital: {joins.nhs_digital.matched} of {joins.nhs_digital.codes_in_data}{' '}
              org codes matched
            </b>
            <p>{joins.nhs_digital.method}</p>
            <p>{joins.nhs_digital.note}</p>
            {joins.nhs_digital.areas.length > 0 && (
              <p className="fine">
                Matched areas:{' '}
                {joins.nhs_digital.areas
                  .map((area) => `${area.area} (${area.matched})`)
                  .join(', ')}
              </p>
            )}
          </div>
        )}
        <div className="published-join">
          <b>Where a trust join is not possible</b>
          <ul className="published-list">
            {joins.no_trust_join.map((item) => (
              <li key={item.source}>
                <b>{data.source_labels[item.source] ?? item.source}:</b> {item.reason}
              </li>
            ))}
          </ul>
        </div>
        <p className="health-links">
          <Link to="/published/ukhsa">UKHSA health protection</Link>
          <Link to="/published/nhsbsa">NHSBSA prescribing and pharmacy</Link>
          <Link to="/published/fingertips">OHID Fingertips profiles</Link>
          <Link to="/published/ons">ONS mortality and life expectancy</Link>
          <Link to="/published/nhs-england">NHS England series</Link>
          <Link to="/published/nhs-digital">NHS Digital series</Link>
        </p>
      </section>

      <section className="published-section" aria-label="Dataset catalogue">
        <div className="published-section-head">
          <h2 className="label">Catalogue of every dataset</h2>
          <span className="fine">
            {formatCount(filtered.length)} of {formatCount(data.datasets.length)} datasets shown
          </span>
        </div>
        <p className="health-note">
          Every dataset in the manifest, with its rows, source, period and last fetch date. Use
          the source link to open the published file.
        </p>
        <div className="published-filters">
          <div className="health-control health-search">
            <label htmlFor="published-search">Search datasets</label>
            <input
              id="published-search"
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Name or area"
            />
          </div>
          <div className="health-control">
            <label htmlFor="published-source">Source</label>
            <select
              id="published-source"
              value={sourceFilter}
              onChange={(event) => setSourceFilter(event.target.value)}
            >
              <option value="all">All sources</option>
              {data.sources
                .filter((source) => source.status === 'ok')
                .map((source) => (
                  <option key={source.key} value={source.key}>
                    {source.label}
                  </option>
                ))}
            </select>
          </div>
        </div>
        <div
          className="table-wrap"
          tabIndex={0}
          role="region"
          aria-label="All published datasets"
        >
          <table className="results-table health-table published-table">
            <caption className="fine">
              One row per dataset in the manifest. Rows and period are published by the pipeline.
            </caption>
            <thead>
              <tr>
                <th scope="col">Dataset</th>
                <th scope="col">Source</th>
                <th scope="col">Period</th>
                <th scope="col" className="num">Rows</th>
                <th scope="col">Status</th>
                <th scope="col">Last fetch</th>
                <th scope="col">Source link</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((dataset, index) => (
                <tr key={`${dataset.source}-${dataset.area}-${dataset.dataset}-${index}`}>
                  <th scope="row" className="health-name">
                    {dataset.dataset ?? 'not held'}
                    <span className="subline mono">{dataset.area ?? 'not held'}</span>
                    {dataset.note && <span className="subline">{dataset.note}</span>}
                  </th>
                  <td>{dataset.source_label}</td>
                  <td className="health-date">{dataset.period ?? 'not held'}</td>
                  <td className="num">
                    {dataset.status === 'ok' ? formatCount(dataset.rows) : 'not held'}
                  </td>
                  <td>
                    <span
                      className={`health-status ${
                        dataset.status === 'ok' ? 'is-current' : 'is-not-held'
                      }`}
                    >
                      {STATUS_LABEL[dataset.status] ?? dataset.status}
                    </span>
                  </td>
                  <td className="health-date">{formatDate(dataset.last_fetch)}</td>
                  <td>
                    {dataset.source_urls.length > 0 ? (
                      dataset.source_urls.map((url, linkIndex) => (
                        <span className="subline" key={url}>
                          {linkIndex > 0 ? ' · ' : ''}
                          <a href={url} target="_blank" rel="noreferrer" title={url}>
                            Source {linkIndex + 1} ↗
                          </a>
                        </span>
                      ))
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

      <section className="published-section" aria-label="About the manifest">
        <div className="published-section-head">
          <h2 className="label">About this run</h2>
        </div>
        <p className="health-note">
          Pipeline run <b>{manifest.name}</b> version {manifest.version}, licence {manifest.license}.
          The tidy layer has {formatCount(manifest.rows)} rows in{' '}
          {formatCount(manifest.dataset_file_count)} Parquet files. The manifest checksum is{' '}
          <span className="mono">{manifest.dataset_sha256.slice(0, 16)}…</span>. The last run
          finished {formatDate(manifest.run_date)}. The loader checks this checksum before it uses
          any file.
        </p>
        <p className="published-links">
          <a href={manifest.repo_url} target="_blank" rel="noreferrer">
            nhs-public-data repository
          </a>
          <a href={manifest.manifest_url} target="_blank" rel="noreferrer">
            Manifest JSON
          </a>
          {manifest.report_url && (
            <a href={manifest.report_url} target="_blank" rel="noreferrer">
              Pipeline report JSON
            </a>
          )}
          <Link to="/statistics">NHS England statistics ingest</Link>
          <Link to="/gaps">Data-gap register</Link>
          <Link to="/freshness">Dataset freshness</Link>
        </p>
      </section>
    </div>
  );
}

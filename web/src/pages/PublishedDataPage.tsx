import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  fetchNhsPublicOverview,
  fetchNhsPublicProvider,
  fetchNhsPublicTable,
} from '../api/client';
import { FreshnessStrip, formatCount, formatDate } from '../components/PublishedFreshness';
import './health-pages.css';
import './PublishedPages.css';

const STATUS_LABEL: Record<string, string> = {
  ok: 'Held',
  failed: 'Failed to parse',
  empty: 'No numeric values',
  skipped_oversize: 'Over 50 MB guard',
};

const PAGE_SIZE = 50;
const SERIES_LIMIT = 60;
const GAP_LIMIT = 12;

export function PublishedDataPage() {
  const { data, isPending, isError } = useQuery({
    queryKey: ['nhs-public-overview'],
    queryFn: fetchNhsPublicOverview,
    staleTime: Infinity,
  });
  const [sourceFilter, setSourceFilter] = useState('all');
  const [classificationFilter, setClassificationFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [showAllGaps, setShowAllGaps] = useState(false);

  const [trustCode, setTrustCode] = useState('');
  const [tableKey, setTableKey] = useState('');
  const [metricId, setMetricId] = useState('');

  const providerQuery = useQuery({
    queryKey: ['nhs-public-provider', trustCode],
    queryFn: () => fetchNhsPublicProvider(trustCode),
    enabled: Boolean(trustCode),
    staleTime: Infinity,
  });
  const tableQuery = useQuery({
    queryKey: ['nhs-public-table', tableKey],
    queryFn: () => fetchNhsPublicTable(tableKey),
    enabled: Boolean(tableKey),
    staleTime: Infinity,
  });

  useEffect(() => {
    setPage(0);
  }, [sourceFilter, classificationFilter, search]);

  const filtered = useMemo(() => {
    if (!data) return [];
    const term = search.trim().toLowerCase();
    return data.datasets.filter((dataset) => {
      if (sourceFilter !== 'all' && dataset.source !== sourceFilter) return false;
      if (
        classificationFilter !== 'all' &&
        dataset.classification !== classificationFilter
      ) {
        return false;
      }
      if (!term) return true;
      return `${dataset.dataset ?? ''} ${dataset.area ?? ''} ${dataset.source_label} ${
        dataset.classification_label ?? ''
      } ${dataset.parsing_rule ?? ''} ${dataset.reason_not_trust_metric ?? ''}`
        .toLowerCase()
        .includes(term);
    });
  }, [data, sourceFilter, classificationFilter, search]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const pageRows = filtered.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);

  const providerExtract = providerQuery.data;
  const tableDetail = tableQuery.data;
  const tableValues =
    providerExtract && tableKey ? providerExtract.tables[tableKey] ?? {} : {};
  const availableMetricIds = useMemo(() => {
    if (!tableDetail) return [];
    return Object.keys(tableDetail.metrics)
      .filter((id) => Boolean(tableValues[id]?.length))
      .sort((a, b) =>
        tableDetail.metrics[a].label.localeCompare(tableDetail.metrics[b].label),
      );
  }, [tableDetail, tableValues]);
  const selectedMetricId = availableMetricIds.includes(metricId)
    ? metricId
    : availableMetricIds[0] ?? '';
  const selectedSeries = selectedMetricId ? tableValues[selectedMetricId] ?? [] : [];
  const selectedMeta =
    tableDetail && selectedMetricId ? tableDetail.metrics[selectedMetricId] : null;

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
  const release = data.release;
  const providerTables = data.provider_tables ?? [];
  const providerCodes = data.provider_index?.provider_codes ?? [];
  const gaps = data.gaps;
  const visibleGaps = showAllGaps ? gaps : gaps.slice(0, GAP_LIMIT);
  const classificationCounts = data.catalogue_index?.classification_counts ?? {};
  const classificationOptions = Object.keys(classificationCounts).filter(
    (key) => classificationCounts[key] > 0,
  );

  return (
    <div className="container page health-page published-page">
      <header className="page-head">
        <p className="eyebrow">Published data · full monthly release</p>
        <h1 className="display">What the separate pipeline publishes</h1>
        <p className="lede health-intro">
          A separate repository, <span className="mono">nhs-public-data</span>, publishes the whole
          monthly release. This page now loads the pinned{' '}
          <b>{release?.pinned.release ?? 'month-2026-12'}</b> release directly: every dataset is
          catalogued with its rows, period, source link, parsing rule and reason where it cannot be
          a trust metric. Per-trust extracts are loaded one trust at a time, so the browser never
          downloads the full release.
        </p>
      </header>

      <FreshnessStrip />

      {release && (
        <section className="published-section" aria-label="Full release and what the browser loads">
          <div className="published-section-head">
            <h2 className="label">Full release loaded</h2>
            <span className="fine">Pinned and verified</span>
          </div>
          <div className="published-grid">
            <div className="published-card">
              <b>{formatCount(release.verified.total_tidy_rows)}</b>
              <span>Rows verified in full</span>
              <small>
                {formatCount(release.manifest.datasets as number)} datasets ·{' '}
                {formatCount(release.verified.total_tidy_files)} Parquet files · snapshot{' '}
                {formatCount(release.verified.snapshot_tidy.rows)} rows + bigfiles{' '}
                {formatCount(release.verified.bigfiles_tidy.rows)} rows.
              </small>
            </div>
            <div className="published-card">
              <b>{release.verified.bigfiles_archives} / 21</b>
              <span>Bigfile tidy archives checked</span>
              <small>
                Every archive SHA-256 verified against the pinned monthly index;{' '}
                {release.verified.bigfiles_all_sha256_ok ? 'all checksums match' : 'checksum check incomplete'}.
              </small>
            </div>
            <div className="published-card">
              <b>{formatCount(data.provider_index?.points ?? 0)}</b>
              <span>Provider extract points</span>
              <small>
                {providerTables.length} provider tables · {formatCount(data.provider_index?.providers ?? 0)}{' '}
                trust extracts loaded one trust at a time.
              </small>
            </div>
            <div className="published-card">
              <b>Not downloaded</b>
              <span>Full release stays on the build side</span>
              <small>{release.browser_policy.note}</small>
            </div>
          </div>
          <p className="health-note">
            <b>What is full:</b> {release.browser_policy.what_store_holds}{' '}
            <b>What this browser loads:</b> {release.browser_policy.what_browser_loads}
          </p>
          <p className="health-note">
            Pinned to <span className="mono">{release.pinned.release}</span> at commit{' '}
            <span className="mono">{release.pinned.commit}</span>, manifest run{' '}
            {formatDate(release.pinned.manifest_run_date)}. Manifest SHA-256{' '}
            <span className="mono">{release.pinned.manifest_sha256.slice(0, 16)}…</span>; monthly
            index SHA-256{' '}
            <span className="mono">{release.pinned.monthly_index_sha256.slice(0, 16)}…</span>.{' '}
            <a href={release.pinned.release_url} target="_blank" rel="noreferrer">
              Release assets ↗
            </a>{' '}
            ·{' '}
            <a href={release.pinned.monthly_index_url} target="_blank" rel="noreferrer">
              monthly_index.json ↗
            </a>
          </p>
        </section>
      )}

      <section className="published-section" aria-label="Rows by source">
        <div className="published-section-head">
          <h2 className="label">Rows by source</h2>
          <span className="fine">From the pinned release manifest</span>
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
              <b>{formatCount(summary.files_failed)}</b>
              <span>Failed files</span>
              <small>Files the pipeline could not parse in the final run.</small>
            </div>
            <div className="published-card">
              <b>{formatCount(summary.files_skipped_no_period)}</b>
              <span>Files with no published period</span>
              <small>Skipped, not given a guessed date.</small>
            </div>
          </div>
          <p className="health-note">
            The report also records {formatCount(summary.files_empty)} NHS Digital files with no
            numeric values. They are genuinely empty at source, not fetch failures. No file reached
            a row cap: the report records {formatCount(summary.files_capped)} capped files and{' '}
            {formatCount(summary.sources_capped)} capped sources.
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

      {providerTables.length > 0 && (
        <section className="published-section" aria-label="Provider extracts">
          <div className="published-section-head">
            <h2 className="label">Provider extracts (loaded one trust at a time)</h2>
            <span className="fine">
              {providerTables.length} tables · {formatCount(data.provider_index?.points ?? 0)} points
            </span>
          </div>
          <p className="health-note">
            These tables are built from all rows in the pinned release that match an atlas trust
            code (202 trusts). The browser loads only the selected trust extract and the selected
            table's metric labels. Rules and source footnotes are shown for every table. Where a
            table has no published measure column, it is not here: it is in the catalogue below with
            its reason.
          </p>
          <div className="published-filters">
            <div className="health-control">
              <label htmlFor="published-trust">Trust (ODS code)</label>
              <select
                id="published-trust"
                value={trustCode}
                onChange={(event) => {
                  setTrustCode(event.target.value);
                  setMetricId('');
                }}
              >
                <option value="">Choose a trust</option>
                {providerCodes.map((code) => (
                  <option key={code} value={code}>
                    {code}
                  </option>
                ))}
              </select>
            </div>
            <div className="health-control">
              <label htmlFor="published-table">Provider table</label>
              <select
                id="published-table"
                value={tableKey}
                onChange={(event) => {
                  setTableKey(event.target.value);
                  setMetricId('');
                }}
              >
                <option value="">Choose a table</option>
                {providerTables.map((table) => (
                  <option key={table.key} value={table.key}>
                    {table.title}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {trustCode && providerQuery.isPending && (
            <p className="health-note">Loading the {trustCode} extract…</p>
          )}
          {providerQuery.isError && (
            <p className="health-note" role="status">
              The extract for {trustCode} could not be loaded.
            </p>
          )}
          {tableKey && tableQuery.isPending && (
            <p className="health-note">Loading the table rule and metric labels…</p>
          )}
          {tableDetail && (
            <div className="published-join">
              <b>{tableDetail.title}</b>
              <p>{tableDetail.extract}</p>
              <p>
                <b>Parsing rule:</b> {tableDetail.rule}
              </p>
              <p>
                <b>Source footnote:</b> {tableDetail.footnote}
              </p>
              {tableDetail.unit_note && <p className="fine">{tableDetail.unit_note}</p>}
            </div>
          )}
          {providerExtract && tableDetail && (
            <div className="published-provider">
              <p className="health-note">
                <b>{providerExtract.name}</b> ({providerExtract.code}) ·{' '}
                {Object.keys(tableValues).length} metrics with values · periods{' '}
                {tableDetail.period_first ?? 'not stated'} to {tableDetail.period_last ?? 'not stated'}.
              </p>
              {availableMetricIds.length === 0 ? (
                <p className="health-note">
                  This trust has no row for this table in the pinned release. That is shown as no
                  row, not as zero.
                </p>
              ) : (
                <>
                  <div className="health-control">
                    <label htmlFor="published-metric">Metric</label>
                    <select
                      id="published-metric"
                      value={selectedMetricId}
                      onChange={(event) => setMetricId(event.target.value)}
                    >
                      {availableMetricIds.map((id) => (
                        <option key={id} value={id}>
                          {tableDetail.metrics[id].label}
                        </option>
                      ))}
                    </select>
                  </div>
                  {selectedMeta && (
                    <p className="health-note">
                      Unit: <b>{selectedMeta.unit}</b>. Published metric label:{' '}
                      <span className="mono">{selectedMeta.label}</span>.{' '}
                      {selectedMeta.note ?? ''}
                    </p>
                  )}
                  {selectedSeries.length > 0 && (
                    <>
                      <p className="fine">
                        {selectedSeries.length > SERIES_LIMIT
                          ? `Showing the latest ${SERIES_LIMIT} of ${selectedSeries.length} published values. The full series is in the provider extract JSON.`
                          : `${selectedSeries.length} published values in this trust extract.`}{' '}
                        Values are shown as published; no totals or rates are recalculated.
                      </p>
                      <div
                        className="table-wrap"
                        tabIndex={0}
                        role="region"
                        aria-label="Provider metric values"
                      >
                        <table className="results-table health-table published-table">
                          <caption className="fine">
                            Published values for {providerExtract.code}: {selectedMeta?.label}
                          </caption>
                          <thead>
                            <tr>
                              <th scope="col">Period</th>
                              <th scope="col" className="num">Value</th>
                              <th scope="col">Unit</th>
                            </tr>
                          </thead>
                          <tbody>
                            {selectedSeries.slice(-SERIES_LIMIT).map(([period, value]) => (
                              <tr key={`${selectedMetricId}-${period}`}>
                                <td className="health-date">{period}</td>
                                <td className="num">{formatCount(value)}</td>
                                <td>{selectedMeta?.unit}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </>
                  )}
                </>
              )}
            </div>
          )}

          <details className="published-join">
            <summary>
              <b>All {providerTables.length} provider tables, parsing rules and source footnotes</b>
            </summary>
            <ul className="published-list">
              {providerTables.map((table) => (
                <li key={table.key}>
                  <b>{table.title}</b> · {table.source_label}{' '}
                  <span className="fine">
                    {formatCount(table.providers)} trusts · {formatCount(table.metrics)} metrics ·{' '}
                    {formatCount(table.points)} points · {table.period_first ?? 'not stated'} to{' '}
                    {table.period_last ?? 'not stated'}
                  </span>
                  <p>{table.rule}</p>
                  <p className="fine">{table.footnote}</p>
                </li>
              ))}
            </ul>
          </details>
        </section>
      )}

      <section className="published-section" aria-label="Gaps in the published data">
        <div className="published-section-head">
          <h2 className="label">What is still missing</h2>
          <span className="fine">{gaps.length} gaps in this run</span>
        </div>
        <p className="health-note">
          These entries are in the pipeline report but not in the tidy rows. The atlas keeps them
          as gaps and does not fill them with an estimate. Datasets with no rows are still in the
          catalogue with their status, note and source link.
        </p>
        <div className="published-gaps">
          {visibleGaps.map((gap) => (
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
        {gaps.length > GAP_LIMIT && (
          <p className="health-links">
            <button
              type="button"
              className="health-link-button"
              onClick={() => setShowAllGaps((value) => !value)}
            >
              {showAllGaps ? `Show first ${GAP_LIMIT} gaps` : `Show all ${gaps.length} gaps`}
            </button>
          </p>
        )}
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
          Every dataset in the pinned release, with its rows, period, source link, classification
          and last fetch date. Where the data is not provider-level, or the columns do not identify
          a trust measure, the row is labelled catalogue only with the reason. Use the source link
          to open the published file.
        </p>
        {Object.keys(classificationCounts).length > 0 && (
          <p className="health-note">
            <b>Classification counts:</b>{' '}
            {Object.entries(classificationCounts)
              .map(([key, count]) => `${key.replaceAll('_', ' ')} (${formatCount(count)})`)
              .join(' · ')}
          </p>
        )}
        <div className="published-filters">
          <div className="health-control health-search">
            <label htmlFor="published-search">Search datasets</label>
            <input
              id="published-search"
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Name, area, rule or reason"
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
          {classificationOptions.length > 0 && (
            <div className="health-control">
              <label htmlFor="published-classification">Classification</label>
              <select
                id="published-classification"
                value={classificationFilter}
                onChange={(event) => setClassificationFilter(event.target.value)}
              >
                <option value="all">All classifications</option>
                {classificationOptions.map((key) => (
                  <option key={key} value={key}>
                    {key.replaceAll('_', ' ')} ({formatCount(classificationCounts[key])})
                  </option>
                ))}
              </select>
            </div>
          )}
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
                <th scope="col">Classification</th>
                <th scope="col">Period</th>
                <th scope="col" className="num">Rows</th>
                <th scope="col">Status</th>
                <th scope="col">Last fetch</th>
                <th scope="col">Source link</th>
              </tr>
            </thead>
            <tbody>
              {pageRows.map((dataset, index) => (
                <tr key={`${dataset.source}-${dataset.area}-${dataset.dataset}-${safePage}-${index}`}>
                  <th scope="row" className="health-name">
                    {dataset.dataset ?? 'not held'}
                    <span className="subline mono">{dataset.area ?? 'not held'}</span>
                    {dataset.note && <span className="subline">{dataset.note}</span>}
                    {!dataset.can_be_trust_metric && dataset.reason_not_trust_metric && (
                      <span className="subline">{dataset.reason_not_trust_metric}</span>
                    )}
                    {dataset.can_be_trust_metric && dataset.parsing_rule && (
                      <span className="subline">Rule: {dataset.parsing_rule}</span>
                    )}
                  </th>
                  <td>{dataset.source_label}</td>
                  <td>
                    {dataset.classification_label ?? 'Catalogue only'}
                    {dataset.trust_table && (
                      <span className="subline mono">{dataset.trust_table}</span>
                    )}
                  </td>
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
        {filtered.length > PAGE_SIZE && (
          <div className="published-filters" aria-label="Catalogue pages">
            <button
              type="button"
              className="health-link-button"
              onClick={() => setPage((value) => Math.max(0, value - 1))}
              disabled={safePage === 0}
            >
              Previous page
            </button>
            <span className="fine">
              Page {safePage + 1} of {pageCount} · showing{' '}
              {formatCount(safePage * PAGE_SIZE + 1)}–{formatCount((safePage + 1) * PAGE_SIZE)} of{' '}
              {formatCount(filtered.length)}
            </span>
            <button
              type="button"
              className="health-link-button"
              onClick={() => setPage((value) => Math.min(pageCount - 1, value + 1))}
              disabled={safePage >= pageCount - 1}
            >
              Next page
            </button>
          </div>
        )}
      </section>

      <section className="published-section" aria-label="About the manifest">
        <div className="published-section-head">
          <h2 className="label">About this run</h2>
        </div>
        <p className="health-note">
          Pipeline run <b>{manifest.name}</b> version {manifest.version}, licence {manifest.license}.
          The tidy layer has {formatCount(manifest.rows)} rows in{' '}
          {formatCount(manifest.dataset_file_count)} Parquet files across{' '}
          {formatCount(data.datasets.length)} datasets. The manifest checksum is{' '}
          <span className="mono">{manifest.dataset_sha256.slice(0, 16)}…</span>. The last run
          finished {formatDate(manifest.run_date)}. The loader checks the pinned monthly index,
          manifest and archive checksums before it uses any file.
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

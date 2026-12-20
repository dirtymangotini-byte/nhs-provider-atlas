import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { fetchBulkSummary } from '../api/client';
import { formatCount, formatDate } from '../components/PublishedFreshness';
import { formatDoorDate } from '../lib/dataDoorV2';

function rangeLabel(first: string | null, last: string | null, count: number): string {
  if (!first && !last) return 'No period label';
  const base = first === last || !last ? first ?? last ?? 'Not held' : `${first} to ${last}`;
  return count > 1 ? `${base} (${formatCount(count)} period labels)` : base;
}

function sourceName(key: string): string {
  const names: Record<string, string> = {
    'nhs-england': 'NHS England',
    'nhs-oversight-framework': 'NHS Oversight Framework',
    nhsbsa: 'NHSBSA',
    'nof-inputs': 'NOF inputs',
    'ohid-fingertips': 'OHID Fingertips',
    'fad-bigfiles': 'Facts and Dimensions: bigfiles',
    'fad-england': 'Facts and Dimensions: England',
    'fad-open': 'Facts and Dimensions: open',
    'nhs-digital': 'NHS Digital',
  };
  return names[key] ?? key;
}

export function DataBulkPage() {
  const { data, isPending, isError } = useQuery({
    queryKey: ['bulk-summary'],
    queryFn: fetchBulkSummary,
    staleTime: Infinity,
    retry: false,
  });

  if (isPending) {
    return (
      <div className="data-page">
        <header className="data-hero">
          <p className="data-eyebrow">Data door · Bulk data</p>
          <h1>New bulk data from nhs-public-data.</h1>
        </header>
        <p className="data-status">Loading the bulk data summary…</p>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="data-page">
        <header className="data-hero">
          <p className="data-eyebrow">Data door · Bulk data</p>
          <h1>New bulk data from nhs-public-data.</h1>
        </header>
        <p className="data-warning" role="status">
          The bulk data summary is not available in this build. The Data door metrics and the
          existing published pages still load.
        </p>
        <p className="data-note">
          <Link to="/data">← Back to the Data door</Link>
        </p>
      </div>
    );
  }

  const { snapshot, new_vs_previous, brought_in_total, extract_policy, themes, brought_in, left_out } = data;
  const fad = data.fad_coverage;

  return (
    <div className="data-page bulk-page">
      <header className="data-hero">
        <p className="data-eyebrow">Data door · Bulk data</p>
        <h1>New bulk data from nhs-public-data.</h1>
        <p className="data-lede">
          The companion nhs-public-data snapshot run on {formatDate(snapshot.run_date)} holds{' '}
          {formatCount(snapshot.rows)} rows in {formatCount(snapshot.datasets)} datasets across{' '}
          {snapshot.sources} sources. This page summarises what is new against the last atlas load,
          what has been brought into the Data door, and what is summarised only or left out.
        </p>
      </header>

      <section className="data-summary" aria-label="Bulk snapshot totals">
        <div className="data-summary-card">
          <b>{formatCount(snapshot.rows)}</b>
          <span>Rows in the snapshot</span>
          <small>
            {formatCount(snapshot.datasets)} datasets · {formatCount(snapshot.parquet_files)} Parquet
            files · {snapshot.sources} sources · run {formatDate(snapshot.run_date)}
          </small>
        </div>
        <div className="data-summary-card">
          <b>{formatCount(new_vs_previous.new_datasets)}</b>
          <span>New datasets vs last load</span>
          <small>
            {formatCount(new_vs_previous.new_rows)} new rows · previous load held{' '}
            {formatCount(data.previous_snapshot.datasets)} datasets and{' '}
            {formatCount(data.previous_snapshot.rows)} rows
          </small>
        </div>
        <div className="data-summary-card">
          <b>{formatCount(brought_in_total.metrics)}</b>
          <span>New metrics brought in</span>
          <small>
            {formatCount(brought_in_total.points)} provider values · {brought_in_total.series_groups}{' '}
            full-extract series · {formatCount(brought_in_total.providers)} atlas trusts
          </small>
        </div>
      </section>

      <section className="data-callout bulk-policy" aria-labelledby="bulk-policy-title">
        <h2 id="bulk-policy-title">What is a full extract and what is summarised?</h2>
        <div className="bulk-policy-grid">
          <div>
            <p className="bulk-policy-tag">
              <span className="data-chip is-held">Full extract</span>
            </p>
            <p>{extract_policy.full_extract}</p>
          </div>
          <div>
            <p className="bulk-policy-tag">
              <span className="data-chip">Summarised only</span>
            </p>
            <p>{extract_policy.summarised}</p>
          </div>
          <div>
            <p className="bulk-policy-tag">
              <span className="data-chip is-gap">Not computed</span>
            </p>
            <p>{extract_policy.not_computed}</p>
          </div>
        </div>
        <p className="data-note">
          {extract_policy.what_ships} {extract_policy.unclear_definitions}
        </p>
      </section>

      <section className="data-section" aria-labelledby="bulk-brought-title">
        <div className="data-section-head">
          <h2 id="bulk-brought-title">Brought into the Data door</h2>
          <p className="data-note">
            Each series below is a full extract of the named published table or sheet, filtered to
            atlas trusts. Published values are kept as published; the atlas does not add sample
            rows, rounded values, England totals or new thresholds. Every metric also appears in
            Find my provider, Compare and One metric across every provider.
          </p>
        </div>
        <div className="bulk-card-list">
          {brought_in.map((group) => (
            <article className="bulk-card" key={group.key}>
              <div className="bulk-card-head">
                <h3>{group.title}</h3>
                <span className="data-chip is-held">{group.extract}</span>
              </div>
              <p className="data-note">{group.selection}</p>
              <dl className="bulk-facts">
                <div>
                  <dt>Providers</dt>
                  <dd>{formatCount(group.providers)} atlas trusts</dd>
                </div>
                <div>
                  <dt>Published rows kept</dt>
                  <dd>{formatCount(group.rows_kept)} values</dd>
                </div>
                <div>
                  <dt>Metrics</dt>
                  <dd>{formatCount(group.metrics)}</dd>
                </div>
                <div>
                  <dt>Period coverage</dt>
                  <dd>{group.period_range}</dd>
                </div>
                <div>
                  <dt>Source and date</dt>
                  <dd>
                    {group.source_url ? (
                      <a href={group.source_url} target="_blank" rel="noreferrer">
                        {sourceName(group.source)} <span aria-hidden="true">↗</span>
                      </a>
                    ) : (
                      sourceName(group.source)
                    )}
                    <span className="subline">fetched {formatDoorDate(group.fetched_at)}</span>
                  </dd>
                </div>
                <div>
                  <dt>Source table rows</dt>
                  <dd>
                    {formatCount(group.dataset_rows)} rows read · {formatCount(group.selected_rows)}{' '}
                    selected before trust matching
                  </dd>
                </div>
              </dl>
              <p className="bulk-links">
                <Link to={`/data/metric?metric=${encodeURIComponent(group.metric_ids[0] ?? '')}`}>
                  Open a metric across providers
                </Link>{' '}
                ·{' '}
                <Link to={`/insights/bulk?metric=${encodeURIComponent(group.metric_ids[0] ?? '')}`}>
                  See time series, comparisons and flows
                </Link>
              </p>
            </article>
          ))}
        </div>
      </section>

      <section className="data-section" aria-labelledby="bulk-themes-title">
        <div className="data-section-head">
          <h2 id="bulk-themes-title">New data by theme</h2>
          <p className="data-note">
            {formatCount(new_vs_previous.new_datasets)} datasets and{' '}
            {formatCount(new_vs_previous.new_rows)} rows are new compared with the previous snapshot
            the atlas loaded. Theme grouping uses keywords in source and area names for discovery;
            it is not an official classification, and period labels mix months, quarters and years
            as published.
          </p>
        </div>
        <div
          className="data-table-wrap"
          tabIndex={0}
          role="region"
          aria-label="New bulk data by theme"
        >
          <table className="data-table">
            <caption className="data-caption">
              New datasets and rows by theme, with period label coverage and whether the theme has
              provider metrics in the atlas Data door.
            </caption>
            <thead>
              <tr>
                <th scope="col">Theme</th>
                <th scope="col" className="num">
                  New datasets
                </th>
                <th scope="col" className="num">
                  New rows
                </th>
                <th scope="col">Period labels</th>
                <th scope="col">In the Data door</th>
              </tr>
            </thead>
            <tbody>
              {themes.map((theme) => (
                <tr key={theme.key}>
                  <th scope="row">{theme.key}</th>
                  <td className="num">{formatCount(theme.datasets)}</td>
                  <td className="num">{formatCount(theme.rows)}</td>
                  <td>{rangeLabel(theme.period_first, theme.period_last, theme.period_count)}</td>
                  <td>
                    {theme.brought_in ? (
                      <span className="data-chip is-held">
                        {theme.brought_in_metrics} full-extract metrics
                      </span>
                    ) : (
                      <span className="data-chip">Summarised only</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="data-section" aria-labelledby="bulk-left-title">
        <div className="data-section-head">
          <h2 id="bulk-left-title">Summarised only or left out</h2>
          <p className="data-note">
            No raw bulk rows are shipped to the browser. These groups stay in the theme counts above
            only; where a metric definition is unclear or could not be matched cleanly, the atlas
            says so and does not give it a metric label.
          </p>
        </div>
        <div
          className="data-table-wrap"
          tabIndex={0}
          role="region"
          aria-label="Bulk data summarised only or left out"
        >
          <table className="data-table">
            <caption className="data-caption">
              Groups of the newer snapshot that are summarised only or left out, with the reason
              stated plainly.
            </caption>
            <thead>
              <tr>
                <th scope="col">Group</th>
                <th scope="col">Disposition</th>
                <th scope="col" className="num">
                  Datasets
                </th>
                <th scope="col" className="num">
                  Rows
                </th>
                <th scope="col">Reason</th>
              </tr>
            </thead>
            <tbody>
              {left_out.map((item) => (
                <tr key={item.key}>
                  <th scope="row">
                    {item.title}
                    <span className="subline">{sourceName(item.source)}</span>
                  </th>
                  <td>
                    <span className={`data-chip ${item.disposition === 'Left out' ? 'is-gap' : ''}`}>
                      {item.disposition}
                    </span>
                  </td>
                  <td className="num">
                    {item.datasets ? formatCount(item.datasets) : 'Not listed separately'}
                  </td>
                  <td className="num">
                    {item.rows ? formatCount(item.rows) : 'Not listed separately'}
                  </td>
                  <td>{item.reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <details className="data-panel bulk-details">
        <summary>Largest new areas by row count</summary>
        <p className="data-note">
          The top {data.top_new_areas.length} source areas in the new dataset set by rows. This makes
          the {formatCount(new_vs_previous.new_rows)} new rows concrete; it is not a metric list.
        </p>
        <div
          className="data-table-wrap"
          tabIndex={0}
          role="region"
          aria-label="Largest new bulk source areas"
        >
          <table className="data-table">
            <caption className="data-caption">
              Largest new source areas by rows, with period labels and whether the area is brought
              into the Data door.
            </caption>
            <thead>
              <tr>
                <th scope="col">Source and area</th>
                <th scope="col">Theme</th>
                <th scope="col" className="num">
                  Datasets
                </th>
                <th scope="col" className="num">
                  Rows
                </th>
                <th scope="col">Period labels</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {data.top_new_areas.map((area) => (
                <tr key={`${area.source}:${area.area}`}>
                  <th scope="row">
                    {area.area}
                    <span className="subline">{area.source_label}</span>
                  </th>
                  <td>{area.theme}</td>
                  <td className="num">{formatCount(area.datasets)}</td>
                  <td className="num">{formatCount(area.rows)}</td>
                  <td>{rangeLabel(area.period_first, area.period_last, area.period_count)}</td>
                  <td>
                    <span className={`data-chip ${area.brought_in ? 'is-held' : ''}`}>
                      {area.brought_in ? 'Brought in' : 'Summarised only'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>

      <section className="data-callout" aria-label="Facts and Dimensions coverage">
        <h2>Facts and Dimensions coverage and gaps</h2>
        <p>
          The companion repo&apos;s Facts and Dimensions catalogue has{' '}
          {formatCount(fad.catalogue_entries)} entries. Of these,{' '}
          {formatCount(fad.covered_entries)} are covered and {formatCount(fad.no_data_found)} have
          no data found; {formatCount(fad.cannot_collect)} cannot be collected (for example
          discontinued series or definitions with no England data). The companion report also
          counts {formatCount(fad.gap_cells)} cells that could not be sourced. Those cells are not
          shown as zero in the atlas.
        </p>
        <p className="data-note">{fad.note}</p>
      </section>

      <section className="data-callout" aria-label="Bulk snapshot source">
        <h2>Where this snapshot comes from</h2>
        <p>
          Source: nhs-public-data, release {snapshot.release}, commit{' '}
          <span className="mono">{snapshot.commit.slice(0, 12)}</span>, manifest run{' '}
          {formatDate(snapshot.run_date)}. The atlas pins the snapshot used for these numbers.
        </p>
        <p className="data-note">
          <a href={snapshot.repo_url} target="_blank" rel="noreferrer">
            Companion repository <span aria-hidden="true">↗</span>
          </a>{' '}
          ·{' '}
          <a href={snapshot.release_url} target="_blank" rel="noreferrer">
            month-2026-12 release <span aria-hidden="true">↗</span>
          </a>{' '}
          · <Link to="/insights/bulk">Open in the Insights door</Link> ·{' '}
          <Link to="/data/sources">Sources page</Link> · <Link to="/data">Back to the Data door</Link>
        </p>
      </section>
    </div>
  );
}

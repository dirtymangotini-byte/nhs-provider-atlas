import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { fetchNhsPublicOverview } from '../api/client';
import { formatCount, formatDate } from '../components/PublishedFreshness';

const SOURCE_PAGES: Record<string, string> = {
  'nhs-england': '/published/nhs-england',
  nhsbsa: '/published/nhsbsa',
  ons: '/published/ons',
  ukhsa: '/published/ukhsa',
  'ohid-fingertips': '/published/fingertips',
  'nhs-digital': '/published/nhs-digital',
};

export function DataSourcesPage() {
  const { data, isPending, isError } = useQuery({
    queryKey: ['nhs-public-overview'],
    queryFn: fetchNhsPublicOverview,
    staleTime: Infinity,
  });

  if (isPending) {
    return (
      <div className="data-page">
        <header className="data-hero">
          <p className="data-eyebrow">Data door · Sources</p>
          <h1>Sources and dataset counts.</h1>
        </header>
        <p className="data-status">Loading the published sources…</p>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="data-page">
        <header className="data-hero">
          <p className="data-eyebrow">Data door · Sources</p>
          <h1>Sources and dataset counts.</h1>
        </header>
        <p className="data-status" role="status">
          The published source list is not available in this build.
        </p>
        <p className="data-note">
          The pipeline notes are in the <Link to="/docs">docs</Link>, or open the{' '}
          <Link to="/published">full published data page</Link>.
        </p>
      </div>
    );
  }

  const summary = data.report_summary;
  const datasetTotal = data.totals?.datasets ?? summary?.datasets_total ?? data.datasets.length;
  const datasetsOk = data.totals?.datasets_ok ?? summary?.datasets_ok;

  return (
    <div className="data-page">
      <header className="data-hero">
        <p className="data-eyebrow">Data door · Sources</p>
        <h1>Sources and dataset counts.</h1>
        <p className="data-lede">
          The published sources and dataset counts from the full pinned month-2026-12
          nhs-public-data release. These are the same source totals shown on the published data
          page; the full dataset catalogue, parsing rules and per-trust extracts are on{' '}
          <Link to="/published">#/published</Link>. Every dataset in the release is counted here,
          including data that is not provider-level; the{' '}
          <Link to="/data/bulk">bulk data page</Link> keeps the earlier curated bulk summary.
        </p>
      </header>

      <section className="data-summary" aria-label="Pipeline totals">
        <div className="data-summary-card">
          <b>{data.sources.length}</b>
          <span>Published sources</span>
          <small>From the nhs-public-data manifest of the last run</small>
        </div>
        <div className="data-summary-card">
          <b>{formatCount(datasetTotal)}</b>
          <span>Datasets in the manifest</span>
          <small>
            {formatCount(datasetsOk)} held
            {summary ? ` · ${formatCount(summary.datasets_not_ok)} not held` : ''}
            {summary ? ` · ${formatCount(summary.files_total)} source files` : ''}
          </small>
        </div>
        <div className="data-summary-card">
          <b>{formatCount(data.manifest.rows)}</b>
          <span>Rows in the tidy layer</span>
          <small>
            {formatCount(data.manifest.dataset_file_count)} Parquet files · run{' '}
            {formatDate(data.manifest.run_date)}
          </small>
        </div>
      </section>

      <section className="data-section" aria-labelledby="source-list-title">
        <div className="data-section-head">
          <h2 id="source-list-title">Published sources</h2>
          <p className="data-note">
            One row per source in the manifest. A source that cannot be read is shown as not held,
            not as zero.
          </p>
        </div>
        <div
          className="data-table-wrap"
          tabIndex={0}
          role="region"
          aria-label="Published sources and dataset counts"
        >
          <table className="data-table">
            <caption className="data-caption">
              Source counts from the last nhs-public-data run (pinned month-2026-12 full
              release), with the latest period in the manifest and the last fetch date. All
              datasets are counted; non-provider data is labelled in the catalogue, not hidden.
            </caption>
            <thead>
              <tr>
                <th scope="col">Source</th>
                <th scope="col" className="num">
                  Rows
                </th>
                <th scope="col" className="num">
                  Datasets
                </th>
                <th scope="col">Latest period</th>
                <th scope="col">Status</th>
                <th scope="col">Last fetch</th>
              </tr>
            </thead>
            <tbody>
              {data.sources.map((source) => {
                const page = SOURCE_PAGES[source.key];
                const held = source.status === 'ok';
                return (
                  <tr key={source.key}>
                    <th scope="row">
                      {page ? <Link to={page}>{source.label}</Link> : source.label}
                      <span className="subline">{source.long_name}</span>
                      {source.error && <span className="subline">{source.error}</span>}
                    </th>
                    <td className="num">{held ? formatCount(source.rows) : 'Not held'}</td>
                    <td className="num">{held ? formatCount(source.datasets) : 'Not held'}</td>
                    <td>{held ? source.latest_period ?? 'Not held' : 'Not held'}</td>
                    <td>
                      <span className={`data-chip ${held ? 'is-held' : 'is-gap'}`}>
                        {held ? 'Held' : 'Not held'}
                      </span>
                      {source.notes.map((note) => (
                        <span className="subline" key={note}>
                          {note}
                        </span>
                      ))}
                    </td>
                    <td>{formatDate(source.last_fetch)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {summary && (
        <section className="data-callout" aria-label="Limits of the published counts">
          <h2>Limits of these counts</h2>
          <p>
            The last run records {formatCount(summary.datasets_total)} datasets, of which{' '}
            {formatCount(summary.datasets_ok)} are held and {formatCount(summary.datasets_not_ok)}{' '}
            are not held. It left out {formatCount(summary.gaps_total)} cells because a cell was
            blank, held a marker, or was not a number. Those cells are not shown as zero or
            invented.
          </p>
          <p className="data-note">
            {formatDate(data.manifest.run_date)} run · manifest checksum{' '}
            <span className="mono">{data.manifest.dataset_sha256.slice(0, 16)}…</span> ·{' '}
            <a href={data.manifest.manifest_url} target="_blank" rel="noreferrer">
              Manifest JSON ↗
            </a>{' '}
            · <Link to="/published">Full catalogue and gaps</Link>
          </p>
        </section>
      )}

      <p className="data-note">
        <Link to="/data">← Back to the Data door</Link>
      </p>
    </div>
  );
}

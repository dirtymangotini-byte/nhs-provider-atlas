import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { fetchNhsPublicNhsEngland, fetchNhsPublicOverview } from '../api/client';
import {
  FreshnessStrip,
  formatCount,
  formatDate,
  formatDateTime,
} from '../components/PublishedFreshness';
import './health-pages.css';
import './PublishedPages.css';

export function PublishedNhsEnglandPage() {
  const { data, isPending, isError } = useQuery({
    queryKey: ['nhs-public-nhs-england'],
    queryFn: fetchNhsPublicNhsEngland,
    staleTime: Infinity,
  });
  const overview = useQuery({
    queryKey: ['nhs-public-overview'],
    queryFn: fetchNhsPublicOverview,
    staleTime: Infinity,
  }).data;

  if (isPending) {
    return (
      <div className="container page published-page">
        <p className="eyebrow">Published data · NHS England</p>
        <p className="lede">Loading the NHS England areas from the pipeline…</p>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="container page published-page">
        <p className="eyebrow">Published data · NHS England</p>
        <h1 className="display">The NHS England data file is not available.</h1>
        <p className="lede">
          Check the <Link to="/published">published data catalogue</Link>.
        </p>
      </div>
    );
  }

  const nhsEnglandGaps =
    overview?.gaps.filter((gap) => gap.source === 'nhs-england') ?? [];

  return (
    <div className="container page health-page published-page">
      <header className="page-head">
        <p className="eyebrow">Published data · NHS England series</p>
        <h1 className="display">NHS England rows in the separate pipeline</h1>
        <p className="lede health-intro">
          The separate <span className="mono">nhs-public-data</span> pipeline also collects NHS
          England statistics. This page lists what that pipeline holds, with the rows, source
          link and fetch date. The existing atlas pages keep their own figures and meanings, and
          nothing on them has been reworded.
        </p>
      </header>

      <FreshnessStrip />

      <section className="published-section" aria-label="NHS England totals">
        <div className="published-section-head">
          <h2 className="label">What Part 1 holds for NHS England</h2>
          <span className="fine">
            Last pipeline run {formatDateTime(overview?.manifest.run_date ?? data.manifest_run_date)}
          </span>
        </div>
        <div className="published-grid">
          <div className="published-card">
            <b>{formatCount(data.source.rows)}</b>
            <span>Rows</span>
            <small>In the tidy Parquet layer</small>
          </div>
          <div className="published-card">
            <b>{formatCount(data.source.datasets)}</b>
            <span>Datasets</span>
            <small>Listed in the manifest</small>
          </div>
          <div className="published-card">
            <b>{formatCount(data.source.files)}</b>
            <span>Parquet files</span>
            <small>All checksum-checked by the loader</small>
          </div>
          <div className="published-card">
            <b>{formatCount(data.areas.length)}</b>
            <span>Work areas</span>
            <small>Including failed and empty files</small>
          </div>
        </div>
        <p className="health-note">{data.note}</p>
        <p className="health-links">
          <Link to="/published">All published data</Link>
          <Link to="/statistics">NHS England monthly ingest</Link>
          <Link to="/at-a-glance">NHS at a glance</Link>
          <Link to="/freshness">Dataset freshness</Link>
          <Link to="/trusts">Trusts</Link>
        </p>
      </section>

      <section className="published-section" aria-label="NHS England work areas">
        <div className="published-section-head">
          <h2 className="label">Work areas from the tidy layer</h2>
          <span className="fine">One row per area. Rows are published row counts.</span>
        </div>
        <div
          className="table-wrap"
          tabIndex={0}
          role="region"
          aria-label="NHS England work areas"
        >
          <table className="results-table health-table published-table">
            <caption className="fine">
              NHS England areas held by the pipeline, largest first. Source link opens the first
              published file for that area. Existing atlas charts are not changed by this table.
            </caption>
            <thead>
              <tr>
                <th scope="col">Area</th>
                <th scope="col" className="num">Rows</th>
                <th scope="col" className="num">Files</th>
                <th scope="col" className="num">Datasets</th>
                <th scope="col">Last fetch</th>
                <th scope="col">Source</th>
              </tr>
            </thead>
            <tbody>
              {data.areas.map((area) => (
                <tr key={area.area}>
                  <th scope="row" className="health-name">
                    {area.area}
                  </th>
                  <td className="num">{formatCount(area.rows)}</td>
                  <td className="num">{formatCount(area.files)}</td>
                  <td className="num">{formatCount(area.datasets)}</td>
                  <td className="health-date">{formatDate(area.last_fetch)}</td>
                  <td>
                    {area.source_url ? (
                      <a href={area.source_url} target="_blank" rel="noreferrer" title={area.source_url}>
                        Source file ↗
                      </a>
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

      <section className="published-section" aria-label="NHS England gaps">
        <div className="published-section-head">
          <h2 className="label">NHS England gaps in this run</h2>
          <span className="fine">
            {formatCount(data.failed.length + nhsEnglandGaps.length)} items reported
          </span>
        </div>
        {data.failed.map((item) => (
          <div className="published-gap" key={`${item.area}-${item.dataset}`}>
            <b>Workbook failed to parse · {item.area ?? 'unknown area'}</b>
            <p>{item.dataset ?? 'unspecified file'} · {item.period ?? 'not held'}</p>
            <p className="fine">{item.error || 'No error text was published.'}</p>
            {item.url && (
              <p className="fine">
                <a href={item.url} target="_blank" rel="noreferrer">
                  Source file
                </a>
              </p>
            )}
          </div>
        ))}
        {nhsEnglandGaps
          .filter((gap) => gap.kind !== 'failed')
          .map((gap) => (
            <div className="published-gap" key={`${gap.kind}-${gap.area}-${gap.dataset}`}>
              <b>{gap.title} · {gap.area ?? 'NHS England'}</b>
              <p>{gap.note || 'No note was published.'}</p>
            </div>
          ))}
        {data.failed.length === 0 && nhsEnglandGaps.length === 0 && (
          <p className="health-note">No NHS England gap is listed in this run.</p>
        )}
        <p className="health-note">
          These rows are missing. The atlas does not fill them and does not change the existing
          NHS England findings to cover them.
        </p>
      </section>
    </div>
  );
}

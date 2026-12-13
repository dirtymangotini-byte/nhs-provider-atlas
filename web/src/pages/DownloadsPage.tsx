import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { fetchDirectoryIndex, fetchSiteIndex, publicDataUrl } from '../api/client';
import type { DatasetMeta } from '../api/types';
import { formatNumber } from '../lib/format';
import './DownloadsPage.css';

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/** "2026-11" becomes "November 2026". */
export function periodLabel(period: string): string {
  const [year, month] = period.split('-');
  const name = MONTHS[Number(month) - 1];
  return name ? `${name} ${year}` : period;
}

export function periodRange(first: string, last: string): string {
  if (!first || !last) return '—';
  return `${periodLabel(first)} to ${periodLabel(last)}`;
}

const STATIC_FILES: { path: string; label: string; note: string }[] = [
  { path: 'data/index.json', label: 'Site index', note: 'Trust list, measure definitions, standards and dataset notes.' },
  { path: 'data/trusts/RCF.json', label: 'One trust', note: 'Every figure the site holds for that trust, by month.' },
  { path: 'data/districts.json', label: 'Postcode districts', note: 'Fallback coordinates for the postcode check.' },
  { path: 'data/at-a-glance.json', label: 'NHS at a glance', note: 'National monthly series and the A&E trust table.' },
  { path: 'data/directory/index.json', label: 'Directory index', note: 'Totals, regions, provider types and the file list for the full directory.' },
  { path: 'data/coverage.json', label: 'Coverage totals', note: 'Counts by type, sector and CQC rating.' },
];

function downloadHref(dataset: DatasetMeta): string {
  const base = import.meta.env.BASE_URL;
  return `${base}${dataset.csv.replace(/^\//, '')}`;
}

export function DownloadsPage() {
  const { data, isPending, isError } = useQuery({ queryKey: ['site-index'], queryFn: fetchSiteIndex });
  const { data: directory } = useQuery({
    queryKey: ['directory-index'],
    queryFn: fetchDirectoryIndex,
  });

  if (isPending) {
    return (
      <div className="container page">
        <p className="eyebrow">Downloads</p>
        <p className="lede">Loading the dataset list…</p>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="container page">
        <p className="eyebrow">Downloads</p>
        <h1 className="display">The dataset list is not available.</h1>
        <p className="lede">The static files were not built for this copy of the site.</p>
      </div>
    );
  }

  return (
    <div className="container page downloads-page">
      <header className="page-head">
        <p className="eyebrow">Downloads</p>
        <h1 className="display">Every dataset behind the site.</h1>
        <p className="lede">
          Each row below is a source the site uses, with its licence and the period it covers. The
          CSV holds the same rows the site holds, not the full published file. The site parses{' '}
          {data.coverage.parsed_areas} of the {data.coverage.total_areas} NHS England statistics
          work areas.
        </p>
        <p className="fine">
          Every file and metric has a source, period and checksum in the{' '}
          <Link to="/manifest">governance manifest</Link>.
        </p>
      </header>

      <section className="download-block" aria-label="Provider directory">
        <div className="chart-title">
          <h2 className="label">Provider directory</h2>
          <span className="fine">
            {directory ? `${formatNumber(directory.total)} providers` : 'Full directory'}
            {directory ? ` · refreshed ${directory.generated}` : ''}
          </span>
        </div>
        <div className="directory-download">
          <p>
            This CSV is the <strong>full provider directory</strong>, not a sample: every NHS
            England Organisation Data Service record and CQC rating the site holds. It has{' '}
            <b>{directory ? formatNumber(directory.total) : '—'}</b> rows.
          </p>
          <p>
            <a className="download-link" href={`${import.meta.env.BASE_URL}downloads/providers.csv`} download>
              Download the full directory CSV
            </a>
          </p>
          <p className="fine">
            Open Government Licence v3.0. Sources: NHS England Organisation Data Service and the
            Care Quality Commission.{' '}
            {directory
              ? `${formatNumber(directory.unrated)} providers have no overall CQC rating. ${directory.unrated_note}`
              : ''}
          </p>
          <p className="fine">
            The JSON is split by region and provider type, so Explore and the map load one region
            at a time instead of the whole country. The index describes every file.
          </p>
        </div>
      </section>

      <section className="download-block" aria-label="Datasets">
        <div className="chart-title">
          <h2 className="label">Statistics</h2>
          <span className="fine">
            {data.trust_count.toLocaleString('en-GB')} trusts · {periodRange(data.first_period, data.last_period)}
          </span>
        </div>
        <div className="table-wrap" tabIndex={0}>
          <table className="results-table downloads-table">
            <thead>
              <tr>
                <th scope="col">Dataset</th>
                <th scope="col">Period</th>
                <th scope="col">Trusts</th>
                <th scope="col">Rows</th>
                <th scope="col">Source and licence</th>
                <th scope="col">File</th>
              </tr>
            </thead>
            <tbody>
              {data.datasets.map((dataset) => (
                <tr key={dataset.key}>
                  <td className="name-cell">{dataset.label}</td>
                  <td>
                    {periodRange(dataset.first, dataset.last)}
                    <span className="subline">{dataset.months} months</span>
                  </td>
                  <td className="num">{formatNumber(dataset.trusts)}</td>
                  <td className="num">{formatNumber(dataset.facts)}</td>
                  <td>
                    <a href={dataset.source_url} target="_blank" rel="noreferrer">
                      NHS England
                    </a>
                    <span className="subline">{dataset.licence}</span>
                  </td>
                  <td>
                    <a className="download-link" href={downloadHref(dataset)} download>
                      CSV
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="fine download-note">
          Each CSV has a companion <span className="mono">.meta.json</span> file with the same build
          stamp, source and checksum. See the <Link to="/manifest">manifest</Link>.
          {' '}

          Counts are the trust-level rows the site holds. The published files also hold national,
          regional and site rows, which the site does not use. All sources are open data under the
          Open Government Licence v3.0.
        </p>
      </section>

      <section className="download-block" aria-label="JSON files">
        <div className="chart-title">
          <h2 className="label">Files the site serves</h2>
          <span className="fine">Read-only JSON</span>
        </div>
        <ul className="file-list">
          {STATIC_FILES.map((file) => (
            <li key={file.path}>
              <a className="mono" href={publicDataUrl(file.path.replace(/^data\//, ''))} target="_blank" rel="noreferrer">
                {file.path}
              </a>
              <span>{file.note}</span>
            </li>
          ))}
        </ul>
        <p className="fine">
          The site is built as static files on GitHub Pages. It stores each trust as its own small
          file instead of one large file. See the <a href="#/api">data page</a> for the shape of each
          file.
        </p>
      </section>
    </div>
  );
}

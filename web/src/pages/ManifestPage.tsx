import { useQuery } from '@tanstack/react-query';
import { fetchManifest, publicDataUrl } from '../api/client';
import { formatNumber } from '../lib/format';
import './ManifestPage.css';

function shortChecksum(value: string): string {
  return `${value.slice(0, 18)}…${value.slice(-8)}`;
}

function group(path: string): string {
  const parts = path.split('/');
  return parts.length > 2 ? `${parts[0]}/${parts[1]}` : parts[0];
}

export function ManifestPage() {
  const { data, isPending, isError } = useQuery({
    queryKey: ['manifest'],
    queryFn: fetchManifest,
    staleTime: Infinity,
  });

  if (isPending) {
    return (
      <div className="container page">
        <p className="eyebrow">Manifest</p>
        <p className="lede">Loading the governance manifest…</p>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="container page">
        <p className="eyebrow">Manifest</p>
        <h1 className="display">The manifest is not available.</h1>
        <p className="lede">Rebuild the public data and run the manifest export.</p>
      </div>
    );
  }

  const published = data.files.filter((file) => file.path.split('/').length <= 2);
  const groups = new Map<string, number>();
  for (const file of data.files) {
    const key = group(file.path);
    groups.set(key, (groups.get(key) ?? 0) + 1);
  }

  return (
    <div className="container page manifest-page">
      <header className="page-head">
        <p className="eyebrow">Manifest</p>
        <h1 className="display">Every file and every metric, with its origin.</h1>
        <p className="lede">
          This is the governance record for the build. It lists each public JSON and CSV file with
          a checksum, and each metric with its source, period, unit and rule. No figure is added
          here; the manifest only describes what the build already holds.
        </p>
      </header>

      <section className="manifest-stamp" aria-label="Build identity">
        <div>
          <span className="label">Atlas version</span>
          <b className="mono">v{data.atlas.version}</b>
          <span className="fine">Data build {data.atlas.commit}</span>
        </div>
        <div>
          <span className="label">Build id</span>
          <b className="mono">{data.atlas.build_id}</b>
          <span className="fine">Built {data.atlas.built_at}</span>
        </div>
        <div>
          <span className="label">Raw manifest</span>
          <a className="mono" href={publicDataUrl('manifest.json')} target="_blank" rel="noreferrer">
            data/manifest.json
          </a>
          <span className="fine">Schema {data.schema}</span>
        </div>
      </section>

      <section className="manifest-summary" aria-label="Manifest coverage">
        <article>
          <span className="label">Datasets</span>
          <b>{formatNumber(data.summary.datasets)}</b>
          <span className="fine">published statistics datasets</span>
        </article>
        <article>
          <span className="label">Metrics</span>
          <b>{formatNumber(data.summary.metrics)}</b>
          <span className="fine">each with source and period</span>
        </article>
        <article>
          <span className="label">Files</span>
          <b>{formatNumber(data.summary.files)}</b>
          <span className="fine">
            {formatNumber(data.summary.json_files)} JSON · {formatNumber(data.summary.csv_files)} CSV
          </span>
        </article>
      </section>

      <section aria-label="Published files">
        <div className="chart-title">
          <h2 className="label">Files at the top of the export</h2>
          <span className="fine">Checksums cover the exact bytes served</span>
        </div>
        <div className="table-wrap" tabIndex={0}>
          <table className="results-table manifest-table">
            <thead>
              <tr>
                <th scope="col">File</th>
                <th scope="col">Rows</th>
                <th scope="col">Period</th>
                <th scope="col">Fetched</th>
                <th scope="col">Source</th>
                <th scope="col">Checksum</th>
              </tr>
            </thead>
            <tbody>
              {published.map((file) => (
                <tr key={file.id}>
                  <td className="name-cell">
                    <span className="mono">{file.path}</span>
                    <span className="subline">{file.title}</span>
                  </td>
                  <td className="num">{formatNumber(file.rows)}</td>
                  <td>{file.period}</td>
                  <td className="fine">{file.fetched_at}</td>
                  <td className="fine">
                    {file.source_url ? (
                      <a href={file.source_url} target="_blank" rel="noreferrer">
                        Source ↗
                      </a>
                    ) : (
                      'Site export'
                    )}
                    <span className="subline">{file.licence}</span>
                  </td>
                  <td className="mono" title={file.checksum}>
                    {shortChecksum(file.checksum)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="fine">
          The manifest also lists every nested trust, signal, directory and search file. Group counts:
          {' '}
          {[...groups.entries()].map(([name, count]) => `${name} (${count})`).join(' · ')}.
        </p>
      </section>

      <section aria-label="Metric sources">
        <div className="chart-title">
          <h2 className="label">Metrics and their source</h2>
          <span className="fine">{data.metrics.length} declarations</span>
        </div>
        <div className="table-wrap" tabIndex={0}>
          <table className="results-table manifest-table">
            <thead>
              <tr>
                <th scope="col">Metric</th>
                <th scope="col">Unit</th>
                <th scope="col">Period</th>
                <th scope="col">Source</th>
                <th scope="col">Denominator</th>
              </tr>
            </thead>
            <tbody>
              {data.metrics.map((metric) => (
                <tr key={metric.id}>
                  <td className="name-cell">
                    {metric.name}
                    <span className="subline mono">{metric.id}</span>
                  </td>
                  <td>{metric.unit}</td>
                  <td>{metric.period}</td>
                  <td className="fine">
                    {metric.source_url ? (
                      <a href={metric.source_url} target="_blank" rel="noreferrer">
                        {metric.source_publication} ↗
                      </a>
                    ) : (
                      metric.source_publication
                    )}
                  </td>
                  <td className="fine">{metric.denominator}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="fine">{data.note}</p>
      </section>
    </div>
  );
}

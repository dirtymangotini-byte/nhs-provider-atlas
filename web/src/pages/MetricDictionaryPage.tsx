import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import './MetricDictionaryPage.css';

type MetricRow = {
  id: string;
  name: string;
  unit: string;
  numerator: string;
  denominator: string;
  source_publication: string;
  source_url: string;
  period: string;
  fetched_at: string;
  transform: string;
  suppression: string;
  atlas_version: string;
  commit: string;
  build_id: string;
  status: 'held' | 'not held' | 'context';
  notes: string;
  layer: 'manifest' | 'site' | 'nof';
  held: boolean;
  axis: string;
};

type MetricDictionary = {
  schema: string;
  atlas: { version: string; commit: string; build_id: string; built_at: string };
  summary: {
    total: number;
    held: number;
    'not held': number;
    context: number;
    site_measures_represented?: number;
    nof_metrics_represented?: number;
  };
  note: string;
  metrics: MetricRow[];
};

const STATUS_LABEL: Record<MetricRow['status'], string> = {
  held: 'Data held',
  'not held': 'Not held',
  context: 'Context only',
};

function valueOrMissing(value: string): string {
  return value.trim() ? value : 'Not held';
}

function periodLabel(period: string): string {
  if (!period) return 'Not held';
  const [year, month] = period.split('-');
  if (!year || !month) return period;
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, 1));
  if (Number.isNaN(date.getTime())) return period;
  return date.toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

export function MetricDictionaryPage() {
  const [data, setData] = useState<MetricDictionary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [source, setSource] = useState('all');
  const [copied, setCopied] = useState<string | null>(null);

  const apiUrl = `${import.meta.env.BASE_URL}api/metrics.json`;

  useEffect(() => {
    const controller = new AbortController();
    fetch(apiUrl, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json();
      })
      .then((payload: MetricDictionary) => setData(payload))
      .catch((problem: unknown) => {
        if (problem instanceof DOMException && problem.name === 'AbortError') return;
        setError(problem instanceof Error ? problem.message : 'Could not load the catalogue');
      });
    return () => controller.abort();
  }, [apiUrl]);

  const sources = useMemo(() => {
    if (!data) return [];
    return [...new Set(data.metrics.map((metric) => metric.source_publication).filter(Boolean))].sort();
  }, [data]);

  const shown = useMemo(() => {
    if (!data) return [];
    const needle = query.trim().toLowerCase();
    return data.metrics.filter((metric) => {
      if (status !== 'all' && metric.status !== status) return false;
      if (source !== 'all' && metric.source_publication !== source) return false;
      if (!needle) return true;
      return `${metric.id} ${metric.name} ${metric.unit}`.toLowerCase().includes(needle);
    });
  }, [data, query, source, status]);

  async function copyId(id: string) {
    try {
      await navigator.clipboard.writeText(id);
      setCopied(id);
      window.setTimeout(() => setCopied(null), 2000);
    } catch {
      setCopied(null);
    }
  }

  if (error) {
    return (
      <div className="container page dictionary-page">
        <p className="eyebrow">Metric dictionary</p>
        <h1 className="display">The catalogue is not available.</h1>
        <p className="lede">
          The static file did not load ({error}). Open{' '}
          <a href={apiUrl}>api/metrics.json</a> directly.
        </p>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="container page dictionary-page">
        <p className="eyebrow">Metric dictionary</p>
        <h1 className="display">Loading the metric catalogue…</h1>
      </div>
    );
  }

  return (
    <div className="container page dictionary-page">
      <header className="page-head">
        <p className="eyebrow">Static contract · every metric</p>
        <h1 className="display">One stable name for every measure.</h1>
        <p className="lede">
          This catalogue lists each metric identifier with its definition, source and period. It
          also marks missing fields. The atlas does not fill a missing numerator, denominator or
          period.
        </p>
      </header>

      <p className="data-note">
        Want the values behind a metric? <Link to="/data/metric">See one metric across every provider</Link>{' '}
        in the Data door, or <Link to="/data/find">find a provider</Link> to read every metric held for it.
      </p>

      <section className="dictionary-summary" aria-label="Catalogue summary">
        <div>
          <span className="dictionary-count">{data.summary.total}</span>
          <span className="label">metrics</span>
        </div>
        <div>
          <span className="dictionary-count">{data.summary.held}</span>
          <span className="label">data held</span>
        </div>
        <div>
          <span className="dictionary-count">{data.summary['not held']}</span>
          <span className="label">not held</span>
        </div>
        <div>
          <span className="dictionary-count">{data.summary.context}</span>
          <span className="label">context only</span>
        </div>
      </section>

      <section className="dictionary-contract" aria-label="Contract note">
        <div>
          <p className="label">Read-only static files</p>
          <p className="fine">
            This is not a hosted API. The JSON files are published with the site. The OpenAPI
            description names only the files that exist.
          </p>
        </div>
        <div className="dictionary-actions">
          <a className="button-link" href={`${import.meta.env.BASE_URL}api/openapi.json`}>
            OpenAPI 3.1
          </a>
          <a className="button-link" href={apiUrl} download="atlas-metrics.json">
            Download metrics JSON
          </a>
        </div>
      </section>

      <section className="dictionary-controls" aria-label="Filter the dictionary">
        <label>
          <span className="label">Search</span>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Metric name, id or unit"
          />
        </label>
        <label>
          <span className="label">Status</span>
          <select value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="all">All statuses</option>
            <option value="held">Data held</option>
            <option value="not held">Not held</option>
            <option value="context">Context only</option>
          </select>
        </label>
        <label>
          <span className="label">Source</span>
          <select value={source} onChange={(event) => setSource(event.target.value)}>
            <option value="all">All sources</option>
            {sources.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>
      </section>

      <p className="fine dictionary-result" role="status">
        {shown.length} of {data.metrics.length} metrics shown. Atlas v{data.atlas.version} · commit{' '}
        {data.atlas.commit}.
      </p>

      {shown.length === 0 ? (
        <section className="dictionary-empty">
          <h2>No metric matches these filters.</h2>
          <p>Clear the search or choose “All statuses”.</p>
        </section>
      ) : (
        <div className="dictionary-list">
          {shown.map((metric) => (
            <article className="dictionary-card" key={metric.id} aria-label={metric.name}>
              <div className="dictionary-card-head">
                <span className={`dictionary-status is-${metric.status.replace(' ', '-')}`}>
                  {STATUS_LABEL[metric.status]}
                </span>
                <span className="fine">{metric.layer === 'manifest' ? 'Declared metric' : metric.layer}</span>
              </div>
              <h2>{metric.name}</h2>
              <div className="dictionary-id">
                <code>{metric.id}</code>
                <button type="button" className="dictionary-copy" onClick={() => copyId(metric.id)}>
                  {copied === metric.id ? 'Copied' : 'Copy id'}
                </button>
              </div>

              <dl className="dictionary-definition">
                <div>
                  <dt>Unit</dt>
                  <dd>{valueOrMissing(metric.unit)}</dd>
                </div>
                <div>
                  <dt>Numerator</dt>
                  <dd>{valueOrMissing(metric.numerator)}</dd>
                </div>
                <div>
                  <dt>Denominator</dt>
                  <dd>{valueOrMissing(metric.denominator)}</dd>
                </div>
                <div>
                  <dt>Period</dt>
                  <dd>{periodLabel(metric.period)}</dd>
                </div>
              </dl>

              <p className="dictionary-source">
                <span className="label">Source</span>{' '}
                {metric.source_publication ? (
                  metric.source_url ? (
                    <a href={metric.source_url} target="_blank" rel="noreferrer">
                      {metric.source_publication} ↗
                    </a>
                  ) : (
                    metric.source_publication
                  )
                ) : (
                  'Not held'
                )}
              </p>

              {metric.notes && <p className="fine">{metric.notes}</p>}
              <p className="fine dictionary-build">
                Atlas v{metric.atlas_version || 'not held'} · commit {metric.commit || 'not held'} ·
                fetched {metric.fetched_at || 'not held'}
              </p>
            </article>
          ))}
        </div>
      )}

      <section className="dictionary-note" aria-label="What the catalogue does not do">
        <h2 className="label">What this catalogue does not do</h2>
        <p>
          A missing value means the source or the manifest does not hold it. It is not a zero and
          it is not an estimate. A “context only” metric is shown but is never folded into a score.
        </p>
        <p className="fine">{data.note}</p>
      </section>
    </div>
  );
}

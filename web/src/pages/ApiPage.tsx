import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { fetchSiteIndex, publicDataUrl } from '../api/client';
import './ApiPage.css';

type JsonExampleProps = {
  path: string;
  label: string;
  pick?: (data: unknown) => unknown;
  lines?: number;
};

/** Load one real file on demand and show part of it. */
function JsonExample({ path, label, pick, lines = 24 }: JsonExampleProps) {
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function load() {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(publicDataUrl(path));
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      const chosen = pick ? pick(data) : data;
      const pretty = JSON.stringify(chosen, null, 2);
      const kept = pretty.split('\n').slice(0, lines).join('\n');
      setText(kept + (pretty.split('\n').length > lines ? '\n…' : ''));
    } catch (problem) {
      setText(null);
      setError(problem instanceof Error ? problem.message : 'Could not load the file');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="example">
      <div className="example-head">
        <span className="fine">{label}</span>
        {text === null && (
          <button type="button" className="example-button" onClick={load} disabled={busy}>
            {busy ? 'Loading…' : 'Show example response'}
          </button>
        )}
      </div>
      {text !== null && (
        <pre className="example-code">
          <code>{text}</code>
        </pre>
      )}
      {error && <p className="fine">The example did not load ({error}). Open the file link to see it.</p>}
    </div>
  );
}

const STATIC_FILES: { path: string; holds: string; pick?: (data: unknown) => unknown }[] = [
  {
    path: 'index.json',
    holds: 'Trust list, measure definitions, NHS standards, dataset notes and the biggest movers.',
    pick: (data) => {
      const index = data as { trust_count?: number; measures?: unknown[]; standards?: unknown[]; trusts?: unknown[] };
      return {
        trust_count: index.trust_count,
        measures: index.measures?.slice(0, 2),
        standards: index.standards?.slice(0, 2),
        trusts: index.trusts?.slice(0, 2),
      };
    },
  },
  {
    path: 'trusts/RCF.json',
    holds: 'One file per trust: its monthly figures, the two comparable ratios and its gap to each standard.',
    pick: (data) => {
      const trust = data as { code?: string; name?: string; standards?: unknown[]; measures?: unknown[] };
      return {
        code: trust.code,
        name: trust.name,
        standards: trust.standards?.slice(0, 2),
        measures: (trust.measures as { key?: string; latest?: number; unit?: string }[] | undefined)
          ?.slice(0, 2)
          .map((measure) => ({ key: measure.key, latest: measure.latest, unit: measure.unit })),
      };
    },
  },
  {
    path: 'districts.json',
    holds: 'One coordinate per postcode district. The postcode check uses it when postcodes.io is not reachable.',
    pick: (data) => {
      const districts = (data as { districts?: Record<string, [number, number]> }).districts ?? {};
      return { districts: Object.fromEntries(Object.entries(districts).slice(0, 3)) };
    },
  },
  {
    path: 'at-a-glance.json',
    holds: 'The national monthly series, the headline numbers and the A&E trust table.',
    pick: (data) => {
      const glance = data as { headline?: unknown[]; measures?: unknown[] };
      return { headline: glance.headline?.slice(0, 2), measures: glance.measures?.slice(0, 1) };
    },
  },
  {
    path: 'directory/index.json',
    holds:
      'The full directory index: totals, refresh date, regions, provider types and the file list. Each region and type is a separate file.',
    pick: (data) => {
      const index = data as {
        total?: number;
        generated?: string;
        regions?: { name?: string; count?: number }[];
        types?: { type?: string; count?: number }[];
      };
      return {
        total: index.total,
        generated: index.generated,
        regions: index.regions?.slice(0, 2),
        types: index.types?.slice(0, 3),
      };
    },
  },
  {
    path: 'coverage.json',
    holds: 'Provider totals by type, sector and CQC rating.',
  },
  {
    path: 'manifest.json',
    holds: 'Every exported file and metric with source, period, licence and checksum.',
  },
];

const ENDPOINTS: { call: string; what: string; file: string; pick?: (data: unknown) => unknown }[] = [
  {
    call: 'GET /directory',
    what: 'The index for the split provider directory.',
    file: 'directory/index.json',
    pick: (data) => {
      const index = data as {
        total?: number;
        regions?: { name?: string; count?: number }[];
      };
      return { total: index.total, regions: index.regions?.slice(0, 2) };
    },
  },
  { call: 'GET /coverage', what: 'The provider totals on the coverage page.', file: 'coverage.json' },
  {
    call: 'GET /manifest',
    what: 'The build stamp and coverage counts for the governance manifest.',
    file: 'manifest.json',
    pick: (data) => {
      const manifest = data as { atlas?: unknown; summary?: unknown };
      return { atlas: manifest.atlas, summary: manifest.summary };
    },
  },
  { call: 'GET /filters', what: 'The values in the Explore filter controls.', file: 'filters.json' },
  {
    call: 'GET /at-a-glance',
    what: 'The national view the at-a-glance page shows.',
    file: 'at-a-glance.json',
    pick: (data) => {
      const glance = data as { headline?: unknown[]; measures?: unknown[] };
      return { headline: glance.headline?.slice(0, 2), measures: glance.measures?.slice(0, 1) };
    },
  },
];

export function ApiPage() {
  const { data } = useQuery({ queryKey: ['site-index'], queryFn: fetchSiteIndex });
  const firstCode = data?.trusts[0]?.code ?? 'RCF';

  return (
    <div className="container page api-page">
      <header className="page-head">
        <p className="eyebrow">Data and API</p>
        <h1 className="display">The same data, as JSON.</h1>
        <p className="lede">
          This site is a static build on GitHub Pages. There is no hosted API. Every page reads
          small JSON files from fixed addresses, and you can read the same files.
        </p>
      </header>

      <section className="api-section" aria-label="Static JSON files">
        <div className="chart-title">
          <h2 className="label">JSON files</h2>
          <span className="fine">No key, no sign-in, read only</span>
        </div>
        <div className="table-wrap" tabIndex={0}>
          <table className="results-table api-table">
            <thead>
              <tr>
                <th scope="col">File</th>
                <th scope="col">What it holds</th>
                <th scope="col">Example</th>
              </tr>
            </thead>
            <tbody>
              {STATIC_FILES.map((file) => {
                const resolved = file.path.startsWith('trusts/')
                  ? `trusts/${firstCode}.json`
                  : file.path;
                return (
                  <tr key={file.path}>
                    <td>
                      <a className="mono" href={publicDataUrl(resolved)} target="_blank" rel="noreferrer">
                        data/{resolved}
                      </a>
                    </td>
                    <td>{file.holds}</td>
                    <td>
                      <JsonExample
                        path={resolved}
                        label={`data/${resolved}`}
                        pick={file.pick}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="fine">
          The provider directory is split into one file per region and provider type, and lookup
          files map a provider id to its file. The full directory is 325,225 rows, so loading it in
          one file would be slow on a phone.
        </p>
        <p className="fine">
          The CSV downloads on the <a href="#/downloads">downloads page</a> hold the same rows in a
          table.
        </p>
      </section>

      <section className="api-section" aria-label="Static contract and metric dictionary">
        <div className="chart-title">
          <h2 className="label">Contract and metric dictionary</h2>
          <span className="fine">OpenAPI 3.1 · read only</span>
        </div>
        <p className="api-text">
          The contract names only the static files that this site publishes. It is not a hosted
          API, it has no key and it has no server-side query. The metric dictionary gives one
          stable id for each measure, with its source and period. Missing fields are marked, not
          filled.
        </p>
        <ul className="api-contract-links">
          <li>
            <a href={`${import.meta.env.BASE_URL}api/openapi.json`}>api/openapi.json</a> — the
            OpenAPI 3.1 description of these files.
          </li>
          <li>
            <a href={`${import.meta.env.BASE_URL}api/metrics.json`}>api/metrics.json</a> — every
            metric id, definition, source, period and status.
          </li>
          <li>
            <a href="#/dictionary">Metric dictionary</a> — search the same catalogue in the page.
          </li>
        </ul>
      </section>

      <section className="api-section" aria-label="Local API service">
        <div className="chart-title">
          <h2 className="label">The read-only API</h2>
          <span className="fine">Runs on your machine</span>
        </div>
        <p className="api-text">
          The repository also holds a small read-only API built with FastAPI. It is{' '}
          <strong>not hosted here</strong>, because GitHub Pages serves files only. Run it against
          the database you built:
        </p>
        <pre className="example-code">
          <code>{'pip install -e .\npython -m atlas.ingest --out data/atlas.db\nuvicorn atlas.api:app\n# http://127.0.0.1:8000/docs'}</code>
        </pre>
        <div className="table-wrap" tabIndex={0}>
          <table className="results-table api-table">
            <thead>
              <tr>
                <th scope="col">Request</th>
                <th scope="col">Returns</th>
                <th scope="col">Example</th>
              </tr>
            </thead>
            <tbody>
              {ENDPOINTS.map((endpoint) => (
                <tr key={endpoint.call}>
                  <td className="mono">{endpoint.call}</td>
                  <td>{endpoint.what}</td>
                  <td>
                    <JsonExample
                      path={endpoint.file}
                      label={`Same shape as ${endpoint.call}`}
                      pick={endpoint.pick}
                      lines={18}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="fine">
          The API answers with the same fields as the files above. The examples use the real data
          from this site. The API adds a /health check, and reads the full national database when
          you build it.
        </p>
      </section>
    </div>
  );
}

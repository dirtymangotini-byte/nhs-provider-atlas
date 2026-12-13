import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { fetchManifest, fetchSources, fetchTrust } from '../api/client';
import type { Sources, TrustDetail, TrustMeasure } from '../api/types';
import { EvidenceButton } from '../components/EvidenceButton';
import { downloadText, escapeHtml, openPrintWindow } from '../lib/evidence';
import { formatFigure, periodLabel } from '../lib/trusts';
import './EvidencePage.css';

function measurePeriod(measure: TrustMeasure): string | null {
  return measure.values[measure.values.length - 1]?.[0] ?? null;
}

function measureSource(measure: TrustMeasure, sources: Sources | undefined) {
  const sourceMeasure = sources?.measures.find((row) => row.key === measure.key);
  const dataset = sourceMeasure?.dataset ?? null;
  const area = dataset
    ? sources?.work_areas.find((row) => row.dataset === dataset || row.title === dataset)
    : undefined;
  return {
    dataset,
    label: area?.title ?? dataset ?? 'Source not held',
    url: area?.page_url ?? null,
  };
}

function measureFigure(measure: TrustMeasure, sources: Sources | undefined) {
  const source = measureSource(measure, sources);
  return {
    id: measure.key,
    name: measure.label,
    value: measure.latest,
    unit: measure.unit,
    period: measurePeriod(measure),
    source: source.label,
    sourceUrl: source.url,
    note: measure.note ?? null,
  };
}

function trustPack(trust: TrustDetail, sources: Sources | undefined, atlas: unknown) {
  return {
    schema: 'atlas-trust-evidence/1',
    generated_at: new Date().toISOString(),
    atlas: atlas ?? null,
    trust: {
      code: trust.code,
      name: trust.name,
      type: trust.type,
      provider_type: trust.provider_type ?? null,
      provider_type_label: trust.provider_type_label ?? null,
      sector: trust.sector,
      region: trust.region,
      icb: trust.system?.icb ?? null,
      icb_name: trust.system?.icb_name ?? null,
      postcode: trust.postcode,
      cqc_rating: trust.rating,
      cqc_rating_date: trust.rating_date,
    },
    measures: trust.measures.map((measure) => {
      const source = measureSource(measure, sources);
      return {
        id: measure.key,
        name: measure.label,
        value: measure.latest,
        unit: measure.unit,
        period: measurePeriod(measure),
        source: source.label,
        source_url: source.url,
        note: measure.note ?? null,
      };
    }),
    standards: trust.standards.map((standard) => ({
      key: standard.key,
      label: standard.label,
      value: standard.value,
      threshold: standard.threshold,
      gap: standard.gap,
      unit: standard.unit,
      met: standard.met,
      basis: standard.basis,
    })),
    not_held: trust.not_held ?? [],
    sources:
      sources?.work_areas
        .filter((area) => area.status === 'ingested')
        .map((area) => ({
          dataset: area.dataset,
          title: area.title,
          level: area.level,
          latest: area.latest,
          last_refresh: area.last_refresh,
          source_url: area.page_url,
        })) ?? [],
    note:
      'A null or missing value is not held. The atlas does not infer it. This pack is a copy of the public build metadata at the time of download.',
  };
}

function printPack(trust: TrustDetail, pack: ReturnType<typeof trustPack>): void {
  const rows = pack.measures
    .map(
      (measure) =>
        `<tr><td>${escapeHtml(measure.name)}</td><td>${escapeHtml(
          measure.value === null ? 'Not held' : String(measure.value),
        )} ${escapeHtml(measure.unit)}</td><td>${escapeHtml(
          measure.period ?? 'Not held',
        )}</td><td>${escapeHtml(measure.source)}</td></tr>`,
    )
    .join('');
  const standards = pack.standards
    .map(
      (standard) =>
        `<tr><td>${escapeHtml(standard.label)}</td><td>${escapeHtml(
          String(standard.value),
        )} ${escapeHtml(standard.unit)}</td><td>${escapeHtml(
          String(standard.threshold),
        )}</td><td>${standard.met ? 'Met' : 'Not met'}</td></tr>`,
    )
    .join('');
  const notHeld = pack.not_held
    .map(
      (item) =>
        `<tr><td>${escapeHtml(item.label)}</td><td>${escapeHtml(item.why)}</td></tr>`,
    )
    .join('');
  const sourceRows = pack.sources
    .map(
      (source) =>
        `<tr><td>${escapeHtml(source.title)}</td><td>${escapeHtml(
          source.level || 'Not held',
        )}</td><td>${escapeHtml(source.latest || 'Not held')}</td><td>${escapeHtml(
          source.last_refresh || 'Not held',
        )}</td></tr>`,
    )
    .join('');

  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(
    trust.name,
  )} — evidence pack</title>
<style>body{font:16px/1.45 Arial,sans-serif;color:#14201f;margin:28px}h1{font-size:24px;margin-bottom:2px}h2{font-size:18px;margin-top:28px}p{color:#41514f}table{border-collapse:collapse;width:100%;margin-top:10px}th,td{text-align:left;vertical-align:top;border-bottom:1px solid #ccd5d2;padding:6px}th{background:#f2f5f4}small{color:#41514f}</style>
</head><body>
<h1>${escapeHtml(trust.name)}</h1>
<p>Trust evidence pack · ${escapeHtml(trust.code)} · generated ${escapeHtml(
    pack.generated_at,
  )}</p>
<p>${escapeHtml(pack.note)}</p>
<h2>Latest figures</h2>
<table><thead><tr><th>Measure</th><th>Value</th><th>Period</th><th>Source</th></tr></thead><tbody>${rows}</tbody></table>
<h2>Standards</h2>
<table><thead><tr><th>Standard</th><th>Trust</th><th>Threshold</th><th>Status</th></tr></thead><tbody>${standards}</tbody></table>
<h2>Not held</h2>
<table><thead><tr><th>Measure</th><th>Why</th></tr></thead><tbody>${
    notHeld || '<tr><td colspan="2">No item is listed as not held.</td></tr>'
  }</tbody></table>
<h2>Sources in this pack</h2>
<table><thead><tr><th>Source</th><th>Level</th><th>Latest</th><th>Last refresh</th></tr></thead><tbody>${sourceRows}</tbody></table>
</body></html>`;

  const opened = openPrintWindow(`${trust.name} — evidence pack`, html);
  if (!opened) {
    downloadText(`${trust.code}-evidence-pack.html`, html, 'text/html');
  }
}

export function EvidencePage() {
  const [params] = useSearchParams();
  const code = (params.get('trust') ?? '').trim().toUpperCase();
  const trustQuery = useQuery({
    queryKey: ['trust', code, 'evidence'],
    queryFn: () => fetchTrust(code),
    enabled: Boolean(code),
    retry: false,
    staleTime: Infinity,
  });
  const manifestQuery = useQuery({
    queryKey: ['manifest', 'evidence-page'],
    queryFn: fetchManifest,
    staleTime: Infinity,
    retry: false,
  });
  const sourcesQuery = useQuery({
    queryKey: ['sources', 'evidence-page'],
    queryFn: fetchSources,
    staleTime: Infinity,
    retry: false,
  });
  const trust = trustQuery.data;
  const pack = useMemo(
    () => (trust ? trustPack(trust, sourcesQuery.data, manifestQuery.data?.atlas ?? null) : null),
    [trust, sourcesQuery.data, manifestQuery.data],
  );

  if (!code) {
    return (
      <div className="container page evidence-page">
        <p className="eyebrow">Evidence pack</p>
        <h1 className="display">Take the source with the figure.</h1>
        <p className="lede">
          An evidence pack copies one trust&apos;s latest figures, standards, not-held items, source
          list and build identity into a file you can keep.
        </p>
        <p>
          Choose a trust first. <Link to="/trusts">Open the trust list</Link>, open a trust, then use{' '}
          <span className="mono">/evidence?trust=CODE</span>.
        </p>
        <p className="fine">
          A pack does not add a new number. It copies the published figure and says which source and
          period it came from. Printing uses your browser. The site does not make a PDF on a server.
        </p>
      </div>
    );
  }

  if (trustQuery.isPending) {
    return (
      <div className="container page evidence-page">
        <p className="eyebrow">Evidence pack</p>
        <p className="lede">Loading trust evidence…</p>
      </div>
    );
  }

  if (trustQuery.isError || !trust || !pack) {
    return (
      <div className="container page evidence-page">
        <p className="eyebrow">Evidence pack</p>
        <h1 className="display">No trust with this code.</h1>
        <p className="lede">
          The code {code} is not in the atlas. Go back to the <Link to="/trusts">trust list</Link>.
        </p>
      </div>
    );
  }

  return (
    <div className="container page evidence-page">
      <Link className="back" to={`/trusts/${trust.code}`}>
        ← {trust.name}
      </Link>
      <p className="eyebrow">Evidence pack · {trust.code}</p>
      <h1 className="display">{trust.name}</h1>
      <p className="lede">
        Latest published figures with their period and source. Missing items stay missing. The pack
        records the build that produced it.
      </p>

      <div className="evidence-page-actions">
        <button
          type="button"
          className="pc-button"
          onClick={() => {
            downloadText(`${trust.code}-evidence-pack.json`, JSON.stringify(pack, null, 2));
          }}
        >
          Download JSON pack
        </button>
        <button type="button" className="pc-button secondary" onClick={() => printPack(trust, pack)}>
          Print or save as PDF
        </button>
        <span className="fine">
          {manifestQuery.data
            ? `v${manifestQuery.data.atlas.version} · ${manifestQuery.data.atlas.commit}`
            : 'Build metadata not held'}
        </span>
      </div>

      <section aria-label="Trust identity" className="evidence-section">
        <div className="chart-title">
          <h2 className="label">Identity</h2>
          <span className="fine">As published in this build</span>
        </div>
        <dl className="evidence-identity">
          <div>
            <dt>ODS code</dt>
            <dd className="mono">{trust.code}</dd>
          </div>
          <div>
            <dt>Provider type</dt>
            <dd>{trust.provider_type_label ?? trust.provider_type ?? 'Not held'}</dd>
          </div>
          <div>
            <dt>Sector</dt>
            <dd>{trust.sector}</dd>
          </div>
          <div>
            <dt>Region</dt>
            <dd>{trust.region ?? 'Not held'}</dd>
          </div>
          <div>
            <dt>ICB</dt>
            <dd>{trust.system?.icb_name ?? 'Not held'}</dd>
          </div>
          <div>
            <dt>Postcode</dt>
            <dd>{trust.postcode ?? 'Not held'}</dd>
          </div>
          <div>
            <dt>CQC rating</dt>
            <dd>{trust.rating ?? 'Not held at trust level'}</dd>
          </div>
        </dl>
      </section>

      <section aria-label="Latest figures" className="evidence-section">
        <div className="chart-title">
          <h2 className="label">Latest figures</h2>
          <span className="fine">{trust.measures.length} held</span>
        </div>
        {trust.measures.length === 0 ? (
          <p className="muted">No measure is held for this trust.</p>
        ) : (
          <div className="table-wrap" tabIndex={0}>
            <table className="results-table">
              <thead>
                <tr>
                  <th scope="col">Measure</th>
                  <th scope="col">Latest</th>
                  <th scope="col">Period</th>
                  <th scope="col">Source</th>
                  <th scope="col">Evidence</th>
                </tr>
              </thead>
              <tbody>
                {trust.measures.map((measure) => {
                  const source = measureSource(measure, sourcesQuery.data);
                  return (
                    <tr key={measure.key}>
                      <th scope="row">{measure.label}</th>
                      <td>{formatFigure(measure.latest, measure.unit)}</td>
                      <td>{periodLabel(measurePeriod(measure))}</td>
                      <td>{source.label}</td>
                      <td>
                        <EvidenceButton
                          figure={measureFigure(measure, sourcesQuery.data)}
                          label="Cite this figure"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-label="Standards" className="evidence-section">
        <div className="chart-title">
          <h2 className="label">Standards</h2>
          <span className="fine">Gap in the published unit</span>
        </div>
        {trust.standards.length === 0 ? (
          <p className="muted">No standard applies to the figures held.</p>
        ) : (
          <div className="table-wrap" tabIndex={0}>
            <table className="results-table">
              <thead>
                <tr>
                  <th scope="col">Standard</th>
                  <th scope="col">Trust</th>
                  <th scope="col">Threshold</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {trust.standards.map((standard) => (
                  <tr key={standard.key}>
                    <th scope="row">
                      {standard.label}
                      <span className="subline">{standard.basis}</span>
                    </th>
                    <td>{formatFigure(standard.value, standard.unit)}</td>
                    <td>{formatFigure(standard.threshold, standard.unit)}</td>
                    <td>{standard.met ? 'Met' : 'Not met'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {trust.not_held && trust.not_held.length > 0 && (
        <section aria-label="Not held" className="evidence-section">
          <div className="chart-title">
            <h2 className="label">Not held</h2>
            <span className="fine">No value is inferred</span>
          </div>
          <ul className="evidence-not-held">
            {trust.not_held.map((item) => (
              <li key={item.key}>
                <b>{item.label}</b>
                <span>{item.why}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-label="Sources" className="evidence-section">
        <div className="chart-title">
          <h2 className="label">Sources in this pack</h2>
          <span className="fine">Ingested sources only</span>
        </div>
        {!sourcesQuery.data ? (
          <p className="muted">Source list not held in this build.</p>
        ) : (
          <div className="table-wrap" tabIndex={0}>
            <table className="results-table">
              <thead>
                <tr>
                  <th scope="col">Source</th>
                  <th scope="col">Level</th>
                  <th scope="col">Latest</th>
                  <th scope="col">Last refresh</th>
                </tr>
              </thead>
              <tbody>
                {sourcesQuery.data.work_areas
                  .filter((area) => area.status === 'ingested')
                  .map((area) => (
                    <tr key={area.dataset}>
                      <th scope="row">
                        {area.page_url ? (
                          <a href={area.page_url} target="_blank" rel="noreferrer">
                            {area.title} ↗
                          </a>
                        ) : (
                          area.title
                        )}
                      </th>
                      <td>{area.level || 'Not held'}</td>
                      <td>{area.latest || 'Not held'}</td>
                      <td>{area.last_refresh || 'Not held'}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-label="Build" className="evidence-section">
        <div className="chart-title">
          <h2 className="label">Build</h2>
          <span className="fine">The identity to quote with this pack</span>
        </div>
        {manifestQuery.data ? (
          <dl className="evidence-identity">
            <div>
              <dt>Version</dt>
              <dd>v{manifestQuery.data.atlas.version}</dd>
            </div>
            <div>
              <dt>Commit</dt>
              <dd className="mono">{manifestQuery.data.atlas.commit}</dd>
            </div>
            <div>
              <dt>Build id</dt>
              <dd className="mono">{manifestQuery.data.atlas.build_id}</dd>
            </div>
            <div>
              <dt>Built at</dt>
              <dd>{manifestQuery.data.atlas.built_at}</dd>
            </div>
            <div>
              <dt>Files</dt>
              <dd>{manifestQuery.data.summary.files.toLocaleString('en-GB')}</dd>
            </div>
            <div>
              <dt>Metrics</dt>
              <dd>{manifestQuery.data.summary.metrics.toLocaleString('en-GB')}</dd>
            </div>
          </dl>
        ) : (
          <p className="muted">Build metadata is not held in this build.</p>
        )}
      </section>

      <p className="fine">
        This is a copy of published figures, not a clinical safety case or a clinical decision tool.
        A missing field means the atlas does not hold it. Print uses your browser; the site does not
        generate a PDF on a server.
      </p>
    </div>
  );
}

import { CsvTableButton } from '../components/CsvButton';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { fetchNoFPublishedIndex, fetchNoFPublishedProvider } from '../api/client';
import type {
  NoFPublishedProvider,
  NoFPublishedProviderMetricQuarter,
} from '../api/types';
import { NoFProviderPicker, SegmentBadge, SourceNote } from '../components/NoFPublishedBits';
import { NoFError, NoFLoading, NoFPage } from '../components/NoFPublishedNav';
import {
  formatMetricValue,
  formatPublishedDate,
  formatScore,
  formatSigned,
  shortQuarter,
} from '../lib/nofPublished';

function primaryQuarter(provider: NoFPublishedProvider): NoFPublishedProviderMetricQuarter | null {
  return provider.metrics['2026-27-Q2'] ?? provider.metrics['2026-27-Q1'] ?? null;
}

function metricKey(row: { code: string | null; score_code: string | null; description: string }): string {
  return row.score_code ?? row.code ?? row.description;
}

export function NoFComparePage() {
  const { data: index, isPending: indexPending, isError: indexError } = useQuery({
    queryKey: ['nofp-index'],
    queryFn: fetchNoFPublishedIndex,
    staleTime: Infinity,
    retry: false,
  });
  const [params, setParams] = useSearchParams();
  const codeA = (params.get('a') ?? '').toUpperCase();
  const codeB = (params.get('b') ?? '').toUpperCase();
  const codeC = (params.get('c') ?? '').toUpperCase();

  const queryA = useQuery({
    queryKey: ['nofp-provider', codeA],
    queryFn: () => fetchNoFPublishedProvider(codeA),
    enabled: Boolean(codeA),
    staleTime: Infinity,
    retry: false,
  });
  const queryB = useQuery({
    queryKey: ['nofp-provider', codeB],
    queryFn: () => fetchNoFPublishedProvider(codeB),
    enabled: Boolean(codeB),
    staleTime: Infinity,
    retry: false,
  });
  const queryC = useQuery({
    queryKey: ['nofp-provider', codeC],
    queryFn: () => fetchNoFPublishedProvider(codeC),
    enabled: Boolean(codeC),
    staleTime: Infinity,
    retry: false,
  });

  const [showMetrics, setShowMetrics] = useState(false);

  useEffect(() => {
    setShowMetrics(false);
  }, [codeA, codeB, codeC]);

  const setSlot = (key: 'a' | 'b' | 'c', value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value.toUpperCase());
    else next.delete(key);
    setParams(next, { replace: true });
  };

  const selected = [
    { code: codeA, query: queryA },
    { code: codeB, query: queryB },
    { code: codeC, query: queryC },
  ].filter((slot) => Boolean(slot.code));

  const uniqueSelected = selected.filter(
    (slot, position) => selected.findIndex((item) => item.code === slot.code) === position,
  );

  const metricUnion = useMemo(() => {
    const map = new Map<
      string,
      { key: string; description: string; domain: string; units: string; code: string | null; score_code: string | null }
    >();
    for (const slot of uniqueSelected) {
      const provider = slot.query.data;
      const quarter = provider ? primaryQuarter(provider) : null;
      for (const row of quarter?.rows ?? []) {
        const key = metricKey(row);
        if (!map.has(key)) {
          map.set(key, {
            key,
            description: row.description,
            domain: row.domain,
            units: row.units,
            code: row.code,
            score_code: row.score_code,
          });
        }
      }
    }
    return [...map.values()];
  }, [uniqueSelected]);

  if (indexPending) return <NoFLoading label="Loading the comparison view…" />;
  if (indexError || !index) {
    return (
      <NoFPage>
        <NoFError title="The NOF comparison view is not available." />
      </NoFPage>
    );
  }

  const anyLoading = uniqueSelected.some((slot) => slot.query.isPending);
  const failedSlot = uniqueSelected.find((slot) => slot.query.isError);
  const providers = uniqueSelected.map((slot) => slot.query.data).filter((provider): provider is NoFPublishedProvider => Boolean(provider));
  const ready = providers.length >= 2 && providers.length === uniqueSelected.length;

  return (
    <NoFPage className="nofp-compare-page">
      <header className="nofp-header">
        <p className="eyebrow">NOF compare · Published Q2 2026/27</p>
        <h1 className="display">Compare published NOF positions.</h1>
        <p className="lede">
          Put two or three trusts side by side on their published overall segment, domain scores and every published
          metric. Every figure is NHS England&apos;s published value; nothing is recalculated here except the labelled
          Q1 to Q2 change.
        </p>
      </header>

      <section className="nofp-picker-grid" aria-label="Choose trusts to compare">
        <NoFProviderPicker
          id="nofp-compare-a"
          label="Trust A"
          providers={index.providers}
          value={codeA}
          onChange={(value) => setSlot('a', value)}
        />
        <NoFProviderPicker
          id="nofp-compare-b"
          label="Trust B"
          providers={index.providers}
          value={codeB}
          onChange={(value) => setSlot('b', value)}
          exclude={codeA ? [codeA] : []}
        />
        <NoFProviderPicker
          id="nofp-compare-c"
          label="Trust C (optional)"
          providers={index.providers}
          value={codeC}
          onChange={(value) => setSlot('c', value)}
          exclude={[codeA, codeB].filter(Boolean)}
          placeholder="Do not compare a third trust"
        />
      </section>

      {failedSlot ? (
        <NoFError title={`No published NOF file for ${failedSlot.code}.`}>
          <p>
            Choose another trust from the picker. <Link to="/nof/providers">Open the provider directory</Link>.
          </p>
        </NoFError>
      ) : null}

      {anyLoading ? (
        <p className="nofp-status" role="status">
          Loading published NOF files for the selected trusts…
        </p>
      ) : null}

      {!anyLoading && uniqueSelected.length < 2 && !failedSlot ? (
        <section className="nofp-panel nofp-prompt">
          <h2>Choose two trusts to compare</h2>
          <p>
            Use the pickers above, or start from one of these examples. Every provider page also has a &ldquo;Compare this
            trust&rdquo; button that fills Trust A for you.
          </p>
          <p className="nofp-link-row">
            <Link to="/nof/compare?a=R0A&b=R1H" className="nofp-button">
              Compare Manchester (R0A) with Barts (R1H)
            </Link>
            <Link to="/nof/compare?a=REN&b=RTF" className="nofp-button nofp-button--secondary">
              Compare Clatterbridge (REN) with Northumbria (RTF)
            </Link>
          </p>
        </section>
      ) : null}

      {!anyLoading && ready ? (
        <>
          <div className="nofp-compare-grid nofp-compare-grid--trusts">
            {providers.map((provider) => (
              <article className="nofp-panel nofp-trust-card" key={provider.code}>
                <p className="eyebrow">{provider.code}</p>
                <h2>
                  <Link to={`/nof/providers/${provider.code}`}>{provider.name}</Link>
                </h2>
                <p className="nofp-fine">
                  {provider.type_label}
                  {provider.published_trust_subtype ? ` (${provider.published_trust_subtype})` : ''} ·{' '}
                  {provider.region ?? 'Region not held'}
                </p>
                <p className="nofp-fine">
                  {provider.icb_name ?? 'ICB not held in any source'}
                  {provider.icb_source === 'ods_care_trusts_ect' ? ' · ICB source: NHS England ODS care trusts report (ect)' : ''}
                </p>
                {!provider.metrics['2026-27-Q2'] ? (
                  <p className="nofp-sub nofp-sub--flag">Latest published quarter: {provider.latest_label} (not in Q2 2026/27)</p>
                ) : null}
              </article>
            ))}
          </div>

          <section className="nofp-section" aria-labelledby="nofp-compare-overall-title">
            <h2 id="nofp-compare-overall-title">Overall published position</h2>
            <div className="nofp-table-wrap" tabIndex={0} role="region" aria-label="Overall published position comparison">
              <table className="nofp-table nofp-compare-table" id="nofp-compare-overall">
                <caption>
                  Published overall segment, average score, rank, likely range and financial override for each selected
                  trust, from its latest published quarter.
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Measure</th>
                    {providers.map((provider) => (
                      <th scope="col" key={provider.code}>
                        <Link to={`/nof/providers/${provider.code}`}>{provider.name}</Link>
                        <span className="nofp-sub">{provider.code}</span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <th scope="row">Latest published quarter</th>
                    {providers.map((provider) => (
                      <td key={provider.code}>
                        {provider.latest_label}
                        <span className="nofp-sub">published {formatPublishedDate(provider.latest.published)}</span>
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <th scope="row">Published segment</th>
                    {providers.map((provider) => (
                      <td key={provider.code}>
                        <SegmentBadge segment={provider.latest.segment} />
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <th scope="row">Average metric score</th>
                    {providers.map((provider) => (
                      <td key={provider.code}>
                        <b>{formatScore(provider.latest.average)}</b>
                        <span className="nofp-sub">likely range {provider.latest.likely_range ?? 'not published'}</span>
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <th scope="row">Published rank</th>
                    {providers.map((provider) => (
                      <td key={provider.code}>
                        <b>{provider.latest.rank ?? '—'}</b>
                        {provider.latest.likely_range_of_rank ? (
                          <span className="nofp-sub">rank range {provider.latest.likely_range_of_rank}</span>
                        ) : null}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <th scope="row">Unadjusted segment</th>
                    {providers.map((provider) => (
                      <td key={provider.code}>{provider.latest.unadjusted_segment ?? 'Not published'}</td>
                    ))}
                  </tr>
                  <tr>
                    <th scope="row">Financial override</th>
                    {providers.map((provider) => (
                      <td key={provider.code}>
                        {provider.latest.override === null ? 'Not published' : provider.latest.override ? 'Applied (1)' : 'Not applied (0)'}
                        {provider.latest.override && provider.latest.unadjusted_segment !== null ? (
                          <span className="nofp-sub">unadjusted segment {provider.latest.unadjusted_segment}</span>
                        ) : null}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <th scope="row">In financial deficit</th>
                    {providers.map((provider) => (
                      <td key={provider.code}>
                        {provider.latest.deficit === null ? 'Not published' : provider.latest.deficit ? 'Yes' : 'No'}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <th scope="row">Q1 → Q2 2026/27 movement</th>
                    {providers.map((provider) => {
                      const q1 = provider.history.find((entry) => entry.quarter === '2026-27-Q1');
                      const q2 = provider.history.find((entry) => entry.quarter === '2026-27-Q2');
                      if (!q1 || !q2) return <td key={provider.code}>Not in Q2 2026/27</td>;
                      const change =
                        q1.average !== null && q2.average !== null ? Math.round((q2.average - q1.average) * 10000) / 10000 : null;
                      return (
                        <td key={provider.code}>
                          Segment {q1.segment} → {q2.segment}
                          <span className="nofp-sub">
                            average {formatScore(q1.average)} → {formatScore(q2.average)} ({formatSigned(change)})
                          </span>
                        </td>
                      );
                    })}
                  </tr>
                  <tr>
                    <th scope="row">Published metric rows (latest quarter)</th>
                    {providers.map((provider) => {
                      const quarter = primaryQuarter(provider);
                      return (
                        <td key={provider.code}>
                          {quarter ? `${quarter.label}: ${quarter.rows.length} rows (${quarter.value_rows} values, ${quarter.rows.length - quarter.value_rows} score-only)` : 'Not published'}
                        </td>
                      );
                    })}
                  </tr>
                </tbody>
              </table>
            </div>
              <div className="csv-action">
                <CsvTableButton
                  tableId="nofp-compare-overall"
                  filename="nof-comparison-overall"
                  meta={{
                    source: 'NHS England Oversight Framework published league tables (latest published quarter per trust)',
                    period: 'Latest published quarter per trust (Q2 2026/27 unless marked)',
                    note: 'Exports exactly the comparison table shown. 2025/26 metric rules where shown; not 2026/27 rules.',
                  }}
                />
              </div>
          </section>

          <section className="nofp-section" aria-labelledby="nofp-compare-domains-title">
            <div className="nofp-section-head">
              <div>
                <p className="eyebrow">Domain scores and segments</p>
                <h2 id="nofp-compare-domains-title">Six domains side by side</h2>
              </div>
              <p className="nofp-note">
                Each cell shows the published domain score, the published domain segment and the published domain rank.
                Rank denominators come from the Q2 2026/27 domain rankings; a trust showing Q1 2026/27 is marked.
              </p>
            </div>
            <div className="nofp-table-wrap" tabIndex={0} role="region" aria-label="Domain comparison">
              <table className="nofp-table nofp-compare-table" id="nofp-compare-domain">
                <caption>Published domain scores, segments and ranks for each selected trust in its latest published quarter.</caption>
                <thead>
                  <tr>
                    <th scope="col">Domain</th>
                    {providers.map((provider) => (
                      <th scope="col" key={provider.code}>
                        {provider.code}
                        <span className="nofp-sub">{provider.latest_label}</span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {index.domains.current.map((domain) => (
                    <tr key={domain.key}>
                      <th scope="row">{domain.label}</th>
                      {providers.map((provider) => {
                        const entry = provider.latest.domains[domain.key];
                        if (!entry) return <td key={provider.code}>Not published</td>;
                        return (
                          <td key={provider.code}>
                            <b>{formatScore(entry.score)}</b>
                            <SegmentBadge segment={entry.segment} prefix="Segment" />
                            <span className="nofp-sub">
                              {entry.rank !== null ? `Published rank ${entry.rank}` : 'Rank not published'}
                              {provider.latest.quarter === '2026-27-Q2'
                                ? ''
                                : ` · ${shortQuarter(provider.latest_label)}`}
                            </span>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
              <div className="csv-action">
                <CsvTableButton
                  tableId="nofp-compare-domain"
                  filename="nof-comparison-domains"
                  meta={{
                    source: 'NHS England Oversight Framework published league tables (latest published quarter per trust)',
                    period: 'Latest published quarter per trust (Q2 2026/27 unless marked)',
                    note: 'Exports exactly the comparison table shown. 2025/26 metric rules where shown; not 2026/27 rules.',
                  }}
                />
              </div>
          </section>

          <section className="nofp-section" aria-labelledby="nofp-compare-metrics-title">
            <div className="nofp-section-head">
              <div>
                <p className="eyebrow">Every published metric</p>
                <h2 id="nofp-compare-metrics-title">Compare all published metrics</h2>
              </div>
              <p className="nofp-note">
                {showMetrics
                  ? `${metricUnion.length} metrics appear in at least one selected trust's latest published metric file.`
                  : 'The full metric comparison is hidden by default to keep the page quick. It lists every metric with no row cap.'}
              </p>
            </div>
            <p className="nofp-link-row">
              <button type="button" className="nofp-button nofp-button--secondary" aria-expanded={showMetrics} onClick={() => setShowMetrics((value) => !value)}>
                {showMetrics ? 'Hide metric comparison' : `Show all ${metricUnion.length} published metrics`}
              </button>
            </p>

            {showMetrics ? (
              <>
              <div className="nofp-table-wrap" tabIndex={0} role="region" aria-label="Metric comparison across selected trusts">
                <table className="nofp-table nofp-compare-table nofp-metric-compare" id="nofp-compare-metric">
                  <caption>
                    Every published metric for the selected trusts from each trust&apos;s latest published metric file
                    (Q2 2026/27 where published, otherwise Q1 2026/27). Values, scores and units are copied from the NHS
                    England files.
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">Metric</th>
                      {providers.map((provider) => (
                        <th scope="col" key={provider.code}>
                          {provider.code}
                          <span className="nofp-sub">{provider.latest_label}</span>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {metricUnion.map((metric) => (
                      <tr key={metric.key}>
                        <th scope="row" className="nofp-metric-compare-name">
                          {metric.description}
                          <span className="nofp-sub">
                            {metric.code ?? 'Score only'}
                            {metric.score_code ? ` · score ${metric.score_code}` : ''} · {metric.domain}
                          </span>
                        </th>
                        {providers.map((provider) => {
                          const quarter = primaryQuarter(provider);
                          const row = quarter?.rows.find((item) => metricKey(item) === metric.key);
                          if (!row) {
                            return (
                              <td key={provider.code}>
                                <span className="nofp-missing">Not published</span>
                              </td>
                            );
                          }
                          return (
                            <td key={provider.code}>
                              {row.value_published ? (
                                <b>{formatMetricValue(row.value, row.units || metric.units)}</b>
                              ) : (
                                <span className="nofp-missing">Score only</span>
                              )}
                              <span className="nofp-sub">score {formatScore(row.score)}</span>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="csv-action">
                <CsvTableButton
                  tableId="nofp-compare-metric"
                  filename="nof-comparison-metrics"
                  meta={{
                    source: 'NHS England Oversight Framework published league tables (latest published quarter per trust)',
                    period: 'Latest published quarter per trust (Q2 2026/27 unless marked)',
                    note: 'Exports exactly the comparison table shown. 2025/26 metric rules where shown; not 2026/27 rules.',
                  }}
                />
              </div>
              </>
            ) : null}
          </section>
        </>
      ) : null}

      {!anyLoading && uniqueSelected.length >= 2 && !ready && !failedSlot ? (
        <p className="nofp-status" role="status">
          Choose two or three trusts to compare.
        </p>
      ) : null}

      <SourceNote>
        Source: NHS England published NOF quarterly CSV extracts; see each trust&apos;s page for its league table row,
        data file and metadata link. Q1 → Q2 change is simple subtraction of the two published average scores, labelled as
        a change. <Link to="/nof/reference">Method and sources</Link> · <Link to="/nof/verification">Verification</Link>.
      </SourceNote>
    </NoFPage>
  );
}

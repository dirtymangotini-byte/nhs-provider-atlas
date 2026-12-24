import { CsvTableButton } from '../components/CsvButton';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  fetchNoFIndex,
  fetchNoFPublishedIndex,
  fetchNoFPublishedProvider,
  fetchNoFPublishedRankings,
  fetchTrustDomains,
} from '../api/client';
import type {
  NoFPublishedDerivationCheck,
  NoFPublishedDomainDef,
  NoFPublishedHistoryEntry,
  NoFPublishedMetric,
  NoFPublishedMetricValueRow,
  NoFPublishedProviderMetricQuarter,
  NoFPublishedSource,
} from '../api/types';
import { ExternalLink, RuleBlock, SegmentBadge, SegmentSwatch, SourceNote } from '../components/NoFPublishedBits';
import { NoFError, NoFLoading, NoFPage } from '../components/NoFPublishedNav';
import {
  compareAverageToAtlas,
  compareSegmentToAtlas,
  formatMetricValue,
  formatPublishedDate,
  formatScore,
  formatSigned,
  segmentColor,
  shortQuarter,
} from '../lib/nofPublished';

function metricRowKey(row: NoFPublishedMetricValueRow): string {
  return row.code ?? row.score_code ?? row.description;
}

function DomainMatrix({
  title,
  domains,
  quarters,
  note,
}: {
  title: string;
  domains: NoFPublishedDomainDef[];
  quarters: NoFPublishedHistoryEntry[];
  note: string;
}) {
  if (quarters.length === 0) return null;
  return (
    <div className="nofp-matrix-block">
      <h3 className="nofp-subhead">{title}</h3>
      <p className="nofp-note">{note}</p>
      <div className="nofp-table-wrap" tabIndex={0} role="region" aria-label={title}>
        <table className="nofp-table nofp-matrix" id="nofp-provider-matrix">
          <caption>{title}: published domain score with the published domain segment in brackets.</caption>
          <thead>
            <tr>
              <th scope="col">Domain</th>
              {quarters.map((quarter) => (
                <th scope="col" className="num" key={quarter.quarter}>
                  {shortQuarter(quarter.label)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {domains.map((domain) => (
              <tr key={domain.key}>
                <th scope="row">{domain.label}</th>
                {quarters.map((quarter) => {
                  const entry = quarter.domains[domain.key];
                  return (
                    <td className="num" key={quarter.quarter}>
                      {entry ? (
                        <>
                          <b>{formatScore(entry.score)}</b>
                          <span className="nofp-sub">Seg {entry.segment ?? '—'}</span>
                        </>
                      ) : (
                        '—'
                      )}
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
          tableId="nofp-provider-matrix"
          filename="nof-provider-domain-matrix"
          meta={{
            source: 'NHS England Oversight Framework published league tables',
            period: 'Latest published quarter for this trust',
            note: 'Published domain scores with published domain segments in brackets, exactly as shown.',
          }}
        />
      </div>
    </div>
  );
}

function MetricCard({
  row,
  meta,
  otherRow,
  otherLabel,
  check,
  primaryQuarter,
  primarySource,
}: {
  row: NoFPublishedMetricValueRow;
  meta: NoFPublishedMetric | undefined;
  otherRow: NoFPublishedMetricValueRow | null;
  otherLabel: string | null;
  check: NoFPublishedDerivationCheck | null;
  primaryQuarter: NoFPublishedProviderMetricQuarter;
  primarySource: NoFPublishedSource | undefined;
}) {
  const units = meta?.units ?? row.units;
  return (
    <article className="nofp-metric-card">
      <header className="nofp-metric-head">
        <div>
          <h4>{row.description}</h4>
          <p className="nofp-meta">
            {row.code ?? 'No base value code'}
            {row.score_code ? ` · score ${row.score_code}` : ''} · {row.domain}
            {row.sub_domain ? ` · ${row.sub_domain}` : ''}
            {row.reporting_date ? ` · reporting date ${row.reporting_date}` : ''}
          </p>
        </div>
      </header>

      <dl className="nofp-metric-stats">
        <div>
          <dt>Published value</dt>
          <dd>
            {row.value_published ? formatMetricValue(row.value, units) : 'Not published as a value'}
            {!row.value_published ? <span className="nofp-sub">Score only; no trust value is published for this measure.</span> : null}
          </dd>
        </div>
        <div>
          <dt>Published score</dt>
          <dd>{formatScore(row.score)}</dd>
        </div>
        <div>
          <dt>Published value rank</dt>
          <dd>
            {row.rank ?? 'Not published'}
            {row.rank ? <span className="nofp-sub">value rank in the published file</span> : null}
          </dd>
        </div>
        {otherLabel ? (
          <div>
            <dt>{otherLabel} value</dt>
            <dd>
              {otherRow ? (
                <>
                  {formatMetricValue(otherRow.value, otherRow.units || units)}
                  <span className="nofp-sub">score {formatScore(otherRow.score)}</span>
                </>
              ) : (
                'Not published in that quarter'
              )}
            </dd>
          </div>
        ) : null}
      </dl>

      {row.median !== null || row.lower_quartile !== null || row.upper_quartile !== null ? (
        <p className="nofp-fine">
          Published distribution across trusts: median {formatMetricValue(row.median, units)} · lower quartile{' '}
          {formatMetricValue(row.lower_quartile, units)} · upper quartile {formatMetricValue(row.upper_quartile, units)}.
        </p>
      ) : null}

      <RuleBlock rule={meta?.rule ?? null} compact />

      {check ? (
        <p className="nofp-derived-line">
          <strong>Atlas derivation check:</strong> derived {formatMetricValue(check.derived, units)} vs published{' '}
          {formatMetricValue(check.published, units)} ({check.reporting_date}). Difference {check.abs_diff.toFixed(6)}, tolerance{' '}
          {check.tolerance} · <b>{check.matched ? 'Matched' : 'Not matched'}</b>. Source dataset: {check.source_dataset}.
        </p>
      ) : null}

      <p className="nofp-source-line">
        Source:{' '}
        {primarySource ? (
          <a href={primarySource.url} target="_blank" rel="noreferrer">
            {primarySource.filename} ↗
          </a>
        ) : (
          'published data file'
        )}{' '}
        · <a href={primaryQuarter.metadata_url} target="_blank" rel="noreferrer">metadata and column definitions ↗</a> · published{' '}
        {formatPublishedDate(primaryQuarter.published)}.
      </p>
    </article>
  );
}

export function NoFProviderPage() {
  const params = useParams();
  const code = (params.code ?? '').toUpperCase();
  const indexQuery = useQuery({
    queryKey: ['nofp-index'],
    queryFn: fetchNoFPublishedIndex,
    staleTime: Infinity,
    retry: false,
  });
  const providerQuery = useQuery({
    queryKey: ['nofp-provider', code],
    queryFn: () => fetchNoFPublishedProvider(code),
    enabled: Boolean(code),
    staleTime: Infinity,
    retry: false,
  });
  const rankingsQuery = useQuery({
    queryKey: ['nofp-rankings'],
    queryFn: fetchNoFPublishedRankings,
    staleTime: Infinity,
    retry: false,
  });
  const atlasNofQuery = useQuery({
    queryKey: ['nof'],
    queryFn: fetchNoFIndex,
    staleTime: Infinity,
    retry: false,
  });
  const trustDomainsQuery = useQuery({
    queryKey: ['trust-domains', code],
    queryFn: () => fetchTrustDomains(code),
    enabled: Boolean(code),
    staleTime: Infinity,
    retry: false,
  });
  const [metricDomain, setMetricDomain] = useState('');
  const [metricSearch, setMetricSearch] = useState('');
  const [showOtherQuarter, setShowOtherQuarter] = useState(true);

  useEffect(() => {
    setMetricDomain('');
    setMetricSearch('');
  }, [code]);

  const index = indexQuery.data;
  const provider = providerQuery.data;

  const metricMetaByCode = useMemo(() => {
    const map = new Map<string, NoFPublishedMetric>();
    for (const metric of index?.metrics ?? []) map.set(metric.code, metric);
    return map;
  }, [index]);

  if (indexQuery.isPending || providerQuery.isPending) {
    return <NoFLoading label="Loading the trust's published NOF extract…" />;
  }
  if (!code || indexQuery.isError || providerQuery.isError || !index || !provider) {
    return (
      <NoFPage>
        <NoFError title={code ? `No published NOF file for ${code}.` : 'No trust code was given.'}>
          <p>
            Check the code in the <Link to="/nof/providers">provider directory</Link>. All 202 atlas trusts that appear in a
            published NOF league table have a page here.
          </p>
        </NoFError>
      </NoFPage>
    );
  }

  const meta = index.providers.find((item) => item.code === provider.code);
  const latest = provider.latest;
  const isLatestQ2 = latest.quarter === '2026-27-Q2';
  const latestQuarterMeta = index.quarters.find((quarter) => quarter.quarter === latest.quarter);
  const rankedCount = isLatestQ2 ? index.counts.current_providers : latestQuarterMeta?.providers ?? null;
  const currentDomains = index.domains.current
    .map((domain) => latest.domains[domain.key])
    .filter((entry): entry is NonNullable<typeof entry> => Boolean(entry));

  const primaryKey = provider.metrics['2026-27-Q2'] ? '2026-27-Q2' : provider.metrics['2026-27-Q1'] ? '2026-27-Q1' : null;
  const primaryQuarter = primaryKey ? provider.metrics[primaryKey] : undefined;
  const otherKey = primaryKey === '2026-27-Q2' && provider.metrics['2026-27-Q1'] ? '2026-27-Q1' : null;
  const otherQuarter = otherKey ? provider.metrics[otherKey] : undefined;
  const otherLookup = new Map((otherQuarter?.rows ?? []).map((row) => [metricRowKey(row), row]));
  const primaryRows = primaryQuarter?.rows ?? [];
  const domainsPresent = [...new Set(primaryRows.map((row) => row.domain))];
  const needle = metricSearch.trim().toLowerCase();
  const filteredMetricRows = primaryRows.filter((row) => {
    if (metricDomain && row.domain !== metricDomain) return false;
    if (!needle) return true;
    return (
      row.description.toLowerCase().includes(needle) ||
      (row.code ?? '').toLowerCase().includes(needle) ||
      (row.score_code ?? '').toLowerCase().includes(needle) ||
      row.domain.toLowerCase().includes(needle)
    );
  });
  const derivationCheck = primaryKey ? provider.derivation_check[primaryKey] ?? {} : {};
  const primarySource = primaryKey
    ? index.sources.find((source) => source.quarter === primaryKey && source.kind === 'data' && source.provider_type === provider.type)
    : undefined;

  const atlas = trustDomainsQuery.data;
  const atlasNof = atlasNofQuery.data;
  const q1History = provider.history.find((entry) => entry.quarter === '2026-27-Q1');
  const q1PublishedAverage = q1History?.average ?? null;
  const segmentRecordCheck = compareSegmentToAtlas(
    'Q1 2026/27 published segment: NHS England vs atlas record',
    q1History?.segment ?? null,
    atlas?.published_segment ?? null,
    'Match means the atlas layer recorded the same published Q1 2026/27 segment as NHS England.',
  );
  const segmentCalcCheck = compareSegmentToAtlas(
    'Atlas arithmetic segment vs published Q1 2026/27',
    q1History?.segment ?? null,
    atlas?.computed_segment ?? null,
    'Atlas arithmetic on the metrics it scores, compared with the published Q1 2026/27 segment. The atlas scores fewer metrics than NHS England, so a difference can come from coverage.',
  );
  const averageCheck = compareAverageToAtlas(
    q1PublishedAverage,
    atlas?.average ?? null,
    atlas?.scored_metrics ?? null,
    index.counts.current_score_codes,
  );
  const atlasChecks = [segmentRecordCheck, segmentCalcCheck, averageCheck];

  const checkQuarter = provider.derivation_check['2026-27-Q2']
    ? '2026-27-Q2'
    : provider.derivation_check['2026-27-Q1']
      ? '2026-27-Q1'
      : null;
  const derivationRows = checkQuarter ? Object.values(provider.derivation_check[checkQuarter]) : [];

  const priorQuarters = provider.history.filter((entry) => entry.quarter.startsWith('2025-26'));
  const currentQuarters = provider.history.filter((entry) => entry.quarter.startsWith('2026-27'));
  const movement = meta?.q1_to_q2 ?? null;

  return (
    <NoFPage className="nofp-provider-page">
      <Link to="/nof/providers" className="back">
        ← All providers
      </Link>
      <header className="nofp-header">
        <p className="eyebrow">
          NOF provider · Published {latest.label} · {formatPublishedDate(latest.published)}
        </p>
        <h1 className="display nofp-provider-name">{provider.name}</h1>
        <p className="nofp-meta-line">
          {provider.code} · {provider.type_label}
          {provider.published_trust_subtype ? ` (${provider.published_trust_subtype})` : ''} ·{' '}
          {provider.region ?? 'Region not held'} · {provider.icb_name ?? 'ICB not held in any source'}
        </p>
        {provider.name_history.length > 0 && (
          <p className="nofp-note">
            Published names in earlier quarters: {provider.name_history.map((item) => `${item.label}: ${item.name}`).join('; ')}.
          </p>
        )}
        {provider.notes.map((note) => (
          <p className="nofp-alert" key={note}>
            {note}
          </p>
        ))}
      </header>

      <section className="nofp-hero" aria-label="Published overall position">
        <div className="nofp-hero-card nofp-hero-card--segment">
          <span className="nofp-hero-label">Published segment · {latest.label}</span>
          <div className="nofp-hero-segment">
            <span className="nofp-hero-number" style={{ color: segmentColor(latest.segment) }}>
              {latest.segment ?? '—'}
            </span>
            <span className="nofp-hero-of">of 4</span>
          </div>
          <SegmentSwatch segment={latest.segment} />
          <p className="nofp-fine">Segment 1 is best. Fixed {index.thresholds.current.year} average-score thresholds.</p>
          <p className="nofp-fine">
            {latest.override
              ? `Financial override applied: unadjusted segment ${latest.unadjusted_segment ?? '—'}${
                  latest.unadjusted_segment === 3 ? ' (already 3, so the published segment stays 3)' : ''
                }.`
              : 'No financial override applied.'}
          </p>
        </div>

        <div className="nofp-hero-card">
          <span className="nofp-hero-label">Average metric score</span>
          <div className="nofp-hero-big">{formatScore(latest.average)}</div>
          <p className="nofp-fine">
            Likely range {latest.likely_range ?? 'not published'}.
            <br />
            Published rank <b>{latest.rank ?? '—'}</b>
            {rankedCount ? ` of ${rankedCount}` : ''}
            {latest.likely_range_of_rank ? ` · rank range ${latest.likely_range_of_rank}` : ''}.
          </p>
          {movement && isLatestQ2 ? (
            <p className={`nofp-fine ${movement.segment_change === 0 ? '' : 'nofp-move-line'}`}>
              Q1 2026/27 → Q2 2026/27: segment {movement.from_segment} → {movement.to_segment} · average {formatScore(movement.from_average)} →{' '}
              {formatScore(movement.to_average)} ({formatSigned(movement.average_change)}) · rank {movement.from_rank ?? '—'} →{' '}
              {movement.to_rank ?? '—'}.
            </p>
          ) : null}
        </div>

        <div className="nofp-hero-card">
          <span className="nofp-hero-label">Financial position flag</span>
          <dl className="nofp-hero-dl">
            <div>
              <dt>In financial deficit</dt>
              <dd>{latest.deficit === null ? 'Not published' : latest.deficit ? 'Yes' : 'No'}</dd>
            </div>
            <div>
              <dt>Unadjusted segment</dt>
              <dd>{latest.unadjusted_segment ?? 'Not published'}</dd>
            </div>
            <div>
              <dt>Override flag</dt>
              <dd>{latest.override === null ? 'Not published' : latest.override ? 'Applied (1)' : 'Not applied (0)'}</dd>
            </div>
          </dl>
          <p className="nofp-fine">
            A trust in financial deficit cannot be placed in segment 1 or 2; the published adjusted segment is capped at 3.
            Source: <a href={latest.league_source_url} target="_blank" rel="noreferrer">league table row ↗</a>.
          </p>
        </div>
      </section>

      <p className="nofp-link-row">
        <Link to={`/nof/compare?a=${provider.code}`} className="nofp-button">
          Compare this trust with another →
        </Link>
        <Link to={`/trusts/${provider.code}/domains`} className="nofp-text-link">
          Open the atlas&apos;s independently derived NOF layer
        </Link>
        <Link to={`/nof/rankings?tab=overall&segment=${latest.segment ?? ''}`} className="nofp-text-link">
          All trusts in segment {latest.segment ?? '—'}
        </Link>
      </p>

      <section className="nofp-panel" aria-label="ICB and location source">
        <p className="eyebrow">ICB and location source</p>
        {provider.icb ? (
          <>
            <p>
              <strong>ICB:</strong> {provider.icb_name} ({provider.icb}). Source: {provider.icb_source_label ?? 'not recorded'}
              {provider.icb_source_url ? (
                <>
                  {' '}
                  · <ExternalLink href={provider.icb_source_url}>{provider.icb_source_url}</ExternalLink>
                </>
              ) : null}
              {provider.icb_source_fetched ? ` · fetched ${formatPublishedDate(provider.icb_source_fetched)}` : ''}.
            </p>
            {provider.icb_source_sha256 ? (
              <p className="nofp-fine">
                Source file SHA-256: <code className="nofp-sha">{provider.icb_source_sha256}</code>
              </p>
            ) : null}
          </>
        ) : (
          <p>
            <strong>ICB:</strong> not held in any source.
          </p>
        )}
        <p>
          <strong>Postcode and town:</strong> {provider.postcode ?? 'not held'}
          {provider.town ? ` (${provider.town})` : ''} · source:{' '}
          {provider.location_source_label ?? (provider.postcode ? 'Atlas directory' : 'not held')}.
          {provider.lat !== null && provider.lon !== null
            ? provider.location_source === 'ods_care_trusts_ect_postcode'
              ? ' Map position uses the published ODS postcode geocoded with postcodes.io to a postcode centroid.'
              : ' Map position uses atlas directory postcode coordinates.'
            : ' No coordinates are held, so this trust is not on the map.'}
        </p>
        <p className="nofp-fine">
          ICB for {index.data_quality.icb_source_counts?.atlas_directory ?? 199} atlas trusts comes from the atlas directory,
          built from the NHS England ODS trust reference report (etr). ICB for{' '}
          {(index.data_quality.icb_fallback_codes ?? []).join(', ') || 'any other trust'} comes from the separate NHS England
          ODS care trusts report (ect), recorded in its own source file with URL and SHA-256. The ODS ect report gives
          postcode and town but no coordinates; the published postcodes are geocoded with postcodes.io to a postcode centroid.
          The NOF published CSVs do not publish ICB. No ICB or map position is inferred where a source is silent.
        </p>
      </section>

      <section className="nofp-section" aria-labelledby="nofp-domains-title">
        <div className="nofp-section-head">
          <div>
            <p className="eyebrow">Domain scores · {latest.label}</p>
            <h2 id="nofp-domains-title">Six published domains</h2>
          </div>
          <p className="nofp-note">
            Domain scores run 1 to 4 (lower is better). Each domain&apos;s score is the published average of its metric
            scores, and the domain segment is the published band for that score. 2026/27 uses six domains; 2025/26 used five
            different domains, so do not compare across the change.
          </p>
        </div>
        <div className="nofp-domain-grid">
          {currentDomains.map((domain) => {
            const domainRanking = isLatestQ2 ? rankingsQuery.data?.domains[domain.key] : undefined;
            const meterWidth =
              domain.score === null ? 0 : Math.max(2, Math.min(100, ((domain.score - 1) / 3) * 100));
            return (
              <article className="nofp-domain-card" key={domain.key}>
                <div className="nofp-domain-head">
                  <h3>{domain.label}</h3>
                  <SegmentBadge segment={domain.segment} />
                </div>
                <div className="nofp-domain-score-row">
                  <b>{formatScore(domain.score)}</b>
                  <span className="nofp-fine">score (1 to 4)</span>
                </div>
                <div className="nofp-meter" aria-hidden="true">
                  <span style={{ width: `${meterWidth}%`, background: segmentColor(domain.segment) }} />
                </div>
                <p className="nofp-fine">
                  {domain.rank !== null ? `Published rank ${domain.rank}${domainRanking?.ranked ? ` of ${domainRanking.ranked}` : ''} · ` : ''}
                  Score code {domain.score_code} · segment code {domain.segment_code}
                </p>
              </article>
            );
          })}
        </div>
        <p className="nofp-note">
          Access and effectiveness domain scores are published for fewer than 201 trusts in Q2 2026/27:
          access {rankingsQuery.data?.domains.access?.ranked ?? '—'} ranked trusts and effectiveness{' '}
          {rankingsQuery.data?.domains.effectiveness?.ranked ?? '—'}. Trusts without a published domain score are not
          ranked and not shown as zero. <Link to="/nof/rankings?tab=domain">Rank every trust by domain →</Link>
        </p>
      </section>

      <section className="nofp-section" aria-labelledby="nofp-history-title">
        <div className="nofp-section-head">
          <div>
            <p className="eyebrow">Time series · six published quarters</p>
            <h2 id="nofp-history-title">Movement in average score, segment and rank</h2>
          </div>
          <p className="nofp-note">
            Six published quarters from Q1 2025/26 to Q2 2026/27 for {provider.name}. 2025/26 used quartile segments; 2026/27
            uses fixed thresholds. Q1 2026/27 in the Q2 file matches the Q1 file exactly (0 differences in 13,716 rows).
          </p>
        </div>

        <div className="nofp-bars" role="img" aria-label={`Published average metric score by quarter for ${provider.name}`}>
          {provider.history.map((entry) => {
            const height = entry.average === null ? 0 : Math.max(3, Math.min(100, ((entry.average - 1) / 3) * 100));
            return (
              <div className="nofp-bar-col" key={entry.quarter}>
                <span className="nofp-bar-value">{formatScore(entry.average)}</span>
                <div className="nofp-bar-track">
                  <span style={{ height: `${height}%`, background: segmentColor(entry.segment) }} />
                </div>
                <SegmentBadge segment={entry.segment} prefix="S" />
                <span className="nofp-bar-q">{shortQuarter(entry.label)}</span>
                <span className="nofp-sub">rank {entry.rank ?? '—'}</span>
              </div>
            );
          })}
        </div>
        <p className="nofp-note">
          Bar height is the published average metric score on the 1 to 4 scale; colour is the published segment. Lower is
          better.
        </p>

        <div className="nofp-table-wrap" tabIndex={0} role="region" aria-label="Published NOF history table">
          <table className="nofp-table" id="nofp-provider-history">
            <caption>
              Published average metric score, segment, rank and override for {provider.name} in each of the six published
              quarters. Values are copied from each quarter&apos;s NHS England league table.
            </caption>
            <thead>
              <tr>
                <th scope="col">Quarter</th>
                <th scope="col">Published</th>
                <th scope="col">Segment</th>
                <th scope="col" className="num">Average</th>
                <th scope="col" className="num">Rank</th>
                <th scope="col">Unadjusted segment</th>
                <th scope="col">Financial override</th>
              </tr>
            </thead>
            <tbody>
              {provider.history.map((entry) => (
                <tr key={entry.quarter}>
                  <th scope="row">{entry.label}</th>
                  <td>{formatPublishedDate(entry.published)}</td>
                  <td>
                    <SegmentBadge segment={entry.segment} />
                  </td>
                  <td className="num">
                    <b>{formatScore(entry.average)}</b>
                    {entry.likely_range ? <span className="nofp-sub">likely {entry.likely_range}</span> : null}
                  </td>
                  <td className="num">
                    {entry.rank ?? '—'}
                    {entry.likely_range_of_rank ? <span className="nofp-sub">range {entry.likely_range_of_rank}</span> : null}
                  </td>
                  <td>{entry.unadjusted_segment ?? '—'}</td>
                  <td>{entry.override === null ? '—' : entry.override ? 'Applied (1)' : 'Not applied (0)'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="csv-action">
          <CsvTableButton
            tableId="nofp-provider-history"
            filename={`nof-${provider.code}-published-history`}
            meta={{
              source: 'NHS England Oversight Framework published league tables, six quarters',
              period: 'Q1 2025/26 to Q2 2026/27 (published dates shown per row)',
              note: 'Published average metric score, segment, rank, unadjusted segment and financial override, exactly as shown. 2025/26 metric rules where shown; not 2026/27 rules.',
            }}
          />
        </div>

        <div className="nofp-matrix-grid">
          <DomainMatrix
            title="2025/26 domain scores (five domains)"
            domains={index.domains.prior}
            quarters={priorQuarters}
            note="Q1 to Q4 2025/26, published quartile model. Cells show the published domain score and segment."
          />
          <DomainMatrix
            title="2026/27 domain scores (six domains)"
            domains={index.domains.current}
            quarters={currentQuarters}
            note="Q1 and Q2 2026/27, fixed thresholds. Effectiveness and experience are separate domains from 2026/27."
          />
        </div>
      </section>

      <section className="nofp-section" aria-labelledby="nofp-metrics-title">
        <div className="nofp-section-head">
          <div>
            <p className="eyebrow">Published metrics · {primaryQuarter?.label ?? latest.label}</p>
            <h2 id="nofp-metrics-title">Every published metric, with value, score, threshold and source</h2>
          </div>
          <p className="nofp-note">
            {primaryQuarter
              ? `${primaryQuarter.label} data file for ${provider.type_label.toLowerCase()}: ${primaryRows.length} metric rows, of which ${primaryRows.filter((row) => row.value_published).length} publish a trust value and ${primaryRows.filter((row) => !row.value_published).length} publish a score only.`
              : 'No Q1 or Q2 2026/27 metric file is available for this trust.'}
            {primaryRows.length === 0 ? ' Nothing is shown as zero.' : ''}
          </p>
        </div>

        <p className="nofp-alert">
          <strong>Scoring rules here are 2025/26, not 2026/27.</strong> Every rule block below is from the NHS Oversight Framework
          technical metric specification document – 2025/26. No 2026/27 technical metric specification was found as of 20
          December 2026.
        </p>

        <div className="nofp-controls">
          <div className="nofp-controls-row">
            <div className="nofp-field nofp-field--search">
              <label htmlFor="nofp-metric-search">Search this trust&apos;s metrics</label>
              <input
                id="nofp-metric-search"
                type="search"
                value={metricSearch}
                onChange={(event) => setMetricSearch(event.target.value)}
                placeholder="Metric name or code"
              />
            </div>
            <div className="nofp-field">
              <label htmlFor="nofp-metric-domain">Domain</label>
              <select id="nofp-metric-domain" value={metricDomain} onChange={(event) => setMetricDomain(event.target.value)}>
                <option value="">All domains</option>
                {domainsPresent.map((domain) => (
                  <option key={domain} value={domain}>
                    {domain}
                  </option>
                ))}
              </select>
            </div>
            {otherQuarter ? (
              <label className="nofp-check nofp-check--inline" htmlFor="nofp-show-other">
                <input
                  id="nofp-show-other"
                  type="checkbox"
                  checked={showOtherQuarter}
                  onChange={(event) => setShowOtherQuarter(event.target.checked)}
                />
                Show {otherQuarter.label} comparison
              </label>
            ) : null}
          </div>
          <p className="nofp-status" role="status">
            Showing {filteredMetricRows.length} of {primaryRows.length} metric rows.{' '}
            {otherQuarter && showOtherQuarter
              ? `${otherQuarter.label} values come from the ${otherQuarter.label} published file.`
              : ''}
          </p>
        </div>

        {filteredMetricRows.length === 0 ? (
          <div className="nofp-panel nofp-empty">
            <h2>No metric matches this search.</h2>
            <p>Clear the search or domain filter to see all {primaryRows.length} published metric rows.</p>
          </div>
        ) : primaryQuarter ? (
          <div className="nofp-metric-list">
            {filteredMetricRows.map((row) => {
              const metaEntry = (row.code ? metricMetaByCode.get(row.code) : undefined) ?? (row.score_code ? metricMetaByCode.get(row.score_code) : undefined);
              const check = (row.score_code ? derivationCheck[row.score_code] : undefined) ?? (row.code ? derivationCheck[row.code] : undefined) ?? null;
              return (
                <MetricCard
                  key={`${row.code ?? ''}|${row.score_code ?? ''}|${row.description}`}
                  row={row}
                  meta={metaEntry}
                  otherRow={otherQuarter && showOtherQuarter ? otherLookup.get(metricRowKey(row)) ?? null : null}
                  otherLabel={otherQuarter && showOtherQuarter ? otherQuarter.label : null}
                  check={check}
                  primaryQuarter={primaryQuarter}
                  primarySource={primarySource}
                />
              );
            })}
          </div>
        ) : (
          <p className="nofp-note">No published metric rows are held for this trust.</p>
        )}
        <p className="nofp-note">
          Thresholds shown are verified rules from the 2025/26 technical metric specification, labelled 2025/26 and not
          presented as 2026/27 rules. No 2026/27 technical metric specification was found as of 20 December 2026. Where no rule
          was verified, the threshold is shown as not published. <Link to="/nof/reference">Full metric reference and sources →</Link>
        </p>
      </section>

      <section className="nofp-section" aria-labelledby="nofp-derived-title">
        <div className="nofp-section-head">
          <div>
            <p className="eyebrow">Published vs independently derived</p>
            <h2 id="nofp-derived-title">Does the atlas agree with NHS England?</h2>
          </div>
          <p className="nofp-note">
            NHS England&apos;s published figures sit beside the atlas&apos;s own NOF layer. The atlas layer is generated
            separately from a limited set of measures; it is not a replacement for the published extract.
          </p>
        </div>

        <div className="nofp-compare-grid">
          <div className="nofp-panel">
            <h3>NHS England published position</h3>
            <dl className="nofp-kv">
              <div>
                <dt>Quarter</dt>
                <dd>{latest.label} (published {formatPublishedDate(latest.published)})</dd>
              </div>
              <div>
                <dt>Segment</dt>
                <dd>
                  <SegmentBadge segment={latest.segment} /> (unadjusted {latest.unadjusted_segment ?? '—'})
                </dd>
              </div>
              <div>
                <dt>Average score</dt>
                <dd>{formatScore(latest.average)}</dd>
              </div>
              <div>
                <dt>Rank</dt>
                <dd>{latest.rank ?? '—'}{rankedCount ? ` of ${rankedCount}` : ''}</dd>
              </div>
              <div>
                <dt>Metric rows</dt>
                <dd>
                  {primaryRows.length} rows ({primaryRows.filter((row) => row.value_published).length} values,{' '}
                  {primaryRows.filter((row) => !row.value_published).length} score-only)
                </dd>
              </div>
            </dl>
          </div>

          <div className="nofp-panel">
            <h3>Atlas independently derived NOF layer</h3>
            {atlas ? (
              <dl className="nofp-kv">
                <div>
                  <dt>Quarter of atlas layer</dt>
                  <dd>Q1 2026/27 published segment; atlas arithmetic on its own scored metrics</dd>
                </div>
                <div>
                  <dt>Published segment recorded in atlas</dt>
                  <dd>{atlas.published_segment === null || atlas.published_segment === undefined ? 'Not held' : `Segment ${atlas.published_segment}`}</dd>
                </div>
                <div>
                  <dt>Atlas arithmetic segment</dt>
                  <dd>{atlas.computed_segment === null || atlas.computed_segment === undefined ? 'Not held' : `Segment ${atlas.computed_segment}`}</dd>
                </div>
                <div>
                  <dt>Atlas average</dt>
                  <dd>{formatScore(atlas.average)} from {atlas.scored_metrics} scored metrics</dd>
                </div>
                <div>
                  <dt>Financial override</dt>
                  <dd>{atlas.capped ? `Held at segment ${atlas.financial_override.cap}` : 'Not applied'}</dd>
                </div>
              </dl>
            ) : trustDomainsQuery.isPending ? (
              <p className="nofp-note">Loading the existing atlas NOF layer…</p>
            ) : (
              <p className="nofp-note">
                The independently derived atlas NOF file for {provider.code} is not available in this build, or this trust has
                no scored metric in the atlas layer. The pipeline derivation check below is still shown where the pipeline
                made a like-for-like comparison.
              </p>
            )}
            {atlasNof ? (
              <p className="nofp-fine">
                Atlas NOF layer coverage: {atlasNof.coverage.nof} NOF measures in the registry, {atlasNof.coverage.nof_held} held,{' '}
                {atlasNof.coverage.scored_metrics} tagged scoring, {atlasNof.coverage.trusts_scored} of {atlasNof.coverage.trusts}{' '}
                trusts scored. <Link to="/metrics">How the atlas scores are built</Link>.
              </p>
            ) : null}
          </div>
        </div>

        <div className="nofp-table-wrap" tabIndex={0} role="region" aria-label="Match checks between published NOF and the atlas layer">
          <table className="nofp-table nofp-checks" id="nofp-provider-checks">
            <caption>
              Does the atlas layer match the NHS England published value? A match means the two values agree on their own
              coverage; a not-like-for-like result means the coverage differs.
            </caption>
            <thead>
              <tr>
                <th scope="col">Check</th>
                <th scope="col">NHS England published</th>
                <th scope="col">Atlas derived</th>
                <th scope="col">Verdict and reason</th>
              </tr>
            </thead>
            <tbody>
              {atlasChecks.map((check) => (
                <tr key={check.label}>
                  <th scope="row">{check.label}</th>
                  <td>{check.published}</td>
                  <td>{check.derived}</td>
                  <td>
                    <span className={`nofp-verdict nofp-verdict--${check.verdict.toLowerCase().replace(/[^a-z]+/g, '-')}`}>{check.verdict}</span>
                    <span className="nofp-sub">{check.note}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="csv-action">
          <CsvTableButton
            tableId="nofp-provider-checks"
            filename={`nof-${provider.code}-atlas-checks`}
            meta={{
              source: 'NHS England Oversight Framework published league tables; atlas derived layer',
              period: 'Latest published quarter for this trust',
              note: 'Match checks between published NOF and the atlas layer, exactly as shown.',
            }}
          />
        </div>

        <h3 className="nofp-subhead">Like-for-like pipeline derivation check ({checkQuarter ?? 'none'})</h3>
        {derivationRows.length === 0 ? (
          <p className="nofp-note">
            No like-for-like derivation comparison was run for {provider.code} in Q1 or Q2 2026/27. The pipeline registry
            derived and matched 3 of 154 published codes across 621 trust-quarter rows in total. <Link to="/nof/verification">See the full verification record →</Link>
          </p>
        ) : (
          <>
            <div className="nofp-table-wrap" tabIndex={0} role="region" aria-label="Pipeline derivation check for this trust">
              <table className="nofp-table" id="nofp-provider-derivation">
                <caption>
                  Pipeline derived values compared with NHS England published values for the same trust and period. Only
                  metrics with both values appear here.
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Metric</th>
                    <th scope="col">Reporting date</th>
                    <th scope="col" className="num">Published</th>
                    <th scope="col" className="num">Derived</th>
                    <th scope="col" className="num">Absolute difference</th>
                    <th scope="col" className="num">Tolerance</th>
                    <th scope="col">Result</th>
                  </tr>
                </thead>
                <tbody>
                  {derivationRows.map((row) => (
                    <tr key={row.metric_id}>
                      <th scope="row">
                        {row.metric_id}
                        <span className="nofp-sub">{row.source_dataset}</span>
                      </th>
                      <td>{row.reporting_date}</td>
                      <td className="num">{row.published}</td>
                      <td className="num">{row.derived.toFixed(6)}</td>
                      <td className="num">{row.abs_diff.toFixed(6)}</td>
                      <td className="num">{row.tolerance}</td>
                      <td>
                        <span className={`nofp-verdict nofp-verdict--${row.matched ? 'match' : 'mismatch'}`}>{row.matched ? 'Matched' : 'Not matched'}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="csv-action">
              <CsvTableButton
                tableId="nofp-provider-derivation"
                filename={`nof-${provider.code}-derivation-check`}
                meta={{
                  source: 'NHS England Oversight Framework published league tables; atlas pipeline derived values',
                  period: 'Same trust and period rows with both values',
                  note: 'Like-for-like pipeline derivation check, exactly as shown.',
                }}
              />
            </div>
            <p className="nofp-note">
              Across all trusts the pipeline reports 621 of 621 compared rows matched for OF0001, OF0005 and OF0020, with a
              maximum absolute difference of 0.005044. The other 151 published codes are not verified:{' '}
              <Link to="/nof/verification">what that means →</Link>
            </p>
          </>
        )}
      </section>

      <SourceNote>
        Source: NHS England published NOF quarterly CSV extracts, {latest.label} published {formatPublishedDate(latest.published)};{' '}
        <a href={latest.metadata_url} target="_blank" rel="noreferrer">metadata file ↗</a> ·{' '}
        <a href={latest.league_source_url} target="_blank" rel="noreferrer">league table source ↗</a>. Atlas derived values come
        from the existing atlas NOF layer and the pipeline derivation check; they are kept separate from the published extract.{' '}
        <Link to="/nof/reference">Method and sources</Link> · <Link to="/nof/verification">Verification</Link>.
      </SourceNote>
    </NoFPage>
  );
}

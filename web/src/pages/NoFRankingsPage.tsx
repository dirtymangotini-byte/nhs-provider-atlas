import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { fetchNoFPublishedIndex, fetchNoFPublishedRankings } from '../api/client';
import type {
  NoFPublishedDomainRow,
  NoFPublishedMetricRankRow,
  NoFPublishedMetricRanking,
  NoFPublishedProviderMeta,
} from '../api/types';
import { CsvTableButton } from '../components/CsvButton';
import { RuleBlock, SegmentBadge, SourceNote } from '../components/NoFPublishedBits';
import { NoFError, NoFLoading, NoFPage } from '../components/NoFPublishedNav';
import {
  applyFilters,
  buildBreakdown,
  filterFieldLabel,
  filterOptions,
  filterValueLabel,
  formatCompactValue,
  formatMetricValue,
  formatPublishedDate,
  formatScore,
  formatSigned,
  icbSourceSummary,
  metricValueForMeasure,
  providerMap,
  type ActiveFilter,
  type BreakdownRow,
  type FilterField,
} from '../lib/nofPublished';

type RankingsTab = 'overall' | 'domain' | 'metric';

const EMPTY_DOMAIN_ROWS: NoFPublishedDomainRow[] = [];
const EMPTY_METRIC_ROWS: NoFPublishedMetricRankRow[] = [];

function deltaClass(direction: string | undefined): string {
  if (direction === 'improved') return 'nofp-delta nofp-delta--improved';
  if (direction === 'worsened') return 'nofp-delta nofp-delta--worsened';
  return 'nofp-delta';
}

function TrustCell({ meta, code }: { meta: NoFPublishedProviderMeta | undefined; code: string }) {
  return (
    <th scope="row" className="nofp-trust-cell">
      <Link to={`/nof/providers/${code}`} className="nofp-trust-link">
        {meta?.name ?? code}
      </Link>
      <span className="nofp-sub">
        {code}
        {meta ? ` · ${meta.type_label}` : ''}
      </span>
      <span className="nofp-sub">
        {meta?.region ?? 'Region not held'} · {meta?.icb_name ?? 'ICB not held in any source'}
        {meta?.icb_source === 'ods_care_trusts_ect' ? ' · ICB source: ODS care trusts report (ect)' : ''}
      </span>
      {meta && !meta.in_latest ? <span className="nofp-sub nofp-sub--flag">Latest published: {meta.latest_label} (not in Q2)</span> : null}
    </th>
  );
}

function BreakdownTable({
  rows,
  mode,
  showSegments,
  valueLabel,
  meanLabel,
  formatValue,
  caption,
}: {
  rows: BreakdownRow[];
  mode: 'region' | 'icb';
  showSegments: boolean;
  valueLabel: string;
  meanLabel: string;
  formatValue: (value: number | null) => string;
  caption: string;
}) {
  if (rows.length === 0) {
    return <p className="nofp-note">No trust is available for this breakdown.</p>;
  }
  return (
    <div className="nofp-table-wrap" tabIndex={0} role="region" aria-label={`Breakdown by ${mode}`}>
      <table className="nofp-table nofp-breakdown-table" id={`nofp-breakdown-${mode}`}>
        <caption>{caption}</caption>
        <thead>
          <tr>
            <th scope="col">{mode === 'region' ? 'Region' : 'ICB (region)'}</th>
            <th scope="col" className="num">{showSegments ? 'Trusts' : 'Trusts with data'}</th>
            {showSegments && [1, 2, 3, 4].map((segment) => <th scope="col" className="num" key={segment}>Seg {segment}</th>)}
            <th scope="col" className="num">{meanLabel}</th>
            <th scope="col" className="num">{showSegments ? `${valueLabel} range` : valueLabel}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key}>
              <th scope="row">
                {row.label}
                {row.sublabel ? <span className="nofp-sub">{row.sublabel}</span> : null}
              </th>
              <td className="num" data-label={showSegments ? 'Trusts' : 'With data'}>
                {showSegments ? row.count : row.withValue}
              </td>
              {showSegments &&
                [1, 2, 3, 4].map((segment) => (
                  <td className="num" key={segment} data-label={`Seg ${segment}`}>
                    {row.segments[segment] ?? 0}
                  </td>
                ))}
              <td className="num" data-label={meanLabel}>
                <b>{formatValue(row.mean)}</b>
              </td>
              <td className="num" data-label={showSegments ? `${valueLabel} range` : valueLabel}>
                {showSegments
                  ? row.min !== null && row.max !== null
                    ? `${formatValue(row.min)} to ${formatValue(row.max)}`
                    : '—'
                  : `${formatValue(row.min)} to ${formatValue(row.max)}`}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="csv-action">
        <CsvTableButton
          tableId={`nofp-breakdown-${mode}`}
          filename={`nof-rankings-breakdown-${mode}`}
          meta={{
            source: 'NHS England Oversight Framework published league tables',
            period: 'Latest published quarter (Q2 2026/27)',
            note: caption,
          }}
        />
      </div>
    </div>
  );
}

export function NoFRankingsPage() {
  const { data: index, isPending: indexPending, isError: indexError } = useQuery({
    queryKey: ['nofp-index'],
    queryFn: fetchNoFPublishedIndex,
    staleTime: Infinity,
    retry: false,
  });
  const { data: rankings, isPending: rankingsPending, isError: rankingsError } = useQuery({
    queryKey: ['nofp-rankings'],
    queryFn: fetchNoFPublishedRankings,
    staleTime: Infinity,
    retry: false,
  });
  const [params, setParams] = useSearchParams();

  const tabParam = params.get('tab');
  const tab: RankingsTab = tabParam === 'domain' || tabParam === 'metric' ? tabParam : 'overall';
  const requestedDomain = params.get('domain');
  const domainKey = requestedDomain && rankings?.domains[requestedDomain] ? requestedDomain : 'access';
  const requestedMetric = params.get('metric');

  const metrics = rankings?.metrics ?? [];
  const metric: NoFPublishedMetricRanking | undefined =
    metrics.find((item) => item.key === requestedMetric) ??
    metrics.find((item) => item.key === 'OF2001') ??
    metrics[0];

  const providers = useMemo(() => (index ? providerMap(index) : new Map<string, NoFPublishedProviderMeta>()), [index]);

  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState<ActiveFilter[]>(() => {
    const initialSegment = params.get('segment');
    return initialSegment && ['1', '2', '3', '4'].includes(initialSegment)
      ? [{ field: 'overall_segment', value: initialSegment }]
      : [];
  });

  const defaultSort = useMemo(() => {
    if (tab === 'overall' || tab === 'domain') return 'rank';
    if (!metric) return 'rank';
    if (metric.has_value_rank) return 'rank';
    return metric.has_value ? 'value-asc' : 'score-asc';
  }, [tab, metric]);

  const [sort, setSort] = useState('rank');

  useEffect(() => {
    setSort(defaultSort);
  }, [defaultSort, domainKey, metric?.key]);

  const overallByCode = useMemo(
    () => new Map((rankings?.overall ?? []).map((row) => [row.code, row])),
    [rankings],
  );
  const domainRanking = rankings && tab === 'domain' ? rankings.domains[domainKey] : undefined;
  const domainRows = domainRanking?.rows ?? EMPTY_DOMAIN_ROWS;
  const domainByCode = useMemo(() => new Map(domainRows.map((row) => [row.code, row])), [domainRows]);

  const metricRows = metric?.rows ?? EMPTY_METRIC_ROWS;
  const metricByCode = useMemo(() => new Map(metricRows.map((row) => [row.code, row])), [metricRows]);

  if (indexPending || rankingsPending) return <NoFLoading label="Loading rankings from the published NOF CSVs…" />;
  if (indexError || rankingsError || !index || !rankings) {
    return (
      <NoFPage>
        <NoFError title="The published NOF rankings are not available." />
      </NoFPage>
    );
  }

  const updateParams = (updates: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(updates)) {
      if (value === null) next.delete(key);
      else next.set(key, value);
    }
    setParams(next, { replace: true });
  };

  const selectTab = (nextTab: RankingsTab) => {
    if (nextTab === 'overall') updateParams({ tab: 'overall', domain: null, metric: null });
    else if (nextTab === 'domain') updateParams({ tab: 'domain', domain: domainKey, metric: null });
    else updateParams({ tab: 'metric', metric: metric?.key ?? null, domain: null });
  };

  const addFilter = (field: FilterField, value: string) => {
    if (!value) return;
    setFilters((current) => (current.some((filter) => filter.field === field) ? current : [...current, { field, value }]));
  };

  const removeFilter = (field: FilterField) => {
    setFilters((current) => current.filter((filter) => filter.field !== field));
  };

  let baseCodes: string[] = [];
  if (tab === 'overall') baseCodes = rankings.overall.map((row) => row.code);
  else if (tab === 'domain') baseCodes = domainRows.filter((row) => row.score !== null).map((row) => row.code);
  else if (metric) baseCodes = metricRows.filter((row) => row.value !== null || row.score !== null).map((row) => row.code);

  const baseTotal = baseCodes.length;
  const filteredCodes = applyFilters(baseCodes, providers, filters, overallByCode, domainByCode);
  const needle = search.trim().toLowerCase();
  const searchCodes = filteredCodes.filter((code) => {
    if (!needle) return true;
    const meta = providers.get(code);
    return (meta?.name ?? '').toLowerCase().includes(needle) || code.toLowerCase().includes(needle);
  });

  const compareName = (left: string, right: string) =>
    (providers.get(left)?.name ?? left).localeCompare(providers.get(right)?.name ?? right, 'en-GB');

  const sortedCodes = [...searchCodes].sort((left, right) => {
    if (tab === 'overall') {
      const a = overallByCode.get(left);
      const b = overallByCode.get(right);
      if (sort === 'name') return compareName(left, right);
      if (sort === 'average-asc') return (a?.average ?? 999) - (b?.average ?? 999) || compareName(left, right);
      if (sort === 'average-desc') return (b?.average ?? -999) - (a?.average ?? -999) || compareName(left, right);
      if (sort === 'segment') {
        return (a?.segment ?? 99) - (b?.segment ?? 99) || (a?.rank ?? 9999) - (b?.rank ?? 9999);
      }
      return (a?.rank ?? 9999) - (b?.rank ?? 9999) || (a?.average ?? 999) - (b?.average ?? 999) || compareName(left, right);
    }
    if (tab === 'domain') {
      const a = domainByCode.get(left);
      const b = domainByCode.get(right);
      if (sort === 'name') return compareName(left, right);
      if (sort === 'score-asc') return (a?.score ?? 999) - (b?.score ?? 999) || compareName(left, right);
      if (sort === 'score-desc') return (b?.score ?? -999) - (a?.score ?? -999) || compareName(left, right);
      return (a?.rank ?? 9999) - (b?.rank ?? 9999) || (a?.score ?? 999) - (b?.score ?? 999);
    }
    const a = metricByCode.get(left);
    const b = metricByCode.get(right);
    if (!metric || !a || !b) return compareName(left, right);
    if (sort === 'name') return compareName(left, right);
    if (sort.startsWith('value')) {
      const av = metricValueForMeasure(metric, a, 'value');
      const bv = metricValueForMeasure(metric, b, 'value');
      if (av === null && bv === null) return compareName(left, right);
      if (av === null) return 1;
      if (bv === null) return -1;
      return sort === 'value-desc' ? bv - av || compareName(left, right) : av - bv || compareName(left, right);
    }
    if (sort.startsWith('score')) {
      if (a.score === null && b.score === null) return compareName(left, right);
      if (a.score === null) return 1;
      if (b.score === null) return -1;
      return sort === 'score-desc' ? b.score - a.score || compareName(left, right) : a.score - b.score || compareName(left, right);
    }
    return (a.rank ?? 9999) - (b.rank ?? 9999) || (a.score ?? 999) - (b.score ?? 999) || compareName(left, right);
  });

  const activeFields = new Set(filters.map((filter) => filter.field));
  const fields: FilterField[] = ['region', 'icb', 'type', 'overall_segment'];
  if (tab === 'domain') fields.push('domain_segment');
  const addableFields = fields.filter((field) => !activeFields.has(field));

  const breakdownMeasure: 'value' | 'score' =
    tab === 'metric' && (sort.startsWith('score') || !metric?.has_value) ? 'score' : 'value';

  let breakdownCodes: string[] = [];
  let valueFor: (code: string) => number | null = () => null;
  let segmentFor: ((code: string) => number | null) | undefined;
  let showSegments = false;
  let valueLabel = '';
  let meanLabel = 'Simple mean';
  let formatMeanValue: (value: number | null) => string = (value) => formatScore(value);
  let formatRangeValue: (value: number | null) => string = (value) => formatScore(value);

  if (tab === 'overall') {
    breakdownCodes = sortedCodes;
    valueFor = (code) => overallByCode.get(code)?.average ?? null;
    segmentFor = (code) => overallByCode.get(code)?.segment ?? null;
    showSegments = true;
    valueLabel = 'Average';
    formatMeanValue = (value) => formatScore(value);
    formatRangeValue = (value) => formatScore(value);
  } else if (tab === 'domain') {
    breakdownCodes = sortedCodes;
    valueFor = (code) => domainByCode.get(code)?.score ?? null;
    segmentFor = (code) => domainByCode.get(code)?.segment ?? null;
    showSegments = true;
    valueLabel = 'Domain score';
    formatMeanValue = (value) => formatScore(value);
    formatRangeValue = (value) => formatScore(value);
  } else if (metric) {
    breakdownCodes = sortedCodes.filter((code) => {
      const row = metricByCode.get(code);
      return row ? metricValueForMeasure(metric, row, breakdownMeasure) !== null : false;
    });
    valueFor = (code) => {
      const row = metricByCode.get(code);
      return row ? metricValueForMeasure(metric, row, breakdownMeasure) : null;
    };
    formatMeanValue =
      breakdownMeasure === 'score' || !metric.has_value
        ? (value) => formatScore(value)
        : (value) => formatMetricValue(value, metric.units);
    formatRangeValue = formatMeanValue;
    meanLabel = breakdownMeasure === 'score' || !metric.has_value ? 'Mean score' : 'Simple mean';
    valueLabel = breakdownMeasure === 'score' || !metric.has_value ? 'Range' : 'Range';
  }

  const regionBreakdown = buildBreakdown(breakdownCodes, providers, 'region', valueFor, showSegments ? segmentFor : undefined);
  const icbBreakdown = buildBreakdown(breakdownCodes, providers, 'icb', valueFor, showSegments ? segmentFor : undefined);

  const captionText =
    tab === 'overall'
      ? `Published ${rankings.label} league table: rank, trust, average metric score and published segment.`
      : tab === 'domain'
        ? `${domainRanking?.label ?? 'Domain'} domain score and segment for ${rankings.label}. Ordered by ${sort === 'rank' ? 'published rank' : sort === 'name' ? 'trust name' : sort === 'score-asc' ? 'lowest score' : 'highest score'}.`
        : metric
          ? `${metric.description} for ${rankings.label}. Ordered by ${sort === 'rank' ? 'published value rank' : sort === 'name' ? 'trust name' : sort.replace('-', ' ')}.`
          : 'Metric rankings.';

  return (
    <NoFPage className="nofp-rankings">
      <header className="nofp-header">
        <p className="eyebrow">NOF rankings · {rankings.label} · published {formatPublishedDate(rankings.published)}</p>
        <h1 className="display">Rank every trust by segment, domain or metric.</h1>
        <p className="lede">
          NHS England&apos;s published {rankings.label} figures for {rankings.provider_count} trusts. Add filters, remove
          them one at a time, search for a trust, and see the same view broken down by region and by ICB.
        </p>
        <p className="fine">
          Counts the {rankings.provider_count} trusts in NHS England&apos;s published {rankings.label} league table,
          published {formatPublishedDate(rankings.published)}.
        </p>
      </header>

      <div className="nofp-tabs" role="group" aria-label="Ranking view">
        <button type="button" className={`nofp-tab${tab === 'overall' ? ' is-active' : ''}`} aria-pressed={tab === 'overall'} onClick={() => selectTab('overall')}>
          Overall league table
        </button>
        <button type="button" className={`nofp-tab${tab === 'domain' ? ' is-active' : ''}`} aria-pressed={tab === 'domain'} onClick={() => selectTab('domain')}>
          Domain rankings
        </button>
        <button type="button" className={`nofp-tab${tab === 'metric' ? ' is-active' : ''}`} aria-pressed={tab === 'metric'} onClick={() => selectTab('metric')}>
          Metric rankings
        </button>
      </div>

      {tab === 'domain' && (
        <div className="nofp-chip-row nofp-domain-chips" role="group" aria-label="Choose a domain">
          {Object.values(rankings.domains).map((domain) => (
            <button
              key={domain.key}
              type="button"
              className={`nofp-chip${domainKey === domain.key ? ' is-active' : ''}`}
              aria-pressed={domainKey === domain.key}
              onClick={() => updateParams({ tab: 'domain', domain: domain.key })}
            >
              {domain.label}
            </button>
          ))}
        </div>
      )}

      {tab === 'metric' && metric && (
        <div className="nofp-metric-picker">
          <div className="nofp-field nofp-field--wide">
            <label htmlFor="nofp-metric-select">Published metric</label>
            <select
              id="nofp-metric-select"
              value={metric.key}
              onChange={(event) => updateParams({ tab: 'metric', metric: event.target.value })}
            >
              {[...new Set(metrics.map((item) => item.domain))].map((domain) => (
                <optgroup key={domain} label={domain}>
                  {metrics
                    .filter((item) => item.domain === domain)
                    .map((item) => (
                      <option key={item.key} value={item.key}>
                        {item.description}
                        {item.has_value ? '' : ' (score only)'} · {item.key}
                      </option>
                    ))}
                </optgroup>
              ))}
            </select>
          </div>
          <p className="nofp-note">
            {metric.domain}
            {metric.sub_domain ? ` · ${metric.sub_domain}` : ''} · base code {metric.base_code ?? 'not published'} · score code{' '}
            {metric.score_code}
            {metric.has_value
              ? ` · published value for ${metric.value_count} trusts${metric.has_value_rank ? '' : ' (no value rank published)'}`
              : ' · score only; no trust value is published for this measure'}
            .
          </p>
          <RuleBlock rule={metric.rule} />
          <p className="nofp-note">
            The rule shown is the verified 2025/26 technical specification rule, not the 2026/27 rule. No 2026/27 technical
            metric specification was found as of 20 December 2026. <Link to="/nof/reference">See all thresholds and sources →</Link>
          </p>
        </div>
      )}

      <section className="nofp-controls" aria-label="Filter and sort rankings">
        <div className="nofp-controls-row">
          <div className="nofp-field nofp-field--search">
            <label htmlFor="nofp-rank-search">Search trusts</label>
            <input
              id="nofp-rank-search"
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Trust name or ODS code"
            />
          </div>
          <div className="nofp-field">
            <label htmlFor="nofp-rank-sort">Sort by</label>
            <select id="nofp-rank-sort" value={sort} onChange={(event) => setSort(event.target.value)}>
              {tab !== 'metric' || metric?.has_value_rank ? (
                <option value="rank">{tab === 'metric' ? 'Published value rank' : 'Published rank'}</option>
              ) : null}
              <option value="name">Trust name (A–Z)</option>
              {tab === 'overall' && <option value="average-asc">Lowest average first</option>}
              {tab === 'overall' && <option value="average-desc">Highest average first</option>}
              {tab === 'overall' && <option value="segment">Segment, then rank</option>}
              {tab === 'domain' && <option value="score-asc">Lowest domain score first</option>}
              {tab === 'domain' && <option value="score-desc">Highest domain score first</option>}
              {tab === 'metric' && metric?.has_value && <option value="value-asc">Value: low to high</option>}
              {tab === 'metric' && metric?.has_value && <option value="value-desc">Value: high to low</option>}
              {tab === 'metric' && <option value="score-asc">Score: low to high</option>}
              {tab === 'metric' && <option value="score-desc">Score: high to low</option>}
            </select>
          </div>
        </div>

        <div className="nofp-filter-add">
          {addableFields.length === 0 ? (
            <span className="nofp-note">All filter types are in use. Remove one to change it.</span>
          ) : (
            <>
              <span className="nofp-filter-add-label">Add a filter</span>
              {addableFields.map((field) => (
                <div className="nofp-field nofp-field--filter" key={field}>
                  <label htmlFor={`nofp-add-${field}`}>{filterFieldLabel(field)}</label>
                  <select
                    id={`nofp-add-${field}`}
                    value=""
                    onChange={(event) => addFilter(field, event.target.value)}
                  >
                    <option value="">Add {filterFieldLabel(field).toLowerCase()}…</option>
                    {filterOptions(field, index).map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </>
          )}
        </div>

        {filters.length > 0 && (
          <div className="nofp-active-filters" role="group" aria-label="Active filters">
            <span className="nofp-filter-add-label">Active filters</span>
            {filters.map((filter) => (
              <span className="nofp-filter-chip" key={filter.field}>
                {filterFieldLabel(filter.field)}: {filterValueLabel(filter.field, filter.value, providers)}
                <button
                  type="button"
                  className="nofp-filter-remove"
                  aria-label={`Remove filter ${filterFieldLabel(filter.field)}: ${filterValueLabel(filter.field, filter.value, providers)}`}
                  onClick={() => removeFilter(filter.field)}
                >
                  ×
                </button>
              </span>
            ))}
            <button type="button" className="nofp-text-button" onClick={() => setFilters([])}>
              Clear all filters
            </button>
          </div>
        )}
        <p className="nofp-status" role="status">
          Showing {sortedCodes.length} of {baseTotal} trusts in this view.
          {filters.length > 0 ? ` Filters are applied; ${filteredCodes.length} of ${baseTotal} trusts match.` : ''}
          {tab === 'metric' ? ' Trusts without a published value or score for this metric are not shown and are never counted as zero.' : ''}
        </p>
        <p className="nofp-status" role="status">
          Coverage: {baseTotal} of {rankings.overall.length} trusts hold a value for this ranking;{' '}
          {Math.max(0, rankings.overall.length - baseTotal)} missing (not held and not shown).
        </p>
        <p className="nofp-fine">
          The total counts the trusts in this view from the published {rankings.label} NOF tables, published{' '}
          {formatPublishedDate(rankings.published)}. A trust without a published value for the selected metric is
          not counted there.
        </p>
      </section>

      {sortedCodes.length === 0 ? (
        <div className="nofp-panel nofp-empty">
          <h2>No trust matches these filters.</h2>
          <p>Remove a filter or clear the search to see the full ranking.</p>
        </div>
      ) : tab === 'overall' ? (
        <div className="nofp-table-wrap" tabIndex={0} role="region" aria-label="Overall NOF league table">
          <table className="nofp-table nofp-table--rank nofp-table--rank-overall" id="nofp-rankings-overall">
            <caption>{captionText}</caption>
            <thead>
              <tr>
                <th scope="col" className="num">Published rank</th>
                <th scope="col">Trust</th>
                <th scope="col" className="num">Average score</th>
                <th scope="col">Published segment</th>
              </tr>
            </thead>
            <tbody>
              {sortedCodes.map((code) => {
                const row = overallByCode.get(code);
                const meta = providers.get(code);
                if (!row) return null;
                return (
                  <tr key={code}>
                    <td className="num nofp-rank-cell">
                      <b>{row.rank ?? '—'}</b>
                      {row.rank && row.likely_range_of_rank ? <span className="nofp-sub">rank range {row.likely_range_of_rank}</span> : null}
                    </td>
                    <TrustCell meta={meta} code={code} />
                    <td className="num">
                      <b>{formatScore(row.average)}</b>
                      {row.likely_range ? <span className="nofp-sub">likely {row.likely_range}</span> : null}
                    </td>
                    <td>
                      <SegmentBadge segment={row.segment} />
                      {row.override ? (
                        <span className="nofp-sub nofp-sub--flag">
                          Financial override applied
                          {row.unadjusted_segment !== null ? ` · unadjusted segment ${row.unadjusted_segment}` : ''}
                        </span>
                      ) : row.deficit ? (
                        <span className="nofp-sub nofp-sub--flag">In financial deficit</span>
                      ) : null}
                      {meta?.q1_to_q2 && meta.q1_to_q2.segment_change !== 0 ? (
                        <span className={deltaClass(meta.q1_to_q2.direction)}>
                          Q1 → Q2: segment {meta.q1_to_q2.from_segment} → {meta.q1_to_q2.to_segment} · avg{' '}
                          {formatSigned(meta.q1_to_q2.average_change)}
                        </span>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="csv-action">
            <CsvTableButton
              tableId="nofp-rankings-overall"
              filename={`nof-rankings-overall-${rankings.label.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`}
              meta={{
                source: 'NHS England Oversight Framework published league tables (Q2 2026/27)',
                period: rankings.label,
                note: 'Published ranks, average scores and segments, exactly as shown. 2025/26 technical metric rules where a rule is shown; not 2026/27 rules.',
              }}
            />
          </div>
        </div>
      ) : tab === 'domain' ? (
        <div className="nofp-table-wrap" tabIndex={0} role="region" aria-label={`${domainRanking?.label ?? 'Domain'} rankings`}>
          <table className="nofp-table nofp-table--rank nofp-table--rank-domain" id="nofp-rankings-domain">
            <caption>{captionText}</caption>
            <thead>
              <tr>
                <th scope="col" className="num">Published rank</th>
                <th scope="col">Trust</th>
                <th scope="col" className="num">Domain score</th>
                <th scope="col">Domain segment</th>
              </tr>
            </thead>
            <tbody>
              {sortedCodes.map((code) => {
                const row = domainByCode.get(code);
                const meta = providers.get(code);
                if (!row) return null;
                return (
                  <tr key={code}>
                    <td className="num nofp-rank-cell">
                      <b>{row.rank ?? '—'}</b>
                      {row.rank ? <span className="nofp-sub">of {domainRanking?.ranked ?? domainRows.length}</span> : null}
                    </td>
                    <TrustCell meta={meta} code={code} />
                    <td className="num">
                      <b>{formatScore(row.score)}</b>
                    </td>
                    <td>
                      <SegmentBadge segment={row.segment} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="csv-action">
            <CsvTableButton
              tableId="nofp-rankings-domain"
              filename={`nof-rankings-${domainKey}-${rankings.label.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`}
              meta={{
                source: 'NHS England Oversight Framework published league tables (Q2 2026/27)',
                period: rankings.label,
                note: 'Published domain ranks, scores and segments, exactly as shown.',
              }}
            />
          </div>
        </div>
      ) : metric ? (
        <div className="nofp-table-wrap" tabIndex={0} role="region" aria-label={`Rankings for ${metric.description}`}>
          <table className={`nofp-table nofp-table--rank nofp-table--rank-metric${metric.has_value ? '' : ' nofp-table--rank-score-only'}`} id="nofp-rankings-metric">
            <caption>{captionText}</caption>
            <thead>
              <tr>
                <th scope="col" className="num">{metric.has_value ? 'Value rank' : 'Rank'}</th>
                <th scope="col">Trust</th>
                {metric.has_value && <th scope="col" className="num">Published value{metric.units ? ` (${metric.units})` : ''}</th>}
                <th scope="col" className="num">Score (1 to 4)</th>
              </tr>
            </thead>
            <tbody>
              {sortedCodes.map((code) => {
                const row = metricByCode.get(code);
                const meta = providers.get(code);
                if (!row) return null;
                return (
                  <tr key={code}>
                    <td className="num nofp-rank-cell">
                      <b>{row.rank ?? '—'}</b>
                      {row.rank && metric.value_rank_count > 0 ? <span className="nofp-sub">of {metric.value_rank_count}</span> : null}
                    </td>
                    <TrustCell meta={meta} code={code} />
                    {metric.has_value && (
                      <td className="num">
                        <b>{formatMetricValue(row.value, metric.units)}</b>
                        {row.median !== null || row.lower_quartile !== null || row.upper_quartile !== null ? (
                          <span className="nofp-sub">
                            median {formatCompactValue(row.median, metric.units)} · LQ {formatCompactValue(row.lower_quartile, metric.units)} · UQ{' '}
                            {formatCompactValue(row.upper_quartile, metric.units)}
                          </span>
                        ) : null}
                        {row.value === null ? <span className="nofp-sub">Not published for this trust</span> : null}
                      </td>
                    )}
                    <td className="num">
                      <b>{formatScore(row.score)}</b>
                      {!metric.has_value && <span className="nofp-sub">Score only; no value published</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="csv-action">
            <CsvTableButton
              tableId="nofp-rankings-metric"
              filename={`nof-rankings-metric-${metric.key}`}
              meta={{
                source: 'NHS England Oversight Framework published league tables (Q2 2026/27)',
                period: rankings.label,
                note: 'Published values and scores for the selected metric, exactly as shown. Trusts without a published value are missing, not zero.',
              }}
            />
          </div>
        </div>
      ) : null}

      {sortedCodes.length > 0 && (
        <section className="nofp-section" aria-labelledby="nofp-breakdown-title">
          <div className="nofp-section-head">
            <div>
              <p className="eyebrow">Breakdowns</p>
              <h2 id="nofp-breakdown-title">The same view by region and by ICB</h2>
            </div>
            <p className="nofp-note">
              Built from the {sortedCodes.length} trusts shown after filters and search. A simple unweighted mean of the
              published trust figures in this view. It is not an NHS England published aggregate. {icbSourceSummary(index)} The
              NOF CSVs do not publish ICB.
              {tab === 'metric'
                ? ` This breakdown uses the ${breakdownMeasure === 'score' || !metric?.has_value ? 'published score' : 'published trust values'}.`
                : ''}
            </p>
          </div>

          <h3 className="nofp-subhead">By region</h3>
          <BreakdownTable
            rows={regionBreakdown}
            mode="region"
            showSegments={showSegments}
            valueLabel={valueLabel}
            meanLabel={meanLabel}
            formatValue={showSegments ? formatMeanValue : formatRangeValue}
            caption={`Simple unweighted ${meanLabel.toLowerCase()} of the published trust figures shown, by NHS England region. Not an official NHS England aggregate.`}
          />

          <h3 className="nofp-subhead">By ICB</h3>
          <BreakdownTable
            rows={icbBreakdown}
            mode="icb"
            showSegments={showSegments}
            valueLabel={valueLabel}
            meanLabel={meanLabel}
            formatValue={showSegments ? formatMeanValue : formatRangeValue}
            caption={`Simple unweighted ${meanLabel.toLowerCase()} of the published trust figures shown, by ICB using the atlas directory and the ODS care trusts report (ect) for trusts without an atlas-directory ICB. Not an official NHS England aggregate.`}
          />
        </section>
      )}

      <SourceNote>
        Source: NHS England published NOF {rankings.label} league tables and data CSVs, published{' '}
        {formatPublishedDate(rankings.published)}; <a href={rankings.metadata_url} target="_blank" rel="noreferrer">metadata file ↗</a>.{' '}
        All ranks and scores are NHS England&apos;s published values. Segment 1 is best. Missing values are shown as not
        published, never as zero. Thresholds: <Link to="/nof/reference">reference</Link> ·{' '}
        <Link to="/nof/verification">what matches the atlas</Link>.
      </SourceNote>
    </NoFPage>
  );
}

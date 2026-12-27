import { useQuery } from '@tanstack/react-query';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  fetchDataDoorCatalog,
  fetchDataDoorLocations,
  fetchDataDoorMetric,
  fetchDataDoorProviderCatalog,
  fetchDataDoorProviderMetric,
  fetchDataDoorTrusts,
} from '../api/client';
import type {
  DataDoorMetric,
  DataDoorProviderCatalog,
  DataDoorProviderMetric,
  DataDoorProviderTable,
} from '../api/data-door-types';
import { CsvButton, CsvTableButton } from '../components/CsvButton';
import { MapView, type MapMarker } from '../components/MapView';
import {
  formatDoorDate,
  formatDoorValue,
  MAX_COMPARE_PROVIDERS,
} from '../lib/dataDoorV2';
import {
  buildBreakdown,
  buildMapColouring,
  directionNotice,
  mappedRows,
  metricDirection,
  missingFromLegacyMetric,
  notMappedRows,
  rankMetricRows,
  rowsFromLegacyMetric,
  rowsFromSparseMetric,
  trustDirectoryMap,
  type BreakdownResult,
  type MetricMissingRow,
  type MetricSortOption,
  type MetricValueRow,
} from '../lib/metricView';

const PAGE_SIZE = 50;
const OPTION_LIMIT = 400;

const QUESTION_GROUPS = [
  'Urgent and emergency',
  'Elective and cancer',
  'Diagnostics',
  'Beds and discharge',
  'Community and mental health',
  'Maternity and safety',
  'Workforce',
  'Finance',
  'Population health',
  'Oversight',
] as const;

function questionForTheme(theme: string): string {
  switch (theme) {
    case 'Urgent and emergency care':
      return 'Urgent and emergency';
    case 'Elective and cancer waiting':
      return 'Elective and cancer';
    case 'Diagnostics and imaging':
      return 'Diagnostics';
    case 'Beds and discharge':
      return 'Beds and discharge';
    case 'Community and mental health':
      return 'Community and mental health';
    case 'Maternity and safety':
      return 'Maternity and safety';
    case 'Medicines and prescribing':
    case 'Pharmacy and prescribing (NHSBSA)':
      return 'Finance';
    case 'GP population health (OHID Fingertips)':
    case 'Population health (OHID Fingertips)':
    case 'Population and life expectancy (ONS)':
    case 'Infections and vaccination (UKHSA)':
    case 'GP quality and outcomes (QOF)':
      return 'Population health';
    default:
      return 'Oversight';
  }
}

function shortLabel(label: string, limit = 150): string {
  return label.length > limit ? `${label.slice(0, limit - 1).trimEnd()}…` : label;
}

function slugFile(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 100) || 'metric';
}

function odsCodeFor(key: string): string {
  const separator = key.indexOf('-');
  return separator >= 0 ? key.slice(separator + 1) : key;
}

function periodRange(rows: MetricValueRow[]): string {
  if (rows.length === 0) return 'Latest held';
  let first = rows[0].period;
  let last = first;
  for (const row of rows) {
    if (row.period < first) first = row.period;
    if (row.period > last) last = row.period;
  }
  return first === last ? first : `${first} to ${last}`;
}

function downloadJson(filename: string, payload: unknown): void {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

function expandProviderMetric(
  entry: DataDoorProviderMetric,
  table: DataDoorProviderTable,
  theme: string,
): DataDoorMetric {
  return {
    id: entry.id,
    label: entry.label,
    theme,
    unit: entry.unit,
    source: table.source_label || table.title,
    source_url: table.source_url,
    fetched_at: table.fetched_at,
    higher_is_better: null,
    value_type: entry.value_type,
    note: null,
    extract: table.extract || 'Full extract of the published table, filtered to atlas trusts',
    component: entry.label,
    file: entry.id,
    provider_count: entry.provider_count,
    missing_count: entry.missing_count,
    applicable_types: entry.applicable_types,
    table: entry.table,
    table_title: table.title,
    rule: table.rule,
    footnote: table.footnote,
    unit_note: table.unit_note,
    shard: entry.shard,
    period_first: table.period_first,
    period_last: table.period_last,
  };
}

function Pager({
  page,
  total,
  onChange,
  label,
  jump = false,
}: {
  page: number;
  total: number;
  onChange: (page: number) => void;
  label: string;
  jump?: boolean;
}) {
  const jumpId = useId();
  const [jumpValue, setJumpValue] = useState('');
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  if (pages <= 1) return null;
  const start = (page - 1) * PAGE_SIZE + 1;
  const end = Math.min(total, page * PAGE_SIZE);
  const submitJump = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const parsed = Number.parseInt(jumpValue, 10);
    if (!Number.isFinite(parsed)) return;
    onChange(Math.min(pages, Math.max(1, parsed)));
    setJumpValue('');
  };
  return (
    <div className="metric-pager" role="group" aria-label={label}>
      <button
        type="button"
        className="data-button data-button--secondary"
        disabled={page <= 1}
        onClick={() => onChange(page - 1)}
      >
        Previous page
      </button>
      <span>
        Showing {start}–{end} of {total} · page {page} of {pages}
      </span>
      <button
        type="button"
        className="data-button data-button--secondary"
        disabled={page >= pages}
        onClick={() => onChange(page + 1)}
      >
        Next page
      </button>
      {jump && (
        <form className="metric-pager-jump" onSubmit={submitJump}>
          <label htmlFor={jumpId}>Jump to page</label>
          <input
            id={jumpId}
            className="data-input"
            type="number"
            min={1}
            max={pages}
            inputMode="numeric"
            value={jumpValue}
            onChange={(event) => setJumpValue(event.target.value)}
          />
          <button type="submit" className="data-button data-button--secondary">
            Go
          </button>
        </form>
      )}
    </div>
  );
}

function NotMappedList({
  rows,
  ranks,
  unit,
}: {
  rows: MetricValueRow[];
  ranks: Map<string, { rank: number | null; tied: boolean }>;
  unit: string;
}) {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(1);
  useEffect(() => {
    setPage(1);
  }, [rows]);
  if (rows.length === 0) {
    return (
      <p className="data-status" role="status">
        Every provider with a value has coordinates in this build, so all are on the map.
      </p>
    );
  }
  const buildItem = (row: MetricValueRow) => {
    const rank = ranks.get(row.key);
    const value = formatDoorValue(row.value, unit);
    const reason = row.postcode
      ? `postcode ${row.postcode} has no coordinates in this build`
      : 'no postcode held in this build';
    return (
      <li key={row.key}>
        <Link to={`/data/find?provider=${encodeURIComponent(row.key)}`}>{row.name}</Link>
        {' · '}
        {value} · {row.period}
        {rank?.rank ? ` · rank ${rank.rank}${rank.tied ? ' (tied)' : ''}` : ''} · not mapped:{' '}
        {reason}.
      </li>
    );
  };
  if (rows.length > PAGE_SIZE) {
    const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
    const safePage = Math.min(page, pages);
    const visibleRows = rows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
    return (
      <details
        className="metric-long-list"
        onToggle={(event) => setOpen(event.currentTarget.open)}
      >
        <summary>Show all {rows.length} providers not mapped</summary>
        {open && (
          <>
            <ul>{visibleRows.map(buildItem)}</ul>
            <Pager
              page={safePage}
              total={rows.length}
              onChange={setPage}
              label="Pages for providers not mapped"
              jump
            />
          </>
        )}
      </details>
    );
  }
  return <ul className="metric-unmapped-list">{rows.map(buildItem)}</ul>;
}

function UnplacedList({
  field,
  rows,
}: {
  field: 'icb' | 'region';
  rows: BreakdownResult['unplaced'];
}) {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(1);
  useEffect(() => {
    setPage(1);
  }, [rows]);
  if (rows.length === 0) return null;
  const label = field === 'icb' ? 'ICB' : 'region';
  const article = field === 'icb' ? 'an' : 'a';
  const buildItem = (row: BreakdownResult['unplaced'][number]) => (
    <li key={row.key}>
      <Link to={`/data/find?provider=${encodeURIComponent(row.key)}`}>{row.name}</Link> —{' '}
      {row.reason}
    </li>
  );
  if (rows.length > PAGE_SIZE) {
    const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
    const safePage = Math.min(page, pages);
    const visibleRows = rows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
    return (
      <div className="metric-unplaced">
        <h3>
          Providers not placed in {article} {label} ({rows.length})
        </h3>
        <p className="data-note">
          These providers hold a value but cannot be placed in {article} {label} using the membership
          recorded in the atlas. They stay in the ranking and on the map where coordinates exist.
        </p>
        <details
          className="metric-long-list"
          onToggle={(event) => setOpen(event.currentTarget.open)}
        >
          <summary>Show all {rows.length} providers not placed</summary>
          {open && (
            <>
              <ul>{visibleRows.map(buildItem)}</ul>
              <Pager
                page={safePage}
                total={rows.length}
                onChange={setPage}
                label={`Pages for providers not placed in ${article} ${label}`}
                jump
              />
            </>
          )}
        </details>
      </div>
    );
  }
  return (
    <div className="metric-unplaced">
      <h3>
        Providers not placed in {article} {label} ({rows.length})
      </h3>
      <p className="data-note">
        These providers hold a value but cannot be placed in {article} {label} using the membership
        recorded in the atlas. They stay in the ranking and on the map where coordinates exist.
      </p>
      <ul className="metric-unplaced-list">{rows.map(buildItem)}</ul>
    </div>
  );
}

function BreakdownSection({
  id,
  title,
  tableTitle,
  result,
}: {
  id: string;
  title: string;
  tableTitle: string;
  result: BreakdownResult;
}) {
  const field = result.field;
  return (
    <section className="data-section metric-breakdown" aria-labelledby={id}>
      <div className="data-section-head">
        <h2 id={id}>{title}</h2>
        <p className="data-note">{result.method}</p>
      </div>
      {result.rows.length === 0 ? (
        <p className="data-status" role="status">
          No provider with a value has a recorded {field === 'icb' ? 'ICB membership' : 'region'} in
          this build, so this breakdown cannot be shown.
        </p>
      ) : (
        <div
          className="data-table-wrap"
          tabIndex={0}
          role="region"
          aria-label={tableTitle}
        >
          <table className="data-table metric-breakdown-table" aria-label={tableTitle} id={`${id}-table`}>
            <caption className="data-caption">
              {title} using each provider&apos;s latest held value. Providers without a value are
              not counted. No England total is recalculated.
            </caption>
            <thead>
              <tr>
                <th scope="col">{field === 'icb' ? 'ICB' : 'Region'}</th>
                <th scope="col">Providers with value</th>
                <th scope="col">Median of provider values</th>
                <th scope="col">Periods</th>
                <th scope="col">Note</th>
              </tr>
            </thead>
            <tbody>
              {result.rows.map((row) => (
                <tr key={row.key}>
                  <th scope="row">{row.name}</th>
                  <td>{row.providersWithValue.toLocaleString('en-GB')}</td>
                  <td>{row.medianLabel}</td>
                  <td>{row.periodLabel}</td>
                  <td>
                    {row.tooFew ? (
                      <span className="data-chip is-gap">
                        Too few providers (under 5) — use caution
                      </span>
                    ) : (
                      '—'
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {result.rows.length > 0 && (
        <div className="csv-action">
          <CsvTableButton
            tableId={`${id}-table`}
            filename={id}
            meta={{
              source: 'Published NHS England and NHSE statistics; exact metric source is shown above the table',
              period: 'Each provider latest held value; period span shown per group',
              note: result.method,
            }}
          />
        </div>
      )}
      {result.excludedAreaRows > 0 && (
        <p className="data-note">
          {result.excludedAreaRows} ICB, region or England row{result.excludedAreaRows === 1 ? '' : 's'}{' '}
          {result.excludedAreaRows === 1 ? 'is an area total, not a member provider, and is' : 'are area totals, not member providers, and are'}{' '}
          left out of this aggregate.
        </p>
      )}
      <UnplacedList field={field} rows={result.unplaced} />
    </section>
  );
}

type MetricMapProps = {
  located: MetricValueRow[];
  unit: string;
  totalRows: number;
  bestRankByKey: Map<string, { rank: number | null; tied: boolean }>;
  colouring: ReturnType<typeof buildMapColouring>;
  mapLabel: string;
};

function MetricMapPanel({
  located,
  unit,
  totalRows,
  bestRankByKey,
  colouring,
  mapLabel,
}: MetricMapProps) {
  const markers: MapMarker[] = useMemo(
    () =>
      located.map((row) => {
        const formatted = formatDoorValue(row.value, unit);
        const rank = bestRankByKey.get(row.key);
        const lines = [
          { label: 'Value', value: formatted },
          {
            label: 'Rank',
            value: rank?.rank
              ? `${rank.rank}${rank.tied ? ' (tied)' : ''} of ${totalRows}`
              : 'Not ranked',
          },
          { label: 'Period', value: row.period },
        ];
        if (row.icbName || row.icbCode) {
          lines.push({ label: 'ICB', value: row.icbName || row.icbCode || 'Not recorded' });
        }
        if (row.region) lines.push({ label: 'Region', value: row.region });
        return {
          id: row.key,
          name: row.name,
          type: row.type || row.typeLabel,
          postcode: row.postcode ?? null,
          region: row.region,
          lat: row.lat,
          lon: row.lon,
          href: `/data/find?provider=${encodeURIComponent(row.key)}`,
          fillColor: colouring.colourFor(row.value),
          popupLines: lines,
        };
      }),
    [located, unit, totalRows, bestRankByKey, colouring],
  );
  return <MapView points={markers} radius={6} fitToPoints mapLabel={mapLabel} />;
}

function LazyMetricMap(props: MetricMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (visible) return;
    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const node = containerRef.current;
    if (!node) {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '300px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [visible]);
  return (
    <div ref={containerRef} className="metric-map">
      {visible ? (
        <MetricMapPanel {...props} />
      ) : (
        <p className="fine metric-map-pending">
          Map of {props.located.length.toLocaleString('en-GB')} providers loads when it scrolls into
          view.
        </p>
      )}
    </div>
  );
}

function MetricData({
  metric,
  rows,
  missing,
  missingByType,
  applicableTypes,
}: {
  metric: DataDoorMetric;
  rows: MetricValueRow[];
  missing: MetricMissingRow[];
  missingByType: Record<string, number>;
  applicableTypes: string[];
}) {
  const direction = useMemo(() => metricDirection(metric), [metric]);
  const [sort, setSort] = useState<MetricSortOption>(direction.defaultSort);
  const [page, setPage] = useState(1);
  const [holderSearch, setHolderSearch] = useState('');
  const [missingPage, setMissingPage] = useState(1);
  const [compareKeys, setCompareKeys] = useState<string[]>([]);
  const [compareNotice, setCompareNotice] = useState('');

  useEffect(() => {
    setPage(1);
    setMissingPage(1);
    setHolderSearch('');
  }, [metric.id]);

  useEffect(() => {
    setPage(1);
  }, [sort, holderSearch]);

  useEffect(() => {
    setCompareKeys([]);
    setCompareNotice('');
  }, [metric.id]);

  const rankedRows = useMemo(() => rankMetricRows(rows, metric, sort), [rows, metric, sort]);
  const filteredRows = useMemo(() => {
    const query = holderSearch.trim().toLowerCase();
    if (!query) return rankedRows;
    return rankedRows.filter((row) => {
      const code = odsCodeFor(row.key).toLowerCase();
      return (
        row.name.toLowerCase().includes(query) ||
        row.key.toLowerCase().includes(query) ||
        code.includes(query) ||
        (row.icbName ?? '').toLowerCase().includes(query) ||
        (row.icbCode ?? '').toLowerCase().includes(query) ||
        (row.region ?? '').toLowerCase().includes(query)
      );
    });
  }, [rankedRows, holderSearch]);
  const ranked = sort === 'value-desc' || sort === 'value-asc';
  const defaultRanked = useMemo(
    () => rankMetricRows(rows, metric, direction.defaultSort),
    [rows, metric, direction.defaultSort],
  );
  const bestRankByKey = useMemo(
    () =>
      new Map(
        defaultRanked.map((row) => [row.key, { rank: row.rank, tied: row.tied }] as const),
      ),
    [defaultRanked],
  );

  const located = useMemo(() => mappedRows(rows), [rows]);
  const unmapped = useMemo(() => notMappedRows(defaultRanked), [defaultRanked]);
  const colouring = useMemo(
    () => buildMapColouring(located.length > 0 ? located : [], metric),
    [located, metric],
  );

  const icbBreakdown = useMemo(() => buildBreakdown(rows, metric, 'icb'), [rows, metric]);
  const regionBreakdown = useMemo(() => buildBreakdown(rows, metric, 'region'), [rows, metric]);
  const unmappedCount = rows.length - located.length;

  const pages = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE));
  const safePage = Math.min(page, pages);
  const visible = filteredRows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const holderPeriod = useMemo(() => periodRange(rows), [rows]);
  const searchActive = holderSearch.trim().length > 0;
  const missingPages = Math.max(1, Math.ceil(missing.length / PAGE_SIZE));
  const safeMissingPage = Math.min(missingPage, missingPages);
  const visibleMissing = missing.slice(
    (safeMissingPage - 1) * PAGE_SIZE,
    safeMissingPage * PAGE_SIZE,
  );

  const providerNames = useMemo(() => {
    const names = new Map<string, string>();
    for (const row of rows) names.set(row.key, row.name);
    for (const row of missing) names.set(row.key, row.name);
    return names;
  }, [rows, missing]);

  const toggleCompare = (key: string) => {
    setCompareNotice('');
    if (compareKeys.includes(key)) {
      setCompareKeys(compareKeys.filter((item) => item !== key));
      return;
    }
    if (compareKeys.length >= MAX_COMPARE_PROVIDERS) {
      setCompareNotice(
        `You can compare up to ${MAX_COMPARE_PROVIDERS} providers at once. Remove one to add another.`,
      );
      return;
    }
    setCompareKeys([...compareKeys, key]);
  };

  const exportView = () => {
    const payload = {
      schema: 'atlas-one-metric/1',
      metric: {
        id: metric.id,
        label: metric.label,
        theme: metric.theme,
        unit: metric.unit,
        source: metric.source,
        source_url: metric.source_url,
        fetched_at: metric.fetched_at,
        value_type: metric.value_type,
        higher_is_better: metric.higher_is_better,
        note: metric.note,
        extract: metric.extract ?? null,
        table: metric.table ?? null,
        table_title: metric.table_title ?? null,
        rule: metric.rule ?? null,
        footnote: metric.footnote ?? null,
      },
      direction: direction.statement,
      ordering: directionNotice(metric, sort),
      sort,
      rows: rankedRows.map((row) => ({
        rank: row.rank,
        tied: row.tied,
        provider_key: row.key,
        provider: row.name,
        provider_type: row.typeLabel,
        value: row.value,
        value_formatted: formatDoorValue(row.value, metric.unit),
        period: row.period,
        icb_code: row.icbCode,
        icb_name: row.icbName,
        region: row.region,
        postcode: row.postcode ?? null,
        mapped: row.lat !== null && row.lon !== null,
      })),
      missing_providers: missing.map((row) => ({
        provider_key: row.key,
        provider: row.name,
        provider_type: row.typeLabel,
      })),
      breakdowns: {
        icb: {
          method: icbBreakdown.method,
          rows: icbBreakdown.rows,
          unplaced: icbBreakdown.unplaced,
          excluded_area_rows: icbBreakdown.excludedAreaRows,
        },
        region: {
          method: regionBreakdown.method,
          rows: regionBreakdown.rows,
          unplaced: regionBreakdown.unplaced,
          excluded_area_rows: regionBreakdown.excludedAreaRows,
        },
      },
      map_legend: colouring.bins.map((bin) => ({ label: bin.label, count: bin.count })),
    };
    downloadJson(`atlas-metric-${slugFile(metric.id)}.json`, payload);
  };

  return (
    <>
      <section className="data-summary metric-summary" aria-label="Metric coverage">
        <div className="data-summary-card">
          <b>{rows.length.toLocaleString('en-GB')}</b>
          <span>Providers with data</span>
          <small>
            {applicableTypes.length} provider type{applicableTypes.length === 1 ? '' : 's'} covered
            by this metric
          </small>
        </div>
        <div className="data-summary-card">
          <b>{missing.length.toLocaleString('en-GB')}</b>
          <span>Providers without data</span>
          <small>Of covered provider types · missing is not zero</small>
        </div>
        <div className="data-summary-card">
          <b>{metric.unit || 'Text'}</b>
          <span>Unit</span>
          <small>Compare only values with the same unit and period</small>
        </div>
        <div className="data-summary-card">
          <b>{formatDoorDate(metric.fetched_at)}</b>
          <span>Source fetched</span>
          <small>
            {metric.source_url ? (
              <a href={metric.source_url} target="_blank" rel="noreferrer">
                {metric.source} <span aria-hidden="true">↗</span>
              </a>
            ) : (
              metric.source
            )}
          </small>
        </div>
      </section>

      <section className="data-section" aria-labelledby="metric-values-title">
        <div className="data-section-head">
          <h2 id="metric-values-title">Providers with data</h2>
          <p className="data-note">
            Every provider that holds a value for this metric in this build, with value, period,
            source and fetch date. Sort by value to rank providers. Ties share a rank.
          </p>
          <p className="data-note metric-direction" role="note">
            <strong>Direction and order.</strong> {directionNotice(metric, sort)}
          </p>
          <p className="data-note metric-coverage-line">
            <strong>Coverage.</strong> {rows.length.toLocaleString('en-GB')} providers hold a value
            for this metric and the periods shown; {missing.length.toLocaleString('en-GB')} are
            missing (not held).
          </p>
        </div>
        {rows.length === 0 ? (
          <p className="data-status" role="status">
            No provider in this build has data for this metric.
          </p>
        ) : (
          <>
            <div className="metric-toolbar">
              <div className="data-field metric-holder-search">
                <label className="data-field-label" htmlFor="metric-holder-search">
                  Search holders
                </label>
                <input
                  id="metric-holder-search"
                  className="data-input"
                  type="search"
                  value={holderSearch}
                  placeholder="Name, ODS code, ICB or region"
                  onChange={(event) => setHolderSearch(event.target.value)}
                />
              </div>
              <div className="data-field metric-sort">
                <label className="data-field-label" htmlFor="metric-sort">
                  Sort providers
                </label>
                <select
                  id="metric-sort"
                  className="data-input"
                  value={sort}
                  onChange={(event) => setSort(event.target.value as MetricSortOption)}
                >
                  <option value="value-desc">
                    {metric.value_type === 'number' ? 'Value: highest first (ranked)' : 'Value: Z to A'}
                  </option>
                  <option value="value-asc">
                    {metric.value_type === 'number' ? 'Value: lowest first' : 'Value: A to Z'}
                  </option>
                  <option value="name-asc">Provider name: A to Z</option>
                  <option value="type-asc">Provider type, then name</option>
                </select>
              </div>
              <button
                type="button"
                className="data-button data-button--secondary metric-export"
                onClick={exportView}
              >
                Export JSON
              </button>
              <CsvButton
                filename={`${slugFile(metric.id)}-providers`}
                headers={[
                  ...(ranked ? ['Rank'] : []),
                  'Provider',
                  'Provider type',
                  'Value',
                  'Period',
                  'Source and date',
                ]}
                rows={() =>
                  rankedRows.map((row) => [
                    ...(ranked ? [row.rank] : []),
                    row.name,
                    row.typeLabel,
                    formatDoorValue(row.value, metric.unit),
                    row.period,
                    `${metric.source}; fetched ${formatDoorDate(metric.fetched_at)}`,
                  ])
                }
                meta={{
                  source: metric.source,
                  period: holderPeriod,
                  note: `Exports all ${rankedRows.length.toLocaleString('en-GB')} providers with a value in the current sort order. Missing providers are listed separately and are not shown as zero.`,
                }}
              />
            </div>
            <p className="data-note metric-search-status" role="status">
              {searchActive
                ? `${filteredRows.length.toLocaleString('en-GB')} of ${rankedRows.length.toLocaleString('en-GB')} holders match “${holderSearch.trim()}”. Ranks are over all ${rankedRows.length.toLocaleString('en-GB')} holders.`
                : `Showing ${(safePage - 1) * PAGE_SIZE + 1}–${Math.min(filteredRows.length, safePage * PAGE_SIZE)} of ${rankedRows.length.toLocaleString('en-GB')} holders. Ranks are over all ${rankedRows.length.toLocaleString('en-GB')} holders.`}
            </p>
            <p className="data-note">
              <a
                className="fine"
                href={`${import.meta.env.BASE_URL}data/data-door/${metric.table && metric.shard ? `provider-metrics/${encodeURIComponent(metric.shard)}.json` : `metrics/${encodeURIComponent(metric.file)}.json`}`}
                target="_blank"
                rel="noreferrer"
              >
                Underlying static data file (JSON) ↗
              </a>
            </p>
            <div
              className="data-table-wrap"
              tabIndex={0}
              role="region"
              aria-label={`Providers with data for ${metric.label}`}
            >
              <table
                className="data-table metric-table"
                aria-label={`Providers with data for ${metric.label}`}
              >
                <caption className="data-caption">
                  Providers with data for {metric.label} ({metric.source}), fetched{' '}
                  {formatDoorDate(metric.fetched_at)}. Missing providers are listed separately and
                  are not shown as zero.
                </caption>
                <thead>
                  <tr>
                    {ranked && <th scope="col">Rank</th>}
                    <th scope="col">Provider</th>
                    <th scope="col">Provider type</th>
                    <th scope="col">Value</th>
                    <th scope="col">Period</th>
                    <th scope="col">Source and date</th>
                    <th scope="col">Compare</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.length === 0 && (
                    <tr>
                      <td colSpan={ranked ? 7 : 6}>
                        No providers match “{holderSearch.trim()}”. Clear the search to see all{' '}
                        {rankedRows.length.toLocaleString('en-GB')} holders.
                      </td>
                    </tr>
                  )}
                  {visible.map((row) => (
                    <tr key={row.key}>
                      {ranked && (
                        <td aria-label={`Rank ${row.rank}${row.tied ? ', tied' : ''}`}>
                          {row.rank}
                        </td>
                      )}
                      <th scope="row">
                        <Link to={`/data/find?provider=${encodeURIComponent(row.key)}`}>
                          {row.name}
                        </Link>
                        {row.tied && (
                          <span className="data-chip is-gap metric-tie">
                            Tied at rank {row.rank}
                          </span>
                        )}
                        <span className="subline">
                          Code {odsCodeFor(row.key)} ·{' '}
                          {row.icbName || row.icbCode || 'ICB not recorded'} ·{' '}
                          {row.region || 'Region not recorded'}
                        </span>
                      </th>
                      <td>{row.typeLabel}</td>
                      <td>
                        <strong>{formatDoorValue(row.value, metric.unit)}</strong>
                      </td>
                      <td>{row.period}</td>
                      <td>
                        {metric.source_url ? (
                          <a href={metric.source_url} target="_blank" rel="noreferrer">
                            {metric.source} <span aria-hidden="true">↗</span>
                          </a>
                        ) : (
                          metric.source
                        )}
                        <span className="subline">fetched {formatDoorDate(metric.fetched_at)}</span>
                      </td>
                      <td>
                        <label className="metric-compare-toggle">
                          <input
                            type="checkbox"
                            checked={compareKeys.includes(row.key)}
                            disabled={
                              !compareKeys.includes(row.key) &&
                              compareKeys.length >= MAX_COMPARE_PROVIDERS
                            }
                            aria-label={`Compare ${row.name}`}
                            onChange={() => toggleCompare(row.key)}
                          />
                          <span>Compare</span>
                        </label>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager
              page={safePage}
              total={filteredRows.length}
              onChange={setPage}
              label={`Pages for providers with data for ${metric.label}`}
              jump
            />
            {compareNotice && (
              <p className="data-warning" role="status">
                {compareNotice}
              </p>
            )}
            {compareKeys.length > 0 && (
              <div className="metric-compare-tray" role="region" aria-label="Providers selected for comparison">
                <p className="data-note">
                  Selected for comparison ({compareKeys.length} of {MAX_COMPARE_PROVIDERS}). This
                  works the same way as Compare providers: add or remove providers here.
                </p>
                <ul className="compare-chips">
                  {compareKeys.map((key) => {
                    const name = providerNames.get(key) ?? key;
                    return (
                      <li key={key}>
                        <span>{name}</span>
                        <button
                          type="button"
                          aria-label={`Remove ${name}`}
                          onClick={() => toggleCompare(key)}
                        >
                          ×
                        </button>
                      </li>
                    );
                  })}
                </ul>
                <Link
                  className="data-button"
                  to={`/data/compare?codes=${compareKeys.map((key) => encodeURIComponent(key)).join(',')}`}
                >
                  Compare selected providers →
                </Link>
              </div>
            )}
          </>
        )}
      </section>

      <section className="data-section metric-map-section" aria-labelledby="metric-map-title">
        <div className="data-section-head">
          <h2 id="metric-map-title">Map of providers with a value</h2>
          <p className="data-note">
            {located.length.toLocaleString('en-GB')} of {rows.length.toLocaleString('en-GB')}{' '}
            providers with a value have coordinates and are plotted. Markers are clustered so the
            map stays usable on a phone. Tap a marker for the provider name, value, rank and period.
            Colours use the legend below in the published unit.
          </p>
        </div>
        {located.length > 0 ? (
          <>
            <div
              className="metric-legend"
              role="group"
              aria-label={`Map legend for ${metric.label}`}
            >
              <h3>Legend: {colouring.legendTitle}</h3>
              <ul>
                {colouring.bins.map((bin) => (
                  <li key={bin.label}>
                    <span
                      className="metric-legend-swatch"
                      style={{ backgroundColor: bin.colour }}
                      aria-hidden="true"
                    />
                    <span>
                      {bin.label} <span className="data-muted">({bin.count} mapped)</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
            <LazyMetricMap
              located={located}
              unit={metric.unit}
              totalRows={rows.length}
              bestRankByKey={bestRankByKey}
              colouring={colouring}
              mapLabel={`Map of ${located.length} providers with a value for ${metric.label}`}
            />
          </>
        ) : (
          <p className="data-status" role="status">
            No provider with a value has coordinates in this build, so there is no map to plot. All{' '}
            {rows.length.toLocaleString('en-GB')} providers stay in the ranking and are listed
            below as not mapped.
          </p>
        )}
        <div className="metric-unmapped" aria-labelledby="metric-unmapped-title">
          <h3 id="metric-unmapped-title">Providers not mapped ({unmappedCount})</h3>
          <p className="data-note">
            Providers without a postcode or without coordinates stay in the ranking. They are never
            dropped or shown as zero.
          </p>
          <NotMappedList rows={unmapped} ranks={bestRankByKey} unit={metric.unit} />
        </div>
      </section>

      <BreakdownSection
        id="metric-icb-title"
        title="By integrated care board (ICB)"
        tableTitle={`ICB breakdown for ${metric.label}`}
        result={icbBreakdown}
      />
      <BreakdownSection
        id="metric-region-title"
        title="By region"
        tableTitle={`Region breakdown for ${metric.label}`}
        result={regionBreakdown}
      />

      <section className="data-section" aria-labelledby="metric-missing-title">
        <div className="data-section-head">
          <h2 id="metric-missing-title">Providers without data</h2>
          <p className="data-note">
            {missing.length === 0
              ? 'Every provider of a covered type has a value for this metric.'
              : `${missing.length.toLocaleString('en-GB')} providers of the covered types have no value for this metric in this build. They are not shown as zero.`}{' '}
            Missing counts cover the provider types this metric is held for; directory-only records
            with no data are not counted. Covered types:{' '}
            {applicableTypes.join(', ')}.
          </p>
        </div>
        {missing.length > 0 && (
          <>
            {Object.keys(missingByType).length > 0 && (
              <ul className="metric-missing-types" aria-label="Providers without data by type">
                {Object.entries(missingByType).map(([type, count]) => (
                  <li key={type}>
                    <span className="data-chip is-gap">
                      {type.replace(/_/g, ' ')}: {count}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <div
              className="data-table-wrap"
              tabIndex={0}
              role="region"
              aria-label={`Providers without data for ${metric.label}`}
            >
              <table
                className="data-table metric-table"
                aria-label={`Providers without data for ${metric.label}`}
              >
                <caption className="data-caption">
                  Providers of covered types that do not hold a value for {metric.label} in this
                  build. Follow a provider link to its Find my provider page.
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Provider</th>
                    <th scope="col">Provider type</th>
                    <th scope="col">Compare</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleMissing.map((row) => (
                    <tr key={row.key}>
                      <th scope="row">
                        <Link to={`/data/find?provider=${encodeURIComponent(row.key)}`}>
                          {row.name}
                        </Link>
                      </th>
                      <td>{row.typeLabel}</td>
                      <td>
                        <label className="metric-compare-toggle">
                          <input
                            type="checkbox"
                            checked={compareKeys.includes(row.key)}
                            disabled={
                              !compareKeys.includes(row.key) &&
                              compareKeys.length >= MAX_COMPARE_PROVIDERS
                            }
                            aria-label={`Compare ${row.name}`}
                            onChange={() => toggleCompare(row.key)}
                          />
                          <span>Compare</span>
                        </label>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager
              page={safeMissingPage}
              total={missing.length}
              onChange={setMissingPage}
              label={`Pages for providers without data for ${metric.label}`}
            />
          </>
        )}
      </section>
    </>
  );
}

export function DataMetricPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const metricId = searchParams.get('metric') ?? '';
  const [metricSearch, setMetricSearch] = useState('');
  const [metricMode, setMetricMode] = useState<'curated' | 'tables'>('curated');
  const [themeFilter, setThemeFilter] = useState('');
  const [tableFilter, setTableFilter] = useState('');

  const { data: catalog, isPending, isError } = useQuery({
    queryKey: ['data-door-catalog'],
    queryFn: fetchDataDoorCatalog,
    staleTime: Infinity,
    retry: false,
  });

  const providerCatalogQuery = useQuery({
    queryKey: ['data-door-provider-catalog'],
    queryFn: fetchDataDoorProviderCatalog,
    staleTime: Infinity,
    retry: false,
  });
  const providerCatalog: DataDoorProviderCatalog | null = providerCatalogQuery.data ?? null;

  const curatedMetrics = useMemo<DataDoorMetric[]>(() => catalog?.metrics ?? [], [catalog]);
  const tableMetrics = useMemo<DataDoorMetric[]>(() => {
    if (!providerCatalog) return [];
    return providerCatalog.metrics.map((entry) => {
      const table = providerCatalog.tables[entry.table];
      return expandProviderMetric(entry, table, providerCatalog.theme);
    });
  }, [providerCatalog]);
  const allMetrics = useMemo<DataDoorMetric[]>(
    () => [...curatedMetrics, ...tableMetrics],
    [curatedMetrics, tableMetrics],
  );

  const providerTables = useMemo(() => {
    if (!providerCatalog) return [];
    return Object.values(providerCatalog.tables).sort(
      (left, right) => right.metrics_count - left.metrics_count || left.title.localeCompare(right.title),
    );
  }, [providerCatalog]);

  const selected = useMemo(
    () => allMetrics.find((metric) => metric.id === metricId) ?? null,
    [allMetrics, metricId],
  );
  const isProviderMetric = Boolean(selected?.table && selected?.shard);

  useEffect(() => {
    if (selected) setMetricMode(selected.table && selected.shard ? 'tables' : 'curated');
    // Only follow the selected metric; the tabs stay free for browsing after that.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?.id]);

  const metricQuery = useQuery({
    queryKey: ['data-door-metric', selected?.file],
    queryFn: () => fetchDataDoorMetric(selected?.file ?? ''),
    enabled: Boolean(selected && !isProviderMetric),
    staleTime: Infinity,
    retry: false,
  });

  const providerMetricQuery = useQuery({
    queryKey: ['data-door-provider-metric', selected?.shard, selected?.id],
    queryFn: () => fetchDataDoorProviderMetric(selected?.shard ?? '', selected?.id ?? ''),
    enabled: Boolean(selected && isProviderMetric),
    staleTime: Infinity,
    retry: false,
  });

  const locationsQuery = useQuery({
    queryKey: ['data-door-locations'],
    queryFn: fetchDataDoorLocations,
    enabled: Boolean(selected && !isProviderMetric),
    staleTime: Infinity,
    retry: false,
  });

  const trustsQuery = useQuery({
    queryKey: ['data-door-trusts'],
    queryFn: fetchDataDoorTrusts,
    enabled: Boolean(selected && isProviderMetric),
    staleTime: Infinity,
    retry: false,
  });
  const trustMap = useMemo(
    () => trustDirectoryMap(trustsQuery.data?.rows),
    [trustsQuery.data],
  );

  const built = useMemo(() => {
    if (!selected) return { rows: [] as MetricValueRow[], missing: [] as MetricMissingRow[] };
    if (isProviderMetric) {
      if (!providerMetricQuery.data || !trustsQuery.data) {
        return { rows: [] as MetricValueRow[], missing: [] as MetricMissingRow[] };
      }
      return rowsFromSparseMetric(selected.id, providerMetricQuery.data, trustMap);
    }
    if (!metricQuery.data) return { rows: [] as MetricValueRow[], missing: [] as MetricMissingRow[] };
    return {
      rows: rowsFromLegacyMetric(metricQuery.data, locationsQuery.data),
      missing: missingFromLegacyMetric(metricQuery.data),
    };
  }, [
    selected,
    isProviderMetric,
    providerMetricQuery.data,
    trustsQuery.data,
    trustMap,
    metricQuery.data,
    locationsQuery.data,
  ]);

  const missingByType = useMemo(() => {
    if (!isProviderMetric) return metricQuery.data?.missing_by_type ?? {};
    const counts: Record<string, number> = {};
    for (const row of built.missing) {
      const key = row.type ?? row.typeLabel;
      counts[key] = (counts[key] ?? 0) + 1;
    }
    return counts;
  }, [isProviderMetric, metricQuery.data, built.missing]);

  const needle = metricSearch.trim().toLowerCase();
  const matchesSearch = (metric: DataDoorMetric) => {
    if (!needle) return true;
    const haystack = `${metric.label} ${metric.source} ${metric.id} ${metric.theme} ${metric.table_title ?? ''}`;
    return haystack.toLowerCase().includes(needle);
  };
  const modeMetrics = metricMode === 'curated' ? curatedMetrics : tableMetrics;
  const otherModeMatches = useMemo(() => {
    if (!needle) return 0;
    const other = metricMode === 'curated' ? tableMetrics : curatedMetrics;
    return other.filter((metric) => {
      const haystack = `${metric.label} ${metric.source} ${metric.id} ${metric.theme} ${metric.table_title ?? ''}`;
      return haystack.toLowerCase().includes(needle);
    }).length;
  }, [needle, metricMode, curatedMetrics, tableMetrics]);
  const questionCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const metric of curatedMetrics) {
      const group = questionForTheme(metric.theme);
      counts[group] = (counts[group] ?? 0) + 1;
    }
    return counts;
  }, [curatedMetrics]);
  const filteredThemes = useMemo(() => {
    if (metricMode === 'curated') {
      return QUESTION_GROUPS.map((group) => ({
        key: group,
        label: group,
        metric_count: questionCounts[group] ?? 0,
        metrics: curatedMetrics.filter((metric) => {
          if (questionForTheme(metric.theme) !== group) return false;
          if (themeFilter && themeFilter !== group) return false;
          return matchesSearch(metric);
        }),
      })).filter((group) => group.metrics.length > 0);
    }
    return providerTables
      .filter((table) => !tableFilter || table.key === tableFilter)
      .map((table) => ({
        key: table.key,
        label: table.title,
        metric_count: table.metrics_count,
        metrics: tableMetrics.filter((metric) => {
          if (metric.table !== table.key) return false;
          return matchesSearch(metric);
        }),
      }))
      .filter((table) => table.metrics.length > 0);
    // matchesSearch and questionCounts derive from the listed dependencies.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [metricMode, curatedMetrics, tableMetrics, themeFilter, tableFilter, needle, providerTables, questionCounts]);

  const filteredCount = filteredThemes.reduce((total, theme) => total + theme.metrics.length, 0);
  const cappedThemes = useMemo(() => {
    let remaining = OPTION_LIMIT;
    return filteredThemes
      .map((theme) => {
        const metrics = theme.metrics.slice(0, Math.max(0, remaining));
        remaining -= metrics.length;
        return { ...theme, metrics };
      })
      .filter((theme) => theme.metrics.length > 0);
  }, [filteredThemes]);
  const optionListCapped = filteredCount > OPTION_LIMIT;

  const chooseMetric = (id: string) => {
    setSearchParams(id ? { metric: id } : {});
  };

  const valuesPending = selected
    ? isProviderMetric
      ? providerMetricQuery.isPending || trustsQuery.isPending
      : metricQuery.isPending
    : false;
  const valuesError = selected
    ? isProviderMetric
      ? providerMetricQuery.isError ||
        trustsQuery.isError ||
        (!providerMetricQuery.isPending && !providerMetricQuery.data) ||
        (!trustsQuery.isPending && !trustsQuery.data)
      : metricQuery.isError
    : false;

  return (
    <div className="data-page metric-page">
      <header className="data-hero">
        <p className="data-eyebrow">Data door · One metric across every provider</p>
        <h1>One metric across every provider.</h1>
        <p className="data-lede">
          Pick any metric we hold and see every provider that has a value for it, with the value,
          period, source and fetch date. Rank providers best to worst where the source publishes the
          better direction, or order by value only where it does not. Plot them on the map, read
          the ICB and region breakdowns with the method stated, and open any provider&apos;s Find my
          provider page. Metrics cover the curated series and every provider table.
        </p>
      </header>

      <section className="data-panel metric-picker" aria-labelledby="metric-picker-title">
        <h2 id="metric-picker-title">Choose a metric</h2>
        {isPending && <p className="data-status">Loading the metric catalogue…</p>}
        {isError && (
          <p className="data-warning" role="status">
            The metric catalogue is not available in this build.
          </p>
        )}
        {catalog && (
          <>
            <div className="metric-mode-tabs" role="tablist" aria-label="Metric catalogue mode">
              <button
                type="button"
                role="tab"
                aria-selected={metricMode === 'curated'}
                className={`metric-mode-tab${metricMode === 'curated' ? ' is-active' : ''}`}
                onClick={() => {
                  setMetricMode('curated');
                  setThemeFilter('');
                }}
              >
                Curated measures ({curatedMetrics.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={metricMode === 'tables'}
                className={`metric-mode-tab${metricMode === 'tables' ? ' is-active' : ''}`}
                onClick={() => {
                  setMetricMode('tables');
                  setTableFilter('');
                }}
              >
                All published tables ({tableMetrics.length.toLocaleString('en-GB')})
              </button>
            </div>
            <p className="data-note">
              {metricMode === 'curated'
                ? 'Curated measures answer common questions, grouped by the question they help with. Search here or switch to All published tables for every metric in the 30 published provider tables.'
                : 'All published tables holds every metric in the 30 pinned nhs-public-data provider tables, grouped by source table. Search works across this full set.'}
            </p>
            <div className="compare-controls metric-picker-controls">
              <div className="data-field">
                <label className="data-field-label" htmlFor="metric-search">
                  Search metrics
                </label>
                <input
                  id="metric-search"
                  className="data-input"
                  type="search"
                  value={metricSearch}
                  placeholder={
                    metricMode === 'curated'
                      ? 'For example: A&E, beds, CQC rating, SHMI or QOF'
                      : 'Search all 11,774 published table metrics'
                  }
                  autoComplete="off"
                  onChange={(event) => setMetricSearch(event.target.value)}
                />
              </div>
              {metricMode === 'curated' ? (
                <div className="data-field">
                  <label className="data-field-label" htmlFor="metric-theme-filter">
                    Filter by question
                  </label>
                  <select
                    id="metric-theme-filter"
                    className="data-input"
                    value={themeFilter}
                    onChange={(event) => setThemeFilter(event.target.value)}
                  >
                    <option value="">All questions ({curatedMetrics.length} curated measures)</option>
                    {QUESTION_GROUPS.map((group) => (
                      <option key={group} value={group} disabled={(questionCounts[group] ?? 0) === 0}>
                        {group} ({questionCounts[group] ?? 0})
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                providerTables.length > 0 && (
                  <div className="data-field">
                    <label className="data-field-label" htmlFor="metric-table-filter">
                      Filter by source table
                    </label>
                    <select
                      id="metric-table-filter"
                      className="data-input"
                      value={tableFilter}
                      onChange={(event) => setTableFilter(event.target.value)}
                    >
                      <option value="">
                        All source tables ({providerTables.length} tables ·{' '}
                        {providerCatalog?.metrics.length ?? 0} metrics)
                      </option>
                      {providerTables.map((table) => (
                        <option key={table.key} value={table.key}>
                          {shortLabel(table.title, 80)} ({table.metrics_count})
                        </option>
                      ))}
                    </select>
                  </div>
                )
              )}
            </div>
            <label className="data-field-label" htmlFor="metric-choice">
              Metric
            </label>
            <select
              id="metric-choice"
              className="data-input"
              value={selected?.id ?? ''}
              onChange={(event) => chooseMetric(event.target.value)}
            >
              <option value="">
                Select a metric ({filteredCount} shown in {metricMode === 'curated' ? 'curated measures' : 'all published tables'})
              </option>
              {cappedThemes.map((theme) => (
                <optgroup key={theme.key} label={theme.label}>
                  {theme.metrics.map((metric) => (
                    <option key={metric.id} value={metric.id}>
                      {shortLabel(metric.label)} · {metric.provider_count} providers
                    </option>
                  ))}
                </optgroup>
              ))}
              {metricMode === 'curated' &&
                !needle.trim() &&
                !themeFilter &&
                QUESTION_GROUPS.filter((group) => (questionCounts[group] ?? 0) === 0).map((group) => (
                  <optgroup key={`empty-${group}`} label={group}>
                    <option value="" disabled>
                      No curated measure held yet — see All published tables
                    </option>
                  </optgroup>
                ))}
            </select>
            <p className="data-status" role="status">
              {filteredCount === 0
                ? `No metric matches that search in ${metricMode === 'curated' ? 'curated measures' : 'all published tables'}.`
                : `${filteredCount.toLocaleString('en-GB')} of ${modeMetrics.length.toLocaleString('en-GB')} ${metricMode === 'curated' ? 'curated measures' : 'published table metrics'} shown across ${filteredThemes.length} ${metricMode === 'curated' ? 'question group' : 'source table'}${filteredThemes.length === 1 ? '' : 's'}.`}
              {optionListCapped &&
                ` The select shows the first ${OPTION_LIMIT} matching metrics. Use search or the source table filter to find another.`}
              {needle && otherModeMatches > 0 && (
                <>
                  {' '}
                  {otherModeMatches.toLocaleString('en-GB')} match
                  {otherModeMatches === 1 ? '' : 'es'} in{' '}
                  {metricMode === 'curated' ? 'All published tables' : 'Curated measures'}.{' '}
                  <button
                    type="button"
                    className="metric-mode-switch"
                    onClick={() => setMetricMode(metricMode === 'curated' ? 'tables' : 'curated')}
                  >
                    Search there
                  </button>
                </>
              )}
            </p>
            {metricMode === 'curated' && (questionCounts.Workforce ?? 0) === 0 && (
              <p className="data-note">
                No curated workforce measure is held yet. Workforce and finance figures are in All
                published tables.
              </p>
            )}
            {catalog.provider_table_metrics ? (
              <p className="data-note">
                This catalogue includes {catalog.metrics.length} curated metrics and{' '}
                {catalog.provider_table_metrics.toLocaleString('en-GB')} metrics across{' '}
                {catalog.provider_tables ?? 0} provider tables from the pinned nhs-public-data
                release.
              </p>
            ) : null}
          </>
        )}

        {selected && (
          <div className="metric-selected-meta" role="status" aria-label="Chosen metric details">
            <span><b>Theme:</b> {selected.theme}{selected.table_title ? ` · ${selected.table_title}` : ''}</span>
            <span>
              <b>Period:</b>{' '}
              {(() => {
                const periods = [...new Set(built.rows.map((row) => row.period))].sort();
                if (periods.length === 0) {
                  if (selected.period_first && selected.period_last) {
                    return selected.period_first === selected.period_last
                      ? selected.period_first
                      : `${selected.period_first} to ${selected.period_last}`;
                  }
                  return selected.period_first ?? 'Loading…';
                }
                return periods.length === 1 ? periods[0] : `${periods[0]} to ${periods[periods.length - 1]}`;
              })()}
            </span>
            <span><b>Providers with a value:</b> {(built.rows.length || selected.provider_count).toLocaleString('en-GB')}</span>
            <span><b>Missing:</b> {(built.missing.length || selected.missing_count).toLocaleString('en-GB')} (not held)</span>
          </div>
        )}
      </section>

      {metricId && !isPending && catalog && !selected && !providerCatalogQuery.isPending && (
        <p className="data-warning" role="status">
          The metric “{metricId}” is not in this build. Choose a metric above.
        </p>
      )}
      {metricId && providerCatalogQuery.isPending && !selected && (
        <p className="data-status" role="status">
          Loading the provider-table metric catalogue…
        </p>
      )}

      {selected && valuesPending && (
        <p className="data-status" role="status">
          Loading every provider with data for {selected.label}…
        </p>
      )}
      {selected && valuesError && (
        <p className="data-warning" role="status">
          The values for {selected.label} are not available in this build.
        </p>
      )}

      {selected && !valuesPending && !valuesError && (
        <article className="metric-detail" aria-label={`${selected.label} across providers`}>
          <header className="data-section-head">
            <p className="data-eyebrow">{selected.theme}</p>
            <h2>{selected.label}</h2>
            {selected.extract && (
              <p className="data-note">
                <span className="data-chip is-held">Full extract</span> {selected.extract}.{' '}
                {selected.table ? (
                  'Values are shown as published, one metric across trust providers.'
                ) : (
                  <>
                    The rest of the newer nhs-public-data snapshot is summarised only on the{' '}
                    <Link to="/data/bulk">bulk data page</Link>.
                  </>
                )}
              </p>
            )}
            {selected.table && selected.table_title && (
              <div className="metric-table-rule">
                <p>
                  <b>{selected.table_title}</b>
                </p>
                {selected.rule && <p>{selected.rule}</p>}
                {selected.footnote && <p>{selected.footnote}</p>}
                {selected.unit_note && <p>{selected.unit_note}</p>}
              </div>
            )}
            {!selected.table && selected.note && <p className="data-note">{selected.note}</p>}
            <p className="data-note">
              Source:{' '}
              {selected.source_url ? (
                <a href={selected.source_url} target="_blank" rel="noreferrer">
                  {selected.source} <span aria-hidden="true">↗</span>
                </a>
              ) : (
                selected.source
              )}{' '}
              · fetched {formatDoorDate(selected.fetched_at)} · metric ID {selected.id}
            </p>
          </header>
          <MetricData
            key={selected.id}
            metric={selected}
            rows={built.rows}
            missing={built.missing}
            missingByType={missingByType}
            applicableTypes={selected.applicable_types ?? metricQuery.data?.applicable_types ?? []}
          />
        </article>
      )}
    </div>
  );
}

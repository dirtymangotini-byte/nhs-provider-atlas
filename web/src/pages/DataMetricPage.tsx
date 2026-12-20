import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { fetchDataDoorCatalog, fetchDataDoorMetric } from '../api/client';
import type {
  DataDoorMetric,
  DataDoorMetricFile,
  DataDoorMetricHolder,
  DataDoorMetricMissing,
} from '../api/data-door-types';
import { formatDoorDate, formatDoorValue } from '../lib/dataDoorV2';

const PAGE_SIZE = 50;

type SortOption = 'value-desc' | 'value-asc' | 'name-asc' | 'type-asc';

function sortHolders(
  rows: DataDoorMetricHolder[],
  metric: DataDoorMetric,
  sort: SortOption,
): DataDoorMetricHolder[] {
  const copy = [...rows];
  if (sort === 'name-asc') {
    return copy.sort((left, right) => left[1].localeCompare(right[1]));
  }
  if (sort === 'type-asc') {
    return copy.sort(
      (left, right) => left[2].localeCompare(right[2]) || left[1].localeCompare(right[1]),
    );
  }
  if (metric.value_type === 'number') {
    return copy.sort((left, right) => {
      const a = Number(left[3]);
      const b = Number(right[3]);
      const diff = sort === 'value-desc' ? b - a : a - b;
      return diff || left[1].localeCompare(right[1]);
    });
  }
  return copy.sort((left, right) => {
    const diff = String(left[3]).localeCompare(String(right[3]));
    return (sort === 'value-desc' ? -diff : diff) || left[1].localeCompare(right[1]);
  });
}

function Pager({
  page,
  total,
  onChange,
  label,
}: {
  page: number;
  total: number;
  onChange: (page: number) => void;
  label: string;
}) {
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  if (pages <= 1) return null;
  const start = (page - 1) * PAGE_SIZE + 1;
  const end = Math.min(total, page * PAGE_SIZE);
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
    </div>
  );
}

function MetricData({
  metric,
  file,
}: {
  metric: DataDoorMetric;
  file: DataDoorMetricFile;
}) {
  const [sort, setSort] = useState<SortOption>('value-desc');
  const [page, setPage] = useState(1);
  const [missingPage, setMissingPage] = useState(1);

  useEffect(() => {
    setPage(1);
    setMissingPage(1);
  }, [metric.id, sort]);

  const sorted = useMemo(() => sortHolders(file.has, metric, sort), [file.has, metric, sort]);
  const ranked = sort === 'value-desc' || sort === 'value-asc';
  const ranks = useMemo(() => {
    if (!ranked) return [];
    const output: number[] = [];
    let lastValue: string | number | null = null;
    let lastRank = 0;
    sorted.forEach((row, index) => {
      if (lastValue !== null && row[3] === lastValue) output.push(lastRank);
      else {
        output.push(index + 1);
        lastRank = index + 1;
        lastValue = row[3];
      }
    });
    return output;
  }, [ranked, sorted]);

  const pages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  const safePage = Math.min(page, pages);
  const visible = sorted.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const missingPages = Math.max(1, Math.ceil(file.missing.length / PAGE_SIZE));
  const safeMissingPage = Math.min(missingPage, missingPages);
  const visibleMissing = file.missing.slice(
    (safeMissingPage - 1) * PAGE_SIZE,
    safeMissingPage * PAGE_SIZE,
  );

  return (
    <>
      <section className="data-summary metric-summary" aria-label="Metric coverage">
        <div className="data-summary-card">
          <b>{file.has_count.toLocaleString('en-GB')}</b>
          <span>Providers with data</span>
          <small>
            {file.applicable_types.length} provider type
            {file.applicable_types.length === 1 ? '' : 's'} covered by this metric
          </small>
        </div>
        <div className="data-summary-card">
          <b>{file.missing_count.toLocaleString('en-GB')}</b>
          <span>Providers without data</span>
          <small>
            Of covered provider types · missing is not zero
          </small>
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
            <a href={metric.source_url} target="_blank" rel="noreferrer">
              {metric.source} <span aria-hidden="true">↗</span>
            </a>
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
        </div>
        {file.has.length === 0 ? (
          <p className="data-status" role="status">
            No provider in this build has data for this metric.
          </p>
        ) : (
          <>
            <div className="data-field metric-sort">
              <label className="data-field-label" htmlFor="metric-sort">
                Sort providers
              </label>
              <select
                id="metric-sort"
                className="data-input"
                value={sort}
                onChange={(event) => setSort(event.target.value as SortOption)}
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
                  </tr>
                </thead>
                <tbody>
                  {visible.map(([key, name, typeLabelText, value, period], index) => (
                    <tr key={key}>
                      {ranked && <td>{ranks[(safePage - 1) * PAGE_SIZE + index]}</td>}
                      <th scope="row">
                        <Link to={`/data/find?provider=${encodeURIComponent(key)}`}>{name}</Link>
                      </th>
                      <td>{typeLabelText}</td>
                      <td>
                        <strong>{formatDoorValue(value, metric.unit)}</strong>
                      </td>
                      <td>{period}</td>
                      <td>
                        <a href={metric.source_url} target="_blank" rel="noreferrer">
                          {metric.source} <span aria-hidden="true">↗</span>
                        </a>
                        <span className="subline">fetched {formatDoorDate(metric.fetched_at)}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager
              page={safePage}
              total={sorted.length}
              onChange={setPage}
              label={`Pages for providers with data for ${metric.label}`}
            />
          </>
        )}
      </section>

      <section className="data-section" aria-labelledby="metric-missing-title">
        <div className="data-section-head">
          <h2 id="metric-missing-title">Providers without data</h2>
          <p className="data-note">
            {file.missing_count === 0
              ? 'Every provider of a covered type has a value for this metric.'
              : `${file.missing_count.toLocaleString('en-GB')} providers of the covered types have no value for this metric in this build. They are not shown as zero.`}{' '}
            Missing counts cover the provider types this metric is held for; directory-only
            records with no data are not counted. Covered types:{' '}
            {file.applicable_types
              .map((type) => type)
              .join(', ')}
            .
          </p>
        </div>
        {file.missing_count > 0 && (
          <>
            {Object.keys(file.missing_by_type).length > 0 && (
              <ul className="metric-missing-types" aria-label="Providers without data by type">
                {Object.entries(file.missing_by_type).map(([type, count]) => (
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
                  </tr>
                </thead>
                <tbody>
                  {visibleMissing.map(([key, name, typeLabelText]: DataDoorMetricMissing) => (
                    <tr key={key}>
                      <th scope="row">
                        <Link to={`/data/find?provider=${encodeURIComponent(key)}`}>{name}</Link>
                      </th>
                      <td>{typeLabelText}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager
              page={safeMissingPage}
              total={file.missing.length}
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
  const [themeFilter, setThemeFilter] = useState('');

  const { data: catalog, isPending, isError } = useQuery({
    queryKey: ['data-door-catalog'],
    queryFn: fetchDataDoorCatalog,
    staleTime: Infinity,
    retry: false,
  });

  const selected = useMemo(
    () => catalog?.metrics.find((metric) => metric.id === metricId) ?? null,
    [catalog, metricId],
  );

  const metricQuery = useQuery({
    queryKey: ['data-door-metric', selected?.file],
    queryFn: () => fetchDataDoorMetric(selected?.file ?? ''),
    enabled: Boolean(selected),
    staleTime: Infinity,
    retry: false,
  });

  const needle = metricSearch.trim().toLowerCase();
  const filteredThemes = useMemo(() => {
    if (!catalog) return [];
    return catalog.themes
      .filter((theme) => !themeFilter || theme.key === themeFilter)
      .map((theme) => ({
        ...theme,
        metrics: catalog.metrics.filter(
          (metric) =>
            metric.theme === theme.key &&
            (!needle ||
              `${metric.label} ${metric.source} ${metric.id}`.toLowerCase().includes(needle)),
        ),
      }))
      .filter((theme) => theme.metrics.length > 0);
  }, [catalog, needle, themeFilter]);

  const filteredCount = filteredThemes.reduce((total, theme) => total + theme.metrics.length, 0);

  const chooseMetric = (id: string) => {
    setSearchParams(id ? { metric: id } : {});
  };

  return (
    <div className="data-page metric-page">
      <header className="data-hero">
        <p className="data-eyebrow">Data door · One metric across every provider</p>
        <h1>One metric across every provider.</h1>
        <p className="data-lede">
          Pick any metric we hold and see every provider that has a value for it, with the value,
          period, source and fetch date. Sort or rank the table, see how many providers hold the
          metric and which do not, and open any provider&apos;s Find my provider page. Metrics are
          grouped by theme and can be searched or filtered.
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
            <div className="compare-controls">
              <div className="data-field">
                <label className="data-field-label" htmlFor="metric-search">
                  Search metrics
                </label>
                <input
                  id="metric-search"
                  className="data-input"
                  type="search"
                  value={metricSearch}
                  placeholder="For example: A&E, beds, CQC rating or QOF"
                  autoComplete="off"
                  onChange={(event) => setMetricSearch(event.target.value)}
                />
              </div>
              <div className="data-field">
                <label className="data-field-label" htmlFor="metric-theme-filter">
                  Filter by theme
                </label>
                <select
                  id="metric-theme-filter"
                  className="data-input"
                  value={themeFilter}
                  onChange={(event) => setThemeFilter(event.target.value)}
                >
                  <option value="">All themes ({catalog.metrics.length} metrics)</option>
                  {catalog.themes.map((theme) => (
                    <option key={theme.key} value={theme.key}>
                      {theme.label} ({theme.metric_count})
                    </option>
                  ))}
                </select>
              </div>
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
              <option value="">Select a metric ({filteredCount} shown)</option>
              {filteredThemes.map((theme) => (
                <optgroup key={theme.key} label={theme.label}>
                  {theme.metrics.map((metric) => (
                    <option key={metric.id} value={metric.id}>
                      {metric.label} · {metric.provider_count} providers
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            <p className="data-status" role="status">
              {filteredCount === 0
                ? 'No metric matches that search and theme.'
                : `${filteredCount} of ${catalog.metrics.length} metrics shown across ${filteredThemes.length} theme${filteredThemes.length === 1 ? '' : 's'}, grouped by theme.`}
            </p>
          </>
        )}
      </section>

      {metricId && !isPending && catalog && !selected && (
        <p className="data-warning" role="status">
          The metric “{metricId}” is not in this build. Choose a metric above.
        </p>
      )}

      {selected && metricQuery.isPending && (
        <p className="data-status" role="status">
          Loading every provider with data for {selected.label}…
        </p>
      )}
      {selected && metricQuery.isError && (
        <p className="data-warning" role="status">
          The values for {selected.label} are not available in this build.
        </p>
      )}

      {selected && metricQuery.data && (
        <article className="metric-detail" aria-label={`${selected.label} across providers`}>
          <header className="data-section-head">
            <p className="data-eyebrow">{selected.theme}</p>
            <h2>{selected.label}</h2>
            {selected.extract && (
              <p className="data-note">
                <span className="data-chip is-held">Full extract</span> {selected.extract}. The
                rest of the newer nhs-public-data snapshot is summarised only on the{' '}
                <Link to="/data/bulk">bulk data page</Link>.
              </p>
            )}
            <p className="data-note">
              {selected.note ? `${selected.note} ` : ''}
              Source:{' '}
              <a href={selected.source_url} target="_blank" rel="noreferrer">
                {selected.source} <span aria-hidden="true">↗</span>
              </a>{' '}
              · fetched {formatDoorDate(selected.fetched_at)} · metric ID {selected.id}
            </p>
          </header>
          <MetricData metric={selected} file={metricQuery.data} />
        </article>
      )}
    </div>
  );
}

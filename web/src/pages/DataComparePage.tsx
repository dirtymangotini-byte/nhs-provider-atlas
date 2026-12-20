import { useQueries, useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  fetchDataDoorCatalog,
  fetchDataDoorProfile,
} from '../api/client';
import type { DataDoorProfile } from '../api/data-door-types';
import {
  buildCompareRow,
  formatDoorDate,
  MAX_COMPARE_PROVIDERS,
  parseProviderList,
  type CompareRow,
} from '../lib/dataDoorV2';
import { CsvTableButton } from '../components/CsvButton';
import { useProviderSearch } from '../lib/useProviderSearch';

const LEGACY_TYPE_MAP: Record<string, string> = {
  acute: 'acute_trust',
  specialist: 'specialist_acute_trust',
  ambulance: 'ambulance_trust',
  mental_health_community: 'mental_health_community_trust',
};

function initialTypeParam(raw: string | null): string {
  if (!raw) return '';
  return LEGACY_TYPE_MAP[raw] ?? raw;
}

function MetricPicker({
  rows,
  catalogThemes,
  effective,
  onToggle,
  onSelectLikeForLike,
  onSelectAll,
  onClear,
  query,
  setQuery,
  theme,
  setTheme,
  providerNames,
}: {
  rows: CompareRow[];
  catalogThemes: { key: string; label: string }[];
  effective: Set<string>;
  onToggle: (id: string) => void;
  onSelectLikeForLike: () => void;
  onSelectAll: () => void;
  onClear: () => void;
  query: string;
  setQuery: (value: string) => void;
  theme: string;
  setTheme: (value: string) => void;
  providerNames: Map<string, string>;
}) {
  const needle = query.trim().toLowerCase();
  const availableThemes = catalogThemes.filter((item) =>
    rows.some((row) => row.metric.theme === item.key),
  );
  const filtered = rows.filter((row) => {
    if (theme && row.metric.theme !== theme) return false;
    if (!needle) return true;
    return `${row.metric.label} ${row.metric.source} ${row.metric.id} ${row.metric.theme}`
      .toLowerCase()
      .includes(needle);
  });
  const likeForLikeCount = rows.filter((row) => row.likeForLike).length;

  return (
    <section className="compare-metric-panel" aria-labelledby="compare-metrics-title">
      <div className="data-section-head">
        <h2 id="compare-metrics-title">Choose metrics to compare</h2>
        <p className="data-note">
          All {rows.length} metrics held for this selection are listed. {likeForLikeCount} are
          like-for-like: held by every selected provider in the same period with the same
          definition. The comparison starts with only the like-for-like metrics. Tick or untick any
          metric to add or remove it.
        </p>
      </div>
      <div className="compare-controls">
        <div className="data-field">
          <label className="data-field-label" htmlFor="compare-metric-search">
            Filter metrics by name or source
          </label>
          <input
            id="compare-metric-search"
            className="data-input"
            type="search"
            value={query}
            placeholder="For example: A&E, beds, CQC, QOF"
            autoComplete="off"
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        <div className="data-field">
          <label className="data-field-label" htmlFor="compare-metric-theme">
            Metric theme
          </label>
          <select
            id="compare-metric-theme"
            className="data-input"
            value={theme}
            onChange={(event) => setTheme(event.target.value)}
          >
            <option value="">All themes</option>
            {availableThemes.map((item) => (
              <option key={item.key} value={item.key}>
                {item.label}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="compare-metric-actions">
        <button type="button" className="data-button data-button--secondary" onClick={onSelectLikeForLike}>
          Like-for-like only
        </button>
        <button type="button" className="data-button data-button--secondary" onClick={onSelectAll}>
          Show all metrics
        </button>
        <button type="button" className="data-button data-button--secondary" onClick={onClear}>
          Clear metrics
        </button>
      </div>
      <p className="data-status" role="status">
        Showing {filtered.length} of {rows.length} metrics held for this selection;{' '}
        {effective.size} selected for the table.
      </p>
      {filtered.length === 0 ? (
        <p className="data-status">No metric matches that filter.</p>
      ) : (
        <ul className="compare-metric-list" aria-label="Metrics held for the selection">
          {filtered.map((row) => {
            const checked = effective.has(row.metric.id);
            const heldBy = row.cells.filter((cell) => cell.held).length;
            return (
              <li key={row.metric.id}>
                <label className="compare-metric-option">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => onToggle(row.metric.id)}
                  />
                  <span>
                    <b>{row.metric.label}</b>
                    <small>
                      {row.metric.theme} · {row.metric.source} · held by {heldBy} of{' '}
                      {providerNames.size} selected provider
                      {providerNames.size === 1 ? '' : 's'}
                    </small>
                    <small>
                      <span className={`data-chip ${row.likeForLike ? 'is-held' : 'is-gap'}`}>
                        {row.likeForLike ? 'Like-for-like' : 'Not like-for-like'}
                      </span>
                      {row.likeForLike
                        ? ` Period ${row.commonPeriod ?? 'not held'}`
                        : ` ${row.reason}${row.commonPeriod ? ` · ${row.commonPeriod}` : ''}`}
                    </small>
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export function DataComparePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const codes = useMemo(() => parseProviderList(searchParams), [searchParams]);
  const providerType = initialTypeParam(searchParams.get('type'));
  const chosenMetrics = useMemo<Set<string> | null>(() => {
    if (!searchParams.has('measures')) return null;
    return new Set((searchParams.get('measures') ?? '').split(',').filter(Boolean));
  }, [searchParams]);
  const [query, setQuery] = useState('');
  const [notice, setNotice] = useState('');
  const [metricQuery, setMetricQuery] = useState('');
  const [metricTheme, setMetricTheme] = useState('');

  const writeParams = (next: {
    codes?: string[];
    type?: string;
    measures?: Set<string> | null;
  }) => {
    const params = new URLSearchParams();
    const nextCodes = next.codes ?? codes;
    if (nextCodes.length > 0) params.set('codes', nextCodes.join(','));
    const nextType = next.type !== undefined ? next.type : providerType;
    if (nextType) params.set('type', nextType);
    const nextMeasures = next.measures !== undefined ? next.measures : chosenMetrics;
    if (nextMeasures !== null) params.set('measures', [...nextMeasures].join(','));
    setSearchParams(params, { replace: true });
  };

  const { needle, results, indexPending, searchPending } = useProviderSearch(query);

  const { data: catalog, isPending: catalogPending, isError: catalogError } = useQuery({
    queryKey: ['data-door-catalog'],
    queryFn: fetchDataDoorCatalog,
    staleTime: Infinity,
    retry: false,
  });

  const profileQueries = useQueries({
    queries: codes.map((key) => ({
      queryKey: ['data-door-profile', key],
      queryFn: () => fetchDataDoorProfile(key),
      staleTime: Infinity,
      retry: false,
    })),
  });

  const loadingProfiles = codes.length > 0 && profileQueries.some((item) => item.isPending);
  const profiles: DataDoorProfile[] = [];
  const missingKeys: string[] = [];
  const profilesByKey = new Map<string, DataDoorProfile>();
  codes.forEach((key, index) => {
    const item = profileQueries[index];
    if (item?.data) {
      profiles.push(item.data);
      profilesByKey.set(key, item.data);
    } else if (item && !item.isPending && !item.data) {
      missingKeys.push(key);
    }
  });
  const allRows = useMemo<CompareRow[]>(() => {
    if (!catalog || profiles.length === 0) return [];
    return catalog.metrics
      .filter((metric) => profiles.some((profile) => profile.m[metric.id]?.length))
      .map((metric) => buildCompareRow(metric, profiles));
  }, [catalog, profiles]);

  const likeForLikeIds = useMemo(
    () => new Set(allRows.filter((row) => row.likeForLike).map((row) => row.metric.id)),
    [allRows],
  );
  const availableIds = useMemo(() => new Set(allRows.map((row) => row.metric.id)), [allRows]);
  const effective = useMemo(() => {
    if (chosenMetrics === null) return likeForLikeIds;
    return new Set([...chosenMetrics].filter((id) => availableIds.has(id)));
  }, [availableIds, chosenMetrics, likeForLikeIds]);
  const displayRows = allRows.filter((row) => effective.has(row.metric.id));
  const unfairRows = displayRows.filter((row) => !row.likeForLike);

  const typeOptions = (catalog?.provider_types ?? [])
    .filter((item) => item.directory_count > 0 || item.key.includes('trust'))
    .sort((left, right) => left.label.localeCompare(right.label));

  const matching = useMemo(
    () =>
      results
        .filter((row) => !providerType || row.type === providerType)
        .slice(0, 12),
    [providerType, results],
  );

  const typeLabels = new Map((catalog?.provider_types ?? []).map((item) => [item.key, item.label]));
  const selectedTypeLabels = [...new Set(profiles.map((profile) => profile.tl))];
  const mixedTypes = selectedTypeLabels.length > 1;

  const toggleCode = (key: string) => {
    if (codes.includes(key)) {
      setNotice('');
      writeParams({ codes: codes.filter((item) => item !== key) });
      return;
    }
    if (codes.length >= MAX_COMPARE_PROVIDERS) {
      setNotice(`You can compare up to ${MAX_COMPARE_PROVIDERS} providers at once. Remove one to add another.`);
      return;
    }
    setNotice('');
    writeParams({ codes: [...codes, key] });
  };

  const toggleMetric = (id: string) => {
    const base = new Set(chosenMetrics === null ? effective : chosenMetrics);
    if (base.has(id)) base.delete(id);
    else base.add(id);
    writeParams({ measures: base });
  };

  return (
    <div className="data-page compare-page">
      <header className="data-hero">
        <p className="data-eyebrow">Data door · Compare providers</p>
        <h1>Compare any providers.</h1>
        <p className="data-lede">
          Pick up to {MAX_COMPARE_PROVIDERS} providers of any type. The comparison defaults to like
          for like: only metrics held by every selected provider with the same definition in the
          same period. When the selection mixes provider types, the page says so plainly and marks
          every metric that is not like-for-like. All metrics held for the selection are listed so
          you can add or remove them.
        </p>
      </header>

      <section className="compare-picker" aria-labelledby="compare-picker-title">
        <div className="data-section-head">
          <h2 id="compare-picker-title">Find providers to compare</h2>
          <p className="data-note">
            Search by name or code. Any provider type we hold data for can be selected and mixed.
          </p>
        </div>
        <div className="compare-controls">
          <div className="data-field">
            <label className="data-field-label" htmlFor="compare-provider-search">
              Search providers
            </label>
            <input
              id="compare-provider-search"
              className="data-input"
              type="search"
              value={query}
              placeholder="For example: Manchester, ICB, GP practice or care home"
              autoComplete="off"
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          <div className="data-field">
            <label className="data-field-label" htmlFor="compare-provider-type">
              Provider type
            </label>
            <select
              id="compare-provider-type"
              className="data-input"
              value={providerType}
              onChange={(event) => writeParams({ type: event.target.value })}
            >
              <option value="">All provider types</option>
              {typeOptions.map((item) => (
                <option key={item.key} value={item.key}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>
        </div>
        <p className="data-status" role="status">
          {needle.length < 2
            ? indexPending || searchPending
              ? 'Loading the provider index…'
              : 'Type at least 2 letters to search every provider we hold data for.'
            : searchPending && results.length === 0
              ? 'Searching providers…'
              : matching.length === 0
                ? 'No provider matches that search and provider type.'
                : `Showing ${matching.length} provider${matching.length === 1 ? '' : 's'} matching “${query.trim()}”.`}
        </p>
        {notice && (
          <p className="data-warning" role="status">
            {notice}
          </p>
        )}
        {needle.length >= 2 && matching.length > 0 && (
          <ul className="compare-options" aria-label="Providers to add">
            {matching.map((row) => {
              const checked = codes.includes(row.key);
              const atLimit = !checked && codes.length >= MAX_COMPARE_PROVIDERS;
              return (
                <li key={row.key}>
                  <label className={`compare-option${atLimit ? ' is-disabled' : ''}`}>
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={atLimit}
                      onChange={() => toggleCode(row.key)}
                    />
                    <span>
                      <b>{row.name}</b>
                      <small>
                        {row.type_label}
                        {row.code ? ` · ${row.code}` : ''}
                        {row.region ? ` · ${row.region}` : ''}
                        {row.postcode ? ` · ${row.postcode}` : ''}
                        {row.has_data ? '' : ' · directory record'}
                      </small>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {catalogError && (
        <p className="data-warning" role="status">
          The data-door catalogue is not available in this build, so comparisons cannot be built.
        </p>
      )}
      {(catalogPending || (codes.length > 0 && loadingProfiles)) && (
        <p className="data-status" role="status">
          Loading the selected provider profiles…
        </p>
      )}

      {missingKeys.length > 0 && (
        <p className="data-warning" role="status">
          These providers in the address are not in this data build and were ignored:{' '}
          {missingKeys.join(', ')}.
        </p>
      )}

      {codes.length > 0 && (
        <section className="compare-selected" aria-label="Selected providers">
          <div className="data-section-head">
            <h2>
              Selected providers ({codes.length} of {MAX_COMPARE_PROVIDERS})
            </h2>
            <button
              type="button"
              className="data-button data-button--secondary"
              onClick={() => {
                writeParams({ codes: [] });
                setNotice('');
              }}
            >
              Clear all
            </button>
          </div>
          <ul className="compare-chips">
            {codes.map((key) => {
              const profile = profilesByKey.get(key);
              const label = profile?.n ?? key;
              return (
                <li key={key}>
                  <span>
                    {profile ? (
                      <Link to={`/data/find?provider=${encodeURIComponent(key)}`}>{label}</Link>
                    ) : (
                      label
                    )}
                    <small> · {profile?.tl ?? 'Loading type…'}</small>
                  </span>
                  <button
                    type="button"
                    aria-label={`Remove ${label}`}
                    onClick={() => toggleCode(key)}
                  >
                    ×
                  </button>
                </li>
              );
            })}
          </ul>
          {mixedTypes && (
            <p className="data-warning" role="status">
              <b>Mixed provider types.</b> This selection mixes {selectedTypeLabels.join(', ')}.
              Different types often publish different metrics, periods and definitions. Rows marked
              like-for-like use the same metric definition and the same period for every provider.
              Any other row is shown for reference only, with each provider&apos;s latest held value
              and period, and is never treated as a fair comparison.
            </p>
          )}
        </section>
      )}

      {codes.length === 0 ? (
        <section className="data-panel data-empty" aria-label="Comparison table empty">
          <h2>No providers selected yet.</h2>
          <p>
            Search and tick providers above, or open the{' '}
            <Link to="/data/league">NOF league table</Link> or{' '}
            <Link to="/data/metric">one metric across every provider</Link> to find providers.
          </p>
          <p className="data-note">
            The Data door holds profiles for trusts, ICBs, regions, local authorities, GP practices
            and CQC-rated providers. Pick any mix and the table explains what can fairly be compared.
          </p>
        </section>
      ) : (
        catalog &&
        !loadingProfiles && (
          <>
            {profiles.length > 0 && (
              <MetricPicker
                rows={allRows}
                catalogThemes={(catalog.themes ?? []).map((theme) => ({
                  key: theme.key,
                  label: theme.label,
                }))}
                effective={effective}
                onToggle={toggleMetric}
                onSelectLikeForLike={() => writeParams({ measures: null })}
                onSelectAll={() => writeParams({ measures: new Set(allRows.map((row) => row.metric.id)) })}
                onClear={() => writeParams({ measures: new Set() })}
                query={metricQuery}
                setQuery={setMetricQuery}
                theme={metricTheme}
                setTheme={setMetricTheme}
                providerNames={new Map(profiles.map((profile) => [profile.key, profile.n]))}
              />
            )}

            {profiles.length === 0 && !loadingProfiles ? (
              <section className="data-panel" aria-label="Comparison unavailable">
                <h2>No profile is held for the selected provider keys.</h2>
                <p className="data-note">
                  Search above for providers in this build, or return to{' '}
                  <Link to="/data/compare">Compare providers</Link>.
                </p>
              </section>
            ) : (
              <section className="data-section" aria-labelledby="compare-table-title">
                <div className="data-section-head">
                  <h2 id="compare-table-title">Side by side</h2>
                  <p className="data-note">
                    Each row shows the metric, its source and fetch date, then each selected
                    provider with value and period. Like-for-like rows use the same definition and
                    the same period for every provider. Missing values say not held, never zero.
                  </p>
                </div>
                {unfairRows.length > 0 && (
                  <p className="data-warning" role="status">
                    {unfairRows.length} of {displayRows.length} shown metric
                    {displayRows.length === 1 ? ' is' : 's are'} not like-for-like for this
                    selection. Those rows are shown for reference only, using each provider&apos;s
                    latest held value and period. Use the metric filter above to hide them.
                  </p>
                )}
                {displayRows.length === 0 ? (
                  <p className="data-status" role="status">
                    No metrics are selected for the comparison table. Tick metrics in the filter
                    above, or choose “Like-for-like only”.
                  </p>
                ) : (
                  <>
                    <div
                      className="data-table-wrap compare-table-wrap"
                      tabIndex={0}
                      role="region"
                      aria-label="Comparison table"
                    >
                      <table
                        id="data-compare-table"
                        className="data-table compare-table"
                        aria-label={`Metric comparison for ${profiles.length} selected provider${profiles.length === 1 ? '' : 's'}`}
                      >
                        <caption className="data-caption">
                          Metrics for {profiles.length} selected provider
                          {profiles.length === 1 ? '' : 's'}, side by side with value, period,
                          source and fetch date. Like-for-like rows compare the same definition and
                          period. Other rows show the latest held value and period.
                        </caption>
                        <thead>
                          <tr>
                            <th scope="col">Measure and source</th>
                            {profiles.map((profile) => (
                              <th scope="col" key={profile.key}>
                                <Link to={`/data/find?provider=${encodeURIComponent(profile.key)}`}>
                                  {profile.n}
                                </Link>
                                <span className="subline">{profile.tl}</span>
                              </th>
                            ))}
                            <th scope="col">Coverage</th>
                          </tr>
                        </thead>
                        <tbody>
                          {displayRows.map((row) => (
                            <tr key={row.metric.id}>
                              <th scope="row">
                                {row.metric.label}
                                <span className="subline">
                                  {row.metric.unit ? `Unit: ${row.metric.unit}` : 'No unit published'}
                                </span>
                                <span
                                  className={`data-chip ${row.likeForLike ? 'is-held' : 'is-gap'}`}
                                >
                                  {row.likeForLike ? 'Like-for-like' : 'Not like-for-like'}
                                </span>
                                <span className="subline">
                                  {row.likeForLike
                                    ? `Same period: ${row.commonPeriod}`
                                    : row.reason}
                                </span>
                                <span className="subline">
                                  Source:{' '}
                                  <a href={row.metric.source_url} target="_blank" rel="noreferrer">
                                    {row.metric.source} <span aria-hidden="true">↗</span>
                                  </a>{' '}
                                  · fetched {formatDoorDate(row.metric.fetched_at)}
                                </span>
                              </th>
                              {row.cells.map((cell) => (
                                <td key={cell.key}>
                                  <strong>{cell.formatted}</strong>
                                  <span className="subline">{cell.period ?? 'Period not held'}</span>
                                  {!row.likeForLike && cell.held && (
                                    <span className="subline">latest held</span>
                                  )}
                                </td>
                              ))}
                              <td>
                                {row.cells.filter((cell) => cell.held).length} of {row.cells.length}{' '}
                                providers hold a value
                                <span className="subline">
                                  {row.cells.length - row.cells.filter((cell) => cell.held).length}{' '}
                                  not held
                                  {row.likeForLike && row.commonPeriod
                                    ? ` · period ${row.commonPeriod}`
                                    : ' · latest held per provider'}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <div className="csv-action">
                      <CsvTableButton
                        tableId="data-compare-table"
                        filename="metric-comparison"
                        meta={{
                          source:
                            'Published NHS England and NHSE statistics; exact source and fetch date shown per row',
                          period: 'Like-for-like common period where held; otherwise latest held per provider',
                          note: 'Exports exactly the table shown. Missing values say not held, never zero.',
                        }}
                      />
                    </div>
                    <div
                      className="compare-cards"
                      role="region"
                      aria-label={`Stacked comparison for ${profiles.length} selected provider${profiles.length === 1 ? '' : 's'}`}
                    >
                      {displayRows.map((row) => (
                        <article className="compare-card" key={row.metric.id}>
                          <h3>{row.metric.label}</h3>
                          <p className="data-note">
                            {row.metric.unit ? `Unit: ${row.metric.unit} · ` : ''}
                            Source:{' '}
                            <a href={row.metric.source_url} target="_blank" rel="noreferrer">
                              {row.metric.source} <span aria-hidden="true">↗</span>
                            </a>{' '}
                            · fetched {formatDoorDate(row.metric.fetched_at)}
                          </p>
                          <p>
                            <span className={`data-chip ${row.likeForLike ? 'is-held' : 'is-gap'}`}>
                              {row.likeForLike ? 'Like-for-like' : 'Not like-for-like'}
                            </span>{' '}
                            <span className="data-note">
                              {row.likeForLike ? `Same period: ${row.commonPeriod}` : row.reason}
                            </span>
                          </p>
                          <ul className="compare-card-list">
                            {row.cells.map((cell) => {
                              const profile = profilesByKey.get(cell.key);
                              return (
                                <li key={cell.key}>
                                  <span>
                                    <Link
                                      to={`/data/find?provider=${encodeURIComponent(cell.key)}`}
                                    >
                                      {profile?.n ?? cell.key}
                                    </Link>
                                    <small>{profile?.tl ?? typeLabels.get(profile?.t ?? '') ?? ''}</small>
                                  </span>
                                  <span>
                                    <b>{cell.formatted}</b>
                                    <small>
                                      {cell.period ?? 'Period not held'}
                                      {!row.likeForLike && cell.held ? ' · latest held' : ''}
                                    </small>
                                  </span>
                                </li>
                              );
                            })}
                          </ul>
                        </article>
                      ))}
                    </div>
                  </>
                )}
              </section>
            )}
          </>
        )
      )}
    </div>
  );
}

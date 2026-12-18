import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  fetchDataDoorAliases,
  fetchDataDoorCatalog,
  fetchDataDoorProfile,
  fetchProvider,
} from '../api/client';
import type { DataDoorMetric } from '../api/data-door-types';
import {
  formatDoorDate,
  formatDoorValue,
  normaliseProviderKey,
  sortedPeriods,
} from '../lib/dataDoorV2';
import { statusLabel, typeLabel } from '../lib/format';
import { useProviderSearch } from '../lib/useProviderSearch';

function providerKeyFromParams(params: URLSearchParams): string {
  const provider = params.get('provider');
  if (provider) return normaliseProviderKey(provider);
  const trust = params.get('trust');
  if (trust) return `trust-${trust.trim().toUpperCase()}`;
  const id = params.get('id');
  if (id) return `p-${id.trim()}`;
  return '';
}

function SourceCell({ metric }: { metric: DataDoorMetric }) {
  return (
    <>
      <a href={metric.source_url} target="_blank" rel="noreferrer">
        {metric.source} <span aria-hidden="true">↗</span>
      </a>
      <span className="subline">fetched {formatDoorDate(metric.fetched_at)}</span>
    </>
  );
}

export function DataFindPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const key = providerKeyFromParams(searchParams);
  const [query, setQuery] = useState('');

  const { needle, results, indexPending, searchPending } = useProviderSearch(query);

  const { data: catalog, isPending: catalogPending, isError: catalogError } = useQuery({
    queryKey: ['data-door-catalog'],
    queryFn: fetchDataDoorCatalog,
    staleTime: Infinity,
    retry: false,
  });

  const numericId = key.startsWith('p-') ? Number(key.slice(2)) : NaN;
  const { data: aliases, isPending: profileQueryAliasesPending } = useQuery({
    queryKey: ['data-door-aliases'],
    queryFn: fetchDataDoorAliases,
    enabled: Number.isFinite(numericId) && numericId > 0,
    staleTime: Infinity,
    retry: false,
  });
  const aliasKey = Number.isFinite(numericId) ? aliases?.[String(numericId)]?.key : undefined;
  const profileKey = aliasKey ?? key;

  const profileQuery = useQuery({
    queryKey: ['data-door-profile', profileKey],
    queryFn: () => fetchDataDoorProfile(profileKey),
    enabled: Boolean(profileKey) && !(Number.isFinite(numericId) && !aliases && profileQueryAliasesPending),
    staleTime: Infinity,
    retry: false,
  });
  const directoryQuery = useQuery({
    queryKey: ['provider', numericId],
    queryFn: () => fetchProvider(numericId),
    enabled: Number.isFinite(numericId) && numericId > 0,
    staleTime: Infinity,
    retry: false,
  });

  const profile = profileQuery.data ?? null;
  const directory = directoryQuery.data ?? null;
  const loadingProfile = Boolean(key) && (profileQuery.isPending || (Number.isFinite(numericId) && profileQueryAliasesPending));

  const themeGroups = useMemo(() => {
    if (!catalog || !profile) return [];
    const orderedThemes = catalog.themes.map((theme) => theme.key);
    const byTheme = new Map<string, DataDoorMetric[]>();
    for (const metric of catalog.metrics) {
      if (!profile.m[metric.id]?.length) continue;
      const list = byTheme.get(metric.theme) ?? [];
      list.push(metric);
      byTheme.set(metric.theme, list);
    }
    const groups: { theme: string; metrics: DataDoorMetric[] }[] = [];
    for (const theme of orderedThemes) {
      const metrics = byTheme.get(theme);
      if (metrics?.length) groups.push({ theme, metrics });
      byTheme.delete(theme);
    }
    for (const [theme, metrics] of byTheme) groups.push({ theme, metrics });
    return groups;
  }, [catalog, profile]);

  const missingThemes = useMemo(() => {
    if (!catalog || !profile) return [];
    const held = new Set(themeGroups.map((group) => group.theme));
    return catalog.themes.filter((theme) => !held.has(theme.key)).map((theme) => theme.label);
  }, [catalog, profile, themeGroups]);

  const metricCount = useMemo(
    () => (profile ? Object.values(profile.m).filter((points) => points.length > 0).length : 0),
    [profile],
  );
  const periodCount = useMemo(
    () =>
      profile
        ? Object.values(profile.m).reduce((total, points) => total + points.length, 0)
        : 0,
    [profile],
  );

  const name = profile?.n ?? directory?.provider.name ?? '';
  const typeText =
    profile?.tl ??
    (directory ? typeLabel(directory.provider.type) : '');
  const codeText = profile?.c ?? directory?.provider.ods_code ?? '';
  const region = profile?.r ?? directory?.provider.region ?? '';
  const postcode = profile?.p ?? directory?.provider.postcode ?? '';
  const showDirectory = Boolean(directory?.provider);

  const selectProvider = (nextKey: string) => {
    setQuery('');
    if (nextKey) setSearchParams({ provider: nextKey });
    else setSearchParams({});
  };

  const showPicker = !key || needle.length >= 2;

  return (
    <div className="data-page find-page">
      <header className="data-hero">
        <p className="data-eyebrow">Data door · Find my provider</p>
        <h1>Find any provider we hold data for.</h1>
        <p className="data-lede">
          Search all provider types in this build: acute, specialist, ambulance, mental health and
          community trusts, ICBs, regions, local authorities, GP practices, CQC-rated providers and
          other CQC directory records. Pick one to see every metric and period we hold for it,
          grouped by theme with value, source and date. Where nothing is held, the page says so.
        </p>
      </header>

      <section className="data-panel" aria-labelledby="find-form-title">
        <h2 id="find-form-title">Search providers</h2>
        <label className="data-field-label" htmlFor="find-provider-search">
          Search by provider name, code, postcode or region
        </label>
        <input
          id="find-provider-search"
          className="data-input"
          type="search"
          value={query}
          placeholder="For example: Manchester, R0A, A&E, care home or postcode"
          autoComplete="off"
          onChange={(event) => setQuery(event.target.value)}
        />
        <p className="data-status" role="status">
          {needle.length < 2
            ? indexPending || searchPending
              ? 'Loading the provider index…'
              : 'Type at least 2 letters to search every provider we hold data for.'
            : searchPending && results.length === 0
              ? 'Searching providers…'
              : results.length === 0
                ? `No provider matches “${query.trim()}”.`
                : `Showing ${results.length >= 20 ? 'the first 20' : results.length} provider${results.length === 1 ? '' : 's'} for “${query.trim()}”.`}
        </p>
        {showPicker && needle.length >= 2 && results.length > 0 && (
          <ul className="find-results" aria-label="Provider search results">
            {results.slice(0, 20).map((row) => (
              <li key={row.key}>
                <button
                  type="button"
                  className="find-result"
                  onClick={() => selectProvider(row.key)}
                >
                  <span className="find-result-name">{row.name}</span>
                  <span className="find-result-meta">
                    {row.type_label}
                    {row.code ? ` · ${row.code}` : ''}
                    {row.region ? ` · ${row.region}` : ''}
                    {row.postcode ? ` · ${row.postcode}` : ''}
                    {row.has_data ? ' · data held' : ' · directory record'}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {key && (
          <p className="data-clear">
            <button type="button" className="data-button data-button--secondary" onClick={() => selectProvider('')}>
              Clear selected provider
            </button>
          </p>
        )}
      </section>

      {catalogError && (
        <p className="data-warning" role="status">
          The data-door catalogue is not available in this build, so profiles cannot be shown.
        </p>
      )}
      {catalogPending && <p className="data-status">Loading the data-door catalogue…</p>}

      {key && loadingProfile && (
        <section className="data-panel" aria-label="Provider profile">
          <p className="data-status" role="status">
            Loading every metric held for this provider…
          </p>
        </section>
      )}

      {key && !loadingProfile && catalog && (profile || directory) && (
        <section className="data-profile" aria-label={`${name || key} profile`}>
          <div className="data-profile-head">
            <div>
              <p className="data-eyebrow">Provider profile</p>
              <h2>{name}</h2>
              <p className="data-profile-meta">
                {typeText}
                {codeText ? ` · ${codeText}` : ''}
                {region ? ` · ${region}` : ''}
                {postcode ? ` · ${postcode}` : ''}
              </p>
            </div>
            <div className="data-profile-actions">
              <Link
                className="data-button data-button--secondary"
                to={`/data/compare?codes=${encodeURIComponent(profileKey)}`}
              >
                Compare this provider <span aria-hidden="true">→</span>
              </Link>
              {key.startsWith('trust-') && profile?.c && (
                <Link className="data-button data-button--secondary" to={`/trusts/${profile.c}`}>
                  Open full atlas profile <span aria-hidden="true">→</span>
                </Link>
              )}
            </div>
          </div>

          {showDirectory && directory && (
            <section className="data-panel" aria-label="Directory record">
              <h3>Directory record</h3>
              <p className="data-profile-meta">
                {directory.provider.name} · {typeLabel(directory.provider.type)}
                {directory.provider.ods_code ? ` · ODS ${directory.provider.ods_code}` : ''}
                {directory.provider.status ? ` · ${statusLabel(directory.provider.status)}` : ''}
              </p>
              {(directory.provider.address1 ||
                directory.provider.town ||
                directory.provider.postcode) && (
                <p className="data-note">
                  {[directory.provider.address1, directory.provider.address2, directory.provider.town, directory.provider.postcode]
                    .filter(Boolean)
                    .join(', ')}
                </p>
              )}
              <p className="data-note">
                Identity from the NHS England ODS and CQC directory record in this build. Directory
                records are not metrics; the figures below keep their own source and date.
              </p>
            </section>
          )}

          {metricCount === 0 ? (
            <section className="data-panel" aria-labelledby="no-metrics-title">
              <h3 id="no-metrics-title">No metric is held for this provider in this build.</h3>
              <p>
                {typeText
                  ? `We hold a record for this ${typeText.toLowerCase()} provider, but no metric, period, value or source for it in this build.`
                  : 'We hold a record for this provider, but no metric, period, value or source for it in this build.'}{' '}
                Missing values are not shown as zero or as a rank.
              </p>
              <p className="data-note">
                Try <Link to="/data/metric">one metric across every provider</Link> to see which
                providers have data for a measure, or{' '}
                <Link to="/data/compare">compare providers</Link> on metrics held for each one.
              </p>
            </section>
          ) : (
            <>
              <section className="data-panel" aria-label="Coverage summary">
                <h3>What is held for this provider</h3>
                <p>
                  <b>{metricCount}</b> metric{metricCount === 1 ? '' : 's'} across{' '}
                  <b>{themeGroups.length}</b> theme{themeGroups.length === 1 ? '' : 's'}, with{' '}
                  <b>{periodCount}</b> value{periodCount === 1 ? '' : 's'} in total. Every metric and
                  every period held for this provider is listed below by theme, with its source and
                  the date the source was fetched.
                </p>
                {missingThemes.length > 0 ? (
                  <p className="data-note">
                    <b>Not held:</b> no metric in this build is held for this provider in these
                    themes: {missingThemes.join('; ')}. Those gaps are not zeros.
                  </p>
                ) : (
                  <p className="data-note">
                    This provider has at least one value in every theme in this build.
                  </p>
                )}
                <p className="data-note">
                  Last updated {formatDoorDate(catalog.generated)} (data-door build date). Metric
                  dates below are the source fetch dates.
                </p>
              </section>

              {themeGroups.map((group) => (
                <section className="data-section" key={group.theme} aria-labelledby={`theme-${group.theme}`}>
                  <div className="data-section-head">
                    <h3 id={`theme-${group.theme}`}>{group.theme}</h3>
                    <p className="data-note">
                      {group.metrics.length} metric{group.metrics.length === 1 ? '' : 's'} held.
                    </p>
                  </div>
                  <div
                    className="data-table-wrap"
                    tabIndex={0}
                    role="region"
                    aria-label={`Metrics for ${name} in ${group.theme}`}
                  >
                    <table className="data-table">
                      <caption className="data-caption">
                        Metrics for {name} in {group.theme}. Every held period is shown with its
                        value, source and fetch date. Missing items are not zero.
                      </caption>
                      <thead>
                        <tr>
                          <th scope="col">Measure</th>
                          <th scope="col">Period</th>
                          <th scope="col">Value</th>
                          <th scope="col">Source and date</th>
                        </tr>
                      </thead>
                      <tbody>
                        {group.metrics.flatMap((metric) =>
                          sortedPeriods(profile?.m[metric.id] ?? []).map(([period, value]) => (
                            <tr key={`${metric.id}-${period}`}>
                              <th scope="row">
                                {metric.label}
                                <span className="subline">
                                  {metric.unit ? `Unit: ${metric.unit}` : 'No unit published'}
                                </span>
                              </th>
                              <td>{period}</td>
                              <td>
                                <strong>{formatDoorValue(value, metric.unit)}</strong>
                              </td>
                              <td>
                                <SourceCell metric={metric} />
                              </td>
                            </tr>
                          )),
                        )}
                      </tbody>
                    </table>
                  </div>
                </section>
              ))}
            </>
          )}
        </section>
      )}

      {key && !loadingProfile && catalog && !profile && !directory && !directoryQuery.isPending && (
        <section className="data-panel" aria-label="Provider profile not found">
          <h2>No profile is held for “{key}”.</h2>
          <p className="data-note">
            That provider reference is not in this build. Search above for another provider, or
            return to <Link to="/data/find">Find my provider</Link>.
          </p>
        </section>
      )}

      {!key && catalog && (
        <section className="data-panel" aria-label="Provider types held">
          <h3>Provider types in this build</h3>
          <p className="data-note">
            {(catalog.directory.total ?? 0).toLocaleString('en-GB')} directory records and{' '}
            {(catalog.directory.profile_count ?? 0).toLocaleString('en-GB')} provider profiles with
            searchable data across {catalog.provider_types.length} provider types. Not every
            directory record has a metric; directory-only records are still searchable here.
          </p>
        </section>
      )}
    </div>
  );
}

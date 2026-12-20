import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchNoFPublishedIndex } from '../api/client';
import { SegmentBadge } from '../components/NoFPublishedBits';
import { CsvTableButton } from '../components/CsvButton';
import { NoFError, NoFLoading, NoFPage } from '../components/NoFPublishedNav';
import { formatScore, icbSourceSummary, TYPE_ORDER } from '../lib/nofPublished';

type ProviderSort = 'name' | 'segment' | 'rank';

export function NoFProvidersPage() {
  const { data: index, isPending, isError } = useQuery({
    queryKey: ['nofp-index'],
    queryFn: fetchNoFPublishedIndex,
    staleTime: Infinity,
    retry: false,
  });
  const [search, setSearch] = useState('');
  const [type, setType] = useState('');
  const [region, setRegion] = useState('');
  const [segment, setSegment] = useState('');
  const [sort, setSort] = useState<ProviderSort>('name');

  const regions = useMemo(
    () =>
      index
        ? [...new Set(index.providers.map((provider) => provider.region).filter((value): value is string => Boolean(value)))].sort(
            (left, right) => left.localeCompare(right, 'en-GB'),
          )
        : [],
    [index],
  );

  if (isPending) return <NoFLoading label="Loading the published NOF provider directory…" />;
  if (isError || !index) {
    return (
      <NoFPage>
        <NoFError title="The published NOF provider directory is not available." />
      </NoFPage>
    );
  }

  const needle = search.trim().toLowerCase();
  const shown = index.providers
    .filter((provider) => !type || provider.type === type)
    .filter((provider) => !region || provider.region === region)
    .filter((provider) => !segment || String(provider.segment) === segment)
    .filter(
      (provider) =>
        !needle ||
        provider.name.toLowerCase().includes(needle) ||
        provider.code.toLowerCase().includes(needle) ||
        (provider.icb_name ?? '').toLowerCase().includes(needle),
    )
    .sort((left, right) => {
      if (sort === 'segment') {
        return (left.segment ?? 99) - (right.segment ?? 99) || (left.rank ?? 9999) - (right.rank ?? 9999);
      }
      if (sort === 'rank') return (left.rank ?? 9999) - (right.rank ?? 9999) || left.name.localeCompare(right.name, 'en-GB');
      return left.name.localeCompare(right.name, 'en-GB');
    });

  const filtersInUse = Boolean(search || type || region || segment);
  const current = index.quarters[index.quarters.length - 1];

  return (
    <NoFPage className="nofp-providers-page">
      <header className="nofp-header">
        <p className="eyebrow">NOF providers · {current.label}</p>
        <h1 className="display">Find one trust&apos;s published picture.</h1>
        <p className="lede">
          All {index.providers.length} atlas trusts that appear in a published NOF league table. Each page shows the
          published segment, six domains, every published Q1 and Q2 2026/27 metric with its threshold and source, and six
          quarters of movement.
        </p>
        <p className="fine">
          Counts the {index.providers.length} trust records in the atlas directory that appear in a published NOF
          league table, from Q1 2025/26 to {current.label}. The published {current.label} league table has{' '}
          {index.counts.current_providers} trusts; RVJ&apos;s latest row is Q1 2026/27.
        </p>
      </header>

      <section className="nofp-controls" aria-label="Filter the provider directory">
        <div className="nofp-controls-row">
          <div className="nofp-field nofp-field--search">
            <label htmlFor="nofp-provider-search">Search trusts</label>
            <input
              id="nofp-provider-search"
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Trust name, ODS code or ICB"
            />
          </div>
          <div className="nofp-field">
            <label htmlFor="nofp-provider-type">Provider type</label>
            <select id="nofp-provider-type" value={type} onChange={(event) => setType(event.target.value)}>
              <option value="">All provider types</option>
              {TYPE_ORDER.map((key) => {
                const label = index.providers.find((provider) => provider.type === key)?.type_label ?? key;
                return (
                  <option key={key} value={key}>
                    {label}
                  </option>
                );
              })}
            </select>
          </div>
          <div className="nofp-field">
            <label htmlFor="nofp-provider-region">Region</label>
            <select id="nofp-provider-region" value={region} onChange={(event) => setRegion(event.target.value)}>
              <option value="">All regions</option>
              {regions.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </div>
          <div className="nofp-field">
            <label htmlFor="nofp-provider-segment">Published segment</label>
            <select id="nofp-provider-segment" value={segment} onChange={(event) => setSegment(event.target.value)}>
              <option value="">All segments</option>
              {[1, 2, 3, 4].map((value) => (
                <option key={value} value={String(value)}>
                  Segment {value}
                </option>
              ))}
            </select>
          </div>
          <div className="nofp-field">
            <label htmlFor="nofp-provider-sort">Sort by</label>
            <select id="nofp-provider-sort" value={sort} onChange={(event) => setSort(event.target.value as ProviderSort)}>
              <option value="name">Trust name (A–Z)</option>
              <option value="segment">Segment, then rank</option>
              <option value="rank">Published rank</option>
            </select>
          </div>
        </div>
        <p className="nofp-status" role="status">
          Showing {shown.length} of {index.providers.length} trusts. Coverage: {index.providers.length}{' '}
          trusts hold a published NOF position; 0 missing in this directory (each trust's latest
          published row is shown).
          {index.movers.not_in_latest.length > 0
            ? ` ${index.movers.not_in_latest.join(', ')} has no Q2 2026/27 published row; its latest position is Q1 2026/27.`
            : ''}
        </p>
        <p className="nofp-fine">
          The total counts the atlas directory trusts that appear in any published NOF league table. It includes RVJ,
          whose latest published row is Q1 2026/27; the published {current.label} league table has{' '}
          {index.counts.current_providers} trusts.
        </p>
        {filtersInUse && (
          <button
            type="button"
            className="nofp-text-button"
            onClick={() => {
              setSearch('');
              setType('');
              setRegion('');
              setSegment('');
            }}
          >
            Clear search and filters
          </button>
        )}
      </section>

      {shown.length === 0 ? (
        <div className="nofp-panel nofp-empty">
          <h2>No trust matches these filters.</h2>
          <p>Clear the search or filters to see all {index.providers.length} trusts.</p>
        </div>
      ) : (
        <div className="nofp-table-wrap" tabIndex={0} role="region" aria-label="Published NOF provider directory">
          <table className="nofp-table nofp-table--rank nofp-table--directory" id="nofp-provider-directory">
            <caption>
              Atlas trusts in the published NOF league tables. Segment, average score and rank are NHS England&apos;s
              published figures for the latest quarter available for each trust. A missing latest-quarter row is labelled.
            </caption>
            <thead>
              <tr>
                <th scope="col">Trust</th>
                <th scope="col">Published segment</th>
                <th scope="col" className="num">Average score</th>
                <th scope="col" className="num">Published rank</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((provider) => (
                <tr key={provider.code}>
                  <th scope="row" className="nofp-trust-cell">
                    <Link to={`/nof/providers/${provider.code}`} className="nofp-trust-link">
                      {provider.name}
                    </Link>
                    <span className="nofp-sub">
                      {provider.code} · {provider.type_label}
                    </span>
                    <span className="nofp-sub">
                      {provider.region ?? 'Region not held'} · {provider.icb_name ?? 'ICB not held in any source'}
                      {provider.icb_source === 'ods_care_trusts_ect' ? ' · ICB source: ODS care trusts report (ect)' : ''}
                    </span>
                    {!provider.in_latest && (
                      <span className="nofp-sub nofp-sub--flag">Latest published: {provider.latest_label} (not in Q2)</span>
                    )}
                  </th>
                  <td>
                    <SegmentBadge segment={provider.segment} />
                  </td>
                  <td className="num">
                    <b>{formatScore(provider.average)}</b>
                    {provider.likely_range ? <span className="nofp-sub">likely {provider.likely_range}</span> : null}
                  </td>
                  <td className="num">
                    <b>{provider.rank ?? '—'}</b>
                    {provider.rank && provider.likely_range_of_rank ? (
                      <span className="nofp-sub">range {provider.likely_range_of_rank}</span>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="csv-action">
            <CsvTableButton
              tableId="nofp-provider-directory"
              filename="nof-provider-directory"
              meta={{
                source: 'NHS England Oversight Framework published league tables (latest quarter available per trust; Q2 2026/27 unless marked)',
                period: 'Latest published quarter per trust',
                note: 'Published segments, average scores and ranks, exactly as shown. 2025/26 metric rules where shown; not 2026/27 rules.',
              }}
            />
          </div>
        </div>
      )}

      <p className="nofp-note">
        {icbSourceSummary(index)} The NOF CSVs do not publish ICB. The ODS care trusts report has postcode and town for{' '}
        {(index.data_quality.icb_fallback_codes ?? []).join(', ') || 'the fallback trusts'} but no coordinates, so those trusts
        are not on the map.
      </p>

      <p className="nofp-note">
        Need a ranking rather than a directory? <Link to="/nof/rankings?tab=overall">Open the overall league table</Link> or{' '}
        <Link to="/nof/rankings?tab=metric">rank by a metric</Link>. The published extract covers {index.counts.current_providers}{' '}
        providers in Q2 2026/27; the atlas directory has {index.counts.atlas_providers} trusts, including RVJ, which merged
        into RA7 at the start of Q2.
      </p>
    </NoFPage>
  );
}

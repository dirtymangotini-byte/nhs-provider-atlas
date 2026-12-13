import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { fetchSiteIndex } from '../api/client';
import type { TrustSummary } from '../api/types';
import { TrustPage } from './TrustPage';
import { MoverTable } from '../components/MoverTable';
import { PageBriefing } from '../components/PageBriefing';
import { RatingBadge } from '../components/RatingBadge';
import { formatDate, providerTypeLabel } from '../lib/format';
import {
  buildRankings,
  formatRankingValue,
  rankingMetrics,
  sortTrustsByRanking,
  worstFirstDirection,
  type RankDirection,
  type RankingRow,
} from '../lib/rankings';
import { REGIONS, readScope, resolveRegion } from '../lib/scope';
import { filterTrustSummaries, regionsOf } from '../lib/trusts';
import './TrustsPage.css';

/** The index may carry the latest A&E figure beside each trust. */
type IndexTrust = TrustSummary & { ae_4h?: number | null };

function valueMap(rows: RankingRow[]): Map<string, Record<string, number | null>> {
  return new Map(rows.map((row) => [row.trust.code, row.values]));
}

export function TrustsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const trustScope = searchParams.get('trust');
  const { data, isPending, isError } = useQuery({
    queryKey: ['site-index'],
    queryFn: fetchSiteIndex,
    staleTime: Infinity,
  });
  const scope = readScope(searchParams);
  const [query, setQuery] = useState('');
  const [region, setRegion] = useState(
    scope.kind === 'region' ? (resolveRegion(scope.code)?.name ?? '') : '',
  );
  const [icbFilter, setIcbFilter] = useState(scope.kind === 'icb' ? (scope.code ?? '') : '');
  const [providerType, setProviderType] = useState('');
  const [siteSort, setSiteSort] = useState<'none' | 'desc' | 'asc'>('none');

  const trusts = (data?.trusts ?? []) as IndexTrust[];
  const regions = useMemo(() => regionsOf(trusts), [trusts]);
  const providerTypes = useMemo(
    () =>
      [...new Set(trusts.map((trust) => trust.provider_type).filter(Boolean))].sort() as string[],
    [trusts],
  );
  const metrics = useMemo(() => rankingMetrics(data), [data]);
  const ranking = useMemo(() => (data ? buildRankings(data) : []), [data]);
  const rankedValues = useMemo(() => valueMap(ranking), [ranking]);
  const requestedSort = searchParams.get('sort');
  const rankMetric = metrics.find((metric) => metric.key === requestedSort) ?? null;
  const rankDirection: RankDirection = searchParams.get('order') === 'asc' ? 'asc' : 'desc';
  const pressureMetric = metrics.find((metric) => metric.key === 'pressure');

  const shown = useMemo(() => {
    const rows = filterTrustSummaries(trusts, { query, region })
      .filter((trust) => !icbFilter || trust.icb === icbFilter)
      .filter((trust) => !providerType || trust.provider_type === providerType);
    if (siteSort !== 'none') {
      return [...rows].sort((left, right) => {
        const a = left.site_count ?? 0;
        const b = right.site_count ?? 0;
        return siteSort === 'desc' ? b - a : a - b;
      });
    }
    if (rankMetric) {
      return sortTrustsByRanking(rows, ranking, rankMetric.key, rankDirection);
    }
    return rows;
  }, [trusts, query, region, icbFilter, providerType, siteSort, rankMetric, ranking, rankDirection]);

  const rankByCode = useMemo(() => {
    if (!rankMetric) return new Map<string, number>();
    const map = new Map<string, number>();
    let position = 0;
    for (const trust of shown) {
      const value = rankedValues.get(trust.code)?.[rankMetric.key];
      if (value === null || value === undefined) continue;
      position += 1;
      map.set(trust.code, position);
    }
    return map;
  }, [shown, rankMetric, rankedValues]);

  const hasAe = trusts.some((trust) => typeof trust.ae_4h === 'number');
  const showExtraMetric =
    rankMetric !== null && rankMetric.key !== 'pressure' && rankMetric.key !== 'ae_4h';

  const changeRegion = (name: string) => {
    setRegion(name);
    setIcbFilter('');
    const next = new URLSearchParams(searchParams);
    next.delete('icb');
    next.delete('trust');
    const code = REGIONS.find((item) => item.name === name)?.code;
    if (code) next.set('region', code);
    else next.delete('region');
    setSearchParams(next, { replace: true });
  };

  const changeRank = (key: string) => {
    const next = new URLSearchParams(searchParams);
    setSiteSort('none');
    if (!key) {
      next.delete('sort');
      next.delete('order');
    } else {
      const metric = metrics.find((item) => item.key === key);
      next.set('sort', key);
      next.set('order', worstFirstDirection(metric));
    }
    setSearchParams(next, { replace: false });
  };

  const toggleRankDirection = () => {
    if (!rankMetric) return;
    const next = new URLSearchParams(searchParams);
    next.set('sort', rankMetric.key);
    next.set('order', rankDirection === 'desc' ? 'asc' : 'desc');
    setSearchParams(next, { replace: false });
  };

  const toggleSiteSort = () => {
    setSiteSort(siteSort === 'desc' ? 'asc' : 'desc');
    const next = new URLSearchParams(searchParams);
    next.delete('sort');
    next.delete('order');
    setSearchParams(next, { replace: false });
  };

  if (trustScope) return <TrustPage code={trustScope} />;

  if (isPending) {
    return (
      <div className="container page">
        <p className="eyebrow">Trusts</p>
        <p className="lede">Loading trusts…</p>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="container page">
        <p className="eyebrow">Trusts</p>
        <h1 className="display">The trust list is not available.</h1>
        <p className="lede">
          The exported trust files are missing from this build. Try the{' '}
          <Link to="/at-a-glance">national view</Link> while it is fixed.
        </p>
      </div>
    );
  }

  return (
    <div className="container page trusts-index">
      <header className="page-head">
        <p className="eyebrow">Providers</p>
        <h1 className="display">Every NHS provider in the atlas</h1>
        <p className="lede">
          {data.trust_count.toLocaleString('en-GB')} NHS providers from the published Oversight
          Framework universe. Each is tagged by published provider type.
          {data.sites?.trusts_with_sites != null && (
            <> {data.sites.trusts_with_sites.toLocaleString('en-GB')} have an ODS site list.</>
          )}{' '}
          Open one to see every figure we hold for it, its sites, its standard gaps, and a line for
          each month.
        </p>
      </header>

      <PageBriefing page="trusts" />

      <div className="trusts-filter">
        <label className="field">
          <span>Search</span>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Name or ODS code"
          />
        </label>
        <label className="field">
          <span>Region</span>
          <select value={region} onChange={(event) => changeRegion(event.target.value)}>
            <option value="">All regions</option>
            {regions.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Provider type</span>
          <select value={providerType} onChange={(event) => setProviderType(event.target.value)}>
            <option value="">All provider types</option>
            {providerTypes.map((value) => (
              <option key={value} value={value}>
                {providerTypeLabel(value)}
              </option>
            ))}
          </select>
        </label>
        <p className="range">
          {shown.length.toLocaleString('en-GB')} of {trusts.length.toLocaleString('en-GB')} providers
        </p>
      </div>

      <div className="trust-rank-controls">
        <label className="field">
          <span>Rank by</span>
          <select value={rankMetric?.key ?? ''} onChange={(event) => changeRank(event.target.value)}>
            <option value="">Provider code</option>
            {metrics.map((metric) => (
              <option key={metric.key} value={metric.key}>
                {metric.label}
              </option>
            ))}
          </select>
        </label>
        {rankMetric && (
          <>
            <button
              type="button"
              className="button-link trust-rank-direction"
              onClick={toggleRankDirection}
            >
              {rankDirection === 'desc' ? 'Highest first ↓' : 'Lowest first ↑'}
            </button>
            <Link
              className="button-link"
              to={`/?sort=${rankMetric.key}&order=${rankDirection}`}
            >
              See this ranking on the homepage →
            </Link>
          </>
        )}
      </div>

      <div className="table-wrap" tabIndex={0}>
        <table className="results-table">
          <thead>
            <tr>
              <th scope="col">Provider</th>
              <th scope="col" className="col-optional">
                Type
              </th>
              <th scope="col" className="col-optional">
                Region
              </th>
              <th scope="col">CQC rating</th>
              {rankMetric && <th scope="col" className="num">Pressure</th>}
              {showExtraMetric && rankMetric && (
                <th scope="col" className="num">
                  {rankMetric.short}
                </th>
              )}
              <th
                scope="col"
                className="num"
                aria-sort={
                  siteSort === 'desc'
                    ? 'descending'
                    : siteSort === 'asc'
                      ? 'ascending'
                      : 'none'
                }
              >
                <button type="button" className="sort-button" onClick={toggleSiteSort}>
                  Sites{' '}
                  <span aria-hidden="true">
                    {siteSort === 'none' ? '↕' : siteSort === 'desc' ? '↓' : '↑'}
                  </span>
                </button>
              </th>
              {hasAe && <th scope="col">A&amp;E within 4 hours</th>}
            </tr>
          </thead>
          <tbody>
            {shown.map((trust) => (
              <tr key={trust.code}>
                <td className="name-cell">
                  {rankMetric && (
                    <span className="trust-rank" aria-label={`Rank ${rankByCode.get(trust.code) ?? 'not ranked'}`}>
                      {rankByCode.get(trust.code) ?? '—'}
                    </span>
                  )}
                  <Link to={`/trusts/${trust.code}`}>{trust.name}</Link>
                  <span className="subline">{trust.code}</span>
                </td>
                <td className="col-optional">
                  {providerTypeLabel(trust.provider_type, trust.provider_type_label)}
                </td>
                <td className="col-optional">{trust.region ?? '—'}</td>
                <td>
                  <RatingBadge rating={trust.rating} />
                </td>
                {rankMetric && (
                  <td className="num mono">
                    {formatRankingValue(pressureMetric, rankedValues.get(trust.code)?.pressure)}
                  </td>
                )}
                {showExtraMetric && rankMetric && (
                  <td className="num mono">
                    {formatRankingValue(rankMetric, rankedValues.get(trust.code)?.[rankMetric.key])}
                  </td>
                )}
                <td className="num">
                  {(trust.site_count ?? 0).toLocaleString('en-GB')}
                  <span className="site-count-unit"> sites</span>
                </td>
                {hasAe && (
                  <td>
                    {typeof trust.ae_4h === 'number' ? `${trust.ae_4h.toFixed(1)}%` : '—'}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
        {shown.length === 0 && <p className="empty">No trust matches this search.</p>}
      </div>

      {rankMetric && (
        <p className="fine trust-rank-note">
          Ordered by {rankMetric.label.toLowerCase()}, {rankDirection === 'desc' ? 'highest' : 'lowest'}{' '}
          first. A dash means the measure is not held for that trust. The link above keeps this
          order in the address.{' '}
          <Link to="/pressure">How the pressure score works →</Link>
        </p>
      )}

      <MoverTable groups={data.movers} measureKey="ae_4h" />

      <p className="fine">
        Trust figures come from the NHS England statistics work areas. The Care Quality Commission
        rates individual locations, not trust head offices, so no trust carries a rating here.
      </p>
      {data.sites?.label && (
        <p className="fine">
          Site counts come from the{' '}
          <a href={data.sites.url} target="_blank" rel="noreferrer">
            {data.sites.label}
          </a>
          {data.sites.refreshed ? `, refreshed ${formatDate(data.sites.refreshed)}` : ''}. ODS does
          not hold a site list for every trust.
        </p>
      )}
    </div>
  );
}

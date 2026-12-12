import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { fetchSiteIndex } from '../api/client';
import type { TrustSummary } from '../api/types';
import { TrustPage } from './TrustPage';
import { MoverTable } from '../components/MoverTable';
import { RatingBadge } from '../components/RatingBadge';
import { formatDate, typeLabel } from '../lib/format';
import { filterTrustSummaries, regionsOf } from '../lib/trusts';
import './TrustsPage.css';

/** The index may carry the latest A&E figure beside each trust. */
type IndexTrust = TrustSummary & { ae_4h?: number | null };

export function TrustsPage() {
  const [searchParams] = useSearchParams();
  const trustScope = searchParams.get('trust');
  const { data, isPending, isError } = useQuery({
    queryKey: ['site-index'],
    queryFn: fetchSiteIndex,
    staleTime: Infinity,
  });
  const [query, setQuery] = useState('');
  const [region, setRegion] = useState('');
  const [siteSort, setSiteSort] = useState<'none' | 'desc' | 'asc'>('none');

  const trusts = (data?.trusts ?? []) as IndexTrust[];
  const regions = useMemo(() => regionsOf(trusts), [trusts]);
  const shown = useMemo(() => {
    const rows = filterTrustSummaries(trusts, { query, region });
    if (siteSort === 'none') return rows;
    return [...rows].sort((left, right) => {
      const a = left.site_count ?? 0;
      const b = right.site_count ?? 0;
      return siteSort === 'desc' ? b - a : a - b;
    });
  }, [trusts, query, region, siteSort]);
  const hasAe = trusts.some((trust) => typeof trust.ae_4h === 'number');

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
        <p className="eyebrow">Trusts</p>
        <h1 className="display">Every NHS trust in the atlas</h1>
        <p className="lede">
          {data.trust_count.toLocaleString('en-GB')} trusts with published statistics.
          {data.sites?.trusts_with_sites != null && (
            <> {data.sites.trusts_with_sites.toLocaleString('en-GB')} have an ODS site list.</>
          )}{' '}
          Open one to see every figure we hold for it, its sites, its standard gaps, and a line for
          each month.
        </p>
      </header>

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
          <select value={region} onChange={(event) => setRegion(event.target.value)}>
            <option value="">All regions</option>
            {regions.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <p className="range">
          {shown.length.toLocaleString('en-GB')} of {trusts.length.toLocaleString('en-GB')} trusts
        </p>
      </div>

      <div className="table-wrap">
        <table className="results-table">
          <thead>
            <tr>
              <th scope="col">Trust</th>
              <th scope="col" className="col-optional">
                Type
              </th>
              <th scope="col" className="col-optional">
                Region
              </th>
              <th scope="col">CQC rating</th>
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
                <button
                  type="button"
                  className="sort-button"
                  onClick={() => setSiteSort(siteSort === 'desc' ? 'asc' : 'desc')}
                >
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
                  <Link to={`/trusts/${trust.code}`}>{trust.name}</Link>
                  <span className="subline">{trust.code}</span>
                </td>
                <td className="col-optional">{typeLabel(trust.type)}</td>
                <td className="col-optional">{trust.region ?? '—'}</td>
                <td>
                  <RatingBadge rating={trust.rating} />
                </td>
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

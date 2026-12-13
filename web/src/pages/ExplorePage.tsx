import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { fetchDirectoryIndex, fetchParents, loadDirectoryRegion } from '../api/client';
import type { ProviderQuery } from '../api/types';
import { RatingBadge } from '../components/RatingBadge';
import { pageProviders } from '../lib/filters';
import { formatNumber, typeLabel } from '../lib/format';
import { regionForName, resolveRegion } from '../lib/scope';
import { useDebouncedValue } from '../lib/useDebounced';

const PAGE_SIZE = 25;

export function ExplorePage() {
  const [params, setParams] = useSearchParams();
  const regionParam = params.get('region');
  const resolvedRegion = resolveRegion(regionParam);
  const region = resolvedRegion?.slug ?? '';
  const regionValue = resolvedRegion?.code ?? '';
  const trustCode = (params.get('trust') ?? '').toUpperCase();
  const [search, setSearch] = useState(params.get('q') ?? '');
  const q = useDebouncedValue(search, 300);
  const [type, setType] = useState(params.get('type') ?? '');
  const [sector, setSector] = useState(params.get('sector') ?? '');
  const [rating, setRating] = useState(params.get('rating') ?? '');
  const [includeClosed, setIncludeClosed] = useState(false);
  const [pageIndex, setPageIndex] = useState(0);

  const navigate = useNavigate();
  const { data: index } = useQuery({ queryKey: ['directory-index'], queryFn: fetchDirectoryIndex });
  const { data: loaded, isPending: loadingRegion } = useQuery({
    queryKey: ['directory-region', region],
    queryFn: () => loadDirectoryRegion(region),
    enabled: Boolean(region),
    staleTime: Infinity,
  });
  const { data: parents, isPending: loadingParents } = useQuery({
    queryKey: ['provider-parents'],
    queryFn: fetchParents,
    enabled: Boolean(trustCode),
    staleTime: Infinity,
  });

  useEffect(() => {
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        if (q) next.set('q', q);
        else next.delete('q');
        return next;
      },
      { replace: true },
    );
  }, [q, setParams]);

  useEffect(() => {
    setPageIndex(0);
  }, [q, region, trustCode, type, sector, rating, includeClosed]);

  useEffect(() => {
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        const filters = { type, sector, rating };
        for (const [key, value] of Object.entries(filters)) {
          if (value) next.set(key, value);
          else next.delete(key);
        }
        return next.toString() === previous.toString() ? previous : next;
      },
      { replace: true },
    );
  }, [type, sector, rating, setParams]);

  const regionInfo = index?.regions.find((item) => item.slug === region);
  const providers = useMemo(() => {
    const all = (loaded ?? []).map((detail) => detail.provider);
    if (!trustCode || !parents) return all;
    return all.filter((provider) => parents[String(provider.id)]?.[0] === trustCode);
  }, [loaded, parents, trustCode]);
  const query: ProviderQuery = {
    q: q || undefined,
    type: type || undefined,
    sector: sector || undefined,
    rating: rating || undefined,
    status: includeClosed ? 'all' : 'open',
    limit: PAGE_SIZE,
    offset: pageIndex * PAGE_SIZE,
  };

  const page = useMemo(
    () => pageProviders(providers, query),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [providers, q, type, sector, rating, includeClosed, pageIndex],
  );
  const total = page.total;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const from = total === 0 ? 0 : pageIndex * PAGE_SIZE + 1;
  const to = Math.min(total, (pageIndex + 1) * PAGE_SIZE);
  const regionBytes = regionInfo?.files.reduce((sum, file) => sum + file.bytes, 0) ?? 0;
  const waitingForTrust = Boolean(trustCode) && loadingParents;

  const setParam = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: false });
  };

  const clearFilters = () => {
    setSearch('');
    setType('');
    setSector('');
    setRating('');
    setIncludeClosed(false);
    setPageIndex(0);
    setParams(new URLSearchParams(), { replace: false });
  };

  return (
    <div className="container page">
      <header className="page-head">
        <p className="eyebrow">Explore</p>
        <h1 className="display">Find a provider</h1>
        <p className="lede">
          The full directory holds{' '}
          {index ? formatNumber(index.total) : 'the'} providers. Choose a region to load it, then
          search and filter within that region.
        </p>
      </header>

      {trustCode && (
        <p className="explore-trust" role="status">
          Providers recorded under <strong>{trustCode}</strong>{' '}
          <button
            type="button"
            className="link-button"
            onClick={() => {
              const next = new URLSearchParams(params);
              next.delete('trust');
              setParams(next);
            }}
          >
            Remove trust filter
          </button>
        </p>
      )}

      <div className="explore">
        <aside className="rail" aria-label="Filters">
          <div className="field">
            <label htmlFor="region">Region</label>
            <select
              id="region"
              value={regionValue}
              onChange={(event) => {
                setParam('region', event.target.value);
                setPageIndex(0);
              }}
            >
              <option value="">Choose a region…</option>
              {index?.regions.map((item) => {
                const code = regionForName(item.name)?.code;
                if (!code) return null;
                return (
                  <option key={item.slug} value={code}>
                    {item.name} ({formatNumber(item.count)})
                  </option>
                );
              })}
            </select>
          </div>

          <div className="field">
            <label htmlFor="search">Search</label>
            <input
              id="search"
              type="search"
              placeholder="Name or postcode"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              disabled={!region}
            />
          </div>

          <div className="field">
            <label htmlFor="type">Service type</label>
            <select
              id="type"
              value={type}
              onChange={(event) => setType(event.target.value)}
              disabled={!region}
            >
              <option value="">All types</option>
              {index?.types.map((item) => (
                <option key={item.type} value={item.type}>
                  {typeLabel(item.type)}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="sector">Sector</label>
            <select
              id="sector"
              value={sector}
              onChange={(event) => setSector(event.target.value)}
              disabled={!region}
            >
              <option value="">All sectors</option>
              {index?.sectors.map((item) => (
                <option key={item.sector} value={item.sector}>
                  {item.sector}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="rating">CQC rating</label>
            <select
              id="rating"
              value={rating}
              onChange={(event) => setRating(event.target.value)}
              disabled={!region}
            >
              <option value="">All ratings</option>
              {index?.ratings.map((item) => (
                <option key={item.rating} value={item.rating}>
                  {item.rating}
                </option>
              ))}
            </select>
          </div>

          <label className="checkbox" htmlFor="closed">
            <input
              id="closed"
              type="checkbox"
              checked={includeClosed}
              onChange={(event) => setIncludeClosed(event.target.checked)}
              disabled={!region}
            />
            Include closed and inactive
          </label>

          {(search || regionParam || trustCode || type || sector || rating || includeClosed) && (
            <button type="button" className="link-button" onClick={clearFilters}>
              Clear filters
            </button>
          )}

          {regionInfo && (
            <p className="fine">
              Loaded {formatNumber(regionInfo.count)} providers
              {regionBytes ? ` (${(regionBytes / 1e6).toFixed(1)} MB of JSON)` : ''}. Search runs
              on the loaded region only.
            </p>
          )}
        </aside>

        <section className="results" aria-label="Results">
          {!region ? (
            <div className="empty">
              {trustCode ? (
                <p>
                  Choose the region that holds {trustCode} to see its providers. The directory
                  loads one region at a time.
                </p>
              ) : (
                <p>
                  Choose a region to load its providers. The directory is split by region and
                  service type so the page opens fast on a phone.
                </p>
              )}
            </div>
          ) : (
            <>
              <div className="results-head">
                <span className="label">
                  {loadingRegion && !loaded
                    ? 'Loading…'
                    : waitingForTrust
                      ? 'Filtering by trust…'
                      : `${formatNumber(total)} providers`}
                </span>
                <span className="range">
                  {total > 0
                    ? `${formatNumber(from)}–${formatNumber(to)} of ${formatNumber(total)}`
                    : '0'}
                </span>
              </div>

              <div className="table-wrap" tabIndex={0}>
                <table className="results-table">
                  <thead>
                    <tr>
                      <th scope="col">Provider</th>
                      <th scope="col">Type</th>
                      <th scope="col" className="col-optional">
                        Sector
                      </th>
                      <th scope="col" className="col-optional">
                        Area
                      </th>
                      <th scope="col">Rating</th>
                    </tr>
                  </thead>
                  <tbody>
                    {page.items.map((provider) => (
                      <tr
                        key={provider.id}
                        onClick={() => navigate(`/providers?provider=${provider.id}`)}
                        className="row-link"
                      >
                        <td className="name-cell">
                          <Link to={`/providers?provider=${provider.id}`}>{provider.name}</Link>
                          <span className="subline">{provider.postcode}</span>
                        </td>
                        <td>{typeLabel(provider.type)}</td>
                        <td className="col-optional">{provider.sector}</td>
                        <td className="col-optional">
                          {provider.town ?? provider.region ?? '—'}
                        </td>
                        <td>
                          <RatingBadge rating={provider.rating} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!loadingRegion && !waitingForTrust && page.items.length === 0 && (
                  <p className="empty">
                    {trustCode
                      ? `No providers in this region are recorded under ${trustCode}.`
                      : 'No providers match these filters.'}
                  </p>
                )}
              </div>

              <div className="pager">
                <button
                  type="button"
                  className="pager-btn"
                  disabled={pageIndex === 0}
                  onClick={() => setPageIndex((value) => Math.max(0, value - 1))}
                >
                  ← Previous
                </button>
                <span className="pager-label">
                  Page {pageIndex + 1} of {formatNumber(pages)}
                </span>
                <button
                  type="button"
                  className="pager-btn"
                  disabled={pageIndex + 1 >= pages}
                  onClick={() => setPageIndex((value) => Math.min(pages - 1, value + 1))}
                >
                  Next →
                </button>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}

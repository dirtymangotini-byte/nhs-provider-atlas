import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { fetchFilters, fetchProviders } from '../api/client';
import type { ProviderQuery } from '../api/types';
import { RatingBadge } from '../components/RatingBadge';
import { formatNumber, typeLabel } from '../lib/format';
import { useDebouncedValue } from '../lib/useDebounced';

const PAGE_SIZE = 25;

export function ExplorePage() {
  const [search, setSearch] = useState('');
  const q = useDebouncedValue(search, 300);
  const [region, setRegion] = useState('');
  const [type, setType] = useState('');
  const [sector, setSector] = useState('');
  const [rating, setRating] = useState('');
  const [includeClosed, setIncludeClosed] = useState(false);
  const [pageIndex, setPageIndex] = useState(0);

  const navigate = useNavigate();
  const { data: filters } = useQuery({ queryKey: ['filters'], queryFn: fetchFilters });

  useEffect(() => {
    setPageIndex(0);
  }, [q, region, type, sector, rating, includeClosed]);

  const query: ProviderQuery = {
    q: q || undefined,
    region: region || undefined,
    type: type || undefined,
    sector: sector || undefined,
    rating: rating || undefined,
    status: includeClosed ? 'all' : 'open',
    limit: PAGE_SIZE,
    offset: pageIndex * PAGE_SIZE,
  };

  const { data, isPending } = useQuery({
    queryKey: ['providers', query],
    queryFn: () => fetchProviders(query),
    placeholderData: keepPreviousData,
  });

  const total = data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const from = total === 0 ? 0 : pageIndex * PAGE_SIZE + 1;
  const to = Math.min(total, (pageIndex + 1) * PAGE_SIZE);

  return (
    <div className="container page">
      <header className="page-head">
        <p className="eyebrow">Explore</p>
        <h1 className="display">Find a provider</h1>
        <p className="lede">
          Filter by place, service and rating. {formatNumber(total)} providers match the current
          filters{includeClosed ? ', including closed and inactive records' : ''}.
        </p>
      </header>

      <div className="explore">
        <aside className="rail" aria-label="Filters">
          <div className="field">
            <label htmlFor="search">Search</label>
            <input
              id="search"
              type="search"
              placeholder="Name or postcode"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="region">Region</label>
            <select id="region" value={region} onChange={(event) => setRegion(event.target.value)}>
              <option value="">All regions</option>
              {filters?.region.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="type">Service type</label>
            <select id="type" value={type} onChange={(event) => setType(event.target.value)}>
              <option value="">All types</option>
              {filters?.type.map((value) => (
                <option key={value} value={value}>
                  {typeLabel(value)}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="sector">Sector</label>
            <select id="sector" value={sector} onChange={(event) => setSector(event.target.value)}>
              <option value="">All sectors</option>
              {filters?.sector.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="rating">CQC rating</label>
            <select id="rating" value={rating} onChange={(event) => setRating(event.target.value)}>
              <option value="">All ratings</option>
              {filters?.rating.map((value) => (
                <option key={value} value={value}>
                  {value}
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
            />
            Include closed and inactive
          </label>

          {(search || region || type || sector || rating || includeClosed) && (
            <button
              type="button"
              className="link-button"
              onClick={() => {
                setSearch('');
                setRegion('');
                setType('');
                setSector('');
                setRating('');
                setIncludeClosed(false);
              }}
            >
              Clear filters
            </button>
          )}
        </aside>

        <section className="results" aria-label="Results">
          <div className="results-head">
            <span className="label">
              {isPending && !data ? 'Loading…' : `${formatNumber(total)} providers`}
            </span>
            <span className="range">
              {total > 0 ? `${formatNumber(from)}–${formatNumber(to)} of ${formatNumber(total)}` : '0'}
            </span>
          </div>

          <div className="table-wrap">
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
                {data?.items.map((provider) => (
                  <tr
                    key={provider.id}
                    onClick={() => navigate(`/providers/${provider.id}`)}
                    className="row-link"
                  >
                    <td className="name-cell">
                      <Link to={`/providers/${provider.id}`}>{provider.name}</Link>
                      <span className="subline">{provider.postcode}</span>
                    </td>
                    <td>{typeLabel(provider.type)}</td>
                    <td className="col-optional">{provider.sector}</td>
                    <td className="col-optional">{provider.town ?? provider.region ?? '—'}</td>
                    <td>
                      <RatingBadge rating={provider.rating} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!isPending && data && data.items.length === 0 && (
              <p className="empty">No providers match these filters.</p>
            )}
          </div>

          <div className="pager">
            <button
              type="button"
              className="pager-btn"
              disabled={pageIndex === 0}
              onClick={() => setPageIndex((index) => Math.max(0, index - 1))}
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
              onClick={() => setPageIndex((index) => Math.min(pages - 1, index + 1))}
            >
              Next →
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}

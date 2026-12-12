import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { fetchGlance, fetchProviderSearch, fetchSiteIndex } from '../api/client';
import type { ScopeSearchRow } from '../api/types';
import { useDebouncedValue } from '../lib/useDebounced';
import { formatMeasure } from '../lib/glance';
import { periodLabel } from '../lib/trusts';
import { REGIONS, searchBucket } from '../lib/scope';
import './HubPage.css';

export function HubPage() {
  const navigate = useNavigate();
  const [area] = useState('');
  const [postcode, setPostcode] = useState('');
  const [search, setSearch] = useState('');
  const query = useDebouncedValue(search, 180);

  const { data: glance } = useQuery({ queryKey: ['glance'], queryFn: fetchGlance });
  const { data: index } = useQuery({
    queryKey: ['site-index'],
    queryFn: fetchSiteIndex,
    staleTime: Infinity,
  });
  const bucket = searchBucket(query);
  const { data: rows } = useQuery({
    queryKey: ['provider-search', bucket],
    queryFn: () => fetchProviderSearch(bucket as string),
    enabled: query.trim().length >= 2 && bucket !== null,
    staleTime: Infinity,
  });

  const hits = useMemo(() => {
    const needle = query.trim().toLowerCase().replace(/\s+/g, '');
    if (needle.length < 2) return [] as ScopeSearchRow[];
    return ((rows ?? []) as ScopeSearchRow[])
      .filter((row) =>
        `${row[1]} ${row[2] ?? ''}`
          .toLowerCase()
          .replace(/\s+/g, '')
          .includes(needle),
      )
      .slice(0, 6);
  }, [query, rows]);

  const chooseArea = (value: string) => {
    if (!value) return;
    const [kind, code] = value.split(':');
    navigate(`/systems?${kind}=${code}`);
  };

  return (
    <div className="container page hub-page">
      <header className="page-head hub-head">
        <p className="eyebrow">Provider Atlas · England</p>
        <h1 className="display">Every provider, every area, one place to start.</h1>
        <p className="lede">
          Look at the whole country, find your area, or open any provider in the directory.
          Choose a scope once; it stays with you as you move through the site.
        </p>
      </header>

      <section className="hub-doors" aria-label="Start here">
        <article className="hub-door">
          <p className="hub-kicker">01 · Picture</p>
          <h2>The national picture</h2>
          <p>
            A&amp;E waits, waiting lists, cancer standards and pressure, month by month, with the
            latest national figures first.
          </p>
          <Link className="button-link" to="/at-a-glance?scope=national">
            Open the national picture →
          </Link>
        </article>

        <article className="hub-door">
          <p className="hub-kicker">02 · Area</p>
          <h2>Find my area</h2>
          <p>Pick a region or an integrated care board, or type a postcode to find local trusts.</p>
          <label className="field">
            <span>Region or ICB</span>
            <select value={area} onChange={(event) => chooseArea(event.target.value)}>
              <option value="">Choose an area…</option>
              <optgroup label="Regions">
                {REGIONS.map((region) => (
                  <option key={region.code} value={`region:${region.code}`}>
                    {region.name}
                  </option>
                ))}
              </optgroup>
              <optgroup label="ICBs">
                {(index?.systems?.icbs ?? []).map((icb) => (
                  <option key={icb.code} value={`icb:${icb.code}`}>
                    {icb.name}
                  </option>
                ))}
              </optgroup>
            </select>
          </label>
          <form
            className="hub-postcode"
            onSubmit={(event) => {
              event.preventDefault();
              if (postcode.trim()) navigate(`/postcode?postcode=${encodeURIComponent(postcode.trim())}`);
            }}
          >
            <label className="field">
              <span>Or a postcode</span>
              <input
                type="text"
                value={postcode}
                onChange={(event) => setPostcode(event.target.value)}
                placeholder="M1 1AA"
              />
            </label>
            <button type="submit" className="button-link">
              Find trusts
            </button>
          </form>
        </article>

        <article className="hub-door">
          <p className="hub-kicker">03 · Directory</p>
          <h2>Find a provider</h2>
          <p>Search all 325,225 providers by name or postcode, then open the full record.</p>
          <label className="field">
            <span>Provider name or postcode</span>
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Care home, GP, pharmacy…"
            />
          </label>
          {hits.length > 0 && (
            <ul className="hub-hits">
              {hits.map((row) => (
                <li key={row[0]}>
                  <Link to={`/providers?provider=${row[0]}`}>{row[1]}</Link>
                  <span className="fine">
                    {[row[2], row[3]].filter(Boolean).join(' · ')}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="hub-links">
            <Link to="/explore">Browse by region →</Link>
            <Link to="/atlas">Open the map →</Link>
          </p>
        </article>
      </section>

      <section className="hub-headlines" aria-label="Headline national figures">
        <div className="chart-title">
          <h2 className="label">The country at a glance</h2>
          <span className="fine">Latest published month for each figure</span>
        </div>
        {glance?.headline?.length ? (
          <div className="hub-stats">
            {glance.headline.slice(0, 5).map((item) => (
              <Link className="hub-stat" key={item.key} to="/at-a-glance?scope=national">
                <span className="k">{item.label}</span>
                <span className="v">{formatMeasure(item.value, item.unit)}</span>
                <span className="hub-when">{periodLabel(item.period)}</span>
              </Link>
            ))}
          </div>
        ) : (
          <p className="fine">The headline figures are not in this build.</p>
        )}
      </section>

      <section className="hub-areas" aria-label="Areas under the most pressure">
        <div className="chart-title">
          <h2 className="label">Areas under the most pressure</h2>
          <span className="fine">Five worst and five best ICBs, latest month</span>
        </div>
        <div className="hub-area-cols">
          <div>
            <h3 className="label">Most pressure</h3>
            <ol>
              {(index?.systems?.icbs ?? []).slice(0, 5).map((icb) => (
                <li key={icb.code}>
                  <Link to={`/pressure?icb=${icb.code}`}>{icb.name}</Link>
                  <span className="mono">{icb.pressure === null ? '—' : icb.pressure.toFixed(1)} of {icb.pressure_max}</span>
                </li>
              ))}
            </ol>
          </div>
          <div>
            <h3 className="label">Least pressure</h3>
            <ol>
              {(index?.systems?.icbs ?? []).slice(-5).reverse().map((icb) => (
                <li key={icb.code}>
                  <Link to={`/pressure?icb=${icb.code}`}>{icb.name}</Link>
                  <span className="mono">{icb.pressure === null ? '—' : icb.pressure.toFixed(1)} of {icb.pressure_max}</span>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>
    </div>
  );
}

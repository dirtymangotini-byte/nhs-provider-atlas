import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { TrustSite, TrustSiteSource } from '../api/types';
import { formatDate } from '../lib/format';
import { RatingBadge } from './RatingBadge';
import './TrustSites.css';

type Props = {
  sites: TrustSite[];
  source?: TrustSiteSource;
};

function normalise(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function addressOf(site: TrustSite): string[] {
  const lines = [...site.address];
  if (site.town && !lines.some((line) => line.toLowerCase() === site.town?.toLowerCase())) {
    lines.push(site.town);
  }
  return lines;
}

export function TrustSites({ sites, source }: Props) {
  const [query, setQuery] = useState('');
  const filtered = useMemo(() => {
    const needle = normalise(query);
    if (!needle) return sites;
    return sites.filter(
      (site) =>
        normalise(site.name).includes(needle) ||
        normalise(site.code).includes(needle) ||
        normalise(site.postcode ?? '').includes(needle) ||
        normalise(site.type_label).includes(needle),
    );
  }, [sites, query]);
  const matched = sites.filter((site) => site.cqc_matched).length;
  const refreshed = formatDate(source?.refreshed);
  const sourceLine = source && (
    <p className="fine sites-source">
      Source:{' '}
      <a href={source.url} target="_blank" rel="noreferrer">
        {source.label}
      </a>
      {refreshed ? `, refreshed ${refreshed}` : ''}. {source.note} Contains public sector
      information licensed under the Open Government Licence v3.0.
    </p>
  );

  return (
    <section className="trust-sites" aria-label="Sites">
      <div className="sites-head">
        <h2 className="sites-title">Sites: {sites.length.toLocaleString('en-GB')}</h2>
        {sites.length > 0 && (
          <span className="fine">
            {matched.toLocaleString('en-GB')} with a CQC location match
          </span>
        )}
      </div>

      {sites.length === 0 ? (
        <>
          <p className="sites-empty">
            ODS holds no site records for this trust. ODS does not hold a site list for every trust.
          </p>
          {sourceLine}
        </>
      ) : (
        <>
          {sourceLine}
          {sites.length > 20 && (
            <label className="field sites-filter">
              <span>Filter sites</span>
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Name, code, type or postcode"
              />
            </label>
          )}

          <div className="table-wrap" tabIndex={0}>
            <table className="results-table sites-table">
              <thead>
                <tr>
                  <th scope="col">Site</th>
                  <th scope="col">Type</th>
                  <th scope="col">Address</th>
                  <th scope="col">Postcode</th>
                  <th scope="col">CQC location rating</th>
                  <th scope="col">Directory</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((site) => {
                  const address = addressOf(site);
                  return (
                    <tr key={site.id}>
                      <td className="name-cell site-main">
                        <Link to={`/providers?provider=${site.id}`}>{site.name}</Link>
                        <span className="subline mono">{site.code}</span>
                        {site.shared && (
                          <span className="subline site-shared">
                            Also listed under {site.other_trusts.join(', ')}
                          </span>
                        )}
                        <span className="site-mobile">
                          {site.type_label} · {site.postcode ?? 'Postcode not held'}
                          <br />
                          {address.length > 0 ? address.join(', ') : 'Address not held'}
                          <br />
                          {site.cqc_url ? (
                            <>
                              CQC:{' '}
                              <a href={site.cqc_url} target="_blank" rel="noreferrer">
                                {site.rating ?? 'Not rated'} ↗
                              </a>
                            </>
                          ) : (
                            'CQC: not held'
                          )}
                          <br />
                          <Link to={`/providers?provider=${site.id}`}>Directory entry →</Link>
                        </span>
                      </td>
                      <td className="site-type">{site.type_label}</td>
                      <td className="site-address">
                        {address.length > 0 ? (
                          address.map((line) => <span key={line}>{line}</span>)
                        ) : (
                          <span className="muted">Not held</span>
                        )}
                      </td>
                      <td className="mono site-postcode">{site.postcode ?? 'Not held'}</td>
                      <td className="site-cqc">
                        {site.cqc_url ? (
                          <a
                            href={site.cqc_url}
                            target="_blank"
                            rel="noreferrer"
                            aria-label={`CQC record for ${site.name}`}
                          >
                            <RatingBadge rating={site.rating} />
                          </a>
                        ) : (
                          <span className="muted">Not held</span>
                        )}
                      </td>
                      <td className="site-directory">
                        <Link to={`/providers?provider=${site.id}`}>Open →</Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {filtered.length === 0 && (
              <p className="empty">No site matches “{query}”.</p>
            )}
          </div>

          <p className="fine sites-count">
            Showing {filtered.length.toLocaleString('en-GB')} of{' '}
            {sites.length.toLocaleString('en-GB')} sites.
          </p>
        </>
      )}
    </section>
  );
}

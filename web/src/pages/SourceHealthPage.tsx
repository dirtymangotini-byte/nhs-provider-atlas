import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchGapFreshness, fetchSiteIndex, fetchSources } from '../api/client';
import type { HealthStatus } from '../lib/sourceHealth';
import {
  buildHealthRows,
  filterHealth,
  publishedCoverageText,
  summariseHealth,
  summarisePublishedCoverage,
} from '../lib/sourceHealth';
import { monthLabel } from '../lib/standards';
import './health-pages.css';

const STATUS_OPTIONS: (HealthStatus | 'all')[] = [
  'all',
  'Current',
  'Stale',
  'No parser',
  'Rejected',
  'Not ingested',
];

function stamp(value: string): string {
  if (!value || value === '—') return '—';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function SourceHealthPage() {
  const { data: sources, isPending, isError } = useQuery({
    queryKey: ['sources'],
    queryFn: fetchSources,
    staleTime: Infinity,
  });
  const { data: index } = useQuery({
    queryKey: ['site-index'],
    queryFn: fetchSiteIndex,
    staleTime: Infinity,
  });
  const { data: gapFreshness } = useQuery({
    queryKey: ['gap-freshness'],
    queryFn: fetchGapFreshness,
    staleTime: Infinity,
    retry: false,
  });
  const [status, setStatus] = useState<HealthStatus | 'all'>('all');
  const [query, setQuery] = useState('');

  const rows = useMemo(
    () => (sources ? buildHealthRows(sources, index?.freshness ?? []) : []),
    [sources, index],
  );
  const summary = useMemo(() => summariseHealth(rows), [rows]);
  const coverage = useMemo(() => summarisePublishedCoverage(rows), [rows]);
  const shown = useMemo(() => filterHealth(rows, status, query), [rows, status, query]);

  if (isPending) {
    return (
      <div className="container page">
        <p className="eyebrow">Source health</p>
        <p className="lede">Loading the publication register…</p>
      </div>
    );
  }

  if (isError || !sources) {
    return (
      <div className="container page">
        <p className="eyebrow">Source health</p>
        <h1 className="display">The source register is not available.</h1>
        <p className="lede">The static source file was not built for this copy of the site.</p>
      </div>
    );
  }

  return (
    <div className="container page health-page">
      <header className="page-head">
        <p className="eyebrow">Source health</p>
        <h1 className="display">Is each publication current, late or absent?</h1>
        <p className="lede health-intro">
          This is a publication check, not a live feed. It shows every statistics work area in the
          build and the latest date held. “Stale” appears only where the freshness file marks the
          source stale. No health score is made up.
        </p>
        <p className="fine">
          A late publication is not necessarily a missing one. The expected date comes from the
          published release rule in the <Link to="/freshness">freshness page</Link>. For gaps, open
          the <Link to="/gaps">data-gap register</Link>.
        </p>
      </header>

      <section className="health-summary" aria-label="Source status counts">
        {(['Current', 'Stale', 'No parser', 'Rejected', 'Not ingested'] as HealthStatus[]).map(
          (key) => (
            <div className="health-card" key={key}>
              <b>{summary[key].toLocaleString('en-GB')}</b>
              <span>{key}</span>
            </div>
          ),
        )}
      </section>

      <p className="fine health-note">
        {coverage.unparsedAreas} work areas are not ingested: {coverage.noParser} have no parser and{' '}
        {coverage.rejected} were rejected. Of these, {coverage.withPublished} have related rows in the
        published <span className="mono">nhs-public-data</span> release ({coverage.providerTables} with a
        per-trust provider table and {coverage.catalogueOnly} in the published catalogue only).{' '}
        The other {coverage.withoutPublished} have no matched published rows. The{' '}
        <Link to="/gaps">gap register</Link> shows what would close each one.
      </p>

      {gapFreshness && (
        <p className="fine health-note">
          Public-gap extracts: {gapFreshness.rows.length - gapFreshness.rows.filter((row) => row.stale).length}{' '}
          of {gapFreshness.rows.length} are within the estimated release date and{' '}
          {gapFreshness.rows.filter((row) => row.stale).length} are overdue. These are separate files,
          checked by the offline gap source monitor; see the{' '}
          <Link to="/freshness#gap-extracts">gap extracts on the freshness page</Link>.
        </p>
      )}

      <div className="health-controls">
        <div className="health-control">
          <label htmlFor="health-status">Status</label>
          <select
            id="health-status"
            value={status}
            onChange={(event) => setStatus(event.target.value as HealthStatus | 'all')}
          >
            {STATUS_OPTIONS.map((option) => (
              <option key={option} value={option}>
                {option === 'all' ? 'All statuses' : option}
              </option>
            ))}
          </select>
        </div>
        <div className="health-control health-search">
          <label htmlFor="health-search">Search title or reason</label>
          <input
            id="health-search"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="For example, community or dental"
          />
        </div>
        <p className="health-count" aria-live="polite">
          {shown.length.toLocaleString('en-GB')} of {rows.length.toLocaleString('en-GB')} work
          areas
        </p>
      </div>

      {shown.length === 0 ? (
        <p className="lede">No work area matches this filter.</p>
      ) : (
        <div className="table-wrap" tabIndex={0}>
          <table className="results-table health-table">
            <caption className="fine">
              One row per NHS England statistics work area. Source status is the raw register
              value; health status adds the freshness check.
            </caption>
            <thead>
              <tr>
                <th scope="col">Source</th>
                <th scope="col">Status</th>
                <th scope="col">Level</th>
                <th scope="col" className="health-hide-phone">
                  Cadence
                </th>
                <th scope="col">Latest period</th>
                <th scope="col" className="health-hide-phone">
                  Last refresh
                </th>
                <th scope="col">Expected status or reason</th>
                <th scope="col">Source link</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((row) => (
                <tr key={row.dataset}>
                  <th scope="row" className="health-name">
                    {row.pageUrl ? (
                      <a href={row.pageUrl} target="_blank" rel="noreferrer">
                        {row.title}
                      </a>
                    ) : (
                      row.title
                    )}
                    <span className="subline mono">{row.dataset}</span>
                    {row.reason && row.reason !== row.expected && (
                      <span className="subline">{row.reason}</span>
                    )}
                    {row.published && (
                      <span className="subline">
                        Also in published data:{' '}
                        <Link to={row.published.route}>{publishedCoverageText(row.published)}</Link>
                        {row.published.example && (
                          <span className="fine"> Example: {row.published.example}.</span>
                        )}
                      </span>
                    )}
                  </th>
                  <td>
                    <span
                      className={`health-status is-${row.status.toLowerCase().replace(/\s+/g, '-')}`}
                    >
                      {row.status}
                    </span>
                    <span className="subline">{row.sourceStatus}</span>
                  </td>
                  <td>{row.level}</td>
                  <td className="health-hide-phone">{row.cadence}</td>
                  <td className="health-date">{monthLabel(row.latest)}</td>
                  <td className="health-date health-hide-phone">{stamp(row.lastRefresh)}</td>
                  <td className="health-reason">{row.expected}</td>
                  <td>
                    {row.pageUrl ? (
                      <a href={row.pageUrl} target="_blank" rel="noreferrer">
                        Open source ↗
                      </a>
                    ) : (
                      <span className="muted">No page held</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <section className="health-section" aria-label="How to read source health">
        <div className="health-section-head">
          <h2 className="label">How to read the labels</h2>
          <span className="fine">{sources.generated ? `Register built ${stamp(sources.generated)}` : ''}</span>
        </div>
        <p className="health-note">
          <b>Current</b> means the source is ingested and no freshness row marks it stale.{' '}
          <b>Stale</b> means the freshness row has <span className="mono">stale: true</span>.{' '}
          <b>No parser</b> means the file is catalogued but no parser exists.{' '}
          <b>Rejected</b> means a file was checked and could not be joined honestly.{' '}
          <b>Not ingested</b> covers the remaining unpublished or discontinued areas.
        </p>
        <p className="health-links">
          <Link to="/gaps">Data-gap register</Link>
          <Link to="/freshness">Dataset freshness</Link>
          <Link to="/coverage">Coverage and assurance</Link>
          <Link to="/manifest">Manifest</Link>
        </p>
      </section>
    </div>
  );
}

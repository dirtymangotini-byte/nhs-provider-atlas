import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { fetchDirectoryIndex, fetchSiteIndex, fetchSources } from '../api/client';
import type { CommunityGroup } from '../lib/sourceHealth';
import { buildCommunityGroups, buildCommunitySources } from '../lib/sourceHealth';
import './health-pages.css';

function count(value: number): string {
  return value.toLocaleString('en-GB');
}

function statusClass(status: string): string {
  return `health-status is-${status.toLowerCase().replace(/\s+/g, '-')}`;
}

function GroupRow({ group, total }: { group: CommunityGroup; total: number }) {
  return (
    <tr>
      <th scope="row">
        {group.label}
        <span className="community-types">
          {group.types.map((type) => `${type.type} ${count(type.count)}`).join(' · ')}
        </span>
      </th>
      <td className="num">{count(group.count)}</td>
      <td className="num">{total ? `${((group.count / total) * 100).toFixed(1)}%` : '—'}</td>
      <td>
        {group.types.map((type, position) => (
          <span key={type.type}>
            {position > 0 ? ' · ' : ''}
            <Link to={`/explore?type=${encodeURIComponent(type.type)}`}>{type.type}</Link>
          </span>
        ))}
      </td>
      <td className="fine">{group.note}</td>
    </tr>
  );
}

export function CommunityPage() {
  const { data: directory, isPending, isError } = useQuery({
    queryKey: ['directory-index'],
    queryFn: fetchDirectoryIndex,
    staleTime: Infinity,
  });
  const { data: sources } = useQuery({
    queryKey: ['sources'],
    queryFn: fetchSources,
    staleTime: Infinity,
  });
  const { data: index } = useQuery({
    queryKey: ['site-index'],
    queryFn: fetchSiteIndex,
    staleTime: Infinity,
  });

  const groups = useMemo(() => (directory ? buildCommunityGroups(directory) : []), [directory]);
  const communitySources = useMemo(
    () => (sources ? buildCommunitySources(sources, index?.freshness ?? []) : []),
    [sources, index],
  );

  if (isPending) {
    return (
      <div className="container page">
        <p className="eyebrow">Primary and community care</p>
        <p className="lede">Loading the directory and source register…</p>
      </div>
    );
  }

  if (isError || !directory) {
    return (
      <div className="container page">
        <p className="eyebrow">Primary and community care</p>
        <h1 className="display">The primary and community view is not available.</h1>
        <p className="lede">The directory index was not built for this copy of the site.</p>
      </div>
    );
  }

  const total = groups.reduce((sum, group) => sum + group.count, 0);
  const withLocation = directory.with_location;
  const noLocation = directory.total - withLocation;
  const mainRatings = directory.ratings.filter((row) =>
    ['Outstanding', 'Good', 'Requires improvement', 'Inadequate'].includes(row.rating),
  );
  const rated = directory.rated;
  const unrated = directory.unrated;

  return (
    <div className="container page health-page">
      <header className="page-head">
        <p className="eyebrow">Primary and community care</p>
        <h1 className="display">The care outside hospital, counted honestly.</h1>
        <p className="lede health-intro">
          This page shows the primary and community records the directory holds: general practice,
          dental, pharmacy, care homes, community services and home care. These are records, not
          activity, access or quality. Where the data does not hold a measure, the page says so.
        </p>
        <p className="fine">
          Full directory: {count(directory.total)} records, {count(directory.open)} open.{' '}
          {count(withLocation)} have a postcode coordinate; {count(noLocation)} do not. Source:{' '}
          {directory.source}, under the {directory.licence}.
        </p>
      </header>

      <section className="community-grid" aria-label="Primary and community record counts">
        {groups.map((group) => (
          <div className="community-card" key={group.key}>
            <b>{count(group.count)}</b>
            <span>{group.label}</span>
            <p className="fine">{group.note}</p>
          </div>
        ))}
      </section>

      <section className="health-section" aria-labelledby="community-table-heading">
        <div className="health-section-head">
          <h2 className="label" id="community-table-heading">
            Directory counts by record type
          </h2>
          <span className="fine">
            {count(total)} records in these six groups. The groups do not add to the full directory
            because other record types are not shown here.
          </span>
        </div>
        <div className="table-wrap" tabIndex={0}>
          <table className="results-table community-table">
            <caption className="fine">
              Primary and community directory records. A record is an organisation or site, not a
              person and not a completed appointment.
            </caption>
            <thead>
              <tr>
                <th scope="col">Group</th>
                <th scope="col">Records</th>
                <th scope="col">Share of these groups</th>
                <th scope="col">Open in Explore</th>
                <th scope="col">What this count means</th>
              </tr>
            </thead>
            <tbody>
              {groups.map((group) => (
                <GroupRow key={group.key} group={group} total={total} />
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="community-split">
        <section className="health-section" aria-labelledby="community-ratings-heading">
          <div className="health-section-head">
            <h2 className="label" id="community-ratings-heading">
              CQC ratings held
            </h2>
            <span className="fine">Location-level overall ratings</span>
          </div>
          <p className="health-note">
            {count(rated)} of {count(directory.total)} directory records carry a CQC overall
            rating. {count(unrated)} do not. The ratings are at CQC location level; the directory
            does not hold a type-level rating for GP practices, dental practices, pharmacies or
            care homes.
          </p>
          <div className="table-wrap" tabIndex={0}>
            <table className="results-table community-table">
              <caption className="fine">Published overall ratings in the directory.</caption>
              <thead>
                <tr>
                  <th scope="col">Rating</th>
                  <th scope="col">Records</th>
                </tr>
              </thead>
              <tbody>
                {mainRatings.map((row) => (
                  <tr key={row.rating}>
                    <th scope="row">{row.rating}</th>
                    <td className="num">{count(row.count)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="fine">
            <Link to="/coverage">Coverage and rating mix</Link>
          </p>
        </section>

        <section className="health-section" aria-labelledby="community-regions-heading">
          <div className="health-section-head">
            <h2 className="label" id="community-regions-heading">
              Records by region
            </h2>
            <span className="fine">Directory geography, not catchment</span>
          </div>
          <div className="table-wrap" tabIndex={0}>
            <table className="results-table community-table">
              <caption className="fine">
                Every directory record with a recorded region.
              </caption>
              <thead>
                <tr>
                  <th scope="col">Region</th>
                  <th scope="col">Records</th>
                </tr>
              </thead>
              <tbody>
                {directory.regions.map((row) => (
                  <tr key={row.slug}>
                    <th scope="row">{row.name}</th>
                    <td className="num">{count(row.count)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="fine">
            “No region recorded” is kept as published. It is not assigned to a region.
          </p>
        </section>
      </div>

      <section className="health-section" aria-labelledby="community-sources-heading">
        <div className="health-section-head">
          <h2 className="label" id="community-sources-heading">
            Community-relevant publications
          </h2>
          <span className="fine">
            {communitySources.length} work areas match this view. Their status is the same register
            used on the source health page.
          </span>
        </div>
        <div className="table-wrap" tabIndex={0}>
          <table className="results-table community-table">
            <caption className="fine">
              Published sources relevant to primary and community care. A status of No parser
              means the source is named but not loaded.
            </caption>
            <thead>
              <tr>
                <th scope="col">Source</th>
                <th scope="col">Status</th>
                <th scope="col">Latest</th>
                <th scope="col">Last refresh</th>
                <th scope="col">Blocker</th>
                <th scope="col">Link</th>
              </tr>
            </thead>
            <tbody>
              {communitySources.map((row) => (
                <tr key={row.dataset}>
                  <th scope="row">
                    {row.title}
                    <span className="subline mono">{row.dataset}</span>
                  </th>
                  <td>
                    <span className={statusClass(row.status)}>{row.status}</span>
                  </td>
                  <td>{row.latest}</td>
                  <td>{row.lastRefresh}</td>
                  <td className="fine">{row.reason || '—'}</td>
                  <td>
                    {row.pageUrl ? (
                      <a href={row.pageUrl} target="_blank" rel="noreferrer">
                        Source ↗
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
        <p className="fine">
          See the <Link to="/gaps">data-gap register</Link> for every missing work area.
        </p>
      </section>

      <section className="health-section" aria-labelledby="community-missing-heading">
        <div className="health-section-head">
          <h2 className="label" id="community-missing-heading">
            What this view does not hold
          </h2>
          <span className="fine">No measure is inferred from a count</span>
        </div>
        <ul className="community-list">
          <li>
            <b>Appointments and access:</b> no provider-level appointment, waiting-time or
            opening-hours measure is held for GP practices, dentists or pharmacies.
          </li>
          <li>
            <b>Patient experience:</b> the GP Patient Survey is catalogued but has no parser in
            this build.
          </li>
          <li>
            <b>Dental activity:</b> no dental treatment or access series is loaded.
          </li>
          <li>
            <b>Pharmacy services:</b> no service-level pharmacy measure is loaded.
          </li>
          <li>
            <b>Care home quality:</b> the directory holds CQC ratings where published, but no
            beds, occupancy or staffing series for care homes.
          </li>
          <li>
            <b>Community waits:</b> the community health services waiting list is national only in
            this build; it is not shown for a trust or ICB.
          </li>
          <li>
            <b>People:</b> every count is a record. The page does not count patients, residents or
            episodes of care.
          </li>
        </ul>
        <p className="health-links">
          <Link to="/atlas">Open the provider map</Link>
          <Link to="/explore">Explore the directory</Link>
          <Link to="/postcode">Check a postcode</Link>
          <Link to="/source-health">Source health</Link>
          <Link to="/gaps">Data-gap register</Link>
        </p>
      </section>
    </div>
  );
}

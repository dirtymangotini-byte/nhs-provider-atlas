import { useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { fetchNoFPublishedIndex } from '../api/client';
import { CsvTableButton } from '../components/CsvButton';
import { MapView, type MapMarker } from '../components/MapView';
import { ExternalLink, NoFStat, SegmentBadge, SegmentSwatch } from '../components/NoFPublishedBits';
import { NoFError, NoFLoading, NoFPage } from '../components/NoFPublishedNav';
import {
  TYPE_ORDER,
  filterFieldLabel,
  filterValueLabel,
  formatPublishedDate,
  formatScore,
  formatSigned,
  providerMap,
  segmentColor,
  shortQuarter,
} from '../lib/nofPublished';

type MapTypeFilter = 'all' | 'acute' | 'mental_health_community' | 'ambulance';
type MapSegmentFilter = 'all' | '1' | '2' | '3' | '4';

export function NoFOverviewPage() {
  const { data: index, isPending, isError } = useQuery({
    queryKey: ['nofp-index'],
    queryFn: fetchNoFPublishedIndex,
    staleTime: Infinity,
    retry: false,
  });
  const [mapType, setMapType] = useState<MapTypeFilter>('all');
  const [mapSegment, setMapSegment] = useState<MapSegmentFilter>('all');
  const navigate = useNavigate();
  const { pathname } = useLocation();

  useEffect(() => {
    if (pathname === '/nof/map') {
      document.getElementById('map')?.scrollIntoView?.({ block: 'start' });
    }
  }, [pathname, index]);

  const providersByCode = useMemo(() => (index ? providerMap(index) : new Map()), [index]);

  const mappedProviders = useMemo(
    () => (index ? index.providers.filter((provider) => provider.lat !== null && provider.lon !== null) : []),
    [index],
  );

  const typeMappedProviders = useMemo(
    () => mappedProviders.filter((provider) => mapType === 'all' || provider.type === mapType),
    [mappedProviders, mapType],
  );

  const segmentLegendCounts = useMemo(() => {
    const counts: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0 };
    for (const provider of typeMappedProviders) {
      if (provider.segment && counts[provider.segment] !== undefined) counts[provider.segment] += 1;
    }
    return counts;
  }, [typeMappedProviders]);

  const mapProviders = useMemo(
    () => typeMappedProviders.filter((provider) => mapSegment === 'all' || String(provider.segment) === mapSegment),
    [typeMappedProviders, mapSegment],
  );

  const mapPoints = useMemo<MapMarker[]>(
    () =>
      mapProviders.map((provider) => ({
        id: provider.code,
        name: provider.name,
        type: provider.type,
        lat: provider.lat,
        lon: provider.lon,
        href: `/nof/providers/${provider.code}`,
        fillColor: segmentColor(provider.segment),
        cue: String(provider.segment),
      })),
    [mapProviders],
  );

  const openPoint = useCallback(
    (point: MapMarker) => {
      if (typeof point.href === 'string') navigate(point.href);
    },
    [navigate],
  );

  if (isPending) return <NoFLoading />;
  if (isError || !index) {
    return (
      <NoFPage>
        <NoFError title="The published Oversight Framework extract is not available." />
      </NoFPage>
    );
  }

  const current = index.quarters[index.quarters.length - 1];
  const counts = index.counts;
  const movers = index.movers;
  const thresholds = index.thresholds.current;
  const unmapped = index.data_quality.unmapped_codes;
  const segmentCounts = current.segments;
  const largestSegment = Math.max(...Object.values(segmentCounts));

  return (
    <NoFPage className="nofp-overview">
      <header className="nofp-header nofp-overview-header">
        <p className="eyebrow">NHS Oversight Framework · Published {current.label}</p>
        <h1 className="display">The Oversight Framework, trust by trust.</h1>
        <p className="lede">
          Counts the {counts.current_providers} trusts in NHS England&apos;s published {current.label} league table,
          published {formatPublishedDate(current.published)}. These are NHS England&apos;s published segments, scores
          and metrics, built from its quarterly CSV files. Rank trusts, open any trust, and see what matches the
          atlas.
        </p>
      </header>

      <section className="nofp-map-section" id="map" aria-labelledby="nofp-map-title">
        <div className="nofp-section-head nofp-map-head">
          <div>
            <p className="eyebrow">Overview map · {current.label}</p>
            <h2 id="nofp-map-title">Where each trust sits</h2>
          </div>
        </div>

        <div className="nofp-map-layout">
          <div className="nofp-map-main">
            <div className="nofp-map-wrap">
              <MapView
                points={mapPoints}
                radius={6}
                cluster={false}
                renderer="svg"
                onPointClick={openPoint}
                mapLabel={`Map of ${mapPoints.length} trusts by published NOF segment for ${current.label}. Each dot carries its segment number as well as colour; tap a dot to open the trust page.`}
              />
            </div>
            <p className="nofp-status" role="status">
              Showing {mapPoints.length} of {index.providers.length} atlas trusts
              {mapType !== 'all' ? ` · ${filterValueLabel('type', mapType, providersByCode)}` : ''}
              {mapSegment !== 'all' ? ` · ${filterFieldLabel('overall_segment')} ${mapSegment}` : ''}.
              {unmapped.length > 0
                ? ` ${unmapped.length} trusts (${unmapped.join(', ')}) have no coordinates in the atlas directory, so they are not on the map.`
                : ''}
            </p>
          </div>

          <div className="nofp-map-side">
            <h3 className="nofp-map-side-title">Segment legend</h3>
            <p className="nofp-fine">Counts are mapped trusts for the current provider type. Segment 1 is best.</p>
            <div className="nofp-legend" role="group" aria-label="Filter map by segment">
              <button
                type="button"
                className={`nofp-legend-item nofp-legend-item--all${mapSegment === 'all' ? ' is-active' : ''}`}
                aria-pressed={mapSegment === 'all'}
                aria-label="All segments"
                onClick={() => setMapSegment('all')}
              >
                <span>All segments</span>
                <span className="nofp-legend-count" aria-hidden="true">
                  {typeMappedProviders.length}
                </span>
              </button>
              {[1, 2, 3, 4].map((segment) => (
                <button
                  key={segment}
                  type="button"
                  className={`nofp-legend-item${mapSegment === String(segment) ? ' is-active' : ''}`}
                  aria-pressed={mapSegment === String(segment)}
                  aria-label={`Segment ${segment}, ${segmentLegendCounts[segment] ?? 0} trusts on the map`}
                  onClick={() => setMapSegment(String(segment) as MapSegmentFilter)}
                >
                  <SegmentSwatch segment={segment} />
                  <span>Segment {segment}</span>
                  <b className="nofp-legend-count" aria-hidden="true">
                    {segmentLegendCounts[segment] ?? 0}
                  </b>
                </button>
              ))}
            </div>

            <h3 className="nofp-map-side-title">Provider type</h3>
            <div className="nofp-chip-row" role="group" aria-label="Filter map by provider type">
              <button
                type="button"
                className={`nofp-chip${mapType === 'all' ? ' is-active' : ''}`}
                aria-pressed={mapType === 'all'}
                onClick={() => setMapType('all')}
              >
                All types
              </button>
              {TYPE_ORDER.map((type) => (
                <button
                  key={type}
                  type="button"
                  className={`nofp-chip${mapType === type ? ' is-active' : ''}`}
                  aria-pressed={mapType === type}
                  onClick={() => setMapType(type as MapTypeFilter)}
                >
                  {index.providers.find((provider) => provider.type === type)?.type_label ?? type}
                </button>
              ))}
            </div>
          </div>
        </div>

        <p className="nofp-note nofp-map-help">
          Each dot is one trust, coloured by its published segment and marked with its segment number and outline. Segment 1 is best. Tap a dot to open the trust
          page.
        </p>
        <p className="nofp-note">
          Map position uses postcode coordinates in the atlas directory; the NOF CSV files do not publish coordinates or ICB.
          ICB for TAD, TAH and TAJ comes from the separate NHS England ODS care trusts report (ect). Their published postcodes
          are geocoded with postcodes.io to a postcode centroid, so all atlas trusts appear on the map; the centroid marks the postcode, not a building entrance.
          Basemap © OpenStreetMap contributors.
        </p>
        <p className="nofp-published-line nofp-map-source">
          <strong>Source:</strong> NHS England published NOF quarterly CSV extracts · {current.label} published{' '}
          {formatPublishedDate(current.published)} ·{' '}
          <ExternalLink href={current.metadata_url}>metadata and column definitions</ExternalLink> ·{' '}
          <ExternalLink href={index.source.methodology_url}>2026/27 methodology manual</ExternalLink>
        </p>
      </section>

      <section className="nofp-stats" aria-label="Published NOF headline figures">
        <NoFStat
          value={counts.current_providers}
          label={`Trusts in the published ${current.label} league table`}
          note={`${current.by_type.acute.total} acute · ${current.by_type.mental_health_community.total} mental health and community · ${current.by_type.ambulance.total} ambulance`}
        />
        <NoFStat
          value={`${segmentCounts['4'] ?? 0} in segment 4`}
          label="Highest published segment in Q2 2026/27"
          note={`${segmentCounts['1'] ?? 0} in segment 1 · ${segmentCounts['2'] ?? 0} in segment 2 · ${segmentCounts['3'] ?? 0} in segment 3`}
          to="/nof/rankings?tab=overall&segment=4"
          tone="signal"
        />
        <NoFStat
          value={movers.moved}
          label="Trusts whose segment changed since Q1 2026/27"
          note={`${movers.improved.length} moved to a lower-numbered segment · ${movers.worsened.length} to a higher-numbered segment`}
        />
        <NoFStat
          value="3 of 154"
          label="Published codes derived and matched by the atlas pipeline"
          note="621 of 621 trust-quarter rows matched · max difference 0.005044. The other 151 codes are not verified."
          to="/nof/verification"
        />
      </section>

      <nav className="nofp-quick" aria-label="Start with a task">
        <Link to="/nof/rankings?tab=overall" className="nofp-quick-card">
          <span className="nofp-quick-kicker">League table</span>
          <strong>Who is in segment 4?</strong>
          <span>Rank all {counts.current_providers} trusts in the published {current.label} league table by segment and average score, then filter by region, ICB, type or segment.</span>
        </Link>
        <Link to="/nof/rankings?tab=metric" className="nofp-quick-card">
          <span className="nofp-quick-kicker">Metric &amp; domain rankings</span>
          <strong>One metric, every trust</strong>
          <span>Rank by any published metric or domain, add and remove filters, and see region and ICB breakdowns.</span>
        </Link>
        <Link to="/nof/providers" className="nofp-quick-card">
          <span className="nofp-quick-kicker">Find a trust</span>
          <strong>One trust&apos;s full picture</strong>
          <span>Segment, domains, every published metric with its threshold and source, plus six-quarter movement.</span>
        </Link>
        <Link to="/nof/compare" className="nofp-quick-card">
          <span className="nofp-quick-kicker">Compare</span>
          <strong>Put two or three trusts side by side</strong>
          <span>Overall position, domain scores and segments, and every published metric.</span>
        </Link>
      </nav>

      <section className="nofp-section" aria-labelledby="nofp-segments-title">
        <div className="nofp-section-head">
          <div>
            <p className="eyebrow">Segments</p>
            <h2 id="nofp-segments-title">{current.label} at a glance</h2>
          </div>
          <p className="nofp-note">
            Thresholds are the fixed {thresholds.year} average-score boundaries in NHS England&apos;s methodology manual.
            A trust in financial deficit is capped at segment 3.
          </p>
        </div>

        <div className="nofp-seg-grid">
          {thresholds.segments.map((rule) => {
            const count = segmentCounts[String(rule.segment)] ?? 0;
            const observed = thresholds.observed_q2_ranges[String(rule.segment)];
            return (
              <article key={rule.segment} className={`nofp-seg-card nofp-seg-card--${rule.segment}`}>
                <div className="nofp-seg-card-top">
                  <SegmentSwatch segment={rule.segment} />
                  <span className="nofp-seg-card-title">Segment {rule.segment}</span>
                </div>
                <b className="nofp-seg-card-count">{count}</b>
                <span className="nofp-stat-label">trusts published in this segment</span>
                <p className="nofp-fine">
                  Rule: <strong>{rule.rule}</strong>
                  {observed ? ` · observed ${observed.min.toFixed(2)} to ${observed.max.toFixed(2)}` : ''}
                </p>
                <div className="nofp-bar" aria-hidden="true">
                  <span
                    style={{
                      width: `${largestSegment ? Math.max(4, (count / largestSegment) * 100) : 0}%`,
                      background: segmentColor(rule.segment),
                    }}
                  />
                </div>
                <Link to={`/nof/rankings?tab=overall&segment=${rule.segment}`} className="nofp-text-link">
                  See all {count} trusts in segment {rule.segment} →
                </Link>
              </article>
            );
          })}
        </div>

        <div className="nofp-table-wrap" tabIndex={0} role="region" aria-label="Q2 2026/27 segment counts by provider type">
          <table className="nofp-table" id="nofp-type-segments">
            <caption>Q2 2026/27 published segment counts by provider type. Source: NHS England Q2 2026/27 league tables.</caption>
            <thead>
              <tr>
                <th scope="col">Provider type</th>
                <th scope="col" className="num">Segment 1</th>
                <th scope="col" className="num">Segment 2</th>
                <th scope="col" className="num">Segment 3</th>
                <th scope="col" className="num">Segment 4</th>
                <th scope="col" className="num">Total</th>
              </tr>
            </thead>
            <tbody>
              {TYPE_ORDER.map((type) => {
                const entry = current.by_type[type];
                if (!entry) return null;
                const label = index.providers.find((provider) => provider.type === type)?.type_label ?? type;
                return (
                  <tr key={type}>
                    <th scope="row">{label}</th>
                    {[1, 2, 3, 4].map((segment) => (
                      <td className="num" key={segment}>
                        {entry.segments[String(segment)] ?? 0}
                      </td>
                    ))}
                    <td className="num">
                      <b>{entry.total}</b>
                    </td>
                  </tr>
                );
              })}
              <tr className="nofp-row-total">
                <th scope="row">All provider types</th>
                {[1, 2, 3, 4].map((segment) => (
                  <td className="num" key={segment}>
                    {segmentCounts[String(segment)] ?? 0}
                  </td>
                ))}
                <td className="num">
                  <b>{current.providers}</b>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div className="csv-action">
          <CsvTableButton
            tableId="nofp-type-segments"
            filename={`nof-segments-${current.quarter ?? 'latest'}-by-type`}
            meta={{
              source: 'NHS England Oversight Framework Q2 2026/27 published league tables',
              period: current.label,
              note: 'Published segment counts by provider type, exactly as shown.',
            }}
          />
        </div>
      </section>

      <section className="nofp-section" aria-labelledby="nofp-movers-title">
        <div className="nofp-section-head">
          <div>
            <p className="eyebrow">Movement since Q1 2026/27</p>
            <h2 id="nofp-movers-title">
              {movers.moved} trusts changed segment between {shortQuarter(index.quarters[index.quarters.length - 2].label)} and{' '}
              {shortQuarter(current.label)}
            </h2>
          </div>
          <p className="nofp-note">
            {movers.improved.length} moved to a lower-numbered (better) segment and {movers.worsened.length} moved to a
            higher-numbered segment. {movers.unchanged} stayed in the same segment. RVJ (North Bristol NHS Trust) is not in
            the Q2 league table and is excluded from the comparison.
          </p>
        </div>

        <div className="nofp-movers-grid">
          <div className="nofp-panel">
            <h3>Moved to a better segment ({movers.improved.length})</h3>
            <ul className="nofp-mover-list">
              {movers.improved.map((mover) => (
                <li key={mover.code}>
                  <Link to={`/nof/providers/${mover.code}`} className="nofp-mover-name">
                    {mover.name}
                  </Link>
                  <span className="nofp-mover-meta">
                    {mover.code} · {shortQuarter('Q1 2026/27')} → {shortQuarter(current.label)} ·{' '}
                    <SegmentBadge segment={mover.from_segment} prefix="S" /> → <SegmentBadge segment={mover.to_segment} prefix="S" />
                  </span>
                  <span className="nofp-mover-meta">
                    Average {formatScore(mover.from_average)} → {formatScore(mover.to_average)} ({formatSigned(mover.average_change)}) ·
                    rank {mover.from_rank ?? '—'} → {mover.to_rank ?? '—'}
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <div className="nofp-panel">
            <h3>Moved to a higher-numbered segment ({movers.worsened.length})</h3>
            <ul className="nofp-mover-list">
              {movers.worsened.map((mover) => (
                <li key={mover.code}>
                  <Link to={`/nof/providers/${mover.code}`} className="nofp-mover-name">
                    {mover.name}
                  </Link>
                  <span className="nofp-mover-meta">
                    {mover.code} · {shortQuarter('Q1 2026/27')} → {shortQuarter(current.label)} ·{' '}
                    <SegmentBadge segment={mover.from_segment} prefix="S" /> → <SegmentBadge segment={mover.to_segment} prefix="S" />
                  </span>
                  <span className="nofp-mover-meta">
                    Average {formatScore(mover.from_average)} → {formatScore(mover.to_average)} ({formatSigned(mover.average_change)}) ·
                    rank {mover.from_rank ?? '—'} → {mover.to_rank ?? '—'}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
        <p className="nofp-note">
          A segment change can come from the trust&apos;s own published scores or from a merger or rename. For example,
          RY3 (Norfolk Community Health and Care NHS Trust in Q1, East of England Community Health and Care NHS Trust in Q2)
          moved from segment 1 to segment 3 while its published average fell from 1.72 to 1.69. Read the provider page
          before drawing a conclusion.
        </p>
      </section>

      <section className="nofp-section" aria-labelledby="nofp-trend-title">
        <div className="nofp-section-head">
          <div>
            <p className="eyebrow">Across published quarters</p>
            <h2 id="nofp-trend-title">Segment counts in six published quarters</h2>
          </div>
          <p className="nofp-note">
            Counts of trusts in each published segment. {current.label} has 201 providers because RVJ merged into RA7
            at the start of the quarter.
          </p>
        </div>
        <div className="nofp-table-wrap" tabIndex={0} role="region" aria-label="Published segment counts across six quarters">
          <table className="nofp-table" id="nofp-quarter-segments">
            <caption>
              Published NOF segment counts by quarter, Q1 2025/26 to Q2 2026/27. Counts are not like-for-like across the
              methodology change in 2026/27: 2025/26 used quartiles and five domains; 2026/27 uses fixed thresholds and six domains.
            </caption>
            <thead>
              <tr>
                <th scope="col">Published quarter</th>
                <th scope="col">Published date</th>
                <th scope="col" className="num">Providers</th>
                <th scope="col" className="num">Seg 1</th>
                <th scope="col" className="num">Seg 2</th>
                <th scope="col" className="num">Seg 3</th>
                <th scope="col" className="num">Seg 4</th>
              </tr>
            </thead>
            <tbody>
              {index.quarters.map((quarter) => (
                <tr key={quarter.quarter}>
                  <th scope="row">{quarter.label}</th>
                  <td>{formatPublishedDate(quarter.published)}</td>
                  <td className="num">{quarter.providers}</td>
                  {[1, 2, 3, 4].map((segment) => (
                    <td className="num" key={segment}>
                      {quarter.segments[String(segment)] ?? 0}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="csv-action">
          <CsvTableButton
            tableId="nofp-quarter-segments"
            filename="nof-published-segments-by-quarter"
            meta={{
              source: 'NHS England Oversight Framework published league tables, six quarters',
              period: 'Q1 2025/26 to Q2 2026/27',
              note: 'Counts are not like-for-like across the 2026/27 methodology change.',
            }}
          />
        </div>
        <p className="nofp-note">
          Quarter-by-quarter domain scores and average score for one trust are on each provider page. NHS England did not
          publish a 2026/27 technical metric specification as of 20 December 2026; the latest technical specification is
          2025/26. <Link to="/nof/reference">Method, thresholds and all 154 codes →</Link>
        </p>
      </section>

      <section className="nofp-section nofp-section--split" aria-labelledby="nofp-trust-title">
        <div className="nofp-panel nofp-panel--accent">
          <p className="eyebrow">Published vs independently derived</p>
          <h2 id="nofp-trust-title">Does the atlas match NHS England?</h2>
          <p>
            154 distinct OF codes appear across the six published quarters: 122 individual metric codes (76 base value
            codes and 46 score codes) and 32 domain or summary codes. The atlas pipeline derived and matched{' '}
            <strong>3 of those 154 codes</strong> (OF0001, OF0005 and OF0020) across 621 trust-quarter rows, with a
            maximum difference of 0.005044.
          </p>
          <p>
            <strong>The other 151 codes are not verified.</strong> 46 are score codes whose 2026/27 scoring rule is not
            published, 32 are domain or summary outputs, and 73 are base measures whose inputs are not built or not
            compared. The figure 122 of 154 is the count of individual metric codes, not the count of verified codes.
          </p>
          <p className="nofp-link-row">
            <Link to="/nof/verification" className="nofp-button">
              See what is verified and what is not →
            </Link>
            <Link to="/nof/about" className="nofp-text-link">
              How this extract is built
            </Link>
          </p>
        </div>
        <div className="nofp-panel">
          <p className="eyebrow">Sources</p>
          <h2>Every figure comes from a public file</h2>
          <ul className="nofp-bullets">
            <li>
              {index.sources.length} published NHS England CSV files (6 quarters × 3 provider types × data and league
              tables), each recorded with its URL, SHA-256 and row count.
            </li>
            <li>
              <ExternalLink href={current.metadata_url}>Q2 2026/27 CSV metadata file</ExternalLink> (published{' '}
              {formatPublishedDate(current.published)}).
            </li>
            <li>
              <ExternalLink href={index.source.methodology_url}>NHS Oversight Framework 2026/27 methodology manual</ExternalLink>{' '}
              for the fixed thresholds and financial override.
            </li>
            <li>
              <ExternalLink href={index.source.technical_specification_2025_26_url}>
                Technical metric specification 2025/26
              </ExternalLink>{' '}
              for the scoring rules labelled 2025/26. These are not 2026/27 rules; no 2026/27 technical metric specification was
              found as of 20 December 2026.
            </li>
            {index.icb_mapping ? (
              <li>
                <ExternalLink href={index.icb_mapping.source.url}>
                  NHS England ODS care trusts report (ect)
                </ExternalLink>{' '}
                for the ICB, postcode and town of {(index.icb_mapping.trusts_without_icb_in_atlas ?? []).join(', ')} (fetched{' '}
                {formatPublishedDate(index.icb_mapping.source.fetched)}, SHA-256{' '}
                <code className="nofp-sha">{index.icb_mapping.source.sha256}</code>). That report has no coordinates;
                the published postcodes are geocoded with postcodes.io (an ONS Postcode Directory service) to a postcode centroid,
                so TAD, TAH and TAJ appear on the map. ICB for the other {index.data_quality.icb_source_counts?.atlas_directory ?? 199} trusts comes from
                the atlas directory.
              </li>
            ) : null}
          </ul>
          <p className="nofp-note">
            This is a separate published-data extract. The atlas&apos;s own derived NOF arithmetic stays on the{' '}
            <Link to="/trusts/R1H/domains">trust domain pages</Link> and the{' '}
            <Link to="/data/league">Data door league table</Link>.{' '}
            <ExternalLink href="https://data.england.nhs.uk/nhs-oversight-framework/">
              NHS England&apos;s own NOF dashboard
            </ExternalLink>
            .
          </p>
        </div>
      </section>
    </NoFPage>
  );
}

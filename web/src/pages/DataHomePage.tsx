import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  fetchBulkSummary,
  fetchDataDoorCatalog,
  fetchNhsPublicOverview,
  fetchNoFIndex,
  fetchSiteIndex,
} from '../api/client';
import { formatCount, formatDate } from '../components/PublishedFreshness';

export function DataHomePage() {
  const { data: index } = useQuery({
    queryKey: ['site-index'],
    queryFn: fetchSiteIndex,
    staleTime: Infinity,
  });
  const { data: nof } = useQuery({
    queryKey: ['nof-index'],
    queryFn: fetchNoFIndex,
    staleTime: Infinity,
  });
  const { data: overview } = useQuery({
    queryKey: ['nhs-public-overview'],
    queryFn: fetchNhsPublicOverview,
    staleTime: Infinity,
  });
  const { data: catalog } = useQuery({
    queryKey: ['data-door-catalog'],
    queryFn: fetchDataDoorCatalog,
    staleTime: Infinity,
    retry: false,
  });
  const { data: bulk } = useQuery({
    queryKey: ['bulk-summary'],
    queryFn: fetchBulkSummary,
    staleTime: Infinity,
    retry: false,
  });

  const datasetCount = overview?.totals?.datasets ?? overview?.report_summary?.datasets_total;
  const datasetsOk = overview?.totals?.datasets_ok ?? overview?.report_summary?.datasets_ok;

  return (
    <div className="data-page">
      <header className="data-hero">
        <p className="data-eyebrow">Data door</p>
        <h1>Provider metrics and rankings.</h1>
        <p className="data-lede">
          Search any provider we hold data for, compare any mix of providers on a like-for-like
          basis, follow one metric across every provider, and read the NHS Oversight Framework
          league table. This door shows published figures and simple ranks. Deep analysis sits in
          the Insights door.
        </p>
      </header>

      <section className="data-summary" aria-label="What the Data door holds">
        <div className="data-summary-card">
          <b>{index ? formatCount(index.trust_count) : '—'}</b>
          <span>Providers in the atlas index</span>
          <small>
            {index
              ? `Counts all ${formatCount(index.trust_count)} provider records, not only trusts · ${index.measures.length} measures · periods ${index.first_period} to ${index.last_period}`
              : 'Loading index figures…'}
            {index ? ` · source: Provider Atlas index.json, generated ${formatDate(index.generated)}` : ''}
          </small>
        </div>
        <div className="data-summary-card">
          <b>{nof ? `${formatCount(nof.coverage.trusts_scored)} of ${formatCount(nof.coverage.trusts)}` : '—'}</b>
          <span>Trusts scored in NOF 2026/27</span>
          <small>
            {nof
              ? `${nof.coverage.scored_metrics} scored metrics · ${nof.coverage.nof_held} of ${nof.coverage.nof} NOF measures held · source: NHS Oversight Framework 2026/27, generated ${formatDate(nof.generated)}`
              : 'Loading NOF figures…'}
          </small>
        </div>
        <div className="data-summary-card">
          <b>{bulk ? formatCount(bulk.snapshot.rows) : overview ? formatCount(overview.manifest.rows) : '—'}</b>
          <span>{bulk ? 'Rows in the bulk snapshot' : 'Rows in the published pipeline'}</span>
          <small>
            {bulk
              ? `${formatCount(bulk.snapshot.datasets)} datasets across ${bulk.snapshot.sources} sources · ${formatCount(bulk.new_vs_previous.new_datasets)} new datasets vs the previous load · run ${formatDate(bulk.snapshot.run_date)}`
              : overview
                ? `${formatCount(datasetCount)} datasets (${formatCount(datasetsOk)} held) across ${overview.sources.length} sources · run ${formatDate(overview.manifest.run_date)}`
                : 'Loading published counts…'}
          </small>
        </div>
      </section>

      <section className="gateway" aria-labelledby="gateway-title">
        <div className="data-section-head">
          <h2 id="gateway-title">Start with a task</h2>
          <p className="data-note">Each tile opens a Data door page.</p>
        </div>
        <div className="gateway-grid">
          <article className="gateway-tile">
            <p className="tile-kicker">Search</p>
            <h3>Find my provider</h3>
            <p>
              Search every provider type we hold data for, then open a profile of all metrics and
              periods held for it, grouped by theme with value, source and date. Gaps are stated
              plainly.
            </p>
            <p className="tile-meta">
              {catalog
                ? `${formatCount(catalog.directory.profile_count ?? 0)} profiles · ${catalog.metrics.length} metrics · ${catalog.provider_types.length} provider types`
                : index
                  ? `${formatCount(index.trust_count)} trusts · latest period ${index.last_period}`
                  : 'Provider index loads on the page.'}
            </p>
            <Link to="/data/find" className="tile-link">
              Find my provider <span aria-hidden="true">→</span>
            </Link>
          </article>

          <article className="gateway-tile gateway-tile--blue">
            <p className="tile-kicker">Compare</p>
            <h3>Compare providers</h3>
            <p>
              Pick any providers of any type and compare them side by side. Starts with fair,
              like-for-like metrics in the same period; mixed types are flagged and every held
              metric can be added or removed with a filter.
            </p>
            <p className="tile-meta">Up to 8 providers · like-for-like default · metric filter</p>
            <Link to="/data/compare" className="tile-link">
              Compare providers <span aria-hidden="true">→</span>
            </Link>
          </article>

          <article className="gateway-tile gateway-tile--blue">
            <p className="tile-kicker">One metric</p>
            <h3>One metric across every provider</h3>
            <p>
              Pick a metric by search or theme, then see every provider that holds it with value,
              period and source. Sort or rank the table, see who is missing, and open any
              provider&apos;s Find my provider page.
            </p>
            <p className="tile-meta">
              {catalog
                ? catalog.provider_table_metrics
                  ? `${formatCount(catalog.metrics.length)} curated metrics + ${formatCount(catalog.provider_table_metrics)} across ${catalog.provider_tables ?? 0} provider tables · ranked, map and ICB/region breakdowns`
                  : `${catalog.metrics.length} metrics across ${catalog.themes.length} themes · sortable and ranked`
                : 'Metric catalogue loads on the page.'}
            </p>
            <Link to="/data/metric" className="tile-link">
              One metric across every provider <span aria-hidden="true">→</span>
            </Link>
          </article>

          <article className="gateway-tile">
            <p className="tile-kicker">Oversight</p>
            <h3>League table &amp; oversight</h3>
            <p>
              The NHS Oversight Framework 2026/27 league table and segment view, by published
              provider type, with the coverage gaps stated.
            </p>
            <p className="tile-meta">
              {nof
                ? `${formatCount(nof.coverage.trusts_scored)} trusts have an average · ${nof.coverage.nof_missing} NOF measures not held`
                : 'NOF figures load on the page.'}
            </p>
            <Link to="/data/league" className="tile-link">
              League table &amp; oversight <span aria-hidden="true">→</span>
            </Link>
          </article>

          <article className="gateway-tile gateway-tile--blue">
            <p className="tile-kicker">NHS Oversight Framework</p>
            <h3>Published NOF: map, rankings &amp; trust pages</h3>
            <p>
              NHS England&apos;s published NOF segments, scores and metrics for 201 trusts in Q2 2026/27. Rank any
              metric or domain, open one trust&apos;s full published picture, compare trusts, and see what matches the
              atlas&apos;s independently derived layer.
            </p>
            <p className="tile-meta">
              201 providers in Q2 2026/27 · 6 published quarters · every source file checksummed
            </p>
            <Link to="/nof" className="tile-link">
              Open the NOF pages <span aria-hidden="true">→</span>
            </Link>
          </article>

          <article className="gateway-tile">
            <p className="tile-kicker">Workforce &amp; activity</p>
            <h3>Workforce &amp; activity</h3>
            <p>
              Staff in post, sickness absence and activity per person for each provider type,
              using the workforce and activity series the atlas already holds.
            </p>
            <p className="tile-meta">Existing atlas view · opens in the full atlas</p>
            <Link to="/workforce" className="tile-link">
              Open workforce &amp; activity <span aria-hidden="true">→</span>
            </Link>
          </article>

          <article className="gateway-tile">
            <p className="tile-kicker">Bulk data</p>
            <h3>New bulk data &amp; what is summarised</h3>
            <p>
              The newer nhs-public-data snapshot holds {bulk ? formatCount(bulk.snapshot.rows) : 'billions of'}
              rows. See the new data by theme with period coverage, the full-extract provider series
              now in this door, and the data left out or summarised only.
            </p>
            <p className="tile-meta">
              {bulk
                ? `${bulk.brought_in_total.metrics} new metrics · ${formatCount(bulk.brought_in_total.points)} provider values · ${bulk.brought_in_total.series_groups} full-extract series`
                : 'Bulk summary loads on the page.'}
            </p>
            <Link to="/data/bulk" className="tile-link">
              Open bulk data summary <span aria-hidden="true">→</span>
            </Link>
          </article>

          <article className="gateway-tile">
            <p className="tile-kicker">Sources</p>
            <h3>Sources &amp; dataset counts</h3>
            <p>
              The published sources, rows and dataset counts shown on the published data page,
              with the status and latest period for each source.
            </p>
            <p className="tile-meta">
              {overview
                ? `${overview.sources.length} sources · ${formatCount(datasetCount)} datasets`
                : 'Published counts load on the page.'}
            </p>
            <Link to="/data/sources" className="tile-link">
              Open the source list <span aria-hidden="true">→</span>
            </Link>
          </article>
        </div>
      </section>

      <section className="data-callout" aria-label="What this door does not do">
        <h2>What this door does not do</h2>
        <p>
          The Data door is metrics and rankings only. It does not run significance tests, SPC
          charts, correlations or clustering; those belong to the Insights door. A missing value is
          shown as not held, never as zero.
        </p>
        <p className="data-note">
          Need the earlier atlas tools or the full data catalogue?{' '}
          <Link to="/hub">Find the path for your role</Link> or <Link to="/published">browse every published dataset</Link>.
        </p>
      </section>
    </div>
  );
}

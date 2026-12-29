import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { fetchNhsPublicOverview, fetchSiteIndex } from '../api/client';
import { overdueSummary } from '../lib/freshness';
import { REGIONS, readScope } from '../lib/scope';
import { formatCount, formatDate } from './PublishedFreshness';

/** Full-bleed national summary shown at the top of every screen. */
export function AtlasHero() {
  const [params] = useSearchParams();
  const scope = readScope(params);
  const { data: index } = useQuery({
    queryKey: ['site-index'],
    queryFn: fetchSiteIndex,
    staleTime: Infinity,
  });
  const { data: overview } = useQuery({
    queryKey: ['nhs-public-overview'],
    queryFn: fetchNhsPublicOverview,
    staleTime: Infinity,
  });

  const overdue = overdueSummary(index?.freshness);
  const scopeLabel = (() => {
    if (scope.kind === 'national') return 'England · national';
    if (scope.kind === 'region') {
      return REGIONS.find((item) => item.code === scope.code)?.name ?? `Region ${scope.code}`;
    }
    if (scope.kind === 'icb') {
      return index?.systems?.icbs.find((item) => item.code === scope.code)?.name ?? `ICB ${scope.code}`;
    }
    if (scope.kind === 'trust') {
      return index?.trusts.find((item) => item.code === scope.code)?.name ?? `Trust ${scope.code}`;
    }
    return `Provider ${scope.code}`;
  })();

  const datasetCount = overview?.totals?.datasets ?? overview?.report_summary?.datasets_total;
  const freshDate = overview
    ? `Published data run ${formatDate(overview.manifest.run_date)}`
    : index
      ? `Index generated ${formatDate(index.generated)}`
      : 'Loading freshness';

  return (
    <section
      className="atlas-hero"
      aria-label="National summary"
      data-scope={scope.kind}
      data-freshness={overdue ? 'overdue' : 'ok'}
    >
      <div className="atlas-hero__inner">
        <div className="atlas-hero__top">
          <p className="atlas-hero__kicker">Provider Atlas · National summary</p>
          <div className="atlas-hero__badges">
            <span className="atlas-badge atlas-badge--scope">{scopeLabel}</span>
            <span className="atlas-badge">NHS rules</span>
            <span className="atlas-badge atlas-badge--year">2025/26 legacy</span>
            <span className="atlas-badge atlas-badge--fresh">{freshDate}</span>
          </div>
        </div>

        <dl className="atlas-hero__stats">
          <div className="atlas-hero__stat atlas-hero__stat--primary">
            <dt>Rows in the published pipeline</dt>
            <dd>{overview ? formatCount(overview.manifest.rows) : '—'}</dd>
          </div>
          <div className="atlas-hero__stat">
            <dt>Published datasets</dt>
            <dd>{overview && datasetCount !== undefined ? formatCount(datasetCount) : '—'}</dd>
          </div>
          <div className="atlas-hero__stat">
            <dt>Trusts in the atlas index</dt>
            <dd>{index ? formatCount(index.trust_count) : '—'}</dd>
          </div>
          <div className="atlas-hero__stat">
            <dt>Measures in the atlas index</dt>
            <dd>{index ? formatCount(index.measures.length) : '—'}</dd>
          </div>
        </dl>

        <p className="atlas-hero__meta">
          <span>
            Current scope: <strong>{scopeLabel}</strong>
          </span>
          <span>
            Data freshness: <strong>{freshDate}</strong>
          </span>
          <span>
            NHS rules: <strong>2025/26 legacy standards; 2026/27 planning floors are on the floors page</strong>
          </span>
        </p>
      </div>
    </section>
  );
}

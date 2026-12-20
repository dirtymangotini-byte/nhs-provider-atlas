import { useQuery } from '@tanstack/react-query';
import { fetchNoFPublishedIndex, fetchSiteIndex } from '../api/client';
import { formatPublishedDate } from '../lib/nofPublished';
import { periodLabel } from '../lib/trusts';
import { APP_BUILD_DATE, buildDateLabel } from '../lib/version';

/** Compact summary of the latest period in each main source and the site build date. */
export function LatestDataStrip() {
  const { data: index } = useQuery({
    queryKey: ['site-index'],
    queryFn: fetchSiteIndex,
    staleTime: Infinity,
  });
  const { data: nof } = useQuery({
    queryKey: ['nofp-index'],
    queryFn: fetchNoFPublishedIndex,
    staleTime: Infinity,
    retry: false,
  });
  const current = nof ? nof.quarters[nof.quarters.length - 1] : undefined;

  const rows = [
    {
      key: 'monthly',
      label: 'Monthly trust figures',
      period: index ? periodLabel(index.last_period) : 'Not in this build',
      source: 'NHS England monthly statistics',
    },
    {
      key: 'nof',
      label: 'NHS Oversight Framework',
      period: current
        ? `${current.label} · published ${formatPublishedDate(current.published)}`
        : 'Not in this build',
      source: 'NHS England published quarterly CSV extract',
    },
    {
      key: 'index',
      label: 'Atlas index',
      period: index ? `Generated ${formatPublishedDate(index.generated)}` : 'Not in this build',
      source: 'Provider Atlas index.json',
    },
    {
      key: 'build',
      label: 'Site build',
      period: buildDateLabel(APP_BUILD_DATE),
      source: 'This website',
    },
  ];

  return (
    <section className="entry-latest" aria-labelledby="entry-latest-title">
      <div className="entry-latest-head">
        <h2 id="entry-latest-title">Latest data</h2>
        <p>Each source has its own latest period. The build date is when this website was made.</p>
      </div>
      <dl className="entry-latest-grid">
        {rows.map((row) => (
          <div className="entry-latest-item" key={row.key}>
            <dt>{row.label}</dt>
            <dd>{row.period}</dd>
            <dd className="entry-latest-source">{row.source}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

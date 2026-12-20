import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { fetchSiteIndex } from '../api/client';
import { buildClusterModel } from '../lib/insightsDoor';

const TOOLS = [
  {
    kicker: '01 · Time series',
    title: 'Time series & SPC',
    href: '/insights/time-series',
    body: 'Pick a trust and a measure with a real series. See the run of values, the average, control limits and special-cause signals.',
    link: 'Open time series & SPC',
  },
  {
    kicker: '02 · Comparators',
    title: 'Comparisons',
    href: '/insights/comparisons',
    body: 'Compare a trust with its peer group, its ICB, its region and England. See the gap, the rank, the period and how the peer group is defined.',
    link: 'Open comparisons',
  },
  {
    kicker: '03 · Grouping',
    title: 'Similar trusts',
    href: '/insights/similar',
    body: 'Group acute trusts with similar profiles across measures that have enough coverage today. Find trusts like one you choose.',
    link: 'Open similar trusts',
  },
  {
    kicker: '04 · Flow',
    title: 'System flow',
    href: '/insights/flow',
    body: 'Follow the published stages from arrival to discharge, and the wider system measures the atlas holds. Known gaps are named on the page.',
    link: 'Open system flow',
  },
  {
    kicker: '05 · Bulk data',
    title: 'New bulk data',
    href: '/insights/bulk',
    body: 'Time series, comparisons and published stage views for the newer nhs-public-data provider series, with the extract type, source and date on each figure.',
    link: 'Open new bulk data',
  },
];

export function InsightsHomePage() {
  const { data: index, isPending, isError } = useQuery({
    queryKey: ['site-index'],
    queryFn: fetchSiteIndex,
    staleTime: Infinity,
  });
  const model = useMemo(() => (index ? buildClusterModel(index) : null), [index]);

  return (
    <div className="insights-page">
      <header className="insights-hero">
        <p className="insights-eyebrow">Insights door</p>
        <h1>Read the same data from new angles.</h1>
        <p className="insights-lede">
          This door uses the same published figures as the Data door, but asks a different
          question: is a change real, how does one trust compare, which trusts look alike, and where
          does the hospital path stop? Every figure keeps its source, period and method.
        </p>
      </header>

      <section className="insights-grid" aria-label="Insights tools">
        {TOOLS.map((tool) => (
          <article className="insights-tile" key={tool.href}>
            <p className="insights-kicker">{tool.kicker}</p>
            <h2>{tool.title}</h2>
            <p>{tool.body}</p>
            <Link to={tool.href} className="insights-link">
              {tool.link} <span aria-hidden="true">→</span>
            </Link>
          </article>
        ))}
      </section>

      <section className="insights-panel" aria-labelledby="insights-held">
        <h2 id="insights-held">What is held today</h2>
        {isPending && <p className="insights-small">Loading the index counts…</p>}
        {isError && (
          <p className="insights-small">
            The index file is not available in this build. The tools below still open, but they
            cannot load figures until the index is present.
          </p>
        )}
        {index && (
          <>
            <p>
              <strong>{index.trust_count.toLocaleString('en-GB')} trusts</strong> and{' '}
              <strong>{index.measures.length} measures</strong> are in the atlas index. The index
              was generated on {index.generated}. Periods run from {index.first_period} to{' '}
              {index.last_period}.
            </p>
            {model && (
              <p>
                The grouping page covers <strong>{model.acuteTotal} acute trusts</strong>. It uses{' '}
                <strong>{model.usedMeasures.length} measures</strong> with a value for at least{' '}
                {Math.round(model.minCoverage * 100)}% of acute trusts.{' '}
                <strong>{model.included.length} acute trusts</strong> have all of those values and
                are included. The others are named on that page, with the reason.
              </p>
            )}
            <p className="insights-small">
              No finding is stated here unless the held data supports it. A signal, a gap or a group
              is a question to check, not proof of cause.
            </p>
          </>
        )}
      </section>

      <section className="insights-panel" aria-labelledby="insights-method">
        <h2 id="insights-method">How to read this door</h2>
        <ul className="insights-list">
          <li>Each page names the source, the period and the rule behind each figure.</li>
          <li>No missing value is filled with a guess. A blank stays blank and the page says why.</li>
          <li>A special-cause signal shows a change, not its cause. A group shows a similar pattern, not a quality rating.</li>
          <li>Where a flow measure is not held, the flow page says so and does not draw a number.</li>
        </ul>
      </section>

      <p className="insights-actions">
        <Link to="/data" className="insights-link insights-link--quiet">
          Open the Data door
        </Link>
        <Link to="/" className="insights-link insights-link--quiet">
          Back to all doors
        </Link>
      </p>
    </div>
  );
}

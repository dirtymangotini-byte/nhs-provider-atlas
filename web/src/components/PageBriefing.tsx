import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { fetchBriefings } from '../api/client';
import { readScope } from '../lib/scope';
import './PageBriefing.css';

export function PageBriefing({ page }: { page: string }) {
  const [params] = useSearchParams();
  const scope = readScope(params);
  const key =
    scope.kind === 'region' && scope.code
      ? `region:${scope.code}`
      : scope.kind === 'icb' && scope.code
        ? `icb:${scope.code}`
        : 'national';
  const { data } = useQuery({
    queryKey: ['briefings'],
    queryFn: fetchBriefings,
    staleTime: Infinity,
    retry: false,
  });
  const briefing = data?.pages?.[page]?.scopes?.[key];
  if (!briefing) return null;

  return (
    <section className="page-briefing" aria-label={`Briefing for ${briefing.scope}`}>
      <div className="page-briefing-head">
        <span className="label">Briefing · {briefing.scope}</span>
        <span className="fine">Each line names its period</span>
      </div>
      <ol>
        {briefing.bullets.map((bullet) => (
          <li key={bullet.text}>
            <span className="page-briefing-text">
              {bullet.text}{' '}
              <Link to={bullet.link}>{bullet.action} →</Link>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

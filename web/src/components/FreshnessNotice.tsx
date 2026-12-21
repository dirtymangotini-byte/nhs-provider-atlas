import { useQuery } from '@tanstack/react-query';
import { Link, useLocation } from 'react-router-dom';
import { fetchSiteIndex } from '../api/client';
import { overdueSummary } from '../lib/freshness';
import './FreshnessNotice.css';

/** A slim site-wide notice when any dataset has passed its expected next date. */
export function FreshnessNotice() {
  const { pathname } = useLocation();
  const { data: index } = useQuery({
    queryKey: ['site-index'],
    queryFn: fetchSiteIndex,
    staleTime: Infinity,
  });
  const overdue = overdueSummary(index?.freshness);
  if (!overdue || pathname === '/freshness') return null;
  return (
    <div className="scope-alert" role="status">
      <span>
        <strong>Data refresh notice:</strong> {overdue.text}{' '}
        <Link to="/freshness">See freshness</Link>
      </span>
    </div>
  );
}

import type { NoFDomainDefinition, NoFMetric, NoFScoreRow } from '../api/types';

export type DomainGroup = NoFDomainDefinition & {
  metrics: NoFMetric[];
  scoring: number;
  contextual: number;
  held: number;
};

/** Group the registry by NOF domain, in the order the domains are declared. */
export function groupByDomain(
  domains: NoFDomainDefinition[],
  metrics: NoFMetric[],
): DomainGroup[] {
  return domains.map((domain) => {
    const rows = metrics.filter((metric) => metric.domain === domain.key);
    return {
      ...domain,
      metrics: rows,
      scoring: rows.filter((metric) => metric.axis === 'scoring').length,
      contextual: rows.filter((metric) => metric.axis === 'contextual').length,
      held: rows.filter((metric) => metric.held).length,
    };
  });
}

/** Only domains with a score, so an empty domain is not shown as zero. */
export function scoredDomains<T extends { score: number | null; metrics: NoFScoreRow[] }>(
  domains: T[],
): T[] {
  return domains.filter((domain) => domain.metrics.length > 0);
}

export function scoreLabel(score: number | null): string {
  return score === null ? 'Not scored' : score.toFixed(2);
}

export function metricValue(value: number, unit: string): string {
  const text = unit === '%' ? value.toFixed(1) : value.toLocaleString('en-GB');
  return unit === '%' ? `${text}%` : text;
}

export function axisLabel(axis: NoFMetric['axis']): string {
  return axis === 'scoring' ? 'Scoring' : 'Contextual';
}

import type {
  NoFPublishedDomainRow,
  NoFPublishedIndex,
  NoFPublishedMetricRankRow,
  NoFPublishedMetricRanking,
  NoFPublishedOverallRow,
  NoFPublishedProviderMeta,
} from '../api/types';

export const SEGMENT_COLORS: Record<number, string> = {
  1: '#14503c',
  2: '#5c8a75',
  3: '#b7772a',
  4: '#9c3512',
};

export const SEGMENT_TEXT: Record<number, string> = {
  1: 'Segment 1',
  2: 'Segment 2',
  3: 'Segment 3',
  4: 'Segment 4',
};

export const TYPE_ORDER = ['acute', 'mental_health_community', 'ambulance'];

export const NO_SPEC_2026_27_LINE = 'No 2026/27 technical metric specification was found as of 20 December 2026.';

export function segmentColor(segment: number | null | undefined): string {
  return segment && SEGMENT_COLORS[segment] ? SEGMENT_COLORS[segment] : '#8a857a';
}

export function segmentTone(segment: number | null | undefined): string {
  return segment && segment >= 1 && segment <= 4 ? `nofp-seg-${segment}` : 'nofp-seg-none';
}

export function formatScore(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return value.toFixed(2);
}

export function formatSigned(value: number | null | undefined, digits = 2): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  const fixed = value.toFixed(digits);
  return value > 0 ? `+${fixed}` : fixed;
}

export function formatMetricValue(value: number | null | undefined, units?: string | null): string {
  if (value === null || value === undefined || Number.isNaN(value)) return 'Not published';
  const unit = (units ?? '').trim();
  const number = new Intl.NumberFormat('en-GB', {
    minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(value);
  if (unit === '%') return `${number}%`;
  if (!unit || unit.toLowerCase() === 'count' || unit.toLowerCase() === 'score') return number;
  if (unit.toLowerCase() === 'out of 10') return `${number} / 10`;
  return `${number} ${unit}`;
}

export function formatCompactValue(value: number | null | undefined, units?: string | null): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  const unit = (units ?? '').trim();
  const number = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 2 }).format(value);
  if (unit === '%') return `${number}%`;
  return number;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatPublishedDate(iso: string | null | undefined): string {
  if (!iso) return 'Date not published';
  const [year, month, day] = iso.split('-').map(Number);
  if (!year || !month || !day || !MONTHS[month - 1]) return iso;
  return `${day} ${MONTHS[month - 1]} ${year}`;
}

export function shortQuarter(label: string): string {
  // "Q1 2025/26" -> "Q1 25/26"
  return label.replace(/\b20(\d{2})\//, '$1/');
}

export function providerMap(index: NoFPublishedIndex): Map<string, NoFPublishedProviderMeta> {
  return new Map(index.providers.map((provider) => [provider.code, provider]));
}

export function providerLine(meta: NoFPublishedProviderMeta | undefined): string {
  if (!meta) return '';
  return [meta.type_label, meta.region ?? 'Region not held', meta.icb_name ?? 'ICB not held in any source']
    .filter(Boolean)
    .join(' · ');
}

export function icbSourceSummary(index: NoFPublishedIndex): string {
  const fallback = index.data_quality.icb_fallback_codes ?? [];
  const atlasCount = index.data_quality.icb_source_counts?.atlas_directory;
  const atlasText =
    typeof atlasCount === 'number'
      ? `the atlas directory (NHS England ODS trust reference report etr) for ${atlasCount} trusts`
      : 'the atlas directory (NHS England ODS trust reference report etr)';
  if (fallback.length === 0) return `ICB comes from ${atlasText}.`;
  return `ICB comes from ${atlasText} and from the NHS England ODS care trusts report (ect) for ${fallback.join(', ')}.`;
}

export function metricRowKey(metric: Pick<NoFPublishedMetricRanking, 'key'>): string {
  return metric.key;
}

export function scoreOnlyMetric(metric: NoFPublishedMetricRanking): boolean {
  return metric.has_value === false;
}

/* ---------------- filters ---------------- */

export type FilterField = 'region' | 'icb' | 'type' | 'overall_segment' | 'domain_segment';

export type ActiveFilter = { field: FilterField; value: string };

export function filterFieldLabel(field: FilterField): string {
  switch (field) {
    case 'region':
      return 'Region';
    case 'icb':
      return 'ICB';
    case 'type':
      return 'Provider type';
    case 'overall_segment':
      return 'Overall segment';
    case 'domain_segment':
      return 'Domain segment';
  }
}

export function filterValueLabel(
  field: FilterField,
  value: string,
  providers: Map<string, NoFPublishedProviderMeta>,
): string {
  if (field === 'icb') {
    if (value === '__none__') return 'ICB not held in any source';
    const match = [...providers.values()].find((provider) => provider.icb === value);
    return match?.icb_name ?? value;
  }
  if (field === 'type') {
    const match = [...providers.values()].find((provider) => provider.type === value);
    return match?.type_label ?? value;
  }
  if (field === 'region') return value === '__none__' ? 'Region not held' : value;
  if (field === 'overall_segment' || field === 'domain_segment') return `Segment ${value}`;
  return value;
}

export function applyFilters(
  codes: string[],
  providers: Map<string, NoFPublishedProviderMeta>,
  filters: ActiveFilter[],
  overallByCode?: Map<string, NoFPublishedOverallRow>,
  domainByCode?: Map<string, NoFPublishedDomainRow>,
): string[] {
  if (filters.length === 0) return codes;
  return codes.filter((code) => {
    const meta = providers.get(code);
    for (const filter of filters) {
      if (filter.field === 'region') {
        const region = meta?.region ?? '__none__';
        if (region !== filter.value) return false;
      } else if (filter.field === 'icb') {
        const icb = meta?.icb ?? '__none__';
        if (icb !== filter.value) return false;
      } else if (filter.field === 'type') {
        if ((meta?.type ?? '') !== filter.value) return false;
      } else if (filter.field === 'overall_segment') {
        if (String(meta?.segment ?? '') !== filter.value) return false;
      } else if (filter.field === 'domain_segment') {
        if (String(domainByCode?.get(code)?.segment ?? '') !== filter.value) return false;
      }
      void overallByCode;
    }
    return true;
  });
}

export function filterOptions(
  field: FilterField,
  index: NoFPublishedIndex,
): { value: string; label: string }[] {
  if (field === 'region') {
    const regions = [...new Set(index.providers.map((provider) => provider.region).filter((v): v is string => Boolean(v)))].sort(
      (a, b) => a.localeCompare(b, 'en-GB'),
    );
    return regions.map((region) => ({ value: region, label: region }));
  }
  if (field === 'icb') {
    const seen = new Map<string, string>();
    for (const provider of index.providers) {
      if (provider.icb && provider.icb_name && !seen.has(provider.icb)) seen.set(provider.icb, provider.icb_name);
    }
    const options = [...seen.entries()]
      .map(([value, label]) => ({ value, label }))
      .sort((a, b) => a.label.localeCompare(b.label, 'en-GB'));
    if (index.providers.some((provider) => !provider.icb)) {
      options.push({ value: '__none__', label: 'ICB not held in any source' });
    }
    return options;
  }
  if (field === 'type') {
    const seen = new Map<string, string>();
    for (const provider of index.providers) seen.set(provider.type, provider.type_label);
    return TYPE_ORDER.filter((type) => seen.has(type)).map((type) => ({ value: type, label: seen.get(type) ?? type }));
  }
  return [1, 2, 3, 4].map((segment) => ({ value: String(segment), label: `Segment ${segment}` }));
}

/* ---------------- breakdowns ---------------- */

export type BreakdownRow = {
  key: string;
  label: string;
  sublabel?: string;
  count: number;
  withValue: number;
  segments: Record<number, number>;
  mean: number | null;
  min: number | null;
  max: number | null;
};

export function buildBreakdown(
  codes: string[],
  providers: Map<string, NoFPublishedProviderMeta>,
  mode: 'region' | 'icb',
  valueFor: (code: string) => number | null,
  segmentFor?: (code: string) => number | null,
): BreakdownRow[] {
  const groups = new Map<string, { label: string; sublabel?: string; codes: string[] }>();
  for (const code of codes) {
    const meta = providers.get(code);
    let key: string;
    let label: string;
    let sublabel: string | undefined;
    if (mode === 'region') {
      key = meta?.region ?? '__none__';
      label = meta?.region ?? 'Region not held';
    } else {
      key = meta?.icb ?? '__none__';
      label = meta?.icb_name ?? 'ICB not held in any source';
      sublabel = meta?.region ?? undefined;
    }
    let group = groups.get(key);
    if (!group) {
      group = { label, sublabel, codes: [] };
      groups.set(key, group);
    }
    group.codes.push(code);
  }
  const rows: BreakdownRow[] = [...groups.entries()].map(([key, group]) => {
    const values = group.codes.map(valueFor).filter((value): value is number => value !== null && !Number.isNaN(value));
    const segments: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0 };
    if (segmentFor) {
      for (const code of group.codes) {
        const segment = segmentFor(code);
        if (segment && segment >= 1 && segment <= 4) segments[segment] += 1;
      }
    }
    return {
      key,
      label: group.label,
      sublabel: group.sublabel,
      count: group.codes.length,
      withValue: values.length,
      segments,
      mean: values.length ? values.reduce((total, value) => total + value, 0) / values.length : null,
      min: values.length ? Math.min(...values) : null,
      max: values.length ? Math.max(...values) : null,
    };
  });
  rows.sort((left, right) => {
    if (left.mean === null && right.mean === null) return left.label.localeCompare(right.label, 'en-GB');
    if (left.mean === null) return 1;
    if (right.mean === null) return -1;
    if (left.mean !== right.mean) return left.mean - right.mean;
    return left.label.localeCompare(right.label, 'en-GB');
  });
  return rows;
}

/* ---------------- published vs atlas derived ---------------- */

export type ComparisonCheck = {
  label: string;
  published: string;
  derived: string;
  verdict: 'Match' | 'Mismatch' | 'Not like-for-like' | 'Not available';
  note: string;
};

export function compareAverageToAtlas(
  published: number | null,
  atlas: number | null,
  atlasScored: number | null,
  publishedScores: number,
): ComparisonCheck {
  if (published === null || atlas === null) {
    return {
      label: 'Average metric score',
      published: formatScore(published),
      derived: formatScore(atlas),
      verdict: 'Not available',
      note: 'One side has no average in this build.',
    };
  }
  const same = published.toFixed(2) === atlas.toFixed(2);
  const comparable = atlasScored !== null && atlasScored === publishedScores;
  return {
    label: 'Average metric score',
    published: formatScore(published),
    derived: formatScore(atlas),
    verdict: same && comparable ? 'Match' : 'Not like-for-like',
    note: comparable
      ? same
        ? 'Rounded to two decimals both sides agree on the same metric set.'
        : 'Both sides cover the same number of score codes, so this is a like-for-like difference.'
      : `Not like-for-like: the published average covers ${publishedScores} published score codes; the atlas layer scores ${atlasScored ?? 'a different number of'} metrics. A difference is not an error in either source.`,
  };
}

export function compareSegmentToAtlas(
  label: string,
  publishedSegment: number | null,
  atlasSegment: number | null,
  note: string,
): ComparisonCheck {
  if (publishedSegment === null || atlasSegment === null) {
    return {
      label,
      published: publishedSegment === null ? '—' : `Segment ${publishedSegment}`,
      derived: atlasSegment === null ? '—' : `Segment ${atlasSegment}`,
      verdict: 'Not available',
      note: 'No segment is held on one side for this comparison.',
    };
  }
  return {
    label,
    published: `Segment ${publishedSegment}`,
    derived: `Segment ${atlasSegment}`,
    verdict: publishedSegment === atlasSegment ? 'Match' : 'Mismatch',
    note,
  };
}

/* ---------------- helpers for metric rankings ---------------- */

export function metricValueForMeasure(
  metric: NoFPublishedMetricRanking,
  row: NoFPublishedMetricRankRow,
  measure: 'value' | 'score',
): number | null {
  if (measure === 'score' || !metric.has_value) return row.score;
  return row.value;
}

export function metricUnitLabel(metric: NoFPublishedMetricRanking, measure: 'value' | 'score'): string {
  if (measure === 'score' || !metric.has_value) return 'Score (1 to 4)';
  return metric.units ?? '';
}

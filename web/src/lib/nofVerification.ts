import type { NoFPublishedVerificationMetric } from '../api/types';

export type UnlockLink = { to: string; label: string };

export type UnlockGuidance = {
  text: string;
  links: UnlockLink[];
};

export type DerivationGapRow = {
  metricId: string;
  quarter: string;
  reportingDate: string;
  gap: string;
};

export type DerivationGapGroup = {
  key: string;
  metricId: string;
  label: string;
  count: number;
  quarters: string[];
  rows: DerivationGapRow[];
  links: UnlockLink[];
};

const REFERENCE_LINK: UnlockLink = { to: '/nof/reference', label: 'Thresholds and 2025/26 rules' };
const GAPS_LINK: UnlockLink = { to: '/gaps', label: 'Data gap register' };
const FRESHNESS_LINK: UnlockLink = { to: '/freshness', label: 'Dataset freshness' };
const PUBLISHED_LINK: UnlockLink = { to: '/published', label: 'Published data catalogue' };

function text(value: unknown): string {
  return typeof value === 'string' ? value : value == null ? '' : String(value);
}

/**
 * Plain next step for a published NOF code. The categories mirror the
 * verification record; no code is promoted to verified here.
 */
export function unlockGuidance(
  metric: Pick<NoFPublishedVerificationMetric, 'category' | 'base_code' | 'reason' | 'kind'>,
): UnlockGuidance {
  switch (metric.category) {
    case 'derived_matched':
      return {
        text: 'No action: the pipeline derived this value from its source data and matched it to the published value for the same trust and period.',
        links: [],
      };
    case 'score_rule_unverified': {
      const base = metric.base_code ? ` from base code ${metric.base_code}` : ' from its base measure';
      return {
        text: `Publish or locate the 2026/27 technical metric specification, then rebuild this score${base}. Any 2025/26 scoring rule is not a substitute for the 2026/27 rule.`,
        links: [REFERENCE_LINK],
      };
    }
    case 'summary_transform':
      return {
        text: 'Rebuild this methodology output from verified base measures and scores once their inputs are verified. No new source input is needed for this output itself.',
        links: [REFERENCE_LINK],
      };
    case 'unbuilt_missing_input':
      return {
        text: 'Load the input named in the reason, then derive the value and compare it with the published value.',
        links: [GAPS_LINK],
      };
    case 'unverified_input_or_period':
      return {
        text: 'Load the matching reporting period and definition, then run the same-trust comparison again.',
        links: [FRESHNESS_LINK, PUBLISHED_LINK],
      };
    default:
      return {
        text: 'Check the reason, then load or align the input and compare it with the published value.',
        links: [GAPS_LINK],
      };
  }
}

function normaliseGapLabel(gap: string): { family: string; label: string } {
  const lowered = gap.toLowerCase();
  if (lowered.includes('no community waiting-list workbook')) {
    return {
      family: 'community-workbook',
      label: 'No community waiting-list workbook for the reporting month',
    };
  }
  if (lowered.includes('no rtt full csv rows')) {
    return {
      family: 'rtt-rows',
      label: 'No RTT full CSV rows for the reporting month',
    };
  }
  if (lowered.includes('ukhsa monthly ods covers')) {
    return {
      family: 'ukhsa-window',
      label: 'UKHSA monthly ODS does not cover the NOF 12-month reporting window',
    };
  }
  return { family: lowered.slice(0, 100), label: gap };
}

function gapLinks(metricId: string, label: string): UnlockLink[] {
  const lowered = label.toLowerCase();
  if (lowered.includes('ukhsa') || lowered.includes('window')) {
    return [FRESHNESS_LINK, PUBLISHED_LINK];
  }
  if (lowered.includes('workbook') || lowered.includes('csv rows') || lowered.includes('snapshot')) {
    return [PUBLISHED_LINK, FRESHNESS_LINK];
  }
  if (/^OF0/.test(metricId)) return [GAPS_LINK, PUBLISHED_LINK];
  return [PUBLISHED_LINK];
}

/**
 * Group derivation gap rows by code and missing input, while keeping every
 * original row available for display.
 */
export function groupDerivationGaps(gaps: Record<string, unknown>[]): DerivationGapGroup[] {
  const groups = new Map<string, DerivationGapGroup>();
  for (const raw of gaps) {
    const metricId = text(raw.metric_id) || 'Unrecorded code';
    const gap = text(raw.gap) || 'Reason not recorded';
    const { family, label } = normaliseGapLabel(gap);
    const key = `${metricId}:${family}`;
    const row: DerivationGapRow = {
      metricId,
      quarter: text(raw.quarter),
      reportingDate: text(raw.reporting_date),
      gap,
    };
    let group = groups.get(key);
    if (!group) {
      group = {
        key,
        metricId,
        label,
        count: 0,
        quarters: [],
        rows: [],
        links: gapLinks(metricId, label),
      };
      groups.set(key, group);
    }
    group.count += 1;
    if (row.quarter && !group.quarters.includes(row.quarter)) group.quarters.push(row.quarter);
    group.rows.push(row);
  }
  return [...groups.values()];
}

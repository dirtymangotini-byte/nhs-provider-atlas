import { describe, expect, it } from 'vitest';
import { groupDerivationGaps, unlockGuidance } from './nofVerification';

describe('nofVerification unlock guidance', () => {
  it('gives a plain next step and safe links for each category', () => {
    expect(
      unlockGuidance({ category: 'score_rule_unverified', base_code: 'OF0001', reason: '', kind: 'score' }),
    ).toMatchObject({
      text: expect.stringContaining('2026/27 technical metric specification'),
      links: [{ to: '/nof/reference', label: 'Thresholds and 2025/26 rules' }],
    });
    expect(
      unlockGuidance({ category: 'score_rule_unverified', base_code: 'OF0001', reason: '', kind: 'score' })
        .text,
    ).toContain('OF0001');
    expect(
      unlockGuidance({ category: 'unbuilt_missing_input', base_code: null, reason: 'missing input', kind: 'base' })
        .links,
    ).toEqual([{ to: '/gaps', label: 'Data gap register' }]);
    const period = unlockGuidance({
      category: 'unverified_input_or_period',
      base_code: null,
      reason: 'period differs',
      kind: 'base',
    });
    expect(period.text).toContain('matching reporting period and definition');
    expect(period.links.map((link) => link.to)).toEqual(['/freshness', '/published']);
    expect(
      unlockGuidance({ category: 'summary_transform', base_code: null, reason: '', kind: 'domain' }).text,
    ).toContain('No new source input');
    expect(
      unlockGuidance({ category: 'derived_matched', base_code: null, reason: '', kind: 'base' }),
    ).toEqual({
      text: expect.stringContaining('No action'),
      links: [],
    });
  });

  it('groups derivation gaps by code and missing input without dropping rows', () => {
    const gaps = [
      {
        metric_id: 'OF0005',
        quarter: '2025-26 Q1',
        reporting_date: 'Jun-25',
        gap: 'no community waiting-list workbook for reporting month Jun-25 in the snapshot',
      },
      {
        metric_id: 'OF0005',
        quarter: '2025-26 Q2',
        reporting_date: 'Sep-25',
        gap: 'no community waiting-list workbook for reporting month Sep-25 in the snapshot',
      },
      {
        metric_id: 'OF0023',
        quarter: '2025-26 Q1',
        reporting_date: 'Jun-25',
        gap: 'no RTT full CSV rows for reporting month Jun-25 in the snapshot',
      },
      {
        metric_id: 'OF0020',
        quarter: '2025-26 Q1',
        reporting_date: 'Jul 24 - Jun 25',
        gap: 'UKHSA monthly ODS covers 2025-10 to 2026-10; could not map the reporting date to a 12-month window',
      },
      {
        metric_id: 'OF0020',
        quarter: '2026-27 Q1',
        reporting_date: '12 months to June 2026',
        gap: 'UKHSA monthly ODS covers 2025-10 to 2026-10; missing 2025-07, 2025-08, 2025-09 for the NOF 12-month window',
      },
    ];
    const groups = groupDerivationGaps(gaps);
    expect(groups).toHaveLength(3);
    expect(groups.map((group) => [group.metricId, group.count, group.quarters.length])).toEqual([
      ['OF0005', 2, 2],
      ['OF0023', 1, 1],
      ['OF0020', 2, 2],
    ]);
    expect(groups.find((group) => group.metricId === 'OF0005')?.label).toContain(
      'No community waiting-list workbook',
    );
    expect(groups.find((group) => group.metricId === 'OF0020')?.links.map((link) => link.to)).toEqual([
      '/freshness',
      '/published',
    ]);
    expect(groups.reduce((total, group) => total + group.rows.length, 0)).toBe(gaps.length);
    expect(groups[0].rows[1].reportingDate).toBe('Sep-25');
  });
});

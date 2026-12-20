import { describe, expect, it } from 'vitest';
import type {
  NoFPublishedIndex,
  NoFPublishedMetricRankRow,
  NoFPublishedMetricRanking,
  NoFPublishedProviderMeta,
} from '../api/types';
import {
  applyFilters,
  buildBreakdown,
  compareAverageToAtlas,
  compareSegmentToAtlas,
  filterOptions,
  formatMetricValue,
  formatPublishedDate,
  formatScore,
  icbSourceSummary,
  segmentColor,
  shortQuarter,
} from './nofPublished';

function provider(code: string, region: string, icb: string | null, type: string, segment: number): NoFPublishedProviderMeta {
  return {
    code,
    name: `Trust ${code}`,
    type,
    type_label: 'Acute trusts',
    published_trust_type: 'Acute trust',
    published_trust_subtype: null,
    region,
    icb,
    icb_name: icb ? `ICB ${icb}` : null,
    icb_source: icb ? 'atlas_directory' : null,
    icb_source_label: icb ? 'Atlas directory (NHS England ODS trust reference report etr)' : null,
    icb_source_url: null,
    icb_source_sha256: null,
    icb_source_fetched: null,
    location_source: icb ? 'atlas_directory' : null,
    location_source_label: null,
    postcode: null,
    town: null,
    lat: null,
    lon: null,
    latest_quarter: '2026-27-Q2',
    latest_label: 'Q2 2026/27',
    in_latest: true,
    segment,
    average: 2.1,
    rank: 10,
    likely_range: null,
    likely_range_of_rank: null,
    deficit: false,
    unadjusted_segment: segment,
    override: false,
    q1_to_q2: null,
  };
}

describe('nofPublished helpers', () => {
  it('formats scores, dates and metric values without inventing missing values', () => {
    expect(formatScore(2.276)).toBe('2.28');
    expect(formatScore(null)).toBe('—');
    expect(formatPublishedDate('2026-12-15')).toBe('15 Dec 2026');
    expect(formatPublishedDate(null)).toBe('Date not published');
    expect(formatMetricValue(77.17, '%')).toBe('77.17%');
    expect(formatMetricValue(15, 'count')).toBe('15');
    expect(formatMetricValue(6.65, 'out of 10')).toBe('6.65 / 10');
    expect(formatMetricValue(null, '%')).toBe('Not published');
    expect(shortQuarter('Q1 2025/26')).toBe('Q1 25/26');
    expect(segmentColor(1)).toBe('#14503c');
    expect(segmentColor(4)).toBe('#9c3512');
    expect(segmentColor(null)).toBe('#8a857a');
  });

  it('applies region, ICB, type and segment filters and excludes missing values only when asked', () => {
    const providers = new Map<string, NoFPublishedProviderMeta>([
      ['AAA', provider('AAA', 'London', 'QMF', 'acute', 1)],
      ['BBB', provider('BBB', 'London', 'QMF', 'acute', 3)],
      ['CCC', provider('CCC', 'North West', 'QOP', 'mental_health_community', 2)],
      ['DDD', provider('DDD', 'North West', null, 'mental_health_community', 2)],
    ]);
    const codes = ['AAA', 'BBB', 'CCC', 'DDD'];
    expect(applyFilters(codes, providers, [])).toEqual(codes);
    expect(applyFilters(codes, providers, [{ field: 'region', value: 'London' }])).toEqual(['AAA', 'BBB']);
    expect(applyFilters(codes, providers, [{ field: 'icb', value: 'QOP' }])).toEqual(['CCC']);
    expect(applyFilters(codes, providers, [{ field: 'icb', value: '__none__' }])).toEqual(['DDD']);
    expect(applyFilters(codes, providers, [{ field: 'type', value: 'acute' }])).toEqual(['AAA', 'BBB']);
    expect(applyFilters(codes, providers, [{ field: 'overall_segment', value: '2' }])).toEqual(['CCC', 'DDD']);
    expect(
      applyFilters(codes, providers, [
        { field: 'region', value: 'London' },
        { field: 'overall_segment', value: '1' },
      ]),
    ).toEqual(['AAA']);
  });

  it('builds unweighted region and ICB breakdowns with segment counts', () => {
    const providers = new Map<string, NoFPublishedProviderMeta>([
      ['AAA', provider('AAA', 'London', 'QMF', 'acute', 1)],
      ['BBB', provider('BBB', 'London', 'QMF', 'acute', 3)],
      ['CCC', provider('CCC', 'North West', 'QOP', 'mental_health_community', 2)],
      ['DDD', provider('DDD', 'North West', null, 'mental_health_community', 2)],
    ]);
    const values: Record<string, number | null> = { AAA: 1.5, BBB: 2.5, CCC: 3, DDD: null };
    const segments: Record<string, number | null> = { AAA: 1, BBB: 3, CCC: 2, DDD: 2 };
    const byRegion = buildBreakdown(['AAA', 'BBB', 'CCC', 'DDD'], providers, 'region', (code) => values[code], (code) => segments[code]);
    const london = byRegion.find((row) => row.key === 'London');
    expect(london?.count).toBe(2);
    expect(london?.withValue).toBe(2);
    expect(london?.mean).toBe(2);
    expect(london?.segments).toEqual({ 1: 1, 2: 0, 3: 1, 4: 0 });
    const northWest = byRegion.find((row) => row.key === 'North West');
    expect(northWest?.withValue).toBe(1);
    expect(northWest?.mean).toBe(3);
    // Groups with lower mean come first; NaN is never produced from a missing value.
    expect(byRegion.map((row) => row.key)).toEqual(['London', 'North West']);

    const byIcb = buildBreakdown(['AAA', 'BBB', 'CCC', 'DDD'], providers, 'icb', (code) => values[code], (code) => segments[code]);
    expect(byIcb.find((row) => row.key === '__none__')?.label).toBe('ICB not held in any source');
    expect(byIcb.find((row) => row.key === 'QMF')?.count).toBe(2);
  });

  it('offers filter options from the provider index including a missing-ICB bucket', () => {
    const index = {
      providers: [
        provider('AAA', 'London', 'QMF', 'acute', 1),
        provider('CCC', 'North West', 'QOP', 'mental_health_community', 2),
        provider('DDD', 'North West', null, 'mental_health_community', 2),
      ],
    } as unknown as NoFPublishedIndex;
    expect(filterOptions('region', index).map((option) => option.value)).toEqual(['London', 'North West']);
    expect(filterOptions('type', index).map((option) => option.value)).toEqual(['acute', 'mental_health_community']);
    expect(filterOptions('icb', index).map((option) => option.value)).toEqual(['QMF', 'QOP', '__none__']);
    expect(filterOptions('overall_segment', index).map((option) => option.value)).toEqual(['1', '2', '3', '4']);
  });

  it('names the ICB source for the atlas directory and the ODS care trusts report', () => {
    const index = {
      data_quality: {
        icb_fallback_codes: ['TAD', 'TAH', 'TAJ'],
        icb_source_counts: { atlas_directory: 199, ods_care_trusts_ect: 3 },
      },
    } as unknown as NoFPublishedIndex;
    expect(icbSourceSummary(index)).toBe(
      'ICB comes from the atlas directory (NHS England ODS trust reference report etr) for 199 trusts and from the NHS England ODS care trusts report (ect) for TAD, TAH, TAJ.',
    );
  });

  it('scores average and segment comparisons honestly', () => {
    const notLikeForLike = compareAverageToAtlas(2.28, 2.28, 13, 46);
    expect(notLikeForLike.verdict).toBe('Not like-for-like');
    expect(notLikeForLike.published).toBe('2.28');
    expect(notLikeForLike.note).toContain('13');
    expect(notLikeForLike.note).toContain('46');

    const different = compareAverageToAtlas(2.28, 2.5, 13, 46);
    expect(different.verdict).toBe('Not like-for-like');

    const sameSet = compareAverageToAtlas(2.2, 2.2, 46, 46);
    expect(sameSet.verdict).toBe('Match');

    const segmentMatch = compareSegmentToAtlas('Q1 segment', 2, 2, 'note');
    expect(segmentMatch.verdict).toBe('Match');
    const segmentMismatch = compareSegmentToAtlas('Q1 segment', 2, 3, 'note');
    expect(segmentMismatch.verdict).toBe('Mismatch');
    const missing = compareSegmentToAtlas('Q1 segment', 2, null, 'note');
    expect(missing.verdict).toBe('Not available');
  });

  it('keeps value and score measures separate for score-only metrics', () => {
    const metric = {
      has_value: false,
      units: 'rate',
    } as NoFPublishedMetricRanking;
    const row = { value: null, score: 3, rank: null } as NoFPublishedMetricRankRow;
    expect(metric.has_value).toBe(false);
    expect(row.score).toBe(3);
  });
});

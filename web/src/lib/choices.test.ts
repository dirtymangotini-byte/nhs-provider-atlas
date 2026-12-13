import { describe, expect, it } from 'vitest';
import type { ChoiceOption } from '../api/types';
import { rankChoices, weeksSaved } from './choices';

function option(
  code: string,
  lat: number,
  lon: number,
  rtt: number | null,
  dm01: number | null,
  sector: 'nhs' | 'independent' = 'nhs',
  median: number | null = null,
): ChoiceOption {
  return {
    id: `${sector}:${code}`,
    sector,
    provider_code: code,
    provider_name: `Provider ${code}`,
    site_name: `Site ${code}`,
    provider_type: sector === 'independent' ? 'independent' : 'acute',
    rankable: rtt !== null && dm01 !== null,
    postcode: 'SW1A 1AA',
    lat,
    lon,
    region: 'London',
    rtt_18_weeks: rtt,
    rtt_period: '2026-10',
    diagnostics_6_weeks: dm01,
    diagnostics_period: '2026-10',
    median_wait_weeks: median,
    weeks_source: null,
    measure_note: null,
    source: 'test',
  };
}

describe('rankChoices', () => {
  it('ranks by 18-week share, then DM01 breach, then distance', () => {
    const rows = [
      option('A', 51.5, -0.1, 70, 20),
      option('B', 51.51, -0.1, 80, 25),
      option('C', 51.52, -0.1, 80, 15),
    ];
    const result = rankChoices(rows, { lat: 51.5, lon: -0.1 }, 20);
    expect(result.measured.map((row) => row.provider_code)).toEqual(['C', 'B', 'A']);
  });

  it('keeps one option per trust if duplicate rows arrive', () => {
    const rows = [
      option('A', 51.5, -0.1, 70, 20),
      option('A', 51.5001, -0.1001, 70, 20),
    ];
    const result = rankChoices(rows, { lat: 51.5, lon: -0.1 }, 20);
    expect(result.measured).toHaveLength(1);
    expect(result.nearby).toBe(2);
  });

  it('never ranks a non-elective trust even when it reports both measures', () => {
    const row = option('MH', 51.5, -0.1, 99, 3);
    row.provider_type = 'mental_health_community';
    row.rankable = false;
    const result = rankChoices([row], { lat: 51.5, lon: -0.1 }, 10);
    expect(result.measured).toHaveLength(0);
    expect(result.unmeasured[0].provider_code).toBe('MH');
  });

  it('does not rank an independent provider with no full measure', () => {
    const rows = [
      option('NHS', 51.5, -0.1, 70, 20),
      option('IND', 51.501, -0.1, null, null, 'independent'),
    ];
    const result = rankChoices(rows, { lat: 51.5, lon: -0.1 }, 10);
    expect(result.measured).toHaveLength(1);
    expect(result.unmeasured).toHaveLength(1);
    expect(result.unmeasured[0].provider_code).toBe('IND');
  });
});

describe('weeksSaved', () => {
  it('returns null when either median is missing', () => {
    const independent = option('IND', 51.5, -0.1, 70, 20, 'independent', 10);
    const nearest = option('NHS', 51.5, -0.1, 70, 20, 'nhs', null);
    expect(weeksSaved(independent, { ...nearest, distance_km: 1 })).toBeNull();
  });

  it('subtracts the independent median from the nearest NHS median', () => {
    const independent = option('IND', 51.5, -0.1, 70, 20, 'independent', 10);
    const nearest = { ...option('NHS', 51.5, -0.1, 70, 20, 'nhs', 14), distance_km: 1 };
    expect(weeksSaved(independent, nearest)).toBe(4);
  });
});

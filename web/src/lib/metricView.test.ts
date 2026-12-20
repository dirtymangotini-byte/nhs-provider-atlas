import { describe, expect, it } from 'vitest';
import type { DataDoorMetric } from '../api/data-door-types';
import {
  buildBreakdown,
  buildMapColouring,
  directionNotice,
  mappedRows,
  metricDirection,
  missingFromLegacyMetric,
  notMappedRows,
  rankMetricRows,
  rowsFromLegacyMetric,
  rowsFromSparseMetric,
  trustDirectoryMap,
  type MetricValueRow,
} from './metricView';

function metric(overrides: Partial<DataDoorMetric> = {}): DataDoorMetric {
  return {
    id: 'test_metric',
    label: 'Test metric',
    theme: 'Test',
    unit: '%',
    source: 'Test source',
    source_url: 'https://example.test/source',
    fetched_at: '2026-12-18T00:00:00Z',
    higher_is_better: true,
    value_type: 'number',
    note: null,
    component: null,
    file: 'test-metric',
    provider_count: 4,
    missing_count: 0,
    applicable_types: ['acute_trust'],
    ...overrides,
  };
}

function row(overrides: Partial<MetricValueRow> & { key: string; value: number | string }): MetricValueRow {
  return {
    name: overrides.key,
    type: 'acute_trust',
    typeLabel: 'Acute trust',
    period: '2026-11',
    icbCode: 'QOP',
    icbName: 'NHS Greater Manchester Integrated Care Board',
    region: 'North West',
    postcode: 'M1 1AA',
    lat: 53.46,
    lon: -2.23,
    ...overrides,
  } as MetricValueRow;
}

describe('one metric ranking', () => {
  it('orders higher-is-better metrics best to worst and keeps ties at the same rank', () => {
    const rows = [
      row({ key: 'B', value: 70, name: 'Beta' }),
      row({ key: 'A', value: 80, name: 'Alpha' }),
      row({ key: 'C', value: 70, name: 'Gamma' }),
      row({ key: 'D', value: 90, name: 'Delta' }),
    ];
    const ranked = rankMetricRows(rows, metric({ higher_is_better: true }), 'value-desc');
    expect(ranked.map((item) => [item.name, item.rank, item.tied])).toEqual([
      ['Delta', 1, false],
      ['Alpha', 2, false],
      ['Beta', 3, true],
      ['Gamma', 3, true],
    ]);
    expect(ranked[2].rank).toBe(ranked[3].rank);
  });

  it('uses a lower value first when the source says lower is better', () => {
    const rows = [
      row({ key: 'A', value: 12, name: 'Alpha' }),
      row({ key: 'B', value: 4, name: 'Beta' }),
      row({ key: 'C', value: 9, name: 'Gamma' }),
    ];
    const direction = metricDirection(metric({ higher_is_better: false }));
    expect(direction.known).toBe(true);
    expect(direction.better).toBe('lower');
    expect(direction.defaultSort).toBe('value-asc');
    const ranked = rankMetricRows(rows, metric({ higher_is_better: false }), direction.defaultSort);
    expect(ranked.map((item) => [item.name, item.rank])).toEqual([
      ['Beta', 1],
      ['Gamma', 2],
      ['Alpha', 3],
    ]);
    expect(directionNotice(metric({ higher_is_better: false }), 'value-asc')).toContain('lower value');
  });

  it('labels a list as ordered by value only when direction is not published', () => {
    const unknown = metric({ higher_is_better: null });
    const direction = metricDirection(unknown);
    expect(direction.known).toBe(false);
    expect(direction.statement.toLowerCase()).toContain('ordered by value only');
    expect(directionNotice(unknown, 'value-desc').toLowerCase()).toContain('ordered by value only');
    expect(directionNotice(unknown, 'value-desc').toLowerCase()).not.toContain('better means');
    const ranked = rankMetricRows(
      [row({ key: 'A', value: 2 }), row({ key: 'B', value: 9 })],
      unknown,
      'value-desc',
    );
    expect(ranked[0].key).toBe('B');
    expect(ranked[0].rank).toBe(1);
  });

  it('does not invent a numeric direction for text values', () => {
    const text = metric({ value_type: 'text', higher_is_better: null, unit: '' });
    const direction = metricDirection(text);
    expect(direction.known).toBe(false);
    expect(direction.defaultSort).toBe('value-asc');
    const ranked = rankMetricRows(
      [
        row({ key: 'A', value: 'Good' }),
        row({ key: 'B', value: 'Outstanding' }),
        row({ key: 'C', value: 'Good' }),
      ],
      text,
      direction.defaultSort,
    );
    expect(ranked.map((item) => [item.value, item.rank, item.tied])).toEqual([
      ['Good', 1, true],
      ['Good', 1, true],
      ['Outstanding', 3, false],
    ]);
    expect(directionNotice(text, 'value-asc').toLowerCase()).toContain('ordered by value only');
  });
});

describe('provider mapping and missing values', () => {
  const trustDirectory = trustDirectoryMap([
    ['trust-A', 'Alpha Trust', 'acute_trust', 'Acute trust', 'A', 'North West', 'M1 1AA', 'QOP', 'NHS Greater Manchester Integrated Care Board', 53.46, -2.23],
    ['trust-B', 'Beta Trust', 'acute_trust', 'Acute trust', 'B', 'London', 'E1 1BB', 'QMF', 'NHS North East London Integrated Care Board', 51.51, -0.05],
    ['trust-C', 'Gamma Trust', 'mental_health_community_trust', 'Mental health and community trust', 'C', 'North West', 'M2 2BB', 'QOP', 'NHS Greater Manchester Integrated Care Board', 53.47, -2.24],
    ['trust-D', 'Delta Trust', 'acute_trust', 'Acute trust', 'D', 'North West', null, 'QOP', 'NHS Greater Manchester Integrated Care Board', null, null],
    ['trust-E', 'Epsilon Trust', 'acute_trust', 'Acute trust', 'E', 'North East and Yorkshire', 'NE1 1AA', null, null, null, null],
  ]);

  it('builds holders and the missing list from a provider-table shard without inventing zero', () => {
    const built = rowsFromSparseMetric(
      'demo__metric',
      {
        has: [
          ['trust-A', 20, '2026-11'],
          ['trust-B', 10, '2026-11'],
          ['trust-C', 30, '2026-10'],
          ['trust-D', 25, '2026-11'],
        ],
        applicable_types: ['acute_trust'],
      },
      trustDirectory,
    );
    expect(built.rows.map((item) => item.key)).toEqual(['trust-A', 'trust-B', 'trust-C', 'trust-D']);
    expect(built.rows[0].icbCode).toBe('QOP');
    expect(built.rows[0].icbName).toBe('NHS Greater Manchester Integrated Care Board');
    // Epsilon is an acute trust with no value; Gamma is a different covered type for this metric.
    expect(built.missing.map((item) => [item.key, item.name])).toEqual([
      ['trust-E', 'Epsilon Trust'],
    ]);
    expect(trustDirectory.get('trust-C')?.type).toBe('mental_health_community_trust');
  });

  it('reads legacy metric rows with locations and lists providers without coordinates as not mapped', () => {
    const rows = rowsFromLegacyMetric(
      {
        id: 'ae_4h',
        has: [
          ['trust-A', 'Alpha Trust', 'Acute trust', 70.1, '2026-11'],
          ['trust-D', 'Delta Trust', 'Acute trust', 68.4, '2026-11'],
        ],
        missing: [['trust-E', 'Epsilon Trust', 'Acute trust']],
        has_count: 2,
        missing_count: 1,
        has_by_type: { acute_trust: 2 },
        missing_by_type: { acute_trust: 1 },
        applicable_types: ['acute_trust'],
      },
      {
        'trust-A': [53.46, -2.23, 'QOP', 'NHS Greater Manchester Integrated Care Board', 'North West'],
        'trust-D': [null, null, 'QOP', 'NHS Greater Manchester Integrated Care Board', 'North West'],
      },
    );
    expect(rows[0].lat).toBe(53.46);
    expect(rows[0].icbCode).toBe('QOP');
    expect(mappedRows(rows).map((item) => item.key)).toEqual(['trust-A']);
    expect(notMappedRows(rows).map((item) => item.key)).toEqual(['trust-D']);
    expect(missingFromLegacyMetric({ has: rows as never, missing: [['trust-E', 'Epsilon Trust', 'Acute trust']] } as never)).toEqual([
      { key: 'trust-E', name: 'Epsilon Trust', typeLabel: 'Acute trust' },
    ]);
  });
});

describe('ICB and region breakdowns', () => {
  const rows: MetricValueRow[] = [
    row({ key: '1', name: 'One', value: 10, icbCode: 'QOP', icbName: 'Greater Manchester ICB', region: 'North West' }),
    row({ key: '2', name: 'Two', value: 20, icbCode: 'QOP', icbName: 'Greater Manchester ICB', region: 'North West' }),
    row({ key: '3', name: 'Three', value: 30, icbCode: 'QOP', icbName: 'Greater Manchester ICB', region: 'North West' }),
    row({ key: '4', name: 'Four', value: 40, icbCode: 'QOP', icbName: 'Greater Manchester ICB', region: 'North West' }),
    row({ key: '5', name: 'Five', value: 50, icbCode: 'QOP', icbName: 'Greater Manchester ICB', region: 'North West' }),
    row({ key: '6', name: 'Six', value: 60, icbCode: 'QOP', icbName: 'Greater Manchester ICB', region: 'North West' }),
    row({ key: '7', name: 'Seven', value: 100, icbCode: 'QMF', icbName: 'North East London ICB', region: 'London' }),
    row({ key: '8', name: 'Eight', value: 70, icbCode: null, icbName: null, region: 'North West' }),
    row({ key: '9', name: 'Nine', value: 80, icbCode: 'QOP', icbName: 'Greater Manchester ICB', region: null }),
    row({ key: 'region-london', name: 'London', type: 'region', typeLabel: 'Region', value: 75, icbCode: null, icbName: null, region: 'London' }),
    row({ key: 'england', name: 'England', type: 'national', typeLabel: 'England', value: 73, icbCode: null, icbName: null, region: 'England' }),
  ];

  it('groups by ICB, computes an unweighted median, labels small groups and lists unplaced providers', () => {
    const result = buildBreakdown(rows, metric({ higher_is_better: true }), 'icb');
    expect(result.excludedAreaRows).toBe(2);
    expect(result.placedCount).toBe(8);
    const gm = result.rows.find((item) => item.name === 'Greater Manchester ICB');
    const nel = result.rows.find((item) => item.name === 'North East London ICB');
    expect(gm).toMatchObject({
      providersWithValue: 7,
      median: 40,
      medianLabel: '40.0%',
      tooFew: false,
      periodLabel: '2026-11',
    });
    expect(nel).toMatchObject({
      providersWithValue: 1,
      median: 100,
      medianLabel: '100.0%',
      tooFew: true,
    });
    expect(result.unplaced.map((item) => item.key)).toEqual(['8']);
    expect(result.unplaced[0].reason).toContain('No ICB membership recorded');
    expect(result.method).toContain('median of their values');
    expect(result.method).toContain('No England total is recalculated');
    expect(result.method).toContain('fewer than 5');
  });

  it('groups by region and says plainly when region is missing', () => {
    const result = buildBreakdown(rows, metric({ higher_is_better: true }), 'region');
    expect(result.excludedAreaRows).toBe(2);
    expect(result.placedCount).toBe(8);
    const northWest = result.rows.find((item) => item.name === 'North West');
    const london = result.rows.find((item) => item.name === 'London');
    expect(northWest?.providersWithValue).toBe(7);
    // 10, 20, 30, 40, 50, 60 and 70: median is 40.
    expect(northWest?.median).toBe(40);
    expect(london?.providersWithValue).toBe(1);
    expect(london?.tooFew).toBe(true);
    expect(result.unplaced.map((item) => item.key)).toEqual(['9']);
    expect(result.unplaced[0].reason).toContain('No region recorded');
  });

  it('shows counts only for text metrics because text values cannot be averaged', () => {
    const textRows = [
      row({ key: 'A', name: 'Alpha', value: 'Good', icbCode: 'QOP', icbName: 'Greater Manchester ICB', region: 'North West' }),
      row({ key: 'B', name: 'Beta', value: 'Outstanding', icbCode: 'QOP', icbName: 'Greater Manchester ICB', region: 'North West' }),
    ];
    const result = buildBreakdown(
      textRows,
      metric({ value_type: 'text', higher_is_better: null, unit: '' }),
      'icb',
    );
    expect(result.rows[0].providersWithValue).toBe(2);
    expect(result.rows[0].median).toBeNull();
    expect(result.rows[0].medianLabel).toBe('Not calculated for text values');
    expect(result.method).toContain('text values cannot be averaged');
  });

  it('returns no groups when no provider has an ICB, rather than inventing one', () => {
    const result = buildBreakdown(
      [row({ key: 'A', value: 12, icbCode: null, icbName: null })],
      metric({ higher_is_better: true }),
      'icb',
    );
    expect(result.rows).toEqual([]);
    expect(result.unplaced).toHaveLength(1);
    expect(result.placedCount).toBe(0);
  });
});

describe('map colouring', () => {
  it('uses the metric unit in the legend and gives higher values a darker colour', () => {
    const rows = [
      row({ key: 'A', value: 10 }),
      row({ key: 'B', value: 20 }),
      row({ key: 'C', value: 30 }),
      row({ key: 'D', value: 40 }),
      row({ key: 'E', value: 50 }),
    ];
    const colouring = buildMapColouring(rows, metric({ unit: '%' }));
    expect(colouring.kind).toBe('numeric');
    expect(colouring.legendTitle).toContain('%');
    expect(colouring.bins.every((bin) => bin.label.includes('%'))).toBe(true);
    expect(colouring.bins.reduce((total, bin) => total + bin.count, 0)).toBe(5);
    expect(colouring.colourFor(10)).not.toBe(colouring.colourFor(50));
    expect(colouring.colourFor(20)).toBe(colouring.colourFor(20));
  });

  it('uses a single legend class when every provider shares one value', () => {
    const colouring = buildMapColouring(
      [row({ key: 'A', value: 3 }), row({ key: 'B', value: 3 })],
      metric({ unit: 'patients' }),
    );
    expect(colouring.bins).toHaveLength(1);
    expect(colouring.bins[0].label).toContain('patients');
    expect(colouring.colourFor(3)).toBe(colouring.bins[0].colour);
  });

  it('uses categorical colours for published text ratings', () => {
    const colouring = buildMapColouring(
      [row({ key: 'A', value: 'Good' }), row({ key: 'B', value: 'Outstanding' })],
      metric({ value_type: 'text', unit: '', higher_is_better: null }),
    );
    expect(colouring.kind).toBe('categorical');
    expect(colouring.bins.map((bin) => bin.label)).toEqual(['Good', 'Outstanding']);
    expect(colouring.colourFor('Good')).not.toBe(colouring.colourFor('Outstanding'));
  });
});

import { beforeEach, describe, expect, it } from 'vitest';
import type { SiteIndex, TrustDetail } from '../api/types';
import {
  DEFAULT_COMPARE_MEASURES,
  MAX_COMPARE_TRUSTS,
  compareSearch,
  deleteCompareGroup,
  formatDifference,
  formatMetricValue,
  latestMeasure,
  listCompareGroups,
  nationalFor,
  parseCompareParams,
  periodsDiffer,
  positionFor,
  renameCompareGroup,
  saveCompareGroup,
  validateCompareGroup,
} from './compare';

const index = {
  measures: [
    { key: 'ae_4h', label: 'A&E 4h', unit: '%', higher_is_better: true },
  ],
  funnels: [{ key: 'ae_4h', average: 70.5 }],
} as unknown as SiteIndex;

const trust = {
  measures: [
    {
      key: 'ae_4h',
      values: [
        ['2026-10', 68],
        ['2026-11', 74.2],
      ],
    },
  ],
} as unknown as TrustDetail;

beforeEach(() => {
  localStorage.clear();
});

describe('compare URL state', () => {
  it('reads codes and measures, removes duplicates and normalises codes', () => {
    expect(parseCompareParams('codes=r0a,R0A,r1h&measures=ae_4h,ae_4h,cancer_62d')).toEqual({
      codes: ['R0A', 'R1H'],
      measures: ['ae_4h', 'cancer_62d'],
    });
  });

  it('uses the default four when measures is absent', () => {
    expect(parseCompareParams('codes=R0A').measures).toEqual([...DEFAULT_COMPARE_MEASURES]);
  });

  it('keeps an explicit empty measure list', () => {
    expect(parseCompareParams('codes=R0A&measures=').measures).toEqual([]);
  });

  it('limits the number of providers', () => {
    const codes = Array.from({ length: 12 }, (_, position) => `T${position}`);
    expect(parseCompareParams(`codes=${codes.join(',')}`).codes).toHaveLength(MAX_COMPARE_TRUSTS);
  });

  it('writes both keys', () => {
    const value = compareSearch(['r0a', 'R0A', 'r1h'], ['ae_4h']);
    expect(value).toBe('codes=R0A%2CR1H&measures=ae_4h');
  });
});

describe('comparison arithmetic', () => {
  it('uses the latest period, not the last array position', () => {
    expect(latestMeasure(trust, 'ae_4h')).toEqual({ period: '2026-11', value: 74.2 });
  });

  it('returns null when a value is not held', () => {
    expect(latestMeasure(trust, 'missing')).toBeNull();
    expect(nationalFor(index, 'missing')).toBeNull();
  });

  it('takes the national figure from the funnel average', () => {
    expect(nationalFor(index, 'ae_4h')).toBe(70.5);
  });

  it('labels direction against the national average only', () => {
    expect(positionFor(74.2, 70.5, true)).toBe('better');
    expect(positionFor(74.2, 70.5, false)).toBe('worse');
    expect(positionFor(70.5, 70.5, true)).toBe('same');
    expect(positionFor(null, 70.5, true)).toBe('not held');
  });

  it('flags unlike periods', () => {
    expect(periodsDiffer(['2026-10', '2026-11'])).toBe(true);
    expect(periodsDiffer(['2026-10', '2026-10', null])).toBe(false);
  });

  it('formats percentages as percentage points and counts without decimals', () => {
    expect(formatMetricValue(74.25, '%')).toBe('74.3%');
    expect(formatDifference(3.75, '%')).toBe('+3.8 pp');
    expect(formatMetricValue(1234.4, 'patients')).toBe('1,234');
    expect(formatDifference(-2, 'patients')).toBe('-2');
  });
});

describe('saved comparison groups', () => {
  it('rejects malformed rows', () => {
    expect(validateCompareGroup(null)).toBeNull();
    expect(validateCompareGroup({ id: 'x', name: '', codes: ['R0A'], measures: ['ae_4h'] })).toBeNull();
    expect(validateCompareGroup({ id: 'x', name: 'A', codes: [], measures: ['ae_4h'] })).toBeNull();
    expect(validateCompareGroup({ id: 'x', name: 'A', codes: ['R0A'], measures: [] })).toBeNull();
  });

  it('saves, renames and deletes a group', () => {
    const saved = saveCompareGroup('Acute group', ['r0a'], ['ae_4h']);
    expect(saved).not.toBeNull();
    expect(listCompareGroups()).toHaveLength(1);

    expect(renameCompareGroup(saved!.id, 'Renamed group')).toBe(true);
    expect(listCompareGroups()[0].name).toBe('Renamed group');

    expect(deleteCompareGroup(saved!.id)).toBe(true);
    expect(listCompareGroups()).toEqual([]);
  });

  it('does not save an empty group', () => {
    expect(saveCompareGroup('', ['R0A'], ['ae_4h'])).toBeNull();
    expect(saveCompareGroup('A', [], ['ae_4h'])).toBeNull();
    expect(saveCompareGroup('A', ['R0A'], [])).toBeNull();
  });
});

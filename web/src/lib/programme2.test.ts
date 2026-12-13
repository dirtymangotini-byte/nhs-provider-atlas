import { describe, expect, it } from 'vitest';
import type {
  CancerStandards,
  DiagnosticsTests,
  HandoverDelays,
  WinterWeek,
} from '../api/programme2-types';
import {
  cancerFigure,
  changeText,
  diagnosticsFigure,
  handoverFigure,
  weekLabel,
  winterFigure,
} from './programme2';

const source = {
  name: 'NHS England, test source',
  url: 'https://example.org/source.xlsx',
  published: '2026-12-10',
  fetched: '2026-12-13',
};

const winter = {
  generated: '2026-12-13',
  week_end: '2026-12-06',
  last_year_week_end: '2025-12-07',
  range_week_ends: ['2023-12-10', '2024-12-08', '2025-12-07'],
  source,
  discharge_source: source,
  measures: [
    {
      key: 'occupancy',
      label: 'General and acute bed occupancy',
      unit: '%',
      about: 'Occupied bed-days divided by open bed-days.',
    },
  ],
  national: {
    occupancy: {
      value: 94.9,
      last_year: 94.5,
      range_min: 93.1,
      range_max: 94.9,
      days: 7,
      range_years: [2023, 2024, 2025],
    },
  },
  rows: [],
  limits: [],
  not_held: [],
} as unknown as WinterWeek;

const diagnostics = {
  generated: '2026-12-13',
  period: '2026-10',
  source,
  floor: {
    key: 'diagnostics_6w_14',
    label: 'Six-week diagnostic wait',
    floor: 14,
    unit: '%',
    higher_is_better: false,
    floor_text: 'No more than 14% of patients waiting over six weeks.',
    source: 'NHS England, Medium Term Planning Framework',
    source_url: 'https://example.org/planning',
    source_date: '2025-10-27',
  },
  tests: [{ id: 1, name: 'Magnetic Resonance Imaging' }],
  national: { waiting: 100, six_plus: 20, six_week_share: 20, tests: [] },
  rows: [
    {
      code: 'R0A',
      name: 'Manchester University NHS Foundation Trust',
      waiting: 100,
      six_plus: 20,
      six_week_share: 20,
      top_test: 'Magnetic Resonance Imaging',
      tests: [
        {
          id: 1,
          name: 'Magnetic Resonance Imaging',
          waiting: 100,
          six_plus: 20,
          six_week_share: 20,
          share_of_gap: 100,
        },
      ],
    },
  ],
  not_held: [],
  limits: [],
} as unknown as DiagnosticsTests;

const cancer = {
  generated: '2026-12-13',
  period: '2026-09',
  source,
  standards: [],
  national: [],
  rows: [
    {
      code: 'R0A',
      name: 'Manchester University NHS Foundation Trust',
      standards: [
        {
          key: 'cancer_31d',
          label: '31-day treatment',
          floor: 94,
          unit: '%',
          value: null,
          gap: null,
          held: false,
          why: 'No published value for this trust; the row is kept.',
          source: 'NHS England, Medium Term Planning Framework',
          source_url: 'https://example.org/planning',
          source_date: '2025-10-27',
          floor_text: 'Every trust delivering 94% by March 2027.',
        },
      ],
    },
  ],
  not_held: [],
  limits: [],
} as unknown as CancerStandards;

const handover = {
  generated: '2026-12-13',
  week_start: '2026-11-23',
  week_end: '2026-12-06',
  source,
  standard: {
    key: 'handover_60',
    label: 'Handovers over 60 minutes',
    text: 'A handover over 60 minutes is the one that counts against the standard.',
    source: 'NHS England, Ambulance collection',
    source_url: 'https://example.org/handover',
    source_date: '2026-12-10',
  },
  line_minutes: 45,
  national: { all: 100, over30: 40, over60: 10, share30: 40, share60: 10 },
  rows: [
    {
      code: 'R0A',
      name: 'Manchester University NHS Foundation Trust',
      region: 'North West',
      all: 100,
      over30: 40,
      over60: null,
      share30: 40,
      share60: null,
      mean_minutes: null,
    },
  ],
  not_held: [],
  limits: [],
} as unknown as HandoverDelays;

describe('programme two figures', () => {
  it('labels a winter week by its week-ending date', () => {
    expect(weekLabel('2026-12-06')).toBe('week ending 6 December 2026');
    expect(changeText(94.9, 94.5, '%')).toBe('+0.4 points');
  });

  it('builds the winter citation with the paired weeks and reported days', () => {
    const figure = winterFigure(winter, 'ENG', 'occupancy');
    expect(figure.period).toBe('2026-12-06');
    expect(figure.name).toContain('England');
    expect(figure.name).toContain('week ending 6 December 2026');
    expect(figure.source).toContain('published 2026-12-10');
    expect(figure.note).toContain('Range across 2023, 2024, 2025: 93.1 to 94.9.');
    expect(figure.note).toContain('Days the trust reported in the week: 7.');
    expect(figure.note).toContain('Data build 2026-12-13.');
  });

  it('builds the diagnostics citation with the 14% floor and its date', () => {
    const figure = diagnosticsFigure(diagnostics, diagnostics.rows[0], diagnostics.rows[0].tests[0]);
    expect(figure.value).toBe(20);
    expect(figure.note).toContain('Share of the trust');
    expect(figure.note).toContain('100.0%');
    expect(figure.note).toContain('Floor: no more than 14%');
    expect(figure.note).toContain('2025-10-27');
  });

  it('keeps a cancer row with no 31-day value as not held', () => {
    const figure = cancerFigure(cancer, cancer.rows[0], cancer.rows[0].standards[0]);
    expect(figure.value).toBeNull();
    expect(figure.note).toContain('No published value for this trust; the row is kept.');
    expect(figure.note).toContain('Floor 94% by March 2027');
  });

  it('builds the handover citation with the 60-minute rule and the 45-minute line', () => {
    const figure = handoverFigure(handover, handover.rows[0]);
    expect(figure.value).toBeNull();
    expect(figure.note).toContain('Share over 60 minutes: not held.');
    expect(figure.note).toContain('counts against the standard');
    expect(figure.note).toContain('45-minute line');
  });
});

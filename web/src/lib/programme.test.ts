import { describe, expect, it } from 'vitest';
import { citationText } from './evidence';
import {
  corridorFigure,
  dischargeFigure,
  publishableCorridorMonths,
  standardsFigure,
} from './programme';
import type { CorridorCare, DischargeFlow, ProgrammeFloor, StandardsRow } from '../api/programme-types';

const floor: ProgrammeFloor = {
  key: 'ae_4h_82',
  measure: 'ae_4h',
  label: 'A&E four-hour',
  floor: 82,
  unit: '%',
  higher_is_better: true,
  floor_text: 'Every trust to maintain or improve to 82% by March 2027.',
  held: true,
  why: null,
  source: 'NHS England, Medium Term Planning Framework: delivering change together 2026/27 to 2028/29',
  source_url: 'https://www.england.nhs.uk/long-read/medium-term-planning-framework-delivering-change-together-2026-27-to-2028-29',
  source_date: '2025-10-27',
};

const row: StandardsRow = {
  floor_key: 'ae_4h_82',
  trust_code: 'RJ1',
  trust_name: 'Guy\'s and St Thomas\' NHS Foundation Trust',
  provider_type: 'Acute',
  value: 72.4,
  period: '2026-11',
  gap: 9.6,
  months_left: 4,
  monthly_needed: 2.4,
  met: false,
};

const corridor = {
  generated: '2026-12-13',
  period: '2026-11',
  published: '2026-12-10',
  source: 'NHS England, Corridor care: urgent and emergency care daily situation reports, November 2026, provider level',
  source_url: 'https://example.nhs.uk/corridor.xlsx',
  definition: 'A count of patients who received corridor care for more than 45 minutes.',
  target: { episodes_per_day: 2000 },
} as CorridorCare;

const discharge = {
  generated: '2026-12-13',
  source: 'NHS England, Discharge delays: discharge ready date',
  source_url: 'https://example.nhs.uk/discharge',
  method: { cost: 'Estimated at £562 a bed day.', nao: 'The NAO valued delayed discharge.' },
} as DischargeFlow;

const dischargeRow = {
  trust_code: 'RJ1',
  trust_name: 'Guy\'s and St Thomas\' NHS Foundation Trust',
  period: '2026-10',
  bed_days_lost: 2164,
  delayed_share: 18.2,
  cost_estimate: 1216168,
  cost_rate: 562,
  cost_source: '£562 a bed day.',
  days_ready_to_discharge: null,
  share_out_by_day7: null,
};

describe('programme citation payloads', () => {
  it('carries the value, floor, period, source and threshold for a standards figure', () => {
    const figure = standardsFigure(row, floor, '2026-12-13');
    expect(figure.value).toBe(72.4);
    expect(figure.period).toBe('2026-11');
    expect(figure.sourceUrl).toBe(floor.source_url);
    expect(figure.note).toContain('Floor 82% by March 2027.');
    expect(figure.note).toContain('Gap to the floor: +9.6 points.');
    expect(figure.note).toContain('Monthly improvement needed: 2.4 points a month.');
    expect(figure.note).toContain('Data build 2026-12-13.');
    expect(citationText(figure)).toContain('(2026-11)');
  });

  it('marks a missing figure as not held in the citation', () => {
    const figure = dischargeFigure({ ...dischargeRow, bed_days_lost: null }, discharge, 'bed_days');
    expect(figure.value).toBeNull();
    expect(citationText(figure)).toContain('Not held');
  });

  it('carries the corridor target and the missing Type 1 rate is not filled', () => {
    const figure = corridorFigure(
      {
        trust_code: 'RX1',
        trust_name: 'Nottingham University Hospitals NHS Trust',
        group: 'D',
        ed_episodes_per_day: 133,
        ward_patients_per_day: 40,
        rate_per_100_type1: null,
      },
      corridor,
    );
    expect(figure.value).toBe(133);
    expect(figure.note).toContain('fewer than 2,000 episodes a day');
    expect(figure.note).toContain('Published group: D.');
  });

  it('builds the discharge cost citation with the published rate', () => {
    const figure = dischargeFigure(dischargeRow, discharge, 'cost');
    expect(figure.value).toBe(1216168);
    expect(figure.unit).toBe('pounds');
    expect(figure.note).toContain('£562');
  });
});

describe('corridor care definition guard', () => {
  it('drops a month before May 2026 and keeps the current months', () => {
    const history = [
      { period: '2026-04', ed_episodes_per_day: 100, ward_patients_per_day: 50, published: '2026-05-10' },
      { period: '2026-05', ed_episodes_per_day: 110, ward_patients_per_day: 55, published: '2026-06-10' },
      { period: '2026-11', ed_episodes_per_day: 120, ward_patients_per_day: 60, published: '2026-12-10' },
    ];
    expect(publishableCorridorMonths('2026-05', history).map((point) => point.period)).toEqual([
      '2026-05',
      '2026-11',
    ]);
  });
});

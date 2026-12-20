import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  ManifestPayload,
  PopulationFlow,
  SiteIndex,
  SystemDetail,
  TrustDetail,
} from '../api/types';
import {
  fetchManifest,
  fetchPopulationFlow,
  fetchSiteIndex,
  fetchSystem,
  fetchTrust,
} from '../api/client';
import { buildClusterModel } from '../lib/insightsDoor';
import { InsightsComparisonsPage } from './InsightsComparisonsPage';
import { InsightsFlowPage } from './InsightsFlowPage';
import { InsightsHomePage } from './InsightsHomePage';
import { InsightsSimilarPage } from './InsightsSimilarPage';
import { InsightsTimeSeriesPage } from './InsightsTimeSeriesPage';

vi.mock('../api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/client')>();
  return {
    ...actual,
    fetchSiteIndex: vi.fn(),
    fetchManifest: vi.fn(),
    fetchTrust: vi.fn(),
    fetchSystem: vi.fn(),
    fetchPopulationFlow: vi.fn(),
  };
});

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

vi.stubGlobal('ResizeObserver', ResizeObserverStub);

const MEASURE_DEFS = [
  { key: 'ae_4h', label: 'A&E patients seen within 4 hours', short: 'A&E 4h', unit: '%', higher: true, period: '2026-11' },
  { key: 'ae_12h_share', label: '12-hour waits as a share of A&E attendances', short: '12h share', unit: '%', higher: false, period: '2026-11' },
  { key: 'ae_12h_per_1000', label: '12-hour waits per 1,000 A&E attendances', short: '12h rate', unit: 'per 1,000', higher: false, period: '2026-11' },
  { key: 'rtt_18_weeks', label: 'RTT pathways within 18 weeks', short: 'RTT 18w', unit: '%', higher: true, period: '2026-10' },
  { key: 'rtt_52_share', label: 'RTT pathways waiting over 52 weeks', short: 'RTT 52w', unit: '%', higher: false, period: '2026-10' },
  { key: 'cancer_62d', label: 'Cancer 62-day standard', short: 'Cancer 62d', unit: '%', higher: true, period: '2026-09' },
  { key: 'beds_occupancy', label: 'Beds occupied as a share of beds available', short: 'Beds', unit: '%', higher: false, period: '2026-11' },
  { key: 'delayed_share', label: 'Patients discharged late, as a share', short: 'Late discharge', unit: '%', higher: false, period: '2026-10' },
  { key: 'diagnostics_6_weeks', label: 'Patients waiting 6+ weeks for diagnostics', short: 'Diag 6w', unit: '%', higher: false, period: '2026-10' },
  { key: 'ae_conversion', label: 'Emergency admissions per 1,000 A&E attendances', short: 'Conversion', unit: 'per 1,000', higher: false, period: '2026-11' },
];

const ACUTE_TRUSTS: { code: string; name: string; profile: Record<string, number | null> }[] = [
  {
    code: 'R0A',
    name: 'Manchester University NHS Foundation Trust',
    profile: { ae_4h: 69.3, ae_12h_share: 0.3, ae_12h_per_1000: 3, rtt_18_weeks: 65, rtt_52_share: 0.9, cancer_62d: 70, beds_occupancy: 94.5, delayed_share: 12.9, diagnostics_6_weeks: 20, ae_conversion: 132 },
  },
  {
    code: 'R1H',
    name: 'Barts Health NHS Trust',
    profile: { ae_4h: 74.9, ae_12h_share: 3.1, ae_12h_per_1000: 31, rtt_18_weeks: 58, rtt_52_share: 1.0, cancer_62d: 68, beds_occupancy: 91, delayed_share: 6.6, diagnostics_6_weeks: 15, ae_conversion: 150 },
  },
  {
    code: 'R0B',
    name: 'South Tyneside and Sunderland NHS Foundation Trust',
    profile: { ae_4h: 60, ae_12h_share: 2.4, ae_12h_per_1000: 24, rtt_18_weeks: 70, rtt_52_share: 2.3, cancer_62d: 74, beds_occupancy: 89, delayed_share: 9, diagnostics_6_weeks: 12, ae_conversion: null },
  },
  ...Array.from({ length: 7 }, (_, index) => ({
    code: `RA${index + 1}`,
    name: `Example Acute Trust ${String.fromCharCode(65 + index)}`,
    profile: {
      ae_4h: 64 + index * 2,
      ae_12h_share: 0.8 + index * 0.6,
      ae_12h_per_1000: (0.8 + index * 0.6) * 10,
      rtt_18_weeks: 52 + index * 2.5,
      rtt_52_share: 0.4 + index * 0.4,
      cancer_62d: 60 + index * 2.2,
      beds_occupancy: 89 + index * 0.9,
      delayed_share: 7 + index * 1.8,
      diagnostics_6_weeks: 13 + index * 2.5,
      ae_conversion: 130 + index * 8,
    } as Record<string, number | null>,
  })),
];

const ALL_TRUSTS = [
  ...ACUTE_TRUSTS.map((trust) => ({
    code: trust.code,
    name: trust.name,
    provider_type: 'acute',
    provider_type_label: 'Acute',
    region: trust.code === 'R1H' ? 'London' : 'North West',
    icb: 'QOP',
    icb_name: 'NHS Greater Manchester Integrated Care Board',
    type: 'nhs_trust',
  })),
  {
    code: 'G6V2S',
    name: 'North London NHS Foundation Trust',
    provider_type: 'mental_health_community',
    provider_type_label: 'Mental health and community',
    region: 'London',
    icb: 'Z9B2Z',
    icb_name: 'NHS West And North London Integrated Care Board',
    type: 'nhs_trust',
  },
];

const funnelMeasures = MEASURE_DEFS.map((measure, measureIndex) => {
  const points = ACUTE_TRUSTS.flatMap((trust, trustIndex) => {
    const value = trust.profile[measure.key];
    if (typeof value !== 'number') return [];
    return [
      {
        code: trust.code,
        name: trust.name,
        value,
        denominator: 1000,
        outside: 0,
        rank: trustIndex + 1 + (measureIndex % 2),
        provider_type: 'acute',
        provider_type_label: 'Acute',
      },
    ];
  });
  return {
    key: measure.key,
    label: measure.label,
    unit: measure.unit,
    higher_is_better: measure.higher,
    average: points.reduce((sum, point) => sum + point.value, 0) / Math.max(points.length, 1),
    z: [1.96, 3.09],
    points,
    denominator_label: 'A&E attendances in the month',
    note: 'The curve is the range you would expect from chance alone at that size.',
  };
});

const englandMeasures = [
  { key: 'ae_4h', label: 'A&E seen within 4 hours', unit: '%', higher_is_better: true, value: 71.9, period: '2026-11', trusts_reporting: 10 },
  { key: 'ae_12h_share', label: '12-hour waits as a share of attendances', unit: '%', higher_is_better: false, value: 2.6, period: '2026-11', trusts_reporting: 10 },
  { key: 'beds_occupancy', label: 'General and acute bed occupancy', unit: '%', higher_is_better: false, value: 94.1, period: '2026-11', trusts_reporting: 10 },
  { key: 'delayed_share', label: 'Patients discharged late, as a share', unit: '%', higher_is_better: false, value: 14.4, period: '2026-10', trusts_reporting: 10 },
  { key: 'virtual_ward_occupancy', label: 'Virtual ward occupancy', unit: '%', higher_is_better: true, value: 82.4, period: '2026-11', trusts_reporting: 10 },
  { key: 'rtt_waiting_list', label: 'RTT pathways waiting', unit: 'pathways', higher_is_better: false, value: 1000000, period: '2026-10', trusts_reporting: 10 },
  { key: 'rtt_52_share', label: 'RTT pathways waiting over 52 weeks', unit: '%', higher_is_better: false, value: 1.7, period: '2026-10', trusts_reporting: 10 },
];

const icbMeasures = [
  { key: 'ae_4h', label: 'A&E seen within 4 hours', unit: '%', higher_is_better: true, value: 69.9, period: '2026-11', trusts_reporting: 6 },
  { key: 'ae_12h_share', label: '12-hour waits as a share of attendances', unit: '%', higher_is_better: false, value: 2.5, period: '2026-11', trusts_reporting: 6 },
  { key: 'beds_occupancy', label: 'General and acute bed occupancy', unit: '%', higher_is_better: false, value: 93.8, period: '2026-11', trusts_reporting: 6 },
  { key: 'delayed_share', label: 'Patients discharged late, as a share', unit: '%', higher_is_better: false, value: 13.1, period: '2026-10', trusts_reporting: 6 },
  { key: 'virtual_ward_occupancy', label: 'Virtual ward occupancy', unit: '%', higher_is_better: true, value: 91.9, period: '2026-11', trusts_reporting: 6 },
  { key: 'rtt_waiting_list', label: 'RTT pathways waiting', unit: 'pathways', higher_is_better: false, value: 876522, period: '2026-10', trusts_reporting: 6 },
  { key: 'rtt_52_share', label: 'RTT pathways waiting over 52 weeks', unit: '%', higher_is_better: false, value: 1.9, period: '2026-10', trusts_reporting: 6 },
];

const regionMeasures = icbMeasures.map((measure) => ({
  ...measure,
  value: measure.key === 'ae_4h' ? 70.5 : measure.value,
  trusts_reporting: 10,
}));

const indexFixture = {
  generated: '2026-12-12',
  trust_count: ALL_TRUSTS.length,
  first_period: '2025-04',
  last_period: '2026-11',
  measures: MEASURE_DEFS.map((measure) => ({
    key: measure.key,
    label: measure.label,
    short: measure.short,
    unit: measure.unit,
    higher_is_better: measure.higher,
    months: 2,
    first: '2026-10',
    last: measure.period,
  })),
  trusts: ALL_TRUSTS,
  funnels: funnelMeasures,
  systems: {
    period: '2026-11',
    icbs: [],
    regions: [
      { code: 'region-north-west', name: 'North West', trust_count: 10, measures: [], pressure: 8, pressure_max: 16, ranked: 1 },
    ],
    clusters: [],
    unmapped: [],
    mapping_source: 'NHS England Organisation Data Service trust reference',
    mapping_fetched: '2026-12-12',
    note: 'Rolled up from 199 of 202 providers using the NHS England Organisation Data Service trust-to-ICB mapping.',
    england: englandMeasures,
    crosswalk: {
      note: "Every month is grouped through the current 36-ICB map. A month before April 2026 is therefore shown in today's ICB, not in the historical ICB footprint.",
    },
    delayed: {
      period: '2026-10',
      bed_days: 328953,
      cost: 184871586,
      rate: 562,
      source: '£562 a bed day: NHS England estimated bed-day cost, used by the National Audit Office to value delays.',
      note: 'Published bed days lost to delayed discharge in the latest month, multiplied by a stated cost per bed day. This is an estimate, not an accounting figure.',
    },
  },
  flow: {
    period: '2026-11',
    months: [
      {
        period: '2026-11',
        block: 'twelve_hours',
        sentence: '61,156 patients waited over 12 hours for a bed in November 2026 — the block is admission.',
      },
    ],
    stages: [
      { key: 'attendances', label: 'A&E attendances', unit: 'attendances', short: 'Arrive', note: 'People who came to an A&E department in the month.', source: 'NHS England A&E waiting times and activity', standard: null, values: { '2026-10': 2413340, '2026-11': 2385440 } },
      { key: 'admissions', label: 'Emergency admissions', unit: 'admissions', short: 'Admitted', note: 'People admitted from A&E as an emergency.', source: 'NHS England A&E waiting times and activity', standard: null, values: { '2026-10': 415625, '2026-11': 405841 } },
      { key: 'conversion', label: 'Admissions per 1,000 A&E attendances', unit: 'per 1,000', short: 'Conversion', note: 'How many people who came to A&E were admitted.', source: 'Derived from NHS England A&E attendances and emergency admissions', standard: null, values: { '2026-10': 172.2, '2026-11': 170.1 } },
      { key: 'occupancy', label: 'General and acute bed occupancy', unit: '%', short: 'In a bed', note: 'Share of general and acute beds that are occupied.', source: 'NHS England bed availability and occupancy', standard: 'under 92% (planning guidance); 85% (RCEM)', values: { '2026-10': 93.7, '2026-11': 94.2 } },
      { key: 'delayed', label: 'Discharged late', unit: '%', short: 'Ready to leave', note: 'Patients whose discharge happened a day or more after they were ready.', source: 'NHS England discharge delays', standard: 'no national ceiling; lower is better', values: { '2026-09': 14.3, '2026-10': 14.3 } },
      { key: 'twelve_hours', label: '12-hour waits from decision to admit', unit: 'patients', short: 'Waiting for a bed', note: 'Patients who waited more than 12 hours once a bed was decided.', source: 'NHS England A&E waiting times and activity', standard: null, values: { '2026-10': 57297, '2026-11': 61156 } },
      { key: 'cancelled', label: 'Operations cancelled at the last minute', unit: 'operations', short: 'Cancelled', note: 'Elective operations cancelled on the day, per quarter.', source: 'NHS England cancelled elective operations', standard: null, values: { '2026-04': 21000, '2026-07': 23015 } },
    ],
    note: 'A monthly snapshot in the order a patient moves through the system. It is not live data.',
    sources: 'NHS England statistics work areas, Open Government Licence v3.0.',
  },
} as unknown as SiteIndex;

const manifestFixture = {
  schema: 'test',
  atlas: { version: '1.21.0', commit: 'test', build_id: 'test', built_at: '2026-12-17T00:00:00Z' },
  summary: { datasets: 14, metrics: 10, files: 0, json_files: 0, csv_files: 0 },
  note: '',
  datasets: [],
  files: [],
  metrics: MEASURE_DEFS.map((measure) => ({
    id: measure.key,
    name: measure.label,
    unit: measure.unit,
    numerator: measure.label,
    denominator: '',
    source_publication:
      measure.key === 'ae_4h' ? 'A&E waiting times and activity' : `${measure.label} publication`,
    source_url: `https://example.test/${measure.key}`,
    period: measure.period,
    fetched_at: '2026-12-17T00:00:00Z',
    transform: '',
    suppression: '',
    atlas: { version: '1.21.0', commit: 'test', build_id: 'test', built_at: '2026-12-17T00:00:00Z' },
    manifest_entry: `data/downloads/${measure.key}.csv`,
  })),
} as unknown as ManifestPayload;

const spcMethod =
  'Centre line is the average. The limits are three standard deviations from it, where the standard deviation comes from the average month-to-month change (XmR).';

function makeR0ADetail(): TrustDetail {
  return {
    code: 'R0A',
    name: 'Manchester University NHS Foundation Trust',
    type: 'nhs_trust',
    provider_type: 'acute',
    provider_type_label: 'Acute',
    sector: 'NHS',
    rating: null,
    rating_date: null,
    cqc_url: null,
    address: [],
    town: 'Manchester',
    postcode: 'M1 1AA',
    region: 'North West',
    status: 'active',
    lat: null,
    lon: null,
    has_published_measures: true,
    measures: [
      {
        key: 'ae_4h',
        label: 'A&E patients seen within 4 hours',
        short: 'A&E within 4 hours',
        unit: '%',
        higher_is_better: true,
        standard: 92,
        standard_label: 'NHS standard: 92% of A&E patients seen within 4 hours',
        values: [
          ['2026-09', 71.2],
          ['2026-10', 70.4],
          ['2026-11', 69.3],
        ],
        latest: 69.3,
        previous: 70.4,
        change: -1.1,
        direction: 'worsening',
        spc: {
          centre: 70.3,
          ucl: 72.0,
          lcl: 68.6,
          sigma: 0.56,
          target: 92,
          flags: [{ period: '2026-11', kind: 'beyond', text: 'below the lower limit' }],
          points: [
            { period: '2026-09', value: 71.2, flags: [] },
            { period: '2026-10', value: 70.4, flags: [] },
            { period: '2026-11', value: 69.3, flags: ['beyond'] },
          ],
          method: spcMethod,
        },
      },
      {
        key: 'cancer_28_day',
        label: 'Cancer 28-day faster diagnosis',
        short: 'Cancer 28-day',
        unit: '%',
        higher_is_better: true,
        standard: 75,
        values: [['2025-04', 81]],
        latest: 81,
        change: null,
        direction: 'no comparison',
      },
      {
        key: 'maternity_deliveries',
        label: 'Maternity deliveries',
        short: 'Deliveries',
        unit: 'deliveries',
        higher_is_better: null as unknown as boolean,
        standard: null,
        values: [
          ['2026-10', 100],
          ['2026-11', 100],
        ],
        latest: 100,
        change: 0,
        direction: 'flat',
      },
    ],
    comparable: [],
    standards: [],
    pressure: {
      score: 7,
      max: 16,
      ranked: 2,
      of: 3,
      period: '2026-11',
      band: 'moderate pressure',
      parts: [
        { key: 'ae_4h', label: 'A&E seen within 4 hours', value: 69.3, unit: '%', score: 4, points: 4, rule: 'under 80%', source: 'NHS standard', period: '2026-11' },
        { key: 'ae_12h_share', label: '12-hour waits as a share of attendances', value: 0.3, unit: '%', score: 0, points: 4, rule: 'under 0.5%', source: 'NHS England', period: '2026-11' },
        { key: 'beds_occupancy', label: 'General and acute bed occupancy', value: 94.5, unit: '%', score: 3, points: 4, rule: '92% to 95%', source: 'NHS England', period: '2026-11' },
        { key: 'delayed_share', label: 'Patients discharged late, as a share', value: 12.9, unit: '%', score: 0, points: 4, rule: 'under 20%', source: 'NHS England', period: '2026-10' },
      ],
    },
    peers: {
      band: '25,000 or more attendances a month',
      provider_type: 'acute',
      provider_type_label: 'Acute',
      size: 27,
      attendances: 51000,
      rows: [
        {
          key: 'ae_4h',
          label: 'A&E patients seen within 4 hours',
          unit: '%',
          value: 69.3,
          higher_is_better: true,
          percentile: 44,
          median: 70.0,
        },
      ],
      note: 'Percentile against trusts of the same published provider type and A&E size band. A high percentile means the trust does better than most of its peers. A type with fewer than three comparable trusts has no percentile.',
    },
    system: { icb: 'QOP', icb_name: 'NHS Greater Manchester Integrated Care Board', region: 'North West' },
    not_held: [],
  } as unknown as TrustDetail;
}

function makeNoMeasuresDetail(): TrustDetail {
  return {
    code: 'G6V2S',
    name: 'North London NHS Foundation Trust',
    type: 'nhs_trust',
    provider_type: 'mental_health_community',
    provider_type_label: 'Mental health and community',
    sector: 'NHS',
    rating: null,
    rating_date: null,
    cqc_url: null,
    address: [],
    town: 'London',
    postcode: 'NW1 0PE',
    region: 'London',
    status: 'active',
    lat: null,
    lon: null,
    has_published_measures: false,
    no_measures_note: 'No measure in the series this atlas holds is published for this provider.',
    measures: [],
    comparable: [],
    standards: [],
    peers: {
      band: 'under 10,000 attendances a month',
      provider_type: 'mental_health_community',
      provider_type_label: 'Mental health and community',
      size: 55,
      attendances: null,
      rows: [],
      note: 'Percentile against trusts of the same published provider type and A&E size band.',
    },
    system: { icb: 'Z9B2Z', icb_name: 'NHS West And North London Integrated Care Board', region: 'London' },
  } as unknown as TrustDetail;
}

const qopTrusts = [
  { code: 'R0A', name: 'Manchester University NHS Foundation Trust', provider_type: 'acute', provider_type_label: 'Acute', region: 'North West', icb: 'QOP', measures: { ae_4h: 69.3, ae_12h_share: 0.3, beds_occupancy: 94.5, delayed_share: 12.9, virtual_ward_occupancy: 110, rtt_waiting_list: 331466, rtt_52_share: 0.9 }, pressure: null },
  { code: 'R1H', name: 'Barts Health NHS Trust', provider_type: 'acute', provider_type_label: 'Acute', region: 'North West', icb: 'QOP', measures: { ae_4h: 74.9, ae_12h_share: 3.1, beds_occupancy: 91, delayed_share: 6.6, virtual_ward_occupancy: 68.1, rtt_waiting_list: 246144, rtt_52_share: 1.0 }, pressure: null },
  { code: 'R0B', name: 'South Tyneside and Sunderland NHS Foundation Trust', provider_type: 'acute', provider_type_label: 'Acute', region: 'North West', icb: 'QOP', measures: { ae_4h: 60, ae_12h_share: 2.4, beds_occupancy: 89, delayed_share: 9, virtual_ward_occupancy: 80, rtt_waiting_list: 100000, rtt_52_share: 2.3 }, pressure: null },
  { code: 'RA1', name: 'Example Acute Trust A', provider_type: 'acute', provider_type_label: 'Acute', region: 'North West', icb: 'QOP', measures: { ae_4h: 72, ae_12h_share: 1.4, beds_occupancy: 90, delayed_share: 9, virtual_ward_occupancy: 85, rtt_waiting_list: 120000, rtt_52_share: 0.8 }, pressure: null },
  { code: 'RA2', name: 'Example Acute Trust B', provider_type: 'acute', provider_type_label: 'Acute', region: 'North West', icb: 'QOP', measures: { ae_4h: 68, ae_12h_share: 2.0, beds_occupancy: 91, delayed_share: 10, virtual_ward_occupancy: 75, rtt_waiting_list: 110000, rtt_52_share: 1.2 }, pressure: null },
  { code: 'RA3', name: 'Example Acute Trust C', provider_type: 'acute', provider_type_label: 'Acute', region: 'North West', icb: 'QOP', measures: { ae_4h: 77, ae_12h_share: 0.9, beds_occupancy: 89, delayed_share: 8, virtual_ward_occupancy: 70, rtt_waiting_list: 90000, rtt_52_share: 0.5 }, pressure: null },
];

const regionTrusts = [
  ...qopTrusts,
  { code: 'RA4', name: 'Example Acute Trust D', provider_type: 'acute', provider_type_label: 'Acute', region: 'North West', icb: 'QOP', measures: { ae_4h: 65, ae_12h_share: 2, beds_occupancy: 90, delayed_share: 10, virtual_ward_occupancy: 80, rtt_waiting_list: 100000, rtt_52_share: 1 }, pressure: null },
  { code: 'RA5', name: 'Example Acute Trust E', provider_type: 'acute', provider_type_label: 'Acute', region: 'North West', icb: 'QOP', measures: { ae_4h: 71, ae_12h_share: 2, beds_occupancy: 90, delayed_share: 10, virtual_ward_occupancy: 80, rtt_waiting_list: 100000, rtt_52_share: 1 }, pressure: null },
  { code: 'RA6', name: 'Example Acute Trust F', provider_type: 'acute', provider_type_label: 'Acute', region: 'North West', icb: 'QOP', measures: { ae_4h: 73, ae_12h_share: 2, beds_occupancy: 90, delayed_share: 10, virtual_ward_occupancy: 80, rtt_waiting_list: 100000, rtt_52_share: 1 }, pressure: null },
  { code: 'RA7', name: 'Example Acute Trust G', provider_type: 'acute', provider_type_label: 'Acute', region: 'North West', icb: 'QOP', measures: { ae_4h: 76, ae_12h_share: 2, beds_occupancy: 90, delayed_share: 10, virtual_ward_occupancy: 80, rtt_waiting_list: 100000, rtt_52_share: 1 }, pressure: null },
];

function makeSystem(
  kind: 'icb' | 'region',
  code: string,
  name: string,
  measures: typeof icbMeasures,
  trusts: typeof qopTrusts,
  trustCount: number,
): SystemDetail {
  return {
    kind,
    code,
    name,
    region: 'North West',
    trust_count: trustCount,
    measures,
    pressure: 8,
    pressure_max: 16,
    ranked: 1,
    of: 1,
    trusts,
    note: 'Rolled up from trusts using the NHS England Organisation Data Service trust-to-ICB mapping.',
  } as unknown as SystemDetail;
}

const populationFlowFixture = {
  meta: { version: '1.9.0', built: '2026-12-12', imd: {} },
  deprivation: {},
  flowchain: {
    meta: {
      period: '2026-10',
      period_label: 'October 2026',
      rule: 'For each stage, compare the trust with the median of acute trusts. A stage breaches when the trust is above the peer median. The first breach sets the label.',
      not_score: 'This is a reading order built from four published series, not a score.',
      missing_note: 'A trust is never labelled when any of the four inputs is missing; the missing input is named instead.',
      medians: {
        acute: { handover: 40.238, ae_12h: 25.081, occupancy: 94.614, nctr: 11.586 },
      },
      counts: { 'no breach': 1, 'back-door block': 2, 'front-door pressure': 6, incomplete: 1, 'whole-path': 1 },
      universe: 10,
    },
    trusts: [],
  },
  core20: { preterm: { available: false }, elements: [] },
  standards: { dm01: { rows: [] }, additional: [] },
  nctr: {
    period: '2026-10',
    rows: [
      { code: 'RXC', name: 'East Sussex Healthcare NHS Trust', bed_days: 5562, share_occupied: 27.02, beds_occupied: 664 },
      { code: 'R0D', name: 'University Hospitals Dorset NHS Foundation Trust', bed_days: 6680, share_occupied: 22.33, beds_occupied: 965 },
    ],
    england: { bed_days: 986859, share_occupied: 11.64, beds_occupied: 273408 },
    source: 'NHS England, Discharge Ready Date, October 2026',
    note: 'NCTR bed days are the published bed days lost after the discharge ready date.',
  },
  handover: {
    period: '2026-11',
    concentration: {
      total_hours: 221591.2,
      trusts: 148,
      top10_hours: 59493.5,
      top10_share: 26.8,
      half_trusts: 27,
      half_share_of_trusts: 18.2,
      top: [
        { code: 'RRK', name: 'University Hospitals Birmingham NHS Foundation Trust', hours: 11271.7, handovers: 9685 },
        { code: 'RJE', name: 'University Hospitals of North Midlands NHS Trust', hours: 10042.1, handovers: 5256 },
      ],
    },
    source: 'NHS England, Ambulance Management Information, DAC Handovers November 2026',
  },
  corridor: {
    period: '2026-10',
    rows: [
      { code: 'RGN', name: 'North West Anglia NHS Foundation Trust', ed: 6, beds: 19 },
      { code: 'RGT', name: 'Cambridge University Hospitals NHS Foundation Trust', ed: 23, beds: 10 },
    ],
    source: 'NHS England, Corridor Care experimental collection, October 2026',
    temporary: 'No public trust-level series for temporary escalation spaces is published. Corridor care is a published as a separate experimental trust-level series; escalation beds are a different collection.',
  },
} as unknown as PopulationFlow;

function renderWithProviders(ui: React.ReactNode, initialEntry = '/') {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[initialEntry]}>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.mocked(fetchSiteIndex).mockResolvedValue(indexFixture);
  vi.mocked(fetchManifest).mockResolvedValue(manifestFixture);
  vi.mocked(fetchPopulationFlow).mockResolvedValue(populationFlowFixture);
  vi.mocked(fetchTrust).mockImplementation((code: string) => {
    if (code === 'R0A') return Promise.resolve(makeR0ADetail());
    if (code === 'G6V2S') return Promise.resolve(makeNoMeasuresDetail());
    return Promise.reject(new Error(`No trust ${code}`));
  });
  vi.mocked(fetchSystem).mockImplementation((code: string) => {
    if (code === 'QOP') {
      return Promise.resolve(
        makeSystem('icb', 'QOP', 'NHS Greater Manchester Integrated Care Board', icbMeasures, qopTrusts, 10),
      );
    }
    if (code === 'region-north-west') {
      return Promise.resolve(makeSystem('region', code, 'North West', regionMeasures, regionTrusts, 10));
    }
    return Promise.reject(new Error(`No system ${code}`));
  });
});

describe('Insights door home', () => {
  it('shows five entry tiles and real coverage counts without inventing a finding', async () => {
    renderWithProviders(<InsightsHomePage />);
    expect(screen.getByRole('heading', { level: 1, name: 'Read the same data from new angles.' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Open time series & SPC/ })).toHaveAttribute('href', '/insights/time-series');
    expect(screen.getByRole('link', { name: /Open comparisons/ })).toHaveAttribute('href', '/insights/comparisons');
    expect(screen.getByRole('link', { name: /Open similar trusts/ })).toHaveAttribute('href', '/insights/similar');
    expect(screen.getByRole('link', { name: /Open system flow/ })).toHaveAttribute('href', '/insights/flow');
    expect(screen.getByRole('link', { name: /Open new bulk data/ })).toHaveAttribute('href', '/insights/bulk');
    expect(await screen.findByText('10 measures')).toBeInTheDocument();
    expect(screen.getByText('9 acute trusts')).toBeInTheDocument();
    expect(screen.getByText(/No finding is stated here unless the held data supports it/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Open the Data door/ })).toHaveAttribute('href', '/data');
  });
});

describe('Insights time series and SPC', () => {
  it('shows an XmR chart with its rule, limits, flags and periods', async () => {
    renderWithProviders(<InsightsTimeSeriesPage />, '/insights/time-series?trust=R0A&measure=ae_4h');
    expect(await screen.findByRole('heading', { level: 2, name: 'Manchester University NHS Foundation Trust' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Special-cause signals' })).toBeInTheDocument();
    expect(screen.getAllByText(/below the lower limit/).length).toBeGreaterThan(0);
    expect(screen.getByText(/three standard deviations/)).toBeInTheDocument();
    expect(screen.getAllByText('68.6%').length).toBeGreaterThan(0);
    expect(screen.getAllByText('72.0%').length).toBeGreaterThan(0);
    expect(screen.getAllByText('2026-11').length).toBeGreaterThan(0);
    expect(screen.getByRole('link', { name: /A&E waiting times and activity/ })).toBeInTheDocument();
    expect(screen.getByText(/Only one month is held, so no meaningful-change flag can be computed/)).toBeInTheDocument();
    expect(screen.getByText(/The same value is held in all 2 months/)).toBeInTheDocument();
    expect(screen.getByText(/1 of 3 measures held for this trust have enough points/)).toBeInTheDocument();
  });

  it('states plainly when a trust holds no measure with enough points to chart', async () => {
    renderWithProviders(<InsightsTimeSeriesPage />, '/insights/time-series?trust=G6V2S');
    expect(await screen.findByRole('heading', { name: 'No measure with enough points to chart.' })).toBeInTheDocument();
    expect(screen.getByText(/No measure in the series this atlas holds is published for this provider/)).toBeInTheDocument();
    expect(screen.getByText(/No published measure is held for North London NHS Foundation Trust/)).toBeInTheDocument();
  });
});

describe('Insights comparisons', () => {
  it('shows the gap, rank, period, source and peer-group rule', async () => {
    renderWithProviders(
      <InsightsComparisonsPage />,
      '/insights/comparisons?trust=R0A&measure=ae_4h',
    );
    expect(await screen.findByRole('heading', { name: 'Comparisons.' })).toBeInTheDocument();
    expect(await screen.findByRole('heading', { level: 2, name: 'Manchester University NHS Foundation Trust' })).toBeInTheDocument();
    const table = screen.getByRole('table');
    expect(within(table).getByText('Peer group median')).toBeInTheDocument();
    expect(within(table).getByText('NHS Greater Manchester Integrated Care Board')).toBeInTheDocument();
    expect(within(table).getByText('North West')).toBeInTheDocument();
    expect(within(table).getByText('England')).toBeInTheDocument();
    expect(within(table).getByText('70.0%')).toBeInTheDocument();
    expect(within(table).getByText('69.9%')).toBeInTheDocument();
    expect(within(table).getByText('71.9%')).toBeInTheDocument();
    expect(within(table).getByText('−2.6 pts')).toBeInTheDocument();
    expect(within(table).getByText('Percentile 44 (higher = better)')).toBeInTheDocument();
    expect(within(table).getByText('Trust rank 3 of 6 (worst first)')).toBeInTheDocument();
    expect(within(table).getByText('Trust rank 4 of 10 (worst first)')).toBeInTheDocument();
    expect(within(table).getAllByText('2026-11').length).toBeGreaterThan(0);
    expect(screen.getByRole('heading', { name: 'How the peer group is defined' })).toBeInTheDocument();
    expect(screen.getAllByText(/25,000 or more attendances a month/).length).toBeGreaterThan(0);
    expect(screen.getByRole('link', { name: /A&E waiting times and activity/ })).toBeInTheDocument();
  });
});

describe('Insights similar trusts', () => {
  it('builds deterministic, complete-case groups and states exclusions', () => {
    const model = buildClusterModel(indexFixture);
    expect(model.acuteTotal).toBe(10);
    expect(model.usedMeasures).toHaveLength(9);
    expect(model.included).toHaveLength(9);
    expect(model.nonAcuteTotal).toBe(1);
    expect(model.nonAcuteWithAny).toBe(0);
    expect(model.excludedAcute).toHaveLength(1);
    expect(model.excludedAcute[0].code).toBe('R0B');
    expect(model.excludedAcute[0].missing.map((item) => item.key)).toEqual(['ae_conversion']);
    expect(model.missingCounts).toEqual([
      { key: 'ae_conversion', label: 'Emergency admissions per 1,000 A&E attendances', count: 1 },
    ]);
    const duplicate = model.measures.find((measure) => measure.key === 'ae_12h_per_1000');
    expect(duplicate?.used).toBe(false);
    expect(duplicate?.usedReason).toMatch(/count the same waits twice/);
    expect(model.groups.length).toBeGreaterThan(0);
    expect(model.groups.reduce((sum, group) => sum + group.size, 0)).toBe(9);

    const second = buildClusterModel(indexFixture);
    expect(second.groups.map((group) => group.members.map((member) => member.code))).toEqual(
      model.groups.map((group) => group.members.map((member) => member.code)),
    );
  });

  it('shows trusts like this one, the method and the measures used', async () => {
    renderWithProviders(<InsightsSimilarPage />, '/insights/similar?trust=R0A');
    expect(await screen.findByRole('heading', { name: 'Similar trusts.' })).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Trusts like Manchester University NHS Foundation Trust' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'How the groups were made' })).toBeInTheDocument();
    expect(screen.getByText(/No missing value is filled/)).toBeInTheDocument();
    expect(screen.getByRole('table', { name: /Nearest trusts to Manchester University/ })).toBeInTheDocument();
    expect(screen.getByRole('table', { name: /All funnel measures in the atlas index/ })).toBeInTheDocument();
    expect(screen.getAllByText(/9 of 10 acute trusts/).length).toBeGreaterThan(0);
    expect(screen.getByText(/Acute trusts left out for a missing value \(1\)/)).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Source: A&E waiting times and activity' }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('link', { name: /Manchester University NHS Foundation Trust/ }).length).toBeGreaterThan(0);
  });

  it('explains why a trust with a missing value is not in a group', async () => {
    renderWithProviders(<InsightsSimilarPage />, '/insights/similar?trust=R0B');
    expect(await screen.findByRole('heading', { name: /South Tyneside and Sunderland NHS Foundation Trust is not in a group/ })).toBeInTheDocument();
    expect(screen.getAllByText(/Emergency admissions per 1,000 A&E attendances/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/No missing value is filled/).length).toBeGreaterThan(0);
  });
});

describe('Insights system flow', () => {
  it('shows held national and system flow measures and names the gaps', async () => {
    renderWithProviders(<InsightsFlowPage />, '/insights/flow');
    expect(await screen.findByRole('heading', { name: 'Flow through hospital and the wider system.' })).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'The national path we can draw' })).toBeInTheDocument();
    expect(screen.getByText(/61,156 patients waited over 12 hours/)).toBeInTheDocument();
    expect(screen.getByText('A&E attendances')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Where the path breaks first: acute trusts' })).toBeInTheDocument();
    expect(screen.getByText('Front-door pressure')).toBeInTheDocument();
    expect(screen.getByText(/Universe: 10 acute trusts/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'NCTR bed days' })).toBeInTheDocument();
    expect(screen.getByText('986,859 bed days')).toBeInTheDocument();
    expect(screen.getByText(/221,591 hours lost/)).toBeInTheDocument();
    expect(screen.getByText(/26.8%/)).toBeInTheDocument();
    expect(screen.getByText(/2 trusts in the collection/)).toBeInTheDocument();
    expect(screen.getByText(/£184,871,586/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'What this page cannot show' })).toBeInTheDocument();
    expect(screen.getByText(/Linked patient journey after discharge/)).toBeInTheDocument();
    expect(screen.getByText(/Temporary escalation spaces/)).toBeInTheDocument();
    expect(screen.getAllByText(/No public trust-level series for temporary escalation spaces/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/NHS England, Discharge Ready Date, October 2026/).length).toBeGreaterThan(0);
  });
});

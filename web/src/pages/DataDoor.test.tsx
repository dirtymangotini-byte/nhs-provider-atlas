import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ManifestPayload, NoFIndex, NoFPublishedIndex, SiteIndex, TrustDetail } from '../api/types';
import type { NhsPublicOverview } from '../api/nhs-public-types';
import {
  fetchBulkSummary,
  fetchDataDoorAliases,
  fetchDataDoorCatalog,
  fetchDataDoorMetric,
  fetchDataDoorProfile,
  fetchDataDoorProvidersIndex,
  fetchManifest,
  fetchNhsPublicOverview,
  fetchNoFIndex,
  fetchNoFPublishedIndex,
  fetchParents,
  fetchProvider,
  fetchProviderSearch,
  fetchSiteIndex,
  fetchTrust,
} from '../api/client';
import type {
  DataDoorCatalog,
  DataDoorMetricFile,
  DataDoorProfile,
  DataDoorSearchRow,
} from '../api/data-door-types';
import { DataComparePage } from './DataComparePage';
import { DataFindPage } from './DataFindPage';
import { DataHomePage } from './DataHomePage';
import { DataLeaguePage } from './DataLeaguePage';
import { DataMetricPage } from './DataMetricPage';
import { DataSourcesPage } from './DataSourcesPage';
import { EntryPage } from './EntryPage';

vi.mock('../api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/client')>();
  return {
    ...actual,
    fetchSiteIndex: vi.fn(),
    fetchNoFIndex: vi.fn(),
    fetchNoFPublishedIndex: vi.fn(),
    fetchNhsPublicOverview: vi.fn(),
    fetchManifest: vi.fn(),
    fetchTrust: vi.fn(),
    fetchProviderSearch: vi.fn(),
    fetchProvider: vi.fn(),
    fetchParents: vi.fn(),
    fetchDataDoorCatalog: vi.fn(),
    fetchDataDoorProfile: vi.fn(),
    fetchDataDoorMetric: vi.fn(),
    fetchDataDoorProvidersIndex: vi.fn(),
    fetchDataDoorAliases: vi.fn(),
    fetchBulkSummary: vi.fn(),
  };
});

const measureDefs = [
  {
    key: 'ae_4h',
    label: 'A&E patients seen within 4 hours',
    short: 'A&E within 4 hours',
    unit: '%',
    higher_is_better: true,
    standard: 92,
    standard_label: null,
    months: 2,
    first: '2026-10',
    last: '2026-11',
  },
  {
    key: 'rtt_18_weeks',
    label: 'RTT pathways within 18 weeks',
    short: 'RTT 18 weeks',
    unit: '%',
    higher_is_better: true,
    standard: 92,
    standard_label: null,
    months: 2,
    first: '2026-10',
    last: '2026-11',
  },
  {
    key: 'cancer_62d',
    label: 'Cancer 62-day standard',
    short: 'Cancer 62-day',
    unit: '%',
    higher_is_better: true,
    standard: 85,
    standard_label: null,
    months: 2,
    first: '2026-10',
    last: '2026-11',
  },
  {
    key: 'diagnostics_6_weeks',
    label: 'Patients waiting 6+ weeks for diagnostics',
    short: 'Diag 6 weeks',
    unit: '%',
    higher_is_better: false,
    standard: null,
    standard_label: null,
    months: 2,
    first: '2026-10',
    last: '2026-11',
  },
  {
    key: 'beds_occupancy',
    label: 'Beds occupied as a share of beds available',
    short: 'Beds occupied',
    unit: '%',
    higher_is_better: false,
    standard: null,
    standard_label: null,
    months: 2,
    first: '2026-10',
    last: '2026-11',
  },
  {
    key: 'delayed_share',
    label: 'Patients discharged late, as a share',
    short: 'Delayed discharge share',
    unit: '%',
    higher_is_better: false,
    standard: null,
    standard_label: null,
    months: 2,
    first: '2026-10',
    last: '2026-11',
  },
];

const trustFixtures = [
  { code: 'R0A', name: 'Manchester University NHS Foundation Trust', type: 'acute', label: 'Acute', region: 'North West' },
  { code: 'R1H', name: 'Barts Health NHS Trust', type: 'acute', label: 'Acute', region: 'London' },
  { code: 'R0B', name: 'South Tyneside and Sunderland NHS Foundation Trust', type: 'acute', label: 'Acute', region: 'North East and Yorkshire' },
  { code: 'G6V2S', name: 'North London NHS Foundation Trust', type: 'mental_health_community', label: 'Mental health and community', region: 'London' },
];

function trustSummary(item: (typeof trustFixtures)[number]) {
  return {
    code: item.code,
    name: item.name,
    rating: null,
    type: 'nhs_trust',
    provider_type: item.type,
    provider_type_label: item.label,
    provider_subtype: null,
    town: 'Town',
    postcode: 'M1 1AA',
    lat: null,
    lon: null,
    region: item.region,
    icb: 'QPM',
    icb_name: 'NHS Example ICB',
    ae_4h: null,
    site_count: 1,
  };
}

const indexFixture = {
  generated: '2026-12-12',
  trust_count: 4,
  first_period: '2025-04',
  last_period: '2026-11',
  measures: measureDefs,
  standards: [],
  sites: {},
  coverage: { parsed_areas: 1, total_areas: 1, note: '' },
  datasets: [],
  movers: [],
  trusts: trustFixtures.map(trustSummary),
  funnels: measureDefs.map((measure) => ({
    key: measure.key,
    label: measure.label,
    unit: measure.unit,
    higher_is_better: measure.higher_is_better,
    average: 70,
    points: [
      { code: 'R0A', value: measure.key === 'ae_4h' ? 69.3 : 60 },
      { code: 'R1H', value: measure.key === 'ae_4h' ? 75.0 : 70 },
      { code: 'R0B', value: measure.key === 'ae_4h' ? 80.0 : 80 },
    ],
  })),
  pressure: {
    period: '2026-11',
    note: 'Monthly pressure score.',
    rules: [],
    trusts: [
      { code: 'R0A', name: 'Manchester University NHS Foundation Trust', score: 7, max: 16, provider_type: 'acute', provider_type_label: 'Acute', ranked: 2, of: 3, region: 'North West' },
      { code: 'R1H', name: 'Barts Health NHS Trust', score: 9, max: 16, provider_type: 'acute', provider_type_label: 'Acute', ranked: 1, of: 3, region: 'London' },
      { code: 'R0B', name: 'South Tyneside and Sunderland NHS Foundation Trust', score: 5, max: 16, provider_type: 'acute', provider_type_label: 'Acute', ranked: 3, of: 3, region: 'North East and Yorkshire' },
    ],
  },
} as unknown as SiteIndex;

const manifestFixture = {
  schema: 'test',
  atlas: { version: '1.21.0', commit: 'test', build_id: 'test', built_at: '2026-12-17T00:00:00Z' },
  summary: { datasets: 1, metrics: 6, files: 0, json_files: 0, csv_files: 0 },
  note: '',
  datasets: [],
  files: [],
  metrics: measureDefs.map((measure) => ({
    id: measure.key,
    name: measure.label,
    unit: measure.unit,
    numerator: measure.label,
    denominator: '',
    source_publication: measure.key === 'ae_4h' ? 'A&E waiting times and activity' : `${measure.label} publication`,
    source_url: `https://example.test/${measure.key}`,
    period: '2026-11',
    fetched_at: '2026-12-17T00:00:00Z',
    transform: '',
    suppression: '',
    atlas: { version: '1.21.0', commit: 'test', build_id: 'test', built_at: '2026-12-17T00:00:00Z' },
    manifest_entry: `data/downloads/${measure.key}.csv`,
  })),
} as unknown as ManifestPayload;

function trustDetail(item: (typeof trustFixtures)[number]): TrustDetail {
  return {
    code: item.code,
    name: item.name,
    type: 'nhs_trust',
    provider_type: item.type,
    provider_type_label: item.label,
    sector: 'NHS',
    rating: null,
    rating_date: null,
    cqc_url: null,
    address: [],
    town: 'Town',
    postcode: 'M1 1AA',
    region: item.region,
    status: 'active',
    lat: null,
    lon: null,
    has_published_measures: true,
    measures: measureDefs.map((measure) => ({
      ...measure,
      values: [
        ['2026-10', measure.key === 'ae_4h' ? 70.4 : 61],
        ['2026-11', measure.key === 'ae_4h' ? (item.code === 'R0A' ? 69.3 : 75.0) : 60],
      ],
      latest: measure.key === 'ae_4h' ? (item.code === 'R0A' ? 69.3 : 75.0) : 60,
      previous: 70.4,
      change: -1.1,
      direction: 'worsening',
    })),
    comparable: [],
    standards: [],
    pressure:
      item.code === 'R0A'
        ? {
            score: 7,
            max: 16,
            ranked: 2,
            of: 3,
            period: '2026-11',
            band: 'moderate pressure',
            parts: [
              {
                key: 'ae_4h',
                label: 'A&E seen within 4 hours',
                value: 69.3,
                unit: '%',
                score: 4,
                points: 4,
                rule: 'under 80%',
                source: 'NHS standard: 92% within 4 hours',
                period: '2026-11',
              },
            ],
          }
        : undefined,
  } as unknown as TrustDetail;
}

const noMeasuresDetail = {
  ...trustDetail(trustFixtures[3]),
  has_published_measures: false,
  no_measures_note:
    'No measure in the series this atlas holds is published for this provider. It does not show a zero or a rank.',
  measures: [],
  pressure: undefined,
  not_held: [{ key: 'ae_4h', label: 'A&E', why: 'Not published for this trust type.' }],
} as unknown as TrustDetail;

const nofFixture = {
  generated: '2026-12-12',
  year: '2026/27',
  standard_year: '2025/26',
  principle: 'This is triage, not proof.',
  domains: [],
  rules: {},
  metrics: [],
  coverage: {
    registry: 112,
    nof: 86,
    local: 26,
    scoring: 77,
    contextual: 35,
    nof_held: 11,
    nof_missing: 75,
    scored_metrics: 13,
    with_rule: 13,
    with_boundary: 12,
    trusts_scored: 3,
    trusts: 4,
  },
  boundaries: {
    average_mean: 2.34,
    average_sd: 0.43,
    thresholds: [
      { segment: 1, below: 1.94 },
      { segment: 2, from: 1.94, to: 2.33 },
      { segment: 3, from: 2.34, to: 2.77 },
      { segment: 4, above: 2.77 },
    ],
    method: 'Fixed 2026/27 thresholds from the 2025/26 mean and standard deviation.',
    source: 'NHS England, NHS Oversight Framework 2026/27 – methodology manual',
    source_url: 'https://example.test/nof-method',
  },
  financial_override: {
    applied: false,
    cap: 3,
    data_held: true,
    tests: [],
    rule: 'A yes to any test caps a provisional segment at 3.',
    source: 'NHS England, NHS Oversight Framework 2026/27 – methodology manual',
    source_url: 'https://example.test/nof-method',
  },
  gaps: [],
  trusts: [
    { code: 'R0A', name: 'Manchester University NHS Foundation Trust', average: 2.61, segment: 2, scored_metrics: 5, near_boundary: false },
    { code: 'R1H', name: 'Barts Health NHS Trust', average: 2.7, segment: 3, scored_metrics: 5, near_boundary: true },
    { code: 'R0B', name: 'South Tyneside and Sunderland NHS Foundation Trust', average: 2.2, segment: 1, scored_metrics: 4, near_boundary: false },
    { code: 'G6V2S', name: 'North London NHS Foundation Trust', average: null, segment: 3, scored_metrics: 0, near_boundary: false },
  ],
} as unknown as NoFIndex;

const overviewFixture = {
  generated: '2026-12-17T00:00:00Z',
  manifest: {
    name: 'nhs-public-data',
    version: 1,
    run_date: '2026-12-17T15:11:43Z',
    license: 'MIT',
    repo_url: 'https://example.test/repo',
    manifest_url: 'https://example.test/manifest.json',
    report_url: 'https://example.test/report.json',
    dataset_format: 'Parquet',
    raw_format: 'Original files',
    dataset_sha256: '7728587af75a564aef5d07d8da37b29b1ad5e81a5fdba51fff1fffbeeeb829c0',
    dataset_bytes: 566654830,
    dataset_file_count: 473,
    raw_file_count: 386,
    rows: 193034280,
    source_count: 7,
  },
  sources: [
    {
      key: 'nhs-england',
      label: 'NHS England',
      long_name: 'NHS England',
      status: 'ok',
      rows: 17499385,
      datasets: 101,
      notes: [],
      error: null,
      latest_period: '2026-12-17',
      oldest_period: '2012-13 Q4',
      last_fetch: '2026-12-17T13:56:56Z',
    },
    {
      key: 'nhs-digital',
      label: 'NHS Digital',
      long_name: 'NHS Digital',
      status: 'ok',
      rows: 167050768,
      datasets: 137,
      notes: ['No source row cap and no per-file row cap.'],
      error: null,
      latest_period: '2026-11-30',
      oldest_period: '2007-2017',
      last_fetch: '2026-12-17T14:32:01Z',
    },
  ],
  datasets: [{ source: 'nhs-england' }, { source: 'nhs-digital' }],
  gaps: [],
  joins: {
    trust_directory: 4,
    hcai: { source: 'ukhsa', area: 'healthcare-associated-infections', rows_with_trust_code: 1, codes_in_data: 1, matched: 1, unmatched: [], method: '', note: '' },
    hospital_prescribing: { source: 'nhsbsa', area: 'hospital-prescribing', codes_in_data: 1, matched: 1, unmatched: [], method: '', note: '' },
    no_trust_join: [],
  },
  totals: {
    datasets: 435,
    datasets_ok: 428,
    datasets_with_rows: 428,
    trusts_in_atlas: 4,
    source_rows: {},
  },
  report_summary: {
    datasets_total: 435,
    datasets_ok: 428,
    datasets_not_ok: 7,
    files_total: 386,
    files_downloaded: 22,
    files_cached: 317,
    files_failed: 0,
    files_blocked: 0,
    files_capped: 0,
    files_empty: 4,
    files_skipped_oversize: 0,
    files_skipped_no_period: 273,
    requests_made: 605,
    gaps_total: 21529629,
    sources_capped: 0,
    gaps_top: [],
  },
  source_labels: {},
  source_long_names: {},
} as unknown as NhsPublicOverview;


const catalogFixture: DataDoorCatalog = {
  generated: '2026-12-18',
  themes: [
    { key: 'Urgent and emergency care', label: 'Urgent and emergency care', metric_count: 1 },
    { key: 'Beds and discharge', label: 'Beds and discharge', metric_count: 1 },
    { key: 'CQC ratings', label: 'CQC ratings', metric_count: 1 },
    { key: 'GP quality and outcomes (QOF)', label: 'GP quality and outcomes (QOF)', metric_count: 1 },
  ],
  metrics: [
    {
      id: 'ae_4h',
      label: 'A&E patients seen within 4 hours',
      theme: 'Urgent and emergency care',
      unit: '%',
      source: 'A&E waiting times and activity',
      source_url: 'https://example.test/ae',
      fetched_at: '2026-12-17T19:51:36Z',
      higher_is_better: true,
      value_type: 'number',
      note: null,
      component: null,
      file: 'ae-4h',
      provider_count: 3,
      missing_count: 1,
      applicable_types: ['acute_trust', 'icb'],
    },
    {
      id: 'beds_occupancy',
      label: 'Beds occupied as a share of beds available',
      theme: 'Beds and discharge',
      unit: '%',
      source: 'NHS England beds and discharges',
      source_url: 'https://example.test/beds',
      fetched_at: '2026-12-17T16:00:00Z',
      higher_is_better: false,
      value_type: 'number',
      note: null,
      component: null,
      file: 'beds-occupancy',
      provider_count: 2,
      missing_count: 1,
      applicable_types: ['acute_trust'],
    },
    {
      id: 'cqc_overall',
      label: 'CQC overall rating',
      theme: 'CQC ratings',
      unit: '',
      source: 'Care Quality Commission ratings',
      source_url: 'https://example.test/cqc',
      fetched_at: '2026-12-15T22:42:36Z',
      higher_is_better: null,
      value_type: 'text',
      note: null,
      component: null,
      file: 'cqc-overall',
      provider_count: 1,
      missing_count: 1,
      applicable_types: ['care_home'],
    },
    {
      id: 'qof_register',
      label: 'QOF register size',
      theme: 'GP quality and outcomes (QOF)',
      unit: 'patients',
      source: 'NHS Digital, Quality and Outcomes Framework 2025/26',
      source_url: 'https://example.test/qof',
      fetched_at: '2026-12-16T02:42:59Z',
      higher_is_better: null,
      value_type: 'number',
      note: null,
      component: null,
      file: 'qof-register',
      provider_count: 1,
      missing_count: 0,
      applicable_types: ['gp_practice'],
    },
  ],
  provider_types: [
    { key: 'acute_trust', label: 'Acute trust', directory_count: 118 },
    { key: 'icb', label: 'Integrated care board (ICB)', directory_count: 36 },
    { key: 'care_home', label: 'Care home', directory_count: 40657 },
    { key: 'gp_practice', label: 'GP practice', directory_count: 26903 },
  ],
  directory: { total: 10, trusts: 2, profile_count: 5 },
  note: '',
};

const profileFixtures: Record<string, DataDoorProfile> = {
  'trust-R0A': {
    key: 'trust-R0A',
    n: 'Manchester University NHS Foundation Trust',
    t: 'acute_trust',
    tl: 'Acute trust',
    c: 'R0A',
    r: 'North West',
    p: 'M13 9WL',
    m: {
      ae_4h: [['2026-10', 70.4], ['2026-11', 69.3]],
      beds_occupancy: [['2026-11', 90.1]],
    },
  },
  'trust-R1H': {
    key: 'trust-R1H',
    n: 'Barts Health NHS Trust',
    t: 'acute_trust',
    tl: 'Acute trust',
    c: 'R1H',
    r: 'London',
    p: 'E1 1BB',
    m: {
      ae_4h: [['2026-10', 77.0], ['2026-11', 75.0]],
      beds_occupancy: [['2026-10', 88.0]],
    },
  },
  'trust-G6V2S': {
    key: 'trust-G6V2S',
    n: 'North London NHS Foundation Trust',
    t: 'mental_health_community_trust',
    tl: 'Mental health and community trust',
    c: 'G6V2S',
    r: 'London',
    p: 'NW1 0PE',
    m: {},
  },
  'trust-R0B': {
    key: 'trust-R0B',
    n: 'South Tyneside and Sunderland NHS Foundation Trust',
    t: 'acute_trust',
    tl: 'Acute trust',
    c: 'R0B',
    r: 'North East and Yorkshire',
    p: 'SR4 7TP',
    m: { ae_4h: [['2026-11', 80.0]] },
  },
  'icb-QPM': {
    key: 'icb-QPM',
    n: 'NHS Example Integrated Care Board',
    t: 'icb',
    tl: 'Integrated care board (ICB)',
    c: 'QPM',
    r: 'Midlands',
    p: null,
    m: { ae_4h: [['2026-11', 73.8]] },
  },
  'p-99': {
    key: 'p-99',
    n: 'Example Care Home',
    t: 'care_home',
    tl: 'Care home',
    c: null,
    r: 'South East',
    p: 'RG1 1AA',
    m: { cqc_overall: [['2026-12-01', 'Good']] },
  },
  'gp-F86022': {
    key: 'gp-F86022',
    n: 'Example GP Practice',
    t: 'gp_practice',
    tl: 'GP practice',
    c: 'F86022',
    r: null,
    p: null,
    m: { qof_register: [['2025-26', 1000]] },
  },
};

const searchIndexFixture: DataDoorSearchRow[] = [
  { key: 'trust-R0A', name: 'Manchester University NHS Foundation Trust', type: 'acute_trust', type_label: 'Acute trust', region: 'North West', postcode: 'M13 9WL', code: 'R0A', has_data: true },
  { key: 'trust-R1H', name: 'Barts Health NHS Trust', type: 'acute_trust', type_label: 'Acute trust', region: 'London', postcode: 'E1 1BB', code: 'R1H', has_data: true },
  { key: 'trust-R0B', name: 'South Tyneside and Sunderland NHS Foundation Trust', type: 'acute_trust', type_label: 'Acute trust', region: 'North East and Yorkshire', postcode: 'SR4 7TP', code: 'R0B', has_data: true },
  { key: 'icb-QPM', name: 'NHS Example Integrated Care Board', type: 'icb', type_label: 'Integrated care board (ICB)', region: 'Midlands', postcode: null, code: 'QPM', has_data: true },
  { key: 'p-99', name: 'Example Care Home', type: 'care_home', type_label: 'Care home', region: 'South East', postcode: 'RG1 1AA', code: null, has_data: true },
  { key: 'gp-F86022', name: 'Example GP Practice', type: 'gp_practice', type_label: 'GP practice', region: null, postcode: null, code: 'F86022', has_data: true },
];

const aeMetricFixture: DataDoorMetricFile = {
  id: 'ae_4h',
  has: [
    ['trust-R0A', 'Manchester University NHS Foundation Trust', 'Acute trust', 69.3, '2026-11'],
    ['trust-R1H', 'Barts Health NHS Trust', 'Acute trust', 75.0, '2026-11'],
    ['icb-QPM', 'NHS Example Integrated Care Board', 'Integrated care board (ICB)', 73.8, '2026-11'],
  ],
  missing: [['trust-RVN', 'Avon and Wiltshire Mental Health Partnership NHS Trust', 'Mental health and community trust']],
  has_count: 3,
  missing_count: 1,
  has_by_type: { acute_trust: 2, icb: 1 },
  missing_by_type: { mental_health_community_trust: 1 },
  applicable_types: ['acute_trust', 'icb', 'mental_health_community_trust'],
};

function cleanupForTest() {
  cleanup();
}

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
  vi.mocked(fetchNoFIndex).mockResolvedValue(nofFixture);
  vi.mocked(fetchNoFPublishedIndex).mockResolvedValue({
    quarters: [{ label: 'Q2 2026/27', published: '2026-12-15' }],
  } as unknown as NoFPublishedIndex);
  vi.mocked(fetchNhsPublicOverview).mockResolvedValue(overviewFixture);
  vi.mocked(fetchManifest).mockResolvedValue(manifestFixture);
  vi.mocked(fetchProviderSearch).mockResolvedValue([]);
  vi.mocked(fetchParents).mockResolvedValue({});
  vi.mocked(fetchProvider).mockRejectedValue(new Error('not found'));
  vi.mocked(fetchTrust).mockImplementation((code: string) => {
    if (code === 'G6V2S') return Promise.resolve(noMeasuresDetail);
    const item = trustFixtures.find((trust) => trust.code === code);
    return item ? Promise.resolve(trustDetail(item)) : Promise.reject(new Error(`No trust ${code}`));
  });
  vi.mocked(fetchDataDoorCatalog).mockResolvedValue(catalogFixture);
  vi.mocked(fetchDataDoorProfile).mockImplementation((key: string) =>
    Promise.resolve(profileFixtures[key] ?? null),
  );
  vi.mocked(fetchDataDoorMetric).mockResolvedValue(aeMetricFixture);
  vi.mocked(fetchDataDoorProvidersIndex).mockResolvedValue(searchIndexFixture);
  vi.mocked(fetchDataDoorAliases).mockResolvedValue({});
  vi.mocked(fetchBulkSummary).mockResolvedValue(
    JSON.parse(readFileSync(resolve(process.cwd(), '../samples/public/data/bulk/summary.json'), 'utf8')),
  );
});

describe('two front doors and the Data door', () => {
  it('the root entry screen offers the Data and Insights doors', async () => {
    renderWithProviders(<EntryPage />);
    expect(screen.getByRole('heading', { level: 1, name: 'Two doors into NHS provider data.' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Metrics and rankings' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Analysis and patterns' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Enter the Data door/ })).toHaveAttribute('href', '/data');
    expect(screen.getByRole('link', { name: /Enter the Insights door/ })).toHaveAttribute('href', '/insights');
    expect(screen.getByRole('link', { name: /Find the path for your role/ })).toHaveAttribute('href', '/hub');
    expect(screen.getByRole('link', { name: /Find my provider/ })).toHaveAttribute('href', '/data/find');
    expect(screen.getByRole('link', { name: /What is near a postcode\?/ })).toHaveAttribute('href', '/postcode');
    expect(screen.getByRole('link', { name: /About this project/ })).toHaveAttribute('href', '/about');
    expect(screen.getByRole('region', { name: 'Latest data' })).toBeInTheDocument();
    expect(await screen.findByText('Q2 2026/27 · published 15 Dec 2026')).toBeInTheDocument();
    expect(screen.getByText('Generated 12 Dec 2026')).toBeInTheDocument();
    expect(screen.getByText('November 2026')).toBeInTheDocument();
  });

  it('the Data home shows gateway tiles with real counts and stated gaps', async () => {
    renderWithProviders(<DataHomePage />);
    expect(screen.getByRole('heading', { level: 1, name: 'Provider metrics and rankings.' })).toBeInTheDocument();
    expect(await screen.findByText(/6 measures · periods 2025-04 to 2026-11/)).toBeInTheDocument();
    expect(await screen.findByText('3 of 4')).toBeInTheDocument();
    expect(await screen.findByText('5 profiles · 4 metrics · 4 provider types')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Find my provider/ })).toHaveAttribute('href', '/data/find');
    expect(screen.getByRole('heading', { name: 'Compare providers' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Compare providers/ })).toHaveAttribute('href', '/data/compare');
    expect(screen.getByRole('heading', { name: 'One metric across every provider' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /One metric across every provider/ })).toHaveAttribute('href', '/data/metric');
    expect(screen.getByRole('link', { name: /League table & oversight/ })).toHaveAttribute('href', '/data/league');
    expect(screen.getByRole('link', { name: /Open workforce & activity/ })).toHaveAttribute('href', '/workforce');
    expect(screen.getByRole('link', { name: /Open the source list/ })).toHaveAttribute('href', '/data/sources');
    expect(screen.getByRole('link', { name: /Open bulk data summary/ })).toHaveAttribute('href', '/data/bulk');
    expect(await screen.findByText('5,307,022,696')).toBeInTheDocument();
    expect(screen.getByText(/A missing value is shown as not held, never as zero/)).toBeInTheDocument();
  });

  it('Find my provider shows every metric and period for a legacy trust link', async () => {
    renderWithProviders(<DataFindPage />, '/data/find?trust=R0A');
    expect(await screen.findByRole('heading', { level: 2, name: 'Manchester University NHS Foundation Trust' })).toBeInTheDocument();
    expect(screen.getByText('Acute trust · R0A · North West · M13 9WL')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Urgent and emergency care' })).toBeInTheDocument();
    const table = screen.getByRole('table', { name: /Metrics for Manchester University NHS Foundation Trust in Urgent and emergency care/ });
    expect(within(table).getByText('69.3%')).toBeInTheDocument();
    expect(within(table).getByText('70.4%')).toBeInTheDocument();
    expect(within(table).getByText('2026-10')).toBeInTheDocument();
    expect(within(table).getAllByText('2026-11').length).toBeGreaterThan(0);
    expect(within(table).getAllByRole('link', { name: /A&E waiting times and activity/ })[0]).toHaveAttribute('href', 'https://example.test/ae');
    expect(within(table).getAllByText(/fetched 17 December 2026/).length).toBeGreaterThan(0);
    expect(screen.getByText(/no metric in this build is held for this provider in these themes/).closest('p')).toHaveTextContent('CQC ratings');
    expect(screen.getByRole('link', { name: /Compare this provider/ })).toHaveAttribute('href', '/data/compare?codes=trust-R0A');
  });

  it('Find my provider shows an ICB profile as well as trusts, with every period and an honest gap note', async () => {
    renderWithProviders(<DataFindPage />, '/data/find?provider=icb-QPM');
    expect(await screen.findByRole('heading', { level: 2, name: 'NHS Example Integrated Care Board' })).toBeInTheDocument();
    expect(screen.getByText(/Integrated care board \(ICB\) · QPM · Midlands/)).toBeInTheDocument();
    const table = screen.getByRole('table', { name: /Metrics for NHS Example Integrated Care Board in Urgent and emergency care/ });
    expect(within(table).getByText('73.8%')).toBeInTheDocument();
    expect(within(table).getByText('2026-11')).toBeInTheDocument();
    const gaps = screen.getByText(/no metric in this build is held for this provider in these themes/).closest('p');
    expect(gaps).toHaveTextContent('Beds and discharge');
    expect(gaps).toHaveTextContent('CQC ratings');
    expect(gaps).toHaveTextContent('GP quality and outcomes (QOF)');
  });

  it('Find my provider shows a CQC provider profile and states when no metric is held', async () => {
    renderWithProviders(<DataFindPage />, '/data/find?provider=p-99');
    expect(await screen.findByRole('heading', { level: 2, name: 'Example Care Home' })).toBeInTheDocument();
    expect(screen.getByRole('table', { name: /Metrics for Example Care Home in CQC ratings/ })).toBeInTheDocument();
    expect(screen.getByText('Good')).toBeInTheDocument();

    cleanupForTest();
    renderWithProviders(<DataFindPage />, '/data/find?provider=trust-G6V2S');
    expect(await screen.findByRole('heading', { level: 2, name: 'North London NHS Foundation Trust' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'No metric is held for this provider in this build.' })).toBeInTheDocument();
    expect(screen.getByText(/no metric, period, value or source/)).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('Find my provider searches all provider types from the data-door index', async () => {
    renderWithProviders(<DataFindPage />, '/data/find');
    const input = screen.getByLabelText(/Search by provider name/);
    fireEvent.change(input, { target: { value: 'QPM' } });
    const result = await screen.findByRole('button', { name: /NHS Example Integrated Care Board/ });
    expect(within(result).getByText(/Integrated care board \(ICB\).*QPM.*data held/)).toBeInTheDocument();
    fireEvent.click(result);
    expect(await screen.findByRole('heading', { level: 2, name: 'NHS Example Integrated Care Board' })).toBeInTheDocument();
  });

  it('Compare providers defaults to like-for-like metrics and flags rows that are not like-for-like', async () => {
    renderWithProviders(<DataComparePage />, '/data/compare?codes=R0A,R1H&type=acute');
    expect(await screen.findByRole('heading', { level: 1, name: 'Compare any providers.' })).toBeInTheDocument();
    const table = await screen.findByRole('table', { name: /Metric comparison for 2 selected providers/ });
    expect(within(table).getByRole('link', { name: 'Manchester University NHS Foundation Trust' })).toBeInTheDocument();
    expect(within(table).getByRole('link', { name: 'Barts Health NHS Trust' })).toBeInTheDocument();
    expect(within(table).getByText('69.3%')).toBeInTheDocument();
    expect(within(table).getByText('75.0%')).toBeInTheDocument();
    expect(within(table).getAllByText('2026-11').length).toBeGreaterThan(0);
    expect(within(table).getAllByText('Like-for-like').length).toBeGreaterThan(0);
    expect(within(table).queryByText('Beds occupied as a share of beds available')).not.toBeInTheDocument();
    expect(screen.getByText('Selected providers (2 of 8)')).toBeInTheDocument();
    expect(await screen.findByText(/Showing 2 of 2 metrics held for this selection; 1 selected for the table/)).toBeInTheDocument();

    const beds = screen.getByRole('checkbox', { name: /Beds occupied as a share of beds available/ });
    fireEvent.click(beds);
    expect(await within(table).findByText('Beds occupied as a share of beds available')).toBeInTheDocument();
    expect(within(table).getByText('90.1%')).toBeInTheDocument();
    expect(within(table).getByText('88.0%')).toBeInTheDocument();
    expect(screen.getByText(/1 of 2 shown metrics are not like-for-like/)).toBeInTheDocument();
    expect(within(table).getAllByText('Not like-for-like').length).toBeGreaterThan(0);
  });

  it('Compare providers warns plainly when provider types are mixed', async () => {
    renderWithProviders(<DataComparePage />, '/data/compare?codes=trust-R0A,icb-QPM');
    const warning = await screen.findByText(/Mixed provider types\./);
    expect(warning.closest('p')?.textContent).toContain('Acute trust, Integrated care board (ICB)');
    const table = await screen.findByRole('table', { name: /Metric comparison for 2 selected providers/ });
    expect(within(table).getByText('69.3%')).toBeInTheDocument();
    expect(within(table).getByText('73.8%')).toBeInTheDocument();
    expect(screen.getByText(/Showing 2 of 2 metrics held for this selection; 1 selected for the table/)).toBeInTheDocument();
  });

  it('Compare providers can search and add any provider type', async () => {
    renderWithProviders(<DataComparePage />, '/data/compare');
    expect(screen.getByRole('heading', { name: 'No providers selected yet.' })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Search providers'), { target: { value: 'R0B' } });
    const result = await screen.findByRole('checkbox', { name: /South Tyneside and Sunderland/ });
    fireEvent.click(result);
    expect(await screen.findByText('Selected providers (1 of 8)')).toBeInTheDocument();
    const table = await screen.findByRole('table', { name: /Metric comparison for 1 selected provider/ });
    expect(within(table).getByRole('link', { name: 'South Tyneside and Sunderland NHS Foundation Trust' })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Search providers'), { target: { value: 'QPM' } });
    const icb = await screen.findByRole('checkbox', { name: /NHS Example Integrated Care Board/ });
    fireEvent.click(icb);
    expect(await screen.findByText('Selected providers (2 of 8)')).toBeInTheDocument();
    expect(await screen.findByText(/Mixed provider types\./)).toBeInTheDocument();
  });

  it('One metric across every provider lets the user filter metrics, rank providers and see who is missing', async () => {
    renderWithProviders(<DataMetricPage />, '/data/metric');
    expect(await screen.findByRole('heading', { level: 1, name: 'One metric across every provider.' })).toBeInTheDocument();
    expect(await screen.findByText(/4 of 4 curated measures shown across 4 question groups/)).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /A&E patients seen within 4 hours · 3 providers/ })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /CQC overall rating · 1 providers/ })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Search metrics'), { target: { value: 'CQC' } });
    expect(await screen.findByText(/1 of 4 curated measures shown across 1 question group/)).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /A&E patients seen within 4 hours/ })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Search metrics'), { target: { value: '' } });

    fireEvent.change(screen.getByLabelText('Metric'), { target: { value: 'ae_4h' } });
    expect(await screen.findByRole('heading', { level: 2, name: 'A&E patients seen within 4 hours' })).toBeInTheDocument();
    const table = await screen.findByRole('table', { name: 'Providers with data for A&E patients seen within 4 hours' });
    const rows = within(table).getAllByRole('row');
    expect(rows[1]).toHaveTextContent('Barts Health NHS Trust');
    expect(rows[1]).toHaveTextContent('75.0%');
    expect(rows[1]).toHaveTextContent('2026-11');
    expect(within(table).getAllByRole('link', { name: /A&E waiting times and activity/ }).length).toBe(3);
    expect(within(table).getByRole('link', { name: 'Manchester University NHS Foundation Trust' })).toHaveAttribute('href', '/data/find?provider=trust-R0A');
    const summary = screen.getByRole('region', { name: 'Metric coverage' });
    expect(within(summary).getByText('Providers with data').previousElementSibling).toHaveTextContent('3');
    expect(within(summary).getByText('Providers without data').previousElementSibling).toHaveTextContent('1');

    const missingTable = screen.getByRole('table', { name: 'Providers without data for A&E patients seen within 4 hours' });
    expect(within(missingTable).getByRole('link', { name: 'Avon and Wiltshire Mental Health Partnership NHS Trust' })).toHaveAttribute('href', '/data/find?provider=trust-RVN');
    expect(screen.getByText(/1 providers of the covered types have no value for this metric/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Sort providers'), { target: { value: 'value-asc' } });
    const ascRows = within(table).getAllByRole('row');
    expect(ascRows[1]).toHaveTextContent('Manchester University NHS Foundation Trust');
    expect(ascRows[1]).toHaveTextContent('69.3%');
  });

  it('League table shows segment counts by provider type and filters the league table', async () => {
    renderWithProviders(<DataLeaguePage />);
    expect(screen.getByRole('heading', { level: 1, name: 'League table and oversight.' })).toBeInTheDocument();
    const segmentTable = await screen.findByRole('table', { name: /Trusts by published NOF segment and provider type/ });
    expect(within(segmentTable).getByRole('columnheader', { name: 'Acute' })).toBeInTheDocument();
    expect(within(segmentTable).getByRole('columnheader', { name: 'Mental health and community' })).toBeInTheDocument();
    expect(within(segmentTable).getByText('Below 1.94')).toBeInTheDocument();
    expect(screen.getByText('Not scored')).toBeInTheDocument();
    expect(screen.getByText('Showing 4 of 4 trusts.')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Provider type'), { target: { value: 'acute' } });
    expect(screen.getByText('Showing 3 of 4 trusts.')).toBeInTheDocument();
    expect(screen.queryByText('North London NHS Foundation Trust')).not.toBeInTheDocument();
    expect(screen.getByText('Showing 3 of 4 trusts.')).toBeInTheDocument();
  });

  it('Sources lists published sources, rows and dataset counts with links', async () => {
    renderWithProviders(<DataSourcesPage />);
    expect(screen.getByRole('heading', { level: 1, name: 'Sources and dataset counts.' })).toBeInTheDocument();
    const table = await screen.findByRole('table', { name: /Source counts from the last nhs-public-data run/ });
    expect(screen.getByRole('link', { name: /Back to the Data door/ })).toHaveAttribute('href', '/data');
    expect(within(table).getByRole('link', { name: 'NHS England' })).toHaveAttribute('href', '/published/nhs-england');
    expect(within(table).getByRole('link', { name: 'NHS Digital' })).toHaveAttribute('href', '/published/nhs-digital');
    expect(within(table).getByText('17,499,385')).toBeInTheDocument();
    expect(within(table).getByText('167,050,768')).toBeInTheDocument();
    expect(within(table).getByText('101')).toBeInTheDocument();
    expect(within(table).getByText('137')).toBeInTheDocument();
    expect(within(table).getByText('No source row cap and no per-file row cap.')).toBeInTheDocument();
  });

});

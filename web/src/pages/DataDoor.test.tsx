import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ManifestPayload, NoFIndex, SiteIndex, TrustDetail } from '../api/types';
import type { NhsPublicOverview } from '../api/nhs-public-types';
import {
  fetchManifest,
  fetchNhsPublicOverview,
  fetchNoFIndex,
  fetchParents,
  fetchProvider,
  fetchProviderSearch,
  fetchSiteIndex,
  fetchTrust,
} from '../api/client';
import { DataComparePage } from './DataComparePage';
import { DataFindPage } from './DataFindPage';
import { DataHomePage } from './DataHomePage';
import { DataLeaguePage } from './DataLeaguePage';
import { DataSourcesPage } from './DataSourcesPage';
import { EntryPage } from './EntryPage';
import { InsightsStubPage } from './InsightsStubPage';

vi.mock('../api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/client')>();
  return {
    ...actual,
    fetchSiteIndex: vi.fn(),
    fetchNoFIndex: vi.fn(),
    fetchNhsPublicOverview: vi.fn(),
    fetchManifest: vi.fn(),
    fetchTrust: vi.fn(),
    fetchProviderSearch: vi.fn(),
    fetchProvider: vi.fn(),
    fetchParents: vi.fn(),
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
  atlas: { version: '1.20.0', commit: 'test', build_id: 'test', built_at: '2026-12-17T00:00:00Z' },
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
    atlas: { version: '1.20.0', commit: 'test', build_id: 'test', built_at: '2026-12-17T00:00:00Z' },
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
});

describe('two front doors and the Data door', () => {
  it('the root entry screen offers the Data and Insights doors', () => {
    renderWithProviders(<EntryPage />);
    expect(screen.getByRole('heading', { level: 1, name: 'Two doors into NHS provider data.' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Metrics and rankings' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Analysis and patterns' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Enter the Data door/ })).toHaveAttribute('href', '/data');
    expect(screen.getByRole('link', { name: /Preview the Insights door/ })).toHaveAttribute('href', '/insights');
    expect(screen.getByRole('link', { name: /Open the full atlas tools/ })).toHaveAttribute('href', '/hub');
  });

  it('the Data home shows gateway tiles with real counts and stated gaps', async () => {
    renderWithProviders(<DataHomePage />);
    expect(screen.getByRole('heading', { level: 1, name: 'Provider metrics and rankings.' })).toBeInTheDocument();
    expect(await screen.findByText(/6 measures · periods 2025-04 to 2026-11/)).toBeInTheDocument();
    expect(await screen.findByText('3 of 4')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Find my provider/ })).toHaveAttribute('href', '/data/find');
    expect(screen.getByRole('heading', { name: 'Acute provider performance comparison' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Compare providers/ })).toHaveAttribute('href', '/data/compare?type=acute');
    expect(screen.getByRole('link', { name: /League table & oversight/ })).toHaveAttribute('href', '/data/league');
    expect(screen.getByRole('link', { name: /Open workforce & activity/ })).toHaveAttribute('href', '/workforce');
    expect(screen.getByRole('link', { name: /Open the source list/ })).toHaveAttribute('href', '/data/sources');
    expect(screen.getByText(/A missing value is shown as not held, never as zero/)).toBeInTheDocument();
  });

  it('Find my provider shows a profile with latest value, period, source and rank', async () => {
    renderWithProviders(<DataFindPage />, '/data/find?trust=R0A');
    expect(await screen.findByRole('heading', { level: 2, name: 'Manchester University NHS Foundation Trust' })).toBeInTheDocument();
    expect(screen.getAllByText('69.3%').length).toBeGreaterThan(0);
    expect(screen.getAllByText('2026-11').length).toBeGreaterThan(0);
    expect(screen.getByText('7 of 16')).toBeInTheDocument();
    expect(screen.getByText('2 of 3')).toBeInTheDocument();
    expect(screen.getAllByText('Rank 1 of 3').length).toBeGreaterThan(0);
    expect(screen.getAllByRole('link', { name: /A&E waiting times and activity/ }).length).toBeGreaterThan(0);
    const keyTable = screen.getByRole('table', { name: /Key metrics for Manchester University/ });
    expect(within(keyTable).getByText('69.3%')).toBeInTheDocument();
    expect(within(keyTable).getAllByText('Rank 1 of 3').length).toBeGreaterThan(0);
  });

  it('Find my provider states when a trust has no published measure', async () => {
    renderWithProviders(<DataFindPage />, '/data/find?trust=G6V2S');
    expect(await screen.findByRole('heading', { level: 2, name: 'North London NHS Foundation Trust' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'No published measure is held for this trust.' })).toBeInTheDocument();
    expect(screen.getByText(/does not show a zero or a rank/)).toBeInTheDocument();
    expect(screen.queryByRole('table', { name: /Key metrics for North London/ })).not.toBeInTheDocument();
  });

  it('Compare providers shows key metrics side by side with period and rank', async () => {
    renderWithProviders(<DataComparePage />, '/data/compare?codes=R0A,R1H&type=acute');
    expect(await screen.findByRole('heading', { level: 1, name: 'Acute provider performance comparison' })).toBeInTheDocument();
    const table = await screen.findByRole('table', { name: /Key metrics for 2 selected providers/ });
    expect(within(table).getByRole('link', { name: 'Manchester University NHS Foundation Trust' })).toBeInTheDocument();
    expect(within(table).getByRole('link', { name: 'Barts Health NHS Trust' })).toBeInTheDocument();
    expect(await within(table).findByText('69.3%')).toBeInTheDocument();
    expect(within(table).getAllByText('Rank 1 of 3').length).toBeGreaterThan(0);
    expect(within(table).getAllByText('2026-11').length).toBeGreaterThan(0);
    expect(screen.getByText('Selected providers (2 of 8)')).toBeInTheDocument();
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

  it('the Insights door is a stub and shows no analysis or tables', () => {
    renderWithProviders(<InsightsStubPage />);
    expect(screen.getByRole('heading', { level: 1, name: 'Coming in the next piece.' })).toBeInTheDocument();
    expect(screen.getByText(/Nothing on this page is a finding/)).toBeInTheDocument();
    expect(screen.getByText(/No analysis is built yet/)).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Open the Data door/ })).toHaveAttribute('href', '/data');
  });
});

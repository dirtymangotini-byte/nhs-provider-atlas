import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  fetchDataDoorCatalog,
  fetchDataDoorLocations,
  fetchDataDoorMetric,
  fetchDataDoorProviderCatalog,
  fetchDataDoorProviderMetric,
  fetchDataDoorTrusts,
} from '../api/client';
import type {
  DataDoorCatalog,
  DataDoorMetricFile,
  DataDoorProviderCatalog,
  DataDoorSparseMetric,
  DataDoorTrustDirectory,
  DataDoorTrustRow,
} from '../api/data-door-types';
import type { MapMarker } from '../components/MapView';
import { DataMetricPage } from './DataMetricPage';

vi.mock('../api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/client')>();
  return {
    ...actual,
    fetchDataDoorCatalog: vi.fn(),
    fetchDataDoorLocations: vi.fn(),
    fetchDataDoorMetric: vi.fn(),
    fetchDataDoorProviderCatalog: vi.fn(),
    fetchDataDoorProviderMetric: vi.fn(),
    fetchDataDoorTrusts: vi.fn(),
  };
});

vi.mock('../components/MapView', () => ({
  MapView: ({ points }: { points: MapMarker[] }) => (
    <div role="region" aria-label="Mock metric map" data-testid="metric-map">
      {points.map((point) => (
        <div key={point.id} data-testid={`marker-${point.id}`} data-colour={point.fillColor ?? ''}>
          {point.name} {point.popupLines?.map((line) => `${line.label}:${line.value}`).join('|')}
        </div>
      ))}
    </div>
  ),
}));

const catalog: DataDoorCatalog = {
  generated: '2026-12-20',
  themes: [{ key: 'Urgent and emergency care', label: 'Urgent and emergency care', metric_count: 1 }],
  metrics: [
    {
      id: 'ae_4h',
      label: 'A&E patients seen within 4 hours',
      theme: 'Urgent and emergency care',
      unit: '%',
      source: 'A&E waiting times and activity',
      source_url: 'https://example.test/ae',
      fetched_at: '2026-12-18T00:00:00Z',
      higher_is_better: true,
      value_type: 'number',
      note: null,
      component: null,
      file: 'ae-4h',
      provider_count: 2,
      missing_count: 1,
      applicable_types: ['acute_trust'],
    },
  ],
  provider_types: [],
  directory: { total: 5, trusts: 5, profile_count: 5 },
  provider_table_metrics: 1,
  provider_tables: 1,
  note: '',
};

const providerCatalog: DataDoorProviderCatalog = {
  generated: '2026-12-20',
  theme: 'Published provider tables',
  tables: {
    'demo-table': {
      key: 'demo-table',
      title: 'Demo provider table',
      source: 'nhs-england',
      source_label: 'NHS England',
      area: 'demo-area',
      rule: 'Latest published value per trust; rows shown as published.',
      footnote: 'Source: Demo published table. No totals recalculated.',
      extract: 'Full extract of the published table, filtered to atlas trusts',
      unit_note: null,
      source_url: 'https://example.test/demo-table',
      fetched_at: '2026-12-18T22:05:08Z',
      period_first: '2026-10',
      period_last: '2026-11',
      datasets_in_table: 1,
      providers: 4,
      metrics_count: 1,
      points: 4,
      datasets: ['demo'],
    },
  },
  metrics: [
    {
      id: 'demo-table__wait',
      label: 'Demo waiting time',
      unit: 'minutes',
      table: 'demo-table',
      value_type: 'number',
      provider_count: 4,
      missing_count: 1,
      applicable_types: ['acute_trust', 'mental_health_community_trust'],
      shard: '001',
    },
  ],
  note: '',
};

const trustRows: DataDoorTrustRow[] = [
  ['trust-R0A', 'Manchester University NHS Foundation Trust', 'acute_trust', 'Acute trust', 'R0A', 'North West', 'M13 9WL', 'QOP', 'NHS Greater Manchester Integrated Care Board', 53.462452, -2.227709],
  ['trust-R1H', 'Barts Health NHS Trust', 'acute_trust', 'Acute trust', 'R1H', 'London', 'E1 1BB', 'QMF', 'NHS North East London Integrated Care Board', 51.517168, -0.056023],
  ['trust-R0B', 'South Tyneside and Sunderland NHS Foundation Trust', 'acute_trust', 'Acute trust', 'R0B', 'North East and Yorkshire', 'SR4 7TP', 'QHM', 'NHS North East And North Cumbria Integrated Care Board', 54.9, -1.4],
  ['trust-G6V2S', 'North London NHS Foundation Trust', 'mental_health_community_trust', 'Mental health and community trust', 'G6V2S', 'London', null, null, null, null, null],
  ['trust-TAD', 'Trust with no value', 'acute_trust', 'Acute trust', 'TAD', 'North East and Yorkshire', 'NE1 1AA', 'QHM', 'NHS North East And North Cumbria Integrated Care Board', null, null],
];

const trusts: DataDoorTrustDirectory = {
  generated: '2026-12-20',
  fields: [
    'key',
    'name',
    'type',
    'type_label',
    'code',
    'region',
    'postcode',
    'icb',
    'icb_name',
    'lat',
    'lon',
  ],
  rows: trustRows,
  note: '',
};

const demoMetric: DataDoorSparseMetric = {
  has: [
    ['trust-R0A', 20, '2026-11'],
    ['trust-R1H', 10, '2026-11'],
    ['trust-R0B', 10, '2026-11'],
    ['trust-G6V2S', 30, '2026-10'],
  ],
  applicable_types: ['acute_trust', 'mental_health_community_trust'],
};

const aeMetricFile: DataDoorMetricFile = {
  id: 'ae_4h',
  has: [
    ['trust-R0A', 'Manchester University NHS Foundation Trust', 'Acute trust', 69.3, '2026-11'],
    ['trust-R1H', 'Barts Health NHS Trust', 'Acute trust', 75.0, '2026-11'],
  ],
  missing: [['trust-TAD', 'Trust with no value', 'Acute trust']],
  has_count: 2,
  missing_count: 1,
  has_by_type: { acute_trust: 2 },
  missing_by_type: { acute_trust: 1 },
  applicable_types: ['acute_trust'],
};

function renderPage(entry = '/data/metric?metric=demo-table__wait') {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[entry]}>
        <DataMetricPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.mocked(fetchDataDoorCatalog).mockResolvedValue(catalog);
  vi.mocked(fetchDataDoorProviderCatalog).mockResolvedValue(providerCatalog);
  vi.mocked(fetchDataDoorMetric).mockResolvedValue(aeMetricFile);
  vi.mocked(fetchDataDoorProviderMetric).mockResolvedValue(demoMetric);
  vi.mocked(fetchDataDoorTrusts).mockResolvedValue(trusts);
  vi.mocked(fetchDataDoorLocations).mockResolvedValue({
    'trust-R0A': [53.462452, -2.227709, 'QOP', 'NHS Greater Manchester Integrated Care Board', 'North West'],
    'trust-R1H': [51.517168, -0.056023, 'QMF', 'NHS North East London Integrated Care Board', 'London'],
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('one metric ranking, map and breakdowns', () => {
  it('ranks provider-table metrics by value only with ties, missing providers, map and ICB/region aggregates', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { level: 2, name: 'Demo waiting time' })).toBeInTheDocument();
    const table = await screen.findByRole('table', { name: 'Providers with data for Demo waiting time' });
    const rows = within(table).getAllByRole('row');
    expect(rows[1]).toHaveTextContent('North London NHS Foundation Trust');
    expect(rows[1]).toHaveTextContent('30.0 min');
    expect(rows[1]).toHaveTextContent('2026-10');
    expect(rows[1]).toHaveTextContent('30');
    expect(rows[2]).toHaveTextContent('Manchester University NHS Foundation Trust');
    expect(rows[2]).toHaveTextContent('20.0 min');
    expect(rows[3]).toHaveTextContent('10.0 min');
    const tied = screen.getAllByText(/Tied at rank 3/);
    expect(tied).toHaveLength(2);
    expect(screen.getByText(/The source does not publish which direction is better/)).toBeInTheDocument();
    expect(screen.getByText(/Ordered by value only, highest value first/)).toBeInTheDocument();
    expect(screen.getAllByText(/Full extract/).length).toBeGreaterThan(0);

    // Missing providers are separate and never shown as zero.
    const missingTable = screen.getByRole('table', { name: 'Providers without data for Demo waiting time' });
    expect(within(missingTable).getByRole('link', { name: 'Trust with no value' })).toHaveAttribute(
      'href',
      '/data/find?provider=trust-TAD',
    );
    expect(screen.getByText(/1 providers of the covered types have no value/)).toBeInTheDocument();

    // Map markers carry colour, name, value, rank and period.
    const map = screen.getByTestId('metric-map');
    expect(within(map).getByTestId('marker-trust-R0A')).toHaveTextContent(/Value:20\.0 min/);
    expect(within(map).getByTestId('marker-trust-R0A')).toHaveTextContent(/Rank:2 of 4/);
    expect(within(map).getByTestId('marker-trust-R0A')).toHaveTextContent(/Period:2026-11/);
    expect(within(map).getByTestId('marker-trust-R0A').getAttribute('data-colour')).toMatch(/^#/);
    const legend = screen.getByRole('group', { name: /Map legend for Demo waiting time/ });
    expect(legend).toHaveTextContent(/Legend: Value \(minutes\)/);
    expect(legend).toHaveTextContent(/10\.0 min to 20\.0 min/);
    expect(legend).toHaveTextContent(/3 mapped/);

    // The provider without coordinates is listed as not mapped but stays in the ranking.
    const unmappedHeading = screen.getByRole('heading', { name: 'Providers not mapped (1)' });
    const unmapped = unmappedHeading.parentElement as HTMLElement;
    expect(within(unmapped).getByRole('link', { name: 'North London NHS Foundation Trust' })).toBeInTheDocument();
    expect(unmapped).toHaveTextContent(/not mapped: no postcode held in this build/);
    expect(unmapped).toHaveTextContent(/30\.0 min · 2026-10 · rank 1/);

    // ICB breakdown uses recorded membership, lists unplaced providers and labels small groups.
    const icbTable = screen.getByRole('table', { name: 'ICB breakdown for Demo waiting time' });
    const gmRow = within(icbTable).getByRole('row', { name: /NHS Greater Manchester Integrated Care Board/ });
    expect(gmRow).toHaveTextContent('1');
    expect(gmRow).toHaveTextContent('20.0 min');
    expect(gmRow).toHaveTextContent(/Too few providers \(under 5\)/);
    const icbSection = screen.getByRole('heading', { name: 'By integrated care board (ICB)' }).closest('section');
    expect(icbSection).toHaveTextContent(/median of their values/);
    expect(icbSection).toHaveTextContent(/No England total is recalculated/);
    expect(icbSection).toHaveTextContent(/Providers not placed in an ICB \(1\)/);
    expect(within(icbSection as HTMLElement).getAllByText('North London NHS Foundation Trust').length).toBeGreaterThan(0);

    // Region breakdown works from the recorded region when ICB membership is missing.
    const regionTable = screen.getByRole('table', { name: 'Region breakdown for Demo waiting time' });
    const londonRow = within(regionTable).getByRole('row', { name: /^London/ });
    expect(londonRow).toHaveTextContent('2');
    // 10 and 30 -> median 20.
    expect(londonRow).toHaveTextContent('20.0 min');
    expect(londonRow).toHaveTextContent('2026-10, 2026-11');
  });

  it('adds and removes providers for Compare and exports the same view as JSON', async () => {
    const createObjectURL = vi.fn((_blob: Blob) => 'blob:test');
    const revokeObjectURL = vi.fn();
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, writable: true, value: createObjectURL });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, writable: true, value: revokeObjectURL });
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    renderPage();
    await screen.findByRole('table', { name: 'Providers with data for Demo waiting time' });
    const checkbox = screen.getByRole('checkbox', { name: /Compare Manchester University NHS Foundation Trust/ });
    fireEvent.click(checkbox);
    expect(checkbox).toBeChecked();
    const tray = screen.getByRole('region', { name: 'Providers selected for comparison' });
    expect(tray).toHaveTextContent('Selected for comparison (1 of 8)');
    expect(within(tray).getByRole('link', { name: /Compare selected providers/ })).toHaveAttribute(
      'href',
      '/data/compare?codes=trust-R0A',
    );
    fireEvent.click(within(tray).getByRole('button', { name: /Remove Manchester University NHS Foundation Trust/ }));
    expect(screen.queryByRole('region', { name: 'Providers selected for comparison' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Export JSON' }));
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:test');
    const blob = createObjectURL.mock.calls[0][0] as Blob;
    const text = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsText(blob);
    });
    const payload = JSON.parse(text) as {
      metric: { id: string };
      direction: string;
      ordering: string;
      rows: { provider: string; rank: number; tied: boolean; value_formatted: string }[];
      breakdowns: { icb: { method: string; rows: { name: string }[] }; region: { method: string; rows: { name: string }[] } };
      missing_providers: { provider: string }[];
    };
    expect(payload.metric.id).toBe('demo-table__wait');
    expect(payload.direction).toContain('does not publish');
    expect(payload.ordering).toContain('Ordered by value only');
    expect(payload.rows.map((row) => [row.provider, row.rank, row.tied, row.value_formatted])).toEqual([
      ['North London NHS Foundation Trust', 1, false, '30.0 min'],
      ['Manchester University NHS Foundation Trust', 2, false, '20.0 min'],
      ['Barts Health NHS Trust', 3, true, '10.0 min'],
      ['South Tyneside and Sunderland NHS Foundation Trust', 3, true, '10.0 min'],
    ]);
    expect(payload.missing_providers.map((row) => row.provider)).toEqual(['Trust with no value']);
    expect(payload.breakdowns.icb.method).toContain('median');
    expect(payload.breakdowns.region.rows.map((row) => row.name)).toContain('London');
  });

  it('filters provider-table metrics by source table and works for a curated metric with published direction', async () => {
    vi.mocked(fetchDataDoorLocations).mockResolvedValue({});
    renderPage('/data/metric');
    await screen.findByText(/1 of 1 curated measures shown across 1 question group/);
    fireEvent.click(screen.getByRole('tab', { name: /All published tables/ }));
    await screen.findByText(/1 of 1 published table metrics shown across 1 source table/);
    const tableFilter = screen.getByLabelText('Filter by source table');
    fireEvent.change(tableFilter, { target: { value: 'demo-table' } });
    expect(await screen.findByText(/1 of 1 published table metrics shown across 1 source table/)).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /Demo waiting time · 4 providers/ })).toBeInTheDocument();

    fireEvent.change(tableFilter, { target: { value: '' } });
    fireEvent.click(screen.getByRole('tab', { name: /Curated measures/ }));
    fireEvent.change(screen.getByLabelText('Metric'), { target: { value: 'ae_4h' } });
    const table = await screen.findByRole('table', { name: 'Providers with data for A&E patients seen within 4 hours' });
    expect(within(table).getAllByRole('row')[1]).toHaveTextContent('Barts Health NHS Trust');
    expect(within(table).getAllByRole('row')[1]).toHaveTextContent('1');
    expect(screen.getByText(/Better means a higher value, as published/)).toBeInTheDocument();
    expect(screen.getByText(/No provider with a value has coordinates/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Providers not mapped (2)' })).toBeInTheDocument();
  });

  it('pages and searches holders and exports the full holder set as CSV on click', async () => {
    const createObjectURL = vi.fn((_blob: Blob) => 'blob:test');
    const revokeObjectURL = vi.fn();
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, writable: true, value: createObjectURL });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, writable: true, value: revokeObjectURL });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const manyFile: DataDoorMetricFile = {
      id: 'ae_4h',
      has: Array.from({ length: 60 }, (_, index) => [
        `trust-X${index}`,
        `Provider ${String(index).padStart(2, '0')}`,
        'Acute trust',
        60 + index * 0.1,
        '2026-11',
      ]),
      missing: [],
      has_count: 60,
      missing_count: 0,
      has_by_type: { acute_trust: 60 },
      missing_by_type: {},
      applicable_types: ['acute_trust'],
    };
    vi.mocked(fetchDataDoorMetric).mockResolvedValue(manyFile);
    vi.mocked(fetchDataDoorLocations).mockResolvedValue({});
    renderPage('/data/metric?metric=ae_4h');
    const table = await screen.findByRole('table', {
      name: 'Providers with data for A&E patients seen within 4 hours',
    });
    expect(within(table).getAllByRole('row')).toHaveLength(51);
    expect(screen.getByText(/Showing 1–50 of 60 holders/)).toBeInTheDocument();

    const pager = screen.getByRole('group', { name: /Pages for providers with data/ });
    fireEvent.change(within(pager).getByLabelText('Jump to page'), { target: { value: '2' } });
    fireEvent.click(within(pager).getByRole('button', { name: 'Go' }));
    expect(within(table).getAllByRole('row')).toHaveLength(11);
    expect(within(table).getAllByRole('row')[1]).toHaveTextContent('Provider 09');
    expect(screen.getByText(/Showing 51–60 of 60 holders/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Search holders'), { target: { value: 'Provider 59' } });
    expect(within(table).getAllByRole('row')).toHaveLength(2);
    expect(within(table).getAllByRole('row')[1]).toHaveTextContent('Provider 59');
    expect(screen.getByText(/1 of 60 holders match/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Download CSV' }));
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    const blob = createObjectURL.mock.calls[0][0] as Blob;
    const text = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsText(blob);
    });
    const lines = text.split('\r\n');
    const headerIndex = lines.findIndex((line) => line.startsWith('Rank,Provider'));
    const dataLines = lines.slice(headerIndex + 1).filter((line) => line.length > 0);
    expect(headerIndex).toBeGreaterThanOrEqual(0);
    expect(dataLines).toHaveLength(60);
    expect(dataLines[0]).toContain('Provider 59');
    expect(dataLines[dataLines.length - 1]).toContain('Provider 00');
  });
});

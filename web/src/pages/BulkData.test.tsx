import { readFileSync } from 'node:fs';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BulkInsights, BulkSummary } from '../api/bulk-types';
import type {
  DataDoorCatalog,
  DataDoorMetricFile,
  DataDoorProfile,
  DataDoorSearchRow,
} from '../api/data-door-types';
import {
  fetchBulkInsights,
  fetchBulkSummary,
  fetchDataDoorCatalog,
  fetchDataDoorMetric,
  fetchDataDoorProfile,
  fetchDataDoorProvidersIndex,
} from '../api/client';
import { DataBulkPage } from './DataBulkPage';
import { DataMetricPage } from './DataMetricPage';
import { InsightsBulkPage } from './InsightsBulkPage';

vi.mock('../api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/client')>();
  return {
    ...actual,
    fetchBulkSummary: vi.fn(),
    fetchBulkInsights: vi.fn(),
    fetchDataDoorCatalog: vi.fn(),
    fetchDataDoorMetric: vi.fn(),
    fetchDataDoorProfile: vi.fn(),
    fetchDataDoorProvidersIndex: vi.fn(),
  };
});

function readJson<T>(relative: string): T {
  return JSON.parse(readFileSync(new URL(relative, import.meta.url), 'utf8')) as T;
}

const bulkSummary = readJson<BulkSummary>('../../../samples/public/data/bulk/summary.json');
const bulkInsights = readJson<BulkInsights>('../../../samples/public/data/bulk/insights.json');
const bulkMetrics = readJson<{
  metrics: Array<Record<string, unknown>>;
  values: Record<string, Record<string, [string, number][]>>;
}>('../../../samples/public/data/bulk/bulk_metrics.json');
const fullCatalog = readJson<DataDoorCatalog>('../../../samples/public/data/data-door/catalog.json');
const bulkCatalog: DataDoorCatalog = {
  ...fullCatalog,
  metrics: fullCatalog.metrics.filter((metric) => metric.id.startsWith('bulk_')),
  themes: fullCatalog.themes
    .map((theme) => ({
      ...theme,
      metric_count: fullCatalog.metrics.filter(
        (metric) => metric.theme === theme.key && metric.id.startsWith('bulk_'),
      ).length,
    }))
    .filter((theme) => theme.metric_count > 0),
};

const providersIndex: DataDoorSearchRow[] = [
  {
    key: 'trust-R1H',
    name: 'Barts Health NHS Trust',
    type: 'trust',
    type_label: 'NHS trust',
    region: 'London',
    postcode: null,
    code: 'R1H',
    has_data: true,
  },
  {
    key: 'trust-R0A',
    name: 'Manchester University NHS Foundation Trust',
    type: 'trust',
    type_label: 'NHS trust',
    region: 'North West',
    postcode: null,
    code: 'R0A',
    has_data: true,
  },
];

function profileFor(code: string, includeBulk: boolean): DataDoorProfile {
  const key = `trust-${code}`;
  const metrics: DataDoorProfile['m'] = {};
  if (includeBulk) {
    for (const [metricId, byProvider] of Object.entries(bulkMetrics.values)) {
      if (byProvider[key]) metrics[metricId] = byProvider[key];
    }
  }
  return {
    key,
    n: code === 'R0A' ? 'Manchester University NHS Foundation Trust' : 'Barts Health NHS Trust',
    t: 'acute_trust',
    tl: 'Acute trust',
    c: code,
    r: code === 'R0A' ? 'North West' : 'London',
    p: null,
    m: metrics,
  };
}

const metricFile: DataDoorMetricFile = {
  id: 'bulk_msa_breaches',
  has: [
    [
      'trust-R0A',
      'Manchester University NHS Foundation Trust',
      'Acute trust',
      bulkMetrics.values.bulk_msa_breaches['trust-R0A'][0][1],
      '2026-10',
    ],
    [
      'trust-R1H',
      'Barts Health NHS Trust',
      'Acute trust',
      bulkMetrics.values.bulk_msa_breaches['trust-R1H'][0][1],
      '2026-10',
    ],
  ],
  missing: [],
  has_count: 2,
  missing_count: 0,
  has_by_type: { acute_trust: 2 },
  missing_by_type: {},
  applicable_types: ['acute_trust'],
};

function renderWithProviders(ui: React.ReactElement, initialEntry = '/') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[initialEntry]}>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );
}

afterEach(() => cleanup());

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(fetchBulkSummary).mockResolvedValue(bulkSummary);
  vi.mocked(fetchBulkInsights).mockResolvedValue(bulkInsights);
  vi.mocked(fetchDataDoorCatalog).mockResolvedValue(bulkCatalog);
  vi.mocked(fetchDataDoorMetric).mockResolvedValue(metricFile);
  vi.mocked(fetchDataDoorProvidersIndex).mockResolvedValue(providersIndex);
  vi.mocked(fetchDataDoorProfile).mockImplementation((key: string) =>
    Promise.resolve(key === 'trust-R1H' ? profileFor('R1H', false) : profileFor('R0A', true)),
  );
});

describe('Bulk data summary page', () => {
  it('shows the snapshot totals, extract policy, themes, brought-in series and left-out reasons', async () => {
    renderWithProviders(<DataBulkPage />, '/data/bulk');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'New bulk data from nhs-public-data.' }),
    ).toBeInTheDocument();
    expect(await screen.findByText('5,307,022,696')).toBeInTheDocument();
    expect(screen.getAllByText('5,399').length).toBeGreaterThan(0);
    expect(screen.getAllByText('24').length).toBeGreaterThan(0);
    expect(screen.getByText(/What is a full extract and what is summarised/)).toBeInTheDocument();
    expect(screen.getByText(/No raw Parquet, fact tables or giant F&D extracts/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'New data by theme' })).toBeInTheDocument();
    const themeTable = screen.getByRole('table', { name: /New datasets and rows by theme/ });
    expect(within(themeTable).getByText('Population and public health')).toBeInTheDocument();
    expect(within(themeTable).getByText('3,958,995,283')).toBeInTheDocument();

    expect(
      screen.getByRole('heading', { name: 'Mixed-sex accommodation, October 2026' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Patient safety incidents by degree of harm, January 2021 to December 2024' }),
    ).toBeInTheDocument();
    const metricLink = screen.getAllByRole('link', { name: 'Open a metric across providers' })[0];
    expect(metricLink).toHaveAttribute('href', '/data/metric?metric=bulk_msa_breaches');
    const insightsLink = screen.getAllByRole('link', { name: 'See time series, comparisons and flows' })[0];
    expect(insightsLink).toHaveAttribute('href', '/insights/bulk?metric=bulk_msa_breaches');

    expect(screen.getByRole('heading', { name: 'Summarised only or left out' })).toBeInTheDocument();
    const leftTable = screen.getByRole('table', {
      name: /Groups of the newer snapshot that are summarised only or left out/,
    });
    expect(within(leftTable).getByText(/housing-led population projections/)).toBeInTheDocument();
    expect(within(leftTable).getByText(/Includes SHMI|SHMI/)).toBeInTheDocument();
    expect(screen.getByText(/No raw bulk rows are shipped to the browser/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Open in the Insights door/ })).toHaveAttribute(
      'href',
      '/insights/bulk',
    );
  });
});

describe('Bulk Insights page', () => {
  it('shows time series, comparisons and published flow stages for a trust with clear limits', async () => {
    renderWithProviders(
      <InsightsBulkPage />,
      '/insights/bulk?trust=R0A&metric=bulk_ambulance_handovers_total',
    );
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'New bulk data: time series, comparisons and flows.',
      }),
    ).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'A trust across published periods' })).toBeInTheDocument();
    const seriesRegion = await screen.findByRole('region', {
      name: /Time series for Manchester University NHS Foundation Trust: Ambulance handovers: all handovers/,
    });
    expect(within(seriesRegion).getByRole('rowheader', { name: '2026-11' })).toBeInTheDocument();
    expect(screen.getByText(/No average, control limit, special-cause signal or England total is computed/)).toBeInTheDocument();

    expect(
      screen.getByRole('heading', { name: 'One trust against the trusts that report' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Simple median of trusts with a value')).toBeInTheDocument();
    expect(screen.getByText(/not a national benchmark or a threshold/)).toBeInTheDocument();

    expect(screen.getByRole('heading', { name: 'Published stages for the selected trust' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Ambulance handover wait thresholds' })).toBeInTheDocument();
    expect(screen.getByText(/not a patient-level pathway/)).toBeInTheDocument();
    expect(screen.getByText(/Threshold groups overlap/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'What cannot be computed here' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Open the bulk data summary/ })).toHaveAttribute(
      'href',
      '/data/bulk',
    );
  });

  it('does not show a value as zero when the selected trust has none', async () => {
    renderWithProviders(
      <InsightsBulkPage />,
      '/insights/bulk?trust=R0A&metric=bulk_ambulance_handovers_total',
    );
    await screen.findByRole('heading', { name: 'A trust across published periods' });
    fireEvent.change(screen.getByLabelText('Trust'), { target: { value: 'trust-R1H' } });
    expect(
      await screen.findByText(/Barts Health NHS Trust has no published value for this measure in the extract/),
    ).toBeInTheDocument();
    expect(screen.getAllByText('Not held for this trust').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/has no published values for this group in the extract/).length).toBeGreaterThan(0);
  });
});

describe('Data door shows the extract type for bulk metrics', () => {
  it('marks a new bulk metric as a full extract and links to the bulk policy', async () => {
    renderWithProviders(<DataMetricPage />, '/data/metric?metric=bulk_msa_breaches');
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Mixed-sex accommodation breaches' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Full extract')).toBeInTheDocument();
    expect(screen.getByText(/filtered to atlas trusts/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'bulk data page' })).toHaveAttribute('href', '/data/bulk');
    expect(screen.getByRole('table', { name: /Providers with data for Mixed-sex accommodation breaches/ })).toBeInTheDocument();
  });
});

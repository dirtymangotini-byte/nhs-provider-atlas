import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SiteIndex, TrustDetail } from '../api/types';
import { fetchSiteIndex, fetchTrust } from '../api/client';
import { StandardsPage } from './StandardsPage';

vi.mock('../api/client', () => ({
  fetchSiteIndex: vi.fn(),
  fetchTrust: vi.fn(),
  fetchPopulationFlow: vi.fn(),
}));

const index = {
  generated: '2026-12-12',
  trust_count: 2,
  first_period: '2025-04',
  last_period: '2026-11',
  measures: [],
  standards: [
    {
      key: 'ae-4h',
      measure: 'ae_4h',
      label: 'A&E seen within 4 hours',
      threshold: 92,
      unit: '%',
      basis: 'NHS standard: 92% within 4 hours',
    },
  ],
  coverage: { parsed_areas: 14, total_areas: 65, note: '' },
  datasets: [],
  movers: [],
  trusts: [
    { code: 'R01', name: 'First Trust', icb: 'QOP', icb_name: 'NHS Greater Manchester ICB' },
    { code: 'R02', name: 'Second Trust', icb: 'QMF', icb_name: 'NHS North East London ICB' },
  ],
  systems: {
    period: '2026-11',
    icbs: [
      {
        code: 'QOP',
        name: 'NHS Greater Manchester ICB',
        trust_count: 1,
        measures: [],
        pressure: 8,
        pressure_max: 16,
        ranked: 1,
      },
      {
        code: 'QMF',
        name: 'NHS North East London ICB',
        trust_count: 1,
        measures: [],
        pressure: 9,
        pressure_max: 16,
        ranked: 2,
      },
    ],
    regions: [],
    unmapped: [],
    mapping_source: 'ODS',
    mapping_fetched: '2026-12-12',
    note: '',
    nao: {
      bed_days: 0,
      share_of_bed_days: 0,
      period: '',
      cost: 0,
      cost_period: '',
      april_cost: 0,
      source: '',
      url: '',
      note: '',
    },
    cost_per_bed_day: 562,
    cost_source: '',
    oversight: [
      {
        id: 'OF0013',
        measure: 'ae_4h',
        label: 'A&E patients seen within 4 hours',
        official: 'Percentage of emergency department attendances admitted, transferred or discharged within four hours',
        level: 'Trust',
      },
      {
        id: 'OF0017',
        measure: null,
        label: 'No measure on this site',
        official: 'Average Category 2 ambulance response time',
        level: 'Ambulance trust',
      },
    ],
    oversight_source: 'NHS England oversight framework metric specification 2025/26',
    oversight_url: 'https://example.nhs.uk/oversight',
    no_oversight: ['Bed occupancy', 'Virtual ward occupancy'],
  },
} as unknown as SiteIndex;

function detail(code: string, name: string, value: number): TrustDetail {
  return {
    code,
    name,
    measures: [
      {
        key: 'ae_4h',
        label: 'A&E seen within 4 hours',
        short: 'A&E',
        unit: '%',
        higher_is_better: true,
        standard: 92,
        values: [['2026-11', value]],
        latest: value,
        change: null,
        direction: 'no comparison',
      },
    ],
    comparable: [],
    standards: [],
  } as unknown as TrustDetail;
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <StandardsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('StandardsPage ICB filter and oversight mapping', () => {
  beforeEach(() => {
    vi.mocked(fetchSiteIndex).mockResolvedValue(index);
    vi.mocked(fetchTrust).mockImplementation(async (code: string) =>
      code === 'R01' ? detail('R01', 'First Trust', 80) : detail('R02', 'Second Trust', 70),
    );
  });

  it('shows the Oversight Framework ids and the measures without one', async () => {
    renderPage();
    expect(await screen.findByText('OF0013')).toBeVisible();
    expect(screen.getByText('OF0017')).toBeVisible();
    expect(screen.getByText(/Percentage of emergency department attendances/)).toBeVisible();
    expect(
      screen.getByText(/These measures have no Oversight Framework id: Bed occupancy/),
    ).toBeVisible();
    const source = screen.getByRole('link', {
      name: 'NHS England oversight framework metric specification 2025/26',
    });
    expect(source).toHaveAttribute('href', 'https://example.nhs.uk/oversight');
  });

  it('filters the ranked tables by ICB', async () => {
    renderPage();
    await screen.findAllByRole('link', { name: 'First Trust' });
    expect(screen.getAllByText('NHS North East London ICB').length).toBeGreaterThan(0);
    fireEvent.change(screen.getByLabelText('ICB'), { target: { value: 'QOP' } });
    expect(screen.queryByRole('link', { name: 'Second Trust' })).toBeNull();
    expect(screen.getAllByRole('link', { name: 'First Trust' }).length).toBeGreaterThan(0);
    expect(screen.getByText(/1 of 2 trusts/)).toBeVisible();
  });
});

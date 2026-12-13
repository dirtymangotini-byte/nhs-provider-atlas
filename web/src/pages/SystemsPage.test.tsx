import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SiteIndex, SystemMeasure, SystemSummary } from '../api/types';
import { fetchSiteIndex } from '../api/client';
import { SystemsPage } from './SystemsPage';

vi.mock('../api/client', () => ({
  fetchSiteIndex: vi.fn(),
  fetchBriefings: vi.fn(async () => ({ generated: null, method: '', pages: {} })),
}));

function measure(
  key: string,
  label: string,
  unit: string,
  value: number,
  best: number,
  worst: number,
): SystemMeasure {
  return {
    key,
    label,
    unit,
    higher_is_better: unit === '%' && key !== 'ae_12h_share',
    value,
    trusts_reporting: 3,
    best,
    best_code: 'AAA',
    best_name: 'Alpha Trust',
    worst,
    worst_code: 'BBB',
    worst_name: 'Beta Trust',
  };
}

const icb: SystemSummary = {
  code: 'QOP',
  name: 'NHS Greater Manchester Integrated Care Board',
  region: 'North West',
  trust_count: 3,
  pressure: 12.3,
  pressure_max: 16,
  ranked: 1,
  measures: [
    measure('ae_4h', 'A&E seen within 4 hours', '%', 72.5, 78.7, 67),
    measure('beds_occupancy', 'General and acute bed occupancy', '%', 94.2, 96.1, 91.3),
  ],
};

const second: SystemSummary = {
  ...icb,
  code: 'QMF',
  name: 'NHS North East London Integrated Care Board',
  region: 'London',
  ranked: 2,
  pressure: 11.1,
  measures: [
    measure('ae_4h', 'A&E seen within 4 hours', '%', 76.2, 80.1, 69.4),
    measure('beds_occupancy', 'General and acute bed occupancy', '%', 92.8, 95.0, 89.5),
  ],
};

const index: SiteIndex = {
  generated: '2026-12-12',
  trust_count: 0,
  first_period: '2025-03',
  last_period: '2026-11',
  measures: [],
  standards: [],
  coverage: { parsed_areas: 14, total_areas: 65, note: '' },
  datasets: [],
  movers: [],
  trusts: [],
  systems: {
    period: '2026-11',
    icbs: [icb, second],
    regions: [
      {
        ...icb,
        code: 'region-north-west',
        name: 'North West',
        ranked: 1,
        measures: icb.measures,
      },
    ],
    unmapped: [{ code: 'NLX', name: 'Sirona Care & Health', why: 'no ICB in the ODS mapping' }],
    mapping_source: 'NHS England Organisation Data Service',
    mapping_fetched: '2026-12-12',
    note: 'Rolled up from 139 of 143 trusts using the ODS trust-to-ICB mapping.',
    nao: {
      bed_days: 408350,
      share_of_bed_days: 14.7,
      period: 'April 2026',
      cost: 2000000000,
      cost_period: 'August 2025 to April 2026',
      april_cost: 229000000,
      source: 'NAO',
      url: 'https://www.nao.org.uk',
      note: '',
    },
    cost_per_bed_day: 562,
    cost_source: 'NHS England',
    oversight: [],
    oversight_source: 'NHS England',
    oversight_url: 'https://www.england.nhs.uk',
    no_oversight: [],
  },
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <SystemsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('SystemsPage', () => {
  beforeEach(() => {
    vi.mocked(fetchSiteIndex).mockResolvedValue(index);
  });

  it('shows the ICB table, the note, a spread card and a region', async () => {
    renderPage();
    expect(await screen.findByText('The layer above the trust.')).toBeTruthy();
    expect(screen.getByText(/Rolled up from 139 of 143 trusts/)).toBeTruthy();
    expect(
      screen.getAllByRole('link', { name: 'NHS Greater Manchester Integrated Care Board' }).length,
    ).toBeGreaterThan(0);
    expect(screen.getAllByText('North West').length).toBeGreaterThan(0);
    expect(screen.getByLabelText(/NHS Greater Manchester Integrated Care Board spread/)).toBeTruthy();
    expect(screen.getAllByText(/no ICB in the ODS mapping/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/^Best/).length).toBeGreaterThan(0);
  });

  it('changes the spread card when another measure is chosen', async () => {
    renderPage();
    await screen.findByText('Spread inside the ICB');
    const select = screen.getByLabelText('Measure');
    fireEvent.change(select, { target: { value: 'beds_occupancy' } });
    expect(screen.getAllByText(/bed occupancy/i).length).toBeGreaterThan(0);
    expect(screen.getByLabelText(/NHS Greater Manchester Integrated Care Board spread/)).toBeTruthy();
  });
});

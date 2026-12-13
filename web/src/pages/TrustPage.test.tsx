import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TrustDetail } from '../api/types';
import { fetchTrust } from '../api/client';
import { TrustPage } from './TrustPage';

vi.mock('../api/client', () => ({
  fetchTrust: vi.fn(),
  fetchSources: vi.fn(() =>
    Promise.resolve({ work_areas: [], measures: [], nof: {}, generated: '', note: '' }),
  ),
  fetchManifest: vi.fn(),
}));

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

vi.stubGlobal('ResizeObserver', ResizeObserverStub);

const path = {
  period: '2026-11',
  value: 88.1,
  standard: 92,
  need: 3.9,
  rate: 0.4,
  months: 9.8,
  months_text: '10 months',
  monthly_needed: 0.33,
  status: 'improving' as const,
  method: 'Straight line on the last six months.',
};

const detail: TrustDetail = {
  code: 'R0A',
  name: 'Manchester University NHS Foundation Trust',
  type: 'nhs_trust',
  sector: 'NHS',
  rating: null,
  rating_date: null,
  cqc_url: null,
  address: ['Cobbett House'],
  town: 'Manchester',
  postcode: 'M13 9WL',
  region: 'North West',
  status: 'active',
  lat: null,
  lon: null,
  measures: [
    {
      key: 'ae_conversion',
      label: 'Emergency admissions per 1,000 A&E attendances',
      short: 'Admission conversion',
      unit: 'per 1,000',
      higher_is_better: false,
      standard: null,
      values: [
        ['2026-10', 120],
        ['2026-11', 121],
      ],
      latest: 121,
      previous: 120,
      change: 1,
      year_ago: null,
      yoy: null,
      direction: 'worsening',
      note: 'A high conversion with high attendance means the front door is under pressure.',
      spc: null,
    },
    {
      key: 'ae_4h',
      label: 'A&E patients seen within 4 hours',
      short: 'A&E within 4 hours',
      unit: '%',
      higher_is_better: true,
      standard: 92,
      values: [
        ['2026-10', 88.4],
        ['2026-11', 88.1],
      ],
      latest: 88.1,
      previous: 88.4,
      change: -0.3,
      year_ago: 86,
      yoy: 2.1,
      direction: 'worsening',
      spc: null,
      path,
    },
  ],
  comparable: [],
  standards: [
    {
      key: 'ae_4h',
      label: 'A&E seen within 4 hours',
      basis: 'NHS standard',
      value: 88.1,
      threshold: 92,
      gap: -3.9,
      unit: '%',
      met: false,
      path,
    },
  ],
  system: {
    icb: 'QOP',
    icb_name: 'NHS Greater Manchester Integrated Care Board',
    region: 'North West',
  },
  cost: {
    bed_days: 6353,
    rate: 562,
    cost: 3570386,
    source: '£562 a bed day: NHS England estimate used by the NAO.',
    note: 'An estimate, not an accounting figure.',
  },
  not_held: [
    {
      key: 'left_without_seen',
      label: 'Patients who left without being seen',
      why: 'The A&E work area publishes this count; it is not loaded in this build.',
    },
  ],
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/trusts/R0A']}>
        <Routes>
          <Route path="/trusts/:code" element={<TrustPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('TrustPage insight additions', () => {
  beforeEach(() => {
    vi.mocked(fetchTrust).mockResolvedValue(detail);
  });

  it('links to the ICB and the region', async () => {
    renderPage();
    expect(
      await screen.findByRole('link', { name: 'NHS Greater Manchester Integrated Care Board' }),
    ).toHaveAttribute('href', '/systems?icb=QOP');
    const regionLinks = screen.getAllByRole('link', { name: /North West/ });
    expect(regionLinks.some((link) => link.getAttribute('href') === '/systems?region=NW')).toBe(true);
  });

  it('shows the reason conversion matters under the chart', async () => {
    renderPage();
    expect(await screen.findByText(/the front door is under pressure/)).toBeVisible();
  });

  it('shows the delayed discharge cost as an estimate', async () => {
    renderPage();
    const section = await screen.findByLabelText('Cost of delayed discharge');
    expect(within(section).getByText('Estimate')).toBeVisible();
    expect(within(section).getByText('× £562')).toBeVisible();
    expect(within(section).getByText('£3,570,386')).toBeVisible();
    expect(within(section).getByText(/not an accounting figure/)).toBeVisible();
  });

  it('shows the straight-line path to the standard', async () => {
    renderPage();
    const section = await screen.findByLabelText('Path to the standard');
    expect(within(section).getByText(/about 10 months/)).toBeVisible();
    expect(within(section).getByText(/percentage points a month/)).toBeVisible();
    expect(within(section).getAllByText(/not a forecast/).length).toBeGreaterThan(0);
  });

  it('shows a not-held card without a made-up figure', async () => {
    renderPage();
    const card = await screen.findByLabelText('Patients who left without being seen');
    expect(within(card).getByText('Not held')).toBeVisible();
    expect(within(card).getByText(/not loaded in this build/)).toBeVisible();
  });
});

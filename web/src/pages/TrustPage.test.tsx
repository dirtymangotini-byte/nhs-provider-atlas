import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TrustDetail } from '../api/types';
import { fetchTrust } from '../api/client';
import { TrustPage } from './TrustPage';

vi.mock('../api/client', () => ({
  fetchTrust: vi.fn(),
}));

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

vi.stubGlobal('ResizeObserver', ResizeObserverStub);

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
      change: 1,
      direction: 'worsening',
      note: 'A high conversion with high attendance means the front door is under pressure.',
      spc: null,
    },
  ],
  comparable: [],
  standards: [],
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
    ).toHaveAttribute('href', '/systems/QOP');
    expect(screen.getByRole('link', { name: 'North West' })).toHaveAttribute(
      'href',
      '/systems/region-north-west',
    );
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

  it('shows a not-held card without a made-up figure', async () => {
    renderPage();
    const card = await screen.findByLabelText('Patients who left without being seen');
    expect(within(card).getByText('Not held')).toBeVisible();
    expect(within(card).getByText(/not loaded in this build/)).toBeVisible();
  });
});

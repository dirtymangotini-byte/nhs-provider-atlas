import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TrustDetail } from '../api/types';
import { fetchTrust } from '../api/client';
import { BriefPage } from './BriefPage';

vi.mock('../api/client', () => ({
  fetchTrust: vi.fn(),
  fetchSources: vi.fn(() =>
    Promise.resolve({ work_areas: [], measures: [], nof: {}, generated: '', note: '' }),
  ),
  fetchSegmentChanges: vi.fn(() => Promise.reject(new Error('no programme file in test'))),
  fetchStaff: vi.fn(() => Promise.reject(new Error('no programme file in test'))),
  fetchFinanceAccounts: vi.fn(() => Promise.reject(new Error('no programme file in test'))),
  fetchEstate: vi.fn(() => Promise.reject(new Error('no programme file in test'))),
  fetchStandards2027: vi.fn(() => Promise.reject(new Error('no floors file in test'))),
  fetchManifest: vi.fn(),
}));

const detail: TrustDetail = {
  code: 'RCF',
  name: 'Airedale NHS Foundation Trust',
  type: 'nhs_trust',
  sector: 'NHS',
  rating: null,
  rating_date: null,
  cqc_url: null,
  address: ['Skipton Road'],
  town: 'Keighley',
  postcode: 'BD20 6TD',
  region: 'North East and Yorkshire',
  status: 'active',
  lat: 53.89,
  lon: -1.95,
  measures: [],
  comparable: [],
  standards: [],
  brief: {
    headline: [
      'A&E within 4 hours fell 1.2 points in November 2026.',
      'Bed occupancy stayed above 92% for a fourth month.',
    ],
    rows: [
      {
        key: 'ae_4h',
        label: 'A&E within 4 hours',
        unit: '%',
        latest: 72.1,
        previous: 73.3,
        year_ago: 70.4,
        change: -1.2,
        year_change: 1.7,
        period: '2026-11',
        year_period: '2025-11',
      },
      {
        key: 'beds_occupancy',
        label: 'Bed occupancy',
        unit: '%',
        latest: 94.2,
        previous: 93.6,
        year_ago: null,
        change: 0.6,
        year_change: null,
        period: '2026-11',
        year_period: null,
      },
    ],
    movers: [
      {
        key: 'ae_4h',
        label: 'A&E within 4 hours',
        unit: '%',
        change: -1.2,
        direction: 'worsening',
        period: '2026-11',
      },
      {
        key: 'beds_occupancy',
        label: 'Bed occupancy',
        unit: '%',
        change: 0.6,
        direction: 'worsening',
        period: '2026-11',
      },
      {
        key: 'ae_12h',
        label: '12-hour waits',
        unit: 'patients',
        change: 84,
        direction: 'worsening',
        period: '2026-11',
      },
    ],
    period: '2026-11',
    note: 'Straight from the published monthly files.',
  },
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/trusts/RCF/brief']}>
        <Routes>
          <Route path="/trusts/:code/brief" element={<BriefPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('BriefPage', () => {
  beforeEach(() => {
    vi.mocked(fetchTrust).mockResolvedValue(detail);
  });

  it('leads with two plain-English lines', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(
      'Airedale NHS Foundation Trust',
    );
    const lines = within(screen.getByLabelText('What moved'));
    expect(lines.getByText(/A&E within 4 hours fell 1.2 points/)).toBeVisible();
    expect(lines.getByText(/Bed occupancy stayed above 92%/)).toBeVisible();
  });

  it('prints the latest, previous and last-year columns', async () => {
    renderPage();
    await screen.findByRole('table');
    const table = within(screen.getByRole('table'));
    expect(table.getByText('Same month last year')).toBeVisible();
    expect(table.getByText('72.1%')).toBeVisible();
    expect(table.getByText('70.4%')).toBeVisible();
    expect(table.getAllByText('Year change').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: /Print this page/ })).toBeVisible();
  });

  it('lists the three movers in order', async () => {
    renderPage();
    const list = await screen.findByRole('list');
    const items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(3);
    expect(items[0]).toHaveTextContent('A&E within 4 hours fell 1.2 points');
    expect(items[1]).toHaveTextContent('Bed occupancy rose 0.6 points');
    expect(items[2]).toHaveTextContent('12-hour waits rose 84');
  });

  it('says so when the trust has no brief', async () => {
    vi.mocked(fetchTrust).mockResolvedValue({ ...detail, brief: undefined });
    renderPage();
    expect(await screen.findByText(/has no brief data/)).toBeVisible();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });
});

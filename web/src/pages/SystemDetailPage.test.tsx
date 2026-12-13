import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SystemDetail } from '../api/types';
import { fetchSystem } from '../api/client';
import { SystemDetailPage } from './SystemDetailPage';

vi.mock('../api/client', () => ({
  fetchSystem: vi.fn(),
  fetchBriefings: vi.fn(async () => ({ generated: null, method: '', pages: {} })),
}));

const detail: SystemDetail = {
  kind: 'icb',
  code: 'QOP',
  name: 'NHS Greater Manchester Integrated Care Board',
  region: 'North West',
  trust_count: 2,
  ranked: 1,
  of: 36,
  pressure: 12.3,
  pressure_max: 16,
  note: 'Rolled up from the ODS trust-to-ICB mapping.',
  measures: [
    {
      key: 'ae_4h',
      label: 'A&E seen within 4 hours',
      unit: '%',
      higher_is_better: true,
      value: 72.5,
      trusts_reporting: 2,
      best: 78.7,
      best_code: 'AAA',
      best_name: 'Alpha Trust',
      worst: 67,
      worst_code: 'BBB',
      worst_name: 'Beta Trust',
    },
  ],
  trusts: [
    {
      code: 'AAA',
      name: 'Alpha Trust',
      region: 'North West',
      icb: 'NHS Greater Manchester Integrated Care Board',
      measures: { ae_4h: 78.7 },
      pressure: {
        score: 10,
        max: 16,
        ranked: 70,
        of: 143,
        band: 'moderate pressure',
        period: '2026-11',
        parts: [],
      },
    },
    {
      code: 'BBB',
      name: 'Beta Trust',
      region: 'North West',
      icb: 'NHS Greater Manchester Integrated Care Board',
      measures: { ae_4h: 67 },
      pressure: null,
    },
  ],
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/systems/QOP']}>
        <Routes>
          <Route path="/systems/:code" element={<SystemDetailPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('SystemDetailPage', () => {
  beforeEach(() => {
    vi.mocked(fetchSystem).mockResolvedValue(detail);
  });

  it('shows the area, its trusts and their pressure score', async () => {
    renderPage();
    expect(
      await screen.findByRole('heading', { name: 'NHS Greater Manchester Integrated Care Board' }),
    ).toBeTruthy();
    expect(screen.getByText(/Rank 1 of 36/)).toBeTruthy();
    expect(screen.getAllByRole('link', { name: 'Alpha Trust' }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('link', { name: 'Beta Trust' }).length).toBeGreaterThan(0);
    expect(screen.getByRole('link', { name: '10 of 16' })).toBeTruthy();
    expect(screen.getByText(/of 2 trusts report it/)).toBeTruthy();
  });

  it('says plainly when the code is not in the rollup', async () => {
    vi.mocked(fetchSystem).mockRejectedValue(new Error('missing'));
    renderPage();
    expect(await screen.findByText('No ICB or region with this code.')).toBeTruthy();
  });
});

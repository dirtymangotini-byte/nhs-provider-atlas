import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DiagnosticsTests } from '../api/programme2-types';
import { fetchDiagnosticsTests } from '../api/client';
import { DiagnosticsTestsPage } from './DiagnosticsTestsPage';

vi.mock('../api/client', () => ({
  fetchDiagnosticsTests: vi.fn(),
  fetchManifest: vi.fn(),
}));

const payload: DiagnosticsTests = {
  generated: '2026-12-13',
  period: '2026-10',
  source: {
    name: 'NHS England, Monthly diagnostics (DM01)',
    url: 'https://example.nhs.uk/dm01',
    published: '2026-12-10',
    fetched: '2026-12-13',
  },
  floor: {
    key: 'diagnostics_6w_14',
    label: 'Six-week diagnostic wait',
    floor: 14,
    unit: '%',
    higher_is_better: false,
    floor_text: 'National performance of no more than 14% of patients waiting over six weeks.',
    source: 'Medium Term Planning Framework',
    source_url: 'https://example.nhs.uk/planning',
    source_date: '2025-10-27',
  },
  tests: [
    { id: 1, name: 'Magnetic Resonance Imaging' },
    { id: 4, name: 'Barium Enema' },
  ],
  national: {
    waiting: 1500,
    six_plus: 350,
    six_week_share: 23.3,
    tests: [],
  },
  rows: [
    {
      code: 'R01',
      name: 'Large Trust',
      waiting: 1000,
      six_plus: 300,
      six_week_share: 30,
      top_test: 'Magnetic Resonance Imaging',
      tests: [
        {
          id: 1,
          name: 'Magnetic Resonance Imaging',
          waiting: 600,
          six_plus: 240,
          six_week_share: 40,
          share_of_gap: 80,
        },
        {
          id: 4,
          name: 'Barium Enema',
          waiting: null,
          six_plus: null,
          six_week_share: null,
          share_of_gap: null,
        },
      ],
    },
    {
      code: 'R02',
      name: 'Small Trust',
      waiting: 500,
      six_plus: 50,
      six_week_share: 10,
      top_test: 'Magnetic Resonance Imaging',
      tests: [
        {
          id: 1,
          name: 'Magnetic Resonance Imaging',
          waiting: 400,
          six_plus: 40,
          six_week_share: 10,
          share_of_gap: 80,
        },
        {
          id: 4,
          name: 'Barium Enema',
          waiting: 10,
          six_plus: 5,
          six_week_share: 50,
          share_of_gap: 20,
        },
      ],
    },
  ],
  not_held: [],
  limits: ['A missing value is not held.'],
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <DiagnosticsTestsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('DiagnosticsTestsPage', () => {
  beforeEach(() => {
    vi.mocked(fetchDiagnosticsTests).mockResolvedValue(payload);
  });

  it('shows the 14% floor and the trust test table with a cite action', async () => {
    renderPage();
    expect(
      await screen.findByRole('heading', { name: /Which test explains/ }),
    ).toBeVisible();
    expect(await screen.findByText('14% or less')).toBeVisible();
    expect(screen.getByText(/National performance of no more than 14%/)).toBeVisible();
    expect(screen.getAllByRole('link', { name: 'Large Trust' })[0]).toHaveAttribute(
      'href',
      '/trusts?trust=R01',
    );
    expect(
      screen.getAllByRole('button', { name: /Cite: Magnetic Resonance Imaging/ }).length,
    ).toBeGreaterThan(0);
  });

  it('says not held for a test with no published value', async () => {
    renderPage();
    await screen.findByLabelText('Trust');
    expect(screen.getAllByText('Not held').length).toBeGreaterThan(0);
    fireEvent.change(screen.getByLabelText('Test'), { target: { value: '4' } });
    expect(screen.getByText(/1 trust holds a value for Barium Enema/)).toBeVisible();
    expect(screen.getByRole('link', { name: 'Small Trust' })).toBeVisible();
  });
});

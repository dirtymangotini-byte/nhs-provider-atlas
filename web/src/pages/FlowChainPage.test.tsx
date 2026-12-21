import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchCapacity, fetchPopulationFlow, fetchSiteIndex } from '../api/client';
import { FlowChainPage } from './FlowChainPage';

vi.mock('../api/client', () => ({
  fetchCapacity: vi.fn(),
  fetchPopulationFlow: vi.fn(),
  fetchSiteIndex: vi.fn(),
}));

const row = (code: string, name: string, label: 'no breach' | 'front-door pressure') => ({
  code,
  name,
  provider_type: 'acute',
  provider_type_label: 'Acute',
  raw: { handover_hours: 100, handovers: 1000, ae_12h: 10, attendances: 1000, occupancy: 90, nctr_bed_days: 100, beds_occupied: 1000 },
  status: 'ok' as const,
  rate: { handover: 10, ae_12h: 1, occupancy: 90, nctr: 10 },
  breaches: label === 'no breach' ? [] : ['handover'],
  deltas: { handover: 0, ae_12h: 0, occupancy: 0, nctr: 0 },
  first_breach: label === 'no breach' ? null : 'handover',
  label,
});

const flow = {
  flowchain: {
    meta: {
      period: '2026-10',
      period_label: 'October 2026',
      rule: 'Compare with the acute median.',
      not_score: 'This is a reading order, not a score.',
      missing_note: 'Missing inputs are named, not inferred.',
      medians: { acute: { handover: 20, ae_12h: 2, occupancy: 92, nctr: 11 } },
      counts: { 'no breach': 1, 'front-door pressure': 1 },
      universe: 2,
    },
    trusts: [row('R0A', 'Alpha Hospital Trust', 'no breach'), row('R1A', 'Beta Hospital Trust', 'front-door pressure')],
  },
};

const index = {
  trusts: [
    { code: 'R0A', name: 'Alpha Hospital Trust', region: 'North West', icb: 'Z1' },
    { code: 'R1A', name: 'Beta Hospital Trust', region: 'London', icb: 'Z2' },
  ],
  systems: { icbs: [{ code: 'Z1', name: 'NHS Alpha ICB' }, { code: 'Z2', name: 'NHS Beta ICB' }] },
  freshness: [],
};

function renderAt(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <FlowChainPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('FlowChainPage scope', () => {
  beforeEach(() => {
    vi.mocked(fetchPopulationFlow).mockResolvedValue(flow as never);
    vi.mocked(fetchCapacity).mockResolvedValue({ test: null } as never);
    vi.mocked(fetchSiteIndex).mockResolvedValue(index as never);
  });

  it('filters to an ICB and keeps the England peer-median caveat', async () => {
    renderAt('/flowchain?icb=Z1');
    expect(await screen.findByRole('link', { name: 'Alpha Hospital Trust' })).toBeVisible();
    expect(screen.queryByRole('link', { name: 'Beta Hospital Trust' })).toBeNull();
    expect(screen.getByText(/Scope: NHS Alpha ICB/)).toHaveTextContent('Showing 1 of 2 acute trusts');
    expect(screen.getByText(/Labels use the England peer medians/)).toBeVisible();
    expect(screen.getByRole('link', { name: 'Show all England' })).toHaveAttribute(
      'href',
      '/flowchain?scope=national',
    );
  });

  it('filters to a region and filters the label counts with the rows', async () => {
    renderAt('/flowchain?region=LDN');
    expect(await screen.findByRole('link', { name: 'Beta Hospital Trust' })).toBeVisible();
    expect(screen.queryByRole('link', { name: 'Alpha Hospital Trust' })).toBeNull();
    const counts = screen.getByLabelText('Flow chain labels');
    expect(counts).toHaveTextContent('Front-door pressure1');
    expect(counts).toHaveTextContent('No breach0');
  });

  it('warns when the address month differs from the only month held', async () => {
    renderAt('/flowchain?month=2026-09');
    expect(await screen.findByRole('link', { name: 'Alpha Hospital Trust' })).toBeVisible();
    expect(screen.getByText(/This page holds one month only: October 2026/)).toBeVisible();
  });
});

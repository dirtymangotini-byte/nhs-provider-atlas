import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SiteIndex } from '../api/types';
import { fetchSiteIndex } from '../api/client';
import { PressurePage } from './PressurePage';

vi.mock('../api/client', () => ({
  fetchSiteIndex: vi.fn(),
  fetchPopulationFlow: vi.fn(),
  fetchBriefings: vi.fn(async () => ({ generated: null, method: '', pages: {} })),
}));

const NOTE =
  'This is our own approximation from published monthly data. It is not the live daily OPEL score.';

const trusts = Array.from({ length: 22 }, (_, index) => ({
  code: `R${String(index + 1).padStart(2, '0')}`,
  name: index === 0 ? 'Barts Health NHS Trust' : `Example Trust ${index + 1}`,
  score: 15 - (index % 12),
  max: 20,
  ranked: index + 1,
  icb: index === 0 ? 'QOP' : index === 1 ? 'QMF' : null,
  icb_name:
    index === 0
      ? 'NHS Greater Manchester Integrated Care Board'
      : index === 1
        ? 'NHS North East London Integrated Care Board'
        : null,
  region: index < 2 ? 'North West' : null,
}));

const index: SiteIndex = {
  generated: '2026-12-12',
  trust_count: trusts.length,
  first_period: '2025-03',
  last_period: '2026-11',
  measures: [],
  standards: [],
  coverage: { parsed_areas: 14, total_areas: 65, note: '' },
  datasets: [],
  movers: [],
  trusts: [],
  pressure: {
    period: '2026-11',
    note: NOTE,
    rules: [
      {
        key: 'ae_4h',
        label: 'A&E seen within 4 hours',
        unit: '%',
        points: 4,
        source: 'NHS England A&E waiting times and activity',
        bands: [
          { up_to: 92, score: 2, text: 'below the 92% standard' },
          { up_to: 100, score: 1, text: 'at or above the 92% standard' },
        ],
      },
      {
        key: 'occupancy',
        label: 'Bed occupancy',
        unit: '%',
        points: 4,
        source: 'NHS England bed availability and occupancy',
        bands: [{ up_to: 100, score: 4, text: 'above 92%' }],
      },
    ],
    trusts,
  },
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <PressurePage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('PressurePage', () => {
  beforeEach(() => {
    vi.mocked(fetchSiteIndex).mockResolvedValue(index);
  });

  it('shows the disclaimer, the rules and a ranked trust', async () => {
    renderPage();
    expect(await screen.findByText(NOTE)).toBeVisible();
    const rules = screen.getByLabelText('How the score is built');
    expect(within(rules).getByText('A&E seen within 4 hours')).toBeVisible();
    expect(within(rules).getByText('Bed occupancy')).toBeVisible();
    expect(within(rules).getByText(/below the 92% standard/)).toBeVisible();

    const list = screen.getByLabelText('Trusts by pressure score');
    const first = within(list).getByRole('link', { name: 'Barts Health NHS Trust' });
    expect(first).toHaveAttribute('href', '/trusts?trust=R01');
    const row = first.closest('tr');
    expect(row).not.toBeNull();
    expect(within(row as HTMLElement).getByText('15 of 20')).toBeVisible();
  });

  it('shows 20 rows by default and all trusts on request', async () => {
    renderPage();
    const list = await screen.findByLabelText('Trusts by pressure score');
    expect(list.querySelectorAll('tbody tr')).toHaveLength(20);
    fireEvent.click(within(list).getByRole('button', { name: 'Show all' }));
    expect(list.querySelectorAll('tbody tr')).toHaveLength(22);
  });

  it('filters trusts by name', async () => {
    renderPage();
    const list = await screen.findByLabelText('Trusts by pressure score');
    fireEvent.change(within(list).getByRole('searchbox'), { target: { value: 'barts' } });
    expect(list.querySelectorAll('tbody tr')).toHaveLength(1);
    expect(within(list).getByText('Barts Health NHS Trust')).toBeVisible();
  });

  it('filters by ICB and shows region and ICB columns', async () => {
    renderPage();
    const list = await screen.findByLabelText('Trusts by pressure score');
    expect(
      within(list).getAllByText('NHS Greater Manchester Integrated Care Board').length,
    ).toBeGreaterThan(0);
    expect(within(list).getAllByText('North West').length).toBeGreaterThan(0);
    fireEvent.change(within(list).getByLabelText('ICB'), { target: { value: 'QOP' } });
    expect(list.querySelectorAll('tbody tr')).toHaveLength(1);
    expect(within(list).getByText('Barts Health NHS Trust')).toBeVisible();
    expect(within(list).queryByText('Example Trust 2')).toBeNull();
    expect(within(list).getByText(/Showing 1 of 1 trust/)).toBeVisible();
  });

  it('says when a build has no pressure data', async () => {
    vi.mocked(fetchSiteIndex).mockResolvedValue({ ...index, pressure: undefined });
    renderPage();
    expect(await screen.findByText(/not in this build/i)).toBeVisible();
  });
});

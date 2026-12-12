import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchSiteIndex } from '../api/client';
import type { SiteIndex, Watch, WatchTrust } from '../api/types';
import { WatchPage } from './WatchPage';

vi.mock('../api/client', () => ({ fetchSiteIndex: vi.fn() }));

function trust(
  code: string,
  name: string,
  ranked: number,
  worse: number,
  region: string,
  icb: string,
  icbName: string,
): WatchTrust {
  return {
    code,
    name,
    region,
    icb,
    icb_name: icbName,
    worse,
    compared: 10,
    pressure: 11,
    ranked,
    worst: [
      {
        key: 'ae_4h',
        label: 'A&E patients seen within 4 hours',
        short: 'A&E within 4 hours',
        unit: '%',
        higher_is_better: true,
        value: 72.1,
        national: 76.4,
        period: '2026-11',
        gap: -4.3,
        line: 'A&E within 4 hours is 72.1% here, against 76.4% nationally.',
      },
      {
        key: 'beds_occupancy',
        label: 'General and acute bed occupancy',
        short: 'Bed occupancy',
        unit: '%',
        higher_is_better: false,
        value: 95.2,
        national: 93.1,
        period: '2026-11',
        gap: 2.1,
        line: 'Bed occupancy is 95.2% here, against 93.1% nationally.',
      },
    ],
  };
}

const watch: Watch = {
  period: '2026-11',
  measures: [
    { key: 'ae_4h', label: 'A&E patients seen within 4 hours', short: 'A&E 4 hours', unit: '%', higher_is_better: true },
    { key: 'beds_occupancy', label: 'General and acute bed occupancy', short: 'Bed occupancy', unit: '%', higher_is_better: false },
  ],
  trusts: [
    trust('AAA', 'Alpha Trust', 1, 8, 'North West', 'QOP', 'NHS Greater Manchester ICB'),
    trust('BBB', 'Beta Trust', 2, 6, 'North West', 'QOP', 'NHS Greater Manchester ICB'),
    trust('CCC', 'Gamma Trust', 3, 4, 'London', 'QMF', 'NHS North East London ICB'),
  ],
  top: [],
  note: 'A count, not a score. Only measures with a like-for-like national figure are counted.',
};
watch.top = watch.trusts;

const index: SiteIndex = {
  generated: '2026-12-12',
  trust_count: 3,
  first_period: '2025-03',
  last_period: '2026-11',
  measures: [],
  standards: [],
  coverage: { parsed_areas: 14, total_areas: 65, note: '' },
  datasets: [],
  movers: [],
  trusts: [],
  watch,
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <WatchPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('WatchPage', () => {
  beforeEach(() => {
    vi.mocked(fetchSiteIndex).mockResolvedValue(index);
  });

  it('shows the heading, the top card and both measure lines', async () => {
    renderPage();
    expect(await screen.findByText('The Monday watch list.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Alpha Trust' })).toBeTruthy();
    expect(screen.getAllByText(/Worse than the national figure on/).length).toBeGreaterThan(0);
    expect(
      screen.getAllByText('A&E within 4 hours is 72.1% here, against 76.4% nationally.').length,
    ).toBeGreaterThan(0);
    expect(
      screen.getAllByText('Bed occupancy is 95.2% here, against 93.1% nationally.').length,
    ).toBeGreaterThan(0);
    expect(screen.getByText(/A count, not a score/)).toBeTruthy();
  });

  it('filters by region and reports how many trusts match', async () => {
    renderPage();
    await screen.findByText('The Monday watch list.');
    expect(screen.getByText('3 trusts shown, top 20 by count')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Region'), { target: { value: 'London' } });
    expect(screen.getByText('1 trust shown after filtering')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Alpha Trust' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Gamma Trust' })).toBeTruthy();
  });
});

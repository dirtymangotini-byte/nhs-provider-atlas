import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SiteIndex } from '../api/types';
import { fetchSiteIndex } from '../api/client';
import { TrustsPage } from './TrustsPage';

vi.mock('../api/client', () => ({
  fetchSiteIndex: vi.fn(),
  fetchBriefings: vi.fn(async () => ({ generated: null, method: '', pages: {} })),
}));

const index: SiteIndex = {
  generated: '2026-12-12',
  trust_count: 2,
  first_period: '2025-03',
  last_period: '2026-11',
  measures: [],
  standards: [],
  coverage: { parsed_areas: 14, total_areas: 65, note: '14 of 65 work areas are parsed.' },
  datasets: [],
  movers: [
    {
      key: 'ae_4h',
      label: 'A&E: attendances within 4 hours',
      period: '2026-11',
      up: [{ code: 'R1H', name: 'Barts Health NHS Trust', value: 74.9, change: 1.4 }],
      down: [{ code: 'RCF', name: 'Airedale NHS Foundation Trust', value: 50, change: -1.2 }],
    },
  ],
  trusts: [
    {
      code: 'RCF',
      name: 'Airedale NHS Foundation Trust',
      rating: 'Good',
      type: 'nhs_trust',
      town: 'Keighley',
      postcode: 'BD20 6TD',
      lat: 53.89,
      lon: -1.95,
      region: 'North East and Yorkshire',
      site_count: 2,
    },
    {
      code: 'R1H',
      name: 'Barts Health NHS Trust',
      rating: 'Requires improvement',
      type: 'nhs_trust',
      town: 'London',
      postcode: 'E1 1BB',
      lat: 51.51,
      lon: -0.06,
      region: 'London',
      site_count: 10,
    },
  ],
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <TrustsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('TrustsPage', () => {
  beforeEach(() => {
    vi.mocked(fetchSiteIndex).mockResolvedValue(index);
  });

  it('lists every trust and links to its page', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /Every NHS provider/ })).toBeVisible();

    const rows = await screen.findAllByRole('row');
    // One header row and two trust rows.
    expect(rows).toHaveLength(3);

    const table = within(screen.getByRole('table'));
    const link = table.getByRole('link', { name: 'Airedale NHS Foundation Trust' });
    expect(link).toHaveAttribute('href', '/trusts/RCF');
    expect(table.getByText('Barts Health NHS Trust')).toBeVisible();
  });

  it('filters by name and by region', async () => {
    renderPage();
    await screen.findByRole('table');

    const table = () => within(screen.getByRole('table'));

    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'barts' } });
    expect(table().queryByText('Airedale NHS Foundation Trust')).not.toBeInTheDocument();
    expect(table().getByText('Barts Health NHS Trust')).toBeVisible();

    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Region'), {
      target: { value: 'North East and Yorkshire' },
    });
    expect(table().getByText('Airedale NHS Foundation Trust')).toBeVisible();
    expect(table().queryByText('Barts Health NHS Trust')).not.toBeInTheDocument();
  });

  it('shows site counts and sorts by them', async () => {
    renderPage();
    await screen.findByRole('table');
    const table = within(screen.getByRole('table'));
    expect(table.getByRole('button', { name: /Sites/ })).toBeVisible();

    const firstRow = () => table.getAllByRole('row')[1];
    expect(firstRow()).toHaveTextContent('Airedale NHS Foundation Trust');

    fireEvent.click(table.getByRole('button', { name: /Sites/ }));
    expect(firstRow()).toHaveTextContent('Barts Health NHS Trust');
    expect(firstRow()).toHaveTextContent('10');
  });

  it('shows the biggest movers for A&E', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: 'Biggest movers this month' })).toBeVisible();
    expect(screen.getByText('Barts Health NHS Trust', { selector: '.mover-list a' })).toBeVisible();
  });
});

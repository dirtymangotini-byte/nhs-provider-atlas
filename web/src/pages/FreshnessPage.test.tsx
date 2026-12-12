import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SiteIndex } from '../api/types';
import { fetchSiteIndex } from '../api/client';
import { FreshnessPage } from './FreshnessPage';

vi.mock('../api/client', () => ({ fetchSiteIndex: vi.fn() }));

const index = {
  generated: '2026-12-12',
  trust_count: 0,
  first_period: '2019-03',
  last_period: '2026-11',
  measures: [],
  standards: [],
  coverage: { parsed_areas: 14, total_areas: 65, note: '' },
  datasets: [],
  movers: [],
  trusts: [],
  freshness: [
    {
      key: 'ambulance-quality-indicators',
      label: 'Ambulance quality indicators',
      latest: '2019-08',
      first: '2019-03',
      months: 6,
      cadence: 'Monthly',
      expected_period: '2019-09',
      expected: '2019-09-15',
      days_since: 2660,
      stale: true,
      rule: 'Monthly releases, about two weeks after the month ends',
      source_url: 'https://example.nhs.uk/ambulance',
    },
    {
      key: 'ae-waiting-times-and-activity',
      label: 'A&E waiting times and activity',
      latest: '2026-11',
      first: '2025-04',
      months: 20,
      cadence: 'Monthly',
      expected_period: '2026-12',
      expected: '2026-12-15',
      days_since: 12,
      stale: false,
      rule: 'Monthly releases, about two weeks after the month ends',
      source_url: 'https://example.nhs.uk/ae',
    },
  ],
} as unknown as SiteIndex;

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <FreshnessPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('FreshnessPage', () => {
  beforeEach(() => {
    vi.mocked(fetchSiteIndex).mockResolvedValue(index);
  });

  it('lists the datasets oldest first with a status chip', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: 'How old is each dataset?' })).toBeVisible();
    const rows = screen.getAllByRole('row').slice(1);
    expect(within(rows[0]).getByText('Ambulance quality indicators')).toBeVisible();
    expect(within(rows[0]).getByText('Overdue')).toBeVisible();
    expect(within(rows[1]).getByText('Current')).toBeVisible();
    expect(within(rows[0]).getByText('2,660')).toBeVisible();
  });

  it('links the source and explains the expected date', async () => {
    renderPage();
    const links = await screen.findAllByRole('link', { name: 'Source ↗' });
    expect(links[0]).toHaveAttribute('href', 'https://example.nhs.uk/ambulance');
    expect(screen.getByText(/not a promise from the publisher/)).toBeVisible();
    expect(screen.getByText(/may still be late rather than missing/)).toBeVisible();
  });

  it('says when freshness data is absent', async () => {
    vi.mocked(fetchSiteIndex).mockResolvedValue({ ...index, freshness: undefined });
    renderPage();
    expect(await screen.findByText(/does not hold freshness dates/)).toBeVisible();
  });
});

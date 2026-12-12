import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchSiteIndex } from '../api/client';
import type { SiteIndex } from '../api/types';
import { DownloadsPage, periodLabel, periodRange } from './DownloadsPage';

vi.mock('../api/client', () => ({
  fetchSiteIndex: vi.fn(),
  fetchDirectoryIndex: vi.fn().mockResolvedValue({
    generated: '2026-12-12',
    total: 325225,
    open: 275674,
    with_location: 321400,
    rated: 35086,
    unrated: 290139,
    rating_records: 35438,
    unrated_note: 'CQC publishes an overall rating for the services it regulates.',
    regions: [],
    types: [],
    sectors: [],
    ratings: [],
    note: 'Full provider directory.',
    source: 'ODS and CQC',
    licence: 'Open Government Licence v3.0',
    bytes: 84200000,
    largest_file_bytes: 4070000,
  }),
  publicDataUrl: (path: string) => `/data/${path}`,
}));

const index: SiteIndex = {
  generated: '2026-12-12',
  trust_count: 143,
  first_period: '2025-03',
  last_period: '2026-11',
  measures: [],
  standards: [],
  coverage: {
    parsed_areas: 14,
    total_areas: 65,
    note: '14 of the 65 NHS England statistics work areas are parsed.',
  },
  datasets: [
    {
      key: 'ae',
      label: 'A&E waiting times and activity',
      source_url: 'https://www.england.nhs.uk/statistics/statistical-work-areas/ae-waiting-times-and-activity/',
      licence: 'Open Government Licence v3.0',
      first: '2025-04',
      last: '2026-11',
      months: 17,
      trusts: 143,
      facts: 84275,
      csv: 'downloads/ae.csv',
    },
    {
      key: 'rtt',
      label: 'Referral to treatment waiting times',
      source_url: 'https://www.england.nhs.uk/statistics/statistical-work-areas/rtt-waiting-times/',
      licence: 'Open Government Licence v3.0',
      first: '2025-11',
      last: '2026-10',
      months: 12,
      trusts: 141,
      facts: 298080,
      csv: 'downloads/rtt.csv',
    },
  ],
  movers: [],
  trusts: [],
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <DownloadsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('DownloadsPage', () => {
  beforeEach(() => {
    vi.mocked(fetchSiteIndex).mockResolvedValue(index);
  });

  it('labels a period as a month and a year', () => {
    expect(periodLabel('2026-11')).toBe('November 2026');
    expect(periodRange('2025-04', '2026-11')).toBe('April 2025 to November 2026');
  });

  it('lists each dataset with its source, period and CSV link', async () => {
    renderPage();
    await screen.findByText('A&E waiting times and activity');
    expect(screen.getByText('Referral to treatment waiting times')).toBeInTheDocument();
    expect(screen.getByText('April 2025 to November 2026')).toBeInTheDocument();
    expect(screen.getAllByText('Open Government Licence v3.0').length).toBe(2);
    const links = screen.getAllByRole('link', { name: 'CSV' });
    expect(links[0]).toHaveAttribute('href', expect.stringContaining('downloads/ae.csv'));
    expect(screen.getAllByRole('link', { name: 'NHS England' })[0]).toHaveAttribute(
      'href',
      expect.stringContaining('ae-waiting-times-and-activity'),
    );
  });

  it('says how many work areas are parsed', async () => {
    renderPage();
    await waitFor(() => expect(screen.getByText(/14 of the 65/)).toBeInTheDocument());
    expect(screen.getByText(/not the full published file/i)).toBeInTheDocument();
  });

  it('links the JSON files the site serves', async () => {
    renderPage();
    await screen.findByText('A&E waiting times and activity');
    expect(screen.getByRole('link', { name: 'data/index.json' })).toHaveAttribute(
      'href',
      '/data/index.json',
    );
  });
});

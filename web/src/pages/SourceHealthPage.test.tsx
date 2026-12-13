import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SiteIndex, Sources } from '../api/types';
import { fetchSiteIndex, fetchSources } from '../api/client';
import { SourceHealthPage } from './SourceHealthPage';

vi.mock('../api/client', () => ({
  fetchSources: vi.fn(),
  fetchSiteIndex: vi.fn(),
}));

const sources: Sources = {
  generated: '2026-12-12',
  work_areas: [
    {
      dataset: 'ae-waiting-times-and-activity',
      title: 'A&E Attendances and Emergency Admissions',
      page_url: 'https://example.nhs.uk/ae',
      status: 'ingested',
      level: 'Trust',
      cadence: 'Monthly',
      trusts: 143,
      facts: 100,
      latest: '2026-11',
      last_refresh: '2026-12-12T00:00:00Z',
      reason: '',
    },
    {
      dataset: 'dental',
      title: 'Dental commissioning',
      page_url: 'https://example.nhs.uk/dental',
      status: 'not ingested',
      level: '',
      cadence: '',
      trusts: 0,
      facts: 0,
      latest: '',
      last_refresh: '',
      reason: 'No parser and no joinable trust-level file in this build.',
    },
    {
      dataset: 'decontamination',
      title: 'Decontamination returns',
      page_url: '',
      status: 'rejected',
      level: 'Trust',
      cadence: 'Annual',
      trusts: 0,
      facts: 0,
      latest: '',
      last_refresh: '',
      reason: 'No current open return was found.',
    },
  ],
  measures: [],
  nof: { nof: 86, nof_held: 11, nof_missing: 75 },
  note: '',
};

const index = {
  generated: '2026-12-12',
  trust_count: 143,
  first_period: '2025-04',
  last_period: '2026-11',
  measures: [],
  standards: [],
  coverage: { parsed_areas: 18, total_areas: 65, note: '' },
  datasets: [],
  movers: [],
  trusts: [],
  freshness: [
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
      stale: true,
      rule: 'Monthly releases',
      source_url: 'https://example.nhs.uk/ae',
    },
  ],
} as unknown as SiteIndex;

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <SourceHealthPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('SourceHealthPage', () => {
  beforeEach(() => {
    vi.mocked(fetchSources).mockResolvedValue(sources);
    vi.mocked(fetchSiteIndex).mockResolvedValue(index);
  });

  it('shows factual status counts and the publication caveat', async () => {
    renderPage();
    expect(
      await screen.findByRole('heading', { name: 'Is each publication current, late or absent?' }),
    ).toBeVisible();
    expect(screen.getByText(/publication check, not a live feed/)).toBeVisible();
    const table = screen.getByRole('table');
    expect(within(table).getByText('Stale')).toBeVisible();
    expect(within(table).getByText('No parser')).toBeVisible();
    expect(within(table).getByText('Rejected')).toBeVisible();
  });

  it('filters by status and search text', async () => {
    renderPage();
    const table = await screen.findByRole('table');
    expect(within(table).getAllByRole('row')).toHaveLength(4);

    fireEvent.change(screen.getByLabelText('Search title or reason'), {
      target: { value: 'dental' },
    });
    await waitFor(() => expect(within(table).getAllByRole('row')).toHaveLength(2));
    expect(within(table).getByText('Dental commissioning')).toBeVisible();
    expect(within(table).queryByText('A&E Attendances and Emergency Admissions')).toBeNull();

    fireEvent.change(screen.getByLabelText('Search title or reason'), {
      target: { value: '' },
    });
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'Rejected' } });
    await waitFor(() => expect(within(table).getAllByRole('row')).toHaveLength(2));
    expect(within(table).getByText('Decontamination returns')).toBeVisible();
  });
});

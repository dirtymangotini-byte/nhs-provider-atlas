import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DirectoryIndex, SiteIndex, Sources } from '../api/types';
import { fetchDirectoryIndex, fetchSiteIndex, fetchSources } from '../api/client';
import { CommunityPage } from './CommunityPage';

vi.mock('../api/client', () => ({
  fetchDirectoryIndex: vi.fn(),
  fetchSources: vi.fn(),
  fetchSiteIndex: vi.fn(),
}));

const directory = {
  generated: '2026-12-12',
  total: 1000,
  open: 900,
  with_location: 950,
  rated: 200,
  unrated: 800,
  rating_records: 210,
  unrated_note: 'Most ODS-only records are not rated.',
  regions: [
    { name: 'London', slug: 'london', count: 300, files: [] },
    { name: 'No region recorded', slug: 'no-region', count: 20, files: [] },
  ],
  types: [
    { type: 'gp_practice', count: 100 },
    { type: 'gp', count: 200 },
    { type: 'dentist', count: 50 },
    { type: 'pharmacy', count: 70 },
    { type: 'care_home', count: 30 },
    { type: 'community_service', count: 20 },
    { type: 'clinic', count: 10 },
    { type: 'home_care', count: 40 },
  ],
  sectors: [],
  ratings: [
    { rating: 'Outstanding', count: 20 },
    { rating: 'Good', count: 150 },
    { rating: 'Requires improvement', count: 25 },
    { rating: 'Inadequate', count: 5 },
  ],
  note: '',
  source: 'NHS England Organisation Data Service and Care Quality Commission',
  licence: 'Open Government Licence v3.0',
  bytes: 1,
  largest_file_bytes: 1,
} as unknown as DirectoryIndex;

const sources: Sources = {
  generated: '2026-12-12',
  work_areas: [
    {
      dataset: 'community-health-services-waiting-lists',
      title: 'Community health services waiting lists',
      page_url: 'https://example.nhs.uk/community',
      status: 'ingested',
      level: 'Provider',
      cadence: 'Monthly',
      trusts: 0,
      facts: 100,
      latest: '2026-09',
      last_refresh: '2026-12-12',
      reason: '',
    },
    {
      dataset: 'gp-patient-survey',
      title: 'GP Patient Survey dental statistics',
      page_url: 'https://example.nhs.uk/gp-survey',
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
      dataset: 'ae-waiting-times-and-activity',
      title: 'A&E Attendances and Emergency Admissions',
      page_url: 'https://example.nhs.uk/ae',
      status: 'ingested',
      level: 'Trust',
      cadence: 'Monthly',
      trusts: 143,
      facts: 50,
      latest: '2026-11',
      last_refresh: '2026-12-12',
      reason: '',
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
  freshness: [],
} as unknown as SiteIndex;

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <CommunityPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('CommunityPage', () => {
  beforeEach(() => {
    vi.mocked(fetchDirectoryIndex).mockResolvedValue(directory);
    vi.mocked(fetchSources).mockResolvedValue(sources);
    vi.mocked(fetchSiteIndex).mockResolvedValue(index);
  });

  it('counts the six primary and community groups', async () => {
    renderPage();
    expect(
      await screen.findByRole('heading', { name: 'The care outside hospital, counted honestly.' }),
    ).toBeVisible();
    const table = screen.getAllByRole('table')[0];
    expect(within(table).getByText('GP practice and GP records')).toBeVisible();
    expect(within(table).getByText('300')).toBeVisible();
    expect(within(table).getByText('Dental practices')).toBeVisible();
    expect(within(table).getByText('Community services and clinics')).toBeVisible();
  });

  it('states that type-level CQC ratings are not held', async () => {
    renderPage();
    expect(await screen.findByText(/does not hold a type-level rating/)).toBeVisible();
    expect(screen.getByText(/200 of 1,000 directory records/)).toBeVisible();
  });

  it('lists relevant sources and the missing access measures', async () => {
    renderPage();
    expect(await screen.findByText('GP Patient Survey dental statistics')).toBeVisible();
    expect(screen.getByText(/no provider-level appointment/)).toBeVisible();
    expect(screen.getByText(/community health services waiting list is national/)).toBeVisible();
    expect(screen.queryByText('A&E Attendances and Emergency Admissions')).toBeNull();
  });
});

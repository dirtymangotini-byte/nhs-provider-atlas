import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NhseStatistics } from '../api/nhse-types';
import { fetchNhseStatistics } from '../api/client';
import { StatisticsPage } from './StatisticsPage';

vi.mock('../api/client', () => ({
  fetchNhseStatistics: vi.fn(),
}));

const stats: NhseStatistics = {
  generated: '2026-12-14T23:31:42+00:00',
  status: 'ok',
  run: {
    run_id: '2026-12-14T22:53:18+00:00-11c1fb',
    started_at: '2026-12-14T22:53:18+00:00',
    finished_at: '2026-12-14T23:31:42+00:00',
    seconds: 2304.2,
    base_url: 'https://www.england.nhs.uk',
    discovery: 'rest',
    exit_code: 0,
    regression: false,
  },
  totals: {
    areas: 3,
    ok: 1,
    failed: 0,
    empty: 1,
    skipped: 0,
    files_fetched: 7,
    files_cached: 156,
    rows_in: 3159,
    rows_out: 29087,
    metrics: 56,
    unmatched: 1,
  },
  failed: [],
  changes: { new_files: 19, new_periods: 0, changed_values: 8154, areas_missing: [] },
  notes: ['Areas read from the JSON index at /statistics/wp-json/.'],
  areas: [
    {
      slug: 'maternity',
      name: 'Maternity',
      url: 'https://www.england.nhs.uk/statistics/statistical-work-areas/maternity/',
      status: 'ok',
      error: null,
      period: 'November 2026',
      period_kind: 'month',
      period_start: '2026-11-01',
      period_end: '2026-11-30',
      files: 2,
      rows_in: 3155,
      rows_out: 29083,
      metrics: 55,
      notes: [],
      latest_file: {
        file_name: 'maternity-november-2026.csv',
        url: 'https://www.england.nhs.uk/statistics/uploads/2026/12/maternity-november-2026.csv',
        format: 'csv',
        bytes: 1000,
        sha256: 'abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789',
        fetched_at: '2026-12-14T12:30:00+00:00',
        from_cache: false,
      },
    },
    {
      slug: 'child-immunisation',
      name: 'Child immunisation',
      url: 'https://www.england.nhs.uk/statistics/statistical-work-areas/child-immunisation/',
      status: 'empty',
      error: null,
      period: null,
      period_kind: null,
      period_start: null,
      period_end: null,
      files: 0,
      rows_in: 0,
      rows_out: 0,
      metrics: 0,
      notes: [
        'no data files for the latest period',
        'Childhood vaccination coverage is published by UKHSA and NHS Digital on other sites.',
      ],
      latest_file: null,
    },
    {
      slug: 'dental-commissioning',
      name: 'Dental commissioning',
      url: 'https://www.england.nhs.uk/statistics/statistical-work-areas/dental-commissioning/',
      status: 'empty',
      error: null,
      period: null,
      period_kind: null,
      period_start: null,
      period_end: null,
      files: 0,
      rows_in: 0,
      rows_out: 0,
      metrics: 0,
      notes: [],
      latest_file: null,
    },
  ],
  unmatched: {
    count: 1,
    names: [{ area: 'maternity', name: 'A HOSPITAL NOT IN THE LIST', rows: 4 }],
  },
  excluded: {
    count: 1,
    names: [
      {
        area: 'maternity',
        name: '10',
        rows: 1,
        reason: 'Numeric row label, not a provider or an atlas area.',
      },
    ],
  },
  source: {
    title: 'NHS England statistics',
    site: 'https://www.england.nhs.uk',
    licence: 'Open Government Licence v3.0',
    licence_url: 'https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/',
  },
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <StatisticsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('StatisticsPage', () => {
  beforeEach(() => {
    vi.mocked(fetchNhseStatistics).mockResolvedValue(stats);
  });

  it('shows the run totals, the source date and each work area', async () => {
    renderPage();
    expect(
      await screen.findByRole('heading', { name: 'What the monthly statistics ingest holds' }),
    ).toBeVisible();
    expect(screen.getByText(/Last run finished 14 Dec 2026, 23:31 UTC/)).toBeVisible();
    expect(screen.getByText(/not a live feed/)).toBeVisible();

    const table = screen.getByRole('table', { name: /One row per NHS England statistics work area/ });
    expect(within(table).getAllByRole('row')).toHaveLength(4);
    expect(within(table).getByText('Maternity')).toBeVisible();
    expect(within(table).getByText('November 2026')).toBeVisible();
    expect(within(table).getByText('29,083')).toBeVisible();
    expect(within(table).getByText(/fetched 14 Dec 2026/)).toBeVisible();
    expect(within(table).getByRole('link', { name: 'maternity-november-2026.csv' })).toBeVisible();

    // An area with no data file says "not held" for its period and figures.
    const emptyRow = within(table).getByText('Child immunisation').closest('tr') as HTMLElement;
    expect(within(emptyRow).getByText('Not held')).toBeVisible();
    expect(within(emptyRow).getAllByText('not held').length).toBeGreaterThanOrEqual(4);
    expect(within(emptyRow).queryByText('0')).toBeNull();
    expect(within(emptyRow).getByText(/published by UKHSA/)).toBeVisible();
  });

  it('lists unmatched provider names and says no code is guessed', async () => {
    renderPage();
    await screen.findByRole('table', { name: /One row per NHS England statistics work area/ });
    expect(screen.getByText(/no code is guessed/)).toBeVisible();
    const summary = screen.getByText('Show the 1 unmatched names');
    fireEvent.click(summary);
    expect(screen.getByText('A HOSPITAL NOT IN THE LIST')).toBeVisible();
  });

  it('lists excluded names separately with their reason', async () => {
    renderPage();
    await screen.findByRole('table', { name: /One row per NHS England statistics work area/ });
    expect(screen.getByText(/not counted in the unmatched total/)).toBeVisible();
    fireEvent.click(screen.getByText('Show the 1 excluded names'));
    expect(screen.getByText('Numeric row label, not a provider or an atlas area.')).toBeVisible();
  });

  it('shows the changes since the previous run', async () => {
    renderPage();
    await screen.findByRole('table', { name: /One row per NHS England statistics work area/ });
    expect(screen.getByText(/19 new or changed source/)).toBeVisible();
    expect(screen.getByText(/8,154 metrics whose values changed/)).toBeVisible();
    expect(screen.getByText(/No area from the previous run is missing/)).toBeVisible();
  });

  it('shows a clear alert when the last run failed', async () => {
    vi.mocked(fetchNhseStatistics).mockResolvedValue({
      ...stats,
      status: 'failed',
      failed: [{ slug: 'maternity', name: 'Maternity', error: 'the page moved' }],
      changes: { ...stats.changes, areas_missing: ['vte'] },
      run: { ...stats.run, exit_code: 1, regression: true },
      totals: { ...stats.totals, failed: 1, ok: 0 },
    });
    renderPage();
    const alert = await screen.findByRole('alert');
    expect(within(alert).getByText(/exited with code 1/)).toBeVisible();
    expect(within(alert).getByText(/the page moved/)).toBeVisible();
    expect(within(alert).getByText(/vte/)).toBeVisible();
  });
});

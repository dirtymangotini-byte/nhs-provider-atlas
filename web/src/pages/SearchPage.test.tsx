import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SearchIndex } from '../api/types';
import { fetchSearchIndex } from '../api/client';
import { SearchPage, filterSearchGroups, pageEntries, buildSearchGroups } from './SearchPage';

vi.mock('../api/client', () => ({
  fetchSearchIndex: vi.fn(),
}));

const index: SearchIndex = {
  schema: 'atlas-search-index/1',
  generated: '2026-12-21',
  counts: { trusts: 1, curated: 1, coverage: 0, providerMetrics: 1, datasets: 1 },
  note: 'Names and labels only.',
  sources: ['NHS Digital'],
  areas: ['hospital-activity'],
  metricTables: ['NHS Digital A&E activity'],
  trusts: [
    [
      'RNS',
      'Northampton General Hospital NHS Trust',
      'Midlands',
      'NHS Northamptonshire Integrated Care Board',
      'Acute',
    ],
  ],
  curated: [['ae_4h', 'A&E patients seen within 4 hours', '%', 'Urgent and emergency care']],
  coverage: [],
  providerMetrics: [
    ['nhs-digital-ae__left-department-total', 'LEFT_DEPARTMENT_TOTAL', 0, 'count'],
  ],
  datasets: [[0, 0, 'ae-2526-ecds-open-data-csv', '2025-26', 'ok', 448109]],
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/search']}>
        <SearchPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('SearchPage', () => {
  beforeEach(() => {
    vi.mocked(fetchSearchIndex).mockResolvedValue(index);
  });

  it('shows the search heading and the note that value figures are not searched', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: 'Search the atlas.' })).toBeVisible();
    expect(screen.getByText(/does not look for value figures/)).toBeVisible();
    expect(await screen.findByText(/Matches for|Type a name or word/)).toBeTruthy();
    expect(await screen.findByRole('link', { name: 'Northampton General Hospital NHS Trust' })).toHaveAttribute(
      'href',
      '/trusts/RNS',
    );
    expect(screen.getByRole('link', { name: 'A&E patients seen within 4 hours' })).toHaveAttribute(
      'href',
      '/data/metric?metric=ae_4h',
    );
    expect(screen.getByRole('link', { name: 'ae-2526-ecds-open-data-csv' })).toHaveAttribute(
      'href',
      '/published',
    );
  });

  it('filters every type and narrows the results', async () => {
    renderPage();
    const input = await screen.findByLabelText('Search pages, trusts, measures or datasets');
    fireEvent.change(input, { target: { value: 'Northampton' } });
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/1 match/));
    expect(screen.getByRole('link', { name: 'Northampton General Hospital NHS Trust' })).toBeVisible();
    expect(screen.queryByRole('link', { name: 'A&E patients seen within 4 hours' })).toBeNull();

    fireEvent.change(screen.getByLabelText('Type'), { target: { value: 'datasets' } });
    fireEvent.change(input, { target: { value: 'ecds' } });
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/1 match/));
    expect(screen.getByRole('link', { name: 'ae-2526-ecds-open-data-csv' })).toBeVisible();
    expect(screen.queryByRole('link', { name: 'Northampton General Hospital NHS Trust' })).toBeNull();

    fireEvent.change(screen.getByLabelText('Type'), { target: { value: 'measures' } });
    fireEvent.change(input, { target: { value: 'left department' } });
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/1 match/));
    expect(screen.getByRole('link', { name: 'LEFT_DEPARTMENT_TOTAL' })).toHaveAttribute(
      'href',
      '/data/metric?metric=nhs-digital-ae__left-department-total',
    );
  });

  it('shows a plain empty state when nothing matches', async () => {
    renderPage();
    const input = await screen.findByLabelText('Search pages, trusts, measures or datasets');
    fireEvent.change(input, { target: { value: 'zzzz-no-match' } });
    expect(await screen.findByText(/No page, trust, measure or dataset matches/)).toBeVisible();
  });

  it('lists menu pages once and keeps the working simulate route only', () => {
    const entries = pageEntries();
    const paths = entries.map((entry) => entry.path);
    expect(paths).toContain('/search');
    expect(paths.filter((path) => path === '/simulate')).toHaveLength(1);
    expect(paths).not.toContain('/escalation');
    expect(new Set(paths).size).toBe(paths.length);
    expect(entries.find((entry) => entry.path === '/search')?.label).toBe('Search everything');
  });

  it('deduplicates measures between curated and coverage lists', () => {
    const withCoverage: SearchIndex = {
      ...index,
      coverage: [['ae_4h', 'A&E patients seen within 4 hours', '%', 'ae-waiting-times-and-activity']],
    };
    const groups = buildSearchGroups(withCoverage);
    expect(groups.measures.filter((row) => row.label === 'A&E patients seen within 4 hours')).toHaveLength(1);
    const filtered = filterSearchGroups(groups, 'waiting', 'measures');
    expect(filtered.trusts).toHaveLength(0);
    expect(filtered.datasets).toHaveLength(0);
  });
});

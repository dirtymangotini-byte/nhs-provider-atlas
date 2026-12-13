import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SiteIndex, TrustDetail } from '../api/types';
import { fetchSiteIndex, fetchTrust } from '../api/client';
import { ComparePage } from './ComparePage';

vi.mock('../api/client', () => ({
  fetchSiteIndex: vi.fn(),
  fetchTrust: vi.fn(),
}));

const index = {
  first_period: '2025-01',
  last_period: '2026-11',
  trust_count: 2,
  measures: [
    {
      key: 'ae_4h',
      label: 'A&E patients seen within 4 hours',
      short: 'A&E 4h',
      unit: '%',
      higher_is_better: true,
      standard: 92,
      months: 12,
      first: '2025-01',
      last: '2026-11',
    },
  ],
  funnels: [
    {
      key: 'ae_4h',
      label: 'A&E patients seen within 4 hours',
      unit: '%',
      higher_is_better: true,
      average: 70.5,
    },
  ],
  freshness: [],
  trusts: [
    {
      code: 'R0A',
      name: 'Manchester University NHS Foundation Trust',
      rating: null,
      type: 'nhs_trust',
      provider_type: 'acute',
      provider_type_label: 'Acute',
      town: 'Manchester',
      postcode: 'M13 9WL',
      lat: 53.46,
      lon: -2.22,
      region: 'North West',
      ae_4h: 74.2,
      site_count: 10,
    },
    {
      code: 'R1H',
      name: 'Barts Health NHS Trust',
      rating: null,
      type: 'nhs_trust',
      provider_type: 'acute',
      provider_type_label: 'Acute',
      town: 'London',
      postcode: 'E1 1BB',
      lat: 51.51,
      lon: -0.06,
      region: 'London',
      ae_4h: 68,
      site_count: 4,
    },
  ],
} as unknown as SiteIndex;

const trust = {
  code: 'R0A',
  name: 'Manchester University NHS Foundation Trust',
  measures: [
    {
      key: 'ae_4h',
      label: 'A&E patients seen within 4 hours',
      short: 'A&E 4h',
      unit: '%',
      higher_is_better: true,
      standard: 92,
      values: [['2026-11', 74.2]],
      latest: 74.2,
      change: 1,
      direction: 'improving',
    },
  ],
} as unknown as TrustDetail;

function renderPage(entry = '/compare?codes=R0A&measures=ae_4h') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[entry]}>
        <ComparePage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('ComparePage', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.mocked(fetchSiteIndex).mockResolvedValue(index);
    vi.mocked(fetchTrust).mockResolvedValue(trust);
  });

  it('shows the selected trust with its latest value, national and difference', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /Compare providers/ })).toBeVisible();
    const table = within(await screen.findByRole('table'));
    expect(await table.findByText('74.2%')).toBeVisible();
    expect(table.getByText('70.5%')).toBeVisible();
    expect(table.getByText('+3.7 pp')).toBeVisible();
    expect(table.getByText('Better than national')).toBeVisible();
    expect(table.getByText('2026-11')).toBeVisible();
  });

  it('filters the provider picker by search text', async () => {
    renderPage('/compare');
    const picker = within(await screen.findByRole('group', { name: 'Provider choices' }));
    expect(picker.getByText('Manchester University NHS Foundation Trust')).toBeVisible();
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'barts' } });
    expect(picker.queryByText('Manchester University NHS Foundation Trust')).not.toBeInTheDocument();
    expect(picker.getByText('Barts Health NHS Trust')).toBeVisible();
  });

  it('explains an empty selection instead of drawing an empty table', async () => {
    renderPage('/compare?codes=&measures=ae_4h');
    expect(await screen.findByText(/Choose at least one provider/)).toBeVisible();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('keeps keyboard focus in the group builder when renaming and deleting', async () => {
    renderPage();
    await screen.findByRole('table');
    fireEvent.change(screen.getByLabelText('Group name'), { target: { value: 'Acute group' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save group' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Rename' }));
    expect(screen.getByLabelText('New name for Acute group')).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('button', { name: 'Rename' })).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(screen.getByText('Save this peer group')).toHaveFocus();
  });

  it('saves and applies a local group', async () => {
    renderPage();
    await screen.findByRole('table');
    fireEvent.change(screen.getByLabelText('Group name'), { target: { value: 'Acute group' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save group' }));
    expect(await screen.findByText('Acute group')).toBeVisible();
    expect(localStorage.getItem('atlas.compareGroups.v1')).toContain('R0A');
  });
});

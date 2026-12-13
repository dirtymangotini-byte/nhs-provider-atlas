import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { WinterWeek } from '../api/programme2-types';
import { fetchWinterWeek } from '../api/client';
import { WinterWeekPage } from './WinterWeekPage';

vi.mock('../api/client', () => ({
  fetchWinterWeek: vi.fn(),
  fetchManifest: vi.fn(),
}));

const empty = {
  value: null,
  last_year: null,
  range_min: null,
  range_max: null,
  days: 0,
  range_years: [],
};

const payload: WinterWeek = {
  generated: '2026-12-13',
  week_end: '2026-12-06',
  last_year_week_end: '2025-12-07',
  range_week_ends: ['2023-12-10', '2024-12-08', '2025-12-07'],
  source: {
    name: 'NHS England, UEC daily sitrep',
    url: 'https://example.nhs.uk/sitrep.xlsx',
    published: '2026-12-10',
    fetched: '2026-12-13',
  },
  discharge_source: {
    name: 'NHS England, Acute discharge sitrep',
    url: 'https://example.nhs.uk/discharge.xlsx',
    published: '2026-12-10',
    fetched: '2026-12-13',
  },
  measures: [
    {
      key: 'occupancy',
      label: 'General and acute bed occupancy',
      unit: '%',
      about: 'Occupied bed-days divided by open bed-days.',
    },
    {
      key: 'flu',
      label: 'Flu patients in general and acute beds',
      unit: 'beds',
      about: 'Mean daily count of patients with flu.',
    },
    {
      key: 'norovirus',
      label: 'Adult D&V and norovirus beds closed',
      unit: 'beds',
      about: 'Mean daily count of closed beds.',
    },
    {
      key: 'discharges',
      label: 'Patients discharged a day',
      unit: 'patients',
      about: 'Mean daily discharges.',
    },
  ],
  national: {
    occupancy: {
      value: 94.9,
      last_year: 94.5,
      range_min: 93.1,
      range_max: 94.9,
      days: 7,
      range_years: [2023, 2024, 2025],
    },
    flu: {
      value: 5566.6,
      last_year: 2550.6,
      range_min: 383.6,
      range_max: 2550.6,
      days: 7,
      range_years: [2023, 2024, 2025],
    },
    norovirus: {
      value: 302.3,
      last_year: 445.4,
      range_min: 445.4,
      range_max: 1015,
      days: 7,
      range_years: [2023, 2024, 2025],
    },
    discharges: {
      value: 9582.3,
      last_year: 9586.3,
      range_min: 9586.3,
      range_max: 9981,
      days: 7,
      range_years: [2024, 2025],
    },
  },
  rows: [
    {
      code: 'R0A',
      name: 'Manchester University NHS Foundation Trust',
      occupancy: {
        value: 94.9,
        last_year: 92.1,
        range_min: 92,
        range_max: 94,
        days: 7,
        range_years: [2023, 2024, 2025],
      },
      flu: empty,
      norovirus: {
        value: 0,
        last_year: 0,
        range_min: 0,
        range_max: 0,
        days: 7,
        range_years: [2023, 2024, 2025],
      },
      discharges: {
        value: 236.7,
        last_year: 239.4,
        range_min: 238.4,
        range_max: 239.4,
        days: 7,
        range_years: [2024, 2025],
      },
    },
  ],
  limits: ['A missing day is not a zero day.'],
  not_held: [
    {
      key: 'discharges_2023',
      label: 'Trust-level discharges for 2023',
      why: 'The 2023-24 file publishes national and regional totals only.',
    },
  ],
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <WinterWeekPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('WinterWeekPage', () => {
  beforeEach(() => {
    vi.mocked(fetchWinterWeek).mockResolvedValue(payload);
  });

  it('names the week-ending date and cites every measure and trust figure', async () => {
    renderPage();
    expect(
      await screen.findByRole('heading', { name: 'This week against the last three winters' }),
    ).toBeVisible();
    const cites = await screen.findAllByRole('button', { name: /^Cite:/ });
    expect(document.body.textContent).toContain('week ending 6 December 2026');
    expect(screen.getByText(/Trust-level discharges for 2023/)).toBeVisible();
    expect(cites.length).toBeGreaterThanOrEqual(8);
  });

  it('shows not held where a trust has no value', async () => {
    renderPage();
    const links = await screen.findAllByRole('link', {
      name: 'Manchester University NHS Foundation Trust',
    });
    expect(links.length).toBeGreaterThan(0);
    expect(screen.getAllByText('Not held').length).toBeGreaterThan(0);
  });
});

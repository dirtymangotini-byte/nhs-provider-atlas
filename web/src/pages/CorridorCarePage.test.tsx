import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CorridorCare } from '../api/programme-types';
import { fetchCorridorCare } from '../api/client';
import { CorridorCarePage } from './CorridorCarePage';

vi.mock('../api/client', () => ({
  fetchCorridorCare: vi.fn(),
  fetchManifest: vi.fn(),
}));

const payload = {
  generated: '2026-12-13',
  period: '2026-11',
  published: '2026-12-10',
  collection_start: '2026-05',
  source: 'NHS England, Corridor care experimental collection, November 2026',
  source_url: 'https://example.nhs.uk/corridor',
  definition:
    'A count of patients who received corridor care for more than 45 minutes in the emergency department.',
  change_note:
    'The definition began in May 2026. Months before May 2026 are not comparable and are not shown.',
  target: {
    date: '2027-03-31',
    episodes_per_day: 2000,
    providers_with_zero: 40,
    max_rate_per_100_type1: 10,
    source: 'NHS England, Eradicating corridor care',
    source_url: 'https://example.nhs.uk/corridor-plan',
    source_date: '2026-12-07',
  },
  groups: {
    A: 'Reporting zero ED episodes of care in October 2026.',
    B: 'Above zero and up to 2% of Type 1 attendances in October 2026.',
    C: 'Above 2% and up to 10% of Type 1 attendances in October 2026.',
    D: 'Above 10% of Type 1 attendances in October 2026.',
  },
  history: [
    {
      period: '2026-04',
      ed_episodes_per_day: 3000,
      ward_patients_per_day: 900,
      published: '2026-05-10',
    },
    {
      period: '2026-11',
      ed_episodes_per_day: 2895.4,
      ward_patients_per_day: 931.2,
      published: '2026-12-10',
    },
  ],
  rows: [
    {
      trust_code: 'R01',
      trust_name: 'Reported Trust',
      group: 'D',
      ed_episodes_per_day: 12.5,
      ward_patients_per_day: 3.2,
      rate_per_100_type1: null,
    },
    {
      trust_code: 'R02',
      trust_name: 'No Report Trust',
      group: null,
      ed_episodes_per_day: null,
      ward_patients_per_day: null,
      rate_per_100_type1: null,
    },
  ],
  summary: {
    providers_reporting: 1,
    trust_sum_episodes_per_day: 12.5,
    england: {
      ed_episodes_per_day: 2895.4,
      ward_patients_per_day: 931.2,
      note: 'England average.',
    },
    providers_at_zero: 28,
    group_counts: { A: 22, B: 18, C: 61, D: 19 },
  },
  not_held: [
    {
      key: 'rate_per_100_type1',
      label: 'Episodes per 100 Type 1 attendances',
      why: 'The atlas holds no Type 1 attendance split.',
    },
  ],
  limits: [
    'A count is an episode, not a person.',
    'The collection began in May 2026.',
  ],
} as unknown as CorridorCare;

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <CorridorCarePage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('CorridorCarePage', () => {
  beforeEach(() => {
    vi.mocked(fetchCorridorCare).mockResolvedValue(payload);
  });

  it('shows not held for a trust that did not report, never zero', async () => {
    renderPage();
    const row = (await screen.findByRole('row', { name: /No Report Trust/ })) as HTMLElement;
    expect(within(row).getAllByText('Not held').length).toBeGreaterThan(0);
    expect(within(row).queryByText('0.0')).toBeNull();
  });

  it('offers a cite action for a reported figure', async () => {
    renderPage();
    expect(
      await screen.findByRole('button', {
        name: 'Cite: Corridor care episodes over 45 minutes — Reported Trust',
      }),
    ).toBeVisible();
  });

  it('drops a history month before May 2026', async () => {
    renderPage();
    await screen.findByText('Reported Trust');
    expect(screen.queryByText('April 2026')).toBeNull();
    expect(screen.getByText('November 2026')).toBeVisible();
  });
});

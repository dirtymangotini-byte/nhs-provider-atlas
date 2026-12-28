import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Standards2027 } from '../api/programme-types';
import { fetchStandards2027 } from '../api/client';
import { CurrentStandardsPage } from './CurrentStandardsPage';

vi.mock('../api/client', () => ({
  fetchStandards2027: vi.fn(),
  fetchManifest: vi.fn(),
}));

const payload: Standards2027 = {
  generated: '2026-12-28',
  checked: {
    date: '2026-12-28',
    period: '2026-10',
    source: 'NHS England published monthly statistics',
  },
  target_month: '2027-03',
  target_date: '2027-03-31',
  floors: [
    {
      key: 'ae_4h_82',
      measure: 'ae_4h',
      label: 'A&E four-hour',
      floor: 82,
      unit: '%',
      higher_is_better: true,
      floor_text: 'Every trust to maintain or improve to 82% by March 2027.',
      held: true,
      why: null,
      source: 'Medium Term Planning Framework',
      source_url: 'https://example.nhs.uk/planning',
      source_date: '2025-10-27',
    },
    {
      key: 'cancer_31d_94',
      measure: 'cancer_31d',
      label: 'Cancer 31-day',
      floor: 94,
      unit: '%',
      higher_is_better: true,
      floor_text: 'Every trust delivering 94% for the 31-day standard by March 2027.',
      held: true,
      why: null,
      source: 'Medium Term Planning Framework',
      source_url: 'https://example.nhs.uk/planning',
      source_date: '2025-10-27',
    },
  ],
  methods: {
    gap: 'Gap method.',
    months: 'Months method.',
    not_held: 'Not held method.',
  },
  summary: [
    {
      floor_key: 'ae_4h_82',
      label: 'A&E four-hour',
      held: true,
      trusts: 2,
      meeting: 1,
      median_gap: 4,
    },
    {
      floor_key: 'cancer_31d_94',
      label: 'Cancer 31-day',
      held: true,
      trusts: 2,
      meeting: 1,
      median_gap: 2,
    },
  ],
  rows: [
    {
      floor_key: 'ae_4h_82',
      trust_code: 'R01',
      trust_name: 'Second Trust',
      provider_type: 'Acute',
      value: 66,
      period: '2026-11',
      gap: 16,
      months_left: 4,
      monthly_needed: 4,
      met: false,
    },
    {
      floor_key: 'ae_4h_82',
      trust_code: 'R02',
      trust_name: 'First Trust',
      provider_type: 'Acute',
      value: 90,
      period: '2026-11',
      gap: -8,
      months_left: 4,
      monthly_needed: 0,
      met: true,
    },
    {
      floor_key: 'cancer_31d_94',
      trust_code: 'R01',
      trust_name: 'Second Trust',
      provider_type: 'Acute',
      value: 90.1,
      period: '2026-10',
      gap: 3.9,
      months_left: 5,
      monthly_needed: 0.78,
      met: false,
    },
    {
      floor_key: 'cancer_31d_94',
      trust_code: 'R02',
      trust_name: 'First Trust',
      provider_type: 'Acute',
      value: 96,
      period: '2026-10',
      gap: -2,
      months_left: 5,
      monthly_needed: 0,
      met: true,
    },
  ],
  limits: ['A missing value is not zero.'],
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <CurrentStandardsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('CurrentStandardsPage', () => {
  beforeEach(() => {
    vi.mocked(fetchStandards2027).mockResolvedValue(payload);
  });

  it('shows a gap, a met trust and a cite action for each held figure', async () => {
    renderPage();
    expect(await screen.findByRole('link', { name: 'Second Trust' })).toBeVisible();
    expect(screen.getByText('Met')).toBeVisible();
    expect(screen.getByText('+16.0 points')).toBeVisible();
    expect(
      screen.getAllByRole('button', { name: /^Cite: A&E four-hour/ }).length,
    ).toBe(2);
  });

  it('shows held values for the 31-day floor and a last checked note', async () => {
    renderPage();
    await screen.findByRole('link', { name: 'Second Trust' });
    expect(screen.getByText(/Last checked 28 December 2026/)).toBeVisible();
    fireEvent.change(screen.getByLabelText('Floor'), { target: { value: 'cancer_31d_94' } });
    expect(await screen.findByRole('link', { name: 'First Trust' })).toBeVisible();
    expect(screen.getByText('Met')).toBeVisible();
    expect(screen.queryByText('Not held')).toBeNull();
    expect(screen.getByRole('table')).toBeVisible();
  });
});

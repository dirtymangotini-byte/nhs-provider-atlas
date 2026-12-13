import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CancerStandards } from '../api/programme2-types';
import { fetchCancerStandards } from '../api/client';
import { CancerStandardsPage } from './CancerStandardsPage';

vi.mock('../api/client', () => ({
  fetchCancerStandards: vi.fn(),
  fetchManifest: vi.fn(),
}));

const planning = {
  source: 'NHS England, Medium Term Planning Framework',
  source_url: 'https://example.nhs.uk/planning',
  source_date: '2025-10-27',
};

const payload: CancerStandards = {
  generated: '2026-12-13',
  period: '2026-09',
  source: {
    name: 'NHS England, Cancer waiting times, September 2026',
    url: 'https://example.nhs.uk/cancer',
    published: '2026-11-12',
    fetched: '2026-12-13',
  },
  standards: [
    {
      key: 'cancer_28d',
      label: '28-day faster diagnosis',
      floor: 80,
      unit: '%',
      floor_text: 'Maintain the 28-day standard at 80%.',
      ...planning,
    },
    {
      key: 'cancer_31d',
      label: '31-day treatment',
      floor: 94,
      unit: '%',
      floor_text: 'Every trust delivering 94% for the 31-day standard by March 2027.',
      ...planning,
    },
    {
      key: 'cancer_62d',
      label: '62-day referral to treatment',
      floor: 80,
      unit: '%',
      floor_text: 'Every trust delivering 80% for the 62-day standard by March 2027.',
      ...planning,
    },
  ],
  national: [
    {
      key: 'cancer_28d',
      label: '28-day faster diagnosis',
      floor: 80,
      unit: '%',
      value: 76.2,
      gap: 3.8,
      held: true,
      why: null,
      floor_text: 'Maintain the 28-day standard at 80%.',
      ...planning,
    },
    {
      key: 'cancer_31d',
      label: '31-day treatment',
      floor: 94,
      unit: '%',
      value: 88.3,
      gap: 5.7,
      held: true,
      why: null,
      floor_text: 'Every trust delivering 94% for the 31-day standard by March 2027.',
      ...planning,
    },
    {
      key: 'cancer_62d',
      label: '62-day referral to treatment',
      floor: 80,
      unit: '%',
      value: 70.6,
      gap: 9.4,
      held: true,
      why: null,
      floor_text: 'Every trust delivering 80% for the 62-day standard by March 2027.',
      ...planning,
    },
  ],
  rows: [
    {
      code: 'R0A',
      name: 'Manchester University NHS Foundation Trust',
      standards: [
        {
          key: 'cancer_28d',
          label: '28-day faster diagnosis',
          floor: 80,
          unit: '%',
          value: 81.2,
          gap: -1.2,
          held: true,
          why: null,
          floor_text: 'Maintain the 28-day standard at 80%.',
          ...planning,
        },
        {
          key: 'cancer_31d',
          label: '31-day treatment',
          floor: 94,
          unit: '%',
          value: 90.1,
          gap: 3.9,
          held: true,
          why: null,
          floor_text: 'Every trust delivering 94% for the 31-day standard by March 2027.',
          ...planning,
        },
        {
          key: 'cancer_62d',
          label: '62-day referral to treatment',
          floor: 80,
          unit: '%',
          value: 72.4,
          gap: 7.6,
          held: true,
          why: null,
          floor_text: 'Every trust delivering 80% for the 62-day standard by March 2027.',
          ...planning,
        },
      ],
    },
    {
      code: 'R01',
      name: 'Second Trust',
      standards: [
        {
          key: 'cancer_28d',
          label: '28-day faster diagnosis',
          floor: 80,
          unit: '%',
          value: 75,
          gap: 5,
          held: true,
          why: null,
          floor_text: 'Maintain the 28-day standard at 80%.',
          ...planning,
        },
        {
          key: 'cancer_31d',
          label: '31-day treatment',
          floor: 94,
          unit: '%',
          value: null,
          gap: null,
          held: false,
          why: 'No published value for this trust and standard in September 2026; the row is kept.',
          floor_text: 'Every trust delivering 94% for the 31-day standard by March 2027.',
          ...planning,
        },
        {
          key: 'cancer_62d',
          label: '62-day referral to treatment',
          floor: 80,
          unit: '%',
          value: 65,
          gap: 15,
          held: true,
          why: null,
          floor_text: 'Every trust delivering 80% for the 62-day standard by March 2027.',
          ...planning,
        },
      ],
    },
  ],
  not_held: [
    {
      key: 'standard_not_published',
      label: 'A standard not published for a trust',
      why: 'The row stays in the table and the value says not held. It is not dropped and it is not zero.',
    },
  ],
  limits: [
    'A trust with no published value is shown as not held.',
    'The data are provisional monthly statistics and can be revised.',
  ],
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <CancerStandardsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('CancerStandardsPage', () => {
  beforeEach(() => {
    vi.mocked(fetchCancerStandards).mockResolvedValue(payload);
  });

  it('shows all three standards and a cite action for each trust figure', async () => {
    renderPage();
    expect(
      await screen.findByRole('heading', { name: 'Three cancer standards, side by side' }),
    ).toBeVisible();
    expect(screen.getAllByRole('columnheader', { name: /28-day faster diagnosis/ }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('columnheader', { name: /31-day treatment/ }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('columnheader', { name: /62-day referral to treatment/ }).length).toBeGreaterThan(0);
    expect(screen.getByRole('link', { name: 'Second Trust' })).toBeVisible();
    expect(screen.getAllByRole('button', { name: /^Cite/ }).length).toBeGreaterThan(6);
  });

  it('keeps the row and says not held when the 31-day value is missing', async () => {
    renderPage();
    await screen.findByRole('link', { name: 'Second Trust' });
    expect(screen.getByText('Not held')).toBeVisible();
    expect(screen.getByText(/The row stays in the table and the value says not held/)).toBeVisible();
    expect(screen.getByText('Short by 15.0')).toBeVisible();
  });
});

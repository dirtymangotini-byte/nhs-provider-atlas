import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  fetchEstate,
  fetchFinanceAccounts,
  fetchSegmentChanges,
  fetchStaff,
} from '../api/client';
import { EstatePage } from './EstatePage';
import { FinanceAccountsPage } from './FinanceAccountsPage';
import { SegmentChangesPage } from './SegmentChangesPage';
import { StaffPage } from './StaffPage';

vi.mock('../api/client', () => ({
  fetchSegmentChanges: vi.fn(),
  fetchStaff: vi.fn(),
  fetchFinanceAccounts: vi.fn(),
  fetchEstate: vi.fn(),
  fetchManifest: vi.fn(),
}));

const source = {
  label: 'Test source',
  url: 'https://example.test/source',
  published: '2026-01-01',
  fetched: '2026-12-13',
};

const segmentPayload = {
  generated: '2026-12-13',
  window: {
    before: { label: 'Q4 2025/26', start: '2026-01-01', end: '2026-03-31', published: '2026-06-11' },
    after: { label: 'Q1 2026/27', start: '2026-04-01', end: '2026-06-30', published: '2026-09-10' },
  },
  sources: [source, source],
  method: source,
  summary_source: source,
  thresholds: [1.94, 2.34, 2.77],
  confidence: { held: false, levels: [95, 99.8], why: 'Not published for this window.' },
  summary: {
    matched: 1,
    improved: 0,
    deteriorated: 1,
    unchanged: 0,
    crossed: 1,
    missing_after: 0,
    recalculated: true,
  },
  rows: [
    {
      code: 'R01',
      name: 'Test Trust',
      type: 'Acute trust',
      score_before: 2.2,
      score_after: null,
      segment_before: 2,
      segment_after: null,
      published_before: 2,
      direction: null,
      thresholds_crossed: [],
      deficit_before: false,
      deficit_after: null,
      confidence: null,
    },
  ],
  not_held: [],
  limits: ['A segment move is not a cause.'],
};

const staffPayload = {
  generated: '2026-12-13',
  ambition: {
    value: 4.1,
    unit: '%',
    label: 'About 4.1%',
    text: 'The ambition text.',
    source,
  },
  sources: { sickness: source, survey: source },
  survey_measures: [
    { key: 'engagement', label: 'Staff engagement', unit: 'out of 10', median: 6.8 },
  ],
  national: { sickness: 5.5, sickness_period: '2026-07', survey_year: '2025' },
  rows: [
    {
      code: 'R01',
      name: 'Test Trust',
      type: 'Acute',
      sickness: null,
      sickness_period: null,
      gap: null,
      survey: { engagement: null },
    },
  ],
  not_held: [],
  limits: ['The ambition is national.'],
};

const financePayload = {
  generated: '2026-12-13',
  year: '2024/25',
  accounts_note: 'These are annual accounts.',
  sources: { accounts: source, framework: source },
  summary: { providers: 1, income: 100, pay: 50, agency: 2, agency_share: 4, surplus: -1 },
  rows: [
    {
      code: 'R01',
      name: 'Test Trust',
      type: 'Acute',
      income: null,
      pay: null,
      agency: null,
      agency_share: null,
      surplus: null,
      variance_plan: null,
    },
  ],
  not_held: [],
  limits: ['A surplus is not a cash balance.'],
};

const estatePayload = {
  generated: '2026-12-13',
  year: '2025/26',
  source,
  national: { backlog: 17.35, high: 3.71, high_share: 21.4, trusts: 1 },
  definition: 'Backlog is overdue work.',
  rows: [
    {
      code: 'R01',
      name: 'Test Trust',
      type: 'Acute',
      backlog: null,
      high: null,
      high_share: null,
      share_of_national: null,
    },
  ],
  not_held: [],
  limits: ['A backlog is not a bill.'],
};

function renderPage(node: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>{node}</MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('programme three pages', () => {
  beforeEach(() => {
    vi.mocked(fetchSegmentChanges).mockResolvedValue(segmentPayload as never);
    vi.mocked(fetchStaff).mockResolvedValue(staffPayload as never);
    vi.mocked(fetchFinanceAccounts).mockResolvedValue(financePayload as never);
    vi.mocked(fetchEstate).mockResolvedValue(estatePayload as never);
  });

  it('shows not held on the segment page and a cite action', async () => {
    renderPage(<SegmentChangesPage />);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Who moved between oversight segments?' }),
    ).toBeVisible();
    expect((await screen.findAllByText('Not held')).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: /^Cite: Oversight Framework segment/ })).toBeVisible();
    expect(screen.getByRole('heading', { name: 'What this cannot tell you' })).toBeVisible();
  });

  it('shows not held on the staff page and a cite action', async () => {
    renderPage(<StaffPage />);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Sickness and staff, trust by trust' }),
    ).toBeVisible();
    expect((await screen.findAllByText('Not held')).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: /^Cite: Sickness absence/ })).toBeVisible();
    expect(screen.getByRole('heading', { name: 'What this cannot tell you' })).toBeVisible();
  });

  it('shows not held on the finance page and a cite action', async () => {
    renderPage(<FinanceAccountsPage />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Money in one frame' })).toBeVisible();
    expect((await screen.findAllByText('Not held')).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: /^Cite: Annual income/ })).toBeVisible();
    expect(screen.getByRole('heading', { name: 'What this cannot tell you' })).toBeVisible();
  });

  it('shows not held on the estate page and a cite action', async () => {
    renderPage(<EstatePage />);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'The estate backlog, trust by trust' }),
    ).toBeVisible();
    expect((await screen.findAllByText('Not held')).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: /^Cite: Estate backlog/ })).toBeVisible();
    expect(screen.getByRole('heading', { name: 'What this cannot tell you' })).toBeVisible();
  });
});

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SignalIndex, SiteIndex } from '../api/types';
import { fetchSignalIndex, fetchSiteIndex } from '../api/client';
import { SignalsPage } from './SignalsPage';

vi.mock('../api/client', () => ({
  fetchSignalIndex: vi.fn(),
  fetchSiteIndex: vi.fn(),
}));

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

vi.stubGlobal('ResizeObserver', ResizeObserverStub);

const signalIndex = {
  generated: '2026-12-12',
  seed: 20260212,
  replicates: 300,
  min_points: 6,
  note: 'SPC detects change, not cause.',
  caveat: 'Data quality first.',
  rule_sets: [
    { key: 'mdc', label: 'Making Data Count', short: 'MDC', description: 'Seven point run.', screening: 2.58, source: 'https://example.org', source_label: 'MDC' },
    { key: 'anhoj', label: 'Anhoj', short: 'Anhoj', description: 'Runs and crossings.', screening: 2.58, source: 'https://example.org', source_label: 'Anhoj' },
    { key: 'ihi', label: 'IHI', short: 'IHI', description: 'Eight point run.', screening: 3.267, source: 'https://example.org', source_label: 'IHI' },
  ],
  estimators: [
    { key: 'spiegelhalter', label: 'Spiegelhalter', description: 'Mean phi.', source: 'https://example.org' },
    { key: 'winsorised', label: 'Winsorised phi', description: 'Capped phi.', source: 'https://example.org' },
  ],
  measures: [
    {
      key: 'ae_4h',
      label: 'A&E patients seen within 4 hours',
      unit: '%',
      method: 'laney_p',
      denominator_label: 'A&E attendances in the month',
      has_denominator: true,
      charted_trusts: 143,
      no_data_trusts: 0,
      too_few_trusts: 0,
      gapped_trusts: 120,
      signal_counts: { mdc: 30, anhoj: 22, ihi: 26 },
      estimator_sensitive: 4,
      funnel_trusts: 143,
      source: 'NHS England',
      caveat: 'Coding varies.',
    },
    {
      key: 'cancelled_operations',
      label: 'Cancelled operations',
      unit: 'operations',
      method: 'xmr',
      denominator_label: 'no denominator',
      has_denominator: false,
      charted_trusts: 100,
      no_data_trusts: 40,
      too_few_trusts: 3,
      gapped_trusts: 100,
      signal_counts: { mdc: 4, anhoj: 2, ihi: 3 },
      estimator_sensitive: 0,
      funnel_trusts: 0,
      source: 'NHS England',
      caveat: 'Quarterly coding.',
    },
  ],
  estimator_sensitive: 4,
} as unknown as SignalIndex;

const site = {
  funnels: [
    {
      key: 'ae_4h',
      label: 'A&E patients seen within 4 hours',
      unit: '%',
      higher_is_better: true,
      average: 72,
      z: [2, 3],
      points: [
        {
          code: 'R1H',
          name: 'Barts Health NHS Trust',
          value: 74.9,
          denominator: 30000,
          outside: 0,
          z: 1.2,
          bands: { spiegelhalter: 'inside 2 SD', winsorised: 'between 2 and 3 SD worse' },
          estimator_sensitive: true,
          rank: 20,
          rank_low: 14,
          rank_high: 28,
          rank_stability: 'moderate',
        },
        {
          code: 'R0A',
          name: 'Manchester University NHS Foundation Trust',
          value: 80,
          denominator: 20000,
          outside: 0,
          bands: { spiegelhalter: 'inside 2 SD', winsorised: 'inside 2 SD' },
          estimator_sensitive: false,
          rank: 1,
          rank_low: 1,
          rank_high: 3,
          rank_stability: 'stable',
        },
      ],
      dispersion: { spiegelhalter: 2.4, winsorised: 1.8 },
      estimators: [],
      denominator_label: 'A&E attendances in the month',
      note: '',
    },
  ],
} as unknown as SiteIndex;

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/signals?measure=ae_4h']}>
        <SignalsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.mocked(fetchSignalIndex).mockResolvedValue(signalIndex);
  vi.mocked(fetchSiteIndex).mockResolvedValue(site);
});

describe('SignalsPage', () => {
  it('states the limits before the charts', async () => {
    renderPage();
    expect(await screen.findByText(/SPC detects change. It does not explain it/i)).toBeInTheDocument();
    expect(screen.getByText(/None of this is causal/i)).toBeInTheDocument();
  });

  it('shows the three rule-set counts side by side', async () => {
    renderPage();
    expect(await screen.findByText('30')).toBeInTheDocument();
    expect(screen.getByText('22')).toBeInTheDocument();
    expect(screen.getByText('26')).toBeInTheDocument();
  });

  it('shows rank bands and estimator-sensitive trusts', async () => {
    renderPage();
    expect(await screen.findByText('14–28')).toBeInTheDocument();
    expect(screen.getByText('Sensitive')).toBeInTheDocument();
    expect(screen.getByText('moderate')).toBeInTheDocument();
  });
});

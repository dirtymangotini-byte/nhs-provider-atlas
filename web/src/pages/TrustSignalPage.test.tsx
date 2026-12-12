import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TrustSignals } from '../api/types';
import { fetchTrustSignals } from '../api/client';
import { TrustSignalPage } from './TrustSignalPage';

vi.mock('../api/client', () => ({ fetchTrustSignals: vi.fn() }));

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

vi.stubGlobal('ResizeObserver', ResizeObserverStub);

const method = {
  label: 'Making Data Count',
  description: 'Seven point run.',
  source: 'https://example.org',
  centre: 73,
  sigma_z: 1.2,
  screened: 1,
  limits: [
    { period: '2026-10', ucl: 75, lcl: 71 },
    { period: '2026-11', ucl: 75, lcl: 71 },
  ],
  flags: [
    { index: 1, period: '2026-11', kind: 'beyond', text: 'above the upper limit', rule: 'mdc' },
  ],
  signal_count: 1,
  signal_events: 1,
};

const payload = {
  code: 'R1H',
  name: 'Barts Health NHS Trust',
  generated: '2026-12-12',
  note: 'SPC detects change, not cause.',
  measures: [
    {
      key: 'ae_4h',
      label: 'A&E patients seen within 4 hours',
      unit: '%',
      higher_is_better: true,
      standard: 92,
      method: 'laney_p',
      method_label: "Laney p'",
      available: true,
      why_not: null,
      centre: 73,
      sigma_z: 1.2,
      points: [
        { period: '2026-10', value: 74, denominator: 30000 },
        { period: '2026-11', value: 79, denominator: 30000 },
      ],
      methods: { mdc: method, anhoj: method, ihi: method },
      signal_counts: { mdc: 1, anhoj: 0, ihi: 1 },
      gaps: [{ after: '2026-10', before: '2026-11', months_missing: 0 }],
      caveat: 'A&E coding varies between sites and months.',
      note: 'SPC detects change, not cause.',
    },
  ],
} as unknown as TrustSignals;

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/signals/R1H/ae_4h/mdc']}>
        <Routes>
          <Route path="/signals/:code/:measure/:rule?" element={<TrustSignalPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.mocked(fetchTrustSignals).mockResolvedValue(payload);
});

describe('TrustSignalPage', () => {
  it('shows the signal counts for all three rule sets', async () => {
    renderPage();
    expect((await screen.findAllByText('Making Data Count')).length).toBeGreaterThan(0);
    expect(screen.getAllByText('1').length).toBeGreaterThan(0);
    expect(screen.getAllByText('0').length).toBeGreaterThan(0);
  });

  it('says what the signal does not mean', async () => {
    renderPage();
    expect(
      await screen.findByText(/the series moved outside the range expected/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/not evidence that the trust caused harm/i)).toBeInTheDocument();
  });

  it('shows the data-quality caveat', async () => {
    renderPage();
    expect(await screen.findByText(/A&E coding varies between sites and months/i)).toBeInTheDocument();
  });
});

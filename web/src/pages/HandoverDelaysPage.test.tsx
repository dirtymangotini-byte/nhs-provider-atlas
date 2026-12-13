import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { HandoverDelays } from '../api/programme2-types';
import { fetchHandoverDelays } from '../api/client';
import { HandoverDelaysPage } from './HandoverDelaysPage';

vi.mock('../api/client', () => ({
  fetchHandoverDelays: vi.fn(),
  fetchManifest: vi.fn(),
}));

const payload: HandoverDelays = {
  generated: '2026-12-13',
  week_start: '2026-11-23',
  week_end: '2026-12-06',
  source: {
    name: 'NHS England, Ambulance collection: hospital handovers',
    url: 'https://example.nhs.uk/handovers.xlsx',
    published: '2026-12-10',
    fetched: '2026-12-13',
  },
  standard: {
    key: 'handover_60',
    label: 'Handovers over 60 minutes',
    text: 'A handover over 60 minutes is the one that counts against the standard. The 45-minute line is shown for context.',
    source: 'NHS England, Ambulance collection: hospital handovers',
    source_url: 'https://example.nhs.uk/handovers.xlsx',
    source_date: '2026-12-10',
  },
  line_minutes: 45,
  national: { all: 200, over30: 80, over60: 30, share30: 40, share60: 15 },
  rows: [
    {
      code: 'R01',
      name: 'First Trust',
      region: 'North West',
      all: 100,
      over30: 60,
      over60: 25,
      share30: 60,
      share60: 25,
      mean_minutes: 72.4,
    },
    {
      code: 'R02',
      name: 'Second Trust',
      region: 'Midlands',
      all: 100,
      over30: 20,
      over60: 5,
      share30: 20,
      share60: 5,
      mean_minutes: null,
    },
  ],
  not_held: [],
  limits: ['A missing mean is not a zero.'],
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <HandoverDelaysPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('HandoverDelaysPage', () => {
  beforeEach(() => {
    vi.mocked(fetchHandoverDelays).mockResolvedValue(payload);
  });

  it('states the 60-minute rule and lists every trust', async () => {
    renderPage();
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Where an ambulance waits to hand over',
      }),
    ).toBeVisible();
    expect(await screen.findByRole('link', { name: 'First Trust' })).toBeVisible();
    expect(
      screen.getByText(/A handover over 60 minutes is the one that counts against the standard/),
    ).toBeVisible();
    expect(screen.getAllByRole('button', { name: /^Cite: Handovers over 60 minutes/ }).length).toBeGreaterThan(0);
  });

  it('says not held where the mean time is missing', async () => {
    renderPage();
    await screen.findByRole('link', { name: 'Second Trust' });
    expect(screen.getByText('Not held')).toBeVisible();
    expect(screen.getByText('A missing mean is not a zero.')).toBeVisible();
  });
});

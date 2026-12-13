import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SiteIndex } from '../api/types';
import { fetchSiteIndex } from '../api/client';
import { BoundariesPage } from './BoundariesPage';

vi.mock('../api/client', () => ({
  fetchSiteIndex: vi.fn(),
}));

const index = {
  crosswalk: {
    boundary: '2026-04-01',
    status: 'mapped_to_current',
    note: 'Every month is grouped through the current 36-ICB map. No old boundary is rebuilt by inference.',
    source: 'NHS England, integrated care in your area',
    source_url: 'https://www.england.nhs.uk/integratedcare/integrated-care-in-your-area/',
    series: [
      {
        level: 'trust',
        label: 'Trust series',
        status: 'unaffected',
        note: 'A trust keeps its own ODS code and published series.',
      },
      {
        level: 'icb',
        label: 'ICB series',
        status: 'mapped_to_current',
        note: 'Every month is grouped through the current map.',
        before: 'mapped to the current ICB',
        after: 'current statutory ICB',
      },
    ],
    future: {
      date: '2027-04-01',
      status: 'announced_not_in_force',
      label: 'Announced 1 April 2027 boundary change',
      message: 'The change is announced but is not in force on 12 December 2026. It is not applied.',
      icbs: ['Humber and North Yorkshire', 'West Yorkshire'],
      source_url: 'https://www.england.nhs.uk/',
    },
  },
} as unknown as SiteIndex;

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <BoundariesPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('BoundariesPage', () => {
  beforeEach(() => {
    vi.mocked(fetchSiteIndex).mockResolvedValue(index);
  });

  it('shows the published series and the announced, unapplied future change', async () => {
    renderPage();

    expect(
      await screen.findByRole('heading', { name: 'Which boundary does each number use?' }),
    ).toBeTruthy();
    expect(screen.getAllByText('Mapped to the current boundary').length).toBeGreaterThan(0);
    expect(screen.getByText('Trust series')).toBeTruthy();
    expect(screen.getByText('A trust keeps its own ODS code and published series.')).toBeTruthy();
    expect(screen.getByText('Announced 1 April 2027 boundary change')).toBeTruthy();
    expect(screen.getAllByText('Announced, not in force').length).toBeGreaterThan(0);
    expect(screen.getByText(/The change is announced but is not in force/)).toBeTruthy();
    expect(screen.getByText('Humber and North Yorkshire')).toBeTruthy();
    expect(screen.getByText(/No mapping is inferred beyond the published crosswalk/)).toBeTruthy();
  });

  it('does not invent a crosswalk when the build has none', async () => {
    vi.mocked(fetchSiteIndex).mockResolvedValue({} as SiteIndex);
    renderPage();

    expect(
      await screen.findByRole('heading', { name: 'The boundary crosswalk is not available.' }),
    ).toBeTruthy();
  });
});

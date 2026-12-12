import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchSiteIndex } from '../api/client';
import type { SiteIndex } from '../api/types';
import { ApiPage } from './ApiPage';

vi.mock('../api/client', () => ({
  fetchSiteIndex: vi.fn(),
  publicDataUrl: (path: string) => `/data/${path}`,
}));

const index = {
  generated: '2026-12-12',
  trust_count: 1,
  first_period: '2025-03',
  last_period: '2026-11',
  measures: [],
  standards: [],
  coverage: { parsed_areas: 14, total_areas: 65, note: '' },
  datasets: [],
  movers: [],
  trusts: [
    {
      code: 'RCF',
      name: 'Airedale NHS Foundation Trust',
      rating: 'Good',
      type: 'nhs_trust',
      town: 'Keighley',
      postcode: 'BD20 6TD',
      lat: 53.89,
      lon: -1.95,
      region: 'North West',
    },
  ],
} as SiteIndex;

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <ApiPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('ApiPage', () => {
  beforeEach(() => {
    vi.mocked(fetchSiteIndex).mockResolvedValue(index);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('says plainly that there is no hosted API', async () => {
    renderPage();
    expect(screen.getByText(/There is no hosted API/)).toBeInTheDocument();
    expect(await screen.findByText(/not hosted here/i)).toBeInTheDocument();
    expect(screen.getAllByText(/GitHub Pages/).length).toBeGreaterThan(0);
  });

  it('links the trust file for the first trust', async () => {
    renderPage();
    const link = await screen.findByRole('link', { name: 'data/trusts/RCF.json' });
    expect(link).toHaveAttribute('href', '/data/trusts/RCF.json');
  });

  it('shows a real example only after the reader asks for it', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ trust_count: 143, measures: [], standards: [], trusts: [] }),
      }),
    );
    renderPage();
    const buttons = await screen.findAllByRole('button', { name: 'Show example response' });
    expect(buttons.length).toBeGreaterThan(0);
    fireEvent.click(buttons[0]);
    await waitFor(() => expect(screen.getByText(/trust_count/)).toBeInTheDocument());
    expect(fetch).toHaveBeenCalledWith('/data/index.json');
  });

  it('names the local API endpoints', async () => {
    renderPage();
    expect(await screen.findByText('GET /coverage')).toBeInTheDocument();
    expect(screen.getByText('GET /at-a-glance')).toBeInTheDocument();
    expect(screen.getByText(/uvicorn atlas\.api:app/)).toBeInTheDocument();
  });
});

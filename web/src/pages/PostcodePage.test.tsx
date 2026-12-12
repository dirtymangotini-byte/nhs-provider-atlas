import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SiteIndex, TrustDetail } from '../api/types';
import { PostcodePage } from './PostcodePage';

const index: SiteIndex = {
  generated: '2026-12-12',
  trust_count: 2,
  first_period: '2025-03',
  last_period: '2026-11',
  measures: [],
  standards: [],
  coverage: { parsed_areas: 14, total_areas: 65, note: '' },
  datasets: [],
  movers: [],
  trusts: [
    {
      code: 'RQM',
      name: 'Chelsea And Westminster Hospital NHS Foundation Trust',
      rating: 'Good',
      type: 'nhs_trust',
      town: 'London',
      postcode: 'SW10 9NH',
      lat: 51.4841,
      lon: -0.1818,
      region: 'London',
    },
    {
      code: 'RJ1',
      name: "Guy's And St Thomas' NHS Foundation Trust",
      rating: 'Outstanding',
      type: 'nhs_trust',
      town: 'London',
      postcode: 'SE1 7EH',
      lat: 51.4989,
      lon: -0.1187,
      region: 'London',
    },
    {
      code: 'RCF',
      name: 'Airedale NHS Foundation Trust',
      rating: 'Requires improvement',
      type: 'nhs_trust',
      town: 'Keighley',
      postcode: 'BD20 6TD',
      lat: 53.897,
      lon: -1.961,
      region: 'North West',
    },
  ],
};

function detail(code: string, name: string): TrustDetail {
  return {
    code,
    name,
    type: 'nhs_trust',
    sector: 'NHS',
    rating: 'Good',
    rating_date: null,
    cqc_url: null,
    address: [],
    town: 'London',
    postcode: 'SW1A 1AA',
    region: 'London',
    status: 'active',
    lat: 51.5,
    lon: -0.12,
    measures: [
      {
        key: 'ae_4h',
        label: 'A&E within 4 hours',
        short: 'A&E 4h',
        unit: '%',
        higher_is_better: true,
        standard: 92,
        values: [['2026-11', 74.9]],
        latest: 74.9,
        change: 1,
        direction: 'improving',
      },
      {
        key: 'rtt_18_weeks',
        label: 'RTT within 18 weeks',
        short: 'RTT 18w',
        unit: '%',
        higher_is_better: true,
        standard: 92,
        values: [['2026-10', 64.9]],
        latest: 64.9,
        change: -0.1,
        direction: 'worsening',
      },
      {
        key: 'cancer_62d',
        label: 'Cancer 62-day',
        short: 'Cancer',
        unit: '%',
        higher_is_better: true,
        standard: 85,
        values: [['2026-09', 70.5]],
        latest: 70.5,
        change: -1.3,
        direction: 'worsening',
      },
    ],
    comparable: [
      {
        key: 'ae_12h_per_1000',
        label: '12-hour waits per 1,000 A&E visits',
        short: '12h per 1,000',
        unit: 'per 1,000 attendances',
        higher_is_better: false,
        standard: null,
        values: [['2026-11', 1.3]],
        latest: 1.3,
        change: 0.1,
        direction: 'worsening',
      },
    ],
    standards: [],
  };
}

vi.mock('../api/client', () => ({
  fetchSiteIndex: vi.fn(async () => index),
  fetchDistricts: vi.fn(async () => ({ districts: { SW1A: [51.501, -0.141] } })),
  fetchTrust: vi.fn(async (code: string) =>
    detail(code, index.trusts.find((trust) => trust.code === code)?.name ?? code),
  ),
  mode: 'static',
  publicDataUrl: (path: string) => path,
}));

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <PostcodePage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('PostcodePage', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('network down'))));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('falls back to the saved district table and lists the nearest trusts', async () => {
    renderPage();

    fireEvent.change(screen.getByLabelText('Postcode'), { target: { value: 'sw1a 1aa' } });
    const submit = screen.getByRole('button', { name: 'Find trusts' });
    await waitFor(() => expect(submit).toBeEnabled());
    fireEvent.click(submit);

    expect(
      await screen.findByText(/the location comes from the saved district table/i),
    ).toBeInTheDocument();

    const cards = await screen.findAllByRole('article');
    expect(cards.length).toBe(3);
    expect(cards[0]).toHaveTextContent("Guy's And St Thomas'");
    expect(cards[1]).toHaveTextContent('Chelsea And Westminster');
    expect(cards[2]).toHaveTextContent('Airedale');

    await waitFor(() =>
      expect(screen.getAllByText('74.9%')[0]).toBeInTheDocument(),
    );
  });

  it('rejects a half postcode in plain English', async () => {
    renderPage();

    fireEvent.change(screen.getByLabelText('Postcode'), { target: { value: 'SW1' } });
    const submit = screen.getByRole('button', { name: 'Find trusts' });
    await waitFor(() => expect(submit).toBeEnabled());
    fireEvent.click(submit);

    expect(await screen.findByRole('alert')).toHaveTextContent(/does not look like a UK postcode/i);
  });
});

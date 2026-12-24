import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CapacityPayload } from '../api/types';
import { fetchCapacity } from '../api/client';
import { CapacityPage } from './CapacityPage';

vi.mock('../api/client', () => ({
  fetchCapacity: vi.fn(),
  fetchCareHomeStaffing: vi.fn(),
}));

const payload = {
  meta: {
    version: '1.9.0',
    built: '2026-12-12',
    core_method:
      'An MSOA is assigned to one trust when that trust is the most common provider and has at least 30% of admissions from the MSOA.',
    geography: 'MSOA 2021',
    method: 'Counted by postcode inside the core catchment.',
    summary: {
      trusts: 1,
      gp_practices: 12056,
      care_homes: 4,
      care_homes_nursing: 1,
      care_homes_residential: 3,
      care_home_beds: 120,
      community_sites: 2,
      population: 100000,
      population_75_plus: 10000,
      core_msoa: 10,
      matched_msoa: 10,
      provider_postcodes: {
        gp: { total: 13, matched: 12 },
        care_home: { total: 4, matched: 4 },
        community: { total: 2, matched: 2 },
      },
      care_home_beds_missing: 0,
    },
    sources: {
      gp_practices: { label: 'EPraccur', url: 'https://example.test/gp', fetched: '11 December 2026', period: 'As at 11 December 2026', field: 'Active practice postcode.' },
      care_homes: { label: 'CQC care directory', url: 'https://example.test/care', fetched: '12 December 2026', period: '1 December 2026', field: 'Beds and nursing type.' },
      community_sites: { label: 'CQC community', url: 'https://example.test/care', fetched: '12 December 2026', period: '1 December 2026', field: 'Community service type.' },
      population: { label: 'ONS population', url: 'https://example.test/ons', fetched: '12 December 2026', period: 'Mid-2022', field: 'Age 75 and over.' },
      postcode_msoa: { label: 'ONS lookup', url: 'https://example.test/lookup', fetched: '12 December 2026', period: 'November 2026', field: 'Postcode to MSOA.' },
      core_catchment: { label: 'OHID catchment', url: 'https://example.test/ohid', fetched: '11 December 2026', period: '2024 admissions', field: 'Core MSOA.' },
    },
    limits: ['No trust-level care-home occupancy is published.'],
  },
  test: {
    groups: {
      'back-door block': { label: 'Back-door block', n: 2 },
      'front-door pressure': { label: 'Front-door pressure', n: 3 },
    },
    metrics: {
      care_home_beds: {
        label: 'Care-home beds per 1,000 people aged 75+',
        unit: 'beds per 1,000 aged 75+',
        groups: {
          'back-door block': { label: 'Back-door block', n: 2, median: 93.8 },
          'front-door pressure': { label: 'Front-door pressure', n: 3, median: 87.7 },
        },
        test: {
          test: 'Mann-Whitney U, two-sided, normal approximation with tie correction',
          u: 496,
          z: -1.977,
          p: 0.0481,
          n1: 2,
          n2: 3,
        },
        difference: true,
        direction: 'higher',
        conclusion: 'difference at the 5% level',
        sentence:
          'Back-door trusts have a higher median of 93.8 beds per 1,000 aged 75+, against 87.7 for front-door trusts (two-sided Mann-Whitney p=0.048). This is borderline.',
      },
      gp_practices: {
        label: 'GP practices per 100,000 catchment population',
        unit: 'practices per 100,000',
        groups: {
          'back-door block': { label: 'Back-door block', n: 2, median: 19.9 },
          'front-door pressure': { label: 'Front-door pressure', n: 3, median: 20.5 },
        },
        test: {
          test: 'Mann-Whitney U, two-sided, normal approximation with tie correction',
          u: 3,
          z: -0.2,
          p: 0.8,
          n1: 2,
          n2: 3,
        },
        difference: false,
        direction: 'lower',
        conclusion: 'no clear difference found',
        sentence:
          'No clear difference found in GP practices per 100,000: back-door trusts have a median of 19.9, against 20.5 for front-door trusts (p=0.800).',
      },
    },
    summary: 'Back-door block: 93.8 beds. Front-door pressure: 87.7 beds.',
    caveats: [
      'A catchment is a modelled resident area, not a discharge destination.',
      'Patients cross trust boundaries.',
    ],
    rule: 'Two-sided Mann-Whitney U test.',
  },
  peer_medians: {
    acute: { label: 'Acute', n: 1, care_home_beds: 87.7, gp_practices: 20.5 },
  },
  trusts: [
    {
      code: 'R0A',
      name: 'Example Hospital NHS Trust',
      provider_type: 'acute',
      provider_type_label: 'Acute',
      flow_label: 'back-door block',
      core_msoa: 10,
      msoa_matched: 10,
      population: 100000,
      population_75_plus: 10000,
      gp_practices: 12,
      gp_practices_list_inside: null,
      care_homes_nursing: 1,
      care_homes_residential: 3,
      care_homes_total: 4,
      care_home_beds: 120,
      community_sites: 2,
      gp_practices_per_100000: 12,
      care_home_beds_per_1000_75plus: 12,
      gp_practices_peer_median: 20.5,
      gp_practices_vs_peer: -8.5,
      care_home_beds_peer_median: 87.7,
      care_home_beds_vs_peer: -75.7,
      insight:
        '12.0 care-home beds per 1,000 people aged 75+, below the acute median by 75.7. 12.0 GP practices per 100,000 residents, below the acute median by 8.5.',
    },
  ],
} as CapacityPayload;

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <CapacityPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('CapacityPage', () => {
  beforeEach(() => {
    vi.mocked(fetchCapacity).mockResolvedValue(payload);
  });

  it('shows counted capacity and the test result', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: 'What is around the hospital?' })).toBeInTheDocument();
    expect(screen.getByText('12,056')).toBeInTheDocument();
    expect(screen.getByText('difference at the 5% level')).toBeInTheDocument();
    expect(screen.getByText('no clear difference found')).toBeInTheDocument();
    expect(screen.getByText(/Back-door trusts have a higher median/)).toBeInTheDocument();
  });

  it('shows the source dates and the count limits', async () => {
    renderPage();
    await screen.findByText('CQC care directory');
    expect(screen.getAllByText('1 December 2026').length).toBeGreaterThan(0);
    expect(screen.getAllByText('12 December 2026').length).toBeGreaterThan(0);
    expect(screen.getByText('No trust-level care-home occupancy is published.')).toBeInTheDocument();
  });

  it('shows every comparator row and a sort control', async () => {
    renderPage();
    expect(await screen.findByRole('link', { name: 'Example Hospital NHS Trust' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Beds per 1,000 aged 75\+/ })).toBeInTheDocument();
  });
});

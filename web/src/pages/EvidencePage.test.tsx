import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ManifestPayload, Sources, TrustDetail } from '../api/types';
import { EvidencePage } from './EvidencePage';

vi.mock('../api/client', () => ({
  fetchTrust: vi.fn(),
  fetchManifest: vi.fn(),
  fetchSources: vi.fn(),
}));

import { fetchManifest, fetchSources, fetchTrust } from '../api/client';

const trust = {
  code: 'R0A',
  name: 'Example NHS Trust',
  type: 'NHS Trust',
  provider_type: 'acute',
  provider_type_label: 'Acute',
  sector: 'NHS',
  region: 'North West',
  postcode: 'M1 1AA',
  rating: null,
  rating_date: null,
  measures: [
    {
      key: 'ae_4h',
      label: 'A&E within four hours',
      short: 'A&E 4h',
      unit: '%',
      higher_is_better: true,
      standard: 95,
      values: [['2026-10', 91.2]],
      latest: 91.2,
      change: 1.2,
      direction: 'improving',
      note: 'Published monthly.',
    },
  ],
  standards: [
    {
      key: 'ae_4h',
      label: 'A&E within four hours',
      basis: 'Monthly',
      value: 91.2,
      threshold: 95,
      gap: -3.8,
      unit: '%',
      met: false,
    },
  ],
  not_held: [{ key: 'left_without_being_seen', label: 'Left without being seen', why: 'Not in the files held.' }],
  system: { icb: 'QPM', icb_name: 'Example ICB', region: 'North West' },
} as unknown as TrustDetail;

const sources = {
  generated: '2026-12-13',
  work_areas: [
    {
      dataset: 'ae',
      title: 'A&E Attendances and Emergency Admissions',
      page_url: 'https://example.test/ae',
      status: 'ingested',
      level: 'Trust',
      cadence: 'Monthly',
      trusts: 143,
      facts: 100,
      latest: '2026-10',
      last_refresh: '2026-12-10',
      reason: '',
    },
  ],
  measures: [{ key: 'ae_4h', label: 'A&E within four hours', unit: '%', dataset: 'ae', trusts: 143, points: 100, months: 12, first: '2025-11', last: '2026-10', gaps: [] }],
  nof: {},
  note: 'Published sources only.',
} as unknown as Sources;

const manifest = {
  atlas: {
    version: '1.13.0',
    commit: 'abc1234',
    build_id: '20260101T000000Z-abc1234',
    built_at: '2026-01-01T00:00:00Z',
  },
  summary: { datasets: 14, metrics: 158, files: 1329, json_files: 1321, csv_files: 8 },
} as ManifestPayload;

describe('EvidencePage', () => {
  beforeEach(() => {
    vi.mocked(fetchTrust).mockResolvedValue(trust);
    vi.mocked(fetchSources).mockResolvedValue(sources);
    vi.mocked(fetchManifest).mockResolvedValue(manifest);
  });

  it('shows a trust pack with figures, sources and build metadata', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/evidence?trust=R0A']}>
          <EvidencePage />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(await screen.findByRole('heading', { name: 'Example NHS Trust' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Download JSON pack' })).toBeVisible();
    expect(screen.getAllByText('91.2%').length).toBeGreaterThan(0);
    expect(screen.getAllByText('A&E Attendances and Emergency Admissions').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Not held').length).toBeGreaterThan(0);
    expect(screen.getByText('abc1234')).toBeVisible();
  });

  it('explains how to choose a trust when no code is given', () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/evidence']}>
          <EvidencePage />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(screen.getByRole('heading', { name: 'Take the source with the figure.' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Open the trust list' })).toHaveAttribute(
      'href',
      '/trusts',
    );
  });
});

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Glance, ManifestPayload, Sources } from '../api/types';
import type { AtlasSnapshot } from '../lib/evidence';
import { ChangeDigest, compareSnapshots } from './ChangeDigest';

vi.mock('../api/client', () => ({
  fetchManifest: vi.fn(),
  fetchSources: vi.fn(),
  fetchGlance: vi.fn(),
}));

import { fetchGlance, fetchManifest, fetchSources } from '../api/client';

const manifest = {
  atlas: {
    version: '1.13.0',
    commit: 'abc1234',
    build_id: '20260101T000000Z-abc1234',
    built_at: '2026-01-01T00:00:00Z',
  },
} as ManifestPayload;

const sources = {
  work_areas: [
    {
      dataset: 'ae',
      title: 'A&E',
      status: 'ingested',
      last_refresh: '2026-12-10',
      latest: '2026-10',
    },
  ],
} as Sources;

const glance = {
  measures: [{ key: 'ae_4h', period: '2026-10' }],
} as Glance;

function snapshot(overrides: Partial<AtlasSnapshot> = {}): AtlasSnapshot {
  return {
    saved_at: '2026-12-01T00:00:00Z',
    version: '1.12.0',
    commit: 'old1234',
    periods: { ae_4h: '2026-09' },
    source_refreshes: { ae: '2026-11-01' },
    ...overrides,
  };
}

describe('compareSnapshots', () => {
  it('reports a new build, a period change and a source refresh', () => {
    const result = compareSnapshots(snapshot(), {
      ...snapshot(),
      version: '1.13.0',
      commit: 'abc1234',
      periods: { ae_4h: '2026-10' },
      source_refreshes: { ae: '2026-12-10' },
    });

    expect(result.buildChanged).toBe(true);
    expect(result.periodChanges).toEqual([
      { key: 'ae_4h', before: '2026-09', after: '2026-10' },
    ]);
    expect(result.refreshChanges).toEqual([{ key: 'ae', before: '2026-11-01', after: '2026-12-10' }]);
  });

  it('says no checked field changed when values match', () => {
    const result = compareSnapshots(snapshot(), snapshot());
    expect(result.buildChanged).toBe(false);
    expect(result.periodChanges).toEqual([]);
    expect(result.refreshChanges).toEqual([]);
  });
});

describe('ChangeDigest', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.mocked(fetchManifest).mockResolvedValue(manifest);
    vi.mocked(fetchSources).mockResolvedValue(sources);
    vi.mocked(fetchGlance).mockResolvedValue(glance);
    window.localStorage.setItem(
      'atlas.savedViews.v1',
      JSON.stringify([
        {
          id: 'view-1',
          name: 'My A&E view',
          note: '',
          url: '/at-a-glance',
          createdAt: '2026-12-01T00:00:00Z',
        },
      ]),
    );
  });

  it('shows the current build and explains that no earlier snapshot exists', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <ChangeDigest />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(await screen.findByText('My A&E view')).toBeVisible();
    expect(await screen.findByText(/No earlier snapshot/)).toBeVisible();
    expect(await screen.findByText(/v1\.13\.0/)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Record current state' })).toBeVisible();
    expect(screen.getAllByText(/not an alert/i).length).toBeGreaterThan(0);
  });
});

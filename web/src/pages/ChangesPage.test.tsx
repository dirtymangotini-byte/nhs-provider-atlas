import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChangesPage } from './ChangesPage';

const baseline = {
  schema: 'atlas-provider-changes/1',
  generated_at: '2026-12-12',
  baseline: {
    provider_count: 325225,
    by_region: { 'North West': 100, London: 80 },
    by_type: { gp: 200, hospital: 50 },
    checksum: 'sha256:abc123',
  },
  previous: null,
  comparison: {
    available: false,
    method: 'identity fields compared by provider id',
    note: 'A full snapshot made with --full-out is needed to compare providers.',
  },
  summary: {},
  changes: [],
  note: 'Baseline only. No earlier snapshot is held, so no changes can be reported.',
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <ChangesPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('ChangesPage', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, json: async () => baseline })),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('states that a baseline alone cannot report changes', async () => {
    renderPage();

    expect(
      await screen.findByText(
        'Baseline only. No earlier snapshot is held, so no changes can be reported.',
      ),
    ).toBeTruthy();
    expect(screen.getByText(/An empty change list here would be misleading/)).toBeTruthy();
    expect(screen.queryByText('Changes between the two snapshots')).toBeNull();
    expect(screen.getByText('325,225')).toBeTruthy();
    expect(screen.getByText('sha256:abc123')).toBeTruthy();
  });

  it('shows no changes as a real comparison, not an empty table', async () => {
    const compared = {
      ...baseline,
      previous: { generated_at: '2026-11-01', provider_count: 325000, checksum: 'sha256:old' },
      comparison: { ...baseline.comparison, available: true },
      summary: {},
    };
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, json: async () => compared })),
    );
    renderPage();

    expect(
      await screen.findByText('Both snapshots hold the same provider identities.'),
    ).toBeTruthy();
    expect(screen.getByText('2026-11-01 · 325,000 providers')).toBeTruthy();
  });
});

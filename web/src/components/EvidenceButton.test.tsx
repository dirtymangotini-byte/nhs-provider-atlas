import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ManifestPayload } from '../api/types';
import { citationText, evidenceCsv, evidencePayload } from '../lib/evidence';
import { EvidenceButton } from './EvidenceButton';

vi.mock('../api/client', () => ({
  fetchManifest: vi.fn(),
}));

import { fetchManifest } from '../api/client';

const manifest = {
  atlas: {
    version: '1.13.0',
    commit: 'abc1234',
    build_id: '20260101T000000Z-abc1234',
    built_at: '2026-01-01T00:00:00Z',
  },
} as ManifestPayload;

function renderButton() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <EvidenceButton
        figure={{
          id: 'ae_4h',
          name: 'A&E within four hours',
          value: 91.2,
          unit: '%',
          period: '2026-10',
          source: 'NHS England A&E attendances',
          sourceUrl: 'https://example.test/ae',
          numerator: 100,
          denominator: 200,
          note: 'Published monthly.',
        }}
      />
    </QueryClientProvider>,
  );
}

describe('evidence helpers', () => {
  it('records the figure, source and the missing-field rule', () => {
    const payload = evidencePayload(
      {
        id: 'ae_4h',
        name: 'A&E within four hours',
        value: 91.2,
        unit: '%',
        period: '2026-10',
        source: 'NHS England A&E attendances',
        sourceUrl: 'https://example.test/ae',
        numerator: 100,
        denominator: 200,
      },
      manifest.atlas,
    );
    expect(payload.schema).toBe('atlas-evidence-figure/1');
    expect(payload.figure.name).toBe('A&E within four hours');
    expect(payload.atlas?.commit).toBe('abc1234');
    expect(payload.note).toContain('does not hold');
    expect(citationText(payload.figure, payload.atlas)).toContain('91.2 %');
    expect(citationText(payload.figure, payload.atlas)).toContain('https://example.test/ae');
  });

  it('builds a one-figure CSV with source, period and build metadata', () => {
    const csv = evidenceCsv(
      {
        id: 'ae_4h',
        name: 'A&E within four hours, "Type 1"',
        value: 91.2,
        unit: '%',
        period: '2026-10',
        source: 'NHS England A&E attendances',
        sourceUrl: 'https://example.test/ae',
        note: 'Published monthly.',
      },
      manifest.atlas,
    );
    expect(csv).toContain('field,value');
    expect(csv).toContain('name,"A&E within four hours, ""Type 1"""');
    expect(csv).toContain('source_url,https://example.test/ae');
    expect(csv).toContain('atlas_commit,abc1234');
    expect(csv).toContain('missing_value_note,');
  });
});

describe('EvidenceButton', () => {
  beforeEach(() => {
    vi.mocked(fetchManifest).mockResolvedValue(manifest);
  });

  it('opens a labelled evidence dialog with the source and missing-field note', () => {
    renderButton();
    fireEvent.click(screen.getByRole('button', { name: /Cite: A&E within four hours/ }));

    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('A&E within four hours');
    expect(dialog).toHaveTextContent('91.2 %');
    expect(dialog).toHaveTextContent('2026-10');
    expect(dialog).toHaveTextContent('Open the source');
    expect(dialog).toHaveTextContent('A missing value is not held');
    expect(screen.getByRole('button', { name: 'Download JSON' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Download CSV' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Copy citation' })).toBeVisible();
  });

  it('does not take focus when it mounts', () => {
    renderButton();
    expect(screen.getByRole('button', { name: /Cite: A&E within four hours/ })).not.toHaveFocus();
  });

  it('closes with Escape and returns focus to the trigger', () => {
    renderButton();
    const trigger = screen.getByRole('button', { name: /Cite: A&E within four hours/ });
    fireEvent.click(trigger);
    expect(screen.getByRole('dialog')).toBeVisible();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });
});

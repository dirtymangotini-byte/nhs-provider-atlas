import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MetricDictionaryPage } from './MetricDictionaryPage';

const catalogue = {
  schema: 'atlas-metric-dictionary/1',
  atlas: { version: '1.13.0', commit: 'abc1234', build_id: 'build-1', built_at: '2026-12-13T00:00:00Z' },
  summary: { total: 3, held: 1, 'not held': 1, context: 1 },
  note: 'Missing fields are marked, not invented.',
  metrics: [
    {
      id: 'ae_4h',
      name: 'A&E patients seen within 4 hours',
      unit: '%',
      numerator: 'Patients seen within 4 hours',
      denominator: 'Attendances',
      source_publication: 'A&E waiting times and activity',
      source_url: 'https://example.test/ae',
      period: '2026-11',
      fetched_at: '2026-12-13T00:00:00Z',
      transform: 'Published value.',
      suppression: 'Publisher rule.',
      atlas_version: '1.13.0',
      commit: 'abc1234',
      build_id: 'build-1',
      status: 'held',
      notes: '',
      layer: 'manifest',
      held: true,
      axis: '',
    },
    {
      id: 'nof.ambulance_999',
      name: 'Ambulance response',
      unit: 'minutes',
      numerator: '',
      denominator: '',
      source_publication: 'NHS Oversight Framework',
      source_url: 'https://example.test/nof',
      period: '',
      fetched_at: '2026-12-13T00:00:00Z',
      transform: 'Not held.',
      suppression: 'Not held.',
      atlas_version: '1.13.0',
      commit: 'abc1234',
      build_id: 'build-1',
      status: 'not held',
      notes: 'The source does not hold this series at trust level.',
      layer: 'manifest',
      held: false,
      axis: 'scoring',
    },
    {
      id: 'nof.mortality',
      name: 'Mortality context',
      unit: '%',
      numerator: '',
      denominator: '',
      source_publication: 'NHS Oversight Framework',
      source_url: 'https://example.test/nof',
      period: '',
      fetched_at: '2026-12-13T00:00:00Z',
      transform: 'Not held.',
      suppression: 'Not held.',
      atlas_version: '1.13.0',
      commit: 'abc1234',
      build_id: 'build-1',
      status: 'context',
      notes: 'Context only. This measure is never folded into a score.',
      layer: 'manifest',
      held: false,
      axis: 'contextual',
    },
  ],
};

function renderPage() {
  return render(
    <MemoryRouter>
      <MetricDictionaryPage />
    </MemoryRouter>,
  );
}

describe('MetricDictionaryPage', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: true, json: async () => catalogue }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows the catalogue summary and a metric definition', async () => {
    renderPage();
    expect(await screen.findByText('A&E patients seen within 4 hours')).toBeInTheDocument();
    expect(screen.getByText('3')).toBeInTheDocument();
    expect(screen.getByText('Attendances')).toBeInTheDocument();
    expect(screen.getByText('November 2026')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /A&E waiting times/ })).toHaveAttribute(
      'href',
      'https://example.test/ae',
    );
  });

  it('filters by search, status and source', async () => {
    renderPage();
    await screen.findByText('A&E patients seen within 4 hours');

    fireEvent.change(screen.getByLabelText('Search'), { target: { value: 'ambulance' } });
    expect(screen.getByText('Ambulance response')).toBeInTheDocument();
    expect(screen.queryByText('A&E patients seen within 4 hours')).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Search'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'context' } });
    expect(screen.getByText('Mortality context')).toBeInTheDocument();
    expect(screen.queryByText('Ambulance response')).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'all' } });
    fireEvent.change(screen.getByLabelText('Source'), {
      target: { value: 'NHS Oversight Framework' },
    });
    expect(screen.getByText('Ambulance response')).toBeInTheDocument();
    expect(screen.queryByText('A&E patients seen within 4 hours')).not.toBeInTheDocument();
  });

  it('marks missing definitions instead of filling them', async () => {
    renderPage();
    await screen.findByText('Ambulance response');
    expect(screen.getAllByText('Not held').length).toBeGreaterThanOrEqual(3);
    expect(screen.getByText(/does not hold this series/)).toBeInTheDocument();
    expect(screen.getByText(/not a zero/)).toBeInTheDocument();
  });

  it('links the generated contract and download', async () => {
    renderPage();
    await screen.findByText('A&E patients seen within 4 hours');
    expect(screen.getByRole('link', { name: 'OpenAPI 3.1' })).toHaveAttribute(
      'href',
      '/api/openapi.json',
    );
    expect(screen.getByRole('link', { name: 'Download metrics JSON' })).toHaveAttribute(
      'href',
      '/api/metrics.json',
    );
    await waitFor(() => expect(fetch).toHaveBeenCalledWith('/api/metrics.json', expect.anything()));
  });
});

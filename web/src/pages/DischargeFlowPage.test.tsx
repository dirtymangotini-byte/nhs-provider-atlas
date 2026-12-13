import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DischargeFlow } from '../api/programme-types';
import { fetchDischargeFlow } from '../api/client';
import { DischargeFlowPage } from './DischargeFlowPage';

vi.mock('../api/client', () => ({
  fetchDischargeFlow: vi.fn(),
  fetchManifest: vi.fn(),
}));

const payload = {
  generated: '2026-12-13',
  period: '2026-10',
  source: 'NHS England, Discharge delays: discharge ready date',
  source_url: 'https://example.nhs.uk/discharge',
  nao: {
    bed_days: 408350,
    share_of_bed_days: 14.7,
    period: 'April 2026',
    cost: 2000000000,
    cost_period: 'August 2025 to April 2026',
    source: 'National Audit Office, Managing the flow of patients through hospital from A&E, 2026',
    url: 'https://example.nao.org.uk/flow.pdf',
    note: '',
  },
  rows: [
    {
      trust_code: 'AAA',
      trust_name: 'First Trust',
      period: '2026-10',
      bed_days_lost: 1000,
      delayed_share: 12.5,
      cost_estimate: 562000,
      cost_rate: 562,
      cost_source: 'Published £562 a bed day.',
      days_ready_to_discharge: null,
      share_out_by_day7: null,
    },
    {
      trust_code: 'BBB',
      trust_name: 'Second Trust',
      period: null,
      bed_days_lost: null,
      delayed_share: null,
      cost_estimate: null,
      cost_rate: null,
      cost_source: null,
      days_ready_to_discharge: null,
      share_out_by_day7: null,
    },
  ],
  not_held: [
    { key: 'ready', label: 'Days ready to discharge', why: 'Not in the export.' },
  ],
  method: { cost: 'Bed days times the published rate.', nao: 'The NAO counts bed days.' },
  limits: ['A bed day is not a patient.'],
} as unknown as DischargeFlow;

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <DischargeFlowPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('DischargeFlowPage', () => {
  beforeEach(() => {
    vi.mocked(fetchDischargeFlow).mockResolvedValue(payload);
  });

  it('shows the not held columns instead of zero, and keeps a cite action', async () => {
    renderPage();
    expect(await screen.findByText('First Trust')).toBeVisible();
    expect(screen.getByText(/sum of the trusts held/)).toBeVisible();
    expect(screen.getAllByText('Not held').length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByRole('button', { name: /Cite bed days/ }).length).toBe(2);
    const nao = screen.getByRole('link', {
      name: /National Audit Office, Managing the flow of patients/,
    });
    expect(nao).toHaveAttribute('href', 'https://example.nao.org.uk/flow.pdf');
  });
});

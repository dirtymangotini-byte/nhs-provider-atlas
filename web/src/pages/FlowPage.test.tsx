import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SiteIndex } from '../api/types';
import { fetchSiteIndex } from '../api/client';
import { FlowPage } from './FlowPage';

vi.mock('../api/client', () => ({ fetchSiteIndex: vi.fn() }));

const index: SiteIndex = {
  generated: '2026-12-12',
  trust_count: 0,
  first_period: '2025-03',
  last_period: '2026-11',
  measures: [],
  standards: [],
  coverage: { parsed_areas: 14, total_areas: 65, note: '' },
  datasets: [],
  movers: [],
  trusts: [],
  flow: {
    period: '2026-11',
    note: 'A monthly snapshot, not live data.',
    sources: 'NHS England statistics work areas, Open Government Licence v3.0.',
    months: [
      {
        period: '2026-10',
        block: 'ae_12h',
        sentence: 'Twelve-hour waits are high - the block is the emergency department.',
      },
      {
        period: '2026-11',
        block: 'discharge',
        sentence: 'Occupancy 96% with 1,600 delayed discharges - the block is discharge.',
      },
    ],
    stages: [
      {
        key: 'ae_attendances',
        label: 'A&E attendances',
        short: 'People who came to A&E.',
        unit: 'attendances',
        source: 'A&E waiting times and activity',
        standard: null,
        note: 'All attendances at type 1 to 3 A&E departments.',
        values: { '2026-10': 2100000, '2026-11': 2160000 },
      },
      {
        key: 'admissions',
        label: 'Emergency admissions',
        short: 'People admitted from A&E.',
        unit: 'admissions',
        source: 'A&E waiting times and activity',
        standard: null,
        note: 'Emergency admissions through type 1 A&E.',
        values: { '2026-10': 470000, '2026-11': 478000 },
      },
      {
        key: 'occupancy',
        label: 'Beds occupied',
        short: 'General and acute bed occupancy.',
        unit: '%',
        source: 'Bed availability and occupancy',
        standard: '92% planning guidance',
        note: 'Occupied beds as a share of available beds.',
        values: { '2026-10': 94.2, '2026-11': 96 },
      },
      {
        key: 'delayed',
        label: 'Patients no longer meeting criteria to reside',
        short: 'Delayed discharges.',
        unit: 'patients',
        source: 'Discharge delays',
        standard: null,
        note: 'People ready to leave but still in a bed.',
        values: { '2026-10': 1500, '2026-11': 1600 },
      },
      {
        key: 'ae_12h',
        label: '12-hour waits',
        short: 'Waits from decision to admit.',
        unit: 'patients',
        source: 'A&E waiting times and activity',
        standard: null,
        note: 'People waiting more than 12 hours.',
        values: { '2026-10': 52000, '2026-11': 59000 },
      },
      {
        key: 'cancelled',
        label: 'Operations cancelled',
        short: 'Elective operations cancelled at the last minute.',
        unit: 'operations',
        source: 'Cancelled elective operations',
        standard: null,
        note: 'Quarterly count, repeated for the month it covers.',
        values: { '2026-10': 21000, '2026-11': null },
      },
    ],
  },
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <FlowPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('FlowPage', () => {
  beforeEach(() => {
    vi.mocked(fetchSiteIndex).mockResolvedValue(index);
  });

  it('shows the six stages in order and the latest block sentence', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /Where the flow is stuck/ })).toBeVisible();
    const stages = await screen.findAllByRole('listitem');
    expect(stages).toHaveLength(6);
    expect(stages[0]).toHaveTextContent('A&E attendances');
    expect(stages[2]).toHaveTextContent('96.0%');
    expect(
      screen.getByText(/Occupancy 96% with 1,600 delayed discharges/),
    ).toBeVisible();
    expect(screen.getByText(/the block is discharge/i)).toBeVisible();
  });

  it('steps back a month with the slider', async () => {
    renderPage();
    await screen.findAllByRole('listitem');
    fireEvent.change(screen.getByLabelText('Month'), { target: { value: '0' } });
    expect(
      screen.getByText(/Twelve-hour waits are high - the block is the emergency department/),
    ).toBeVisible();
    expect(screen.getByText('94.2%')).toBeVisible();
    expect(screen.queryByText('96.0%')).not.toBeInTheDocument();
  });

  it('says when a build has no flow data', async () => {
    vi.mocked(fetchSiteIndex).mockResolvedValue({ ...index, flow: undefined });
    renderPage();
    expect(await screen.findByText(/not in this build/i)).toBeVisible();
  });
});

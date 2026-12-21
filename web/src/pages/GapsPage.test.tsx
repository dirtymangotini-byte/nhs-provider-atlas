import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NoFIndex, SiteIndex, Sources } from '../api/types';
import { fetchNoFIndex, fetchSiteIndex, fetchSources } from '../api/client';
import { GapsPage } from './GapsPage';

vi.mock('../api/client', () => ({
  fetchSources: vi.fn(),
  fetchNoFIndex: vi.fn(),
  fetchSiteIndex: vi.fn(),
}));

const sources: Sources = {
  generated: '2026-12-12',
  work_areas: [
    {
      dataset: 'ae-waiting-times-and-activity',
      title: 'A&E Attendances and Emergency Admissions',
      page_url: 'https://example.nhs.uk/ae',
      status: 'ingested',
      level: 'Trust',
      cadence: 'Monthly',
      trusts: 143,
      facts: 100,
      latest: '2026-11',
      last_refresh: '2026-12-12',
      reason: '',
    },
    {
      dataset: 'dental',
      title: 'Dental commissioning',
      page_url: 'https://example.nhs.uk/dental',
      status: 'not ingested',
      level: '',
      cadence: '',
      trusts: 0,
      facts: 0,
      latest: '',
      last_refresh: '',
      reason: 'No parser and no joinable trust-level file in this build.',
    },
    {
      dataset: 'decontamination',
      title: 'Decontamination returns',
      page_url: '',
      status: 'rejected',
      level: 'Trust',
      cadence: 'Annual',
      trusts: 0,
      facts: 0,
      latest: '',
      last_refresh: '',
      reason: 'No current open return was found.',
    },
    {
      dataset: 'vte',
      title: 'Venous thromboembolism (VTE) risk assessment',
      page_url: 'https://example.nhs.uk/vte',
      status: 'not ingested',
      level: '',
      cadence: '',
      trusts: 0,
      facts: 0,
      latest: '',
      last_refresh: '',
      reason: 'No parser and no joinable trust-level file in this build.',
    },
  ],
  measures: [],
  nof: { nof: 86, nof_held: 11, nof_missing: 75 },
  note: '',
};

const index = {
  generated: '2026-12-12',
  trust_count: 143,
  first_period: '2025-04',
  last_period: '2026-11',
  measures: [],
  standards: [],
  coverage: { parsed_areas: 18, total_areas: 65, note: '' },
  datasets: [],
  movers: [],
  trusts: [],
  freshness: [],
} as unknown as SiteIndex;

const nof = {
  gaps: [
    {
      id: 'nof.example',
      label: 'Under-75 cancer mortality rate',
      domain: 'population',
      axis: 'contextual',
      nof: true,
      reason:
        'The atlas does not hold this metric at trust level. It needs the official series named in annex B.',
    },
  ],
  coverage: { nof: 86 },
} as unknown as NoFIndex;

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <GapsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('GapsPage', () => {
  beforeEach(() => {
    vi.mocked(fetchSources).mockResolvedValue(sources);
    vi.mocked(fetchNoFIndex).mockResolvedValue(nof);
    vi.mocked(fetchSiteIndex).mockResolvedValue(index);
  });

  it('shows the work-area gap count and parsed coverage', async () => {
    renderPage();
    expect(
      await screen.findByRole('heading', { name: 'What is missing, and what would close it?' }),
    ).toBeVisible();
    expect(screen.getByText(/18 of 65 work areas parsed/)).toBeVisible();
    expect(screen.getAllByText('Dental commissioning').length).toBeGreaterThan(0);
    expect(screen.getByText('Decontamination returns')).toBeVisible();
  });

  it('keeps owner and priority unset', async () => {
    renderPage();
    await screen.findByText('Dental commissioning');
    expect(screen.getAllByText('Not assigned').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Not set').length).toBeGreaterThan(0);
    expect(screen.getByText(/Owner and priority are not held/)).toBeVisible();
  });

  it('groups the Oversight Framework gap and gives a closing source', async () => {
    renderPage();
    const tables = await screen.findAllByRole('table');
    const nofTable = tables[1];
    expect(within(nofTable).getByText('Under-75 cancer mortality rate')).toBeVisible();
    expect(within(nofTable).getByText(/official trust-level series/)).toBeVisible();
  });

  it('shows the coverage plan and the published crosswalk link', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: 'Coverage plan' })).toBeVisible();
    expect(screen.getByText(/1 unparsed areas have related rows in the/)).toBeVisible();
    expect(screen.getByText(/2 unparsed areas have no matched published/)).toBeVisible();
    expect(screen.getByText(/1 have a per-trust provider table/)).toBeVisible();
    expect(screen.getByText(/Loading them needs new files and a parser/)).toBeVisible();
    const link = screen.getByRole('link', {
      name: /Venous thromboembolism \(VTE\): 186 metrics, 118 providers/,
    });
    expect(link).toHaveAttribute(
      'href',
      '/data/metric?metric=nhs-england-vte__venous-thromboembolism-vte-total-admissions-icb-name-nhs-north-east-and',
    );
  });
});

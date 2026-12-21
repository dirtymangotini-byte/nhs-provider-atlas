import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  fetchNoFIndex,
  fetchNoFPublishedIndex,
  fetchNoFPublishedProvider,
  fetchNoFPublishedRankings,
  fetchNoFPublishedVerification,
  fetchTrustDomains,
} from '../api/client';
import type {
  NoFPublishedIndex,
  NoFPublishedProvider,
  NoFPublishedRankings,
  NoFPublishedVerification,
  NoFTrust,
} from '../api/types';
import type { MapMarker } from '../components/MapView';
import { NoFAboutPage } from './NoFAboutPage';
import { NoFComparePage } from './NoFComparePage';
import { NoFOverviewPage } from './NoFOverviewPage';
import { NoFProviderPage } from './NoFProviderPage';
import { NoFProvidersPage } from './NoFProvidersPage';
import { NoFRankingsPage } from './NoFRankingsPage';
import { NoFReferencePage } from './NoFReferencePage';
import { NoFVerificationPage } from './NoFVerificationPage';

vi.mock('../api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/client')>();
  return {
    ...actual,
    fetchNoFIndex: vi.fn(),
    fetchNoFPublishedIndex: vi.fn(),
    fetchNoFPublishedProvider: vi.fn(),
    fetchNoFPublishedRankings: vi.fn(),
    fetchNoFPublishedVerification: vi.fn(),
    fetchTrustDomains: vi.fn(),
  };
});

vi.mock('../components/MapView', () => ({
  MapView: ({ points, mapLabel }: { points: MapMarker[]; mapLabel?: string }) => (
    <div role="region" aria-label={mapLabel ?? 'Mock NOF map'} data-testid="nofp-map" data-count={points.length}>
      {points.map((point) => (
        <span key={point.id} data-testid={`nofp-marker-${point.id}`} data-colour={point.fillColor ?? ''} />
      ))}
    </div>
  ),
}));

const NOF_DIR = resolve(__dirname, '../../../samples/public/data/nof-published');

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(resolve(NOF_DIR, path), 'utf-8')) as T;
}

const index = readJson<NoFPublishedIndex>('index.json');
const rankings = readJson<NoFPublishedRankings>('rankings.json');
const verification = readJson<NoFPublishedVerification>('verification.json');

function loadProvider(code: string): NoFPublishedProvider {
  return readJson<NoFPublishedProvider>(`providers/${code}.json`);
}

const atlasLayer: NoFTrust = {
  code: 'R0A',
  name: 'Manchester University NHS Foundation Trust',
  average: 2.25,
  segment: 2,
  unadjusted_segment: 2,
  computed_segment: 2,
  published_segment: 2,
  published_unadjusted_segment: 2,
  capped: false,
  scored_metrics: 13,
  nearest_boundary: null,
  could_move: [],
  domain_scores: [],
  contextual: [],
  financial_override: {
    applied: false,
    cap: 3,
    data_held: true,
    reason: 'Mock atlas layer for the unit test.',
  },
};

function renderAt(path: string, pattern: string, element: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path={pattern} element={element} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(fetchNoFPublishedIndex).mockResolvedValue(index);
  vi.mocked(fetchNoFPublishedRankings).mockResolvedValue(rankings);
  vi.mocked(fetchNoFPublishedVerification).mockResolvedValue(verification);
  vi.mocked(fetchNoFPublishedProvider).mockImplementation(async (code: string) => loadProvider(code.toUpperCase()));
  vi.mocked(fetchNoFIndex).mockRejectedValue(new Error('Atlas NOF index is not part of this unit test.'));
  vi.mocked(fetchTrustDomains).mockRejectedValue(new Error('Atlas trust domains are not part of this unit test.'));
});

describe('NOF published overview', () => {
  it('shows the 201-provider Q2 position, filters the map and lists segment movers', async () => {
    renderAt('/nof', '/nof', <NoFOverviewPage />);
    expect(await screen.findByText('22 in segment 4')).toBeInTheDocument();
    expect(screen.getByText('Showing 199 of 202 atlas trusts. 3 trusts (TAD, TAH, TAJ) have no coordinates in the atlas directory, so they are not on the map.')).toBeInTheDocument();
    const map = screen.getByTestId('nofp-map');
    expect(map).toHaveAttribute('data-count', '199');
    const segmentGroup = screen.getByRole('group', { name: 'Filter map by segment' });
    expect(within(segmentGroup).getByRole('button', { name: /Segment 1, 26 trusts on the map/ })).toBeInTheDocument();
    expect(within(segmentGroup).getByRole('button', { name: /Segment 2, 47 trusts on the map/ })).toBeInTheDocument();
    expect(within(segmentGroup).getByRole('button', { name: /Segment 3, 104 trusts on the map/ })).toBeInTheDocument();
    expect(within(segmentGroup).getByRole('button', { name: /Segment 4, 22 trusts on the map/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Map' })).toHaveAttribute('href', '/nof/map');

    fireEvent.click(within(segmentGroup).getByRole('button', { name: /Segment 4/ }));
    expect(screen.getByTestId('nofp-map')).toHaveAttribute('data-count', '22');
    expect(screen.getByText('Showing 22 of 202 atlas trusts · Overall segment 4. 3 trusts (TAD, TAH, TAJ) have no coordinates in the atlas directory, so they are not on the map.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Acute trusts' }));
    expect(screen.getByTestId('nofp-map')).toHaveAttribute('data-count', '20');
    expect(screen.getByText(/Showing 20 of 202 atlas trusts · Acute trusts · Overall segment 4/)).toBeInTheDocument();
    expect(within(segmentGroup).getByRole('button', { name: /Segment 1, 15 trusts on the map/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'All types' }));
    fireEvent.click(screen.getByRole('button', { name: 'All segments' }));
    expect(screen.getByTestId('nofp-map')).toHaveAttribute('data-count', '199');
    expect(screen.getAllByText(/32 trusts changed segment between/).length).toBeGreaterThan(0);
    expect(screen.getByText('3 of 154')).toBeInTheDocument();
    expect(screen.getAllByText(/The other 151 codes are not verified/).length).toBeGreaterThan(0);
    expect(screen.getByText(/122 of 154 is the count of individual metric codes, not the count of verified codes/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /See all 22 trusts in segment 4/ })).toHaveAttribute('href', '/nof/rankings?tab=overall&segment=4');
    expect(screen.getByRole('link', { name: /NHS England’s own NOF dashboard|NHS England's own NOF dashboard/ })).toHaveAttribute(
      'href',
      'https://data.england.nhs.uk/nhs-oversight-framework/',
    );
  });
});

describe('NOF published rankings', () => {
  it('adds and removes filters, switches view, and ranks a metric with no value rank', async () => {
    renderAt('/nof/rankings?tab=overall&segment=4', '/nof/rankings', <NoFRankingsPage />);
    expect(await screen.findByText(/Showing 22 of 201 trusts in this view/)).toBeInTheDocument();
    expect(document.querySelectorAll('.nofp-table--rank tbody tr')).toHaveLength(22);
    expect(screen.getByRole('button', { name: 'Remove filter Overall segment: Segment 4' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Remove filter Overall segment: Segment 4' }));
    expect(screen.getByText(/Showing 201 of 201 trusts in this view/)).toBeInTheDocument();
    expect(document.querySelectorAll('.nofp-table--rank tbody tr')).toHaveLength(201);

    const londonCount = index.providers.filter((provider) => provider.region === 'London').length;
    fireEvent.change(screen.getByLabelText('Region'), { target: { value: 'London' } });
    expect(screen.getByText(/Showing \d+ of 201 trusts in this view/)).toBeInTheDocument();
    expect(screen.getByText(new RegExp(`Showing ${londonCount} of 201 trusts in this view\\. Filters are applied; ${londonCount} of 201 trusts match\\.`))).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove filter Region: London' })).toBeInTheDocument();
    expect(document.querySelectorAll('.nofp-table--rank tbody tr')).toHaveLength(londonCount);
    // Breakdowns are computed for the filtered view.
    const regionTable = screen.getByRole('region', { name: 'Breakdown by region' });
    expect(within(regionTable).getByText('London')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Remove filter Region: London' }));

    fireEvent.click(screen.getByRole('button', { name: 'Domain rankings' }));
    expect(await screen.findByText(/Showing 198 of 198 trusts in this view/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'By region' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'By ICB' })).toBeInTheDocument();
    const domainTable = screen.getByRole('region', { name: 'Access to services rankings' });
    expect(domainTable.querySelectorAll('a[href^="/nof/providers/"]')).toHaveLength(198);
    expect(document.querySelectorAll('.nofp-table--rank tbody tr')).toHaveLength(198);

    fireEvent.click(screen.getByRole('button', { name: 'Metric rankings' }));
    const select = await screen.findByLabelText('Published metric');
    fireEvent.change(select, { target: { value: 'OF2020' } });
    expect(await screen.findByText(/Showing 133 of 133 trusts in this view/)).toBeInTheDocument();
    expect(screen.getByText(/no value rank published/)).toBeInTheDocument();
    expect(document.querySelectorAll('.nofp-table--rank tbody tr')).toHaveLength(133);
    const manchesterRow = screen.getByRole('link', { name: 'Manchester University NHS Foundation Trust' }).closest('tr');
    expect(manchesterRow).not.toBeNull();
    expect(manchesterRow?.textContent).toContain('15');
    expect(manchesterRow?.textContent).toContain('3.96');
    expect(manchesterRow?.textContent).toContain('—');

    fireEvent.change(screen.getByLabelText('ICB'), { target: { value: 'QOP' } });
    expect(screen.getByRole('button', { name: /Remove filter ICB:/ })).toBeInTheDocument();
    expect(screen.getByText(/ICB comes from the atlas directory \(NHS England ODS trust reference report etr\) for 199 trusts and from the NHS England ODS care trusts report \(ect\) for TAD, TAH, TAJ/)).toBeInTheDocument();
  });
});

describe('NOF published provider page', () => {
  it('shows overall position, six domains, six quarters and all 37 published metric rows for R0A', async () => {
    vi.mocked(fetchTrustDomains).mockResolvedValue(atlasLayer);
    renderAt('/nof/providers/R0A', '/nof/providers/:code', <NoFProviderPage />);
    expect(await screen.findByRole('heading', { name: 'Manchester University NHS Foundation Trust' })).toBeInTheDocument();
    expect(screen.getByText('NOF provider · Published Q2 2026/27 · 15 Dec 2026')).toBeInTheDocument();
    expect(document.querySelector('.nofp-hero-number')?.textContent).toBe('2');
    expect(document.querySelector('.nofp-hero-big')?.textContent).toBe('2.28');
    expect(screen.getAllByText(/Published rank/).length).toBeGreaterThan(0);
    expect(document.querySelectorAll('.nofp-domain-card')).toHaveLength(6);
    expect(screen.getByRole('heading', { name: 'Access to services' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Effectiveness of care and population health' })).toBeInTheDocument();
    expect(document.querySelectorAll('.nofp-bar-col')).toHaveLength(6);
    expect(document.querySelectorAll('.nofp-metric-card')).toHaveLength(37);
    expect(screen.getAllByText(/2025\/26 technical specification rule · not the 2026\/27 rule · spec OF0003/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/No 2026\/27 technical metric specification was found as of 20 December 2026\./).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/Atlas derivation check:/).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('Showing 37 of 37 metric rows. Q1 2026/27 values come from the Q1 2026/27 published file.')).toBeInTheDocument();
    // Like-for-like checks against the mocked atlas layer.
    expect(screen.getByText('Q1 2026/27 published segment: NHS England vs atlas record')).toBeInTheDocument();
    expect(screen.getAllByText('Match').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('Not like-for-like')).toBeInTheDocument();
    expect(screen.getByText(/the published average covers 46 published score codes; the atlas layer scores 13 metrics/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Like-for-like pipeline derivation check/ })).toBeInTheDocument();
    expect(screen.getAllByText('OF0001').length).toBeGreaterThanOrEqual(1);

    // Filtering metrics by domain and search still has no row cap.
    fireEvent.change(screen.getByLabelText('Domain'), { target: { value: 'Access to services' } });
    const accessCount = loadProvider('R0A').metrics['2026-27-Q2'].rows.filter((row) => row.domain === 'Access to services').length;
    expect(screen.getByText(new RegExp(`Showing ${accessCount} of 37 metric rows`))).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Search this trust's metrics"), { target: { value: 'OF0003' } });
    expect(document.querySelectorAll('.nofp-metric-card')).toHaveLength(1);
    expect(screen.getByText(/Percentage of cases where a patient is waiting more than 52 weeks/)).toBeInTheDocument();
  });

  it('shows the ODS care trusts source for TAD ICB, postcode and missing coordinates', async () => {
    renderAt('/nof/providers/TAD', '/nof/providers/:code', <NoFProviderPage />);
    expect(await screen.findByRole('heading', { name: 'Bradford District Care NHS Foundation Trust' })).toBeInTheDocument();
    expect(screen.getAllByText(/NHS West Yorkshire Integrated Care Board/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/NHS England ODS care trusts report \(ect\)/).length).toBeGreaterThan(0);
    expect(screen.getByText(/BD18 3LD/)).toBeInTheDocument();
    expect(screen.getByText(/The source has no coordinates, so this trust is not on the map\./)).toBeInTheDocument();
    expect(screen.getByText(/Source file SHA-256:/)).toBeInTheDocument();
  });

  it('shows the merger note and Q1 metrics for RVJ', async () => {
    renderAt('/nof/providers/RVJ', '/nof/providers/:code', <NoFProviderPage />);
    expect(await screen.findByRole('heading', { name: 'North Bristol NHS Trust' })).toBeInTheDocument();
    expect(screen.getByText(/merged into Bristol NHS Foundation Trust \(RA7\)/)).toBeInTheDocument();
    expect(screen.getByText(/Published metrics · Q1 2026\/27/)).toBeInTheDocument();
    expect(document.querySelectorAll('.nofp-metric-card').length).toBeGreaterThan(0);
    expect(screen.getByText(/The independently derived atlas NOF file for RVJ is not available/)).toBeInTheDocument();
  });
});

describe('NOF published compare, providers, verification, reference and about', () => {
  it('compares two trusts on overall position, domains and all published metrics', async () => {
    renderAt('/nof/compare?a=R0A&b=R1H', '/nof/compare', <NoFComparePage />);
    expect(await screen.findByRole('heading', { name: 'Barts Health NHS Trust' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Manchester University NHS Foundation Trust' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Overall published position' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Six domains side by side' })).toBeInTheDocument();
    expect(screen.getByRole('rowheader', { name: 'Financial override' })).toBeInTheDocument();
    expect(screen.getByRole('rowheader', { name: 'Q1 → Q2 2026/27 movement' })).toBeInTheDocument();
    const domainsTable = screen.getByRole('region', { name: 'Domain comparison' });
    expect(within(domainsTable).getByRole('rowheader', { name: 'Access to services' })).toBeInTheDocument();
    expect(within(domainsTable).getByRole('rowheader', { name: 'Effectiveness of care and population health' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Metric comparison across selected trusts' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Show all \d+ published metrics/ }));
    const metricTable = screen.getByRole('region', { name: 'Metric comparison across selected trusts' });
    expect(within(metricTable).getByRole('columnheader', { name: /R0A/ })).toBeInTheDocument();
    expect(within(metricTable).getAllByRole('row').length).toBeGreaterThan(35);
    expect(within(metricTable).getByText('0.84%')).toBeInTheDocument();
  });

  it('shows two selected trusts and a prompt before that', async () => {
    renderAt('/nof/compare', '/nof/compare', <NoFComparePage />);
    expect(await screen.findByRole('heading', { name: 'Choose two trusts to compare' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Compare Manchester (R0A) with Barts (R1H)' })).toHaveAttribute(
      'href',
      '/nof/compare?a=R0A&b=R1H',
    );
  });

  it('lists all 202 trusts and filters the directory', async () => {
    renderAt('/nof/providers', '/nof/providers', <NoFProvidersPage />);
    expect(await screen.findByText(/Showing 202 of 202 trusts/)).toBeInTheDocument();
    expect(document.querySelectorAll('.nofp-table--rank tbody tr')).toHaveLength(202);
    fireEvent.change(screen.getByLabelText('Search trusts'), { target: { value: 'Barts' } });
    expect(screen.getByText(/Showing 1 of 202 trusts/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Barts Health NHS Trust' })).toHaveAttribute('href', '/nof/providers/R1H');
    fireEvent.change(screen.getByLabelText('Search trusts'), { target: { value: 'RVJ' } });
    expect(screen.getByText(/RVJ has no Q2 2026\/27 published row/)).toBeInTheDocument();
  });

  it('states 3 verified codes and never labels 122 as verified', async () => {
    renderAt('/nof/verification', '/nof/verification', <NoFVerificationPage />);
    expect(await screen.findByRole('heading', { name: '122 of 154 is not 122 verified codes' })).toBeInTheDocument();
    expect(screen.getByText('3 derived and matched')).toBeInTheDocument();
    expect(screen.getByText(/The remaining 151 codes are not verified/)).toBeInTheDocument();
    expect(document.querySelectorAll('.nofp-verification-table tbody tr')).toHaveLength(154);
    const table = screen.getAllByRole('region', { name: 'Verification status for every published NOF code' }).find((element) =>
      element.classList.contains('nofp-table-wrap'),
    );
    expect(table).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Status category'), { target: { value: 'derived_matched' } });
    expect(screen.getByText('Showing 3 of 154 published codes.')).toBeInTheDocument();
    expect(document.querySelectorAll('.nofp-verification-table tbody tr')).toHaveLength(3);
    fireEvent.change(screen.getByLabelText('Status category'), { target: { value: 'score_rule_unverified' } });
    expect(screen.getByText('Showing 46 of 154 published codes.')).toBeInTheDocument();
    expect(document.querySelectorAll('.nofp-verification-table tbody tr')).toHaveLength(46);
    const details = screen.getAllByText(/Atlas registry measures \(86\)/)[0];
    expect(details).toBeInTheDocument();
  });

  it('makes each unverified code actionable and groups derivation gaps by missing input', async () => {
    renderAt('/nof/verification', '/nof/verification', <NoFVerificationPage />);
    expect(
      await screen.findByRole('heading', { name: 'What would unlock the remaining codes' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/34 base codes need a missing input/)).toBeInTheDocument();
    expect(screen.getByText(/39 base codes need a matching period or definition/)).toBeInTheDocument();
    expect(screen.getByText(/46 score codes need the 2026\/27 technical metric specification/)).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Data gap register' }).some((link) => link.getAttribute('href') === '/gaps')).toBe(true);
    expect(screen.getAllByRole('link', { name: 'Dataset freshness' }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('link', { name: 'Published data catalogue' }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('link', { name: 'Thresholds and 2025/26 rules' }).length).toBeGreaterThan(0);
    expect(screen.getByRole('columnheader', { name: 'What would unlock it' })).toBeInTheDocument();
    expect(screen.getAllByText(/What would unlock it:/).length).toBeGreaterThanOrEqual(154);
    expect(screen.getByText(/Grouped by missing input \(/)).toBeInTheDocument();
    expect(screen.getByText(/All recorded gaps \(17\)/)).toBeInTheDocument();
    expect(screen.getAllByText(/No community waiting-list workbook for the reporting month/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/No RTT full CSV rows for the reporting month/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/UKHSA monthly ODS does not cover the NOF 12-month reporting window/).length).toBeGreaterThan(0);
    fireEvent.change(screen.getByLabelText('Status category'), { target: { value: 'unbuilt_missing_input' } });
    expect(screen.getAllByText(/Load the input named in the reason/).length).toBeGreaterThan(0);
    fireEvent.change(screen.getByLabelText('Status category'), { target: { value: 'unverified_input_or_period' } });
    expect(screen.getAllByText(/Load the matching reporting period and definition/).length).toBeGreaterThan(0);
    fireEvent.change(screen.getByLabelText('Status category'), { target: { value: 'all' } });
    fireEvent.change(screen.getByLabelText('Search code, metric or reason'), {
      target: { value: 'technical metric specification' },
    });
    expect(screen.getByText('Showing 46 of 154 published codes.')).toBeInTheDocument();
  });

  it('shows fixed 2026/27 thresholds, the 2025/26 label, 154 codes and 36 sources', async () => {
    renderAt('/nof/reference', '/nof/reference', <NoFReferencePage />);
    expect(await screen.findByRole('heading', { name: '2026/27 fixed average-score thresholds' })).toBeInTheDocument();
    expect(screen.getByText('Below 1.94')).toBeInTheDocument();
    expect(screen.getByText('1.94 to 2.33')).toBeInTheDocument();
    expect(screen.getByText('2.34 to 2.77')).toBeInTheDocument();
    expect(screen.getByText('Above 2.77')).toBeInTheDocument();
    expect(screen.getAllByText(/No 2026\/27 technical metric specification was found/).length).toBeGreaterThan(0);
    expect(screen.getByText(/Scoring rules on these pages are 2025\/26 rules, not 2026\/27 rules\./)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'ICB mapping for trusts with no ICB in the atlas directory' })).toBeInTheDocument();
    expect(screen.getByText(/It has no latitude or longitude, so these trusts have no map position/)).toBeInTheDocument();
    expect(document.querySelectorAll('.nofp-ref-card')).toHaveLength(154);
    const sourceRows = document.querySelectorAll('.nofp-source-table tbody tr');
    expect(sourceRows).toHaveLength(36);
    fireEvent.change(screen.getByLabelText('Code kind'), { target: { value: 'base' } });
    expect(screen.getByText('Showing 76 of 154 published codes.')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Code kind'), { target: { value: 'all' } });
    fireEvent.change(screen.getByLabelText('Search code, metric or domain'), { target: { value: 'OF0003' } });
    expect(screen.getByText('Showing 1 of 154 published codes.')).toBeInTheDocument();
    expect(screen.getByText(/Below the 1% target scores 1.00/)).toBeInTheDocument();
  });

  it('explains the manual rebuild and the limits on the about page', async () => {
    renderAt('/nof/about', '/nof/about', <NoFAboutPage />);
    expect(await screen.findByRole('heading', { name: '122 of 154 is not 122 verified codes' })).toBeInTheDocument();
    expect(
      screen.getAllByRole('listitem').some((item) => item.textContent?.includes('13,716 Q1 rows')),
    ).toBe(true);
    expect(screen.getByText(/scripts\/fetch_nof_published\.py/)).toBeInTheDocument();
    expect(screen.getByText(/Kept out of scheduled runs/)).toBeInTheDocument();
    expect(screen.getAllByText(/RVJ \(North Bristol NHS Trust\)/).length).toBeGreaterThan(0);
    const unmappedHeading = screen.getByRole('heading', { name: 'Three atlas trusts have no map position; ICB from the ODS care trusts report' });
    expect(unmappedHeading).toBeInTheDocument();
    const card = unmappedHeading.closest('article')?.textContent ?? '';
    expect(card).toContain('TAD, TAH, TAJ');
    expect(card).toContain('NHS West Yorkshire Integrated Care Board (QWO)');
    expect(card).toContain('samples/ods/ect.csv');
  });
});

// A small guard so the test file fails loudly if the committed extract disappears.
describe('committed NOF published extract exists', () => {
  it('has the provider files used by the tests', () => {
    expect(existsSync(resolve(NOF_DIR, 'providers/R0A.json'))).toBe(true);
    expect(existsSync(resolve(NOF_DIR, 'providers/RVJ.json'))).toBe(true);
    expect(existsSync(resolve(NOF_DIR, 'providers/R1H.json'))).toBe(true);
  });
});

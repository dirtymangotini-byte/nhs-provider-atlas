import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TrustDetail, TrustSite } from '../api/types';
import {
  fetchEstate,
  fetchFinanceAccounts,
  fetchSegmentChanges,
  fetchStaff,
  fetchStandards2027,
  fetchTrust,
} from '../api/client';
import { TrustPage } from './TrustPage';

vi.mock('../api/client', () => ({
  fetchTrust: vi.fn(),
  fetchSources: vi.fn(() =>
    Promise.resolve({ work_areas: [], measures: [], nof: {}, generated: '', note: '' }),
  ),
  fetchSegmentChanges: vi.fn(),
  fetchStaff: vi.fn(),
  fetchFinanceAccounts: vi.fn(),
  fetchEstate: vi.fn(),
  fetchStandards2027: vi.fn(),
  fetchManifest: vi.fn(),
  fetchChppd: vi.fn(),
  fetchDspt: vi.fn(),
  fetchGpListSizes: vi.fn(),
  fetchRttWaits: vi.fn(),
  fetchSiteOutcomes: vi.fn(),
}));

const programmeSource = {
  label: 'Programme test source',
  url: 'https://example.test/programme',
  published: '2026-09-10',
  fetched: '2026-12-13',
};

const segmentPayload = {
  generated: '2026-12-13',
  window: {
    before: { label: 'Q4 2025/26', start: '2026-01-01', end: '2026-03-31', published: '2026-06-11' },
    after: { label: 'Q1 2026/27', start: '2026-04-01', end: '2026-06-30', published: '2026-09-10' },
  },
  sources: [programmeSource, programmeSource],
  method: programmeSource,
  summary_source: programmeSource,
  thresholds: [1.94, 2.34, 2.77],
  confidence: { held: false, levels: [95], why: 'Not published for this window.' },
  summary: {
    matched: 1,
    improved: 1,
    deteriorated: 0,
    unchanged: 0,
    crossed: 1,
    missing_after: 0,
    recalculated: true,
  },
  rows: [
    {
      code: 'R0A',
      name: 'Manchester University NHS Foundation Trust',
      type: 'Acute trust',
      score_before: 2.51,
      score_after: 2.2,
      segment_before: 3,
      segment_after: 2,
      published_before: 3,
      direction: 'improved',
      thresholds_crossed: [2.34],
      deficit_before: false,
      deficit_after: false,
      confidence: null,
    },
  ],
  not_held: [],
  limits: [],
};

const staffPayload = {
  generated: '2026-12-13',
  ambition: { value: 4.1, unit: '%', label: 'About 4.1%', text: 'The ambition.', source: programmeSource },
  sources: { sickness: programmeSource, survey: programmeSource },
  survey_measures: [
    { key: 'engagement', label: 'Staff engagement', unit: 'out of 10', median: 6.8 },
  ],
  national: { sickness: 5.5, sickness_period: '2026-07', survey_year: '2025' },
  rows: [
    {
      code: 'R0A',
      name: 'Manchester University NHS Foundation Trust',
      type: 'nhs_trust',
      sickness: 4.2,
      sickness_period: '2026-07',
      gap: 0.1,
      survey: { engagement: 7.1 },
    },
  ],
  not_held: [],
  limits: [],
};

const financePayload = {
  generated: '2026-12-13',
  year: '2024/25',
  accounts_note: 'These are annual accounts.',
  sources: { accounts: programmeSource, framework: programmeSource },
  summary: { providers: 1, income: 734.5, pay: 600, agency: 20, agency_share: 3.3, surplus: -10 },
  rows: [
    {
      code: 'R0A',
      name: 'Manchester University NHS Foundation Trust',
      type: 'nhs_trust',
      income: 734.5,
      pay: 600,
      agency: 20,
      agency_share: 3.3,
      surplus: -10,
      variance_plan: null,
    },
  ],
  not_held: [],
  limits: [],
};

const estatePayload = {
  generated: '2026-12-13',
  year: '2025/26',
  source: programmeSource,
  national: { backlog: 17.35, high: 3.71, high_share: 21.4, trusts: 1 },
  definition: 'Backlog is overdue work.',
  rows: [
    {
      code: 'R0A',
      name: 'Manchester University NHS Foundation Trust',
      type: 'nhs_trust',
      backlog: 12.3,
      high: 4.5,
      high_share: 36.6,
      share_of_national: 0.7,
    },
  ],
  not_held: [],
  limits: [],
};

const standards2027Payload = {
  generated: '2026-12-28',
  checked: { date: '2026-12-28', period: '2026-10', source: 'NHS England monthly statistics' },
  target_month: '2027-03',
  target_date: '2027-03-31',
  floors: [
    {
      key: 'ae_4h_82',
      measure: 'ae_4h',
      label: 'A&E four-hour',
      floor: 82,
      unit: '%',
      higher_is_better: true,
      floor_text: 'Every trust to maintain or improve to 82% by March 2027.',
      held: true,
      why: null,
      source: 'Medium Term Planning Framework',
      source_url: 'https://example.nhs.uk/planning',
      source_date: '2025-10-27',
    },
  ],
  methods: { gap: 'Gap method.', months: 'Months method.', not_held: 'Not held method.' },
  summary: [{ floor_key: 'ae_4h_82', label: 'A&E four-hour', held: true, trusts: 1, meeting: 0, median_gap: 12.7 }],
  rows: [
    {
      floor_key: 'ae_4h_82',
      trust_code: 'R0A',
      trust_name: 'Manchester University NHS Foundation Trust',
      provider_type: 'Acute',
      value: 69.3,
      period: '2026-11',
      gap: 12.7,
      months_left: 4,
      monthly_needed: 3.2,
      met: false,
    },
  ],
  limits: ['A missing value is not zero.'],
};

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

vi.stubGlobal('ResizeObserver', ResizeObserverStub);

const path = {
  period: '2026-11',
  value: 88.1,
  standard: 92,
  need: 3.9,
  rate: 0.4,
  months: 9.8,
  months_text: '10 months',
  monthly_needed: 0.33,
  status: 'improving' as const,
  method: 'Straight line on the last six months.',
};

const detail: TrustDetail = {
  code: 'R0A',
  name: 'Manchester University NHS Foundation Trust',
  type: 'nhs_trust',
  sector: 'NHS',
  rating: null,
  rating_date: null,
  cqc_url: null,
  address: ['Cobbett House'],
  town: 'Manchester',
  postcode: 'M13 9WL',
  region: 'North West',
  status: 'active',
  lat: null,
  lon: null,
  measures: [
    {
      key: 'ae_conversion',
      label: 'Emergency admissions per 1,000 A&E attendances',
      short: 'Admission conversion',
      unit: 'per 1,000',
      higher_is_better: false,
      standard: null,
      values: [
        ['2026-10', 120],
        ['2026-11', 121],
      ],
      latest: 121,
      previous: 120,
      change: 1,
      year_ago: null,
      yoy: null,
      direction: 'worsening',
      note: 'A high conversion with high attendance means the front door is under pressure.',
      spc: null,
    },
    {
      key: 'ae_4h',
      label: 'A&E patients seen within 4 hours',
      short: 'A&E within 4 hours',
      unit: '%',
      higher_is_better: true,
      standard: 92,
      values: [
        ['2026-10', 88.4],
        ['2026-11', 88.1],
      ],
      latest: 88.1,
      previous: 88.4,
      change: -0.3,
      year_ago: 86,
      yoy: 2.1,
      direction: 'worsening',
      spc: null,
      path,
    },
  ],
  comparable: [],
  standards: [
    {
      key: 'ae_4h',
      label: 'A&E seen within 4 hours',
      basis: 'NHS standard',
      value: 88.1,
      threshold: 92,
      gap: -3.9,
      unit: '%',
      met: false,
      path,
    },
  ],
  system: {
    icb: 'QOP',
    icb_name: 'NHS Greater Manchester Integrated Care Board',
    region: 'North West',
  },
  cost: {
    bed_days: 6353,
    rate: 562,
    cost: 3570386,
    source: '£562 a bed day: NHS England estimate used by the NAO.',
    note: 'An estimate, not an accounting figure.',
  },
  not_held: [
    {
      key: 'emergency_share',
      label: 'Emergency admissions as a share of all admissions',
      why: 'We hold emergency admissions, but not all admissions.',
    },
    {
      key: 'left_without_seen',
      label: 'Patients who left without being seen',
      why: 'The A&E work area publishes this count; it is not loaded in this build.',
    },
  ],
};

function makeSite(overrides: Partial<TrustSite> = {}): TrustSite {
  return {
    id: 1,
    code: 'R0A01',
    name: 'Test Hospital',
    type: 'hospital',
    type_label: 'Hospital',
    address: [],
    town: null,
    postcode: null,
    cqc_matched: false,
    rating: null,
    rating_date: null,
    cqc_url: null,
    shared: false,
    other_trusts: [],
    ...overrides,
  };
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/trusts/R0A']}>
        <Routes>
          <Route path="/trusts/:code" element={<TrustPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('TrustPage insight additions', () => {
  beforeEach(() => {
    vi.mocked(fetchTrust).mockResolvedValue(detail);
    vi.mocked(fetchSegmentChanges).mockResolvedValue(segmentPayload as never);
    vi.mocked(fetchStaff).mockResolvedValue(staffPayload as never);
    vi.mocked(fetchFinanceAccounts).mockResolvedValue(financePayload as never);
    vi.mocked(fetchEstate).mockResolvedValue(estatePayload as never);
    vi.mocked(fetchStandards2027).mockResolvedValue(standards2027Payload as never);
  });

  it('links to the ICB and the region', async () => {
    renderPage();
    expect(
      await screen.findByRole('link', { name: 'NHS Greater Manchester Integrated Care Board' }),
    ).toHaveAttribute('href', '/systems?icb=QOP');
    const regionLinks = screen.getAllByRole('link', { name: /North West/ });
    expect(regionLinks.some((link) => link.getAttribute('href') === '/systems?region=NW')).toBe(true);
  });

  it('shows the reason conversion matters under the chart', async () => {
    renderPage();
    expect(await screen.findByText(/the front door is under pressure/)).toBeVisible();
  });

  it('shows the delayed discharge cost as an estimate', async () => {
    renderPage();
    const section = await screen.findByLabelText('Cost of delayed discharge');
    expect(within(section).getByText('Estimate')).toBeVisible();
    expect(within(section).getByText('× £562')).toBeVisible();
    expect(within(section).getByText('£3,570,386')).toBeVisible();
    expect(within(section).getByText(/not an accounting figure/)).toBeVisible();
  });

  it('shows the straight-line path to the standard', async () => {
    renderPage();
    const section = await screen.findByLabelText('Path to the standard');
    expect(within(section).getByText(/about 10 months/)).toBeVisible();
    expect(within(section).getByText(/percentage points a month/)).toBeVisible();
    expect(within(section).getAllByText(/not a forecast/).length).toBeGreaterThan(0);
  });

  it('shows the programme figures with a period and source beside each', async () => {
    renderPage();
    const section = await screen.findByLabelText('2026/27 programme figures');
    expect(await within(section).findByText('Segment 2')).toBeVisible();
    expect(within(section).getByText('£734.5m')).toBeVisible();
    expect(within(section).getByText('£12.3m')).toBeVisible();
    expect(within(section).getAllByText('Q1 2026/27, 1 April 2026 to 30 June 2026').length).toBeGreaterThan(0);
    expect(within(section).getAllByText('2024/25').length).toBeGreaterThan(0);
    expect(within(section).getAllByText('Programme test source').length).toBeGreaterThan(0);
    expect(within(section).getAllByText(/published 10 September 2026/).length).toBeGreaterThan(0);
    expect(within(section).getByText(/points below the 92% standard/)).toBeVisible();
    expect(within(section).getByText(/Legacy standard: A&E seen within 4 hours/)).toBeVisible();
  });

  it('shows the trust position against every 2026/27 floor', async () => {
    renderPage();
    const section = await screen.findByLabelText('2026/27 floor position');
    expect(within(section).getByRole('link', { name: 'A&E four-hour' })).toHaveAttribute(
      'href',
      '/standards-2027?floor=ae_4h_82',
    );
    expect(within(section).getByText('69.3%')).toBeVisible();
    expect(within(section).getByText('+12.7 points')).toBeVisible();
    expect(within(section).getByText('3.2 points a month')).toBeVisible();
    expect(within(section).getByText('not met')).toBeVisible();
  });

  it('shows a not-held card without a made-up figure', async () => {
    renderPage();
    const card = await screen.findByLabelText('Patients who left without being seen');
    expect(within(card).getByText('Not held')).toBeVisible();
    expect(within(card).getByText(/not loaded in this build/)).toBeVisible();
  });

  it('links each not-held card to the named official source', async () => {
    renderPage();
    const left = await screen.findByLabelText('Patients who left without being seen');
    expect(
      within(left).getByRole('link', { name: /Provisional Accident and Emergency Quality Indicators/ }),
    ).toHaveAttribute(
      'href',
      'https://digital.nhs.uk/data-and-information/publications/statistical/provisional-accident-and-emergency-quality-indicators-for-england/october-2026-by-provider',
    );
    const emergency = screen.getByLabelText('Emergency admissions as a share of all admissions');
    expect(
      within(emergency).getByRole('link', { name: /Hospital Episode Statistics admitted patient care/ }),
    ).toHaveAttribute(
      'href',
      'https://digital.nhs.uk/data-and-information/publications/statistical/hospital-admitted-patient-care-activity',
    );
  });

  it('summarises matched CQC location ratings without inventing a trust rating', async () => {
    vi.mocked(fetchTrust).mockResolvedValue({
      ...detail,
      sites: [
        makeSite({ id: 1, cqc_matched: true, rating: 'Outstanding', rating_date: '2026-01-10' }),
        makeSite({ id: 2, cqc_matched: true, rating: 'Good', rating_date: '2026-03-15' }),
        makeSite({ id: 3, cqc_matched: true, rating: 'Good' }),
        makeSite({ id: 4, cqc_matched: true, rating: 'Requires improvement' }),
        makeSite({ id: 5, cqc_matched: true, rating: 'Inadequate' }),
        makeSite({ id: 6, cqc_matched: false, rating: 'Good' }),
      ],
    });
    renderPage();
    const panel = await screen.findByLabelText('CQC location rating summary');
    expect(
      within(panel).getByText('5 of 6 sites have a matching CQC location rating by ODS site code.'),
    ).toBeVisible();
    expect(within(panel).getByText('Outstanding').nextElementSibling).toHaveTextContent('1');
    expect(within(panel).getByText('Good').nextElementSibling).toHaveTextContent('2');
    expect(within(panel).getByText('Requires improvement').nextElementSibling).toHaveTextContent(
      '1',
    );
    expect(within(panel).getByText('Inadequate').nextElementSibling).toHaveTextContent('1');
    expect(within(panel).getByText('Other or not rated').nextElementSibling).toHaveTextContent('0');
    expect(within(panel).getByText(/not a trust rating/)).toBeVisible();
    expect(within(panel).getByText(/Only sites whose ODS site code matches/)).toBeVisible();
    expect(within(panel).getByText(/Latest matched rating date/)).toBeVisible();
  });

  it('says plainly when no trust site matches a CQC location', async () => {
    vi.mocked(fetchTrust).mockResolvedValue({
      ...detail,
      sites: [makeSite({ id: 1 }), makeSite({ id: 2 })],
    });
    renderPage();
    const panel = await screen.findByLabelText('CQC location rating summary');
    expect(
      within(panel).getByText(
        '0 of 2 sites match a CQC location by ODS site code. CQC rates locations, not the trust, so no rating mix is shown.',
      ),
    ).toBeVisible();
    expect(within(panel).queryByText('Outstanding')).not.toBeInTheDocument();
    expect(within(panel).getByText(/not a trust rating/)).toBeVisible();
  });

  it('gives every summary card a different section link name', async () => {
    renderPage();
    const summary = await screen.findByRole('region', { name: 'Summary' });
    const names = within(summary)
      .getAllByRole('link')
      .map((link) => (link.textContent ?? '').replace(/\s+/g, ' ').trim());
    expect(names).toHaveLength(7);
    expect(new Set(names).size).toBe(7);
    expect(names).toEqual(
      expect.arrayContaining([
        'See pressure →',
        'See A&E within 4 hours in flow and waiting →',
        'See A&E waits over 12 hours in flow and waiting →',
        'See Elective wait over 18 weeks in flow and waiting →',
        'See Cancer 62-day standard in flow and waiting →',
        'See capacity →',
        'See every figure we hold →',
      ]),
    );
  });
});

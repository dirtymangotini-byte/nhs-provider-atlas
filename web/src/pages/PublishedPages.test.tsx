import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  NhsPublicFingertips,
  NhsPublicNhsbsa,
  NhsPublicNhsDigital,
  NhsPublicNhsEngland,
  NhsPublicOns,
  NhsPublicOverview,
  NhsPublicUkhsa,
} from '../api/nhs-public-types';
import {
  fetchNhsPublicFingertips,
  fetchNhsPublicNhsbsa,
  fetchNhsPublicNhsDigital,
  fetchNhsPublicNhsEngland,
  fetchNhsPublicOns,
  fetchNhsPublicOverview,
  fetchNhsPublicUkhsa,
} from '../api/client';
import { PublishedDataPage } from './PublishedDataPage';
import { PublishedFingertipsPage } from './PublishedFingertipsPage';
import { PublishedNhsbsaPage } from './PublishedNhsbsaPage';
import { PublishedNhsDigitalPage } from './PublishedNhsDigitalPage';
import { PublishedNhsEnglandPage } from './PublishedNhsEnglandPage';
import { PublishedOnsPage } from './PublishedOnsPage';
import { PublishedUkhsaPage } from './PublishedUkhsaPage';

vi.mock('../api/client', () => ({
  fetchNhsPublicOverview: vi.fn(),
  fetchNhsPublicUkhsa: vi.fn(),
  fetchNhsPublicFingertips: vi.fn(),
  fetchNhsPublicOns: vi.fn(),
  fetchNhsPublicNhsbsa: vi.fn(),
  fetchNhsPublicNhsEngland: vi.fn(),
  fetchNhsPublicNhsDigital: vi.fn(),
}));

const sourceRef = {
  source_urls: ['https://example.test/source-file.csv'],
  fetched_at: '2026-12-15T22:46:16Z',
};

const overview: NhsPublicOverview = {
  generated: '2026-12-16T01:10:00+00:00',
  manifest: {
    name: 'nhs-public-data',
    version: 1,
    run_date: '2026-12-16T08:36:31Z',
    license: 'MIT',
    repo_url: 'https://github.com/dirtymangotini-byte/nhs-public-data',
    manifest_url: 'https://example.test/data/manifest.json',
    report_url: 'https://example.test/data/report.json',
    dataset_format: 'Parquet',
    raw_format: 'Original files',
    dataset_sha256: 'c970f8258668dda1d5629688a849fee43eaf0c9ca3431fc4118235c4ce7b10f5',
    dataset_bytes: 195820747,
    dataset_file_count: 215,
    raw_file_count: 395,
    rows: 63748598,
    source_count: 7,
  },
  sources: [
    {
      key: 'nhs-england',
      label: 'NHS England',
      long_name: 'NHS England',
      status: 'ok',
      rows: 17451511,
      datasets: 103,
      notes: [],
      error: null,
      latest_period: '2026-27 Q2',
      oldest_period: '2011-12',
      last_fetch: '2026-12-15T22:35:45Z',
    },
    {
      key: 'nhs-digital',
      label: 'NHS Digital',
      long_name: 'NHS Digital',
      status: 'ok',
      rows: 36612531,
      datasets: 137,
      notes: [
        'Per-file tidy cap reached: 20 files stopped at 1,000,000 rows. Their remaining rows were not parsed or counted.',
        'Discovery used the public OpenPrescribing mirror (42 pages in this run). It is a third-party service and its future availability is not guaranteed.',
      ],
      error: null,
      latest_period: '2026-10-31',
      oldest_period: '2007-2017',
      last_fetch: '2026-12-16T08:33:54Z',
      license: 'Open Government Licence v3.0 (OGL)',
      method: 'playwright-chromium',
      row_cap: null,
      rows_capped: 0,
      blocked_count: 0,
      file_row_cap: 1000000,
      files_capped: 20,
      file_size_guard_mb: 1024,
    },
  ],
  datasets: [
    {
      source: 'nhsbsa',
      source_label: 'NHSBSA',
      area: 'hospital-prescribing-dispensed-in-the-community',
      dataset: 'HOSPITAL_DISP_COMMUNITY_202609',
      period: '2026-09',
      rows: 896015,
      metrics: 5,
      status: 'ok',
      note: '',
      source_urls: ['https://example.test/hospital.csv'],
      area_url: null,
      last_fetch: '2026-12-15T22:46:16Z',
    },
    {
      source: 'ons',
      source_label: 'ONS',
      area: 'ons',
      dataset: 'mid-year-pop-est',
      period: null,
      rows: 0,
      metrics: 0,
      status: 'skipped_oversize',
      note: 'CSV is 68413226 bytes, over the file guard',
      source_urls: ['https://example.test/mid-year.csv'],
      area_url: null,
      last_fetch: null,
    },
  ],
  gaps: [
    {
      kind: 'failed',
      source: 'nhs-england',
      source_label: 'NHS England',
      area: 'cyped-waiting-times',
      dataset: 'CYPED Publication Q4 2022 23 Provider SubICB new codes V2 1',
      period: '2022-23 Q4',
      status: 'failed',
      title: 'Failed to parse: invalid XML workbook',
      note: 'This is most probably because the workbook source files contain some invalid XML.',
      url: 'https://example.test/CYPED-Publication-Q4-2022-23-Provider-SubICB-new-codes-V2-1.xlsx',
    },
    {
      kind: 'skipped_oversize',
      source: 'ons',
      source_label: 'ONS',
      area: 'ons',
      dataset: 'mid-year-pop-est',
      period: null,
      status: 'skipped_oversize',
      title: 'Skipped: over the 50 MB file guard',
      note: 'CSV is 68413226 bytes, over the file guard',
      url: 'https://example.test/mid-year.csv',
    },
    {
      kind: 'skipped_oversize',
      source: 'nhsbsa',
      source_label: 'NHSBSA',
      area: null,
      dataset: null,
      period: null,
      status: 'skipped_oversize',
      title: 'Skipped: 83 NHSBSA resources are over the 50 MB file guard',
      note: 'Other sources still use a 50 MB file guard. NHSBSA skipped these dental and prescription cost resources because each file is over 50 MB: NHS Dental Statistics England 2025/26 (9); Prescription Cost Analysis (PCA) Monthly Administrative Data (25).',
      url: 'https://example.test/report.json',
      url_label: 'Pipeline report',
    },
    {
      kind: 'file_row_cap',
      source: 'nhs-digital',
      source_label: 'NHS Digital',
      area: null,
      dataset: null,
      period: null,
      status: 'capped',
      title: 'Tidy cap: 20 NHS Digital files stopped at 1,000,000 rows',
      note: 'Each NHS Digital file now has a tidy cap of 1,000,000 rows. 20 files reached it. Their remaining rows were not parsed or counted.',
      url: 'https://example.test/report.json',
      url_label: 'Pipeline report',
    },
    {
      kind: 'no_period',
      source: 'nhs-england',
      source_label: 'NHS England',
      area: null,
      dataset: null,
      period: null,
      status: 'not held',
      title: 'Skipped: 272 files have no published period',
      note: 'NHS England files whose page or file states no published period were skipped. The pipeline does not guess a date.',
      url: 'https://example.test/report.json',
      url_label: 'Pipeline report',
    },
    {
      kind: 'cells_left_out',
      source: '',
      source_label: 'All sources',
      area: null,
      dataset: null,
      period: null,
      status: 'not held',
      title: '13,903,035 cells were left out, not invented',
      note: 'The pipeline left out 13,903,035 cells across all sources because a cell was blank, held a marker, or was not a number.',
      url: 'https://example.test/report.json',
      url_label: 'Pipeline report',
    },
  ],
  joins: {
    trust_directory: 202,
    hcai: {
      source: 'ukhsa',
      area: 'healthcare-associated-infections',
      rows_with_trust_code: 63973,
      codes_in_data: 133,
      matched: 133,
      unmatched: [],
      method: 'Exact match of the published ODS trust code to an atlas trust file.',
      note: 'All trust codes in this run matched an atlas trust.',
    },
    hospital_prescribing: {
      source: 'nhsbsa',
      area: 'hospital-prescribing-dispensed-in-the-community',
      codes_in_data: 188,
      matched: 185,
      unmatched: ['Y999666', 'RW600', 'RYV00'],
      method: 'Exact code or 00 suffix removed.',
      note: '185 of 188 published codes matched an atlas trust. 3 codes stayed unmatched.',
    },
    nhs_digital: {
      source: 'nhs-digital',
      rows_with_org_code: 36612531,
      codes_in_data: 52722,
      matched: 202,
      unmatched: 52520,
      rows_with_matched_code: 1556464,
      areas: [
        {
          area: 'nhs-workforce-statistics',
          rows: 3585143,
          codes_in_data: 508,
          matched: 202,
          rows_with_matched_code: 516963,
        },
      ],
      method: 'Exact match of the published org_code to an atlas trust code.',
      note: '202 of 52722 distinct org codes matched an atlas trust across 8 areas (1,556,464 rows). Every atlas trust appears in the matched codes.',
    },
    no_trust_join: [
      { source: 'ons', reason: 'ONS files are published by local authority, region or nation.' },
    ],
  },
  totals: {
    datasets: 2,
    datasets_ok: 1,
    datasets_with_rows: 1,
    trusts_in_atlas: 202,
    source_rows: { 'nhs-england': 17451511 },
  },
  report_summary: {
    datasets_total: 444,
    datasets_ok: 436,
    datasets_not_ok: 8,
    files_total: 395,
    files_downloaded: 7,
    files_cached: 341,
    files_failed: 1,
    files_blocked: 0,
    files_capped: 20,
    files_empty: 4,
    files_skipped_oversize: 0,
    files_skipped_no_period: 272,
    requests_made: 620,
    gaps_total: 13903035,
    sources_capped: 0,
    gaps_top: [
      { reason: 'blank cell', count: 6677600 },
      { reason: "marker '*' in the source", count: 5515991 },
      { reason: 'not a number', count: 843439 },
      { reason: "marker 'NONE' in the source", count: 755585 },
    ],
  },
  source_labels: { 'nhs-england': 'NHS England', nhsbsa: 'NHSBSA', ons: 'ONS' },
  source_long_names: { 'nhs-england': 'NHS England', nhsbsa: 'NHS Business Services Authority', ons: 'Office for National Statistics' },
};

const ukhsa: NhsPublicUkhsa = {
  generated: '2026-12-16T01:10:00+00:00',
  manifest_run_date: '2026-12-16T00:51:40Z',
  healthcare_infections: {
    area: 'healthcare-associated-infections',
    dataset: 'ukhsa-hcai-monthly',
    period: 'October 2026',
    collections: ['E. coli', 'MRSA'],
    monthly: [
      {
        period: '2026-10',
        label: 'October 2026',
        collections: [
          { name: 'E. coli', value: 3741 },
          { name: 'MRSA', value: 76 },
        ],
      },
    ],
    series_note: 'The national workbook labels its month columns in Table_1.',
    source: sourceRef,
    trust_join: {
      source: 'ukhsa',
      area: 'healthcare-associated-infections',
      rows_with_trust_code: 63973,
      codes_in_data: 133,
      matched: 133,
      unmatched: [],
      method: 'Exact match of the published ODS trust code to an atlas trust file.',
      note: 'The UKHSA infection rows carry trust codes.',
    },
    note: 'National total cases are counts.',
  },
  notifiable_diseases: {
    area: 'notifiable-diseases',
    dataset: 'ukhsa-notifiable-diseases-52-weeks',
    period: '2025',
    regions: ['LONDON'],
    diseases: ['Measles'],
    rows: [
      {
        region: 'LONDON',
        metric: 'Measles',
        value: 8,
        period: '2025',
        source_url: sourceRef.source_urls[0],
        fetched_at: sourceRef.fetched_at,
      },
    ],
    grand_totals: [
      { region: 'LONDON', value: 113, period: '2025', source_url: sourceRef.source_urls[0], fetched_at: sourceRef.fetched_at },
    ],
    source: sourceRef,
    note: 'Counts from the Statutory notifiable diseases sheet by UK region.',
  },
  vaccines: {
    menacwy: {
      area: 'vaccine-coverage-menacwy',
      period: '2025-08',
      metrics: ['Year 9 Dose 1 coverage (%)', 'Year 10 Dose 1 coverage (%)'],
      areas: ['London'],
      rows: [
        { area: 'London', metric: 'Year 9 Dose 1 coverage (%)', value: 66.63, period: '2025-08', source_url: sourceRef.source_urls[0], fetched_at: sourceRef.fetched_at },
        { area: 'London', metric: 'Year 10 Dose 1 coverage (%)', value: 64.89, period: '2025-08', source_url: sourceRef.source_urls[0], fetched_at: sourceRef.fetched_at },
      ],
      source: sourceRef,
      note: 'Published values are percentages for NHS England regions.',
    },
    tdipv: {
      area: 'vaccine-coverage-td-ipv',
      period: '2025-08',
      metrics: ['Year 9 Dose 1 coverage (%)'],
      areas: ['London'],
      rows: [
        { area: 'London', metric: 'Year 9 Dose 1 coverage (%)', value: 66.71, period: '2025-08', source_url: sourceRef.source_urls[0], fetched_at: sourceRef.fetched_at },
      ],
      source: sourceRef,
      note: 'Published values are percentages for NHS England regions.',
    },
    hpv: {
      area: 'vaccine-coverage-hpv',
      period: '2024',
      metrics: ['Year 8 females Dose 1 coverage (%)'],
      areas: ['London'],
      rows: [
        { area: 'London', metric: 'Year 8 females Dose 1 coverage (%)', value: 63.8, period: '2024', source_url: sourceRef.source_urls[0], fetched_at: sourceRef.fetched_at },
      ],
      source: sourceRef,
      note: 'Published values are percentages for NHS England regions.',
    },
    note: 'Coverage is shown for NHS England regions.',
  },
};

const fingertips: NhsPublicFingertips = {
  generated: '2026-12-16T01:10:00+00:00',
  manifest_run_date: '2026-12-16T00:51:40Z',
  local_authority: {
    profile: 'Mortality Profile',
    period: '2023-2025',
    indicators: [
      {
        metric: 'Life expectancy at birth',
        period: '2023-2025',
        unit: 'Years',
        rows: [{ code: 'E06000001', name: 'Hartlepool', male: 77.3, female: 80.9, value: null, source_url: sourceRef.source_urls[0], fetched_at: sourceRef.fetched_at }],
        source: sourceRef,
        note: '',
      },
      {
        metric: 'Under 75 mortality rate from all causes',
        period: '2023-2025',
        unit: 'per 100,000',
        rows: [{ code: 'E06000001', name: 'Hartlepool', male: null, female: null, value: 415.0, source_url: sourceRef.source_urls[0], fetched_at: sourceRef.fetched_at }],
        source: sourceRef,
        note: '',
      },
      {
        metric: 'Mortality rate from all causes, all ages',
        period: '2023-2025',
        unit: 'per 100,000',
        rows: [{ code: 'E06000001', name: 'Hartlepool', male: null, female: null, value: 1094.0, source_url: sourceRef.source_urls[0], fetched_at: sourceRef.fetched_at }],
        source: sourceRef,
        note: '',
      },
    ],
    source_area: 'mortality-profile',
    note: 'Local authority rows from the OHID Fingertips Mortality Profile.',
  },
  general_practice: {
    profile: 'National General Practice Profiles',
    indicators: [
      {
        metric: 'Hypertension: QOF prevalence',
        period: '2025',
        unit: '%',
        rows: [{ org_code: 'E54000008', name: 'NHS Example ICB - QYG', icb_code: 'QYG', system_page: 'QYG', value: 17.2, source_url: sourceRef.source_urls[0], fetched_at: sourceRef.fetched_at }],
        source: sourceRef,
        note: '',
      },
      {
        metric: 'Diabetes: QOF prevalence',
        period: '2025',
        unit: '%',
        rows: [{ org_code: 'E54000008', name: 'NHS Example ICB - QYG', icb_code: 'QYG', system_page: 'QYG', value: 7.8, source_url: sourceRef.source_urls[0], fetched_at: sourceRef.fetched_at }],
        source: sourceRef,
        note: '',
      },
      {
        metric: 'Cancer: QOF prevalence',
        period: '2025',
        unit: '%',
        rows: [{ org_code: 'E54000008', name: 'NHS Example ICB - QYG', icb_code: 'QYG', system_page: 'QYG', value: 4.5, source_url: sourceRef.source_urls[0], fetched_at: sourceRef.fetched_at }],
        source: sourceRef,
        note: '',
      },
      {
        metric: '% who have a positive experience of their GP practice',
        period: '2024',
        unit: '%',
        rows: [{ org_code: 'E54000008', name: 'NHS Example ICB - QYG', icb_code: 'QYG', system_page: 'QYG', value: 75.6, source_url: sourceRef.source_urls[0], fetched_at: sourceRef.fetched_at }],
        source: sourceRef,
        note: '',
      },
    ],
    source_area: 'general-practice',
    icb_join: {
      icb_orgs: 42,
      matched_atlas_icb_pages: 30,
      note: 'Where that code matches an atlas ICB page, the table links to it.',
    },
    note: 'ICB rows from the OHID Fingertips National General Practice Profiles.',
  },
  profiles: [
    { area: 'mortality-profile', dataset: 'summary', period: '2023-2025', rows: 100, metrics: 20, status: 'ok', note: '', source_urls: sourceRef.source_urls },
  ],
};

const ons: NhsPublicOns = {
  generated: '2026-12-16T01:10:00+00:00',
  manifest_run_date: '2026-12-16T00:51:40Z',
  healthy_life_expectancy: {
    period: '2022-01-01/2024-12-31',
    period_label: '2022 to 2024',
    england: { code: 'E92000001', name: 'England', female: 61.3, male: 60.9, period: '2022-01-01/2024-12-31', source_url: sourceRef.source_urls[0], fetched_at: sourceRef.fetched_at },
    rows: [
      { code: 'E92000001', name: 'England', female: 61.3, male: 60.9, period: '2022-01-01/2024-12-31', source_url: sourceRef.source_urls[0], fetched_at: sourceRef.fetched_at },
    ],
    source: sourceRef,
    note: 'Healthy life expectancy at birth by area.',
  },
  life_expectancy: {
    period: '2017-2019',
    rows: [{ code: 'E06000001', name: 'Hartlepool', female: 81.0, male: 76.9, period: '2017-2019' }],
    source: sourceRef,
    note: 'Life expectancy at birth from the older ONS local authority series.',
  },
  weekly_deaths: {
    period: '2026-W25',
    rows: [{ area: 'England', code: 'E92000001', value: 9763, period: '2026-W25', source_url: sourceRef.source_urls[0], fetched_at: sourceRef.fetched_at }],
    all_causes: [{ area: 'England', value: 9763, period: '2026-W25' }],
    source: sourceRef,
    note: 'Deaths by region for the latest week in the file, all causes.',
  },
  suicides: {
    period: '2023',
    rows: [{ area: 'England', code: 'E92000001', value: 5656, period: '2023', source_url: sourceRef.source_urls[0], fetched_at: sourceRef.fetched_at }],
    source: sourceRef,
    note: 'Suicides in the UK by nation and region.',
  },
  gaps: [
    { title: 'ONS mid-year population estimate is not held', note: 'Skipped because it is 68 MB.' },
    { title: 'ONS avoidable mortality is not shown', note: 'Repeated rows with the same labels.' },
  ],
};

const nhsbsa: NhsPublicNhsbsa = {
  generated: '2026-12-16T01:10:00+00:00',
  manifest_run_date: '2026-12-16T00:51:40Z',
  hospital_prescribing: {
    area: 'hospital-prescribing-dispensed-in-the-community',
    dataset: 'HOSPITAL_DISP_COMMUNITY',
    period: '2026-09',
    rows: [
      { published_code: 'R0A00', trust_code: 'R0A', trust_name: 'Manchester University NHS Foundation Trust', match_method: 'suffix-00', items: 100, actual_cost_gbp: 1234.5, source_url: sourceRef.source_urls[0], fetched_at: sourceRef.fetched_at, period: '2026-09' },
      { published_code: 'RYV00', trust_code: null, trust_name: 'UNMATCHED TRUST', match_method: null, items: 5, actual_cost_gbp: 20, source_url: sourceRef.source_urls[0], fetched_at: sourceRef.fetched_at, period: '2026-09' },
    ],
    matched_trusts: 1,
    unmatched_trusts: 1,
    matched_items: 100,
    matched_actual_cost_gbp: 1234.5,
    unmatched_codes: ['RYV00'],
    source: sourceRef,
    trust_join: {
      codes_in_data: 2,
      matched: 1,
      unmatched: 1,
      unmatched_codes: ['RYV00'],
      note: 'Codes match an atlas trust directly, or after removing the published 00 suffix.',
    },
  },
  pharmacy_dispensing: {
    area: 'pharmacy-and-appliance-contractor-dispensing-data',
    dataset: 'DISPENSING_DATA',
    period: '2026-08',
    content: 'Items',
    rows: [{ icb_code: 'QOP', name: 'GREATER MANCHESTER ICB', items: 5459117, system_page: 'QOP', source_url: sourceRef.source_urls[0], fetched_at: sourceRef.fetched_at, period: '2026-08' }],
    icbs: 1,
    source: sourceRef,
    note: 'Prescription items by ICB.',
    system_join: { icbs: 1, matched_atlas_icb_pages: 1 },
  },
  pharmacy_flu: {
    area: 'community-pharmacy-adult-seasonal-influenza-vaccination-service-report-pharmacy-contractors',
    dataset: 'PHARMACY_ADULT_FLU_PAY_CURRENT',
    period: '2026-06',
    rows: [{ region: 'LONDON', doses: 601335, source_url: sourceRef.source_urls[0], fetched_at: sourceRef.fetched_at, period: '2026-06' }],
    source: sourceRef,
    note: 'Adult flu vaccine doses given in community pharmacies.',
  },
};

const aeSeriesNote =
  'The monthly A&E attendances series is not on NHS Digital. It comes from NHS England as ae-waiting-times-and-activity (November 2026, 104,507 rows, 5 files in this snapshot). Source: https://www.england.nhs.uk/statistics/statistical-work-areas/ae-waiting-times-and-activity/. The NHS Digital edition page has no CSV, XLSX, XLS, ODS or ZIP data files.';

const nhsDigital: NhsPublicNhsDigital = {
  generated: '2026-12-16T08:40:00+00:00',
  manifest_run_date: '2026-12-16T08:36:31Z',
  source: {
    key: 'nhs-digital',
    label: 'NHS Digital',
    long_name: 'NHS Digital',
    status: 'ok',
    rows: 36612531,
    datasets: 137,
    parquet_files: 86,
    areas: 19,
    series_total: 20,
    series_with_rows: 19,
    series_empty: 1,
    datasets_with_rows: 133,
    datasets_ok: 133,
    datasets_empty: 4,
    datasets_empty_no_numeric: 4,
    datasets_row_cap: 20,
    datasets_skipped_oversize: 0,
    datasets_failed: 0,
    row_cap: null,
    rows_capped: 0,
    file_row_cap: 1000000,
    files_capped: 20,
    file_size_guard_mb: 1024,
    files_blocked: 0,
    series_blocked: 0,
    cells_left_out: 7160682,
    cells_left_out_reasons: [
      { reason: "marker '*' in the source", count: 5502884 },
      { reason: "marker 'NONE' in the source", count: 755585 },
    ],
    all_sources_cells_left_out: 13903035,
    license: 'Open Government Licence v3.0 (OGL)',
    license_url: 'https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/',
    method: 'playwright-chromium',
    update_rhythm: 'varies by series (monthly, quarterly and annual)',
    discovery_proxy: { base: 'https://nhsd-proxy.openprescribing.net', pages: 42 },
    browser_requests: 213,
    last_fetch: '2026-12-16T08:33:54Z',
    manifest_run_date: '2026-12-16T08:36:31Z',
    publication_url: 'https://digital.nhs.uk/data-and-information/publications/statistical',
    manifest_url: 'https://example.test/data/manifest.json',
    report_url: 'https://example.test/data/report.json',
    repo_url: 'https://github.com/dirtymangotini-byte/nhs-public-data',
  },
  notes: [
    'The old 4,000,000 source row cap is gone. Each NHS Digital file now has a tidy cap of 1,000,000 rows. 20 files reached it, so their remaining rows were not parsed or counted.',
    'Discovery used the public OpenPrescribing mirror (42 pages in this run). The mirror is a third-party service and its future availability is not guaranteed.',
  ],
  series: [
    {
      slug: 'quality-and-outcomes-framework-achievement-prevalence-and-exceptions-data',
      title: 'Quality and Outcomes Framework',
      work_area: 'quality-outcomes',
      series_url: 'https://digital.nhs.uk/qof',
      edition_url: 'https://digital.nhs.uk/qof/2025-26',
      edition_title: 'QOF 2025-26',
      period: '2025-26',
      update_rhythm: 'annual',
      status: 'ok',
      rows: 6156322,
      files_found: 14,
      notes: [],
      error: null,
      datasets: 14,
      datasets_with_rows: 10,
      datasets_empty: 4,
      datasets_skipped_oversize: 0,
      datasets_failed: 0,
      file_statuses: { ok: 10, capped: 4 },
      last_fetch: '2026-12-16T08:33:54Z',
    },
    {
      slug: 'nhse-ae-attendances-and-emergency-admissions',
      title: 'A&E Attendances and Emergency Admissions',
      work_area: 'hospital-activity',
      series_url: 'https://digital.nhs.uk/ae',
      edition_url: 'https://digital.nhs.uk/ae/feb-2026',
      edition_title: 'A&E attendances for February 2026',
      period: '2026-02',
      update_rhythm: 'monthly',
      status: 'empty',
      rows: 0,
      files_found: 0,
      notes: [aeSeriesNote],
      error: null,
      datasets: 0,
      datasets_with_rows: 0,
      datasets_empty: 0,
      datasets_skipped_oversize: 0,
      datasets_failed: 0,
      file_statuses: {},
      last_fetch: '2026-12-16T08:33:54Z',
    },
  ],
  datasets: [
    {
      area: 'quality-and-outcomes-framework-achievement-prevalence-and-exceptions-data',
      dataset: 'qof-2526-v2',
      period: '2025-26',
      rows: 1000000,
      metrics: 100,
      status: 'ok',
      capped: true,
      note: 'MAPPING_NHS_GEOGRAPHIES_2526.csv: no numeric metric columns; stopped at the per-file row limit of 1,000,000; rest of file not parsed',
      source_urls: ['https://files.digital.nhs.uk/qof-2526-v2.zip'],
      area_url: 'https://digital.nhs.uk/qof/2025-26',
      file_name: 'QOF_2526_v2.zip',
      file_bytes: 7591228,
      last_fetch: '2026-12-16T08:33:54Z',
    },
    {
      area: 'hospital-accident--emergency-activity',
      dataset: 'ae-2526-ecds-pla-output',
      period: '2025-26',
      rows: 189821,
      metrics: 20,
      status: 'ok',
      capped: false,
      note: '',
      source_urls: ['https://files.digital.nhs.uk/A4/F3A6CF/AE_2526_ECDS_pla_output.csv'],
      area_url: 'https://digital.nhs.uk/ae/2025-26',
      file_name: 'AE_2526_ECDS_pla_output.csv',
      file_bytes: 60846489,
      last_fetch: '2026-12-16T08:33:54Z',
    },
    {
      area: 'hospital-accident--emergency-activity',
      dataset: 'ae-2526-metadata',
      period: '2025-26',
      rows: 0,
      metrics: 0,
      status: 'empty',
      capped: false,
      note: 'Front Sheet: no header row found; downloaded and parsed; no numeric metric columns (metadata or reference file, not a fetch failure)',
      source_urls: ['https://files.digital.nhs.uk/D2/087EB2/AE_2526_Metadata.xlsx'],
      area_url: 'https://digital.nhs.uk/ae/2025-26',
      file_name: 'AE_2526_Metadata.xlsx',
      file_bytes: 500000,
      last_fetch: '2026-12-16T08:33:54Z',
    },
  ],
  large_files: [
    { file_name: '2019_12_Dec.zip', file_bytes: 214337948, rows: 1000000, status: 'capped', capped: true, url: 'https://files.digital.nhs.uk/5A/CA6C2E/2019_12_Dec.zip' },
    { file_name: 'AE_2526_ECDS_pla_output.csv', file_bytes: 60846489, rows: 189821, status: 'ok', capped: false, url: 'https://files.digital.nhs.uk/A4/F3A6CF/AE_2526_ECDS_pla_output.csv' },
    { file_name: 'Appointments_GP_Daily_CSV_Oct_26.zip', file_bytes: 55401449, rows: 1000000, status: 'capped', capped: true, url: 'https://files.digital.nhs.uk/ED/E0EA85/Appointments_GP_Daily_CSV_Oct_26.zip' },
    { file_name: 'dental_patients_seen_201819_202324_v2.zip', file_bytes: 89202738, rows: 1000000, status: 'capped', capped: true, url: 'https://files.digital.nhs.uk/80/CC5AD6/dental_patients_seen_201819_202324_v2.zip' },
    { file_name: 'PCN_GRANULAR.csv', file_bytes: 64505577, rows: 341143, status: 'ok', capped: false, url: 'https://files.digital.nhs.uk/31/50E15C/PCN_GRANULAR.csv' },
    { file_name: 'T201912PDPI BNFT.csv', file_bytes: 776786604, rows: 1000000, status: 'capped', capped: true, url: 'https://files.digital.nhs.uk/82/4A18B0/T201912PDPI%20BNFT.csv' },
  ],
  resolved_blocked: {
    file_name: 'CSV data pack 2023-24 (V2).zip',
    file_bytes: 23100557,
    rows: 1000000,
    status: 'capped',
    note: 'stopped at the per-file row limit of 1,000,000; rest of file not parsed',
    url: 'https://files.digital.nhs.uk/4D/088189/CSV%20data%20pack%202023-24%20%28V2%29.zip',
  },
  gaps: {
    blocked: [],
    oversize: [],
    empty_no_numeric: [
      { area: 'hospital-accident--emergency-activity', dataset: 'ae-2526-metadata', period: '2025-26', file_name: 'AE_2526_Metadata.xlsx', rows: 0, note: 'downloaded and parsed; no numeric metric columns (metadata or reference file, not a fetch failure)', url: 'https://files.digital.nhs.uk/D2/087EB2/AE_2526_Metadata.xlsx', source_url: 'https://digital.nhs.uk/ae/2025-26' },
      { area: 'mental-health-services-monthly-statistics', dataset: 'mhsds-dq-prov-comms-oct26', period: '2026-10', file_name: 'MHSDS_DQ_prov_comms_Oct26.csv', rows: 0, note: 'csv: no numeric metric columns; downloaded and parsed; no numeric metric columns (metadata or reference file, not a fetch failure)', url: 'https://files.digital.nhs.uk/71/B10594/MHSDS_DQ_prov_comms_Oct26.csv', source_url: 'https://digital.nhs.uk/mhsds' },
      { area: 'nhs-workforce-statistics', dataset: 'nhs-hchs-workforce-statistics-data-quality-annex-september-2026', period: '2026-09', file_name: 'NHS HCHS Workforce Statistics - Data Quality Annex, September 2026.xlsx', rows: 0, note: 'downloaded and parsed; no numeric metric columns (metadata or reference file, not a fetch failure)', url: 'https://files.digital.nhs.uk/79/8C71F1/annex.xlsx', source_url: 'https://digital.nhs.uk/workforce' },
      { area: 'practice-level-prescribing-data', dataset: 't201912chem-subs', period: '2019-12', file_name: 'T201912CHEM SUBS.csv', rows: 0, note: 'csv: no numeric metric columns; downloaded and parsed; no numeric metric columns (metadata or reference file, not a fetch failure)', url: 'https://files.digital.nhs.uk/5A/F7A49D/T201912CHEM%20SUBS.csv', source_url: 'https://digital.nhs.uk/prescribing' },
    ],
    capped_files: [
      { area: 'adult-social-care-activity-and-finance-report', dataset: 'csv-data-pack-2023-24-v2', period: '2023-24', file_name: 'CSV data pack 2023-24 (V2).zip', file_bytes: 23100557, rows: 1000000, note: 'stopped at the per-file row limit of 1,000,000; rest of file not parsed', url: 'https://files.digital.nhs.uk/4D/088189/CSV%20data%20pack%202023-24%20%28V2%29.zip', source_url: 'https://digital.nhs.uk/adult-social-care/2023-24' },
      ...Array.from({ length: 19 }, (_, index) => ({
        area: 'appointments-in-general-practice',
        dataset: `capped-${index}`,
        period: '2026-10',
        file_name: `capped-${index}.csv`,
        file_bytes: 1000 + index,
        rows: 1000000,
        note: 'stopped at the per-file row limit of 1,000,000; rest of file not parsed',
        url: `https://files.digital.nhs.uk/capped-${index}.csv`,
        source_url: `https://digital.nhs.uk/c-${index}`,
      })),
    ],
    series_empty: [
      {
        slug: 'nhse-ae-attendances-and-emergency-admissions',
        title: 'A&E Attendances and Emergency Admissions',
        period: '2026-02',
        files_found: 0,
        note: aeSeriesNote,
        url: 'https://digital.nhs.uk/ae/feb-2026',
      },
    ],
  },
};

const nhsEngland: NhsPublicNhsEngland = {
  generated: '2026-12-16T01:10:00+00:00',
  manifest_run_date: '2026-12-16T00:51:40Z',
  source: { key: 'nhs-england', label: 'NHS England', rows: 17450977, datasets: 103, files: 82 },
  areas: [
    { area: 'rtt-waiting-times', rows: 13595835, files: 28, datasets: 1, source_url: sourceRef.source_urls[0], last_fetch: sourceRef.fetched_at },
  ],
  failed: [
    { area: 'cyped-waiting-times', dataset: 'CYPED Publication Q4 2022 23', period: '2022-23 Q4', error: 'ValueError: Unable to read workbook', url: sourceRef.source_urls[0] },
  ],
  note: 'These are the NHS England rows held by the separate pipeline.',
};

function renderPage(node: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>{node}</MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('published data pages', () => {
  beforeEach(() => {
    vi.mocked(fetchNhsPublicOverview).mockResolvedValue(overview);
    vi.mocked(fetchNhsPublicUkhsa).mockResolvedValue(ukhsa);
    vi.mocked(fetchNhsPublicFingertips).mockResolvedValue(fingertips);
    vi.mocked(fetchNhsPublicOns).mockResolvedValue(ons);
    vi.mocked(fetchNhsPublicNhsbsa).mockResolvedValue(nhsbsa);
    vi.mocked(fetchNhsPublicNhsEngland).mockResolvedValue(nhsEngland);
    vi.mocked(fetchNhsPublicNhsDigital).mockResolvedValue(nhsDigital);
  });

  it('shows the freshness strip, catalogue, gaps and joins on the overview page', async () => {
    renderPage(<PublishedDataPage />);
    expect(await screen.findByRole('heading', { name: 'What the separate pipeline publishes' })).toBeVisible();
    expect(screen.getAllByText(/16 Dec 2026, 08:36 UTC/).length).toBeGreaterThan(0);
    expect(screen.getByText('63,748,598')).toBeVisible();
    expect(screen.getAllByText('36,612,531').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/20 files reached the 1,000,000-row per-file cap/).length).toBeGreaterThan(0);
    expect(screen.getAllByText('13,903,035').length).toBeGreaterThan(0);
    expect(screen.getByText(/272 files have no published period/i)).toBeVisible();
    expect(screen.getByText(/Failed to parse: invalid XML workbook/)).toBeVisible();
    expect(screen.getByText(/Skipped: over the 50 MB file guard/)).toBeVisible();
    expect(screen.getByText(/NHSBSA resources are over the 50 MB file guard/)).toBeVisible();
    expect(screen.getByText(/Tidy cap: 20 NHS Digital files stopped at 1,000,000 rows/)).toBeVisible();
    expect(screen.getByText(/13,903,035 cells were left out, not invented/)).toBeVisible();
    expect(screen.getByText(/Pipeline totals and limits/)).toBeVisible();
    expect(screen.getByText(/202 of 52722 org codes matched/)).toBeVisible();
    expect(screen.getByText(/133 of 133 trust codes matched/)).toBeVisible();
    expect(screen.getByText(/185 of 188 trust codes matched/)).toBeVisible();
    expect(screen.getByText(/3 codes stayed unmatched/)).toBeVisible();
    expect(screen.getByText(/Where a trust join is not possible/)).toBeVisible();

    const table = screen.getByRole('table', { name: /One row per dataset in the manifest/ });
    expect(within(table).getByText('HOSPITAL_DISP_COMMUNITY_202609')).toBeVisible();
    expect(within(table).getAllByText('15 Dec 2026').length).toBeGreaterThan(0);
    fireEvent.change(screen.getByLabelText('Search datasets'), { target: { value: 'mid-year' } });
    expect(screen.getByText('1 of 2 datasets shown')).toBeVisible();
    expect(screen.getAllByText('mid-year-pop-est').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/15 Dec 2026/).length).toBeGreaterThan(0);
  });

  it('shows UKHSA infection counts, notifiable diseases and vaccine coverage with sources', async () => {
    renderPage(<PublishedUkhsaPage />);
    expect(await screen.findByRole('heading', { name: 'Infections, notifiable diseases and vaccine coverage' })).toBeVisible();
    expect(screen.getAllByText('3,741').length).toBeGreaterThan(0);
    expect(screen.getAllByText('E. coli').length).toBeGreaterThan(0);
    expect(screen.getByText('October 2026')).toBeVisible();
    expect(screen.getByText(/133 of 133 trust codes matched/)).toBeVisible();
    expect(screen.getByText(/No trust total is added/)).toBeVisible();
    expect(screen.getByText('66.6%')).toBeVisible();
    expect(screen.getByText('63.8%')).toBeVisible();
    expect(screen.getAllByText('Older period').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Fetched 15 Dec 2026/i).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('link', { name: 'source-file.csv' }).length).toBeGreaterThan(0);
  });

  it('shows OHID Fingertips local authority and ICB indicators and the ICB join', async () => {
    renderPage(<PublishedFingertipsPage />);
    expect(await screen.findByRole('heading', { name: 'Fingertips profile indicators by area' })).toBeVisible();
    expect(screen.getByText('Hartlepool')).toBeVisible();
    expect(screen.getByText('1,094.0')).toBeVisible();
    expect(screen.getByText('415.0')).toBeVisible();
    expect(screen.getByText('17.2%')).toBeVisible();
    expect(screen.getByText('75.6%')).toBeVisible();
    expect(screen.getByText(/30 of 42 ICB organisations match an atlas ICB page/)).toBeVisible();
    expect(screen.getByText(/no trust join is possible/i)).toBeVisible();
    expect(screen.getAllByText('Older period').length).toBeGreaterThan(0);
  });

  it('shows ONS life expectancy, deaths and gaps', async () => {
    renderPage(<PublishedOnsPage />);
    expect(await screen.findByRole('heading', { name: 'How long people live, and where deaths happen' })).toBeVisible();
    expect(screen.getAllByText('61.3').length).toBeGreaterThan(0);
    expect(screen.getAllByText('60.9').length).toBeGreaterThan(0);
    expect(screen.getByText('9,763')).toBeVisible();
    expect(screen.getByText('ONS avoidable mortality is not shown')).toBeVisible();
    expect(screen.getAllByText(/no trust join is possible/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Older period').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByText(/Show all 1 areas in the ONS life expectancy file/));
    expect(screen.getByText('76.9')).toBeVisible();
  });

  it('shows NHSBSA hospital prescribing, pharmacy items and flu doses', async () => {
    renderPage(<PublishedNhsbsaPage />);
    expect(await screen.findByRole('heading', { name: 'Hospital prescribing and community pharmacy' })).toBeVisible();
    expect(screen.getAllByText(/1 of 2/).length).toBeGreaterThan(0);
    expect(screen.getAllByText('£1,235').length).toBeGreaterThan(0);
    expect(screen.getByText('Manchester University NHS Foundation Trust')).toBeVisible();
    expect(screen.getAllByText(/RYV00/).length).toBeGreaterThan(0);
    expect(screen.getByText('5,459,117')).toBeVisible();
    expect(screen.getByText('601,335')).toBeVisible();
    expect(screen.getByText(/No trust code is published/)).toBeVisible();
    expect(screen.getByText(/no trust join is possible/i)).toBeVisible();
  });

  it('shows NHS Digital per-file cap, resolved file, mirror, licence, series, gaps and datasets', async () => {
    renderPage(<PublishedNhsDigitalPage />);
    expect(
      await screen.findByRole('heading', { name: 'NHS Digital rows in the separate pipeline' }),
    ).toBeVisible();
    expect(screen.getAllByText(/36,612,531/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/old 4,000,000 source row cap is gone/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/1,000,000/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/20 files/).length).toBeGreaterThan(0);
    expect(screen.getAllByText('137').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/19 with rows, 1 empty/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Open Government Licence v3\.0 \(OGL\)/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/OpenPrescribing/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/future availability is not guaranteed/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/CSV data pack 2023-24 \(V2\)\.zip/).length).toBeGreaterThan(0);
    expect(screen.getByText(/23,100,557 bytes/)).toBeVisible();
    expect(screen.getByText(/0 files and 0 pages were blocked/)).toBeVisible();
    expect(screen.getByText(/all 6 files over 50 MB downloaded in full/)).toBeVisible();
    expect(screen.getAllByText(/1,024 MB/).length).toBeGreaterThan(0);
    expect(screen.getByText(/60,846,489 bytes/)).toBeVisible();
    expect(screen.getByText(/64,505,577 bytes/)).toBeVisible();
    expect(screen.getAllByText(/7,160,682/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/13,903,035/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/genuinely empty at source, not fetch failures/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/November 2026, 104,507 rows, 5 files/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/ae-waiting-times-and-activity/).length).toBeGreaterThan(0);
    expect(screen.getByText('QOF_2526_v2.zip')).toBeVisible();
    expect(screen.getAllByText('Capped at 1,000,000').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Stopped at the 1,000,000-row tidy cap: 20 files/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/No numeric values at source \(not a fetch failure\): AE_2526_Metadata\.xlsx/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/16 Dec 2026, 08:36 UTC/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/16 Dec 2026, 08:33 UTC/).length).toBeGreaterThan(0);
  });

  it('shows the NHS England areas, failed workbook and links to existing pages', async () => {
    renderPage(<PublishedNhsEnglandPage />);
    expect(await screen.findByRole('heading', { name: 'NHS England rows in the separate pipeline' })).toBeVisible();
    expect(screen.getByText('17,450,977')).toBeVisible();
    expect(screen.getByText('rtt-waiting-times')).toBeVisible();
    expect(screen.getByText('13,595,835')).toBeVisible();
    expect(screen.getByText(/Workbook failed to parse/)).toBeVisible();
    expect(screen.getByRole('link', { name: 'NHS at a glance' })).toBeVisible();
    expect(screen.getByText(/nothing on them has been reworded/)).toBeVisible();
  });
});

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
    run_date: '2026-12-16T02:44:41Z',
    license: 'MIT',
    repo_url: 'https://github.com/dirtymangotini-byte/nhs-public-data',
    manifest_url: 'https://example.test/data/manifest.json',
    dataset_format: 'Parquet',
    raw_format: 'Original files',
    dataset_sha256: 'c970f8258668dda1d5629688a849fee43eaf0c9ca3431fc4118235c4ce7b10f5',
    dataset_bytes: 72871443,
    dataset_file_count: 151,
    raw_file_count: 388,
    rows: 31134182,
    source_count: 7,
  },
  sources: [
    {
      key: 'nhs-england',
      label: 'NHS England',
      long_name: 'NHS England',
      status: 'ok',
      rows: 17450977,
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
      rows: 4000000,
      datasets: 137,
      notes: [
        'row cap reached; 260,205 rows were not added',
        'The public OpenPrescribing mirror is a third-party service; its future availability is not guaranteed.',
      ],
      error: null,
      latest_period: '2026-10-31',
      oldest_period: '2007-2017',
      last_fetch: '2026-12-16T02:44:40Z',
      license: 'Open Government Licence v3.0 (OGL)',
      method: 'playwright-chromium',
      row_cap: 4000000,
      rows_capped: 260205,
      blocked_count: 1,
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
      source: 'nhs-digital',
      source_label: 'NHS Digital',
      area: 'adult-social-care-activity-and-finance-report',
      dataset: 'csv-data-pack-2023-24-v2',
      period: '2023-24',
      status: 'failed',
      title: 'Blocked: HTTP 503',
      note: 'HTTP 503 browser challenge or access block',
      url: 'https://example.test/csv-data-pack.zip',
    },
    {
      kind: 'skipped_oversize',
      source: 'ons',
      source_label: 'ONS',
      area: 'ons',
      dataset: 'mid-year-pop-est',
      period: null,
      status: 'skipped_oversize',
      title: 'Skipped: file is too large',
      note: 'CSV is 68413226 bytes, over the file guard',
      url: 'https://example.test/mid-year.csv',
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
      rows_with_org_code: 4000000,
      codes_in_data: 1752,
      matched: 202,
      unmatched: 1550,
      rows_with_matched_code: 120792,
      areas: [
        {
          area: 'nhs-workforce-statistics',
          rows: 693745,
          codes_in_data: 269,
          matched: 202,
          rows_with_matched_code: 102662,
        },
      ],
      method: 'Exact match of the published org_code to an atlas trust code.',
      note: '202 of 1752 distinct org codes matched an atlas trust across 5 areas (120,792 rows).',
    },
    no_trust_join: [
      { source: 'ons', reason: 'ONS files are published by local authority, region or nation.' },
    ],
  },
  totals: {
    datasets: 307,
    datasets_ok: 303,
    datasets_with_rows: 303,
    trusts_in_atlas: 202,
    source_rows: { 'nhs-england': 17450977 },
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

const nhsDigital: NhsPublicNhsDigital = {
  generated: '2026-12-16T03:04:00+00:00',
  manifest_run_date: '2026-12-16T02:44:41Z',
  source: {
    key: 'nhs-digital',
    label: 'NHS Digital',
    long_name: 'NHS Digital',
    status: 'ok',
    rows: 4000000,
    datasets: 137,
    parquet_files: 22,
    areas: 19,
    series_total: 20,
    series_with_rows: 18,
    series_empty: 2,
    datasets_with_rows: 74,
    datasets_ok: 74,
    datasets_empty: 56,
    datasets_empty_no_numeric: 5,
    datasets_row_cap: 51,
    datasets_skipped_oversize: 6,
    datasets_failed: 1,
    row_cap: 4000000,
    rows_capped: 260205,
    license: 'Open Government Licence v3.0 (OGL)',
    license_url: 'https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/',
    method: 'playwright-chromium',
    update_rhythm: 'varies by series (monthly, quarterly and annual)',
    discovery_proxy: { base: 'https://nhsd-proxy.openprescribing.net', pages: 42 },
    browser_requests: 311,
    last_fetch: '2026-12-16T02:44:40Z',
    manifest_run_date: '2026-12-16T02:44:41Z',
    publication_url: 'https://digital.nhs.uk/data-and-information/publications/statistical',
    manifest_url: 'https://example.test/data/manifest.json',
    report_url: 'https://example.test/data/report.json',
    repo_url: 'https://github.com/dirtymangotini-byte/nhs-public-data',
  },
  notes: [
    'The collection hit its 4,000,000 row cap for NHS Digital, so 260,205 rows were not added. The 4,000,000 rows shown are not the full total.',
    'Discovery and downloads ran through a headless browser against the public OpenPrescribing mirror of NHS Digital publications. The mirror is a third-party service and its future availability is not guaranteed.',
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
      rows: 925147,
      files_found: 14,
      notes: [],
      error: null,
      datasets: 14,
      datasets_with_rows: 7,
      datasets_empty: 7,
      datasets_skipped_oversize: 0,
      datasets_failed: 0,
      file_statuses: { ok: 7, skipped_row_cap: 7 },
      last_fetch: '2026-12-16T02:44:40Z',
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
      notes: ['no CSV/XLSX/XLS/ODS/ZIP file links on the latest edition page'],
      error: null,
      datasets: 0,
      datasets_with_rows: 0,
      datasets_empty: 0,
      datasets_skipped_oversize: 0,
      datasets_failed: 0,
      file_statuses: {},
      last_fetch: '2026-12-16T02:44:40Z',
    },
  ],
  datasets: [
    {
      area: 'quality-and-outcomes-framework-achievement-prevalence-and-exceptions-data',
      dataset: 'qof-2526-v2',
      period: '2025-26',
      rows: 925147,
      metrics: 100,
      status: 'ok',
      note: '',
      source_urls: ['https://files.digital.nhs.uk/qof-2526-v2.zip'],
      area_url: 'https://digital.nhs.uk/qof/2025-26',
      file_name: 'QOF_2526_v2.zip',
      file_bytes: 7591228,
      last_fetch: '2026-12-16T02:44:40Z',
    },
    {
      area: 'adult-social-care-activity-and-finance-report',
      dataset: 'csv-data-pack-2023-24-v2',
      period: '2023-24',
      rows: 0,
      metrics: 0,
      status: 'failed',
      note: 'HTTP 503 browser challenge or access block',
      source_urls: ['https://files.digital.nhs.uk/CSV%20data%20pack%202023-24%20%28V2%29.zip'],
      area_url: 'https://digital.nhs.uk/adult-social-care/2023-24',
      file_name: 'CSV data pack 2023-24 (V2).zip',
      file_bytes: 0,
      last_fetch: null,
    },
  ],
  gaps: {
    blocked: [
      {
        area: 'adult-social-care-activity-and-finance-report',
        dataset: 'csv-data-pack-2023-24-v2',
        period: '2023-24',
        file_name: 'CSV data pack 2023-24 (V2).zip',
        title: 'CSV data pack 2023-24 (V2).zip returned HTTP 503',
        note: 'HTTP 503 browser challenge or access block',
        reason: 'HTTP 503 browser challenge or access block for CSV data pack 2023-24 (V2).zip',
        url: 'https://files.digital.nhs.uk/CSV%20data%20pack%202023-24%20%28V2%29.zip',
        source_url: 'https://digital.nhs.uk/adult-social-care/2023-24',
      },
    ],
    oversize: Array.from({ length: 6 }, (_, index) => ({
      area: 'appointments-in-general-practice',
      dataset: `skip-${index}`,
      period: '2026-10',
      file_name: `oversize-${index}.csv`,
      file_bytes: 60000000 + index,
      note: 'over the 50 MB file guard; listed as a gap',
      url: `https://files.digital.nhs.uk/oversize-${index}.csv`,
      source_url: `https://digital.nhs.uk/p-${index}`,
    })),
    empty_no_numeric: Array.from({ length: 5 }, (_, index) => ({
      area: 'nhs-workforce-statistics',
      dataset: `empty-${index}`,
      period: '2026-09',
      file_name: `empty-${index}.csv`,
      note: 'csv: no numeric metric columns',
      url: `https://files.digital.nhs.uk/empty-${index}.csv`,
      source_url: `https://digital.nhs.uk/e-${index}`,
    })),
    row_cap_not_parsed: {
      count: 51,
      note: 'These files were downloaded but not parsed because the pipeline hit the NHS Digital row cap.',
    },
    series_empty: [
      {
        slug: 'nhse-ae-attendances-and-emergency-admissions',
        title: 'A&E Attendances and Emergency Admissions',
        period: '2026-02',
        files_found: 0,
        note: 'The monthly A&E attendances series has no data files on its NHS Digital edition page and points to NHS England. The pipeline found no CSV, XLSX, XLS, ODS or ZIP file links on the latest edition page.',
        url: 'https://digital.nhs.uk/ae/feb-2026',
      },
      {
        slug: 'community-services-statistics-for-children-young-people-and-adults',
        title: 'Community Services Statistics',
        period: '2026-09',
        files_found: 5,
        note: 'All 5 published files were downloaded but not parsed because the source row cap was reached.',
        url: 'https://digital.nhs.uk/community-services',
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
    expect(screen.getAllByText(/16 Dec 2026, 02:44 UTC/).length).toBeGreaterThan(0);
    expect(screen.getByText('31,134,182')).toBeVisible();
    expect(screen.getAllByText('4,000,000').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/260,205 rows were not added/).length).toBeGreaterThan(0);
    expect(screen.getByText(/Blocked: HTTP 503/)).toBeVisible();
    expect(screen.getByText(/Skipped: file is too large/)).toBeVisible();
    expect(screen.getByText(/202 of 1752 org codes matched/)).toBeVisible();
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

  it('shows NHS Digital row cap, mirror, licence, series, gaps and datasets', async () => {
    renderPage(<PublishedNhsDigitalPage />);
    expect(
      await screen.findByRole('heading', { name: 'NHS Digital rows in the separate pipeline' }),
    ).toBeVisible();
    expect(screen.getAllByText('4,000,000').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/260,205 rows were not added/).length).toBeGreaterThan(0);
    expect(screen.getAllByText('137').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/18 with rows, 2 empty/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Open Government Licence v3\.0 \(OGL\)/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/OpenPrescribing/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/future availability is not guaranteed/).length).toBeGreaterThan(0);
    expect(screen.getByText('CSV data pack 2023-24 (V2).zip returned HTTP 503')).toBeVisible();
    expect(screen.getAllByText(/A&E Attendances and Emergency Admissions/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/points to NHS England/).length).toBeGreaterThan(0);
    expect(screen.getByText('QOF_2526_v2.zip')).toBeVisible();
    expect(screen.getAllByText(/51 files/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/16 Dec 2026, 02:44 UTC/).length).toBeGreaterThan(0);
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

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NhsPublicOverview } from '../api/nhs-public-types';
import {
  fetchNhsPublicOverview,
  fetchNhsPublicProvider,
  fetchNhsPublicTable,
} from '../api/client';
import { PublishedDataPage } from './PublishedDataPage';

vi.mock('../api/client', () => ({
  fetchNhsPublicOverview: vi.fn(),
  fetchNhsPublicProvider: vi.fn(),
  fetchNhsPublicTable: vi.fn(),
}));

const datasetBase = {
  source: 'fad-open',
  source_label: 'Facts and Dimensions: open',
  area: 'shmi-area',
  dataset: 'SHMI dataset',
  period: '2026-07',
  rows: 100,
  metrics: 3,
  status: 'ok',
  note: '',
  source_urls: ['https://example.test/source.csv'],
  area_url: null,
  last_fetch: '2026-12-18T10:00:00Z',
};

const datasets = Array.from({ length: 55 }, (_, index) => ({
  ...datasetBase,
  dataset: index === 0 ? 'SHMI main dataset' : `Dataset ${index + 1}`,
  classification: index === 0 ? 'provider_metric' : 'catalogue_only_non_provider',
  classification_label:
    index === 0 ? 'Trust metric extract' : 'Catalogue only — not provider-level',
  can_be_trust_metric: index === 0,
  trust_table: index === 0 ? 'shmi' : null,
  parsing_rule: index === 0 ? 'Trust rows; period parsed from published title.' : null,
  footnote: index === 0 ? 'Published SHMI values as published.' : null,
  reason_not_trust_metric:
    index === 0 ? null : 'No atlas trust ODS code in this area; not provider-level.',
}));

const overview: NhsPublicOverview = {
  generated: '2026-12-20',
  manifest: {
    name: 'nhs-public-data',
    version: 1,
    run_date: '2026-12-18T22:05:08Z',
    license: 'MIT',
    repo_url: 'https://github.com/dirtymangotini-byte/nhs-public-data',
    manifest_url: 'https://example.test/manifest.json',
    report_url: 'https://example.test/report.json',
    dataset_format: 'Parquet',
    raw_format: 'Original files',
    dataset_sha256: '81b4ab5e42347a28476dd303a1b41f90682d1868f3c89058d968e313681e6c47',
    dataset_bytes: 14863745799,
    dataset_file_count: 10849,
    raw_file_count: 5554,
    rows: 5307022696,
    source_count: 1,
  },
  release: {
    schema: 'atlas-full-release/1',
    generated: '2026-12-20',
    pinned: {
      repository: 'dirtymangotini-byte/nhs-public-data',
      repo_url: 'https://github.com/dirtymangotini-byte/nhs-public-data',
      commit: '6113b946af9610e075561b58350759a09c48cce9',
      release: 'month-2026-12',
      release_url: 'https://github.com/dirtymangotini-byte/nhs-public-data/releases/tag/month-2026-12',
      month: '2026-12',
      monthly_index_url: 'https://example.test/monthly_index.json',
      monthly_index_sha256: 'bfac651392b238375b0f9522bf1794f9f856881b59af72e93628281649ce5201',
      manifest_sha256: '81b4ab5e42347a28476dd303a1b41f90682d1868f3c89058d968e313681e6c47',
      manifest_run_date: '2026-12-18T22:05:08Z',
      license: 'MIT',
    },
    manifest: { datasets: 5826 },
    verified: {
      snapshot_tidy: { files: 2050, rows: 921726498, missing_in_cache: 0, listed: 2050 },
      bigfiles_archives: 21,
      bigfiles_all_sha256_ok: true,
      bigfiles_tidy: { files: 8799, rows: 4385296198 },
      total_tidy_rows: 5307022696,
      total_tidy_files: 10849,
      rows_match_manifest: true,
      files_match_manifest: true,
      note: 'All archives verified.',
    },
    browser_policy: {
      browser_downloads_full_release: false,
      what_browser_loads: 'Indexes, catalogue metadata and one per-provider extract on demand.',
      what_store_holds: 'All 5,826 datasets are catalogued; provider tables have per-trust extracts.',
      note: 'Pages load only indexes, aggregates and one per-provider extract at a time.',
    },
  },
  sources: [
    {
      key: 'fad-open',
      label: 'Facts and Dimensions: open',
      long_name: 'Facts and Dimensions open pages',
      status: 'ok',
      rows: 5307022696,
      datasets: 55,
      notes: [],
      error: null,
      latest_period: '2026-07',
      oldest_period: '2020-01',
      last_fetch: '2026-12-18T10:00:00Z',
    },
  ],
  datasets,
  gaps: [
    {
      kind: 'datasets-not-ok',
      source: 'all',
      source_label: 'All sources',
      area: null,
      dataset: null,
      period: null,
      status: 'gap',
      title: 'Datasets with no tidy rows in this release',
      note: 'empty: 1,572. Every one is listed in the catalogue.',
      url: null,
    },
  ],
  joins: {
    trust_directory: 202,
    hcai: {
      source: 'ukhsa',
      area: 'healthcare-associated-infections',
      codes_in_data: 133,
      matched: 133,
      unmatched: [],
      method: 'Trust ODS code match.',
      note: 'All matched.',
    },
    hospital_prescribing: {
      source: 'nhsbsa',
      area: 'hospital-prescribing-dispensed-in-the-community',
      codes_in_data: 189,
      matched: 189,
      unmatched: [],
      method: 'Trust ODS suffix-00 match.',
      note: 'All matched.',
    },
    no_trust_join: [],
  },
  totals: {
    datasets: 55,
    datasets_ok: 55,
    datasets_with_rows: 55,
    trusts_in_atlas: 202,
    source_rows: { 'fad-open': 5307022696 },
  },
  report_summary: {
    datasets_total: 5826,
    datasets_ok: 4171,
    datasets_not_ok: 1655,
    files_total: 6015,
    files_downloaded: 4463,
    files_cached: 1172,
    files_failed: 83,
    files_blocked: 0,
    files_capped: 0,
    files_empty: 7,
    files_skipped_oversize: 0,
    files_skipped_no_period: 277,
    requests_made: 8108,
    gaps_total: 264657780,
    sources_capped: 0,
    gaps_top: [{ reason: 'blank cell', count: 100 }],
  },
  source_labels: { 'fad-open': 'Facts and Dimensions: open' },
  source_long_names: { 'fad-open': 'Facts and Dimensions open pages' },
  provider_tables: [
    {
      key: 'shmi',
      title: 'Summary Hospital-level Mortality Indicator (SHMI)',
      source: 'fad-open',
      source_label: 'Facts and Dimensions: open',
      area: 'shmi-area',
      datasets: ['SHMI dataset'],
      rule: 'Trust rows; rolling window parsed from published title; TIME_PERIOD parsed for series rows.',
      footnote: 'Published SHMI values as published; banding definition kept.',
      extract: 'Full extract of the published SHMI trust summary and publication/time-period rows, filtered to atlas trusts',
      providers: 118,
      metrics: 44,
      points: 12000,
      period_first: '2019-07',
      period_last: '2026-07',
      period_count: 8,
      datasets_in_table: 7,
      files_read: 9,
      rows_read: 4385076,
      trust_rows_read: 3600318,
      rows_kept: 12000,
      duplicates_removed: 0,
    },
  ],
  provider_index: {
    providers: 202,
    provider_codes: ['R0A', 'RCF'],
    tables: 1,
    points: 12000,
    metrics: 44,
    extract: 'Providers are loaded one trust at a time.',
  },
  parsing_rules: [],
  catalogue_index: {
    classification_counts: { provider_metric: 1, catalogue_only_non_provider: 54 },
    areas: [],
  },
};

const providerExtract = {
  code: 'R0A',
  name: 'Manchester University NHS Foundation Trust',
  tables: {
    shmi: {
      'shmi__shmi-shmi-value': [
        ['2025-07', 101],
        ['2026-07', 100],
      ] as [string, number][],
    },
  },
};

const tableDetail = {
  key: 'shmi',
  title: 'Summary Hospital-level Mortality Indicator (SHMI)',
  source: 'fad-open',
  source_label: 'Facts and Dimensions: open',
  area: 'shmi-area',
  rule: 'Trust rows; rolling window parsed from published title; TIME_PERIOD parsed for series rows.',
  footnote: 'Published SHMI values as published; banding definition kept.',
  extract: 'Full extract of the published SHMI trust summary and publication/time-period rows, filtered to atlas trusts',
  period_first: '2019-07',
  period_last: '2026-07',
  provider_count: 118,
  metrics: {
    'shmi__shmi-shmi-value': { label: 'SHMI: SHMI_VALUE', unit: 'as published' },
  },
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <PublishedDataPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('Published full release page', () => {
  beforeEach(() => {
    vi.mocked(fetchNhsPublicOverview).mockResolvedValue(overview);
    vi.mocked(fetchNhsPublicProvider).mockResolvedValue(providerExtract);
    vi.mocked(fetchNhsPublicTable).mockResolvedValue(tableDetail);
  });

  it('shows verified full release totals and what the browser does not download', async () => {
    renderPage();
    expect(await screen.findByText('Full release loaded')).toBeVisible();
    expect(screen.getAllByText('5,307,022,696').length).toBeGreaterThan(0);
    expect(screen.getByText(/21 \/ 21/)).toBeVisible();
    expect(screen.getByText(/What this browser loads:/)).toBeVisible();
    expect(screen.getByText(/not downloaded/i)).toBeVisible();
    expect(screen.getAllByText(/month-2026-12/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/6113b946af9610e075561b58350759a09c48cce9/).length).toBeGreaterThan(0);
  });

  it('loads one provider extract and one table rule on demand', async () => {
    renderPage();
    await screen.findByText('Full release loaded');
    const trustSelect = screen.getByLabelText('Trust (ODS code)');
    const tableSelect = screen.getByLabelText('Provider table');
    fireEvent.change(trustSelect, { target: { value: 'R0A' } });
    fireEvent.change(tableSelect, { target: { value: 'shmi' } });
    expect(await screen.findByText('Manchester University NHS Foundation Trust')).toBeVisible();
    expect(await screen.findByText(/Parsing rule:/)).toBeVisible();
    expect(screen.getAllByText(/Trust rows; rolling window parsed/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Published SHMI values as published/).length).toBeGreaterThan(0);
    const values = screen.getByRole('table', { name: /Published values for R0A/ });
    expect(within(values).getByText('2026-07')).toBeVisible();
    expect(within(values).getByText('100')).toBeVisible();
    expect(fetchNhsPublicProvider).toHaveBeenCalledWith('R0A');
    expect(fetchNhsPublicTable).toHaveBeenCalledWith('shmi');
  });

  it('paginates the full catalogue and shows classification reasons', async () => {
    renderPage();
    await screen.findByText('Full release loaded');
    const table = screen.getByRole('table', { name: /One row per dataset in the manifest/ });
    expect(within(table).getByText('SHMI main dataset')).toBeVisible();
    expect(within(table).getAllByText(/Trust metric extract/).length).toBeGreaterThan(0);
    expect(within(table).getAllByText(/Catalogue only — not provider-level/).length).toBeGreaterThan(0);
    expect(within(table).getAllByText(/No atlas trust ODS code in this area/).length).toBeGreaterThan(0);
    expect(screen.getByText(/Page 1 of 2/)).toBeVisible();
    expect(screen.queryByText('Dataset 55')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
    const table2 = screen.getByRole('table', { name: /One row per dataset in the manifest/ });
    expect(within(table2).getByText('Dataset 55')).toBeVisible();
    expect(screen.getByText(/Page 2 of 2/)).toBeVisible();
  });
});

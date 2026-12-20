export type NhsPublicManifest = {
  name: string;
  version: number;
  run_date: string;
  license: string;
  repo_url: string;
  manifest_url: string;
  report_url?: string;
  dataset_format: string;
  raw_format: string;
  dataset_sha256: string;
  dataset_bytes: number;
  dataset_file_count: number;
  raw_file_count: number;
  rows: number;
  source_count: number;
};

export type NhsPublicSource = {
  key: string;
  label: string;
  long_name: string;
  status: string;
  rows: number;
  datasets: number;
  notes: string[];
  error: string | null;
  latest_period: string | null;
  oldest_period: string | null;
  last_fetch: string | null;
  license?: string | null;
  method?: string | null;
  row_cap?: number | null;
  rows_capped?: number | null;
  blocked_count?: number | null;
  file_row_cap?: number | null;
  files_capped?: number | null;
  file_size_guard_mb?: number | null;
};

export type NhsPublicReportSummary = {
  datasets_total: number;
  datasets_ok: number;
  datasets_not_ok: number;
  files_total: number;
  files_downloaded: number;
  files_cached: number;
  files_failed: number;
  files_blocked: number;
  files_capped: number;
  files_empty: number;
  files_skipped_oversize: number;
  files_skipped_no_period: number;
  requests_made: number;
  gaps_total: number;
  sources_capped: number;
  gaps_top: { reason: string; count: number }[];
};

export type NhsPublicDataset = {
  source: string;
  source_label: string;
  area: string | null;
  dataset: string | null;
  period: string | null;
  rows: number;
  metrics: number;
  status: string;
  note: string;
  source_urls: string[];
  area_url: string | null;
  last_fetch: string | null;
  classification?: string;
  classification_label?: string;
  can_be_trust_metric?: boolean;
  trust_table?: string | null;
  parsing_rule?: string | null;
  footnote?: string | null;
  reason_not_trust_metric?: string | null;
};

export type NhsPublicGap = {
  kind: string;
  source: string;
  source_label: string;
  area: string | null;
  dataset: string | null;
  period: string | null;
  status: string;
  title: string;
  note: string;
  url: string | null;
  url_label?: string | null;
};

export type NhsPublicTrustJoin = {
  source: string;
  area: string;
  rows_with_trust_code?: number;
  codes_in_data: number;
  matched: number;
  unmatched: string[];
  method: string;
  note: string;
};

export type NhsPublicRelease = {
  schema: string;
  generated: string;
  pinned: {
    repository: string;
    repo_url: string;
    commit: string;
    release: string;
    release_url: string;
    month: string;
    monthly_index_url: string;
    monthly_index_sha256: string;
    manifest_sha256: string;
    manifest_run_date: string;
    license: string;
  };
  manifest: Record<string, unknown>;
  verified: {
    snapshot_tidy: { files: number; rows: number; missing_in_cache: number; listed: number };
    bigfiles_archives: number;
    bigfiles_all_sha256_ok: boolean;
    bigfiles_tidy: { files: number; rows: number };
    total_tidy_rows: number;
    total_tidy_files: number;
    rows_match_manifest: boolean;
    files_match_manifest: boolean;
    note: string;
  };
  monthly_index?: {
    path: string;
    sha256: string;
    assets: number;
    totals: Record<string, number>;
  };
  browser_policy: {
    browser_downloads_full_release: boolean;
    what_browser_loads: string;
    what_store_holds: string;
    note: string;
  };
};

export type NhsPublicProviderTable = {
  key: string;
  title: string;
  source: string;
  source_label: string;
  area: string;
  datasets: string[];
  rule: string;
  footnote: string;
  extract: string;
  unit_note?: string | null;
  providers: number;
  metrics: number;
  points: number;
  period_first: string | null;
  period_last: string | null;
  period_count: number;
  datasets_in_table: number;
  files_read: number;
  rows_read: number;
  trust_rows_read: number;
  rows_kept: number;
  duplicates_removed: number;
};

export type NhsPublicProviderExtract = {
  code: string;
  name: string;
  tables: Record<string, Record<string, [string, number][]>>;
};

export type NhsPublicTableMetric = {
  label: string;
  unit: string;
  note?: string;
};

export type NhsPublicTableDetail = {
  key: string;
  title: string;
  source: string;
  source_label: string;
  area: string;
  rule: string;
  footnote: string;
  extract: string;
  unit_note?: string | null;
  period_first: string | null;
  period_last: string | null;
  provider_count: number;
  metrics: Record<string, NhsPublicTableMetric>;
};

export type NhsPublicOverview = {
  generated: string;
  manifest: NhsPublicManifest;
  release?: NhsPublicRelease;
  provider_tables?: NhsPublicProviderTable[];
  provider_index?: {
    providers: number;
    provider_codes: string[];
    tables: number;
    points: number;
    metrics: number;
    extract: string;
  };
  pruning_rules?: unknown;
  parsing_rules?: {
    table: string;
    title: string;
    source: string;
    area: string;
    rule: string;
    footnote: string;
    extract: string;
  }[];
  coverage?: {
    all_datasets_catalogued: number;
    provider_tables_extracted: number;
    provider_extract_rows: number;
    provider_areas_extracted: number;
    non_provider_or_catalogue_only_datasets: number;
    note: string;
  };
  catalogue_index?: {
    classification_counts: Record<string, number>;
    areas: Record<string, unknown>[];
  };
  previous_snapshot?: { datasets: number; rows: number; run_date: string | null };
  sources: NhsPublicSource[];
  datasets: NhsPublicDataset[];
  gaps: NhsPublicGap[];
  joins: {
    trust_directory: number;
    hcai: NhsPublicTrustJoin;
    hospital_prescribing: NhsPublicTrustJoin;
    nhs_digital?: {
      source: string;
      rows_with_org_code: number;
      codes_in_data: number;
      matched: number;
      unmatched: number;
      rows_with_matched_code: number;
      areas: {
        area: string;
        rows: number;
        codes_in_data: number;
        matched: number;
        rows_with_matched_code: number;
      }[];
      method: string;
      note: string;
    };
    no_trust_join: { source: string; reason: string }[];
  };
  totals: {
    datasets: number;
    datasets_ok: number;
    datasets_with_rows: number;
    trusts_in_atlas: number;
    source_rows: Record<string, number>;
  };
  report_summary?: NhsPublicReportSummary | null;
  source_labels: Record<string, string>;
  source_long_names: Record<string, string>;
};

export type NhsPublicSourceRef = {
  source_urls: string[];
  fetched_at: string | null;
};

export type NhsPublicMonthCollection = {
  name: string;
  value: number;
};

export type NhsPublicUkhsaMonth = {
  period: string;
  label: string;
  collections: NhsPublicMonthCollection[];
};

export type NhsPublicUkhsa = {
  generated: string;
  manifest_run_date: string;
  healthcare_infections: {
    area: string;
    dataset: string;
    period: string | null;
    collections: string[];
    monthly: NhsPublicUkhsaMonth[];
    series_note: string;
    source: NhsPublicSourceRef;
    trust_join: NhsPublicTrustJoin;
    note: string;
  };
  notifiable_diseases: {
    area: string;
    dataset: string;
    period: string | null;
    regions: string[];
    diseases: string[];
    rows: {
      region: string;
      metric: string;
      value: number;
      period: string | null;
      source_url: string | null;
      fetched_at: string | null;
    }[];
    grand_totals: {
      region: string;
      value: number | null;
      period: string | null;
      source_url?: string | null;
      fetched_at?: string | null;
    }[];
    source: NhsPublicSourceRef;
    note: string;
  };
  vaccines: {
    menacwy: NhsPublicVaccine;
    tdipv: NhsPublicVaccine;
    hpv: NhsPublicVaccine;
    note: string;
  };
};

export type NhsPublicVaccine = {
  area: string;
  period: string | null;
  metrics: string[];
  areas: string[];
  rows: {
    area: string;
    metric: string;
    value: number;
    period: string | null;
    source_url: string | null;
    fetched_at: string | null;
  }[];
  source: NhsPublicSourceRef;
  note: string;
};

export type NhsPublicFingertipsLocalIndicator = {
  metric: string;
  period: string;
  unit: string;
  rows: {
    code: string;
    name: string;
    male: number | null;
    female: number | null;
    value: number | null;
    source_url: string | null;
    fetched_at: string | null;
  }[];
  source?: NhsPublicSourceRef;
  note: string;
};

export type NhsPublicFingertipsIcbIndicator = {
  metric: string;
  period: string | null;
  unit: string;
  rows: {
    org_code: string;
    name: string;
    icb_code: string | null;
    system_page: string | null;
    value: number | null;
    source_url: string | null;
    fetched_at: string | null;
  }[];
  source: NhsPublicSourceRef;
  note: string;
};

export type NhsPublicFingertips = {
  generated: string;
  manifest_run_date: string;
  local_authority: {
    profile: string;
    period: string;
    indicators: NhsPublicFingertipsLocalIndicator[];
    source_area: string;
    note: string;
  };
  general_practice: {
    profile: string;
    indicators: NhsPublicFingertipsIcbIndicator[];
    source_area: string;
    icb_join: {
      icb_orgs: number;
      matched_atlas_icb_pages: number;
      note: string;
    };
    note: string;
  };
  profiles: {
    area: string | null;
    dataset: string | null;
    period: string | null;
    rows: number;
    metrics: number;
    status: string;
    note: string;
    source_urls: string[];
  }[];
};

export type NhsPublicOns = {
  generated: string;
  manifest_run_date: string;
  healthy_life_expectancy: {
    period: string;
    period_label: string;
    england: {
      code: string;
      name: string;
      female: number | null;
      male: number | null;
      period: string | null;
      source_url: string | null;
      fetched_at: string | null;
    } | null;
    rows: {
      code: string;
      name: string;
      female: number | null;
      male: number | null;
      period: string | null;
      source_url: string | null;
      fetched_at: string | null;
    }[];
    source: NhsPublicSourceRef;
    note: string;
  };
  life_expectancy: {
    period: string;
    rows: { code: string | null; name: string; female: number | null; male: number | null; period: string | null }[];
    source: NhsPublicSourceRef;
    note: string;
  };
  weekly_deaths: {
    period: string | null;
    rows: {
      area: string;
      code: string | null;
      value: number;
      period: string | null;
      source_url: string | null;
      fetched_at: string | null;
    }[];
    all_causes: { area: string; value: number | null; period: string | null }[];
    source: NhsPublicSourceRef;
    note: string;
  };
  suicides: {
    period: string | null;
    rows: {
      area: string;
      code: string | null;
      value: number;
      period: string | null;
      source_url: string | null;
      fetched_at: string | null;
    }[];
    source: NhsPublicSourceRef;
    note: string;
  };
  gaps: { title: string; note: string }[];
};

export type NhsPublicNhsbsaHospitalRow = {
  published_code: string;
  trust_code: string | null;
  trust_name: string;
  match_method: string | null;
  items: number;
  actual_cost_gbp: number;
  source_url: string | null;
  fetched_at: string | null;
  period: string | null;
};

export type NhsPublicNhsbsaIcbRow = {
  icb_code: string;
  name: string;
  items: number;
  system_page: string | null;
  source_url: string | null;
  fetched_at: string | null;
  period: string | null;
};

export type NhsPublicNhsbsa = {
  generated: string;
  manifest_run_date: string;
  hospital_prescribing: {
    area: string;
    dataset: string;
    period: string | null;
    rows: NhsPublicNhsbsaHospitalRow[];
    matched_trusts: number;
    unmatched_trusts: number;
    matched_items: number;
    matched_actual_cost_gbp: number;
    unmatched_codes: string[];
    source: NhsPublicSourceRef;
    trust_join: {
      codes_in_data: number;
      matched: number;
      unmatched: number;
      unmatched_codes: string[];
      note: string;
    };
  };
  pharmacy_dispensing: {
    area: string;
    dataset: string;
    period: string | null;
    content: string;
    rows: NhsPublicNhsbsaIcbRow[];
    icbs: number;
    source: NhsPublicSourceRef;
    note: string;
    system_join: { icbs: number; matched_atlas_icb_pages: number };
  };
  pharmacy_flu: {
    area: string;
    dataset: string;
    period: string | null;
    rows: {
      region: string;
      doses: number;
      source_url: string | null;
      fetched_at: string | null;
      period: string | null;
    }[];
    source: NhsPublicSourceRef;
    note: string;
  };
};

export type NhsPublicNhsEngland = {
  generated: string;
  manifest_run_date: string;
  source: { key: string; label: string; rows: number; datasets: number; files: number };
  areas: {
    area: string;
    rows: number;
    files: number;
    datasets: number;
    source_url: string | null;
    last_fetch: string | null;
  }[];
  failed: { area: string | null; dataset: string | null; period: string | null; error: string; url: string | null }[];
  note: string;
};

export type NhsPublicNhsDigitalSeries = {
  slug: string;
  title: string;
  work_area: string | null;
  series_url: string | null;
  edition_url: string | null;
  edition_title: string | null;
  period: string | null;
  update_rhythm: string | null;
  status: string;
  rows: number;
  files_found: number;
  notes: string[];
  error: string | null;
  datasets: number;
  datasets_with_rows: number;
  datasets_empty: number;
  datasets_skipped_oversize: number;
  datasets_failed: number;
  file_statuses: Record<string, number>;
  last_fetch: string | null;
};

export type NhsPublicNhsDigitalDataset = {
  area: string | null;
  dataset: string | null;
  period: string | null;
  rows: number;
  metrics: number;
  status: string;
  note: string;
  source_urls: string[];
  area_url: string | null;
  file_name: string;
  file_bytes: number | null;
  capped: boolean;
  last_fetch: string | null;
};

export type NhsPublicNhsDigitalFile = {
  area: string | null;
  dataset: string | null;
  period: string | null;
  file_name: string;
  file_bytes?: number | null;
  rows?: number | null;
  note: string;
  url: string | null;
  source_url: string | null;
};

export type NhsPublicNhsDigital = {
  generated: string;
  manifest_run_date: string;
  source: {
    key: string;
    label: string;
    long_name: string;
    status: string;
    rows: number;
    datasets: number;
    parquet_files: number;
    areas: number;
    series_total: number;
    series_with_rows: number;
    series_empty: number;
    datasets_with_rows: number;
    datasets_ok: number;
    datasets_empty: number;
    datasets_empty_no_numeric: number;
    datasets_row_cap: number;
    datasets_skipped_oversize: number;
    datasets_failed: number;
    row_cap: number | null;
    rows_capped: number | null;
    file_row_cap: number | null;
    files_capped: number;
    file_size_guard_mb: number | null;
    files_blocked: number;
    series_blocked: number;
    cells_left_out: number;
    cells_left_out_reasons: { reason: string; count: number }[];
    all_sources_cells_left_out: number | null;
    license: string;
    license_url: string | null;
    method: string | null;
    update_rhythm: string | null;
    discovery_proxy: { base: string; pages: number } | null;
    browser_requests: number | null;
    last_fetch: string | null;
    manifest_run_date: string | null;
    publication_url: string | null;
    manifest_url: string;
    report_url: string;
    repo_url: string;
  };
  notes: string[];
  series: NhsPublicNhsDigitalSeries[];
  datasets: NhsPublicNhsDigitalDataset[];
  large_files: {
    file_name: string;
    file_bytes: number;
    rows: number;
    status: string;
    capped: boolean;
    url: string | null;
  }[];
  resolved_blocked: {
    file_name: string;
    file_bytes: number;
    rows: number;
    status: string;
    note: string;
    url: string | null;
  } | null;
  gaps: {
    blocked: {
      area: string | null;
      dataset: string | null;
      period: string | null;
      file_name: string;
      title: string;
      note: string;
      reason: string;
      url: string | null;
      source_url: string | null;
    }[];
    oversize: NhsPublicNhsDigitalFile[];
    empty_no_numeric: NhsPublicNhsDigitalFile[];
    capped_files: NhsPublicNhsDigitalFile[];
    series_empty: {
      slug: string;
      title: string | null;
      period: string | null;
      files_found: number;
      note: string;
      url: string | null;
    }[];
  };
};

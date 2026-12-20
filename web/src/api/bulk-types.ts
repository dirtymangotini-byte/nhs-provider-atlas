/** Static files for the newer nhs-public-data bulk snapshot summary and Insights extracts. */

export type BulkSnapshot = {
  name: string | null;
  repo_url: string;
  commit: string;
  release_url: string;
  release: string;
  run_date: string | null;
  rows: number;
  datasets: number;
  parquet_files: number;
  dataset_bytes: number;
  sources: number;
  raw_files: number;
  period_labels: number;
  license: string | null;
  schema_columns: string[];
  schema_types: Record<string, string>;
  monthly_release_gb: number;
  fad_rows_in_brief: number;
};

export type BulkTheme = {
  key: string;
  datasets: number;
  rows: number;
  period_count: number;
  period_first: string | null;
  period_last: string | null;
  brought_in: boolean;
  brought_in_metrics: number;
  brought_in_series: string[];
  note: string;
};

export type BulkSourceRow = {
  source: string;
  label: string;
  datasets: number;
  rows: number;
  period_count: number;
  period_first: string | null;
  period_last: string | null;
};

export type BulkBroughtIn = {
  key: string;
  title: string;
  source: string;
  area: string;
  theme: string | null;
  dataset_rows: number;
  selected_rows: number;
  rows_kept: number;
  providers: number;
  metrics: number;
  metric_ids: string[];
  period_range: string;
  extract: string;
  selection: string;
  status: string;
  source_url: string | null;
  fetched_at: string | null;
};

export type BulkLeftOut = {
  key: string;
  title: string;
  source: string;
  datasets: number;
  rows: number;
  reason: string;
  disposition: string;
};

export type BulkSummary = {
  schema: string;
  generated: string;
  snapshot: BulkSnapshot;
  previous_snapshot: {
    generated: string | null;
    run_date: string | null;
    rows: number;
    datasets: number;
    sources: number;
    matched_datasets_still_present: number;
    note: string;
  };
  new_vs_previous: {
    new_datasets: number;
    new_rows: number;
    already_held_rows: number;
    total_rows: number;
  };
  brought_in_total: {
    series_groups: number;
    metrics: number;
    providers: number;
    points: number;
    full_extract: boolean;
  };
  extract_policy: {
    full_extract: string;
    summarised: string;
    what_ships: string;
    not_computed: string;
    unclear_definitions: string;
  };
  themes: BulkTheme[];
  new_by_source: BulkSourceRow[];
  top_new_areas: {
    source: string;
    source_label: string;
    area: string;
    theme: string;
    datasets: number;
    rows: number;
    period_count: number;
    period_first: string | null;
    period_last: string | null;
    brought_in: boolean;
  }[];
  brought_in: BulkBroughtIn[];
  left_out: BulkLeftOut[];
  fad_coverage: {
    catalogue_entries: number | null;
    active_entries: number | null;
    england_health_entries: number | null;
    covered_entries: number | null;
    already_held: number | null;
    no_data_found: number | null;
    cannot_collect: number | null;
    out_of_scope_reasons: unknown;
    gap_cells: number;
    note: string;
  };
  links: Record<string, string>;
};

export type BulkTimeSeries = {
  metric_id: string;
  label: string;
  unit: string;
  theme: string;
  source: string;
  source_url: string;
  fetched_at: string | null;
  extract: string;
  period_first: string | null;
  period_last: string | null;
  period_count: number;
  providers_with_3_or_more_periods: number;
  providers: number;
  points: number;
  note: string;
};

export type BulkComparison = {
  metric_id: string;
  label: string;
  unit: string;
  theme: string;
  period: string;
  providers: number;
  lowest: { key: string; name: string; value: number };
  highest: { key: string; name: string; value: number };
  median: number;
  note: string;
};

export type BulkFlow = {
  title: string;
  description: string;
  metric_ids: string[];
  unit: string;
  periods: string[];
  note: string;
};

export type BulkInsights = {
  generated: string;
  snapshot: {
    repo: string;
    commit: string;
    release: string;
    manifest_run_date: string;
  };
  extract_policy: {
    full_extract: string;
    summarised: string;
  };
  time_series: BulkTimeSeries[];
  comparisons: BulkComparison[];
  flows: {
    ambulance_handovers: BulkFlow;
    patient_safety_harm: BulkFlow;
  };
};

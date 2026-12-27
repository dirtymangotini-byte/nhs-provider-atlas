/** The monthly NHS England statistics ingest report, as the statistics page reads it. */

export type NhseAreaStatus = 'ok' | 'empty' | 'failed' | 'skipped';

export type NhseFileRef = {
  file_name: string | null;
  url: string | null;
  format: string | null;
  bytes: number | null;
  sha256: string | null;
  fetched_at: string | null;
  from_cache: boolean;
};

export type NhseArea = {
  slug: string;
  name: string;
  url: string;
  status: NhseAreaStatus;
  error: string | null;
  period: string | null;
  period_kind: string | null;
  period_start: string | null;
  period_end: string | null;
  files: number;
  rows_in: number;
  rows_out: number;
  metrics: number;
  notes: string[];
  latest_file: NhseFileRef | null;
};

export type NhseUnmatchedName = {
  area: string;
  name: string;
  rows: number;
};

export type NhseExcludedName = {
  area: string;
  name: string;
  rows: number;
  reason: string;
};

export type NhseStatistics = {
  generated: string | null;
  status: 'ok' | 'failed';
  run: {
    run_id: string | null;
    started_at: string | null;
    finished_at: string | null;
    seconds: number | null;
    base_url: string;
    discovery: string | null;
    exit_code: number;
    regression: boolean;
  };
  totals: {
    areas: number;
    ok: number;
    failed: number;
    empty: number;
    skipped?: number;
    files_fetched?: number;
    files_cached?: number;
    files_skipped?: number;
    rows_in?: number;
    rows_out: number;
    metrics: number;
    unmatched?: number;
    excluded_names?: number;
  };
  failed: { slug: string; name: string; error: string | null }[];
  changes: {
    new_files: number;
    new_periods: number;
    changed_values: number;
    areas_missing: string[];
  };
  notes: string[];
  areas: NhseArea[];
  unmatched: { count: number; names: NhseUnmatchedName[] };
  excluded?: { count: number; names: NhseExcludedName[] };
  source: {
    title: string;
    site: string;
    licence: string;
    licence_url: string;
  };
};

/** Static build files for the upgraded Data door screens. */

export type DataDoorMetric = {
  id: string;
  label: string;
  theme: string;
  unit: string;
  source: string;
  source_url: string;
  fetched_at: string | null;
  higher_is_better: boolean | null;
  value_type: 'number' | 'text';
  note: string | null;
  extract?: string | null;
  component: string | null;
  file: string;
  provider_count: number;
  missing_count: number;
  applicable_types: string[];
  table?: string | null;
  table_title?: string | null;
  rule?: string | null;
  footnote?: string | null;
  unit_note?: string | null;
  shard?: string | null;
  period_first?: string | null;
  period_last?: string | null;
};

export type DataDoorTheme = {
  key: string;
  label: string;
  metric_count: number;
};

export type DataDoorProviderType = {
  key: string;
  label: string;
  directory_count: number;
};

export type DataDoorCatalog = {
  generated: string;
  themes: DataDoorTheme[];
  metrics: DataDoorMetric[];
  provider_types: DataDoorProviderType[];
  directory: {
    total: number;
    trusts: number;
    profile_count: number;
  };
  provider_table_metrics?: number;
  provider_tables?: number;
  note: string;
};

/** Compact profile: t is the type key, tl the label, m maps metric id to [period, value]. */
export type DataDoorProfile = {
  key: string;
  n: string;
  t: string;
  tl: string;
  c: string | null;
  r: string | null;
  p: string | null;
  m: Record<string, [string, string | number][]>;
};

export type DataDoorSearchRow = {
  key: string;
  name: string;
  type: string;
  type_label: string;
  region: string | null;
  postcode: string | null;
  code: string | null;
  has_data: boolean;
};

export type DataDoorAlias = {
  key: string;
  type_label: string;
  name: string;
};

/** [key, name, type label, value, period] for providers with a value. */
export type DataDoorMetricHolder = [string, string, string, string | number, string];

/** [key, name, type label] for providers of a covered type without a value. */
export type DataDoorMetricMissing = [string, string, string];

export type DataDoorMetricFile = {
  id: string;
  has: DataDoorMetricHolder[];
  missing: DataDoorMetricMissing[];
  has_count: number;
  missing_count: number;
  has_by_type: Record<string, number>;
  missing_by_type: Record<string, number>;
  applicable_types: string[];
};

export type DataDoorProviderTable = {
  key: string;
  title: string;
  source: string;
  source_label: string;
  area: string;
  rule: string;
  footnote: string;
  extract: string;
  unit_note: string | null;
  source_url: string;
  fetched_at: string | null;
  period_first: string | null;
  period_last: string | null;
  datasets_in_table: number | null;
  providers: number | null;
  metrics_count: number;
  points: number | null;
  datasets: string[];
};

export type DataDoorProviderMetric = {
  id: string;
  label: string;
  unit: string;
  table: string;
  value_type: 'number' | 'text';
  provider_count: number;
  missing_count: number;
  applicable_types: string[];
  shard: string;
};

export type DataDoorProviderCatalog = {
  generated: string;
  theme: string;
  tables: Record<string, DataDoorProviderTable>;
  metrics: DataDoorProviderMetric[];
  note: string;
};

/** [key, name, type, type_label, code, region, postcode, icb_code, icb_name, lat, lon]. */
export type DataDoorTrustRow = [
  string,
  string,
  string,
  string,
  string | null,
  string | null,
  string | null,
  string | null,
  string | null,
  number | null,
  number | null,
];

export type DataDoorTrustDirectory = {
  generated: string;
  fields: string[];
  rows: DataDoorTrustRow[];
  note: string;
};

/** [lat, lon, icb_code, icb_name, region]. */
export type DataDoorLocation = [
  number | null,
  number | null,
  string | null,
  string | null,
  string | null,
];

export type DataDoorLocations = Record<string, DataDoorLocation>;

export type DataDoorSparseMetric = {
  has: [string, string | number, string][];
  applicable_types: string[];
};

export type DataDoorSparseMetricShard = Record<string, DataDoorSparseMetric>;

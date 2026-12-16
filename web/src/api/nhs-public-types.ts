export type NhsPublicManifest = {
  name: string;
  version: number;
  run_date: string;
  license: string;
  repo_url: string;
  manifest_url: string;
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

export type NhsPublicOverview = {
  generated: string;
  manifest: NhsPublicManifest;
  sources: NhsPublicSource[];
  datasets: NhsPublicDataset[];
  gaps: NhsPublicGap[];
  joins: {
    trust_directory: number;
    hcai: NhsPublicTrustJoin;
    hospital_prescribing: NhsPublicTrustJoin;
    no_trust_join: { source: string; reason: string }[];
  };
  totals: {
    datasets: number;
    datasets_ok: number;
    datasets_with_rows: number;
    trusts_in_atlas: number;
    source_rows: Record<string, number>;
  };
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

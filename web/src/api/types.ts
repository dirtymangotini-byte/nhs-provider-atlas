/** Mirrors the Pydantic models in atlas/api.py. */

export type ProviderStatus = 'active' | 'inactive' | 'closed';

export type Provider = {
  id: number;
  ods_code: string | null;
  cqc_location_id: string | null;
  name: string;
  type: string;
  sector: string;
  record_kind: 'organisation' | 'practitioner';
  address1: string | null;
  address2: string | null;
  address3: string | null;
  town: string | null;
  postcode: string | null;
  lat: number | null;
  lon: number | null;
  region: string | null;
  status: ProviderStatus | string;
  sources: string[];
  rating: string | null;
};

export type Rating = {
  cqc_location_id: string | null;
  overall: string | null;
  overall_date: string | null;
  safe: string | null;
  effective: string | null;
  caring: string | null;
  responsive: string | null;
  well_led: string | null;
  publication_date: string | null;
};

export type ProviderPage = {
  items: Provider[];
  total: number;
  limit: number;
  offset: number;
};

export type ProviderDetail = {
  provider: Provider;
  rating: Rating | null;
};

export type Coverage = {
  providers: number;
  open_providers: number;
  with_location: number;
  rated_providers: number;
  by_type: Record<string, number>;
  by_sector: Record<string, number>;
  by_rating: Record<string, number>;
};

export type Filters = {
  region: string[];
  type: string[];
  sector: string[];
  rating: string[];
};

export type StatusFilter = 'open' | 'all' | 'active' | 'inactive' | 'closed';

export type ProviderQuery = {
  q?: string;
  region?: string;
  type?: string;
  sector?: string;
  rating?: string;
  status?: StatusFilter;
  bbox?: string;
  limit?: number;
  offset?: number;
};

export type GlancePoint = {
  period: string;
  value: number;
};

export type GlanceMeasure = {
  key: string;
  label: string;
  unit: string;
  higher_is_better: boolean;
  series: GlancePoint[];
  latest: number | null;
  previous: number | null;
  change: number | null;
  direction: string;
  period: string | null;
};

export type GlanceTrust = {
  org_code: string;
  org_name: string;
  value: number;
  attendances: number;
};

export type Glance = {
  source: string;
  measures: GlanceMeasure[];
  headline: {
    key: string;
    label: string;
    value: number | null;
    unit: string;
    period: string | null;
    change: number | null;
    direction: string;
  }[];
  trusts: {
    measure: string;
    label: string;
    period: string | null;
    best: GlanceTrust[];
    worst: GlanceTrust[];
    all: GlanceTrust[];
  };
  coverage: { dataset: string; periods: number; facts: number; first: string; last: string }[];
};

export type Meta = {
  source: string;
  generated_from: string;
  providers: number;
  note: string;
};

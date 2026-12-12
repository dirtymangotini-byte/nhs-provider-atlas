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
  spc?: Spc | null;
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

/* ---------- Trust pages, standards, downloads (static files) ---------- */

export type SiteMeasure = {
  key: string;
  label: string;
  short: string;
  unit: string;
  higher_is_better: boolean;
  standard: number | null;
  standard_label: string | null;
  months: number;
  first: string;
  last: string;
};

export type StandardRule = {
  key: string;
  label: string;
  measure: string;
  threshold: number;
  unit: string;
  basis: string;
};

export type DatasetMeta = {
  key: string;
  label: string;
  source_url: string;
  licence: string;
  first: string;
  last: string;
  months: number;
  trusts: number;
  facts: number;
  csv: string;
};

export type Mover = {
  code: string;
  name: string;
  value: number;
  change: number;
};

export type MoverGroup = {
  key: string;
  label: string;
  period: string;
  up: Mover[];
  down: Mover[];
};

export type TrustSummary = {
  code: string;
  name: string;
  rating: string | null;
  type: string;
  town: string | null;
  postcode: string | null;
  lat: number | null;
  lon: number | null;
  region: string | null;
  ae_4h?: number | null;
};

export type SiteIndex = {
  generated: string;
  trust_count: number;
  first_period: string;
  last_period: string;
  measures: SiteMeasure[];
  standards: StandardRule[];
  coverage: { parsed_areas: number; total_areas: number; note: string };
  datasets: DatasetMeta[];
  movers: MoverGroup[];
  trusts: TrustSummary[];
  funnels?: Funnel[];
  flow?: Flow;
  pressure?: Pressure;
  elective?: Elective;
};

export type TrustPoint = [string, number];

export type TrustMeasure = {
  key: string;
  label: string;
  short: string;
  unit: string;
  higher_is_better: boolean;
  standard: number | null;
  values: TrustPoint[];
  latest: number | null;
  change: number | null;
  direction: 'improving' | 'worsening' | 'flat' | 'no comparison';
  spc?: Spc | null;
};

export type TrustStandard = {
  key: string;
  label: string;
  basis: string;
  value: number;
  threshold: number;
  gap: number;
  unit: string;
  met: boolean;
};

export type TrustDetail = {
  code: string;
  name: string;
  type: string;
  sector: string;
  rating: string | null;
  rating_date: string | null;
  cqc_url: string | null;
  address: string[];
  town: string | null;
  postcode: string | null;
  region: string | null;
  status: string;
  lat: number | null;
  lon: number | null;
  measures: TrustMeasure[];
  comparable: TrustMeasure[];
  standards: TrustStandard[];
  occupancy?: Occupancy;
  elective?: Elective;
  peers?: Peers;
  pressure?: TrustPressure;
  brief?: Brief;
};

/* ---------- Insight: SPC, funnels, flow, pressure, peers ---------- */

export type SpcPoint = { period: string; value: number; flags: string[] };

export type Spc = {
  centre: number;
  ucl: number;
  lcl: number;
  sigma: number;
  target: number | null;
  flags: { period: string; kind: string; text: string }[];
  points: SpcPoint[];
  method: string;
};

export type OccupancyBand = 'low' | 'watch' | 'high' | 'full';

export type Occupancy = {
  value: number | null;
  band: OccupancyBand | null;
  band_label: string;
  months_above_92: number | null;
  months_checked: number;
  thresholds: { value: number; label: string; source: string }[];
  note: string;
};

export type Elective = {
  waiting: number | null;
  week52_share: number | null;
  week52_count: number | null;
  change: number | null;
  reduction_per_month: number | null;
  time_to_clear_months: number | null;
  period: string | null;
  basis: string;
};

export type PeerRow = {
  key: string;
  label: string;
  unit: string;
  value: number;
  higher_is_better: boolean;
  percentile: number;
  median: number;
};

export type Peers = {
  band: string;
  size: number;
  attendances: number | null;
  rows: PeerRow[];
  note: string;
};

export type PressurePart = {
  key: string;
  label: string;
  value: number | null;
  unit: string;
  score: number | null;
  points: number;
  rule: string;
  source: string;
  period?: string | null;
};

export type TrustPressure = {
  score: number;
  max: number;
  ranked: number | null;
  of: number;
  parts: PressurePart[];
  period: string | null;
  band: string;
};

export type PressureRule = {
  key: string;
  label: string;
  unit: string;
  points: number;
  source: string;
  bands: { up_to: number; score: number; text: string }[];
};

export type Pressure = {
  period: string | null;
  note: string;
  rules: PressureRule[];
  not_scored?: { label: string; why: string }[];
  trusts: { code: string; name: string; score: number; max: number; ranked: number }[];
};

export type FlowStage = {
  key: string;
  label: string;
  unit: string;
  short: string;
  note: string;
  source: string;
  standard: string | null;
  values: Record<string, number | null>;
};

export type FlowMonth = {
  period: string;
  block: string | null;
  sentence: string;
};

export type Flow = {
  period: string | null;
  months: FlowMonth[];
  stages: FlowStage[];
  note: string;
  sources: string;
};

export type FunnelPoint = {
  code: string;
  name: string;
  value: number;
  denominator: number;
  outside: 0 | 1 | 2;
};

export type Funnel = {
  key: string;
  label: string;
  unit: string;
  higher_is_better: boolean;
  average: number;
  z: number[];
  points: FunnelPoint[];
  outside_95?: number;
  outside_998?: number;
  spread_note?: string | null;
  denominator_label: string;
  note: string;
};

export type BriefRow = {
  key: string;
  label: string;
  unit: string;
  latest: number | null;
  previous: number | null;
  year_ago: number | null;
  change: number | null;
  year_change: number | null;
  period: string | null;
  year_period: string | null;
  higher_is_better?: boolean | null;
};

export type BriefMover = {
  key: string;
  label: string;
  unit: string;
  change: number;
  direction: string;
  period: string;
};

export type Brief = {
  headline: string[];
  rows: BriefRow[];
  movers: BriefMover[];
  period: string | null;
  note: string;
};

export type Districts = {
  districts: Record<string, [number, number]>;
};

export type Meta = {
  source: string;
  generated_from: string;
  providers: number;
  note: string;
};

/** Mirrors the Pydantic models in atlas/api.py. */

export type ManifestAtlas = {
  version: string;
  commit: string;
  build_id: string;
  built_at: string;
};

export type ManifestFile = {
  id: string;
  path: string;
  kind: 'json' | 'csv';
  title: string;
  rows: number;
  period: string;
  fetched_at: string;
  source_url: string;
  licence: string;
  checksum: string;
  transform: string;
  suppression: string;
  atlas: ManifestAtlas;
};

export type ManifestMetric = {
  id: string;
  name: string;
  unit: string;
  numerator: string;
  denominator: string;
  source_publication: string;
  source_url: string;
  period: string;
  fetched_at: string;
  transform: string;
  suppression: string;
  atlas: ManifestAtlas;
  manifest_entry: string;
};

export type ManifestDataset = {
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

export type ManifestPayload = {
  schema: string;
  atlas: ManifestAtlas;
  summary: {
    datasets: number;
    metrics: number;
    files: number;
    json_files: number;
    csv_files: number;
  };
  note: string;
  datasets: ManifestDataset[];
  metrics: ManifestMetric[];
  files: ManifestFile[];
};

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
  msoa?: string | null;
  imd_score?: number | null;
  imd_rank?: number | null;
  imd_decile?: number | null;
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
  unrated_providers?: number;
  rating_records?: number;
  refreshed?: string;
  by_type: Record<string, number>;
  by_sector: Record<string, number>;
  by_rating: Record<string, number>;
  unrated_note?: string;
  no_location?: number;
  with_imd?: number;
  without_imd?: number;
  no_postcode?: number;
  cqc_records?: number;
  cqc_unrated?: number;
  cqc_blank_overall?: number;
  ods_only_unrated?: number;
  with_location_note?: string;
  imd_note?: string;
};

export type SourceWorkArea = {
  dataset: string;
  title: string;
  page_url: string;
  status: 'ingested' | 'rejected' | 'not ingested' | string;
  level: string;
  cadence: string;
  trusts: number;
  facts: number;
  latest: string;
  last_refresh: string;
  reason: string;
};

export type SourceMeasure = {
  key: string;
  label: string;
  unit: string;
  dataset: string;
  trusts: number;
  points: number;
  months: number;
  first: string;
  last: string;
  gaps: { after: string; before: string; months_missing: number }[];
};

export type Sources = {
  generated: string;
  work_areas: SourceWorkArea[];
  measures: SourceMeasure[];
  nof: {
    registry?: number;
    nof?: number;
    nof_held?: number;
    nof_missing?: number;
    scored_metrics?: number;
    trusts?: number;
  };
  catchment?: {
    summary: CatchmentSummary;
    meta: CatchmentMeta;
  };
  note: string;
};

export type DirectoryFileRef = {
  type: string;
  slug: string;
  count: number;
  bytes: number;
  path: string;
};

export type DirectoryRegion = {
  name: string;
  slug: string;
  count: number;
  files: DirectoryFileRef[];
};

export type DirectoryIndex = {
  generated: string;
  total: number;
  open: number;
  with_location: number;
  rated: number;
  unrated: number;
  rating_records: number;
  unrated_note: string;
  with_imd?: number;
  without_imd?: number;
  no_postcode?: number;
  no_location?: number;
  cqc_records?: number;
  cqc_unrated?: number;
  cqc_blank_overall?: number;
  ods_only_unrated?: number;
  with_location_note?: string;
  imd_note?: string;
  regions: DirectoryRegion[];
  types: { type: string; count: number }[];
  sectors: { sector: string; count: number }[];
  ratings: { rating: string; count: number }[];
  note: string;
  source: string;
  licence: string;
  bytes: number;
  largest_file_bytes: number;
};

/** [id, name, postcode, region, type, parent trust code] */
export type BriefingLine = {
  text: string;
  link: string;
  action: string;
};

export type PageBriefingData = {
  scope: string;
  period: string;
  bullets: BriefingLine[];
};

export type BriefingsPayload = {
  generated: string | null;
  method: string;
  pages: Record<string, { scopes: Record<string, PageBriefingData> }>;
};

export type ChoiceOption = {
  id: string;
  sector: 'nhs' | 'independent';
  provider_code: string;
  provider_name: string;
  site_name: string;
  provider_type: string;
  rankable: boolean;
  postcode: string | null;
  lat: number;
  lon: number;
  region: string | null;
  rtt_18_weeks: number | null;
  rtt_period: string | null;
  diagnostics_6_weeks: number | null;
  diagnostics_period: string | null;
  median_wait_weeks: number | null;
  weeks_source: string | null;
  measure_note: string | null;
  source: string;
};

export type ChoicesPayload = {
  generated: string | null;
  method: string;
  rule: string;
  source: Record<string, string>;
  period: Record<string, string>;
  limits: string[];
  counts: {
    options: number;
    nhs_sites: number;
    independent_providers: number;
    measured_options: number;
    independent_measured: number;
    independent_without_measures: number;
  };
  options: ChoiceOption[];
};

export type ScopeSearchRow = [
  number,
  string,
  string | null,
  string | null,
  string,
  string | null,
];

export type DirectoryFile = {
  fields: string[];
  rows: (string | number | null | Rating)[][];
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
  year_ago?: number | null;
  yoy?: number | null;
  direction: string;
  period: string | null;
  spc?: Spc | null;
  forecast?: Forecast | null;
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
  checked?: GlanceChecked;
};

export type GlanceChecked = {
  date: string;
  period?: string;
  source?: string;
  source_url?: string;
  note?: string;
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
  category?: string;
  england?: number | null;
  period?: string | null;
  higher_is_better?: boolean;
};

export type AdditionalStandard = {
  key: string;
  label: string;
  unit: string;
  threshold: number | null;
  threshold_text: string;
  peer_group: string;
  period: string;
  england: number | null;
  higher_is_better: boolean;
  source: string;
  rows: { code: string; name: string; value: number; period: string }[];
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
  icb?: string | null;
  icb_name?: string | null;
  code: string;
  name: string;
  rating: string | null;
  type: string;
  provider_type?: string | null;
  provider_type_label?: string | null;
  provider_subtype?: string | null;
  town: string | null;
  postcode: string | null;
  lat: number | null;
  lon: number | null;
  region: string | null;
  ae_4h?: number | null;
  site_count?: number;
};

export type TrustSite = {
  id: number;
  code: string;
  name: string;
  type: 'hospital' | 'clinic' | 'mental_health' | 'community' | 'other';
  type_label: string;
  address: string[];
  town: string | null;
  postcode: string | null;
  cqc_matched: boolean;
  rating: string | null;
  rating_date: string | null;
  cqc_url: string | null;
  shared: boolean;
  other_trusts: string[];
};

export type TrustSiteSource = {
  label: string;
  url: string;
  refreshed: string | null;
  note: string;
};

export type SiteSummary = {
  trusts?: number;
  trusts_with_sites?: number;
  total_sites?: number;
  cqc_matched?: number;
  cqc_match_rate?: number;
  label?: string;
  url?: string;
  refreshed?: string | null;
  note?: string;
};

export type SiteIndex = {
  generated: string;
  checked?: GlanceChecked;
  trust_count: number;
  first_period: string;
  last_period: string;
  measures: SiteMeasure[];
  standards: StandardRule[];
  standard_additions?: AdditionalStandard[];
  sites?: SiteSummary;
  coverage: { parsed_areas: number; total_areas: number; note: string };
  datasets: DatasetMeta[];
  movers: MoverGroup[];
  trusts: TrustSummary[];
  funnels?: Funnel[];
  flow?: Flow;
  pressure?: Pressure;
  elective?: Elective;
  systems?: Systems;
  freshness?: FreshnessRow[];
  watch?: Watch;
  scatter?: Scatter;
  provider_types?: ProviderTypeCoverage;
  verification?: VerificationPayload;
  crosswalk?: Crosswalk;
  group_models?: GroupModels;
};

export type GroupModels = {
  status: 'not_built';
  checked: string;
  title: string;
  reason: string;
  rule: string;
  sources: { label: string; url: string }[];
  examples: string[];
};

export type ProviderTypeCounts = {
  acute: number;
  specialist: number;
  mental_health_community: number;
  ambulance: number;
};

export type ProviderTypeMeasure = {
  key: string;
  label: string;
  unit: string;
};

export type ProviderTypeCoverage = {
  source: string;
  source_urls: string[];
  quarter: string;
  note: string;
  universe: number;
  counts: ProviderTypeCounts;
  labels: Record<string, string>;
  measures: Record<string, ProviderTypeMeasure[]>;
  no_measures: {
    code: string;
    name: string;
    provider_type: string | null;
    provider_type_label: string;
  }[];
};

export type VerificationClaim = {
  id: number;
  claim: string;
  status: 'confirmed' | 'confirmed_with_caveat' | 'future_decision' | 'unverified';
  status_label: string;
  finding: string;
  sources: { label: string; url: string }[];
};

export type VerificationPayload = {
  checked: string;
  note: string;
  claims: VerificationClaim[];
  counts: { all: number; confirmed: number; unverified: number };
  unverified: { id: number; claim: string; finding: string }[];
};

export type CrosswalkSeries = {
  level: string;
  label: string;
  status: string;
  note: string;
  before?: string;
  after?: string;
};

export type Crosswalk = {
  boundary: string;
  status: string;
  note: string;
  source: string;
  source_url: string;
  series: CrosswalkSeries[];
  future: {
    date: string;
    status: string;
    label: string;
    message: string;
    icbs: string[];
    source_url: string;
  };
};

export type TrustPoint = [string, number];

export type TargetPath = {
  period: string;
  value: number;
  standard: number;
  need: number;
  rate: number | null;
  months: number | null;
  months_text: string | null;
  monthly_needed: number;
  status: 'met' | 'improving' | 'no improvement' | 'getting worse' | 'not enough months';
  method: string;
};

export type TrustMeasure = {
  key: string;
  label: string;
  short: string;
  unit: string;
  higher_is_better: boolean;
  standard: number | null;
  standard_label?: string | null;
  values: TrustPoint[];
  latest: number | null;
  previous?: number | null;
  change: number | null;
  year_ago?: number | null;
  yoy?: number | null;
  direction: 'improving' | 'worsening' | 'flat' | 'no comparison';
  note?: string | null;
  path?: TargetPath | null;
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
  path?: TargetPath | null;
};

export type CatchmentEthnicity = {
  counts: Record<string, number>;
  percentages: Record<string, number>;
};

export type CatchmentMeta = {
  source: string;
  file: string;
  ons_source: string;
  licence: string;
  licence_url: string;
  method: string;
  core_method: string;
  catchment_year: string;
  population_year: string;
  hes_years: string;
  geography: string;
  msoa_count: number;
  msoa_matched: number;
  msoa_population: number;
  msoa_population_matched: number;
  population_coverage: number | null;
  published: string;
  updated: string;
  notes: string;
  imd?: {
    imd_source: string;
    imd_file: string;
    imd_release: string;
    lookup_source: string;
    ons_source: string;
    method?: string;
    profile_count?: number;
  };
};

export type CatchmentSummary = {
  universe: number;
  available: number;
  meaningful: number;
  not_available: number;
  below_95: number;
  core_trusts: number;
  msoa_match_rate: number | null;
  tertiary: number;
  deprivation_profiles?: number;
  deprivation_of?: number;
};

export type DeprivationProfile = {
  score: number;
  rank: number;
  of: number;
  share_20: number;
  population: number;
  msoa: number;
  provider_type: string;
  provider_type_label: string;
  type_median: number;
  vs_type: number;
};

export type LocalCapacityGroup = {
  label: string;
  n: number;
  median: number | null;
};

export type LocalCapacityTestMetric = {
  label: string;
  unit: string;
  groups: Record<'back-door block' | 'front-door pressure', LocalCapacityGroup>;
  test: {
    test: string;
    u: number | null;
    z: number | null;
    p: number | null;
    n1: number;
    n2: number;
  };
  difference: boolean;
  direction: 'higher' | 'lower';
  conclusion: string;
  sentence: string;
};

export type LocalCapacityTest = {
  groups: Record<'back-door block' | 'front-door pressure', { label: string; n: number }>;
  metrics: Record<'care_home_beds' | 'gp_practices', LocalCapacityTestMetric>;
  summary: string;
  caveats: string[];
  rule: string;
};

export type LocalCapacity = {
  code: string;
  name: string;
  provider_type: string;
  provider_type_label: string;
  flow_label: string | null;
  core_msoa: number;
  msoa_matched: number;
  population: number;
  population_75_plus: number;
  gp_practices: number;
  gp_practices_list_inside: number | null;
  care_homes_nursing: number;
  care_homes_residential: number;
  care_homes_total: number;
  care_home_beds: number;
  community_sites: number;
  gp_practices_per_100000: number | null;
  care_home_beds_per_1000_75plus: number | null;
  gp_practices_peer_median: number | null;
  gp_practices_vs_peer: number | null;
  care_home_beds_peer_median: number | null;
  care_home_beds_vs_peer: number | null;
  insight: string;
};

export type LocalCapacitySource = {
  label: string;
  url: string;
  page?: string;
  fetched: string;
  period: string;
  field: string;
};

export type CapacityPayload = {
  meta: {
    version: string;
    built: string;
    core_method: string;
    geography: string;
    method: string;
    sources: Record<string, LocalCapacitySource>;
    summary: {
      trusts: number;
      gp_practices: number;
      care_homes: number;
      care_homes_nursing: number;
      care_homes_residential: number;
      care_home_beds: number;
      community_sites: number;
      population: number;
      population_75_plus: number;
      core_msoa: number;
      matched_msoa: number;
      provider_postcodes: Record<string, { total: number; matched: number }>;
      care_home_beds_missing: number;
    };
    limits: string[];
  };
  test: LocalCapacityTest;
  peer_medians: Record<
    string,
    {
      label: string;
      n: number;
      care_home_beds: number | null;
      gp_practices: number | null;
    }
  >;
  trusts: LocalCapacity[];
};

export type TrustCatchment = {
  available: boolean;
  meaningful: boolean;
  reason: string | null;
  year?: string;
  population?: number;
  population_2023?: number;
  core_population?: number;
  core_share?: number | null;
  core_msoa?: number;
  msoa_count?: number;
  msoa_matched?: number;
  match_rate?: number | null;
  below_95?: boolean;
  imd?: { score: number; rank: number } | null;
  deprivation?: DeprivationProfile | null;
  ethnicity?: CatchmentEthnicity | null;
  core_ethnicity?: CatchmentEthnicity | null;
  local_capacity?: LocalCapacity | null;
};

export type CatchmentTrust = TrustCatchment & {
  code: string;
  name: string;
  provider_type?: string | null;
};

export type Catchments = {
  meta: CatchmentMeta;
  summary: CatchmentSummary;
  capacity?: { summary: CapacityPayload['meta']['summary']; test: LocalCapacityTest; page: string };
  trusts: CatchmentTrust[];
};

export type TrustDetail = {
  code: string;
  name: string;
  type: string;
  provider_type?: string | null;
  provider_type_label?: string | null;
  provider_subtype?: string | null;
  provider_type_source?: string | null;
  provider_type_source_urls?: string[];
  provider_type_quarter?: string | null;
  has_published_measures?: boolean;
  no_measures_note?: string | null;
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
  system?: { icb: string | null; icb_name: string | null; region: string | null };
  cost?: CostEstimate | null;
  sites?: TrustSite[];
  site_summary?: { count: number; cqc_matched: number };
  site_source?: TrustSiteSource;
  catchment?: TrustCatchment;
  flow_chain?: FlowChainTrust | null;
  local_capacity?: LocalCapacity | null;
  core20_preterm?: Core20PretermValue | null;
  not_held?: { key: string; label: string; why: string }[];
  finance?: FinanceTrust | null;
};

export type FlowChainStage =
  | 'handover'
  | 'ae_12h'
  | 'occupancy'
  | 'nctr';

export type FlowChainTrust = {
  code: string;
  name: string;
  provider_type: string;
  provider_type_label: string;
  period?: string;
  status: 'ok' | 'incomplete';
  missing?: FlowChainStage[];
  raw: {
    handover_hours: number | null;
    handovers: number | null;
    ae_12h: number | null;
    attendances: number | null;
    occupancy: number | null;
    nctr_bed_days: number | null;
    beds_occupied: number | null;
  };
  rate?: Record<FlowChainStage, number>;
  deltas?: Record<FlowChainStage, number>;
  breaches?: FlowChainStage[];
  first_breach?: FlowChainStage | null;
  label: 'front-door pressure' | 'back-door block' | 'whole-path' | 'no breach' | 'incomplete';
};

export type FlowChain = {
  meta: {
    period: string;
    period_label: string;
    rule: string;
    not_score: string;
    missing_note: string;
    medians: Record<string, Record<FlowChainStage, number>>;
    counts: Record<string, number>;
    universe: number;
  };
  trusts: FlowChainTrust[];
};

export type Core20PretermValue = {
  rate_per_1000: number;
  numerator: number;
  denominator: number;
  period: string;
  name: string;
};

export type PopulationFlow = {
  meta: { version: string; built: string; imd: Record<string, unknown> };
  deprivation: Record<string, DeprivationProfile>;
  flowchain: FlowChain;
  core20: {
    preterm: {
      available: boolean;
      level: string;
      period: string;
      source: string;
      source_url: string;
      values: Record<string, Core20PretermValue>;
      england_rate_per_1000: number;
      england_numerator: number;
      england_denominator: number;
    };
    elements: {
      key: string;
      label: string;
      available: boolean;
      level: string;
      why: string;
    }[];
  };
  standards: {
    dm01: {
      key: string;
      label: string;
      unit: string;
      threshold: number;
      threshold_text: string;
      period: string;
      england: number | null;
      category: string;
      tests: string[];
      rows: { code: string; name: string; value: number; period: string }[];
    };
    additional: AdditionalStandard[];
  };
  nctr: {
    period: string;
    rows: { code: string; name: string; bed_days: number; share_occupied: number; beds_occupied: number }[];
    england: { bed_days: number; share_occupied: number; beds_occupied: number };
    source: string;
    note: string;
  };
  handover: {
    period: string;
    concentration: {
      total_hours: number;
      trusts: number;
      top10_hours: number;
      top10_share: number;
      half_trusts: number;
      half_share_of_trusts: number;
      top: { code: string; name: string; hours: number; handovers: number }[];
    };
    source: string;
  };
  corridor: {
    period: string;
    rows: { code: string; name: string; ed: number | null; beds: number | null }[];
    source: string;
    temporary: string;
  };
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
  provider_type?: string | null;
  provider_type_label?: string | null;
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
  trusts: {
    code: string;
    name: string;
    score: number;
    max: number;
    ranked: number;
    of?: number;
    provider_type?: string | null;
    provider_type_label?: string | null;
    icb?: string | null;
    icb_name?: string | null;
    region?: string | null;
  }[];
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
  z?: number;
  bands?: Record<'spiegelhalter' | 'winsorised' | 'poisson' | 'quasi' | 'random', string>;
  p_value?: number;
  q_value?: number;
  bh_survives?: boolean;
  estimator_sensitive?: boolean;
  provider_type?: string | null;
  provider_type_label?: string | null;
  rank?: number;
  rank_low?: number;
  rank_high?: number;
  rank_stability?: 'stable' | 'moderate' | 'wide';
};

export type FunnelEstimator = {
  key: string;
  label: string;
  description: string;
  multiplier?: number;
  source: string;
};

export type Funnel = {
  key: string;
  label: string;
  unit: string;
  higher_is_better: boolean;
  provider_type?: string | null;
  provider_type_label?: string | null;
  other_type_excluded?: number;
  average: number;
  z: number[];
  points: FunnelPoint[];
  outside_2sd?: number;
  outside_3sd?: number;
  outside_95?: number;
  outside_998?: number;
  estimator_sensitive?: number;
  dispersion?: Record<'spiegelhalter' | 'winsorised' | 'poisson' | 'quasi' | 'random_tau', number>;
  dispersion_models?: { key: 'poisson' | 'quasi' | 'random'; label: string; description: string }[];
  default_dispersion?: 'poisson' | 'quasi' | 'random';
  model_counts?: Record<'poisson' | 'quasi' | 'random', { outside_2sd: number; outside_3sd: number }>;
  multiple_testing?: MultipleTesting;
  empty_note?: string | null;
  estimators?: FunnelEstimator[];
  rank_bands?: { seed: number | null; replicates: number | null };
  spread_note?: string | null;
  denominator_label: string;
  note: string;
};

/* ---------- Stage 2: signal charts ---------- */

export type SignalRuleSet = {
  key: 'mdc' | 'anhoj' | 'ihi';
  label: string;
  short: string;
  description: string;
  screening: number;
  source: string;
  source_label: string;
};

export type SignalEstimator = FunnelEstimator & {
  key: 'spiegelhalter' | 'winsorised';
};

export type SignalFlag = {
  index: number;
  period: string;
  kind: string;
  text: string;
  rule: string;
};

export type SignalMethod = {
  label: string;
  description: string;
  source: string;
  centre: number;
  sigma_z: number;
  screened: number;
  limits: { period: string; ucl: number; lcl: number }[];
  flags: SignalFlag[];
  signal_count: number;
  signal_events: number;
};

export type SignalMeasure = {
  key: string;
  label: string;
  unit: string;
  higher_is_better: boolean;
  standard: number | null;
  method: string | null;
  method_label?: string;
  available: boolean;
  why_not: string | null;
  centre?: number;
  sigma?: number;
  sigma_z?: number;
  screened?: number;
  points: { period: string; value: number; denominator: number | null }[];
  methods: Record<'mdc' | 'anhoj' | 'ihi', SignalMethod>;
  signal_counts: Record<string, number>;
  gaps: { after: string; before: string; months_missing: number }[];
  caveat: string;
  note: string;
  latest_test?: {
    method: string;
    tests: number;
    q_threshold: number;
    p_value: number;
    q_value: number;
    survives: boolean;
    uncorrected_flags: number;
    corrected_flags: number;
  };
};

export type TrustSignals = {
  code: string;
  name: string;
  provider_type?: string | null;
  provider_type_label?: string | null;
  peer_group_note?: string;
  generated: string;
  measures: SignalMeasure[];
  note: string;
};

export type SignalIndexMeasure = {
  key: string;
  label: string;
  unit: string;
  method: string | null;
  denominator_label: string;
  has_denominator: boolean;
  charted_trusts: number;
  no_data_trusts: number;
  too_few_trusts: number;
  gapped_trusts: number;
  signal_counts: Record<'mdc' | 'anhoj' | 'ihi', number>;
  estimator_sensitive: number;
  funnel_trusts: number;
  source: string;
  caveat: string;
};

export type MultipleTesting = {
  method: string;
  description?: string;
  tests: number;
  q_threshold: number;
  uncorrected_flags: number;
  corrected_flags: number;
  lost_flags: number;
};

export type SiteSuppression = {
  threshold: number;
  rule: string;
  status: string;
  measured_sites: number;
  suppressed_sites: number;
  shown_sites: number;
  note: string;
};

export type SignalIndex = {
  generated: string;
  seed: number;
  replicates: number;
  min_points: number;
  note: string;
  caveat: string;
  rule_sets: SignalRuleSet[];
  estimators: SignalEstimator[];
  measures: SignalIndexMeasure[];
  estimator_sensitive: number;
  estimator_sensitive_trusts: number;
  multiple_testing?: MultipleTesting;
  site_suppression?: SiteSuppression;
  dispersion_models?: { key: 'poisson' | 'quasi' | 'random'; label: string; description: string }[];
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

export type ForecastPoint = {
  period: string;
  value: number;
  low: number | null;
  high: number | null;
};

export type Forecast = {
  points: ForecastPoint[];
  method: string;
};

export type CostEstimate = {
  bed_days: number;
  rate: number;
  cost: number;
  source: string;
  note: string;
  nao?: NaoContext;
};

export type SystemMeasure = {
  key: string;
  label: string;
  unit: string;
  higher_is_better: boolean;
  value: number | null;
  period?: string | null;
  previous?: number | null;
  change?: number | null;
  year_ago?: number | null;
  yoy?: number | null;
  trusts_reporting: number;
  best?: number;
  best_code?: string;
  best_name?: string;
  worst?: number;
  worst_code?: string;
  worst_name?: string;
};

export type SystemSummary = {
  code: string;
  name: string;
  region?: string | null;
  trust_count: number;
  measures: SystemMeasure[];
  pressure: number | null;
  pressure_max: number;
  ranked: number;
  statute?: boolean;
  management_only?: boolean;
  members?: { code: string; name: string }[];
};

export type DelayedCost = {
  period: string | null;
  bed_days: number;
  cost: number;
  rate: number;
  source: string;
  note: string;
  nao: NaoContext;
};

export type NaoContext = {
  bed_days: number;
  share_of_bed_days: number;
  period: string;
  cost: number;
  cost_period: string;
  april_cost: number;
  source: string;
  url: string;
  note: string;
};

export type OversightRow = {
  id: string;
  measure: string | null;
  label: string;
  official: string;
  level: string;
};

export type Systems = {
  period: string | null;
  icbs: SystemSummary[];
  regions: SystemSummary[];
  clusters?: SystemSummary[];
  cluster_source?: string;
  cluster_source_url?: string;
  cluster_note?: string;
  crosswalk?: Crosswalk;
  unmapped: { code: string; name: string; why: string }[];
  mapping_source: string;
  mapping_fetched: string;
  note: string;
  nao: NaoContext;
  cost_per_bed_day: number;
  cost_source: string;
  oversight: OversightRow[];
  oversight_source: string;
  oversight_url: string;
  no_oversight: string[];
  delayed?: DelayedCost;
  england?: SystemMeasure[];
};

export type WatchMeasure = {
  key: string;
  label: string;
  short: string;
  unit: string;
  higher_is_better: boolean;
  value: number;
  national: number;
  period: string | null;
  gap: number;
  line: string;
};

export type WatchTrust = {
  code: string;
  name: string;
  region: string | null;
  icb: string | null;
  icb_name: string | null;
  worse: number;
  compared: number;
  pressure: number | null;
  ranked: number;
  worst: WatchMeasure[];
};

export type Watch = {
  period: string | null;
  measures: Omit<WatchMeasure, 'value' | 'national' | 'gap' | 'line' | 'period'>[];
  trusts: WatchTrust[];
  top: WatchTrust[];
  note: string;
};

export type ScatterPoint = { code: string; name: string; x: number; y: number };

export type ScatterPair = {
  key: string;
  title: string;
  x_key: string;
  x_label: string;
  y_key: string;
  y_label: string;
  points: ScatterPoint[];
  r: number | null;
  strength: 'strong' | 'moderate' | 'weak' | null;
  sentence: string;
};

export type Scatter = {
  period: string | null;
  pairs: ScatterPair[];
  note: string;
};

export type SystemTrust = {
  code: string;
  name: string;
  provider_type?: string | null;
  provider_type_label?: string | null;
  region: string | null;
  icb: string | null;
  measures: Record<string, number | null>;
  pressure: TrustPressure | null;
};

export type SystemDetail = SystemSummary & {
  kind: 'icb' | 'region';
  of: number;
  trusts: SystemTrust[];
  note: string;
};

export type FreshnessRow = {
  key: string;
  label: string;
  latest: string;
  first: string;
  months: number;
  cadence: string;
  expected_period: string;
  expected: string;
  days_since: number;
  stale: boolean;
  rule: string;
  source_url: string;
};

export type GapFreshnessPayload = {
  schema: string;
  generated: string;
  note: string;
  rows: (FreshnessRow & { file?: string; note?: string })[];
};

export type Districts = {
  districts: Record<string, [number, number]>;
};

export type NoFBoundary = {
  mean: number;
  sd: number;
  lower: number;
  upper: number;
  lower_clipped: boolean;
  n: number;
  method: string;
  source: string;
  source_url: string;
};

export type NoFBand = { min: number | null; score: number; text: string };

export type NoFRule = {
  type?: 'target_spread' | 'banded' | 'floor_spread' | 'even_spread';
  label: string;
  description?: string;
  standard?: number;
  higher_is_better?: boolean;
  floor?: number;
  best?: number;
  worst?: number;
  bands?: NoFBand[];
  source: string;
  source_url: string;
};

export type NoFMetric = {
  id: string;
  nof: boolean;
  key: string;
  label: string;
  unit: string;
  domain: string;
  axis: 'scoring' | 'contextual';
  held: boolean;
  applies_to: string;
  data_key: string | null;
  source: string;
  source_url: string;
  cadence: string;
  rule: NoFRule | null;
  boundary: NoFBoundary | null;
  missing_reason?: string;
  boundary_note?: string;
  held_note?: string | null;
  contextual_reason?: string | null;
};

export type NoFDomainDefinition = { key: string; label: string; description: string };

export type NoFCoverage = {
  registry: number;
  nof: number;
  local: number;
  scoring: number;
  contextual: number;
  nof_held: number;
  nof_missing: number;
  scored_metrics: number;
  with_rule: number;
  with_boundary: number;
  trusts_scored: number;
  trusts: number;
};

export type NoFTrustSummary = {
  code: string;
  name: string;
  average: number | null;
  segment: number | null;
  scored_metrics: number;
  near_boundary: boolean;
};

export type NoFGap = {
  id: string;
  label: string;
  domain: string;
  axis: string;
  nof: boolean;
  reason: string;
};

export type NoFIndex = {
  generated: string;
  year: string;
  standard_year: string;
  principle: string;
  domains: NoFDomainDefinition[];
  rules: Record<string, NoFRule>;
  metrics: NoFMetric[];
  coverage: NoFCoverage;
  boundaries: {
    average_mean: number;
    average_sd: number;
    thresholds: { segment: number; below?: number; from?: number; to?: number; above?: number }[];
    method: string;
    source: string;
    source_url: string;
  };
  financial_override: {
    applied: boolean;
    cap: number;
    data_held: boolean;
    tests: string[];
    rule: string;
    source: string;
    source_url: string;
  };
  gaps: NoFGap[];
  trusts: NoFTrustSummary[];
};

export type NoFScoreRow = {
  id: string;
  label: string;
  value: number;
  period: string | null;
  unit: string;
  domain: string;
  score: number;
  rule: string;
  rule_type: string;
  standard: number | null;
  nof: boolean;
  boundary: NoFBoundary | null;
  distance_to_boundary: number | null;
  boundary_note?: string;
};

export type NoFContextRow = {
  id: string;
  label: string;
  value: number;
  period: string | null;
  unit: string;
  domain: string;
  reason: string;
  nof: boolean;
};

export type NoFDomainScore = {
  key: string;
  label: string;
  score: number | null;
  count: number;
  local_count: number;
  metrics: NoFScoreRow[];
};

export type NoFMover = { id: string; label: string; why: string };

export type NoFTrust = {
  code: string;
  name: string;
  average: number | null;
  segment: number | null;
  unadjusted_segment: number | null;
  computed_segment?: number | null;
  published_segment?: number | null;
  published_unadjusted_segment?: number | null;
  capped: boolean;
  scored_metrics: number;
  nearest_boundary: { value: number; distance: number } | null;
  could_move: NoFMover[];
  domain_scores: NoFDomainScore[];
  contextual: NoFContextRow[];
  financial_override: {
    applied: boolean;
    cap: number;
    data_held: boolean;
    trigger?: string | null;
    period?: string | null;
    source?: string | null;
    source_url?: string | null;
    fetched?: string | null;
    reason: string;
  };
};

/* ---------- NHS England published NOF quarterly CSV extract ---------- */

export type NoFPublishedSource = {
  id: string;
  quarter: string;
  quarter_label: string;
  kind: 'data' | 'league';
  provider_type: string;
  provider_type_label: string;
  published: string;
  metadata_url: string;
  url: string;
  filename: string;
  sha256: string;
  bytes: number;
  rows_total: number;
  rows_for_quarter: number;
  retrieved: string;
};

export type NoFPublishedRule = {
  text: string;
  year: string;
  spec_code: string;
  source: string;
  source_url: string;
};

export type NoFPublishedMetricKind = 'base' | 'score' | 'domain' | 'summary';

export type NoFPublishedMetric = {
  code: string;
  kind: NoFPublishedMetricKind;
  description: string;
  domain: string;
  sub_domain: string | null;
  units: string | null;
  quarters: string[];
  published_in_q2: boolean;
  published_in_2026_27: boolean;
  base_code: string | null;
  score_code: string | null;
  trust_types: string[];
  rule: NoFPublishedRule | null;
  domain_key?: string;
  domain_role?: string;
  domain_year?: string;
  summary_key?: string;
};

export type NoFPublishedDomainDef = {
  key: string;
  label: string;
  score_code: string;
  segment_code: string;
  year: string;
};

export type NoFPublishedQuarterSummary = {
  quarter: string;
  label: string;
  published: string;
  metadata_url: string;
  providers: number;
  segments: Record<string, number>;
  by_type: Record<string, { total: number; segments: Record<string, number> }>;
};

export type NoFPublishedMovement = {
  from_segment: number;
  to_segment: number;
  segment_change: number;
  direction: 'improved' | 'worsened' | 'unchanged';
  from_average: number | null;
  to_average: number | null;
  average_change: number | null;
  from_rank: number | null;
  to_rank: number | null;
};

export type NoFPublishedProviderMeta = {
  code: string;
  name: string;
  type: string;
  type_label: string;
  published_trust_type: string;
  published_trust_subtype: string | null;
  region: string | null;
  icb: string | null;
  icb_name: string | null;
  icb_source: string | null;
  icb_source_label: string | null;
  icb_source_url: string | null;
  icb_source_sha256: string | null;
  icb_source_fetched: string | null;
  location_source: string | null;
  location_source_label: string | null;
  postcode: string | null;
  town: string | null;
  lat: number | null;
  lon: number | null;
  latest_quarter: string;
  latest_label: string;
  in_latest: boolean;
  segment: number | null;
  average: number | null;
  rank: number | null;
  likely_range: string | null;
  likely_range_of_rank: string | null;
  deficit: boolean | null;
  unadjusted_segment: number | null;
  override: boolean | null;
  q1_to_q2: NoFPublishedMovement | null;
};

export type NoFPublishedMover = {
  code: string;
  name: string;
  type: string;
  region: string;
  from_segment: number;
  to_segment: number;
  from_average: number | null;
  to_average: number | null;
  average_change: number | null;
  from_rank: number | null;
  to_rank: number | null;
  from_q: string;
  to_q: string;
};

export type NoFPublishedMovers = {
  improved: NoFPublishedMover[];
  worsened: NoFPublishedMover[];
  unchanged: number;
  moved: number;
  new: string[];
  not_in_latest: string[];
};

export type NoFPublishedThresholds = {
  current: {
    year: string;
    label: string;
    method: string;
    source: string;
    source_url: string;
    published: string;
    segments: { segment: number; rule: string; lower: number | null; upper: number | null }[];
    financial_override: string;
    observed_q2_ranges: Record<string, { min: number; max: number; count: number }>;
    note: string;
  };
  prior: {
    year: string;
    label: string;
    method: string;
    source: string;
    source_url: string;
    published: string;
    segments: { segment: number; rule: string; lower: number | null; upper: number | null }[];
  };
  technical_specification: {
    latest_year: string;
    title: string;
    url: string;
    published: string;
    last_updated: string;
    reference: string;
    note: string;
  };
};

export type NoFPublishedDataQuality = {
  generated: string;
  source_of_truth: string;
  current_quarter: string;
  current_published: string;
  checks: string[];
  restatement_check: {
    description: string;
    compared: number;
    different: number;
    max_abs_diff: number;
    rows_only_in_q1_file: number;
    rows_only_in_q2_file: number;
    examples: { code: string; metric_id: string; q1_file: number; q2_file_q1_row: number }[];
  };
  atlas_vs_published_providers: {
    atlas_providers: number;
    published_in_any_quarter: number;
    published_in_q2: number;
    published_2025_26_not_in_atlas: string[];
    atlas_not_in_any_published_league: string[];
    missing_from_latest: string[];
  };
  unmapped_codes: string[];
  no_icb_codes: string[];
  icb_fallback_codes: string[];
  icb_source_counts: Record<string, number>;
  notes: string[];
};

export type NoFPublishedCounts = {
  quarters: number;
  first_quarter: string;
  current_quarter: string;
  current_providers: number;
  previous_providers: number;
  atlas_providers: number;
  atlas_providers_with_any_published_quarter: number;
  published_metric_codes: number;
  individual_metric_codes: number;
  base_metric_codes: number;
  score_codes: number;
  domain_codes: number;
  summary_codes: number;
  current_base_metrics: number;
  current_score_codes: number;
  current_metric_rows_total: number;
};

export type NoFPublishedIcbMappingEntry = {
  code: string;
  name: string;
  atlas_name: string;
  icb: string;
  icb_name: string;
  postcode: string | null;
  town: string | null;
  address: string[];
  open_date: string | null;
  region_code: string | null;
  gor_code: string | null;
    lat: number | null;
  lon: number | null;
  coordinates_source?: {
    name: string;
    url: string;
    service: string;
    field: string;
  };
};
export type NoFPublishedIcbMapping = {
  generated: string;
  purpose: string;
  trusts_without_icb_in_atlas: string[];
  source: {
    name: string;
    publisher: string;
    url: string;
    report: string;
    catalogue_url: string;
    legacy_page_url: string;
    fetched: string;
    retrieved: string;
    sha256: string;
    bytes: number;
    raw_file: string;
    licence: string;
    columns: Record<string, string>;
    note: string;
  };
  atlas_directory_source: {
    name: string;
    url: string;
    note: string;
  };
  coordinates_source?: {
    name: string;
    url: string;
    method: string;
    fetched: string;
  };
  mapping: Record<string, NoFPublishedIcbMappingEntry>;
  not_mapped: { code: string; name: string; reason: string }[];
  notes: string[];
};

export type NoFPublishedIndex = {
  generated: string;
  source: {
    name: string;
    metadata_url: string;
    methodology_url: string;
    technical_specification_2025_26_url: string;
    atlas_directory_source_url: string;
    icb_mapping_file: string;
    published: string;
    licence: string;
    note: string;
  };
  quarters: NoFPublishedQuarterSummary[];
  counts: NoFPublishedCounts;
  domains: { current: NoFPublishedDomainDef[]; prior: NoFPublishedDomainDef[] };
  thresholds: NoFPublishedThresholds;
  metrics: NoFPublishedMetric[];
  providers: NoFPublishedProviderMeta[];
  movers: NoFPublishedMovers;
  data_quality: NoFPublishedDataQuality;
  icb_mapping: NoFPublishedIcbMapping | null;
  sources: NoFPublishedSource[];
};

export type NoFPublishedOverallRow = {
  code: string;
  rank: number | null;
  average: number | null;
  segment: number | null;
  likely_range: string | null;
  likely_range_of_rank: string | null;
  deficit: boolean | null;
  unadjusted_segment: number | null;
  override: boolean | null;
};

export type NoFPublishedDomainRow = {
  code: string;
  score: number | null;
  segment: number | null;
  rank: number | null;
  score_code: string;
  segment_code: string;
};

export type NoFPublishedDomainRanking = {
  key: string;
  label: string;
  score_code: string;
  segment_code: string;
  ranked: number;
  providers: number;
  rows: NoFPublishedDomainRow[];
};

export type NoFPublishedMetricRankRow = {
  code: string;
  value: number | null;
  score: number | null;
  rank: number | null;
  median: number | null;
  lower_quartile: number | null;
  upper_quartile: number | null;
};

export type NoFPublishedMetricRanking = {
  key: string;
  score_code: string;
  base_code: string | null;
  description: string;
  score_description: string | null;
  domain: string;
  sub_domain: string | null;
  units: string | null;
  rule: NoFPublishedRule | null;
  has_value: boolean;
  has_value_rank: boolean;
  value_count: number;
  value_rank_count: number;
  score_count: number;
  rows: NoFPublishedMetricRankRow[];
};

export type NoFPublishedRankings = {
  quarter: string;
  label: string;
  published: string;
  metadata_url: string;
  provider_count: number;
  overall: NoFPublishedOverallRow[];
  domains: Record<string, NoFPublishedDomainRanking>;
  metrics: NoFPublishedMetricRanking[];
};

export type NoFPublishedDomainEntry = {
  key: string;
  label: string;
  year: string;
  score: number | null;
  segment: number | null;
  rank: number | null;
  score_code: string;
  segment_code: string;
};

export type NoFPublishedHistoryEntry = {
  quarter: string;
  label: string;
  published: string;
  metadata_url: string;
  league_source_url: string;
  name: string;
  trust_type: string;
  trust_subtype: string;
  region: string;
  average: number | null;
  segment: number | null;
  rank: number | null;
  likely_range: string | null;
  likely_range_of_rank: string | null;
  deficit: boolean | null;
  unadjusted_segment: number | null;
  override: boolean | null;
  summary_codes: Record<string, { code: string; value: number | null }>;
  domains: Record<string, NoFPublishedDomainEntry>;
};

export type NoFPublishedMetricValueRow = {
  code: string | null;
  score_code: string | null;
  description: string;
  domain: string;
  sub_domain: string;
  units: string;
  value: number | null;
  score: number | null;
  rank: number | null;
  score_rank: number | null;
  median: number | null;
  lower_quartile: number | null;
  upper_quartile: number | null;
  reporting_date: string | null;
  value_published: boolean;
};

export type NoFPublishedProviderMetricQuarter = {
  quarter: string;
  label: string;
  published: string;
  metadata_url: string;
  rows: NoFPublishedMetricValueRow[];
  value_rows: number;
  score_rows: number;
};

export type NoFPublishedDerivationCheck = {
  metric_id: string;
  reporting_date: string;
  published: number;
  derived: number;
  abs_diff: number;
  tolerance: number;
  matched: boolean;
  source_dataset: string;
};

export type NoFPublishedProvider = {
  code: string;
  name: string;
  type: string;
  type_label: string;
  published_trust_type: string;
  published_trust_subtype: string | null;
  region: string | null;
  icb: string | null;
  icb_name: string | null;
  icb_source: string | null;
  icb_source_label: string | null;
  icb_source_url: string | null;
  icb_source_sha256: string | null;
  icb_source_fetched: string | null;
  location_source: string | null;
  location_source_label: string | null;
  postcode: string | null;
  town: string | null;
  lat: number | null;
  lon: number | null;
  atlas_provider_type: string | null;
  atlas_provider_type_label: string | null;
  latest_quarter: string;
  latest_label: string;
  latest: {
    quarter: string;
    label: string;
    published: string;
    metadata_url: string;
    league_source_url: string;
    average: number | null;
    segment: number | null;
    rank: number | null;
    likely_range: string | null;
    likely_range_of_rank: string | null;
    deficit: boolean | null;
    unadjusted_segment: number | null;
    override: boolean | null;
    domains: Record<string, NoFPublishedDomainEntry>;
  };
  history: NoFPublishedHistoryEntry[];
  name_history: { quarter: string; label: string; name: string }[];
  metrics: Record<string, NoFPublishedProviderMetricQuarter>;
  derivation_check: Record<string, Record<string, NoFPublishedDerivationCheck>>;
  notes: string[];
};

export type NoFPublishedVerificationComparison = {
  rows: number;
  matched: number;
  match_rate: number | null;
  max_abs_diff: number;
  tolerance: number;
  quarters: string[];
  reporting_dates: string[];
  source_datasets: string[];
};

export type NoFPublishedVerificationCategory =
  | 'derived_matched'
  | 'score_rule_unverified'
  | 'summary_transform'
  | 'unbuilt_missing_input'
  | 'unverified_input_or_period';

export type NoFPublishedVerificationMetric = {
  code: string;
  kind: NoFPublishedMetricKind;
  description: string;
  domain: string;
  sub_domain: string | null;
  units: string | null;
  published_in_q2: boolean;
  published_in_2026_27: boolean;
  base_code: string | null;
  score_code: string | null;
  category: NoFPublishedVerificationCategory;
  status_label: string;
  status_note: string;
  reason: string;
  formula: string | null;
  spec_code: string | null;
  spec_year: string | null;
  comparison: NoFPublishedVerificationComparison | null;
};

export type NoFPublishedAtlasMeasure = {
  key: string;
  id: string;
  label: string;
  domain: string;
  applies_to: string;
  axis: string;
  metric_ids: string[];
  status: string;
  reason: string;
};

export type NoFPublishedVerificationSummary = {
  generated_at: string | null;
  method_manual_url: string;
  published_source: string | null;
  derived_source: string | null;
  published_metric_ids_total: number;
  breakdown: {
    base_metric_codes: number;
    score_codes: number;
    domain_codes: number;
    summary_codes: number;
    individual_metric_codes: number;
    domain_summary_codes: number;
  };
  categories: Record<NoFPublishedVerificationCategory, number>;
  category_labels: Record<NoFPublishedVerificationCategory, string>;
  atlas_measures_total: number;
  atlas_measures_derived: number;
  atlas_measures_unverified: number;
  comparison_rows: number;
  matched_rows: number;
  match_rate: number | null;
  max_abs_diff: number | null;
  derived_metric_ids: string[];
  attempted_not_verified: string[];
  notes: string[];
};

export type NoFPublishedDerivedDetail = {
  code: string;
  description: string | null;
  status: string | null;
  formula: string | null;
  numerator: string | null;
  denominator: string | null;
  period_mapping: unknown;
  units: string | null;
  source_dataset: string | null;
  source_dataset_name: string | null;
  tolerance: number | null;
  tolerance_note: string | null;
  compared: number | null;
  matched: number | null;
  match_rate: number | null;
  max_abs_diff: number | null;
  quarters: string[];
  reporting_dates: string[];
  definitional_gaps: unknown;
};

export type NoFPublishedVerification = {
  generated: string;
  pipeline_generated_at: string | null;
  method_manual_url: string;
  summary: NoFPublishedVerificationSummary;
  derived: NoFPublishedDerivedDetail[];
  attempted_not_verified: { code: string; description: string | null; status: string | null; formula: string | null; reason: string }[];
  metrics: NoFPublishedVerificationMetric[];
  atlas_measures: NoFPublishedAtlasMeasure[];
  derivation_gaps: Record<string, unknown>[];
};

/* ---------- Stage 4: tiered exceptions and the data-quality gate ---------- */

export type ExceptionCheckStatus = 'pass' | 'fail' | 'not_required' | 'not_available';

export type ExceptionCheck = {
  key: 'denominator' | 'completeness' | 'coding' | 'estimator';
  label: string;
  status: ExceptionCheckStatus;
  hard: boolean;
  value: string;
  note?: string;
  source: string;
  source_label: string;
};

export type ExceptionGate = {
  status: 'ready' | 'held';
  held_by: string[];
  advisory: string[];
  checks?: ExceptionCheck[];
};

export type ExceptionRow = {
  id: string;
  code: string;
  name: string;
  region: string | null;
  icb: string;
  icb_name: string;
  measure: string;
  label: string;
  unit: string;
  higher_is_better: boolean;
  standard: number | null;
  period: string;
  value: number;
  denominator: number | null;
  expected: { low: number | null; high: number | null; method: string };
  z: Record<'mdc' | 'anhoj' | 'ihi', number | null>;
  rules: Record<'mdc' | 'anhoj' | 'ihi', boolean>;
  rule_count: number;
  agreement: 'agree' | 'disagree';
  direction: 'above' | 'below';
  magnitude: number;
  p_value?: number | null;
  q_value?: number | null;
  bh_survives?: boolean;
  materiality?: {
    gap: number;
    denominator: number | null;
    volume_affected: number;
    volume_unit: string;
    text: string;
    formula: string;
  };
  gate: ExceptionGate;
  signal_url: string;
  detail_url: string;
  source: string;
  charted_trusts?: number | null;
  detail_file?: string;
  position?: number;
};

export type ExceptionScope = {
  code: string;
  name: string;
  region?: string;
  icb?: string;
  icb_name?: string;
  trusts: number;
  exceptions: number;
  held: number;
};

export type ExceptionThreshold = {
  key: 'denominator' | 'completeness' | 'coding' | 'estimator';
  label: string;
  rule: string;
  source: string;
  source_label: string;
  hard: boolean;
};

export type ExceptionCaveat = {
  key: string;
  label: string;
  text: string;
  applies: string;
  source: string;
  source_label: string;
};

export type ExceptionsPayload = {
  generated: string;
  method: string;
  thresholds: ExceptionThreshold[];
  caveats: ExceptionCaveat[];
  sources: Record<string, string>;
  multiple_testing?: MultipleTesting;
  materiality?: { rule: string; ranking: string; score: string };
  summary: {
    trusts: number;
    measures: number;
    rows: number;
    held: number;
    ready: number;
    catchment: {
      universe: number;
      meaningful: number;
      available: number;
      match_rate: number | null;
      below_95: number;
    };
    trusts_with_exceptions: number;
    uncorrected_flags?: number;
    corrected_flags?: number;
    held_by: { check: string; count: number }[];
  };
  defaults: { tier: string; region: string | null; icb: string; trust: string };
  scopes: {
    national: ExceptionScope;
    regions: ExceptionScope[];
    icbs: ExceptionScope[];
    trusts: ExceptionScope[];
  };
  signal_index: { generated: string | null; measures: number; charted_trusts: number };
  rows: ExceptionRow[];
  diagnosis_file: string;
  detail_dir: string;
};

export type ExceptionSummary = {
  generated: string;
  summary: ExceptionsPayload['summary'];
  national: ExceptionScope;
  icbs: number;
  regions: number;
  detail_dir: string;
};

export type ExceptionTrustDetail = {
  code: string;
  name: string;
  region: string | null;
  icb: string;
  icb_name: string;
  generated: string;
  rows: ExceptionRow[];
  summary: { rows: number; held: number; ready: number };
  thresholds: ExceptionThreshold[];
  caveats: ExceptionCaveat[];
  sources: Record<string, string>;
  method: string;
  multiple_testing?: MultipleTesting;
  materiality?: { rule: string; ranking: string; score: string };
};

export type DiagnosisGroup = {
  group: string;
  patients: number;
  within_standard: number;
  share: number | null;
};

export type DiagnosisTrust = {
  code: string;
  name: string;
  period: string;
  groups: DiagnosisGroup[];
};

export type DiagnosisPayload = {
  generated: string;
  standard: string;
  source: string;
  source_label: string;
  note: string;
  trusts: Record<string, DiagnosisTrust>;
};

/* ---------- Stage 4, part two: coupling and escalation ---------- */

export type CouplingPoint = {
  code: string;
  name: string;
  x: number;
  y: number;
};

export type CouplingLag = {
  lag: number;
  period: string | null;
  outcome_period: string | null;
  common_months: number;
  n: number;
  r: number | null;
  points: CouplingPoint[];
};

export type CouplingPair = {
  key: string;
  group: string;
  title: string;
  x_key: string;
  x_label: string;
  x_unit: string;
  y_key: string;
  y_label: string;
  y_unit: string;
  x_source: string;
  x_source_label: string;
  y_source: string;
  y_source_label: string;
  common_months: number;
  max_trusts: number;
  withheld: boolean;
  withheld_reason: string;
  lags: CouplingLag[];
};

export type CouplingSummary = {
  generated: string;
  summary: {
    pairs: number;
    shown: number;
    withheld: number;
    trusts: number;
    months: number;
    lead_clear?: boolean;
  };
  withheld: { key: string; title: string; reason: string }[];
};

export type CouplingLeadTest = {
  question: string;
  x_key: string;
  x_label: string;
  x_unit: string;
  y_key: string;
  y_label: string;
  y_unit: string;
  lags_tested: number[];
  method: string;
  correction: { method: string; q_threshold: number; tests: number };
  result: string;
  clear: boolean;
  warning: string;
  tests: {
    lag: number;
    months: number;
    median_trusts: number;
    median_r: number | null;
    min_r: number | null;
    max_r: number | null;
    p_value: number | null;
    q_value: number;
    survives: boolean;
  }[];
};

export type CouplingPayload = {
  generated: string;
  method: string;
  caveat: string;
  ecological_warning?: string;
  lead_test?: CouplingLeadTest;
  min_trusts: number;
  min_common_months: number;
  trusts: number;
  pairs: CouplingPair[];
  summary: CouplingSummary['summary'];
  sources: Record<string, string>;
};

export type EscalationMedian = { value: number; n: number };

export type EscalationReviewStatus = 'not_available' | 'context' | 'available';

export type EscalationReview = {
  key: string;
  label: string;
  status: EscalationReviewStatus;
  question: string;
  detail: string;
  source: string;
  source_label: string;
};

export type EscalationPoint = [
  period: string,
  outcome: number,
  driver: number,
  occupancy: number | null,
];

export type EscalationOutcome = {
  key: string;
  label: string;
  unit: string;
  driver: string;
  driver_label: string;
  driver_unit: string;
  points: EscalationPoint[];
  review: EscalationReview[];
};

export type EscalationDefinition = {
  key: string;
  label: string;
  unit: string;
  driver: string;
  driver_label: string;
  driver_unit: string;
  outcome_source: string;
  outcome_source_label: string;
  driver_source: string;
  driver_source_label: string;
  why: string;
  review: EscalationReview[];
};

export type EscalationTrust = {
  code: string;
  name: string;
  region: string | null;
  icb: string;
  icb_name: string;
  outcomes: Record<string, EscalationOutcome>;
  indicators?: { measured: number; total: number; missing: number };
};

export type CeilingWarning = {
  key: string;
  label: string;
  unit: string;
  standard: number | null;
  higher_is_better: boolean;
  status: 'at_ceiling' | 'near_ceiling' | 'separates' | 'not_available';
  n: number;
  pass_share: number | null;
  test: string;
  warning: string;
};

export type EscalationCausalLimit = {
  key: string;
  text: string;
  source: string;
  source_label: string;
  second_source?: string;
  second_source_label?: string;
};

export type EscalationPayload = {
  generated: string;
  method: string;
  assumptions: string[];
  formula: string;
  outcomes: EscalationDefinition[];
  causal_limits: EscalationCausalLimit[];
  multiple_testing?: MultipleTesting | null;
  ceiling_test?: string;
  ceiling_warnings?: CeilingWarning[];
  indicator_coverage?: { total: number; measured_trusts: number; note: string };
  medians: Record<
    string,
    Record<
      string,
      {
        england: EscalationMedian | null;
        regions: Record<string, EscalationMedian | null>;
        icbs: Record<string, EscalationMedian | null>;
      }
    >
  >;
  trusts: Record<string, EscalationTrust>;
  defaults: { trust: string; outcome: string };
  summary: {
    trusts: number;
    outcomes: number;
    with_data: number;
    ceiling_warnings?: number;
    corrected_flags?: number | null;
    uncorrected_flags?: number | null;
  };
  sources: Record<string, string>;
};

export type EscalationSummary = {
  generated: string;
  summary: EscalationPayload['summary'];
  defaults: EscalationPayload['defaults'];
};

export type Meta = {
  generated?: string;
  source: string;
  generated_from: string;
  providers: number;
  note: string;
};

/* ---------- Finance and workforce ---------- */

export type DataSource = {
  label: string;
  url: string;
  urls?: string[];
  url_labels?: string[];
  file?: string;
  fetched: string;
};

export type FinanceFigure = {
  value: number | string;
  unit: string;
  period: string;
  source: string;
};

export type FinanceBadge = {
  label: string;
  segment: number;
  unadjusted_segment: number;
  trigger: string;
  period: string;
  source: string;
};

export type FinanceTrust = {
  code: string;
  name: string;
  provider_type: string;
  provider_type_label: string;
  available: boolean;
  reason?: string;
  planned?: FinanceFigure;
  variance?: FinanceFigure;
  ytd_position?: FinanceFigure;
  deficit_flag?: FinanceFigure;
  unadjusted_segment?: FinanceFigure;
  published_segment?: FinanceFigure;
  derived_segment?: FinanceFigure;
  derived_test?: boolean;
  agrees?: boolean;
  held_down?: boolean;
  triggers?: string[];
  badge?: FinanceBadge | null;
  position?: number;
};

export type FinanceGroup = {
  key: string;
  label: string;
  providers: number;
  available: number;
  segment3: number;
  flagged: number;
  held_down: number;
  median_planned: number | null;
  median_variance: number | null;
  rows: FinanceTrust[];
};

export type FinancePayload = {
  generated: string;
  period: string;
  sources: Record<string, DataSource>;
  rule: {
    cap: number;
    tests: string[];
    plain: string;
    source: string;
    source_url: string;
  };
  national_published: {
    deficit_trusts: number;
    held_down: number;
    period: string;
    source: string;
  };
  national: {
    providers: number;
    segment3: number;
    segment3_flagged: number;
    segment3_unflagged: number;
    segment3_held: number;
    segment3_not_held: number;
    segment3_flagged_not_held: number;
    flagged: number;
    held_down: number;
    share: number | null;
    arithmetic: string;
    note: string;
  };
  groups: FinanceGroup[];
  trusts: FinanceTrust[];
};

export type WorkforceFigure = {
  value: number | null;
  unit: string;
  period: string | null;
  source: string | null;
  note?: string;
};

export type WorkforceTrust = {
  code: string;
  name: string;
  provider_type: string;
  provider_type_label: string;
  available: boolean;
  reason?: string;
  fte?: WorkforceFigure;
  headcount?: WorkforceFigure;
  fte_year_ago?: WorkforceFigure;
  staff_change_pct?: WorkforceFigure;
  sickness?: {
    value: number | null;
    unit: string;
    period: string;
    source: string;
    region: string;
    region_rate: number | null;
    england_rate: number;
  };
  ae_rate?: WorkforceFigure;
  ae_rate_year_ago?: WorkforceFigure;
  imaging_rate?: WorkforceFigure;
  rtt_activity?: WorkforceFigure;
  productivity?: string;
};

export type WorkforceGroup = {
  key: string;
  label: string;
  providers: number;
  available: number;
  median_fte: number | null;
  median_change: number | null;
  median_sickness: number | null;
  median_ae_rate: number | null;
  median_imaging_rate: number | null;
  rows: WorkforceTrust[];
};

export type WorkforcePayload = {
  generated: string;
  staff_period: string;
  sickness_period: string;
  sources: Record<string, DataSource>;
  note: string;
  england_sickness: { value: number; period: string; source: string };
  region_sickness: Record<string, number>;
  agency_bank: {
    agency_target: FinanceFigure;
    bank_target: {
      min: number;
      max: number;
      unit: string;
      period: string;
      source: string;
      note: string;
    };
    national_agency: { period: string; value: number; unit: string }[];
    national_agency_reduction: FinanceFigure & { note: string };
    national_bank: { value: null; note: string; source: string };
  };
  groups: WorkforceGroup[];
  trusts: WorkforceTrust[];
};

/* ---------- Global search index (static file, loaded only on /search) ---------- */

export type SearchIndex = {
  schema: string;
  generated: string;
  counts: {
    trusts: number;
    curated: number;
    coverage: number;
    providerMetrics: number;
    datasets: number;
    gapMetrics?: number;
  };
  note: string;
  sources: string[];
  areas: string[];
  metricTables: string[];
  trusts: [string, string, string, string, string][];
  curated: [string, string, string, string][];
  coverage: [string, string, string, string][];
  providerMetrics: [string, string, number, string][];
  gapMetrics?: [string, string, string, string, string][];
  datasets: [number, number, string, string, string, number][];
};

/* ---------- Public-gap extracts (December 2026) ---------- */

export type SiteOutcome = {
  site_code: string | null;
  site_name: string | null;
  provider_code: string | null;
  provider_name: string | null;
  provider_id: number | null;
  shmi: number | null;
  banding: number | null;
  banding_label: string | null;
  spells: number | null;
  observed: number | null;
  expected: number | null;
  site_type: string | null;
  postcode: string | null;
};

export type SiteOutcomesPayload = {
  meta: {
    source: string;
    publisher: string;
    source_page: string;
    file_url: string;
    file_name?: string;
    sha256: string;
    bytes?: number;
    period: string;
    published: string;
    fetched: string;
    licence: string;
    method: string;
    suppressed_note: string;
    not_ranked?: boolean;
    revision?: { note?: string };
    counts: Record<string, number>;
  };
  band_labels: Record<string, string>;
  sites: SiteOutcome[];
};

export type RttNationalPoint = {
  month: string;
  median_weeks: number;
  p92_weeks: number | null;
  within_18_weeks: number | null;
  within_18_pct: number | null;
};

export type RttTrustPoint = {
  month: string;
  median_weeks: number;
  p92_weeks: number | null;
  waiting_list: number | null;
  within_18_pct: number | null;
};

export type RttProvider = {
  code: string;
  name: string;
  region_code: string | null;
  series: RttTrustPoint[];
  latest: RttTrustPoint | null;
  provider_type?: string | null;
  provider_type_label?: string;
  region?: string | null;
  icb?: string | null;
  icb_name?: string | null;
  peer_median_weeks?: number | null;
  peer_trusts?: number;
};

export type RttRollup = {
  area_code: string;
  area: string;
  trusts_total: number;
  trusts_with_value: number;
  median: number | null;
};

export type RttPayload = {
  meta: {
    source: string;
    publisher: string;
    source_page: string;
    period: string;
    national_period: string;
    trust_period: string;
    fetched: string;
    licence: string;
    national_file: { file_name: string; url: string | null; sha256: string };
    trust_files: { month: string; file_name: string; url: string | null; sha256: string }[];
    method: Record<string, string>;
    validation: Record<string, string | number | boolean>;
    counts: Record<string, number | string>;
    peer_medians_by_type?: Record<string, { value: number; trusts: number }>;
    revision?: { note?: string; trust_series_months?: number; national_series_months?: number };
  };
  quality: {
    source: string;
    file_name: string;
    file_url: string;
    sha256: string;
    period: string;
    rows: number;
    columns: number;
    exact_duplicate_rows: number;
    exact_duplicate_rate_pct: number | null;
    natural_key_duplicate_rows: number;
    natural_key_duplicate_rate_pct: number | null;
    natural_key_fields: string[];
    method: string;
  };
  national: RttNationalPoint[];
  providers: RttProvider[];
  rollups?: { icb: RttRollup[]; region: RttRollup[] };
};

export type GpListPractice = {
  code: string;
  name: string;
  postcode: string;
  list_size: number;
  msoa: string | null;
  trust_code: string | null;
  trust_name: string | null;
};

export type GpListCatchment = {
  trust_code: string;
  trust_name: string;
  practices: number;
  list_size: number;
  provider_type?: string | null;
  provider_type_label?: string;
  region?: string | null;
  icb?: string | null;
  icb_name?: string | null;
  resident_population?: number | null;
  list_per_1000_residents?: number | null;
};

export type GpRollup = {
  area_code: string;
  area: string;
  trusts_with_catchment: number;
  practices: number;
  list_size: number;
  resident_population: number;
  trusts_with_population: number;
  list_per_1000_residents: number | null;
};

export type GpListSizesPayload = {
  meta: {
    source: string;
    source_page: string;
    file_url: string;
    extract_date: string;
    publication: string;
    fetched: string;
    licence: string;
    method: string;
    caveat: string;
    resident_population_note?: string;
    revision?: { note?: string };
    summary: Record<string, number>;
  };
  practices: GpListPractice[];
  catchments: GpListCatchment[];
  rollups?: { icb: GpRollup[]; region: GpRollup[] };
};

export type ChppdTrust = {
  code: string;
  name: string;
  overall: number | null;
  nurses_midwives_nursing_associates: number | null;
  registered_nurses_midwives: number | null;
  healthcare_support_workers: number | null;
  registered_nursing_associates: number | null;
  total_ahps: number | null;
  registered_ahps: number | null;
  atlas_trust: boolean;
  provider_type?: string | null;
  provider_type_label?: string;
  region?: string | null;
  icb?: string | null;
  icb_name?: string | null;
  peer_median_overall?: number | null;
  peer_trusts?: number;
};

export type ChppdPayload = {
  meta: {
    source: string;
    source_page: string;
    file_url: string;
    period: string;
    page_updated: string;
    fetched: string;
    licence: string;
    method: string;
    caveat: string;
    peer_median_note?: string;
    rollup_note?: string;
    revision?: { note?: string };
    peer_medians_by_type?: Record<string, { value: number; trusts: number }>;
    summary: Record<string, number | null>;
  };
  trusts: ChppdTrust[];
  rollups?: { icb: RttRollup[]; region: RttRollup[] };
};

export type CareHomeStaffingRow = {
  area: string;
  level: string;
  service: string;
  filled_posts: number | null;
  vacant_posts: number | null;
  total_posts: number | null;
  vacancy_rate_pct: number | null;
};

export type CareHomeStaffingPayload = {
  meta: {
    source: string;
    source_page: string;
    file_url: string;
    sha256: string;
    period: string;
    fetched: string;
    licence: string;
    sector_label: string;
    method: string;
    caveat: string;
    not_ranked?: boolean;
    revision?: { note?: string };
    summary: Record<string, unknown>;
  };
  areas: CareHomeStaffingRow[];
};

export type CareHomeBedsPayload = {
  meta: {
    source: string;
    source_page: string;
    file_url: string | null;
    period: string | null;
    fetched: string | null;
    method: string;
    caveat: string;
    summary: Record<string, number>;
  };
  locations: Record<string, { beds: number | null; nursing: boolean }>;
};

export type DsptOrganisation = {
  code: string;
  name: string;
  sector: 'NHS Trust' | 'ICB';
  status: string;
  status_year: string | null;
  status_band: string;
  date_of_publication: string | null;
  atlas_match: boolean;
  organisation_url: string;
  provider_type?: string | null;
  provider_type_label?: string;
  region?: string | null;
  icb?: string | null;
  icb_name?: string | null;
};

export type DsptRollup = {
  area_code: string;
  area: string;
  trusts_total: number;
  trusts_with_dspt_row: number;
  published_2025_26: number;
  older_year_or_other: number;
  no_dspt_row: number;
  published_2025_26_pct: number | null;
};

export type DsptPayload = {
  meta: {
    source: string;
    source_page: string;
    toolkit_url: string;
    export_url: string;
    sha256: string;
    fetched: string;
    licence: string;
    method: string;
    caveat: string;
    rollup_note?: string;
    revision?: { note?: string };
    summary: Record<string, unknown>;
  };
  organisations: DsptOrganisation[];
  rollups?: { icb: DsptRollup[]; region: DsptRollup[] };
};

export type MsoaImdRow = {
  code: string;
  name: string;
  score: number;
  rank: number;
  decile: number;
  population: number;
  lsoa_count: number;
};

export type MsoaImdPayload = {
  meta: {
    source: string;
    source_page: string;
    file_url: string;
    file_name?: string;
    sha256: string;
    lookup_url: string;
    lookup_sha256: string;
    published: string;
    fetched: string;
    licence: string;
    period: string;
    derived: boolean;
    method: string;
    caveat: string;
    revision?: { note?: string };
    centroid_source?: string;
    centroid_url?: string;
    centroid_note?: string;
    map_bounds?: [number, number, number, number];
    summary: Record<string, number>;
  };
  msoas: MsoaImdRow[];
  centroids?: Record<string, [number, number]>;
};

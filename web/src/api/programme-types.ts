export type ProgrammeFloor = {
  key: string;
  measure: string;
  label: string;
  floor: number;
  unit: string;
  higher_is_better: boolean;
  floor_text: string;
  held: boolean;
  why: string | null;
  source: string;
  source_url: string;
  source_date: string;
};

export type StandardsSummary = {
  floor_key: string;
  label: string;
  held: boolean;
  trusts: number;
  meeting: number;
  median_gap: number | null;
  why?: string | null;
};

export type StandardsRow = {
  floor_key: string;
  trust_code: string;
  trust_name: string;
  provider_type: string | null;
  value: number;
  period: string;
  gap: number;
  months_left: number;
  monthly_needed: number | null;
  met: boolean;
};

export type Standards2027 = {
  generated: string;
  checked?: { date: string; period?: string; source?: string; source_url?: string };
  target_month: string;
  target_date: string;
  floors: ProgrammeFloor[];
  methods: { gap: string; months: string; not_held: string };
  summary: StandardsSummary[];
  rows: StandardsRow[];
  limits: string[];
};

export type CorridorRow = {
  trust_code: string;
  trust_name: string;
  group: string | null;
  ed_episodes_per_day: number | null;
  ward_patients_per_day: number | null;
  rate_per_100_type1: null;
};

export type CorridorHistoryPoint = {
  period: string;
  ed_episodes_per_day: number | null;
  ward_patients_per_day: number | null;
  published: string;
};

export type CorridorCare = {
  generated: string;
  period: string;
  published: string;
  collection_start: string;
  source: string;
  source_url: string;
  definition: string;
  change_note: string;
  target: {
    date: string;
    episodes_per_day: number;
    providers_with_zero: number;
    max_rate_per_100_type1: number;
    source: string;
    source_url: string;
    source_date: string;
  };
  groups: Record<string, string>;
  history: CorridorHistoryPoint[];
  rows: CorridorRow[];
  summary: {
    providers_reporting: number;
    trust_sum_episodes_per_day: number;
    england: {
      ed_episodes_per_day: number | null;
      ward_patients_per_day: number | null;
      note: string;
    };
    providers_at_zero: number;
    group_counts: Record<string, number>;
  };
  not_held: { key: string; label: string; why: string }[];
  limits: string[];
};

export type DischargeRow = {
  trust_code: string;
  trust_name: string;
  period: string | null;
  bed_days_lost: number | null;
  delayed_share: number | null;
  cost_estimate: number | null;
  cost_rate: number | null;
  cost_source: string | null;
  days_ready_to_discharge: null;
  share_out_by_day7: null;
};

export type DischargeFlow = {
  generated: string;
  period: string | null;
  source: string;
  source_url: string;
  nao: {
    bed_days?: number;
    share_of_bed_days?: number;
    period?: string;
    cost?: number;
    cost_period?: string;
    april_cost?: number;
    source?: string;
    url?: string;
    note?: string;
  };
  rows: DischargeRow[];
  not_held: { key: string; label: string; why: string }[];
  method: { cost: string; nao: string };
  limits: string[];
};

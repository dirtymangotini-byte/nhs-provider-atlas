export type WinterStat = {
  value: number | null;
  last_year: number | null;
  range_min: number | null;
  range_max: number | null;
  days: number;
  range_years: number[];
};

export type WinterRow = {
  code: string;
  name: string;
  occupancy: WinterStat;
  flu: WinterStat;
  norovirus: WinterStat;
  discharges: WinterStat;
};

export type WinterMeasure = {
  key: 'occupancy' | 'flu' | 'norovirus' | 'discharges';
  label: string;
  unit: string;
  about: string;
};

export type WinterWeek = {
  generated: string;
  week_end: string;
  last_year_week_end: string;
  range_week_ends: string[];
  source: { name: string; url: string; published: string; fetched: string };
  discharge_source: { name: string; url: string; published: string; fetched: string };
  measures: WinterMeasure[];
  national: Record<WinterMeasure['key'], WinterStat>;
  rows: WinterRow[];
  limits: string[];
  not_held: { key: string; label: string; why: string }[];
};

export type DiagnosticsTest = {
  id: number;
  name: string;
  waiting: number | null;
  six_plus: number | null;
  six_week_share: number | null;
  share_of_gap: number | null;
};

export type DiagnosticsRow = {
  code: string;
  name: string;
  waiting: number;
  six_plus: number;
  six_week_share: number | null;
  top_test: string | null;
  tests: DiagnosticsTest[];
};

export type DiagnosticsTests = {
  generated: string;
  period: string;
  source: { name: string; url: string; published: string; fetched: string };
  floor: {
    key: string;
    label: string;
    floor: number;
    unit: string;
    higher_is_better: boolean;
    floor_text: string;
    source: string;
    source_url: string;
    source_date: string;
  };
  tests: { id: number; name: string }[];
  national: {
    label: string;
    waiting: number;
    six_plus: number;
    six_week_share: number | null;
    tests: DiagnosticsTest[];
  };
  held_sum: {
    label: string;
    trusts: number;
    waiting: number;
    six_plus: number;
    six_week_share: number | null;
    tests: DiagnosticsTest[];
  };
  gap: { waiting: number; six_plus: number; note: string };
  checked?: { date: string; period?: string; source?: string; source_url?: string };
  rows: DiagnosticsRow[];
  not_held: { key: string; label: string; why: string }[];
  limits: string[];
};

export type CancerStandardValue = {
  key: string;
  label: string;
  floor: number;
  unit: string;
  value: number | null;
  gap: number | null;
  held: boolean;
  why: string | null;
  source: string;
  source_url: string;
  source_date: string;
  floor_text: string;
};

export type CancerRow = {
  code: string;
  name: string;
  standards: CancerStandardValue[];
};

export type CancerStandards = {
  generated: string;
  period: string;
  source: { name: string; url: string; published: string; fetched: string };
  checked?: { date: string; period?: string; source?: string; source_url?: string };
  standards: {
    key: string;
    label: string;
    definition?: string;
    floor: number;
    unit: string;
    floor_text: string;
    source: string;
    source_url: string;
    source_date: string;
  }[];
  national: CancerStandardValue[];
  rows: CancerRow[];
  not_held: { key: string; label: string; why: string }[];
  limits: string[];
};

export type HandoverRow = {
  code: string;
  name: string;
  region: string;
  all: number;
  over30: number | null;
  over60: number | null;
  share30: number | null;
  share60: number | null;
  mean_minutes: number | null;
};

export type HandoverDelays = {
  generated: string;
  week_start: string;
  week_end: string;
  source: { name: string; url: string; published: string; fetched: string };
  standard: {
    key: string;
    label: string;
    text: string;
    source: string;
    source_url: string;
    source_date: string;
  };
  line_minutes: number;
  national: {
    all: number;
    over30: number;
    over60: number;
    share30: number | null;
    share60: number | null;
  };
  rows: HandoverRow[];
  not_held: { key: string; label: string; why: string }[];
  limits: string[];
};

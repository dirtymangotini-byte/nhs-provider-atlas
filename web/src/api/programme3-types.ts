export type SourceRef = {
  label: string;
  url: string;
  published: string;
  fetched: string;
};

export type SegmentRow = {
  code: string;
  name: string;
  type: string;
  score_before: number | null;
  score_after: number | null;
  segment_before: number | null;
  segment_after: number | null;
  published_before: number | null;
  direction: 'improved' | 'deteriorated' | 'no change' | null;
  thresholds_crossed: number[];
  deficit_before: boolean | null;
  deficit_after: boolean | null;
  confidence: null;
};

export type SegmentChanges = {
  generated: string;
  window: {
    before: { label: string; start: string; end: string; published: string };
    after: { label: string; start: string; end: string; published: string };
  };
  sources: SourceRef[];
  method: SourceRef;
  summary_source: SourceRef;
  thresholds: number[];
  confidence: { held: boolean; levels: number[]; why: string };
  summary: {
    matched: number;
    improved: number;
    deteriorated: number;
    unchanged: number;
    crossed: number;
    missing_after: number;
    recalculated: boolean;
  };
  rows: SegmentRow[];
  not_held: { key: string; label: string; why: string }[];
  limits: string[];
};

export type SurveyMeasure = {
  key: string;
  label: string;
  unit: string;
  median: number | null;
};

export type StaffRow = {
  code: string;
  name: string;
  type: string;
  sickness: number | null;
  sickness_period: string | null;
  gap: number | null;
  survey: Record<string, number | null>;
};

export type Staff = {
  generated: string;
  ambition: {
    value: number;
    unit: string;
    label: string;
    text: string;
    source: SourceRef;
  };
  sources: { sickness: SourceRef; survey: SourceRef };
  survey_measures: SurveyMeasure[];
  national: { sickness: number | null; sickness_period: string | null; survey_year: string };
  rows: StaffRow[];
  not_held: { key: string; label: string; why: string }[];
  limits: string[];
};

export type FinanceRow = {
  code: string;
  name: string;
  type: string;
  income: number | null;
  pay: number | null;
  agency: number | null;
  agency_share: number | null;
  surplus: number | null;
  variance_plan: {
    value: number;
    unit: string;
    period: string;
    source: string;
  } | null;
};

export type FinanceAccounts = {
  generated: string;
  year: string;
  accounts_note: string;
  sources: { accounts: SourceRef; framework: SourceRef };
  summary: {
    providers: number;
    income: number | null;
    pay: number | null;
    agency: number | null;
    agency_share: number | null;
    surplus: number | null;
  };
  rows: FinanceRow[];
  not_held: { key: string; label: string; why: string }[];
  limits: string[];
};

export type EstateRow = {
  code: string;
  name: string;
  type: string;
  backlog: number | null;
  high: number | null;
  high_share: number | null;
  share_of_national: number | null;
};

export type Estate = {
  generated: string;
  year: string;
  source: SourceRef;
  national: {
    backlog: number;
    high: number;
    high_share: number;
    trusts: number;
  };
  definition: string;
  rows: EstateRow[];
  not_held: { key: string; label: string; why: string }[];
  limits: string[];
};

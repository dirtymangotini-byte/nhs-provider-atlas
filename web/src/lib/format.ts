import { CHART, chartTone } from './chartColors';

const TYPE_LABELS: Record<string, string> = {
  gp: 'GP (individual)',
  gp_practice: 'GP practice',
  pharmacy: 'Pharmacy',
  dentist: 'Dentist',
  care_home: 'Care home',
  care_home_operator: 'Care home group',
  home_care: 'Home care',
  supported_living: 'Supported living',
  hospital: 'Hospital',
  hospice: 'Hospice',
  nhs_site: 'NHS site',
  nhs_trust: 'NHS trust',
  independent_provider: 'Independent provider',
  independent_site: 'Independent site',
  non_nhs_provider: 'Non-NHS provider',
  clinic: 'Clinic',
  diagnostic: 'Diagnostic service',
  urgent_care: 'Urgent care',
  community_service: 'Community service',
  rehabilitation: 'Rehabilitation',
  ambulance: 'Ambulance service',
  prison_health: 'Prison healthcare',
  remote_service: 'Remote service',
  blood_and_transplant: 'Blood and transplant',
  other: 'Other',
};

export function typeLabel(type: string): string {
  return TYPE_LABELS[type] ?? type.replace(/_/g, ' ');
}

export function providerTypeLabel(value: string | null | undefined, fallback?: string | null): string {
  if (fallback) return fallback;
  if (!value) return 'Type not published';
  const labels: Record<string, string> = {
    acute: 'Acute',
    specialist: 'Specialist acute',
    mental_health_community: 'Mental health and community',
    ambulance: 'Ambulance',
  };
  return labels[value] ?? value.replace(/_/g, ' ');
}

export function statusLabel(status: string): string {
  if (status === 'active') return 'Open';
  if (status === 'inactive') return 'Inactive';
  if (status === 'closed') return 'Closed';
  return status;
}

export type TypeGroup = {
  id: string;
  label: string;
  colour: string;
  types: string[];
};

export const TYPE_GROUPS: TypeGroup[] = [
  { id: 'gp', label: 'GP practices', colour: chartTone(0), types: ['gp_practice', 'gp'] },
  { id: 'pharmacy', label: 'Pharmacies', colour: chartTone(1), types: ['pharmacy'] },
  { id: 'dentist', label: 'Dentists', colour: chartTone(2), types: ['dentist'] },
  {
    id: 'care',
    label: 'Care homes',
    colour: chartTone(3),
    types: ['care_home', 'care_home_operator'],
  },
  {
    id: 'homecare',
    label: 'Home care',
    colour: chartTone(4),
    types: ['home_care', 'supported_living'],
  },
  {
    id: 'hospital',
    label: 'Hospitals & trusts',
    colour: CHART.accent,
    types: ['hospital', 'hospice', 'nhs_trust', 'nhs_site'],
  },
  {
    id: 'independent',
    label: 'Independent clinics',
    colour: chartTone(2),
    types: [
      'independent_provider',
      'independent_site',
      'clinic',
      'diagnostic',
      'urgent_care',
      'community_service',
      'rehabilitation',
    ],
  },
  {
    id: 'other',
    label: 'Other',
    colour: CHART.muted,
    types: ['ambulance', 'prison_health', 'remote_service', 'blood_and_transplant', 'other'],
  },
];

export function groupFor(type: string): TypeGroup {
  return (
    TYPE_GROUPS.find((group) => group.types.includes(type)) ??
    TYPE_GROUPS[TYPE_GROUPS.length - 1]
  );
}

export type RatingTone = 'outstanding' | 'good' | 'improvement' | 'inadequate' | 'none';

export function ratingTone(rating: string | null | undefined): RatingTone {
  const value = (rating ?? '').toLowerCase();
  if (value.includes('outstanding')) return 'outstanding';
  if (value.startsWith('good')) return 'good';
  if (value.includes('requires improvement')) return 'improvement';
  if (value.includes('inadequate')) return 'inadequate';
  return 'none';
}

export const RATING_COLOURS: Record<RatingTone, string> = {
  outstanding: CHART.accent,
  good: CHART.strong,
  improvement: CHART.signal,
  inadequate: CHART.signalDeep,
  none: CHART.muted,
};

export function formatNumber(value: number): string {
  return new Intl.NumberFormat('en-GB').format(value);
}

export function formatDate(value: string | null | undefined): string | null {
  if (!value) return null;
  // Date-only values are calendar dates, not instants. Parse them at local noon so
  // a reader west of UTC does not see the day before.
  const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T12:00:00` : value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
}

export function addressLines(provider: {
  address1: string | null;
  address2: string | null;
  address3: string | null;
  town: string | null;
  postcode: string | null;
}): string[] {
  return [provider.address1, provider.address2, provider.address3, provider.town, provider.postcode]
    .map((line) => line?.trim())
    .filter((line): line is string => Boolean(line));
}

export function cqcUrl(cqcLocationId: string | null): string | null {
  return cqcLocationId ? `https://www.cqc.org.uk/location/${cqcLocationId}` : null;
}

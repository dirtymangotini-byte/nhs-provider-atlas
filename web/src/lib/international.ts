/**
 * Figures copied from research/oecd-england-comparison.md.
 *
 * One source for every number: OECD, Health at a Glance 2025, data year 2023.
 * The note reports the United Kingdom, not England alone. Do not add a figure
 * here that the note does not contain.
 */

export type InternationalRow = {
  country: string;
  value: number;
  uk?: boolean;
};

export type InternationalMeasure = {
  key: string;
  title: string;
  unit: string;
  decimals: number;
  period: string;
  rows: InternationalRow[];
  takeaway: string;
  standardisation?: string;
  source: string;
  sourceUrl: string;
};

export const UK_NOTE =
  'The note reports the United Kingdom. It does not give an England-only figure, so the bars say United Kingdom.';

export const INTERNATIONAL_SOURCE = 'Source: OECD Health Statistics 2025';
export const INTERNATIONAL_YEAR = 'Data year 2023';

const BEDS_URL =
  'https://www.oecd.org/en/publications/health-at-a-glance-2025_8f9e3f98-en/full-report/hospital-beds-and-occupancy_152d839e.html';
const ACTIVITY_URL =
  'https://www.oecd.org/en/publications/health-at-a-glance-2025_8f9e3f98-en/full-report/hospital-activity_8d89d2a3.html';

export const MEASURES: InternationalMeasure[] = [
  {
    key: 'beds',
    title: 'Hospital beds per 1,000 population',
    unit: 'per 1,000',
    decimals: 1,
    period: '2023',
    source: INTERNATIONAL_SOURCE,
    sourceUrl: BEDS_URL,
    rows: [
      { country: 'United Kingdom', value: 2.4, uk: true },
      { country: 'OECD average', value: 4.2 },
      { country: 'Sweden', value: 1.9 },
      { country: 'Netherlands', value: 2.3 },
      { country: 'Japan', value: 12.5 },
      { country: 'Korea', value: 12.6 },
    ],
    takeaway:
      'The United Kingdom runs on far fewer beds than the OECD average: 2.4 per 1,000 people against 4.2. Two-thirds of OECD countries sit between 3 and 8 beds per 1,000, so the UK is well below that group.',
  },
  {
    key: 'stay',
    title: 'Average length of stay in acute care',
    unit: 'days',
    decimals: 1,
    period: '2023',
    source: INTERNATIONAL_SOURCE,
    sourceUrl: ACTIVITY_URL,
    rows: [
      { country: 'United Kingdom', value: 6.4, uk: true },
      { country: 'OECD average', value: 6.5 },
      { country: 'Japan', value: 15.7 },
      { country: 'Turkiye', value: 4.7 },
      { country: 'Mexico', value: 4.7 },
    ],
    takeaway:
      'The UK length of stay is about average: 6.4 days against 6.5. But it rose by more than half a day in the UK and the US since 2019, while most countries fell. A stay that is average and rising is a warning, not comfort.',
  },
  {
    key: 'avoidable',
    title: 'Avoidable hospital admissions per 100,000 population',
    unit: 'per 100,000',
    decimals: 0,
    period: '2023',
    source: INTERNATIONAL_SOURCE,
    sourceUrl: ACTIVITY_URL,
    standardisation:
      'Admissions for asthma, COPD, heart failure and diabetes, age 15 and over, age-sex standardised to the 2015 OECD population.',
    rows: [
      { country: 'United Kingdom', value: 447, uk: true },
      { country: 'OECD average', value: 473 },
      { country: 'Sweden', value: 384 },
      { country: 'Netherlands', value: 364 },
    ],
    takeaway:
      'The UK admits fewer people for conditions that good primary care can manage than the OECD average: 447 per 100,000 against 473. Sweden and the Netherlands are lower still, so there is room to improve.',
  },
  {
    key: 'ami',
    title: '30-day mortality after heart attack',
    unit: '% of admissions',
    decimals: 1,
    period: '2023',
    source: INTERNATIONAL_SOURCE,
    sourceUrl: ACTIVITY_URL,
    standardisation:
      'People aged 45 and over. The OECD note describes these as unlinked data.',
    rows: [
      { country: 'United Kingdom', value: 6.4, uk: true },
      { country: 'OECD average', value: 6.5 },
      { country: 'Netherlands', value: 2.9 },
    ],
    takeaway:
      'Heart attack mortality is at the OECD average: 6.4% against 6.5%. The Netherlands is much lower at 2.9%, so average is not the same as good.',
  },
  {
    key: 'stroke',
    title: '30-day mortality after stroke',
    unit: '% of admissions',
    decimals: 1,
    period: '2023',
    source: INTERNATIONAL_SOURCE,
    sourceUrl: ACTIVITY_URL,
    standardisation:
      'People aged 45 and over. The OECD note describes these as unlinked data.',
    rows: [
      { country: 'United Kingdom', value: 8.5, uk: true },
      { country: 'OECD average', value: 7.7 },
      { country: 'Netherlands', value: 5.1 },
    ],
    takeaway:
      'Stroke mortality is worse than the OECD average: 8.5% against 7.7%. The Netherlands is 5.1%. This is the measure on the page where the UK sits furthest behind.',
  },
];

export const CANNOT_TELL = [
  'There is no day surgery comparison. The day surgery share is not in the UK country note we hold.',
  'There is no international bed occupancy comparison. The OECD chapter reports occupancy, but the note does not hold a UK figure, so no comparison is drawn.',
  'The note also lists doctors, nurses, spending and scanners. They are context only and are not shown here, because this page is limited to the five measures above.',
];

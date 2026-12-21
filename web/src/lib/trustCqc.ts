import type { TrustSite } from '../api/types';

export const CQC_RATING_BUCKETS = [
  'Outstanding',
  'Good',
  'Requires improvement',
  'Inadequate',
  'Other or not rated',
] as const;

export type CqcRatingBucket = (typeof CQC_RATING_BUCKETS)[number];

export type CqcBucketCount = {
  label: CqcRatingBucket;
  count: number;
};

export type CqcSiteSummary = {
  totalSites: number;
  matchedSites: number;
  buckets: CqcBucketCount[];
  latestRatingDate: string | null;
  coverageText: string;
};

type CqcSite = Pick<TrustSite, 'cqc_matched' | 'rating' | 'rating_date'>;

function bucketForRating(rating: string | null | undefined): CqcRatingBucket {
  const key = (rating ?? '').trim().toLowerCase();
  if (key === 'outstanding') return 'Outstanding';
  if (key === 'good') return 'Good';
  if (key === 'requires improvement') return 'Requires improvement';
  if (key === 'inadequate') return 'Inadequate';
  return 'Other or not rated';
}

export function summariseCqcSites(sites: CqcSite[] | undefined): CqcSiteSummary {
  const list = sites ?? [];
  const totalSites = list.length;
  const matched = list.filter((site) => site.cqc_matched);
  const matchedSites = matched.length;

  const counts: Record<CqcRatingBucket, number> = {
    Outstanding: 0,
    Good: 0,
    'Requires improvement': 0,
    Inadequate: 0,
    'Other or not rated': 0,
  };
  const dates: string[] = [];
  for (const site of matched) {
    counts[bucketForRating(site.rating)] += 1;
    if (site.rating_date) dates.push(site.rating_date);
  }
  dates.sort();
  const latestRatingDate = dates.length > 0 ? dates[dates.length - 1] : null;

  let coverageText: string;
  if (totalSites === 0) {
    coverageText =
      'No ODS site records are held for this trust, so there is no CQC location rating summary.';
  } else if (matchedSites === 0) {
    coverageText = `0 of ${totalSites} ${totalSites === 1 ? 'site matches' : 'sites match'} a CQC location by ODS site code. CQC rates locations, not the trust, so no rating mix is shown.`;
  } else {
    coverageText = `${matchedSites} of ${totalSites} ${totalSites === 1 ? 'site' : 'sites'} ${matchedSites === 1 ? 'has' : 'have'} a matching CQC location rating by ODS site code.`;
  }

  return {
    totalSites,
    matchedSites,
    buckets: CQC_RATING_BUCKETS.map((label) => ({ label, count: counts[label] })),
    latestRatingDate,
    coverageText,
  };
}

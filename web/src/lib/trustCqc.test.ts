import { describe, expect, it } from 'vitest';
import { CQC_RATING_BUCKETS, summariseCqcSites } from './trustCqc';

describe('summariseCqcSites', () => {
  it('counts matched locations by rating and ignores unmatched sites', () => {
    const summary = summariseCqcSites([
      { cqc_matched: true, rating: 'Outstanding', rating_date: '2026-01-10' },
      { cqc_matched: true, rating: 'Good', rating_date: '2026-03-15' },
      { cqc_matched: true, rating: 'Good', rating_date: '2025-12-01' },
      { cqc_matched: true, rating: 'Requires improvement', rating_date: null },
      { cqc_matched: true, rating: 'Inadequate', rating_date: null },
      { cqc_matched: false, rating: 'Good', rating_date: '2026-06-01' },
    ]);
    expect(summary.totalSites).toBe(6);
    expect(summary.matchedSites).toBe(5);
    expect(summary.coverageText).toBe(
      '5 of 6 sites have a matching CQC location rating by ODS site code.',
    );
    expect(summary.buckets).toEqual([
      { label: 'Outstanding', count: 1 },
      { label: 'Good', count: 2 },
      { label: 'Requires improvement', count: 1 },
      { label: 'Inadequate', count: 1 },
      { label: 'Other or not rated', count: 0 },
    ]);
    expect(summary.latestRatingDate).toBe('2026-03-15');
  });

  it('puts unknown or missing ratings in the other bucket', () => {
    const summary = summariseCqcSites([
      { cqc_matched: true, rating: null, rating_date: null },
      { cqc_matched: true, rating: 'Not applicable', rating_date: null },
    ]);
    expect(summary.matchedSites).toBe(2);
    expect(summary.buckets.find((item) => item.label === 'Other or not rated')?.count).toBe(2);
    expect(summary.latestRatingDate).toBeNull();
  });

  it('says plainly when no site matches, without a rating mix', () => {
    const summary = summariseCqcSites([
      { cqc_matched: false, rating: null, rating_date: null },
      { cqc_matched: false, rating: null, rating_date: null },
    ]);
    expect(summary.totalSites).toBe(2);
    expect(summary.matchedSites).toBe(0);
    expect(summary.coverageText).toBe(
      '0 of 2 sites match a CQC location by ODS site code. CQC rates locations, not the trust, so no rating mix is shown.',
    );
    expect(summary.buckets.map((item) => item.count)).toEqual(
      CQC_RATING_BUCKETS.map(() => 0),
    );
  });

  it('handles a trust with no ODS sites', () => {
    const summary = summariseCqcSites([]);
    expect(summary.totalSites).toBe(0);
    expect(summary.coverageText).toContain('No ODS site records are held for this trust');
  });
});

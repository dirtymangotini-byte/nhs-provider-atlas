import type { Coverage } from '../api/types';
import { formatNumber, ratingTone, RATING_COLOURS } from '../lib/format';

const RATING_ORDER = ['Good', 'Outstanding', 'Requires improvement', 'Inadequate'];

export function HeadlineStrip({ coverage }: { coverage: Coverage | undefined }) {
  const value = (input: number | undefined) =>
    input === undefined ? '—' : formatNumber(input);

  return (
    <section className="strip" aria-label="Headline figures">
      <div className="stat">
        <span className="v">{value(coverage?.providers)}</span>
        <span className="k">Providers</span>
      </div>
      <div className="stat">
        <span className="v">{value(coverage?.open_providers)}</span>
        <span className="k">Open now</span>
      </div>
      <div className="stat">
        <span className="v">{value(coverage?.rated_providers)}</span>
        <span className="k">Rated by CQC</span>
      </div>
      <div className="stat stat-ratings">
        <span className="k">Rating mix</span>
        <div className="ratings-line">
          {RATING_ORDER.map((rating) => {
            const count = coverage?.by_rating[rating] ?? 0;
            if (!count) return null;
            return (
              <span key={rating} className="rating-line">
                <span
                  className="dot"
                  style={{ background: RATING_COLOURS[ratingTone(rating)] }}
                  aria-hidden="true"
                />
                {rating} <b>{formatNumber(count)}</b>
              </span>
            );
          })}
        </div>
      </div>
    </section>
  );
}

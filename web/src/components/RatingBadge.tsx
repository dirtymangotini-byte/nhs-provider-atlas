import { RATING_COLOURS, ratingTone } from '../lib/format';

type Props = {
  rating: string | null | undefined;
  showEmpty?: boolean;
};

export function RatingBadge({ rating, showEmpty = true }: Props) {
  if (!rating) {
    if (!showEmpty) return null;
    return (
      <span className="rating" data-tone="none" title="No CQC rating">
        Not rated
      </span>
    );
  }
  const tone = ratingTone(rating);
  return (
    <span className="rating" data-tone={tone} title={`CQC rating: ${rating}`}>
      <span className="dot" style={{ background: RATING_COLOURS[tone] }} aria-hidden="true" />
      {rating}
    </span>
  );
}

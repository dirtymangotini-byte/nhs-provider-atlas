import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { RatingBadge } from './RatingBadge';

describe('RatingBadge', () => {
  it('shows the rating text and its tone', () => {
    render(<RatingBadge rating="Good" />);
    const badge = screen.getByText('Good');
    expect(badge).toHaveAttribute('data-tone', 'good');
  });

  it('maps each CQC rating to a tone', () => {
    const cases: Array<[string, string]> = [
      ['Outstanding', 'outstanding'],
      ['Good', 'good'],
      ['Requires improvement', 'improvement'],
      ['Inadequate', 'inadequate'],
    ];
    for (const [rating, tone] of cases) {
      const { unmount } = render(<RatingBadge rating={rating} />);
      expect(screen.getByText(rating)).toHaveAttribute('data-tone', tone);
      unmount();
    }
  });

  it('shows Not rated when there is no rating', () => {
    render(<RatingBadge rating={null} />);
    expect(screen.getByText('Not rated')).toHaveAttribute('data-tone', 'none');
  });

  it('can hide the empty state', () => {
    const { container } = render(<RatingBadge rating={null} showEmpty={false} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('treats an unrecognised value as unrated tone', () => {
    render(<RatingBadge rating="Not applicable" />);
    expect(screen.getByText('Not applicable')).toHaveAttribute('data-tone', 'none');
  });
});

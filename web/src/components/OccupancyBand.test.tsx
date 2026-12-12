import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { OccupancyBand } from './OccupancyBand';
import type { Occupancy } from '../api/types';

const base: Occupancy = {
  value: 94.5,
  band: 'high',
  band_label: 'above the 92% planning ceiling',
  months_above_92: 8,
  months_checked: 12,
  thresholds: [
    { value: 85, label: 'above this, hospitals should justify the risk', source: 'RCEM' },
    { value: 90, label: 'plan capacity to stay below this', source: 'NICE NG94' },
    { value: 92, label: 'the planning-guidance ceiling', source: 'NHS England planning guidance' },
  ],
  note: 'Above 85% the Royal College of Emergency Medicine says a hospital should justify the risk.',
};

describe('OccupancyBand', () => {
  it('shows the value and the months above the ceiling', () => {
    render(<OccupancyBand occupancy={base} />);
    expect(screen.getByText('94.5%')).toBeTruthy();
    expect(screen.getByText('8 of the last 12 months were above 92%.')).toBeTruthy();
    expect(screen.getByText(/NHS England planning guidance/)).toBeTruthy();
  });

  it('says when there is no figure', () => {
    render(<OccupancyBand occupancy={{ ...base, value: null, band: null }} />);
    expect(screen.getByText(/No bed occupancy figure is held/)).toBeTruthy();
  });
});

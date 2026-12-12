import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Forecast, Spc } from '../api/types';
import { SpcChart } from './SpcChart';

const spc: Spc = {
  centre: 90,
  ucl: 96,
  lcl: 84,
  sigma: 2,
  target: 92,
  method: 'Mean and moving-range limits',
  flags: [
    { period: '2026-03', kind: 'beyond', text: 'above the upper limit' },
    { period: '2026-05', kind: 'shift', text: 'seven months in a row below the average' },
  ],
  points: [
    { period: '2026-01', value: 89, flags: [] },
    { period: '2026-02', value: 91, flags: [] },
    { period: '2026-03', value: 97, flags: ['beyond'] },
    { period: '2026-04', value: 88, flags: [] },
    { period: '2026-05', value: 87, flags: ['shift'] },
  ],
};

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

vi.stubGlobal('ResizeObserver', ResizeObserverStub);

afterEach(cleanup);

describe('SpcChart', () => {
  it('explains the control limits in plain English', () => {
    render(<SpcChart spc={spc} unit="%" label="A&E within 4 hours" />);
    expect(screen.getByText(/range of normal month-to-month variation/i)).toBeInTheDocument();
  });

  it('lists a special-cause flag with the month in words', () => {
    render(<SpcChart spc={spc} unit="%" label="A&E within 4 hours" />);
    expect(screen.getByText('March 2026:')).toBeInTheDocument();
    expect(screen.getByText(/above the upper limit/)).toBeInTheDocument();
    expect(screen.getByText(/seven months in a row/)).toBeInTheDocument();
  });

  it('names the standard when one exists', () => {
    render(<SpcChart spc={spc} unit="%" label="A&E within 4 hours" />);
    expect(screen.getByText(/dotted teal line is the 92.0% standard/i)).toBeInTheDocument();
  });

  it("draws the naive projection and last year's range when asked", () => {
    const forecast: Forecast = {
      method: 'Three-month average carried forward.',
      points: [
        { period: '2026-06', value: 90, low: 86, high: 94 },
        { period: '2026-07', value: 90, low: 85, high: 95 },
        { period: '2026-08', value: 90, low: null, high: null },
      ],
    };
    render(
      <SpcChart spc={spc} unit="%" label="A&E within 4 hours" forecast={forecast} />,
    );
    expect(
      screen.getByText(/Dashed line: our naive projection/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/This is not a prediction/i)).toBeInTheDocument();
    // The limits stay on the chart beside the projection.
    expect(screen.getByText(/range of normal month-to-month variation/i)).toBeInTheDocument();
  });

  it('does not mention a projection when there is none', () => {
    render(<SpcChart spc={spc} unit="%" label="A&E within 4 hours" />);
    expect(screen.queryByText(/naive projection/i)).not.toBeInTheDocument();
  });

  it('says so when only one month is held', () => {
    render(
      <SpcChart
        spc={{ ...spc, flags: [], points: [{ period: '2026-01', value: 89, flags: [] }] }}
        unit="%"
        label="A&E within 4 hours"
      />,
    );
    expect(screen.getByText(/Only one month is held/i)).toBeInTheDocument();
  });
});

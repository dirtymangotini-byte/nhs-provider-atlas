import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Funnel } from '../api/types';
import { FunnelPlot } from './FunnelPlot';

const funnel: Funnel = {
  key: 'ae_4h',
  label: 'A&E within 4 hours',
  unit: '%',
  higher_is_better: true,
  average: 90,
  z: [1.96, 3.09],
  denominator_label: 'A&E attendances',
  note: '',
  points: [
    { code: 'AAA', name: 'A Trust', value: 91, denominator: 8000, outside: 0 },
    { code: 'BBB', name: 'B Trust', value: 93, denominator: 9000, outside: 0 },
    { code: 'CCC', name: 'C Trust', value: 70, denominator: 1200, outside: 2, p_value: 0.001, q_value: 0.04, bh_survives: false },
    { code: 'DDD', name: 'D Trust', value: 99, denominator: 20000, outside: 0 },
    { code: 'EEE', name: 'E Trust', value: 84, denominator: 3000, outside: 1, p_value: 0.001, q_value: 0.01, bh_survives: true },
    { code: 'FFF', name: 'F Trust', value: 92, denominator: 6000, outside: 0 },
  ],
};

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

vi.stubGlobal('ResizeObserver', ResizeObserverStub);

afterEach(cleanup);

describe('FunnelPlot', () => {
  it('explains what the curve means', () => {
    render(<FunnelPlot funnel={funnel} />);
    expect(screen.getByText(/range expected from chance and overdispersion/i)).toBeInTheDocument();
    expect(screen.getByText(/2 SD and 3 SD limits/i)).toBeInTheDocument();
  });

  it('lists trusts outside the limits and marks the most extreme', () => {
    render(<FunnelPlot funnel={funnel} />);
    expect(screen.getByText(/Worth a look \(2\)/)).toBeInTheDocument();
    expect(screen.getByText(/1 survive correction/)).toBeInTheDocument();
    expect(screen.getByText('C Trust')).toBeInTheDocument();
    expect(screen.getByText('E Trust')).toBeInTheDocument();
    expect(screen.getAllByText(/outside 3 SD/).length).toBeGreaterThan(0);
    expect(screen.getByText(/not after BH/)).toBeInTheDocument();
    expect(screen.getByText(/survives BH/)).toBeInTheDocument();
  });

  it('calls onPick with the trust code', () => {
    const onPick = vi.fn();
    render(<FunnelPlot funnel={funnel} onPick={onPick} />);
    fireEvent.click(screen.getByText('C Trust'));
    expect(onPick).toHaveBeenCalledWith('CCC');
  });

  it('says so when fewer than five trusts have a figure', () => {
    render(<FunnelPlot funnel={{ ...funnel, points: funnel.points.slice(0, 3) }} />);
    expect(screen.getByText(/Fewer than five trusts/i)).toBeInTheDocument();
  });
});

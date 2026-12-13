import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TravelTime } from './TravelTime';

const origin = { lat: 51.5072, lon: -0.1276, label: 'SW1A 1AA' };
const destinations = [
  { lat: 51.5033, lon: -0.1195, code: 'R1H', name: 'First trust', km: 1.2 },
  { lat: 51.49, lon: -0.2, code: 'R2H', name: 'Second trust', km: 6.4 },
];

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('TravelTime', () => {
  it('does not call the routing service before the reader asks', () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    render(<TravelTime origin={origin} destinations={destinations} />);
    expect(screen.getByRole('button', { name: 'Add estimated drive times' })).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('shows minutes and road distance after a successful request', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        json: async () => ({ code: 'Ok', routes: [{ distance: 12_340, duration: 930 }] }),
      })),
    );
    render(<TravelTime origin={origin} destinations={destinations.slice(0, 1)} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add estimated drive times' }));
    await waitFor(() => expect(screen.getByText('16 min')).toBeTruthy());
    expect(screen.getByText(/12.3 km by road/)).toBeTruthy();
    expect(screen.getByText(/OSRM demo, no live traffic/)).toBeTruthy();
    expect(screen.getByRole('status').textContent).toContain('Drive times added');
  });

  it('says when a drive time is not available', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new Error('offline'))));
    render(<TravelTime origin={origin} destinations={destinations.slice(0, 1)} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add estimated drive times' }));
    await waitFor(() => expect(screen.getByText('Drive time not available')).toBeTruthy());
    expect(screen.getByRole('status').textContent).toContain('not available');
  });

  it('shows the car, privacy and straight-line limits', () => {
    render(<TravelTime origin={origin} destinations={destinations} />);
    expect(screen.getByText(/Car only/)).toBeTruthy();
    expect(screen.getByText(/No postcode text, name or account data is sent/)).toBeTruthy();
    expect(screen.getByText(/does not include waiting, parking or live traffic/)).toBeTruthy();
  });
});

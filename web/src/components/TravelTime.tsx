import { useEffect, useRef, useState } from 'react';
import {
  fetchTravelTimes,
  type TravelDestination,
  type TravelEstimate,
  type TravelPoint,
} from '../lib/travel';
import './TravelTime.css';

type Status = 'idle' | 'loading' | 'done';

export type TravelTimeState = {
  status: Status;
  results: Record<string, TravelEstimate | null>;
};

type Props = {
  origin: TravelPoint & { label?: string };
  destinations: TravelDestination[];
  onState?: (state: TravelTimeState) => void;
};

function kmText(km: number): string {
  return `${km.toFixed(1)} km`;
}

export function TravelTime({ origin, destinations, onState }: Props) {
  const [status, setStatus] = useState<Status>('idle');
  const [results, setResults] = useState<Record<string, TravelEstimate | null>>({});
  const [message, setMessage] = useState('');
  const abortRef = useRef<AbortController | null>(null);
  const destinationKey = destinations.map((row) => row.code).join('|');

  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  useEffect(() => {
    abortRef.current?.abort();
    setStatus('idle');
    setResults({});
    setMessage('');
  }, [destinationKey]);

  useEffect(() => {
    onState?.({ status, results });
  }, [onState, results, status]);

  async function start() {
    if (destinations.length === 0) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setStatus('loading');
    setMessage('');
    setResults({});

    const values = await fetchTravelTimes(origin, destinations, { signal: controller.signal });
    if (controller.signal.aborted) return;

    const next: Record<string, TravelEstimate | null> = {};
    destinations.forEach((destination, index) => {
      next[destination.code] = values[index] ?? null;
    });
    setResults(next);
    setStatus('done');
    const missing = values.filter((value) => value === null).length;
    setMessage(
      missing === 0
        ? 'Drive times added for every option.'
        : `${missing} drive time${missing === 1 ? ' is' : 's are'} not available. The straight-line distance is still shown.`,
    );
  }

  return (
    <section className="travel-time" aria-label="Estimated car travel time">
      <div className="travel-time-head">
        <div>
          <h3 className="label">Estimated car travel time</h3>
          <p className="fine">
            Car only. Public transport, walking and live traffic are not held.
          </p>
        </div>
        <button
          type="button"
          className="pc-button travel-button"
          onClick={() => void start()}
          disabled={status === 'loading' || destinations.length === 0}
        >
          {status === 'loading'
            ? 'Adding drive times…'
            : status === 'done'
              ? 'Refresh drive times'
              : 'Add estimated drive times'}
        </button>
      </div>

      <p className="fine travel-privacy">
        Only when you ask, this browser sends the origin coordinate and the trust coordinates to
        the public OSRM demo routing service. No postcode text, name or account data is sent. A
        route is an estimate. It does not include waiting, parking or live traffic.
      </p>

      {status !== 'idle' && (
        <div className="table-wrap" tabIndex={0}>
          <table className="results-table travel-table">
            <caption className="fine">
              Straight-line distance and estimated car time from {origin.label ?? 'this place'}.
              A missing route is not replaced with a guessed speed.
            </caption>
            <thead>
              <tr>
                <th scope="col">Trust</th>
                <th scope="col">Straight-line</th>
                <th scope="col">Estimated car time</th>
              </tr>
            </thead>
            <tbody>
              {destinations.map((destination) => {
                const estimate = results[destination.code];
                return (
                  <tr key={destination.code}>
                    <th scope="row">{destination.name}</th>
                    <td>{kmText(destination.km)}</td>
                    <td>
                      {status === 'loading' ? (
                        <span className="fine">Loading…</span>
                      ) : estimate ? (
                        <>
                          <b>{estimate.minutes} min</b>
                          <span className="subline">
                            {kmText(estimate.km)} by road · OSRM demo, no live traffic
                          </span>
                        </>
                      ) : (
                        <span className="fine">Drive time not available</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <p className="fine travel-message" role="status" aria-live="polite">
        {message}
      </p>
    </section>
  );
}

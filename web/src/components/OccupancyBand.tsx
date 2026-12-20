import type { Occupancy } from '../api/types';
import { CsvButton } from './CsvButton';
import './OccupancyBand.css';

type Props = {
  occupancy: Occupancy;
  compact?: boolean;
};

export function OccupancyBand({ occupancy, compact = false }: Props) {
  if (occupancy.value === null) {
    return (
      <p className="fine">
        No bed occupancy figure is held for this trust, so the bands cannot be drawn.
      </p>
    );
  }

  const position = Math.min(Math.max(occupancy.value, 70), 105);

  return (
    <div className={`occ ${compact ? 'occ-compact' : ''}`}>
      <div className="occ-head">
        <span className="occ-value">{occupancy.value.toFixed(1)}%</span>
        <span className={`occ-chip occ-${occupancy.band ?? 'unknown'}`}>{occupancy.band_label}</span>
      </div>

      <div className="occ-track" role="img" aria-label={`Occupancy ${occupancy.value.toFixed(1)}% against 85%, 92% and 100%`}>
        <span className="occ-zone occ-zone-low" />
        <span className="occ-zone occ-zone-watch" />
        <span className="occ-zone occ-zone-high" />
        <span className="occ-marker" style={{ left: `${((position - 70) / 35) * 100}%` }} />
        <span className="occ-line occ-line-85" style={{ left: `${((85 - 70) / 35) * 100}%` }} />
        <span className="occ-line occ-line-92" style={{ left: `${((92 - 70) / 35) * 100}%` }} />
        <span className="occ-line occ-line-100" style={{ left: `${((100 - 70) / 35) * 100}%` }} />
      </div>
      <div className="occ-scale fine" aria-hidden="true">
        <span>70%</span>
        <span>85%</span>
        <span>92%</span>
        <span>100%</span>
      </div>

      {!compact && (
        <>
          <p className="fine">
            {occupancy.months_above_92 !== null && occupancy.months_checked > 0
              ? `${occupancy.months_above_92} of the last ${occupancy.months_checked} months were above 92%.`
              : 'Not enough months to count how often occupancy passed 92%.'}
          </p>
          <ul className="occ-thresholds fine">
            {occupancy.thresholds.map((threshold) => (
              <li key={threshold.value}>
                <strong>{threshold.value}%</strong> {threshold.label} — {threshold.source}
              </li>
            ))}
          </ul>
          <p className="fine">{occupancy.note}</p>
          <div className="csv-action">
            <CsvButton
              filename="bed-occupancy-latest"
              headers={['Measure', 'Value', 'Band', 'Months above 92%', 'Months checked']}
              rows={[
                [
                  'General and acute bed occupancy',
                  `${occupancy.value.toFixed(1)}%`,
                  occupancy.band_label ?? 'Not held',
                  occupancy.months_above_92 ?? 'Not held',
                  occupancy.months_checked,
                ],
              ]}
              meta={{
                source: 'NHS England bed availability and occupancy statistics; thresholds: RCEM, NICE NG94 and NHS England planning guidance',
                period: 'Latest published month held for this trust',
                note: occupancy.note,
              }}
            />
          </div>
        </>
      )}
    </div>
  );
}

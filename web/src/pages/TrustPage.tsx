import { useQuery } from '@tanstack/react-query';
import L from 'leaflet';
import { useEffect, useRef } from 'react';
import { Link, useParams } from 'react-router-dom';
import { fetchTrust } from '../api/client';
import type { TrustMeasure } from '../api/types';
import { RatingBadge } from '../components/RatingBadge';
import { TrustTrend } from '../components/TrustTrend';
import { statusLabel, typeLabel } from '../lib/format';
import {
  comparableNote,
  directionTone,
  formatDelta,
  formatFigure,
  gapText,
  periodLabel,
  periodRangeLabel,
} from '../lib/trusts';
import './TrustPage.css';

function TrustMap({ lat, lon, name }: { lat: number; lon: number; name: string }) {
  const container = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!container.current) return;
    const map = L.map(container.current, {
      center: [lat, lon],
      zoom: 13,
      scrollWheelZoom: false,
      zoomControl: true,
    });
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom: 19,
    }).addTo(map);
    L.circleMarker([lat, lon], {
      radius: 9,
      weight: 0,
      fillColor: '#8a2b3c',
      fillOpacity: 0.9,
    })
      .addTo(map)
      .bindPopup(name);
    return () => {
      map.remove();
    };
  }, [lat, lon, name]);

  return <div ref={container} className="map" role="application" aria-label={`Map of ${name}`} />;
}

function MeasureCard({ measure }: { measure: TrustMeasure }) {
  const first = measure.values[0]?.[0] ?? null;
  const last = measure.values[measure.values.length - 1]?.[0] ?? null;
  const range = periodRangeLabel(first, last);

  return (
    <section className="trust-figure" aria-label={measure.label}>
      <div className="trust-figure-head">
        <h3 className="label">{measure.label}</h3>
        <span className="trust-latest">{formatFigure(measure.latest, measure.unit)}</span>
      </div>
      <p className="fine">
        {periodLabel(last)}
        {measure.change !== null && ` · ${formatDelta(measure.change, measure.unit)}`}
        <span className={`glance-chip ${directionTone(measure.direction)}`}>
          {measure.direction}
        </span>
      </p>
      <TrustTrend values={measure.values} unit={measure.unit} label={measure.label} />
      <p className="fine trust-range">{range}</p>
    </section>
  );
}

export function TrustPage() {
  const params = useParams();
  const code = (params.code ?? '').toUpperCase();
  const { data, isPending, isError } = useQuery({
    queryKey: ['trust', code],
    queryFn: () => fetchTrust(code),
    enabled: Boolean(code),
    retry: false,
    staleTime: Infinity,
  });

  if (isPending) {
    return (
      <div className="container page">
        <p className="eyebrow">Trust</p>
        <p className="lede">Loading trust…</p>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="container page">
        <p className="eyebrow">Trust</p>
        <h1 className="display">No trust with this code.</h1>
        <p className="lede">
          The code {code || '(none)'} is not in the atlas. Go back to the{' '}
          <Link to="/trusts">trust list</Link>.
        </p>
      </div>
    );
  }

  const located = data.lat !== null && data.lon !== null;

  return (
    <div className="container page trust-page">
      <Link to="/trusts" className="back">
        ← All trusts
      </Link>

      <p className="eyebrow">
        {typeLabel(data.type)} · {data.region ?? 'England'}
      </p>
      <h1 className="display">{data.name}</h1>

      <div className="trust-head">
        <section aria-label="Details">
          {data.address.length > 0 && (
            <address className="address">
              {data.address.map((line) => (
                <span key={line}>{line}</span>
              ))}
            </address>
          )}

          <dl className="meta">
            <div className="meta-row">
              <dt>ODS code</dt>
              <dd className="mono">{data.code}</dd>
            </div>
            <div className="meta-row">
              <dt>Type</dt>
              <dd>{typeLabel(data.type)}</dd>
            </div>
            <div className="meta-row">
              <dt>Sector</dt>
              <dd>{data.sector}</dd>
            </div>
            <div className="meta-row">
              <dt>Status</dt>
              <dd>{statusLabel(data.status)}</dd>
            </div>
            <div className="meta-row">
              <dt>Region</dt>
              <dd>{data.region ?? 'Not recorded'}</dd>
            </div>
            <div className="meta-row">
              <dt>CQC rating</dt>
              <dd>
                <RatingBadge rating={data.rating} />
                {data.rating_date && <span className="subline">Rated {data.rating_date}</span>}
              </dd>
            </div>
          </dl>

          {!data.rating && (
            <p className="fine">
              The CQC rates individual locations, not trust head offices, so there is no rating at
              this level. Open a site from the{' '}
              <Link to="/explore">directory</Link> to see its rating.
            </p>
          )}

          {data.cqc_url && (
            <a className="external" href={data.cqc_url} target="_blank" rel="noreferrer">
              See the CQC record ↗
            </a>
          )}
        </section>

        <section aria-label="Location">
          {located ? (
            <div className="detail-map">
              <TrustMap lat={data.lat as number} lon={data.lon as number} name={data.name} />
            </div>
          ) : (
            <p className="muted">This trust has no coordinate, so it cannot go on the map.</p>
          )}
          <p className="fine">Postcode {data.postcode ?? 'not recorded'}.</p>
        </section>
      </div>

      <section className="trust-standards" aria-label="Standards">
        <div className="chart-title">
          <h2 className="label">Standards</h2>
          <span className="fine">Gap in percentage points</span>
        </div>
        {data.standards.length === 0 ? (
          <p className="muted">No standard applies to the figures held for this trust.</p>
        ) : (
          <div className="table-wrap">
            <table className="results-table">
              <thead>
                <tr>
                  <th scope="col">Standard</th>
                  <th scope="col">This trust</th>
                  <th scope="col">Gap</th>
                </tr>
              </thead>
              <tbody>
                {data.standards.map((standard) => (
                  <tr key={standard.key}>
                    <td className="name-cell">
                      {standard.label}
                      <span className="subline">{standard.basis}</span>
                    </td>
                    <td>{formatFigure(standard.value, standard.unit)}</td>
                    <td>
                      {gapText(standard.gap, standard.threshold, standard.unit)}
                      <span className={`glance-chip ${standard.met ? 'good' : 'bad'}`}>
                        {standard.met ? 'met' : 'not met'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="trust-measures" aria-label="Every figure we hold">
        <div className="chart-title">
          <h2 className="label">Every figure we hold</h2>
          <span className="fine">
            {data.measures.length} measure{data.measures.length === 1 ? '' : 's'}
          </span>
        </div>
        {data.measures.length === 0 ? (
          <p className="muted">No data held for this trust.</p>
        ) : (
          <div className="trust-figures">
            {data.measures.map((measure) => (
              <MeasureCard key={measure.key} measure={measure} />
            ))}
          </div>
        )}
      </section>

      <section className="trust-comparables" aria-label="Comparable figures">
        <div className="chart-title">
          <h2 className="label">Comparable figures</h2>
          <span className="fine">Raw counts next to a ratio</span>
        </div>
        {data.comparable.length === 0 ? (
          <p className="muted">No comparable figure is held for this trust.</p>
        ) : (
          <div className="trust-figures">
            {data.comparable.map((measure) => (
              <section className="trust-figure" key={measure.key} aria-label={measure.label}>
                <div className="trust-figure-head">
                  <h3 className="label">{measure.label}</h3>
                  <span className="trust-latest">
                    {formatFigure(measure.latest, measure.unit)}
                  </span>
                </div>
                <p className="fine">
                  {periodLabel(measure.values[measure.values.length - 1]?.[0] ?? null)}
                  {measure.change !== null && ` · ${formatDelta(measure.change, measure.unit)}`}
                </p>
                <p className="fine trust-note">{comparableNote(measure.key)}</p>
              </section>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

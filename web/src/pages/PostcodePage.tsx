import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { fetchDistricts, fetchSiteIndex, fetchTrust } from '../api/client';
import type { TrustDetail, TrustMeasure } from '../api/types';
import { MapView, type MapMarker } from '../components/MapView';
import { RatingBadge } from '../components/RatingBadge';
import { TravelTime } from '../components/TravelTime';
import { formatNumber } from '../lib/format';
import { formatDistance, nearest, parsePostcode, type Point, type Postcode } from '../lib/geo';
import { monthLabel } from '../lib/standards';
import './PostcodePage.css';

type Place = Point & { source: 'postcodes.io' | 'saved' };

const POSTCODES_IO = 'https://api.postcodes.io/postcodes/';
const TIMEOUT_MS = 4000;

function measureOf(detail: TrustDetail | undefined, key: string): TrustMeasure | undefined {
  if (!detail) return undefined;
  return [...detail.measures, ...detail.comparable].find((measure) => measure.key === key);
}

function formatMeasure(measure: TrustMeasure | undefined): string {
  if (!measure || measure.latest === null) return '—';
  if (measure.unit === '%') return `${measure.latest.toFixed(1)}%`;
  if (measure.unit === 'per 1,000 attendances') return measure.latest.toFixed(1);
  return formatNumber(Math.round(measure.latest));
}

function periodOf(measure: TrustMeasure | undefined): string {
  const latest = measure?.values[measure.values.length - 1];
  return latest ? monthLabel(latest[0]) : '—';
}

async function placeFromPostcodesIo(postcode: Postcode): Promise<Place | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(`${POSTCODES_IO}${encodeURIComponent(postcode.normalised)}`, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) return null;
    const body = (await response.json()) as {
      result?: { latitude?: number; longitude?: number };
    };
    const lat = body.result?.latitude;
    const lon = body.result?.longitude;
    if (typeof lat !== 'number' || typeof lon !== 'number') return null;
    return { lat, lon, source: 'postcodes.io' };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function TrustHit({
  code,
  name,
  km,
  rating,
}: {
  code: string;
  name: string;
  km: number;
  rating: string | null;
}) {
  const { data: detail } = useQuery({
    queryKey: ['trust', code],
    queryFn: () => fetchTrust(code),
    staleTime: Infinity,
    retry: 0,
  });

  const ae = measureOf(detail, 'ae_4h');
  const rtt = measureOf(detail, 'rtt_18_weeks');
  const cancer = measureOf(detail, 'cancer_62d');
  const waits = measureOf(detail, 'ae_12h_per_1000');

  return (
    <article className="pc-card">
      <div className="pc-card-head">
        <h3 className="pc-name">
          <Link to={`/trusts?trust=${code}`}>{name}</Link>
        </h3>
        <span className="pc-dist">{formatDistance(km)}</span>
      </div>
      <div className="pc-card-meta">
        <RatingBadge rating={rating} />
        <span className="fine">{detail ? periodOf(ae) : 'Loading figures…'}</span>
      </div>
      <dl className="pc-stats">
        <div className="pc-stat">
          <dt>A&amp;E within 4 hours</dt>
          <dd>{formatMeasure(ae)}</dd>
        </div>
        <div className="pc-stat">
          <dt>RTT within 18 weeks</dt>
          <dd>{formatMeasure(rtt)}</dd>
        </div>
        <div className="pc-stat">
          <dt>Cancer 62-day</dt>
          <dd>{formatMeasure(cancer)}</dd>
        </div>
        <div className="pc-stat">
          <dt>12-hour waits per 1,000 A&amp;E visits</dt>
          <dd>{formatMeasure(waits)}</dd>
        </div>
      </dl>
    </article>
  );
}

export function PostcodePage() {
  const [params, setParams] = useSearchParams();
  const [text, setText] = useState(params.get('postcode') ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    postcode: Postcode;
    place: Place;
    trusts: Array<{ code: string; name: string; rating: string | null; km: number }>;
  } | null>(null);

  const index = useQuery({ queryKey: ['site-index'], queryFn: fetchSiteIndex, staleTime: Infinity });
  const districts = useQuery({ queryKey: ['districts'], queryFn: fetchDistricts, staleTime: Infinity });
  const autoRan = useRef<string | null>(null);

  async function runSearch(raw: string) {
    setError(null);
    setResult(null);

    const postcode = parsePostcode(raw);
    if (!postcode) {
      setError('That does not look like a UK postcode. Try a full one, such as SW1A 1AA.');
      return;
    }
    if (!index.data) {
      setError('The trust list could not be loaded. Reload the page and try again.');
      return;
    }

    setBusy(true);
    let place = await placeFromPostcodesIo(postcode);

    if (!place) {
      let table = districts.data;
      if (!table) {
        const retry = await districts.refetch();
        table = retry.data;
      }
      const saved = table?.districts[postcode.outward];
      if (saved) place = { lat: saved[0], lon: saved[1], source: 'saved' };
    }

    if (!place) {
      setBusy(false);
      setError(
        `We could not place ${postcode.formatted}. Check the postcode, or try another one nearby.`,
      );
      return;
    }

    const hits = nearest(place, index.data.trusts, 5).map((trust) => ({
      code: trust.code,
      name: trust.name,
      rating: trust.rating,
      km: trust.km,
    }));

    setBusy(false);
    if (hits.length === 0) {
      setError('No trust with a location was found near that postcode.');
      return;
    }
    setResult({ postcode, place, trusts: hits });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const next = new URLSearchParams(params);
    const value = text.trim();
    if (value) next.set('postcode', value);
    else next.delete('postcode');
    autoRan.current = value;
    setParams(next, { replace: true });
    void runSearch(text);
  }

  const travelDestinations = useMemo(() => {
    if (!result || !index.data) return [];
    return result.trusts
      .map((hit) => {
        const trust = index.data.trusts.find((row) => row.code === hit.code);
        if (!trust || trust.lat == null || trust.lon == null) return null;
        return {
          code: trust.code,
          name: trust.name,
          lat: trust.lat,
          lon: trust.lon,
          km: hit.km,
        };
      })
      .filter((row): row is NonNullable<typeof row> => row !== null);
  }, [index.data, result]);

  const mapPoints = useMemo<MapMarker[]>(() => {
    if (!result || !index.data) return [];
    return result.trusts
      .map((hit) => index.data.trusts.find((trust) => trust.code === hit.code))
      .filter((trust) => trust && trust.lat != null && trust.lon != null)
      .map((trust) => ({
        id: trust!.code,
        name: trust!.name,
        type: 'nhs_trust',
        town: null,
        postcode: trust!.postcode,
        region: trust!.region,
        rating: trust!.rating,
        lat: trust!.lat,
        lon: trust!.lon,
        href: `/trusts/${trust!.code}`,
      }));
  }, [index.data, result]);

  useEffect(() => {
    const value = params.get('postcode');
    if (!value || !index.data || autoRan.current === value) return;
    autoRan.current = value;
    setText(value);
    void runSearch(value);
    // runSearch is stable enough for this one-shot URL replay.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index.data, params]);

  return (
    <div className="container page">
      <header className="page-head">
        <p className="eyebrow">Postcode check</p>
        <h1 className="display">What is near a postcode?</h1>
        <p className="lede">
          Type a postcode to see the nearest NHS trusts, nearest first, with the distance and
          their latest published figures.
        </p>
      </header>

      <form className="pc-form" onSubmit={submit}>
        <label className="field" htmlFor="postcode">
          <span>Postcode</span>
          <input
            id="postcode"
            name="postcode"
            type="text"
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder="SW1A 1AA"
            autoComplete="postal-code"
            spellCheck={false}
          />
        </label>
        <button type="submit" className="pc-button" disabled={busy || !index.data}>
          {busy ? 'Finding…' : 'Find trusts'}
        </button>
      </form>

      {!index.data && !index.isError && <p className="fine pc-loading">Loading the trust list…</p>}
      {index.isError && (
        <p className="pc-notice" role="alert">
          The trust list could not be loaded. Reload the page and try again.
        </p>
      )}

      {error && <p className="pc-notice" role="alert">{error}</p>}

      {result && (
        <section className="pc-results" aria-label="Nearest trusts">
          <div className="pc-source">
            <p className="label">
              {result.trusts.length} nearest trusts to {result.postcode.formatted}
            </p>
            <p className="fine">
              {result.place.source === 'postcodes.io'
                ? 'Location from postcodes.io.'
                : 'postcodes.io did not answer, so the location comes from the saved district table.'}
            </p>
          </div>
          <div className="pc-map">
            <MapView points={mapPoints} fitToPoints radius={6} />
            <p className="fine">
              Map: {mapPoints.length} nearest trusts, drawn on one canvas with marker clustering.
              The list below is the same set in text. Straight-line distance.
            </p>
          </div>
          <div className="pc-list">
            {result.trusts.map((trust) => (
              <TrustHit key={trust.code} {...trust} />
            ))}
          </div>
          <TravelTime origin={result.place} destinations={travelDestinations} />
          <p className="fine">
            Distances above are straight-line from the postcode to the trust's main site. Drive
            times are separate estimates and do not change the distance. Figures are the latest
            month the site holds for each trust.
          </p>
        </section>
      )}
    </div>
  );
}

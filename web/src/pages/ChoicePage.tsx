import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { fetchChoices, fetchDistricts } from '../api/client';
import { MapView, type MapMarker } from '../components/MapView';
import { rankChoices, weeksSaved, type ChoiceRanking } from '../lib/choices';
import { formatDistance, parsePostcode, type Point, type Postcode } from '../lib/geo';
import './PostcodePage.css';
import './JourneyPages.css';

const POSTCODES_IO = 'https://api.postcodes.io/postcodes/';
const TIMEOUT_MS = 4000;

type Place = Point & { source: 'postcodes.io' | 'saved' };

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

export function ChoicePage() {
  const [params, setParams] = useSearchParams();
  const [text, setText] = useState(params.get('postcode') ?? '');
  const [radius, setRadius] = useState(Number(params.get('radius') ?? 10));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    postcode: Postcode;
    place: Place;
    ranking: ChoiceRanking;
  } | null>(null);
  const autoRan = useRef<string | null>(null);

  const choices = useQuery({
    queryKey: ['choices'],
    queryFn: fetchChoices,
    staleTime: Infinity,
  });
  const districts = useQuery({
    queryKey: ['districts'],
    queryFn: fetchDistricts,
    staleTime: Infinity,
  });

  async function runSearch(raw: string, miles: number) {
    setError(null);
    setResult(null);
    const postcode = parsePostcode(raw);
    if (!postcode) {
      setError('That does not look like a UK postcode. Try a full one, such as SW1A 1AA.');
      return;
    }
    if (!choices.data) {
      setError('The choice file could not be loaded. Reload the page and try again.');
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
      setError(`We could not place ${postcode.formatted}. Check the postcode, or try another one nearby.`);
      return;
    }
    setBusy(false);
    setResult({
      postcode,
      place,
      ranking: rankChoices(choices.data.options, place, miles),
    });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const next = new URLSearchParams(params);
    const value = text.trim();
    if (value) next.set('postcode', value);
    else next.delete('postcode');
    next.set('radius', String(radius));
    autoRan.current = value;
    setParams(next, { replace: true });
    void runSearch(text, radius);
  }

  useEffect(() => {
    const value = params.get('postcode');
    if (!value || !choices.data || autoRan.current === value) return;
    autoRan.current = value;
    const miles = Number(params.get('radius') ?? 10);
    setText(value);
    setRadius(miles);
    void runSearch(value, miles);
    // One-shot replay from the address.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [choices.data, params]);

  const mapPoints = useMemo<MapMarker[]>(() => {
    const options = result
      ? [...result.ranking.measured, ...result.ranking.unmeasured]
      : choices.data?.options ?? [];
    return options.map((option) => ({
      id: option.id,
      name: option.provider_name,
      type: option.sector === 'nhs' ? 'nhs_trust' : 'independent_site',
      town: null,
      postcode: option.postcode,
      region: option.region,
      rating: null,
      lat: option.lat,
      lon: option.lon,
      href: option.sector === 'nhs' ? `/trusts/${option.provider_code}` : null,
    }));
  }, [choices.data, result]);

  const allMeasured = result?.ranking.measured ?? [];
  const measured = allMeasured.slice(0, 30);
  const nearestNhs = useMemo(
    () =>
      allMeasured
        .filter((option) => option.sector === 'nhs')
        .reduce<(typeof allMeasured)[number] | null>(
          (nearest, option) =>
            nearest === null || option.distance_km < nearest.distance_km ? option : nearest,
          null,
        ),
    [allMeasured],
  );
  const independent = result?.ranking.unmeasured.filter((option) => option.sector === 'independent') ?? [];
  const independentMeasured = result?.ranking.measured.filter((option) => option.sector === 'independent') ?? [];
  const otherNhs = result?.ranking.unmeasured.filter((option) => option.sector === 'nhs') ?? [];

  return (
    <div className="container page journey-page choice-page">
      <header className="page-head">
        <p className="eyebrow">Patient or GP</p>
        <h1 className="display">Which nearby option should I choose?</h1>
        <p className="lede">
          Enter a postcode and a radius. One main site per NHS trust and the independent providers are
          placed on the same ground. The ranking uses the published wait and diagnostic breach
          figures, and says where a figure is missing.
        </p>
      </header>

      <form className="pc-form choice-form" onSubmit={submit}>
        <label className="field" htmlFor="choice-postcode">
          <span>Postcode</span>
          <input
            id="choice-postcode"
            name="postcode"
            type="text"
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder="SW1A 1AA"
            autoComplete="postal-code"
            spellCheck={false}
          />
        </label>
        <label className="field" htmlFor="choice-radius">
          <span>Radius</span>
          <select
            id="choice-radius"
            value={radius}
            onChange={(event) => setRadius(Number(event.target.value))}
          >
            {[5, 10, 20, 30, 50].map((miles) => (
              <option key={miles} value={miles}>
                {miles} miles
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className="pc-button" disabled={busy || !choices.data}>
          {busy ? 'Ranking…' : 'Rank options'}
        </button>
      </form>

      {!choices.data && !choices.isError && <p className="fine">Loading the choice file…</p>}
      {choices.isError && (
        <p className="pc-notice" role="alert">
          The choice file could not be loaded. Rebuild the public data and reload.
        </p>
      )}
      {error && <p className="pc-notice" role="alert">{error}</p>}

      {choices.data && (
        <section aria-label="Options on a map">
          <div className="chart-title">
            <h2 className="label">
              {result ? 'Options inside the radius' : 'Every option in this build'}
            </h2>
            <span className="fine">
              {mapPoints.length} markers · canvas rendering, clustered
            </span>
          </div>
          <MapView points={mapPoints} fitToPoints radius={5} />
          <p className="fine">
            {result
              ? 'The map and the tables below use the same measured and listed options.'
              : 'Before a search, the map shows every NHS site and independent provider in the choice file.'}{' '}
            A marker is a straight-line position, not travel time. The tables are the text equivalent.
          </p>
        </section>
      )}

      {result && (
        <>
          <section className="choice-summary" aria-label="What was found">
            <div>
              <span className="label">Postcode</span>
              <b>{result.postcode.formatted}</b>
              <span className="fine">
                {result.place.source === 'postcodes.io'
                  ? 'Location from postcodes.io.'
                  : 'Location from the saved district table.'}
              </span>
            </div>
            <div>
              <span className="label">Radius</span>
              <b>{result.ranking.radius_miles} miles</b>
              <span className="fine">{result.ranking.radius_km} km straight-line</span>
            </div>
            <div>
              <span className="label">Options nearby</span>
              <b>{result.ranking.measured.length + result.ranking.unmeasured.length}</b>
              <span className="fine">
                {result.ranking.measured.length} measured, {result.ranking.unmeasured.length} without a full measure
              </span>
            </div>
          </section>

          <section aria-label="Ranked options">
            <div className="chart-title">
              <h2 className="label">Ranked by wait, then diagnostic breach</h2>
              <span className="fine">Higher 18-week share first; lower 6-week breach second</span>
            </div>
            {measured.length === 0 ? (
              <p className="fine">
                No option in this radius reports both the RTT 18-week share and the DM01 6-week breach
                rate. Nothing is ranked and no comparison is invented.
              </p>
            ) : (
              <div className="table-wrap" tabIndex={0}>
                <table className="results-table journey-table choice-table">
                  <thead>
                    <tr>
                      <th scope="col">Rank</th>
                      <th scope="col">Option</th>
                      <th scope="col">Distance</th>
                      <th scope="col">RTT within 18 weeks</th>
                      <th scope="col">DM01 6+ weeks</th>
                      <th scope="col">Weeks saved</th>
                    </tr>
                  </thead>
                  <tbody>
                    {measured.map((option, index) => {
                      const saved =
                        option.sector === 'independent' ? weeksSaved(option, nearestNhs) : null;
                      return (
                        <tr key={option.id}>
                          <td className="mono" data-label="Rank">
                            {index + 1}
                          </td>
                          <td className="name-cell" data-label="Option">
                            {option.sector === 'nhs' ? (
                              <Link to={`/trusts/${option.provider_code}`}>{option.provider_name}</Link>
                            ) : (
                              <span>{option.provider_name}</span>
                            )}
                            <span className="subline">
                              {option.site_name !== 'Main trust site' &&
                              option.site_name !== option.provider_name
                                ? `${option.site_name} · ${option.provider_name} · `
                                : ''}
                              {option.sector === 'nhs' ? 'NHS trust main site' : 'Independent provider'}
                            </span>
                          </td>
                          <td data-label="Distance">{formatDistance(option.distance_km)}</td>
                          <td className="mono" data-label="RTT within 18 weeks">
                            {option.rtt_18_weeks?.toFixed(1)}%
                          </td>
                          <td className="mono" data-label="DM01 6+ weeks">
                            {option.diagnostics_6_weeks?.toFixed(1)}%
                          </td>
                          <td data-label="Weeks saved">
                            {option.sector === 'independent'
                              ? saved === null
                                ? 'Not reported'
                                : `${saved.toFixed(1)} weeks fewer`
                              : '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            <p className="fine">
              The 18-week share and the DM01 breach rate are published trust-level figures. They are
              not a median wait in weeks; this build holds no median wait for NHS trusts. Distances
              are straight-line, not travel time. {result.ranking.measured.length > 30
                ? `Showing 30 of ${result.ranking.measured.length} ranked options.`
                : ''}
            </p>
          </section>

          {otherNhs.length > 0 && (
            <section aria-label="NHS trusts not ranked">
              <div className="chart-title">
                <h2 className="label">NHS trusts not ranked for elective choice</h2>
                <span className="fine">{otherNhs.length} in the radius</span>
              </div>
              <p>
                {otherNhs.length} NHS trusts are inside the radius but are not ranked. They are
                mental health, community or ambulance trusts, or they do not report both measures.
                Their RTT share is not an elective choice; no rank and no faster-care claim is made.
              </p>
              <ul className="choice-independent">
                {otherNhs.slice(0, 10).map((option) => (
                  <li key={option.id}>
                    <span>
                      <Link to={`/trusts/${option.provider_code}`}>{option.provider_name}</Link>
                      <span className="fine">
                        {' '}
                        {option.postcode ?? 'no postcode'} · {formatDistance(option.distance_km)}
                      </span>
                    </span>
                    <span className="fine">{option.measure_note}</span>
                  </li>
                ))}
              </ul>
              {otherNhs.length > 10 && (
                <p className="fine">Showing the 10 nearest of {otherNhs.length}.</p>
              )}
            </section>
          )}

          <section aria-label="Independent providers">
            <div className="chart-title">
              <h2 className="label">Independent providers in the radius</h2>
              <span className="fine">
                {independent.length} listed · {independentMeasured.length} with both measures
              </span>
            </div>
            {independent.length === 0 ? (
              <p className="fine">No independent provider from the enonnhs file is inside this radius.</p>
            ) : (
              <>
                <p>
                  {independent.length} independent providers are listed. {independentMeasured.length}{' '}
                  report both measures, so {independentMeasured.length === 0 ? 'none is ranked' : 'they are ranked above'} and
                  {' '}no weeks-saved figure is shown for the rest. This build does not hold a published
                  RTT or DM01 measure for {independent.length - independentMeasured.length} of them.
                </p>
                <ul className="choice-independent">
                  {independent.slice(0, 20).map((option) => (
                    <li key={option.id}>
                      <span>
                        <b>{option.provider_name}</b>
                        <span className="fine">
                          {' '}
                          {option.postcode ?? 'no postcode'} · {formatDistance(option.distance_km)}
                        </span>
                      </span>
                      <span className="fine">{option.measure_note}</span>
                    </li>
                  ))}
                </ul>
                {independent.length > 20 && (
                  <p className="fine">Showing the 20 nearest of {independent.length}.</p>
                )}
              </>
            )}
          </section>
        </>
      )}

      {choices.data && (
        <section className="method-block" aria-label="Method and limits">
          <h2 className="label">Method</h2>
          <p>{choices.data.rule}</p>
          <p className="fine">{choices.data.method}</p>
          <p className="fine">
            Source: {choices.data.source.sites}; {choices.data.source.independent};{' '}
            {choices.data.source.waits}; {choices.data.source.postcodes}. Period: the latest month in
            each trust file, named in the data.
          </p>
          <ul>
            {choices.data.limits.map((limit) => (
              <li key={limit}>{limit}</li>
            ))}
          </ul>
          <p className="fine">
            The independent file lists {choices.data.counts.independent_providers} providers in this
            build. {choices.data.counts.independent_measured} report both RTT and DM01;{' '}
            {choices.data.counts.independent_without_measures} do not. A provider with no measure is
            still listed, but it is not ranked and no faster-care claim is made.
          </p>
        </section>
      )}
    </div>
  );
}

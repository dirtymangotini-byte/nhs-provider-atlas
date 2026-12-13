import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { fetchCoverage, fetchDirectoryIndex, loadDirectoryRegion } from '../api/client';
import { HeadlineStrip } from '../components/HeadlineStrip';
import { Legend } from '../components/Legend';
import { MapView } from '../components/MapView';
import { PageBriefing } from '../components/PageBriefing';
import { formatNumber, groupFor } from '../lib/format';
import { parseBbox } from '../lib/filters';
import { REGIONS } from '../lib/scope';
import { useDebouncedValue } from '../lib/useDebounced';

const MAP_LIMIT = 500;

export function AtlasPage() {
  const [bbox, setBbox] = useState('');
  const debouncedBbox = useDebouncedValue(bbox, 400);
  const [params] = useSearchParams();
  const [region, setRegion] = useState(() => {
    const short = params.get('region');
    return REGIONS.find((item) => item.code === short)?.slug ?? '';
  });
  const [hidden, setHidden] = useState<Set<string>>(new Set());

  const { data: coverage } = useQuery({ queryKey: ['coverage'], queryFn: fetchCoverage });
  const { data: directory } = useQuery({
    queryKey: ['directory-index'],
    queryFn: fetchDirectoryIndex,
  });
  const { data: loaded, isPending } = useQuery({
    queryKey: ['directory-region', region],
    queryFn: () => loadDirectoryRegion(region),
    enabled: Boolean(region),
    staleTime: Infinity,
  });

  const inView = useMemo(() => {
    const box = parseBbox(debouncedBbox);
    return (loaded ?? [])
      .map((detail) => detail.provider)
      .filter((provider) => provider.lat !== null && provider.lon !== null)
      .filter((provider) => {
        if (!box) return true;
        return (
          provider.lat! >= box.minLat &&
          provider.lat! <= box.maxLat &&
          provider.lon! >= box.minLon &&
          provider.lon! <= box.maxLon
        );
      });
  }, [loaded, debouncedBbox]);

  // Draw an even sample, not the first N rows, so every type shows on the map.
  const points = useMemo(() => {
    if (inView.length <= MAP_LIMIT) return inView;
    const step = inView.length / MAP_LIMIT;
    return Array.from({ length: MAP_LIMIT }, (_, index) => inView[Math.floor(index * step)]);
  }, [inView]);

  // The legend counts everything in view, not only the dots that fit on the map.
  const counts = useMemo(() => {
    const tally = new Map<string, number>();
    for (const provider of inView) {
      const group = groupFor(provider.type);
      tally.set(group.id, (tally.get(group.id) ?? 0) + 1);
    }
    return tally;
  }, [inView]);

  const toggle = (groupId: string) => {
    setHidden((previous) => {
      const next = new Set(previous);
      if (next.has(groupId)) next.delete(groupId);
      else next.add(groupId);
      return next;
    });
  };

  return (
    <div className="atlas-page">
      <section className="container atlas-head">
        <p className="eyebrow">England · Open data</p>
        <h1 className="display">Every health and care provider, on one map.</h1>
        <p className="lede">
          GP practices, dentists, pharmacies, hospitals, care homes and home-care agencies,
          joined from NHS England and the Care Quality Commission into one dataset. Search it in{' '}
          <Link to="/explore">Explore</Link>, or read the shape of the country in{' '}
          <Link to="/coverage">Coverage</Link>.
        </p>
        <div className="field atlas-region">
          <label htmlFor="atlas-region">Region to load</label>
          <select
            id="atlas-region"
            value={region}
            onChange={(event) => {
              setRegion(event.target.value);
              setBbox('');
            }}
          >
            <option value="">Choose a region…</option>
            {directory?.regions.map((item) => (
              <option key={item.slug} value={item.slug}>
                {item.name} ({formatNumber(item.count)})
              </option>
            ))}
          </select>
        </div>
      </section>

      <div className="container">
        <PageBriefing page="atlas" />
      </div>

      <section className="map-section" aria-label="Map of providers">
        <div className="container map-caption">
          <span className="label">Providers in view</span>
          <span className="map-count">
            {!region
              ? '—'
              : isPending && !loaded
                ? 'Loading…'
                : loaded
                  ? `${formatNumber(points.length)} of ${formatNumber(loaded.length)} loaded`
                  : '—'}
          </span>
        </div>
        <div className="map-frame">
          <MapView points={points} onBoundsChange={setBbox} hiddenGroups={hidden} />
          <Legend counts={counts} hidden={hidden} onToggle={toggle} />
        </div>
        <div className="container map-foot">
          <p>
            {!region
              ? 'Choose a region to load its providers. The directory is split by region and service type so it opens fast on a phone.'
              : `Up to ${MAP_LIMIT} dots are drawn from the loaded region. Move or zoom the map to change what is in view.`}
          </p>
          <p className="fine">
            Dots are individual ODS organisations and CQC locations with a postcode coordinate.
          </p>
        </div>
        <details className="container map-data">
          <summary>Text list of providers on the map</summary>
          <ul>
            {points.slice(0, 50).map((provider) => (
              <li key={provider.id}>
                <Link to={`/providers/${provider.id}`}>{provider.name}</Link>
                <span className="fine">
                  {' '}
                  {provider.postcode ?? 'No postcode'}
                </span>
              </li>
            ))}
          </ul>
          {points.length > 50 && (
            <p className="fine">
              Showing the first 50 of {formatNumber(points.length)}. The map holds the full set.
            </p>
          )}
        </details>
      </section>

      <div className="container">
        <HeadlineStrip coverage={coverage} />
      </div>
    </div>
  );
}

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchCoverage, fetchProviders, mapQuery } from '../api/client';
import { HeadlineStrip } from '../components/HeadlineStrip';
import { Legend } from '../components/Legend';
import { MapView } from '../components/MapView';
import { formatNumber, groupFor } from '../lib/format';
import { useDebouncedValue } from '../lib/useDebounced';

export function AtlasPage() {
  const [bbox, setBbox] = useState('');
  const debouncedBbox = useDebouncedValue(bbox, 400);
  const [hidden, setHidden] = useState<Set<string>>(new Set());

  const { data: coverage } = useQuery({ queryKey: ['coverage'], queryFn: fetchCoverage });
  const { data: page, isPending, isError } = useQuery({
    queryKey: ['map', debouncedBbox],
    queryFn: () => fetchProviders(mapQuery(debouncedBbox)),
    enabled: debouncedBbox.length > 0,
    placeholderData: keepPreviousData,
  });

  const points = page?.items ?? [];
  const counts = useMemo(() => {
    const tally = new Map<string, number>();
    for (const provider of points) {
      const group = groupFor(provider.type);
      tally.set(group.id, (tally.get(group.id) ?? 0) + 1);
    }
    return tally;
  }, [points]);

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
      </section>

      <section className="map-section" aria-label="Map of providers">
        <div className="container map-caption">
          <span className="label">Providers in view</span>
          <span className="map-count">
            {isPending && !page
              ? 'Loading…'
              : page
                ? `${formatNumber(page.items.length)} of ${formatNumber(page.total)}`
                : '—'}
          </span>
        </div>
        <div className="map-frame">
          <MapView points={points} onBoundsChange={setBbox} hiddenGroups={hidden} />
          <Legend counts={counts} hidden={hidden} onToggle={toggle} />
        </div>
        <div className="container map-foot">
          <p>
            {isError
              ? 'The map could not load providers. Check the API or the static data files.'
              : 'Move or zoom the map to load providers in the current view. Up to 500 dots are drawn at once.'}
          </p>
          <p className="fine">
            Dots are individual ODS organisations and CQC locations with a postcode coordinate.
          </p>
        </div>
      </section>

      <div className="container">
        <HeadlineStrip coverage={coverage} />
      </div>
    </div>
  );
}

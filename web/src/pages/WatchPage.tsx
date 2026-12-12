import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchSiteIndex } from '../api/client';
import type { WatchMeasure, WatchTrust } from '../api/types';
import { monthLabel } from '../lib/standards';
import './WatchPage.css';

function figure(value: number, unit: string): string {
  if (unit === '%') return `${value.toFixed(1)}%`;
  if (unit === 'per 1,000') return `${value.toFixed(1)} per 1,000`;
  return value.toLocaleString('en-GB');
}

function measureLine(item: WatchMeasure): string {
  return item.line;
}

function WatchCard({ trust }: { trust: WatchTrust }) {
  return (
    <article className="watch-card" aria-label={`${trust.name} watch card`}>
      <div className="watch-rank" aria-hidden="true">
        {String(trust.ranked).padStart(2, '0')}
      </div>
      <div className="watch-body">
        <h2 className="watch-name">
          <Link to={`/trusts/${trust.code}`}>{trust.name}</Link>
        </h2>
        <p className="watch-meta">
          {trust.region ?? 'No region in the provider record'}
          {trust.icb_name ? ` · ${trust.icb_name}` : ' · No ICB in the ODS mapping'}
        </p>
        <p className="watch-count">
          Worse than the national figure on <strong>{trust.worse}</strong> of{' '}
          <strong>{trust.compared}</strong> measures
        </p>
        {trust.worst.length > 0 ? (
          <dl className="watch-worst">
            {trust.worst.map((item) => (
              <div className="watch-worst-row" key={item.key}>
                <dt>
                  {item.label}
                  <span className="watch-values">
                    {figure(item.value, item.unit)} here · {figure(item.national, item.unit)}{' '}
                    nationally
                  </span>
                </dt>
                <dd>{measureLine(item)}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="fine">No measure is worse than the national figure in this month.</p>
        )}
        {trust.pressure !== null && (
          <p className="watch-pressure fine">Monthly pressure score {trust.pressure} of 16</p>
        )}
      </div>
    </article>
  );
}

export function WatchPage() {
  const { data, isPending, isError } = useQuery({
    queryKey: ['site-index'],
    queryFn: fetchSiteIndex,
    staleTime: Infinity,
  });
  const [region, setRegion] = useState('all');
  const [icb, setIcb] = useState('all');

  const watch = data?.watch;
  const trusts = useMemo(() => watch?.trusts ?? [], [watch]);

  const regions = useMemo(
    () =>
      [...new Set(trusts.map((trust) => trust.region).filter((value): value is string => !!value))].sort(
        (a, b) => a.localeCompare(b, 'en-GB'),
      ),
    [trusts],
  );

  const icbs = useMemo(() => {
    const pool = region === 'all' ? trusts : trusts.filter((trust) => trust.region === region);
    const seen = new Map<string, string>();
    for (const trust of pool) {
      if (trust.icb && trust.icb_name) seen.set(trust.icb, trust.icb_name);
    }
    return [...seen.entries()].sort((a, b) => a[1].localeCompare(b[1], 'en-GB'));
  }, [trusts, region]);

  if (isPending) {
    return (
      <div className="container page">
        <p className="eyebrow">Watch list</p>
        <p className="lede">Loading the watch list…</p>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="container page">
        <p className="eyebrow">Watch list</p>
        <h1 className="display">The watch list is not available.</h1>
        <p className="lede">The exported data files are missing from this build.</p>
      </div>
    );
  }

  if (!watch || trusts.length === 0) {
    return (
      <div className="container page">
        <p className="eyebrow">Watch list</p>
        <h1 className="display">No watch list in this build.</h1>
        <p className="lede">
          Rebuild the export to compare each trust with the national figure for the same month.
        </p>
      </div>
    );
  }

  const shown = trusts
    .filter((trust) => region === 'all' || trust.region === region)
    .filter((trust) => icb === 'all' || trust.icb === icb)
    .slice(0, 20);

  const chooseRegion = (value: string) => {
    setRegion(value);
    setIcb('all');
  };

  return (
    <div className="container page watch-page">
      <header className="page-head">
        <p className="eyebrow">Watch list</p>
        <h1 className="display">The Monday watch list.</h1>
        <p className="lede">
          Every trust is counted against the national figure for the same month. The count is how
          many of our measures are worse, not a score. It is our own monthly comparison, built from
          published figures; it is not a live operational rating.
        </p>
      </header>

      <div className="watch-filters" aria-label="Filter the watch list">
        <label>
          <span className="label">Region</span>
          <select
            aria-label="Region"
            value={region}
            onChange={(event) => chooseRegion(event.target.value)}
          >
            <option value="all">All regions</option>
            {regions.map((value) => (
              <option value={value} key={value}>
                {value}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="label">ICB</span>
          <select aria-label="ICB" value={icb} onChange={(event) => setIcb(event.target.value)}>
            <option value="all">All ICBs</option>
            {icbs.map(([code, name]) => (
              <option value={code} key={code}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <p className="watch-match" role="status">
          {shown.length} {shown.length === 1 ? 'trust' : 'trusts'} shown
          {region !== 'all' || icb !== 'all' ? ' after filtering' : ', top 20 by count'}
        </p>
      </div>

      <p className="fine watch-period">
        {watch.period ? `Latest month ${monthLabel(watch.period)}.` : 'Latest month not held.'}{' '}
        Compare on {watch.measures.length} measures that have a like-for-like national figure.
      </p>

      {shown.length === 0 ? (
        <p className="lede">No trust matches both filters. Choose another region or ICB.</p>
      ) : (
        <div className="watch-grid">
          {shown.map((trust) => (
            <WatchCard trust={trust} key={trust.code} />
          ))}
        </div>
      )}

      <p className="fine watch-note">{watch.note}</p>
      <p className="fine">
        National figures are built from the same trust totals, weighted by the denominator behind
        each measure. Source: NHS England statistics, Open Government Licence v3.0.
      </p>
    </div>
  );
}

import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { fetchSiteIndex } from '../api/client';
import type { WatchMeasure, WatchTrust } from '../api/types';
import { monthLabel } from '../lib/standards';
import { resolveRegion, useScope, withScope } from '../lib/scope';
import './WatchPage.css';

function figure(value: number, unit: string): string {
  if (unit === '%') return `${value.toFixed(1)}%`;
  if (unit === 'per 1,000') return `${value.toFixed(1)} per 1,000`;
  return value.toLocaleString('en-GB');
}

function measureLine(item: WatchMeasure): string {
  return item.line;
}

function WatchCard({ trust, scope }: { trust: WatchTrust; scope: ReturnType<typeof useScope>['scope'] }) {
  return (
    <article className="watch-card" aria-label={`${trust.name} watch card`}>
      <div className="watch-rank" aria-hidden="true">
        {String(trust.ranked).padStart(2, '0')}
      </div>
      <div className="watch-body">
        <h2 className="watch-name">
          <Link to={withScope('/trusts', { ...scope, kind: 'trust', code: trust.code })}>
            {trust.name}
          </Link>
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
  const { scope, setScope, reset } = useScope();
  const region = scope.kind === 'region' ? resolveRegion(scope.code) : null;
  const trustCode = scope.kind === 'trust' ? scope.code : null;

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
    const pool = region ? trusts.filter((trust) => trust.region === region.name) : trusts;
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

  const scopedName =
    trustCode
      ? (trusts.find((trust) => trust.code === trustCode)?.name ?? trustCode)
      : region?.name ??
        (scope.kind === 'icb'
          ? (icbs.find(([code]) => code === scope.code)?.[1] ?? scope.code)
          : null);

  const shown = trusts
    .filter((trust) => (trustCode ? trust.code === trustCode : true))
    .filter((trust) => (region ? trust.region === region.name : true))
    .filter((trust) =>
      scope.kind === 'icb' ? trust.icb === scope.code : true,
    )
    .slice(0, 20);

  const chooseRegion = (value: string) => {
    if (!value) setScope('national', null);
    else setScope('region', value);
  };

  const chooseIcb = (value: string) => {
    if (!value) {
      if (region) setScope('region', region.code);
      else setScope('national', null);
    } else {
      setScope('icb', value);
    }
  };

  return (
    <div className="container page watch-page">
      <header className="page-head">
        <p className="eyebrow">Watch list{scopedName ? ` · ${scopedName}` : ''}</p>
        <h1 className="display">
          {scopedName ? `${scopedName}: the watch list.` : 'The Monday watch list.'}
        </h1>
        <p className="lede">
          Every trust is counted against the national figure for the same month. The count is how
          many of our measures are worse, not a score. It is our own monthly comparison, built from
          published figures; it is not a live operational rating.
        </p>
      </header>

      <p className="fine">
        This is the atlas watch list of trusts ranked against national figures. For the entries
        you saved in this browser, open the <Link to="/watchlist">watchlist</Link>.
      </p>

      {scope.kind !== 'national' && (
        <p className="fine watch-scope-note">
          Filtered to {scopedName ?? 'the current scope'}.{' '}
          <button type="button" className="link-button" onClick={reset}>
            Reset to England
          </button>
        </p>
      )}

      {scope.month && watch.period && scope.month !== watch.period && (
        <p className="fine watch-scope-note" role="status">
          The watch list is published for the latest month only. Month {scope.month} cannot be
          applied here.
        </p>
      )}

      <div className="watch-filters" aria-label="Filter the watch list">
        <label>
          <span className="label">Region</span>
          <select
            aria-label="Region"
            value={region?.code ?? ''}
            onChange={(event) => chooseRegion(event.target.value)}
          >
            <option value="">All regions</option>
            {regions.map((value) => {
              const canonical = resolveRegion(value);
              return (
                <option value={canonical?.code ?? value} key={value}>
                  {value}
                </option>
              );
            })}
          </select>
        </label>
        <label>
          <span className="label">ICB</span>
          <select
            aria-label="ICB"
            value={scope.kind === 'icb' ? (scope.code ?? '') : ''}
            onChange={(event) => chooseIcb(event.target.value)}
          >
            <option value="">All ICBs</option>
            {icbs.map(([code, name]) => (
              <option value={code} key={code}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <p className="watch-match" role="status">
          {shown.length} {shown.length === 1 ? 'trust' : 'trusts'} shown
          {scope.kind !== 'national' ? ' after filtering' : ', top 20 by count'}
        </p>
      </div>

      <p className="fine watch-period">
        {watch.period ? `Latest month ${monthLabel(watch.period)}.` : 'Latest month not held.'}{' '}
        Compare on {watch.measures.length} measures that have a like-for-like national figure.
      </p>

      {shown.length === 0 ? (
        <p className="lede">No trust matches these filters. Choose another region or ICB.</p>
      ) : (
        <div className="watch-grid">
          {shown.map((trust) => (
            <WatchCard trust={trust} key={trust.code} scope={scope} />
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

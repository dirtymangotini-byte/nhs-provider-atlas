import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { fetchSiteIndex } from '../api/client';
import { CsvTableButton } from '../components/CsvButton';
import { DiagnosticStepper } from '../components/DiagnosticStepper';
import { resolveRegion, readScope } from '../lib/scope';
import { periodLabel } from '../lib/trusts';
import './JourneyPages.css';

export function TriagePage() {
  const { data, isPending, isError } = useQuery({
    queryKey: ['site-index'],
    queryFn: fetchSiteIndex,
    staleTime: Infinity,
  });
  const [params] = useSearchParams();
  const scope = readScope(params);
  const [query, setQuery] = useState('');
  const region = scope.kind === 'region' ? resolveRegion(scope.code) : null;

  const all = useMemo(() => {
    const rows = data?.pressure?.trusts ?? [];
    if (scope.kind === 'trust') return rows.filter((row) => row.code === scope.code);
    if (scope.kind === 'icb') return rows.filter((row) => row.icb === scope.code);
    if (region) return rows.filter((row) => row.region === region.name);
    return rows;
  }, [data, region, scope.code, scope.kind]);

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return all;
    return all.filter(
      (row) => row.name.toLowerCase().includes(needle) || row.code.toLowerCase().includes(needle),
    );
  }, [all, query]);

  const areaName =
    scope.kind === 'trust'
      ? (rows[0]?.name ?? scope.code)
      : region?.name ??
        (data?.systems?.icbs.find((item) => item.code === scope.code)?.name ?? null);

  function nextHref(code: string) {
    const next = new URLSearchParams(params);
    next.set('trust', code);
    return `/diagnose?${next.toString()}`;
  }

  if (isPending) {
    return (
      <div className="container page">
        <p className="eyebrow">Triage</p>
        <p className="lede">Loading the pressure scoreboard…</p>
      </div>
    );
  }

  if (isError || !data?.pressure) {
    return (
      <div className="container page">
        <p className="eyebrow">Triage</p>
        <h1 className="display">The pressure scoreboard is not in this build.</h1>
        <p className="lede">Rebuild the public data and reload this page.</p>
      </div>
    );
  }

  const pressure = data.pressure;

  return (
    <div className="container page journey-page">
      <header className="page-head">
        <p className="eyebrow">Working path · step 1 · Triage the pressure</p>
        <h1 className="display">Where is the pressure?</h1>
        <p className="lede">
          Triage: every trust in scope, ranked by the monthly atlas pressure index. The index is a
          banded composite of four measures, 0 to 4 each with equal weights, adding to 16. It is
          not an NHS England published measure. Open a row to carry that trust into Diagnose
          without choosing it again.
        </p>
      </header>

      <DiagnosticStepper current={1} />

      <div className="journey-controls">
        <label className="field">
          <span>Filter by name or ODS code</span>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Northampton or RNS"
          />
        </label>
        <p className="fine journey-controls-note">
          {areaName ? `${areaName} · ` : 'England · '}
          {pressure.period ? `${periodLabel(pressure.period)} · ` : ''}
          {rows.length} of {all.length} trusts
        </p>
        <p className="fine journey-controls-note">
          Counts the {all.length} trusts with a{' '}
          {pressure.period ? periodLabel(pressure.period) : 'latest published month'} pressure score.
          Rank is inside each trust&apos;s published provider type.
        </p>
      </div>

      <section aria-label="Pressure ranking">
        <div className="chart-title">
          <h2 className="label">Ranked by the atlas pressure index</h2>
          <span className="fine">Higher means more pressure in the month</span>
        </div>
        <div className="table-wrap" tabIndex={0}>
          <table className="results-table journey-table" id="triage-table">
            <thead>
              <tr>
                <th scope="col">Rank</th>
                <th scope="col">Trust</th>
                <th scope="col">Area</th>
                <th scope="col">Score</th>
                <th scope="col">Open</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.code}>
                  <td className="mono">{row.ranked}</td>
                  <td className="name-cell">
                    <Link to={nextHref(row.code)}>{row.name}</Link>
                    <span className="subline">{row.code}</span>
                  </td>
                  <td>
                    {row.icb_name ? row.icb_name.replace(/^NHS /, '') : row.region ?? '—'}
                  </td>
                  <td className="mono">
                    {row.score} of {row.max}
                  </td>
                  <td>
                    <Link to={nextHref(row.code)}>Diagnose →</Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="csv-action">
          <CsvTableButton
            tableId="triage-table"
            filename={`triage-atlas-pressure-index-${pressure.period ?? 'latest'}`}
            meta={{
              source: 'Atlas pressure index from published NHS England statistics',
              period: pressure.period ? periodLabel(pressure.period) : 'Latest published month',
              note: 'Exports exactly the rows shown. The atlas pressure index is a banded composite of four measures, 0 to 4 each with equal weights, total out of 16. Not an NHS England published measure.',
            }}
          />
        </div>
        {rows.length === 0 && <p className="fine">No trust in this scope matches that search.</p>}
      </section>

      <section className="method-block" aria-label="Method">
        <h2 className="label">Method</h2>
        <p>
          Source: {pressure.note} Period: {pressure.period ? periodLabel(pressure.period) : 'latest published month'}.
          Rule: the atlas pressure index scores {pressure.rules.length} published measures 0 to 4
          each against stated bands, with equal weights, adding to 16. It is not an NHS England
          published measure. This is a reading order, not a quality score.
        </p>
        <p className="fine">
          The score is not a forecast. A high score says where to look first; it does not say why.
          Continue to <Link to="/diagnose">Diagnose</Link> for the flow chain and local capacity.
          The older <Link to="/pressure">pressure league table</Link> is still available.
        </p>
      </section>
    </div>
  );
}

import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchPopulationFlow, fetchSiteIndex } from '../api/client';
import { PageBriefing } from '../components/PageBriefing';
import { periodLabel } from '../lib/trusts';
import { resolveRegion, useScope, withScope } from '../lib/scope';
import './PressurePage.css';

export function PressurePage() {
  const { data, isPending, isError } = useQuery({
    queryKey: ['site-index'],
    queryFn: fetchSiteIndex,
    staleTime: Infinity,
  });
  const population = useQuery({
    queryKey: ['population-flow'],
    queryFn: fetchPopulationFlow,
    staleTime: Infinity,
  });
  const [query, setQuery] = useState('');
  const [showAll, setShowAll] = useState(false);
  const { scope, reset } = useScope();
  const region = scope.kind === 'region' ? resolveRegion(scope.code) : null;
  const [icb, setIcb] = useState(scope.kind === 'icb' ? (scope.code ?? '') : '');

  useEffect(() => {
    setIcb(scope.kind === 'icb' ? (scope.code ?? '') : '');
  }, [scope.kind, scope.code]);

  const icbOptions = useMemo(() => {
    const seen = new Map<string, string>();
    for (const trust of data?.pressure?.trusts ?? []) {
      if (trust.icb && trust.icb_name && !seen.has(trust.icb)) seen.set(trust.icb, trust.icb_name);
    }
    return [...seen.entries()]
      .map(([code, name]) => ({ code, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [data]);

  const scopedIcbName = useMemo(
    () => icbOptions.find((item) => item.code === icb)?.name ?? null,
    [icbOptions, icb],
  );

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const all = (data?.pressure?.trusts ?? []).filter((trust) => {
      if (scope.kind === 'trust') return trust.code === scope.code;
      if (scope.kind === 'icb') return trust.icb === scope.code;
      if (region) return trust.region === region.name;
      return !icb || trust.icb === icb;
    });
    if (!needle) return all;
    return all.filter(
      (trust) =>
        trust.name.toLowerCase().includes(needle) || trust.code.toLowerCase().includes(needle),
    );
  }, [data, query, icb, scope.kind, scope.code, region]);

  if (isPending) {
    return (
      <div className="container page">
        <p className="eyebrow">Pressure</p>
        <p className="lede">Loading the pressure scoreboard…</p>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="container page">
        <p className="eyebrow">Pressure</p>
        <h1 className="display">The pressure scoreboard is not available.</h1>
        <p className="lede">The exported data files are missing from this build.</p>
      </div>
    );
  }

  const pressure = data.pressure;
  if (!pressure || pressure.rules.length === 0) {
    return (
      <div className="container page">
        <p className="eyebrow">Pressure</p>
        <h1 className="display">The pressure scoreboard is not in this build.</h1>
        <p className="lede">
          This build does not hold the pressure data. Rebuild the export with{' '}
          <code>python scripts/export_public.py</code> to add it.
        </p>
      </div>
    );
  }

  const max = pressure.trusts[0]?.max ?? pressure.rules.reduce((sum, rule) => sum + rule.points, 0);
  const shown = scope.kind !== 'national' || showAll ? rows : rows.slice(0, 20);
  const areaName =
    scope.kind === 'trust'
      ? (rows[0]?.name ?? scope.code)
      : region?.name ?? scopedIcbName ?? null;
  const monthMismatch = scope.month !== null && pressure.period !== null && scope.month !== pressure.period;

  return (
    <div className="container page pressure-page">
      <header className="page-head">
        <p className="eyebrow">Pressure{areaName ? ` · ${areaName}` : ''}</p>
        <h1 className="display">
          {areaName
            ? `${areaName}: the pressure league table.`
            : 'A monthly pressure score, trust by trust.'}
        </h1>
        <p className="lede">
          {pressure.rules.length} published monthly measures, each scored 0 to 4 against a stated
          threshold. The scores add up to a total out of {max}. A higher total means more pressure
          in that month.
        </p>
      </header>

      <PageBriefing page="pressure" />

      {scope.kind !== 'national' && (
        <p className="fine pressure-scope-note">
          Filtered to {areaName ?? 'the current scope'}.{' '}
          <button type="button" className="link-button" onClick={reset}>
            Reset to England
          </button>
        </p>
      )}

      <p className="pressure-note" role="note">
        {pressure.note}
      </p>
      <p className="fine">
        {pressure.period ? `Month: ${periodLabel(pressure.period)}. ` : ''}
        The rules below are ours, not NHS England&apos;s. See the{' '}
        <Link to={withScope('/standards', scope)}>standards page</Link> for the national targets behind
        the first two measures, and the{' '}
        <Link to={withScope('/flowchain', scope)}>flow chain</Link> for the four-stage reading order.
      </p>

      {monthMismatch && (
        <p className="fine pressure-scope-note" role="status">
          The pressure score is published for the latest month only. Month {scope.month} cannot be
          applied to this table.
        </p>
      )}

      {pressure.not_scored && pressure.not_scored.length > 0 && (
        <p className="fine">
          Not scored in this build:{' '}
          {pressure.not_scored.map((item) => `${item.label} — ${item.why}`).join(' ')}
        </p>
      )}

      <section className="pressure-rules" aria-label="How the score is built">
        <div className="chart-title">
          <h2 className="label">How each measure scores</h2>
          <span className="fine">0 is calm, 4 is the most pressure</span>
        </div>
        <div className="table-wrap" tabIndex={0}>
          <table className="results-table pressure-rule-table">
            <thead>
              <tr>
                <th scope="col">Measure</th>
                <th scope="col">Bands and points</th>
                <th scope="col">Most points</th>
              </tr>
            </thead>
            <tbody>
              {pressure.rules.map((rule) => (
                <tr key={rule.key}>
                  <td className="name-cell">
                    {rule.label}
                    <span className="subline">{rule.source}</span>
                  </td>
                  <td>
                    <ul className="pressure-bands">
                      {rule.bands.map((band) => (
                        <li key={`${rule.key}-${band.score}`}>
                          <b>{band.score}</b> {band.text}
                        </li>
                      ))}
                    </ul>
                  </td>
                  <td className="mono">{rule.points}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="pressure-list" aria-label="Trusts by pressure score">
        <div className="chart-title">
          <h2 className="label">
            {areaName ? `${areaName}: trusts by pressure score` : 'Trusts, most pressure first'}
          </h2>
          <span className="fine">
            Showing {shown.length} of {rows.length} {rows.length === 1 ? 'trust' : 'trusts'}
          </span>
        </div>
        <p className="fine">
          The count is the trusts with a{' '}
          {pressure.period ? periodLabel(pressure.period) : 'latest published month'} pressure score.
          Each rank is inside the trust&apos;s published provider type.
        </p>

        <div className="pressure-filter">
          <label className="field">
            <span>Search trusts</span>
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Name or code"
            />
          </label>
          {scope.kind === 'national' && icbOptions.length > 0 && (
            <label className="field pressure-icb-field">
              <span>ICB</span>
              <select value={icb} onChange={(event) => setIcb(event.target.value)}>
                <option value="">All ICBs</option>
                {icbOptions.map((item) => (
                  <option key={item.code} value={item.code}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {scope.kind === 'national' && (
            <button type="button" className="pressure-toggle" onClick={() => setShowAll(!showAll)}>
              {showAll ? 'Show top 20' : 'Show all'}
            </button>
          )}
        </div>

        <div className="table-wrap" tabIndex={0}>
          <table className="results-table pressure-table">
            <thead>
              <tr>
                <th scope="col">Rank</th>
                <th scope="col">Trust</th>
                <th scope="col">Provider type</th>
                <th scope="col" className="pressure-region-col">
                  Region
                </th>
                <th scope="col" className="pressure-icb-col">
                  ICB
                </th>
                <th scope="col">Score</th>
                <th scope="col" className="pressure-bar-head">
                  Score
                </th>
              </tr>
            </thead>
            <tbody>
              {shown.map((trust) => (
                <tr key={trust.code}>
                  <td className="mono pressure-rank">{trust.ranked}</td>
                  <td className="name-cell">
                    <Link to={withScope('/trusts', { ...scope, kind: 'trust', code: trust.code })}>
                      {trust.name}
                    </Link>
                    <span className="subline">{trust.code}</span>
                  </td>
                  <td>{trust.provider_type_label ?? 'Not published'}</td>
                  <td className="pressure-region-col">{trust.region ?? '—'}</td>
                  <td className="pressure-icb-col">{trust.icb_name ?? '—'}</td>
                  <td className="mono pressure-score">
                    {trust.score} of {max}
                  </td>
                  <td className="pressure-bar-cell">
                    <span className="pressure-bar" aria-hidden="true">
                      <span
                        className="pressure-bar-fill"
                        style={{ width: `${Math.round((trust.score / max) * 100)}%` }}
                      />
                    </span>
                  </td>
                </tr>
              ))}
              {shown.length === 0 && (
                <tr>
                  <td colSpan={7} className="empty">
                    No trust matches “{query}”.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {scope.kind === 'national' && !showAll && rows.length > 20 && (
          <p className="fine">
            Showing the 20 trusts with the most pressure. Use “Show all” or the search box to find a
            trust further down the list.
          </p>
        )}
        {scope.kind === 'trust' && shown[0] && (
          <p className="fine">
            This is the trust&apos;s row in its published provider-type table. Rank{' '}
            {shown[0].ranked} of {shown[0].of ?? pressure.trusts.length}. The rank counts only the{' '}
            {shown[0].of ?? pressure.trusts.length} trusts of the same published provider type with a{' '}
            {pressure.period ? periodLabel(pressure.period) : 'latest published month'} pressure score.{' '}
            <Link to={withScope('/trusts', scope)}>See every figure for this trust</Link>.
          </p>
        )}
      </section>

      {population.data && (
        <>
          <section className="pressure-systems" aria-label="NCTR bed days">
            <div className="chart-title">
              <h2 className="label">NCTR bed days</h2>
              <span className="fine">{periodLabel(population.data.nctr.period)} · published</span>
            </div>
            <p>
              England had <b>{population.data.nctr.england.bed_days.toLocaleString('en-GB')}</b>{' '}
              NCTR bed days in the month, <b>{population.data.nctr.england.share_occupied}%</b> of
              occupied general and acute bed days. This is the No Criteria to Reside
              delayed-discharge measure, not the discontinued total delayed transfers of care
              series.
            </p>
            <p className="fine">
              {population.data.nctr.note} The share uses average occupied beds multiplied by the
              days in the month as the denominator, so it is arithmetic on published counts. Source:{' '}
              {population.data.nctr.source}.
            </p>
            <div className="table-wrap" tabIndex={0}>
              <table className="results-table">
                <thead>
                  <tr>
                    <th scope="col">Trust</th>
                    <th scope="col">NCTR bed days</th>
                    <th scope="col">Share of occupied beds</th>
                  </tr>
                </thead>
                <tbody>
                  {population.data.nctr.rows.slice(0, 12).map((row) => (
                    <tr key={row.code}>
                      <td className="name-cell">
                        <Link to={withScope('/trusts', { ...scope, kind: 'trust', code: row.code })}>
                          {row.name}
                        </Link>
                      </td>
                      <td className="mono">{row.bed_days.toLocaleString('en-GB')}</td>
                      <td>{row.share_occupied.toFixed(1)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="pressure-systems" aria-label="Ambulance handover concentration">
            <div className="chart-title">
              <h2 className="label">Ambulance handover time lost</h2>
              <span className="fine">
                {periodLabel(population.data.handover.period)} · beyond 30 minutes
              </span>
            </div>
            <p>
              The {population.data.handover.concentration.trusts} receiving trusts published{' '}
              <b>{population.data.handover.concentration.total_hours.toLocaleString('en-GB')}</b>{' '}
              hours lost beyond 30 minutes. The top ten held{' '}
              <b>{population.data.handover.concentration.top10_hours.toLocaleString('en-GB')}</b>{' '}
              hours, <b>{population.data.handover.concentration.top10_share}%</b> of the total.{' '}
              <b>{population.data.handover.concentration.half_trusts}</b> trusts —{' '}
              {population.data.handover.concentration.half_share_of_trusts}% of the{' '}
              {population.data.handover.concentration.trusts} — account for half of the England
              total. That is a computed share of the published figures, not the unverified claim
              about thirteen trusts.
            </p>
            <p className="fine">
              Arithmetic: top ten hours ÷ all trust hours ={' '}
              {population.data.handover.concentration.top10_share}%. Cumulative hours reach half
              the total at trust {population.data.handover.concentration.half_trusts} of{' '}
              {population.data.handover.concentration.trusts} ({population.data.handover.concentration.half_share_of_trusts}%).
              Source: {population.data.handover.source}.
            </p>
            <div className="table-wrap" tabIndex={0}>
              <table className="results-table">
                <thead>
                  <tr>
                    <th scope="col">Receiving trust</th>
                    <th scope="col">Hours lost</th>
                    <th scope="col">Handovers</th>
                  </tr>
                </thead>
                <tbody>
                  {population.data.handover.concentration.top.map((row) => (
                    <tr key={row.code}>
                      <td className="name-cell">{row.name}</td>
                      <td className="mono">{row.hours.toLocaleString('en-GB')}</td>
                      <td>{row.handovers.toLocaleString('en-GB')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="pressure-systems" aria-label="Corridor care">
            <div className="chart-title">
              <h2 className="label">Corridor care</h2>
              <span className="fine">{periodLabel(population.data.corridor.period)} · experimental</span>
            </div>
            <p>
              NHS England publishes a trust-level experimental series for patients cared for in
              corridors. The England monthly average was <b>2,718</b> patients in emergency
              departments in October 2026. This is a new, immature collection and should be read as
              a baseline, not a stable count.
            </p>
            <p className="fine">{population.data.corridor.temporary}</p>
            <div className="table-wrap" tabIndex={0}>
              <table className="results-table">
                <thead>
                  <tr>
                    <th scope="col">Trust</th>
                    <th scope="col">Average in ED</th>
                    <th scope="col">Average in a corridor bed</th>
                  </tr>
                </thead>
                <tbody>
                  {[...population.data.corridor.rows]
                    .sort((a, b) => (b.ed ?? 0) - (a.ed ?? 0))
                    .slice(0, 12)
                    .map((row) => (
                      <tr key={row.code}>
                        <td className="name-cell">{row.name}</td>
                        <td className="mono">{row.ed === null ? 'Not published' : row.ed.toLocaleString('en-GB')}</td>
                        <td className="mono">
                          {row.beds === null ? 'Not published' : row.beds.toLocaleString('en-GB')}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
            <p className="fine">Source: {population.data.corridor.source}.</p>
          </section>
        </>
      )}

      <p className="fine pressure-foot">
        Monthly published figures only. A trust can look calm here and still be under pressure on the
        day, and a low score is not proof that flow is safe. All measures come from the NHS England
        statistics work areas, licensed under the Open Government Licence v3.0.
      </p>
    </div>
  );
}

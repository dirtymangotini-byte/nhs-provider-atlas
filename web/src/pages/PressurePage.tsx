import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchSiteIndex } from '../api/client';
import { periodLabel } from '../lib/trusts';
import './PressurePage.css';

export function PressurePage() {
  const { data, isPending, isError } = useQuery({
    queryKey: ['site-index'],
    queryFn: fetchSiteIndex,
    staleTime: Infinity,
  });
  const [query, setQuery] = useState('');
  const [showAll, setShowAll] = useState(false);
  const [icb, setIcb] = useState('');

  const icbOptions = useMemo(() => {
    const seen = new Map<string, string>();
    for (const trust of data?.pressure?.trusts ?? []) {
      if (trust.icb && trust.icb_name && !seen.has(trust.icb)) seen.set(trust.icb, trust.icb_name);
    }
    return [...seen.entries()]
      .map(([code, name]) => ({ code, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [data]);

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const all = (data?.pressure?.trusts ?? []).filter(
      (trust) => !icb || trust.icb === icb,
    );
    if (!needle) return all;
    return all.filter(
      (trust) =>
        trust.name.toLowerCase().includes(needle) || trust.code.toLowerCase().includes(needle),
    );
  }, [data, query, icb]);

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
  const shown = showAll ? rows : rows.slice(0, 20);

  return (
    <div className="container page pressure-page">
      <header className="page-head">
        <p className="eyebrow">Pressure</p>
        <h1 className="display">A monthly pressure score, trust by trust.</h1>
        <p className="lede">
          {pressure.rules.length} published monthly measures, each scored 0 to 4 against a stated
          threshold. The scores add up to a total out of {max}. A higher total means more pressure
          in that month.
        </p>
      </header>

      <p className="pressure-note" role="note">
        {pressure.note}
      </p>
      <p className="fine">
        {pressure.period ? `Month: ${periodLabel(pressure.period)}. ` : ''}
        The rules below are ours, not NHS England&apos;s. See the{' '}
        <Link to="/standards">standards page</Link> for the national targets behind the first two
        measures.
      </p>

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
        <div className="table-wrap">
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
          <h2 className="label">Trusts, most pressure first</h2>
          <span className="fine">
            Showing {shown.length} of {pressure.trusts.length} trusts
          </span>
        </div>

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
          {icbOptions.length > 0 && (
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
          <button type="button" className="pressure-toggle" onClick={() => setShowAll(!showAll)}>
            {showAll ? 'Show top 20' : 'Show all'}
          </button>
        </div>

        <div className="table-wrap">
          <table className="results-table pressure-table">
            <thead>
              <tr>
                <th scope="col">Rank</th>
                <th scope="col">Trust</th>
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
                    <Link to={`/trusts/${trust.code}`}>{trust.name}</Link>
                    <span className="subline">{trust.code}</span>
                  </td>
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
                  <td colSpan={6} className="empty">
                    No trust matches “{query}”.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {!showAll && rows.length > 20 && (
          <p className="fine">
            Showing the 20 trusts with the most pressure. Use “Show all” or the search box to find a
            trust further down the list.
          </p>
        )}
      </section>

      <p className="fine pressure-foot">
        Monthly published figures only. A trust can look calm here and still be under pressure on the
        day, and a low score is not proof that flow is safe. All measures come from the NHS England
        statistics work areas, licensed under the Open Government Licence v3.0.
      </p>
    </div>
  );
}

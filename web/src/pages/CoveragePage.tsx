import { useQuery } from '@tanstack/react-query';
import {
  Bar,
  BarChart,
  Cell,
  LabelList,
  ResponsiveContainer,
  XAxis,
  YAxis,
} from 'recharts';
import { fetchCoverage } from '../api/client';
import { CHART, chartTone } from '../lib/chartColors';
import { formatNumber, groupFor, RATING_COLOURS, ratingTone, typeLabel } from '../lib/format';
import './CoveragePage.css';

const MIX_ORDER = ['Outstanding', 'Good', 'Requires improvement', 'Inadequate'];

/** "2026-12-12" becomes "12 December 2026". */
function longDate(iso: string | undefined): string | null {
  if (!iso) return null;
  const [year, month, day] = iso.split('-').map(Number);
  if (!year || !month || !day) return null;
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function CoveragePage() {
  const { data: coverage } = useQuery({ queryKey: ['coverage'], queryFn: fetchCoverage });

  if (!coverage) {
    return (
      <div className="container page">
        <p className="eyebrow">Coverage</p>
        <p className="lede">Loading coverage…</p>
      </div>
    );
  }

  const allTypes = Object.entries(coverage.by_type)
    .map(([type, value]) => ({
      type,
      name: typeLabel(type),
      value,
      colour: groupFor(type).colour,
      share: coverage.providers ? (value / coverage.providers) * 100 : 0,
    }))
    .sort((a, b) => b.value - a.value);

  const typeRows = allTypes.slice(0, 12);

  const sectorRows = Object.entries(coverage.by_sector)
    .map(([name, value], index) => ({
      name,
      value,
      colour: name === 'NHS' ? CHART.accent : chartTone(index + 1),
    }))
    .sort((a, b) => b.value - a.value);

  const known = MIX_ORDER.map((name) => ({
    name,
    value: coverage.by_rating[name] ?? 0,
    colour: RATING_COLOURS[ratingTone(name)],
  })).filter((segment) => segment.value > 0);

  const otherValue = Object.entries(coverage.by_rating)
    .filter(([name]) => !MIX_ORDER.includes(name))
    .reduce((sum, [, value]) => sum + value, 0);

  const mix = [...known, ...(otherValue > 0 ? [{ name: 'Other or not rated', value: otherValue, colour: RATING_COLOURS.none }] : [])];
  const mixTotal = mix.reduce((sum, segment) => sum + segment.value, 0);
  const unrated = coverage.unrated_providers ?? coverage.providers - coverage.rated_providers;
  const recordsWithoutOverall =
    coverage.rating_records !== undefined ? coverage.rating_records - coverage.rated_providers : 0;
  const refreshed = longDate(coverage.refreshed);

  return (
    <div className="container page coverage-page">
      <header className="page-head">
        <p className="eyebrow">Coverage</p>
        <h1 className="display">The shape of the atlas</h1>
        <p className="lede">
          {formatNumber(coverage.providers)} providers in England,{' '}
          {formatNumber(coverage.open_providers)} of them open, and{' '}
          {formatNumber(coverage.with_location)} with a map location.{' '}
          {formatNumber(coverage.rated_providers)} carry a CQC overall rating.
        </p>
        {refreshed && (
          <p className="coverage-refreshed">Directory refreshed {refreshed}.</p>
        )}
      </header>

      <section className="coverage-unrated" aria-label="Providers without a rating">
        <h2 className="label">{formatNumber(unrated)} providers have no CQC overall rating</h2>
        <p>
          {coverage.unrated_note ??
            'CQC publishes ratings for the services it regulates; many ODS-only records are not rated.'}
        </p>
        {recordsWithoutOverall > 0 && (
          <p className="fine">
            {formatNumber(recordsWithoutOverall)} CQC records have no overall rating yet, so they are
            included in the unrated count.
          </p>
        )}
      </section>

      <section className="chart-block" aria-label="Providers by type">
        <div className="chart-title">
          <h2 className="label">Providers by type</h2>
          <span className="fine">Top 12 of {allTypes.length} types</span>
        </div>
        <div className="chart">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={typeRows} layout="vertical" margin={{ top: 4, right: 56, bottom: 4, left: 8 }}>
              <XAxis type="number" hide />
              <YAxis
                type="category"
                dataKey="name"
                width={150}
                tickLine={false}
                axisLine={false}
                tick={{ fontSize: 11, fill: CHART.ink }}
              />
              <Bar dataKey="value" barSize={14} isAnimationActive={false}>
                <LabelList
                  dataKey="value"
                  position="right"
                  formatter={(value: number) => formatNumber(value)}
                  style={{ fontSize: 11, fill: CHART.axis }}
                />
                {typeRows.map((row) => (
                  <Cell key={row.name} fill={row.colour} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="chart-title coverage-type-title">
          <h2 className="label">Every type, with its share</h2>
          <span className="fine">All {allTypes.length} types</span>
        </div>
        <div className="table-wrap">
          <table className="results-table coverage-type-table">
            <thead>
              <tr>
                <th scope="col">Type</th>
                <th scope="col">Providers</th>
                <th scope="col">Share of all providers</th>
              </tr>
            </thead>
            <tbody>
              {allTypes.map((row) => (
                <tr key={row.type}>
                  <th scope="row">{row.name}</th>
                  <td className="num">{formatNumber(row.value)}</td>
                  <td className="num">{row.share.toFixed(1)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="chart-block" aria-label="Providers by sector">
        <div className="chart-title">
          <h2 className="label">Providers by sector</h2>
          <span className="fine">NHS, independent and social care</span>
        </div>
        <div className="chart chart-small">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={sectorRows} layout="vertical" margin={{ top: 4, right: 56, bottom: 4, left: 8 }}>
              <XAxis type="number" hide />
              <YAxis
                type="category"
                dataKey="name"
                width={110}
                tickLine={false}
                axisLine={false}
                tick={{ fontSize: 11, fill: CHART.ink }}
              />
              <Bar dataKey="value" barSize={18} isAnimationActive={false}>
                <LabelList
                  dataKey="value"
                  position="right"
                  formatter={(value: number) => formatNumber(value)}
                  style={{ fontSize: 11, fill: CHART.axis }}
                />
                {sectorRows.map((row) => (
                  <Cell key={row.name} fill={row.colour} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      <section className="chart-block" aria-label="Rating mix">
        <div className="chart-title">
          <h2 className="label">Rating mix</h2>
          <span className="fine">{formatNumber(mixTotal)} published overall ratings</span>
        </div>
        <div className="rating-mix" role="img" aria-label={mix.map((segment) => `${segment.name}: ${segment.value}`).join(', ')}>
          {mix.map((segment) => {
            const share = mixTotal ? (segment.value / mixTotal) * 100 : 0;
            return (
              <div
                key={segment.name}
                className={`mix-segment${segment.colour === RATING_COLOURS.none ? ' is-light' : ''}`}
                style={{ width: `${share}%`, background: segment.colour }}
                title={`${segment.name}: ${formatNumber(segment.value)}`}
              >
                {share >= 8 && <span>{share.toFixed(0)}%</span>}
              </div>
            );
          })}
        </div>
        <ul className="mix-legend">
          {mix.map((segment) => (
            <li key={segment.name}>
              <span className="dot" style={{ background: segment.colour }} aria-hidden="true" />
              {segment.name}
              <b>{formatNumber(segment.value)}</b>
            </li>
          ))}
        </ul>
        <p className="fine coverage-mix-note">
          Counts published overall ratings, not all {formatNumber(coverage.providers)} providers.
        </p>
      </section>

      <section className="chart-block" aria-label="Geographic coverage">
        <div className="chart-title">
          <h2 className="label">On the map</h2>
          <span className="fine">Postcode coordinates</span>
        </div>
        <p className="coverage-line">
          <b>{formatNumber(coverage.with_location)}</b> of{' '}
          <b>{formatNumber(coverage.providers)}</b> providers have a location (
          {coverage.providers
            ? ((coverage.with_location / coverage.providers) * 100).toFixed(1)
            : '0'}
          %). Providers without one are still in Explore and on their own page.
        </p>
      </section>
    </div>
  );
}

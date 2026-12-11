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
import { formatNumber, groupFor, RATING_COLOURS, ratingTone, typeLabel } from '../lib/format';

const MIX_ORDER = ['Outstanding', 'Good', 'Requires improvement', 'Inadequate'];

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

  const typeRows = Object.entries(coverage.by_type)
    .map(([type, value]) => ({
      name: typeLabel(type),
      value,
      colour: groupFor(type).colour,
    }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 12);

  const sectorRows = Object.entries(coverage.by_sector)
    .map(([name, value]) => ({ name, value, colour: name === 'NHS' ? '#8a2b3c' : name === 'Social care' ? '#5d6b3a' : '#3c5a7a' }))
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

  return (
    <div className="container page coverage-page">
      <header className="page-head">
        <p className="eyebrow">Coverage</p>
        <h1 className="display">The shape of the atlas</h1>
        <p className="lede">
          {formatNumber(coverage.providers)} providers in England, {formatNumber(coverage.with_location)} of
          them with a map location. {formatNumber(coverage.rated_providers)} carry a CQC rating.
        </p>
      </header>

      <section className="chart-block" aria-label="Providers by type">
        <div className="chart-title">
          <h2 className="label">Providers by type</h2>
          <span className="fine">Top 12 of {Object.keys(coverage.by_type).length} types</span>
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
                tick={{ fontSize: 11, fill: '#1a1c1b' }}
              />
              <Bar dataKey="value" barSize={14} isAnimationActive={false}>
                <LabelList
                  dataKey="value"
                  position="right"
                  formatter={(value: number) => formatNumber(value)}
                  style={{ fontSize: 11, fill: '#4a4d49' }}
                />
                {typeRows.map((row) => (
                  <Cell key={row.name} fill={row.colour} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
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
                tick={{ fontSize: 11, fill: '#1a1c1b' }}
              />
              <Bar dataKey="value" barSize={18} isAnimationActive={false}>
                <LabelList
                  dataKey="value"
                  position="right"
                  formatter={(value: number) => formatNumber(value)}
                  style={{ fontSize: 11, fill: '#4a4d49' }}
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
          <span className="fine">{formatNumber(mixTotal)} ratings</span>
        </div>
        <div className="rating-mix" role="img" aria-label={mix.map((segment) => `${segment.name}: ${segment.value}`).join(', ')}>
          {mix.map((segment) => {
            const share = mixTotal ? (segment.value / mixTotal) * 100 : 0;
            return (
              <div
                key={segment.name}
                className="mix-segment"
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

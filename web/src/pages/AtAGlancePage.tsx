import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { fetchGlance } from '../api/client';
import type { GlanceMeasure } from '../api/types';
import { filterTrusts, formatChange, formatMeasure } from '../lib/glance';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function periodLabel(period: string | null): string {
  if (!period) return '—';
  const [year, month] = period.split('-');
  const index = Number(month) - 1;
  return MONTHS[index] ? `${MONTHS[index]} ${year}` : period;
}

function directionTone(direction: string): string {
  if (direction === 'improving') return 'good';
  if (direction === 'worsening') return 'bad';
  return 'flat';
}

function MeasureChart({ measure }: { measure: GlanceMeasure }) {
  return (
    <section className="glance-card" aria-label={measure.label}>
      <div className="glance-card-head">
        <h2 className="label">{measure.label}</h2>
        <span className="glance-latest">{formatMeasure(measure.latest, measure.unit)}</span>
      </div>
      <p className="fine">
        {periodLabel(measure.period)} · {measure.direction}
        {measure.change !== null && ` (${formatChange(measure.change, measure.unit)})`}
      </p>
      <div className="glance-chart">
        {measure.series.length > 1 ? (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={measure.series} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid stroke="rgba(26,28,27,0.10)" vertical={false} />
              <XAxis
                dataKey="period"
                tickFormatter={periodLabel}
                tickLine={false}
                axisLine={false}
                tick={{ fontSize: 10, fill: '#7d7f75' }}
                minTickGap={24}
              />
              <YAxis
                width={48}
                tickLine={false}
                axisLine={false}
                tick={{ fontSize: 10, fill: '#7d7f75' }}
                domain={['auto', 'auto']}
                tickFormatter={(value: number) => formatMeasure(value, measure.unit)}
              />
              <Tooltip
                formatter={(value: number) => [formatMeasure(value, measure.unit), measure.label]}
                labelFormatter={periodLabel}
                contentStyle={{
                  background: '#f4efe3',
                  border: '1px solid rgba(26,28,27,0.42)',
                  borderRadius: 0,
                  fontSize: 12,
                }}
              />
              <Line
                type="monotone"
                dataKey="value"
                stroke="#8a2b3c"
                strokeWidth={1.6}
                dot={false}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        ) : (
          <p className="fine">Not enough periods loaded to draw a line.</p>
        )}
      </div>
    </section>
  );
}

export function AtAGlancePage() {
  const { data, isPending, isError } = useQuery({ queryKey: ['glance'], queryFn: fetchGlance });
  const [query, setQuery] = useState('');

  const trusts = useMemo(
    () => filterTrusts(data?.trusts.all ?? [], query),
    [data, query],
  );

  if (isPending) {
    return (
      <div className="container page">
        <p className="eyebrow">NHS at a glance</p>
        <p className="lede">Loading the national view…</p>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="container page">
        <p className="eyebrow">NHS at a glance</p>
        <h1 className="display">The national view is not available.</h1>
        <p className="lede">
          Build the statistics facts and export the static data, or start the API with the full
          database.
        </p>
      </div>
    );
  }

  return (
    <div className="container page glance-page">
      <header className="page-head">
        <p className="eyebrow">NHS at a glance</p>
        <h1 className="display">The national picture, month by month.</h1>
        <p className="lede">
          A&amp;E waits, referral-to-treatment lists, cancer standards, diagnostics, critical care
          and cancelled operations, built from the NHS England statistics work areas. Each figure
          is the latest month loaded; the direction compares it with the month before.
        </p>
      </header>

      <section className="glance-headline" aria-label="Headline numbers">
        {data.headline.map((item) => (
          <div className="glance-stat" key={item.key}>
            <span className="k">{item.label}</span>
            <span className="v">{formatMeasure(item.value, item.unit)}</span>
            <span className="glance-meta">
              {periodLabel(item.period)}
              <span className={`glance-chip ${directionTone(item.direction)}`}>
                {item.direction}
              </span>
            </span>
          </div>
        ))}
      </section>

      <section className="glance-grid" aria-label="Measures over time">
        {data.measures.map((measure) => (
          <MeasureChart key={measure.key} measure={measure} />
        ))}
      </section>

      <section className="glance-trusts" aria-label="A&E performance by trust">
        <div className="chart-title">
          <h2 className="label">A&amp;E 4-hour performance by trust</h2>
          <span className="fine">{periodLabel(data.trusts.period)}</span>
        </div>
        <div className="trust-search">
          <label className="field">
            <span>Search trusts</span>
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Name or code"
            />
          </label>
          <span className="range">
            {trusts.length} of {data.trusts.all.length} trusts
          </span>
        </div>
        <div className="table-wrap">
          <table className="results-table">
            <thead>
              <tr>
                <th>Trust</th>
                <th>Code</th>
                <th>Within 4 hours</th>
                <th>Attendances</th>
              </tr>
            </thead>
            <tbody>
              {trusts.map((trust) => (
                <tr key={trust.org_code}>
                  <td className="name-cell">{trust.org_name}</td>
                  <td className="mono">{trust.org_code}</td>
                  <td>{formatMeasure(trust.value, '%')}</td>
                  <td>{formatMeasure(trust.attendances, 'count')}</td>
                </tr>
              ))}
              {trusts.length === 0 && (
                <tr>
                  <td colSpan={4} className="empty">
                    No trust matches “{query}”.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="glance-coverage" aria-label="Data loaded">
        <div className="chart-title">
          <h2 className="label">Data loaded</h2>
          <span className="fine">Months and facts per dataset</span>
        </div>
        <div className="table-wrap">
          <table className="results-table">
            <thead>
              <tr>
                <th>Dataset</th>
                <th>Months</th>
                <th>Facts</th>
                <th>First</th>
                <th>Last</th>
              </tr>
            </thead>
            <tbody>
              {data.coverage.map((row) => (
                <tr key={row.dataset}>
                  <td className="mono">{row.dataset}</td>
                  <td>{row.periods}</td>
                  <td>{formatMeasure(row.facts, 'count')}</td>
                  <td>{row.first}</td>
                  <td>{row.last}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="fine">
          Source: NHS England statistics, licensed under the Open Government Licence v3.0.
        </p>
      </section>
    </div>
  );
}

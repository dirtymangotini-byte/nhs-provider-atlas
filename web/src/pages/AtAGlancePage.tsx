import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { fetchGlance, fetchSiteIndex } from '../api/client';
import type { GlanceMeasure, Scatter as ScatterData, ScatterPair } from '../api/types';
import { FunnelPlot } from '../components/FunnelPlot';
import { SpcChart } from '../components/SpcChart';
import { filterTrusts, formatChange, formatMeasure } from '../lib/glance';
import { clearEstimate } from '../lib/insight';
import { formatFigure } from '../lib/trusts';
import './AtAGlancePage.css';

type TrendMeasure = GlanceMeasure & { year_ago?: number | null; yoy?: number | null };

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

function trendFigure(value: number | null | undefined, unit: string): string {
  if (value === null || value === undefined) return '—';
  if (unit === '%' || unit === 'per 1,000') return value.toFixed(1);
  return new Intl.NumberFormat('en-GB').format(Math.round(value));
}

function trendChange(value: number | null | undefined, unit: string): string {
  if (value === null || value === undefined) return '—';
  const formatted = trendFigure(Math.abs(value), unit);
  const sign = value > 0 ? '+' : value < 0 ? '−' : '±';
  return `${sign}${formatted}`;
}

function ScatterCard({ pair }: { pair: ScatterPair }) {
  return (
    <section className="glance-scatter-card" aria-label={pair.title}>
      <div className="chart-title">
        <h2 className="label">{pair.title}</h2>
        <span className="fine">{pair.points.length} trusts</span>
      </div>
      <div className="glance-scatter-chart">
        <ResponsiveContainer width="100%" height="100%">
          <ScatterChart margin={{ top: 8, right: 16, bottom: 28, left: 8 }}>
            <CartesianGrid stroke="rgba(26,28,27,0.10)" />
            <XAxis
              type="number"
              dataKey="x"
              name={pair.x_label}
              tickLine={false}
              axisLine={false}
              tick={{ fontSize: 10, fill: '#7d7f75' }}
              domain={['auto', 'auto']}
              label={{
                value: pair.x_label,
                position: 'insideBottom',
                offset: -14,
                style: { fontSize: 11, fill: '#55584f' },
              }}
            />
            <YAxis
              type="number"
              dataKey="y"
              name={pair.y_label}
              width={46}
              tickLine={false}
              axisLine={false}
              tick={{ fontSize: 10, fill: '#7d7f75' }}
              domain={['auto', 'auto']}
              label={{
                value: pair.y_label,
                angle: -90,
                position: 'insideLeft',
                style: { fontSize: 11, fill: '#55584f', textAnchor: 'middle' },
              }}
            />
            <Tooltip
              cursor={{ stroke: 'rgba(26,28,27,0.35)', strokeDasharray: '3 3' }}
              content={({ active, payload }) => {
                if (!active || !payload || payload.length === 0) return null;
                const point = payload[0].payload as { name: string; x: number; y: number };
                return (
                  <div className="glance-scatter-tip">
                    <strong>{point.name}</strong>
                    <span>
                      {pair.x_label}: {point.x.toFixed(1)}
                    </span>
                    <span>
                      {pair.y_label}: {point.y.toFixed(1)}
                    </span>
                  </div>
                );
              }}
            />
            <Scatter data={pair.points} fill="#8a2b3c" fillOpacity={0.62} isAnimationActive={false} />
          </ScatterChart>
        </ResponsiveContainer>
      </div>
      <p className="fine">{pair.sentence}</p>
    </section>
  );
}

function ScatterSection({ scatter }: { scatter: ScatterData | undefined }) {
  return (
    <section className="glance-scatter" aria-label="Occupancy and flow by trust">
      <div className="chart-title">
        <h2 className="label">Occupancy and flow, trust by trust</h2>
        <span className="fine">One dot per trust</span>
      </div>
      {!scatter || scatter.pairs.length === 0 ? (
        <p className="fine">The trust scatter is not in this build.</p>
      ) : (
        <>
          <div className="glance-scatter-grid">
            {scatter.pairs.map((pair) => (
              <ScatterCard key={pair.key} pair={pair} />
            ))}
          </div>
          <p className="fine">{scatter.note}</p>
        </>
      )}
    </section>
  );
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
      <div className="glance-chart" style={measure.spc ? { height: 'auto' } : undefined}>
        {measure.spc ? (
          <SpcChart
            spc={measure.spc}
            unit={measure.unit}
            label={measure.label}
            height={190}
            forecast={measure.forecast}
          />
        ) : measure.series.length > 1 ? (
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
  const { data: index } = useQuery({
    queryKey: ['site-index'],
    queryFn: fetchSiteIndex,
    staleTime: Infinity,
  });
  const [query, setQuery] = useState('');
  const [funnelKey, setFunnelKey] = useState('ae_4h');
  const navigate = useNavigate();

  const trusts = useMemo(
    () => filterTrusts(data?.trusts?.all ?? [], query),
    [data, query],
  );
  const funnel = index?.funnels?.find((item) => item.key === funnelKey);
  const elective = index?.elective;
  const delayed = index?.systems?.delayed;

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
          and cancelled operations, built from the NHS England statistics work areas. Each chart is
          an SPC chart: the centre line is the average and the dashed limits are the range of normal
          variation. A point outside them is a real change.
        </p>
      </header>

      <p className="fine">
        <Link to="/international">How does the UK compare internationally? See How England compares →</Link>
      </p>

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

      <section className="glance-trend" aria-label="Latest month, the month before, and last year">
        <div className="chart-title">
          <h2 className="label">Latest month, the month before, and last year</h2>
          <span className="fine">Each measure on its own latest month</span>
        </div>
        <div className="table-wrap">
          <table className="results-table glance-trend-table">
            <thead>
              <tr>
                <th>Measure</th>
                <th>Latest</th>
                <th>Previous</th>
                <th>Change</th>
                <th>Same month last year</th>
                <th>Year on year</th>
              </tr>
            </thead>
            <tbody>
              {data.measures.map((raw) => {
                const measure = raw as TrendMeasure;
                return (
                  <tr key={measure.key}>
                    <td className="name-cell">{measure.label}</td>
                    <td>
                      {trendFigure(measure.latest, measure.unit)}
                      <span className="fine"> {periodLabel(measure.period)}</span>
                    </td>
                    <td>{trendFigure(measure.previous, measure.unit)}</td>
                    <td>{trendChange(measure.change, measure.unit)}</td>
                    <td>{trendFigure(measure.year_ago, measure.unit)}</td>
                    <td>{trendChange(measure.yoy, measure.unit)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="fine">
          Last year is the same calendar month. A dash means the series does not hold that month.
          Change compares the latest month with the month before. Shown once per measure, not for
          every chart.
        </p>
      </section>

      <ScatterSection scatter={index?.scatter} />

      {elective && (
        <section className="glance-elective" aria-label="Elective backlog">
          <div className="chart-title">
            <h2 className="label">Elective backlog</h2>
            <span className="fine">Referral to treatment, {periodLabel(elective.period)}</span>
          </div>
          <div className="glance-elective-grid">
            <div className="glance-stat">
              <span className="k">Waiting list</span>
              <span className="v">
                {elective.waiting !== null ? elective.waiting.toLocaleString('en-GB') : '—'}
              </span>
              <span className="glance-meta">pathways waiting</span>
            </div>
            <div className="glance-stat">
              <span className="k">Waiting over 52 weeks</span>
              <span className="v">
                {elective.week52_share !== null ? `${elective.week52_share}%` : '—'}
              </span>
              <span className="glance-meta">
                {elective.week52_count !== null
                  ? `${elective.week52_count.toLocaleString('en-GB')} pathways`
                  : 'no figure held'}
              </span>
            </div>
            <div className="glance-stat">
              <span className="k">Time to clear at the current rate</span>
              <span className="v">
                {elective.time_to_clear_months !== null
                  ? clearEstimate(elective.time_to_clear_months)
                  : 'Not computable'}
              </span>
              <span className="glance-meta">
                {elective.reduction_per_month !== null && elective.reduction_per_month > 0
                  ? `waiting list falls ${elective.reduction_per_month.toLocaleString('en-GB')} a month`
                  : 'the waiting list is not falling'}
              </span>
            </div>
          </div>
          <p className="fine">
            {elective.basis} Source: NHS England referral to treatment waiting times.
          </p>
        </section>
      )}

      {delayed && (
        <section className="glance-elective" aria-label="Delayed discharge cost">
          <div className="chart-title">
            <h2 className="label">Delayed discharge: bed days and money</h2>
            <span className="fine">{periodLabel(delayed.period)} · estimate</span>
          </div>
          <div className="glance-elective-grid">
            <div className="glance-stat">
              <span className="k">Bed days lost</span>
              <span className="v">{delayed.bed_days.toLocaleString('en-GB')}</span>
              <span className="glance-meta">published monthly</span>
            </div>
            <div className="glance-stat">
              <span className="k">Cost per bed day</span>
              <span className="v">£{delayed.rate.toLocaleString('en-GB')}</span>
              <span className="glance-meta">stated assumption</span>
            </div>
            <div className="glance-stat">
              <span className="k">Implied cost</span>
              <span className="v">£{delayed.cost.toLocaleString('en-GB')}</span>
              <span className="glance-meta">estimate, not an accounting figure</span>
            </div>
          </div>
          <p className="fine">{delayed.source}</p>
          <p className="fine">
            {delayed.nao.note}{' '}
            <a href={delayed.nao.url} target="_blank" rel="noreferrer">
              Read the NAO report ↗
            </a>
          </p>
        </section>
      )}

      <section className="glance-grid" aria-label="Measures over time">
        {data.measures.map((measure) => (
          <MeasureChart key={measure.key} measure={measure} />
        ))}
      </section>

      {index?.funnels && index.funnels.length > 0 && (
        <section className="glance-trusts" aria-label="Funnel plot">
          <div className="chart-title">
            <h2 className="label">Compare trusts at a glance</h2>
            <span className="fine">Size on the horizontal axis</span>
          </div>
          <label className="field">
            <span>Measure</span>
            <select value={funnelKey} onChange={(event) => setFunnelKey(event.target.value)}>
              {index.funnels.map((item) => (
                <option key={item.key} value={item.key}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          {funnel && (
            <>
              <div className="funnel-chart">
                <FunnelPlot
                  funnel={funnel}
                  height={340}
                  onPick={(code) => navigate(`/trusts/${code}`)}
                />
              </div>
              <p className="fine">
                National average {formatFigure(funnel.average, funnel.unit)} across{' '}
                {funnel.points.length} trusts. Horizontal axis: {funnel.denominator_label}.
              </p>
              <p className="fine">
                {funnel.note} Each dot is a trust; click one to open its page.
              </p>
            </>
          )}
        </section>
      )}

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
                  <td className="name-cell">
                    <Link to={`/trusts/${trust.org_code}`}>{trust.org_name}</Link>
                  </td>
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
        <p className="fine">
          The funnel plot above is the fairer comparison: it shows which trusts sit outside the
          range you would expect from their size alone.
        </p>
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

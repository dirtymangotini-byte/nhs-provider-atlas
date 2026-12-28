import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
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
import { fetchGlance, fetchSiteIndex, fetchSystem, fetchTrust } from '../api/client';
import { PageBriefing } from '../components/PageBriefing';
import type {
  GlanceMeasure,
  Scatter as ScatterData,
  ScatterPair,
  SiteIndex,
  SystemDetail,
  SystemMeasure,
  TrustDetail,
} from '../api/types';
import { FunnelPlot } from '../components/FunnelPlot';
import { CHART } from '../lib/chartColors';
import { SpcChart } from '../components/SpcChart';
import { EvidenceButton } from '../components/EvidenceButton';
import { CsvButton } from '../components/CsvButton';
import { filterTrusts, formatChange, formatMeasure } from '../lib/glance';
import { clearEstimate } from '../lib/insight';
import { formatFigure, gapText, periodLabel as longPeriodLabel } from '../lib/trusts';
import { readScope, resolveRegion } from '../lib/scope';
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
  const cardRef = useRef<HTMLElement | null>(null);

  // Recharts marks every dot with role="img" and gives it no alternative text.
  // The chart is decorative here: the sentence and the data table below carry
  // the same information. Remove the empty image role before assistive tech or
  // axe sees it.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      cardRef.current?.querySelectorAll<SVGElement>('[role="img"]').forEach((node) => {
        node.removeAttribute('role');
        node.setAttribute('aria-hidden', 'true');
      });
    }, 0);
    return () => window.clearTimeout(timer);
  }, [pair.points]);

  return (
    <section ref={cardRef} className="glance-scatter-card" aria-label={pair.title}>
      <div className="chart-title">
        <h2 className="label">{pair.title}</h2>
        <span className="fine">{pair.points.length} trusts</span>
      </div>
      <div className="glance-scatter-chart" aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%">
          <ScatterChart margin={{ top: 8, right: 16, bottom: 28, left: 8 }}>
            <XAxis
              type="number"
              dataKey="x"
              name={pair.x_label}
              tickLine={false}
              axisLine={false}
              tick={{ fontSize: 12, fill: CHART.axis }}
              domain={['auto', 'auto']}
              label={{
                value: pair.x_label,
                position: 'insideBottom',
                offset: -14,
                style: { fontSize: 12, fill: CHART.axis },
              }}
            />
            <YAxis
              type="number"
              dataKey="y"
              name={pair.y_label}
              width={46}
              tickLine={false}
              axisLine={false}
              tick={{ fontSize: 12, fill: CHART.axis }}
              domain={['auto', 'auto']}
              label={{
                value: pair.y_label,
                angle: -90,
                position: 'insideLeft',
                style: { fontSize: 12, fill: CHART.axis, textAnchor: 'middle' },
              }}
            />
            <Tooltip
              cursor={{ stroke: CHART.axis, strokeDasharray: '3 3' }}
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
            <Scatter data={pair.points} fill={CHART.accent} fillOpacity={0.55} isAnimationActive={false} />
          </ScatterChart>
        </ResponsiveContainer>
      </div>
      <p className="fine">{pair.sentence}</p>
      <div className="csv-action">
        <CsvButton
          filename={`glance-${pair.title}`}
          headers={['Trust', pair.x_label, pair.y_label]}
          rows={pair.points.map((point) => [point.name, point.x, point.y])}
          meta={{
            source: 'NHS England statistics, latest common month held in this build',
            period: 'Latest common month held (see page source note)',
            note: pair.sentence,
          }}
        />
      </div>
      <details className="glance-data-table">
        <summary>Data table: {pair.title}</summary>
        <div className="table-wrap" tabIndex={0}>
          <table className="results-table">
            <caption className="fine">
              {pair.title}. Source: NHS England statistics, latest month named in the chart.
            </caption>
            <thead>
              <tr>
                <th scope="col">Trust</th>
                <th scope="col">{pair.x_label}</th>
                <th scope="col">{pair.y_label}</th>
              </tr>
            </thead>
            <tbody>
              {pair.points.map((point) => (
                <tr key={point.name}>
                  <th scope="row">{point.name}</th>
                  <td>{point.x.toFixed(1)}</td>
                  <td>{point.y.toFixed(1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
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

function MeasureChart({ measure, source }: { measure: GlanceMeasure; source: string }) {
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
      <EvidenceButton
        figure={{
          id: measure.key,
          name: measure.label,
          value: measure.latest,
          unit: measure.unit,
          period: measure.period,
          source,
          sourceUrl: 'https://www.england.nhs.uk/statistics/statistical-work-areas/',
          note: 'National monthly series. The chart is an SPC view of the published figure.',
        }}
        label="Cite this figure"
      />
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
              <CartesianGrid stroke={CHART.grid} vertical={false} />
              <XAxis
                dataKey="period"
                tickFormatter={periodLabel}
                tickLine={false}
                axisLine={false}
                tick={{ fontSize: 12, fill: CHART.axis }}
                minTickGap={24}
              />
              <YAxis
                width={48}
                tickLine={false}
                axisLine={false}
                tick={{ fontSize: 12, fill: CHART.axis }}
                domain={['auto', 'auto']}
                tickFormatter={(value: number) => formatMeasure(value, measure.unit)}
              />
              <Tooltip
                formatter={(value: number) => [formatMeasure(value, measure.unit), measure.label]}
                labelFormatter={periodLabel}
                contentStyle={{
                  background: CHART.paper,
                  border: '1px solid var(--ink)',
                  borderRadius: 0,
                  fontSize: 12,
                }}
              />
              <Line
                type="monotone"
                dataKey="value"
                stroke={CHART.accent}
                strokeWidth={1.8}
                dot={false}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        ) : (
          <p className="fine">Not enough periods loaded to draw a line.</p>
        )}
      </div>
      <div className="csv-action">
        {measure.spc ? null : measure.series.length > 1 ? (
          <CsvButton
            filename={`glance-${measure.key}`}
            headers={['Month', measure.label]}
            rows={measure.series.map((row) => [row.period, row.value])}
            meta={{
              source,
              period: `${measure.series[0]?.period ?? ''} to ${measure.series[measure.series.length - 1]?.period ?? ''}`,
              note: `Unit: ${measure.unit}. Monthly series shown in the chart.`,
            }}
          />
        ) : null}
      </div>
    </section>
  );
}

function systemCodeForRegion(regionParam: string | null, index: SiteIndex | undefined): string | null {
  const region = resolveRegion(regionParam);
  if (!region) return null;
  return (
    index?.systems?.regions.find((item) => item.name === region.name)?.code ??
    `region-${region.slug}`
  );
}

function monthValueFromTrust(measure: TrustDetail['measures'][number], month: string | null): number | null {
  if (!month) return measure.latest;
  return measure.values.find(([period]) => period === month)?.[1] ?? null;
}

function ScopedSystem({ data, month }: { data: SystemDetail; month: string | null }) {
  const kind = data.kind === 'icb' ? 'ICB' : 'Region';
  const region = resolveRegion(data.region ?? null);
  const pressureLink = data.kind === 'icb' ? `/pressure?icb=${data.code}` : `/pressure?region=${region?.code ?? ''}`;
  const areaLink = data.kind === 'icb' ? `/systems?icb=${data.code}` : `/systems?region=${region?.code ?? ''}`;

  return (
    <div className="container page glance-page">
      <header className="page-head">
        <p className="eyebrow">{kind} · scoped picture</p>
        <h1 className="display">{data.name}</h1>
        <p className="lede">
          {data.region ? `${data.region}. ` : ''}
          The figures below are the {kind.toLowerCase()} rollup for the latest month held for each
          measure, with the best and worst trust behind each one.
        </p>
      </header>

      <PageBriefing page="at-a-glance" />

      <p className="fine">
        <Link to="/at-a-glance?scope=national">← Back to the national picture</Link>
      </p>

      {month && (
        <p className="fine" role="note">
          Showing {longPeriodLabel(month)}. The {kind.toLowerCase()} rollup holds the latest month
          only, so the month in the address does not change these figures.
        </p>
      )}

      <section className="glance-headline" aria-label="Headline numbers">
        <div className="glance-stat">
          <span className="k">Pressure score</span>
          <span className="v">
            {data.pressure === null ? '—' : `${data.pressure.toFixed(1)} of ${data.pressure_max}`}
          </span>
          <span className="glance-meta">
            Rank {data.ranked} of {data.of} {kind === 'ICB' ? 'ICBs' : 'regions'}
          </span>
        </div>
        {data.measures.slice(0, 4).map((measure) => (
          <div className="glance-stat" key={measure.key}>
            <span className="k">{measure.label}</span>
            <span className="v">{formatFigure(measure.value, measure.unit)}</span>
            <span className="glance-meta">
              {measure.period ? longPeriodLabel(measure.period) : 'latest month held'}
            </span>
          </div>
        ))}
      </section>

      <section className="glance-trusts" aria-label={`${kind} measures`}>
        <div className="chart-title">
          <h2 className="label">The {kind.toLowerCase()} in one table</h2>
          <span className="fine">Each figure with the best and worst trust</span>
        </div>
        <div className="table-wrap" tabIndex={0}>
          <table className="results-table">
            <thead>
              <tr>
                <th scope="col">Measure</th>
                <th scope="col">This {kind.toLowerCase()}</th>
                <th scope="col">Best trust</th>
                <th scope="col">Worst trust</th>
              </tr>
            </thead>
            <tbody>
              {data.measures.map((measure) => (
                <tr key={measure.key}>
                  <td className="name-cell">{measure.label}</td>
                  <td>{formatFigure(measure.value, measure.unit)}</td>
                  <td>
                    {measure.best_code ? (
                      <Link to={`/trusts?trust=${measure.best_code}`}>
                        {formatFigure(measure.best ?? null, measure.unit)} · {measure.best_name}
                      </Link>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td>
                    {measure.worst_code ? (
                      <Link to={`/trusts?trust=${measure.worst_code}`}>
                        {formatFigure(measure.worst ?? null, measure.unit)} · {measure.worst_name}
                      </Link>
                    ) : (
                      '—'
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="glance-trusts" aria-label="Change in the latest month">
        <div className="chart-title">
          <h2 className="label">Change in the latest month</h2>
          <span className="fine">Against the month before and last year</span>
        </div>
        <div className="table-wrap" tabIndex={0}>
          <table className="results-table">
            <thead>
              <tr>
                <th scope="col">Measure</th>
                <th scope="col">Latest</th>
                <th scope="col">Previous</th>
                <th scope="col">Change</th>
                <th scope="col">Same month last year</th>
                <th scope="col">Year on year</th>
              </tr>
            </thead>
            <tbody>
              {data.measures.map((measure: SystemMeasure) => (
                <tr key={measure.key}>
                  <td className="name-cell">{measure.label}</td>
                  <td>{formatFigure(measure.value, measure.unit)}</td>
                  <td>{formatFigure(measure.previous ?? null, measure.unit)}</td>
                  <td>{formatFigure(measure.change ?? null, measure.unit)}</td>
                  <td>{formatFigure(measure.year_ago ?? null, measure.unit)}</td>
                  <td>{formatFigure(measure.yoy ?? null, measure.unit)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="glance-trusts" aria-label="Related links">
        <h2 className="label">Related</h2>
        <ul className="scope-related">
          {region && (
            <li>
              <Link to={`/systems?region=${region.code}`}>{region.name} region</Link>
            </li>
          )}
          {data.kind === 'icb' && (
            <li>
              <Link to={`/systems?icb=${data.code}`}>The trusts in this ICB</Link>
            </li>
          )}
          <li>
            <Link to={pressureLink}>Pressure score for this area</Link>
          </li>
          <li>
            <Link to={areaLink}>The area in the systems rollup</Link>
          </li>
        </ul>
      </section>
    </div>
  );
}

function ScopedTrust({ data, month }: { data: TrustDetail; month: string | null }) {
  return (
    <div className="container page glance-page">
      <header className="page-head">
        <p className="eyebrow">Trust · scoped picture</p>
        <h1 className="display">{data.name}</h1>
        <p className="lede">
          {data.region ?? 'England'}. The latest month held for each measure, its standard gaps, and
          its monthly pressure score.
        </p>
      </header>

      <PageBriefing page="at-a-glance" />

      <p className="fine">
        <Link to="/at-a-glance?scope=national">← Back to the national picture</Link>
        {' · '}
        <Link to={`/trusts?trust=${data.code}`}>Open the full trust page</Link>
      </p>

      {month && (
        <p className="fine" role="note">
          Showing {longPeriodLabel(month)} where the trust holds that month.
        </p>
      )}

      <section className="glance-headline" aria-label="Trust headline">
        <div className="glance-stat">
          <span className="k">Pressure score</span>
          <span className="v">
            {data.pressure ? `${data.pressure.score} of ${data.pressure.max}` : '—'}
          </span>
          <span className="glance-meta">{data.pressure?.band ?? 'no score'}</span>
        </div>
        {data.measures.slice(0, 4).map((measure) => (
          <div className="glance-stat" key={measure.key}>
            <span className="k">{measure.label}</span>
            <span className="v">
              {formatFigure(monthValueFromTrust(measure, month), measure.unit)}
            </span>
            <span className="glance-meta">{measure.direction}</span>
          </div>
        ))}
      </section>

      {data.standards.length > 0 && (
        <section className="glance-trusts" aria-label="Standards">
          <div className="chart-title">
            <h2 className="label">Standards</h2>
            <span className="fine">Gap in the latest month</span>
          </div>
          <div className="table-wrap" tabIndex={0}>
            <table className="results-table">
              <thead>
                <tr>
                  <th scope="col">Standard</th>
                  <th scope="col">This trust</th>
                  <th scope="col">Gap</th>
                </tr>
              </thead>
              <tbody>
                {data.standards.map((standard) => (
                  <tr key={standard.key}>
                    <td className="name-cell">{standard.label}</td>
                    <td>{formatFigure(standard.value, standard.unit)}</td>
                    <td>
                      {gapText(standard.gap, standard.threshold, standard.unit)}{' '}
                      <span className={`glance-chip ${standard.met ? 'good' : 'bad'}`}>
                        {standard.met ? 'met' : 'not met'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="glance-trusts" aria-label="Every measure">
        <div className="chart-title">
          <h2 className="label">Every figure we hold</h2>
          <span className="fine">{data.measures.length} measures</span>
        </div>
        <div className="table-wrap" tabIndex={0}>
          <table className="results-table">
            <thead>
              <tr>
                <th scope="col">Measure</th>
                <th scope="col">Latest</th>
                <th scope="col">Change</th>
              </tr>
            </thead>
            <tbody>
              {data.measures.map((measure) => (
                <tr key={measure.key}>
                  <td className="name-cell">{measure.label}</td>
                  <td>{formatFigure(monthValueFromTrust(measure, month), measure.unit)}</td>
                  <td>{formatFigure(measure.change, measure.unit)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="glance-trusts" aria-label="Related links">
        <h2 className="label">Related</h2>
        <ul className="scope-related">
          <li>
            <Link to={`/trusts?trust=${data.code}`}>Open the full trust page</Link>
          </li>
          <li>
            <Link to={`/pressure?trust=${data.code}`}>Pressure score for this trust</Link>
          </li>
          <li>
            <Link to={`/standards?trust=${data.code}`}>Standards entry</Link>
          </li>
          {data.system?.icb && (
            <li>
              <Link to={`/systems?icb=${data.system.icb}`}>{data.system.icb_name}</Link>
            </li>
          )}
          {data.system?.region && (
            <li>
              <Link to={`/systems?region=${resolveRegion(data.system.region)?.code ?? ''}`}>
                {data.system.region} region
              </Link>
            </li>
          )}
        </ul>
      </section>
    </div>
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
  const [estimator, setEstimator] = useState<'spiegelhalter' | 'winsorised'>('spiegelhalter');
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const scope = readScope(params);
  const scopedSystemCode =
    scope.kind === 'icb'
      ? scope.code
      : scope.kind === 'region'
        ? systemCodeForRegion(scope.code, index)
        : null;
  const {
    data: scopedSystem,
    isPending: systemPending,
    isError: systemError,
  } = useQuery({
    queryKey: ['at-a-glance-system', scopedSystemCode],
    queryFn: () => fetchSystem(scopedSystemCode as string),
    enabled: Boolean(scopedSystemCode),
    retry: false,
    staleTime: Infinity,
  });
  const {
    data: scopedTrust,
    isPending: trustPending,
    isError: trustError,
  } = useQuery({
    queryKey: ['at-a-glance-trust', scope.code],
    queryFn: () => fetchTrust(scope.code as string),
    enabled: scope.kind === 'trust',
    retry: false,
    staleTime: Infinity,
  });

  const trusts = useMemo(
    () => filterTrusts(data?.trusts?.all ?? [], query),
    [data, query],
  );
  const funnel = index?.funnels?.find((item) => item.key === funnelKey);
  const elective = index?.elective;
  const delayed = index?.systems?.delayed;

  if (scope.kind === 'icb' || scope.kind === 'region') {
    if (systemPending) {
      return (
        <div className="container page">
          <p className="eyebrow">Scoped picture</p>
          <p className="lede">Loading the area…</p>
        </div>
      );
    }
    if (systemError || !scopedSystem) {
      return (
        <div className="container page">
          <p className="eyebrow">Scoped picture</p>
          <h1 className="display">No area with this code.</h1>
          <p className="lede">
            {scope.code ?? 'The code'} is not in the rollup. Return to the{' '}
            <Link to="/at-a-glance?scope=national">national picture</Link>.
          </p>
        </div>
      );
    }
    return <ScopedSystem data={scopedSystem} month={scope.month} />;
  }

  if (scope.kind === 'trust') {
    if (trustPending) {
      return (
        <div className="container page">
          <p className="eyebrow">Scoped picture</p>
          <p className="lede">Loading the trust…</p>
        </div>
      );
    }
    if (trustError || !scopedTrust) {
      return (
        <div className="container page">
          <p className="eyebrow">Scoped picture</p>
          <h1 className="display">No trust with this code.</h1>
          <p className="lede">
            Return to the <Link to="/at-a-glance?scope=national">national picture</Link>.
          </p>
        </div>
      );
    }
    return <ScopedTrust data={scopedTrust} month={scope.month} />;
  }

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

      <PageBriefing page="at-a-glance" />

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
        <div className="table-wrap" tabIndex={0}>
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
          <MeasureChart key={measure.key} measure={measure} source={data.source} />
        ))}
      </section>

      {index?.funnels && index.funnels.length > 0 && (
        <section className="glance-trusts" aria-label="Funnel plot">
          <div className="chart-title">
            <h2 className="label">Compare trusts at a glance</h2>
            <span className="fine">Size on the horizontal axis</span>
          </div>
          <div className="signal-controls">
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
            <div className="signal-toggle" role="group" aria-label="Overdispersion estimator">
              <span className="label">Estimator</span>
              <button
                type="button"
                className={estimator === 'spiegelhalter' ? 'is-active' : ''}
                aria-pressed={estimator === 'spiegelhalter'}
                onClick={() => setEstimator('spiegelhalter')}
              >
                Spiegelhalter
              </button>
              <button
                type="button"
                className={estimator === 'winsorised' ? 'is-active' : ''}
                aria-pressed={estimator === 'winsorised'}
                onClick={() => setEstimator('winsorised')}
              >
                Winsorised phi
              </button>
            </div>
          </div>
          {funnel && (
            <>
              <div className="funnel-chart">
                <FunnelPlot
                  funnel={funnel}
                  estimator={estimator}
                  height={340}
                  onPick={(code) => navigate(`/trusts/${code}`)}
                />
              </div>
              <p className="fine">
                National average {formatFigure(funnel.average, funnel.unit)} across{' '}
                {funnel.points.length} trusts. Horizontal axis: {funnel.denominator_label}.
              </p>
              <p className="fine">
                {funnel.note} Each dot is a trust; click one to open its page.{' '}
                <Link to="/signals">See the rank bands and rule-set sensitivity →</Link>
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
        <div className="table-wrap" tabIndex={0}>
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
        <div className="table-wrap" tabIndex={0}>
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
        {data.checked && (
          <p className="fine">
            Last checked {data.checked.date} against {data.checked.source} Period{' '}
            {periodLabel(data.checked.period ?? null)}. {data.checked.note}
          </p>
        )}
      </section>
    </div>
  );
}

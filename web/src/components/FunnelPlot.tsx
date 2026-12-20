import { useEffect, useMemo, useRef } from 'react';
import {
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { Funnel, FunnelPoint } from '../api/types';
import { CHART } from '../lib/chartColors';
import { CsvButton } from './CsvButton';
import { formatFigure } from '../lib/trusts';
import './InsightCharts.css';

type Estimator = 'spiegelhalter' | 'winsorised';
type DispersionModel = 'poisson' | 'quasi' | 'random';

type Props = {
  funnel: Funnel;
  highlight?: string | null;
  onPick?: (code: string) => void;
  height?: number;
  estimator?: Estimator;
  model?: DispersionModel;
};

const Z2 = 2;
const Z3 = 3;

/** One standard deviation at a given trust size, in the measure's own unit. */
function spread(average: number, denominator: number, unit: string): number {
  if (denominator <= 0) return 0;
  if (unit === '%') {
    const p = Math.min(Math.max(average, 0), 100) / 100;
    return 100 * Math.sqrt((p * (1 - p)) / denominator);
  }
  // A count per 1,000 with a Poisson spread.
  const lambda = (average * denominator) / 1000;
  return (1000 * Math.sqrt(lambda)) / denominator;
}

function limitPoints(
  funnel: Funnel,
  z: number,
  direction: 1 | -1,
  model: DispersionModel,
  phiOverride?: number,
) {
  const sizes = funnel.points.map((point) => point.denominator).filter((size) => size > 0);
  if (sizes.length === 0) return [];
  const low = Math.min(...sizes);
  const high = Math.max(...sizes);
  const steps = 40;
  const phi = phiOverride ?? (model === 'poisson' ? 1 : funnel.dispersion?.quasi ?? 1);
  const tau = model === 'random' ? funnel.dispersion?.random_tau ?? 0 : 0;
  const rows: { denominator: number; limit: number }[] = [];
  for (let index = 0; index <= steps; index += 1) {
    // Log-spaced, because trust sizes span more than one order of magnitude.
    const fraction = index / steps;
    const denominator = low * Math.pow(high / low, fraction);
    const base = spread(funnel.average, denominator, funnel.unit);
    const width = model === 'random' ? Math.sqrt(base * base + tau * tau) : Math.sqrt(phi) * base;
    const raw = funnel.average + direction * z * width;
    const limit = funnel.unit === '%' ? Math.min(100, Math.max(0, raw)) : Math.max(0, raw);
    rows.push({ denominator: Math.round(denominator), limit });
  }
  return rows;
}

function bandFor(point: FunnelPoint, key: string): string {
  return point.bands?.[key as keyof NonNullable<FunnelPoint['bands']>] ?? (point.outside === 2 ? 'beyond 3 SD' : point.outside === 1 ? 'between 2 and 3 SD' : 'inside 2 SD');
}

function tooltipText(point: FunnelPoint, key: string): string {
  const band = bandFor(point, key);
  if (band.startsWith('beyond')) return 'outside the 3 SD limit';
  if (band.startsWith('between')) return 'outside the 2 SD limit';
  return 'inside the limits';
}

export function FunnelPlot({
  funnel,
  highlight,
  onPick,
  height = 300,
  estimator = 'spiegelhalter',
  model,
}: Props) {
  const chartRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      chartRef.current
        ?.querySelectorAll<SVGElement>('svg.recharts-surface')
        .forEach((svg) => svg.setAttribute('aria-label', `${funnel.label} funnel plot`));
      chartRef.current
        ?.querySelectorAll<SVGElement>('.recharts-scatter-symbol[role="img"]')
        .forEach((node) => {
          node.removeAttribute('role');
          node.setAttribute('aria-hidden', 'true');
        });
    }, 0);
    return () => window.clearTimeout(timer);
  }, [funnel.label, funnel.points]);

  const activeModel: DispersionModel = model ?? 'quasi';
  const bandKey = estimator === 'winsorised' ? 'winsorised' : 'spiegelhalter';
  const linePhi =
    activeModel === 'quasi'
      ? estimator === 'winsorised'
        ? funnel.dispersion?.winsorised ?? 1
        : funnel.dispersion?.spiegelhalter ?? 1
      : undefined;
  const phi = linePhi ?? funnel.dispersion?.quasi ?? 1;
  const upper = useMemo(() => limitPoints(funnel, Z3, 1, activeModel, linePhi), [funnel, activeModel, linePhi]);
  const lower = useMemo(() => limitPoints(funnel, Z3, -1, activeModel, linePhi), [funnel, activeModel, linePhi]);
  const upper2 = useMemo(() => limitPoints(funnel, Z2, 1, activeModel, linePhi), [funnel, activeModel, linePhi]);
  const lower2 = useMemo(() => limitPoints(funnel, Z2, -1, activeModel, linePhi), [funnel, activeModel, linePhi]);

  if (funnel.points.length < 5) {
    return <p className="fine">Fewer than five trusts have a figure, so a funnel plot is not drawn.</p>;
  }

  const outside = funnel.points
    .filter((point) => bandFor(point, bandKey) !== 'inside 2 SD')
    .sort((a, b) => {
      const aBand = bandFor(a, bandKey).startsWith('beyond') ? 2 : 1;
      const bBand = bandFor(b, bandKey).startsWith('beyond') ? 2 : 1;
      return bBand - aBand || b.value - a.value;
    });
  const surviving = outside.filter((point) => point.bh_survives).length;

  const dot = (props: { cx?: number; cy?: number; payload?: FunnelPoint }) => {
    const { cx, cy, payload } = props;
    if (cx === undefined || cy === undefined || !payload) return <g />;
    const isHighlight = highlight === payload.code;
    const band = bandFor(payload, bandKey);
    const severity = band.startsWith('beyond') ? 2 : band.startsWith('between') ? 1 : 0;
    const fill = severity === 2 ? CHART.signalDeep : severity === 1 ? CHART.signal : CHART.soft;
    return (
      <circle
        cx={cx}
        cy={cy}
        r={isHighlight ? 6 : severity > 0 ? 4 : 2.6}
        fill={isHighlight ? CHART.accent : fill}
        fillOpacity={isHighlight ? 1 : 0.85}
        stroke={isHighlight ? CHART.paper : 'none'}
        strokeWidth={1.4}
        className={`insight-dot insight-dot-${severity}`}
        onClick={() => onPick?.(payload.code)}
        style={{ cursor: onPick ? 'pointer' : 'default' }}
      />
    );
  };

  return (
    <div className="insight-funnel" ref={chartRef}>
      <div className="insight-chart" style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart
            margin={{ top: 14, right: 16, bottom: 4, left: 0 }}
            role="img"
            aria-label={`${funnel.label} funnel plot`}
          >
            <XAxis
              dataKey="denominator"
              type="number"
              scale="log"
              domain={['auto', 'auto']}
              allowDataOverflow
              tickLine={false}
              axisLine={false}
              tick={{ fontSize: 10, fill: CHART.axis }}
              tickFormatter={(value: number) => new Intl.NumberFormat('en-GB').format(Math.round(value))}
              label={{
                value: funnel.denominator_label,
                position: 'insideBottom',
                offset: -2,
                fontSize: 10,
                fill: CHART.axis,
              }}
            />
            <YAxis
              width={56}
              tickLine={false}
              axisLine={false}
              tick={{ fontSize: 10, fill: CHART.axis }}
              domain={funnel.unit === '%' ? [0, 100] : ['auto', 'auto']}
              tickFormatter={(value: number) => formatFigure(value, funnel.unit)}
            />
            <Tooltip
              content={({ active, payload }) => {
                if (!active || !payload || payload.length === 0) return null;
                const point = payload.find((item) => item.payload?.code)?.payload as
                  | FunnelPoint
                  | undefined;
                if (!point) return null;
                return (
                  <div className="insight-tooltip">
                    <p className="insight-tooltip-head">{point.name}</p>
                    <p>{formatFigure(point.value, funnel.unit)}</p>
                    <p className="fine">
                      Size {new Intl.NumberFormat('en-GB').format(point.denominator)} ·{' '}
                      {tooltipText(point, bandKey)}
                    </p>
                    {point.rank !== undefined && (
                      <p className="fine">
                        Rank {point.rank} of {funnel.points.length}
                        {point.rank_low !== undefined && point.rank_high !== undefined
                          ? ` (range ${point.rank_low} to ${point.rank_high})`
                          : ''}
                      </p>
                    )}
                    {point.q_value !== undefined && (
                      <p className="fine">
                        q {point.q_value.toFixed(3)} ·{' '}
                        {point.bh_survives ? 'survives' : 'does not survive'} Benjamini-Hochberg.
                      </p>
                    )}
                    {point.estimator_sensitive && (
                      <p className="fine signal-sensitive">Estimator-sensitive: the band changes with the method.</p>
                    )}
                  </div>
                );
              }}
            />
            <ReferenceLine
              y={funnel.average}
              stroke={CHART.axis}
              strokeWidth={1}
              label={{
                value: 'national average',
                position: 'insideTopLeft',
                fontSize: 10,
                fill: CHART.axis,
              }}
            />
            <Line
              data={upper}
              dataKey="limit"
              type="monotone"
              dot={false}
              stroke={CHART.strong}
              strokeDasharray="3 4"
              strokeWidth={1}
              isAnimationActive={false}
              name="3 SD limit"
            />
            <Line
              data={lower}
              dataKey="limit"
              type="monotone"
              dot={false}
              stroke={CHART.strong}
              strokeDasharray="3 4"
              strokeWidth={1}
              isAnimationActive={false}
              name="3 SD limit"
            />
            <Line
              data={upper2}
              dataKey="limit"
              type="monotone"
              dot={false}
              stroke={CHART.soft}
              strokeDasharray="2 4"
              strokeWidth={1}
              isAnimationActive={false}
              name="2 SD limit"
            />
            <Line
              data={lower2}
              dataKey="limit"
              type="monotone"
              dot={false}
              stroke={CHART.soft}
              strokeDasharray="2 4"
              strokeWidth={1}
              isAnimationActive={false}
              name="2 SD limit"
            />
            <Scatter
              data={funnel.points}
              dataKey="value"
              shape={dot}
              isAnimationActive={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      <div className="csv-action">
        <CsvButton
          filename={`funnel-${funnel.label}`}
          headers={['Trust', 'Code', 'Value', 'Denominator', 'Band', 'Outside 2 SD', 'Outside 3 SD', 'Survives BH']}
          rows={funnel.points.map((point) => [
            point.name,
            point.code,
            formatFigure(point.value, funnel.unit),
            point.denominator,
            bandFor(point, bandKey),
            point.outside >= 1 ? 'yes' : 'no',
            point.outside >= 2 ? 'yes' : 'no',
            point.bh_survives === undefined ? '' : point.bh_survives ? 'yes' : 'no',
          ])}
          meta={{
            source: funnel.note,
            period: 'Latest common month held for this measure (see page source note)',
            note: `Estimator: ${estimator}. Model: ${activeModel}. National average: ${formatFigure(funnel.average, funnel.unit)}. Denominator: ${funnel.denominator_label}.`,
          }}
        />
      </div>

      <p className="fine insight-note">
        Each dot is a trust. The curve is the range expected from chance and overdispersion at
        that size. Dashed lines are the 2 SD and 3 SD limits. Dots outside are worth a look, not
        proof. Limits use the selected spread model; dot colours use the selected estimator.
        Method: {funnel.dispersion_models?.find((item) => item.key === activeModel)?.label ?? activeModel}{' '}
        {activeModel === 'random'
          ? `(between-trust SD ${(funnel.dispersion?.random_tau ?? 0).toFixed(2)}).`
          : `(phi ${phi.toFixed(2)}).`}
      </p>
      <p className="fine insight-key funnel-limit-key">
        <span className="funnel-limit-line three" aria-hidden="true" /> 3 SD limit ·{' '}
        <span className="funnel-limit-line two" aria-hidden="true" /> 2 SD limit
      </p>
      <p className="fine insight-key">
        <span className="insight-key-dot insight-dot-0" aria-hidden="true" /> inside the limits ·{' '}
        <span className="insight-key-dot insight-dot-1" aria-hidden="true" /> outside 2 SD ·{' '}
        <span className="insight-key-dot insight-dot-2" aria-hidden="true" /> outside 3 SD
      </p>

      {outside.length > 0 && (
        <div className="insight-outside">
          <p className="label">
            Worth a look ({outside.length}) · {surviving} survive correction
          </p>
          <ul>
            {outside.slice(0, 10).map((point) => (
              <li key={point.code}>
                <button type="button" className="insight-outside-row" onClick={() => onPick?.(point.code)}>
                  <span>{point.name}</span>
                  <span className="mono">
                    {formatFigure(point.value, funnel.unit)} ·{' '}
                    {bandFor(point, bandKey)}
                    {point.bh_survives !== undefined && (
                      <> · {point.bh_survives ? 'survives BH' : 'not after BH'}</>
                    )}
                  </span>
                </button>
                            </li>
              ))}
          </ul>
          {outside.length > 10 && (
            <p className="fine">
              Showing the 10 furthest out. The table below lists every trust.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

import { useMemo } from 'react';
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
import { formatFigure } from '../lib/trusts';
import './InsightCharts.css';

type Estimator = 'spiegelhalter' | 'winsorised';

type Props = {
  funnel: Funnel;
  highlight?: string | null;
  onPick?: (code: string) => void;
  height?: number;
  estimator?: Estimator;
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

function limitPoints(funnel: Funnel, z: number, direction: 1 | -1, phi = 1) {
  const sizes = funnel.points.map((point) => point.denominator).filter((size) => size > 0);
  if (sizes.length === 0) return [];
  const low = Math.min(...sizes);
  const high = Math.max(...sizes);
  const steps = 40;
  const rows: { denominator: number; limit: number }[] = [];
  for (let index = 0; index <= steps; index += 1) {
    // Log-spaced, because trust sizes span more than one order of magnitude.
    const fraction = index / steps;
    const denominator = low * Math.pow(high / low, fraction);
    const raw =
      funnel.average +
      direction * z * Math.sqrt(phi) * spread(funnel.average, denominator, funnel.unit);
    const limit = funnel.unit === '%' ? Math.min(100, Math.max(0, raw)) : Math.max(0, raw);
    rows.push({ denominator: Math.round(denominator), limit });
  }
  return rows;
}

function bandFor(point: FunnelPoint, estimator: Estimator): string {
  return point.bands?.[estimator] ?? (point.outside === 2 ? 'beyond 3 SD' : point.outside === 1 ? 'between 2 and 3 SD' : 'inside 2 SD');
}

function tooltipText(point: FunnelPoint, estimator: Estimator): string {
  const band = bandFor(point, estimator);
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
}: Props) {
  const phi = funnel.dispersion?.[estimator] ?? 1;
  const upper = useMemo(() => limitPoints(funnel, Z3, 1, phi), [funnel, phi]);
  const lower = useMemo(() => limitPoints(funnel, Z3, -1, phi), [funnel, phi]);
  const upper2 = useMemo(() => limitPoints(funnel, Z2, 1, phi), [funnel, phi]);
  const lower2 = useMemo(() => limitPoints(funnel, Z2, -1, phi), [funnel, phi]);

  if (funnel.points.length < 5) {
    return <p className="fine">Fewer than five trusts have a figure, so a funnel plot is not drawn.</p>;
  }

  const outside = funnel.points
    .filter((point) => bandFor(point, estimator) !== 'inside 2 SD')
    .sort((a, b) => {
      const aBand = bandFor(a, estimator).startsWith('beyond') ? 2 : 1;
      const bBand = bandFor(b, estimator).startsWith('beyond') ? 2 : 1;
      return bBand - aBand || b.value - a.value;
    });

  const dot = (props: { cx?: number; cy?: number; payload?: FunnelPoint }) => {
    const { cx, cy, payload } = props;
    if (cx === undefined || cy === undefined || !payload) return <g />;
    const isHighlight = highlight === payload.code;
    const band = bandFor(payload, estimator);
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
    <div className="insight-funnel">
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
                      {tooltipText(point, estimator)}
                    </p>
                    {point.rank !== undefined && (
                      <p className="fine">
                        Rank {point.rank} of {funnel.points.length}
                        {point.rank_low !== undefined && point.rank_high !== undefined
                          ? ` (range ${point.rank_low} to ${point.rank_high})`
                          : ''}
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

      <p className="fine insight-note">
        Each dot is a trust. The curve is the range expected from chance and overdispersion at
        that size. Dashed lines are the 2 SD and 3 SD limits. Dots outside are worth a look, not
        proof. Method: {funnel.estimators?.find((item) => item.key === estimator)?.label ?? estimator}{' '}
        (phi {phi.toFixed(2)}).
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
          <p className="label">Worth a look ({outside.length})</p>
          <ul>
            {outside.slice(0, 10).map((point) => (
              <li key={point.code}>
                <button type="button" className="insight-outside-row" onClick={() => onPick?.(point.code)}>
                  <span>{point.name}</span>
                  <span className="mono">
                    {formatFigure(point.value, funnel.unit)} ·{' '}
                    {bandFor(point, estimator)}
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

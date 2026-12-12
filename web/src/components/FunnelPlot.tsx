import { useMemo } from 'react';
import {
  CartesianGrid,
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
import { formatFigure } from '../lib/trusts';
import './InsightCharts.css';

type Props = {
  funnel: Funnel;
  highlight?: string | null;
  onPick?: (code: string) => void;
  height?: number;
};

const Z95 = 1.96;
const Z998 = 3.09;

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

function limitPoints(funnel: Funnel, z: number, direction: 1 | -1) {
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
    const raw = funnel.average + direction * z * spread(funnel.average, denominator, funnel.unit);
    const limit = funnel.unit === '%' ? Math.min(100, Math.max(0, raw)) : Math.max(0, raw);
    rows.push({ denominator: Math.round(denominator), limit });
  }
  return rows;
}

function tooltipText(point: FunnelPoint): string {
  if (point.outside === 2) return 'outside the 99.8% limit';
  if (point.outside === 1) return 'outside the 95% limit';
  return 'inside the limits';
}

export function FunnelPlot({ funnel, highlight, onPick, height = 300 }: Props) {
  const upper = useMemo(() => limitPoints(funnel, Z998, 1), [funnel]);
  const lower = useMemo(() => limitPoints(funnel, Z998, -1), [funnel]);
  const upper95 = useMemo(() => limitPoints(funnel, Z95, 1), [funnel]);
  const lower95 = useMemo(() => limitPoints(funnel, Z95, -1), [funnel]);

  if (funnel.points.length < 5) {
    return <p className="fine">Fewer than five trusts have a figure, so a funnel plot is not drawn.</p>;
  }

  const outside = funnel.points
    .filter((point) => point.outside > 0)
    .sort((a, b) => b.outside - a.outside || b.value - a.value);

  const dot = (props: { cx?: number; cy?: number; payload?: FunnelPoint }) => {
    const { cx, cy, payload } = props;
    if (cx === undefined || cy === undefined || !payload) return <g />;
    const isHighlight = highlight === payload.code;
    const fill = payload.outside === 2 ? '#8a2b3c' : payload.outside === 1 ? '#b07a2a' : '#9a9c93';
    return (
      <circle
        cx={cx}
        cy={cy}
        r={isHighlight ? 6 : payload.outside > 0 ? 4 : 2.6}
        fill={isHighlight ? '#8a2b3c' : fill}
        fillOpacity={isHighlight ? 1 : 0.85}
        stroke={isHighlight ? '#f4efe3' : 'none'}
        strokeWidth={1.4}
        className={`insight-dot insight-dot-${payload.outside}`}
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
            <CartesianGrid stroke="rgba(26,28,27,0.10)" vertical={false} />
            <XAxis
              dataKey="denominator"
              type="number"
              scale="log"
              domain={['auto', 'auto']}
              allowDataOverflow
              tickLine={false}
              axisLine={false}
              tick={{ fontSize: 10, fill: '#7d7f75' }}
              tickFormatter={(value: number) => new Intl.NumberFormat('en-GB').format(Math.round(value))}
              label={{
                value: funnel.denominator_label,
                position: 'insideBottom',
                offset: -2,
                fontSize: 10,
                fill: '#7d7f75',
              }}
            />
            <YAxis
              width={56}
              tickLine={false}
              axisLine={false}
              tick={{ fontSize: 10, fill: '#7d7f75' }}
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
                      {tooltipText(point)}
                    </p>
                  </div>
                );
              }}
            />
            <ReferenceLine
              y={funnel.average}
              stroke="rgba(26,28,27,0.55)"
              strokeWidth={1}
              label={{
                value: 'national average',
                position: 'insideTopLeft',
                fontSize: 10,
                fill: '#7d7f75',
              }}
            />
            <Line
              data={upper}
              dataKey="limit"
              type="monotone"
              dot={false}
              stroke="#8a2b3c"
              strokeDasharray="3 4"
              strokeWidth={1}
              isAnimationActive={false}
              name="99.8% limit"
            />
            <Line
              data={lower}
              dataKey="limit"
              type="monotone"
              dot={false}
              stroke="#8a2b3c"
              strokeDasharray="3 4"
              strokeWidth={1}
              isAnimationActive={false}
              name="99.8% limit"
            />
            <Line
              data={upper95}
              dataKey="limit"
              type="monotone"
              dot={false}
              stroke="rgba(26,28,27,0.5)"
              strokeDasharray="2 4"
              strokeWidth={1}
              isAnimationActive={false}
              name="95% limit"
            />
            <Line
              data={lower95}
              dataKey="limit"
              type="monotone"
              dot={false}
              stroke="rgba(26,28,27,0.5)"
              strokeDasharray="2 4"
              strokeWidth={1}
              isAnimationActive={false}
              name="95% limit"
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
        Each dot is a trust. The curve is the range you would expect from chance alone at that
        size. Dots outside are worth a look, not proof.
      </p>
      <p className="fine insight-key">
        <span className="insight-key-dot insight-dot-0" aria-hidden="true" /> inside the limits ·{' '}
        <span className="insight-key-dot insight-dot-1" aria-hidden="true" /> outside 95% ·{' '}
        <span className="insight-key-dot insight-dot-2" aria-hidden="true" /> outside 99.8%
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
                    {point.outside === 2 ? '99.8%' : '95%'}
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

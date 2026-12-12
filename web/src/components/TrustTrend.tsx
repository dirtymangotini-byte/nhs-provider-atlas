import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { TrustPoint } from '../api/types';
import { CHART } from '../lib/chartColors';
import { formatFigure, periodLabel } from '../lib/trusts';

type Props = {
  values: TrustPoint[];
  unit: string;
  label: string;
};

/** One line for one measure at one trust, over every month held. */
export function TrustTrend({ values, unit, label }: Props) {
  if (values.length < 2) {
    return <p className="fine">Only one month is held, so there is no line to draw.</p>;
  }

  const data = values.map(([period, value]) => ({ period, value }));

  return (
    <div className="trust-trend">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid stroke={CHART.grid} vertical={false} />
          <XAxis
            dataKey="period"
            tickFormatter={periodLabel}
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 10, fill: CHART.axis }}
            minTickGap={24}
          />
          <YAxis
            width={54}
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 10, fill: CHART.axis }}
            domain={['auto', 'auto']}
            tickFormatter={(value: number) => formatFigure(value, unit)}
          />
          <Tooltip
            formatter={(value: number) => [formatFigure(value, unit), label]}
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
    </div>
  );
}

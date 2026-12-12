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
            width={54}
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 10, fill: '#7d7f75' }}
            domain={['auto', 'auto']}
            tickFormatter={(value: number) => formatFigure(value, unit)}
          />
          <Tooltip
            formatter={(value: number) => [formatFigure(value, unit), label]}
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
    </div>
  );
}

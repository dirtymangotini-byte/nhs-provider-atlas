import { useMemo } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { Spc } from '../api/types';
import { formatFigure, periodLabel } from '../lib/trusts';
import './InsightCharts.css';

type Props = {
  spc: Spc;
  unit: string;
  label: string;
  height?: number;
};

const FLAG_WORDS: Record<string, string> = {
  beyond: 'outside the control limits',
  shift: 'a run on one side of the average',
  trend: 'a run of rises or falls',
  two_of_three: 'two of three points well beyond the average',
};

export function SpcChart({ spc, unit, label, height = 220 }: Props) {
  const data = useMemo(
    () =>
      spc.points.map((point) => ({
        period: point.period,
        value: point.value,
        flags: point.flags,
      })),
    [spc.points],
  );

  if (spc.points.length < 2) {
    return <p className="fine">Only one month is held, so there is no line to draw.</p>;
  }

  const target = spc.target;

  const dot = (props: { cx?: number; cy?: number; payload?: { flags?: string[] } }) => {
    const { cx, cy, payload } = props;
    if (cx === undefined || cy === undefined) return <g />;
    const flags = payload?.flags ?? [];
    if (flags.includes('beyond')) {
      return <circle cx={cx} cy={cy} r={3.6} fill="#8a2b3c" stroke="#f4efe3" strokeWidth={1} />;
    }
    if (flags.length > 0) {
      return <circle cx={cx} cy={cy} r={3.4} fill="none" stroke="#1f6f6b" strokeWidth={1.6} />;
    }
    return <g />;
  };

  return (
    <div className="insight-spc">
      <div className="insight-chart" style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart
            data={data}
            margin={{ top: 14, right: 12, bottom: 0, left: 0 }}
            role="img"
            aria-label={`${label} control chart`}
          >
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
              content={({ active, payload, label: when }) => {
                if (!active || !payload || payload.length === 0) return null;
                const point = payload[0].payload as { value: number; flags: string[] };
                const words = (point.flags ?? []).map((flag) => FLAG_WORDS[flag] ?? flag);
                return (
                  <div className="insight-tooltip">
                    <p className="insight-tooltip-head">{periodLabel(String(when))}</p>
                    <p>{formatFigure(point.value, unit)}</p>
                    {words.length > 0 && <p className="fine">{words.join('; ')}</p>}
                  </div>
                );
              }}
            />
            <ReferenceLine
              y={spc.centre}
              stroke="rgba(26,28,27,0.55)"
              strokeWidth={1}
              label={{ value: 'mean', position: 'insideTopRight', fontSize: 10, fill: '#7d7f75' }}
            />
            <ReferenceLine
              y={spc.ucl}
              stroke="rgba(26,28,27,0.55)"
              strokeDasharray="4 4"
              ifOverflow="extendDomain"
              label={{ value: 'upper limit', position: 'insideTopRight', fontSize: 10, fill: '#7d7f75' }}
            />
            <ReferenceLine
              y={spc.lcl}
              stroke="rgba(26,28,27,0.55)"
              strokeDasharray="4 4"
              ifOverflow="extendDomain"
              label={{ value: 'lower limit', position: 'insideBottomRight', fontSize: 10, fill: '#7d7f75' }}
            />
            {target !== null && (
              <ReferenceLine
                y={target}
                stroke="#1f6f6b"
                strokeDasharray="2 3"
                ifOverflow="extendDomain"
                label={{
                  value: `standard ${formatFigure(target, unit)}`,
                  position: 'insideBottomLeft',
                  fontSize: 10,
                  fill: '#1f6f6b',
                }}
              />
            )}
            <Line
              type="monotone"
              dataKey="value"
              stroke="#8a2b3c"
              strokeWidth={1.6}
              dot={dot}
              activeDot={{ r: 3 }}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>

      <p className="fine insight-note">
        Centre line is the average. Limits show the range of normal month-to-month variation: a
        point outside is a real change, not noise.
      </p>
      {target !== null && (
        <p className="fine insight-target">
          The dotted teal line is the {formatFigure(target, unit)} standard.
        </p>
      )}

      {spc.flags.length > 0 && (
        <ul className="insight-flags">
          {spc.flags.map((flag) => (
            <li key={`${flag.period}-${flag.kind}`}>
              <span className={`insight-mark insight-mark-${flag.kind}`} aria-hidden="true" />
              <strong>{periodLabel(flag.period)}:</strong> {flag.text}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

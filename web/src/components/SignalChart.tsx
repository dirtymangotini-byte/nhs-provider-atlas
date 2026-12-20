import { useMemo } from 'react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { SignalMeasure } from '../api/types';
import { CHART } from '../lib/chartColors';
import { CsvButton } from './CsvButton';
import { formatFigure, periodLabel } from '../lib/trusts';
import './InsightCharts.css';

type RuleKey = 'mdc' | 'anhoj' | 'ihi';

type Props = {
  chart: SignalMeasure;
  method: RuleKey;
  height?: number;
};

const FLAG_WORDS: Record<string, string> = {
  beyond: 'outside the control limits',
  shift: 'a run on one side of the average',
  trend: 'a run of rises or falls',
  rule: 'a zone rule',
  run: 'a long run',
  crossing: 'too few crossings of the average',
};

export function SignalChart({ chart, method, height = 250 }: Props) {
  const active = chart.methods[method];
  const data = useMemo(() => {
    if (!active) return [];
    return chart.points.map((point, index) => {
      const limit = active.limits[index];
      const flags = active.flags.filter((flag) => flag.index === index);
      return {
        period: point.period,
        value: point.value,
        band: limit ? ([limit.lcl, limit.ucl] as [number, number]) : undefined,
        flags: flags.map((flag) => flag.text),
      };
    });
  }, [chart.points, active]);

  if (!chart.available || !active) {
    return (
      <p className="fine signal-unavailable">
        {chart.why_not ?? 'No chart can be drawn for this measure.'}
      </p>
    );
  }

  const dot = (props: { cx?: number; cy?: number; payload?: { flags?: string[] } }) => {
    const { cx, cy, payload } = props;
    if (cx === undefined || cy === undefined) return <g />;
    const flagged = (payload?.flags ?? []).length > 0;
    if (!flagged) return <g />;
    return (
      <circle
        cx={cx}
        cy={cy}
        r={4}
        fill={CHART.signal}
        stroke={CHART.paper}
        strokeWidth={1.2}
      />
    );
  };

  const first = chart.points[0];
  const last = chart.points[chart.points.length - 1];

  return (
    <div className="signal-chart">
      <div className="insight-chart" style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart
            data={data}
            margin={{ top: 16, right: 12, bottom: 0, left: 0 }}
            role="img"
            aria-label={`${chart.label} signal chart`}
          >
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
              width={56}
              tickLine={false}
              axisLine={false}
              tick={{ fontSize: 10, fill: CHART.axis }}
              domain={['auto', 'auto']}
              tickFormatter={(value: number) => formatFigure(value, chart.unit)}
            />
            <Tooltip
              content={({ active: isActive, payload, label }) => {
                if (!isActive || !payload || payload.length === 0) return null;
                const row = payload[0].payload as { value: number; flags: string[] };
                return (
                  <div className="insight-tooltip">
                    <p className="insight-tooltip-head">{periodLabel(String(label))}</p>
                    <p>{formatFigure(row.value, chart.unit)}</p>
                    {row.flags.length > 0 ? (
                      <p className="fine">{row.flags.join('; ')}</p>
                    ) : (
                      <p className="fine">inside the limits</p>
                    )}
                  </div>
                );
              }}
            />
            <Area
              dataKey="band"
              stroke="none"
              fill={CHART.accent}
              fillOpacity={0.08}
              isAnimationActive={false}
              connectNulls={false}
            />
            <Line
              type="monotone"
              dataKey="value"
              stroke={CHART.accent}
              strokeWidth={1.8}
              dot={dot}
              activeDot={{ r: 3 }}
              isAnimationActive={false}
            />
            <ReferenceLine
              y={active.centre}
              stroke={CHART.axis}
              strokeWidth={1}
              label={{
                value: 'average',
                position: 'insideTopRight',
                fontSize: 10,
                fill: CHART.axis,
              }}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      <p className="fine signal-chart-note">
        Shaded band: the {chart.method_label ?? 'control chart'} limits for each month. A dot is a
        flagged month. The average is a straight line.
      </p>
      <p className="fine signal-chart-range">
        {periodLabel(first.period)} to {periodLabel(last.period)} · {chart.points.length} published
        months
        {chart.method === 'laney_p' || chart.method === 'laney_u'
          ? ` · Sigma Z ${active.sigma_z.toFixed(2)} (${active.screened} moving range(s) screened)`
          : ''}
      </p>
      {active.flags.length > 0 && (
        <ul className="insight-flags">
          {active.flags.map((flag) => (
            <li key={`${flag.period}-${flag.kind}-${flag.index}`}>
              <span className={`insight-mark insight-mark-${flag.kind}`} aria-hidden="true" />
              <strong>{periodLabel(flag.period)}:</strong> {FLAG_WORDS[flag.kind] ?? flag.text}
            </li>
          ))}
        </ul>
      )}
      <div className="csv-action">
        <CsvButton
          filename={`signal-${chart.key}-${method}`}
          headers={['Month', chart.label, 'Centre', 'Lower limit', 'Upper limit', 'Flags']}
          rows={data.map((row, index) => [
            periodLabel(row.period),
            formatFigure(row.value, chart.unit),
            formatFigure(active.centre, chart.unit),
            row.band ? formatFigure(row.band[0], chart.unit) : '',
            row.band ? formatFigure(row.band[1], chart.unit) : '',
            active.flags.filter((flag) => flag.index === index).map((flag) => flag.text).join('; '),
          ])}
          meta={{
            source: 'NHS England statistics (series named on the page)',
            period: `${periodLabel(first.period)} to ${periodLabel(last.period)}`,
            note: `Rule set: ${method}. ${chart.note ?? chart.caveat ?? ''}`.trim(),
          }}
        />
      </div>
    </div>
  );
}

export type { RuleKey };

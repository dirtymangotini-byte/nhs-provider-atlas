import { useEffect, useMemo, useRef } from 'react';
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
import type { Forecast, Spc } from '../api/types';
import { CHART } from '../lib/chartColors';
import { formatFigure, periodLabel, periodRangeLabel } from '../lib/trusts';
import { CsvButton } from './CsvButton';
import './InsightCharts.css';

type Props = {
  spc: Spc;
  unit: string;
  label: string;
  height?: number;
  forecast?: Forecast | null;
  source?: string;
};

const FLAG_WORDS: Record<string, string> = {
  beyond: 'outside the control limits',
  shift: 'a run on one side of the average',
  trend: 'a run of rises or falls',
  two_of_three: 'two of three points well beyond the average',
};

type Row = {
  period: string;
  value: number | null;
  projection: number | null;
  band?: [number, number];
  low?: number | null;
  high?: number | null;
  flags: string[];
};

export function SpcChart({ spc, unit, label, height = 220, forecast = null, source }: Props) {
  const chartRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      chartRef.current
        ?.querySelectorAll<SVGElement>('svg.recharts-surface')
        .forEach((svg) => svg.setAttribute('aria-label', `${label} control chart`));
    }, 0);
    return () => window.clearTimeout(timer);
  }, [label, spc.points]);

  const data = useMemo<Row[]>(() => {
    const history: Row[] = spc.points.map((point) => ({
      period: point.period,
      value: point.value,
      projection: null,
      flags: point.flags,
    }));
    if (!forecast) return history;
    return [
      ...history,
      ...forecast.points.map((point) => ({
        period: point.period,
        value: null,
        projection: point.value,
        band:
          point.low !== null && point.high !== null
            ? ([point.low, point.high] as [number, number])
            : undefined,
        low: point.low,
        high: point.high,
        flags: [],
      })),
    ];
  }, [spc.points, forecast]);

  if (spc.points.length < 2) {
    return <p className="fine">Only one month is held, so there is no line to draw.</p>;
  }

  const target = spc.target;

  const dot = (props: { cx?: number; cy?: number; payload?: { flags?: string[] } }) => {
    const { cx, cy, payload } = props;
    if (cx === undefined || cy === undefined) return <g />;
    const flags = payload?.flags ?? [];
    if (flags.includes('beyond')) {
      return <circle cx={cx} cy={cy} r={3.6} fill={CHART.signal} stroke={CHART.paper} strokeWidth={1} />;
    }
    if (flags.length > 0) {
      return <circle cx={cx} cy={cy} r={3.4} fill="none" stroke={CHART.accent} strokeWidth={1.6} />;
    }
    return <g />;
  };

  return (
    <div className="insight-spc" ref={chartRef}>
      <div className="insight-chart" style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart
            data={data}
            margin={{ top: 14, right: 12, bottom: 0, left: 0 }}
            role="img"
            aria-label={`${label} control chart`}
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
              width={54}
              tickLine={false}
              axisLine={false}
              tick={{ fontSize: 10, fill: CHART.axis }}
              domain={['auto', 'auto']}
              tickFormatter={(value: number) => formatFigure(value, unit)}
            />
            <Tooltip
              content={({ active, payload, label: when }) => {
                if (!active || !payload || payload.length === 0) return null;
                const point = payload[0].payload as Row;
                const words = (point.flags ?? []).map((flag) => FLAG_WORDS[flag] ?? flag);
                const shown = point.value ?? point.projection;
                if (shown === null || shown === undefined) return null;
                return (
                  <div className="insight-tooltip">
                    <p className="insight-tooltip-head">
                      {periodLabel(String(when))}
                      {point.projection !== null ? ' · projection' : ''}
                    </p>
                    <p>{formatFigure(shown, unit)}</p>
                    {point.projection !== null && (
                      <p className="fine">Naive projection, not a prediction.</p>
                    )}
                    {words.length > 0 && <p className="fine">{words.join('; ')}</p>}
                  </div>
                );
              }}
            />
            {forecast && (
              <Area
                dataKey="band"
                stroke="none"
                fill={CHART.accent}
                fillOpacity={0.08}
                isAnimationActive={false}
                connectNulls={false}
              />
            )}
            <ReferenceLine
              y={spc.centre}
              stroke={CHART.axis}
              strokeWidth={1}
              label={{ value: 'mean', position: 'insideTopRight', fontSize: 10, fill: CHART.axis }}
            />
            <ReferenceLine
              y={spc.ucl}
              stroke={CHART.axis}
              strokeDasharray="4 4"
              ifOverflow="extendDomain"
              label={{ value: 'upper limit', position: 'insideTopRight', fontSize: 10, fill: CHART.axis }}
            />
            <ReferenceLine
              y={spc.lcl}
              stroke={CHART.axis}
              strokeDasharray="4 4"
              ifOverflow="extendDomain"
              label={{ value: 'lower limit', position: 'insideBottomRight', fontSize: 10, fill: CHART.axis }}
            />
            {target !== null && (
              <ReferenceLine
                y={target}
                stroke={CHART.strong}
                strokeDasharray="2 3"
                ifOverflow="extendDomain"
                label={{
                  value: `standard ${formatFigure(target, unit)}`,
                  position: 'insideBottomLeft',
                  fontSize: 10,
                  fill: CHART.strong,
                }}
              />
            )}
            <Line
              type="monotone"
              dataKey="value"
              stroke={CHART.accent}
              strokeWidth={1.8}
              dot={dot}
              activeDot={{ r: 3 }}
              isAnimationActive={false}
            />
            {forecast && (
              <>
                <Line
                  type="monotone"
                  dataKey="projection"
                  stroke={CHART.strong}
                  strokeWidth={1.4}
                  strokeDasharray="5 4"
                  dot={false}
                  isAnimationActive={false}
                  connectNulls
                />
                <Line
                  type="monotone"
                  dataKey="low"
                  stroke={CHART.soft}
                  strokeDasharray="2 3"
                  strokeWidth={1}
                  dot={false}
                  isAnimationActive={false}
                  connectNulls
                />
                <Line
                  type="monotone"
                  dataKey="high"
                  stroke={CHART.soft}
                  strokeDasharray="2 3"
                  strokeWidth={1}
                  dot={false}
                  isAnimationActive={false}
                  connectNulls
                />
              </>
            )}
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      <p className="fine insight-note">
        Centre line is the average. Limits show the range of normal month-to-month variation: a
        point outside is a real change, not noise. This is an XmR chart (an average-and-moving-range
        chart): it compares each month with the average month-to-month change.
      </p>
      <div className="csv-action">
        <CsvButton
          filename={`${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${spc.points[0]?.period ?? 'series'}`}
          headers={['Month', 'Value', 'Flag']}
          rows={data.map((row) => [
            periodLabel(row.period),
            formatFigure(row.value ?? row.projection, unit),
            row.flags.length ? row.flags.map((flag) => FLAG_WORDS[flag] ?? flag).join('; ') : 'None',
          ])}
          meta={{
            source: source ?? 'NHS England statistics',
            period: periodRangeLabel(spc.points[0]?.period ?? null, spc.points[spc.points.length - 1]?.period ?? null),
            note: 'Values exactly as shown on the chart. Centre line and limits use the atlas XmR statistical process control method.',
          }}
        />
      </div>
      {target !== null && (
        <p className="fine insight-target">
          The dotted teal line is the {formatFigure(target, unit)} standard.
        </p>
      )}
      {forecast && (
        <p className="fine insight-projection">
          Dashed line: our naive projection — the last three months averaged forward. Shaded band:
          last year&apos;s values for the same months. This is not a prediction.
        </p>
      )}

      <details className="insight-data-table">
        <summary>Data table: {label}</summary>
        <div className="table-wrap" tabIndex={0}>
          <table className="results-table">
            <caption className="fine">
              {label}. Source: NHS England statistics. Unit: {unit}.
            </caption>
            <thead>
              <tr>
                <th scope="col">Month</th>
                <th scope="col">Value</th>
                <th scope="col">Flag</th>
              </tr>
            </thead>
            <tbody>
              {data.map((row) => (
                <tr key={row.period}>
                  <td>{periodLabel(row.period)}</td>
                  <td>{formatFigure(row.value ?? row.projection, unit)}</td>
                  <td>{row.flags.length ? row.flags.join(', ') : 'None'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>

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

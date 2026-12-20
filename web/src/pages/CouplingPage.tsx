import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import {
  CartesianGrid,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { fetchCoupling } from '../api/client';
import type { CouplingLag, CouplingPair, CouplingPoint } from '../api/types';
import { CsvButton } from '../components/CsvButton';
import { DiagnosticStepper } from '../components/DiagnosticStepper';
import { PageBriefing } from '../components/PageBriefing';
import { CHART } from '../lib/chartColors';
import { formatFigure, periodLabel } from '../lib/trusts';
import './CouplingPage.css';

function strength(r: number | null): string {
  if (r === null) return 'not available';
  const size = Math.abs(r);
  if (size >= 0.6) return 'strong';
  if (size >= 0.3) return 'moderate';
  return 'weak';
}

function lagLabel(lag: number): string {
  return lag === 0 ? 'Same month' : `${lag} month${lag === 1 ? '' : 's'} later`;
}

function axisFigure(value: number, unit: string): string {
  if (unit === '%') return `${Math.round(value)}%`;
  if (unit === 'per 1,000') return value.toFixed(1);
  if (Math.abs(value) >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}m`;
  if (Math.abs(value) >= 1_000) return `${Math.round(value / 1_000)}k`;
  return new Intl.NumberFormat('en-GB').format(Math.round(value));
}

function Dot(props: { cx?: number; cy?: number; payload?: CouplingPoint }) {
  const { cx, cy, payload } = props;
  if (cx === undefined || cy === undefined || !payload) return <g />;
  return (
    <circle
      cx={cx}
      cy={cy}
      r={3.2}
      fill={CHART.accent}
      fillOpacity={0.72}
      stroke={CHART.paper}
      strokeWidth={1}
    />
  );
}

function tooltip(
  active: boolean | undefined,
  payload: { payload?: CouplingPoint }[] | undefined,
  pair: CouplingPair,
) {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0]?.payload;
  if (!point) return null;
  return (
    <div className="coupling-tooltip">
      <p className="coupling-tooltip-head">{point.name}</p>
      <p>
        {pair.x_label}: {formatFigure(point.x, pair.x_unit)}
      </p>
      <p>
        {pair.y_label}: {formatFigure(point.y, pair.y_unit)}
      </p>
    </div>
  );
}

function PairCard({ pair }: { pair: CouplingPair }) {
  const [lag, setLag] = useState(0);
  const selected: CouplingLag | undefined = pair.lags.find((item) => item.lag === lag);
  const shownLag = selected ?? pair.lags[0];

  return (
    <article className="coupling-pair" aria-label={pair.title}>
      <div className="coupling-head">
        <div>
          <p className="eyebrow">{pair.group}</p>
          <h3>{pair.title}</h3>
        </div>
        <span className={`coupling-chip${pair.withheld ? ' is-withheld' : ''}`}>
          {pair.withheld ? 'Withheld' : `r = ${shownLag.r ?? '—'}`}
        </span>
      </div>

      {pair.withheld ? (
        <div className="coupling-withheld">
          <p>{pair.withheld_reason}</p>
          <p className="fine">
            {pair.max_trusts} trusts share at least one month, across {pair.common_months} common
            months. No chart is drawn because the time overlap is too thin to read.
          </p>
        </div>
      ) : (
        <>
          <div className="coupling-controls">
            <span className="label">Lag</span>
            <div className="coupling-lag-buttons" role="group" aria-label={`Lag for ${pair.title}`}>
              {pair.lags.map((item) => (
                <button
                  key={item.lag}
                  type="button"
                  className={item.lag === lag ? 'is-active' : ''}
                  aria-pressed={item.lag === lag}
                  onClick={() => setLag(item.lag)}
                >
                  {item.lag === 0 ? '0' : `+${item.lag}`}
                  <span>{item.lag === 0 ? 'same month' : 'months'}</span>
                </button>
              ))}
            </div>
            <span className="fine">{lagLabel(lag)}</span>
          </div>

          {shownLag.points.length > 0 ? (
            <>
              <div className="coupling-axis-note">
                <span><b>x</b> {pair.x_label} ({pair.x_unit})</span>
                <span><b>y</b> {pair.y_label} ({pair.y_unit})</span>
              </div>
              <div className="coupling-chart" aria-hidden="true">
                <ResponsiveContainer width="100%" height={250}>
                  <ScatterChart margin={{ top: 4, right: 10, bottom: 4, left: 0 }}>
                    <CartesianGrid stroke={CHART.grid} strokeDasharray="2 4" />
                    <XAxis
                      type="number"
                      dataKey="x"
                      name={pair.x_label}
                      tickLine={false}
                      axisLine={false}
                      tick={{ fontSize: 10, fill: CHART.axis }}
                      tickCount={4}
                      minTickGap={18}
                      tickFormatter={(value: number) => axisFigure(value, pair.x_unit)}
                    />
                    <YAxis
                      type="number"
                      dataKey="y"
                      name={pair.y_label}
                      width={46}
                      tickLine={false}
                      axisLine={false}
                      tick={{ fontSize: 10, fill: CHART.axis }}
                      tickCount={4}
                      tickFormatter={(value: number) => axisFigure(value, pair.y_unit)}
                    />
                    <Tooltip content={({ active, payload }) => tooltip(active, payload as { payload?: CouplingPoint }[], pair)} />
                    <Scatter
                      data={shownLag.points}
                      dataKey="y"
                      shape={Dot}
                      isAnimationActive={false}
                    />
                  </ScatterChart>
                </ResponsiveContainer>
              </div>
              <div className="csv-action">
                <CsvButton
                  filename={`coupling-${pair.key}-lag-${lag}`}
                  headers={['Trust', pair.x_label, pair.y_label]}
                  rows={shownLag.points.map((point) => [point.name, point.x, point.y])}
                  meta={{
                    source: `${pair.x_source_label}; ${pair.y_source_label}`,
                    period: periodLabel(shownLag.period),
                    note: `One dot is one trust. Lag ${lag}. Pearson r = ${shownLag.r ?? 'not available'}. Unit: x ${pair.x_unit}, y ${pair.y_unit}.`,
                  }}
                />
              </div>

              <details className="coupling-data">
                <summary>Data table: {pair.title}, {lagLabel(lag)}</summary>
                <div className="table-wrap" tabIndex={0}>
                  <table className="results-table">
                    <caption className="fine">
                      One row per trust with both figures at this lag. A missing pair is not
                      filled.
                    </caption>
                    <thead>
                      <tr>
                        <th scope="col">Trust</th>
                        <th scope="col">{pair.x_label}</th>
                        <th scope="col">{pair.y_label}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {shownLag.points.map((point) => (
                        <tr key={point.code}>
                          <th scope="row">{point.name}</th>
                          <td>{formatFigure(point.x, pair.x_unit)}</td>
                          <td>{formatFigure(point.y, pair.y_unit)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>

              <div className="coupling-readout">
                <div>
                  <span className="label">Correlation</span>
                  <b>r = {shownLag.r ?? '—'}</b>
                  <span className="fine">{strength(shownLag.r)}</span>
                </div>
                <div>
                  <span className="label">Trusts</span>
                  <b>{shownLag.n}</b>
                  <span className="fine">one dot each</span>
                </div>
                <div>
                  <span className="label">Month</span>
                  <b>{periodLabel(shownLag.period)}</b>
                  <span className="fine">
                    {lag === 0
                      ? 'both figures'
                      : `${pair.y_label.toLowerCase()} in ${periodLabel(shownLag.outcome_period)}`}
                  </span>
                </div>
                <div>
                  <span className="label">Common months</span>
                  <b>{shownLag.common_months}</b>
                  <span className="fine">at this lag</span>
                </div>
              </div>
            </>
          ) : (
            <p className="coupling-empty">
              No month at this lag has at least 8 trusts with both figures. Choose another lag.
            </p>
          )}
        </>
      )}

      <aside className="coupling-caveat">
        <strong>Association only.</strong> A cross-section cannot say which way the effect runs.
        Elective backlog and emergency demand feed each other. This figure is association only.
      </aside>

      <p className="coupling-sources fine">
        <a href={pair.x_source} target="_blank" rel="noreferrer">
          {pair.x_source_label} ↗
        </a>{' '}
        ·{' '}
        <a href={pair.y_source} target="_blank" rel="noreferrer">
          {pair.y_source_label} ↗
        </a>
      </p>
    </article>
  );
}

export function CouplingPage() {
  const { data, isPending, isError } = useQuery({
    queryKey: ['coupling'],
    queryFn: fetchCoupling,
    staleTime: Infinity,
    retry: false,
  });

  const groups = useMemo(() => {
    const out = new Map<string, CouplingPair[]>();
    for (const pair of data?.pairs ?? []) {
      const rows = out.get(pair.group) ?? [];
      rows.push(pair);
      out.set(pair.group, rows);
    }
    return [...out.entries()];
  }, [data]);

  if (isPending) {
    return (
      <div className="container page">
        <p className="eyebrow">Coupling · are two measures linked?</p>
        <p className="lede">Loading the cross-sector pairs…</p>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="container page">
        <p className="eyebrow">Coupling · are two measures linked?</p>
        <h1 className="display">The coupling file is not in this build.</h1>
        <p className="lede">
          Generate it with{' '}
          <span className="mono">python scripts/export_coupling.py --public samples/public/data</span>.
        </p>
      </div>
    );
  }

  return (
    <div className="container page coupling-page">
      <header className="page-head">
        <p className="eyebrow">Diagnose · step 2 · Coupling</p>
        <h1 className="display">Are two measures linked? (Coupling)</h1>
        <p className="fine">Two signals, one month, no causal claim.</p>
        <p className="lede">
          Pair the monthly figures we already hold. A scatter is a cross-section of trusts. It can
          show that two things move together. It cannot show which one moves the other.
        </p>
      </header>

      <PageBriefing page="coupling" />

      <DiagnosticStepper current={2} />

      <section className="coupling-summary" aria-label="Coupling coverage">
        <div>
          <span className="coupling-total">{data.summary.pairs}</span>
          <span className="label">required pairs</span>
        </div>
        <div>
          <span className="coupling-total">{data.summary.shown}</span>
          <span className="label">shown with a chart</span>
        </div>
        <div>
          <span className="coupling-total is-signal">{data.summary.withheld}</span>
          <span className="label">withheld for thin overlap</span>
        </div>
        <div>
          <span className="coupling-total">{data.summary.trusts}</span>
          <span className="label">trusts in the universe</span>
        </div>
      </section>

      <p className="coupling-method">
        <strong>How to read a dot.</strong> One dot is one trust. The x and y figures come from the
        same trust. At lag 0 both are from the same month; at lag 1 to 3, y is taken that many
        months after x. Pearson&apos;s r is shown for the latest month with at least {data.min_trusts}{' '}
        trusts. No line is fitted, and no trend is drawn. A pair with fewer than{' '}
        {data.min_common_months} common months is withheld and its count is shown.
      </p>

      {data.lead_test && (
        <section className="coupling-lead" aria-label="Lagged lead test">
          <div className="chart-title">
            <h2 className="label">Does diagnostics lead the elective position?</h2>
            <span className="fine">Lags {data.lead_test.lags_tested.join(' and ')} months</span>
          </div>
          <p>{data.lead_test.question}</p>
          <div className="coupling-readout">
            <div>
              <span className="label">Result</span>
              <b>{data.lead_test.result}</b>
              <span className="fine">Median monthly cross-sectional r</span>
            </div>
            <div>
              <span className="label">Correction</span>
              <b>{data.lead_test.correction.method}</b>
              <span className="fine">
                {data.lead_test.correction.tests} tests · q ≤ {data.lead_test.correction.q_threshold}
              </span>
            </div>
          </div>
          <div className="table-wrap" tabIndex={0}>
            <table className="results-table">
              <thead>
                <tr>
                  <th scope="col">Lag</th>
                  <th scope="col">Median r</th>
                  <th scope="col">Range</th>
                  <th scope="col">Months</th>
                  <th scope="col">Median trusts</th>
                  <th scope="col">q</th>
                  <th scope="col">Survives</th>
                </tr>
              </thead>
              <tbody>
                {data.lead_test.tests.map((test) => (
                  <tr key={test.lag}>
                    <th scope="row">+{test.lag} months</th>
                    <td>{test.median_r === null ? '—' : test.median_r.toFixed(3)}</td>
                    <td>
                      {test.min_r === null || test.max_r === null
                        ? '—'
                        : `${test.min_r.toFixed(2)} to ${test.max_r.toFixed(2)}`}
                    </td>
                    <td>{test.months}</td>
                    <td>{test.median_trusts}</td>
                    <td>{test.q_value.toFixed(3)}</td>
                    <td>{test.survives ? 'Yes' : 'No'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="fine">{data.lead_test.method}</p>
          {!data.lead_test.clear && (
            <p className="coupling-method">
              <strong>No clear lead found.</strong> The data do not show the expected negative
              association after the correction. This does not prove that no lead exists; it says
              this build cannot show one.
            </p>
          )}
        </section>
      )}

      {groups.map(([group, pairs]) => (
        <section className="coupling-group" key={group} aria-label={group}>
          <div className="chart-title">
            <h2 className="label">{group}</h2>
            <span className="fine">
              {pairs.length} pair{pairs.length === 1 ? '' : 's'}
            </span>
          </div>
          <div className="coupling-list">
            {pairs.map((pair) => (
              <PairCard key={pair.key} pair={pair} />
            ))}
          </div>
        </section>
      ))}

      <section className="coupling-limits" aria-label="What the charts cannot say">
        <h2 className="label">The limit of a cross-section</h2>
        <p>
          A cross-section compares trusts at one point in time. It cannot say which way the effect
          runs. Elective backlog and emergency demand feed each other. A trust with a long waiting
          list may also have high emergency demand because both reflect the same capacity problem.
          The figure is association only.
        </p>
        <p>
          <strong>Ecological fallacy.</strong> {data.ecological_warning ??
            'A relationship between trust-level averages does not mean that an individual patient has the same risk.'}
        </p>
        <p className="fine">
          A withheld pair is not a finding. It means the public months do not overlap enough to
          draw a fair comparison. No value is interpolated to fill a missing month.
        </p>
      </section>

      <section className="coupling-sources" aria-label="Sources">
        <h2 className="label">Sources</h2>
        <p className="fine">
          The pairs use the committed trust-month files. No new data is inferred. Generated{' '}
          {data.generated}.
        </p>
        <p className="fine">
          <a href={data.sources.rtt} target="_blank" rel="noreferrer">
            RTT waiting times ↗
          </a>{' '}
          ·{' '}
          <a href={data.sources.diagnostics} target="_blank" rel="noreferrer">
            Diagnostics waiting times and activity ↗
          </a>{' '}
          ·{' '}
          <a href={data.sources.ae} target="_blank" rel="noreferrer">
            A&amp;E waiting times and activity ↗
          </a>{' '}
          ·{' '}
          <a href={data.sources.beds} target="_blank" rel="noreferrer">
            Bed availability and occupancy ↗
          </a>{' '}
          ·{' '}
          <a href={data.sources.discharge} target="_blank" rel="noreferrer">
            Discharge delays ↗
          </a>{' '}
          ·{' '}
          <a href={data.sources.community} target="_blank" rel="noreferrer">
            Community waiting lists ↗
          </a>{' '}
          ·{' '}
          <a href={data.sources.imaging} target="_blank" rel="noreferrer">
            Diagnostic imaging ↗
          </a>
        </p>
      </section>
    </div>
  );
}

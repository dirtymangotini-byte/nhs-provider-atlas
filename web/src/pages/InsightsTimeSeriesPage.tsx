import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { fetchManifest, fetchSiteIndex, fetchTrust } from '../api/client';
import type { TrustMeasure } from '../api/types';
import { InsightsMeasureSource, InsightsTrustSelect } from '../components/InsightsControls';
import { SpcChart } from '../components/SpcChart';
import { sourceMap } from '../lib/dataDoor';
import {
  chartStatus,
  flagTextByPeriod,
  formatInsightValue,
  type ChartStatus,
} from '../lib/insightsDoor';
import { periodLabel } from '../lib/trusts';

function measureStatuses(measures: TrustMeasure[]): Map<string, ChartStatus> {
  return new Map(measures.map((measure) => [measure.key, chartStatus(measure)]));
}

export function InsightsTimeSeriesPage() {
  const [params, setParams] = useSearchParams();
  const { data: index, isPending: indexPending, isError: indexError } = useQuery({
    queryKey: ['site-index'],
    queryFn: fetchSiteIndex,
    staleTime: Infinity,
  });
  const { data: manifest } = useQuery({
    queryKey: ['manifest'],
    queryFn: fetchManifest,
    staleTime: Infinity,
  });
  const trusts = index?.trusts ?? [];
  const requestedCode = (params.get('trust') ?? '').toUpperCase();
  const knownCode = trusts.some((trust) => trust.code === requestedCode);
  const code = knownCode
    ? requestedCode
    : trusts.find((trust) => trust.code === 'R0A')?.code ?? trusts[0]?.code ?? '';

  const {
    data: detail,
    isPending: detailPending,
    isError: detailError,
  } = useQuery({
    queryKey: ['trust', code],
    queryFn: () => fetchTrust(code),
    enabled: Boolean(code),
    staleTime: Infinity,
    retry: false,
  });

  const sources = useMemo(() => sourceMap(manifest), [manifest]);
  const measures = detail?.measures ?? [];
  const statuses = useMemo(() => measureStatuses(measures), [measures]);
  const chartable = measures.filter((measure) => statuses.get(measure.key)?.chartable);
  const requestedMeasure = params.get('measure');
  const selected =
    chartable.find((measure) => measure.key === requestedMeasure) ??
    chartable.find((measure) => measure.key === 'ae_4h') ??
    chartable[0] ??
    null;
  const selectedStatus = selected ? statuses.get(selected.key) : null;
  const spc = selected?.spc ?? null;
  const flagMap = useMemo(() => (spc ? flagTextByPeriod(spc) : new Map<string, string[]>()), [spc]);
  const orderedChartable = chartable;
  const orderedNonChartable = measures.filter((measure) => !statuses.get(measure.key)?.chartable);
  const orderedMeasures = [...orderedChartable, ...orderedNonChartable];

  function pickTrust(nextCode: string) {
    setParams({ trust: nextCode });
  }

  function pickMeasure(nextKey: string) {
    setParams({ trust: code, measure: nextKey });
  }

  return (
    <div className="insights-page">
      <header className="insights-hero">
        <p className="insights-eyebrow">Insights · Time series and SPC</p>
        <h1>Time series and SPC.</h1>
        <p className="insights-lede">
          Pick a trust and a measure with a real monthly series. The chart shows the run of values,
          the average, control limits and special-cause signals. The table below names which
          measures have enough points to chart, and where a meaningful-change flag cannot be
          computed.
        </p>
      </header>

      {indexPending && <p className="insights-panel">Loading the trust list…</p>}
      {indexError && (
        <section className="insights-panel">
          <h2>The index is not available.</h2>
          <p>The exported index file is missing from this build.</p>
        </section>
      )}

      {!indexPending && !indexError && trusts.length > 0 && (
        <section className="insights-panel" aria-label="Choose a trust and measure">
          <div className="insights-control-grid">
            <InsightsTrustSelect trusts={trusts} value={code} onChange={pickTrust} />
            <label className="insights-field" htmlFor="insights-spc-measure">
              <span>Measure</span>
              <select
                id="insights-spc-measure"
                value={selected?.key ?? ''}
                onChange={(event) => pickMeasure(event.target.value)}
                disabled={chartable.length === 0}
              >
                {chartable.length === 0 && <option value="">No chartable measure held</option>}
                {chartable.map((measure) => (
                  <option key={measure.key} value={measure.key}>
                    {measure.label} ({measure.unit})
                  </option>
                ))}
              </select>
            </label>
          </div>
          {detail && (
            <p className="insights-small">
              {chartable.length} of {measures.length} measures held for this trust have enough points
              for an XmR chart. The selected series runs for a real period; every value below keeps
              its month.
            </p>
          )}
        </section>
      )}

      {detailPending && code && (
        <section className="insights-panel">
          <p>Loading {code}…</p>
        </section>
      )}

      {detailError && (
        <section className="insights-panel">
          <h2>No trust record is held for {code}.</h2>
          <p>
            Return to the <Link to="/data/find">Data door search</Link> or choose another trust.
          </p>
        </section>
      )}

      {detail && (
        <>
          <section className="insights-section" aria-labelledby="spc-trust-heading">
            <div className="insights-section-head">
              <p className="insights-kicker">Trust</p>
              <h2 id="spc-trust-heading">{detail.name}</h2>
              <p className="insights-small">
                {detail.code} · {detail.provider_type_label ?? detail.provider_type ?? 'Trust'}
                {detail.region ? ` · ${detail.region}` : ''}
              </p>
            </div>

            {selected && spc ? (
              <>
                <div className="insights-chart-panel">
                  <div className="insights-chart-head">
                    <div>
                      <h3>{selected.label}</h3>
                      <p className="insights-small">
                        {periodLabel(spc.points[0]?.period)} to{' '}
                        {periodLabel(spc.points[spc.points.length - 1]?.period)} · unit: {selected.unit}
                      </p>
                    </div>
                    <div className="insights-latest">
                      <b>{formatInsightValue(spc.points[spc.points.length - 1]?.value, selected.unit)}</b>
                      <span>latest value</span>
                    </div>
                  </div>
                  <p className="insights-source">
                    Source:{' '}
                    <InsightsMeasureSource source={sources.get(selected.key)} />
                    {selectedStatus && (
                      <>
                        {' '}· {selectedStatus.points} monthly points, {selectedStatus.periodRange}
                      </>
                    )}
                  </p>
                  <div className="insights-fact-grid">
                    <div>
                      <span>Average (centre)</span>
                      <b>{formatInsightValue(spc.centre, selected.unit)}</b>
                      <small>mean of the monthly values</small>
                    </div>
                    <div>
                      <span>Upper control limit</span>
                      <b>{formatInsightValue(spc.ucl, selected.unit)}</b>
                      <small>average + 3 sigma</small>
                    </div>
                    <div>
                      <span>Lower control limit</span>
                      <b>{formatInsightValue(spc.lcl, selected.unit)}</b>
                      <small>average − 3 sigma</small>
                    </div>
                    <div>
                      <span>Sigma</span>
                      <b>{spc.sigma.toFixed(2)}</b>
                      <small>from month-to-month change</small>
                    </div>
                    <div>
                      <span>Target / standard</span>
                      <b>{spc.target !== null ? formatInsightValue(spc.target, selected.unit) : 'No standard held'}</b>
                      <small>{spc.target !== null ? 'published standard' : 'no target in this series'}</small>
                    </div>
                    <div>
                      <span>Points</span>
                      <b>{spc.points.length}</b>
                      <small>monthly points in the chart</small>
                    </div>
                  </div>
                  <div className="insights-chart-wrap">
                    <SpcChart
                      spc={spc}
                      unit={selected.unit}
                      label={selected.label}
                      height={240}
                    />
                  </div>
                </div>

                <div className="insights-grid">
                  <section className="insights-panel" aria-labelledby="spc-signals-heading">
                    <h2 id="spc-signals-heading">Special-cause signals</h2>
                    {spc.flags.length > 0 ? (
                      <ul className="insights-list">
                        {spc.flags.map((flag) => (
                          <li key={`${flag.period}-${flag.kind}`}>
                            <strong>{periodLabel(flag.period)}:</strong> {flag.text}.
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p>
                        No special-cause signal in this series with the rule below. Movement inside
                        the control limits is normal month-to-month variation.
                      </p>
                    )}
                    <p className="insights-small">
                      A signal is a question to check. It does not show what caused the change.
                    </p>
                  </section>

                  <section className="insights-panel" aria-labelledby="spc-rule-heading">
                    <h2 id="spc-rule-heading">Rule used</h2>
                    <p>{spc.method}</p>
                    <p className="insights-small">
                      A special-cause signal is any of:
                    </p>
                    <ul className="insights-list">
                      <li>one point above the upper limit or below the lower limit;</li>
                      <li>two of three consecutive points more than two sigma from the average on the same side;</li>
                      <li>seven consecutive points on the same side of the average;</li>
                      <li>seven consecutive points rising or falling.</li>
                    </ul>
                    <p className="insights-small">
                      The atlas also holds funnel plots with 95% and 99.8% thresholds for comparing
                      trusts in one month. That is a different chart and is not used here.
                    </p>
                  </section>
                </div>

                <div className="insights-section">
                  <h2>Run of values</h2>
                  <div className="insights-table-wrap" tabIndex={0} role="region" aria-label="Time series values table">
                    <table className="insights-table">
                      <caption>
                        {selected.label} for {detail.name}. Periods {periodLabel(spc.points[0]?.period)} to{' '}
                        {periodLabel(spc.points[spc.points.length - 1]?.period)}. Source:{' '}
                        {sources.get(selected.key)?.label ?? 'not stated in this build'}. Values are as
                        held in the exported XmR chart.
                      </caption>
                      <thead>
                        <tr>
                          <th scope="col">Month</th>
                          <th scope="col">Value ({selected.unit})</th>
                          <th scope="col">Special-cause signal</th>
                        </tr>
                      </thead>
                      <tbody>
                        {spc.points.map((point) => {
                          const flags = flagMap.get(point.period);
                          return (
                            <tr key={point.period}>
                              <th scope="row">
                                {periodLabel(point.period)}
                                <span className="insights-subline">{point.period}</span>
                              </th>
                              <td>{formatInsightValue(point.value, selected.unit)}</td>
                              <td>{flags && flags.length > 0 ? flags.join('; ') : 'None'}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            ) : (
              <section className="insights-panel insights-gap" aria-labelledby="spc-none-heading">
                <h2 id="spc-none-heading">No measure with enough points to chart.</h2>
                <p>
                  {detail.no_measures_note ??
                    'This trust holds no monthly measure with at least two differing values, so no XmR limits or meaningful-change flag can be computed. Choose another trust.'}
                </p>
                <p className="insights-small">
                  No value is filled in. The table below lists every measure held for this trust and
                  the reason it cannot be charted.
                </p>
              </section>
            )}
          </section>

          <section className="insights-section" aria-labelledby="spc-measures-heading">
            <div className="insights-section-head">
              <h2 id="spc-measures-heading">Which measures can be charted for this trust</h2>
              <p className="insights-note">
                {chartable.length} of {measures.length} measures have enough points for an XmR
                chart. {orderedNonChartable.length} do not, so no meaningful-change flag can be
                computed for them.
              </p>
            </div>
            {measures.length === 0 ? (
              <p className="insights-panel">
                No published measure is held for {detail.name}. Nothing is shown as zero.
              </p>
            ) : (
              <div className="insights-table-wrap" tabIndex={0} role="region" aria-label="Measures and chart status table">
                <table className="insights-table">
                  <caption>
                    Every measure held for {detail.name}. Months are held in the trust record; the
                    source for the selected chart is cited above, and every measure has a source in
                    the atlas manifest. A missing or short series is not filled.
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">Measure</th>
                      <th scope="col">Months held</th>
                      <th scope="col">Period held</th>
                      <th scope="col">Chart</th>
                      <th scope="col">Why / what is shown</th>
                    </tr>
                  </thead>
                  <tbody>
                    {orderedMeasures.map((measure) => {
                      const status = statuses.get(measure.key);
                      if (!status) return null;
                      return (
                        <tr key={measure.key}>
                          <th scope="row">{measure.label}</th>
                          <td>{status.points}</td>
                          <td>{status.periodRange}</td>
                          <td>
                            <span className={`insights-chip ${status.chartable ? 'is-good' : 'is-off'}`}>
                              {status.chartable ? 'Chart' : 'No chart'}
                            </span>
                          </td>
                          <td>{status.reason}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}

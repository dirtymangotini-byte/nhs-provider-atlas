import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { fetchEscalation } from '../api/client';
import type {
  EscalationDefinition,
  EscalationMedian,
  EscalationPayload,
  EscalationPoint,
  EscalationReview,
} from '../api/types';
import { DiagnosticStepper } from '../components/DiagnosticStepper';
import { formatFigure, periodLabel } from '../lib/trusts';
import './EscalationPage.css';

const STATUS_LABEL: Record<EscalationReview['status'], string> = {
  not_available: 'Not available',
  context: 'Context only',
  available: 'Held',
};

function signed(value: number | null): string {
  if (value === null || Number.isNaN(value)) return '—';
  return `${value > 0 ? '+' : ''}${new Intl.NumberFormat('en-GB').format(Math.round(value))}`;
}

function medianFor(
  median: EscalationMedian | null | undefined,
  unit: string,
): string {
  return median ? `${formatFigure(median.value, unit)} · ${median.n} trusts` : 'Not available';
}

function whatIf(outcome: number, driver: number, median: number | null): number | null {
  if (median === null || driver <= 0) return null;
  return (outcome * median) / driver;
}

function scenarioRows(
  point: EscalationPoint,
  medians: {
    england: EscalationMedian | null;
    region: EscalationMedian | null;
    icb: EscalationMedian | null;
  },
  unit: string,
) {
  const [, outcome, driver] = point;
  const rows = [
    {
      key: 'current',
      label: 'Current',
      detail: 'The published month',
      median: null as EscalationMedian | null,
      value: outcome,
    },
    {
      key: 'england',
      label: 'At England median',
      detail: 'All trusts with the driver in this month',
      median: medians.england,
      value: whatIf(outcome, driver, medians.england?.value ?? null),
    },
    {
      key: 'region',
      label: 'At regional median',
      detail: 'Trusts in the same region',
      median: medians.region,
      value: whatIf(outcome, driver, medians.region?.value ?? null),
    },
    {
      key: 'icb',
      label: 'At ICB median',
      detail: 'Trusts in the same ICB',
      median: medians.icb,
      value: whatIf(outcome, driver, medians.icb?.value ?? null),
    },
  ];
  return rows.map((row) => ({ ...row, unit }));
}

function reviewStatus(review: EscalationReview) {
  return <span className={`escalation-status is-${review.status}`}>{STATUS_LABEL[review.status]}</span>;
}

function outcomeRows(
  data: EscalationPayload,
  code: string,
  select: (outcome: string, period: string) => void,
) {
  return data.outcomes.map((definition) => {
    const row = data.trusts[code]?.outcomes[definition.key];
    const point = row?.points?.[row.points.length - 1];
    if (!point) {
      return (
        <tr key={definition.key}>
          <th scope="row">{definition.label}</th>
          <td>Not held</td>
          <td>—</td>
          <td>—</td>
          <td>—</td>
          <td>
            <button type="button" className="link-button" onClick={() => select(definition.key, '')}>
              Review
            </button>
          </td>
        </tr>
      );
    }
    const month = point[0];
    const tableMedian = data.medians[definition.driver]?.[month]?.england?.value ?? null;
    const predicted = whatIf(point[1], point[2], tableMedian);
    return (
      <tr key={definition.key}>
        <th scope="row">{definition.label}</th>
        <td>{periodLabel(month)}</td>
        <td className="num">{formatFigure(point[1], definition.unit)}</td>
        <td className="num">
          {tableMedian === null
            ? 'Not available'
            : formatFigure(tableMedian, definition.driver_unit)}
        </td>
        <td className="num">{formatFigure(predicted, definition.unit)}</td>
        <td>
          <button type="button" className="link-button" onClick={() => select(definition.key, month)}>
            Review
          </button>
        </td>
      </tr>
    );
  });
}

export function EscalationPage() {
  const [params, setParams] = useSearchParams();
  const { data, isPending, isError } = useQuery({
    queryKey: ['escalation'],
    queryFn: fetchEscalation,
    staleTime: Infinity,
    retry: false,
  });
  const wantedTrust = (params.get('trust') ?? data?.defaults.trust ?? '').toUpperCase();

  useEffect(() => {
    if (!data || !wantedTrust) return;
    if ((params.get('trust') ?? '').toUpperCase() === wantedTrust) return;
    const next = new URLSearchParams(params);
    next.set('trust', wantedTrust);
    setParams(next, { replace: true });
  }, [data, params, setParams, wantedTrust]);

  if (isPending) {
    return (
      <div className="container page">
        <p className="eyebrow">Escalation and corridor care</p>
        <p className="lede">Loading the arithmetic what-if…</p>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="container page">
        <p className="eyebrow">Escalation and corridor care</p>
        <h1 className="display">The escalation file is not in this build.</h1>
        <p className="lede">
          Generate it with{' '}
          <span className="mono">python scripts/export_escalation.py --public samples/public/data</span>.
        </p>
      </div>
    );
  }

  const code = (params.get('trust') ?? data.defaults.trust).toUpperCase();
  const trust = data.trusts[code];
  if (!trust) {
    return (
      <div className="container page">
        <p className="eyebrow">Escalation and corridor care</p>
        <h1 className="display">No trust with this code.</h1>
        <p className="lede">
          Open the <Link to="/escalation">default scenario</Link> or choose a trust from the list.
        </p>
      </div>
    );
  }

  const askedOutcome = params.get('outcome') ?? data.defaults.outcome;
  const definition: EscalationDefinition =
    data.outcomes.find((item) => item.key === askedOutcome) ?? data.outcomes[0];
  const outcome = trust.outcomes[definition.key];
  const point = outcome?.points.find((item) => item[0] === params.get('month')) ?? outcome?.points.at(-1);

  if (!outcome || !point) {
    return (
      <div className="container page">
        <p className="eyebrow">Escalation and corridor care</p>
        <h1 className="display">No common month for this row.</h1>
        <p className="lede">
          {trust.name} has no month with both the outcome and the driver. No value is interpolated.
        </p>
      </div>
    );
  }

  const month = point[0];
  const monthMedians = data.medians[outcome.driver]?.[month];
  const regionMedian = trust.region
    ? monthMedians?.regions?.[trust.region] ?? null
    : null;
  const icbMedian =
    trust.icb && trust.icb !== '__none__' ? monthMedians?.icbs?.[trust.icb] ?? null : null;
  const scenarios = scenarioRows(
    point,
    {
      england: monthMedians?.england ?? null,
      region: regionMedian,
      icb: icbMedian,
    },
    outcome.unit,
  );

  function choose(next: URLSearchParams) {
    setParams(next, { replace: true });
  }

  function setControl(key: 'trust' | 'outcome' | 'month', value: string) {
    const next = new URLSearchParams(params);
    next.set(key, value);
    if (key === 'trust') next.delete('month');
    if (key === 'outcome') next.delete('month');
    choose(next);
  }

  function review(outcomeKey: string, period: string) {
    const next = new URLSearchParams(params);
    next.set('outcome', outcomeKey);
    if (period) next.set('month', period);
    else next.delete('month');
    choose(next);
  }

  return (
    <div className="container page escalation-page">
      <header className="page-head">
        <p className="eyebrow">Simulate · step 4 · Escalation and corridor care</p>
        <h1 className="display">What happens if? (Simulate)</h1>
        <p className="fine">An arithmetic what-if, then a clinician&apos;s questions.</p>
        <p className="lede">
          This page moves one driver to a median and holds the trust&apos;s current ratio fixed. It
          is arithmetic, not a forecast. The clinical checks and causal limits stay on the page.
        </p>
      </header>

      <DiagnosticStepper current={4} />

      <section className="escalation-controls" aria-label="Choose a trust, measure and month">
        <label className="field">
          <span>Trust</span>
          <select value={code} onChange={(event) => setControl('trust', event.target.value)}>
            {Object.values(data.trusts)
              .sort((a, b) => a.name.localeCompare(b.name))
              .map((item) => (
                <option key={item.code} value={item.code}>
                  {item.name}
                </option>
              ))}
          </select>
        </label>
        <label className="field">
          <span>Measure</span>
          <select
            value={definition.key}
            onChange={(event) => setControl('outcome', event.target.value)}
          >
            {data.outcomes.map((item) => (
              <option key={item.key} value={item.key}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Month</span>
          <select value={month} onChange={(event) => setControl('month', event.target.value)}>
            {[...outcome.points].reverse().map((item) => (
              <option key={item[0]} value={item[0]}>
                {periodLabel(item[0])}
              </option>
            ))}
          </select>
        </label>
      </section>

      {trust.indicators && (
        <section className="escalation-indicators" aria-label="Indicator coverage">
          <div className="chart-title">
            <h2 className="label">Indicators measured for this trust</h2>
            <span className="fine">
              {trust.indicators.measured} of {trust.indicators.total}
            </span>
          </div>
          <p>
            <b>{trust.indicators.measured} of {trust.indicators.total}</b> indicators have a
            charted latest point for this trust. {trust.indicators.missing} are missing and named
            as missing in the signal files. No missing indicator is filled.
          </p>
          {data.indicator_coverage && <p className="fine">{data.indicator_coverage.note}</p>}
        </section>
      )}

      {data.multiple_testing && (
        <section className="escalation-indicators" aria-label="Multiple testing correction">
          <div className="chart-title">
            <h2 className="label">Flags before and after correction</h2>
            <span className="fine">Benjamini-Hochberg · q ≤ {data.multiple_testing.q_threshold}</span>
          </div>
          <div className="escalation-scenarios">
            <article className="escalation-scenario">
              <span className="label">Tests</span>
              <b>{data.multiple_testing.tests}</b>
              <span className="fine">trust-measure latest points</span>
            </article>
            <article className="escalation-scenario">
              <span className="label">Flags before</span>
              <b>{data.multiple_testing.uncorrected_flags}</b>
              <span className="fine">uncorrected</span>
            </article>
            <article className="escalation-scenario">
              <span className="label">Flags that survive</span>
              <b>{data.multiple_testing.corrected_flags}</b>
              <span className="fine">after correction</span>
            </article>
            <article className="escalation-scenario">
              <span className="label">Flags lost</span>
              <b>{data.multiple_testing.lost_flags}</b>
              <span className="fine">not a corrected flag</span>
            </article>
          </div>
          <p className="fine">{data.multiple_testing.description}</p>
        </section>
      )}

      {data.ceiling_warnings && data.ceiling_warnings.length > 0 && (
        <section className="escalation-indicators" aria-label="Ceiling warnings">
          <div className="chart-title">
            <h2 className="label">Indicators at or near a ceiling</h2>
            <span className="fine">They cannot separate trusts</span>
          </div>
          <ul className="escalation-ceiling-list">
            {data.ceiling_warnings.map((warning) => (
              <li key={warning.key}>
                <b>{warning.label}</b>: {warning.pass_share === null
                  ? 'not available'
                  : `${Math.round(warning.pass_share * 100)}%`} of {warning.n} measured trusts
                meet the standard. {warning.warning}
              </li>
            ))}
          </ul>
          {data.ceiling_test && <p className="fine">{data.ceiling_test}</p>}
        </section>
      )}

      {data.ceiling_warnings && data.ceiling_warnings.length === 0 && data.ceiling_test && (
        <section className="escalation-indicators" aria-label="Ceiling check">
          <h2 className="label">Ceiling check</h2>
          <p>No measured indicator is at or near its ceiling in this build. {data.ceiling_test}</p>
        </section>
      )}

      <section className="escalation-panel" aria-label="Arithmetic what-if">
        <div className="chart-title">
          <h2 className="label">The what-if</h2>
          <span className="escalation-chip">Arithmetic, not a forecast</span>
        </div>
        <p className="escalation-trustline">
          <b>{trust.name}</b> · {periodLabel(month)} · {outcome.label}
        </p>
        <p className="escalation-formula">{data.formula}</p>
        <p className="fine">
          Driver: {outcome.driver_label} ({outcome.driver_unit}). Current driver:{' '}
          <b>{formatFigure(point[2], outcome.driver_unit)}</b>. The ratio is held fixed for every
          scenario.
        </p>

        <div className="escalation-scenarios">
          {scenarios.map((scenario) => (
            <article className={`escalation-scenario${scenario.key === 'current' ? ' is-current' : ''}`} key={scenario.key}>
              <span className="label">{scenario.label}</span>
              <b>{formatFigure(scenario.value, scenario.unit)}</b>
              <span className="fine">{scenario.detail}</span>
              {scenario.key !== 'current' && scenario.value !== null && (
                <span className="escalation-change">
                  {signed(scenario.value - point[1])} against current
                </span>
              )}
              {scenario.median && (
                <span className="fine">
                  Driver at {formatFigure(scenario.median.value, outcome.driver_unit)} ·{' '}
                  {scenario.median.n} trusts
                </span>
              )}
            </article>
          ))}
        </div>

        <p className="escalation-assumption">
          <strong>Why this is not a forecast:</strong> it uses one month and one fixed ratio. It
          does not model seasonality, case mix, coding, workforce, demand or the direction of the
          effect. A lower driver does not prove that the outcome would fall.
        </p>
      </section>

      <section className="escalation-inputs" aria-label="Inputs and sources">
        <div className="chart-title">
          <h2 className="label">Inputs and sources</h2>
          <span className="fine">Every number used above</span>
        </div>
        <div className="table-wrap" tabIndex={0}>
          <table className="results-table escalation-input-table">
            <thead>
              <tr>
                <th scope="col">Input</th>
                <th scope="col">Value</th>
                <th scope="col">Source</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">Current outcome</th>
                <td className="num">{formatFigure(point[1], outcome.unit)}</td>
                <td>
                  <a href={definition.outcome_source} target="_blank" rel="noreferrer">
                    {definition.outcome_source_label} ↗
                  </a>
                </td>
              </tr>
              <tr>
                <th scope="row">Current driver</th>
                <td className="num">{formatFigure(point[2], outcome.driver_unit)}</td>
                <td>
                  <a href={definition.driver_source} target="_blank" rel="noreferrer">
                    {definition.driver_source_label} ↗
                  </a>
                </td>
              </tr>
              <tr>
                <th scope="row">England median driver</th>
                <td className="num">{medianFor(monthMedians?.england, outcome.driver_unit)}</td>
                <td className="fine">Same month, all trusts with the driver</td>
              </tr>
              <tr>
                <th scope="row">Regional median driver</th>
                <td className="num">
                  {regionMedian
                    ? medianFor(regionMedian, outcome.driver_unit)
                    : `Not available for ${trust.region ?? 'this trust'}`}
                </td>
                <td className="fine">Same month, same region</td>
              </tr>
              <tr>
                <th scope="row">ICB median driver</th>
                <td className="num">
                  {icbMedian
                    ? medianFor(icbMedian, outcome.driver_unit)
                    : `Not available for ${trust.icb_name}`}
                </td>
                <td className="fine">Same month, same ICB</td>
              </tr>
              <tr>
                <th scope="row">Bed occupancy in the month</th>
                <td className="num">
                  {point[3] === null ? 'Not available' : formatFigure(point[3], '%')}
                </td>
                <td className="fine">Context for the local capacity check</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="fine">{definition.why}</p>
      </section>

      <section className="escalation-rows" aria-label="All escalation rows">
        <div className="chart-title">
          <h2 className="label">All three escalation rows</h2>
          <span className="fine">Latest common month for each measure</span>
        </div>
        <div className="table-wrap" tabIndex={0}>
          <table className="results-table escalation-row-table">
            <thead>
              <tr>
                <th scope="col">Measure</th>
                <th scope="col">Month</th>
                <th scope="col">Current</th>
                <th scope="col">England median driver</th>
                <th scope="col">If at England median</th>
                <th scope="col">Review</th>
              </tr>
            </thead>
            <tbody>{outcomeRows(data, code, review)}</tbody>
          </table>
        </div>
        <p className="fine">
          These are three separate arithmetic rows. A clinician reviews the selected row below.
          The medians are positions in the same month, not targets.
        </p>
      </section>

      <section className="escalation-review" aria-label="Clinical review panel">
        <div className="chart-title">
          <h2 className="label">Clinical review before acting</h2>
          <span className="fine">Checks for this row</span>
        </div>
        <p className="escalation-review-intro">
          These are the checks a clinician must make before using the scenario. Where the data
          cannot answer a check, the panel says not available.
        </p>
        <div className="escalation-check-list">
          {outcome.review.map((check) => (
            <article className="escalation-check" key={check.key}>
              <div className="escalation-check-head">
                <h3>{check.label}</h3>
                {reviewStatus(check)}
              </div>
              <p><b>{check.question}</b></p>
              <p>{check.detail}</p>
              {check.key === 'capacity' && (
                <p className="fine">
                  Occupancy in {periodLabel(month)}:{' '}
                  {point[3] === null ? 'not available' : formatFigure(point[3], '%')}.
                </p>
              )}
              {check.source && (
                <p className="fine">
                  <a href={check.source} target="_blank" rel="noreferrer">
                    {check.source_label} ↗
                  </a>
                </p>
              )}
            </article>
          ))}
        </div>
      </section>

      <section className="escalation-causal" aria-label="Causal limits">
        <div className="chart-title">
          <h2 className="label">Causal limits</h2>
          <span className="fine">Always shown</span>
        </div>
        <div className="escalation-causal-list">
          {data.causal_limits.map((limit) => (
            <article key={limit.key}>
              <p>{limit.text}</p>
              {limit.source && (
                <p className="fine">
                  <a href={limit.source} target="_blank" rel="noreferrer">
                    {limit.source_label} ↗
                  </a>
                  {limit.second_source && (
                    <>
                      {' '}·{' '}
                      <a href={limit.second_source} target="_blank" rel="noreferrer">
                        {limit.second_source_label} ↗
                      </a>
                    </>
                  )}
                </p>
              )}
              {!limit.source && limit.source_label && (
                <p className="fine">{limit.source_label}</p>
              )}
            </article>
          ))}
        </div>
      </section>

      <section className="escalation-next" aria-label="Next steps">
        <h2 className="label">Where next</h2>
        <p className="fine">
          Read the <Link to="/coupling">cross-sector coupling</Link> for the association behind a
          pair, or the <Link to="/exceptions">tiered queue</Link> for the row this scenario may
          explain.
        </p>
      </section>
    </div>
  );
}

import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { fetchSignalIndex, fetchSiteIndex } from '../api/client';
import { FunnelPlot } from '../components/FunnelPlot';
import { formatFigure } from '../lib/trusts';
import './SignalsPage.css';

type DispersionModel = 'poisson' | 'quasi' | 'random';
type Estimator = 'spiegelhalter' | 'winsorised';

const RULE_ORDER = ['mdc', 'anhoj', 'ihi'] as const;

export function SignalsPage() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const { data: index, isPending, isError } = useQuery({
    queryKey: ['signal-index'],
    queryFn: fetchSignalIndex,
    staleTime: Infinity,
    retry: false,
  });
  const { data: site } = useQuery({
    queryKey: ['site-index'],
    queryFn: fetchSiteIndex,
    staleTime: Infinity,
  });
  const [model, setModel] = useState<DispersionModel>('quasi');
  const [estimator, setEstimator] = useState<Estimator>('spiegelhalter');
  const key = params.get('measure') ?? 'ae_4h';
  const measure = index?.measures.find((item) => item.key === key) ?? index?.measures[0];
  const funnel = site?.funnels?.find((item) => item.key === measure?.key);
  const ranked = useMemo(
    () =>
      (funnel?.points ?? [])
        .filter((point) => point.rank !== undefined)
        .sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0)),
    [funnel],
  );

  if (isPending) {
    return (
      <div className="container page">
        <p className="eyebrow">Signals</p>
        <p className="lede">Loading the signal files…</p>
      </div>
    );
  }

  if (isError || !index) {
    return (
      <div className="container page">
        <p className="eyebrow">Signals</p>
        <h1 className="display">The signal files are not in this build.</h1>
        <p className="lede">
          Generate them with <span className="mono">python scripts/export_signals.py</span>.
        </p>
      </div>
    );
  }

  const totalSignals = Object.fromEntries(
    RULE_ORDER.map((rule) => [
      rule,
      index.measures.reduce((sum, item) => sum + (item.signal_counts[rule] ?? 0), 0),
    ]),
  ) as Record<(typeof RULE_ORDER)[number], number>;

  return (
    <div className="container page signals-page">
      <header className="page-head">
        <p className="eyebrow">Statistical signal separation</p>
        <h1 className="display">A bad number is not always a signal.</h1>
        <p className="lede">
          A trust can look bad inside normal variation for its size. Another can look fine and be
          a real outlier. This page separates the two. It shows the method, the rule set and how
          much the answer moves when either changes.
        </p>
      </header>

      <section className="signal-caveats" aria-label="Limits of this page">
        <p>
          <strong>SPC detects change. It does not explain it.</strong> A signal in a badly coded
          measure is a data problem first. None of this is causal. Use a signal to decide what to
          review, not to decide who is failing.
        </p>
      </section>

      {index.multiple_testing && (
        <section className="signal-block signal-correction" aria-label="Multiple testing correction">
          <div className="chart-title">
            <h2 className="label">Corrected and uncorrected flags</h2>
            <span className="fine">Benjamini-Hochberg · q ≤ {index.multiple_testing.q_threshold}</span>
          </div>
          <div className="signal-totals">
            <div>
              <span className="signal-total">{index.multiple_testing.tests}</span>
              <span className="label">tests run</span>
            </div>
            <div>
              <span className="signal-total">{index.multiple_testing.uncorrected_flags}</span>
              <span className="label">flags before correction</span>
            </div>
            <div>
              <span className="signal-total">{index.multiple_testing.corrected_flags}</span>
              <span className="label">flags that survive</span>
            </div>
            <div>
              <span className="signal-total is-signal">{index.multiple_testing.lost_flags}</span>
              <span className="label">flags lost</span>
            </div>
          </div>
          <p className="fine">
            {index.multiple_testing.description ??
              'The correction lowers the chance that a flag is a false discovery when many trusts are tested at once.'}
          </p>
        </section>
      )}

      <section className="signal-totals" aria-label="Signals by rule set">
        <div>
          <span className="signal-total">{totalSignals.mdc}</span>
          <span className="label">Making Data Count signals</span>
        </div>
        <div>
          <span className="signal-total">{totalSignals.anhoj}</span>
          <span className="label">Anhoj signals</span>
        </div>
        <div>
          <span className="signal-total">{totalSignals.ihi}</span>
          <span className="label">IHI signals</span>
        </div>
        <div>
          <span className="signal-total">{index.estimator_sensitive_trusts}</span>
          <span className="label">Estimator-sensitive trusts</span>
          <span className="fine">{index.estimator_sensitive} trust-measures</span>
        </div>
      </section>

      <p className="signal-tradeoff">
        Stricter rules mean fewer false alarms and more missed real changes. The three counts are
        separate signal episodes across the {index.measures.reduce((sum, item) => sum + item.charted_trusts, 0)}{' '}
        trust charts. They are not three estimates of the same truth; they are three choices about
        how much evidence to demand before a change is called special.
      </p>

      <section className="signal-block" aria-label="Measure comparison">
        <div className="chart-title">
          <h2 className="label">Signals by measure and rule set</h2>
          <span className="fine">Same series, three rule sets · separate signals</span>
        </div>
        <div className="table-wrap" tabIndex={0}>
          <table className="results-table signal-table">
            <thead>
              <tr>
                <th scope="col">Measure</th>
                <th scope="col">Chart</th>
                <th scope="col">Trusts</th>
                <th scope="col">MDC</th>
                <th scope="col">Anhoj</th>
                <th scope="col">IHI</th>
                <th scope="col">No chart</th>
              </tr>
            </thead>
            <tbody>
              {index.measures.map((item) => (
                <tr key={item.key}>
                  <td className="name-cell">
                    <Link to={`/signals?measure=${item.key}`}>{item.label}</Link>
                    <span className="subline">{item.denominator_label}</span>
                  </td>
                  <td>{item.method ? item.method.replace('laney_', "Laney ").replace('xmr', 'XmR') : '—'}</td>
                  <td>{item.charted_trusts}</td>
                  <td>{item.signal_counts.mdc}</td>
                  <td>{item.signal_counts.anhoj}</td>
                  <td>{item.signal_counts.ihi}</td>
                  <td>
                    {item.too_few_trusts + item.no_data_trusts}
                    <span className="subline">
                      {item.too_few_trusts} too few · {item.gapped_trusts} with gaps
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="fine">
          A chart needs at least {index.min_points} published months. Gaps do not stop the chart,
          but they can interrupt a run rule, so the count is shown.
        </p>
      </section>

      {measure && (
        <section className="signal-block" aria-label="Funnel plot with overdispersion">
          <div className="chart-title">
            <h2 className="label">{measure.label}: trust comparison</h2>
            <span className="fine">{funnel?.points.length ?? 0} trusts</span>
          </div>
          <div className="signal-controls">
            <label className="field">
              <span>Measure</span>
              <select
                value={measure.key}
                onChange={(event) => {
                  const next = new URLSearchParams(params);
                  next.set('measure', event.target.value);
                  setParams(next, { replace: true });
                }}
              >
                {index.measures.map((item) => (
                  <option key={item.key} value={item.key}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>
            <div className="signal-toggle" role="group" aria-label="Overdispersion estimator">
              <span className="label">Estimator</span>
              {index.estimators.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  className={estimator === item.key ? 'is-active' : ''}
                  aria-pressed={estimator === item.key}
                  onClick={() => setEstimator(item.key as Estimator)}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <div className="signal-toggle" role="group" aria-label="Dispersion model">
              <span className="label">Limit spread</span>
              {(funnel?.dispersion_models ?? index.dispersion_models ?? []).map((item) => (
                <button
                  key={item.key}
                  type="button"
                  className={model === item.key ? 'is-active' : ''}
                  aria-pressed={model === item.key}
                  onClick={() => setModel(item.key)}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {funnel ? (
            <>
              <div className="signal-funnel">
                <FunnelPlot
                  funnel={funnel}
                  model={model}
                  estimator={estimator}
                  height={330}
                  onPick={(code) => navigate(`/signals/${code}/${measure.key}`)}
                />
              </div>
              <p className="fine">
                Peer group: {funnel.provider_type_label ?? 'published provider type'}. The funnel
                holds only this type, so a community trust is never compared with an acute trust.
                {funnel.other_type_excluded
                  ? ` ${funnel.other_type_excluded} provider(s) of another type are excluded from this funnel.`
                  : ''}
              </p>
              <p className="fine">
                {funnel.dispersion_models?.find((item) => item.key === model)?.description ??
                  'The limits widen when trusts differ by more than chance.'}{' '}
                Quasi-Poisson is the default because it uses one dispersion factor and is stable
                with few trusts. A trust outside the limit is worth a review, not proof of poor care.
                Limits use the selected spread; dot colours and the sensitive label use the selected
                estimator.
              </p>
              {funnel.multiple_testing && (
                <p className="fine signal-funnel-correction">
                  This funnel: {funnel.multiple_testing.tests} tests at q ≤{' '}
                  {funnel.multiple_testing.q_threshold}. {funnel.multiple_testing.uncorrected_flags}{' '}
                  flags before correction, {funnel.multiple_testing.corrected_flags} survive,{' '}
                  {funnel.multiple_testing.lost_flags} lost.
                </p>
              )}
              {funnel.empty_note && <p className="signal-warning">{funnel.empty_note}</p>}
              {funnel.model_counts && (
                <div className="table-wrap" tabIndex={0}>
                  <table className="results-table signal-table">
                    <caption className="fine">
                      Flags change with the dispersion model. The tests run and the correction
                      are shown below.
                    </caption>
                    <thead>
                      <tr>
                        <th scope="col">Dispersion</th>
                        <th scope="col">Outside 2 SD</th>
                        <th scope="col">Outside 3 SD</th>
                        <th scope="col">Default</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(funnel.dispersion_models ?? []).map((item) => (
                        <tr key={item.key}>
                          <th scope="row">{item.label}</th>
                          <td>{funnel.model_counts?.[item.key]?.outside_2sd ?? 0}</td>
                          <td>{funnel.model_counts?.[item.key]?.outside_3sd ?? 0}</td>
                          <td>{item.key === 'quasi' ? 'Yes' : '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <p className="fine">
                Rank bands use a fixed-seed bootstrap: seed {index.seed}, {index.replicates}{' '}
                resamples. The band is the 2.5% to 97.5% range of the trust&apos;s rank.
              </p>
            </>
          ) : (
            <p className="fine">No funnel data is held for this measure.</p>
          )}

          {ranked.length > 0 && (
            <div className="signal-rank-wrap">
              <div className="chart-title">
                <h2 className="label">Rank with its range</h2>
                <span className="fine">Not a fixed league-table position</span>
              </div>
              <div className="table-wrap" tabIndex={0}>
                <table className="results-table signal-rank-table">
                  <thead>
                    <tr>
                      <th scope="col">Rank</th>
                      <th scope="col">Trust</th>
                      <th scope="col">Value</th>
                      <th scope="col">Rank range</th>
                      <th scope="col">Stability</th>
                      <th scope="col">Estimator</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ranked.map((point) => (
                      <tr key={point.code}>
                        <td className="mono">{point.rank}</td>
                        <td className="name-cell">
                          <Link to={`/signals/${point.code}/${measure.key}`}>{point.name}</Link>
                        </td>
                        <td>{formatFigure(point.value, measure.unit)}</td>
                        <td>
                          {point.rank_low}–{point.rank_high}
                        </td>
                        <td>
                          <span className={`signal-stability ${point.rank_stability}`}>
                            {point.rank_stability}
                          </span>
                        </td>
                        <td>
                          {point.estimator_sensitive ? (
                            <span className="signal-sensitive">Sensitive</span>
                          ) : (
                            <span className="fine">Consistent</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="fine">
                Both estimators keep the same raw order, because they scale the limits rather than
                the values. A &ldquo;sensitive&rdquo; label means the trust changes band between
                the two. A wide band means the rank itself is uncertain. Read the position as a
                range, not a place.
              </p>
            </div>
          )}
        </section>
      )}

      {index.site_suppression && (
        <section className="signal-block" aria-label="Site-level suppression">
          <h2 className="label">Site-level suppression</h2>
          <p>{index.site_suppression.rule}</p>
          <p className="fine">
            Threshold: denominator below {index.site_suppression.threshold}. Sites measured:{' '}
            {index.site_suppression.measured_sites}. Sites suppressed:{' '}
            {index.site_suppression.suppressed_sites}. {index.site_suppression.note}
          </p>
        </section>
      )}

      <section className="signal-block" aria-label="Method">
        <h2 className="label">What the three rule sets do</h2>
        <div className="signal-methods">
          {index.rule_sets.map((rule) => (
            <article key={rule.key}>
              <h3>{rule.label}</h3>
              <p>{rule.description}</p>
              <p className="fine">Moving-range screen: {rule.screening}× · Sigma Z is not floored below 1.</p>
              <a href={rule.source} target="_blank" rel="noreferrer">
                {rule.source_label} ↗
              </a>
            </article>
          ))}
        </div>
        <p className="fine">
          Laney p&apos; and u&apos; limits follow the standard Sigma Z calculation. The moving-range
          screen removes unusually large changes once; the remainder estimates Sigma Z. A plain
          p-chart can call expected noise a signal when the denominator is in the tens of
          thousands, so we use Laney limits where a denominator is held.
        </p>
        <p className="fine">
          <a href="https://support.minitab.com/en-us/minitab/help-and-how-to/quality-and-process-improvement/control-charts/how-to/attributes-charts/laney-p-chart/methods-and-formulas/methods-and-formulas" target="_blank" rel="noreferrer">
            Laney p&apos; method ↗
          </a>{' '}
          ·{' '}
          <a href="https://www.england.nhs.uk/publication/making-data-count/" target="_blank" rel="noreferrer">
            Making Data Count ↗
          </a>{' '}
          ·{' '}
          <a href="https://fingertips.phe.org.uk/documents/PHDS%20Guidance%20-%20Funnel%20Plots.pdf" target="_blank" rel="noreferrer">
            Funnel plot guidance ↗
          </a>
        </p>
      </section>
    </div>
  );
}

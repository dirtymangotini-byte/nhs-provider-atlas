import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { fetchTrustSignals } from '../api/client';
import type { SignalMeasure } from '../api/types';
import { SignalChart, type RuleKey } from '../components/SignalChart';
import { formatFigure, periodLabel } from '../lib/trusts';
import './SignalsPage.css';

const RULES: { key: RuleKey; label: string }[] = [
  { key: 'mdc', label: 'Making Data Count' },
  { key: 'anhoj', label: 'Anhoj' },
  { key: 'ihi', label: 'IHI' },
];

function activeSignal(chart: SignalMeasure, rule: RuleKey) {
  return chart.methods[rule]?.flags[0] ?? null;
}

export function TrustSignalPage() {
  const params = useParams();
  const navigate = useNavigate();
  const code = (params.code ?? '').toUpperCase();
  const rule = (params.rule as RuleKey | undefined) ?? 'mdc';
  const { data, isPending, isError } = useQuery({
    queryKey: ['trust-signals', code],
    queryFn: () => fetchTrustSignals(code),
    enabled: Boolean(code),
    staleTime: Infinity,
    retry: false,
  });
  const requested = params.measure;
  const chart = data?.measures.find((item) => item.key === requested) ??
    data?.measures.find((item) => item.available) ??
    data?.measures[0];

  if (isPending) {
    return (
      <div className="container page">
        <p className="eyebrow">Signal</p>
        <p className="lede">Loading the signal files…</p>
      </div>
    );
  }

  if (isError || !data || !chart) {
    return (
      <div className="container page">
        <p className="eyebrow">Signal</p>
        <h1 className="display">No signal file for this trust.</h1>
        <p className="lede">
          Go back to the <Link to="/trusts">trust list</Link> or the{' '}
          <Link to="/signals">signal explorer</Link>.
        </p>
      </div>
    );
  }

  const method = chart.methods[rule] ?? chart.methods.mdc;
  const firstSignal = activeSignal(chart, rule);
  const counts = chart.signal_counts;
  const chosenRule = RULES.find((item) => item.key === rule) ?? RULES[0];

  return (
    <div className="container page signals-page trust-signal-page">
      <Link to={`/trusts/${data.code}/domains`} className="back">
        ← {data.name}: scores by domain
      </Link>
      <p className="eyebrow">
        Signal · {data.provider_type_label ?? 'provider type not published'} · statistical process
        control
      </p>
      <h1 className="display">{data.name}</h1>
      <p className="lede">
        One series, one rule set, and a plain statement of what the signal does and does not mean.
        This is a prompt to review the data, not a verdict on the trust.
      </p>
      {data.peer_group_note && <p className="fine">{data.peer_group_note}</p>}

      <div className="signal-controls">
        <label className="field">
          <span>Measure</span>
          <select
            value={chart.key}
            onChange={(event) => navigate(`/signals/${data.code}/${event.target.value}/${rule}`)}
          >
            {data.measures.map((item) => (
              <option key={item.key} value={item.key}>
                {item.label}
                {item.available ? '' : ' (not charted)'}
              </option>
            ))}
          </select>
        </label>
        <div className="signal-toggle" role="group" aria-label="SPC rule set">
          <span className="label">Rule set</span>
          {RULES.map((item) => (
            <button
              key={item.key}
              type="button"
              className={rule === item.key ? 'is-active' : ''}
              aria-pressed={rule === item.key}
              onClick={() => navigate(`/signals/${data.code}/${chart.key}/${item.key}`)}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <section className="signal-counts" aria-label="Signal counts by rule set">
        {RULES.map((item) => (
          <button
            key={item.key}
            type="button"
            className={rule === item.key ? 'is-active' : ''}
            aria-pressed={rule === item.key}
            onClick={() => navigate(`/signals/${data.code}/${chart.key}/${item.key}`)}
          >
            <span className="signal-count-number">{counts[item.key] ?? 0}</span>
            <span className="label">{item.label}</span>
            <span className="fine">separate signals on the same series</span>
          </button>
        ))}
      </section>

      {!chart.available ? (
        <section className="signal-unavailable-box">
          <h2 className="label">This measure cannot be charted</h2>
          <p>{chart.why_not}</p>
          <p className="fine">{chart.caveat}</p>
        </section>
      ) : (
        <>
          <section className="signal-chart-block" aria-label={`${chart.label} chart`}>
            <div className="chart-title">
              <h2 className="label">{chart.label}</h2>
              <span className="fine">
                {chart.method_label ?? chart.method} ·
                {method?.sigma_z ? `Sigma Z ${method.sigma_z.toFixed(2)}` : 'XmR'}
              </span>
            </div>
            <SignalChart chart={chart} method={rule} />
            <p className="fine">
              Average {method?.centre !== undefined ? formatFigure(method.centre, chart.unit) : '—'}.
              Shaded band: monthly upper and lower limits.
              {method?.screened ? ` ${method.screened} unusually large moving range(s) were screened.` : ''}
            </p>
          </section>

          <section className="signal-answer" aria-label="What the signal means">
            <h2>What this signal does and does not mean</h2>
            {firstSignal ? (
              <>
                <p className="signal-answer-head">
                  {periodLabel(firstSignal.period)}: {firstSignal.text.toLowerCase()}.
                </p>
                <p>
                  Under {chosenRule.label}, the series moved outside the range expected from
                  ordinary month-to-month variation. That is a reason to look at the measure,
                  the denominator and the local reporting rule. It is not evidence that the
                  trust caused harm, and it is not a causal finding.
                </p>
              </>
            ) : (
              <>
                <p className="signal-answer-head">No signal under {chosenRule.label}.</p>
                <p>
                  The series stayed inside the range expected from ordinary variation for this
                  rule set. A different rule set may still flag it. The counts above show that
                  trade-off. No signal is not proof that performance is good.
                </p>
              </>
            )}
            <ul>
              <li>SPC detects a change in the series. It does not say why the change happened.</li>
              <li>A signal in a badly coded measure is a data problem first. Check the denominator and coding.</li>
              <li>None of this is causal. A case-record review or a simulation is the next step.</li>
            </ul>
          </section>

          <section className="signal-caveat-box" aria-label="Data quality caveat">
            <h2 className="label">Data-quality caveat</h2>
            <p>{chart.caveat}</p>
            <p className="fine">{chart.note}</p>
            {chart.gaps.length > 0 && (
              <p className="fine">
                This series has {chart.gaps.length} gap{chart.gaps.length === 1 ? '' : 's'} between
                published months. Run and trend rules count adjacent published months, so a break
                can interrupt a run. The chart does not fill the missing months.
              </p>
            )}
          </section>

          {chart.latest_test && (
            <section className="signal-answer" aria-label="Multiple testing correction">
              <h2>Is the latest point a false discovery?</h2>
              <p>
                The latest point has p = {chart.latest_test.p_value.toFixed(4)} and
                Benjamini-Hochberg q = {chart.latest_test.q_value.toFixed(4)} across{' '}
                {chart.latest_test.tests} trusts on this measure. It{' '}
                {chart.latest_test.survives ? 'survives' : 'does not survive'} the 5% correction.
              </p>
              <p className="fine">
                Before correction {chart.latest_test.uncorrected_flags} trusts had a latest point
                at p ≤ 0.05. After correction {chart.latest_test.corrected_flags} remain. This
                correction is about repeated testing, not about the size of the local problem.
              </p>
            </section>
          )}

          <section className="signal-method-box" aria-label="Method">
            <h2 className="label">{chosenRule.label} method</h2>
            <p>{chosenRule.label === 'Anhoj' ? 'Anhoj rules: a long run or too few centre-line crossings.' : chosenRule.label === 'IHI' ? 'IHI rules: 3 sigma, 2 of 3, 4 of 5, an 8-point run and a 6-point trend.' : 'Making Data Count: 3 sigma, 2 of 3 beyond 2 sigma, a 7-point run and a 7-point trend.'}</p>
            <p className="fine">
              The Laney limits use a screened moving-range Sigma Z. The screen is 2.58× the
              average moving range for MDC and Anhoj, and 3.267× for IHI. Sigma Z is not floored
              below 1.
            </p>
            <p className="fine">
              <a href={chosenRule.label === 'IHI' ? 'https://www.ihi.org/Documents/OpenSchoolCourseTranscripts/BobLloydWhiteboard-ControlChart2.html' : 'https://www.england.nhs.uk/publication/making-data-count/'} target="_blank" rel="noreferrer">
                Method source ↗
              </a>
              {' · '}
              <Link to={`/trusts/${data.code}/domains`}>Scores by domain</Link>
              {' · '}
              <Link to="/signals">All signals</Link>
            </p>
          </section>
        </>
      )}

      <section className="signal-other" aria-label="Other measures">
        <h2 className="label">Charted measures for this trust</h2>
        <ul>
          {data.measures
            .filter((item) => item.available)
            .map((item) => (
              <li key={item.key}>
                <Link to={`/signals/${data.code}/${item.key}/${rule}`}>
                  {item.label}
                </Link>
                <span className="fine">
                  {item.signal_counts[rule] ?? 0} {chosenRule.label} signal
                  {(item.signal_counts[rule] ?? 0) === 1 ? '' : 's'}
                </span>
              </li>
            ))}
        </ul>
      </section>
    </div>
  );
}

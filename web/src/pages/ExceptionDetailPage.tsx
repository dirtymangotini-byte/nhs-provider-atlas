import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { fetchDiagnosis, fetchExceptionTrust, fetchTrust } from '../api/client';
import type { ExceptionCheck, ExceptionRow, ExceptionThreshold } from '../api/types';
import { DiagnosticStepper } from '../components/DiagnosticStepper';
import { TrustSites } from '../components/TrustSites';
import { formatNumber } from '../lib/format';
import { formatFigure, periodLabel } from '../lib/trusts';
import './ExceptionsPage.css';

const STATUS_LABEL: Record<ExceptionCheck['status'], string> = {
  pass: 'Pass',
  fail: 'Fail',
  not_required: 'Not required',
  not_available: 'Not available',
};

function signed(value: number | null): string {
  if (value === null) return '—';
  return `${value > 0 ? '+' : ''}${value.toFixed(1)}`;
}

function rangeText(row: ExceptionRow): string {
  if (row.expected.low === null || row.expected.high === null) return 'Not available';
  return `${formatFigure(row.expected.low, row.unit)} – ${formatFigure(row.expected.high, row.unit)}`;
}

function thresholdFor(
  thresholds: ExceptionThreshold[],
  check: ExceptionCheck,
): ExceptionThreshold | undefined {
  return thresholds.find((item) => item.key === check.key);
}

function GateCheck({
  check,
  threshold,
}: {
  check: ExceptionCheck;
  threshold?: ExceptionThreshold;
}) {
  return (
    <article className={`gate-check is-${check.status}`}>
      <div className="gate-check-head">
        <h3>{check.label}</h3>
        <span className={`gate-status is-${check.status}`}>{STATUS_LABEL[check.status]}</span>
      </div>
      <p className="gate-check-value">{check.value}</p>
      {check.note && <p className="fine">{check.note}</p>}
      {threshold && (
        <p className="gate-check-rule">
          <b>Threshold:</b> {threshold.rule}
        </p>
      )}
      <p className="fine">
        <a href={check.source} target="_blank" rel="noreferrer">
          {check.source_label} ↗
        </a>
      </p>
    </article>
  );
}

export function ExceptionDetailPage() {
  const params = useParams();
  const code = (params.code ?? '').toUpperCase();
  const measure = params.measure ?? '';
  const { data: detail, isPending, isError } = useQuery({
    queryKey: ['exception-trust', code],
    queryFn: () => fetchExceptionTrust(code),
    enabled: Boolean(code),
    staleTime: Infinity,
    retry: false,
  });
  const { data: trust } = useQuery({
    queryKey: ['trust', code],
    queryFn: () => fetchTrust(code),
    enabled: Boolean(code),
    staleTime: Infinity,
    retry: false,
  });
  const { data: diagnosis } = useQuery({
    queryKey: ['diagnosis'],
    queryFn: fetchDiagnosis,
    staleTime: Infinity,
    retry: false,
  });

  if (isPending) {
    return (
      <div className="container page">
        <p className="eyebrow">Exception</p>
        <p className="lede">Loading the gate and drill-down…</p>
      </div>
    );
  }

  if (isError || !detail) {
    return (
      <div className="container page">
        <p className="eyebrow">Exception</p>
        <h1 className="display">No exception file for this trust.</h1>
        <p className="lede">
          Open the <Link to="/exceptions">tiered queue</Link> and choose a trust from the list.
        </p>
      </div>
    );
  }

  const row = detail.rows.find((item) => item.measure === measure);
  if (!row) {
    return (
      <div className="container page">
        <p className="eyebrow">Exception</p>
        <h1 className="display">This trust has no current exception for that measure.</h1>
        <p className="lede">
          Return to the <Link to={`/exceptions?tier=trust&trust=${code}`}>trust board queue</Link>{' '}
          or open the <Link to={`/signals/${code}/${measure}`}>existing signal page</Link>.
        </p>
      </div>
    );
  }

  const checks = row.gate.checks ?? [];
  const held = row.gate.status === 'held';
  const catchment = trust?.catchment;
  const imd = catchment?.imd;
  const cancer = measure === 'cancer_62d' ? diagnosis?.trusts[code] : undefined;

  return (
    <div className="container page exceptions-page exception-detail-page">
      <Link to={`/exceptions?tier=trust&trust=${code}`} className="back">
        ← {row.name}: trust board queue
      </Link>
      <p className="eyebrow">Validate · detail view · data-quality gate and drill-down</p>
      <h1 className="display">{row.name}</h1>
      <p className="lede">
        <b>{row.label}</b> at {periodLabel(row.period)}. The latest value is{' '}
        {formatFigure(row.value, row.unit)}. Read the gate before you read the ranking.
      </p>

      <DiagnosticStepper current={3} />

      <section className={`exception-verdict${held ? ' is-held' : ''}`} aria-label="Gate verdict">
        <div>
          <span className={`gate-chip ${held ? 'is-held' : 'is-ready'}`}>
            {held ? 'Held by the gate' : 'No hard fail'}
          </span>
          <h2>{held ? row.gate.held_by.join(' and ') : 'No hard check failed'}</h2>
          <p>
            {held
              ? 'This row stays visible and is excluded from the ranked queue. It is not deleted and the trust is not dropped.'
              : 'All available hard checks pass. A check with no public data is named below; read it before you act. Coding risk is advisory and SPC is not causal.'}
          </p>
          {!held && row.gate.advisory.length > 0 && (
            <p className="fine">Advisory checks: {row.gate.advisory.join(', ')}.</p>
          )}
        </div>
        <dl className="exception-facts">
          <div>
            <dt>Latest</dt>
            <dd>{formatFigure(row.value, row.unit)}</dd>
            <span>{periodLabel(row.period)}</span>
          </div>
          <div>
            <dt>Expected range</dt>
            <dd>{rangeText(row)}</dd>
            <span>MDC limits</span>
          </div>
          <div>
            <dt>SD from mean</dt>
            <dd>
              MDC {signed(row.z.mdc)} · Anhoj {signed(row.z.anhoj)} · IHI {signed(row.z.ihi)}
            </dd>
            <span>{row.rule_count} of 3 rules flag this point</span>
          </div>
          <div>
            <dt>Rules</dt>
            <dd>{row.agreement === 'agree' ? 'All three agree' : 'The three disagree'}</dd>
            <span>{row.direction === 'below' ? 'worse because lower' : 'worse because higher'}</span>
          </div>
          <div>
            <dt>False discovery</dt>
            <dd>
              p {row.p_value === null || row.p_value === undefined ? '—' : row.p_value.toFixed(4)} · q{' '}
              {row.q_value === null || row.q_value === undefined ? '—' : row.q_value.toFixed(4)}
            </dd>
            <span>{row.bh_survives ? 'Survives BH at 5%' : 'Does not survive BH at 5%'}</span>
          </div>
          <div>
            <dt>Behind the gap</dt>
            <dd>{row.materiality?.text ?? 'Not available'}</dd>
            <span>Arithmetic volume, not a forecast</span>
          </div>
        </dl>
      </section>

      <section className="gate-checks" aria-label="Gate checks">
        <div className="chart-title">
          <h2 className="label">The four gate checks</h2>
          <span className="fine">Hard failures hold the row · missing data is named</span>
        </div>
        <div className="gate-grid">
          {checks.map((check) => (
            <GateCheck
              key={check.key}
              check={check}
              threshold={thresholdFor(detail.thresholds, check)}
            />
          ))}
        </div>
      </section>

      <section className="exception-ranking" aria-label="How the row was ranked">
        <div className="chart-title">
          <h2 className="label">Why this row is here</h2>
          <span className="fine">Published stage 2 figures, no new score</span>
        </div>
        <div className="table-wrap" tabIndex={0}>
          <table className="results-table exception-rule-table">
            <thead>
              <tr>
                <th scope="col">Rule set</th>
                <th scope="col">Flags latest point</th>
                <th scope="col">SD from mean</th>
                <th scope="col">Expected range</th>
              </tr>
            </thead>
            <tbody>
              {(['mdc', 'anhoj', 'ihi'] as const).map((rule) => (
                <tr key={rule}>
                  <th scope="row">{rule === 'mdc' ? 'Making Data Count' : rule === 'anhoj' ? 'Anhoj' : 'IHI'}</th>
                  <td>{row.rules[rule] ? 'Yes' : 'No'}</td>
                  <td>{signed(row.z[rule])}</td>
                  <td>{rangeText(row)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="fine">
          The queue sorts by the volume behind the gap, then by absolute SD distance and rule
          agreement. The three rule sets are three choices about how much evidence to demand, not
          three estimates of the same truth. The p-value and the Benjamini-Hochberg q-value are
          shown above. A row can be a real signal and still fail the correction when many tests run
          at once.
        </p>
      </section>

      <section className="exception-drill" aria-label="Drill-down">
        <div className="chart-title">
          <h2 className="label">Drill down</h2>
          <span className="fine">Only where a public source exists</span>
        </div>

        <article className="drill-step">
          <div className="drill-head">
            <span className="drill-number">1</span>
            <div>
              <h2>Trust to site</h2>
              <p className="fine">
                {trust
                  ? `${formatNumber(trust.sites?.length ?? 0)} ODS site records`
                  : 'The ODS site list is loading or unavailable.'}
              </p>
            </div>
            <span className="gate-chip is-advisory">Directory</span>
          </div>
          <p className="drill-gap">
            <b>Gap named:</b> the site-level work areas are not published under the same ODS site
            code as the trust directory in this build, so the page shows the public site list and
            does not attach a site-level value to it. No site figure is inferred.
          </p>
          {trust?.sites && trust.sites.length > 0 ? (
            <TrustSites sites={trust.sites} source={trust.site_source} />
          ) : (
            <p className="empty">
              ODS holds no site records for this trust. The drill stops here and says so.
            </p>
          )}
        </article>

        <article className="drill-step">
          <div className="drill-head">
            <span className="drill-number">2</span>
            <div>
              <h2>Diagnosis group</h2>
              <p className="fine">
                {cancer ? `Cancer 62-day groups · ${periodLabel(cancer.period)}` : 'Only where published'}
              </p>
            </div>
            <span className={`gate-chip ${cancer ? 'is-ready' : 'is-advisory'}`}>
              {cancer ? 'Published' : 'Gap'}
            </span>
          </div>
          {cancer ? (
            <>
              <div className="table-wrap" tabIndex={0}>
                <table className="results-table diagnosis-table">
                  <caption className="fine">
                    Published 62-day counts and shares. A share is the published within-standard
                    count divided by the published patient count.
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">Diagnosis group</th>
                      <th scope="col">Patients</th>
                      <th scope="col">Within 62 days</th>
                      <th scope="col">Share</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cancer.groups.map((group) => (
                      <tr key={group.group}>
                        <th scope="row">{group.group}</th>
                        <td>{formatNumber(group.patients)}</td>
                        <td>{formatNumber(group.within_standard)}</td>
                        <td>{group.share === null ? 'Not available' : `${group.share.toFixed(1)}%`}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="fine">
                Source:{' '}
                <a href={diagnosis?.source} target="_blank" rel="noreferrer">
                  {diagnosis?.source_label} ↗
                </a>
                . No group is estimated and no missing group is filled.
              </p>
            </>
          ) : (
            <p className="drill-gap">
              <b>Gap named:</b> public diagnosis-group breakdowns are held only for the cancer
              62-day standard. This measure has no published diagnosis group in the files this
              atlas fetches, so the chain stops here. It does not interpolate a group.
            </p>
          )}
        </article>

        <article className="drill-step">
          <div className="drill-head">
            <span className="drill-number">3</span>
            <div>
              <h2>IMD quintile</h2>
              <p className="fine">Trust-level quintile is not available from OHID</p>
            </div>
            <span className="gate-chip is-advisory">Gap</span>
          </div>
          <p className="drill-gap">
            <b>Gap named:</b> the OHID catchment file publishes a catchment IMD score and rank, not
            a trust-level quintile. The atlas does not turn a score into a quintile.
          </p>
          {imd ? (
            <dl className="imd-facts">
              <div>
                <dt>IMD score</dt>
                <dd>{imd.score.toFixed(1)}</dd>
              </div>
              <div>
                <dt>IMD rank</dt>
                <dd>{formatNumber(imd.rank)}</dd>
              </div>
              <div>
                <dt>Quintile</dt>
                <dd>Not published at trust level</dd>
              </div>
            </dl>
          ) : (
            <p className="fine">
              No catchment IMD score or rank is held for this trust. The step is shown as a gap,
              not filled from another geography.
            </p>
          )}
          <p className="fine">
            <a href={detail.sources.imd} target="_blank" rel="noreferrer">
              English Indices of Deprivation 2025 ↗
            </a>{' '}
            · The Health Deprivation and Disability domain is 13.5% of the index, so a health
            measure and IMD can correlate partly by construction.
          </p>
        </article>
      </section>

      <section className="exception-caveats" aria-label="Standing caveats">
        <div className="chart-title">
          <h2 className="label">Standing caveats</h2>
          <span className="fine">This row, not every row</span>
        </div>
        {detail.caveats.map((caveat) => (
          <article key={caveat.key}>
            <h3>{caveat.label}</h3>
            <p>{caveat.text}</p>
            <p className="fine">{caveat.applies}</p>
            <a href={caveat.source} target="_blank" rel="noreferrer">
              {caveat.source_label} ↗
            </a>
          </article>
        ))}
        <p className="fine">{row.source}</p>
      </section>

      <section className="exception-sources" aria-label="Next steps">
        <h2 className="label">Where next</h2>
        <p className="fine">
          <Link to={row.signal_url}>Open the existing signal page</Link> for the full SPC chart and
          rule-set explanation. Then read <Link to="/coupling">cross-sector coupling</Link> and{' '}
          the <Link to="/escalation">arithmetic escalation what-if</Link>.
        </p>
        <p className="fine">
          <Link to="/exceptions">Back to the tiered queue</Link> ·{' '}
          <Link to="/coverage">Coverage and sources</Link>
        </p>
      </section>
    </div>
  );
}

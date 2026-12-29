import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { fetchExceptions } from '../api/client';
import type { ExceptionRow } from '../api/types';
import { DiagnosticStepper } from '../components/DiagnosticStepper';
import { PageBriefing } from '../components/PageBriefing';
import { buildQueue, type ExceptionTier } from '../lib/exceptions';
import { formatNumber } from '../lib/format';
import { formatFigure, periodLabel } from '../lib/trusts';
import './ExceptionsPage.css';

function signed(value: number | null): string {
  if (value === null) return '—';
  return `${value > 0 ? '+' : ''}${value.toFixed(1)}`;
}

function rangeText(row: ExceptionRow): string {
  if (row.expected.low === null || row.expected.high === null) return 'Not available';
  return `${formatFigure(row.expected.low, row.unit)} – ${formatFigure(row.expected.high, row.unit)}`;
}

function ExceptionCard({ row, held = false }: { row: ExceptionRow; held?: boolean }) {
  return (
    <li className={`exception-row${held ? ' is-held' : ''}`}>
      <div className="exception-rank" aria-hidden="true">
        {held ? 'Held' : row.position}
      </div>
      <div className="exception-body">
        <div className="exception-topline">
          <span className={`gate-chip ${held ? 'is-held' : 'is-ready'}`}>
            {held ? 'Held by gate' : 'No hard fail'}
          </span>
          <span className={`rule-chip ${row.agreement === 'agree' ? 'is-agree' : 'is-disagree'}`}>
            {row.rule_count} of 3 rules · {row.agreement}
          </span>
          {row.bh_survives !== undefined && (
            <span className={`gate-chip ${row.bh_survives ? 'is-ready' : 'is-advisory'}`}>
              {row.bh_survives ? 'Survives BH' : 'Not after BH'}
            </span>
          )}
        </div>

        <h3 className="exception-trust">
          <Link to={row.signal_url}>{row.name}</Link>
        </h3>
        <p className="exception-measure">{row.label}</p>

        <dl className="exception-figures">
          <div>
            <dt>Latest</dt>
            <dd>{formatFigure(row.value, row.unit)}</dd>
            <dd className="exception-sub">{periodLabel(row.period)}</dd>
          </div>
          <div>
            <dt>Expected range</dt>
            <dd>{rangeText(row)}</dd>
            <dd className="exception-sub">MDC limits · {row.unit}</dd>
          </div>
          <div>
            <dt>Behind the gap</dt>
            <dd>{row.materiality?.text ?? 'Not available'}</dd>
            <dd className="exception-sub">
              {row.materiality?.formula ? 'Arithmetic volume' : 'No volume held'}
            </dd>
          </div>
          <div>
            <dt>SD from mean</dt>
            <dd className="exception-z-line">
              <span>MDC {signed(row.z.mdc)}</span>
              <span>Anhoj {signed(row.z.anhoj)}</span>
              <span>IHI {signed(row.z.ihi)}</span>
            </dd>
            <dd className="exception-sub">
              {row.direction === 'below' ? 'worse because lower' : 'worse because higher'}
            </dd>
          </div>
        </dl>

        {held ? (
          <p className="exception-gate-line is-held">
            <b>Held by:</b> {row.gate.held_by.join(' and ')}. This row is not in the ranked queue.
            The trust stays visible.
          </p>
        ) : (
          <p className="exception-gate-line">
            <b>Gate:</b> no hard check failed.
            {row.gate.advisory.length > 0
              ? ` Not available: ${row.gate.advisory.join(', ')}.`
              : ' Coding risk is advisory.'}
          </p>
        )}

        <div className="exception-actions">
          <Link className="button-link" to={row.detail_url}>
            Gate and drill-down →
          </Link>
          <Link className="fine" to={row.signal_url}>
            Open the existing signal page
          </Link>
        </div>
      </div>
    </li>
  );
}

export function ExceptionsPage() {
  const [params, setParams] = useSearchParams();
  const { data, isPending, isError } = useQuery({
    queryKey: ['exceptions'],
    queryFn: fetchExceptions,
    staleTime: Infinity,
    retry: false,
  });

  const rawTier = params.get('tier');
  const tier: ExceptionTier =
    rawTier === 'icb' || rawTier === 'trust' || rawTier === 'region' ? (rawTier === 'region' ? 'national' : rawTier) : 'national';
  const region = params.get('region');
  const icb = params.get('icb') ?? data?.defaults.icb ?? '';
  const trust = params.get('trust') ?? data?.defaults.trust ?? '';
  const scope = tier === 'national' ? region : tier === 'icb' ? icb : trust;

  const queue = useMemo(
    () => (data ? buildQueue(data, tier, scope) : null),
    [data, tier, scope],
  );
  const selectedIcb = data?.scopes.icbs.find((item) => item.code === icb);
  const selectedTrust = data?.scopes.trusts.find((item) => item.code === trust);
  const selectedRegion = data?.scopes.regions.find((item) => item.code === region);

  function write(next: URLSearchParams) {
    setParams(next, { replace: true });
  }

  function chooseTier(nextTier: ExceptionTier) {
    const next = new URLSearchParams(params);
    next.set('tier', nextTier);
    if (nextTier === 'national') {
      next.delete('icb');
      next.delete('trust');
    } else {
      next.delete('region');
    }
    if (nextTier === 'icb') {
      next.set('icb', icb || data?.defaults.icb || '');
      next.delete('trust');
    }
    if (nextTier === 'trust') {
      next.set('trust', trust || data?.defaults.trust || '');
      next.delete('icb');
    }
    write(next);
  }

  function chooseRegion(value: string) {
    const next = new URLSearchParams(params);
    next.set('tier', 'national');
    if (value) next.set('region', value);
    else next.delete('region');
    write(next);
  }

  function chooseIcb(value: string) {
    const next = new URLSearchParams(params);
    next.set('tier', 'icb');
    next.set('icb', value);
    next.delete('region');
    next.delete('trust');
    write(next);
  }

  function chooseTrust(value: string) {
    const next = new URLSearchParams(params);
    next.set('tier', 'trust');
    next.set('trust', value);
    next.delete('region');
    next.delete('icb');
    write(next);
  }

  if (isPending) {
    return (
      <div className="container page">
        <p className="eyebrow">Exception queue</p>
        <p className="lede">Loading the tiered queue…</p>
      </div>
    );
  }

  if (isError || !data || !queue) {
    return (
      <div className="container page">
        <p className="eyebrow">Exception queue</p>
        <h1 className="display">The exception file is not in this build.</h1>
        <p className="lede">
          Generate it with{' '}
          <span className="mono">python scripts/export_exceptions.py --public samples/public/data</span>.
        </p>
      </div>
    );
  }

  const tierLabel =
    tier === 'national'
      ? selectedRegion?.name ?? 'All England'
      : tier === 'icb'
        ? selectedIcb?.name ?? 'ICB'
        : selectedTrust?.name ?? 'Trust board';

  return (
    <div className="container page exceptions-page">
      <header className="page-head">
        <p className="eyebrow">Validate · detail view · Exception queue</p>
        <h1 className="display">Check the data before you act (exception queue).</h1>
        <p className="lede">
          A national hunch becomes a named trust exception only after the stage 2 signals rank it and
          the data-quality gate clears it. The four-step path links this queue to Triage, Diagnose and
          Simulate, and the held rows stay visible throughout.
        </p>
      </header>

      <PageBriefing page="exceptions" />

      <DiagnosticStepper current={3} />

      <section className="exception-summary" aria-label="Exception totals">
        <div>
          <span className="exception-total">{formatNumber(data.summary.trusts)}</span>
          <span className="label">trusts in the signal universe</span>
        </div>
        <div>
          <span className="exception-total">{formatNumber(data.summary.rows)}</span>
          <span className="label">current trust-measure exceptions</span>
          <span className="fine">latest point only · worse direction</span>
        </div>
        <div>
          <span className="exception-total">{formatNumber(data.summary.ready)}</span>
          <span className="label">not held by a hard fail</span>
          <span className="fine">
            {formatNumber(data.summary.measures)} measures checked · missing checks named
          </span>
        </div>
        <div>
          <span className="exception-total is-signal">{formatNumber(data.summary.held)}</span>
          <span className="label">held, not deleted</span>
          <span className="fine">named in the queue below</span>
        </div>
      </section>

      <p className="exception-caveat">
        <strong>A held row is still a row.</strong> It stays in the held list with the failing check
        named. It is excluded from the ranked queue, not from the atlas. Checks can overlap, so the
        held-by counts add to more than the held total.
      </p>

      <section className="exception-scope" aria-label="Choose a tier">
        <div className="tier-tabs" role="group" aria-label="Tier">
          <button
            type="button"
            className={tier === 'national' ? 'is-active' : ''}
            aria-pressed={tier === 'national'}
            onClick={() => chooseTier('national')}
          >
            <span className="tier-name">National and region</span>
            <span className="tier-sub">
              {selectedRegion?.name ?? 'All England'} ·{' '}
              {formatNumber(
                tier === 'national' ? queue.trusts_in_scope : data.scopes.national.trusts,
              )}{' '}
              trusts
            </span>
          </button>
          <button
            type="button"
            className={tier === 'icb' ? 'is-active' : ''}
            aria-pressed={tier === 'icb'}
            onClick={() => chooseTier('icb')}
          >
            <span className="tier-name">ICB</span>
            <span className="tier-sub">
              {selectedIcb?.name ?? 'Choose an ICB'} ·{' '}
              {formatNumber(tier === 'icb' ? queue.trusts_in_scope : selectedIcb?.trusts ?? 0)}{' '}
              trusts
            </span>
          </button>
          <button
            type="button"
            className={tier === 'trust' ? 'is-active' : ''}
            aria-pressed={tier === 'trust'}
            onClick={() => chooseTier('trust')}
          >
            <span className="tier-name">Trust board</span>
            <span className="tier-sub">
              {selectedTrust?.name ?? 'Choose a trust'} ·{' '}
              {formatNumber(tier === 'trust' ? queue.trusts_in_scope : 1)}{' '}
              {(tier === 'trust' ? queue.trusts_in_scope : 1) === 1 ? 'trust' : 'trusts'}
            </span>
          </button>
        </div>

        <div className="exception-scope-controls">
          {tier === 'national' && (
            <label className="field">
              <span>Region</span>
              <select value={region ?? ''} onChange={(event) => chooseRegion(event.target.value)}>
                <option value="">All England · {data.scopes.national.trusts} trusts</option>
                {data.scopes.regions.map((item) => (
                  <option key={item.code} value={item.code}>
                    {item.name} · {item.trusts} trusts
                  </option>
                ))}
              </select>
            </label>
          )}
          {tier === 'icb' && (
            <label className="field">
              <span>ICB</span>
              <select value={icb} onChange={(event) => chooseIcb(event.target.value)}>
                {data.scopes.icbs.map((item) => (
                  <option key={item.code} value={item.code}>
                    {item.name} · {item.trusts} trusts
                  </option>
                ))}
              </select>
            </label>
          )}
          {tier === 'trust' && (
            <label className="field">
              <span>Trust board</span>
              <select value={trust} onChange={(event) => chooseTrust(event.target.value)}>
                {data.scopes.trusts.map((item) => (
                  <option key={item.code} value={item.code}>
                    {item.name} · {item.exceptions} exceptions
                  </option>
                ))}
              </select>
            </label>
          )}
          <p className="exception-scope-count">
            <b>{formatNumber(queue.trusts_in_scope)}</b>{' '}
            {queue.trusts_in_scope === 1 ? 'trust' : 'trusts'} in scope ·{' '}
            <b>{formatNumber(queue.exceptions_total)}</b> exceptions ·{' '}
            <b>{formatNumber(queue.ranked_total)}</b> ranked ·{' '}
            <b>{formatNumber(queue.held_total)}</b> held
          </p>
        </div>

        <p className="exception-scope-name">{tierLabel}</p>
      </section>

      <section className="exception-queue" aria-label="Ranked exceptions">
        <div className="chart-title">
          <h2 className="label">Ranked queue</h2>
          <span className="fine">
            Showing {formatNumber(queue.shown)} of {formatNumber(queue.ranked_total)}
          </span>
        </div>
        {data.multiple_testing && (
          <div className="exception-correction">
            <div>
              <span className="label">Tests run</span>
              <b>{formatNumber(data.multiple_testing.tests)}</b>
            </div>
            <div>
              <span className="label">p ≤ 0.05 before</span>
              <b>{formatNumber(data.multiple_testing.uncorrected_flags)}</b>
            </div>
            <div>
              <span className="label">Survive BH</span>
              <b>{formatNumber(data.multiple_testing.corrected_flags)}</b>
            </div>
            <div>
              <span className="label">Lost to BH</span>
              <b className="is-signal">{formatNumber(data.multiple_testing.lost_flags)}</b>
            </div>
            <p className="fine">
              Benjamini-Hochberg at q ≤ {data.multiple_testing.q_threshold}.{' '}
              {data.multiple_testing.description}
            </p>
          </div>
        )}
        <p className="exception-method">
          Sorted by the volume behind the gap, then by absolute standard deviations from the centre,
          then by how many rules agree. {data.materiality?.rule} This is a reading order on
          published figures, not a new composite score. Each row opens the existing signal page or
          the gate and drill-down.
        </p>

        {queue.ranked.length === 0 ? (
          <p className="empty">
            No row in this scope passes the hard gate. The held list below keeps every trust
            visible.
          </p>
        ) : (
          <ol className="exception-list">
            {queue.ranked.map((row) => (
              <ExceptionCard key={row.id} row={row} />
            ))}
          </ol>
        )}
        {queue.ranked_total > queue.shown && (
          <p className="fine exception-more">
            {formatNumber(queue.ranked_total - queue.shown)} further ranked rows are in the data
            file and stay out of this phone-sized list. The counts above are the full scope.
          </p>
        )}
      </section>

      {queue.held_total > 0 && (
        <section className="exception-held" aria-label="Held exceptions">
          <div className="chart-title">
            <h2 className="label">Held by the gate</h2>
            <span className="fine">
              Showing {formatNumber(queue.held_shown)} of {formatNumber(queue.held_total)}
            </span>
          </div>
          <div className="held-summary">
            {queue.held_by.map((item) => (
              <span key={item.check}>
                {item.check}: <b>{formatNumber(item.count)}</b>
              </span>
            ))}
          </div>
          <p className="exception-method">
            These rows are not actionable yet. Each one names the hard check that held it. A
            missing public check is shown as not available, not as a pass.
          </p>
          <ol className="exception-list">
            {queue.held.map((row) => (
              <ExceptionCard key={row.id} row={row} held />
            ))}
          </ol>
          {queue.held_total > queue.held_shown && (
            <p className="fine exception-more">
              {formatNumber(queue.held_total - queue.held_shown)} further held rows are in the data
              file. None is dropped from the counts or from the trust files.
            </p>
          )}
        </section>
      )}

      <section className="exception-thresholds" aria-label="Gate thresholds and sources">
        <div className="chart-title">
          <h2 className="label">The gate, in full</h2>
          <span className="fine">Every threshold and its source</span>
        </div>
        <div className="threshold-list">
          {data.thresholds.map((threshold) => (
            <article key={threshold.key}>
              <div className="threshold-head">
                <h3>{threshold.label}</h3>
                <span className={`gate-chip ${threshold.hard ? 'is-hard' : 'is-advisory'}`}>
                  {threshold.hard ? 'Hard check' : 'Advisory'}
                </span>
              </div>
              <p>{threshold.rule}</p>
              {threshold.key === 'denominator' && (
                <p className="fine">
                  <b>{data.summary.catchment.meaningful} of {data.summary.catchment.universe}</b>{' '}
                  trusts have a usable catchment population. The MSOA match rate is{' '}
                  {data.summary.catchment.match_rate === null
                    ? 'not available'
                    : `${data.summary.catchment.match_rate.toFixed(1)}%`}
                  ; {data.summary.catchment.below_95} trusts are below the 95% flag.
                </p>
              )}
              <a href={threshold.source} target="_blank" rel="noreferrer">
                {threshold.source_label} ↗
              </a>
            </article>
          ))}
        </div>
      </section>

      <section className="exception-caveats" aria-label="Standing caveats">
        <div className="chart-title">
          <h2 className="label">Standing caveats</h2>
          <span className="fine">Read before acting on any row</span>
        </div>
        {data.caveats.map((caveat) => (
          <article key={caveat.key}>
            <h3>{caveat.label}</h3>
            <p>{caveat.text}</p>
            <p className="fine">{caveat.applies}</p>
            <a href={caveat.source} target="_blank" rel="noreferrer">
              {caveat.source_label} ↗
            </a>
          </article>
        ))}
        <p className="fine">
          SPC detects change. It does not explain it. None of this is causal, and a signal in a
          badly coded measure is a data problem first.
        </p>
      </section>

      <section className="exception-sources" aria-label="Sources">
        <h2 className="label">Sources</h2>
        <p className="fine">
          The queue uses the existing stage 2 signal files, the stage 3 catchment file and the
          public trust index. No new data is inferred. Generated {data.generated}.
        </p>
        <p className="fine">
          <a href={data.sources.mdc} target="_blank" rel="noreferrer">
            Making Data Count ↗
          </a>{' '}
          ·{' '}
          <a href={data.sources.anhoj} target="_blank" rel="noreferrer">
            Anhoj rules ↗
          </a>{' '}
          ·{' '}
          <a href={data.sources.ihi} target="_blank" rel="noreferrer">
            IHI rules ↗
          </a>{' '}
          ·{' '}
          <a href={data.sources.catchment} target="_blank" rel="noreferrer">
            OHID catchment ↗
          </a>{' '}
          ·{' '}
          <a href={data.sources.rtt} target="_blank" rel="noreferrer">
            RTT guidance ↗
          </a>{' '}
          ·{' '}
          <a href={data.sources.imd} target="_blank" rel="noreferrer">
            IMD 2025 ↗
          </a>
        </p>
      </section>
    </div>
  );
}

import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { fetchCouplingSummary, fetchSiteIndex, fetchTrust } from '../api/client';
import type { FlowChainStage } from '../api/types';
import { DiagnosticStepper } from '../components/DiagnosticStepper';
import { formatFigure, periodLabel } from '../lib/trusts';
import './JourneyPages.css';

const STAGE_LABEL: Record<FlowChainStage, string> = {
  handover: 'Handover hours per handover',
  ae_12h: '12-hour waits per 1,000 A&E attendances',
  occupancy: 'General and acute bed occupancy',
  nctr: 'NCTR bed days per 1,000 bed days',
};

const STAGE_UNIT: Record<FlowChainStage, string> = {
  handover: 'hours',
  ae_12h: 'per 1,000',
  occupancy: '%',
  nctr: 'per 1,000',
};

function medianText(value: number | null | undefined, unit: string): string {
  if (value === null || value === undefined) return 'No peer median is held for this provider type.';
  if (unit === '%') return `Peer median ${value.toFixed(1)}%`;
  if (unit.startsWith('per ')) return `Peer median ${value.toFixed(1)}`;
  return `Peer median ${formatFigure(value, unit)}`;
}

export function DiagnosePage() {
  const { data: index, isPending: indexPending } = useQuery({
    queryKey: ['site-index'],
    queryFn: fetchSiteIndex,
    staleTime: Infinity,
  });
  const { data: coupling } = useQuery({
    queryKey: ['coupling-summary'],
    queryFn: fetchCouplingSummary,
    staleTime: Infinity,
    retry: false,
  });
  const [params, setParams] = useSearchParams();
  const requested = params.get('trust');
  const fallback = index?.pressure?.trusts?.[0]?.code ?? index?.trusts?.[0]?.code ?? '';
  const code = (requested ?? fallback).toUpperCase();
  const { data: trust, isPending, isError } = useQuery({
    queryKey: ['diagnose-trust', code],
    queryFn: () => fetchTrust(code),
    enabled: Boolean(code),
    staleTime: Infinity,
    retry: false,
  });

  function choose(value: string) {
    const next = new URLSearchParams(params);
    next.set('trust', value);
    setParams(next, { replace: false });
  }

  useEffect(() => {
    if (indexPending || !code) return;
    if (params.get('trust') === code) return;
    const next = new URLSearchParams(params);
    next.set('trust', code);
    setParams(next, { replace: true });
  }, [code, indexPending, params, setParams]);

  if (indexPending || isPending) {
    return (
      <div className="container page">
        <p className="eyebrow">Diagnose</p>
        <p className="lede">Loading the flow chain…</p>
      </div>
    );
  }

  if (isError || !trust) {
    return (
      <div className="container page">
        <p className="eyebrow">Diagnose</p>
        <h1 className="display">No trust with this code.</h1>
        <p className="lede">
          Open <Link to="/triage">Triage</Link> and choose a trust from the ranked table.
        </p>
      </div>
    );
  }

  const flow = trust.flow_chain;
  const capacity = trust.local_capacity;
  const stages = flow?.rate ? (Object.keys(STAGE_LABEL) as FlowChainStage[]) : [];

  return (
    <div className="container page journey-page">
      <header className="page-head">
        <p className="eyebrow">Working path · step 2</p>
        <h1 className="display">Why is the pressure there?</h1>
        <p className="lede">
          The flow chain, the local care capacity and the published coupling test. Each is a reading
          of the same trust, not a causal proof.
        </p>
      </header>

      <DiagnosticStepper current={2} />

      <section className="journey-picked" aria-label="Chosen trust">
        <label className="field">
          <span>Trust carried from Triage</span>
          <select value={code} onChange={(event) => choose(event.target.value)}>
            {(index?.trusts ?? [])
              .slice()
              .sort((left, right) => left.name.localeCompare(right.name, 'en-GB'))
              .map((item) => (
                <option key={item.code} value={item.code}>
                  {item.name}
                </option>
              ))}
          </select>
        </label>
        <p className="fine">
          {trust.region ?? 'England'} · {trust.provider_type_label ?? trust.type}. The address keeps
          the trust code, so the next step opens on the same trust.
        </p>
      </section>

      <section aria-label="Flow chain">
        <div className="chart-title">
          <h2 className="label">The flow chain</h2>
          <span className="fine">
            {flow?.period ? periodLabel(flow.period) : 'No period held'}
          </span>
        </div>
        {flow ? (
          <>
            <p className="journey-reading">
              First breach: <b>{flow.first_breach ?? 'none'}</b>. The reading is{' '}
              <b>{flow.label}</b>.
            </p>
            <div className="table-wrap" tabIndex={0}>
              <table className="results-table journey-table">
                <thead>
                  <tr>
                    <th scope="col">Stage</th>
                    <th scope="col">This trust</th>
                    <th scope="col">Above the acute median</th>
                  </tr>
                </thead>
                <tbody>
                  {stages.map((stage) => (
                    <tr key={stage}>
                      <th scope="row">{STAGE_LABEL[stage]}</th>
                      <td className="mono">
                        {flow.rate?.[stage] === undefined
                          ? 'Not held'
                          : formatFigure(flow.rate[stage], STAGE_UNIT[stage])}
                      </td>
                      <td className="mono">
                        {flow.deltas?.[stage] === undefined
                          ? 'Not held'
                          : `${flow.deltas[stage] > 0 ? '+' : ''}${formatFigure(
                              flow.deltas[stage],
                              STAGE_UNIT[stage],
                            )}`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="fine">
              The first stage above the acute median sets the label. The median is a comparison, not
              a target. <Link to={`/flowchain?trust=${trust.code}`}>Read all four stages and the rule →</Link>
            </p>
          </>
        ) : (
          <p className="fine">
            This provider has no flow-chain row. The four stages are published for acute trusts only;
            no value is imputed. <Link to="/flowchain">Open the flow-chain method →</Link>
          </p>
        )}
      </section>

      <section aria-label="Local capacity">
        <div className="chart-title">
          <h2 className="label">Local care capacity</h2>
          <span className="fine">Counted inside the acute core catchment</span>
        </div>
        {capacity ? (
          <div className="journey-capacity">
            <article>
              <span className="label">GP practices per 100,000 residents</span>
              <b>{capacity.gp_practices_per_100000 === null ? '—' : capacity.gp_practices_per_100000.toFixed(1)}</b>
              <span className="fine">{medianText(capacity.gp_practices_peer_median, 'per 100,000')}</span>
              <span className="fine">
                {capacity.gp_practices_vs_peer === null
                  ? 'No difference can be computed.'
                  : `${capacity.gp_practices_vs_peer > 0 ? '+' : ''}${capacity.gp_practices_vs_peer.toFixed(1)} against the peer median.`}
              </span>
            </article>
            <article>
              <span className="label">Care-home beds per 1,000 people aged 75+</span>
              <b>
                {capacity.care_home_beds_per_1000_75plus === null
                  ? '—'
                  : capacity.care_home_beds_per_1000_75plus.toFixed(1)}
              </b>
              <span className="fine">{medianText(capacity.care_home_beds_peer_median, 'per 1,000')}</span>
              <span className="fine">
                {capacity.care_home_beds_vs_peer === null
                  ? 'No difference can be computed.'
                  : `${capacity.care_home_beds_vs_peer > 0 ? '+' : ''}${capacity.care_home_beds_vs_peer.toFixed(1)} against the peer median.`}
              </span>
            </article>
          </div>
        ) : (
          <p className="fine">
            No local-capacity row is held for this provider. GP practices and care-home beds are
            counted for acute trusts with a core catchment; no value is imputed.
          </p>
        )}
        {capacity?.insight && <p className="journey-insight">{capacity.insight}</p>}
      </section>

      <section aria-label="Coupling">
        <div className="chart-title">
          <h2 className="label">Coupling</h2>
          <span className="fine">National test, not a trust verdict</span>
        </div>
        <p>
          {coupling?.summary
            ? `${coupling.summary.pairs} pairs are tested nationally; ${coupling.summary.withheld} is withheld. The lead test is ${
                coupling.summary.lead_clear ? 'clear' : 'not clear'
              }. No trust-level causal claim is made.`
            : 'The coupling summary is not in this build.'}{' '}
          <Link to="/coupling">Open the pairs and the lead test →</Link>
        </p>
      </section>

      <div className="journey-next">
        <Link className="button-link" to={`/validate?${new URLSearchParams({ ...Object.fromEntries(params), trust: code }).toString()}`}>
          Continue to Validate →
        </Link>
        <p className="fine">
          Validate checks the correction, the sample size and the caveat before you act on this
          trust.
        </p>
      </div>

      <section className="method-block" aria-label="Method">
        <h2 className="label">Method</h2>
        <p>
          Sources: NHS England monthly statistics for the flow stages, the ODS and CQC care directory
          for local capacity, and the published RTT and DM01 files for coupling. Period:{' '}
          {flow?.period ? periodLabel(flow.period) : 'the latest month in each source'}. Rule: a stage
          is compared with the acute median for the same month. The first stage above that median sets
          the label. The median is not a target and the label is not a cause.
        </p>
        <p className="fine">
          No peer median is invented. Where the local-capacity file has no median for the provider
          type, this page says so. The older <Link to="/flowchain">flow-chain table</Link>,{' '}
          <Link to="/capacity">local-capacity page</Link> and <Link to="/coupling">coupling page</Link>{' '}
          remain available.
        </p>
      </section>
    </div>
  );
}

import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { fetchPopulationFlow, fetchSiteIndex } from '../api/client';
import {
  formatInsightValueWithUnit,
  stageLatestAndPrevious,
} from '../lib/insightsDoor';
import { periodLabel } from '../lib/trusts';

const FLOW_LABELS: Record<string, string> = {
  'front-door pressure': 'Front-door pressure',
  'back-door block': 'Back-door block',
  'whole-path': 'Whole-path',
  'no breach': 'No breach',
  incomplete: 'Not labelled',
};

const FLOW_ORDER = ['front-door pressure', 'back-door block', 'whole-path', 'no breach', 'incomplete'];

const STAGE_UNITS: Record<string, string> = {
  handover: 'hours lost per 100 handovers',
  ae_12h: 'waits per 1,000 attendances',
  occupancy: 'per cent',
  nctr: 'bed days per 100 occupied bed days',
};

const STAGE_LABELS: Record<string, string> = {
  handover: 'Ambulance handover',
  ae_12h: 'A&E 12-hour waits',
  occupancy: 'Bed occupancy',
  nctr: 'NCTR bed days',
};

function formatCount(value: number): string {
  return new Intl.NumberFormat('en-GB', { maximumFractionDigits: 0 }).format(value);
}

export function InsightsFlowPage() {
  const { data: index, isPending: indexPending, isError: indexError } = useQuery({
    queryKey: ['site-index'],
    queryFn: fetchSiteIndex,
    staleTime: Infinity,
  });
  const { data: flowData, isPending: flowPending, isError: flowError } = useQuery({
    queryKey: ['population-flow'],
    queryFn: fetchPopulationFlow,
    staleTime: Infinity,
  });

  const flow = index?.flow;
  const delayed = index?.systems?.delayed;
  const systemNote = index?.systems?.note;
  const flowchain = flowData?.flowchain;
  const nctr = flowData?.nctr;
  const handover = flowData?.handover;
  const corridor = flowData?.corridor;
  const latestMonth = flow?.months?.[flow.months.length - 1] ?? null;
  const nctrTop = nctr
    ? [...nctr.rows].sort((a, b) => b.share_occupied - a.share_occupied).slice(0, 5)
    : [];
  const handoverTop = handover ? handover.concentration.top.slice(0, 5) : [];

  return (
    <div className="insights-page">
      <header className="insights-hero">
        <p className="insights-eyebrow">Insights · System flow</p>
        <h1>Flow through hospital and the wider system.</h1>
        <p className="insights-lede">
          A patient&apos;s path moves from arrival, to admission, to a bed, to discharge. This page
          shows the published stages the atlas holds, the acute flow-chain reading and the wider
          system measures around discharge and handover. Each figure keeps its source and period.
          Where a flow measure is not held, the page says so and draws no number.
        </p>
      </header>

      {(indexPending || flowPending) && (
        <p className="insights-panel">Loading the flow data…</p>
      )}
      {(indexError || flowError) && (
        <section className="insights-panel insights-gap">
          <h2>The flow data is not available.</h2>
          <p>One of the exported flow files is missing from this build.</p>
        </section>
      )}

      {!indexPending && !flowPending && !indexError && !flowError && (
        <>
          <section className="insights-section" aria-labelledby="national-flow-heading">
            <div className="insights-section-head">
              <h2 id="national-flow-heading">The national path we can draw</h2>
              <p className="insights-note">
                These are separate published monthly totals, not a linked patient record. Each
                stage keeps its own latest period; they are not all the same month, so the stages
                should be read as a sequence of published counts, not added together or followed
                patient by patient.
              </p>
            </div>
            {flow && latestMonth && (
              <p className="insights-callout" role="note">
                <strong>{periodLabel(latestMonth.period)}:</strong> {latestMonth.sentence}
              </p>
            )}
            {flow && flow.stages.length > 0 ? (
              <div className="insights-grid">
                {flow.stages.map((stage) => {
                  const { latest, previous } = stageLatestAndPrevious(stage);
                  return (
                    <article className="insights-stage-card" key={stage.key}>
                      <p className="insights-kicker">{stage.short}</p>
                      <h3>{stage.label}</h3>
                      <p className="insights-stage-value">
                        {latest
                          ? formatInsightValueWithUnit(latest.value, stage.unit)
                          : 'No figure held'}
                      </p>
                      <p className="insights-small">
                        {latest ? periodLabel(latest.period) : 'No period held'}
                        {previous
                          ? ` · previous ${formatInsightValueWithUnit(previous.value, stage.unit)} (${periodLabel(previous.period)})`
                          : ''}
                      </p>
                      <p>{stage.note}</p>
                      {stage.standard && (
                        <p className="insights-small">Standard: {stage.standard}</p>
                      )}
                      <p className="insights-source">Source: {stage.source}</p>
                    </article>
                  );
                })}
              </div>
            ) : (
              <p className="insights-panel">The national flow stages are not held in this build.</p>
            )}
            {flow && <p className="insights-small">{flow.sources}</p>}
          </section>

          {flowchain && (
            <section className="insights-section" aria-labelledby="flowchain-heading">
              <div className="insights-section-head">
                <h2 id="flowchain-heading">Where the path breaks first: acute trusts</h2>
                <p className="insights-note">
                  {flowchain.meta.not_score} {flowchain.meta.rule}
                </p>
                <p className="insights-small">
                  Period: {flowchain.meta.period_label}. Universe: {flowchain.meta.universe} acute
                  trusts. Source: NHS England Ambulance Management Information; A&amp;E Attendances
                  and Emergency Admissions; Bed Availability and Occupancy; and Discharge Ready Date.
                </p>
              </div>
              <div className="insights-flow-counts" aria-label="Flow chain readings">
                {FLOW_ORDER.map((key) => (
                  <div key={key} className="insights-flow-count">
                    <span>{FLOW_LABELS[key] ?? key}</span>
                    <b>{flowchain.meta.counts[key] ?? 0}</b>
                    <small>trusts</small>
                  </div>
                ))}
              </div>
              <div className="insights-table-wrap" tabIndex={0} role="region" aria-label="Flow chain medians table">
                <table className="insights-table">
                  <caption>
                    Peer medians for the four stages in {flowchain.meta.period_label}. A trust is
                    compared with the median acute trust on rates, not raw counts.
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">Stage</th>
                      <th scope="col">Peer median</th>
                      <th scope="col">Unit used for the test</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(['handover', 'ae_12h', 'occupancy', 'nctr'] as const).map((stage) => (
                      <tr key={stage}>
                        <th scope="row">{STAGE_LABELS[stage]}</th>
                        <td>{flowchain.meta.medians.acute?.[stage]?.toFixed(1) ?? '—'}</td>
                        <td>{STAGE_UNITS[stage]}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="insights-small">
                {flowchain.meta.missing_note} The full table for every acute trust is on the{' '}
                <Link to="/flowchain">flow chain page</Link>.
              </p>
            </section>
          )}

          <section className="insights-section" aria-labelledby="wider-system-heading">
            <div className="insights-section-head">
              <h2 id="wider-system-heading">Wider system: discharge and handover</h2>
              <p className="insights-note">
                These figures sit around the hospital path: delayed discharge, handover delays,
                corridor care and the estimated cost of a delayed bed day. They come from separate
                published collections and do not follow one patient through the system.
              </p>
            </div>

            <div className="insights-grid">
              {nctr && (
                <article className="insights-stage-card">
                  <p className="insights-kicker">Discharge</p>
                  <h3>NCTR bed days</h3>
                  <p className="insights-stage-value">
                    {formatCount(nctr.england.bed_days)} bed days
                  </p>
                  <p className="insights-small">
                    England, {periodLabel(nctr.period)} · {nctr.rows.length} trusts in the table
                  </p>
                  <p>
                    {nctr.england.share_occupied.toFixed(2)}% of occupied bed days in England
                    were NCTR bed days.
                  </p>
                  <p className="insights-source">Source: {nctr.source}</p>
                  <p className="insights-small">{nctr.note}</p>
                  {nctrTop.length > 0 && (
                    <details className="insights-details">
                      <summary>Show the five highest shares of occupied bed days</summary>
                      <div className="insights-table-wrap" tabIndex={0} role="region" aria-label="NCTR top trusts table">
                        <table className="insights-table">
                          <caption>
                            NCTR bed days and share of occupied bed days, {periodLabel(nctr.period)}.
                            Source: {nctr.source}.
                          </caption>
                          <thead>
                            <tr>
                              <th scope="col">Trust</th>
                              <th scope="col">Share of occupied bed days</th>
                              <th scope="col">NCTR bed days</th>
                            </tr>
                          </thead>
                          <tbody>
                            {nctrTop.map((row) => (
                              <tr key={row.code}>
                                <th scope="row">
                                  <Link to={`/trusts/${row.code}`}>{row.name}</Link>
                                  <span className="insights-subline">{row.code}</span>
                                </th>
                                <td>{row.share_occupied.toFixed(2)}%</td>
                                <td>{formatCount(row.bed_days)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </details>
                  )}
                </article>
              )}

              {handover && (
                <article className="insights-stage-card">
                  <p className="insights-kicker">Handover</p>
                  <h3>Ambulance handover delays</h3>
                  <p className="insights-stage-value">
                    {formatCount(handover.concentration.total_hours)} hours lost
                  </p>
                  <p className="insights-small">
                    {handover.concentration.trusts} trusts · {periodLabel(handover.period)}
                  </p>
                  <p>
                    The 10 trusts with the highest hours hold{' '}
                    <strong>{handover.concentration.top10_share}%</strong> of all hours lost.{' '}
                    {handover.concentration.half_trusts} trusts (
                    {handover.concentration.half_share_of_trusts}%) account for half of the hours.
                  </p>
                  <p className="insights-source">Source: {handover.source}</p>
                  {handoverTop.length > 0 && (
                    <details className="insights-details">
                      <summary>Show the five trusts with the most hours lost</summary>
                      <div className="insights-table-wrap" tabIndex={0} role="region" aria-label="Handover top trusts table">
                        <table className="insights-table">
                          <caption>
                            Ambulance handover hours lost and handovers, {periodLabel(handover.period)}.
                            Source: {handover.source}.
                          </caption>
                          <thead>
                            <tr>
                              <th scope="col">Trust</th>
                              <th scope="col">Hours lost</th>
                              <th scope="col">Handovers</th>
                            </tr>
                          </thead>
                          <tbody>
                            {handoverTop.map((row) => (
                              <tr key={row.code}>
                                <th scope="row">
                                  <Link to={`/trusts/${row.code}`}>{row.name}</Link>
                                  <span className="insights-subline">{row.code}</span>
                                </th>
                                <td>{row.hours.toLocaleString('en-GB', { maximumFractionDigits: 1 })}</td>
                                <td>{formatCount(row.handovers)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </details>
                  )}
                </article>
              )}

              {corridor && (
                <article className="insights-stage-card">
                  <p className="insights-kicker">Corridor care</p>
                  <h3>Corridor care (experimental collection)</h3>
                  <p className="insights-stage-value">
                    {corridor.rows.length} trusts in the collection
                  </p>
                  <p className="insights-small">{periodLabel(corridor.period)}</p>
                  <p>
                    The atlas holds a separate experimental trust-level collection for corridor
                    care. It is not the same collection as temporary escalation spaces, so the two
                    are not added together or treated as one measure.
                  </p>
                  <p className="insights-source">Source: {corridor.source}</p>
                  <p className="insights-small">{corridor.temporary}</p>
                  <p className="insights-actions">
                    <Link to="/corridor-care" className="insights-link insights-link--quiet">
                      Open the corridor care page
                    </Link>
                  </p>
                </article>
              )}

              {delayed && (
                <article className="insights-stage-card">
                  <p className="insights-kicker">Delayed discharge</p>
                  <h3>Bed days and estimated cost</h3>
                  <p className="insights-stage-value">
                    {formatCount(delayed.bed_days)} bed days
                  </p>
                  <p className="insights-small">
                    {periodLabel(delayed.period)} · estimate
                  </p>
                  <p>
                    At £{formatCount(delayed.rate)} a bed day, the implied cost is{' '}
                    <strong>£{formatCount(delayed.cost)}</strong>. This is an estimate, not an
                    accounting figure.
                  </p>
                  <p className="insights-source">Source: {delayed.source}</p>
                  <p className="insights-small">{delayed.note}</p>
                </article>
              )}
            </div>
          </section>

          <section className="insights-section" aria-labelledby="flow-gaps-heading">
            <div className="insights-section-head">
              <h2 id="flow-gaps-heading">What this page cannot show</h2>
              <p className="insights-note">
                The atlas holds published totals, not linked patient records. These flow measures
                are not held; none of them is replaced with a guess or a zero.
              </p>
            </div>
            <div className="insights-panel insights-gap">
              <ul className="insights-list">
                <li>
                  <strong>Linked patient journey after discharge:</strong> not held. The atlas
                  cannot follow a patient from A&amp;E to a ward, to discharge and into social care
                  or a care home, and cannot show readmissions after discharge. The published
                  monthly totals above come from separate collections and do not link person to
                  person.
                </li>
                <li>
                  <strong>Temporary escalation spaces:</strong> not held. {corridor?.temporary ??
                    'No public trust-level series for temporary escalation spaces is published. Corridor care is a separate experimental collection.'}
                </li>
                <li>
                  <strong>Social care destination and care-home flow:</strong> not held as a flow.
                  Care-home beds are held only as capacity per 1,000 people aged 75+ on the{' '}
                  <Link to="/capacity">capacity page</Link>, not as the place a discharged patient
                  goes.
                </li>
                <li>
                  <strong>Patients who left A&amp;E without being seen:</strong> not held. The
                  monthly A&amp;E provider table the atlas holds has no such column.
                </li>
                <li>
                  <strong>Emergency admissions as a share of all admissions:</strong> not held. The
                  atlas holds emergency admissions, but not all admissions.
                </li>
              </ul>
            </div>
            {systemNote && <p className="insights-small">{systemNote}</p>}
          </section>

          <p className="insights-actions">
            <Link to="/flowchain" className="insights-link insights-link--quiet">
              Full acute flow chain table
            </Link>
            <Link to="/flow" className="insights-link insights-link--quiet">
              Monthly flow snapshot
            </Link>
            <Link to="/discharge-flow" className="insights-link insights-link--quiet">
              Discharge flow
            </Link>
            <Link to="/handover-delays" className="insights-link insights-link--quiet">
              Handover delays
            </Link>
          </p>
        </>
      )}
    </div>
  );
}

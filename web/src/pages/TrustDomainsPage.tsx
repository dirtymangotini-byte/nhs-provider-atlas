import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { fetchTrustDomains } from '../api/client';
import type { NoFScoreRow } from '../api/types';
import { metricValue, scoreLabel, scoredDomains } from '../lib/nof';
import './TrustDomainsPage.css';

function ScoreRow({ row }: { row: NoFScoreRow }) {
  return (
    <article className="nof-score-row" aria-label={row.label}>
      <div className="nof-score-head">
        <h4>{row.label}</h4>
        <span className="nof-score-big">{row.score.toFixed(2)}</span>
      </div>
      <p className="nof-raw">
        {metricValue(row.value, row.unit)} {row.unit !== '%' ? row.unit : ''}
        {row.period ? ` · ${row.period}` : ''}
      </p>
      <p className="fine">
        Rule: {row.rule}
        {row.standard !== null ? ` · standard ${row.standard}` : ''}
        {!row.nof ? ' · local measure, outside the NOF average' : ''}
      </p>
      {row.boundary ? (
        <p className="fine">
          Boundary {row.boundary.lower} to {row.boundary.upper}. Distance to nearest{' '}
          {row.distance_to_boundary?.toFixed(2)}.
        </p>
      ) : (
        <p className="fine">
          {row.boundary_note ?? 'No defensible 2025/26 boundary, so no distance is shown.'}
        </p>
      )}
    </article>
  );
}

export function TrustDomainsPage() {
  const params = useParams();
  const code = (params.code ?? '').toUpperCase();
  const { data, isPending, isError } = useQuery({
    queryKey: ['trust-domains', code],
    queryFn: () => fetchTrustDomains(code),
    enabled: Boolean(code),
    staleTime: Infinity,
    retry: false,
  });

  if (isPending) {
    return (
      <div className="container page">
        <p className="eyebrow">Trust domains</p>
        <p className="lede">Loading scores…</p>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="container page">
        <p className="eyebrow">Trust domains</p>
        <h1 className="display">No domain scores for this trust.</h1>
        <p className="lede">
          The code {code || '(none)'} has no NOF file. Go back to the{' '}
          <Link to="/trusts">trust list</Link>.
        </p>
      </div>
    );
  }

  const domains = scoredDomains(data.domain_scores);
  const scored = domains.flatMap((domain) => domain.metrics);
  const local = scored.filter((row) => !row.nof);

  return (
    <div className="container page trust-domains-page">
      <Link to={`/trusts/${data.code}`} className="back">
        ← {data.name}
      </Link>
      <p className="eyebrow">Scores by domain · 2026/27</p>
      <h1 className="display">{data.name}</h1>
      <p className="lede">
        This is a triage view, not a verdict. Each score is arithmetic on a published figure.
        Observational NHS data is confounded, so a high score does not prove a cause.
      </p>

      <p className="fine">
        <Link to={`/nof/providers/${data.code}`}>Open the published NHS England NOF extract for this trust →</Link>
      </p>

      <section className="nof-trust-summary" aria-label="Trust summary">
        <div>
          <span className="nof-count">{scoreLabel(data.average)}</span>
          <span className="label">NOF average</span>
          <p className="fine">{data.scored_metrics} NOF metrics scored</p>
        </div>
        <div>
          <span className="nof-count">{data.segment ?? '—'}</span>
          <span className="label">Published segment</span>
          <p className="fine">
            {data.published_segment !== null && data.published_segment !== undefined
              ? `Q1 2026/27. Atlas score arithmetic gives ${data.computed_segment ?? '—'}.`
              : 'No published finance row.'}
            {data.capped ? ` Held down from ${data.unadjusted_segment}.` : ''}
          </p>
        </div>
        <div>
          <span className="nof-count">
            {data.nearest_boundary ? data.nearest_boundary.value.toFixed(2) : '—'}
          </span>
          <span className="label">Nearest segment boundary</span>
          <p className="fine">
            {data.nearest_boundary
              ? `${data.nearest_boundary.distance.toFixed(2)} away`
              : 'Average not computable'}
          </p>
        </div>
      </section>

      <p className="nof-principle">
        A segment is a prompt to look, not a finding. If a domain score is high, the next step is a
        case-record review or a simulation of the mechanism, not a claim that the trust caused harm.
      </p>

      <p className="fine">
        <Link to={`/signals/${data.code}/ae_4h`}>Open the trust&apos;s signal charts →</Link> See
        whether a measure moved more than expected, and whether its rank is stable.
      </p>

      <section className="nof-block" aria-label="What could move the segment">
        <h2>What could move the segment</h2>
        {data.could_move.length === 0 ? (
          <p className="muted">
            No single metric in this trust’s scored set could reach the nearest boundary on its own.
          </p>
        ) : (
          <ul className="nof-movers">
            {data.could_move.map((mover) => (
              <li key={mover.id}>
                <strong>{mover.label}</strong>
                <span>{mover.why}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="nof-block nof-finance" aria-label="Financial override">
        <h2>Financial Deficit Override</h2>
        {data.financial_override.applied && (
          <p className="finance-hold-label">Segment held by financial override</p>
        )}
        <p>
          {data.financial_override.data_held
            ? `Published segment ${data.published_segment ?? '—'}, unadjusted ${data.published_unadjusted_segment ?? '—'}.`
            : 'No published finance plan, variance or deficit flag is held for this trust.'}{' '}
          {data.financial_override.applied
            ? `The published segment is held at ${data.financial_override.cap}.`
            : 'The published segment stands; no finance hold is applied.'}
        </p>
        <p className="fine">
          Cap at segment {data.financial_override.cap}. {data.financial_override.reason}
          {data.financial_override.data_held && (
            <>
              {' '}
              <a
                href={data.financial_override.source_url ?? 'https://www.england.nhs.uk/long-read/nhs-oversight-framework-2026-27-methodology-manual'}
                target="_blank"
                rel="noreferrer"
              >
                {data.financial_override.source ?? 'Method and Q1 source'} ↗
              </a>
              {data.financial_override.fetched
                ? ` · fetched ${data.financial_override.fetched}`
                : ''}
              . <Link to="/finance/oversight">See the rule and the peer table</Link>.
            </>
          )}
        </p>
      </section>

      {domains.length === 0 ? (
        <p className="muted">No metric has a usable rule for this trust.</p>
      ) : (
        domains.map((domain) => (
          <section className="nof-domain-block" key={domain.key} aria-label={domain.label}>
            <div className="nof-domain-head">
              <h2>{domain.label}</h2>
              <span className="nof-domain-score">{scoreLabel(domain.score)}</span>
            </div>
            <p className="fine">
              {domain.count} NOF metric{domain.count === 1 ? '' : 's'} scored
              {domain.local_count > 0 ? ` · ${domain.local_count} local measure(s)` : ''}
            </p>
            <div className="nof-score-list">
              {domain.metrics.map((row) => (
                <ScoreRow key={row.id} row={row} />
              ))}
            </div>
          </section>
        ))
      )}

      <section className="nof-context-block" aria-label="Contextual measures">
        <h2>Contextual measures</h2>
        <p>
          These are shown, not scored. Folding harm-causing incident rates or raw counts into a
          score suppresses reporting and rewards small departments. They are here for context.
        </p>
        {data.contextual.length === 0 ? (
          <p className="muted">No contextual measure is held for this trust.</p>
        ) : (
          <div className="nof-context-list">
            {data.contextual.map((row) => (
              <div className="nof-context-row" key={row.id}>
                <h3>{row.label}</h3>
                <p className="nof-raw">
                  {metricValue(row.value, row.unit)} {row.unit !== '%' ? row.unit : ''}
                  {row.period ? ` · ${row.period}` : ''}
                </p>
                <p className="fine">{row.reason}</p>
              </div>
            ))}
          </div>
        )}
      </section>

      {local.length > 0 && (
        <p className="fine">
          {local.length} local measure{local.length === 1 ? ' is' : 's are'} scored here but kept
          outside the NOF average: {local.map((row) => row.label).join(', ')}.
        </p>
      )}

      <p className="fine">
        <Link to="/metrics">How these scores are built</Link> ·{' '}
        <a
          href="https://www.england.nhs.uk/long-read/nhs-oversight-framework-2026-27-methodology-manual"
          target="_blank"
          rel="noreferrer"
        >
          NHS England method manual ↗
        </a>
      </p>
    </div>
  );
}

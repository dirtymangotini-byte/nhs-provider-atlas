import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchNoFPublishedIndex, fetchNoFPublishedVerification } from '../api/client';
import type {
  NoFPublishedMetricKind,
  NoFPublishedVerificationCategory,
  NoFPublishedVerificationMetric,
} from '../api/types';
import { ExternalLink, NoFStat, RuleBlock, SourceNote } from '../components/NoFPublishedBits';
import { NoFError, NoFLoading, NoFPage } from '../components/NoFPublishedNav';
import { shortQuarter } from '../lib/nofPublished';
import { groupDerivationGaps, unlockGuidance } from '../lib/nofVerification';

const CATEGORY_ORDER: NoFPublishedVerificationCategory[] = [
  'derived_matched',
  'score_rule_unverified',
  'summary_transform',
  'unbuilt_missing_input',
  'unverified_input_or_period',
];

const KIND_LABEL: Record<NoFPublishedMetricKind, string> = {
  base: 'Base value',
  score: 'Score',
  domain: 'Domain output',
  summary: 'Summary output',
};

function statusText(metric: NoFPublishedVerificationMetric): string {
  if (metric.category === 'derived_matched' && metric.comparison) {
    return `Compared ${metric.comparison.matched} of ${metric.comparison.rows} rows · max difference ${metric.comparison.max_abs_diff.toFixed(6)} · tolerance ${metric.comparison.tolerance}`;
  }
  return metric.reason || metric.status_note;
}

export function NoFVerificationPage() {
  const { data: index, isPending: indexPending, isError: indexError } = useQuery({
    queryKey: ['nofp-index'],
    queryFn: fetchNoFPublishedIndex,
    staleTime: Infinity,
    retry: false,
  });
  const { data: verification, isPending: verificationPending, isError: verificationError } = useQuery({
    queryKey: ['nofp-verification'],
    queryFn: fetchNoFPublishedVerification,
    staleTime: Infinity,
    retry: false,
  });
  const [category, setCategory] = useState<'all' | NoFPublishedVerificationCategory>('all');
  const [kind, setKind] = useState<'all' | NoFPublishedMetricKind>('all');
  const [search, setSearch] = useState('');

  useEffect(() => {
    setCategory('all');
    setKind('all');
    setSearch('');
  }, []);

  if (indexPending || verificationPending) return <NoFLoading label="Loading the verification record…" />;
  if (indexError || verificationError || !index || !verification) {
    return (
      <NoFPage>
        <NoFError title="The verification record is not available." />
      </NoFPage>
    );
  }

  const summary = verification.summary;
  const counts = summary.categories;
  const breakdown = summary.breakdown;
  const needle = search.trim().toLowerCase();
  const gapGroups = groupDerivationGaps(verification.derivation_gaps);
  const shown = verification.metrics.filter((metric) => {
    if (category !== 'all' && metric.category !== category) return false;
    if (kind !== 'all' && metric.kind !== kind) return false;
    if (!needle) return true;
    const guidance = unlockGuidance(metric);
    return (
      metric.code.toLowerCase().includes(needle) ||
      metric.description.toLowerCase().includes(needle) ||
      metric.domain.toLowerCase().includes(needle) ||
      metric.reason.toLowerCase().includes(needle) ||
      guidance.text.toLowerCase().includes(needle)
    );
  });

  return (
    <NoFPage className="nofp-verification-page">
      <header className="nofp-header">
        <p className="eyebrow">Published vs independently derived · pipeline check at {summary.generated_at ?? 'date not recorded'}</p>
        <h1 className="display">What matches, what is not built, and what is not published.</h1>
        <p className="lede">
          NHS England&apos;s published NOF extract and the atlas pipeline are separate. This page states plainly where the
          pipeline derived a published value from its own source data and matched it, and where no verified comparison
          exists. It does not label a code as verified unless the comparison was run.
        </p>
      </header>

      <section className="nofp-stats" aria-label="Verification headline counts">
        <NoFStat
          value={summary.published_metric_ids_total}
          label="Distinct published OF codes across six quarters"
          note={`${breakdown.individual_metric_codes} individual metric codes (${breakdown.base_metric_codes} base values + ${breakdown.score_codes} scores) + ${breakdown.domain_summary_codes} domain or summary codes (${breakdown.domain_codes} domain + ${breakdown.summary_codes} summary)`}
        />
        <NoFStat
          value={`${counts.derived_matched} derived and matched`}
          label="Codes with a same-trust, same-period comparison"
          note={`${summary.derived_metric_ids.join(', ')} · ${summary.matched_rows} of ${summary.comparison_rows} rows matched · max difference ${summary.max_abs_diff?.toFixed(6) ?? '—'}`}
          to="/nof/rankings?tab=metric"
        />
        <NoFStat
          value={`${counts.score_rule_unverified} score codes not rebuilt`}
          label="Scores whose 2026/27 rule is not published"
          note="No 2026/27 technical metric specification was found as of 20 December 2026; the published score is shown but not rebuilt from inputs."
        />
        <NoFStat
          value={`${counts.summary_transform} domain or summary outputs`}
          label="Methodology outputs, not base measures"
          note="Domain averages, domain segments, quartiles, financial override and adjusted segment codes."
        />
        <NoFStat
          value={`${counts.unbuilt_missing_input + counts.unverified_input_or_period} base measures not verified`}
          label="Input not built or not compared"
          note={`${counts.unbuilt_missing_input} input not built or not held · ${counts.unverified_input_or_period} input exists but period or definition did not match`}
        />
        <NoFStat
          value={`${summary.atlas_measures_derived} of ${summary.atlas_measures_total}`}
          label="Atlas registry measures derived"
          note={`${summary.atlas_measures_unverified} of ${summary.atlas_measures_total} atlas NOF measures are unverified or not built`}
          to="/metrics"
        />
      </section>

      <section className="nofp-panel nofp-panel--accent" aria-label="How to read 122 of 154">
        <h2>122 of 154 is not 122 verified codes</h2>
        <p>
          The figure <strong>122 of 154</strong> counts the <strong>individual metric codes</strong> in the published NOF
          extract: 76 base value codes and 46 score codes. The other 32 codes are domain and summary outputs. It is not a
          count of verified codes.
        </p>
        <p>
          <strong>{counts.derived_matched} of the 154 codes are derived and matched</strong> by the pipeline: OF0001,
          OF0005 and OF0020, covering {summary.comparison_rows} trust-quarter rows with a maximum difference of{' '}
          {summary.max_abs_diff?.toFixed(6) ?? '—'}. <strong>The remaining {summary.published_metric_ids_total - counts.derived_matched} codes are not verified.</strong>{' '}
          Of those, {counts.score_rule_unverified} are score codes under the unpublished 2026/27 rule, {counts.summary_transform}{' '}
          are domain or summary outputs, {counts.unbuilt_missing_input} are base measures whose input is not built, and{' '}
          {counts.unverified_input_or_period} are base measures where the period or definition did not match.
        </p>
        <p className="nofp-note">
          Pipeline registry generated {summary.generated_at ?? 'at an unrecorded time'}; derived source{' '}
          {summary.derived_source ?? 'not recorded'} is kept separate from published source {summary.published_source ?? 'not recorded'}.
          Method manual: <ExternalLink href={verification.method_manual_url}>NHS Oversight Framework 2026/27 methodology manual</ExternalLink>.
        </p>
      </section>

      <section className="nofp-panel" aria-labelledby="nofp-unlock-title">
        <h2 id="nofp-unlock-title">What would unlock the remaining codes</h2>
        <p className="nofp-note">
          Each missing piece has one next step. None of these steps changes a code to verified until a
          same-trust, same-period comparison is run. Any scoring rule held today is a 2025/26 rule, not a 2026/27 rule.
        </p>
        <ul className="nofp-bullets">
          <li>
            <strong>{counts.unbuilt_missing_input} base codes need a missing input.</strong> Load the input named
            in each reason, then derive and compare it. See the{' '}
            <Link to="/gaps">data gap register</Link>.
          </li>
          <li>
            <strong>{counts.unverified_input_or_period} base codes need a matching period or definition.</strong>{' '}
            Load the same reporting month and definition, then compare again. Check{' '}
            <Link to="/freshness">dataset freshness</Link> and the{' '}
            <Link to="/published">published data catalogue</Link>.
          </li>
          <li>
            <strong>{counts.score_rule_unverified} score codes need the 2026/27 technical metric specification.</strong>{' '}
            Publish or locate that specification, then rebuild each score from its base code. Existing 2025/26 rules are
            not a substitute. See <Link to="/nof/reference">thresholds and sources</Link>.
          </li>
          <li>
            <strong>{counts.summary_transform} domain or summary outputs</strong> follow from verified base
            measures and scores once their inputs are verified. No new source input is needed for the output itself.
            See <Link to="/nof/reference">thresholds and sources</Link>.
          </li>
          <li>
            <strong>{counts.derived_matched} codes are already derived and matched.</strong> No action is needed for
            those codes.
          </li>
        </ul>
      </section>

      <section className="nofp-section" aria-labelledby="nofp-derived-detail-title">
        <div className="nofp-section-head">
          <div>
            <p className="eyebrow">The verified comparisons</p>
            <h2 id="nofp-derived-detail-title">Three codes derived and matched</h2>
          </div>
          <p className="nofp-note">
            Each comparison is same trust, same period. No value is invented and no comparison is claimed for a code that
            was not run.
          </p>
        </div>
        <div className="nofp-derived-grid">
          {verification.derived.map((item) => (
            <article className="nofp-panel nofp-derived-card" key={item.code}>
              <p className="eyebrow">{item.code}</p>
              <h3>{item.description ?? 'Description not recorded'}</h3>
              <p className="nofp-verdict nofp-verdict--match">
                {item.matched} of {item.compared} rows matched
                {item.match_rate !== null ? ` (${(item.match_rate * 100).toFixed(2)}%)` : ''} · max difference{' '}
                {item.max_abs_diff?.toFixed(6) ?? '—'}
              </p>
              {item.formula ? (
                <p className="nofp-fine">
                  <strong>Formula:</strong> {item.formula}
                </p>
              ) : null}
              {item.numerator ? (
                <p className="nofp-fine">
                  <strong>Numerator:</strong> {item.numerator}
                </p>
              ) : null}
              {item.denominator ? (
                <p className="nofp-fine">
                  <strong>Denominator:</strong> {item.denominator}
                </p>
              ) : null}
              <p className="nofp-fine">
                <strong>Source dataset:</strong> {item.source_dataset_name ?? item.source_dataset ?? 'not recorded'}
                {item.source_dataset ? ` (${item.source_dataset})` : ''}
              </p>
              <p className="nofp-fine">
                <strong>Tolerance:</strong> {item.tolerance ?? 'not recorded'}
                {item.tolerance_note ? ` — ${item.tolerance_note}` : ''}
              </p>
              {item.quarters.length > 0 ? (
                <p className="nofp-fine">
                  <strong>Quarters compared:</strong> {item.quarters.map(shortQuarter).join(', ')} · reporting dates{' '}
                  {item.reporting_dates.join('; ')}
                </p>
              ) : null}
              {item.definitional_gaps ? (
                <p className="nofp-fine">
                  <strong>Definitional gaps:</strong> {String(item.definitional_gaps)}
                </p>
              ) : null}
            </article>
          ))}
        </div>
        {verification.attempted_not_verified.length > 0 ? (
          <div className="nofp-panel">
            <h3>Attempted but not verified ({verification.attempted_not_verified.length})</h3>
            <ul className="nofp-bullets">
              {verification.attempted_not_verified.map((item) => (
                <li key={item.code}>
                  <strong>{item.code}</strong> {item.description ?? ''}: {item.reason || 'no reason recorded.'}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </section>

      <section className="nofp-section" aria-labelledby="nofp-categories-title">
        <div className="nofp-section-head">
          <div>
            <p className="eyebrow">How each code is classified</p>
            <h2 id="nofp-categories-title">Categories and counts</h2>
          </div>
        </div>
        <div className="nofp-category-grid">
          {CATEGORY_ORDER.map((key) => (
            <article className={`nofp-category-card nofp-category-card--${key}`} key={key}>
              <b>{counts[key]}</b>
              <span className="nofp-stat-label">{summary.category_labels[key]}</span>
            </article>
          ))}
        </div>
      </section>

      <section className="nofp-section" aria-labelledby="nofp-all-codes-title">
        <div className="nofp-section-head">
          <div>
            <p className="eyebrow">All 154 published codes</p>
            <h2 id="nofp-all-codes-title">Every code, its status and the reason</h2>
          </div>
          <p className="nofp-note">
            No row cap. Raw reasons come from the pipeline derivation registry. Where a code has a verified scoring rule, it is
            from the 2025/26 technical specification and is labelled 2025/26, not 2026/27. No 2026/27 technical metric
            specification was found as of 20 December 2026.
          </p>
        </div>

        <div className="nofp-controls">
          <div className="nofp-controls-row">
            <div className="nofp-field nofp-field--search">
              <label htmlFor="nofp-ver-search">Search code, metric or reason</label>
              <input
                id="nofp-ver-search"
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="e.g. OF0001, cancer, period"
              />
            </div>
            <div className="nofp-field">
              <label htmlFor="nofp-ver-category">Status category</label>
              <select id="nofp-ver-category" value={category} onChange={(event) => setCategory(event.target.value as typeof category)}>
                <option value="all">All categories ({verification.metrics.length})</option>
                {CATEGORY_ORDER.map((key) => (
                  <option key={key} value={key}>
                    {summary.category_labels[key].split('.')[0]} ({counts[key]})
                  </option>
                ))}
              </select>
            </div>
            <div className="nofp-field">
              <label htmlFor="nofp-ver-kind">Code kind</label>
              <select id="nofp-ver-kind" value={kind} onChange={(event) => setKind(event.target.value as typeof kind)}>
                <option value="all">All kinds</option>
                <option value="base">Base value</option>
                <option value="score">Score</option>
                <option value="domain">Domain output</option>
                <option value="summary">Summary output</option>
              </select>
            </div>
          </div>
          <p className="nofp-status" role="status">
            Showing {shown.length} of {verification.metrics.length} published codes.
          </p>
        </div>

        {shown.length === 0 ? (
          <div className="nofp-panel nofp-empty">
            <h2>No code matches these filters.</h2>
            <p>Clear the search or status filter to see all {verification.metrics.length} codes.</p>
          </div>
        ) : (
          <div className="nofp-table-wrap" tabIndex={0} role="region" aria-label="Verification status for every published NOF code">
            <table className="nofp-table nofp-verification-table">
              <caption>
                Every published OF code across six quarters, with its pipeline derivation status. Only derived and matched
                codes were compared with the published value; all other codes are not verified.
              </caption>
              <thead>
                <tr>
                  <th scope="col">Code</th>
                  <th scope="col">Metric or output</th>
                  <th scope="col">Kind</th>
                  <th scope="col">Status</th>
                  <th scope="col">Evidence or reason</th>
                  <th scope="col">What would unlock it</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((metric) => {
                  const meta = index.metrics.find((item) => item.code === metric.code);
                  const guidance = unlockGuidance(metric);
                  return (
                    <tr key={metric.code}>
                      <th scope="row" className="nofp-code-cell">
                        {metric.code}
                        {metric.spec_code && metric.category !== 'derived_matched' ? (
                          <span className="nofp-sub">2025/26 spec rule (not 2026/27) · {metric.spec_code}</span>
                        ) : null}
                      </th>
                      <td>
                        <span className="nofp-ver-desc">{metric.description || 'Description not recorded'}</span>
                        <span className="nofp-sub">
                          {metric.domain || 'Domain not recorded'}
                          {metric.sub_domain ? ` · ${metric.sub_domain}` : ''}
                          {metric.published_in_q2 ? ' · in Q2 2026/27' : ''}
                        </span>
                      </td>
                      <td>{KIND_LABEL[metric.kind]}</td>
                      <td>
                        <span className={`nofp-status-pill nofp-status-pill--${metric.category}`}>{metric.status_label}</span>
                        <span className="nofp-sub">{metric.status_note}</span>
                      </td>
                      <td>
                        <span className="nofp-reason">{statusText(metric)}</span>
                        {metric.comparison ? (
                          <span className="nofp-sub">
                            Quarters: {metric.comparison.quarters.map(shortQuarter).join(', ')} · source{' '}
                            {metric.comparison.source_datasets.join(', ')}
                          </span>
                        ) : null}
                        {meta ? (
                          <span className="nofp-sub">
                            Published in {meta.quarters.map(shortQuarter).join(', ')}
                          </span>
                        ) : null}
                        {meta?.rule ? <RuleBlock rule={meta.rule} compact /> : null}
                      </td>
                      <td>
                        <span className="nofp-reason">
                          <strong>What would unlock it:</strong> {guidance.text}
                        </span>
                        {guidance.links.length > 0 ? (
                          <span className="nofp-sub">
                            {guidance.links.map((link, position) => (
                              <span key={link.to}>
                                {position > 0 ? ' · ' : ''}
                                <Link to={link.to}>{link.label}</Link>
                              </span>
                            ))}
                          </span>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="nofp-section" aria-labelledby="nofp-atlas-measures-title">
        <details className="nofp-panel nofp-details">
          <summary>
            <h2 id="nofp-atlas-measures-title">
              Atlas registry measures ({summary.atlas_measures_total}): {summary.atlas_measures_derived} derived,{' '}
              {summary.atlas_measures_unverified} not verified
            </h2>
          </summary>
          <p className="nofp-note">
            The existing atlas NOF layer holds {summary.atlas_measures_total} measures in its registry. This list is from the
            same pipeline snapshot as the verification above.
          </p>
          <div className="nofp-table-wrap" tabIndex={0} role="region" aria-label="Atlas registry measures and status">
            <table className="nofp-table">
              <caption>Atlas NOF registry measures with derivation status and reason from the pipeline snapshot.</caption>
              <thead>
                <tr>
                  <th scope="col">Measure</th>
                  <th scope="col">Applies to</th>
                  <th scope="col">Axis</th>
                  <th scope="col">Status</th>
                  <th scope="col">Mapped published codes</th>
                  <th scope="col">Reason</th>
                </tr>
              </thead>
              <tbody>
                {verification.atlas_measures.map((measure) => (
                  <tr key={measure.key}>
                    <th scope="row">
                      {measure.label}
                      <span className="nofp-sub">{measure.key} · {measure.domain}</span>
                    </th>
                    <td>{measure.applies_to}</td>
                    <td>{measure.axis}</td>
                    <td>
                      <span className={`nofp-status-pill nofp-status-pill--${measure.status === 'derived' ? 'derived_matched' : 'unbuilt_missing_input'}`}>
                        {measure.status === 'derived' ? 'Derived' : 'Not verified'}
                      </span>
                    </td>
                    <td>{measure.metric_ids.length > 0 ? measure.metric_ids.join(', ') : '—'}</td>
                    <td>
                      <span className="nofp-reason">{measure.reason}</span>
                      <span className="nofp-sub">
                        <strong>What would unlock it:</strong>{' '}
                        {measure.status === 'derived'
                          ? 'No action: this measure is already derived.'
                          : 'Load or align the input named in the reason, then derive and compare the measure.'}{' '}
                        {measure.status === 'derived' ? null : <Link to="/gaps">Data gap register</Link>}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
        {verification.derivation_gaps.length > 0 ? (
          <details className="nofp-panel nofp-details">
            <summary>
              <h2>Derivation gaps recorded by the pipeline ({verification.derivation_gaps.length})</h2>
            </summary>
            <div aria-label="Derivation gaps grouped by missing input">
              <h3>Grouped by missing input ({gapGroups.length})</h3>
              <ul className="nofp-bullets">
                {gapGroups.map((group) => (
                  <li key={group.key}>
                    <strong>{group.metricId}</strong>: {group.label} — {group.count}{' '}
                    {group.count === 1 ? 'gap' : 'gaps'} across {group.quarters.length}{' '}
                    {group.quarters.length === 1 ? 'quarter' : 'quarters'}
                    {group.quarters.length > 0 ? ` (${group.quarters.map(shortQuarter).join(', ')})` : ''}.{' '}
                    {group.links.map((link, position) => (
                      <span key={link.to}>
                        {position > 0 ? ' · ' : ''}
                        <Link to={link.to}>{link.label}</Link>
                      </span>
                    ))}
                  </li>
                ))}
              </ul>
            </div>
            <h3>All recorded gaps ({verification.derivation_gaps.length})</h3>
            <ul className="nofp-bullets">
              {verification.derivation_gaps.map((gap, position) => {
                const item = gap as Record<string, unknown>;
                return (
                  <li key={`${String(item.metric_id ?? 'gap')}-${position}`}>
                    <strong>{String(item.metric_id ?? 'Gap')}</strong> {String(item.quarter ?? '')} {String(item.reporting_date ?? '')}:{' '}
                    {String(item.gap ?? 'reason not recorded')}
                  </li>
                );
              })}
            </ul>
          </details>
        ) : null}
      </section>

      <section className="nofp-panel" aria-label="Verification notes">
        <h2>Notes on this record</h2>
        <ul className="nofp-bullets">
          {summary.notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
        <p className="nofp-note">
          <Link to="/nof/reference">Thresholds and sources</Link> · <Link to="/nof/about">How this extract is built</Link> ·{' '}
          <ExternalLink href="https://www.england.nhs.uk/long-read/nhs-oversight-framework-2026-27-methodology-manual/">
            NHS Oversight Framework 2026/27 methodology manual
          </ExternalLink>
        </p>
      </section>

      <SourceNote>
        Verification data: pipeline derivation registry generated {summary.generated_at ?? 'at an unrecorded time'}, from the
        full NPD ingest snapshot. Published values: NHS England published NOF quarterly CSV extracts. Contact between the
        two is only claimed where a same-trust, same-period comparison was run.
      </SourceNote>
    </NoFPage>
  );
}

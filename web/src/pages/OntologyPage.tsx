import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { fetchNoFIndex } from '../api/client';
import type { NoFMetric, NoFRule } from '../api/types';
import { axisLabel, groupByDomain } from '../lib/nof';
import './OntologyPage.css';

function ruleParameter(rule: NoFRule): string {
  if (rule.type === 'target_spread') {
    return `${rule.standard ?? '—'}% national standard, ${rule.higher_is_better ? 'higher' : 'lower'} is better.`;
  }
  if (rule.type === 'banded') {
    return (rule.bands ?? []).map((band) => band.text).join(' · ');
  }
  if (rule.type === 'floor_spread') {
    return `Floor ${rule.floor ?? '—'}; above it, ${rule.best ?? '—'} to ${rule.worst ?? '—'}.`;
  }
  return 'No absolute standard. Ranked across the trusts in this atlas.';
}

function MetricCard({ metric }: { metric: NoFMetric }) {
  return (
    <article className="nof-metric" aria-label={metric.label}>
      <div className="nof-metric-top">
        <span className={`nof-axis ${metric.axis}`}>{axisLabel(metric.axis)}</span>
        <span className={`nof-held ${metric.held ? 'yes' : 'no'}`}>
          {metric.held ? 'Data held' : metric.nof ? 'Not held' : 'Local'}
        </span>
      </div>
      <h4>{metric.label}</h4>
      <p className="fine">
        {metric.source}
        {metric.cadence ? ` · ${metric.cadence}` : ''}
      </p>
      {metric.rule ? (
        <p className="nof-rule-line">
          <strong>{metric.rule.label}</strong>: {ruleParameter(metric.rule)}
        </p>
      ) : (
        <p className="nof-gap-line">
          {metric.contextual_reason ??
            metric.missing_reason ??
            'Context only. This measure is never folded into a score.'}
        </p>
      )}
      {metric.boundary && (
        <p className="fine">
          Fixed boundary {metric.boundary.lower} to {metric.boundary.upper} ({metric.boundary.n}{' '}
          trust-month values in 2025/26).
        </p>
      )}
    </article>
  );
}

export function OntologyPage() {
  const { data, isPending, isError } = useQuery({
    queryKey: ['nof'],
    queryFn: fetchNoFIndex,
    staleTime: Infinity,
    retry: false,
  });

  if (isPending) {
    return (
      <div className="container page">
        <p className="eyebrow">Metric layer</p>
        <p className="lede">Loading the registry…</p>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="container page">
        <p className="eyebrow">Metric layer</p>
        <h1 className="display">The metric registry is not available.</h1>
        <p className="lede">The generated NOF file is missing from this build.</p>
      </div>
    );
  }

  const groups = groupByDomain(data.domains, data.metrics);
  const coverage = data.coverage;
  const rules = Object.entries(data.rules);

  return (
    <div className="container page ontology-page">
      <p className="eyebrow">Metric layer · {data.year}</p>
      <h1 className="display">What the scores can and cannot say</h1>
      <p className="lede">
        This is a triage and hypothesis tool, not proof. It shows where a credible anomaly sits,
        whether it is likely a data artefact, and which mechanism needs simulation or case-record
        review. Observational NHS data is confounded, so a score never proves cause.
      </p>

      <p className="fine">
        <Link to="/signals">Open the signal explorer →</Link> The separate statistical layer
        tests whether a figure moved more than expected, and whether its rank is stable.
      </p>
      <p className="fine">
        <Link to="/data/metric">See one metric across every provider →</Link> Pick any metric in
        the Data door, rank every provider that holds it, and see which providers are missing.
      </p>

      <section className="nof-counts" aria-label="Registry coverage">
        <div>
          <span className="nof-count">{coverage.registry}</span>
          <span className="label">metrics in the registry</span>
        </div>
        <div>
          <span className="nof-count">{coverage.scoring}</span>
          <span className="label">tagged scoring</span>
        </div>
        <div>
          <span className="nof-count">{coverage.contextual}</span>
          <span className="label">tagged contextual</span>
        </div>
        <div>
          <span className="nof-count">{coverage.with_rule}</span>
          <span className="label">with a usable rule</span>
        </div>
        <div>
          <span className="nof-count">
            {coverage.nof_held}/{coverage.nof}
          </span>
          <span className="label">NOF metrics held</span>
        </div>
        <div>
          <span className="nof-count">{coverage.trusts_scored}</span>
          <span className="label">trusts scored</span>
        </div>
      </section>

      <section className="nof-block" aria-label="How to read the axes">
        <h2>Two axes, not one list</h2>
        <p>
          <strong>Scoring</strong> means a published rule turns the figure into 1.00–4.00.{' '}
          <strong>Contextual</strong> means we show the figure but never fold it into a score.
          Scoring harm-causing incident rates, for example, rewards under-reporting, so those
          measures stay contextual. Local atlas measures are shown beside NOF metrics and are
          excluded from the NOF average.
        </p>
      </section>

      <section className="nof-block" aria-label="Segment boundaries">
        <h2>Segment boundaries are fixed for the year</h2>
        <p>
          The official method fixes {data.year} boundaries at one standard deviation around the{' '}
          {data.standard_year} national mean average score: {data.boundaries.average_mean} ±{' '}
          {data.boundaries.average_sd}. The thresholds are 1.94, 2.34 and 2.77. They are not
          re-quartiled each quarter.{' '}
          <a href={data.boundaries.source_url} target="_blank" rel="noreferrer">
            Method manual ↗
          </a>
        </p>
        <p className="fine">
          Metric boundaries use the unweighted mean and population standard deviation of
          trust-month values in {data.standard_year}. A boundary needs at least three values. Where
          it cannot be computed, the page says so.
        </p>
      </section>

      <section className="nof-block nof-override" aria-label="Financial deficit override">
        <h2>Financial Deficit Override</h2>
        <p>
          A planned deficit, a missed financial plan, or deficit support funding caps the segment
          at {data.financial_override.cap}, whatever the clinical score. The atlas now holds the
          published Q1 2026/27 finance fields and applies the rule from the published deficit
          flag. The published adjusted segment stays the official segment.
        </p>
        <ol>
          {data.financial_override.tests.map((test) => (
            <li key={test}>{test}</li>
          ))}
        </ol>
      </section>

      <section className="nof-block" aria-label="Domains">
        <h2>Seven delivery domains</h2>
        <div className="nof-domain-table table-wrap" tabIndex={0}>
          <table className="results-table">
            <thead>
              <tr>
                <th scope="col">Domain</th>
                <th scope="col">Metrics</th>
                <th scope="col">Scoring</th>
                <th scope="col">Contextual</th>
                <th scope="col">Held</th>
              </tr>
            </thead>
            <tbody>
              {groups.map((group) => (
                <tr key={group.key}>
                  <td className="name-cell">
                    {group.label}
                    <span className="subline">{group.description}</span>
                  </td>
                  <td>{group.metrics.length}</td>
                  <td>{group.scoring}</td>
                  <td>{group.contextual}</td>
                  <td>{group.held}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="nof-block" aria-label="Scoring rules">
        <h2>The four scoring rules</h2>
        <div className="nof-rules">
          {rules.map(([key, rule]) => (
            <article className="nof-rule" key={key}>
              <h3>{rule.label}</h3>
              <p>{rule.description}</p>
              <p className="fine">
                <a href={rule.source_url} target="_blank" rel="noreferrer">
                  {rule.source} ↗
                </a>
              </p>
            </article>
          ))}
        </div>
        <p className="fine">
          The threshold and parameters live in the pipeline registry, not in this page. The page
          only reads them.
        </p>
      </section>

      <section className="nof-block" aria-label="Registry by domain">
        <h2>The registry, by domain</h2>
        {groups.map((group) => (
          <details className="nof-domain" key={group.key}>
            <summary>
              <span>{group.label}</span>
              <span className="fine">
                {group.metrics.length} metrics · {group.scoring} scoring · {group.contextual}{' '}
                contextual · {group.held} held
              </span>
            </summary>
            <div className="nof-metrics">
              {group.metrics.map((metric) => (
                <MetricCard key={metric.id} metric={metric} />
              ))}
            </div>
          </details>
        ))}
      </section>

      <section className="nof-block" aria-label="Honest gap">
        <h2>The honest gap</h2>
        <p>
          We hold {coverage.nof_held} of the {coverage.nof} NOF metrics at trust level and do not
          hold {coverage.nof_missing}. We do not invent a value or a score for a missing metric.
          Each gap below says what the measure would need.
        </p>
        <details className="nof-gaps">
          <summary>
            {data.gaps.length} metrics with no usable score
          </summary>
          <div className="table-wrap" tabIndex={0}>
            <table className="results-table">
              <thead>
                <tr>
                  <th scope="col">Metric</th>
                  <th scope="col">Why there is no score</th>
                </tr>
              </thead>
              <tbody>
                {data.gaps.map((gap) => (
                  <tr key={gap.id}>
                    <td className="name-cell">
                      {gap.label}
                      <span className="subline">{gap.domain}</span>
                    </td>
                    <td>{gap.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
        <p className="fine">
          A held value with no honest rule is still shown on a trust page as context. A held metric
          that no trust reports is not treated as zero.
        </p>
      </section>

      <p className="fine">
        Coverage: {coverage.nof_held} of {coverage.nof} NOF metrics held at trust level. Local
        measures: {coverage.local}. Boundary metrics: {coverage.with_boundary}. Sources:{' '}
        <a
          href="https://www.england.nhs.uk/long-read/nhs-oversight-framework-2026-27"
          target="_blank"
          rel="noreferrer"
        >
          Oversight Framework annex B ↗
        </a>
        . This page states what cannot be computed rather than filling it.
      </p>
    </div>
  );
}

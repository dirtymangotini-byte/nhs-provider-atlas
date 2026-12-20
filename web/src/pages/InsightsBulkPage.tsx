import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  fetchBulkInsights,
  fetchDataDoorCatalog,
  fetchDataDoorProfile,
  fetchDataDoorProvidersIndex,
} from '../api/client';
import type { BulkComparison, BulkTimeSeries } from '../api/bulk-types';
import type { DataDoorMetric } from '../api/data-door-types';
import { formatDoorDate, formatDoorValue, latestFor } from '../lib/dataDoorV2';
import { formatCount } from '../components/PublishedFreshness';

function normaliseTrust(raw: string): string {
  if (!raw) return 'trust-R0A';
  return raw.startsWith('trust-') ? raw : `trust-${raw.toUpperCase()}`;
}

function TimeSeriesPanel({
  metric,
  trustKey,
  trustName,
}: {
  metric: BulkTimeSeries | undefined;
  trustKey: string;
  trustName: string;
}) {
  const { data: catalog } = useQuery({
    queryKey: ['data-door-catalog'],
    queryFn: fetchDataDoorCatalog,
    staleTime: Infinity,
    retry: false,
  });
  const { data: profile, isPending } = useQuery({
    queryKey: ['data-door-profile', trustKey],
    queryFn: () => fetchDataDoorProfile(trustKey),
    enabled: Boolean(trustKey),
    staleTime: Infinity,
    retry: false,
  });
  const meta = catalog?.metrics.find((item) => item.id === metric?.metric_id);
  const points = metric && profile ? (profile.m[metric.metric_id] ?? []) : [];
  const ordered = useMemo(() => [...points], [points]);

  if (!metric) {
    return (
      <p className="insights-small">
        No new bulk metric in this extract has three or more published periods for a trust, so no
        time series can be shown.
      </p>
    );
  }

  return (
    <div className="insights-panel">
      <p className="insights-small">
        {metric.label} · {metric.period_count} period labels across {formatCount(metric.providers)}{' '}
        trusts. {formatCount(metric.providers_with_3_or_more_periods)} trusts have three or more
        periods for this measure.
      </p>
      <p className="insights-small">
        Source:{' '}
        <a href={metric.source_url} target="_blank" rel="noreferrer">
          {metric.source} <span aria-hidden="true">↗</span>
        </a>{' '}
        · fetched {formatDoorDate(metric.fetched_at)} · {metric.extract}
      </p>
      <p className="data-note">{metric.note}</p>
      {isPending && <p className="insights-small">Loading {trustName}&apos;s series…</p>}
      {!isPending && ordered.length === 0 && (
        <p className="insights-small">
          {trustName} has no published value for this measure in the extract. It is not shown as
          zero.
        </p>
      )}
      {ordered.length > 0 && (
        <>
          <p className="insights-small">
            Published values for {trustName}, in period order. No average, control limit,
            special-cause signal or England total is computed on this page; the table shows the
            published values only.
          </p>
          <div
            className="data-table-wrap"
            tabIndex={0}
            role="region"
            aria-label={`Time series for ${trustName}: ${metric.label}`}
          >
            <table className="data-table">
              <caption className="data-caption">
                {metric.label} for {trustName}: period and published value. Source {metric.source}.
              </caption>
              <thead>
                <tr>
                  <th scope="col">Period</th>
                  <th scope="col">Published value</th>
                </tr>
              </thead>
              <tbody>
                {ordered.map(([period, value]) => (
                  <tr key={period}>
                    <th scope="row">{period}</th>
                    <td>{formatDoorValue(value, metric.unit)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {meta?.extract && (
            <p className="data-note">
              <span className="data-chip is-held">Full extract</span> {meta.extract}.
            </p>
          )}
        </>
      )}
    </div>
  );
}

function ComparisonPanel({
  entry,
  metric,
  trustKey,
  trustName,
  trustValue,
}: {
  entry: BulkComparison | undefined;
  metric: DataDoorMetric | undefined;
  trustKey: string;
  trustName: string;
  trustValue: [string, string | number] | null;
}) {
  if (!entry) {
    return (
      <p className="insights-small">
        No comparison can be shown for this metric because fewer than two trusts hold a value in the
        extract.
      </p>
    );
  }
  const numericValue =
    trustValue && typeof trustValue[1] === 'number' && !Number.isNaN(trustValue[1])
      ? trustValue[1]
      : null;
  const relation =
    numericValue === null
      ? null
      : numericValue === entry.median
        ? 'equal to'
        : numericValue > entry.median
          ? 'above'
          : 'below';
  const gap = numericValue === null ? null : Math.abs(numericValue - entry.median);

  return (
    <div className="insights-panel">
      <p className="insights-small">
        Latest period in this extract: <strong>{entry.period}</strong> ·{' '}
        {formatCount(entry.providers)} trusts hold a value. {entry.note}
      </p>
      <div className="insights-fact-grid">
        <div>
          <span>{trustName}</span>
          <b>
            {trustValue
              ? formatDoorValue(trustValue[1], entry.unit)
              : 'Not held for this trust'}
          </b>
          <small>
            {trustValue
              ? `Published period ${trustValue[0]}`
              : 'The trust has no value for this measure in the extract; it is not zero.'}
          </small>
        </div>
        <div>
          <span>Simple median of trusts with a value</span>
          <b>{formatDoorValue(entry.median, entry.unit)}</b>
          <small>
            Simple middle value of {formatCount(entry.providers)} published trust values · not a
            national statistic
          </small>
        </div>
        <div>
          <span>Lowest published value</span>
          <b>{formatDoorValue(entry.lowest.value, entry.unit)}</b>
          <small>{entry.lowest.name}</small>
        </div>
        <div>
          <span>Highest published value</span>
          <b>{formatDoorValue(entry.highest.value, entry.unit)}</b>
          <small>{entry.highest.name}</small>
        </div>
      </div>
      {numericValue !== null && relation && gap !== null && (
        <p className="insights-small">
          {trustName} is <strong>{relation}</strong> the simple median by{' '}
          {formatDoorValue(gap, entry.unit)}. This is a simple comparison with the median of the
          trusts that report the measure, not a national benchmark or a threshold.
        </p>
      )}
      <p className="insights-small">
        Source:{' '}
        {metric ? (
          <a href={metric.source_url} target="_blank" rel="noreferrer">
            {metric.source} <span aria-hidden="true">↗</span>
          </a>
        ) : (
          'Source is listed on the metric page'
        )}{' '}
        · fetched {formatDoorDate(metric?.fetched_at)} ·{' '}
        {metric?.extract ? <span className="data-chip is-held">Full extract</span> : 'Extract type on metric page'}
      </p>
      <p className="data-note">
        <Link to={`/data/metric?metric=${encodeURIComponent(entry.metric_id)}`}>
          Open the full provider table for {entry.label}
        </Link>{' '}
        · trust key <span className="mono">{trustKey}</span>
      </p>
    </div>
  );
}

function FlowPanel({
  title,
  description,
  metricIds,
  unit,
  note,
  trustName,
  values,
  catalog,
}: {
  title: string;
  description: string;
  metricIds: string[];
  unit: string;
  note: string;
  trustName: string;
  values: Record<string, [string, string | number][]> | undefined;
  catalog: DataDoorMetric[] | undefined;
}) {
  const rows = metricIds.map((id) => {
    const meta = catalog?.find((item) => item.id === id);
    const series = values?.[id] ?? [];
    const latest = series.length > 0 ? series[series.length - 1] : null;
    return {
      id,
      label: meta?.label ?? id,
      unit: meta?.unit ?? unit,
      period: latest ? latest[0] : null,
      value: latest ? latest[1] : null,
      source: meta?.source,
      sourceUrl: meta?.source_url,
      fetchedAt: meta?.fetched_at,
    };
  });
  const held = rows.filter((row) => row.value !== null);

  return (
    <div className="insights-panel">
      <h3>{title}</h3>
      <p className="insights-small">{description}</p>
      <p className="data-note">{note}</p>
      {held.length === 0 ? (
        <p className="insights-small">
          {trustName} has no published values for this group in the extract. Nothing is drawn or
          shown as zero.
        </p>
      ) : (
        <div
          className="data-table-wrap"
          tabIndex={0}
          role="region"
          aria-label={`${title} for ${trustName}`}
        >
          <table className="data-table">
            <caption className="data-caption">
              {title} for {trustName}. Latest published period held for each stage.
            </caption>
            <thead>
              <tr>
                <th scope="col">Published stage</th>
                <th scope="col">Latest period</th>
                <th scope="col">Published value</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <th scope="row">{row.label}</th>
                  <td>{row.period ?? 'Not held for this trust'}</td>
                  <td>
                    {row.value !== null
                      ? formatDoorValue(row.value, row.unit)
                      : 'Not held for this trust'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {held.length > 0 && (
        <p className="data-note">
          Source:{' '}
          {held[0].sourceUrl ? (
            <a href={held[0].sourceUrl} target="_blank" rel="noreferrer">
              {held[0].source} <span aria-hidden="true">↗</span>
            </a>
          ) : (
            held[0].source
          )}{' '}
          · fetched {formatDoorDate(held[0].fetchedAt)}
        </p>
      )}
    </div>
  );
}

export function InsightsBulkPage() {
  const [searchParams] = useSearchParams();
  const initialTrust = normaliseTrust(searchParams.get('trust') ?? '');
  const initialMetric = searchParams.get('metric') ?? '';
  const [trustKey, setTrustKey] = useState(initialTrust);
  const [seriesMetricId, setSeriesMetricId] = useState(initialMetric);
  const [comparisonMetricId, setComparisonMetricId] = useState(initialMetric);

  const { data: insights, isPending, isError } = useQuery({
    queryKey: ['bulk-insights'],
    queryFn: fetchBulkInsights,
    staleTime: Infinity,
    retry: false,
  });
  const { data: catalog } = useQuery({
    queryKey: ['data-door-catalog'],
    queryFn: fetchDataDoorCatalog,
    staleTime: Infinity,
    retry: false,
  });
  const { data: providersIndex } = useQuery({
    queryKey: ['data-door-providers-index'],
    queryFn: fetchDataDoorProvidersIndex,
    staleTime: Infinity,
    retry: false,
  });

  const trustOptions = useMemo(
    () =>
      (providersIndex ?? [])
        .filter((row) => row.key.startsWith('trust-') && row.has_data)
        .sort((left, right) => left.name.localeCompare(right.name)),
    [providersIndex],
  );
  const selectedTrustKey = trustOptions.some((row) => row.key === trustKey)
    ? trustKey
    : trustOptions[0]?.key ?? trustKey;
  const selectedTrustName =
    trustOptions.find((row) => row.key === selectedTrustKey)?.name ?? selectedTrustKey;

  const { data: profile } = useQuery({
    queryKey: ['data-door-profile', selectedTrustKey],
    queryFn: () => fetchDataDoorProfile(selectedTrustKey),
    enabled: Boolean(selectedTrustKey),
    staleTime: Infinity,
    retry: false,
  });

  const seriesOptions = insights?.time_series ?? [];
  const comparisonOptions = insights?.comparisons ?? [];
  const seriesMetric =
    seriesOptions.find((item) => item.metric_id === seriesMetricId) ?? seriesOptions[0];
  const comparisonEntry =
    comparisonOptions.find((item) => item.metric_id === comparisonMetricId) ?? comparisonOptions[0];

  useEffect(() => {
    if (seriesMetric && seriesMetric.metric_id !== seriesMetricId) {
      setSeriesMetricId(seriesMetric.metric_id);
    }
  }, [seriesMetric, seriesMetricId]);
  useEffect(() => {
    if (comparisonEntry && comparisonEntry.metric_id !== comparisonMetricId) {
      setComparisonMetricId(comparisonEntry.metric_id);
    }
  }, [comparisonEntry, comparisonMetricId]);

  const comparisonMetric = catalog?.metrics.find(
    (metric) => metric.id === comparisonEntry?.metric_id,
  );
  const trustComparisonValue =
    profile && comparisonEntry ? latestFor(profile, comparisonEntry.metric_id) : null;

  if (isPending) {
    return (
      <div className="insights-page">
        <header className="insights-hero">
          <p className="insights-eyebrow">Insights door · Bulk data</p>
          <h1>New bulk data: time series, comparisons and flows.</h1>
        </header>
        <p className="insights-small">Loading the bulk Insights extracts…</p>
      </div>
    );
  }

  if (isError || !insights) {
    return (
      <div className="insights-page">
        <header className="insights-hero">
          <p className="insights-eyebrow">Insights door · Bulk data</p>
          <h1>New bulk data: time series, comparisons and flows.</h1>
        </header>
        <p className="insights-small" role="status">
          The bulk Insights extracts are not available in this build. The other Insights tools still
          load.
        </p>
        <p className="insights-actions">
          <Link to="/insights" className="insights-link insights-link--quiet">
            Back to the Insights door
          </Link>
        </p>
      </div>
    );
  }

  return (
    <div className="insights-page bulk-insights-page">
      <header className="insights-hero">
        <p className="insights-eyebrow">Insights door · Bulk data</p>
        <h1>New bulk data: time series, comparisons and flows.</h1>
        <p className="insights-lede">
          These are the provider series brought in from the newer nhs-public-data snapshot. The
          selected series are full extracts of chosen published tables, filtered to atlas trusts.
          The rest of the 5.3 billion rows is summarised only on the{' '}
          <Link to="/data/bulk">Data door bulk page</Link> and is not shipped row by row.
        </p>
      </header>

      <section className="insights-panel" aria-labelledby="bulk-insights-controls">
        <h2 id="bulk-insights-controls">Choose a trust and measures</h2>
        <div className="insights-control-grid">
          <label className="insights-field">
            <span>Trust</span>
            <select
              value={selectedTrustKey}
              onChange={(event) => setTrustKey(event.target.value)}
              disabled={trustOptions.length === 0}
            >
              {trustOptions.length === 0 && <option value={selectedTrustKey}>{selectedTrustKey}</option>}
              {trustOptions.map((trust) => (
                <option key={trust.key} value={trust.key}>
                  {trust.name}
                </option>
              ))}
            </select>
          </label>
          <label className="insights-field">
            <span>Time series measure</span>
            <select
              value={seriesMetric?.metric_id ?? ''}
              onChange={(event) => setSeriesMetricId(event.target.value)}
            >
              {seriesOptions.map((item) => (
                <option key={item.metric_id} value={item.metric_id}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          <label className="insights-field">
            <span>Comparison measure</span>
            <select
              value={comparisonEntry?.metric_id ?? ''}
              onChange={(event) => setComparisonMetricId(event.target.value)}
            >
              {comparisonOptions.map((item) => (
                <option key={item.metric_id} value={item.metric_id}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p className="insights-small">
          Source snapshot: nhs-public-data release {insights.snapshot.release}, commit{' '}
          <span className="mono">{insights.snapshot.commit.slice(0, 12)}</span>, manifest run{' '}
          {formatDoorDate(insights.snapshot.manifest_run_date)}. Every figure below carries its own
          source and fetch date.
        </p>
      </section>

      <section className="insights-section" id="time-series" aria-labelledby="bulk-time-title">
        <div className="insights-section-head">
          <p className="insights-kicker">01 · Time series</p>
          <h2 id="bulk-time-title">A trust across published periods</h2>
          <p className="insights-small">
            Pick a measure with three or more periods. The table shows the published values for the
            selected trust in period order, with the period and source.
          </p>
        </div>
        <TimeSeriesPanel
          metric={seriesMetric}
          trustKey={selectedTrustKey}
          trustName={selectedTrustName}
        />
      </section>

      <section className="insights-section" id="comparisons" aria-labelledby="bulk-compare-title">
        <div className="insights-section-head">
          <p className="insights-kicker">02 · Comparisons</p>
          <h2 id="bulk-compare-title">One trust against the trusts that report</h2>
          <p className="insights-small">
            The comparison shows the selected trust&apos;s latest published value next to the simple
            median, lowest and highest of the trusts that hold the measure in this extract. It is
            not a peer-group model and applies no threshold.
          </p>
        </div>
        <ComparisonPanel
          entry={comparisonEntry}
          metric={comparisonMetric}
          trustKey={selectedTrustKey}
          trustName={selectedTrustName}
          trustValue={trustComparisonValue}
        />
      </section>

      <section className="insights-section" id="flows" aria-labelledby="bulk-flow-title">
        <div className="insights-section-head">
          <p className="insights-kicker">03 · Flows</p>
          <h2 id="bulk-flow-title">Published stages for the selected trust</h2>
          <p className="insights-small">
            These panels show the published stage counts for the selected trust. They are not a
            patient-level pathway: the atlas cannot compute patient-level flows from these
            aggregated tables, so it does not draw one.
          </p>
        </div>
        <FlowPanel
          title={insights.flows.ambulance_handovers.title}
          description={insights.flows.ambulance_handovers.description}
          metricIds={insights.flows.ambulance_handovers.metric_ids}
          unit={insights.flows.ambulance_handovers.unit}
          note={insights.flows.ambulance_handovers.note}
          trustName={selectedTrustName}
          values={profile?.m}
          catalog={catalog?.metrics}
        />
        <FlowPanel
          title={insights.flows.patient_safety_harm.title}
          description={insights.flows.patient_safety_harm.description}
          metricIds={insights.flows.patient_safety_harm.metric_ids}
          unit={insights.flows.patient_safety_harm.unit}
          note={insights.flows.patient_safety_harm.note}
          trustName={selectedTrustName}
          values={profile?.m}
          catalog={catalog?.metrics}
        />
      </section>

      <section className="insights-panel" aria-labelledby="bulk-limits">
        <h2 id="bulk-limits">What cannot be computed here</h2>
        <ul className="insights-list">
          <li>
            No national total or England average is calculated for the new series because the
            selected tables are provider extracts and a trust-level sum would not be a complete
            national figure.
          </li>
          <li>
            No special-cause or SPC signal is calculated on this page; the time-series table shows
            published values only.
          </li>
          <li>
            No rate, standard or threshold is invented. A missing trust value is shown as not held,
            never as zero.
          </li>
          <li>
            Raw bulk rows and the giant Facts and Dimensions tables stay in nhs-public-data and are
            not shipped to the browser.
          </li>
        </ul>
      </section>

      <p className="insights-actions">
        <Link to="/data/bulk" className="insights-link insights-link--quiet">
          Open the bulk data summary
        </Link>
        <Link to="/insights" className="insights-link insights-link--quiet">
          Back to the Insights door
        </Link>
      </p>
    </div>
  );
}

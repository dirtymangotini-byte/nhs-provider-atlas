import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchNoFIndex, fetchSiteIndex } from '../api/client';
import { CsvTableButton } from '../components/CsvButton';
import type { NoFIndex, SiteIndex } from '../api/types';
import { formatCount, formatDate } from '../components/PublishedFreshness';
import {
  PROVIDER_TYPE_ORDER,
  providerTypeOptions,
  segmentThresholdLabel,
} from '../lib/dataDoor';
import { providerTypeLabel } from '../lib/format';

type LeagueRow = {
  code: string;
  name: string;
  average: number | null;
  segment: number | null;
  scored_metrics: number;
  near_boundary: boolean;
  provider_type: string;
  provider_type_label: string;
};

function buildRows(nof: NoFIndex, index: SiteIndex): LeagueRow[] {
  const byCode = new Map(index.trusts.map((trust) => [trust.code, trust]));
  return nof.trusts.map((trust) => {
    const info = byCode.get(trust.code);
    const type = info?.provider_type ?? 'unknown';
    return {
      code: trust.code,
      name: trust.name,
      average: trust.average,
      segment: trust.segment,
      scored_metrics: trust.scored_metrics,
      near_boundary: trust.near_boundary,
      provider_type: type,
      provider_type_label: info?.provider_type_label ?? providerTypeLabel(type),
    };
  });
}

function typeSortOrder(type: string): number {
  const order = PROVIDER_TYPE_ORDER.indexOf(type);
  return order === -1 ? PROVIDER_TYPE_ORDER.length : order;
}

function averageLabel(row: LeagueRow): string {
  if (row.average === null) return 'Not scored';
  return row.average.toFixed(2);
}

export function DataLeaguePage() {
  const { data: nof, isPending: nofPending, isError: nofError } = useQuery({
    queryKey: ['nof-index'],
    queryFn: fetchNoFIndex,
    staleTime: Infinity,
  });
  const { data: index, isPending: indexPending, isError: indexError } = useQuery({
    queryKey: ['site-index'],
    queryFn: fetchSiteIndex,
    staleTime: Infinity,
  });
  const [providerType, setProviderType] = useState('');
  const [segment, setSegment] = useState('');
  const [query, setQuery] = useState('');

  const rows = useMemo(() => (nof && index ? buildRows(nof, index) : []), [nof, index]);

  const shown = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return rows
      .filter((row) => !providerType || row.provider_type === providerType)
      .filter((row) => segment === '' || String(row.segment ?? '') === segment)
      .filter(
        (row) =>
          !needle ||
          row.name.toLowerCase().includes(needle) ||
          row.code.toLowerCase().includes(needle),
      )
      .sort((left, right) => {
        const typeDifference = typeSortOrder(left.provider_type) - typeSortOrder(right.provider_type);
        if (typeDifference !== 0) return typeDifference;
        if (left.average === null && right.average === null) {
          return left.name.localeCompare(right.name, 'en-GB');
        }
        if (left.average === null) return 1;
        if (right.average === null) return -1;
        if (left.average !== right.average) return left.average - right.average;
        return left.name.localeCompare(right.name, 'en-GB');
      });
  }, [rows, providerType, segment, query]);

  if (nofPending || indexPending) {
    return (
      <div className="data-page">
        <header className="data-hero">
          <p className="data-eyebrow">Data door · League table &amp; oversight</p>
          <h1>League table and oversight.</h1>
        </header>
        <p className="data-status">Loading the Oversight Framework table…</p>
      </div>
    );
  }

  if (nofError || indexError || !nof || !index) {
    return (
      <div className="data-page">
        <header className="data-hero">
          <p className="data-eyebrow">Data door · League table &amp; oversight</p>
          <h1>League table and oversight.</h1>
        </header>
        <p className="data-status" role="status">
          The NHS Oversight Framework table is not available in this build.
        </p>
        <p className="data-note">
          Return to the <Link to="/data">Data door</Link> or open the{' '}
          <Link to="/metrics">metric ontology</Link>.
        </p>
      </div>
    );
  }

  const types = providerTypeOptions();
  const segments = nof.boundaries.thresholds.map((threshold) => threshold.segment);
  const allSegments = [...new Set([...segments, ...rows.map((row) => row.segment).filter((value): value is number => value !== null)])].sort(
    (left, right) => left - right,
  );

  return (
    <div className="data-page">
      <header className="data-hero">
        <p className="data-eyebrow">Data door · League table &amp; oversight</p>
        <h1>League table and oversight.</h1>
        <p className="data-lede">
          The NHS Oversight Framework {nof.year} league table and segment view for{' '}
          {formatCount(nof.coverage.trusts)} trusts, by published provider type. The table shows
          the published average metric score, the published segment and how many NOF metrics were
          scored. Where no metric is scored, the average is not shown as zero.
        </p>
      </header>

      <p className="data-note">
        Looking for one measure across every provider, not just trusts?{' '}
        <Link to="/data/metric">See one metric across every provider →</Link> Pick any metric, sort or
        rank the values, and see which providers have data and which do not.
      </p>

      <p className="data-note">
        New:{' '}
        <Link to="/nof">NHS England&apos;s published NOF extract</Link> has an overview map, rankings by metric and domain,
        a page for every trust and a verification record. <Link to="/nof/rankings">Open NOF rankings →</Link>
      </p>

      <section className="data-summary" aria-label="Oversight Framework coverage">
        <div className="data-summary-card">
          <b>
            {formatCount(nof.coverage.trusts_scored)} of {formatCount(nof.coverage.trusts)}
          </b>
          <span>Trusts with a NOF average</span>
          <small>
            {nof.coverage.trusts - nof.coverage.trusts_scored} trusts have no scored metric in this
            build
          </small>
        </div>
        <div className="data-summary-card">
          <b>
            {nof.coverage.scored_metrics} scored
          </b>
          <span>Metrics in the scoring set</span>
          <small>
            {nof.coverage.nof_held} of {nof.coverage.nof} NOF measures held · {nof.coverage.nof_missing}{' '}
            not held
          </small>
        </div>
        <div className="data-summary-card">
          <b>{nof.year}</b>
          <span>Oversight Framework year</span>
          <small>
            Thresholds fixed from standard year {nof.standard_year} · generated{' '}
            {formatDate(nof.generated)}
          </small>
        </div>
      </section>

      <section className="data-section" aria-labelledby="segment-view-title">
        <div className="data-section-head">
          <h2 id="segment-view-title">Segment view by provider type</h2>
          <p className="data-note">
            Counts of trusts by published NOF segment and published provider type. The threshold
            column comes from the fixed {nof.year} boundaries.
          </p>
        </div>
        <div
          className="data-table-wrap"
          tabIndex={0}
          role="region"
          aria-label="NOF segments by provider type"
        >
          <table className="data-table" id="league-segments-table">
            <caption className="data-caption">
              Trusts by published NOF segment and provider type, with the fixed average-score
              threshold for each segment.
            </caption>
            <thead>
              <tr>
                <th scope="col">Segment</th>
                <th scope="col">Average score threshold</th>
                {types.map((type) => (
                  <th scope="col" className="num" key={type.key}>
                    {type.label}
                  </th>
                ))}
                <th scope="col" className="num">
                  Total
                </th>
              </tr>
            </thead>
            <tbody>
              {allSegments.map((segmentNumber) => {
                const segmentRows = rows.filter((row) => row.segment === segmentNumber);
                return (
                  <tr key={segmentNumber}>
                    <th scope="row">Segment {segmentNumber}</th>
                    <td>{segmentThresholdLabel(nof, segmentNumber)}</td>
                    {types.map((type) => (
                      <td className="num" key={type.key}>
                        {segmentRows.filter((row) => row.provider_type === type.key).length}
                      </td>
                    ))}
                    <td className="num">
                      <b>{segmentRows.length}</b>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="csv-action">
          <CsvTableButton
            tableId="league-segments-table"
            filename={`nof-segments-by-type-${nof.year}`}
            meta={{
              source: 'NHS England Oversight Framework published league table',
              period: nof.standard_year ? `Standard year ${nof.standard_year}` : 'Latest published',
              note: 'Counts by published segment and provider type with fixed average-score thresholds.',
            }}
          />
        </div>
        <p className="data-note">
          {nof.boundaries.method} Source:{' '}
          <a href={nof.boundaries.source_url} target="_blank" rel="noreferrer">
            {nof.boundaries.source} ↗
          </a>
          . Segment figures are the published segment in the NOF file, generated{' '}
          {formatDate(nof.generated)}.
        </p>
      </section>

      <section className="data-section" aria-labelledby="league-table-title">
        <div className="data-section-head">
          <h2 id="league-table-title">NOF league table</h2>
          <p className="data-note">
            Ordered by provider type, then by NOF average metric score lowest first. A lower
            average is not a verdict; it is arithmetic on the published measures. Rows with no
            scored metric are kept at the end of their provider type with the average shown as
            not scored.
          </p>
        </div>

        <div className="compare-controls">
          <div className="data-field">
            <label htmlFor="league-search">Search trusts</label>
            <input
              id="league-search"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Trust name or ODS code"
            />
          </div>
          <div className="data-field">
            <label htmlFor="league-type">Provider type</label>
            <select
              id="league-type"
              value={providerType}
              onChange={(event) => setProviderType(event.target.value)}
            >
              <option value="">All provider types</option>
              {types.map((type) => (
                <option key={type.key} value={type.key}>
                  {type.label}
                </option>
              ))}
            </select>
          </div>
          <div className="data-field">
            <label htmlFor="league-segment">Segment</label>
            <select
              id="league-segment"
              value={segment}
              onChange={(event) => setSegment(event.target.value)}
            >
              <option value="">All segments</option>
              {allSegments.map((value) => (
                <option key={value} value={String(value)}>
                  Segment {value}
                </option>
              ))}
            </select>
          </div>
        </div>
        <p className="data-status" role="status">
          Showing {formatCount(shown.length)} of {formatCount(rows.length)} trusts.
        </p>
        <p className="data-note" role="status">
          Coverage: {formatCount(rows.filter((row) => row.average !== null || row.segment !== null).length)} of{' '}
          {formatCount(rows.length)} trusts hold a published NOF average or segment;{' '}
          {formatCount(rows.filter((row) => row.average === null && row.segment === null).length)}{' '}
          missing (not held).
        </p>

        {shown.length === 0 ? (
          <p className="data-panel data-empty">No trust matches these filters.</p>
        ) : (
          <>
          <div
            className="data-table-wrap"
            tabIndex={0}
            role="region"
            aria-label="NOF league table by provider type"
          >
            <table className="data-table" id="league-table">
              <caption className="data-caption">
                NHS Oversight Framework {nof.year} league table: average metric score, published
                segment and scored metric count for each trust, ordered within provider type by
                average lowest first.
              </caption>
              <thead>
                <tr>
                  <th scope="col">Trust</th>
                  <th scope="col">Provider type</th>
                  <th scope="col" className="num">
                    NOF average
                  </th>
                  <th scope="col" className="num">
                    Published segment
                  </th>
                  <th scope="col" className="num">
                    Scored metrics
                  </th>
                  <th scope="col">Near boundary</th>
                  <th scope="col">Open</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((row) => (
                  <tr key={row.code}>
                    <th scope="row">
                      <Link to={`/data/find?trust=${row.code}`}>{row.name}</Link>
                      <span className="subline">{row.code}</span>
                    </th>
                    <td>{row.provider_type_label}</td>
                    <td className="num">
                      {averageLabel(row)}
                      {row.average === null && (
                        <span className="subline">No scored metric</span>
                      )}
                    </td>
                    <td className="num">
                      {row.segment !== null ? `Segment ${row.segment}` : 'Not held'}
                    </td>
                    <td className="num">{row.scored_metrics}</td>
                    <td>{row.average === null ? '—' : row.near_boundary ? 'Yes' : 'No'}</td>
                    <td>
                      <Link to={`/trusts/${row.code}/domains`}>NOF detail</Link>
                      <span className="subline">
                        <Link to={`/data/find?trust=${row.code}`}>Data profile</Link>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="csv-action">
            <CsvTableButton
              tableId="league-table"
              filename={`nof-league-table-${nof.year}`}
              meta={{
                source: 'NHS England Oversight Framework published league table',
                period: `Oversight Framework year ${nof.year}`,
                note: 'Exports exactly the rows shown. 2025/26 technical metric rules where shown; not 2026/27 rules.',
              }}
            />
          </div>
          </>
        )}
      </section>

      <section className="data-callout" aria-label="About the NOF scores and gaps">
        <h2>What the scores can and cannot say</h2>
        <p>{nof.principle}</p>
        <p>
          The atlas holds {nof.coverage.nof_held} of {nof.coverage.nof} Oversight Framework
          measures and does not hold {nof.coverage.nof_missing}. It scores {nof.coverage.scored_metrics}{' '}
          metrics and shows a score for {formatCount(nof.coverage.trusts_scored)} trusts. A gap is
          kept as a gap; the atlas does not fill it with an estimate.
        </p>
        <p className="data-note">
          {nof.financial_override.rule}{' '}
          <a href={nof.financial_override.source_url} target="_blank" rel="noreferrer">
            {nof.financial_override.source} ↗
          </a>
          . <Link to="/metrics">How these scores are built</Link> ·{' '}
          <Link to="/data/sources">Sources and dataset counts</Link> ·{' '}
          <Link to="/data">Back to the Data door</Link>
        </p>
      </section>
    </div>
  );
}

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchFinance } from '../api/client';
import type { DataSource, FinanceGroup, FinanceTrust } from '../api/types';
import './FinancePage.css';

function signed(value: number | string | null | undefined, suffix = '%'): string {
  if (value === undefined || value === null || value === '') return '—';
  if (typeof value === 'string') return value;
  const sign = value > 0 ? '+' : '';
  return `${sign}${value.toFixed(2)}${suffix}`;
}

function sourceFor(group: FinanceGroup): string {
  if (group.key === 'mental_health_community') return 'league_mh';
  if (group.key === 'ambulance') return 'league_ambulance';
  return 'league_acute';
}

function Sources({ sources, keys }: { sources: Record<string, DataSource>; keys: string[] }) {
  return (
    <p className="fine finance-sources">
      {keys.map((key, index) => {
        const source = sources[key];
        if (!source) return null;
        const urls = source.urls ?? [source.url];
        return (
          <span key={key}>
            {index > 0 ? ' · ' : ''}
            {urls.map((url, urlIndex) => (
              <span key={url}>
                {urlIndex > 0 ? ' · ' : ''}
                <a href={url} target="_blank" rel="noreferrer">
                  {source.label}
                  {source.url_labels?.[urlIndex] ? ` (${source.url_labels[urlIndex]})` : ''} ↗
                </a>
              </span>
            ))}{' '}
            <span>fetched {source.fetched}</span>
          </span>
        );
      })}
    </p>
  );
}

function Badge({ row }: { row: FinanceTrust }) {
  if (!row.badge) return <span className="muted">—</span>;
  return (
    <span className="finance-badge">
      <strong>{row.badge.label}</strong>
      <span>Published segment {row.badge.segment}, unadjusted {row.badge.unadjusted_segment}.</span>
      <span>Trigger: {row.badge.trigger}.</span>
    </span>
  );
}

function Row({ row }: { row: FinanceTrust }) {
  if (!row.available) {
    return (
      <tr>
        <th scope="row">
          {row.name}
          <span className="subline">{row.code} · {row.provider_type_label}</span>
        </th>
        <td colSpan={8} className="muted">
          {row.reason ?? 'No published finance row for this provider.'}
        </td>
      </tr>
    );
  }
  return (
    <tr className={row.badge ? 'is-held' : undefined}>
      <th scope="row" data-label="Provider">
        <Link to={`/trusts/${row.code}`}>{row.name}</Link>
        <span className="subline">
          {row.code} · {row.provider_type_label} · finance rank {row.position}
        </span>
      </th>
      <td data-label="Planned 2026/27">
        {signed(row.planned?.value)}
        <span className="cell-note">% of income</span>
      </td>
      <td data-label="YTD variance Jun-26">
        {signed(row.variance?.value)}
        <span className="cell-note">% of income</span>
      </td>
      <td data-label="Plan + variance">
        {signed(row.ytd_position?.value)}
        <span className="cell-note">arithmetic, not published</span>
      </td>
      <td data-label="Deficit flag Q1">
        <span className={row.deficit_flag?.value === 'Yes' ? 'flag-yes' : 'flag-no'}>
          {row.deficit_flag?.value}
        </span>
        <span className="cell-note">includes DSF</span>
      </td>
      <td data-label="Published segment">
        <strong>{row.published_segment?.value}</strong>
        <span className="cell-note">published</span>
      </td>
      <td data-label="Unadjusted segment">
        {row.unadjusted_segment?.value}
        <span className="cell-note">before finance</span>
      </td>
      <td data-label="Derived cross-check">
        {row.derived_segment?.value}
        <span className="cell-note">
          {row.agrees ? 'matches published' : 'differs; published wins'}
        </span>
      </td>
      <td data-label="Finance hold">
        <Badge row={row} />
      </td>
    </tr>
  );
}

export function FinancePage() {
  const { data, isPending, isError } = useQuery({
    queryKey: ['finance'],
    queryFn: fetchFinance,
    staleTime: Infinity,
    retry: false,
  });
  const [type, setType] = useState('acute');

  if (isPending) {
    return (
      <div className="container page">
        <p className="eyebrow">Finance</p>
        <p className="lede">Loading the published finance fields…</p>
      </div>
    );
  }
  if (isError || !data) {
    return (
      <div className="container page">
        <p className="eyebrow">Finance</p>
        <h1 className="display">The finance file is not available.</h1>
        <p className="lede">The generated finance data is missing from this build.</p>
      </div>
    );
  }

  const group = data.groups.find((item) => item.key === type) ?? data.groups[0];
  const league = sourceFor(group);
  return (
    <div className="container page finance-page">
      <header className="page-head">
        <p className="eyebrow">Finance · {data.period}</p>
        <h1 className="display">Money, and the rule that holds a segment.</h1>
        <p className="lede">
          {data.national.segment3} of {data.national.providers} acute-group providers are in Segment 3.
          {' '}{data.national.segment3_flagged} of those meet the published finance test;{' '}
          {data.national.segment3_unflagged} do not. {data.national.segment3_not_held} are in
          Segment 3 with no finance hold. The rule, the inputs and the published segment are all
          shown.
        </p>
      </header>

      <section className="finance-summary" aria-label="National finance summary">
        <div>
          <span className="finance-number">{data.national.share}%</span>
          <span className="label">of acute-group providers in Segment 3</span>
          <span className="cell-note">{data.national.segment3} of {data.national.providers}</span>
        </div>
        <div>
          <span className="finance-number">{data.national.segment3_flagged}</span>
          <span className="label">in Segment 3 and flagged</span>
          <span className="cell-note">meet the finance test</span>
        </div>
        <div>
          <span className="finance-number">{data.national.segment3_not_held}</span>
          <span className="label">in Segment 3 with no finance override</span>
          <span className="cell-note">
            {data.national.segment3_unflagged} have no deficit flag;{' '}
            {data.national.segment3_flagged_not_held} were already at Segment 3
          </span>
        </div>
        <div>
          <span className="finance-number">{data.national.segment3_held}</span>
          <span className="label">held down from a higher segment</span>
          <span className="cell-note">published adjusted &gt; unadjusted</span>
        </div>
        <div>
          <span className="finance-number">{data.national.segment3_unflagged}</span>
          <span className="label">in Segment 3 without a deficit flag</span>
          <span className="cell-note">no published finance test met</span>
        </div>
      </section>

      <p className="finance-callout">
        The finance override explains the 61.9 per cent figure. It is not a single performance
        verdict. The clinical and operational scores behind it are still published and still shown
        on each{' '}
        <Link to="/trusts">trust page</Link> and its{' '}
        <Link to="/metrics">score detail</Link>. The finance override can lower a segment. It cannot
        lift a Segment 4 trust.
      </p>

      <section className="finance-rule" aria-label="The override rule">
        <div className="chart-title">
          <h2 className="label">The rule, in order</h2>
          <span className="fine">Published method · {data.period}</span>
        </div>
        <ol>
          {data.rule.tests.map((test) => (
            <li key={test}>{test}</li>
          ))}
        </ol>
        <p>{data.rule.plain}</p>
        <p className="fine">
          The published deficit flag is the authority. It includes receipt of deficit support
          funding. The separate DSF field is not published, so the atlas cannot split a DSF-only
          case from a planned deficit. The monthly trust-level finance return is not published as a
          reusable dataset, so it is not wired here; the Q1 oversight files and league table are the
          trust-level finance series on this page. Deficit or surplus size is published as a share of
          income. A cash amount is not in the fields wired here, so the page does not convert it or
          impute income. The derived segment is a cross-check from planned position and year-to-date
          variance. It agrees with the published segment for every provider
          here. Where it did not, the page would show both and keep the published segment.
        </p>
        <Sources sources={data.sources} keys={['method', 'nof_trust', league]} />
      </section>

      <div className="finance-tabs" role="tablist" aria-label="Provider type">
        {data.groups.map((item) => (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={item.key === group.key}
            className={item.key === group.key ? 'is-active' : undefined}
            onClick={() => setType(item.key)}
          >
            {item.label} <span>{item.providers}</span>
          </button>
        ))}
      </div>

      <section className="finance-peer" aria-label={`${group.label} peer summary`}>
        <div className="chart-title">
          <h2 className="label">{group.label} only</h2>
          <span className="fine">
            {group.providers} providers · peer group is this type only
          </span>
        </div>
        <p className="fine">
          {group.segment3} in Segment 3 · {group.flagged} with the deficit flag ·{' '}
          {group.held_down} held down · median planned position {signed(group.median_planned)} · median
          year-to-date variance {signed(group.median_variance)}.
        </p>
        <p className="fine">
          Rows are a segment ranking: published Segment 4 first, then 3, 2 and 1, and within a
          segment the most negative planned position first. Finance rank is within this provider
          type. It is not a clinical or operational rank.
        </p>
      </section>

      <div className="table-wrap" tabIndex={0}>
        <table className="results-table finance-table">
          <caption className="fine">
            Planned position and year-to-date variance are published percentages of income. Plan
            plus variance is an arithmetic sum, shown separately and marked derived. Deficit flag
            and published segment are from the {data.period} league table. Every row carries those periods. Source links are
            below the table.
          </caption>
          <thead>
            <tr>
              <th scope="col">Provider</th>
              <th scope="col">Planned<br />2026/27</th>
              <th scope="col">YTD variance<br />Jun-26</th>
              <th scope="col">Plan + variance<br />derived</th>
              <th scope="col">Deficit flag<br />Q1 2026/27</th>
              <th scope="col">Published<br />segment</th>
              <th scope="col">Unadjusted<br />segment</th>
              <th scope="col">Derived<br />cross-check</th>
              <th scope="col">Finance hold</th>
            </tr>
          </thead>
          <tbody>
            {group.rows.map((row) => (
              <Row key={row.code} row={row} />
            ))}
          </tbody>
        </table>
      </div>
      <Sources sources={data.sources} keys={['nof_trust', league, 'summary', 'method']} />
    </div>
  );
}

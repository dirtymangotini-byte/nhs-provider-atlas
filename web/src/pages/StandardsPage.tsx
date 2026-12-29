import { useQueries, useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { fetchPopulationFlow, fetchSiteIndex, fetchTrust } from '../api/client';
import type { StandardRule, TargetPath, TrustDetail } from '../api/types';
import { readScope } from '../lib/scope';
import { ends, gapLabel, metShare, monthLabel, rankByGap, type RankedRow } from '../lib/standards';
import './StandardsPage.css';

type PathRankedRow = RankedRow & { path?: TargetPath | null };

function pathMonths(path: TargetPath | null | undefined): string {
  if (!path) return '—';
  if (path.status === 'met') return 'met';
  return path.months_text ?? 'no month count';
}

function pathNeeded(path: TargetPath | null | undefined, unit: string): string {
  if (!path) return '—';
  if (path.status === 'met') return 'met';
  return `${path.monthly_needed.toFixed(1)}${unit === '%' ? ' pts' : ` ${unit}`}`;
}

function valueOf(detail: TrustDetail, key: string): number | null {
  const measure = [...detail.measures, ...detail.comparable].find((item) => item.key === key);
  return measure && measure.latest !== null ? measure.latest : null;
}

function RankTable({
  rows,
  rule,
  caption,
  icbNames,
  highlight,
}: {
  rows: PathRankedRow[];
  rule: StandardRule;
  caption: string;
  icbNames: Map<string, string>;
  highlight: string;
}) {
  if (rows.length === 0) {
    return <p className="fine">No trust figures for this standard yet.</p>;
  }
  return (
    <div className="std-table">
      <p className="std-caption">{caption}</p>
      <div className="table-wrap" tabIndex={0}>
        <table className="results-table">
          <thead>
            <tr>
              <th scope="col">Trust</th>
              <th scope="col" className="std-icb">
                ICB
              </th>
              <th scope="col">{rule.unit === '%' ? 'Value' : rule.unit}</th>
              <th scope="col">Gap</th>
              <th scope="col" className="std-path">
                Months at current rate
              </th>
              <th scope="col" className="std-path">
                Monthly change for 12 months
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.code} className={row.code === highlight ? 'std-scope-row' : undefined}>
                <td className="name-cell">
                  <Link to={`/trusts?trust=${row.code}`}>{row.name}</Link>
                </td>
                <td className="std-icb">{icbNames.get(row.code) ?? '—'}</td>
                <td className="std-value">
                  {row.value.toFixed(1)}
                  {rule.unit === '%' ? '%' : ` ${rule.unit}`}
                </td>
                <td className={row.gap < 0 ? 'std-gap below' : 'std-gap above'}>
                  {row.gap > 0 ? '+' : ''}
                  {row.gap.toFixed(1)} pts
                  <span className="fine std-gap-words"> · {gapLabel(row.gap, rule.unit)}</span>
                </td>
                <td className="std-path">{pathMonths(row.path)}</td>
                <td className="std-path">{pathNeeded(row.path, rule.unit)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function MoverList({ rule, movers, icbNames, highlight }: { rule: StandardRule; icbNames: Map<string, string>; highlight: string; movers: { up: Array<{ code: string; name: string; value: number; change: number }>; down: Array<{ code: string; name: string; value: number; change: number }> } | undefined }) {
  if (!movers) return null;
  const rows = [
    ...movers.up.map((item) => ({ ...item, direction: 'up' as const })),
    ...movers.down.map((item) => ({ ...item, direction: 'down' as const })),
  ];
  if (rows.length === 0) return null;
  return (
    <div className="std-movers">
      <p className="std-caption">Biggest movers this month · {rule.label}</p>
      <div className="table-wrap" tabIndex={0}>
        <table className="results-table">
          <thead>
            <tr>
              <th scope="col">Trust</th>
              <th scope="col" className="std-icb">
                ICB
              </th>
              <th scope="col">Now</th>
              <th scope="col">Change</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={`${row.direction}-${row.code}`}
                className={row.code === highlight ? 'std-scope-row' : undefined}
              >
                <td className="name-cell">
                  <Link to={`/trusts?trust=${row.code}`}>{row.name}</Link>
                </td>
                <td className="std-icb">{icbNames.get(row.code) ?? '—'}</td>
                <td className="std-value">
                  {row.value.toFixed(1)}
                  {rule.unit === '%' ? '%' : ` ${rule.unit}`}
                </td>
                <td className={row.change < 0 ? 'std-gap below' : 'std-gap above'}>
                  {row.change > 0 ? '+' : ''}
                  {row.change.toFixed(1)} pts
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

type TrustWithIcb = { code: string; icb?: string | null; icb_name?: string | null };

export function StandardsPage() {
  const [params] = useSearchParams();
  const scope = readScope(params);
  const scopedTrust = scope.kind === 'trust' ? (scope.code ?? '') : '';
  const index = useQuery({ queryKey: ['site-index'], queryFn: fetchSiteIndex, staleTime: Infinity });
  const population = useQuery({
    queryKey: ['population-flow'],
    queryFn: fetchPopulationFlow,
    staleTime: Infinity,
  });
  const [icb, setIcb] = useState('');
  const systems = index.data?.systems;
  const trustsWithIcb = (index.data?.trusts ?? []) as TrustWithIcb[];
  const icbNames = useMemo(
    () => new Map(trustsWithIcb.map((trust) => [trust.code, trust.icb_name ?? '—'])),
    [trustsWithIcb],
  );
  const selectedCodes = useMemo(() => {
    const all = new Set(trustsWithIcb.map((trust) => trust.code));
    if (!icb) return all;
    return new Set(
      trustsWithIcb.filter((trust) => trust.icb === icb).map((trust) => trust.code),
    );
  }, [trustsWithIcb, icb]);
  const codes = index.data?.trusts.map((trust) => trust.code) ?? [];
  const details = useQueries({
    queries: codes.map((code) => ({
      queryKey: ['trust', code],
      queryFn: () => fetchTrust(code),
      staleTime: Infinity,
      retry: 0,
      enabled: Boolean(index.data),
    })),
  });

  const rules = index.data?.standards ?? [];
  const loaded = details.filter((query) => query.data).map((query) => query.data as TrustDetail);
  const expected = index.data?.trust_count ?? codes.length;
  const settled = codes.length > 0 && details.every((query) => !query.isPending);
  const failed = details.filter((query) => query.isError).length;
  const ready = Boolean(index.data) && settled && rules.length > 0;

  const moversFor = (rule: StandardRule) => {
    const group = index.data?.movers.find((item) => item.key === rule.measure);
    if (!group) return undefined;
    return {
      up: group.up.filter((item) => selectedCodes.has(item.code)),
      down: group.down.filter((item) => selectedCodes.has(item.code)),
    };
  };

  return (
    <div className="container page standards-page">
      <header className="page-head">
        <p className="eyebrow">Distance to legacy standard</p>
        <h1 className="display">How far is each trust from the NHS standard?</h1>
        <p className="lede">
          The NHS sets a target for each of these legacy 2025/26 measures. Below, every trust is
          ranked by how far its latest figure sits from the target. A negative gap means the trust
          is below standard.
        </p>
      </header>

      <div className="std-scope-note" role="note">
        <p>
          <strong>These are the legacy 2025/26 standards.</strong> The current targets are the
          2026/27 planning floors.{' '}
          <Link to="/standards-2027">Open the 2026/27 standards floors →</Link>
        </p>
      </div>

      {scopedTrust && (
        <div className="std-scope-note" role="status">
          <p>
            Showing every trust so you can compare. Rows for{' '}
            <strong>
              {index.data?.trusts.find((trust) => trust.code === scopedTrust)?.name ?? scopedTrust}
            </strong>{' '}
            are highlighted in each table.{' '}
            <Link to={`/trusts?trust=${scopedTrust}`}>Open the trust page →</Link>
          </p>
        </div>
      )}

      {scopedTrust && ready && (
        <section className="std-scope-entry" aria-label="This trust against the standards">
          <h2 className="std-title">This trust against each standard</h2>
          <div className="table-wrap" tabIndex={0}>
            <table className="results-table">
              <thead>
                <tr>
                  <th scope="col">Standard</th>
                  <th scope="col">This trust</th>
                  <th scope="col">Target</th>
                  <th scope="col">Gap</th>
                </tr>
              </thead>
              <tbody>
                {rules.map((rule) => {
                  const standard = loaded
                    .find((detail) => detail.code === scopedTrust)
                    ?.standards.find((item) => item.key === rule.key);
                  return (
                    <tr key={rule.key}>
                      <td className="name-cell">{rule.label}</td>
                      <td>
                        {standard
                          ? `${standard.value.toFixed(1)}${rule.unit === '%' ? '%' : ` ${rule.unit}`}`
                          : 'No figure'}
                      </td>
                      <td>
                        {rule.threshold}
                        {rule.unit === '%' ? '%' : ` ${rule.unit}`}
                      </td>
                      <td className={standard && standard.gap < 0 ? 'std-gap below' : 'std-gap above'}>
                        {standard
                          ? `${standard.gap > 0 ? '+' : ''}${standard.gap.toFixed(1)} pts`
                          : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {rules.length > 0 && (
        <section className="std-rules" aria-label="The standards used">
          {rules.map((rule) => (
            <div className="std-rule" key={rule.key}>
              <p className="label">{rule.label}</p>
              <p className="std-threshold">
                {rule.threshold}
                {rule.unit === '%' ? '%' : ` ${rule.unit}`}
              </p>
              <p className="fine">{rule.basis}</p>
            </div>
          ))}
        </section>
      )}

      {systems && systems.icbs.length > 0 && (
        <div className="std-filter">
          <label className="field">
            <span>ICB</span>
            <select value={icb} onChange={(event) => setIcb(event.target.value)}>
              <option value="">All ICBs</option>
              {systems.icbs.map((item) => (
                <option key={item.code} value={item.code}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          <span className="fine">
            {selectedCodes.size} of {trustsWithIcb.length} trusts
            {icb ? ` in ${systems.icbs.find((item) => item.code === icb)?.name ?? 'this ICB'}` : ''}
          </span>
        </div>
      )}

      <p className="fine std-skipped">
        RTT waiting list per 1,000 residents is not used as a standard here. Trust pages show that
        rate with its published population source on the{' '}
        <Link to="/catchments">catchments and local need page</Link>. The rate divides the whole
        trust waiting list by the catchment population, so it is not a waiting-list prevalence
        rate. The 12-hour rate uses A&amp;E attendances, which the data does hold.
      </p>

      {!index.data && <p className="lede">Loading the trust list…</p>}
      {index.data && !ready && (
        <p className="fine">
          Loading trust figures… {loaded.length} of {expected}
        </p>
      )}

      {index.data && ready && failed > 0 && (
        <p className="fine">
          {failed} trust files could not be loaded. The tables use the trusts that did load.
        </p>
      )}

      {index.data && rules.length === 0 && (
        <p className="lede">The standards list is empty. The data build may still be running.</p>
      )}

      {ready &&
        rules.map((rule) => {
          const rows = loaded
            .map((detail) => {
              const value = valueOf(detail, rule.measure);
              if (value === null) return null;
              const measure = [...detail.measures, ...detail.comparable].find(
                (item) => item.key === rule.measure,
              );
              const standard = detail.standards.find((item) => item.key === rule.key);
              return {
                code: detail.code,
                name: detail.name,
                value,
                path: measure?.path ?? standard?.path ?? null,
              };
            })
            .filter(
              (row): row is { code: string; name: string; value: number; path: TargetPath | null } =>
                row !== null,
            )
            .filter((row) => selectedCodes.has(row.code));
          const ranked = rankByGap(rows, rule.threshold, rule.higher_is_better ?? true) as PathRankedRow[];
          const { best, worst } = ends(ranked, 10) as {
            best: PathRankedRow[];
            worst: PathRankedRow[];
          };
          const share = Math.round(metShare(rows, rule.threshold, rule.higher_is_better ?? true) * 100);
          return (
            <section className="std-section" key={rule.key} aria-label={rule.label}>
              <div className="std-section-head">
                <h2 className="std-title">{rule.label}</h2>
                <p className="fine">
                  {rule.category ? `${rule.category} · ` : ''}
                  {rows.length} trusts with a figure · {share}% meet the standard ·{' '}
                  {monthLabel(rule.period ?? index.data?.last_period)} · England{' '}
                  {rule.england !== null && rule.england !== undefined
                    ? `${rule.england.toFixed(1)}${rule.unit === '%' ? '%' : ` ${rule.unit}`}`
                    : 'not held in this build'}
                </p>
              </div>
              <p className="std-basis">{rule.basis}</p>
              <div className="std-tables">
                <RankTable
                  rows={best}
                  rule={rule}
                  caption="Closest to the standard"
                  icbNames={icbNames}
                  highlight={scopedTrust}
                />
                <RankTable
                  rows={worst}
                  rule={rule}
                  caption="Furthest below the standard"
                  icbNames={icbNames}
                  highlight={scopedTrust}
                />
              </div>
              <p className="fine std-path-note">
                Months at the current rate and the monthly change needed for 12 months are a
                straight-line calculation on the last six months, not a forecast. A flat or
                worsening line gives no month count: &ldquo;no improvement&rdquo; or &ldquo;getting
                worse&rdquo; is a valid answer. A dash means the trust has no path for this measure.
              </p>
              {rule.key === 'diagnostics_6_weeks' && population.data && (
                <details className="std-dm01-tests">
                  <summary>The 15 diagnostic tests in DM01</summary>
                  <ul>
                    {population.data.standards.dm01.tests.map((test) => (
                      <li key={test}>{test}</li>
                    ))}
                  </ul>
                  <p className="fine">
                    {population.data.standards.dm01.threshold_text} Source:{' '}
                    <a
                      href="https://www.england.nhs.uk/statistics/wp-content/uploads/sites/2/2026/05/DM01-Guidance-v9.pdf"
                      target="_blank"
                      rel="noreferrer"
                    >
                      DM01 guidance v9
                    </a>
                    .
                  </p>
                  <p className="fine">
                    This diagnostic standard applies to trusts that submit a DM01 diagnostic
                    waiting list. Community, mental health and ambulance providers do not submit
                    one, so the standard is not applied to them.
                  </p>
                </details>
              )}
              <MoverList
                rule={rule}
                icbNames={icbNames}
                highlight={scopedTrust}
                movers={moversFor(rule)}
              />
            </section>
          );
        })}

      {(index.data?.standard_additions ?? []).map((standard) => (
        <section className="std-section" key={standard.key} aria-label={standard.label}>
          <div className="std-section-head">
            <h2 className="std-title">{standard.label}</h2>
            <p className="fine">
              {standard.peer_group} · {standard.rows.length} trusts ·{' '}
              {monthLabel(standard.period)} · England{' '}
              {standard.england !== null ? `${standard.england.toFixed(1)}%` : 'not held'}
            </p>
          </div>
          <p className="std-basis">
            <b>Published threshold:</b> {standard.threshold_text}{' '}
            {standard.threshold !== null && <>({standard.threshold}%)</>} This standard is compared
            only inside its own peer group. Source: {standard.source}.
          </p>
          <p className="fine">
            {standard.key === 'rtt_52'
              ? 'This is an acute RTT standard. Community, mental health and ambulance providers have no RTT pathway series, so it does not apply to them; they are not shown as blank rows.'
              : 'This is a community health services standard. Acute RTT waits are not merged into it; providers outside the community collection are not shown as blank rows.'}
          </p>
          <div className="table-wrap" tabIndex={0}>
            <table className="results-table">
              <thead>
                <tr>
                  <th scope="col">Trust</th>
                  <th scope="col">Value</th>
                  <th scope="col">Against England</th>
                  <th scope="col">Month</th>
                </tr>
              </thead>
              <tbody>
                {standard.rows.map((row) => {
                  const diff = standard.england === null ? null : row.value - standard.england;
                  return (
                    <tr key={row.code}>
                      <td className="name-cell">
                        <Link to={`/trusts?trust=${row.code}`}>{row.name}</Link>
                      </td>
                      <td className="std-value">{row.value.toFixed(1)}%</td>
                      <td className={diff === null ? undefined : diff > 0 ? 'std-gap above' : 'std-gap below'}>
                        {diff === null ? '—' : `${diff > 0 ? '+' : ''}${diff.toFixed(1)} pts`}
                      </td>
                      <td>{monthLabel(row.period ?? standard.period)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="fine">
            No current national numerical threshold is replaced with a made-up one. Where the
            threshold is blank, the official ambition is stated in words and no pass or fail is
            claimed.
          </p>
        </section>
      ))}

      <section className="std-oversight" aria-label="Oversight Framework mapping">
        <h2 className="std-title">Oversight Framework mapping</h2>
        {systems ? (
          <>
            <div className="table-wrap" tabIndex={0}>
              <table className="results-table">
                <thead>
                  <tr>
                    <th scope="col">Metric id</th>
                    <th scope="col">Our measure</th>
                    <th scope="col">Official measure</th>
                    <th scope="col">Level</th>
                  </tr>
                </thead>
                <tbody>
                  {systems.oversight.map((row) => (
                    <tr key={row.id}>
                      <td className="mono">{row.id}</td>
                      <td className="name-cell">{row.label}</td>
                      <td>{row.official}</td>
                      <td>{row.level}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="fine">
              Source:{' '}
              <a href={systems.oversight_url} target="_blank" rel="noreferrer">
                {systems.oversight_source}
              </a>
              . A dash means we show no measure for that id.
            </p>
            <p className="fine">
              These measures have no Oversight Framework id: {systems.no_oversight.join('; ')}.
            </p>
          </>
        ) : (
          <p className="fine">This build does not hold the Oversight Framework mapping.</p>
        )}
      </section>

      {index.data?.checked && (
        <p className="fine">
          Last checked {index.data.checked.date} against {index.data.checked.source}; period{' '}
          {monthLabel(index.data.checked.period ?? index.data.last_period)}. England figures are the
          published England totals.
        </p>
      )}
      <p className="fine std-foot">
        Gap is measured in percentage points against the NHS standard named above each table.
        Values are the latest month the site holds for each trust.
      </p>
    </div>
  );
}

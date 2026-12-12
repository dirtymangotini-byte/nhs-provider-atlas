import { useQueries, useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { fetchSiteIndex, fetchTrust } from '../api/client';
import type { StandardRule, TrustDetail } from '../api/types';
import { ends, gapLabel, metShare, monthLabel, rankByGap, type RankedRow } from '../lib/standards';
import './StandardsPage.css';

function valueOf(detail: TrustDetail, key: string): number | null {
  const measure = [...detail.measures, ...detail.comparable].find((item) => item.key === key);
  return measure && measure.latest !== null ? measure.latest : null;
}

function RankTable({
  rows,
  rule,
  caption,
}: {
  rows: RankedRow[];
  rule: StandardRule;
  caption: string;
}) {
  if (rows.length === 0) {
    return <p className="fine">No trust figures for this standard yet.</p>;
  }
  return (
    <div className="std-table">
      <p className="std-caption">{caption}</p>
      <div className="table-wrap">
        <table className="results-table">
          <thead>
            <tr>
              <th scope="col">Trust</th>
              <th scope="col">{rule.unit === '%' ? 'Value' : rule.unit}</th>
              <th scope="col">Gap</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.code}>
                <td className="name-cell">
                  <Link to={`/trusts/${row.code}`}>{row.name}</Link>
                </td>
                <td className="std-value">
                  {row.value.toFixed(1)}
                  {rule.unit === '%' ? '%' : ` ${rule.unit}`}
                </td>
                <td className={row.gap < 0 ? 'std-gap below' : 'std-gap above'}>
                  {row.gap > 0 ? '+' : ''}
                  {row.gap.toFixed(1)} pts
                  <span className="fine std-gap-words"> · {gapLabel(row.gap, rule.unit)}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function MoverList({ rule, movers }: { rule: StandardRule; movers: { up: Array<{ code: string; name: string; value: number; change: number }>; down: Array<{ code: string; name: string; value: number; change: number }> } | undefined }) {
  if (!movers) return null;
  const rows = [
    ...movers.up.map((item) => ({ ...item, direction: 'up' as const })),
    ...movers.down.map((item) => ({ ...item, direction: 'down' as const })),
  ];
  if (rows.length === 0) return null;
  return (
    <div className="std-movers">
      <p className="std-caption">Biggest movers this month · {rule.label}</p>
      <div className="table-wrap">
        <table className="results-table">
          <thead>
            <tr>
              <th scope="col">Trust</th>
              <th scope="col">Now</th>
              <th scope="col">Change</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={`${row.direction}-${row.code}`}>
                <td className="name-cell">
                  <Link to={`/trusts/${row.code}`}>{row.name}</Link>
                </td>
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

export function StandardsPage() {
  const index = useQuery({ queryKey: ['site-index'], queryFn: fetchSiteIndex, staleTime: Infinity });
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

  return (
    <div className="container page standards-page">
      <header className="page-head">
        <p className="eyebrow">Distance to standard</p>
        <h1 className="display">How far is each trust from the NHS standard?</h1>
        <p className="lede">
          The NHS sets a target for each of these measures. Below, every trust is ranked by how
          far its latest figure sits from the target. A negative gap means the trust is below
          standard.
        </p>
      </header>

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

      <p className="fine std-skipped">
        RTT waiting list per 1,000 residents is not shown. The site holds no population figures by
        trust, and a guessed denominator would mislead. The 12-hour rate uses A&amp;E attendances,
        which the data does hold.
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
              return value === null ? null : { code: detail.code, name: detail.name, value };
            })
            .filter((row): row is { code: string; name: string; value: number } => row !== null);
          const ranked = rankByGap(rows, rule.threshold);
          const { best, worst } = ends(ranked, 10);
          const share = Math.round(metShare(rows, rule.threshold) * 100);
          return (
            <section className="std-section" key={rule.key} aria-label={rule.label}>
              <div className="std-section-head">
                <h2 className="std-title">{rule.label}</h2>
                <p className="fine">
                  {rows.length} trusts with a figure · {share}% meet the standard ·{' '}
                  {monthLabel(index.data?.last_period)}
                </p>
              </div>
              <p className="std-basis">{rule.basis}</p>
              <div className="std-tables">
                <RankTable rows={best} rule={rule} caption="Closest to the standard" />
                <RankTable rows={worst} rule={rule} caption="Furthest below the standard" />
              </div>
              <MoverList
                rule={rule}
                movers={index.data?.movers.find((group) => group.key === rule.measure)}
              />
            </section>
          );
        })}

      <p className="fine std-foot">
        Gap is measured in percentage points against the NHS standard named above each table.
        Values are the latest month the site holds for each trust.
      </p>
    </div>
  );
}

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchDiagnosticsTests } from '../api/client';
import type { DiagnosticsRow, DiagnosticsTest } from '../api/programme2-types';
import { EvidenceButton } from '../components/EvidenceButton';
import { formatDate, formatNumber } from '../lib/format';
import { diagnosticsFigure, monthLabel, numberText, rankTests } from '../lib/programme2';
import './DiagnosticsTestsPage.css';

function shareText(value: number | null): string {
  if (value === null) return 'Not held';
  return `${value.toFixed(1)}%`;
}

function gapToFloor(row: DiagnosticsRow): string {
  if (row.six_week_share === null) return 'Not held';
  const gap = row.six_week_share - 14;
  if (gap > 0) return `${gap.toFixed(1)} points above`;
  if (gap < 0) return `${Math.abs(gap).toFixed(1)} points below`;
  return 'On the floor';
}

function testFor(row: DiagnosticsRow, testId: number): DiagnosticsTest | undefined {
  return row.tests.find((test) => test.id === testId);
}

function SummaryCard({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="dt-card">
      <p className="dt-card-label">{label}</p>
      <p className="dt-card-value">{value}</p>
      {note && <p className="fine dt-card-note">{note}</p>}
    </div>
  );
}

export function DiagnosticsTestsPage() {
  const [code, setCode] = useState('');
  const [testId, setTestId] = useState(1);
  const { data, isPending, isError } = useQuery({
    queryKey: ['diagnostics-tests'],
    queryFn: fetchDiagnosticsTests,
    staleTime: Infinity,
  });

  const largest = data
    ? [...data.rows].sort((a, b) => b.six_plus - a.six_plus)[0]
    : undefined;
  const row = data?.rows.find((item) => item.code === code) ?? largest;
  const selectedTest = data?.tests.find((item) => item.id === testId) ?? data?.tests[0];
  const rankedTrusts = data
    ? data.rows
        .map((item) => ({ row: item, test: testFor(item, selectedTest?.id ?? 0) }))
        .filter(
          (entry): entry is { row: DiagnosticsRow; test: DiagnosticsTest } =>
            entry.test?.six_plus !== null && entry.test?.six_plus !== undefined,
        )
        .sort((a, b) => (b.test.six_plus ?? 0) - (a.test.six_plus ?? 0))
    : [];

  return (
    <div className="container page dt-page">
      <header className="page-head">
        <p className="eyebrow">2026/27 programme</p>
        <h1 className="display">Which test explains each trust&apos;s six-week gap?</h1>
        <p className="lede">
          The DM01 collection reports the diagnostic waiting list and the number waiting six
          weeks or more for each of the 15 test types. This page shows where a trust&apos;s
          six-week gap sits, then ranks trusts for one chosen test.
        </p>
      </header>

      {isPending && <p className="lede">Loading the diagnostic tests and trust figures…</p>}

      {isError && (
        <p className="lede">
          The diagnostics file is not available. Rebuild the data and try again.
        </p>
      )}

      {data && row && (
        <>
          <section className="dt-floor" aria-labelledby="dt-floor-title">
            <div>
              <p className="eyebrow">2026/27 floor</p>
              <p className="dt-floor-value" id="dt-floor-title">
                14% or less
              </p>
              <p className="dt-floor-copy">
                <b>{data.floor.floor_text}</b>                 This is a national measure. The page shows each
                trust&apos;s own six-week share and the share of its gap that each test explains. In{' '}
                {monthLabel(data.period)}, the published England figure was{' '}
                {shareText(data.national.six_week_share)} ({formatNumber(data.national.six_plus)} of{' '}
                {formatNumber(data.national.waiting)} patients waiting six weeks or more).
              </p>
            </div>
            <p className="fine dt-floor-source">
              Floor source:{' '}
              <a href={data.floor.source_url} target="_blank" rel="noreferrer">
                {data.floor.source}
              </a>
              , {formatDate(data.floor.source_date)}.
            </p>
          </section>

          <section className="dt-section" aria-labelledby="dt-national-title">
            <div className="dt-head">
              <h2 className="dt-title" id="dt-national-title">
                England and the trusts held here
              </h2>
            </div>
            <div className="dt-cards">
              <SummaryCard
                label={data.national.label}
                value={`${formatNumber(data.national.waiting)} waiting`}
                note={`${formatNumber(data.national.six_plus)} waiting 6+ weeks · ${shareText(data.national.six_week_share)}`}
              />
              <SummaryCard
                label={data.held_sum.label}
                value={`${formatNumber(data.held_sum.waiting)} waiting`}
                note={`${formatNumber(data.held_sum.six_plus)} waiting 6+ weeks · ${shareText(data.held_sum.six_week_share)} · not England`}
              />
            </div>
            <p className="fine">
              {data.held_sum.label.charAt(0).toUpperCase() + data.held_sum.label.slice(1)} is not
              England. It is the sum of the {formatNumber(data.held_sum.trusts)} trust rows in this
              table. The gap to the published England total is {formatNumber(data.gap.waiting)}{' '}
              patients on the waiting list and {formatNumber(data.gap.six_plus)} patients waiting
              six weeks or more.
            </p>
            <p className="fine">{data.gap.note}</p>
          </section>

          <section className="dt-section" aria-labelledby="dt-trust-title">
            <div className="dt-controls">
              <label className="field" htmlFor="dt-trust">
                <span>Trust</span>
                <select
                  id="dt-trust"
                  value={row.code}
                  onChange={(event) => setCode(event.target.value)}
                >
                  {[...data.rows]
                    .sort((a, b) => b.six_plus - a.six_plus)
                    .map((item) => (
                      <option key={item.code} value={item.code}>
                        {item.name}
                      </option>
                    ))}
                </select>
              </label>
              <p className="fine dt-source">
                {data.source.name}. Published {formatDate(data.source.published)}.{' '}
                {data.checked && (
                  <>
                    Last checked {formatDate(data.checked.date)} for{' '}
                    {monthLabel(data.checked.period ?? data.period)}.{' '}
                  </>
                )}
                <a href={data.source.url} target="_blank" rel="noreferrer">
                  Open the source ↗
                </a>
              </p>
            </div>

            <h2 className="dt-title" id="dt-trust-title">
              {row.name}
            </h2>
            <p className="fine">
              {formatNumber(row.waiting)} patients on the waiting list ·{' '}
              {formatNumber(row.six_plus)} waiting six weeks or more. The row is kept even where a
              test is not held.
            </p>

            <div className="dt-cards">
              <SummaryCard label="Waiting list" value={formatNumber(row.waiting)} />
              <SummaryCard
                label="Waiting 6+ weeks"
                value={formatNumber(row.six_plus)}
                note="Patients, all 15 tests"
              />
              <SummaryCard
                label="Six-week share"
                value={shareText(row.six_week_share)}
                note="Against the 14% floor"
              />
              <SummaryCard
                label="Biggest test"
                value={row.top_test ?? 'Not held'}
                note="Largest share of the gap"
              />
              <SummaryCard
                label="Gap to the floor"
                value={gapToFloor(row)}
                note="Share minus 14 points"
              />
            </div>

            <div className="table-wrap" tabIndex={0}>
              <table className="results-table dt-table">
                <caption className="dt-caption">
                  All 15 DM01 test types for {row.name}, ranked by the share of the trust&apos;s
                  six-week gap each test explains. A test with no published value is not held.
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Rank</th>
                    <th scope="col">Test</th>
                    <th scope="col">Waiting list</th>
                    <th scope="col">Waiting 6+ weeks</th>
                    <th scope="col">Six-week share</th>
                    <th scope="col">Share of the trust&apos;s gap</th>
                    <th scope="col">Cite</th>
                  </tr>
                </thead>
                <tbody>
                  {rankTests(row).map((test, index) => (
                    <tr key={test.id}>
                      <td className="dt-nowrap">{index + 1}</td>
                      <td className="name-cell">{test.name}</td>
                      <td className="dt-nowrap">{numberText(test.waiting)}</td>
                      <td className="dt-nowrap">{numberText(test.six_plus)}</td>
                      <td className="dt-nowrap">{shareText(test.six_week_share)}</td>
                      <td className="dt-nowrap">{shareText(test.share_of_gap)}</td>
                      <td>
                        <EvidenceButton figure={diagnosticsFigure(data, row, test)} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="dt-section" aria-labelledby="dt-rank-title">
            <div className="dt-head">
              <h2 className="dt-title" id="dt-rank-title">
                Rank trusts for one test
              </h2>
              <label className="field dt-test-field" htmlFor="dt-test">
                <span>Test</span>
                <select
                  id="dt-test"
                  value={selectedTest?.id ?? 1}
                  onChange={(event) => setTestId(Number(event.target.value))}
                >
                  {data.tests.map((test) => (
                    <option key={test.id} value={test.id}>
                      {test.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <p className="fine">
              {formatNumber(rankedTrusts.length)}{' '}
              {rankedTrusts.length === 1 ? 'trust holds' : 'trusts hold'} a value for{' '}
              {selectedTest?.name ?? 'this test'}. Trusts without a value are not shown as zero.
            </p>

            <div className="table-wrap" tabIndex={0}>
              <table className="results-table dt-table">
                <caption className="dt-caption">
                  Trusts ranked by the number waiting six weeks or more for{' '}
                  {selectedTest?.name ?? 'the chosen test'}, largest first.
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Trust</th>
                    <th scope="col">Waiting list</th>
                    <th scope="col">Waiting 6+ weeks</th>
                    <th scope="col">Six-week share</th>
                    <th scope="col">Cite</th>
                  </tr>
                </thead>
                <tbody>
                  {rankedTrusts.map(({ row: item, test }) => (
                    <tr key={item.code}>
                      <td className="name-cell">
                        <Link to={`/trusts?trust=${item.code}`}>{item.name}</Link>
                        <span className="subline">
                          {item.code} · {monthLabel(data.period)}
                        </span>
                      </td>
                      <td className="dt-nowrap">{numberText(test.waiting)}</td>
                      <td className="dt-nowrap">{numberText(test.six_plus)}</td>
                      <td className="dt-nowrap">{shareText(test.six_week_share)}</td>
                      <td>
                        <EvidenceButton figure={diagnosticsFigure(data, item, test)} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="dt-limits" aria-labelledby="dt-limits-title">
            <h2 className="dt-title" id="dt-limits-title">
              What this cannot tell you
            </h2>
            <ul>
              {data.limits.map((limit) => (
                <li key={limit}>{limit}</li>
              ))}
            </ul>
            <p className="fine">
              A share of the gap is a count of waiting patients, not a clinical judgement. A
              missing test is not held, and it is not zero.
            </p>
          </section>
        </>
      )}
    </div>
  );
}

export default DiagnosticsTestsPage;

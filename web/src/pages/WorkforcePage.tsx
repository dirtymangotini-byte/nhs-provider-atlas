import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchChppd, fetchWorkforce } from '../api/client';
import { CsvButton } from '../components/CsvButton';
import { formatNumber } from '../lib/format';
import type { DataSource, WorkforceGroup, WorkforceTrust } from '../api/types';
import './WorkforcePage.css';

function num(value: number | null | undefined, digits = 0): string {
  if (value === null || value === undefined) return '—';
  return value.toLocaleString('en-GB', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

function signed(value: number | null | undefined): string {
  if (value === null || value === undefined) return '—';
  return `${value > 0 ? '+' : ''}${value.toFixed(1)}%`;
}

function Sources({ sources, keys }: { sources: Record<string, DataSource>; keys: string[] }) {
  return (
    <p className="fine workforce-sources">
      {keys.map((key, index) => {
        const source = sources[key];
        if (!source) return null;
        return (
          <span key={key}>
            {index > 0 ? ' · ' : ''}
            <a href={source.url} target="_blank" rel="noreferrer">
              {source.label} ↗
            </a>{' '}
            <span>fetched {source.fetched}</span>
          </span>
        );
      })}
    </p>
  );
}

function Row({ row }: { row: WorkforceTrust }) {
  if (!row.available) {
    return (
      <tr>
        <th scope="row">
          {row.name}
          <span className="subline">{row.code} · {row.provider_type_label}</span>
        </th>
        <td colSpan={7} className="muted">
          {row.reason ?? 'No published workforce row for this provider.'} The trust is kept here so
          the gap is visible, not hidden.
        </td>
      </tr>
    );
  }
  const sick = row.sickness;
  return (
    <tr>
      <th scope="row" data-label="Provider">
        <Link to={`/trusts/${row.code}`}>{row.name}</Link>
        <span className="subline">{row.code} · {row.provider_type_label}</span>
      </th>
      <td data-label="Staff in post FTE">
        <strong>{num(row.fte?.value, 1)}</strong>
        <span className="cell-note">FTE · Jun 2026</span>
      </td>
      <td data-label="Headcount">
        {num(row.headcount?.value)}
        <span className="cell-note">headcount · Jun 2026</span>
      </td>
      <td data-label="Change in FTE">
        {signed(row.staff_change_pct?.value)}
        <span className="cell-note">
          from {num(row.fte_year_ago?.value, 1)} FTE · Jun 2025 to Jun 2026
        </span>
      </td>
      <td data-label="Sickness absence">
        {num(sick?.value, 2)}%
        <span className="cell-note">
          Jul 2026 · {sick?.region} {num(sick?.region_rate, 2)}% · England{' '}
          {num(sick?.england_rate, 1)}%
        </span>
      </td>
      <td data-label="A&E per 1,000 FTE">
        {num(row.ae_rate?.value)}
        <span className="cell-note">attendances · Jun 2026</span>
      </td>
      <td data-label="DM01 per 1,000 FTE">
        {num(row.imaging_rate?.value)}
        <span className="cell-note">imaging exams · Dec 2025</span>
      </td>
      <td data-label="Activity per person">
        {row.productivity}
        <span className="cell-note">arithmetic, not an efficiency judgement</span>
      </td>
    </tr>
  );
}

function typeNote(group: WorkforceGroup): string {
  if (group.key === 'ambulance') {
    return 'Ambulance trusts publish staff and sickness. They do not publish A&E attendances or DM01 imaging, so activity per person is not computed for this type.';
  }
  if (group.key === 'mental_health_community') {
    return 'Mental health and community trusts publish staff and sickness. A&E and DM01 activity are not published by every trust in this type, so blank cells stay blank.';
  }
  if (group.key === 'specialist') {
    return 'Specialist acute trusts publish staff and sickness. A&E and DM01 activity are not published by every specialist trust, so blank cells stay blank.';
  }
  return 'Acute trusts publish staff and sickness. A&E activity is published for June 2026; DM01 imaging is December 2025, the latest month held.';
}

export function WorkforcePage() {
  const { data, isPending, isError } = useQuery({
    queryKey: ['workforce'],
    queryFn: fetchWorkforce,
    staleTime: Infinity,
    retry: false,
  });
  const { data: chppd } = useQuery({
    queryKey: ['chppd'],
    queryFn: fetchChppd,
    staleTime: Infinity,
    retry: false,
  });
  const [type, setType] = useState('acute');

  if (isPending) {
    return (
      <div className="container page">
        <p className="eyebrow">Workforce</p>
        <p className="lede">Loading the published workforce fields…</p>
      </div>
    );
  }
  if (isError || !data) {
    return (
      <div className="container page">
        <p className="eyebrow">Workforce</p>
        <h1 className="display">The workforce file is not available.</h1>
        <p className="lede">The generated workforce data is missing from this build.</p>
      </div>
    );
  }

  const group = data.groups.find((item) => item.key === type) ?? data.groups[0];
  const agency = data.agency_bank;
  const agencyFirst = agency.national_agency[0];
  const agencyLast = agency.national_agency[1];
  const staffAvailable = data.trusts.filter((row) => row.available).length;
  return (
    <div className="container page workforce-page">
      <header className="page-head">
        <p className="eyebrow">Workforce · June 2026</p>
        <h1 className="display">People, work, and the gap between them.</h1>
        <p className="lede">
          Staff in post for {staffAvailable} of {data.trusts.length} providers, with the activity
          those staff deliver. Every comparison stays inside the provider type. FTE and headcount
          are never mixed.
        </p>
      </header>

      <p className="fine">
        This page covers staff numbers, CHPPD, agency and bank. For 2026/27 sickness absence and
        the staff survey by trust, open <Link to="/staff">Sickness and staff</Link>.
      </p>

      <section className="workforce-summary" aria-label="Workforce summary">
        <div>
          <span className="workforce-number">{staffAvailable}</span>
          <span className="label">providers with a June 2026 staff row</span>
          <span className="cell-note">of {data.trusts.length}</span>
        </div>
        <div>
          <span className="workforce-number">{data.england_sickness.value}%</span>
          <span className="label">England sickness absence rate</span>
          <span className="cell-note">July 2026</span>
        </div>
        <div>
          <span className="workforce-number">{agency.agency_target.value}%</span>
          <span className="label">agency reduction target</span>
          <span className="cell-note">2026/27</span>
        </div>
        <div>
          <span className="workforce-number">
            {agency.bank_target.min}–{agency.bank_target.max}%
          </span>
          <span className="label">bank reduction range a year</span>
          <span className="cell-note">individual trust limits</span>
        </div>
      </section>

      {chppd && (
        <section className="workforce-agent" aria-label="Care hours per patient day">
          <div className="chart-title">
            <h2 className="label">Care hours per patient day (CHPPD)</h2>
            <span className="fine">
              Curated workforce measure · trust level · {chppd.meta.period}
            </span>
          </div>
          <div className="agency-grid">
            <div>
              <h3>
                Median trust CHPPD:{' '}
                {chppd.meta.summary.median_overall_published_trusts ?? '—'} care hours per patient day
              </h3>
              <p>
                Across {num(chppd.meta.summary.with_overall)} NHS trusts with a published overall value in{' '}
                {chppd.meta.period}. CHPPD is the hours of clinical care on inpatient wards divided by
                patient days. It describes staff deployment, not the quality or safety of care.
              </p>
              <p className="fine">
                The median is an atlas calculation across the published trust values, not an official
                England figure. Source:{' '}
                <a href={chppd.meta.source_page} target="_blank" rel="noreferrer">
                  NHS England, Care hours per patient day (CHPPD) data
                </a>{' '}
                · page updated {chppd.meta.page_updated} · fetched {chppd.meta.fetched} ·{' '}
                <a href={chppd.meta.file_url} target="_blank" rel="noreferrer">
                  trust-level workbook
                </a>
                .
              </p>
            </div>
            <div>
              <h3>What is in the measure</h3>
              <p>
                Registered nurses and midwives, nursing associates, healthcare support workers and
                allied health professionals on inpatient wards, split out in the table. A trust with no
                row is not shown as zero.
              </p>
              <p className="fine">{chppd.meta.caveat}</p>
              <p className="fine">{chppd.meta.peer_median_note}</p>
            </div>
          </div>
          <details className="workforce-chppd-details">
            <summary>Show all {chppd.trusts.length} trusts with a published CHPPD value</summary>
            <div className="table-wrap" tabIndex={0}>
              <table className="results-table">
                <caption className="fine">
                  NHS England trust-level CHPPD, {chppd.meta.period}. Values are care hours per patient day and are copied as published.
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Trust</th>
                    <th scope="col">Provider type</th>
                    <th scope="col">CHPPD overall</th>
                    <th scope="col">Peer median (same type)</th>
                    <th scope="col">Registered nurses &amp; midwives</th>
                    <th scope="col">Healthcare support workers</th>
                    <th scope="col">Total AHPs</th>
                  </tr>
                </thead>
                <tbody>
                  {chppd.trusts.map((trust) => (
                    <tr key={trust.code}>
                      <th scope="row" className="name-cell">
                        <Link to={`/trusts/${trust.code}`}>{trust.name}</Link>{' '}
                        <span className="mono fine">{trust.code}</span>
                      </th>
                      <td>{trust.provider_type_label ?? '—'}</td>
                      <td className="num">{num(trust.overall, 2)}</td>
                      <td className="num">{num(trust.peer_median_overall, 2)}</td>
                      <td className="num">{num(trust.registered_nurses_midwives, 2)}</td>
                      <td className="num">{num(trust.healthcare_support_workers, 2)}</td>
                      <td className="num">{num(trust.total_ahps, 2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="csv-action">
              <CsvButton
                filename="chppd-trust-level"
                headers={['Trust code', 'Trust', 'Provider type', 'CHPPD overall', 'Peer median (same type)', 'Peer trusts', 'Registered nurses & midwives', 'Healthcare support workers', 'Total AHPs']}
                rows={chppd.trusts.map((trust) => [
                  trust.code,
                  trust.name,
                  trust.provider_type_label ?? '',
                  trust.overall ?? '',
                  trust.peer_median_overall ?? '',
                  trust.peer_trusts ?? '',
                  trust.registered_nurses_midwives ?? '',
                  trust.healthcare_support_workers ?? '',
                  trust.total_ahps ?? '',
                ])}
                meta={{
                  source: chppd.meta.source,
                  period: chppd.meta.period,
                  note: `${chppd.meta.caveat} ${chppd.meta.peer_median_note ?? ''}`.trim(),
                }}
              />
            </div>
          </details>

          <div className="chart-title">
            <h2 className="label">CHPPD ICB and region rollups</h2>
            <span className="fine">Atlas median of published trust values · not an official ICB or regional figure · trusts are not ranked</span>
          </div>
          <p className="fine">{chppd.meta.rollup_note}</p>
          <div className="table-wrap" tabIndex={0}>
            <table className="results-table">
              <caption className="fine">
                Median overall CHPPD of published trust values grouped by the trust&apos;s atlas ICB or region, {chppd.meta.period}.
              </caption>
              <thead>
                <tr>
                  <th scope="col">Area type</th>
                  <th scope="col">Area</th>
                  <th scope="col">Trusts in atlas</th>
                  <th scope="col">Trusts with a CHPPD value</th>
                  <th scope="col">Median overall CHPPD</th>
                </tr>
              </thead>
              <tbody>
                {([
                  { label: 'ICB', rows: chppd.rollups?.icb ?? [] },
                  { label: 'Region', rows: chppd.rollups?.region ?? [] },
                ] as const).flatMap(({ label, rows }) =>
                  rows.map((row) => (
                    <tr key={`${label}-${row.area_code}`}>
                      <td>{label}</td>
                      <th scope="row" className="name-cell">{row.area}</th>
                      <td className="num">{formatNumber(row.trusts_total)}</td>
                      <td className="num">{formatNumber(row.trusts_with_value)}</td>
                      <td className="num">{num(row.median, 2)}</td>
                    </tr>
                  )),
                )}
              </tbody>
            </table>
          </div>
          <div className="csv-action">
            <CsvButton
              filename="chppd-icb-region-rollups"
              headers={['Area type', 'Area code', 'Area', 'Trusts in atlas', 'Trusts with a CHPPD value', 'Median overall CHPPD']}
              rows={([
                { label: 'ICB', rows: chppd.rollups?.icb ?? [] },
                { label: 'Region', rows: chppd.rollups?.region ?? [] },
              ] as const).flatMap(({ label, rows }) =>
                rows.map((row) => [label, row.area_code, row.area, row.trusts_total, row.trusts_with_value, row.median ?? '']),
              )}
              meta={{
                source: 'Atlas calculation from NHS England trust-level CHPPD workbook',
                period: chppd.meta.period,
                note: chppd.meta.rollup_note,
              }}
            />
          </div>
          <p className="fine"><b>History and revisions.</b> {chppd.meta.revision?.note}</p>
        </section>
      )}

      <p className="workforce-callout">
        The {data.england_sickness.value}% England sickness figure is the published headline.
        Region rates below are calculated from the published FTE days lost and FTE days available,
        not a second published headline. The trust table shows the trust rate, its region and
        England.
      </p>

      <section className="workforce-agency" aria-label="Agency and bank">
        <div className="chart-title">
          <h2 className="label">Agency and bank: national only</h2>
          <span className="fine">No trust split is published</span>
        </div>
        <div className="agency-grid">
          <div>
            <h3>Agency spend</h3>
            <p>
              <strong>£{agencyFirst.value}bn</strong> in {agencyFirst.period} to{' '}
              <strong>£{agencyLast.value}bn</strong> in {agencyLast.period}. That is a{' '}
              <strong>{agency.national_agency_reduction.value}% reduction</strong>, above the{' '}
              {agency.agency_target.value}% target for {agency.agency_target.period}.
            </p>
            <p className="fine">
              The publication uses {agencyFirst.period} as its baseline. No trust-level agency
              spend series is published in the files this atlas holds, so this is not shown as a
              trust pass or fail.
            </p>
          </div>
          <div>
            <h3>Bank spend</h3>
            <p>
              The national planning framework gives a 10% year-on-year reduction and individual
              trust limits of {agency.bank_target.min}% to {agency.bank_target.max}% a year. The
              atlas shows the range, not a single 10% test.
            </p>
            <p className="fine">
              {agency.national_bank.note} No trust is marked as meeting or missing the target.
            </p>
          </div>
        </div>
        <Sources sources={data.sources} keys={['annual', 'planning']} />
      </section>

      <div className="finance-tabs workforce-tabs" role="tablist" aria-label="Provider type">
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

      <section className="workforce-peer" aria-label={`${group.label} peer summary`}>
        <div className="chart-title">
          <h2 className="label">{group.label} only</h2>
          <span className="fine">{group.providers} providers · peer group is this type only</span>
        </div>
        <p className="fine">
          {group.available} with a staff row · median {num(group.median_fte, 1)} FTE · median change{' '}
          {signed(group.median_change)} · median sickness {num(group.median_sickness, 2)}% · median
          A&E {num(group.median_ae_rate)} per 1,000 FTE · median DM01{' '}
          {num(group.median_imaging_rate)} per 1,000 FTE.
        </p>
        <p className="workforce-note">{typeNote(group)}</p>
      </section>

      <div className="table-wrap" tabIndex={0}>
        <table className="results-table workforce-table">
          <caption className="fine">
            Staff is the June 2026 monthly snapshot from NHS HCHS Workforce Statistics, shown as
            FTE and separately as headcount. Change compares June 2025 with June 2026. Sickness is
            July 2026, with the trust's region and England. A&E attendances are June 2026; DM01
            imaging exams are December 2025. Activity per person divides the published count by the
            June 2026 FTE for A&E and the December 2025 FTE for DM01; the A&E year-ago rate uses
            June 2025 FTE. Source links are below the table.
          </caption>
          <thead>
            <tr>
              <th scope="col">Provider</th>
              <th scope="col">Staff in post<br />FTE, Jun 2026</th>
              <th scope="col">Headcount<br />Jun 2026</th>
              <th scope="col">Change in FTE<br />Jun 2025 to Jun 2026</th>
              <th scope="col">Sickness<br />Jul 2026</th>
              <th scope="col">A&E per 1,000 FTE<br />Jun 2026</th>
              <th scope="col">DM01 per 1,000 FTE<br />Dec 2025</th>
              <th scope="col">Activity per person<br />one sentence</th>
            </tr>
          </thead>
          <tbody>
            {group.rows.map((row) => (
              <Row key={row.code} row={row} />
            ))}
          </tbody>
        </table>
      </div>

      <p className="workforce-note">
        <strong>RTT activity is not held.</strong> The atlas holds the RTT waiting list, which is a
        stock of patients waiting, not activity. Dividing a waiting list by staff would not be an
        activity rate, so no RTT activity per FTE is computed. <Link to="/metrics">See the RTT
        waiting series</Link>.
      </p>
      <p className="workforce-note">
        The productivity sentence is arithmetic from two published series: activity divided by
        staff. It is not a judgement about efficiency, effort or quality, and it does not adjust for
        case mix, occupancy or the services a trust runs.
      </p>
      <Sources
        sources={data.sources}
        keys={['workforce', 'sickness', 'ae', 'diagnostics', 'rtt']}
      />
    </div>
  );
}

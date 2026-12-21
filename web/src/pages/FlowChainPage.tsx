import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { fetchCapacity, fetchPopulationFlow, fetchSiteIndex } from '../api/client';
import type { FlowChainTrust, FlowChainStage } from '../api/types';
import { CapacityTestPanel } from '../components/CapacityTest';
import { readScope, resolveRegion } from '../lib/scope';
import { periodLabel } from '../lib/trusts';
import './FlowChainPage.css';

const STAGES: { key: FlowChainStage; label: string; raw: (row: FlowChainTrust) => string; delta: string; rate: string }[] = [
  {
    key: 'handover',
    label: 'Ambulance handover',
    raw: (row) =>
      row.raw.handover_hours === null ? 'Not published' : `${row.raw.handover_hours.toLocaleString('en-GB')} hours lost`,
    delta: ' h/100',
    rate: 'hours lost per 100 handovers',
  },
  {
    key: 'ae_12h',
    label: 'A&E 12-hour waits',
    raw: (row) => (row.raw.ae_12h === null ? 'Not published' : `${row.raw.ae_12h.toLocaleString('en-GB')} waits`),
    delta: ' per 1k',
    rate: 'waits per 1,000 attendances',
  },
  {
    key: 'occupancy',
    label: 'Bed occupancy',
    raw: (row) => (row.raw.occupancy === null ? 'Not published' : `${row.raw.occupancy.toFixed(1)}%`),
    delta: ' pts',
    rate: 'per cent',
  },
  {
    key: 'nctr',
    label: 'NCTR bed days',
    raw: (row) =>
      row.raw.nctr_bed_days === null ? 'Not published' : `${row.raw.nctr_bed_days.toLocaleString('en-GB')} bed days`,
    delta: ' per 100',
    rate: 'bed days per 100 occupied bed days',
  },
];

const LABEL_TEXT: Record<FlowChainTrust['label'], string> = {
  'front-door pressure': 'Front-door pressure',
  'back-door block': 'Back-door block',
  'whole-path': 'Whole-path',
  'no breach': 'No breach',
  incomplete: 'Not labelled',
};

function tone(label: FlowChainTrust['label']): string {
  if (label === 'no breach') return 'is-clear';
  if (label === 'incomplete') return 'is-missing';
  if (label === 'whole-path') return 'is-whole';
  return 'is-pressure';
}

function StageCell({ row, stage }: { row: FlowChainTrust; stage: (typeof STAGES)[number] }) {
  if (row.status !== 'ok' || !row.rate || !row.deltas) {
    return <span className="fine">—</span>;
  }
  const breached = row.breaches?.includes(stage.key);
  const delta = row.deltas[stage.key];
  return (
    <>
      <span className="flow-raw">{stage.raw(row)}</span>
      <span className={breached ? 'flow-delta is-over' : 'flow-delta'}>
        {delta > 0 ? '+' : ''}
        {delta.toFixed(1)}
        {stage.delta} vs median
      </span>
    </>
  );
}

const LABEL_ORDER: FlowChainTrust['label'][] = [
  'front-door pressure',
  'back-door block',
  'whole-path',
  'no breach',
  'incomplete',
];

function LabelCounts({ rows }: { rows: FlowChainTrust[] }) {
  const counts: Partial<Record<FlowChainTrust['label'], number>> = {};
  for (const row of rows) counts[row.label] = (counts[row.label] ?? 0) + 1;
  return (
    <div className="flow-counts" aria-label="Flow chain labels">
      {LABEL_ORDER.map((label) => (
        <div className="flow-count" key={label}>
          <span className="label">{LABEL_TEXT[label]}</span>
          <b>{counts[label] ?? 0}</b>
          <span className="fine">trusts</span>
        </div>
      ))}
    </div>
  );
}

export function FlowChainPage() {
  const { data, isPending, isError } = useQuery({
    queryKey: ['population-flow'],
    queryFn: fetchPopulationFlow,
    staleTime: Infinity,
  });
  const capacity = useQuery({
    queryKey: ['capacity'],
    queryFn: fetchCapacity,
    staleTime: Infinity,
  });
  const siteIndex = useQuery({
    queryKey: ['site-index'],
    queryFn: fetchSiteIndex,
    staleTime: Infinity,
  });
  const [params] = useSearchParams();
  const scope = readScope(params);
  const [query, setQuery] = useState('');
  const [label, setLabel] = useState('');

  const scopeInfo = useMemo(() => {
    if (scope.kind === 'national' || !scope.code) return { label: null, codes: null as Set<string> | null };
    if (scope.kind === 'trust') return { label: `trust ${scope.code}`, codes: new Set([scope.code]) };
    const trusts = siteIndex.data?.trusts ?? [];
    if (scope.kind === 'icb') {
      const name =
        siteIndex.data?.systems?.icbs.find((item) => item.code === scope.code)?.name ?? scope.code;
      const codes = siteIndex.data
        ? new Set(trusts.filter((trust) => trust.icb === scope.code).map((trust) => trust.code))
        : null;
      return { label: name, codes };
    }
    if (scope.kind === 'region') {
      const region = resolveRegion(scope.code);
      const codes = siteIndex.data
        ? new Set(
            trusts
              .filter((trust) => resolveRegion(trust.region)?.code === region?.code)
              .map((trust) => trust.code),
          )
        : null;
      return { label: region?.name ?? scope.code, codes };
    }
    return { label: null, codes: null as Set<string> | null };
  }, [scope, siteIndex.data]);

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return (data?.flowchain.trusts ?? []).filter((row) => {
      if (scopeInfo.codes && !scopeInfo.codes.has(row.code)) return false;
      if (label && row.label !== label) return false;
      if (!needle) return true;
      return row.name.toLowerCase().includes(needle) || row.code.toLowerCase().includes(needle);
    });
  }, [data, query, label, scopeInfo]);

  if (isPending) {
    return (
      <div className="container page">
        <p className="eyebrow">Flow chain</p>
        <p className="lede">Loading the four published stages…</p>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="container page">
        <p className="eyebrow">Flow chain</p>
        <h1 className="display">The flow chain is not available.</h1>
        <p className="lede">The exported data file is missing from this build.</p>
      </div>
    );
  }

  const flow = data.flowchain;
  const medians = flow.meta.medians.acute;
  const shown = rows;
  const scopeLoading =
    (scope.kind === 'icb' || scope.kind === 'region') && siteIndex.isPending;
  const scopeUnavailable =
    (scope.kind === 'icb' || scope.kind === 'region') && siteIndex.isError;
  const monthMismatch = scope.month !== null && scope.month !== flow.meta.period;

  return (
    <div className="container page flow-chain-page">
      <header className="page-head">
        <p className="eyebrow">Patient flow · {periodLabel(flow.meta.period)}</p>
        <h1 className="display">Where does the path break first?</h1>
        <p className="lede">
          One row per acute trust. Four published stages, each compared with the median acute trust.
          The first stage above the median sets a plain reading: front-door pressure, back-door
          block, whole-path, or no breach.
        </p>
      </header>

      <p className="flow-rule" role="note">
        {flow.meta.not_score} {flow.meta.rule}
      </p>

      {scope.kind !== 'national' && scopeInfo.label && (
        <p className="flow-rule" role="note">
          Scope: {scopeInfo.label}. Showing {shown.length} of {flow.trusts.length} acute trusts
          {scopeLoading ? ' while the trust list loads' : ''}
          {scopeUnavailable ? ' (the trust list did not load, so all acute trusts are shown)' : ''}.
          Labels use the England peer medians, not a local median.{' '}
          <Link to="/flowchain?scope=national">Show all England</Link>
        </p>
      )}
      {monthMismatch && (
        <p className="flow-rule" role="note">
          This page holds one month only: {periodLabel(flow.meta.period)}. The month in the address
          ({scope.month}) is not shown and no figure is scaled to it.
        </p>
      )}

      <LabelCounts rows={shown} />

      <section className="flow-medians" aria-label="Peer medians">
        <div className="chart-title">
          <h2 className="label">The medians and the month</h2>
          <span className="fine">{periodLabel(flow.meta.period)} · {flow.meta.universe} acute trusts</span>
        </div>
        <div className="table-wrap" tabIndex={0}>
          <table className="results-table">
            <thead>
              <tr>
                <th scope="col">Stage</th>
                <th scope="col">Peer median</th>
                <th scope="col">Unit used for the test</th>
              </tr>
            </thead>
            <tbody>
              {STAGES.map((stage) => (
                <tr key={stage.key}>
                  <td className="name-cell">{stage.label}</td>
                  <td className="mono">{medians[stage.key]?.toFixed(1)}</td>
                  <td>{stage.rate}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="fine">
          The test uses rates, not raw counts, so a large trust is not labelled by size alone. The
          raw published figure stays in each row. Occupancy has no denominator beyond the bed base.
        </p>
      </section>

      {capacity.data?.test && <CapacityTestPanel test={capacity.data.test} linkToPage />}

      <section className="flow-controls" aria-label="Filter the chain">
        <label className="field">
          <span>Search trusts</span>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Name or code"
          />
        </label>
        <label className="field">
          <span>Reading</span>
          <select value={label} onChange={(event) => setLabel(event.target.value)}>
            <option value="">All readings</option>
            <option value="front-door pressure">Front-door pressure</option>
            <option value="back-door block">Back-door block</option>
            <option value="whole-path">Whole-path</option>
            <option value="no breach">No breach</option>
            <option value="incomplete">Not labelled</option>
          </select>
        </label>
        <span className="fine">
          Showing {shown.length} of {flow.trusts.length} acute trusts
        </span>
      </section>

      <section className="flow-table-block" aria-label="Acute trust flow chain">
        <div className="table-wrap" tabIndex={0}>
          <table className="results-table flow-table">
            <thead>
              <tr>
                <th scope="col">Trust</th>
                {STAGES.map((stage) => (
                  <th scope="col" key={stage.key}>
                    {stage.label}
                  </th>
                ))}
                <th scope="col">First breach and reading</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((row) => (
                <tr key={row.code} className={row.status === 'incomplete' ? 'is-incomplete' : undefined}>
                  <th scope="row" className="name-cell">
                    <Link to={`/trusts/${row.code}`}>{row.name}</Link>
                    <span className="subline">{row.code} · {row.provider_type_label}</span>
                  </th>
                  {STAGES.map((stage) => (
                    <td key={stage.key}>
                      <StageCell row={row} stage={stage} />
                    </td>
                  ))}
                  <td>
                    {row.status === 'incomplete' ? (
                      <span className="flow-label is-missing">
                        Not labelled: no {row.missing?.map((item) => STAGES.find((stage) => stage.key === item)?.label ?? item).join(', no ')}
                      </span>
                    ) : (
                      <>
                        <span className={`flow-label ${tone(row.label)}`}>{LABEL_TEXT[row.label]}</span>
                        <span className="fine">
                          {row.first_breach
                            ? `First breach: ${STAGES.find((stage) => stage.key === row.first_breach)?.label}`
                            : 'No stage above its peer median'}
                        </span>
                      </>
                    )}
                  </td>
                </tr>
              ))}
              {shown.length === 0 && (
                <tr>
                  <td colSpan={6} className="empty">
                    No acute trust matches this filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="flow-limits" aria-label="Limits">
        <div className="chart-title">
          <h2 className="label">What this reading is not</h2>
          <span className="fine">Limits stay visible</span>
        </div>
        <ul>
          <li>{flow.meta.missing_note}</li>
          <li>
            It is not a score. Four stages do not rank a trust on quality, and a label is not a
            judgement about care.
          </li>
          <li>
            Care-home beds and GP practices are now part of the test, on this page and on the
            capacity page. The test compares medians by label. It does not set a capacity
            threshold, and it does not show cause.
          </li>
          <li>
            A catchment is not a discharge destination, and patients cross trust boundaries. A
            provider inside a catchment is not capacity available to that trust&apos;s patients.
          </li>
          <li>
            Handover hours come from ambulance trusts split by receiving NHS trust. The flow chain
            cannot see a patient after discharge.
          </li>
        </ul>
      </section>

      <p className="fine flow-foot">
        Sources: NHS England Ambulance Management Information; A&amp;E Attendances and Emergency
        Admissions; Bed Availability and Occupancy; and Discharge Ready Date. All are monthly
        published figures for {periodLabel(flow.meta.period)}, licensed under the Open Government
        Licence v3.0.
      </p>
    </div>
  );
}

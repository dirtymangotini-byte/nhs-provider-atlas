import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { fetchSiteIndex } from '../api/client';
import type { FlowStage } from '../api/types';
import { periodLabel } from '../lib/trusts';
import { readScope, resolveRegion, withScope } from '../lib/scope';
import './FlowPage.css';

function formatValue(value: number | null | undefined, unit: string): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  if (unit === '%') return `${value.toFixed(1)}%`;
  return new Intl.NumberFormat('en-GB').format(Math.round(value));
}

function signed(value: number, unit: string): string {
  const sign = value > 0 ? '+' : value < 0 ? '−' : '';
  const size = Math.abs(value);
  const body =
    unit === '%'
      ? `${size.toFixed(1)} points`
      : new Intl.NumberFormat('en-GB').format(Math.round(size));
  return `${sign}${body}`;
}

function Stage({
  stage,
  period,
  previous,
  isBlock,
}: {
  stage: FlowStage;
  period: string;
  previous: string | null;
  isBlock: boolean;
}) {
  const value = stage.values[period] ?? null;
  const before = previous ? (stage.values[previous] ?? null) : null;
  const change = value !== null && before !== null ? value - before : null;

  return (
    <li className={`flow-stage${isBlock ? ' is-block' : ''}`}>
      <span className="flow-label">{stage.label}</span>
      <span className="flow-value">{formatValue(value, stage.unit)}</span>
      <span className={`flow-delta${isBlock ? ' is-block' : ''}`}>
        {value === null ? (
          'No figure this month'
        ) : change === null ? (
          'No month before to compare'
        ) : (
          <>
            <span aria-hidden="true">{change > 0 ? '▲' : change < 0 ? '▼' : '■'}</span>{' '}
            {signed(change, stage.unit)} on the month before
          </>
        )}
      </span>
      <span className="flow-note">{stage.short}</span>
      <span className="flow-source">{stage.source}</span>
    </li>
  );
}

export function FlowPage() {
  const { data, isPending, isError } = useQuery({
    queryKey: ['site-index'],
    queryFn: fetchSiteIndex,
    staleTime: Infinity,
  });
  const [params, setParams] = useSearchParams();
  const scope = readScope(params);
  const region = scope.kind === 'region' ? resolveRegion(scope.code) : null;
  const trust = scope.kind === 'trust' ? data?.trusts.find((item) => item.code === scope.code) : null;
  const icb = scope.kind === 'icb' ? data?.systems?.icbs.find((item) => item.code === scope.code) : null;
  const scopeName = trust?.name ?? icb?.name ?? region?.name ?? null;

  if (isPending) {
    return (
      <div className="container page">
        <p className="eyebrow">Patient flow</p>
        <p className="lede">Loading the flow chain…</p>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="container page">
        <p className="eyebrow">Patient flow</p>
        <h1 className="display">The flow chain is not available.</h1>
        <p className="lede">The exported data files are missing from this build.</p>
      </div>
    );
  }

  const flow = data.flow;
  if (!flow || flow.stages.length === 0 || flow.months.length === 0) {
    return (
      <div className="container page">
        <p className="eyebrow">Patient flow</p>
        <h1 className="display">The flow chain is not in this build.</h1>
        <p className="lede">
          This build does not hold the flow data. Rebuild the export with{' '}
          <code>python scripts/export_public.py</code> to add it.
        </p>
      </div>
    );
  }

  const last = flow.months.length - 1;
  const chosen = scope.month ? flow.months.findIndex((month) => month.period === scope.month) : -1;
  const index = chosen >= 0 ? chosen : last;
  const month = flow.months[index];
  const previousPeriod = index > 0 ? flow.months[index - 1].period : null;
  const blockStage = flow.stages.find((stage) => stage.key === month.block) ?? null;

  const setMonth = (period: string | null) => {
    const next = new URLSearchParams(params);
    if (period) next.set('month', period);
    else next.delete('month');
    setParams(next);
  };

  return (
    <div className="container page flow-page">
      <header className="page-head">
        <p className="eyebrow">Patient flow{scopeName ? ` · ${scopeName}` : ''}</p>
        <h1 className="display">Where the flow is stuck.</h1>
        <p className="lede">
          One month, read left to right in the order a patient moves through the system. Each stage
          is a monthly total or rate, and the stage that looks like the block is marked. It is not
          live data.
        </p>
      </header>

      {scope.kind !== 'national' && (
        <p className="fine flow-scope-note" role="note">
          Scope: {scopeName ?? 'the selected area'}. This flow chain is England-wide; trust-level
          flow is not held.{' '}
          {trust && (
            <>
              <Link to={withScope('/trusts', scope)}>See what is held for {trust.name}</Link>.{' '}
            </>
          )}
          <Link to={withScope('/pressure', scope)}>See the pressure table for this scope</Link>.
        </p>
      )}

      <div className="flow-controls">
        <label className="field" htmlFor="flow-month">
          <span>Month</span>
          <input
            id="flow-month"
            type="range"
            min={0}
            max={last}
            step={1}
            value={index}
            aria-valuetext={periodLabel(month.period)}
            onChange={(event) => setMonth(flow.months[Number(event.target.value)]?.period ?? null)}
          />
        </label>
        <span className="flow-month-name">{periodLabel(month.period)}</span>
        <button
          type="button"
          className="flow-latest"
          onClick={() => setMonth(null)}
          disabled={index === last}
        >
          Latest
        </button>
      </div>

      <ol className="flow-chain" aria-label="Flow stages in patient time order">
        {flow.stages.map((stage) => (
          <Stage
            key={stage.key}
            stage={stage}
            period={month.period}
            previous={previousPeriod}
            isBlock={stage.key === month.block}
          />
        ))}
      </ol>

      <p className="flow-callout" role="status">
        {month.sentence}
      </p>

      {blockStage && (
        <p className="fine flow-block-note">
          The block is {blockStage.label.toLowerCase()}. {blockStage.note}
          {blockStage.standard ? ` Standard: ${blockStage.standard}.` : ''}
        </p>
      )}

      <p className="fine flow-explain">
        The arrows compare one month with the month before. They show direction, not proof of a
        change in the underlying service. The thresholds behind the block are set out on the{' '}
        <Link to={withScope('/pressure', scope)}>pressure page</Link>.
      </p>

      <section className="flow-sources" aria-label="Sources">
        <h2 className="label">Sources</h2>
        <p className="fine">{flow.sources}</p>
        <p className="fine">
          Licensed under the Open Government Licence v3.0. Monthly values only, so they can differ
          from the live daily position a trust sees.
        </p>
      </section>
    </div>
  );
}

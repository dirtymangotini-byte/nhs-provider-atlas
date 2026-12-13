import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { fetchSiteIndex } from '../api/client';
import type { Crosswalk } from '../api/types';

const STATUS_LABELS: Record<string, string> = {
  mapped_to_current: 'Mapped to the current boundary',
  unaffected: 'Not affected by the boundary',
  management_only: 'Management roll-up only',
  announced_not_in_force: 'Announced, not in force',
};

function statusLabel(status: string): string {
  return STATUS_LABELS[status] ?? status.replaceAll('_', ' ');
}

function DateText({ value }: { value: string | null | undefined }) {
  if (!value) return <span className="fine">Date not held</span>;
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return <span>{value}</span>;
  return <time dateTime={value}>{date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })}</time>;
}

function Series({ crosswalk }: { crosswalk: Crosswalk }) {
  return (
    <section className="boundaries-series" aria-label="Series and boundaries">
      <div className="boundaries-section-head">
        <h2 className="label">How each series is held</h2>
        <span className="fine">Published, not re-based</span>
      </div>
      <div className="table-wrap" tabIndex={0}>
        <table className="results-table boundaries-table">
          <thead>
            <tr>
              <th scope="col">Series</th>
              <th scope="col">Status</th>
              <th scope="col">Before</th>
              <th scope="col">After</th>
              <th scope="col">What this means</th>
            </tr>
          </thead>
          <tbody>
            {crosswalk.series.map((row) => (
              <tr key={row.level}>
                <th scope="row">{row.label}</th>
                <td>
                  <span className={`boundaries-chip is-${row.status}`}>{statusLabel(row.status)}</span>
                </td>
                <td>{row.before ?? '—'}</td>
                <td>{row.after ?? '—'}</td>
                <td className="boundaries-note-cell">{row.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function BoundariesPage() {
  const { data, isPending, isError } = useQuery({
    queryKey: ['site-index'],
    queryFn: fetchSiteIndex,
    staleTime: Infinity,
    retry: false,
  });

  if (isPending) {
    return (
      <div className="container page">
        <p className="eyebrow">Boundaries</p>
        <p className="lede">Loading the boundary crosswalk…</p>
      </div>
    );
  }

  if (isError || !data?.crosswalk) {
    return (
      <div className="container page">
        <p className="eyebrow">Boundaries</p>
        <h1 className="display">The boundary crosswalk is not available.</h1>
        <p className="lede">
          This build does not hold the published crosswalk. The atlas does not guess a boundary.
        </p>
      </div>
    );
  }

  const crosswalk = data.crosswalk;

  return (
    <div className="container page boundaries-page">
      <style>{`
        .boundaries-summary {
          display: grid;
          grid-template-columns: minmax(0, 0.8fr) minmax(0, 0.8fr) minmax(0, 1.6fr);
          gap: 18px 28px;
          border-top: 1px solid var(--ink);
          border-bottom: 1px solid var(--rule);
          padding: var(--space-3) 0;
          margin-top: var(--space-5);
        }
        .boundaries-summary b { display: block; font-family: var(--font-serif); font-size: 24px; font-weight: 400; line-height: 1.2; margin-top: 3px; }
        .boundaries-summary-note p { margin: 4px 0 0; max-width: 68ch; }
        .boundaries-explain { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 28px; margin-top: var(--space-5); }
        .boundaries-explain article { border-top: 1px solid var(--ink); padding-top: 10px; }
        .boundaries-explain h2 { font-family: var(--font-serif); font-size: 23px; font-weight: 400; line-height: 1.2; margin: 4px 0 8px; }
        .boundaries-explain p { margin: 0; max-width: 62ch; }
        .boundaries-series { margin-top: var(--space-6); }
        .boundaries-section-head { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; border-bottom: 1px solid var(--ink); padding-bottom: 8px; }
        .boundaries-table { min-width: 780px; }
        .boundaries-table th[scope='row'] { font-weight: 450; text-align: left; white-space: nowrap; }
        .boundaries-table td { vertical-align: top; }
        .boundaries-note-cell { min-width: 260px; }
        .boundaries-chip { display: inline-block; padding: 1px 6px; border: 1px solid var(--rule); font-size: 10.5px; line-height: 1.6; text-transform: uppercase; letter-spacing: 0.08em; }
        .boundaries-chip.is-mapped_to_current { border-color: var(--signal); color: var(--signal); }
        .boundaries-chip.is-announced { border-style: dashed; color: var(--ink-3); }
        .boundaries-future { border-left: 3px solid var(--signal); border-top: 1px solid var(--rule); border-bottom: 1px solid var(--rule); padding: var(--space-4); margin-top: var(--space-6); max-width: 88ch; }
        .boundaries-future-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; }
        .boundaries-future h2 { font-family: var(--font-serif); font-size: clamp(22px, 3vw, 30px); font-weight: 400; line-height: 1.15; margin: 4px 0 0; }
        .boundaries-future-date { font-size: 13px; color: var(--ink-3); margin: 8px 0; }
        .boundaries-future-list { margin: 12px 0; }
        .boundaries-future-list ul { display: flex; flex-wrap: wrap; gap: 4px 16px; padding-left: 1.1em; margin: 5px 0 0; }
        .boundaries-method { border-top: 1px solid var(--ink); margin-top: var(--space-6); padding-top: var(--space-3); max-width: 82ch; }
        .boundaries-method p { margin: 0 0 9px; }
        @media (max-width: 760px) {
          .boundaries-summary, .boundaries-explain { grid-template-columns: 1fr; }
          .boundaries-future { padding: 12px; }
          .boundaries-future-head { flex-direction: column; gap: 8px; }
        }
      `}</style>
      <header className="page-head">
        <p className="eyebrow">Boundaries</p>
        <h1 className="display">Which boundary does each number use?</h1>
        <p className="lede">
          Boundaries change. A time series can look different if it is silently moved from one map
          to another. This page shows the published position, the current treatment and the
          announced future change.
        </p>
      </header>

      <section className="boundaries-summary" aria-label="Current boundary position">
        <div>
          <span className="label">Current boundary date</span>
          <b>
            <DateText value={crosswalk.boundary} />
          </b>
        </div>
        <div>
          <span className="label">Treatment</span>
          <b>{statusLabel(crosswalk.status)}</b>
        </div>
        <div className="boundaries-summary-note">
          <span className="label">The rule</span>
          <p>{crosswalk.note}</p>
        </div>
      </section>

      <section className="boundaries-explain" aria-label="As published and future boundary">
        <article>
          <span className="label">As published</span>
          <h2>The figure keeps its published period.</h2>
          <p>
            The atlas does not restate an old month in a new boundary and then present it as the
            old figure. Where a month is grouped through today’s map, the page says so.
          </p>
        </article>
        <article>
          <span className="label">Future boundary</span>
          <h2>Announced changes are not applied early.</h2>
          <p>
            A boundary that is announced but not in force stays outside every current month. The
            atlas does not invent a bridge or move a trust before the legal date.
          </p>
        </article>
      </section>

      <Series crosswalk={crosswalk} />

      <section className="boundaries-future" aria-label="Announced future boundary change">
        <div className="boundaries-future-head">
          <div>
            <span className="label">Future change</span>
            <h2>{crosswalk.future.label}</h2>
          </div>
          <span className="boundaries-chip is-announced">{statusLabel(crosswalk.future.status)}</span>
        </div>
        <p className="boundaries-future-date">
          Effective <DateText value={crosswalk.future.date} />.
        </p>
        <p>{crosswalk.future.message}</p>
        <div className="boundaries-future-list">
          <span className="label">Integrated care boards named in the announcement</span>
          <ul>
            {crosswalk.future.icbs.map((name) => (
              <li key={name}>{name}</li>
            ))}
          </ul>
        </div>
        <p className="fine">
          The change is not applied to any current month. No mapping is inferred beyond the
          published crosswalk. <a href={crosswalk.future.source_url} target="_blank" rel="noreferrer">Read the announcement ↗</a>
        </p>
      </section>

      <section className="boundaries-method" aria-label="Source and limits">
        <h2 className="label">Source and limits</h2>
        <p>
          Source: <a href={crosswalk.source_url} target="_blank" rel="noreferrer">{crosswalk.source} ↗</a>.
          Open Government Licence v3.0.
        </p>
        <p className="fine">
          A trust keeps its ODS code. ICB and region roll-ups depend on the map in force for the
          month. A change in the map can change a roll-up without changing any trust figure.
        </p>
        <p className="fine">
          See also: <Link to="/systems">ICB and region roll-ups</Link> ·{' '}
          <Link to="/coverage">coverage and assurance</Link>.
        </p>
      </section>
    </div>
  );
}

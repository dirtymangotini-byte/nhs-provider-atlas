import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { fetchSegmentChanges } from '../api/client';
import type { SegmentChanges, SegmentRow } from '../api/programme3-types';
import { EvidenceButton } from '../components/EvidenceButton';
import {
  crossedText,
  directionName,
  segmentFigure,
  segmentName,
  valueText,
} from '../lib/programme3';
import './Programme3.css';

function shortType(value: string): string {
  return value
    .replace('Mental health and community trust', 'Mental health and community')
    .replace('Acute trust', 'Acute')
    .replace('Ambulance trust', 'Ambulance');
}

function order(rows: SegmentRow[]): SegmentRow[] {
  const rank = { improved: 0, deteriorated: 1, 'no change': 2, null: 3 } as const;
  return [...rows].sort((left, right) => {
    const byMove = rank[left.direction ?? 'null'] - rank[right.direction ?? 'null'];
    if (byMove !== 0) return byMove;
    return left.name.localeCompare(right.name);
  });
}

function Summary({ data }: { data: SegmentChanges }) {
  const cards = [
    {
      label: 'Moved to a better segment',
      value: data.summary.improved,
      note: 'A lower segment number.',
    },
    {
      label: 'Moved to a worse segment',
      value: data.summary.deteriorated,
      note: 'A higher segment number.',
    },
    {
      label: 'Crossed a score threshold',
      value: data.summary.crossed,
      note: `Boundaries at ${data.thresholds.join(', ')}.`,
    },
    {
      label: 'No segment change',
      value: data.summary.unchanged,
      note: `${data.summary.matched} trusts matched across both quarters.`,
    },
  ];
  return (
    <section className="p3-cards" aria-label="Segment change summary">
      {cards.map((card) => (
        <article className="p3-card" key={card.label}>
          <p className="eyebrow">{card.label}</p>
          <p className="p3-card-value">{card.value}</p>
          <p className="p3-card-note">{card.note}</p>
        </article>
      ))}
    </section>
  );
}

export function SegmentChangesPage() {
  const { data, isPending, isError } = useQuery({
    queryKey: ['segment-changes'],
    queryFn: fetchSegmentChanges,
    staleTime: Infinity,
  });

  return (
    <div className="container page p3-page">
      <header className="page-head">
        <p className="eyebrow">2026/27 programme</p>
        <h1 className="display">Who moved between oversight segments?</h1>
        <p className="lede">
          Every trust with a row in both quarters, placed on the same 2026/27 thresholds.
          See who moved, which way, and whether the move crossed 1.94, 2.34 or 2.77.
        </p>
      </header>

      {isPending && <p className="lede">Loading the segment files…</p>}
      {isError && (
        <p className="lede">The segment file is not available. Rebuild the data and try again.</p>
      )}

      {data && (
        <>
          <p className="p3-source fine">
            Window: {data.window.before.label} ({data.window.before.start} to{' '}
            {data.window.before.end}) to {data.window.after.label} ({data.window.after.start} to{' '}
            {data.window.after.end}). Source:{' '}
            <a href={data.sources[0].url}>{data.sources[0].label}</a>, published{' '}
            {data.sources[0].published}; and{' '}
            <a href={data.sources[1].url}>{data.sources[1].label}</a>, published{' '}
            {data.sources[1].published}. Fetched {data.sources[0].fetched}.
          </p>

          <p className="p3-note">
            <strong>These quarters are not directly comparable.</strong> NHS England changed the
            metrics and the method. The Q4 2025/26 segment here is recalculated with the 2026/27
            thresholds, so it is not the segment published at the time. {data.confidence.why}
          </p>

          <Summary data={data} />

          <section className="p3-section" aria-labelledby="p3-seg-table">
            <h2 id="p3-seg-table">Trust by trust</h2>
            <p className="fine">
              Sorted by movers first. A segment of 1 is the least challenged. The score is the
              average of the scored Oversight Framework metrics. A trust in financial deficit
              cannot sit above Segment 3.
            </p>
            <div className="table-wrap" tabIndex={0}>
              <table className="results-table p3-table">
                <caption className="p3-caption">
                  {data.window.before.label} to {data.window.after.label}. Recalculated Q4
                  segment against published Q1 segment.
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Trust</th>
                    <th scope="col">Type</th>
                    <th scope="col">Q4 score</th>
                    <th scope="col">Q1 score</th>
                    <th scope="col">Q4 segment</th>
                    <th scope="col">Q1 segment</th>
                    <th scope="col">Move</th>
                    <th scope="col">Threshold crossed</th>
                    <th scope="col">Cite</th>
                  </tr>
                </thead>
                <tbody>
                  {order(data.rows).map((row) => (
                    <tr key={row.code}>
                      <th scope="row" className="name-cell">
                        <Link to={`/trusts?trust=${row.code}`}>{row.name}</Link>
                        <span className="subline">{row.code}</span>
                      </th>
                      <td>{shortType(row.type)}</td>
                      <td className="p3-nowrap">{valueText(row.score_before, 2)}</td>
                      <td className="p3-nowrap">{valueText(row.score_after, 2)}</td>
                      <td className="p3-nowrap">{segmentName(row.segment_before)}</td>
                      <td className="p3-nowrap">{segmentName(row.segment_after)}</td>
                      <td className={row.direction === 'deteriorated' ? 'p3-bad' : 'p3-good'}>
                        {directionName(row.direction)}
                      </td>
                      <td className="p3-nowrap">{crossedText(row.thresholds_crossed)}</td>
                      <td>
                        <EvidenceButton figure={segmentFigure(data, row)} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="p3-limits" aria-labelledby="p3-seg-limits">
            <h2 id="p3-seg-limits">What this cannot tell you</h2>
            <ul>
              {data.limits.map((limit) => (
                <li key={limit}>{limit}</li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}

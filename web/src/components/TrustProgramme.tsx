import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  fetchEstate,
  fetchFinanceAccounts,
  fetchSegmentChanges,
  fetchSources,
  fetchStaff,
  fetchStandards2027,
} from '../api/client';
import type { SourceRef } from '../api/programme3-types';
import { CsvTableButton } from './CsvButton';
import type { Sources, TrustDetail } from '../api/types';
import { gapText as floorGapText, monthlyText, valueText as floorValueText } from '../lib/programme';
import { money, segmentName, valueText } from '../lib/programme3';
import { gapText, periodLabel } from '../lib/trusts';
import './TrustProgramme.css';

type Standards = TrustDetail['standards'];
type Measures = TrustDetail['measures'];

type Row = {
  key: string;
  item: string;
  figure: string;
  note?: string;
  chip?: { tone: 'good' | 'bad' | 'flat'; label: string };
  period: string;
  source: { label: string; url: string | null; published: string | null };
};

function dayLabel(value: string): string {
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

function sourceOf(ref: SourceRef): Row['source'] {
  return { label: ref.label, url: ref.url, published: ref.published };
}

function quarterPeriod(start: string, end: string, label: string): string {
  return `${label}, ${dayLabel(start)} to ${dayLabel(end)}`;
}

function measurePeriod(measures: Measures, key: string): string | null {
  const measure = measures.find((row) => row.key === key);
  const last = measure?.values[measure.values.length - 1]?.[0];
  return last ? periodLabel(last) : null;
}

function measureSource(sources: Sources | undefined, key: string): Row['source'] {
  const sourceMeasure = sources?.measures.find((row) => row.key === key);
  const area = sourceMeasure
    ? sources?.work_areas.find(
        (row) => row.dataset === sourceMeasure.dataset || row.title === sourceMeasure.dataset,
      )
    : undefined;
  return {
    label: area?.title ?? sourceMeasure?.dataset ?? 'NHS England statistics',
    url: area?.page_url ?? null,
    published: null,
  };
}

function Cell({ row }: { row: Row }) {
  return (
    <tr>
      <th scope="row" className="name-cell">
        {row.item}
        {row.note && <span className="subline">{row.note}</span>}
      </th>
      <td className="tp-figure">
        {row.figure}
        {row.chip && <span className={`glance-chip ${row.chip.tone}`}>{row.chip.label}</span>}
      </td>
      <td data-label="Period" className="tp-period">
        {row.period}
      </td>
      <td data-label="Source" className="tp-source">
        {row.source.url ? (
          <a href={row.source.url} target="_blank" rel="noreferrer">
            {row.source.label}
          </a>
        ) : (
          row.source.label
        )}
        {row.source.published && (
          <span className="subline">published {dayLabel(row.source.published)}</span>
        )}
      </td>
    </tr>
  );
}

export function TrustProgramme({
  code,
  standards,
  measures,
  compact = false,
}: {
  code: string;
  standards: Standards;
  measures: Measures;
  compact?: boolean;
}) {
  const segment = useQuery({
    queryKey: ['segment-changes'],
    queryFn: fetchSegmentChanges,
    staleTime: Infinity,
    retry: false,
  });
  const staff = useQuery({
    queryKey: ['staff'],
    queryFn: fetchStaff,
    staleTime: Infinity,
    retry: false,
  });
  const finance = useQuery({
    queryKey: ['finance-accounts'],
    queryFn: fetchFinanceAccounts,
    staleTime: Infinity,
    retry: false,
  });
  const estate = useQuery({
    queryKey: ['estate'],
    queryFn: fetchEstate,
    staleTime: Infinity,
    retry: false,
  });
  const { data: sources } = useQuery({
    queryKey: ['sources'],
    queryFn: fetchSources,
    staleTime: Infinity,
    retry: false,
  });
  const standards2027 = useQuery({
    queryKey: ['standards-2027'],
    queryFn: fetchStandards2027,
    staleTime: Infinity,
    retry: false,
  });

  if (
    segment.isPending ||
    staff.isPending ||
    finance.isPending ||
    estate.isPending ||
    standards2027.isPending
  ) {
    return (
      <section
        className={`trust-standards trust-programme${compact ? ' is-compact' : ''}`}
        aria-label="2026/27 programme figures"
      >
        <div className="chart-title">
          <h2 className="label">2026/27 programme</h2>
          <span className="fine">Each figure with its own period and source</span>
        </div>
        <p className="fine">Loading the programme files…</p>
      </section>
    );
  }

  const rows: Row[] = [];

  /* Segment and move. */
  const segmentData = segment.data;
  const segmentRow = segmentData?.rows.find((row) => row.code === code);
  if (segmentData) {
    const period = quarterPeriod(
      segmentData.window.after.start,
      segmentData.window.after.end,
      segmentData.window.after.label,
    );
    const after = sourceOf(segmentData.sources[1] ?? segmentData.sources[0]);
    if (segmentRow) {
      const moved =
        segmentRow.direction === 'improved'
          ? `Up from ${segmentName(segmentRow.segment_before)} in ${segmentData.window.before.label}, recalculated.`
          : segmentRow.direction === 'deteriorated'
            ? `Down from ${segmentName(segmentRow.segment_before)} in ${segmentData.window.before.label}, recalculated.`
            : `No move from ${segmentName(segmentRow.segment_before)} in ${segmentData.window.before.label}, recalculated.`;
      rows.push({
        key: 'programme_segment',
        item: 'Oversight Framework segment',
        figure: segmentName(segmentRow.segment_after),
        note: moved,
        chip: {
          tone:
            segmentRow.direction === 'improved'
              ? 'good'
              : segmentRow.direction === 'deteriorated'
                ? 'bad'
                : 'flat',
          label:
            segmentRow.direction === 'improved'
              ? 'improved'
              : segmentRow.direction === 'deteriorated'
                ? 'deteriorated'
                : 'no change',
        },
        period,
        source: after,
      });
      rows.push({
        key: 'programme_score',
        item: 'Average Oversight Framework score',
        figure: valueText(segmentRow.score_after, 2),
        note: `${valueText(segmentRow.score_before, 2)} in ${segmentData.window.before.label}, recalculated.`,
        period,
        source: after,
      });
    } else {
      rows.push({
        key: 'programme_segment',
        item: 'Oversight Framework segment',
        figure: 'Not held',
        note: 'This trust has no row in the segment file for the quarter.',
        period,
        source: after,
      });
    }
  } else {
    rows.push({
      key: 'programme_segment',
      item: 'Oversight Framework segment',
      figure: 'Not held',
      period: 'Q1 2026/27',
      source: { label: 'Segment file not loaded', url: null, published: null },
    });
  }

  /* Legacy standards gaps. */
  for (const standard of standards) {
    rows.push({
      key: `programme_standard_${standard.key}`,
      item: `Legacy standard: ${standard.label}`,
      figure: standard.unit === '%' ? `${standard.value.toFixed(1)}%` : `${standard.value}`,
      note: gapText(standard.gap, standard.threshold, standard.unit),
      chip: { tone: standard.met ? 'good' : 'bad', label: standard.met ? 'met' : 'not met' },
      period: measurePeriod(measures, standard.key) ?? 'Period not held',
      source: measureSource(sources, standard.key),
    });
  }

  /* Sickness and survey. */
  const staffData = staff.data;
  const staffRow = staffData?.rows.find((row) => row.code === code);
  if (staffData) {
    const period = staffRow?.sickness_period
      ? periodLabel(staffRow.sickness_period)
      : staffData.national.sickness_period
        ? periodLabel(staffData.national.sickness_period)
        : 'Period not held';
    rows.push({
      key: 'programme_sickness',
      item: 'Sickness absence rate',
      figure:
        staffRow?.sickness === null || staffRow?.sickness === undefined
          ? 'Not held'
          : `${valueText(staffRow.sickness, 2)}%`,
      note:
        staffRow?.gap === null || staffRow?.gap === undefined
          ? 'Ambition is about 4.1%, national.'
          : `${staffRow.gap > 0 ? '+' : '−'}${Math.abs(staffRow.gap).toFixed(1)} points against the about 4.1% ambition.`,
      period,
      source: sourceOf(staffData.sources.sickness),
    });
    for (const measure of staffData.survey_measures) {
      const value = staffRow?.survey[measure.key];
      rows.push({
        key: `programme_survey_${measure.key}`,
        item: `Staff survey: ${measure.label.toLowerCase()}`,
        figure:
          value === null || value === undefined
            ? 'Not held'
            : measure.unit === '%'
              ? `${valueText(value, 1)}%`
              : `${valueText(value, 1)} ${measure.unit}`,
        period: staffData.national.survey_year
          ? `Staff survey ${staffData.national.survey_year}`
          : 'Period not held',
        source: sourceOf(staffData.sources.survey),
      });
    }
  } else {
    rows.push({
      key: 'programme_sickness',
      item: 'Sickness absence rate',
      figure: 'Not held',
      period: 'July 2026',
      source: { label: 'Sickness file not loaded', url: null, published: null },
    });
  }

  /* Income, pay, agency share and surplus. */
  const financeData = finance.data;
  const financeRow = financeData?.rows.find((row) => row.code === code);
  if (financeData) {
    const period = financeData.year;
    const source = sourceOf(financeData.sources.accounts);
    rows.push({
      key: 'programme_income',
      item: 'Annual income',
      figure: money(financeRow?.income),
      period,
      source,
    });
    rows.push({
      key: 'programme_pay',
      item: 'Annual pay cost',
      figure: money(financeRow?.pay),
      period,
      source,
    });
    rows.push({
      key: 'programme_agency_share',
      item: 'Agency share of pay',
      figure:
        financeRow?.agency_share === null || financeRow?.agency_share === undefined
          ? 'Not held'
          : `${valueText(financeRow.agency_share, 1)}%`,
      note:
        financeRow?.agency === null || financeRow?.agency === undefined
          ? undefined
          : `${money(financeRow.agency)} of agency and contract staff cost.`,
      period,
      source,
    });
    rows.push({
      key: 'programme_surplus',
      item: 'Surplus or deficit',
      figure: money(financeRow?.surplus),
      note: 'A surplus is positive. A deficit is negative.',
      period,
      source,
    });
  } else {
    rows.push({
      key: 'programme_income',
      item: 'Annual income',
      figure: 'Not held',
      period: '2024/25',
      source: { label: 'Accounts file not loaded', url: null, published: null },
    });
  }

  /* Estate backlog. */
  const estateData = estate.data;
  const estateRow = estateData?.rows.find((row) => row.code === code);
  if (estateData) {
    const period = estateData.year;
    const source = sourceOf(estateData.source);
    rows.push({
      key: 'programme_estate_backlog',
      item: 'Estate backlog maintenance',
      figure: `${money(estateRow?.backlog)}`,
      note: 'Estimated cost to clear overdue work.',
      period,
      source,
    });
    rows.push({
      key: 'programme_estate_high',
      item: 'High-risk share of the backlog',
      figure:
        estateRow?.high_share === null || estateRow?.high_share === undefined
          ? 'Not held'
          : `${valueText(estateRow.high_share, 1)}%`,
      note:
        estateRow?.high === null || estateRow?.high === undefined
          ? undefined
          : `${money(estateRow.high)} of high-risk work.`,
      period,
      source,
    });
  } else {
    rows.push({
      key: 'programme_estate_backlog',
      item: 'Estate backlog maintenance',
      figure: 'Not held',
      period: '2025/26',
      source: { label: 'Estate file not loaded', url: null, published: null },
    });
  }

  const notes: string[] = [];
  if (segmentData?.confidence && !segmentData.confidence.held) {
    notes.push(
      `No meaningful-change flag is held for ${segmentData.window.after.label}. ${segmentData.confidence.why}`,
    );
  }
  if (financeData?.accounts_note) notes.push(financeData.accounts_note);
  if (estateData?.definition) notes.push(estateData.definition);

  return (
    <section
      className={`trust-standards trust-programme${compact ? ' is-compact' : ''}`}
      aria-label="2026/27 programme figures"
    >
      <div className="chart-title">
        <h2 className="label">2026/27 programme</h2>
        <span className="fine">Each figure with its own period and source</span>
      </div>
      <p className="fine tp-intro">
        Segment, standards, staff, money and the estate in one frame. The programme pages hold the
        full method and every limit:{' '}
        <Link to="/segment-changes">segment</Link>, <Link to="/staff">sickness and staff</Link>,{' '}
        <Link to="/finance">money</Link>, <Link to="/estate">estate</Link>.
      </p>
      {standards2027.data && (
        <section className="tp-floor-section" aria-label="2026/27 floor position">
          <div className="chart-title">
            <h2 className="label">2026/27 floor position</h2>
            <span className="fine">Floors apply by 31 March 2027 · straight line, not a forecast</span>
          </div>
          <p className="fine tp-intro">
            Every 2026/27 planning floor with this trust&apos;s latest position. Open a floor for the full
            trust table, or see all{' '}
            <Link to="/standards-2027">2026/27 standards floors</Link>. The 2025/26 standards in
            the programme table below are labelled legacy.
          </p>
          <div className="table-wrap" tabIndex={0}>
            <table className="results-table tp-table tp-floor-table" id={`trust-floor-table-${code}`}>
              <caption className="fine">
                A missing value is not zero and not a pass. Floors apply to the providers in the
                relevant collection.
              </caption>
              <thead>
                <tr>
                  <th scope="col">Floor</th>
                  <th scope="col">This trust</th>
                  <th scope="col">Floor</th>
                  <th scope="col">Gap</th>
                  <th scope="col">Months left</th>
                  <th scope="col">Monthly need</th>
                  <th scope="col">Period</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {standards2027.data.floors.map((floor) => {
                  const row = standards2027.data.rows.find(
                    (item) => item.floor_key === floor.key && item.trust_code === code,
                  );
                  const missing = !floor.held || !row;
                  return (
                    <tr key={floor.key}>
                      <th scope="row" className="name-cell">
                        <Link to={`/standards-2027?floor=${floor.key}`}>{floor.label}</Link>
                      </th>
                      <td className="tp-figure">
                        {missing ? 'Not held' : floorValueText(row.value, floor.unit)}
                      </td>
                      <td>{floorValueText(floor.floor, floor.unit)}</td>
                      <td>
                        {missing
                          ? '—'
                          : row.met
                            ? 'Met'
                            : floorGapText(row.gap, floor.unit)}
                      </td>
                      <td>{missing || row.met ? '—' : String(row.months_left)}</td>
                      <td>
                        {missing || row.met
                          ? '—'
                          : monthlyText(row.monthly_needed, floor.unit)}
                      </td>
                      <td className="tp-period">{missing ? '—' : periodLabel(row.period)}</td>
                      <td>
                        <span className={`glance-chip ${missing ? 'flat' : row.met ? 'good' : 'bad'}`}>
                          {missing ? 'not held' : row.met ? 'met' : 'not met'}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="fine">
            {standards2027.data.checked &&
              `Last checked ${dayLabel(standards2027.data.checked.date)}. `}
            The monthly need is the straight line from the latest value to the floor. It does not
            model season, capacity or demand.
          </p>
        </section>
      )}
      <div className="table-wrap" tabIndex={0}>
        <table className="results-table tp-table" id={`trust-programme-table-${code}`}>
          <caption className="fine">
            Figures come from different publications, so the periods differ. A blank is not zero.
          </caption>
          <thead>
            <tr>
              <th scope="col">Figure</th>
              <th scope="col">This trust</th>
              <th scope="col">Period</th>
              <th scope="col">Source</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <Cell key={row.key} row={row} />
            ))}
          </tbody>
        </table>
      </div>
      <div className="csv-action">
        <CsvTableButton
          tableId={`trust-programme-table-${code}`}
          filename={`${code}-programme-2026-27`}
          meta={{
            source: 'Published NHS England, NHSE and trust accounts sources; each row shows its own source',
            period: 'Each row shows its own period',
            note: 'Figures come from different publications, so periods differ. A blank or Not held is not zero.',
          }}
        />
      </div>
      {notes.length > 0 && (
        <div className="tp-notes">
          {notes.map((note) => (
            <p className="fine" key={note}>
              {note}
            </p>
          ))}
        </div>
      )}
    </section>
  );
}

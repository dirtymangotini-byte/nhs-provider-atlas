import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { fetchStandards2027 } from '../api/client';
import type { ProgrammeFloor, StandardsRow } from '../api/programme-types';
import { EvidenceButton } from '../components/EvidenceButton';
import { formatDate, formatNumber } from '../lib/format';
import { gapText, monthlyText, standardsFigure, valueText } from '../lib/programme';
import './CurrentStandardsPage.css';

const DEFAULT_FLOOR = 'ae_4h_82';

function floorOption(floor: ProgrammeFloor): string {
  if (!floor.held) return `${floor.label} — not held`;
  return `${floor.label} — ${valueText(floor.floor, floor.unit)}`;
}

function medianText(value: number | null, unit: string): string {
  if (value === null) return 'not held';
  return `${value.toFixed(1)}${unit === '%' ? ' points' : ` ${unit}`}`;
}

function FloorTable({
  floor,
  rows,
  generated,
}: {
  floor: ProgrammeFloor;
  rows: StandardsRow[];
  generated: string;
}) {
  if (rows.length === 0) {
    return (
      <p className="fine">
        No trust has a published value for this measure in the build. A missing value is not a
        pass and it is not zero.
      </p>
    );
  }
  return (
    <div className="table-wrap" tabIndex={0}>
      <table className="results-table std27-table">
        <caption className="std27-caption">
          {floor.label}. Gaps are the amount a trust is short by, largest first.
        </caption>
        <thead>
          <tr>
            <th scope="col">Trust</th>
            <th scope="col">Value</th>
            <th scope="col">Floor</th>
            <th scope="col">Gap</th>
            <th scope="col">Months left</th>
            <th scope="col">Monthly need</th>
            <th scope="col">Cite</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={`${row.floor_key}-${row.trust_code}`} className={row.met ? 'std27-met' : undefined}>
              <td className="name-cell">
                <Link to={`/trusts?trust=${row.trust_code}`}>{row.trust_name}</Link>
                <span className="subline">
                  {row.provider_type ?? 'Provider type not held'} · {row.period}
                </span>
              </td>
              <td className="std27-nowrap">{valueText(row.value, floor.unit)}</td>
              <td className="std27-nowrap">{valueText(floor.floor, floor.unit)}</td>
              <td className="std27-nowrap">{row.met ? 'Met' : gapText(row.gap, floor.unit)}</td>
              <td className="std27-nowrap">{row.met ? '—' : formatNumber(row.months_left)}</td>
              <td className="std27-nowrap">{monthlyText(row.monthly_needed, floor.unit)}</td>
              <td>
                <EvidenceButton figure={standardsFigure(row, floor, generated)} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function CurrentStandardsPage() {
  const [params, setParams] = useSearchParams();
  const floorKey = params.get('floor') ?? DEFAULT_FLOOR;
  const { data, isPending, isError } = useQuery({
    queryKey: ['standards-2027'],
    queryFn: fetchStandards2027,
    staleTime: Infinity,
  });

  const setFloorKey = (key: string) => {
    const next = new URLSearchParams(params);
    if (key === DEFAULT_FLOOR) next.delete('floor');
    else next.set('floor', key);
    setParams(next, { replace: true });
  };

  const floor =
    data?.floors.find((item) => item.key === floorKey) ??
    data?.floors.find((item) => item.key === DEFAULT_FLOOR) ??
    data?.floors[0];
  const summary = data?.summary.find((item) => item.floor_key === floor?.key);
  const rows = data?.rows.filter((row) => row.floor_key === floor?.key) ?? [];

  return (
    <div className="container page std27-page">
      <header className="page-head">
        <p className="eyebrow">2026/27 programme</p>
        <h1 className="display">How far is each trust from the 2026/27 floor?</h1>
        <p className="lede">
          The 2026/27 planning framework sets a floor for each of these measures. Below, every
          trust is ranked by how far its latest published figure sits from the floor that applies
          by March 2027. A positive gap is the amount the trust is short by.
        </p>
      </header>

      <p className="fine">
        These are the 2026/27 planning floors. Older targets are on the{' '}
        <Link to="/standards">legacy 2025/26 standards page</Link>.
      </p>

      {isPending && <p className="lede">Loading the floors and trust figures…</p>}

      {isError && (
        <p className="lede">
          The 2026/27 standards file is not available. Rebuild the data and try again.
        </p>
      )}

      {data && floor && (
        <>
          <section className="std27-controls" aria-label="Choose a floor">
            <label className="field" htmlFor="std27-floor">
              <span>Floor</span>
              <select
                id="std27-floor"
                value={floor.key}
                onChange={(event) => setFloorKey(event.target.value)}
              >
                {data.floors.map((item) => (
                  <option key={item.key} value={item.key}>
                    {floorOption(item)}
                  </option>
                ))}
              </select>
            </label>
            <p className="fine std27-target">
              Target date 31 March 2027. The latest value for each trust is used.{' '}
              {data.checked && (
                <>
                  Last checked {formatDate(data.checked.date)} against {data.checked.source}; period{' '}
                  {data.checked.period}.
                </>
              )}
            </p>
          </section>

          <section className="std27-section" aria-labelledby="std27-floor-title">
            <div className="std27-head">
              <h2 className="std27-title" id="std27-floor-title">
                {floor.label}
              </h2>
              <p className="fine">
                {floor.held && summary
                  ? `${formatNumber(summary.trusts)} trusts with a value · ${formatNumber(summary.meeting)} meet the floor · median gap ${medianText(summary.median_gap, floor.unit)}`
                  : 'Not held in this build'}
              </p>
            </div>

            <p className="std27-source">
              <b>{floor.floor_text}</b> The floor is {valueText(floor.floor, floor.unit)}.
              Source:{' '}
              <a href={floor.source_url} target="_blank" rel="noreferrer">
                {floor.source}
              </a>
              , {formatDate(floor.source_date)}.
            </p>

            {floor.held ? (
              <FloorTable floor={floor} rows={rows} generated={data.generated} />
            ) : (
              <div className="std27-not-held" role="note">
                <p className="label">Not held</p>
                <p>
                  <b>This metric is not held for any trust.</b> {floor.why ?? 'The atlas does not hold a published value for this measure.'}
                </p>
                <p className="fine">
                  The page does not show a zero, a pass or an estimate. The floor and its source
                  are shown so the gap is clear when the data is published.
                </p>
              </div>
            )}
          </section>

          <section className="std27-limits" aria-labelledby="std27-limits-title">
            <h2 className="std27-title" id="std27-limits-title">
              What this cannot tell you
            </h2>
            <ul>
              {data.limits.map((limit) => (
                <li key={limit}>{limit}</li>
              ))}
            </ul>
            <p className="fine">
              {data.methods.gap} {data.methods.months} {data.methods.not_held}
            </p>
          </section>
        </>
      )}
    </div>
  );
}

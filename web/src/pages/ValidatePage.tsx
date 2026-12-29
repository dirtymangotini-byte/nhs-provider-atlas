import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { fetchExceptionTrust, fetchSiteIndex } from '../api/client';
import { DiagnosticStepper } from '../components/DiagnosticStepper';
import { formatFigure, periodLabel } from '../lib/trusts';
import './JourneyPages.css';

function gateLabel(status: 'ready' | 'held'): string {
  return status === 'ready' ? 'Ready' : 'Held by a hard check';
}

export function ValidatePage() {
  const { data: index, isPending: indexPending } = useQuery({
    queryKey: ['site-index'],
    queryFn: fetchSiteIndex,
    staleTime: Infinity,
  });
  const [params, setParams] = useSearchParams();
  const requested = params.get('trust');
  const fallback = index?.pressure?.trusts?.[0]?.code ?? index?.trusts?.[0]?.code ?? '';
  const code = (requested ?? fallback).toUpperCase();
  const { data, isPending, isError } = useQuery({
    queryKey: ['validate-trust', code],
    queryFn: () => fetchExceptionTrust(code),
    enabled: Boolean(code),
    retry: false,
    staleTime: Infinity,
  });

  function choose(value: string) {
    const next = new URLSearchParams(params);
    next.set('trust', value);
    setParams(next, { replace: false });
  }

  const nextQuery = new URLSearchParams(params);
  nextQuery.set('trust', code);

  useEffect(() => {
    if (indexPending || !code) return;
    if (params.get('trust') === code) return;
    const next = new URLSearchParams(params);
    next.set('trust', code);
    setParams(next, { replace: true });
  }, [code, indexPending, params, setParams]);

  if (indexPending || isPending) {
    return (
      <div className="container page">
        <p className="eyebrow">Validate · check if a change is real</p>
        <p className="lede">Loading the exception and the gate…</p>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="container page">
        <p className="eyebrow">Validate · check if a change is real</p>
        <h1 className="display">No exception file for this trust.</h1>
        <p className="lede">
          The trust has no exception row in this build, or the file is missing. Open{' '}
          <Link to="/exceptions">the national queue</Link> or go back to <Link to="/triage">Triage</Link>.
        </p>
      </div>
    );
  }

  const rows = data.rows.slice(0, 10);

  return (
    <div className="container page journey-page">
      <header className="page-head">
        <p className="eyebrow">Working path · step 3 · Validate</p>
        <h1 className="display">Check if a change is real.</h1>
        <p className="lede">
          Statistical process control and correction: the correction, the sample size and the caveat
          behind the flag. A row that survives the gate is still a reading, not a diagnosis.
        </p>
      </header>

      <DiagnosticStepper current={3} />

      <p className="fine">
        The exception queue is the detail view for this step.{' '}
        <Link to={`/exceptions?tier=trust&trust=${code}`}>Open this trust&apos;s queue →</Link>
      </p>

      <section className="journey-picked" aria-label="Chosen trust">
        <label className="field">
          <span>Trust carried from Diagnose</span>
          <select value={code} onChange={(event) => choose(event.target.value)}>
            {(index?.trusts ?? [])
              .slice()
              .sort((left, right) => left.name.localeCompare(right.name, 'en-GB'))
              .map((item) => (
                <option key={item.code} value={item.code}>
                  {item.name}
                </option>
              ))}
          </select>
        </label>
        <p className="fine">
          {data.region ?? 'England'} · {data.icb_name.replace(/^NHS /, '')}. Generated{' '}
          {data.generated}.
        </p>
      </section>

      <section className="journey-summary" aria-label="Gate summary">
        <article>
          <span className="label">Exception rows</span>
          <b>{data.summary.rows}</b>
          <span className="fine">latest point only</span>
        </article>
        <article>
          <span className="label">Ready</span>
          <b>{data.summary.ready}</b>
          <span className="fine">not held by a hard check</span>
        </article>
        <article>
          <span className="label">Held</span>
          <b>{data.summary.held}</b>
          <span className="fine">named, not deleted</span>
        </article>
      </section>

      <section aria-label="Exception rows">
        <div className="chart-title">
          <h2 className="label">The rows behind the flag</h2>
          <span className="fine">Ranked by the volume behind the gap</span>
        </div>
        <div className="table-wrap" tabIndex={0}>
          <table className="results-table journey-table">
            <thead>
              <tr>
                <th scope="col">Measure</th>
                <th scope="col">Period</th>
                <th scope="col">Value</th>
                <th scope="col">Sample size</th>
                <th scope="col">q</th>
                <th scope="col">Behind the gap</th>
                <th scope="col">Gate</th>
                <th scope="col">Detail</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <th scope="row">{row.label}</th>
                  <td>{periodLabel(row.period)}</td>
                  <td className="mono">{formatFigure(row.value, row.unit)}</td>
                  <td className="mono">
                    {row.denominator === null ? '—' : row.denominator.toLocaleString('en-GB')}
                  </td>
                  <td className="mono">
                    {row.q_value === null || row.q_value === undefined
                      ? 'Not held'
                      : row.q_value.toFixed(6)}
                  </td>
                  <td className="mono">
                    {row.materiality
                      ? `${Math.round(row.materiality.volume_affected).toLocaleString('en-GB')} ${row.materiality.volume_unit}`
                      : 'Not held'}
                  </td>
                  <td>
                    {gateLabel(row.gate.status)}
                    {row.gate.held_by.length > 0 && (
                      <span className="subline">{row.gate.held_by.join(', ')}</span>
                    )}
                  </td>
                  <td>
                    <Link to={`/exceptions/${row.code}/${row.measure}`}>Open →</Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="fine">
          Sample size is the published denominator behind the row. Where it is blank, no denominator
          is held and no population rate is computed. The gate does not test a hypothesis about a
          person; it tests whether the trust-level reading is stable enough to act on.
        </p>
      </section>

      <section aria-label="Multiple testing">
        <div className="chart-title">
          <h2 className="label">The correction</h2>
          <span className="fine">
            {data.multiple_testing
              ? `${data.multiple_testing.tests.toLocaleString('en-GB')} tests · q ≤ ${data.multiple_testing.q_threshold}`
              : 'No correction file in this build'}
          </span>
        </div>
        {data.multiple_testing ? (
          <p>
            {data.multiple_testing.corrected_flags} of {data.multiple_testing.uncorrected_flags}{' '}
            flags survive; {data.multiple_testing.lost_flags} are lost. The correction controls the
            expected share of false discoveries, not the chance that this row is wrong.
          </p>
        ) : (
          <p className="fine">The correction summary is not held for this trust file.</p>
        )}
      </section>

      <section aria-label="Caveats">
        <div className="chart-title">
          <h2 className="label">What the data cannot rule out</h2>
          <span className="fine">Read before you act</span>
        </div>
        <ul className="journey-caveats">
          {data.caveats.map((caveat) => (
            <li key={caveat.key}>
              <b>{caveat.label}</b>: {caveat.text}{' '}
              <a href={caveat.source} target="_blank" rel="noreferrer">
                {caveat.source_label} ↗
              </a>
            </li>
          ))}
        </ul>
      </section>

      <div className="journey-next">
        <Link className="button-link" to={`/simulate?${nextQuery.toString()}`}>
          Continue to Simulate →
        </Link>
        <p className="fine">
          Simulate moves one driver to a median and holds the trust&apos;s current ratio fixed. It is
          arithmetic, not a forecast.
        </p>
      </div>

      <section className="method-block" aria-label="Method">
        <h2 className="label">Method</h2>
        <p>{data.method}</p>
        <p className="fine">
          Source: NHS England statistics and the published catchment file. Period: the latest published
          point for each measure, named in the table. Rule: the three stage-2 rule sets flag a row, the
          hard checks hold it, and Benjamini-Hochberg corrects the national test set. A held row is
          named, not deleted. The full <Link to="/exceptions">exception queue</Link> remains available.
        </p>
      </section>
    </div>
  );
}

import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { fetchCancerStandards } from '../api/client';
import type { CancerRow, CancerStandardValue } from '../api/programme2-types';
import { EvidenceButton } from '../components/EvidenceButton';
import { cancerFigure, monthLabel, numberText } from '../lib/programme2';
import './CancerStandardsPage.css';

function gapLabel(gap: number | null): string {
  if (gap === null) return '—';
  if (gap === 0) return 'At the floor';
  if (gap > 0) return `Short by ${gap.toFixed(1)}`;
  return `Above floor by ${Math.abs(gap).toFixed(1)}`;
}

function standardFor(row: CancerRow, key: string): CancerStandardValue | null {
  return row.standards.find((standard) => standard.key === key) ?? null;
}

function gapForSort(row: CancerRow): number | null {
  const standard = standardFor(row, 'cancer_62d');
  return standard && standard.held ? standard.gap : null;
}

export function CancerStandardsPage() {
  const { data, isPending, isError } = useQuery({
    queryKey: ['cancer-standards'],
    queryFn: fetchCancerStandards,
    staleTime: Infinity,
  });

  if (isPending) {
    return (
      <div className="container page cs-page">
        <p className="lede">Loading the cancer standards…</p>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="container page cs-page">
        <p className="lede">
          The cancer standards file is not available. Rebuild the data and try again.
        </p>
      </div>
    );
  }

  const rows = [...data.rows].sort((a, b) => {
    const gapA = gapForSort(a);
    const gapB = gapForSort(b);
    if (gapA === null && gapB === null) return a.name.localeCompare(b.name);
    if (gapA === null) return 1;
    if (gapB === null) return -1;
    return gapB - gapA;
  });

  const englandRow: CancerRow = { code: 'ENG', name: 'England', standards: data.national };
  const missing = data.not_held[0];

  return (
    <div className="container page cs-page">
      <header className="page-head">
        <p className="eyebrow">2026/27 programme</p>
        <h1 className="display">Three cancer standards, side by side</h1>
        <p className="lede">
          The 28-day faster diagnosis, 31-day treatment and 62-day referral to treatment
          standards for every trust in {monthLabel(data.period)}. Each standard uses the published
          all-cancers headline definition: 28-day uses all referral routes; 31-day uses all stages
          and treatment modalities; 62-day uses all referral routes and treatment modalities. Each
          standard has its own floor. Where a trust has no published value, the row stays in the
          table and says not held.
        </p>
      </header>

      <section className="cs-cards" aria-label="National cancer standards">
        {data.standards.map((definition) => {
          const national = data.national.find((item) => item.key === definition.key);
          if (!national) return null;
          return (
            <article className="cs-card" key={definition.key}>
              <h2 className="cs-card-title">{definition.label}</h2>
              {definition.definition && (
                <p className="fine cs-card-definition">{definition.definition}</p>
              )}
              <p className="cs-card-value">{numberText(national.value, 1)}%</p>
              <p className="cs-card-line">
                Floor {numberText(definition.floor, 0)}% · {gapLabel(national.gap)}
              </p>
              <p className="cs-card-source">
                {definition.source} ({definition.source_date})
              </p>
              <EvidenceButton figure={cancerFigure(data, englandRow, national)} label="Cite England figure" />
            </article>
          );
        })}
      </section>

      <section className="cs-section" aria-labelledby="cs-table-title">
        <div className="cs-head">
          <h2 className="cs-title" id="cs-table-title">
            Every trust against all three standards
          </h2>
          <p className="fine cs-count">
            {rows.length.toLocaleString('en-GB')} trusts. Rows are sorted by the 62-day gap,
            largest first; a trust with no 62-day value comes last.
          </p>
        </div>

        <div className="table-wrap" tabIndex={0}>
          <table className="results-table cs-table">
            <caption className="cs-caption">
              Cancer standards, {monthLabel(data.period)}. A positive gap is the number of
              points a trust is short of the floor.
            </caption>
            <thead>
              <tr>
                <th scope="col" rowSpan={2}>
                  Trust
                </th>
                {data.standards.map((definition) => (
                  <th scope="colgroup" colSpan={3} key={definition.key}>
                    {definition.label} · floor {numberText(definition.floor, 0)}%
                  </th>
                ))}
              </tr>
              <tr>
                {data.standards.flatMap((definition) => [
                  <th scope="col" key={`${definition.key}-value`}>
                    Value
                  </th>,
                  <th scope="col" key={`${definition.key}-floor`}>
                    Floor
                  </th>,
                  <th scope="col" key={`${definition.key}-gap`}>
                    Gap
                  </th>,
                ])}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.code}>
                  <td className="name-cell">
                    <Link to={`/trusts?trust=${row.code}`}>{row.name}</Link>
                    <span className="subline">{row.code}</span>
                  </td>
                  {data.standards.map((definition) => {
                    const standard = standardFor(row, definition.key);
                    if (!standard) return null;
                    return [
                      <td className="cs-nowrap" key={`${row.code}-${definition.key}-value`}>
                        {standard.held ? `${numberText(standard.value, 1)}%` : 'Not held'}
                        <EvidenceButton figure={cancerFigure(data, row, standard)} />
                      </td>,
                      <td className="cs-nowrap" key={`${row.code}-${definition.key}-floor`}>
                        {numberText(definition.floor, 0)}%
                      </td>,
                      <td className="cs-nowrap" key={`${row.code}-${definition.key}-gap`}>
                        {gapLabel(standard.gap)}
                      </td>,
                    ];
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="cs-section cs-limits" aria-labelledby="cs-limits-title">
        <h2 className="cs-title" id="cs-limits-title">
          What this cannot tell you
        </h2>
        {missing && (
          <p className="cs-note">
            <strong>{missing.label}.</strong> {missing.why}
          </p>
        )}
        <ul>
          {data.limits.map((limit) => (
            <li key={limit}>{limit}</li>
          ))}
        </ul>
      </section>

      <p className="fine cs-source">
        Source: {data.source.name} (published {data.source.published}).{' '}
        <a href={data.source.url} rel="noreferrer">
          Open the source
        </a>
        . Period {monthLabel(data.period)}. Last checked {data.checked?.date ?? data.generated} for{' '}
        {monthLabel(data.period)}. Built {data.generated}.
      </p>
    </div>
  );
}

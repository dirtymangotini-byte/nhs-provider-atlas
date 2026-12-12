import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { fetchCatchments } from '../api/client';
import type { CatchmentTrust } from '../api/types';
import { formatNumber } from '../lib/format';
import './CatchmentsPage.css';

const TERTIARY = [
  {
    code: 'RP4',
    name: 'Great Ormond Street Hospital for Children NHS Foundation Trust',
    reason: 'It draws children from across England. A local resident population would not describe the children it treats.',
  },
  {
    code: 'RP6',
    name: 'Moorfields Eye Hospital NHS Foundation Trust',
    reason: 'It draws eye patients from across England. A local resident population would not describe the people it treats.',
  },
  {
    code: 'RPY',
    name: 'The Royal Marsden NHS Foundation Trust',
    reason: 'It draws cancer patients from across England. A local resident population would not describe the people it treats.',
  },
];

const GROUPS: { key: string; label: string }[] = [
  { key: 'asian', label: 'Asian' },
  { key: 'black', label: 'Black' },
  { key: 'mixed', label: 'Mixed' },
  { key: 'white', label: 'White' },
  { key: 'other', label: 'Other' },
];

function population(value: number | undefined): string {
  return value ? formatNumber(value) : 'Not available';
}

function match(value: number | null | undefined): string {
  return value === null || value === undefined ? 'Not available' : `${value.toFixed(1)}%`;
}

function Row({ trust }: { trust: CatchmentTrust }) {
  const usable = trust.available && trust.meaningful;
  return (
    <tr className={!trust.available ? 'is-missing' : undefined}>
      <th scope="row" className="catchment-name">
        <Link to={`/trusts/${trust.code}`}>{trust.name}</Link>
        <span className="mono">{trust.code}</span>
        {!trust.available && <span className="catchment-tag">Not available</span>}
        {trust.available && !trust.meaningful && (
          <span className="catchment-tag">Not meaningful</span>
        )}
        {trust.below_95 && <span className="catchment-tag is-flag">Below 95% match</span>}
      </th>
      <td className="num" data-label="All flow">
        {usable ? population(trust.population) : '—'}
      </td>
      <td className="num" data-label="Core 30%">
        {usable && trust.core_population ? population(trust.core_population) : '—'}
      </td>
      <td className="num" data-label="Core share">
        {usable && trust.core_share !== null && trust.core_share !== undefined
          ? `${trust.core_share.toFixed(1)}%`
          : '—'}
      </td>
      <td className="num" data-label="MSOA match">
        {trust.match_rate === null || trust.match_rate === undefined ? '—' : match(trust.match_rate)}
      </td>
    </tr>
  );
}

export function CatchmentsPage() {
  const { data, isPending, isError } = useQuery({
    queryKey: ['catchments'],
    queryFn: fetchCatchments,
    staleTime: Infinity,
  });

  if (isPending) {
    return (
      <div className="container page">
        <p className="eyebrow">Catchments</p>
        <p className="lede">Loading catchment populations…</p>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="container page">
        <p className="eyebrow">Catchments</p>
        <h1 className="display">Catchment data did not load.</h1>
        <p className="lede">
          The page needs the published catchment file. Try the{' '}
          <Link to="/coverage">coverage page</Link> for the source state.
        </p>
      </div>
    );
  }

  const { meta, summary, trusts } = data;
  const available = trusts.filter((trust) => trust.available && trust.meaningful);
  const notAvailable = trusts.filter((trust) => !trust.available);
  const equity = available.filter((trust) => trust.ethnicity);

  return (
    <div className="container page catchments-page">
      <header className="page-head">
        <p className="eyebrow">Catchments and equity</p>
        <h1 className="display">Who a hospital actually serves</h1>
        <p className="lede">
          A catchment population is the number of people who live in the area a hospital
          serves, not the number who walk through its door. We use the OHID proportional-flow
          file to give acute trusts a population denominator. Rates per 1,000 people use the
          all-flow population. The core population is shown beside it, never instead of it.
        </p>
      </header>

      <section className="catchment-summary" aria-label="Catchment summary">
        <div className="catchment-stat">
          <span className="label">Trusts with a denominator</span>
          <b>{summary.meaningful}</b>
          <span className="fine">of {summary.universe} in this A&E trust universe</span>
        </div>
        <div className="catchment-stat">
          <span className="label">Published acute rows</span>
          <b>{summary.available}</b>
          <span className="fine">{summary.not_available} trusts have no acute hospital row</span>
        </div>
        <div className="catchment-stat">
          <span className="label">MSOA join rate</span>
          <b>{match(summary.msoa_match_rate)}</b>
          <span className="fine">
            {meta.msoa_matched.toLocaleString('en-GB')} of{' '}
            {meta.msoa_count.toLocaleString('en-GB')} MSOAs joined to ONS population
          </span>
        </div>
        <div className="catchment-stat">
          <span className="label">Below the 95% flag</span>
          <b>{summary.below_95}</b>
          <span className="fine">trusts flagged for a low match rate</span>
        </div>
      </section>

      <section className="catchment-method" aria-label="Method">
        <div className="chart-title">
          <h2 className="label">What the figure is</h2>
          <span className="fine">
            Catchment year {meta.catchment_year} · ONS population {meta.population_year}
          </span>
        </div>
        <div className="catchment-method-grid">
          <div>
            <h3 className="label">All flow</h3>
            <p>{meta.method}</p>
            <p className="fine">
              This is the denominator for every population rate in the atlas. It is a share of
              each area&apos;s residents, so the trusts that share an area each get part of the
              population.
            </p>
          </div>
          <div>
            <h3 className="label">Core, at 30%</h3>
            <p>{meta.core_method}</p>
            <p className="fine">
              Core answers a different question: which trust is the usual provider. It is not a
              subset of all flow, so it can be larger for a trust that is the usual provider in
              many areas. The charts do not use it as a denominator.
            </p>
          </div>
        </div>
        <p className="fine catchment-source-line">
          Source: <a href={meta.source} target="_blank" rel="noreferrer">OHID catchment populations, April 2026</a>{' '}
          (<a href={meta.file} target="_blank" rel="noreferrer">data tables, ODS</a>). HES admitted
          patient care, {meta.hes_years}; geography {meta.geography}; de-duplicated per person.
          ONS mid-{meta.population_year} MSOA population from the{' '}
          <a href={meta.ons_source} target="_blank" rel="noreferrer">ONS mid-year estimates</a>.
          Licensed under the <a href={meta.licence_url} target="_blank" rel="noreferrer">{meta.licence}</a>.
        </p>
        <p className="fine">
          The public file is MSOA 2021, not LSOA. The join rate above is an MSOA geography match,
          not an LSOA match rate. OHID does not publish a trust-level unmatched population.
        </p>
      </section>

      <section className="catchment-table-block" aria-label="All trusts">
        <div className="chart-title">
          <h2 className="label">All flow and core side by side</h2>
          <span className="fine">Every trust in the A&amp;E universe</span>
        </div>
        <div className="table-wrap">
          <table className="results-table catchment-table">
            <thead>
              <tr>
                <th scope="col">Trust</th>
                <th scope="col">All flow {meta.catchment_year}</th>
                <th scope="col">Core 30%</th>
                <th scope="col">Core share</th>
                <th scope="col">MSOA match</th>
              </tr>
            </thead>
            <tbody>
              {trusts.map((trust) => (
                <Row key={trust.code} trust={trust} />
              ))}
            </tbody>
          </table>
        </div>
        <p className="fine">
          Core share is the core population divided by the all-flow population. It can be above
          100% because the two figures answer different questions. The{' '}
          {summary.core_trusts} trusts with a core figure are the usual provider in at least one
          MSOA with 30% or more of admissions. {summary.meaningful - summary.core_trusts} trusts
          are not the usual provider anywhere at that threshold.
        </p>
      </section>

      <section className="catchment-equity" aria-label="Equity">
        <div className="chart-title">
          <h2 className="label">Catchment equity</h2>
          <span className="fine">Where the public file gives a trust-level split</span>
        </div>
        <p>
          OHID publishes the catchment population by broad ethnic group and an Index of Multiple
          Deprivation score and rank for each trust. We show both. The file does not publish a
          population split by IMD decile, so we do not make one. A trust-level decile would be an
          invented figure.
        </p>
        {equity.length === 0 ? (
          <p className="muted">No trust-level equity split is available.</p>
        ) : (
          <div className="table-wrap">
            <table className="results-table catchment-equity-table">
              <thead>
                <tr>
                  <th scope="col">Trust</th>
                  <th scope="col">IMD score</th>
                  <th scope="col">IMD rank</th>
                  {GROUPS.map((group) => (
                    <th scope="col" key={group.key}>
                      {group.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {equity.map((trust) => (
                  <tr key={trust.code}>
                    <th scope="row" className="catchment-name">
                      <Link to={`/trusts/${trust.code}`}>{trust.name}</Link>
                      <span className="mono">{trust.code}</span>
                    </th>
                    <td className="num" data-label="IMD score">
                      {trust.imd ? trust.imd.score.toFixed(1) : 'Not available'}
                    </td>
                    <td className="num" data-label="IMD rank">
                      {trust.imd ? trust.imd.rank : 'Not available'}
                    </td>
                    {GROUPS.map((group) => (
                      <td className="num" key={group.key} data-label={group.label}>
                        {trust.ethnicity
                          ? `${(trust.ethnicity.percentages[group.key] ?? 0).toFixed(1)}%`
                          : 'Not available'}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="fine">
          Ethnicity is the share of the trust&apos;s all-flow catchment. Percentages may not sum to
          100 because of rounding and because the published groups are broad. IMD rank is the
          trust&apos;s rank in the published catchment file, not a national rank of trusts.
        </p>
      </section>

      <section className="catchment-limits" aria-label="What cannot be computed">
        <div className="chart-title">
          <h2 className="label">What cannot be computed</h2>
          <span className="fine">And why</span>
        </div>
        <ul>
          <li>
            <b>An LSOA match rate.</b> The public flow file is MSOA 2021. There is no LSOA flow
            table in it, so an LSOA rate would be a different calculation.
          </li>
          <li>
            <b>A count of people with no usable LSOA.</b> OHID does not publish how many people
            had no usable residence. The page can show the MSOA join rate, not the missing people.
          </li>
          <li>
            <b>A population by IMD decile.</b> The file gives a catchment IMD score and rank, not
            a decile split. We will not infer one from the score.
          </li>
          <li>
            <b>A denominator for {summary.not_available} trusts.</b> They are community, mental
            health, ambulance or independent providers, and are outside the acute hospital flow
            file. Their trust pages say the figure is not available.
          </li>
          <li>
            <b>A core figure for {summary.meaningful - summary.core_trusts} trusts.</b> No MSOA
            has them as the most common provider with 30% or more of admissions.
          </li>
          <li>
            <b>A monthly population.</b> The file is annual. We use the 2024 figure for every
            month, so a month-to-month change is activity, not a change in population.
          </li>
          <li>
            <b>An ICB merger step.</b> Every trust is grouped under the current 36 ICB map for
            all months, including months before 1 April 2026. A chart therefore does not show a
            false step at the merger. It also does not show the old boundaries.
          </li>
        </ul>
      </section>

      <section className="catchment-tertiary" aria-label="Tertiary specialists">
        <div className="chart-title">
          <h2 className="label">Where a catchment is not meaningful</h2>
          <span className="fine">National tertiary specialists</span>
        </div>
        <p>
          These trusts draw patients from across England. A local resident population would
          describe the area around the hospital, not the people it treats, so we do not use one
          as a denominator.
        </p>
        <ul>
          {TERTIARY.map((trust) => (
            <li key={trust.code}>
              {trust.code === 'RP6' ? (
                <Link to={`/trusts/${trust.code}`}>{trust.name}</Link>
              ) : (
                <b>{trust.name}</b>
              )}{' '}
              <span className="mono">{trust.code}</span> — {trust.reason}
              {trust.code !== 'RP6' && (
                <span className="fine"> It is outside the A&amp;E trust universe, so it has no trust page here.</span>
              )}
            </li>
          ))}
        </ul>
      </section>

      {notAvailable.length > 0 && (
        <section className="catchment-missing" aria-label="Trusts without a catchment">
          <div className="chart-title">
            <h2 className="label">Trusts without a catchment</h2>
            <span className="fine">{notAvailable.length} of {summary.universe}</span>
          </div>
          <p>
            These providers have no row in the acute hospital flow file. The atlas still holds
            their other published measures, but it cannot compute a resident rate for them.
          </p>
          <ul className="catchment-missing-list">
            {notAvailable.map((trust) => (
              <li key={trust.code}>
                <Link to={`/trusts/${trust.code}`}>{trust.name}</Link>{' '}
                <span className="mono">{trust.code}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="fine catchment-foot">
        The source page and file are linked above. The figures are published annual estimates,
        not live counts. A person is counted once in the HES flow file, but the population is an
        estimate with the usual uncertainty of a mid-year population base.
      </p>
    </div>
  );
}

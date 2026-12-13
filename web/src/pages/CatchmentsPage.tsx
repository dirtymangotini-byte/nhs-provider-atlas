import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { fetchCatchments, fetchPopulationFlow } from '../api/client';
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
  const population = useQuery({
    queryKey: ['population-flow'],
    queryFn: fetchPopulationFlow,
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
  const equity = available.filter((trust) => trust.deprivation || trust.ethnicity);
  const preterm = population.data?.core20.preterm;
  const pretermReady = Boolean(preterm?.period && preterm?.source);
  const pretermRows = pretermReady && preterm
    ? Object.entries(preterm.values)
        .map(([code, value]) => ({ code, ...value }))
        .sort((a, b) => b.rate_per_1000 - a.rate_per_1000)
    : [];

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
        <p className="fine">
          <strong>Ecological fallacy:</strong> a relationship between a trust population and a
          trust rate does not mean that an individual patient has the same risk. Area and trust
          averages hide differences between people.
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
          <span className="label">Deprivation profiles</span>
          <b>{summary.deprivation_profiles ?? 0}</b>
          <span className="fine">
            core catchments with a weighted IMD 2019 profile
            {summary.deprivation_of ? ` of ${summary.deprivation_of} meaningful catchments` : ''}
          </span>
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

      <section className="catchment-method" aria-label="Deprivation method">
        <div className="chart-title">
          <h2 className="label">Deprivation, weighted by the catchment</h2>
          <span className="fine">English Indices of Deprivation 2019</span>
        </div>
        <p>
          The 2019 indices are published at LSOA level, not at MSOA level. We take each LSOA&apos;s
          published IMD score and population, average the scores inside each MSOA using that
          population, and then weight each core catchment MSOA by its ONS mid-2022 population. The
          result is a catchment score, a rank among the {summary.deprivation_profiles ?? 0} core
          catchments, and the share of the catchment population in the 20% most deprived areas
          nationally. The 20% share uses the published LSOA deciles 1 and 2.
        </p>
        <p className="fine">
          This is a derived aggregate of published LSOA data. It is not an official MSOA or
          trust-level IMD file. Catchment quintiles are not shown: there is no published
          MSOA-level quintile boundary for a trust catchment, and a boundary we chose ourselves
          would look more precise than the data. The published 20% cut is shown instead.
        </p>
        <p className="fine catchment-source-line">
          Source:{' '}
          <a href={meta.imd?.imd_source} target="_blank" rel="noreferrer">
            English Indices of Deprivation 2019
          </a>{' '}
          (release {meta.imd?.imd_release};{' '}
          <a href={meta.imd?.imd_file} target="_blank" rel="noreferrer">
            File 7, LSOA scores and population
          </a>
          ). MSOA geography from the{' '}
          <a href={meta.imd?.lookup_source} target="_blank" rel="noreferrer">
            ONS Open Geography Portal
          </a>
          . Population from the{' '}
          <a href={meta.imd?.ons_source} target="_blank" rel="noreferrer">
            ONS mid-2022 MSOA estimates
          </a>
          . Licensed under the Open Government Licence v3.0.
        </p>
      </section>

      <section className="catchment-table-block" aria-label="All trusts">
        <div className="chart-title">
          <h2 className="label">All flow and core side by side</h2>
          <span className="fine">Every trust in the A&amp;E universe</span>
        </div>
        <div className="table-wrap" tabIndex={0}>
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
          Deprivation is compared only inside provider type. The type median is the median weighted
          score of the core catchments in the same provider type, so an acute teaching trust is
          not set against a community trust. Ethnicity is the published broad-group split of the
          all-flow catchment.
        </p>
        {equity.length === 0 ? (
          <p className="muted">No trust-level equity split is available.</p>
        ) : (
          <div className="table-wrap" tabIndex={0}>
            <table className="results-table catchment-equity-table">
              <thead>
                <tr>
                  <th scope="col">Trust</th>
                  <th scope="col">IMD 2019 score</th>
                  <th scope="col">Rank</th>
                  <th scope="col">In most deprived 20%</th>
                  <th scope="col">Type median</th>
                  <th scope="col">Vs type</th>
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
                    <td className="num" data-label="IMD 2019 score">
                      {trust.deprivation ? trust.deprivation.score.toFixed(1) : 'Not available'}
                    </td>
                    <td className="num" data-label="Rank">
                      {trust.deprivation
                        ? `${trust.deprivation.rank} of ${trust.deprivation.of}`
                        : 'Not available'}
                    </td>
                    <td className="num" data-label="In most deprived 20%">
                      {trust.deprivation ? `${trust.deprivation.share_20.toFixed(1)}%` : 'Not available'}
                    </td>
                    <td className="num" data-label="Type median">
                      {trust.deprivation ? trust.deprivation.type_median.toFixed(1) : 'Not available'}
                    </td>
                    <td className="num" data-label="Vs type">
                      {trust.deprivation
                        ? `${trust.deprivation.vs_type > 0 ? '+' : ''}${trust.deprivation.vs_type.toFixed(1)}`
                        : 'Not available'}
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
          100 because of rounding and because the published groups are broad. The IMD rank is a
          rank among the {summary.deprivation_profiles ?? 0} core catchments with a profile, not a
          rank of every neighbourhood in England. A positive vs-type figure means a more deprived
          catchment than the median of the same provider type. Quintiles are not shown; read the
          method above.
        </p>
      </section>

      <section className="catchment-equity" aria-label="Core20PLUS5">
        <div className="chart-title">
          <h2 className="label">Core20PLUS5, only where published</h2>
          <span className="fine">One element at trust level</span>
        </div>
        <p>
          The atlas builds a Core20PLUS5 element only when a real series is published at the level
          we hold, with a period and a source. Pre-term birth is published per trust. The other
          elements are not published at trust level, so we say where they are published and add no
          proxy or derived stand-in.
        </p>
        {pretermReady && preterm ? (
          <>
            <div className="chart-title">
              <h3 className="label">Pre-term births, per trust</h3>
              <span className="fine">
                {preterm.period} · {preterm.england_rate_per_1000} per 1,000 births in England
              </span>
            </div>
            <p className="fine">
              Published rate per 1,000 births, with the published numerator and denominator.{' '}
              <a href={preterm.source_url} target="_blank" rel="noreferrer">
                {preterm.source}
              </a>
              .
            </p>
            <div className="table-wrap" tabIndex={0}>
              <table className="results-table">
                <thead>
                  <tr>
                    <th scope="col">Trust</th>
                    <th scope="col">Rate per 1,000</th>
                    <th scope="col">Pre-term births</th>
                    <th scope="col">Births</th>
                  </tr>
                </thead>
                <tbody>
                  {pretermRows.slice(0, 12).map((row) => (
                    <tr key={row.code}>
                      <th scope="row" className="catchment-name">
                        <Link to={`/trusts/${row.code}`}>{row.name}</Link>
                        <span className="mono">{row.code}</span>
                      </th>
                      <td className="num">{row.rate_per_1000.toFixed(0)}</td>
                      <td className="num">{row.numerator.toLocaleString('en-GB')}</td>
                      <td className="num">{row.denominator.toLocaleString('en-GB')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="fine">
              Showing the 12 highest published rates. The trust page shows its own figure. A high
              rate is not a judgement about care; the published data quality statement applies.
            </p>
          </>
        ) : (
          <p className="fine">
            The pre-term birth series is not shown: no published trust series with both a period
            and a source is held in this build.
          </p>
        )}
        <div className="table-wrap" tabIndex={0}>
          <table className="results-table">
            <thead>
              <tr>
                <th scope="col">Element</th>
                <th scope="col">Built here?</th>
                <th scope="col">Level published</th>
                <th scope="col">Why not at trust level</th>
              </tr>
            </thead>
            <tbody>
              {(population.data?.core20.elements ?? []).map((element) => (
                <tr key={element.key}>
                  <td className="name-cell">{element.label}</td>
                  <td>{element.available ? 'Yes' : 'No'}</td>
                  <td>{element.level}</td>
                  <td>{element.why}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="catchment-equity" aria-label="Local capacity">
        <div className="chart-title">
          <h2 className="label">Local capacity inside the core catchment</h2>
          <span className="fine">GP practices, care homes and community sites</span>
        </div>
        <p>
          These are counts of published provider locations inside the same core catchment used for
          the weighted IMD profile. The care-home bed rate uses the population aged 75 and over.
          They are counts, not capacity available to the trust on a given day.{' '}
          <Link to="/capacity">Compare every trust and read the test</Link>.
        </p>
        <div className="table-wrap" tabIndex={0}>
          <table className="results-table catchment-table capacity-catchment-table">
            <thead>
              <tr>
                <th scope="col">Trust</th>
                <th scope="col">GP practices</th>
                <th scope="col">Care homes with nursing</th>
                <th scope="col">Care homes without nursing</th>
                <th scope="col">Care-home beds</th>
                <th scope="col">Community sites</th>
              </tr>
            </thead>
            <tbody>
              {available.map((trust) => {
                const capacity = trust.local_capacity;
                if (!capacity) return null;
                return (
                  <tr key={trust.code}>
                    <th scope="row" className="catchment-name">
                      <Link to={`/trusts/${trust.code}`}>{trust.name}</Link>
                      <span className="mono">{trust.code}</span>
                    </th>
                    <td className="num" data-label="GP practices">
                      {formatNumber(capacity.gp_practices)}
                    </td>
                    <td className="num" data-label="Care homes with nursing">
                      {formatNumber(capacity.care_homes_nursing)}
                    </td>
                    <td className="num" data-label="Care homes without nursing">
                      {formatNumber(capacity.care_homes_residential)}
                    </td>
                    <td className="num" data-label="Care-home beds">
                      {formatNumber(capacity.care_home_beds)}
                    </td>
                    <td className="num" data-label="Community sites">
                      {formatNumber(capacity.community_sites)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="fine">
          A provider inside a catchment is not the same as capacity available to that trust&apos;s
          patients. No trust-level care-home occupancy or staffing figure is published, so none
          is shown. GP practices are all active practices at a postcode in the catchment; a
          practice list mostly inside the catchment is not published.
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
            <b>Catchment quintiles.</b> We compute a weighted score and rank, but no published
            quintile boundary exists for a trust catchment. We show the published 20% cut and do
            not invent a quintile.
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

import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  Cell,
  LabelList,
  ResponsiveContainer,
  XAxis,
  YAxis,
} from 'recharts';
import {
  fetchCouplingSummary,
  fetchCoverage,
  fetchEscalationSummary,
  fetchExceptionSummary,
  fetchSiteIndex,
  fetchSources,
} from '../api/client';
import { CsvButton } from '../components/CsvButton';
import { CHART, chartTone } from '../lib/chartColors';
import { formatNumber, groupFor, RATING_COLOURS, ratingTone, typeLabel } from '../lib/format';
import './CoveragePage.css';

const MIX_ORDER = ['Outstanding', 'Good', 'Requires improvement', 'Inadequate'];

/** "2026-12-12" becomes "12 December 2026". */
function longDate(iso: string | undefined): string | null {
  if (!iso) return null;
  const [year, month, day] = iso.split('-').map(Number);
  if (!year || !month || !day) return null;
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function stamp(value: string | undefined): string {
  if (!value) return '—';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function CoveragePage() {
  const { data: coverage } = useQuery({ queryKey: ['coverage'], queryFn: fetchCoverage });
  const { data: sources } = useQuery({ queryKey: ['sources'], queryFn: fetchSources });
  const { data: index } = useQuery({
    queryKey: ['site-index'],
    queryFn: fetchSiteIndex,
    staleTime: Infinity,
  });
  const { data: exceptions } = useQuery({
    queryKey: ['exception-summary'],
    queryFn: fetchExceptionSummary,
    staleTime: Infinity,
    retry: false,
  });
  const { data: coupling } = useQuery({
    queryKey: ['coupling-summary'],
    queryFn: fetchCouplingSummary,
    staleTime: Infinity,
    retry: false,
  });
  const { data: escalation } = useQuery({
    queryKey: ['escalation-summary'],
    queryFn: fetchEscalationSummary,
    staleTime: Infinity,
    retry: false,
  });

  if (!coverage) {
    return (
      <div className="container page">
        <p className="eyebrow">Coverage</p>
        <p className="lede">Loading coverage…</p>
      </div>
    );
  }

  const allTypes = Object.entries(coverage.by_type)
    .map(([type, value]) => ({
      type,
      name: typeLabel(type),
      value,
      colour: groupFor(type).colour,
      share: coverage.providers ? (value / coverage.providers) * 100 : 0,
    }))
    .sort((a, b) => b.value - a.value);

  const typeRows = allTypes.slice(0, 12);

  const sectorRows = Object.entries(coverage.by_sector)
    .map(([name, value], index) => ({
      name,
      value,
      colour: name === 'NHS' ? CHART.accent : chartTone(index + 1),
    }))
    .sort((a, b) => b.value - a.value);

  const known = MIX_ORDER.map((name) => ({
    name,
    value: coverage.by_rating[name] ?? 0,
    colour: RATING_COLOURS[ratingTone(name)],
  })).filter((segment) => segment.value > 0);

  const otherValue = Object.entries(coverage.by_rating)
    .filter(([name]) => !MIX_ORDER.includes(name))
    .reduce((sum, [, value]) => sum + value, 0);

  const mix = [...known, ...(otherValue > 0 ? [{ name: 'Other or not rated', value: otherValue, colour: RATING_COLOURS.none }] : [])];
  const mixTotal = mix.reduce((sum, segment) => sum + segment.value, 0);
  const unrated = coverage.unrated_providers ?? coverage.providers - coverage.rated_providers;
  const recordsWithoutOverall =
    coverage.rating_records !== undefined ? coverage.rating_records - coverage.rated_providers : 0;
  const noPostcode = coverage.no_postcode ?? 0;
  const noLocation = coverage.no_location ?? coverage.providers - coverage.with_location;
  const cqcUnrated = coverage.cqc_unrated ?? 0;
  const odsOnlyUnrated = coverage.ods_only_unrated ?? 0;
  const cqcBlankOverall = coverage.cqc_blank_overall ?? recordsWithoutOverall;
  const withImd = coverage.with_imd;
  const withoutImd = coverage.without_imd;
  const refreshed = longDate(coverage.refreshed);
  const providerTypes = index?.provider_types;
  const verification = index?.verification;
  const crosswalk = index?.crosswalk;
  const groupModels = index?.group_models;

  return (
    <div className="container page coverage-page">
      <header className="page-head">
        <p className="eyebrow">Coverage</p>
        <h1 className="display">The shape of the atlas</h1>
        <p className="lede">
          {formatNumber(coverage.providers)} providers in England,{' '}
          {formatNumber(coverage.open_providers)} of them open, and{' '}
          {formatNumber(coverage.with_location)} with a map location.{' '}
          {formatNumber(coverage.rated_providers)} carry a CQC overall rating.
        </p>
        {refreshed && (
          <p className="coverage-refreshed">Directory refreshed {refreshed}.</p>
        )}
      </header>

      {providerTypes && (
        <section className="coverage-catchment" aria-label="NHS provider universe">
          <div className="chart-title">
            <h2 className="label">NHS provider universe</h2>
            <span className="fine">
              {formatNumber(providerTypes.universe)} providers · {providerTypes.quarter}
            </span>
          </div>
          <p className="coverage-line">
            The atlas now uses the published Oversight Framework provider universe, not only the
            A&amp;E reporters. Every provider carries the published type: acute, specialist acute,
            mental health and community, or ambulance. The type is used for ranking and peer
            comparison.
          </p>
          <div className="table-wrap" tabIndex={0}>
            <table className="results-table coverage-data-table entity-table">
              <caption className="fine">
                Published provider type and the measures held for each type in this build.
              </caption>
              <thead>
                <tr>
                  <th scope="col">Provider type</th>
                  <th scope="col">Providers</th>
                  <th scope="col">Measures held</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(providerTypes.counts).map(([key, count]) => {
                  const measures = providerTypes.measures[key] ?? [];
                  return (
                    <tr key={key}>
                      <th scope="row">{providerTypes.labels[key] ?? key}</th>
                      <td>{formatNumber(count)}</td>
                      <td>{measures.length}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <details className="coverage-line">
            <summary className="label">Measures held by provider type</summary>
            {Object.entries(providerTypes.measures).map(([key, measures]) => (
              <p className="fine" key={key}>
                <b>{providerTypes.labels[key] ?? key}:</b>{' '}
                {measures.map((item) => item.label).join(' · ') || 'None held'}
              </p>
            ))}
          </details>
          <p className="fine">
            Source:{' '}
            <a href={providerTypes.source_urls[0]} target="_blank" rel="noreferrer">
              {providerTypes.source}
            </a>
            . {providerTypes.note}
          </p>
          {providerTypes.no_measures.length > 0 && (
            <p className="fine">
              <b>{providerTypes.no_measures.length}</b>{' '}
              {providerTypes.no_measures.length === 1 ? 'provider has' : 'providers have'} no
              measure in the series this atlas holds. Their pages say so and show no zero and no
              rank:{' '}
              {providerTypes.no_measures
                .slice(0, 8)
                .map((item) => item.name)
                .join(' · ')}
              {providerTypes.no_measures.length > 8 ? ' …' : ''}
            </p>
          )}
        </section>
      )}

      {crosswalk && (
        <section className="coverage-catchment" aria-label="Boundary crosswalk">
          <div className="chart-title">
            <h2 className="label">Boundary crosswalk</h2>
            <span className="fine">Change in force {longDate(crosswalk.boundary) ?? crosswalk.boundary}</span>
          </div>
          <p className="coverage-line">{crosswalk.note}</p>
          <div className="table-wrap" tabIndex={0}>
            <table className="results-table coverage-data-table">
              <caption className="fine">
                What each series shows before and after the April 2026 ICB change.
              </caption>
              <thead>
                <tr>
                  <th scope="col">Series</th>
                  <th scope="col">Status</th>
                  <th scope="col">What each month shows</th>
                </tr>
              </thead>
              <tbody>
                {crosswalk.series.map((row) => (
                  <tr key={row.level}>
                    <th scope="row">{row.label}</th>
                    <td>{row.status.replace(/_/g, ' ')}</td>
                    <td className="fine">{row.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="fine">
            A series that crosses the boundary cannot be plotted without this flag. The atlas does
            not rebuild an old ICB by inference. {crosswalk.future.label} is announced but is not
            applied: {crosswalk.future.icbs.join(', ')}.{' '}
            <a href={crosswalk.source_url} target="_blank" rel="noreferrer">
              Source
            </a>
            .
          </p>
        </section>
      )}

      {groupModels && (
        <section className="coverage-catchment" aria-label="Group roll-up">
          <div className="chart-title">
            <h2 className="label">Group roll-up</h2>
            <span className="fine">Not built · no complete public membership list</span>
          </div>
          <p className="coverage-line">{groupModels.reason}</p>
          <p className="fine">{groupModels.rule}</p>
          <ul>
            {groupModels.examples.map((example) => (
              <li key={example} className="fine">
                {example}
              </li>
            ))}
          </ul>
          <p className="fine">
            Sources:{' '}
            {groupModels.sources.map((source, position) => (
              <span key={source.url}>
                {position > 0 ? ' · ' : ''}
                <a href={source.url} target="_blank" rel="noreferrer">
                  {source.label}
                </a>
              </span>
            ))}
          </p>
        </section>
      )}

      {verification && (
        <section className="coverage-catchment" aria-label="Claim verification">
          <div className="chart-title">
            <h2 className="label">Claim verification</h2>
            <span className="fine">
              {verification.counts.confirmed} of {verification.counts.all} confirmed ·{' '}
              {verification.counts.unverified} unverified
            </span>
          </div>
          <p className="coverage-line">{verification.note}</p>
          <div className="table-wrap" tabIndex={0}>
            <table className="results-table coverage-data-table">
              <caption className="fine">
                The {verification.counts.all} claims checked before any of them was encoded.
              </caption>
              <thead>
                <tr>
                  <th scope="col">#</th>
                  <th scope="col">Claim</th>
                  <th scope="col">Status</th>
                  <th scope="col">What the source says</th>
                  <th scope="col">Source</th>
                </tr>
              </thead>
              <tbody>
                {verification.claims.map((claim) => (
                  <tr key={claim.id}>
                    <th scope="row" className="mono">
                      {claim.id}
                    </th>
                    <td>{claim.claim}</td>
                    <td>{claim.status_label}</td>
                    <td className="fine">{claim.finding}</td>
                    <td className="fine">
                      {claim.sources.length === 0
                        ? 'No public source found'
                        : claim.sources.map((source) => (
                            <a key={source.url} href={source.url} target="_blank" rel="noreferrer">
                              {source.label}
                            </a>
                          ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {verification && verification.unverified.length > 0 && (
        <section className="coverage-catchment" aria-label="Unverified, not built">
          <div className="chart-title">
            <h2 className="label">Unverified, not built</h2>
            <span className="fine">Never a figure, threshold, filter or label</span>
          </div>
          <ul>
            {verification.unverified.map((claim) => (
              <li key={claim.id}>
                <b>Claim {claim.id}:</b> {claim.claim} <span className="fine">{claim.finding}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {sources?.catchment && (
        <section className="coverage-catchment" aria-label="Catchment denominator">
          <div className="chart-title">
            <h2 className="label">Catchment denominator</h2>
            <span className="fine">
              {sources.catchment.summary.meaningful} of{' '}
              {sources.catchment.summary.universe} trusts in the A&amp;E universe
            </span>
          </div>
          <p className="coverage-line">
            <b>{sources.catchment.summary.available}</b> trusts have a published acute catchment.
            <b> {sources.catchment.summary.meaningful}</b> have a usable denominator after the
            tertiary exclusions. The MSOA join rate is{' '}
            <b>
              {sources.catchment.summary.msoa_match_rate === null
                ? 'not available'
                : `${sources.catchment.summary.msoa_match_rate.toFixed(1)}%`}
            </b>
            . <b>{sources.catchment.summary.below_95}</b> trusts are below the 95% match flag.
          </p>
          <p className="fine">
            The public file is MSOA 2021, not LSOA. The rate is the share of MSOAs that joined to
            the ONS mid-2022 population, not an LSOA match rate and not an unmatched people
            count. Read the{' '}
            <a href={sources.catchment.meta.source} target="_blank" rel="noreferrer">
              OHID source
            </a>{' '}
            under the{' '}
            <a href={sources.catchment.meta.licence_url} target="_blank" rel="noreferrer">
              {sources.catchment.meta.licence}
            </a>
            .
          </p>
        </section>
      )}

      {exceptions && (
        <section className="coverage-catchment" aria-label="Exception queue coverage">
          <div className="chart-title">
            <h2 className="label">Diagnostic exception queue</h2>
            <span className="fine">
              {exceptions.summary.measures} signal measures · {exceptions.icbs} ICBs ·{' '}
              {exceptions.regions} regions
            </span>
          </div>
          <p className="coverage-line">
            <b>{formatNumber(exceptions.summary.rows)}</b> current trust-measure exceptions from
            the existing stage 2 signals. <b>{formatNumber(exceptions.summary.ready)}</b> are not
            held by a hard failure and <b>{formatNumber(exceptions.summary.held)}</b> are held with
            the failing check named. No trust is dropped from the counts.
          </p>
          <p className="fine">
            The queue covers {exceptions.summary.trusts} trusts. Held by:{' '}
            {exceptions.summary.held_by
              .map((item) => `${item.check} ${formatNumber(item.count)}`)
              .join(' · ')}
            . Checks can overlap. <a href="#/exceptions">Open the tiered queue</a>.
          </p>
        </section>
      )}

      {(coupling || escalation) && (
        <section className="coverage-catchment" aria-label="Coupling and escalation coverage">
          <div className="chart-title">
            <h2 className="label">Coupling and escalation</h2>
            <span className="fine">Steps four and five</span>
          </div>
          {coupling && (
            <p className="coverage-line">
              <b>{coupling.summary.pairs}</b> required coupling pairs across{' '}
              <b>{coupling.summary.trusts}</b> trusts. <b>{coupling.summary.shown}</b> have a chart
              and <b>{coupling.summary.withheld}</b>{' '}
              {coupling.summary.withheld === 1 ? 'is' : 'are'} withheld because the common months
              are too thin. The longest overlap is {coupling.summary.months} months.{' '}
              <a href="#/coupling">Open the coupling page</a>.
            </p>
          )}
          {escalation && (
            <p className="coverage-line">
              <b>{escalation.summary.outcomes}</b> arithmetic escalation rows for{' '}
              <b>{escalation.summary.trusts}</b> trusts; <b>{escalation.summary.with_data}</b>{' '}
              have at least one common month with their driver. Every scenario is labelled
              arithmetic, not a forecast. <a href="#/escalation">Open the escalation page</a>.
            </p>
          )}
        </section>
      )}

      {sources && (
        <>
          <section className="chart-block coverage-data" aria-label="Data sources held">
            <div className="chart-title">
              <h2 className="label">What this build actually holds</h2>
              <span className="fine">
                {sources.work_areas.filter((row) => row.status === 'ingested').length} of{' '}
                {sources.work_areas.length} work areas ingested
              </span>
            </div>
            <p className="coverage-line">
              <b>{sources.nof.nof_held ?? 0}</b> of{' '}
              <b>{sources.nof.nof ?? 86}</b> Oversight Framework measures have a trust-level
              series. The other{' '}
              <b>{sources.nof.nof_missing ?? 0}</b> stay held-not-available and never enter an
              average. A work area marked rejected was checked and could not be joined honestly.
            </p>
            <div className="table-wrap" tabIndex={0}>
              <table className="results-table coverage-data-table workarea-table">
                <caption className="fine">Every NHS England statistics work area in the crawl.</caption>
                <thead>
                  <tr>
                    <th scope="col">Work area</th>
                    <th scope="col">Status</th>
                    <th scope="col">Level</th>
                    <th scope="col">Cadence</th>
                    <th scope="col">Trusts</th>
                    <th scope="col">Latest</th>
                    <th scope="col">Last refresh</th>
                  </tr>
                </thead>
                <tbody>
                  {sources.work_areas.map((row) => (
                    <tr key={row.dataset}>
                      <th scope="row">
                        {row.page_url ? (
                          <a href={row.page_url} target="_blank" rel="noreferrer">
                            {row.title}
                          </a>
                        ) : (
                          row.title
                        )}
                        {row.reason && <span className="coverage-reason">{row.reason}</span>}
                      </th>
                      <td>
                        <span className={`source-status is-${row.status.replace(/\s+/g, '-')}`}>
                          {row.status}
                        </span>
                      </td>
                      <td>{row.level || '—'}</td>
                      <td>{row.cadence || '—'}</td>
                      <td className="num">{row.trusts || '—'}</td>
                      <td>{row.latest || '—'}</td>
                      <td>{stamp(row.last_refresh)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="chart-block" aria-label="Measure coverage">
            <div className="chart-title">
              <h2 className="label">Coverage by measure</h2>
              <span className="fine">{sources.measures.length} trust-level series</span>
            </div>
            <div className="table-wrap" tabIndex={0}>
              <table className="results-table coverage-data-table">
                <thead>
                  <tr>
                    <th scope="col">Measure</th>
                    <th scope="col">Unit</th>
                    <th scope="col">Trusts</th>
                    <th scope="col">Months</th>
                    <th scope="col">First</th>
                    <th scope="col">Latest</th>
                    <th scope="col">Gaps</th>
                  </tr>
                </thead>
                <tbody>
                  {sources.measures.map((row) => (
                    <tr key={row.key}>
                      <th scope="row">{row.label}</th>
                      <td>{row.unit}</td>
                      <td className="num">{row.trusts}</td>
                      <td className="num">{row.months}</td>
                      <td>{row.first || '—'}</td>
                      <td>{row.last || '—'}</td>
                      <td>{row.gaps.length ? `${row.gaps.length} gap${row.gaps.length === 1 ? '' : 's'}` : 'none'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="fine coverage-mix-note">{sources.note}</p>
          </section>
        </>
      )}

      <section className="coverage-catchment" aria-label="Assurance and legal position">
        <div className="chart-title">
          <h2 className="label">Assurance position</h2>
          <span className="fine">Factual status, not a certification</span>
        </div>
        <div className="coverage-assurance">
          <p>
            <b>DSPT: not assessed.</b> The Data Security and Protection Toolkit is the annual
            assurance for NHS organisations and suppliers that access NHS systems or personal
            data. This is a static public-information publication. It holds no
            patient-identifiable data and connects to no NHS system at runtime. No DSPT
            submission is made for this site.
          </p>
          <p>
            <b>DCB0129: not applicable.</b> DCB0129 is the clinical risk management standard for
            manufacturers of health IT that has a clinical function. This site is not a medical
            device, does not produce a patient-specific recommendation and is not a clinical
            decision tool. There is no DCB0129 clinical safety case.
          </p>
          <p>
            <b>DCB0160: not applicable.</b> DCB0160 applies to organisations that deploy health IT
            in clinical care. This site is not deployed in a clinical pathway, and no clinician
            uses it to decide the care of a patient.
          </p>
          <p>
            <b>What this means.</b> This is not a clinical safety case and it makes no clinical
            claim. Clinical decisions must not be made from it. The atlas holds aggregate figures
            from published national statistics at trust, ICB or national level. It does not hold
            patient records. Where a status is unknown, it is written “not assessed”; it is not
            inferred.
          </p>
        </div>
      </section>

      <section className="coverage-catchment" aria-label="Accessibility status">
        <div className="chart-title">
          <h2 className="label">Accessibility: WCAG 2.2 AA</h2>
          <span className="fine">Checked, not claimed</span>
        </div>
        <p className="coverage-line">
          Automated axe-core checks run on every route in the accessibility gate (the current list
          is on the Accessibility page) with the WCAG 2.2 A and AA rule tags. A violation fails the
          build. The current build passed at 390px and desktop width with <b>zero</b> automated
          violations. The build also has a skip link, visible focus, 24×24 CSS-pixel control targets,
          reduced-motion handling, text summaries, and a data table where a chart carries a figure.
        </p>
        <p className="fine">
          <b>Not met:</b> none of the automated A or AA criteria failed on the tested routes.
          <br />
          <b>Not assessed:</b> 1.4.11 non-text contrast inside the OpenStreetMap basemap tiles. The
          tiles are third-party content and their labels are outside this site's palette. Map
          markers themselves use the atlas palette with a paper-coloured ring. A screen-reader
          walkthrough has not been done, so no wider claim is made.
        </p>
        <p className="fine">
          <b>Known limits:</b> 2.5.8 target size applies to pointer targets. Inline links in prose
          are exempt. The map is a canvas; the same providers are listed in text on the page, so no
          information is carried by the canvas alone.
        </p>
      </section>

      <section className="coverage-unrated" aria-label="Providers without a rating">
        <h2 className="label">{formatNumber(unrated)} providers have no CQC overall rating</h2>
        <p>
          {coverage.unrated_note ??
            'CQC publishes ratings for the services it regulates; many ODS-only records are not rated.'}
        </p>
        {cqcUnrated > 0 && (
          <p className="fine">
            {formatNumber(odsOnlyUnrated)} are ODS-only records with no CQC overall rating joined.{' '}
            {formatNumber(cqcUnrated)} are CQC-sourced records with no overall rating published in the
            CQC extract, including {formatNumber(cqcBlankOverall)} where the overall field is blank.
          </p>
        )}
      </section>

      <section className="coverage-catchment" aria-label="Postcode, rating and deprivation completeness">
        <div className="chart-title">
          <h2 className="label">Postcodes, ratings and MSOA joins in the full source</h2>
          <span className="fine">Counts from the full directory, not a sample</span>
        </div>
        <p>
          <b>{formatNumber(noPostcode)} providers have no postcode.</b> Every one of the{' '}
          {formatNumber(coverage.providers)} records in the full directory carries a postcode from its ODS
          or CQC source. {formatNumber(noLocation)} records have no map coordinate because the postcode did
          not join to the coordinate lookup; they stay in Explore and on their own pages. The earlier “31
          without a map location” figure came from the 2,784-row sample coverage file, not the full
          directory.
        </p>
        <p>
          <b>{formatNumber(unrated)} providers have no CQC overall rating.</b> This is the full-directory
          count; the earlier 2,571 figure came from the same sample file. {formatNumber(odsOnlyUnrated)}{' '}
          are ODS-only records (mostly GP practices, pharmacies, dentists and independent sites) with no
          CQC overall rating joined. {formatNumber(cqcUnrated)} are CQC-sourced records with no overall
          rating published in the CQC extract, including {formatNumber(cqcBlankOverall)} where a rating
          row exists but the overall field is blank. The atlas shows “Not rated” and does not infer a rating.
        </p>
        {withImd !== undefined && (
          <p>
            <b>{formatNumber(withImd)} providers are joined to an MSOA 2021 and the derived IoD 2025 IMD.</b>{' '}
            {formatNumber(withoutImd ?? 0)} have no England MSOA match, for example because the postcode is
            outside England or not in the ONS lookup; no score is inferred. <Link to="/deprivation">Open the
            MSOA deprivation page</Link>.
          </p>
        )}
        <p className="fine">
          {coverage.with_location_note} {coverage.imd_note} Source: NHS England Organisation Data Service
          and Care Quality Commission directory. <Link to="/waiting-times">RTT waiting series</Link> ·{' '}
          <Link to="/site-outcomes">SHMI site outcomes</Link> ·{' '}
          <Link to="/gp-list-sizes">GP list sizes</Link> ·{' '}
          <Link to="/dspt">DSPT status</Link>.
        </p>
      </section>

      <section className="chart-block" aria-label="Providers by type">
        <div className="chart-title">
          <h2 className="label">Providers by type</h2>
          <span className="fine">Top 12 of {allTypes.length} types</span>
        </div>
        <div className="chart">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={typeRows} layout="vertical" margin={{ top: 4, right: 56, bottom: 4, left: 8 }}>
              <XAxis type="number" hide />
              <YAxis
                type="category"
                dataKey="name"
                width={150}
                tickLine={false}
                axisLine={false}
                tick={{ fontSize: 11, fill: CHART.ink }}
              />
              <Bar dataKey="value" barSize={14} isAnimationActive={false}>
                <LabelList
                  dataKey="value"
                  position="right"
                  formatter={(value: number) => formatNumber(value)}
                  style={{ fontSize: 11, fill: CHART.axis }}
                />
                {typeRows.map((row) => (
                  <Cell key={row.name} fill={row.colour} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className="csv-action">
          <CsvButton
            filename="coverage-providers-by-type"
            headers={['Provider type', 'Providers', 'Share of all providers']}
            rows={typeRows.map((row) => [row.name, row.value, `${row.share.toFixed(1)}%`])}
            meta={{
              source: 'Care Quality Commission and NHS England Organisation Data Service (atlas directory)',
              period: `Directory refreshed ${coverage.refreshed ?? 'latest month held'}`,
              note: `Top 12 of ${allTypes.length} provider types shown in the chart.`,
            }}
          />
        </div>

        <div className="chart-title coverage-type-title">
          <h2 className="label">Every type, with its share</h2>
          <span className="fine">All {allTypes.length} types</span>
        </div>
        <div className="table-wrap" tabIndex={0}>
          <table className="results-table coverage-type-table">
            <thead>
              <tr>
                <th scope="col">Type</th>
                <th scope="col">Providers</th>
                <th scope="col">Share of all providers</th>
              </tr>
            </thead>
            <tbody>
              {allTypes.map((row) => (
                <tr key={row.type}>
                  <th scope="row">{row.name}</th>
                  <td className="num">{formatNumber(row.value)}</td>
                  <td className="num">{row.share.toFixed(1)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="chart-block" aria-label="Providers by sector">
        <div className="chart-title">
          <h2 className="label">Providers by sector</h2>
          <span className="fine">NHS, independent and social care</span>
        </div>
        <div className="chart chart-small">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={sectorRows} layout="vertical" margin={{ top: 4, right: 56, bottom: 4, left: 8 }}>
              <XAxis type="number" hide />
              <YAxis
                type="category"
                dataKey="name"
                width={110}
                tickLine={false}
                axisLine={false}
                tick={{ fontSize: 11, fill: CHART.ink }}
              />
              <Bar dataKey="value" barSize={18} isAnimationActive={false}>
                <LabelList
                  dataKey="value"
                  position="right"
                  formatter={(value: number) => formatNumber(value)}
                  style={{ fontSize: 11, fill: CHART.axis }}
                />
                {sectorRows.map((row) => (
                  <Cell key={row.name} fill={row.colour} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className="csv-action">
          <CsvButton
            filename="coverage-providers-by-sector"
            headers={['Sector', 'Providers']}
            rows={sectorRows.map((row) => [row.name, row.value])}
            meta={{
              source: 'Care Quality Commission and NHS England Organisation Data Service (atlas directory)',
              period: `Directory refreshed ${coverage.refreshed ?? 'latest month held'}`,
              note: 'Every sector held in the atlas directory.',
            }}
          />
        </div>
      </section>

      <section className="chart-block" aria-label="Rating mix">
        <div className="chart-title">
          <h2 className="label">Rating mix</h2>
          <span className="fine">{formatNumber(mixTotal)} published overall ratings</span>
        </div>
        <div className="rating-mix" role="img" aria-label={mix.map((segment) => `${segment.name}: ${segment.value}`).join(', ')}>
          {mix.map((segment) => {
            const share = mixTotal ? (segment.value / mixTotal) * 100 : 0;
            return (
              <div
                key={segment.name}
                className={`mix-segment${segment.colour === RATING_COLOURS.none ? ' is-light' : ''}`}
                style={{ width: `${share}%`, background: segment.colour }}
                title={`${segment.name}: ${formatNumber(segment.value)}`}
              >
                {share >= 8 && <span>{share.toFixed(0)}%</span>}
              </div>
            );
          })}
        </div>
        <ul className="mix-legend">
          {mix.map((segment) => (
            <li key={segment.name}>
              <span className="dot" style={{ background: segment.colour }} aria-hidden="true" />
              {segment.name}
              <b>{formatNumber(segment.value)}</b>
            </li>
          ))}
        </ul>
        <p className="fine coverage-mix-note">
          Counts published overall ratings, not all {formatNumber(coverage.providers)} providers.
        </p>
        <div className="csv-action">
          <CsvButton
            filename="coverage-rating-mix"
            headers={['CQC overall rating', 'Providers', 'Share of published ratings']}
            rows={mix.map((segment) => [
              segment.name,
              segment.value,
              mixTotal ? `${((segment.value / mixTotal) * 100).toFixed(1)}%` : '—',
            ])}
            meta={{
              source: 'Care Quality Commission ratings (atlas directory)',
              period: `Directory refreshed ${coverage.refreshed ?? 'latest month held'}`,
              note: `Counts published overall ratings, not all ${formatNumber(coverage.providers)} providers.`,
            }}
          />
        </div>
      </section>

      <section className="chart-block" aria-label="Geographic coverage">
        <div className="chart-title">
          <h2 className="label">On the map</h2>
          <span className="fine">Postcode coordinates</span>
        </div>
        <p className="coverage-line">
          <b>{formatNumber(coverage.with_location)}</b> of{' '}
          <b>{formatNumber(coverage.providers)}</b> providers have a location (
          {coverage.providers
            ? ((coverage.with_location / coverage.providers) * 100).toFixed(1)
            : '0'}
          %). Providers without one are still in Explore and on their own page.
        </p>
      </section>
    </div>
  );
}

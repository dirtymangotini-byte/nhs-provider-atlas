import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchNhsPublicOverview, fetchNhsPublicUkhsa } from '../api/client';
import type { NhsPublicVaccine } from '../api/nhs-public-types';
import {
  FreshnessStrip,
  PeriodBadge,
  SourceLine,
  formatCount,
  formatValue,
} from '../components/PublishedFreshness';
import './health-pages.css';
import './PublishedPages.css';

function VaccineTable({ vaccine, title }: { vaccine: NhsPublicVaccine; title: string }) {
  const runDate = useQuery({
    queryKey: ['nhs-public-overview'],
    queryFn: fetchNhsPublicOverview,
    staleTime: Infinity,
  }).data?.manifest.run_date;
  const byArea = useMemo(() => {
    const areas = vaccine.areas;
    return areas.map((area) => {
      const values = new Map<string, number>();
      for (const row of vaccine.rows) {
        if (row.area === area) values.set(row.metric, row.value);
      }
      return { area, values };
    });
  }, [vaccine]);

  return (
    <section className="published-section" aria-label={title}>
      <div className="published-section-head">
        <h2 className="label">{title}</h2>
        <span className="published-period">
          <PeriodBadge period={vaccine.period} runDate={runDate} />
        </span>
      </div>
      <SourceLine source={vaccine.source} />
      <div className="table-wrap" tabIndex={0} role="region" aria-label={`${title} table`}>
        <table className="results-table health-table published-table">
          <caption className="fine">
            {title} dose 1 coverage by NHS England region, published percentage.
          </caption>
          <thead>
            <tr>
              <th scope="col">Area</th>
              {vaccine.metrics.map((metric) => (
                <th scope="col" className="num" key={metric}>
                  {metric.replace(' (%)', '')}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {byArea.map(({ area, values }) => (
              <tr key={area}>
                <th scope="row">{area}</th>
                {vaccine.metrics.map((metric) => {
                  const value = values.get(metric);
                  return (
                    <td className="num" key={metric}>
                      {value === undefined ? 'not held' : `${formatValue(value, 1)}%`}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="health-note">{vaccine.note}</p>
    </section>
  );
}

export function PublishedUkhsaPage() {
  const { data, isPending, isError } = useQuery({
    queryKey: ['nhs-public-ukhsa'],
    queryFn: fetchNhsPublicUkhsa,
    staleTime: Infinity,
  });
  const overview = useQuery({
    queryKey: ['nhs-public-overview'],
    queryFn: fetchNhsPublicOverview,
    staleTime: Infinity,
  }).data;
  const runDate = overview?.manifest.run_date;
  const [diseaseRegion, setDiseaseRegion] = useState('all');

  const notifRows = useMemo(() => {
    if (!data) return [];
    return data.notifiable_diseases.rows.filter(
      (row) => diseaseRegion === 'all' || row.region === diseaseRegion,
    );
  }, [data, diseaseRegion]);

  if (isPending) {
    return (
      <div className="container page published-page">
        <p className="eyebrow">Published data · UKHSA</p>
        <p className="lede">Loading the UKHSA data…</p>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="container page published-page">
        <p className="eyebrow">Published data · UKHSA</p>
        <h1 className="display">The UKHSA data file is not available.</h1>
        <p className="lede">
          The static data file was not built for this copy of the site. Check the{' '}
          <Link to="/published">published data catalogue</Link>.
        </p>
      </div>
    );
  }

  const hcai = data.healthcare_infections;
  const notifiable = data.notifiable_diseases;
  const latestMonth = hcai.monthly[hcai.monthly.length - 1];

  return (
    <div className="container page health-page published-page">
      <header className="page-head">
        <p className="eyebrow">Published data · UKHSA health protection</p>
        <h1 className="display">Infections, notifiable diseases and vaccine coverage</h1>
        <p className="lede health-intro">
          UKHSA is the UK Health Security Agency. These rows come from the separate{' '}
          <span className="mono">nhs-public-data</span> pipeline. Each figure shows its period,
          source file and fetch date. Where the published file does not label a row, the page
          says so and does not guess.
        </p>
      </header>

      <FreshnessStrip />

      <section className="published-section" aria-label="Healthcare-associated infections">
        <div className="published-section-head">
          <h2 className="label">Healthcare-associated infections</h2>
          <PeriodBadge period={hcai.period} runDate={runDate} />
        </div>
        <SourceLine source={hcai.source} />
        {latestMonth ? (
          <>
            <p className="health-note">
              National total cases for {latestMonth.label} by organism collection. These are
              published counts.
            </p>
            <div className="published-grid">
              {latestMonth.collections.map((collection) => (
                <div className="published-card" key={collection.name}>
                  <b>{formatCount(collection.value)}</b>
                  <span>{collection.name}</span>
                  <small>Total cases · {latestMonth.label}</small>
                </div>
              ))}
            </div>
          </>
        ) : (
          <p className="health-note">The monthly national table is not shown in this run.</p>
        )}
        <p className="health-note">{hcai.series_note}</p>
        {hcai.monthly.length > 0 && (
          <div
            className="table-wrap"
            tabIndex={0}
            role="region"
            aria-label="National healthcare-associated infections by month"
          >
            <table className="results-table health-table published-table">
              <caption className="fine">
                National total cases by month and organism collection. One row per month in the
                latest published workbook.
              </caption>
              <thead>
                <tr>
                  <th scope="col">Month</th>
                  {hcai.collections.map((collection) => (
                    <th scope="col" className="num" key={collection}>
                      {collection}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {[...hcai.monthly].reverse().map((month) => (
                  <tr key={month.label}>
                    <th scope="row">{month.label}</th>
                    {month.collections.map((collection) => (
                      <td className="num" key={collection.name}>
                        {formatCount(collection.value)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="published-join">
          <b>
            Trust code join: {hcai.trust_join.matched} of {hcai.trust_join.codes_in_data} trust
            codes matched
          </b>
          <p>{hcai.trust_join.method}</p>
          <p>{hcai.trust_join.note}</p>
          <p className="fine">
            {formatCount(hcai.trust_join.rows_with_trust_code ?? 0)} trust rows carry a code that
            matches an atlas trust. No trust total is added because the published row repeats the
            period label across several months.
          </p>
        </div>
      </section>

      <section className="published-section" aria-label="Notifiable diseases">
        <div className="published-section-head">
          <h2 className="label">Notifiable diseases</h2>
          <PeriodBadge period={notifiable.period} runDate={runDate} />
        </div>
        <SourceLine source={notifiable.source} />
        <p className="health-note">{notifiable.note}</p>
        <div className="published-filters">
          <div className="health-control">
            <label htmlFor="notifiable-region">Region</label>
            <select
              id="notifiable-region"
              value={diseaseRegion}
              onChange={(event) => setDiseaseRegion(event.target.value)}
            >
              <option value="all">All regions</option>
              {notifiable.regions.map((region) => (
                <option key={region} value={region}>
                  {region}
                </option>
              ))}
            </select>
          </div>
          <span className="health-count">{formatCount(notifRows.length)} rows shown</span>
        </div>
        <div className="published-grid" aria-label="Grand totals by region">
          {notifiable.grand_totals.map((row) => (
            <div className="published-card" key={row.region}>
              <b>{formatCount(row.value)}</b>
              <span>{row.region}</span>
              <small>Grand total · {row.period ?? 'not held'}</small>
            </div>
          ))}
        </div>
        <div
          className="table-wrap"
          tabIndex={0}
          role="region"
          aria-label="Notifiable diseases by region"
        >
          <table className="results-table health-table published-table">
            <caption className="fine">
              Published counts of notifiable diseases by UK region. Blank cells are left out.
            </caption>
            <thead>
              <tr>
                <th scope="col">Region</th>
                <th scope="col">Disease</th>
                <th scope="col" className="num">Count</th>
                <th scope="col">Period</th>
              </tr>
            </thead>
            <tbody>
              {notifRows.map((row, index) => (
                <tr key={`${row.region}-${row.metric}-${index}`}>
                  <td>{row.region}</td>
                  <th scope="row">{row.metric}</th>
                  <td className="num">{formatCount(row.value)}</td>
                  <td className="health-date">{row.period ?? 'not held'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <VaccineTable vaccine={data.vaccines.menacwy} title="MenACWY vaccine coverage" />
      <VaccineTable vaccine={data.vaccines.tdipv} title="Td/IPV vaccine coverage" />
      <VaccineTable vaccine={data.vaccines.hpv} title="HPV vaccine coverage" />

      <section className="published-section" aria-label="About UKHSA joins and gaps">
        <div className="published-section-head">
          <h2 className="label">Joins and gaps</h2>
        </div>
        <p className="health-note">{data.vaccines.note}</p>
        <p className="health-note">
          Vaccine coverage rows carry a region, ICB or local authority name. They have no trust or
          provider code, so they cannot join the atlas trust directory. The rows stay at that area
          level, with no code guessed.
        </p>
        <p className="health-links">
          <Link to="/published">All published data</Link>
          <Link to="/statistics">NHS England statistics</Link>
          <Link to="/freshness">Dataset freshness</Link>
        </p>
      </section>
    </div>
  );
}

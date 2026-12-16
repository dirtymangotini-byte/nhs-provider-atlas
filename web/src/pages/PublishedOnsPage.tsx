import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { fetchNhsPublicOns, fetchNhsPublicOverview } from '../api/client';
import {
  FreshnessStrip,
  PeriodBadge,
  SourceLine,
  formatCount,
  formatValue,
} from '../components/PublishedFreshness';
import './health-pages.css';
import './PublishedPages.css';

export function PublishedOnsPage() {
  const { data, isPending, isError } = useQuery({
    queryKey: ['nhs-public-ons'],
    queryFn: fetchNhsPublicOns,
    staleTime: Infinity,
  });
  const runDate = useQuery({
    queryKey: ['nhs-public-overview'],
    queryFn: fetchNhsPublicOverview,
    staleTime: Infinity,
  }).data?.manifest.run_date;

  if (isPending) {
    return (
      <div className="container page published-page">
        <p className="eyebrow">Published data · ONS</p>
        <p className="lede">Loading the ONS mortality and life expectancy data…</p>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="container page published-page">
        <p className="eyebrow">Published data · ONS</p>
        <h1 className="display">The ONS data file is not available.</h1>
        <p className="lede">
          Check the <Link to="/published">published data catalogue</Link>.
        </p>
      </div>
    );
  }

  const hle = data.healthy_life_expectancy;
  const le = data.life_expectancy;
  const weekly = data.weekly_deaths;
  const suicides = data.suicides;

  return (
    <div className="container page health-page published-page">
      <header className="page-head">
        <p className="eyebrow">Published data · ONS mortality and life expectancy</p>
        <h1 className="display">How long people live, and where deaths happen</h1>
        <p className="lede health-intro">
          ONS is the Office for National Statistics. These rows come from the separate{' '}
          <span className="mono">nhs-public-data</span> pipeline. Each table shows its period,
          source link and fetch date. An older period is marked plainly. These files are published
          by area, not by trust, so no trust join is possible.
        </p>
      </header>

      <FreshnessStrip />

      <section className="published-section" aria-label="Healthy life expectancy">
        <div className="published-section-head">
          <h2 className="label">Healthy life expectancy at birth</h2>
          <PeriodBadge period={hle.period} runDate={runDate} />
        </div>
        <SourceLine source={hle.source} />
        <p className="health-note">{hle.note}</p>
        {hle.england && (
          <div className="published-grid">
            <div className="published-card">
              <b>{formatValue(hle.england.female, 1)}</b>
              <span>England · female</span>
              <small>Healthy years at birth · {hle.period_label}</small>
            </div>
            <div className="published-card">
              <b>{formatValue(hle.england.male, 1)}</b>
              <span>England · male</span>
              <small>Healthy years at birth · {hle.period_label}</small>
            </div>
            <div className="published-card">
              <b>{formatCount(hle.rows.length)}</b>
              <span>Areas in the file</span>
              <small>Nations, regions and local authorities</small>
            </div>
          </div>
        )}
        <div
          className="table-wrap"
          tabIndex={0}
          role="region"
          aria-label="Healthy life expectancy by area"
        >
          <table className="results-table health-table published-table">
            <caption className="fine">
              Healthy life expectancy at birth in years, {hle.period_label}. Each row keeps the
              published area code so areas with the same name can be told apart.
            </caption>
            <thead>
              <tr>
                <th scope="col">Area</th>
                <th scope="col">Code</th>
                <th scope="col" className="num">Female (years)</th>
                <th scope="col" className="num">Male (years)</th>
              </tr>
            </thead>
            <tbody>
              {hle.rows.map((row) => (
                <tr key={row.code}>
                  <th scope="row">{row.name}</th>
                  <td className="mono">{row.code}</td>
                  <td className="num">
                    {row.female === null ? 'not held' : formatValue(row.female, 1)}
                  </td>
                  <td className="num">
                    {row.male === null ? 'not held' : formatValue(row.male, 1)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="published-section" aria-label="Life expectancy by local authority">
        <div className="published-section-head">
          <h2 className="label">Life expectancy at birth, 2017 to 2019</h2>
          <PeriodBadge period={le.period} runDate={runDate} />
        </div>
        <SourceLine source={le.source} />
        <p className="health-note">{le.note}</p>
        <details className="published-details">
          <summary>Show all {formatCount(le.rows.length)} areas in the ONS life expectancy file</summary>
          <div
            className="table-wrap"
            tabIndex={0}
            role="region"
            aria-label="Life expectancy by local authority"
          >
            <table className="results-table health-table published-table">
              <caption className="fine">
                Life expectancy at birth in years, published age group 00-01, period {le.period}.
              </caption>
              <thead>
                <tr>
                  <th scope="col">Area</th>
                  <th scope="col">Code</th>
                  <th scope="col" className="num">Female (years)</th>
                  <th scope="col" className="num">Male (years)</th>
                </tr>
              </thead>
              <tbody>
                {le.rows.map((row, index) => (
                  <tr key={`${row.code ?? row.name}-${index}`}>
                    <th scope="row">{row.name}</th>
                    <td className="mono">{row.code ?? 'not held'}</td>
                    <td className="num">
                      {row.female === null ? 'not held' : formatValue(row.female, 1)}
                    </td>
                    <td className="num">
                      {row.male === null ? 'not held' : formatValue(row.male, 1)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </section>

      <section className="published-section" aria-label="Weekly deaths by region">
        <div className="published-section-head">
          <h2 className="label">Weekly deaths by region, all causes</h2>
          <PeriodBadge period={weekly.period} runDate={runDate} />
        </div>
        <SourceLine source={weekly.source} />
        <p className="health-note">{weekly.note}</p>
        <div
          className="table-wrap"
          tabIndex={0}
          role="region"
          aria-label="Weekly deaths by region"
        >
          <table className="results-table health-table published-table">
            <caption className="fine">
              Registered deaths from all causes by nation and region for the latest published week
              in this run.
            </caption>
            <thead>
              <tr>
                <th scope="col">Area</th>
                <th scope="col">Code</th>
                <th scope="col" className="num">Deaths</th>
                <th scope="col">Week</th>
              </tr>
            </thead>
            <tbody>
              {weekly.rows.map((row) => (
                <tr key={`${row.code ?? row.area}-${row.period}`}>
                  <th scope="row">{row.area}</th>
                  <td className="mono">{row.code ?? 'not held'}</td>
                  <td className="num">{formatCount(row.value)}</td>
                  <td className="health-date">{row.period ?? 'not held'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="published-section" aria-label="Suicides in the UK">
        <div className="published-section-head">
          <h2 className="label">Suicides in the UK</h2>
          <PeriodBadge period={suicides.period} runDate={runDate} />
        </div>
        <SourceLine source={suicides.source} />
        <p className="health-note">{suicides.note}</p>
        <details className="published-details">
          <summary>Show all {formatCount(suicides.rows.length)} areas in the suicides file</summary>
          <div className="table-wrap" tabIndex={0} role="region" aria-label="Suicides in the UK">
            <table className="results-table health-table published-table">
              <caption className="fine">
                Registered suicides by area, period {suicides.period ?? 'not held'}.
              </caption>
              <thead>
                <tr>
                  <th scope="col">Area</th>
                  <th scope="col">Code</th>
                  <th scope="col" className="num">Deaths</th>
                </tr>
              </thead>
              <tbody>
                {suicides.rows.map((row, index) => (
                  <tr key={`${row.code ?? row.area}-${index}`}>
                    <th scope="row">{row.area}</th>
                    <td className="mono">{row.code ?? 'not held'}</td>
                    <td className="num">{formatCount(row.value)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </section>

      <section className="published-section" aria-label="ONS gaps">
        <div className="published-section-head">
          <h2 className="label">What the ONS files do not hold</h2>
        </div>
        {data.gaps.map((gap) => (
          <div className="published-gap" key={gap.title}>
            <b>{gap.title}</b>
            <p>{gap.note}</p>
          </div>
        ))}
        <p className="health-note">
          These rows have local authority, region or nation codes, not trust or provider codes.
          No trust join is possible, and no trust figure is guessed.
        </p>
        <p className="health-links">
          <Link to="/published">All published data</Link>
          <Link to="/published/fingertips">OHID Fingertips profiles</Link>
          <Link to="/freshness">Dataset freshness</Link>
        </p>
      </section>
    </div>
  );
}

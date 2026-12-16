import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { fetchNhsPublicFingertips, fetchNhsPublicOverview } from '../api/client';
import type { NhsPublicSourceRef } from '../api/nhs-public-types';
import {
  FreshnessStrip,
  PeriodBadge,
  SourceLine,
  formatCount,
  formatValue,
} from '../components/PublishedFreshness';
import './health-pages.css';
import './PublishedPages.css';

function combineSources(sources: (NhsPublicSourceRef | undefined)[]): NhsPublicSourceRef {
  const urls = new Set<string>();
  let fetched: string | null = null;
  for (const source of sources) {
    if (!source) continue;
    for (const url of source.source_urls) urls.add(url);
    if (source.fetched_at && (!fetched || source.fetched_at > fetched)) fetched = source.fetched_at;
  }
  return { source_urls: [...urls], fetched_at: fetched };
}

export function PublishedFingertipsPage() {
  const { data, isPending, isError } = useQuery({
    queryKey: ['nhs-public-fingertips'],
    queryFn: fetchNhsPublicFingertips,
    staleTime: Infinity,
  });
  const runDate = useQuery({
    queryKey: ['nhs-public-overview'],
    queryFn: fetchNhsPublicOverview,
    staleTime: Infinity,
  }).data?.manifest.run_date;

  const laIndicators = data?.local_authority.indicators ?? [];
  const laRows = useMemo(() => {
    if (laIndicators.length < 3) return [];
    const life = laIndicators[0].rows;
    const under75 = new Map(laIndicators[1].rows.map((row) => [row.code, row.value]));
    const allAges = new Map(laIndicators[2].rows.map((row) => [row.code, row.value]));
    return life.map((row) => ({
      code: row.code,
      name: row.name,
      male: row.male,
      female: row.female,
      under75: under75.get(row.code) ?? null,
      allAges: allAges.get(row.code) ?? null,
    }));
  }, [laIndicators]);

  const gpIndicators = data?.general_practice.indicators ?? [];
  const gpRows = useMemo(() => {
    if (gpIndicators.length < 4) return [];
    const base = gpIndicators[0].rows;
    const maps = gpIndicators.map((indicator) =>
      new Map(indicator.rows.map((row) => [row.org_code, row.value])),
    );
    return base.map((row) => ({
      org_code: row.org_code,
      name: row.name,
      icb_code: row.icb_code,
      system_page: row.system_page,
      values: maps.map((map) => map.get(row.org_code) ?? null),
    }));
  }, [gpIndicators]);

  const profileSummary = useMemo(() => {
    if (!data) return [];
    const groups = new Map<string, { area: string; datasets: number; rows: number; ok: number }>();
    for (const profile of data.profiles) {
      const area = profile.area ?? 'unknown';
      const entry = groups.get(area) ?? { area, datasets: 0, rows: 0, ok: 0 };
      entry.datasets += 1;
      entry.rows += profile.rows;
      if (profile.status === 'ok') entry.ok += 1;
      groups.set(area, entry);
    }
    return [...groups.values()].sort((a, b) => a.area.localeCompare(b.area));
  }, [data]);

  if (isPending) {
    return (
      <div className="container page published-page">
        <p className="eyebrow">Published data · OHID Fingertips</p>
        <p className="lede">Loading the Fingertips indicators…</p>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="container page published-page">
        <p className="eyebrow">Published data · OHID Fingertips</p>
        <h1 className="display">The Fingertips data file is not available.</h1>
        <p className="lede">
          Check the <Link to="/published">published data catalogue</Link>.
        </p>
      </div>
    );
  }

  const laSource = combineSources(laIndicators.map((indicator) => indicator.source));
  const gpSource = combineSources(gpIndicators.map((indicator) => indicator.source));
  const gpYears = gpIndicators.map((indicator) => indicator.period ?? 'not held');

  return (
    <div className="container page health-page published-page">
      <header className="page-head">
        <p className="eyebrow">Published data · OHID Fingertips</p>
        <h1 className="display">Fingertips profile indicators by area</h1>
        <p className="lede health-intro">
          OHID is the Office for Health Improvement and Disparities. Fingertips publishes health
          indicators by local authority and integrated care board (ICB). These rows come from the
          separate <span className="mono">nhs-public-data</span> pipeline, with the period, source
          link and fetch date shown.
        </p>
      </header>

      <FreshnessStrip />

      <section className="published-section" aria-label="Local authority indicators">
        <div className="published-section-head">
          <h2 className="label">Local authority indicators</h2>
          <PeriodBadge period={data.local_authority.period} runDate={runDate} />
        </div>
        <SourceLine source={laSource} />
        <p className="health-note">{data.local_authority.note}</p>
        <p className="health-note">
          These rows carry local authority codes, not trust or provider codes, so no trust join is
          possible.
        </p>
        <div
          className="table-wrap"
          tabIndex={0}
          role="region"
          aria-label="Local authority life expectancy and mortality"
        >
          <table className="results-table health-table published-table">
            <caption className="fine">
              Local authority rows from the {data.local_authority.profile}, period{' '}
              {data.local_authority.period}. Mortality rates are per 100,000 people.
            </caption>
            <thead>
              <tr>
                <th scope="col">Local authority</th>
                <th scope="col" className="num">Life expectancy male</th>
                <th scope="col" className="num">Life expectancy female</th>
                <th scope="col" className="num">All ages mortality rate</th>
                <th scope="col" className="num">Under 75 mortality rate</th>
              </tr>
            </thead>
            <tbody>
              {laRows.map((row) => (
                <tr key={row.code}>
                  <th scope="row" className="health-name">
                    {row.name}
                    <span className="subline mono">{row.code}</span>
                  </th>
                  <td className="num">
                    {row.male === null ? 'not held' : formatValue(row.male, 1)}
                  </td>
                  <td className="num">
                    {row.female === null ? 'not held' : formatValue(row.female, 1)}
                  </td>
                  <td className="num">
                    {row.allAges === null ? 'not held' : formatValue(row.allAges, 1)}
                  </td>
                  <td className="num">
                    {row.under75 === null ? 'not held' : formatValue(row.under75, 1)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="published-section" aria-label="ICB general practice indicators">
        <div className="published-section-head">
          <h2 className="label">ICB general practice indicators</h2>
          <span className="fine">Periods: {gpYears.join(' · ')}</span>
        </div>
        <SourceLine source={gpSource} />
        <p className="health-note">{data.general_practice.note}</p>
        <p className="health-note">
          <b>ICB page join:</b> {data.general_practice.icb_join.matched_atlas_icb_pages} of{' '}
          {data.general_practice.icb_join.icb_orgs} ICB organisations match an atlas ICB page.{' '}
          {data.general_practice.icb_join.note}
        </p>
        <div
          className="table-wrap"
          tabIndex={0}
          role="region"
          aria-label="ICB general practice indicators"
        >
          <table className="results-table health-table published-table">
            <caption className="fine">
              ICB rows from the {data.general_practice.profile}. Values are percentages. The year
              above each column is the published period for that indicator.
            </caption>
            <thead>
              <tr>
                <th scope="col">ICB</th>
                {gpIndicators.map((indicator) => (
                  <th scope="col" className="num" key={indicator.metric}>
                    {indicator.metric}
                    <span className="subline">{indicator.period ?? 'not held'}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {gpRows.map((row) => (
                <tr key={row.org_code}>
                  <th scope="row" className="health-name">
                    {row.system_page ? (
                      <Link to={`/systems/${encodeURIComponent(row.system_page)}`}>{row.name}</Link>
                    ) : (
                      row.name
                    )}
                    <span className="subline mono">
                      {row.org_code}
                      {row.icb_code ? ` · ${row.icb_code}` : ''}
                    </span>
                  </th>
                  {row.values.map((value, index) => (
                    <td className="num" key={gpIndicators[index]?.metric ?? index}>
                      {value === null ? 'not held' : `${formatValue(value, 1)}%`}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="published-section" aria-label="Fingertips profile catalogue">
        <div className="published-section-head">
          <h2 className="label">Profiles in the tidy layer</h2>
          <span className="fine">{formatCount(data.profiles.length)} datasets in the manifest</span>
        </div>
        <p className="health-note">
          The tidy layer holds {formatCount(data.profiles.length)} OHID Fingertips datasets across
          these areas. The full list, with every source link and fetch date, is on the{' '}
          <Link to="/published">published data catalogue</Link>.
        </p>
        <div
          className="table-wrap"
          tabIndex={0}
          role="region"
          aria-label="Fingertips profiles"
        >
          <table className="results-table health-table published-table">
            <caption className="fine">
              One row per Fingertips area in the manifest. Rows are published row counts.
            </caption>
            <thead>
              <tr>
                <th scope="col">Area</th>
                <th scope="col" className="num">Datasets</th>
                <th scope="col" className="num">Held</th>
                <th scope="col" className="num">Rows</th>
              </tr>
            </thead>
            <tbody>
              {profileSummary.map((group) => (
                <tr key={group.area}>
                  <th scope="row" className="mono">
                    {group.area}
                  </th>
                  <td className="num">{formatCount(group.datasets)}</td>
                  <td className="num">{formatCount(group.ok)}</td>
                  <td className="num">{formatCount(group.rows)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="health-links">
          <Link to="/published">All published data</Link>
          <Link to="/published/ons">ONS mortality and life expectancy</Link>
          <Link to="/systems">Systems</Link>
        </p>
      </section>
    </div>
  );
}

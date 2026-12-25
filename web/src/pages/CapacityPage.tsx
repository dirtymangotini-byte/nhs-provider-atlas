import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { fetchCapacity, fetchCareHomeStaffing } from '../api/client';
import type { CapacityPayload, LocalCapacity } from '../api/types';
import { CapacityTestPanel } from '../components/CapacityTest';
import { CsvButton } from '../components/CsvButton';
import { formatNumber } from '../lib/format';
import './CapacityPage.css';

type SortKey = 'name' | 'gp' | 'gp_rate' | 'gp_delta' | 'beds' | 'bed_rate' | 'bed_delta';

function value(value: number | null, digits = 1): string {
  return value === null ? '—' : value.toFixed(digits);
}

function delta(value: number | null): string {
  if (value === null) return '—';
  return `${value > 0 ? '+' : ''}${value.toFixed(1)}`;
}

function sortValue(row: LocalCapacity, key: SortKey): number | string {
  switch (key) {
    case 'name':
      return row.name;
    case 'gp':
      return row.gp_practices;
    case 'gp_rate':
      return row.gp_practices_per_100000 ?? -1;
    case 'gp_delta':
      return row.gp_practices_vs_peer ?? -999;
    case 'beds':
      return row.care_home_beds;
    case 'bed_rate':
      return row.care_home_beds_per_1000_75plus ?? -1;
    case 'bed_delta':
      return row.care_home_beds_vs_peer ?? -999;
  }
}

function SortHeader({
  sortKey,
  active,
  direction,
  onSort,
  children,
}: {
  sortKey: SortKey;
  active: SortKey;
  direction: 'asc' | 'desc';
  onSort: (key: SortKey) => void;
  children: ReactNode;
}) {
  return (
    <th scope="col" aria-sort={active === sortKey ? (direction === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button type="button" className="capacity-sort" onClick={() => onSort(sortKey)}>
        {children}
        <span aria-hidden="true">{active === sortKey ? (direction === 'asc' ? ' ↑' : ' ↓') : ' ↕'}</span>
      </button>
    </th>
  );
}

function CareHomeStaffingSection() {
  const { data } = useQuery({
    queryKey: ['care-home-staffing'],
    queryFn: fetchCareHomeStaffing,
    staleTime: Infinity,
    retry: false,
  });
  if (!data) return null;
  return (
    <section className="capacity-comparator" aria-label="Care home staffing">
      <div className="chart-title">
        <h2 className="label">Care home staffing, regional and England</h2>
        <span className="fine">
          Skills for Care 2025-26 · {data.meta.sector_label} · care homes only
        </span>
      </div>
      <p className="fine">
        Filled posts, vacant posts and vacancy rate for all job roles in CQC care homes with nursing and
        care homes without nursing. Skills for Care publishes these figures by region and service type,
        not for an individual care home or trust; provider-level care-home staffing is on the unverified,
        not built list. Care-home beds for each provider are shown on its provider page.
      </p>
      <div className="table-wrap" tabIndex={0}>
        <table className="results-table capacity-staffing-table">
          <caption className="fine">
            Skills for Care Regional data 2025-26, all sectors (local authority, independent and direct
            payment recipients), all job roles. Counts are rounded as published; vacancy rate is published decimal converted to percent.
          </caption>
          <thead>
            <tr>
              <th scope="col">Area</th>
              <th scope="col">Service</th>
              <th scope="col">Filled posts</th>
              <th scope="col">Vacant posts</th>
              <th scope="col">Vacancy rate</th>
              <th scope="col">Total posts</th>
            </tr>
          </thead>
          <tbody>
            {data.areas.map((row) => (
              <tr key={`${row.level}-${row.area}-${row.service}`}>
                <th scope="row" className="name-cell">{row.area}</th>
                <td data-label="Service">{row.service.replace('CQC ', '')}</td>
                <td className="num" data-label="Filled posts">{row.filled_posts === null ? '—' : formatNumber(row.filled_posts)}</td>
                <td className="num" data-label="Vacant posts">{row.vacant_posts === null ? '—' : formatNumber(row.vacant_posts)}</td>
                <td className="num" data-label="Vacancy rate">{row.vacancy_rate_pct === null ? '—' : `${row.vacancy_rate_pct.toFixed(1)}%`}</td>
                <td className="num" data-label="Total posts">{row.total_posts === null ? '—' : formatNumber(row.total_posts)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="csv-action">
        <CsvButton
          filename="care-home-staffing-regions-england"
          headers={['Area', 'Level', 'Service', 'Filled posts', 'Vacant posts', 'Vacancy rate %', 'Total posts']}
          rows={data.areas.map((row) => [
            row.area,
            row.level,
            row.service,
            row.filled_posts ?? '',
            row.vacant_posts ?? '',
            row.vacancy_rate_pct ?? '',
            row.total_posts ?? '',
          ])}
          meta={{
            source: data.meta.source,
            period: data.meta.period,
            note: `${data.meta.caveat} Regional and England figures only; not ranked and not a quality rating.`,
          }}
        />
      </div>
      <p className="fine">
        <b>Read this with care.</b> These are regional and England figures, not an individual care home or
        NHS trust. They are not ranked and a vacancy rate is not a quality rating.
      </p>
      <p className="fine">
        {data.meta.caveat}{' '}
        <a href={data.meta.source_page} target="_blank" rel="noreferrer">
          Skills for Care data downloads
        </a>{' '}
        · period {data.meta.period} · fetched {data.meta.fetched}.{' '}
        <a href={data.meta.file_url} target="_blank" rel="noreferrer">
          Source workbook
        </a>{' '}
        · SHA-256 <span className="mono">{data.meta.sha256}</span>.
      </p>
      <p className="fine"><b>History and revisions.</b> {data.meta.revision?.note}</p>
    </section>
  );
}

export function CapacityPage() {
  const { data, isPending, isError } = useQuery({
    queryKey: ['capacity'],
    queryFn: fetchCapacity,
    staleTime: Infinity,
  });
  const [sortKey, setSortKey] = useState<SortKey>('bed_rate');
  const [direction, setDirection] = useState<'asc' | 'desc'>('desc');

  const rows = useMemo(() => {
    const sorted = [...(data?.trusts ?? [])];
    sorted.sort((left, right) => {
      const a = sortValue(left, sortKey);
      const b = sortValue(right, sortKey);
      if (typeof a === 'string' && typeof b === 'string') {
        return direction === 'asc' ? a.localeCompare(b, 'en-GB') : b.localeCompare(a, 'en-GB');
      }
      const one = Number(a);
      const two = Number(b);
      return direction === 'asc' ? one - two : two - one;
    });
    return sorted;
  }, [data, direction, sortKey]);

  const onSort = (key: SortKey) => {
    if (key === sortKey) {
      setDirection((current) => (current === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setDirection(key === 'name' ? 'asc' : 'desc');
    }
  };

  if (isPending) {
    return (
      <div className="container page">
        <p className="eyebrow">Local capacity</p>
        <p className="lede">Loading the counted providers…</p>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="container page">
        <p className="eyebrow">Local capacity</p>
        <h1 className="display">The local capacity file did not load.</h1>
        <p className="lede">
          The page needs <span className="mono">capacity.json</span>. Open the{' '}
          <Link to="/coverage">coverage page</Link> to check the source state.
        </p>
      </div>
    );
  }

  return <CapacityView data={data} rows={rows} sortKey={sortKey} direction={direction} onSort={onSort} />;
}

function CapacityView({
  data,
  rows,
  sortKey,
  direction,
  onSort,
}: {
  data: CapacityPayload;
  rows: LocalCapacity[];
  sortKey: SortKey;
  direction: 'asc' | 'desc';
  onSort: (key: SortKey) => void;
}) {
  const summary = data.meta.summary;
  const peer = data.peer_medians.acute ?? Object.values(data.peer_medians)[0];
  const gpJoin = summary.provider_postcodes.gp;
  const careJoin = summary.provider_postcodes.care_home;
  const communityJoin = summary.provider_postcodes.community;

  return (
    <div className="container page capacity-page">
      <header className="page-head">
        <p className="eyebrow">Local capacity · care directory</p>
        <h1 className="display">What is around the hospital?</h1>
        <p className="lede">
          We count the GP practices, care homes and community sites inside each acute trust&apos;s
          core catchment. The counts are published data. A provider inside a catchment is not
          capacity reserved for that trust&apos;s patients.
        </p>
        <p className="fine">
          <strong>Ecological fallacy:</strong> a rate for a trust population is not the risk for
          one patient. Trust averages hide differences between people, sites and pathways.
        </p>
      </header>

      <section className="capacity-summary" aria-label="Counted providers">
        <div className="capacity-stat">
          <span className="label">Acute catchments</span>
          <b>{summary.trusts}</b>
          <span className="fine">with a core catchment</span>
        </div>
        <div className="capacity-stat">
          <span className="label">GP practices</span>
          <b>{formatNumber(summary.gp_practices)}</b>
          <span className="fine">active practices inside a core catchment</span>
        </div>
        <div className="capacity-stat">
          <span className="label">Care homes</span>
          <b>{formatNumber(summary.care_homes)}</b>
          <span className="fine">
            {formatNumber(summary.care_homes_nursing)} with nursing,{' '}
            {formatNumber(summary.care_homes_residential)} without
          </span>
        </div>
        <div className="capacity-stat">
          <span className="label">Care-home beds</span>
          <b>{formatNumber(summary.care_home_beds)}</b>
          <span className="fine">registered beds</span>
        </div>
        <div className="capacity-stat">
          <span className="label">Community sites</span>
          <b>{formatNumber(summary.community_sites)}</b>
          <span className="fine">CQC community healthcare locations</span>
        </div>
      </section>

      <p className="capacity-rule" role="note">
        A count is not a score, a ranking of quality or a claim about access. It describes what
        is registered at a postcode inside the catchment, not what is available on a given day.
      </p>
      <p className="fine">
        <Link to="/gp-list-sizes">Registered GP list sizes by core catchment →</Link> (NHS England,
        December 2026). This is a registered list, not the resident population counted here.
      </p>

      <section className="capacity-method" aria-label="Core catchment method">
        <div className="chart-title">
          <h2 className="label">The core catchment is the same one used for IMD</h2>
          <span className="fine">MSOA 2021 · 2024 admissions</span>
        </div>
        <p>{data.meta.core_method}</p>
        <p className="fine">
          We join each provider postcode to one MSOA 2021 and count it once inside the core
          catchment that holds that MSOA. The GP rate uses the core catchment population. The
          care-home bed rate uses the core catchment population aged 75 and over.
        </p>
      </section>

      <CapacityTestPanel test={data.test} />

      <section className="capacity-comparator" aria-label="Local capacity comparator">
        <div className="chart-title">
          <h2 className="label">Every acute catchment, side by side</h2>
          <span className="fine">
            Peer median: {peer?.label ?? 'same provider type'} · n={peer?.n ?? rows.length}
          </span>
        </div>
        <p className="fine">
          Sort by any column. The peer median is the median of the same provider type only. All
          {` ${summary.trusts} `}trusts here are acute, so the acute median is the peer median.
          A positive vs-peer figure is above the median, not better care.
        </p>
        <div className="table-wrap" tabIndex={0}>
          <table className="results-table capacity-table">
            <thead>
              <tr>
                <SortHeader sortKey="name" active={sortKey} direction={direction} onSort={onSort}>
                  Trust
                </SortHeader>
                <SortHeader sortKey="gp" active={sortKey} direction={direction} onSort={onSort}>
                  GP practices
                </SortHeader>
                <SortHeader sortKey="gp_rate" active={sortKey} direction={direction} onSort={onSort}>
                  GP per 100,000
                </SortHeader>
                <th scope="col">Acute median</th>
                <SortHeader sortKey="beds" active={sortKey} direction={direction} onSort={onSort}>
                  Care-home beds
                </SortHeader>
                <SortHeader sortKey="bed_rate" active={sortKey} direction={direction} onSort={onSort}>
                  Beds per 1,000 aged 75+
                </SortHeader>
                <th scope="col">Acute median</th>
                <SortHeader sortKey="gp_delta" active={sortKey} direction={direction} onSort={onSort}>
                  GP vs peer
                </SortHeader>
                <SortHeader sortKey="bed_delta" active={sortKey} direction={direction} onSort={onSort}>
                  Beds vs peer
                </SortHeader>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.code}>
                  <th scope="row" className="capacity-name">
                    <Link to={`/trusts/${row.code}`}>{row.name}</Link>
                    <span className="mono">{row.code}</span>
                    <span className="capacity-insight">{row.insight}</span>
                  </th>
                  <td className="num" data-label="GP practices">
                    {formatNumber(row.gp_practices)}
                  </td>
                  <td className="num" data-label="GP per 100,000">
                    {value(row.gp_practices_per_100000)}
                  </td>
                  <td className="num" data-label="Acute GP median">
                    {value(row.gp_practices_peer_median)}
                  </td>
                  <td className="num" data-label="Care-home beds">
                    {formatNumber(row.care_home_beds)}
                  </td>
                  <td className="num" data-label="Beds per 1,000 aged 75+">
                    {value(row.care_home_beds_per_1000_75plus)}
                  </td>
                  <td className="num" data-label="Acute bed median">
                    {value(row.care_home_beds_peer_median)}
                  </td>
                  <td className="num" data-label="GP vs peer">
                    {delta(row.gp_practices_vs_peer)}
                  </td>
                  <td className="num" data-label="Beds vs peer">
                    {delta(row.care_home_beds_vs_peer)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="fine">
          The GP count is every active practice at a postcode inside the catchment. Registered GP
          list sizes are now shown on the GP list sizes page as sums for practices whose postcode
          falls in each core catchment; that sum is a registered list, not the resident population
          counted here. The care-home bed figure is the sum of published registered beds, not
          occupancy; each care home's registered beds are shown on its provider page.
        </p>
      </section>

      <CareHomeStaffingSection />

      <section className="capacity-sources" aria-label="Sources">
        <div className="chart-title">
          <h2 className="label">Source, fetch date and period for each count</h2>
          <span className="fine">One row per published input</span>
        </div>
        <div className="table-wrap" tabIndex={0}>
          <table className="results-table capacity-source-table">
            <thead>
              <tr>
                <th scope="col">Input</th>
                <th scope="col">What it supplies</th>
                <th scope="col">Period</th>
                <th scope="col">Fetched</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(data.meta.sources).map(([key, source]) => (
                <tr key={key}>
                  <th scope="row" className="name-cell">
                    <a href={source.page ?? source.url} target="_blank" rel="noreferrer">
                      {source.label}
                    </a>
                  </th>
                  <td>{source.field}</td>
                  <td>{source.period}</td>
                  <td>{source.fetched}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="fine">
          The postcode join is {formatNumber(gpJoin.matched)} of {formatNumber(gpJoin.total)} active
          GP practices, {formatNumber(careJoin.matched)} of {formatNumber(careJoin.total)} care
          homes and {formatNumber(communityJoin.matched)} of {formatNumber(communityJoin.total)}{' '}
          community sites. A provider that does not join to a core MSOA is not counted. The join
          can miss a new or non-standard postcode; it is not imputed.
        </p>
      </section>

      <section className="capacity-limits" aria-label="What cannot be computed">
        <div className="chart-title">
          <h2 className="label">What cannot be computed</h2>
          <span className="fine">Left out, not filled with a proxy</span>
        </div>
        <ul>
          {data.meta.limits.map((limit) => (
            <li key={limit}>{limit}</li>
          ))}
        </ul>
      </section>

      <p className="fine capacity-foot">
        Sources are licensed under the Open Government Licence v3.0. The counts are built in
        Python and shipped in the JSON. The browser sorts and displays them; it does not compute a
        count, rate or test.
      </p>
    </div>
  );
}

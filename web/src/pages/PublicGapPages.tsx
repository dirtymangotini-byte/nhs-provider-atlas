import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  fetchDspt,
  fetchGpListSizes,
  fetchMsoaImd,
  fetchRttWaits,
  fetchSiteOutcomes,
} from '../api/client';
import { CsvButton } from '../components/CsvButton';
import { CHART } from '../lib/chartColors';
import { formatNumber } from '../lib/format';
import './PublicGapPages.css';

function num(value: number | null | undefined, digits = 1): string {
  return value === null || value === undefined ? '—' : value.toFixed(digits);
}

function RevisionNote({ note }: { note?: string }) {
  if (!note) return null;
  return (
    <p className="fine gap-revision">
      <b>History and revisions.</b> {note}
    </p>
  );
}

const MAP_FILLS = ['#08306b', '#08519c', '#2171b5', '#4292c6', '#6baed6', '#9ecae1', '#c6dbef', '#deebf7', '#f0f0f0', '#fdd0a2'];

function MsoaCentroidMap({
  centroids,
  bounds,
  deciles,
}: {
  centroids: Record<string, [number, number]>;
  bounds: [number, number, number, number];
  deciles: Record<string, number>;
}) {
  const width = 700;
  const height = 760;
  const pad = 24;
  const [minX, minY, maxX, maxY] = bounds;
  const spanX = maxX - minX || 1;
  const spanY = maxY - minY || 1;
  const points = Object.entries(centroids).map(([code, [x, y]]) => ({
    code,
    x: pad + ((x - minX) / spanX) * (width - pad * 2),
    y: height - pad - ((y - minY) / spanY) * (height - pad * 2),
    decile: deciles[code] ?? 10,
  }));
  return (
    <div className="gap-map-wrap">
      <svg
        className="gap-map"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-labelledby="msoa-map-title msoa-map-desc"
      >
        <title id="msoa-map-title">Map of derived MSOA deprivation deciles in England</title>
        <desc id="msoa-map-desc">
          A point for each MSOA at its published ONS population-weighted centroid. Darker blue marks a
          more deprived decile (decile 1 is most deprived). The same figures are in the tables on this
          page; there is no base map or provider overlay.
        </desc>
        {points.map((point) => (
          <circle
            key={point.code}
            cx={point.x.toFixed(1)}
            cy={point.y.toFixed(1)}
            r={2.6}
            fill={MAP_FILLS[Math.min(9, Math.max(0, point.decile - 1))]}
            fillOpacity={0.85}
          />
        ))}
      </svg>
      <div className="gap-map-legend">
        <span className="label">Decile</span>
        <span className="fine">1 = most deprived</span>
        <span className="gap-map-scale" aria-hidden="true">
          {MAP_FILLS.slice(0, 9).map((fill, index) => (
            <i key={fill} style={{ background: fill }} title={`Decile ${index + 1}`} />
          ))}
          <i style={{ background: MAP_FILLS[9] }} title="Decile 10" />
        </span>
        <span className="fine">10 = least deprived</span>
      </div>
    </div>
  );
}

function Loading({ eyebrow, children }: { eyebrow: string; children: string }) {
  return (
    <div className="container page gap-page">
      <p className="eyebrow">{eyebrow}</p>
      <p className="lede">{children}</p>
    </div>
  );
}

function Failed({ eyebrow, title, next }: { eyebrow: string; title: string; next: string }) {
  return (
    <div className="container page gap-page">
      <p className="eyebrow">{eyebrow}</p>
      <h1 className="display">{title}</h1>
      <p className="lede">{next}</p>
    </div>
  );
}

export function WaitingTimesPage() {
  const { data, isPending, isError } = useQuery({
    queryKey: ['rtt-waits'],
    queryFn: fetchRttWaits,
    staleTime: Infinity,
    retry: false,
  });
  const [query, setQuery] = useState('');

  const chart = useMemo(() => (data ? data.national.slice(-60) : []), [data]);
  const recent = useMemo(() => (data ? data.national.slice(-13).reverse() : []), [data]);
  const providers = useMemo(() => {
    if (!data) return [];
    const needle = query.trim().toLowerCase();
    return data.providers.filter(
      (item) =>
        !needle ||
        item.name.toLowerCase().includes(needle) ||
        item.code.toLowerCase().includes(needle),
    );
  }, [data, query]);

  if (isPending) return <Loading eyebrow="Waiting times">Loading the RTT median series…</Loading>;
  if (isError || !data) {
    return (
      <Failed
        eyebrow="Waiting times"
        title="The RTT waiting file is not available."
        next="The atlas needs rtt.json for this page. Check the Downloads page or the source health page."
      />
    );
  }

  const latest = data.national[data.national.length - 1];
  const quality = data.quality;
  const providersWithLatest = data.providers.filter((item) => item.latest?.month === data.meta.counts.latest_month).length;

  return (
    <div className="container page gap-page">
      <header className="page-head">
        <p className="eyebrow">Waiting times · Referral to treatment</p>
        <h1 className="display">How long people wait: a series, not a snapshot.</h1>
        <p className="lede">
          The national median referral-to-treatment wait over time, the published 92nd percentile, and
          the median for each trust that publishes a monthly provider row. The latest month is{' '}
          {latest.month}.
        </p>
      </header>

      <section className="gap-stats" aria-label="Latest RTT summary">
        <div className="gap-stat">
          <b>{num(latest.median_weeks)} weeks</b>
          <span className="label">National median wait</span>
          <span className="fine">{latest.month} · NHS England RTT overview time series</span>
        </div>
        <div className="gap-stat">
          <b>{num(latest.p92_weeks)} weeks</b>
          <span className="label">National 92nd percentile</span>
          <span className="fine">{latest.month} · published estimate</span>
        </div>
        <div className="gap-stat">
          <b>{latest.within_18_pct === null ? '—' : `${(latest.within_18_pct * 100).toFixed(1)}%`}</b>
          <span className="label">Incomplete pathways within 18 weeks</span>
          <span className="fine">{latest.month} · published share</span>
        </div>
        <div className="gap-stat">
          <b>{quality.exact_duplicate_rate_pct?.toFixed(3) ?? '—'}%</b>
          <span className="label">Exact duplicate rate</span>
          <span className="fine">
            {formatNumber(quality.exact_duplicate_rows)} of {formatNumber(quality.rows)} rows
          </span>
        </div>
      </section>

      <section className="chart-block" aria-label="National median wait over time">
        <div className="chart-title">
          <h2 className="label">National median wait over time</h2>
          <span className="fine">
            {chart[0]?.month} to {chart[chart.length - 1]?.month} · weeks · source: NHS England RTT overview time series
          </span>
        </div>
        <div
          className="gap-chart"
          role="img"
          aria-label={`Line chart of the national median RTT wait in weeks from ${chart[0]?.month} to ${chart[chart.length - 1]?.month}. The latest published value is ${num(latest.median_weeks)} weeks. The same values are in the table and download below.`}
        >
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chart} margin={{ top: 8, right: 16, bottom: 8, left: 0 }}>
              <CartesianGrid stroke={CHART.axis} strokeOpacity={0.25} vertical={false} />
              <XAxis
                dataKey="month"
                tick={{ fontSize: 12, fill: CHART.ink }}
                tickLine={false}
                axisLine={false}
                minTickGap={36}
              />
              <YAxis
                width={36}
                tick={{ fontSize: 12, fill: CHART.ink }}
                tickLine={false}
                axisLine={false}
                tickFormatter={(value: number) => `${value}`}
              />
              <Tooltip />
              <Line
                type="monotone"
                dataKey="median_weeks"
                name="Median wait (weeks)"
                stroke={CHART.accent}
                strokeWidth={2}
                dot={false}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
        <p className="fine">
          The chart shows the most recent 60 months. The download holds all {data.national.length} monthly
          values from {data.meta.national_period}. Values are not recalculated by the atlas; they are
          copied from the published overview workbook.
        </p>
        <div className="csv-action">
          <CsvButton
            filename="rtt-national-median-series"
            headers={['Month', 'Median wait (weeks)', '92nd percentile (weeks)', 'Within 18 weeks', 'Within 18 weeks %']}
            rows={data.national.map((item) => [
              item.month,
              item.median_weeks,
              item.p92_weeks ?? '',
              item.within_18_weeks ?? '',
              item.within_18_pct === null ? '' : (item.within_18_pct * 100).toFixed(1),
            ])}
            meta={{
              source: 'NHS England RTT waiting times: overview time series including estimates for missing trusts',
              period: data.meta.national_period,
              note: data.meta.method.national_median,
            }}
          />
        </div>

        <div className="chart-title">
          <h2 className="label">Recent national months</h2>
          <span className="fine">Latest 12 months ending {latest.month}</span>
        </div>
        <div className="table-wrap" tabIndex={0}>
          <table className="results-table">
            <caption className="fine">
              National RTT incomplete pathways, source and period as published. Median and 92nd percentile in weeks.
            </caption>
            <thead>
              <tr>
                <th scope="col">Month</th>
                <th scope="col">Median wait (weeks)</th>
                <th scope="col">92nd percentile (weeks)</th>
                <th scope="col">Within 18 weeks</th>
                <th scope="col">Within 18 weeks %</th>
              </tr>
            </thead>
            <tbody>
              {recent.map((item) => (
                <tr key={item.month}>
                  <th scope="row">{item.month}</th>
                  <td className="num">{num(item.median_weeks)}</td>
                  <td className="num">{num(item.p92_weeks)}</td>
                  <td className="num">{item.within_18_weeks === null ? '—' : formatNumber(item.within_18_weeks)}</td>
                  <td className="num">
                    {item.within_18_pct === null ? '—' : `${(item.within_18_pct * 100).toFixed(1)}%`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="csv-action">
          <CsvButton
            filename="rtt-national-recent-months"
            headers={['Month', 'Median wait (weeks)', '92nd percentile (weeks)', 'Within 18 weeks', 'Within 18 weeks %']}
            rows={recent.map((item) => [
              item.month,
              item.median_weeks,
              item.p92_weeks ?? '',
              item.within_18_weeks ?? '',
              item.within_18_pct === null ? '' : (item.within_18_pct * 100).toFixed(1),
            ])}
            meta={{
              source: 'NHS England RTT waiting times: overview time series including estimates for missing trusts',
              period: recent[recent.length - 1]?.month ? `${recent[recent.length - 1].month} to ${recent[0].month}` : data.meta.national_period,
              note: 'Latest 12 months shown in the table; the full monthly series is in the download above.',
            }}
          />
        </div>
      </section>

      <section className="chart-block" aria-label="RTT duplicate rate">
        <div className="chart-title">
          <h2 className="label">RTT duplicate rate</h2>
          <span className="fine">{quality.period} full CSV extract · {formatNumber(quality.rows)} data rows</span>
        </div>
        <p className="gap-note">
          <b>Exact duplicate rows:</b> {formatNumber(quality.exact_duplicate_rows)} of{' '}
          {formatNumber(quality.rows)} rows ({quality.exact_duplicate_rate_pct?.toFixed(3) ?? '—'}%).{' '}
          <b>Rows sharing a natural key:</b> {formatNumber(quality.natural_key_duplicate_rows)} (
          {quality.natural_key_duplicate_rate_pct?.toFixed(3) ?? '—'}%). Both rates are the duplicate
          count divided by the {formatNumber(quality.rows)} data rows, excluding the header.
        </p>
        <p className="fine">
          <b>How it was computed.</b> {quality.method} The natural key fields are:{' '}
          {quality.natural_key_fields.join(', ')}. Source file: <span className="mono">{quality.file_name}</span>{' '}
          (SHA-256 <span className="mono">{quality.sha256}</span>).
        </p>
        <p className="fine">
          <b>Source check.</b> The national overview series gives {num(latest.median_weeks)} weeks median and{' '}
          {num(latest.p92_weeks)} weeks 92nd percentile for {latest.month}. The check requires the national
          overview, the latest trust workbook and the latest full CSV extract to cover the same month, and
          records that latest month with the extract. No value is extrapolated or filled in by the atlas.
        </p>
      </section>

      <section className="chart-block" aria-label="Trust median waits">
        <div className="chart-title">
          <h2 className="label">Trust median waits</h2>
          <span className="fine">
            {data.meta.trust_period} · {providersWithLatest} trusts with a {data.meta.counts.latest_month} row
          </span>
        </div>
        <p className="fine">
          Published median and 92nd percentile from the monthly Incomplete-Provider workbooks, Total
          treatment function row. The workbooks cover {data.providers.length} trusts across the{' '}
          {data.meta.revision?.trust_series_months ?? data.meta.trust_files.length} months;{' '}
          {data.meta.counts.trusts_without_latest_row} of them have no {data.meta.counts.latest_month} row.
          The national overview series includes NHS England estimates for missing trusts; the trust table
          shows only published rows. No England total is summed from trust medians.
        </p>
        <div className="gap-filters">
          <div className="gap-field">
            <label htmlFor="rtt-trust-search">Search trusts by name or code</label>
            <input
              id="rtt-trust-search"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="For example R0A or Manchester"
            />
          </div>
        </div>
        <p className="fine" role="status">
          Showing {providers.length} of {data.providers.length} trusts.
        </p>
        <div className="table-wrap gap-scroll" tabIndex={0}>
          <table className="results-table">
            <caption className="fine">
              Trust-level RTT incomplete pathways. Median and 92nd percentile are published values for the latest month the trust has.
            </caption>
            <thead>
              <tr>
                <th scope="col">Trust</th>
                <th scope="col">Provider type</th>
                <th scope="col">Latest month</th>
                <th scope="col">Median wait (weeks)</th>
                <th scope="col">92nd percentile (weeks)</th>
                <th scope="col">Peer median (weeks, same type)</th>
                <th scope="col">Peer trusts</th>
                <th scope="col">Waiting list</th>
                <th scope="col">Within 18 weeks %</th>
              </tr>
            </thead>
            <tbody>
              {providers.map((item) => (
                <tr key={item.code}>
                  <th scope="row" className="name-cell">
                    <Link to={`/trusts/${item.code}`}>{item.name}</Link>{' '}
                    <span className="mono fine">{item.code}</span>
                  </th>
                  <td>{item.provider_type_label ?? '—'}</td>
                  <td>{item.latest?.month ?? 'No published row'}</td>
                  <td className="num">{num(item.latest?.median_weeks)}</td>
                  <td className="num">{num(item.latest?.p92_weeks)}</td>
                  <td className="num">{num(item.peer_median_weeks)}</td>
                  <td className="num">{item.peer_trusts ?? '—'}</td>
                  <td className="num">
                    {item.latest?.waiting_list == null ? '—' : formatNumber(item.latest.waiting_list)}
                  </td>
                  <td className="num">
                    {item.latest?.within_18_pct == null ? '—' : `${item.latest.within_18_pct.toFixed(1)}%`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="csv-action">
          <CsvButton
            filename="rtt-trust-median-waits"
            headers={['Trust code', 'Trust', 'Provider type', 'Latest month', 'Median wait (weeks)', '92nd percentile (weeks)', 'Peer median (weeks, same type)', 'Peer trusts', 'Waiting list', 'Within 18 weeks %']}
            rows={providers.map((item) => [
              item.code,
              item.name,
              item.provider_type_label ?? '',
              item.latest?.month ?? '',
              item.latest?.median_weeks ?? '',
              item.latest?.p92_weeks ?? '',
              item.peer_median_weeks ?? '',
              item.peer_trusts ?? '',
              item.latest?.waiting_list ?? '',
              item.latest?.within_18_pct ?? '',
            ])}
            meta={{
              source: data.meta.source,
              period: `${data.meta.trust_period}; latest published row for each trust`,
              note: `${data.meta.method.peer_median ?? ''} ${data.meta.method.missing_trusts ?? ''}`.trim(),
            }}
          />
        </div>
        <p className="fine">
          <b>Peer and area context.</b> {data.meta.method.peer_median} {data.meta.method.rollups} Trusts are not
          ranked; peer and area rows are context, not an England figure.
        </p>
      </section>

      <section className="chart-block" aria-label="RTT ICB and region rollups">
        <div className="chart-title">
          <h2 className="label">ICB and region rollups</h2>
          <span className="fine">Atlas calculation · median of latest published trust medians · not official ICB statistics</span>
        </div>
        <p className="fine">{data.meta.method.rollups}</p>
        <div className="table-wrap gap-scroll" tabIndex={0}>
          <table className="results-table">
            <caption className="fine">
              Median of latest published trust median waits, grouped by the trust&apos;s atlas ICB or region.
              Groups with no published trust value show a dash.
            </caption>
            <thead>
              <tr>
                <th scope="col">Area type</th>
                <th scope="col">Area</th>
                <th scope="col">Trusts in atlas</th>
                <th scope="col">Trusts with latest value</th>
                <th scope="col">Median of trust medians (weeks)</th>
              </tr>
            </thead>
            <tbody>
              {([
                { label: 'ICB', rows: data.rollups?.icb ?? [] },
                { label: 'Region', rows: data.rollups?.region ?? [] },
              ] as const).flatMap(({ label, rows }) =>
                rows.map((row) => (
                  <tr key={`${label}-${row.area_code}`}>
                    <td>{label}</td>
                    <th scope="row" className="name-cell">{row.area}</th>
                    <td className="num">{formatNumber(row.trusts_total)}</td>
                    <td className="num">{formatNumber(row.trusts_with_value)}</td>
                    <td className="num">{num(row.median)}</td>
                  </tr>
                )),
              )}
            </tbody>
          </table>
        </div>
        <div className="csv-action">
          <CsvButton
            filename="rtt-icb-region-rollups"
            headers={['Area type', 'Area code', 'Area', 'Trusts in atlas', 'Trusts with latest value', 'Median of trust medians (weeks)']}
            rows={([
              { label: 'ICB', rows: data.rollups?.icb ?? [] },
              { label: 'Region', rows: data.rollups?.region ?? [] },
            ] as const).flatMap(({ label, rows }) =>
              rows.map((row) => [label, row.area_code, row.area, row.trusts_total, row.trusts_with_value, row.median ?? '']),
            )}
            meta={{
              source: 'Atlas calculation from NHS England RTT trust median workbooks',
              period: data.meta.trust_period,
              note: data.meta.method.rollups,
            }}
          />
        </div>
      </section>

      <section className="coverage-catchment" aria-label="RTT sources">
        <h2 className="label">Source and period</h2>
        <ul className="gap-source-list fine">
          <li>
            <a href={data.meta.source_page} target="_blank" rel="noreferrer">
              NHS England, Referral to Treatment (RTT) waiting times
            </a>{' '}
            · national period {data.meta.national_period} · trust period {data.meta.trust_period} · fetched{' '}
            {data.meta.fetched} · {data.meta.licence}.
          </li>
          <li>
            National overview workbook:{' '}
            {data.meta.national_file.url ? (
              <a href={data.meta.national_file.url} target="_blank" rel="noreferrer">
                {data.meta.national_file.file_name}
              </a>
            ) : (
              data.meta.national_file.file_name
            )}{' '}
            · SHA-256 <span className="mono">{data.meta.national_file.sha256}</span>.
          </li>
          <li>
            Trust workbooks: {data.meta.trust_files.length} monthly Incomplete-Provider files,{' '}
            {data.meta.trust_period}; latest file URL:{' '}
            {data.meta.trust_files[data.meta.trust_files.length - 1]?.url ? (
              <a
                href={data.meta.trust_files[data.meta.trust_files.length - 1].url ?? ''}
                target="_blank"
                rel="noreferrer"
              >
                {data.meta.trust_files[data.meta.trust_files.length - 1].file_name}
              </a>
            ) : (
              data.meta.trust_files[data.meta.trust_files.length - 1]?.file_name
            )}
            . Each file checksum is recorded in the atlas data.
          </li>
          <li>
            Duplicate check source: {quality.source},{' '}
            <span className="mono">{quality.file_name}</span> (SHA-256 <span className="mono">{quality.sha256}</span>).
          </li>
        </ul>
        <p className="fine">
          Median waits are estimates from aggregate waiting-time bands, as in the official RTT user
          guidance. The national series includes estimates for missing trusts; a trust median is not a
          count of patients and should not be averaged into a new England figure. See the{' '}
          <Link to="/workforce">workforce page</Link> for why a waiting list is not activity.
        </p>
        <RevisionNote note={data.meta.revision?.note} />
      </section>
    </div>
  );
}

export function SiteOutcomesPage() {
  const [params] = useSearchParams();
  const { data, isPending, isError } = useQuery({
    queryKey: ['site-outcomes'],
    queryFn: fetchSiteOutcomes,
    staleTime: Infinity,
    retry: false,
  });
  const [query, setQuery] = useState(() => params.get('trust') ?? '');
  const [band, setBand] = useState('all');

  const rows = useMemo(() => {
    if (!data) return [];
    const needle = query.trim().toLowerCase();
    return data.sites.filter((site) => {
      if (band === 'suppressed' && site.shmi !== null) return false;
      if (band !== 'all' && band !== 'suppressed' && String(site.banding) !== band) return false;
      if (!needle) return true;
      return [
        site.site_name,
        site.site_code,
        site.provider_name,
        site.provider_code,
        site.postcode,
        site.banding_label ?? '',
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(needle);
    });
  }, [data, query, band]);

  if (isPending) return <Loading eyebrow="Site outcomes">Loading SHMI site-level outcomes…</Loading>;
  if (isError || !data) {
    return (
      <Failed
        eyebrow="Site outcomes"
        title="The site-level outcome file is not available."
        next="The atlas needs site-outcomes.json for this page. Check the Downloads page or the source health page."
      />
    );
  }

  const counts = data.meta.counts;
  return (
    <div className="container page gap-page">
      <header className="page-head">
        <p className="eyebrow">Site outcomes · SHMI</p>
        <h1 className="display">Hospital site outcomes, where NHS England publishes them.</h1>
        <p className="lede">
          Summary Hospital-level Mortality Indicator (SHMI) at provider-site level for {data.meta.period}.
          This extract has {formatNumber(counts.sites)} sites across {formatNumber(counts.provider_codes)} NHS
          providers; {formatNumber(counts.with_shmi)} have a published SHMI value and{' '}
          {formatNumber(counts.suppressed)} are marked not published in the source.
        </p>
      </header>

      <section className="gap-stats" aria-label="SHMI site summary">
        <div className="gap-stat">
          <b>{formatNumber(counts.sites)}</b>
          <span className="label">Site rows</span>
          <span className="fine">{data.meta.period}</span>
        </div>
        <div className="gap-stat">
          <b>{formatNumber(counts.with_shmi)}</b>
          <span className="label">Sites with a SHMI value</span>
          <span className="fine">Published ratio and banding</span>
        </div>
        <div className="gap-stat">
          <b>{formatNumber(counts.suppressed)}</b>
          <span className="label">Not published (suppressed)</span>
          <span className="fine">Marked ‘*’ in the source, not zero</span>
        </div>
        <div className="gap-stat">
          <b>{formatNumber(counts.higher_than_expected)}</b>
          <span className="label">Higher than expected</span>
          <span className="fine">Band 1 · {formatNumber(counts.as_expected)} as expected · {formatNumber(counts.lower_than_expected)} lower</span>
        </div>
      </section>

      <p className="gap-note">
        <b>What SHMI means.</b> {data.meta.method} A band of 1 is higher than expected, 2 is as expected
        and 3 is lower than expected. A value marked <span className="mono">*</span> is not published in
        the source; the atlas shows ‘Not published’ and never treats it as zero. SHMI is a statistical
        indicator, not a judgement about the quality of care at a site.
      </p>

      <div className="gap-filters">
        <div className="gap-field">
          <label htmlFor="shmi-search">Search sites, trusts, codes or postcodes</label>
          <input
            id="shmi-search"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="For example R0A, Manchester or BD20"
          />
        </div>
        <div className="gap-field">
          <label htmlFor="shmi-band">Banding</label>
          <select id="shmi-band" value={band} onChange={(event) => setBand(event.target.value)}>
            <option value="all">All sites</option>
            <option value="1">Higher than expected (band 1)</option>
            <option value="2">As expected (band 2)</option>
            <option value="3">Lower than expected (band 3)</option>
            <option value="suppressed">Not published (suppressed)</option>
          </select>
        </div>
      </div>
      <p className="fine" role="status">
        Showing {formatNumber(rows.length)} of {formatNumber(data.sites.length)} sites.
      </p>

      <div className="table-wrap gap-scroll" tabIndex={0}>
        <table className="results-table">
          <caption className="fine">
            Site-level SHMI, {data.meta.period}, published {data.meta.published}. Suppressed values are shown as ‘Not published’.
          </caption>
          <thead>
            <tr>
              <th scope="col">Site</th>
              <th scope="col">Trust</th>
              <th scope="col">SHMI</th>
              <th scope="col">Band</th>
              <th scope="col">Spells</th>
              <th scope="col">Observed / expected</th>
              <th scope="col">Postcode</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((site) => (
              <tr key={`${site.site_code}-${site.provider_code}`}>
                <th scope="row" className="name-cell">
                  {site.provider_id ? (
                    <Link to={`/providers/${site.provider_id}`}>{site.site_name ?? 'Unnamed site'}</Link>
                  ) : (
                    site.site_name ?? 'Unnamed site'
                  )}{' '}
                  <span className="mono fine">{site.site_code}</span>
                </th>
                <td>
                  {site.provider_code ? (
                    <Link to={`/trusts/${site.provider_code}`}>{site.provider_name ?? site.provider_code}</Link>
                  ) : (
                    site.provider_name ?? '—'
                  )}
                </td>
                <td className="num">{site.shmi === null ? 'Not published' : site.shmi.toFixed(4)}</td>
                <td>{site.banding_label ?? 'Not published'}</td>
                <td className="num">{site.spells === null ? '—' : formatNumber(site.spells)}</td>
                <td className="num">
                  {site.observed === null && site.expected === null
                    ? '—'
                    : `${site.observed ?? '—'} / ${site.expected ?? '—'}`}
                </td>
                <td className="mono">{site.postcode ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="csv-action">
        <CsvButton
          filename="shmi-site-outcomes"
          headers={['Site code', 'Site name', 'Provider code', 'Provider name', 'SHMI', 'Banding', 'Spells', 'Observed', 'Expected', 'Site type', 'Postcode']}
          rows={data.sites.map((site) => [
            site.site_code ?? '',
            site.site_name ?? '',
            site.provider_code ?? '',
            site.provider_name ?? '',
            site.shmi ?? '',
            site.banding_label ?? '',
            site.spells ?? '',
            site.observed ?? '',
            site.expected ?? '',
            site.site_type ?? '',
            site.postcode ?? '',
          ])}
          meta={{
            source: data.meta.source,
            period: data.meta.period,
            note: data.meta.suppressed_note,
          }}
        />
      </div>

      <section className="coverage-catchment" aria-label="SHMI source">
        <h2 className="label">Source and period</h2>
        <p className="fine">
          <a href={data.meta.source_page} target="_blank" rel="noreferrer">
            {data.meta.source}
          </a>{' '}
          · period {data.meta.period} · published {data.meta.published} · fetched {data.meta.fetched} ·{' '}
          {data.meta.licence}.{' '}
          <a href={data.meta.file_url} target="_blank" rel="noreferrer">
            Site-level CSV
          </a>
          .
        </p>
        <p className="fine">
          Sightlines: {formatNumber(counts.sites_matched_to_atlas_provider)} site rows match a provider in the
          atlas directory by ODS site code. Sites without a match stay in the table and are not linked to
          a provider page. Source file SHA-256: <span className="mono">{data.meta.sha256}</span>.
        </p>
        <RevisionNote note={data.meta.revision?.note} />
      </section>
    </div>
  );
}

export function GpListSizesPage() {
  const { data, isPending, isError } = useQuery({
    queryKey: ['gp-list-sizes'],
    queryFn: fetchGpListSizes,
    staleTime: Infinity,
    retry: false,
  });
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(50);

  const practices = useMemo(() => {
    if (!data) return [];
    const needle = query.trim().toLowerCase();
    return data.practices.filter(
      (item) =>
        !needle ||
        item.name.toLowerCase().includes(needle) ||
        item.code.toLowerCase().includes(needle) ||
        item.postcode.toLowerCase().includes(needle) ||
        (item.trust_name ?? '').toLowerCase().includes(needle),
    );
  }, [data, query]);

  if (isPending) return <Loading eyebrow="GP registered lists">Loading GP list sizes…</Loading>;
  if (isError || !data) {
    return (
      <Failed
        eyebrow="GP registered lists"
        title="The GP list file is not available."
        next="The atlas needs gp-list-sizes.json for this page. Check the Downloads page or the source health page."
      />
    );
  }

  const summary = data.meta.summary;
  const visible = practices.slice(0, limit);
  return (
    <div className="container page gap-page">
      <header className="page-head">
        <p className="eyebrow">GP registered lists · December 2026</p>
        <h1 className="display">Registered patients at each GP practice, and the core catchment it falls in.</h1>
        <p className="lede">
          {formatNumber(summary.list_size_total)} patients are registered across{' '}
          {formatNumber(summary.practices)} GP practices in the December 2026 publication. This is a count
          of patients registered at each practice, not the resident population of an area.
        </p>
      </header>

      <section className="gap-stats" aria-label="GP list summary">
        <div className="gap-stat">
          <b>{formatNumber(summary.practices)}</b>
          <span className="label">GP practices</span>
          <span className="fine">Snapshot {data.meta.extract_date}</span>
        </div>
        <div className="gap-stat">
          <b>{formatNumber(summary.list_size_total)}</b>
          <span className="label">Registered patients</span>
          <span className="fine">Sum of published practice lists</span>
        </div>
        <div className="gap-stat">
          <b>{formatNumber(summary.practices_in_core_catchment)}</b>
          <span className="label">Practices in a core catchment</span>
          <span className="fine">{formatNumber(summary.list_size_in_core_catchment)} registered patients</span>
        </div>
        <div className="gap-stat">
          <b>{formatNumber(summary.trust_catchments)}</b>
          <span className="label">Trust core catchments</span>
          <span className="fine">OHID 2026 catchment membership</span>
        </div>
      </section>

      <p className="gap-note">
        <b>Read this as a registered list, not a resident count.</b> {data.meta.caveat} The source file has
        one row per practice with sex and age both set to ALL, so the published number is the total list.
      </p>
      <RevisionNote note={data.meta.revision?.note} />

      <section className="chart-block" aria-label="GP list size by catchment">
        <div className="chart-title">
          <h2 className="label">Registered list size by core catchment</h2>
          <span className="fine">
            {formatNumber(summary.trust_catchments)} trusts · practices whose postcode falls in the trust&apos;s core MSOAs
          </span>
        </div>
        <p className="fine">
          For each trust, this sums the registered lists of practices whose practice postcode sits inside
          an MSOA assigned to that trust&apos;s core catchment. It is not a count of residents. The resident
          population is the OHID core-catchment population used in the capacity page for the same trust;
          the per-1,000 figure is rough context only, not an official rate.
        </p>
        <div className="table-wrap gap-scroll" tabIndex={0}>
          <table className="results-table">
            <caption className="fine">
              Registered GP list sizes summed by core catchment, December 2026. Practice postcodes are joined to MSOA 2021 via the ONS lookup.
            </caption>
            <thead>
              <tr>
                <th scope="col">Trust</th>
                <th scope="col">GP practices in core catchment</th>
                <th scope="col">Registered patients</th>
                <th scope="col">Resident population (core catchment)</th>
                <th scope="col">Registered list per 1,000 residents (context)</th>
                <th scope="col">Share of all registered lists</th>
              </tr>
            </thead>
            <tbody>
              {data.catchments.map((row) => (
                <tr key={row.trust_code}>
                  <th scope="row" className="name-cell">
                    <Link to={`/trusts/${row.trust_code}`}>{row.trust_name}</Link>{' '}
                    <span className="mono fine">{row.trust_code}</span>
                  </th>
                  <td className="num">{formatNumber(row.practices)}</td>
                  <td className="num">{formatNumber(row.list_size)}</td>
                  <td className="num">{row.resident_population == null ? '—' : formatNumber(row.resident_population)}</td>
                  <td className="num">{row.list_per_1000_residents == null ? '—' : formatNumber(row.list_per_1000_residents)}</td>
                  <td className="num">
                    {summary.list_size_total
                      ? `${((row.list_size / summary.list_size_total) * 100).toFixed(2)}%`
                      : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="csv-action">
          <CsvButton
            filename="gp-list-size-by-core-catchment"
            headers={['Trust code', 'Trust', 'GP practices in core catchment', 'Registered patients', 'Resident population (core catchment)', 'Registered list per 1,000 residents (context)', 'Share of all registered lists']}
            rows={data.catchments.map((row) => [
              row.trust_code,
              row.trust_name,
              row.practices,
              row.list_size,
              row.resident_population ?? '',
              row.list_per_1000_residents ?? '',
              summary.list_size_total ? `${((row.list_size / summary.list_size_total) * 100).toFixed(2)}%` : '',
            ])}
            meta={{
              source: data.meta.source,
              period: `${data.meta.extract_date} snapshot; published ${data.meta.publication}`,
              note: `${data.meta.caveat} ${data.meta.resident_population_note ?? ''}`.trim(),
            }}
          />
        </div>
      </section>

      <section className="chart-block" aria-label="GP list ICB and region rollups">
        <div className="chart-title">
          <h2 className="label">ICB and region rollups</h2>
          <span className="fine">Atlas sums of core-catchment registered lists · not a resident count or official rate</span>
        </div>
        <p className="fine">
          {data.meta.resident_population_note} These sums add registered lists and core-catchment resident
          populations for trusts in the same atlas ICB or region. They are context only and are not official
          ICB or regional population figures.
        </p>
        <div className="table-wrap gap-scroll" tabIndex={0}>
          <table className="results-table">
            <caption className="fine">
              Registered patients and resident population summed across trust core catchments by atlas ICB and region, December 2026.
            </caption>
            <thead>
              <tr>
                <th scope="col">Area type</th>
                <th scope="col">Area</th>
                <th scope="col">Trusts with catchment</th>
                <th scope="col">GP practices</th>
                <th scope="col">Registered patients</th>
                <th scope="col">Resident population</th>
                <th scope="col">List per 1,000 residents (context)</th>
              </tr>
            </thead>
            <tbody>
              {([
                { label: 'ICB', rows: data.rollups?.icb ?? [] },
                { label: 'Region', rows: data.rollups?.region ?? [] },
              ] as const).flatMap(({ label, rows }) =>
                rows.map((row) => (
                  <tr key={`${label}-${row.area_code}`}>
                    <td>{label}</td>
                    <th scope="row" className="name-cell">{row.area}</th>
                    <td className="num">{formatNumber(row.trusts_with_catchment)}</td>
                    <td className="num">{formatNumber(row.practices)}</td>
                    <td className="num">{formatNumber(row.list_size)}</td>
                    <td className="num">{row.resident_population ? formatNumber(row.resident_population) : '—'}</td>
                    <td className="num">{row.list_per_1000_residents == null ? '—' : formatNumber(row.list_per_1000_residents)}</td>
                  </tr>
                )),
              )}
            </tbody>
          </table>
        </div>
        <div className="csv-action">
          <CsvButton
            filename="gp-list-icb-region-rollups"
            headers={['Area type', 'Area code', 'Area', 'Trusts with catchment', 'GP practices', 'Registered patients', 'Resident population', 'List per 1,000 residents (context)']}
            rows={([
              { label: 'ICB', rows: data.rollups?.icb ?? [] },
              { label: 'Region', rows: data.rollups?.region ?? [] },
            ] as const).flatMap(({ label, rows }) =>
              rows.map((row) => [
                label,
                row.area_code,
                row.area,
                row.trusts_with_catchment,
                row.practices,
                row.list_size,
                row.resident_population || '',
                row.list_per_1000_residents ?? '',
              ]),
            )}
            meta={{
              source: 'Atlas calculation from NHS England GP registered lists and OHID core-catchment populations',
              period: `${data.meta.extract_date} snapshot`,
              note: data.meta.resident_population_note,
            }}
          />
        </div>
      </section>

      <section className="chart-block" aria-label="GP practice list sizes">
        <div className="chart-title">
          <h2 className="label">Every GP practice</h2>
          <span className="fine">
            {formatNumber(summary.practices)} practices · {formatNumber(summary.practices_with_msoa)} with an MSOA match
          </span>
        </div>
        <div className="gap-filters">
          <div className="gap-field">
            <label htmlFor="gp-list-search">Search practices by name, code, postcode or trust</label>
            <input
              id="gp-list-search"
              type="search"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setLimit(50);
              }}
              placeholder="For example A81001 or TS18"
            />
          </div>
        </div>
        <p className="fine" role="status">
          Showing {formatNumber(visible.length)} of {formatNumber(practices.length)} matching practices
          ({formatNumber(summary.practices)} in the file).
        </p>
        <div className="table-wrap gap-scroll" tabIndex={0}>
          <table className="results-table">
            <caption className="fine">
              Registered list size at each GP practice, December 2026, with MSOA and core-catchment trust where the postcode joins.
            </caption>
            <thead>
              <tr>
                <th scope="col">Practice</th>
                <th scope="col">Postcode</th>
                <th scope="col">Registered patients</th>
                <th scope="col">MSOA 2021</th>
                <th scope="col">Core catchment trust</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((item) => (
                <tr key={item.code}>
                  <th scope="row" className="name-cell">
                    {item.name} <span className="mono fine">{item.code}</span>
                  </th>
                  <td className="mono">{item.postcode || '—'}</td>
                  <td className="num">{formatNumber(item.list_size)}</td>
                  <td className="mono">{item.msoa ?? 'No MSOA match'}</td>
                  <td>
                    {item.trust_code ? (
                      <Link to={`/trusts/${item.trust_code}`}>{item.trust_name ?? item.trust_code}</Link>
                    ) : (
                      <span className="gap-muted">Outside every core catchment</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {visible.length < practices.length && (
          <p>
            <button type="button" className="gap-button" onClick={() => setLimit((value) => value + 50)}>
              Show 50 more practices
            </button>
          </p>
        )}
        <div className="csv-action">
          <CsvButton
            filename="gp-practice-list-sizes-matching"
            headers={['Practice code', 'Practice name', 'Postcode', 'Registered patients', 'MSOA 2021', 'Core catchment trust code', 'Core catchment trust']}
            rows={practices.map((item) => [
              item.code,
              item.name,
              item.postcode,
              item.list_size,
              item.msoa ?? '',
              item.trust_code ?? '',
              item.trust_name ?? '',
            ])}
            meta={{
              source: data.meta.source,
              period: `${data.meta.extract_date} snapshot; published ${data.meta.publication}`,
              note: `${practices.length} matching practices. ${data.meta.caveat}`,
            }}
          />
        </div>
        <p className="fine">
          {formatNumber(summary.practices_not_in_core_catchment)} practices lie outside every selected core
          catchment. Practices with no MSOA match are shown as ‘No MSOA match’ rather than given a
          catchment. Source: <a href={data.meta.source_page} target="_blank" rel="noreferrer">{data.meta.source}</a>{' '}
          · snapshot {data.meta.extract_date} · published {data.meta.publication} · fetched {data.meta.fetched} ·{' '}
          {data.meta.licence}.
        </p>
        <RevisionNote note={data.meta.revision?.note} />
      </section>
    </div>
  );
}

export function DeprivationPage() {
  const { data, isPending, isError } = useQuery({
    queryKey: ['msoa-imd'],
    queryFn: fetchMsoaImd,
    staleTime: Infinity,
    retry: false,
  });
  const [query, setQuery] = useState('');

  const rows = useMemo(() => {
    if (!data) return [];
    const needle = query.trim().toLowerCase();
    const filtered = needle
      ? data.msoas.filter(
          (item) => item.name.toLowerCase().includes(needle) || item.code.toLowerCase().includes(needle),
        )
      : data.msoas;
    return filtered.slice(0, 100);
  }, [data, query]);

  if (isPending) return <Loading eyebrow="Deprivation">Loading the derived MSOA IMD table…</Loading>;
  if (isError || !data) {
    return (
      <Failed
        eyebrow="Deprivation"
        title="The MSOA deprivation file is not available."
        next="The atlas needs msoa-imd.json for this page. Check the Downloads page or the source health page."
      />
    );
  }

  const summary = data.meta.summary;
  const joinedShare = summary.providers_total
    ? ((summary.providers_with_imd / summary.providers_total) * 100).toFixed(1)
    : '0';
  const defaultTop = data.msoas.slice(0, 10);
  const tableRows = query.trim() ? rows : data.msoas.slice(0, 100);
  const totalMatches = query.trim()
    ? data.msoas.filter((item) => {
        const needle = query.trim().toLowerCase();
        return item.name.toLowerCase().includes(needle) || item.code.toLowerCase().includes(needle);
      }).length
    : data.msoas.length;
  const centroids = data.centroids ?? {};
  const bounds = data.meta.map_bounds;
  const deciles = Object.fromEntries(data.msoas.map((item) => [item.code, item.decile]));

  return (
    <div className="container page gap-page">
      <header className="page-head">
        <p className="eyebrow">Deprivation · MSOA 2021 · IoD 2025</p>
        <h1 className="display">Deprivation at MSOA level, joined to provider postcodes.</h1>
        <p className="lede">
          A derived MSOA 2021 table built from the published English Indices of Deprivation 2025 LSOA
          scores and population denominators. Provider postcodes are joined to MSOA 2021 through the ONS
          postcode lookup, so each matched provider page shows its MSOA score, rank and decile.
        </p>
      </header>

      <section className="gap-stats" aria-label="MSOA IMD summary">
        <div className="gap-stat">
          <b>{formatNumber(summary.msoa_count)}</b>
          <span className="label">MSOAs in the derived table</span>
          <span className="fine">{formatNumber(summary.lsoa_mapped)} LSOAs aggregated</span>
        </div>
        <div className="gap-stat">
          <b>{formatNumber(summary.providers_with_imd)}</b>
          <span className="label">Providers joined to IMD</span>
          <span className="fine">{joinedShare}% of {formatNumber(summary.providers_total)} records</span>
        </div>
        <div className="gap-stat">
          <b>{formatNumber(summary.providers_without_imd)}</b>
          <span className="label">Providers with no IMD join</span>
          <span className="fine">Outside England or no MSOA in the lookup</span>
        </div>
        <div className="gap-stat">
          <b>{formatNumber(summary.providers_with_postcode)}</b>
          <span className="label">Providers with a postcode</span>
          <span className="fine">All {formatNumber(summary.providers_total)} full-directory records</span>
        </div>
      </section>

      <p className="gap-note">
        <b>This is a derived MSOA figure, not an official MSOA release.</b> {data.meta.caveat}
      </p>

      <section className="chart-block" aria-label="MSOA deprivation map">
        <div className="chart-title">
          <h2 className="label">Where the most deprived MSOAs are</h2>
          <span className="fine">
            {formatNumber(Object.keys(centroids).length)} MSOAs · ONS population-weighted centroids · not a base map
          </span>
        </div>
        {bounds && Object.keys(centroids).length > 0 ? (
          <>
            <MsoaCentroidMap centroids={centroids} bounds={bounds} deciles={deciles} />
            <p className="fine">
              Each point is an MSOA at its ONS population-weighted centroid; darker blue marks a more
              deprived decile. Points are not provider locations and the map is not a boundary map. It is a
              visual aid: the score is a derived area measure, not a judgement about the people who live
              there. {data.meta.centroid_note}
            </p>
            <p className="fine">
              Centroid source:{' '}
              <a href={data.meta.centroid_url} target="_blank" rel="noreferrer">
                {data.meta.centroid_source}
              </a>{' '}
              · OGL v3.0 · SHA-256 <span className="mono">{String((data.meta as Record<string, unknown>).centroid_sha256 ?? '')}</span>.
            </p>
          </>
        ) : (
          <p className="fine">
            Centroid coordinates are not held in this build, so the map is not drawn. The tables below
            still show every MSOA.
          </p>
        )}
      </section>

      <section className="chart-block" aria-label="MSOA deprivation method">
        <div className="chart-title">
          <h2 className="label">How the MSOA score is built</h2>
          <span className="fine">Population-weighted LSOA aggregation · OGL v3.0</span>
        </div>
        <p>{data.meta.method}</p>
        <ul className="gap-source-list fine">
          <li>
            <a href={data.meta.source_page} target="_blank" rel="noreferrer">
              MHCLG, English Indices of Deprivation 2025
            </a>{' '}
            · File 7 CSV · published {data.meta.published} · fetched {data.meta.fetched} ·{' '}
            {data.meta.licence}.
          </li>
          <li>
            <a href={data.meta.lookup_url} target="_blank" rel="noreferrer">
              ONS Postcode Directory postcode to MSOA 2021 best-fit lookup
            </a>{' '}
            · November 2026 · used to map LSOAs and provider postcodes to MSOA 2021.
          </li>
        </ul>
        <p className="fine">
          Source file SHA-256: <span className="mono">{data.meta.sha256}</span>. Lookup file SHA-256:{' '}
          <span className="mono">{data.meta.lookup_sha256}</span>.
        </p>

        <div className="chart-title">
          <h2 className="label">Ten most deprived MSOAs in the derived table</h2>
          <span className="fine">Rank 1 = most deprived · 1 is not a score of people or care</span>
        </div>
        <div className="table-wrap" tabIndex={0}>
          <table className="results-table">
            <caption className="fine">Derived MSOA IMD 2025 scores. Scores are population-weighted averages of published LSOA IMD scores.</caption>
            <thead>
              <tr>
                <th scope="col">MSOA</th>
                <th scope="col">IMD score (derived)</th>
                <th scope="col">Rank</th>
                <th scope="col">Decile</th>
                <th scope="col">Population</th>
              </tr>
            </thead>
            <tbody>
              {defaultTop.map((item) => (
                <tr key={item.code}>
                  <th scope="row" className="name-cell">
                    {item.name} <span className="mono fine">{item.code}</span>
                  </th>
                  <td className="num">{item.score.toFixed(3)}</td>
                  <td className="num">{formatNumber(item.rank)}</td>
                  <td className="num">{item.decile}</td>
                  <td className="num">{formatNumber(item.population)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="csv-action">
          <CsvButton
            filename="msoa-imd-2025-top-ten-derived"
            headers={['MSOA 2021 code', 'MSOA name', 'IMD score (derived)', 'Rank', 'Decile', 'Population']}
            rows={defaultTop.map((item) => [
              item.code,
              item.name,
              item.score.toFixed(3),
              item.rank,
              item.decile,
              item.population,
            ])}
            meta={{
              source: data.meta.source,
              period: data.meta.period,
              note: `${data.meta.caveat} Rank is the derived table rank, not a ranking of people or provider quality.`,
            }}
          />
        </div>
      </section>

      <section className="chart-block" aria-label="All MSOAs">
        <div className="chart-title">
          <h2 className="label">Search all MSOAs</h2>
          <span className="fine">
            {formatNumber(summary.msoa_count)} MSOAs · showing up to 100 at a time
          </span>
        </div>
        <div className="gap-filters">
          <div className="gap-field">
            <label htmlFor="msoa-search">Search MSOAs by code or name</label>
            <input
              id="msoa-search"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="For example Manchester or E02001039"
            />
          </div>
        </div>
        <p className="fine" role="status">
          {query.trim()
            ? `Showing ${formatNumber(tableRows.length)} of ${formatNumber(totalMatches)} matching MSOAs.`
            : `Showing the 100 most deprived MSOAs of ${formatNumber(data.msoas.length)}. Search to find any MSOA.`}
        </p>
        <div className="table-wrap gap-scroll" tabIndex={0}>
          <table className="results-table">
            <caption className="fine">
              Derived MSOA 2021 IMD 2025 table. Decile 1 is the most deprived 10% of MSOAs; rank 1 is most deprived.
            </caption>
            <thead>
              <tr>
                <th scope="col">MSOA</th>
                <th scope="col">IMD score (derived)</th>
                <th scope="col">Rank</th>
                <th scope="col">Decile</th>
                <th scope="col">Population</th>
                <th scope="col">LSOAs</th>
              </tr>
            </thead>
            <tbody>
              {tableRows.map((item) => (
                <tr key={item.code}>
                  <th scope="row" className="name-cell">
                    {item.name} <span className="mono fine">{item.code}</span>
                  </th>
                  <td className="num">{item.score.toFixed(3)}</td>
                  <td className="num">{formatNumber(item.rank)}</td>
                  <td className="num">{item.decile}</td>
                  <td className="num">{formatNumber(item.population)}</td>
                  <td className="num">{item.lsoa_count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="csv-action">
          <CsvButton
            filename="msoa-imd-2025-derived"
            headers={['MSOA 2021 code', 'MSOA name', 'IMD score (derived)', 'Rank', 'Decile', 'Population', 'LSOAs']}
            rows={data.msoas.map((item) => [
              item.code,
              item.name,
              item.score.toFixed(3),
              item.rank,
              item.decile,
              item.population,
              item.lsoa_count,
            ])}
            meta={{
              source: data.meta.source,
              period: data.meta.period,
              note: data.meta.caveat,
            }}
          />
        </div>
        <p className="fine">
          {formatNumber(summary.providers_with_imd)} provider records have an MSOA and IMD match. The
          remaining {formatNumber(summary.providers_without_imd)} have a postcode but no England MSOA
          match, for example because the postcode is outside England or is not in the ONS lookup. A
          provider with no match shows “No MSOA match”; no score is inferred. Every provider still has
          its postcode: {formatNumber(summary.providers_with_postcode)} of{' '}
          {formatNumber(summary.providers_total)}. See the <Link to="/coverage">Coverage page</Link> for
          the full postcode and rating counts.
        </p>
        <RevisionNote note={data.meta.revision?.note} />
      </section>
    </div>
  );
}

export function DsptPage() {
  const { data, isPending, isError } = useQuery({
    queryKey: ['dspt'],
    queryFn: fetchDspt,
    staleTime: Infinity,
    retry: false,
  });
  const [query, setQuery] = useState('');
  const [sector, setSector] = useState<'all' | 'NHS Trust' | 'ICB'>('all');

  const rows = useMemo(() => {
    if (!data) return [];
    const needle = query.trim().toLowerCase();
    return data.organisations.filter((item) => {
      if (sector !== 'all' && item.sector !== sector) return false;
      return (
        !needle ||
        item.name.toLowerCase().includes(needle) ||
        item.code.toLowerCase().includes(needle) ||
        item.status.toLowerCase().includes(needle)
      );
    });
  }, [data, query, sector]);

  if (isPending) return <Loading eyebrow="Security">Loading the DSPT status extract…</Loading>;
  if (isError || !data) {
    return (
      <Failed
        eyebrow="Security"
        title="The DSPT status file is not available."
        next="The atlas needs dspt.json for this page. Check the Downloads page or the source health page."
      />
    );
  }

  const summary = data.meta.summary;
  return (
    <div className="container page gap-page">
      <header className="page-head">
        <p className="eyebrow">Security · Data Security and Protection Toolkit</p>
        <h1 className="display">Data Security and Protection Toolkit status, where published.</h1>
        <p className="lede">
          The latest published DSPT status for NHS trust sector organisations and integrated care boards
          in the NHS England organisation export. Status, assessment year and publication date are copied
          exactly as published.
        </p>
      </header>

      <section className="gap-stats" aria-label="DSPT summary">
        <div className="gap-stat">
          <b>{formatNumber(summary.rows as number)}</b>
          <span className="label">Organisations in this extract</span>
          <span className="fine">NHS Trust and ICB sectors</span>
        </div>
        <div className="gap-stat">
          <b>{formatNumber(summary.nhs_trusts as number)}</b>
          <span className="label">NHS Trust sector rows</span>
          <span className="fine">{formatNumber(summary.atlas_nhs_trust_matches as number)} match atlas trust codes</span>
        </div>
        <div className="gap-stat">
          <b>{formatNumber(summary.icbs as number)}</b>
          <span className="label">ICB rows</span>
          <span className="fine">{formatNumber(summary.atlas_icb_matches as number)} match active ICB codes</span>
        </div>
        <div className="gap-stat">
          <b>Not judged</b>
          <span className="label">Current-year pass or fail</span>
          <span className="fine">Year is shown in each status string</span>
        </div>
      </section>

      <p className="gap-note">
        <b>A self-assessment, not an inspection.</b> {data.meta.caveat}
      </p>

      <div className="gap-filters">
        <div className="gap-field">
          <label htmlFor="dspt-search">Search organisation, code or status</label>
          <input
            id="dspt-search"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="For example R0A or Standards met"
          />
        </div>
        <div className="gap-field">
          <label htmlFor="dspt-sector">Sector</label>
          <select
            id="dspt-sector"
            value={sector}
            onChange={(event) => setSector(event.target.value as 'all' | 'NHS Trust' | 'ICB')}
          >
            <option value="all">All organisations</option>
            <option value="NHS Trust">NHS Trust sector</option>
            <option value="ICB">Integrated care boards</option>
          </select>
        </div>
      </div>
      <p className="fine" role="status">
        Showing {formatNumber(rows.length)} of {formatNumber(data.organisations.length)} organisations.
      </p>

      <div className="table-wrap gap-scroll" tabIndex={0}>
        <table className="results-table">
          <caption className="fine">
            Published DSPT status from the NHS England organisation export, fetched {data.meta.fetched}. The assessment year is part of the status.
          </caption>
          <thead>
            <tr>
              <th scope="col">Organisation</th>
              <th scope="col">Sector</th>
              <th scope="col">Published status</th>
              <th scope="col">Date of publication</th>
              <th scope="col">Atlas link</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((item) => (
              <tr key={`${item.sector}-${item.code}`}>
                <th scope="row" className="name-cell">
                  <a href={item.organisation_url} target="_blank" rel="noreferrer">
                    {item.name}
                  </a>{' '}
                  <span className="mono fine">{item.code}</span>
                </th>
                <td>{item.sector}</td>
                <td>{item.status}</td>
                <td>{item.date_of_publication ?? '—'}</td>
                <td>
                  {item.sector === 'NHS Trust' && item.atlas_match ? (
                    <Link to={`/trusts/${item.code}`}>Trust page</Link>
                  ) : item.atlas_match ? (
                    <Link to={`/systems?icb=${item.code}`}>ICB page</Link>
                  ) : (
                    <span className="gap-muted">Not in atlas list</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="csv-action">
        <CsvButton
          filename="dspt-status-nhs-trusts-and-icbs"
          headers={['Code', 'Organisation', 'Sector', 'Status', 'Status year', 'Date of publication', 'Atlas match', 'DSPT URL']}
          rows={data.organisations.map((item) => [
            item.code,
            item.name,
            item.sector,
            item.status,
            item.status_year ?? '',
            item.date_of_publication ?? '',
            item.atlas_match ? 'yes' : 'no',
            item.organisation_url,
          ])}
          meta={{
            source: data.meta.source,
            period: `Fetched ${data.meta.fetched}; status year is part of each status`,
            note: data.meta.caveat,
          }}
        />
      </div>

      <section className="chart-block" aria-label="DSPT ICB and region rollups">
        <div className="chart-title">
          <h2 className="label">ICB and region rollups</h2>
          <span className="fine">Atlas counts of atlas-listed NHS trusts · 2025-26 publication status · not a rating</span>
        </div>
        <p className="fine">{data.meta.rollup_note}</p>
        <div className="table-wrap gap-scroll" tabIndex={0}>
          <table className="results-table">
            <caption className="fine">
              Atlas-listed NHS trusts grouped by atlas ICB and region. A trust with only an older-year DSPT
              status is counted separately from 2025-26.
            </caption>
            <thead>
              <tr>
                <th scope="col">Area type</th>
                <th scope="col">Area</th>
                <th scope="col">Trusts in atlas</th>
                <th scope="col">With a DSPT row</th>
                <th scope="col">Published 2025-26</th>
                <th scope="col">Older year or other</th>
                <th scope="col">No DSPT row</th>
                <th scope="col">2025-26 share</th>
              </tr>
            </thead>
            <tbody>
              {([
                { label: 'ICB', rows: data.rollups?.icb ?? [] },
                { label: 'Region', rows: data.rollups?.region ?? [] },
              ] as const).flatMap(({ label, rows }) =>
                rows.map((row) => (
                  <tr key={`${label}-${row.area_code}`}>
                    <td>{label}</td>
                    <th scope="row" className="name-cell">{row.area}</th>
                    <td className="num">{formatNumber(row.trusts_total)}</td>
                    <td className="num">{formatNumber(row.trusts_with_dspt_row)}</td>
                    <td className="num">{formatNumber(row.published_2025_26)}</td>
                    <td className="num">{formatNumber(row.older_year_or_other)}</td>
                    <td className="num">{formatNumber(row.no_dspt_row)}</td>
                    <td className="num">{row.published_2025_26_pct == null ? '—' : `${row.published_2025_26_pct.toFixed(1)}%`}</td>
                  </tr>
                )),
              )}
            </tbody>
          </table>
        </div>
        <div className="csv-action">
          <CsvButton
            filename="dspt-icb-region-rollups"
            headers={['Area type', 'Area code', 'Area', 'Trusts in atlas', 'With a DSPT row', 'Published 2025-26', 'Older year or other', 'No DSPT row', '2025-26 share %']}
            rows={([
              { label: 'ICB', rows: data.rollups?.icb ?? [] },
              { label: 'Region', rows: data.rollups?.region ?? [] },
            ] as const).flatMap(({ label, rows }) =>
              rows.map((row) => [
                label,
                row.area_code,
                row.area,
                row.trusts_total,
                row.trusts_with_dspt_row,
                row.published_2025_26,
                row.older_year_or_other,
                row.no_dspt_row,
                row.published_2025_26_pct ?? '',
              ]),
            )}
            meta={{
              source: 'Atlas calculation from the NHS England DSPT organisation export and atlas trust list',
              period: `Fetched ${data.meta.fetched}; 2025-26 assessment year counted separately`,
              note: data.meta.rollup_note,
            }}
          />
        </div>
      </section>

      <section className="coverage-catchment" aria-label="DSPT source">
        <h2 className="label">Source and method</h2>
        <p className="fine">
          {data.meta.method}{' '}
          <a href={data.meta.toolkit_url} target="_blank" rel="noreferrer">
            DSPT toolkit home
          </a>{' '}
          ·{' '}
          <a href={data.meta.export_url} target="_blank" rel="noreferrer">
            organisation search export
          </a>{' '}
          · fetched {data.meta.fetched} · {data.meta.licence}. Source file SHA-256:{' '}
          <span className="mono">{data.meta.sha256}</span>.
        </p>
        <p className="fine">
          The export lists organisations in the NHS Trust sector that are not in the atlas trust list, and
          some rows carry an older assessment year. The atlas shows every row as published and does not turn
          an older year into a current pass or fail. A trust with no row is shown as “No DSPT row”, not as a failure.
        </p>
        <RevisionNote note={data.meta.revision?.note} />
      </section>
    </div>
  );
}

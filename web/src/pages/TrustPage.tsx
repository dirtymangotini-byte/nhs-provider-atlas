import { useQuery } from '@tanstack/react-query';
import L from 'leaflet';
import { useEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { fetchSources, fetchTrust } from '../api/client';
import type {
  LocalCapacity,
  Sources,
  TargetPath,
  TrustCatchment,
  TrustMeasure,
  TrustSite,
} from '../api/types';
import { CsvButton, CsvTableButton } from '../components/CsvButton';
import { EvidenceButton } from '../components/EvidenceButton';
import { OccupancyBand } from '../components/OccupancyBand';
import { RatingBadge } from '../components/RatingBadge';
import { SpcChart } from '../components/SpcChart';
import { TrustProgramme } from '../components/TrustProgramme';
import { TrustGapPanels } from '../components/TrustGapPanels';
import { TrustSites } from '../components/TrustSites';
import { TrustTrend } from '../components/TrustTrend';
import { formatDate, formatNumber, providerTypeLabel, statusLabel, typeLabel } from '../lib/format';
import { regionForName, scopeSearch } from '../lib/scope';
import { summariseCqcSites } from '../lib/trustCqc';
import { clearEstimate } from '../lib/insight';
import {
  comparableNote,
  directionTone,
  formatDelta,
  formatFigure,
  periodLabel,
  periodRangeLabel,
} from '../lib/trusts';
import './TrustPage.css';

const NOT_HELD_SOURCES: Record<string, { label: string; url: string }> = {
  emergency_share: {
    label: 'NHS England Hospital Episode Statistics admitted patient care',
    url: 'https://digital.nhs.uk/data-and-information/publications/statistical/hospital-admitted-patient-care-activity',
  },
  left_without_seen: {
    label:
      'NHS England Digital — Provisional Accident and Emergency Quality Indicators for England, October 2026, by provider',
    url: 'https://digital.nhs.uk/data-and-information/publications/statistical/provisional-accident-and-emergency-quality-indicators-for-england/october-2026-by-provider',
  },
};

function TrustCqcPanel({ sites }: { sites?: TrustSite[] }) {
  const cqc = summariseCqcSites(sites);
  return (
    <section
      className="trust-standards trust-cqc-summary"
      aria-label="CQC location rating summary"
    >
      <div className="chart-title">
        <h2 className="label">CQC location ratings</h2>
        <span className="fine">Locations matched by ODS site code</span>
      </div>
      <p className="fine trust-cqc-coverage">{cqc.coverageText}</p>
      {cqc.matchedSites > 0 && (
        <>
          <dl className="trust-cqc-counts" aria-label="Matched site ratings">
            {cqc.buckets.map((bucket) => (
              <div key={bucket.label}>
                <dt>{bucket.label}</dt>
                <dd>{bucket.count}</dd>
              </div>
            ))}
          </dl>
          {cqc.latestRatingDate && (
            <p className="fine">Latest matched rating date: {formatDate(cqc.latestRatingDate)}.</p>
          )}
        </>
      )}
      <p className="fine trust-cqc-caveat">
        CQC rates individual locations, not the trust head office. This is not a trust rating.
        Only sites whose ODS site code matches a CQC location are counted. Open a site in the{' '}
        <Link to="/explore">directory</Link> to see its CQC record.
      </p>
    </section>
  );
}

function regionCode(region: string): string {
  return (
    regionForName(region)?.code ??
    region
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
  );
}

function TrustMap({ lat, lon, name }: { lat: number; lon: number; name: string }) {
  const container = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!container.current) return;
    const map = L.map(container.current, {
      center: [lat, lon],
      zoom: 13,
      scrollWheelZoom: false,
      zoomControl: true,
    });
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom: 19,
    }).addTo(map);
    L.circleMarker([lat, lon], {
      radius: 9,
      weight: 0,
      fillColor: 'var(--accent)',
      fillOpacity: 0.9,
    })
      .addTo(map)
      .bindPopup(name);
    return () => {
      map.remove();
    };
  }, [lat, lon, name]);

  return <div ref={container} className="map" role="application" aria-label={`Map of ${name}`} />;
}

function pathSentence(path: TargetPath): string {
  switch (path.status) {
    case 'met':
      return 'Met in the latest month. The latest figure is at or better than the standard.';
    case 'improving':
      return path.months_text
        ? `At the last six months' pace, about ${path.months_text}.`
        : 'Improving, but the pace is too slow to give a month count.';
    case 'no improvement':
      return 'No improvement over the last six months, so there is no month count at this rate.';
    case 'getting worse':
      return 'Getting worse over the last six months, so there is no month count. This is a valid answer.';
    default:
      return 'Not enough months to give a rate.';
  }
}

function neededSentence(path: TargetPath, unit: string): string {
  if (path.status === 'met') return 'Already met, so no further change is needed.';
  const amount = unit === '%' ? 'percentage points' : unit;
  return `Needed to reach it within 12 months: ${path.monthly_needed.toFixed(1)} ${amount} a month.`;
}

function CatchmentPanel({ catchment }: { catchment: TrustCatchment }) {
  if (!catchment.available) {
    return (
      <section className="trust-standards catchment-panel" aria-label="Catchment population">
        <div className="chart-title">
          <h2 className="label">Catchment population</h2>
          <span className="glance-chip flat">Not available</span>
        </div>
        <p className="fine catchment-panel-note">{catchment.reason}</p>
        <p className="fine">
          Read <Link to="/catchments">how the catchment is built</Link> and which trusts it
          covers.
        </p>
      </section>
    );
  }

  if (!catchment.meaningful) {
    return (
      <section className="trust-standards catchment-panel" aria-label="Catchment population">
        <div className="chart-title">
          <h2 className="label">Catchment population</h2>
          <span className="glance-chip flat">Not meaningful</span>
        </div>
        <p className="catchment-panel-note">{catchment.reason}</p>
        <p className="fine">
          OHID publishes an all-flow figure of {formatNumber(catchment.population ?? 0)} for this
          trust, but we do not use it for a resident rate. A local denominator would misdescribe
          a national service.
        </p>
        <p className="fine">
          See <Link to="/catchments">the catchment page</Link> for the method.
        </p>
      </section>
    );
  }

  const groups = [
    ['asian', 'Asian'],
    ['black', 'Black'],
    ['mixed', 'Mixed'],
    ['white', 'White'],
    ['other', 'Other'],
  ] as const;

  return (
    <section className="trust-standards catchment-panel" aria-label="Catchment population">
      <div className="chart-title">
        <h2 className="label">Catchment population</h2>
        <span className="fine">OHID {catchment.year} · MSOA 2021</span>
      </div>
      <div className="catchment-grid">
        <div className="catchment-card is-primary">
          <span className="label">All flow</span>
          <b>{formatNumber(catchment.population ?? 0)}</b>
          <span className="fine">people in the proportional catchment</span>
          <span className="catchment-use">Used for every population rate</span>
        </div>
        <div className="catchment-card">
          <span className="label">Core, 30% modal trust</span>
          <b>{catchment.core_population ? formatNumber(catchment.core_population) : 'No core'}</b>
          <span className="fine">
            {catchment.core_population
              ? `${(catchment.core_share ?? 0).toFixed(1)}% of the all-flow population`
              : 'not the usual provider at 30% in any MSOA'}
          </span>
          <span className="catchment-use">Shown beside all flow; not used in the charts</span>
        </div>
      </div>
      <p className="fine catchment-panel-note">
        The charts use the all-flow population. It is fixed at the 2024 estimate for every month,
        so month-to-month movement is activity, not population. The core figure answers a
        different question and can be larger than all flow.
      </p>
      <dl className="catchment-meta">
        <div>
          <dt>MSOA match</dt>
          <dd>
            {catchment.match_rate === null || catchment.match_rate === undefined
              ? 'Not available'
              : `${catchment.match_rate.toFixed(1)}%`}
            {catchment.below_95 && <span className="catchment-flag">Below 95%</span>}
          </dd>
        </div>
        <div>
          <dt>IMD 2019 score</dt>
          <dd>
            {catchment.deprivation ? catchment.deprivation.score.toFixed(1) : 'Not available'}
          </dd>
        </div>
        <div>
          <dt>Rank</dt>
          <dd>
            {catchment.deprivation
              ? `${catchment.deprivation.rank} of ${catchment.deprivation.of}`
              : 'Not available'}
          </dd>
        </div>
        <div>
          <dt>In most deprived 20%</dt>
          <dd>
            {catchment.deprivation ? `${catchment.deprivation.share_20.toFixed(1)}%` : 'Not available'}
          </dd>
        </div>
        <div>
          <dt>MSOAs in catchment</dt>
          <dd>{catchment.msoa_count?.toLocaleString('en-GB') ?? 'Not available'}</dd>
        </div>
      </dl>
      {catchment.ethnicity && (
        <div className="table-wrap catchment-equity-wrap">
          <table className="results-table catchment-equity-table">
            <caption className="fine">
              Broad ethnic groups in the catchment. Percentages are published shares, not counts
              we made.
            </caption>
            <thead>
              <tr>
                <th scope="col">Group</th>
                <th scope="col">All flow</th>
                <th scope="col">Core</th>
              </tr>
            </thead>
            <tbody>
              {groups.map(([key, label]) => (
                <tr key={key}>
                  <th scope="row">{label}</th>
                  <td className="num" data-label="All flow">
                    {(catchment.ethnicity?.percentages[key] ?? 0).toFixed(1)}%
                  </td>
                  <td className="num" data-label="Core">
                    {catchment.core_ethnicity
                      ? `${(catchment.core_ethnicity.percentages[key] ?? 0).toFixed(1)}%`
                      : 'No core'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="fine">
        The score weights published LSOA IMD 2019 scores by population inside each core catchment
        MSOA. It is a derived aggregate, not an official trust-level IMD file. Quintiles are not
        shown because no published MSOA-level quintile boundary exists for a trust catchment.{' '}
        <Link to="/catchments">Read the method and limits</Link>.
      </p>
    </section>
  );
}

function LocalCapacityPanel({ capacity }: { capacity: LocalCapacity }) {
  return (
    <section className="trust-standards catchment-panel" aria-label="Local capacity">
      <div className="chart-title">
        <h2 className="label">Local capacity</h2>
        <span className="fine">Core catchment · MSOA 2021</span>
      </div>
      <div className="catchment-grid local-capacity-grid">
        <div className="catchment-card is-primary">
          <span className="label">GP practices</span>
          <b>{formatNumber(capacity.gp_practices)}</b>
          <span className="fine">active practices inside the catchment</span>
          <span className="catchment-use">
            {capacity.gp_practices_per_100000 !== null
              ? `${capacity.gp_practices_per_100000.toFixed(1)} per 100,000 residents`
              : 'Rate not available'}
          </span>
        </div>
        <div className="catchment-card">
          <span className="label">Care homes</span>
          <b>{formatNumber(capacity.care_homes_total)}</b>
          <span className="fine">
            {formatNumber(capacity.care_homes_nursing)} with nursing,{' '}
            {formatNumber(capacity.care_homes_residential)} without
          </span>
          <span className="catchment-use">{formatNumber(capacity.care_home_beds)} registered beds</span>
        </div>
        <div className="catchment-card">
          <span className="label">Beds per 1,000 aged 75+</span>
          <b>
            {capacity.care_home_beds_per_1000_75plus !== null
              ? capacity.care_home_beds_per_1000_75plus.toFixed(1)
              : 'Not available'}
          </b>
          <span className="fine">
            acute median{' '}
            {capacity.care_home_beds_peer_median !== null
              ? capacity.care_home_beds_peer_median.toFixed(1)
              : 'not available'}
          </span>
          <span className="catchment-use">
            {capacity.care_home_beds_vs_peer !== null
              ? `${capacity.care_home_beds_vs_peer > 0 ? '+' : ''}${capacity.care_home_beds_vs_peer.toFixed(1)} vs peer`
              : 'No peer comparison'}
          </span>
        </div>
        <div className="catchment-card">
          <span className="label">Community sites</span>
          <b>{formatNumber(capacity.community_sites)}</b>
          <span className="fine">CQC community healthcare locations</span>
          <span className="catchment-use">Inside the same core catchment</span>
        </div>
      </div>
      <p className="capacity-trust-insight">{capacity.insight}</p>
      <p className="fine catchment-panel-note">
        {capacity.core_msoa.toLocaleString('en-GB')} core MSOAs. A provider inside a catchment is
        not capacity reserved for this trust&apos;s patients, and a count is not a quality score.
        GP practices are all active practices at a postcode in the catchment. GP list sizes by
        catchment are not published, so practices whose list is mostly inside the catchment are
        not counted separately.
      </p>
      <p className="fine">
        Sources: CQC care directory with filters (1 December 2026, fetched 12 December 2026); NHS
        England ODS EPraccur (as at 11 December 2026); ONS mid-2022 MSOA population and November
        2026 postcode-to-MSOA lookup.{' '}
        <Link to="/capacity">Read the method and every source</Link>.
      </p>
    </section>
  );
}

function measureSource(measure: TrustMeasure, sources: Sources | undefined) {
  const sourceMeasure = sources?.measures.find((row) => row.key === measure.key);
  const area = sourceMeasure
    ? sources?.work_areas.find((row) => row.dataset === sourceMeasure.dataset || row.title === sourceMeasure.dataset)
    : undefined;
  return {
    label: area?.title ?? sourceMeasure?.dataset ?? 'NHS England statistics',
    url: area?.page_url ?? null,
  };
}

function MeasureCard({ measure, sources, code }: { measure: TrustMeasure; sources?: Sources; code: string }) {
  const first = measure.values[0]?.[0] ?? null;
  const last = measure.values[measure.values.length - 1]?.[0] ?? null;
  const range = periodRangeLabel(first, last);
  const source = measureSource(measure, sources);

  return (
    <section className="trust-figure" aria-label={measure.label}>
      <div className="trust-figure-head">
        <h3 className="label">{measure.label}</h3>
        <span className="trust-latest">{formatFigure(measure.latest, measure.unit)}</span>
      </div>
      <p className="fine">
        {periodLabel(last)}
        {measure.change !== null && ` · ${formatDelta(measure.change, measure.unit)}`}
        <span className={`glance-chip ${directionTone(measure.direction)}`}>
          {measure.direction}
        </span>
      </p>
      {measure.spc ? (
        <SpcChart spc={measure.spc} unit={measure.unit} label={measure.label} height={170} source={source.label} />
      ) : (
        <TrustTrend values={measure.values} unit={measure.unit} label={measure.label} source={source.label} />
      )}
      {measure.note && <p className="fine trust-note">{measure.note}</p>}
      <p className="fine trust-range">{range}</p>
      <div className="csv-action">
        <CsvButton
          filename={`${code}-${measure.key}`}
          headers={['Month', measure.label]}
          rows={measure.values.map(([period, value]) => [
            periodLabel(period),
            formatFigure(value, measure.unit),
          ])}
          meta={{
            source: source.label,
            period: range,
            note: `Unit: ${measure.unit}. ${measure.note ?? ''}`.trim(),
          }}
        />
        <a
          className="fine"
          href={`${import.meta.env.BASE_URL}data/trusts/${code}.json`}
          download
        >
          Underlying data file (JSON)
        </a>
      </div>
      <EvidenceButton
        figure={{
          id: measure.key,
          name: measure.label,
          value: measure.latest,
          unit: measure.unit,
          period: last,
          source: source.label,
          sourceUrl: source.url,
          note: measure.note ?? null,
        }}
        label="Cite this figure"
      />
    </section>
  );
}

const FIGURES_PER_PAGE = 10;

export function TrustPage({ code: given }: { code?: string } = {}) {
  const params = useParams();
  const [searchParams] = useSearchParams();
  const code = (given ?? params.code ?? searchParams.get('trust') ?? '').toUpperCase();
  const [measurePage, setMeasurePage] = useState(1);
  const { data, isPending, isError } = useQuery({
    queryKey: ['trust', code],
    queryFn: () => fetchTrust(code),
    enabled: Boolean(code),
    retry: false,
    staleTime: Infinity,
  });
  const { data: sources } = useQuery({
    queryKey: ['sources'],
    queryFn: fetchSources,
    staleTime: Infinity,
  });
  const sectionParam = searchParams.get('section') ?? 'summary';

  useEffect(() => {
    if (!data || !sectionParam || sectionParam === 'summary') return;
    const target = document.getElementById(`trust-${sectionParam}`);
    target?.scrollIntoView({ block: 'start' });
  }, [data, sectionParam]);

  useEffect(() => {
    setMeasurePage(1);
  }, [code]);

  if (isPending) {
    return (
      <div className="container page">
        <p className="eyebrow">Trust</p>
        <p className="lede">Loading trust…</p>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="container page">
        <p className="eyebrow">Trust</p>
        <h1 className="display">No trust with this code.</h1>
        <p className="lede">
          The code {code || '(none)'} is not in the atlas. Go back to the{' '}
          <Link to="/trusts">trust list</Link>.
        </p>
      </div>
    );
  }

  const located = data.lat !== null && data.lon !== null;
  const measurePages = Math.max(1, Math.ceil(data.measures.length / FIGURES_PER_PAGE));
  const safeMeasurePage = Math.min(measurePage, measurePages);
  const visibleMeasures = data.measures.slice(
    (safeMeasurePage - 1) * FIGURES_PER_PAGE,
    safeMeasurePage * FIGURES_PER_PAGE,
  );
  const pathMeasures = data.measures.filter((measure) => measure.path);
  const measureFor = (...keys: string[]) =>
    data.measures.find((measure) => keys.includes(measure.key)) ?? null;
  const latestOccPeriod =
    data.comparable
      .find((measure) => measure.key === 'beds_occupancy')
      ?.values.slice(-1)[0]?.[0] ?? null;
  const allPeriods = [
    ...data.measures.flatMap((measure) => measure.values.map(([period]) => period)),
    ...data.comparable.flatMap((measure) => measure.values.map(([period]) => period)),
    ...data.pressure?.parts.flatMap((part) => (part.period ? [part.period] : [])) ?? [],
    ...(data.pressure?.period ? [data.pressure.period] : []),
    ...(data.elective?.period ? [data.elective.period] : []),
  ]
    .filter(Boolean)
    .sort();
  const latestMonth = allPeriods.length ? allPeriods[allPeriods.length - 1] : null;

  const measureSummary = (keys: string[], label: string, section: string) => {
    const measure = measureFor(...keys);
    if (!measure) {
      return { label, value: 'Not held', period: 'Not held', trend: 'No series held for this trust', section };
    }
    const last = measure.values[measure.values.length - 1]?.[0] ?? null;
    return {
      label,
      value: formatFigure(measure.latest, measure.unit),
      period: periodLabel(last),
      trend:
        measure.change !== null
          ? `${formatDelta(measure.change, measure.unit)} · ${measure.direction}`
          : `Direction not held · ${measure.direction}`,
      section,
    };
  };

  const summaryItems = [
    {
      label: 'Pressure score (atlas index)',
      value: data.pressure ? `${data.pressure.score} of ${data.pressure.max}` : 'Not held',
      period: data.pressure ? periodLabel(data.pressure.period) : 'Not held',
      trend: data.pressure
        ? `${data.pressure.ranked !== null ? `Rank ${data.pressure.ranked} of ${data.pressure.of}` : 'Not ranked'} · ${data.pressure.band}`
        : 'No score held for this trust',
      section: 'pressure',
    },
    measureSummary(['ae_4h'], 'A&E within 4 hours', 'flow'),
    measureSummary(['ae_12h'], 'A&E waits over 12 hours', 'flow'),
    measureSummary(['rtt_18_weeks'], 'Elective wait over 18 weeks', 'flow'),
    measureSummary(['cancer_62d'], 'Cancer 62-day standard', 'flow'),
    {
      label: 'Bed occupancy',
      value: data.occupancy?.value != null ? `${data.occupancy.value.toFixed(1)}%` : 'Not held',
      period: latestOccPeriod ? periodLabel(latestOccPeriod) : 'Month not held in this file',
      trend: data.occupancy
        ? `${data.occupancy.band_label} · ${data.occupancy.months_above_92 ?? '?'} of ${data.occupancy.months_checked} months above 92%`
        : 'No occupancy held for this trust',
      section: 'capacity',
    },
    {
      label: 'Latest month',
      value: latestMonth ? periodLabel(latestMonth) : 'Not held',
      period: latestMonth ? `Latest period across figures held (${latestMonth})` : 'No period held',
      trend: `${data.measures.length} published measure${data.measures.length === 1 ? '' : 's'} in this trust file`,
      section: 'every-figure',
    },
  ];

  const sectionLinks = [
    ['summary', 'Summary'],
    ['overview', 'Overview'],
    ['capacity', 'Capacity'],
    ['flow', 'Flow and waiting'],
    ['pressure', 'Pressure'],
    ['finance', 'Finance, workforce and estate'],
    ['every-figure', 'Every figure we hold'],
    ['comparable', 'Comparable figures'],
  ];
  const sectionSearch = (id: string) => {
    const next = new URLSearchParams(searchParams);
    if (id === 'summary') next.delete('section');
    else next.set('section', id);
    const query = next.toString();
    return query ? `?${query}` : '';
  };
  const activeSection = sectionLinks.some(([id]) => id === sectionParam) ? sectionParam : 'summary';
  const summaryLinkLabel = (section: string, itemLabel: string) => {
    const sectionLabel = sectionLinks.find(([id]) => id === section)?.[1] ?? section;
    if (section === 'flow') {
      return `See ${itemLabel} in ${sectionLabel.toLowerCase()} →`;
    }
    return `See ${sectionLabel.charAt(0).toLowerCase()}${sectionLabel.slice(1)} →`;
  };

  return (
    <div className="container page trust-page">
      <Link to="/trusts" className="back">
        ← All trusts
      </Link>

      <p className="eyebrow">
        {providerTypeLabel(data.provider_type, data.provider_type_label)} ·{' '}
        {data.region ?? 'England'}
      </p>
      <h1 className="display">{data.name}</h1>

      <p className="fine trust-system">
        {data.system?.icb && data.system.icb_name ? (
          <>
            ICB:{' '}
            <Link to={`/systems?icb=${data.system.icb}`}>{data.system.icb_name}</Link>
          </>
        ) : (
          'No ICB in the ODS mapping'
        )}
        {data.system?.region && (
          <>
            {' '}
            · Region:{' '}
            <Link to={`/systems?region=${regionCode(data.system.region)}`}>{data.system.region}</Link>
          </>
        )}
      </p>

      <nav className="trust-related" aria-label="Related pages">
        <Link to={`/at-a-glance?${scopeSearch({ kind: 'trust', code: data.code, month: null })}`}>
          Figures for this trust
        </Link>
        <Link to={`/pressure?${scopeSearch({ kind: 'trust', code: data.code, month: null })}`}>
          Pressure league
        </Link>
        <Link to={`/trusts/${data.code}/domains`}>Scores by domain</Link>
        <Link to={`/site-outcomes?trust=${data.code}`}>Site outcomes (SHMI)</Link>
        <Link to={`/standards?trust=${data.code}`}>Its standards entry</Link>
        {data.system?.region && (
          <Link
            to={`/explore?${scopeSearch({
              kind: 'region',
              code: regionCode(data.system.region),
              month: null,
            })}&trust=${data.code}`}
          >
            Its providers in the directory
          </Link>
        )}
        {data.system?.region && regionForName(data.system.region) && (
          <Link to={`/systems?region=${regionCode(data.system.region)}`}>
            Its region: {data.system.region}
          </Link>
        )}
      </nav>

      <p className="trust-actions">
        <Link className="button-link" to={`/trusts/${data.code}/brief`}>
          Print the trust brief →
        </Link>
        {data.pressure && (
          <span className="fine">
            Atlas pressure index: {data.pressure.score} of {data.pressure.max}
            {data.pressure.ranked !== null ? `, rank ${data.pressure.ranked} of ${data.pressure.of}` : ''}{' '}
            ({data.pressure.band}). This is an atlas index, not an NHS England published measure.{' '}
            <Link to="/pressure">How we score it</Link>
          </span>
        )}
      </p>

      <section id="trust-summary" className="trust-summary" aria-labelledby="trust-summary-title">
        <div className="chart-title">
          <h2 className="label" id="trust-summary-title">Summary</h2>
          <span className="fine">Existing figures · latest period held for each</span>
        </div>
        <div className="trust-summary-grid">
          {summaryItems.map((item) => (
            <article className="trust-summary-card" key={item.label}>
              <h3 className="label">{item.label}</h3>
              <p className="trust-summary-value">{item.value}</p>
              <p className="fine">{item.period}</p>
              <p className="fine trust-summary-trend">{item.trend}</p>
              <Link className="fine" to={{ search: sectionSearch(item.section) }}>
                {summaryLinkLabel(item.section, item.label)}
              </Link>
            </article>
          ))}
        </div>
        <p className="fine">
          The pressure score is an atlas index: a banded composite of four measures, each scored 0
          to 4 with equal weights, adding to 16. It is not an NHS England published measure.
        </p>
      </section>

      <nav className="trust-section-index" aria-label="Sections of this trust page">
        {sectionLinks.map(([id, label]) => (
          <Link
            key={id}
            to={{ search: sectionSearch(id) }}
            className={activeSection === id ? 'is-active' : undefined}
            aria-current={activeSection === id ? 'location' : undefined}
          >
            {label}
          </Link>
        ))}
      </nav>

      <section id="trust-overview" className="trust-section" aria-labelledby="trust-overview-title">
        <h2 className="trust-section-title" id="trust-overview-title">Overview</h2>

      {data.finance?.badge && (
        <section className="trust-finance-hold" aria-label="Segment held by financial override">
          <p className="finance-hold-label">Segment held by financial override</p>
          <p>
            Published Segment {data.finance.badge.segment}, held down from unadjusted{' '}
            {data.finance.badge.unadjusted_segment}. Trigger: {data.finance.badge.trigger}.
          </p>
          <p className="fine">
            {data.finance.badge.period} published segment. The clinical and operational scores are
            unchanged and still shown. <Link to="/finance/oversight">See the rule and the peer table</Link>.
          </p>
        </section>
      )}

      <div className="trust-head">
        <section aria-label="Details">
          {data.address.length > 0 && (
            <address className="address">
              {data.address.map((line) => (
                <span key={line}>{line}</span>
              ))}
            </address>
          )}

          <dl className="meta">
            <div className="meta-row">
              <dt>ODS code</dt>
              <dd className="mono">{data.code}</dd>
            </div>
            <div className="meta-row">
              <dt>Provider type</dt>
              <dd>
                {providerTypeLabel(data.provider_type, data.provider_type_label)}
                {data.provider_subtype && (
                  <span className="subline">{data.provider_subtype}</span>
                )}
              </dd>
            </div>
            <div className="meta-row">
              <dt>Record type</dt>
              <dd>{typeLabel(data.type)}</dd>
            </div>
            <div className="meta-row">
              <dt>Sector</dt>
              <dd>{data.sector}</dd>
            </div>
            <div className="meta-row">
              <dt>Status</dt>
              <dd>{statusLabel(data.status)}</dd>
            </div>
            <div className="meta-row">
              <dt>Region</dt>
              <dd>{data.region ?? 'Not recorded'}</dd>
            </div>
            <div className="meta-row">
              <dt>CQC rating</dt>
              <dd>
                <RatingBadge rating={data.rating} />
                {data.rating_date && <span className="subline">Rated {data.rating_date}</span>}
              </dd>
            </div>
          </dl>

          {!data.rating && (
            <p className="fine">
              The CQC rates individual locations, not trust head offices, so there is no rating at
              this level. Open a site from the{' '}
              <Link to="/explore">directory</Link> to see its rating.
            </p>
          )}

          {data.cqc_url && (
            <a className="external" href={data.cqc_url} target="_blank" rel="noreferrer">
              See the CQC record ↗
            </a>
          )}
        </section>

        <section aria-label="Location">
          {located ? (
            <div className="detail-map">
              <TrustMap lat={data.lat as number} lon={data.lon as number} name={data.name} />
            </div>
          ) : (
            <p className="muted">This trust has no coordinate, so it cannot go on the map.</p>
          )}
          <p className="fine">Postcode {data.postcode ?? 'not recorded'}.</p>
        </section>
      </div>

      <TrustCqcPanel sites={data.sites} />

      <TrustSites sites={data.sites ?? []} source={data.site_source} code={data.code} />

      {data.has_published_measures === false && (
        <section className="trust-standards" aria-label="No published measure">
          <div className="chart-title">
            <h2 className="label">No published measure in this atlas</h2>
            <span className="fine">Not a zero and not a rank</span>
          </div>
          <p className="fine">
            {data.no_measures_note ??
              'No measure in the series this atlas holds is published for this provider.'}
          </p>
          <p className="fine">
            Provider type: {providerTypeLabel(data.provider_type, data.provider_type_label)}.
            Source: {data.provider_type_source ?? 'NHS Oversight Framework'} ({data.provider_type_quarter ?? 'Q1 2026/27'}).
          </p>
        </section>
      )}

      </section>

      <section id="trust-capacity" className="trust-section" aria-labelledby="trust-capacity-title">
        <h2 className="trust-section-title" id="trust-capacity-title">Capacity</h2>

      {data.catchment && <CatchmentPanel catchment={data.catchment} />}

      {data.local_capacity && <LocalCapacityPanel capacity={data.local_capacity} />}

      {data.occupancy && (
        <section className="trust-standards" aria-label="Bed occupancy">
          <div className="chart-title">
            <h2 className="label">Bed occupancy</h2>
            <span className="fine">General and acute beds</span>
          </div>
          <OccupancyBand occupancy={data.occupancy} />
        </section>
      )}

      </section>

      <TrustGapPanels code={data.code} />

      <section id="trust-flow" className="trust-section" aria-labelledby="trust-flow-title">
        <h2 className="trust-section-title" id="trust-flow-title">Flow and waiting</h2>

      {data.core20_preterm && (
        <section className="trust-standards" aria-label="Core20PLUS5 pre-term births">
          <div className="chart-title">
            <h2 className="label">Core20PLUS5: pre-term births</h2>
            <span className="fine">{periodLabel(data.core20_preterm.period)}</span>
          </div>
          <p>
            <b>{data.core20_preterm.rate_per_1000.toFixed(0)}</b> pre-term births per 1,000 births,
            from {data.core20_preterm.numerator.toLocaleString('en-GB')} pre-term births in{' '}
            {data.core20_preterm.denominator.toLocaleString('en-GB')} births.
          </p>
          <p className="fine">
            Source: NHS England Digital, Maternity Services Monthly Statistics, final August 2026
            (CQIMPreterm). The remaining Core20PLUS5 elements are not published at trust level;{' '}
            <Link to="/catchments">the catchment page names the level where each is published</Link>.
          </p>
        </section>
      )}

      {data.elective && (
        <section className="trust-standards" aria-label="Elective backlog">
          <div className="chart-title">
            <h2 className="label">Elective backlog</h2>
            <span className="fine">Referral to treatment, {periodLabel(data.elective.period)}</span>
          </div>
          <div className="elective-grid">
            <div>
              <span className="label">Waiting list</span>
              <p className="trust-latest">
                {data.elective.waiting !== null
                  ? data.elective.waiting.toLocaleString('en-GB')
                  : 'Not held'}
              </p>
              <p className="fine">pathways waiting</p>
            </div>
            <div>
              <span className="label">Waiting over 52 weeks</span>
              <p className="trust-latest">
                {data.elective.week52_share !== null ? `${data.elective.week52_share}%` : 'Not held'}
              </p>
              <p className="fine">
                {data.elective.week52_count !== null
                  ? `${data.elective.week52_count.toLocaleString('en-GB')} pathways`
                  : 'no count held'}
              </p>
            </div>
            <div>
              <span className="label">Time to clear at the current rate</span>
              <p className="trust-latest">
                {data.elective.time_to_clear_months !== null
                  ? clearEstimate(data.elective.time_to_clear_months)
                  : 'Not computable'}
              </p>
              <p className="fine">
                {data.elective.reduction_per_month !== null && data.elective.reduction_per_month > 0
                  ? `falls ${data.elective.reduction_per_month.toLocaleString('en-GB')} a month`
                  : 'the list is not falling'}
              </p>
            </div>
          </div>
          <p className="fine">{data.elective.basis}</p>
        </section>
      )}

      {data.flow_chain && (
        <section className="trust-standards" aria-label="Flow chain">
          <div className="chart-title">
            <h2 className="label">Flow chain</h2>
            <span className="fine">Four stages, one reading</span>
          </div>
          <p>
            {data.flow_chain.status === 'incomplete' ? (
              <>
                Not labelled in the flow chain: no{' '}
                {data.flow_chain.missing
                  ?.map((item) =>
                    item === 'ae_12h'
                      ? '12-hour waits'
                      : item === 'nctr'
                        ? 'NCTR bed days'
                        : item === 'occupancy'
                          ? 'bed occupancy'
                          : 'handover time',
                  )
                  .join(', no ')}{' '}
                is published for this trust.
              </>
            ) : (
              <>
                In {periodLabel(data.flow_chain.period)} the first breach is{' '}
                <b>
                  {data.flow_chain.first_breach
                    ? data.flow_chain.first_breach.replace('ae_12h', '12-hour waits').replace('nctr', 'NCTR bed days').replace('handover', 'handover').replace('occupancy', 'bed occupancy')
                    : 'none'}
                </b>
                , so the reading is <b>{data.flow_chain.label}</b>.
              </>
            )}{' '}
            <Link to={`/flowchain?trust=${data.code}`}>See the four stages and the rule →</Link>
          </p>
          <p className="fine">
            NCTR means No Criteria to Reside: patients medically ready to leave hospital who still
            wait for a bed or care setting outside it. The bed days here are those waits.
          </p>
        </section>
      )}


      </section>

      <section id="trust-pressure" className="trust-section" aria-labelledby="trust-pressure-title">
        <h2 className="trust-section-title" id="trust-pressure-title">Pressure</h2>

      {data.peers && data.peers.rows.length > 0 && (
        <section className="trust-standards" aria-label="Peers">
          <div className="chart-title">
            <h2 className="label">Against similar trusts</h2>
            <span className="fine">
              Peer group: {data.peers.provider_type_label ?? 'same type'} · size band:{' '}
              {data.peers.band}
            </span>
          </div>
          <div className="table-wrap" tabIndex={0}>
            <table className="results-table" id="trust-peers-table">
              <thead>
                <tr>
                  <th scope="col">Measure</th>
                  <th scope="col">This trust</th>
                  <th scope="col">Peer median</th>
                  <th scope="col">Percentile</th>
                </tr>
              </thead>
              <tbody>
                {data.peers.rows.map((row) => (
                  <tr key={row.key}>
                    <td className="name-cell">{row.label}</td>
                    <td>{formatFigure(row.value, row.unit)}</td>
                    <td>{formatFigure(row.median, row.unit)}</td>
                    <td>
                      {row.percentile}th
                      <span className="subline">
                        ahead of {row.percentile}% of {data.peers?.size} similar trusts
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="csv-action">
            <CsvTableButton
              tableId="trust-peers-table"
              filename={`${data.code}-similar-trusts`}
              meta={{
                source: 'Published NHS England statistics; peer group defined by provider type and size band',
                period: 'Latest published period held for each measure',
                note: data.peers.note,
              }}
            />
          </div>
          <p className="fine">{data.peers.note}</p>
        </section>
      )}

      {data.pressure && (
        <section className="trust-standards" aria-label="Monthly pressure">
          <div className="chart-title">
            <h2 className="label">Monthly pressure</h2>
            <span className="fine">{periodLabel(data.pressure.period)}</span>
          </div>
          <p className="fine">
            Atlas pressure index: score {data.pressure.score} of {data.pressure.max}{' '}
            ({data.pressure.band}). A banded composite of four measures, 0 to 4 each with equal
            weights, adding to 16. Not an NHS England published measure and not live OPEL. Each
            band is set out on the <Link to="/pressure">pressure method page</Link>.
          </p>
          <div className="table-wrap" tabIndex={0}>
            <table className="results-table" id="trust-pressure-table">
              <thead>
                <tr>
                  <th scope="col">Measure</th>
                  <th scope="col">Value</th>
                  <th scope="col">Band</th>
                  <th scope="col">Score</th>
                </tr>
              </thead>
              <tbody>
                {data.pressure.parts.map((part) => (
                  <tr key={part.key}>
                    <td className="name-cell">
                      {part.label}
                      <span className="subline">{part.source}</span>
                    </td>
                    <td>
                      {part.value !== null ? formatFigure(part.value, part.unit) : 'Not held'}
                      {part.period && <span className="subline">{periodLabel(part.period)}</span>}
                    </td>
                    <td>{part.rule}</td>
                    <td>
                      {part.score} / {part.points}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="csv-action">
            <CsvTableButton
              tableId="trust-pressure-table"
              filename={`${data.code}-pressure-parts-${data.pressure.period}`}
              meta={{
                source: 'Atlas pressure index from published NHS England statistics',
                period: periodLabel(data.pressure.period),
                note: 'Atlas pressure index: four measures scored 0 to 4 with equal weights, total out of 16. Not an NHS England published measure.',
              }}
            />
          </div>
        </section>
      )}

      </section>

      <section id="trust-finance" className="trust-section" aria-labelledby="trust-finance-title">
        <h2 className="trust-section-title" id="trust-finance-title">Finance, workforce and estate</h2>

      {data.cost && (
        <section className="trust-standards" aria-label="Cost of delayed discharge">
          <div className="chart-title">
            <h2 className="label">Cost of delayed discharge</h2>
            <span className="cost-chip">Estimate</span>
          </div>
          <div className="cost-grid">
            <div>
              <span className="label">Bed days lost</span>
              <p className="trust-latest">{data.cost.bed_days.toLocaleString('en-GB')}</p>
            </div>
            <div>
              <span className="label">Cost per bed day</span>
              <p className="trust-latest">× £{data.cost.rate.toLocaleString('en-GB')}</p>
            </div>
            <div>
              <span className="label">Implied cost</span>
              <p className="trust-latest">£{data.cost.cost.toLocaleString('en-GB')}</p>
            </div>
          </div>
          <p className="fine">{data.cost.source}</p>
          <p className="fine">{data.cost.note}</p>
          {data.cost.nao && (
            <p className="fine">
              For context, the {data.cost.nao.source} reports{' '}
              {data.cost.nao.bed_days.toLocaleString('en-GB')} bed days lost in April 2026,{' '}
              {data.cost.nao.share_of_bed_days}% of all bed days, and about £2 billion of delay
              cost from {data.cost.nao.cost_period}.{' '}
              <a href={data.cost.nao.url} target="_blank" rel="noreferrer">
                Read the report ↗
              </a>
            </p>
          )}
        </section>
      )}


      <TrustProgramme code={data.code} standards={data.standards} measures={data.measures} />

      <p className="fine">
        Last checked 28 December 2026 against NHS England published provider statistics. Cancer
        values use the all-cancers headline definitions and show October 2026 where published.
      </p>

      {pathMeasures.length > 0 && (
        <section className="trust-standards trust-path" aria-label="Path to the standard">
          <div className="chart-title">
            <h2 className="label">Path to the legacy standard</h2>
            <span className="fine">Legacy 2025/26 standards · straight line, not a forecast</span>
          </div>
          <p className="fine path-caveat">
            These are the legacy 2025/26 standards. The 2026/27 floor position is above. This is a
            straight-line calculation on the last six months. It is not a forecast.
            &ldquo;No improvement&rdquo; or &ldquo;getting worse&rdquo; is a valid answer, and no month
            count is given when the line is flat or moving away.
          </p>
          <div className="path-list">
            {pathMeasures.map((measure) => {
              const path = measure.path as TargetPath;
              return (
                <article className="path-row" key={measure.key} aria-label={`Path for ${measure.label}`}>
                  <div className="path-head">
                    <h3 className="label">{measure.label}</h3>
                    <span className={`glance-chip ${path.status === 'met' ? 'good' : 'bad'}`}>
                      {path.status === 'met' ? 'met' : 'not met'}
                    </span>
                  </div>
                  <p className="path-now">
                    {formatFigure(path.value, measure.unit)} now, against a standard of{' '}
                    {formatFigure(path.standard, measure.unit)}.
                  </p>
                  <p className="path-line">{pathSentence(path)}</p>
                  <p className="path-line">{neededSentence(path, measure.unit)}</p>
                </article>
              );
            })}
          </div>
        </section>
      )}

      </section>

      <section id="trust-every-figure" className="trust-section trust-measures" aria-labelledby="trust-every-figure-title">
        <div className="chart-title">
          <h2 className="label" id="trust-every-figure-title">Every figure we hold</h2>
          <span className="fine">
            {data.measures.length} measure{data.measures.length === 1 ? '' : 's'}
          </span>
        </div>
        {data.measures.length === 0 ? (
          <p className="muted">No data held for this trust.</p>
        ) : (
          <>
            {measurePages > 1 && (
              <div
                className="trust-measure-pager"
                role="group"
                aria-label="Pages for every figure we hold"
              >
                <button
                  type="button"
                  disabled={safeMeasurePage <= 1}
                  onClick={() => setMeasurePage(safeMeasurePage - 1)}
                >
                  Previous page
                </button>
                <span>
                  Showing {(safeMeasurePage - 1) * FIGURES_PER_PAGE + 1}–
                  {Math.min(data.measures.length, safeMeasurePage * FIGURES_PER_PAGE)} of{' '}
                  {data.measures.length} measures · page {safeMeasurePage} of {measurePages}. Every
                  figure stays available across these pages.
                </span>
                <button
                  type="button"
                  disabled={safeMeasurePage >= measurePages}
                  onClick={() => setMeasurePage(safeMeasurePage + 1)}
                >
                  Next page
                </button>
              </div>
            )}
            <div className="trust-figures">
              {visibleMeasures.map((measure) => (
                <MeasureCard key={measure.key} measure={measure} sources={sources} code={data.code} />
              ))}
            </div>
          </>
        )}
        {data.not_held && data.not_held.length > 0 && (
          <div className="trust-figures trust-not-held">
            {data.not_held.map((item) => (
              <section className="trust-figure is-not-held" key={item.key} aria-label={item.label}>
                <div className="trust-figure-head">
                  <h3 className="label">{item.label}</h3>
                  <span className="glance-chip flat">Not held</span>
                </div>
                <p className="fine trust-note">{item.why}</p>
                {NOT_HELD_SOURCES[item.key] && (
                  <p className="fine trust-not-held-source">
                    Source:{' '}
                    <a
                      href={NOT_HELD_SOURCES[item.key].url}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {NOT_HELD_SOURCES[item.key].label} ↗
                    </a>
                  </p>
                )}
              </section>
            ))}
          </div>
        )}
      </section>

      <section id="trust-comparable" className="trust-section trust-comparables" aria-labelledby="trust-comparable-title">
        <div className="chart-title">
          <h2 className="label" id="trust-comparable-title">Comparable figures</h2>
          <span className="fine">Raw counts next to a ratio</span>
        </div>
        {data.comparable.length === 0 ? (
          <p className="muted">No comparable figure is held for this trust.</p>
        ) : (
          <div className="trust-figures">
            {data.comparable.map((measure) => (
              <section className="trust-figure" key={measure.key} aria-label={measure.label}>
                <div className="trust-figure-head">
                  <h3 className="label">{measure.label}</h3>
                  <span className="trust-latest">
                    {formatFigure(measure.latest, measure.unit)}
                  </span>
                </div>
                <p className="fine">
                  {periodLabel(measure.values[measure.values.length - 1]?.[0] ?? null)}
                  {measure.change !== null && ` · ${formatDelta(measure.change, measure.unit)}`}
                </p>
                <p className="fine trust-note">{comparableNote(measure.key)}</p>
              </section>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  fetchDirectoryIndex,
  fetchGlance,
  fetchProviderSearch,
  fetchSiteIndex,
} from '../api/client';
import type { ScopeSearchRow } from '../api/types';
import { PageBriefing } from '../components/PageBriefing';
import { SavedViews } from '../components/SavedViews';
import { TrustRanking } from '../components/TrustRanking';
import { formatNumber, typeLabel } from '../lib/format';
import { formatMeasure } from '../lib/glance';
import { readLastArea } from '../lib/lastArea';
import {
  buildRankings,
  rankingMetrics,
  worstFirstDirection,
  type RankDirection,
} from '../lib/rankings';
import { REGIONS, searchBucket } from '../lib/scope';
import { filterTrustSummaries, periodLabel } from '../lib/trusts';
import { useDebouncedValue } from '../lib/useDebounced';
import './HubPage.css';

const ROLES = [
  {
    id: 'ceo',
    label: 'Trust CEO / ops director',
    decision: 'Where is the pressure, why is it there, and is it real enough to act on?',
    cards: [
      {
        title: 'Triage the pressure',
        href: '/triage',
        start: 'Start here',
        description: 'Rank every trust by the monthly pressure score, then open your own.',
      },
      {
        title: 'Diagnose the flow',
        href: '/diagnose',
        start: 'Then',
        description: 'See which of the four flow stages breaks first and what local capacity looks like.',
      },
      {
        title: 'Validate the exception',
        href: '/validate',
        start: 'Before acting',
        description: 'Check the correction, the sample size and the caveat behind the flag.',
      },
      {
        title: 'Simulate one driver',
        href: '/simulate',
        start: 'Test a lever',
        description: 'Move one published driver to a median and read the arithmetic limit.',
      },
    ],
  },
  {
    id: 'icb',
    label: 'ICB or region',
    decision: 'Which trusts in my area need a conversation, and what does the spread hide?',
    cards: [
      {
        title: 'Open the area',
        href: '/systems',
        start: 'Start here',
        description: 'Roll every measure up to the ICB or region, with the best and worst trust.',
      },
      {
        title: 'Rank the trusts',
        href: '/triage',
        start: 'Find the tail',
        description: 'Order the trusts in the area by pressure and by any published measure.',
      },
      {
        title: 'Check the queue',
        href: '/exceptions',
        start: 'Check the data',
        description: 'See which flags survive the correction and which are held by the gate.',
      },
      {
        title: 'Local capacity',
        href: '/capacity',
        start: 'Read the context',
        description: 'Count GP practices and care homes inside each acute catchment.',
      },
    ],
  },
  {
    id: 'national',
    label: 'National team / analyst',
    decision: 'What changed nationally, what is a real signal, and what can the data not answer?',
    cards: [
      {
        title: 'The national picture',
        href: '/at-a-glance',
        start: 'Start here',
        description: 'Monthly SPC charts for A&E, RTT, cancer, diagnostics and critical care.',
      },
      {
        title: 'Separate signal from noise',
        href: '/signals',
        start: 'Test the flag',
        description: 'Read the funnel, the correction and the estimator sensitivity.',
      },
      {
        title: 'Coupling and the lead test',
        href: '/coupling',
        start: 'Check association',
        description: 'See which pairs move together and why no causal claim is made.',
      },
      {
        title: 'Standards',
        href: '/standards',
        start: 'Set the target',
        description: 'Show every trust’s distance from its published standard.',
      },
    ],
  },
  {
    id: 'patient',
    label: 'Patient or GP',
    decision: 'What are the nearby options, how long are they waiting, and which one is best for me?',
    cards: [
      {
        title: 'Choose nearby care',
        href: '/choose',
        start: 'Start here',
        description: 'Enter a postcode and radius to rank measured NHS options and list the independent ones.',
      },
      {
        title: 'Find the nearest trust',
        href: '/postcode',
        start: 'Quick look',
        description: 'See the nearest NHS trusts and their latest published figures.',
      },
      {
        title: 'Read the waits standard',
        href: '/standards',
        start: 'Understand the target',
        description: 'See what the 18-week and diagnostic standards mean.',
      },
      {
        title: 'The national picture',
        href: '/at-a-glance',
        start: 'Put it in context',
        description: 'Compare the local figures with England as a whole.',
      },
    ],
  },
] as const;

function normalise(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function HubPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const roleParam = params.get('role');
  const activeRole = ROLES.find((role) => role.id === roleParam) ?? ROLES[0];
  const pickRole = (id: string) => {
    const next = new URLSearchParams(params);
    next.set('role', id);
    setParams(next, { replace: true });
  };
  const [area, setArea] = useState('');
  const [postcode, setPostcode] = useState('');
  const [trustSearch, setTrustSearch] = useState('');
  const [providerSearch, setProviderSearch] = useState('');
  const [providerRegion, setProviderRegion] = useState('');
  const [providerType, setProviderType] = useState('');
  const [providerRating, setProviderRating] = useState('');
  const [struggleKey, setStruggleKey] = useState('ae_4h');
  const providerQuery = useDebouncedValue(providerSearch, 180);

  const { data: glance } = useQuery({ queryKey: ['glance'], queryFn: fetchGlance });
  const { data: directory } = useQuery({
    queryKey: ['directory-index'],
    queryFn: fetchDirectoryIndex,
    staleTime: Infinity,
  });
  const { data: index } = useQuery({
    queryKey: ['site-index'],
    queryFn: fetchSiteIndex,
    staleTime: Infinity,
  });

  const metrics = useMemo(() => rankingMetrics(index), [index]);
  const rows = useMemo(() => (index ? buildRankings(index) : []), [index]);
  const sortKey =
    params.get('sort') && metrics.some((metric) => metric.key === params.get('sort'))
      ? (params.get('sort') as string)
      : 'pressure';
  const direction: RankDirection = params.get('order') === 'asc' ? 'asc' : 'desc';
  const struggleMetric =
    metrics.find((metric) => metric.key === struggleKey) ??
    metrics.find((metric) => metric.key === 'ae_4h') ??
    metrics[0];

  const setRankSort = (metricKey: string, nextDirection: RankDirection) => {
    const next = new URLSearchParams(params);
    next.set('sort', metricKey);
    next.set('order', nextDirection);
    setParams(next, { replace: true });
  };

  const trustMatches = useMemo(() => {
    if (!index || trustSearch.trim().length < 2) return [];
    return filterTrustSummaries(index.trusts, { query: trustSearch }).slice(0, 5);
  }, [index, trustSearch]);

  const openTrust = (event: FormEvent) => {
    event.preventDefault();
    const needle = trustSearch.trim().toLowerCase();
    if (!needle) return;
    const chosen =
      trustMatches.find((trust) => trust.code.toLowerCase() === needle) ?? trustMatches[0];
    if (chosen) navigate(`/trusts/${chosen.code}`);
  };

  const lastArea = useMemo(readLastArea, []);
  const lastAreaInfo = useMemo(() => {
    if (!lastArea || !index) return null;
    if (lastArea.kind === 'icb') {
      const icb = index.systems?.icbs.find((item) => item.code === lastArea.code);
      if (!icb) return null;
      return { name: icb.name, href: `/systems?icb=${icb.code}` };
    }
    const region = REGIONS.find((item) => item.code === lastArea.code);
    if (!region) return null;
    return { name: region.name, href: `/systems?region=${region.code}` };
  }, [index, lastArea]);
  const lastAreaTrusts = useMemo(() => {
    if (!lastArea || !index) return [];
    return index.trusts
      .filter((trust) =>
        lastArea.kind === 'icb' ? trust.icb === lastArea.code : trust.region === lastAreaInfo?.name,
      )
      .sort((left, right) => left.name.localeCompare(right.name, 'en-GB'))
      .slice(0, 5);
  }, [index, lastArea, lastAreaInfo?.name]);

  const bucket = searchBucket(providerQuery);
  const { data: providerRows } = useQuery({
    queryKey: ['provider-search', bucket],
    queryFn: () => fetchProviderSearch(bucket as string),
    enabled: providerQuery.trim().length >= 2 && bucket !== null,
    staleTime: Infinity,
  });
  const providerHits = useMemo(() => {
    const needle = normalise(providerQuery);
    if (needle.length < 2) return [] as ScopeSearchRow[];
    return ((providerRows ?? []) as ScopeSearchRow[])
      .filter((row) => normalise(`${row[1]} ${row[2] ?? ''}`).includes(needle))
      .slice(0, 4);
  }, [providerQuery, providerRows]);

  const openProvider = (event: FormEvent) => {
    event.preventDefault();
    if (providerHits[0]) navigate(`/providers?provider=${providerHits[0][0]}`);
  };

  const openProviderDirectory = (event: FormEvent) => {
    event.preventDefault();
    const next = new URLSearchParams();
    if (providerRegion) next.set('region', providerRegion);
    if (providerType) next.set('type', providerType);
    if (providerRating) next.set('rating', providerRating);
    navigate(`/explore?${next.toString()}`);
  };

  const openArea = (event: FormEvent) => {
    event.preventDefault();
    if (!area) return;
    const [kind, code] = area.split(':');
    navigate(`/systems?${kind}=${code}`);
  };

  const openPostcode = (event: FormEvent) => {
    event.preventDefault();
    if (postcode.trim()) {
      navigate(`/postcode?postcode=${encodeURIComponent(postcode.trim())}`);
    }
  };

  const openWorst = (event: FormEvent) => {
    event.preventDefault();
    navigate(`/trusts?sort=${struggleMetric.key}&order=${worstFirstDirection(struggleMetric)}`);
  };

  return (
    <div className="container page home-page">
      <header className="page-head home-head">
        <p className="eyebrow">Provider Atlas · England</p>
        <h1 className="display">What do you want to do?</h1>
        <p className="lede">
          England&apos;s NHS trusts, integrated care boards (ICBs) and providers, with monthly
          published figures. Every figure names its source.
        </p>
        <p className="fine home-sources">
          Trust figures: NHS England statistics. Provider records: NHS England Organisation Data
          Service and the Care Quality Commission. International comparison: OECD.
        </p>
      </header>

      <PageBriefing page="home" />

      <section className="role-journeys" aria-label="Choose your role">
        <div className="chart-title">
          <h2 className="label">Start with your decision</h2>
          <span className="fine">Four roles, one working path</span>
        </div>
        <div className="role-tabs" role="tablist" aria-label="Roles">
          {ROLES.map((role) => (
            <button
              key={role.id}
              type="button"
              role="tab"
              aria-selected={role.id === activeRole.id}
              className={`role-tab${role.id === activeRole.id ? ' is-active' : ''}`}
              onClick={() => pickRole(role.id)}
            >
              <span className="role-tab-label">{role.label}</span>
              <span className="role-tab-decision">{role.decision}</span>
            </button>
          ))}
        </div>
        <div className="role-panel" role="tabpanel" aria-label={activeRole.label}>
          {activeRole.cards.map((card, index) => (
            <Link className="role-card" key={card.href} to={card.href}>
              <span className="role-card-start">
                {index === 0 ? 'Start here' : card.start}
              </span>
              <span className="role-card-title">{card.title}</span>
              <span className="role-card-text">{card.description}</span>
              <span className="role-card-arrow" aria-hidden="true">
                →
              </span>
            </Link>
          ))}
        </div>
      </section>

      <div className="home-all-head">
        <h2 className="label">All views</h2>
        <p className="fine">
          Every earlier route is still here. These are the full tables and reference pages behind the
          four steps.
        </p>
      </div>

      <section className="journeys" aria-label="Ways to use the atlas">
        <article className="journey journey-rank" aria-labelledby="journey-rank">
          <div className="journey-head">
            <span className="journey-number" aria-hidden="true">
              01
            </span>
            <div>
              <h2 id="journey-rank">Rank every trust</h2>
              <p>
                All {index?.trust_count ?? 202} providers in one table, ordered by pressure by default
                or by any measure we hold.
              </p>
            </div>
          </div>
          <TrustRanking
            metrics={metrics}
            rows={rows}
            metricKey={sortKey}
            direction={direction}
            onSort={setRankSort}
            fullListHref={`/trusts?sort=${sortKey}&order=${direction}`}
          />
        </article>

        <div className="journey-grid">
          <article className="journey journey-card" aria-labelledby="journey-trust">
            <div className="journey-head">
              <span className="journey-number" aria-hidden="true">
                02
              </span>
              <div>
                <h2 id="journey-trust">Look up my trust</h2>
                <p>Search by name or ODS code and go straight to the trust&apos;s page.</p>
              </div>
            </div>

            <form className="home-form" onSubmit={openTrust}>
              <label className="field">
                <span>Trust name or ODS code</span>
                <input
                  type="search"
                  value={trustSearch}
                  onChange={(event) => setTrustSearch(event.target.value)}
                  placeholder="Barts Health or R1H"
                />
              </label>
              <button type="submit" className="button-link" disabled={trustMatches.length === 0}>
                Open trust
              </button>
            </form>

            {trustMatches.length > 0 && (
              <ul className="home-hits" aria-label="Trust search results">
                {trustMatches.map((trust) => (
                  <li key={trust.code}>
                    <Link to={`/trusts/${trust.code}`}>{trust.name}</Link>
                    <span className="fine">
                      {trust.code}
                      {trust.region ? ` · ${trust.region}` : ''}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {trustSearch.trim().length >= 2 && trustMatches.length === 0 && (
              <p className="fine" role="status">
                No trust matches that name or code.
              </p>
            )}

            {lastAreaInfo && lastAreaTrusts.length > 0 && (
              <div className="home-last-area">
                <p className="label">Last area: {lastAreaInfo.name}</p>
                <ul>
                  {lastAreaTrusts.map((trust) => (
                    <li key={trust.code}>
                      <Link to={`/trusts/${trust.code}`}>{trust.name}</Link>
                    </li>
                  ))}
                </ul>
                <Link className="button-link" to={lastAreaInfo.href}>
                  Open the area →
                </Link>
              </div>
            )}
          </article>

          <article className="journey journey-card" aria-labelledby="journey-area">
            <div className="journey-head">
              <span className="journey-number" aria-hidden="true">
                03
              </span>
              <div>
                <h2 id="journey-area">Look up my area</h2>
                <p>Choose a region or ICB, or use a postcode to find the trusts near it.</p>
              </div>
            </div>

            <form className="home-form" onSubmit={openArea}>
              <label className="field">
                <span>Region or ICB</span>
                <select value={area} onChange={(event) => setArea(event.target.value)}>
                  <option value="">Choose an area…</option>
                  <optgroup label="Regions">
                    {REGIONS.map((region) => (
                      <option key={region.code} value={`region:${region.code}`}>
                        {region.name}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="ICBs">
                    {(index?.systems?.icbs ?? []).map((icb) => (
                      <option key={icb.code} value={`icb:${icb.code}`}>
                        {icb.name}
                      </option>
                    ))}
                  </optgroup>
                </select>
              </label>
              <button type="submit" className="button-link" disabled={!area}>
                Open area
              </button>
            </form>

            <form className="home-form home-form-tight" onSubmit={openPostcode}>
              <label className="field">
                <span>Or a postcode</span>
                <input
                  type="text"
                  value={postcode}
                  onChange={(event) => setPostcode(event.target.value)}
                  placeholder="M1 1AA"
                  autoComplete="postal-code"
                />
              </label>
              <button type="submit" className="button-link">
                Find trusts
              </button>
            </form>
          </article>

          <article className="journey journey-card" aria-labelledby="journey-provider">
            <div className="journey-head">
              <span className="journey-number" aria-hidden="true">
                04
              </span>
              <div>
                <h2 id="journey-provider">Find a provider</h2>
                <p>
                  Search {directory ? formatNumber(directory.total) : 'the'} providers by name or
                  postcode. Filter by type or CQC rating in the directory.
                </p>
              </div>
            </div>

            <form className="home-form" onSubmit={openProvider}>
              <label className="field">
                <span>Provider name or postcode</span>
                <input
                  type="search"
                  value={providerSearch}
                  onChange={(event) => setProviderSearch(event.target.value)}
                  placeholder="Care home, GP, pharmacy…"
                />
              </label>
              <button type="submit" className="button-link" disabled={providerHits.length === 0}>
                Open provider
              </button>
            </form>

            {providerHits.length > 0 && (
              <ul className="home-hits" aria-label="Provider search results">
                {providerHits.map((row) => (
                  <li key={row[0]}>
                    <Link to={`/providers?provider=${row[0]}`}>{row[1]}</Link>
                    <span className="fine">
                      {[typeLabel(row[4]), row[2], row[3]].filter(Boolean).join(' · ')}
                    </span>
                  </li>
                ))}
              </ul>
            )}

            <form className="home-form home-form-tight home-provider-filters" onSubmit={openProviderDirectory}>
              <label className="field">
                <span>Provider region</span>
                <select value={providerRegion} onChange={(event) => setProviderRegion(event.target.value)}>
                  <option value="">All regions</option>
                  {REGIONS.map((region) => (
                    <option key={region.code} value={region.code}>
                      {region.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Provider type</span>
                <select value={providerType} onChange={(event) => setProviderType(event.target.value)}>
                  <option value="">All types</option>
                  {(directory?.types ?? []).map((item) => (
                    <option key={item.type} value={item.type}>
                      {typeLabel(item.type)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>CQC rating</span>
                <select value={providerRating} onChange={(event) => setProviderRating(event.target.value)}>
                  <option value="">All ratings</option>
                  {(directory?.ratings ?? []).map((item) => (
                    <option key={item.rating} value={item.rating}>
                      {item.rating}
                    </option>
                  ))}
                </select>
              </label>
              <button type="submit" className="button-link">
                Browse matching providers
              </button>
            </form>
          </article>

          <article className="journey journey-card" aria-labelledby="journey-watch">
            <div className="journey-head">
              <span className="journey-number" aria-hidden="true">
                05
              </span>
              <div>
                <h2 id="journey-watch">See who is struggling</h2>
                <p>Open the monthly watch list, or rank the bottom of any measure.</p>
              </div>
            </div>

            <Link className="button-link journey-entry" to="/watch">
              Open the watch list →
            </Link>

            <form className="home-form home-form-tight" onSubmit={openWorst}>
              <label className="field">
                <span>Worst performers by</span>
                <select
                  value={struggleMetric?.key ?? 'ae_4h'}
                  onChange={(event) => setStruggleKey(event.target.value)}
                >
                  {metrics
                    .filter((metric) => metric.key !== 'pressure')
                    .map((metric) => (
                      <option key={metric.key} value={metric.key}>
                        {metric.label}
                      </option>
                    ))}
                </select>
              </label>
              <button type="submit" className="button-link">
                Show worst
              </button>
            </form>
          </article>

          <article className="journey journey-card" aria-labelledby="journey-standards">
            <div className="journey-head">
              <span className="journey-number" aria-hidden="true">
                06
              </span>
              <div>
                <h2 id="journey-standards">Compare with the standards</h2>
                <p>See where every trust sits against its A&amp;E, RTT and cancer target.</p>
              </div>
            </div>
            <Link className="button-link journey-entry" to="/standards">
              Open the standards page →
            </Link>
          </article>

          <article className="journey journey-card" aria-labelledby="journey-international">
            <div className="journey-head">
              <span className="journey-number" aria-hidden="true">
                07
              </span>
              <div>
                <h2 id="journey-international">See how England compares</h2>
                <p>Compare England with other countries on five international measures.</p>
              </div>
            </div>
            <Link className="button-link journey-entry" to="/international">
              Open the international page →
            </Link>
          </article>

          <article className="journey journey-card" aria-labelledby="journey-finance">
            <div className="journey-head">
              <span className="journey-number" aria-hidden="true">
                08
              </span>
              <div>
                <h2 id="journey-finance">Follow the money</h2>
                <p>See planned and actual finance, and the rule behind every finance-held segment.</p>
              </div>
            </div>
            <Link className="button-link journey-entry" to="/finance/oversight">
              Open the finance view →
            </Link>
          </article>

          <article className="journey journey-card" aria-labelledby="journey-capacity">
            <div className="journey-head">
              <span className="journey-number" aria-hidden="true">
                09
              </span>
              <div>
                <h2 id="journey-capacity">See the local care capacity</h2>
                <p>Count the GP practices and care homes inside every acute catchment, and test the back-door label.</p>
              </div>
            </div>
            <Link className="button-link journey-entry" to="/capacity">
              Open local capacity →
            </Link>
          </article>

          <article className="journey journey-card" aria-labelledby="journey-workforce">
            <div className="journey-head">
              <span className="journey-number" aria-hidden="true">
                10
              </span>
              <div>
                <h2 id="journey-workforce">Read staffing against work</h2>
                <p>Staff in post, sickness, agency and bank targets, and activity per person.</p>
              </div>
            </div>
            <Link className="button-link journey-entry" to="/workforce">
              Open the workforce view →
            </Link>
          </article>
        </div>
      </section>

      <SavedViews limit={3} />

      <section className="hub-headlines" aria-label="Headline national figures">
        <div className="chart-title">
          <h2 className="label">The country at a glance</h2>
          <span className="fine">Latest published month for each figure</span>
        </div>
        {glance?.headline?.length ? (
          <div className="hub-stats">
            {glance.headline.slice(0, 5).map((item) => (
              <Link className="hub-stat" key={item.key} to="/at-a-glance?scope=national">
                <span className="k">{item.label}</span>
                <span className="v">{formatMeasure(item.value, item.unit)}</span>
                <span className="hub-when">{periodLabel(item.period)}</span>
              </Link>
            ))}
          </div>
        ) : (
          <p className="fine">The headline figures are not in this build.</p>
        )}
      </section>

      <section className="hub-areas" aria-label="Areas under the most pressure">
        <div className="chart-title">
          <h2 className="label">Areas under the most pressure</h2>
          <span className="fine">Five worst and five best ICBs, latest month</span>
        </div>
        <div className="hub-area-cols">
          <div>
            <h3 className="label">Most pressure</h3>
            <ol>
              {(index?.systems?.icbs ?? []).slice(0, 5).map((icb) => (
                <li key={icb.code}>
                  <Link to={`/pressure?icb=${icb.code}`}>{icb.name}</Link>
                  <span className="mono">
                    {icb.pressure === null ? '—' : icb.pressure.toFixed(1)} of {icb.pressure_max}
                  </span>
                </li>
              ))}
            </ol>
          </div>
          <div>
            <h3 className="label">Least pressure</h3>
            <ol>
              {(index?.systems?.icbs ?? [])
                .slice(-5)
                .reverse()
                .map((icb) => (
                  <li key={icb.code}>
                    <Link to={`/pressure?icb=${icb.code}`}>{icb.name}</Link>
                    <span className="mono">
                      {icb.pressure === null ? '—' : icb.pressure.toFixed(1)} of {icb.pressure_max}
                    </span>
                  </li>
                ))}
            </ol>
          </div>
        </div>
      </section>
    </div>
  );
}

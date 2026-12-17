import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  fetchManifest,
  fetchParents,
  fetchProvider,
  fetchProviderSearch,
  fetchSiteIndex,
  fetchTrust,
} from '../api/client';
import type { ManifestPayload, SiteIndex } from '../api/types';
import { MeasureSourceLink } from '../components/MeasureSourceLink';
import {
  buildRankLookup,
  formatDataValue,
  latestPoint,
  rankFor,
  sourceMap,
  type RankLookup,
} from '../lib/dataDoor';
import { providerTypeLabel, typeLabel } from '../lib/format';
import { rankingMetrics, type RankingMetric } from '../lib/rankings';
import { searchBucket } from '../lib/scope';
import { useDebouncedValue } from '../lib/useDebounced';

const KEY_METRIC_KEYS = [
  'ae_4h',
  'rtt_18_weeks',
  'cancer_62d',
  'diagnostics_6_weeks',
  'beds_occupancy',
  'delayed_share',
];

function keyMetricsFor(index: SiteIndex | undefined): RankingMetric[] {
  if (!index) return [];
  const all = rankingMetrics(index);
  return KEY_METRIC_KEYS.map((key) => all.find((metric) => metric.key === key)).filter(
    (metric): metric is RankingMetric => Boolean(metric),
  );
}

function TrustProfile({
  code,
  index,
  manifest,
  lookup,
}: {
  code: string;
  index: SiteIndex | undefined;
  manifest: ManifestPayload | undefined;
  lookup: RankLookup | null;
}) {
  const { data: detail, isPending, isError } = useQuery({
    queryKey: ['trust', code],
    queryFn: () => fetchTrust(code),
    staleTime: Infinity,
    retry: false,
  });
  const sources = useMemo(() => sourceMap(manifest), [manifest]);

  if (isPending) {
    return (
      <section className="data-panel" aria-label="Trust profile">
        <p className="data-status">Loading the profile for {code}…</p>
      </section>
    );
  }

  if (isError || !detail) {
    return (
      <section className="data-panel" aria-label="Trust profile">
        <h2>No profile is held for {code}.</h2>
        <p className="data-note">
          The code may not be in the atlas index. Search again or return to{' '}
          <Link to="/data/find">Find my provider</Link>.
        </p>
      </section>
    );
  }

  const typeText = providerTypeLabel(detail.provider_type, detail.provider_type_label);
  const measuresByKey = new Map(detail.measures.map((measure) => [measure.key, measure]));
  const keyMetrics = keyMetricsFor(index);
  const noMeasures = detail.has_published_measures === false || detail.measures.length === 0;

  return (
    <section className="data-profile" aria-label={`${detail.name} profile`}>
      <div className="data-profile-head">
        <div>
          <p className="data-eyebrow">Trust profile</p>
          <h2>{detail.name}</h2>
          <p className="data-profile-meta">
            {detail.code} · {typeText}
            {detail.region ? ` · ${detail.region}` : ''}
            {detail.postcode ? ` · ${detail.postcode}` : ''}
          </p>
        </div>
        <div className="data-profile-actions">
          <Link className="data-button data-button--secondary" to={`/trusts/${detail.code}`}>
            Open full atlas profile <span aria-hidden="true">→</span>
          </Link>
          <Link className="data-button data-button--secondary" to={`/data/compare?codes=${detail.code}`}>
            Compare this provider <span aria-hidden="true">→</span>
          </Link>
        </div>
      </div>

      {detail.pressure && (
        <section className="data-section" aria-labelledby="pressure-title">
          <div className="data-section-head">
            <h2 id="pressure-title">Pressure score</h2>
            <p className="data-note">
              Provider Atlas monthly score out of {detail.pressure.max}, built from{' '}
              {detail.pressure.parts.length} published measures. Latest period{' '}
              {detail.pressure.period}.
            </p>
          </div>
          <div className="data-fact-grid">
            <div>
              <span>Score</span>
              <b>
                {detail.pressure.score} of {detail.pressure.max}
              </b>
              <small>{detail.pressure.band}</small>
            </div>
            <div>
              <span>Rank</span>
              <b>
                {detail.pressure.ranked !== null
                  ? `${detail.pressure.ranked} of ${detail.pressure.of}`
                  : 'No rank held'}
              </b>
              <small>within {typeText}</small>
            </div>
            <div>
              <span>Period</span>
              <b>{detail.pressure.period}</b>
              <small>latest month in the score</small>
            </div>
          </div>
          <div
            className="data-table-wrap"
            tabIndex={0}
            role="region"
            aria-label={`Pressure score parts for ${detail.name}`}
          >
            <table className="data-table">
              <caption className="data-caption">
                The published measures in the monthly pressure score. Each part keeps its own
                period and source.
              </caption>
              <thead>
                <tr>
                  <th scope="col">Measure</th>
                  <th scope="col">Value</th>
                  <th scope="col">Period</th>
                  <th scope="col">Rule</th>
                  <th scope="col">Source</th>
                </tr>
              </thead>
              <tbody>
                {detail.pressure.parts.map((part) => (
                  <tr key={part.key}>
                    <th scope="row">{part.label}</th>
                    <td>{formatDataValue(part.value, part.unit)}</td>
                    <td>{part.period}</td>
                    <td>{part.rule}</td>
                    <td>{part.source}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="data-note">
            Pressure is the atlas monthly score, not a CQC rating.{' '}
            <Link to="/pressure">How the pressure score works →</Link>
          </p>
        </section>
      )}

      {noMeasures ? (
        <section className="data-panel" aria-label="Measures not held">
          <h2>No published measure is held for this trust.</h2>
          <p>
            {detail.no_measures_note ??
              'The atlas does not hold a measure for this provider in this build, so no value or rank is shown.'}
          </p>
          {detail.not_held && detail.not_held.length > 0 && (
            <ul className="data-list">
              {detail.not_held.map((item) => (
                <li key={item.key}>
                  <b>{item.label}:</b> {item.why}
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : (
        <>
          <section className="data-section" aria-labelledby="key-metrics-title">
            <div className="data-section-head">
              <h2 id="key-metrics-title">Key metrics</h2>
              <p className="data-note">
                Latest value held for this trust, the period of that value, the published source,
                and the rank within {typeText} where one is held. Ranks run worst value first among
                trusts with a value, as on the atlas league table.
              </p>
            </div>
            {!index ? (
              <p className="data-status">Loading the ranking measures…</p>
            ) : (
              <div
                className="data-table-wrap"
                tabIndex={0}
                role="region"
                aria-label={`Key metrics for ${detail.name}`}
              >
                <table className="data-table">
                  <caption className="data-caption">
                    Key metrics for {detail.name}. A missing measure is shown as not held, not as
                    zero.
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">Measure</th>
                      <th scope="col">Latest value</th>
                      <th scope="col">Period</th>
                      <th scope="col">Source</th>
                      <th scope="col">Rank</th>
                    </tr>
                  </thead>
                  <tbody>
                    {keyMetrics.map((metric) => {
                      const measure = measuresByKey.get(metric.key);
                      const latest = latestPoint(measure);
                      const rank = rankFor(lookup, metric.key, detail.code);
                      return (
                        <tr key={metric.key}>
                          <th scope="row">
                            {metric.label}
                            <span className="subline">{metric.unit}</span>
                          </th>
                          <td>{latest ? formatDataValue(latest.value, metric.unit) : 'Not held'}</td>
                          <td>{latest ? latest.period : 'Not held'}</td>
                          <td>
                            <MeasureSourceLink source={sources.get(metric.key)} />
                          </td>
                          <td>
                            {latest && rank ? (
                              <>
                                <span className="data-rank">
                                  Rank {rank.rank} of {rank.of}
                                </span>
                                <span className="subline">within {typeText} · worst first</span>
                              </>
                            ) : (
                              'No rank held'
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {detail.measures.length > 0 && (
            <details className="data-details">
              <summary>All measures held for this provider ({detail.measures.length})</summary>
              <p className="data-note">
                Every measure in the trust file, with its latest value, period, source and rank
                where the metric is in the ranked set.
              </p>
              <div
                className="data-table-wrap"
                tabIndex={0}
                role="region"
                aria-label={`All measures for ${detail.name}`}
              >
                <table className="data-table">
                  <caption className="data-caption">
                    All measures in the trust file for {detail.name}.
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">Measure</th>
                      <th scope="col">Latest value</th>
                      <th scope="col">Period</th>
                      <th scope="col">Source</th>
                      <th scope="col">Rank</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detail.measures.map((measure) => {
                      const latest = latestPoint(measure);
                      const rank = rankFor(lookup, measure.key, detail.code);
                      return (
                        <tr key={measure.key}>
                          <th scope="row">
                            {measure.label}
                            <span className="subline">{measure.unit}</span>
                          </th>
                          <td>{latest ? formatDataValue(latest.value, measure.unit) : 'Not held'}</td>
                          <td>{latest ? latest.period : 'Not held'}</td>
                          <td>
                            <MeasureSourceLink source={sources.get(measure.key)} />
                          </td>
                          <td>
                            {latest && rank ? (
                              <>
                                <span className="data-rank">
                                  Rank {rank.rank} of {rank.of}
                                </span>
                                <span className="subline">within {typeText} · worst first</span>
                              </>
                            ) : (
                              'No rank held'
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </details>
          )}
        </>
      )}
    </section>
  );
}

function ProviderProfile({ id }: { id: string }) {
  const numericId = Number(id);
  const valid = Number.isFinite(numericId) && numericId > 0;
  const { data: detail, isPending, isError } = useQuery({
    queryKey: ['provider', numericId],
    queryFn: () => fetchProvider(numericId),
    enabled: valid,
    staleTime: Infinity,
    retry: false,
  });
  const { data: parents } = useQuery({
    queryKey: ['parents'],
    queryFn: fetchParents,
    staleTime: Infinity,
    retry: false,
  });
  const { data: index } = useQuery({
    queryKey: ['site-index'],
    queryFn: fetchSiteIndex,
    staleTime: Infinity,
  });

  if (!valid) {
    return (
      <section className="data-panel" aria-label="Provider profile">
        <h2>That provider reference is not valid.</h2>
        <p className="data-note">
          Search again from <Link to="/data/find">Find my provider</Link>.
        </p>
      </section>
    );
  }

  if (isPending) {
    return (
      <section className="data-panel" aria-label="Provider profile">
        <p className="data-status">Loading the provider profile…</p>
      </section>
    );
  }

  if (isError || !detail) {
    return (
      <section className="data-panel" aria-label="Provider profile">
        <h2>No directory profile is held for provider {id}.</h2>
        <p className="data-note">
          Search again from <Link to="/data/find">Find my provider</Link>.
        </p>
      </section>
    );
  }

  const provider = detail.provider;
  const parentCode = parents?.[String(id)]?.[0] ?? null;
  const parentTrust = parentCode ? index?.trusts.find((trust) => trust.code === parentCode) : undefined;
  const address = [provider.address1, provider.address2, provider.address3, provider.town, provider.postcode]
    .filter(Boolean)
    .join(', ');

  return (
    <section className="data-profile" aria-label={`${provider.name} profile`}>
      <div className="data-profile-head">
        <div>
          <p className="data-eyebrow">Provider profile</p>
          <h2>{provider.name}</h2>
          <p className="data-profile-meta">
            {typeLabel(provider.type)}
            {provider.ods_code ? ` · ODS code ${provider.ods_code}` : ''}
            {provider.region ? ` · ${provider.region}` : ''}
            {provider.postcode ? ` · ${provider.postcode}` : ''}
          </p>
        </div>
        <div className="data-profile-actions">
          <Link className="data-button data-button--secondary" to={`/providers/${provider.id}`}>
            Open full atlas provider page <span aria-hidden="true">→</span>
          </Link>
        </div>
      </div>

      <section className="data-panel" aria-labelledby="provider-metrics-title">
        <h2 id="provider-metrics-title">Metrics at provider level</h2>
        <p>
          This atlas does not hold the key metric series for individual provider sites. Its
          metrics and ranks are published at trust level, so no provider-level value or rank is
          shown here.
        </p>
        {parentTrust ? (
          <p>
            This provider sits under{' '}
            <Link to={`/data/find?trust=${parentTrust.code}`}>
              {parentTrust.name} ({parentTrust.code})
            </Link>
            . Open the trust profile for its key metrics, periods, sources and ranks.
          </p>
        ) : parentCode ? (
          <p className="data-note">
            Parent trust code {parentCode} is not in the atlas trust index, so no trust profile can
            be linked.
          </p>
        ) : (
          <p className="data-note">
            No parent trust is recorded for this provider in the atlas directory, so no trust-level
            metrics can be linked.
          </p>
        )}
      </section>

      <section className="data-section" aria-labelledby="provider-identity-title">
        <div className="data-section-head">
          <h2 id="provider-identity-title">Directory details</h2>
          <p className="data-note">Identity fields from the atlas provider directory.</p>
        </div>
        <div className="data-fact-grid">
          <div>
            <span>Type</span>
            <b>{typeLabel(provider.type)}</b>
            <small>{provider.sector}</small>
          </div>
          <div>
            <span>Status</span>
            <b>{provider.status}</b>
            <small>{provider.record_kind}</small>
          </div>
          <div>
            <span>CQC rating</span>
            <b>{detail.rating?.overall ?? 'Not held'}</b>
            <small>{detail.rating?.overall_date ?? 'No rating date held'}</small>
          </div>
        </div>
        {address && (
          <p className="data-note">
            <b>Address:</b> {address}
          </p>
        )}
      </section>
    </section>
  );
}

export function DataFindPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedTrust = (searchParams.get('trust') ?? '').toUpperCase();
  const selectedProvider = searchParams.get('provider') ?? '';
  const [query, setQuery] = useState('');
  const debounced = useDebouncedValue(query, 250);
  const needle = debounced.trim().toLowerCase();
  const bucket = searchBucket(debounced);
  const searchEnabled = needle.length >= 2 && bucket !== null;

  const { data: index } = useQuery({
    queryKey: ['site-index'],
    queryFn: fetchSiteIndex,
    staleTime: Infinity,
  });
  const { data: manifest } = useQuery({
    queryKey: ['manifest'],
    queryFn: fetchManifest,
    staleTime: Infinity,
    retry: false,
  });
  const {
    data: providerRows,
    isPending: providerSearchPending,
  } = useQuery({
    queryKey: ['provider-search', bucket],
    queryFn: () => fetchProviderSearch(bucket as string),
    enabled: searchEnabled,
    staleTime: Infinity,
  });

  const lookup = useMemo(() => (index ? buildRankLookup(index) : null), [index]);

  const trustMatches = useMemo(() => {
    if (needle.length < 2) return [];
    return (index?.trusts ?? [])
      .filter((trust) =>
        [trust.name, trust.code, trust.postcode ?? '', trust.town ?? '', trust.region ?? '', trust.icb_name ?? '']
          .join(' ')
          .toLowerCase()
          .includes(needle),
      )
      .slice(0, 8);
  }, [index, needle]);

  const providerMatches = useMemo(() => {
    if (needle.length < 2) return [];
    return (providerRows ?? [])
      .filter((row) => `${row[1]} ${row[2] ?? ''} ${row[3] ?? ''}`.toLowerCase().includes(needle))
      .slice(0, 8)
      .map((row) => ({
        id: row[0],
        name: row[1],
        postcode: row[2],
        region: row[3],
        type: row[4],
        parent: row[5],
      }));
  }, [providerRows, needle]);

  const selectTrust = (code: string) => {
    const next = new URLSearchParams();
    next.set('trust', code);
    setSearchParams(next);
    setQuery('');
  };
  const selectProvider = (id: number) => {
    const next = new URLSearchParams();
    next.set('provider', String(id));
    setSearchParams(next);
    setQuery('');
  };

  const showResults = needle.length >= 2;
  const searching = searchEnabled && providerSearchPending;

  return (
    <div className="data-page">
      <header className="data-hero">
        <p className="data-eyebrow">Data door · Find my provider</p>
        <h1>Find my provider.</h1>
        <p className="data-lede">
          Search a trust or a provider. A trust opens a profile of key metrics with the latest
          value, period, source and rank where the atlas holds one. A provider shows its directory
          details and the trust that holds the metrics.
        </p>
      </header>

      <section className="find-search" aria-labelledby="find-search-title">
        <h2 id="find-search-title">Search</h2>
        <div className="data-field">
          <label htmlFor="data-find-search">Trust or provider name, ODS code or postcode</label>
          <input
            id="data-find-search"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="For example Barts Health, R1H, M1 1AA or a dental practice"
            autoComplete="off"
          />
        </div>
        <p className="data-note">
          Trusts come from the {index ? `${index.trust_count}-trust` : ''} atlas index. Providers
          come from the provider directory search file for the first letter or digit you type.
        </p>

        {showResults && (
          <div className="find-results-wrap" aria-live="polite">
            {searching && <p className="data-status">Searching the provider directory…</p>}
            {!searching && trustMatches.length === 0 && providerMatches.length === 0 && (
              <p className="data-status">No trust or provider matches “{debounced.trim()}”.</p>
            )}

            {trustMatches.length > 0 && (
              <>
                <h3 className="find-result-heading">Trusts</h3>
                <ul className="find-results" aria-label="Trust search results">
                  {trustMatches.map((trust) => (
                    <li key={trust.code}>
                      <button type="button" className="find-result" onClick={() => selectTrust(trust.code)}>
                        <span className="find-result-name">{trust.name}</span>
                        <span className="find-result-meta">
                          {trust.code}
                          {trust.provider_type_label ? ` · ${trust.provider_type_label}` : ''}
                          {trust.region ? ` · ${trust.region}` : ''}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}

            {providerMatches.length > 0 && (
              <>
                <h3 className="find-result-heading">Providers</h3>
                <ul className="find-results" aria-label="Provider search results">
                  {providerMatches.map((provider) => (
                    <li key={provider.id}>
                      <button
                        type="button"
                        className="find-result"
                        onClick={() => selectProvider(provider.id)}
                      >
                        <span className="find-result-name">{provider.name}</span>
                        <span className="find-result-meta">
                          {typeLabel(provider.type)}
                          {provider.postcode ? ` · ${provider.postcode}` : ''}
                          {provider.region ? ` · ${provider.region}` : ''}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}
      </section>

      {(selectedTrust || selectedProvider) && (
        <p className="data-clear">
          <Link to="/data/find">Clear selection and search again</Link>
        </p>
      )}

      {selectedTrust && (
        <TrustProfile code={selectedTrust} index={index} manifest={manifest} lookup={lookup} />
      )}
      {!selectedTrust && selectedProvider && <ProviderProfile id={selectedProvider} />}
      {!selectedTrust && !selectedProvider && (
        <section className="data-panel data-empty" aria-label="How to start">
          <h2>Choose a trust or provider above.</h2>
          <p>
            Start typing at least two characters. Trust results show the metrics profile; provider
            results show where the metrics sit.
          </p>
        </section>
      )}
    </div>
  );
}

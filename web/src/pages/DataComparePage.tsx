import { useQueries, useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { fetchManifest, fetchSiteIndex, fetchTrust } from '../api/client';
import type { SiteIndex, TrustDetail, TrustSummary } from '../api/types';
import { MeasureSourceLink } from '../components/MeasureSourceLink';
import {
  buildRankLookup,
  formatDataValue,
  latestPoint,
  providerTypeOptions,
  rankFor,
  rankingValue,
  sourceMap,
} from '../lib/dataDoor';
import { MAX_COMPARE_TRUSTS, parseCompareParams } from '../lib/compare';
import { providerTypeLabel } from '../lib/format';
import { buildRankings, formatRankingValue, rankingMetrics } from '../lib/rankings';

function ComparePageIntro({ typeText }: { typeText: string }) {
  return (
    <p className="data-lede">
      Pick up to {MAX_COMPARE_TRUSTS} providers and compare key metrics side by side. Each cell
      shows the latest value, its period and the rank within the provider type. Ranks are held
      inside the published type, so a community trust is never ranked against an acute trust.
      {typeText ? ` The picker below starts with ${typeText} trusts.` : ''}
    </p>
  );
}

function CompareCell({
  metricKey,
  code,
  index,
  detail,
  loading,
  failed,
  lookup,
  rankingRows,
}: {
  metricKey: string;
  code: string;
  index: SiteIndex;
  detail: TrustDetail | undefined;
  loading: boolean;
  failed: boolean;
  lookup: ReturnType<typeof buildRankLookup> | null;
  rankingRows: ReturnType<typeof buildRankings>;
}) {
  const metric = rankingMetrics(index).find((item) => item.key === metricKey);

  if (metricKey === 'pressure') {
    const value = rankingValue(rankingRows, code, 'pressure');
    const rank = rankFor(lookup, metricKey, code);
    const period = index.pressure?.period ?? 'Period not held';
    if (value === null) {
      return (
        <td>
          <strong>Not held</strong>
          <span className="subline">No pressure score held</span>
        </td>
      );
    }
    return (
      <td>
        <strong>{Math.round(value)} of {index.pressure?.trusts.find((row) => row.code === code)?.max ?? 16}</strong>
        <span className="subline">{period}</span>
        <span className="subline">{rank ? `Rank ${rank.rank} of ${rank.of}` : 'No rank held'}</span>
      </td>
    );
  }

  if (loading) {
    return (
      <td>
        <span className="data-muted">Loading…</span>
      </td>
    );
  }
  if (failed || !detail) {
    return (
      <td>
        <span className="data-muted">Not available</span>
      </td>
    );
  }
  const measure = detail.measures.find((row) => row.key === metricKey);
  const latest = latestPoint(measure);
  const rank = rankFor(lookup, metricKey, code);
  if (!latest) {
    return (
      <td>
        <strong>Not held</strong>
        <span className="subline">No value for this measure</span>
      </td>
    );
  }
  const text = metric
    ? formatRankingValue(metric, latest.value)
    : formatDataValue(latest.value, measure?.unit ?? '');
  return (
    <td>
      <strong>{text}</strong>
      <span className="subline">{latest.period}</span>
      <span className="subline">{rank ? `Rank ${rank.rank} of ${rank.of}` : 'No rank held'}</span>
    </td>
  );
}

export function DataComparePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialCodes = useMemo(() => parseCompareParams(searchParams).codes, []); // read the bookmark once
  const [codes, setCodes] = useState<string[]>(initialCodes);
  const [providerType, setProviderType] = useState(() => searchParams.get('type') ?? '');
  const [query, setQuery] = useState('');
  const [notice, setNotice] = useState('');

  const { data: index, isPending, isError } = useQuery({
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

  useEffect(() => {
    const next = new URLSearchParams();
    if (codes.length > 0) next.set('codes', codes.join(','));
    if (providerType) next.set('type', providerType);
    if (next.toString() !== searchParams.toString()) {
      setSearchParams(next, { replace: true });
    }
  }, [codes, providerType, searchParams, setSearchParams]);

  const knownCodes = useMemo(
    () => codes.filter((code) => index?.trusts.some((trust) => trust.code === code)),
    [codes, index],
  );
  const selectedTrusts = useMemo(
    () =>
      knownCodes
        .map((code) => index?.trusts.find((trust) => trust.code === code))
        .filter((trust): trust is TrustSummary => Boolean(trust)),
    [knownCodes, index],
  );
  const missingCodes = index ? codes.filter((code) => !knownCodes.includes(code)) : [];

  const trustQueries = useQueries({
    queries: knownCodes.map((code) => ({
      queryKey: ['trust', code],
      queryFn: () => fetchTrust(code),
      staleTime: Infinity,
      retry: false,
    })),
  });
  const stateByCode = new Map<string, { loading: boolean; failed: boolean; detail?: TrustDetail }>();
  knownCodes.forEach((code, position) => {
    const query = trustQueries[position];
    stateByCode.set(code, {
      loading: Boolean(query?.isPending),
      failed: Boolean(query?.isError),
      detail: query?.data,
    });
  });

  const lookup = useMemo(() => (index ? buildRankLookup(index) : null), [index]);
  const rankingRows = useMemo(() => (index ? buildRankings(index) : []), [index]);
  const sources = useMemo(() => sourceMap(manifest), [manifest]);
  const metrics = useMemo(() => (index ? rankingMetrics(index) : []), [index]);

  const matching = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return (index?.trusts ?? [])
      .filter((trust) => !providerType || trust.provider_type === providerType)
      .filter(
        (trust) =>
          !needle ||
          trust.name.toLowerCase().includes(needle) ||
          trust.code.toLowerCase().includes(needle),
      )
      .sort((left, right) => left.name.localeCompare(right.name, 'en-GB'));
  }, [index, providerType, query]);
  const shown = matching.slice(0, 12);

  const toggleCode = (code: string) => {
    setNotice('');
    if (codes.includes(code)) {
      setCodes(codes.filter((item) => item !== code));
      return;
    }
    if (codes.length >= MAX_COMPARE_TRUSTS) {
      setNotice(`You can compare up to ${MAX_COMPARE_TRUSTS} providers at once. Remove one to add another.`);
      return;
    }
    setCodes([...codes, code]);
  };

  if (isPending) {
    return (
      <div className="data-page">
        <header className="data-hero">
          <p className="data-eyebrow">Data door · Compare</p>
          <h1>Compare providers.</h1>
        </header>
        <p className="data-status">Loading the trust index…</p>
      </div>
    );
  }

  if (isError || !index) {
    return (
      <div className="data-page">
        <header className="data-hero">
          <p className="data-eyebrow">Data door · Compare</p>
          <h1>Compare providers.</h1>
        </header>
        <p className="data-status" role="status">
          The trust index is not available in this build, so providers cannot be compared.
        </p>
        <p className="data-note">
          Return to the <Link to="/data">Data door</Link> or try again later.
        </p>
      </div>
    );
  }

  const typeText = providerType ? providerTypeLabel(providerType) : '';
  const typeChoices = providerTypeOptions();
  const matchingText =
    shown.length < matching.length
      ? `Showing ${shown.length} of ${matching.length} matching trusts. Search to narrow the list.`
      : `${matching.length} matching trust${matching.length === 1 ? '' : 's'} shown.`;

  return (
    <div className="data-page">
      <header className="data-hero">
        <p className="data-eyebrow">
          Data door · Compare{typeText ? ` · ${typeText}` : ''}
        </p>
        <h1>{typeText === 'Acute' ? 'Acute provider performance comparison' : 'Compare providers.'}</h1>
        <ComparePageIntro typeText={typeText} />
      </header>

      <section className="compare-picker" aria-labelledby="compare-picker-title">
        <div className="data-section-head">
          <h2 id="compare-picker-title">Pick providers</h2>
          <p className="data-note">
            Tick up to {MAX_COMPARE_TRUSTS} providers. The table updates below as you choose.
          </p>
        </div>
        <div className="compare-controls">
          <div className="data-field">
            <label htmlFor="compare-search">Search providers to add</label>
            <input
              id="compare-search"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Trust name or ODS code"
              autoComplete="off"
            />
          </div>
          <div className="data-field">
            <label htmlFor="compare-type">Provider type to add</label>
            <select
              id="compare-type"
              value={providerType}
              onChange={(event) => setProviderType(event.target.value)}
            >
              <option value="">All provider types</option>
              {typeChoices.map((choice) => (
                <option key={choice.key} value={choice.key}>
                  {choice.label}
                </option>
              ))}
            </select>
          </div>
        </div>
        <p className="data-status" role="status">
          {matchingText}
        </p>
        {notice && (
          <p className="data-warning" role="status">
            {notice}
          </p>
        )}

        {shown.length > 0 ? (
          <ul className="compare-options" aria-label="Providers to add">
            {shown.map((trust) => {
              const checked = codes.includes(trust.code);
              const atLimit = !checked && codes.length >= MAX_COMPARE_TRUSTS;
              return (
                <li key={trust.code}>
                  <label className={`compare-option${atLimit ? ' is-disabled' : ''}`}>
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={atLimit}
                      onChange={() => toggleCode(trust.code)}
                    />
                    <span>
                      <b>{trust.name}</b>
                      <small>
                        {trust.code} · {providerTypeLabel(trust.provider_type, trust.provider_type_label)}
                        {trust.region ? ` · ${trust.region}` : ''}
                      </small>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="data-status">No trust matches that search and provider type.</p>
        )}
      </section>

      {selectedTrusts.length > 0 && (
        <section className="compare-selected" aria-label="Selected providers">
          <div className="data-section-head">
            <h2>Selected providers ({selectedTrusts.length} of {MAX_COMPARE_TRUSTS})</h2>
            <button type="button" className="data-button data-button--secondary" onClick={() => setCodes([])}>
              Clear all
            </button>
          </div>
          <ul className="compare-chips">
            {selectedTrusts.map((trust) => (
              <li key={trust.code}>
                <span>{trust.name}</span>
                <button
                  type="button"
                  aria-label={`Remove ${trust.name}`}
                  onClick={() => toggleCode(trust.code)}
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {missingCodes.length > 0 && (
        <p className="data-warning" role="status">
          These codes in the address are not in the atlas index and were ignored: {missingCodes.join(', ')}.
        </p>
      )}

      {selectedTrusts.length === 0 ? (
        <section className="data-panel data-empty" aria-label="Comparison table empty">
          <h2>No providers selected yet.</h2>
          <p>
            Search or tick providers in the picker above, or open the{' '}
            <Link to="/data/league">NOF league table</Link> to see every trust by provider type.
          </p>
        </section>
      ) : (
        <section className="data-section" aria-labelledby="compare-table-title">
          <div className="data-section-head">
            <h2 id="compare-table-title">Side by side</h2>
            <p className="data-note">
              Latest published value for each provider and measure. Ranks run within each provider
              type, worst value first (rank 1 is the worst), among providers with a value. A dash
              or "Not held" means the measure is not held for that provider; it is not zero.
            </p>
          </div>
          <div
            className="data-table-wrap"
            tabIndex={0}
            role="region"
            aria-label="Provider comparison table"
          >
            <table className="data-table compare-table">
              <caption className="data-caption">
                Key metrics for {selectedTrusts.length} selected provider
                {selectedTrusts.length === 1 ? '' : 's'}, side by side with period and rank.
              </caption>
              <thead>
                <tr>
                  <th scope="col">Measure</th>
                  {selectedTrusts.map((trust) => (
                    <th scope="col" key={trust.code}>
                      <Link to={`/data/find?trust=${trust.code}`}>{trust.name}</Link>
                      <span className="subline">
                        {trust.code} · {providerTypeLabel(trust.provider_type, trust.provider_type_label)}
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {metrics.map((metric) => {
                  return (
                    <tr key={metric.key}>
                      <th scope="row">
                        {metric.label}
                        <span className="subline">
                          {metric.key === 'pressure' ? (
                            'Score out of 16 · Provider Atlas monthly pressure score'
                          ) : (
                            <>
                              {metric.unit} · <MeasureSourceLink source={sources.get(metric.key)} />
                            </>
                          )}
                        </span>
                      </th>
                      {selectedTrusts.map((trust) => {
                        const trustState = stateByCode.get(trust.code);
                        return (
                          <CompareCell
                            key={trust.code}
                            metricKey={metric.key}
                            code={trust.code}
                            index={index}
                            detail={trustState?.detail}
                            loading={trustState?.loading ?? false}
                            failed={trustState?.failed ?? false}
                            lookup={lookup}
                            rankingRows={rankingRows}
                          />
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}

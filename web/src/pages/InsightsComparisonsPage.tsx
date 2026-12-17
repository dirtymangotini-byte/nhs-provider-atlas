import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { fetchManifest, fetchSiteIndex, fetchSystem, fetchTrust } from '../api/client';
import { InsightsMeasureSource, InsightsTrustSelect } from '../components/InsightsControls';
import { sourceMap } from '../lib/dataDoor';
import {
  formatInsightValue,
  formatInsightValueWithUnit,
  formatSignedGap,
  rankInSystem,
  trustPeriodForMeasure,
  trustPeriodLabel,
  trustValueForMeasure,
} from '../lib/insightsDoor';
import { providerTypeLabel } from '../lib/format';

export function InsightsComparisonsPage() {
  const [params, setParams] = useSearchParams();
  const { data: index, isPending: indexPending, isError: indexError } = useQuery({
    queryKey: ['site-index'],
    queryFn: fetchSiteIndex,
    staleTime: Infinity,
  });
  const { data: manifest } = useQuery({
    queryKey: ['manifest'],
    queryFn: fetchManifest,
    staleTime: Infinity,
  });
  const trusts = index?.trusts ?? [];
  const requestedCode = (params.get('trust') ?? '').toUpperCase();
  const knownCode = trusts.some((trust) => trust.code === requestedCode);
  const code = knownCode
    ? requestedCode
    : trusts.find((trust) => trust.code === 'R0A')?.code ?? trusts[0]?.code ?? '';

  const {
    data: detail,
    isPending: detailPending,
    isError: detailError,
  } = useQuery({
    queryKey: ['trust', code],
    queryFn: () => fetchTrust(code),
    enabled: Boolean(code),
    staleTime: Infinity,
    retry: false,
  });

  const icbCode = detail?.system?.icb ?? null;
  const regionName = detail?.system?.region ?? null;
  const regionCode =
    index?.systems?.regions.find((region) => region.name === regionName)?.code ?? null;

  const {
    data: icbSystem,
    isPending: icbPending,
  } = useQuery({
    queryKey: ['system', icbCode],
    queryFn: () => fetchSystem(icbCode as string),
    enabled: Boolean(icbCode),
    staleTime: Infinity,
    retry: false,
  });
  const {
    data: regionSystem,
    isPending: regionPending,
  } = useQuery({
    queryKey: ['system', regionCode],
    queryFn: () => fetchSystem(regionCode as string),
    enabled: Boolean(regionCode),
    staleTime: Infinity,
    retry: false,
  });

  const sources = useMemo(() => sourceMap(manifest), [manifest]);
  const englandMeasures = index?.systems?.england ?? [];
  const icbTrust = icbSystem?.trusts.find((trust) => trust.code === code);
  const regionTrust = regionSystem?.trusts.find((trust) => trust.code === code);
  const trustSystemRow = icbTrust ?? regionTrust;

  const available = useMemo(() => {
    if (!trustSystemRow) return [];
    return englandMeasures
      .filter((measure) => {
        const value = trustSystemRow.measures[measure.key];
        return typeof value === 'number' && Number.isFinite(value) && typeof measure.value === 'number';
      })
      .map((measure) => measure.key);
  }, [englandMeasures, trustSystemRow]);

  const requestedMeasure = params.get('measure');
  const selectedKey =
    available.find((key) => key === requestedMeasure) ?? available[0] ?? '';
  const englandMeasure = englandMeasures.find((measure) => measure.key === selectedKey);
  const icbMeasure = icbSystem?.measures.find((measure) => measure.key === selectedKey);
  const regionMeasure = regionSystem?.measures.find((measure) => measure.key === selectedKey);
  const measureMeta =
    detail?.measures.find((measure) => measure.key === selectedKey) ??
    index?.measures.find((measure) => measure.key === selectedKey);
  const measureLabel =
    icbMeasure?.label ?? regionMeasure?.label ?? englandMeasure?.label ?? measureMeta?.label ?? selectedKey;
  const measureUnit =
    icbMeasure?.unit ?? regionMeasure?.unit ?? englandMeasure?.unit ?? measureMeta?.unit ?? '';
  const higherIsBetter = englandMeasure?.higher_is_better ?? measureMeta?.higher_is_better ?? true;

  const periodFallback = icbMeasure?.period ?? regionMeasure?.period ?? englandMeasure?.period ?? null;
  const trustPeriod = trustPeriodForMeasure(detail, selectedKey, periodFallback);
  const trustValue =
    trustSystemRow?.measures[selectedKey] ??
    trustValueForMeasure(detail, selectedKey);
  const peerRow = detail?.peers?.rows.find((row) => row.key === selectedKey);
  const icbRank = rankInSystem(icbSystem, code, selectedKey, higherIsBetter);
  const regionRank = rankInSystem(regionSystem, code, selectedKey, higherIsBetter);
  const funnel = index?.funnels?.find((item) => item.key === selectedKey);
  const funnelPoint = funnel?.points.find((point) => point.code === code);
  const nationalRank =
    funnelPoint && funnel && typeof funnelPoint.rank === 'number'
      ? { rank: funnelPoint.rank, of: funnel.points.length }
      : null;

  const measurerLoading =
    (Boolean(icbCode) && icbPending) || (Boolean(regionCode) && regionPending);
  const comparatorsLoading = Boolean(code) && (detailPending || measurerLoading);

  function pickTrust(nextCode: string) {
    setParams({ trust: nextCode });
  }

  function pickMeasure(nextKey: string) {
    setParams({ trust: code, measure: nextKey });
  }

  const gap = (other: number | null | undefined) =>
    typeof trustValue === 'number' && typeof other === 'number' && Number.isFinite(other)
      ? trustValue - other
      : null;

  const typeLabel = providerTypeLabel(detail?.provider_type, detail?.provider_type_label);

  return (
    <div className="insights-page">
      <header className="insights-hero">
        <p className="insights-eyebrow">Insights · Comparisons</p>
        <h1>Comparisons.</h1>
        <p className="insights-lede">
          Compare one trust with its peer group, its integrated care board (ICB), its region and
          England. Each row shows the gap from this trust, the rank or percentile the atlas holds,
          the period and the source. The peer group is defined by a published rule, not chosen for
          this page.
        </p>
      </header>

      {indexPending && <p className="insights-panel">Loading the trust list…</p>}
      {indexError && (
        <section className="insights-panel">
          <h2>The index is not available.</h2>
          <p>The exported index file is missing from this build.</p>
        </section>
      )}

      {!indexPending && !indexError && trusts.length > 0 && (
        <section className="insights-panel" aria-label="Choose a trust and measure">
          <div className="insights-control-grid">
            <InsightsTrustSelect trusts={trusts} value={code} onChange={pickTrust} />
            <label className="insights-field" htmlFor="insights-compare-measure">
              <span>Measure</span>
              <select
                id="insights-compare-measure"
                value={selectedKey}
                onChange={(event) => pickMeasure(event.target.value)}
                disabled={available.length === 0}
              >
                {available.length === 0 && <option value="">No rolled-up measure held</option>}
                {available.map((key) => {
                  const label =
                    englandMeasures.find((item) => item.key === key)?.label ?? key;
                  return (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  );
                })}
              </select>
            </label>
          </div>
          <p className="insights-small">
            These are the measures that the atlas rolls up for trusts, ICBs, regions and England.
            A trust that does not report any of them has no comparison here.
          </p>
        </section>
      )}

      {comparatorsLoading && (
        <section className="insights-panel">
          <p>Loading the trust and its comparators…</p>
        </section>
      )}

      {detailError && (
        <section className="insights-panel">
          <h2>No trust record is held for {code}.</h2>
          <p>
            Return to the <Link to="/data/find">Data door search</Link> or choose another trust.
          </p>
        </section>
      )}

      {detail && !comparatorsLoading && (
        <>
          {available.length === 0 || !selectedKey ? (
            <section className="insights-panel insights-gap">
              <h2>No comparison measure is held for this trust.</h2>
              <p>
                {detail.name} does not report any of the measures that the atlas rolls up to ICB,
                region and England. No gap, rank or comparison is shown rather than showing a
                blank as zero.
              </p>
              <p className="insights-small">
                {detail.no_measures_note ??
                  'Choose another trust, or open the full trust page for the measures that are held.'}
              </p>
              <p>
                <Link to={`/trusts/${detail.code}`}>Open the full atlas profile for {detail.name}</Link>
              </p>
            </section>
          ) : (
            <>
              <section className="insights-section" aria-labelledby="compare-heading">
                <div className="insights-section-head">
                  <p className="insights-kicker">Selected trust</p>
                  <h2 id="compare-heading">{detail.name}</h2>
                  <p className="insights-small">
                    {detail.code} · {typeLabel}
                    {detail.region ? ` · ${detail.region}` : ''}
                    {detail.system?.icb_name ? ` · ${detail.system.icb_name}` : ''}
                  </p>
                </div>

                <div className="insights-panel">
                  <h3>{measureLabel}</h3>
                  <p className="insights-source">
                    Source: <InsightsMeasureSource source={sources.get(selectedKey)} />
                  </p>
                  <div className="insights-fact-grid">
                    <div>
                      <span>This trust</span>
                      <b>{formatInsightValueWithUnit(trustValue, measureUnit)}</b>
                      <small>{trustPeriodLabel(trustPeriod)}</small>
                    </div>
                    <div>
                      <span>Direction</span>
                      <b>{higherIsBetter ? 'Higher is better' : 'Lower is better'}</b>
                      <small>for this measure</small>
                    </div>
                    <div>
                      <span>Period</span>
                      <b>{trustPeriod ?? '—'}</b>
                      <small>latest month held for this measure</small>
                    </div>
                  </div>
                </div>
              </section>

              <section className="insights-section" aria-labelledby="compare-table-heading">
                <div className="insights-section-head">
                  <h2 id="compare-table-heading">Trust against four comparators</h2>
                  <p className="insights-note">
                    Gap = this trust value minus the comparator value. A positive gap means this
                    trust has a higher value. For this measure, {higherIsBetter
                      ? 'a higher value is better.'
                      : 'a lower value is better.'}
                  </p>
                </div>
                <div className="insights-table-wrap" tabIndex={0} role="region" aria-label="Comparator table">
                  <table className="insights-table">
                    <caption>
                      {measureLabel} ({measureUnit}). All values are the latest month held for this
                      measure. Each row keeps its own period. Source:{' '}
                      {sources.get(selectedKey)?.label ?? 'not stated in this build'}.
                    </caption>
                    <thead>
                      <tr>
                        <th scope="col">Comparator</th>
                        <th scope="col">Value</th>
                        <th scope="col">Gap from this trust</th>
                        <th scope="col">Rank held</th>
                        <th scope="col">Period</th>
                        <th scope="col">Trusts covered</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <th scope="row">This trust</th>
                        <td>{formatInsightValue(trustValue, measureUnit)}</td>
                        <td>Reference</td>
                        <td>
                          {nationalRank
                            ? `National rank ${nationalRank.rank} of ${nationalRank.of} (worst first)`
                            : 'No national rank held for this measure'}
                        </td>
                        <td>{trustPeriod ?? '—'}</td>
                        <td>1</td>
                      </tr>
                      <tr>
                        <th scope="row">
                          Peer group median
                          <span className="insights-subline">
                            {detail.peers
                              ? `${detail.peers.provider_type_label ?? typeLabel} · ${detail.peers.band}`
                              : 'No peer group held'}
                          </span>
                        </th>
                        <td>
                          {peerRow ? formatInsightValue(peerRow.median, measureUnit) : 'Not held'}
                        </td>
                        <td>{peerRow ? formatSignedGap(gap(peerRow.median), measureUnit) : '—'}</td>
                        <td>
                          {peerRow
                            ? `Percentile ${peerRow.percentile} (higher = better)`
                            : 'No peer percentile held'}
                        </td>
                        <td>{peerRow ? trustPeriod ?? '—' : '—'}</td>
                        <td>
                          {detail.peers ? `${detail.peers.size} peers` : '—'}
                        </td>
                      </tr>
                      <tr>
                        <th scope="row">
                          ICB
                          <span className="insights-subline">
                            {detail.system?.icb_name ?? 'No ICB mapping held in ODS'}
                          </span>
                        </th>
                        <td>
                          {icbMeasure
                            ? formatInsightValue(icbMeasure.value, measureUnit)
                            : detail.system?.icb
                              ? 'Not held'
                              : 'No ICB mapping'}
                        </td>
                        <td>{icbMeasure ? formatSignedGap(gap(icbMeasure.value), measureUnit) : '—'}</td>
                        <td>
                          {icbRank
                            ? `Trust rank ${icbRank.rank} of ${icbRank.of} (worst first)`
                            : 'Not held'}
                        </td>
                        <td>{icbMeasure?.period ?? '—'}</td>
                        <td>{icbMeasure?.trusts_reporting ?? '—'}</td>
                      </tr>
                      <tr>
                        <th scope="row">
                          Region
                          <span className="insights-subline">
                            {regionName ?? 'No region held'}
                          </span>
                        </th>
                        <td>
                          {regionMeasure
                            ? formatInsightValue(regionMeasure.value, measureUnit)
                            : 'Not held'}
                        </td>
                        <td>
                          {regionMeasure ? formatSignedGap(gap(regionMeasure.value), measureUnit) : '—'}
                        </td>
                        <td>
                          {regionRank
                            ? `Trust rank ${regionRank.rank} of ${regionRank.of} (worst first)`
                            : 'Not held'}
                        </td>
                        <td>{regionMeasure?.period ?? '—'}</td>
                        <td>{regionMeasure?.trusts_reporting ?? '—'}</td>
                      </tr>
                      <tr>
                        <th scope="row">England</th>
                        <td>
                          {englandMeasure
                            ? formatInsightValue(englandMeasure.value, measureUnit)
                            : 'Not held'}
                        </td>
                        <td>
                          {englandMeasure
                            ? formatSignedGap(gap(englandMeasure.value), measureUnit)
                            : '—'}
                        </td>
                        <td>
                          {nationalRank
                            ? `National rank ${nationalRank.rank} of ${nationalRank.of} (worst first)`
                            : 'No national rank held'}
                        </td>
                        <td>{englandMeasure?.period ?? '—'}</td>
                        <td>{englandMeasure?.trusts_reporting ?? '—'}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="insights-grid">
                <section className="insights-panel" aria-labelledby="peer-rule-heading">
                  <h2 id="peer-rule-heading">How the peer group is defined</h2>
                  {detail.peers ? (
                    <>
                      <p>
                        The peer group is trusts of the same published provider type and the same
                        A&amp;E attendance size band. For this trust the band is{' '}
                        <strong>{detail.peers.band}</strong> and the group holds{' '}
                        <strong>{detail.peers.size}</strong> trusts
                        {detail.peers.provider_type_label
                          ? ` of type ${detail.peers.provider_type_label}`
                          : ''}.
                      </p>
                      <p className="insights-small">{detail.peers.note}</p>
                    </>
                  ) : (
                    <p>No peer group is held for this trust in this build.</p>
                  )}
                  <p className="insights-small">
                    Percentile 100 means the trust does better than most of its peers; 0 means it
                    does worse. A type with fewer than three comparable trusts has no percentile,
                    and the row above says not held.
                  </p>
                </section>

                <section className="insights-panel" aria-labelledby="rollup-rule-heading">
                  <h2 id="rollup-rule-heading">How ICB, region and England are made</h2>
                  <p>
                    They are the atlas rollups of the trusts reporting in the latest month held for
                    this measure. The rank inside an ICB or region counts only trusts with a value
                    and puts the worst value first, the same direction as the atlas league tables.
                  </p>
                  <p className="insights-small">
                    {index?.systems?.note ??
                      'The rollups use the published trust-to-ICB mapping held by the atlas.'}
                  </p>
                  {index?.systems?.crosswalk?.note && (
                    <p className="insights-small">{index.systems.crosswalk.note}</p>
                  )}
                </section>
              </section>

              <p className="insights-actions">
                <Link
                  to={`/insights/time-series?trust=${detail.code}&measure=${selectedKey}`}
                  className="insights-link insights-link--quiet"
                >
                  See this measure over time
                </Link>
                <Link to={`/trusts/${detail.code}`} className="insights-link insights-link--quiet">
                  Open the full atlas profile
                </Link>
              </p>
            </>
          )}
        </>
      )}
    </div>
  );
}

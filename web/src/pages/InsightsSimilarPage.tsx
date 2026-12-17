import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { fetchManifest, fetchSiteIndex } from '../api/client';
import { InsightsMeasureSource, InsightsTrustSelect } from '../components/InsightsControls';
import { sourceMap } from '../lib/dataDoor';
import {
  buildClusterModel,
  formatInsightValue,
  formatSignedSd,
  nearestMembers,
} from '../lib/insightsDoor';
import { providerTypeLabel } from '../lib/format';

export function InsightsSimilarPage() {
  const [params, setParams] = useSearchParams();
  const { data: index, isPending, isError } = useQuery({
    queryKey: ['site-index'],
    queryFn: fetchSiteIndex,
    staleTime: Infinity,
  });
  const { data: manifest } = useQuery({
    queryKey: ['manifest'],
    queryFn: fetchManifest,
    staleTime: Infinity,
  });
  const sources = useMemo(() => sourceMap(manifest), [manifest]);
  const model = useMemo(() => (index ? buildClusterModel(index) : null), [index]);
  const trusts = index?.trusts ?? [];
  const requestedCode = (params.get('trust') ?? '').toUpperCase();
  const knownCode = trusts.some((trust) => trust.code === requestedCode);
  const code = knownCode
    ? requestedCode
    : trusts.find((trust) => trust.code === 'R0A')?.code ?? trusts[0]?.code ?? '';
  const selectedTrust = trusts.find((trust) => trust.code === code);
  const selectedMember = model?.included.find((member) => member.code === code);
  const selectedGroup = selectedMember
    ? model?.groups.find((group) => group.id === selectedMember.group)
    : undefined;
  const nearest = useMemo(
    () => (model ? nearestMembers(model, code, 10) : []),
    [model, code],
  );
  const excludedAcute = model?.excludedAcute.find((row) => row.code === code);

  function pickTrust(nextCode: string) {
    setParams({ trust: nextCode });
  }

  return (
    <div className="insights-page">
      <header className="insights-hero">
        <p className="insights-eyebrow">Insights · Similar trusts</p>
        <h1>Similar trusts.</h1>
        <p className="insights-lede">
          This groups acute trusts by the pattern of their figures across the measures that have
          enough coverage today. It does not fill a missing value with a guess. Choose a trust to
          see the group it falls in and the trusts that look most like it. A group is a similar
          pattern, not a quality rating.
        </p>
      </header>

      {isPending && <p className="insights-panel">Loading the index and grouping…</p>}
      {isError && (
        <section className="insights-panel">
          <h2>The index is not available.</h2>
          <p>The exported index file is missing from this build.</p>
        </section>
      )}

      {index && model && (
        <>
          {trusts.length > 0 && (
            <section className="insights-panel" aria-label="Choose a trust">
              <div className="insights-control-grid">
                <InsightsTrustSelect
                  trusts={trusts}
                  value={code}
                  onChange={pickTrust}
                  label="Show trusts like this one"
                />
              </div>
              <p className="insights-small">
                Any trust can be chosen. A trust is only in a group if it is an acute trust with a
                value on all {model.usedMeasures.length} measures used here.
              </p>
            </section>
          )}

          {model.included.length === 0 ? (
            <section className="insights-panel insights-gap">
              <h2>There is not enough complete data to make groups.</h2>
              <p>
                The index does not hold complete values for the selected measures across enough
                acute trusts. No group is drawn and no value is filled.
              </p>
            </section>
          ) : selectedMember && selectedGroup ? (
            <>
              <section className="insights-section" aria-labelledby="similar-trust-heading">
                <div className="insights-section-head">
                  <p className="insights-kicker">Selected trust</p>
                  <h2 id="similar-trust-heading">{selectedMember.name}</h2>
                  <p className="insights-small">
                    {selectedMember.code}
                    {selectedTrust?.provider_type_label
                      ? ` · ${selectedTrust.provider_type_label}`
                      : ''}
                    {selectedTrust?.region ? ` · ${selectedTrust.region}` : ''}
                  </p>
                </div>
                <div className="insights-fact-grid">
                  <div>
                    <span>Group</span>
                    <b>{selectedGroup.label}</b>
                    <small>{selectedGroup.size} trusts in this group</small>
                  </div>
                  <div>
                    <span>Included trusts</span>
                    <b>{model.included.length}</b>
                    <small>with all {model.usedMeasures.length} values</small>
                  </div>
                  <div>
                    <span>Measures used</span>
                    <b>{model.usedMeasures.length}</b>
                    <small>of {model.measures.length} funnel measures</small>
                  </div>
                </div>
              </section>

              <section className="insights-section" aria-labelledby="nearest-heading">
                <div className="insights-section-head">
                  <h2 id="nearest-heading">Trusts like {selectedMember.name}</h2>
                  <p className="insights-note">
                    The nearest {nearest.length} included acute trusts, by distance across the{' '}
                    {model.usedMeasures.length} scaled measures. Lower distance means a closer
                    pattern. Distance 0 would mean identical values. Only trusts with all measures
                    can appear.
                  </p>
                </div>
                <div className="insights-table-wrap" tabIndex={0} role="region" aria-label="Nearest trusts table">
                  <table className="insights-table">
                    <caption>
                      Nearest trusts to {selectedMember.name}, ordered by distance in the scaled
                      measures. Each row links to that trust&apos;s own similar-trusts page.
                    </caption>
                    <thead>
                      <tr>
                        <th scope="col">Order</th>
                        <th scope="col">Trust</th>
                        <th scope="col">Group</th>
                        <th scope="col">Distance</th>
                      </tr>
                    </thead>
                    <tbody>
                      {nearest.map((item, position) => (
                        <tr key={item.member.code}>
                          <td>{position + 1}</td>
                          <th scope="row">
                            <Link to={`/insights/similar?trust=${item.member.code}`}>
                              {item.member.name}
                            </Link>
                            <span className="insights-subline">{item.member.code}</span>
                          </th>
                          <td>{item.member.groupLabel}</td>
                          <td>{item.distance.toFixed(2)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="insights-section" aria-labelledby="profile-heading">
                <div className="insights-section-head">
                  <h2 id="profile-heading">This trust&apos;s profile</h2>
                  <p className="insights-note">
                    The value and position of {selectedMember.name} on each measure used for
                    grouping. &ldquo;Vs average&rdquo; is a z-score: how many standard deviations
                    above or below the average of the {model.included.length} included acute trusts
                    the trust sits. No value is filled.
                  </p>
                </div>
                <div className="insights-table-wrap" tabIndex={0} role="region" aria-label="Selected trust profile table">
                  <table className="insights-table">
                    <caption>
                      Latest month held for each measure. Source and period for every measure are
                      also listed in the measures table below.
                    </caption>
                    <thead>
                      <tr>
                        <th scope="col">Measure</th>
                        <th scope="col">Value</th>
                        <th scope="col">Period</th>
                        <th scope="col">Vs average</th>
                        <th scope="col">Source</th>
                      </tr>
                    </thead>
                    <tbody>
                      {model.usedMeasures.map((measure) => (
                        <tr key={measure.key}>
                          <th scope="row">{measure.label}</th>
                          <td>{formatInsightValue(selectedMember.values[measure.key], measure.unit)}</td>
                          <td>{measure.period ?? '—'}</td>
                          <td>
                            {formatSignedSd(selectedMember.z[measure.key])} SD
                          </td>
                          <td>
                            <InsightsMeasureSource source={sources.get(measure.key)} compact />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          ) : (
            <section className="insights-panel insights-gap" aria-labelledby="similar-outside-heading">
              <h2 id="similar-outside-heading">
                {selectedTrust ? `${selectedTrust.name} is not in a group.` : `No trust is held for ${code}.`}
              </h2>
              {selectedTrust && selectedTrust.provider_type !== 'acute' ? (
                <p>
                  This grouping covers acute trusts only. {selectedTrust.name} is{' '}
                  {providerTypeLabel(selectedTrust.provider_type, selectedTrust.provider_type_label)}.
                  The measures with enough acute coverage are not held for all measures across
                  other provider types, so non-acute trusts are not placed in a group.
                </p>
              ) : excludedAcute ? (
                <p>
                  {excludedAcute.name} is left out because at least one value is missing:{' '}
                  {excludedAcute.missing.map((item) => item.label).join(', ')}. No missing value is
                  filled.
                </p>
              ) : (
                <p>Choose another trust above.</p>
              )}
              <p className="insights-small">
                {model.excludedAcute.length} acute trust{model.excludedAcute.length === 1 ? '' : 's'}{' '}
                {model.excludedAcute.length === 1 ? 'is' : 'are'} left out for a missing value, and{' '}
                {model.nonAcuteTotal} non-acute trust{model.nonAcuteTotal === 1 ? '' : 's'}{' '}
                {model.nonAcuteTotal === 1 ? 'is' : 'are'} outside this acute grouping.
              </p>
            </section>
          )}

          <section className="insights-section" aria-labelledby="groups-heading">
            <div className="insights-section-head">
              <h2 id="groups-heading">The groups</h2>
              <p className="insights-note">
                {model.k} groups across {model.included.length} included acute trusts. Each card
                lists the measures where the group average sits furthest above or below the acute
                average, in standard deviations. Open a card to see its members.
              </p>
            </div>
            <div className="insights-grid">
              {model.groups.map((group) => (
                <article className="insights-group-card" key={group.id}>
                  <div className="insights-group-head">
                    <h3>{group.label}</h3>
                    <span className="insights-chip">{group.size} trusts</span>
                  </div>
                  {group.topHigher.length > 0 && (
                    <p className="insights-small">
                      <strong>Higher than the average:</strong>{' '}
                      {group.topHigher
                        .map((item) => `${item.label} (${formatSignedSd(item.z)} SD)`)
                        .join('; ')}
                    </p>
                  )}
                  {group.topLower.length > 0 && (
                    <p className="insights-small">
                      <strong>Lower than the average:</strong>{' '}
                      {group.topLower
                        .map((item) => `${item.label} (${formatSignedSd(item.z)} SD)`)
                        .join('; ')}
                    </p>
                  )}
                  <details className="insights-details">
                    <summary>Show {group.size} trusts in {group.label}</summary>
                    <ul className="insights-member-list">
                      {group.members.map((member) => (
                        <li key={member.code}>
                          <Link to={`/insights/similar?trust=${member.code}`}>{member.name}</Link>{' '}
                          <span className="insights-small">({member.code})</span>
                        </li>
                      ))}
                    </ul>
                  </details>
                </article>
              ))}
            </div>
          </section>

          <section className="insights-section" aria-labelledby="similar-method-heading">
            <div className="insights-section-head">
              <h2 id="similar-method-heading">How the groups were made</h2>
            </div>
            <div className="insights-panel">
              <p>
                <strong>Measures.</strong> We use the {model.usedMeasures.length} funnel measures
                with a value for at least {Math.round(model.minCoverage * 100)}% of acute trusts:{' '}
                {model.usedMeasures.map((measure) => measure.label).join('; ')}.
              </p>
              <p>
                <strong>Trusts.</strong> {model.included.length} of {model.acuteTotal} acute trusts
                {model.included.length === 1 ? ' has' : ' have'} a value on all{' '}
                {model.usedMeasures.length} measures and {model.included.length === 1 ? 'is' : 'are'}{' '}
                included. {model.excludedAcute.length} acute trust
                {model.excludedAcute.length === 1 ? ' is' : 's are'} left out because at least one
                value is missing
                {model.missingCounts.length > 0
                  ? ` (${model.missingCounts
                      .map((item) => `${item.label}: ${item.count}`)
                      .join('; ')})`
                  : ''}
                . {model.nonAcuteTotal} non-acute trust{model.nonAcuteTotal === 1 ? ' is' : 's are'}{' '}
                left out because these are acute measures; {model.nonAcuteWithAny} non-acute trust
                {model.nonAcuteWithAny === 1 ? '' : 's'} report any of them. No missing value is
                filled.
              </p>
              <p>
                <strong>Scaling and groups.</strong> Each measure is turned into a z-score: the
                included acute average is subtracted and the result is divided by the standard
                deviation of the included acute trusts. This stops a measure with large counts
                from dominating. The trusts are then split into four groups with k-means: start
                with four trusts far apart in the scaled data, put each trust in the nearest
                group, move the group average, and repeat until the groups stop changing. The
                starting trusts are fixed by trust code, so the same data always gives the same
                groups.
              </p>
              <p className="insights-small">
                Distance is Euclidean across the scaled measures. The number of groups (four) is a
                reading aid, not a natural fact: a different number of groups, or a different set
                of measures, would change the groups. The grouping is done in your browser from
                the exported values; no missing value is imputed and no group is a judgement about
                quality.
              </p>
            </div>
          </section>

          <section className="insights-section" aria-labelledby="similar-measures-heading">
            <div className="insights-section-head">
              <h2 id="similar-measures-heading">Measures, coverage and sources</h2>
              <p className="insights-note">
                Coverage counts acute trusts with a value in the exported funnel data. A measure
                is used only when it covers at least {Math.round(model.minCoverage * 100)}% of
                acute trusts, and a duplicate measure is not counted twice.
              </p>
            </div>
            <div className="insights-table-wrap" tabIndex={0} role="region" aria-label="Clustering measures table">
              <table className="insights-table">
                <caption>
                  All funnel measures in the atlas index. Period is the latest month held for the
                  measure. Source is the published series named in the manifest.
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Measure</th>
                    <th scope="col">Acute trusts with value</th>
                    <th scope="col">Period</th>
                    <th scope="col">Used?</th>
                    <th scope="col">Source</th>
                    <th scope="col">Reason</th>
                  </tr>
                </thead>
                <tbody>
                  {model.measures.map((measure) => (
                    <tr key={measure.key}>
                      <th scope="row">{measure.label}</th>
                      <td>
                        {measure.acuteCoverage} of {measure.acuteTotal}
                      </td>
                      <td>{measure.period ?? '—'}</td>
                      <td>
                        <span className={`insights-chip ${measure.used ? 'is-good' : 'is-off'}`}>
                          {measure.used ? 'Used' : 'Not used'}
                        </span>
                      </td>
                      <td>
                        <InsightsMeasureSource source={sources.get(measure.key)} compact />
                      </td>
                      <td>{measure.usedReason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="insights-section" aria-labelledby="similar-excluded-heading">
            <div className="insights-section-head">
              <h2 id="similar-excluded-heading">Trusts left out</h2>
              <p className="insights-note">
                {model.excludedAcute.length} acute trust{model.excludedAcute.length === 1 ? '' : 's'}{' '}
                cannot be included because at least one value is missing.{' '}
                {model.nonAcuteTotal} non-acute trust{model.nonAcuteTotal === 1 ? '' : 's'}{' '}
                {model.nonAcuteTotal === 1 ? 'is' : 'are'} left out because the eligible measures
                are acute measures. No missing value is estimated.
              </p>
            </div>
            <div className="insights-grid">
              <details className="insights-panel insights-details">
                <summary>
                  Acute trusts left out for a missing value ({model.excludedAcute.length})
                </summary>
                {model.excludedAcute.length === 0 ? (
                  <p>No acute trust is missing a value on the used measures.</p>
                ) : (
                  <div className="insights-table-wrap" tabIndex={0} role="region" aria-label="Excluded acute trusts table">
                    <table className="insights-table">
                      <caption>Acute trusts left out of the grouping and the measures missing.</caption>
                      <thead>
                        <tr>
                          <th scope="col">Trust</th>
                          <th scope="col">Missing measure(s)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {model.excludedAcute.map((row) => (
                          <tr key={row.code}>
                            <th scope="row">
                              {row.name}
                              <span className="insights-subline">{row.code}</span>
                            </th>
                            <td>{row.missing.map((item) => item.label).join('; ')}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </details>
              <details className="insights-panel insights-details">
                <summary>
                  Non-acute trusts left out ({model.nonAcuteTotal})
                </summary>
                {model.nonAcuteCounts.length === 0 ? (
                  <p>No non-acute trusts are in the index.</p>
                ) : (
                  <ul className="insights-list">
                    {model.nonAcuteCounts.map((item) => (
                      <li key={item.label}>
                        {item.count} {item.label} trusts
                      </li>
                    ))}
                  </ul>
                )}
                <p className="insights-small">
                  {model.nonAcuteWithAny === 0
                    ? 'No non-acute trust reports any of the measures used here.'
                    : `${model.nonAcuteWithAny} non-acute trust${
                        model.nonAcuteWithAny === 1 ? '' : 's'
                      } report at least one of the measures used here, but not enough for a complete profile.`}
                </p>
              </details>
            </div>
          </section>
        </>
      )}
    </div>
  );
}

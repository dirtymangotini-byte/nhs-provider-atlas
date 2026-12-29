import { useQuery } from '@tanstack/react-query';
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom';
import {
  fetchCareHomeBeds,
  fetchParents,
  fetchProvider,
  fetchSiteIndex,
  fetchSiteOutcomes,
  fetchTrust,
} from '../api/client';
import { MapView } from '../components/MapView';
import { RatingBadge } from '../components/RatingBadge';
import { addressLines, cqcUrl, formatDate, formatNumber, statusLabel, typeLabel } from '../lib/format';
import { regionForName, scopeSearch } from '../lib/scope';

type DomainKey = 'safe' | 'effective' | 'caring' | 'responsive' | 'well_led';

const DOMAIN_LABELS: Array<[DomainKey, string]> = [
  ['safe', 'Safe'],
  ['effective', 'Effective'],
  ['caring', 'Caring'],
  ['responsive', 'Responsive'],
  ['well_led', 'Well-led'],
];

export function ProviderPage() {
  const params = useParams();
  const [searchParams] = useSearchParams();
  const queryId = Number(searchParams.get('provider'));
  const id = params.id ? Number(params.id) : queryId;
  const validId = Number.isFinite(id) && id > 0;
  const { data, isPending, error } = useQuery({
    queryKey: ['provider', id],
    queryFn: () => fetchProvider(id),
    enabled: validId,
    retry: false,
  });
  const { data: index } = useQuery({
    queryKey: ['site-index'],
    queryFn: fetchSiteIndex,
    staleTime: Infinity,
  });
  const { data: parents } = useQuery({
    queryKey: ['provider-parents'],
    queryFn: fetchParents,
    staleTime: Infinity,
  });

  const parent = parents?.[String(id)];
  const trustCode = parent?.[0] ?? null;
  const parentIcb = parent?.[1] ?? null;
  const trustSummary = index?.trusts.find((item) => item.code === trustCode) ?? null;
  const { data: trust } = useQuery({
    queryKey: ['trust', trustCode],
    queryFn: () => fetchTrust(trustCode as string),
    enabled: Boolean(trustCode),
    retry: false,
    staleTime: Infinity,
  });
  const { data: bedsData } = useQuery({
    queryKey: ['care-home-beds'],
    queryFn: fetchCareHomeBeds,
    enabled: validId,
    retry: false,
    staleTime: Infinity,
  });
  const { data: shmiData } = useQuery({
    queryKey: ['site-outcomes'],
    queryFn: fetchSiteOutcomes,
    enabled: validId,
    retry: false,
    staleTime: Infinity,
  });

  if (!validId) {
    return <Navigate to="/explore" replace />;
  }

  if (isPending) {
    return (
      <div className="container page">
        <p className="eyebrow">Provider</p>
        <p className="lede">Loading provider…</p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="container page">
        <p className="eyebrow">Not found</p>
        <h1 className="display">No provider with this reference.</h1>
        <p className="lede">
          The record may not be in this dataset. Return to the <Link to="/explore">search</Link>.
        </p>
      </div>
    );
  }

  const { provider, rating } = data;
  const lines = addressLines(provider);
  const link = cqcUrl(provider.cqc_location_id);
  const located = provider.lat != null && provider.lon != null;
  const region = regionForName(provider.region);
  const icbCode = trustSummary?.icb ?? parentIcb ?? null;
  const icbName =
    trustSummary?.icb_name ??
    index?.systems?.icbs.find((item) => item.code === icbCode)?.name ??
    null;
  const regionScope = region
    ? scopeSearch({ kind: 'region', code: region.code, month: null })
    : 'scope=national';
  const trustScope = trustCode ? scopeSearch({ kind: 'trust', code: trustCode, month: null }) : null;
  const bedMatch = provider.cqc_location_id
    ? bedsData?.locations[provider.cqc_location_id] ?? null
    : null;
  const siteOutcome = provider.ods_code
    ? shmiData?.sites.find((site) => site.site_code === provider.ods_code) ?? null
    : null;

  return (
    <div className="container page provider-page">
      <Link to={`/explore?${regionScope}`} className="back">
        ← Back to {region ? region.name : 'results'}
      </Link>
      <p className="eyebrow">
        {typeLabel(provider.type)} · {provider.region ?? 'England'}
      </p>
      <h1 className="display">{provider.name}</h1>

      <div className="provider-grid">
        <section aria-label="Details">
          {lines.length > 0 && (
            <address className="address">
              {lines.map((line) => (
                <span key={line}>{line}</span>
              ))}
            </address>
          )}

          <dl className="meta">
            <div className="meta-row">
              <dt>Type</dt>
              <dd>{typeLabel(provider.type)}</dd>
            </div>
            <div className="meta-row">
              <dt>Sector</dt>
              <dd>{provider.sector}</dd>
            </div>
            <div className="meta-row">
              <dt>Status</dt>
              <dd>{statusLabel(provider.status)}</dd>
            </div>
            <div className="meta-row">
              <dt>Region</dt>
              <dd>{provider.region ?? 'Not recorded'}</dd>
            </div>
            <div className="meta-row">
              <dt>ODS code</dt>
              <dd className="mono">{provider.ods_code ?? '—'}</dd>
            </div>
            <div className="meta-row">
              <dt>CQC location</dt>
              <dd className="mono">{provider.cqc_location_id ?? '—'}</dd>
            </div>
            <div className="meta-row">
              <dt>MSOA (2021)</dt>
              <dd className="mono">{provider.msoa ?? 'No match'}</dd>
            </div>
            <div className="meta-row">
              <dt>IMD 2025 (MSOA, derived)</dt>
              <dd>
                {provider.imd_score != null
                  ? `${provider.imd_score.toFixed(2)} · decile ${provider.imd_decile ?? '—'} of 10 · rank ${provider.imd_rank == null ? '—' : formatNumber(provider.imd_rank)}`
                  : 'No MSOA match'}
              </dd>
            </div>
          </dl>
          <p className="fine">
            {provider.msoa
              ? 'MSOA 2021 and derived IoD 2025 score are joined from the provider postcode. The MSOA score is a population-weighted aggregation of published LSOA scores; see the method on the Deprivation page.'
              : 'This postcode has no England MSOA match in the ONS lookup, so no IMD value is shown. The postcode is held; no score is inferred.'}{' '}
            <Link to="/deprivation">MSOA deprivation method</Link>.
          </p>

          <div className="rating-panel">
            <div className="panel-head">
              <span className="label">CQC rating</span>
              {rating?.overall_date && (
                <span className="panel-date">Rated {formatDate(rating.overall_date)}</span>
              )}
            </div>
            <p className="big-rating">
              <RatingBadge rating={rating?.overall ?? provider.rating} />
            </p>

            {rating ? (
              <table className="domains">
                <tbody>
                  <tr>
                    <th scope="row">Overall</th>
                    <td>
                      <RatingBadge rating={rating.overall} />
                    </td>
                  </tr>
                  {DOMAIN_LABELS.map(([key, label]) => (
                    <tr key={key}>
                      <th scope="row">{label}</th>
                      <td>
                        <RatingBadge rating={rating[key]} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="muted">
                {provider.type === 'pharmacy'
                  ? 'No CQC rating for this provider. Pharmacies are regulated by the General Pharmaceutical Council, not CQC.'
                  : 'No CQC rating is recorded for this provider.'}
              </p>
            )}

            {link && (
              <a className="external" href={link} target="_blank" rel="noreferrer">
                See the CQC record for this location ↗
              </a>
            )}
          </div>
        </section>

        <section aria-label="Location">
          {located ? (
            <div className="detail-map">
              <MapView
                points={[provider]}
                focus={{ lat: provider.lat as number, lon: provider.lon as number }}
                radius={9}
              />
            </div>
          ) : (
            <p className="muted">
              This provider has no coordinate in the postcode data, so it cannot be placed on
              the map.
            </p>
          )}
          <p className="fine">
            Sources: {provider.sources.join(', ') || '—'}. Postcode{' '}
            {provider.postcode ?? 'not recorded'}.
          </p>
        </section>
      </div>

      {(bedMatch || siteOutcome) && (
        <section className="trust-standards" aria-label="Published site details">
          <div className="chart-title">
            <h2 className="label">Published site details</h2>
            <span className="fine">Linked by CQC location or ODS site code</span>
          </div>
          {bedMatch && (
            <p>
              <b>CQC registered beds:</b>{' '}
              {bedMatch.beds === null ? 'Not published' : formatNumber(bedMatch.beds)} (
              {bedMatch.nursing ? 'care home with nursing' : 'care home without nursing'}). Registered beds,
              not occupancy. Source: CQC care directory, {bedsData?.meta.period ?? 'latest'}.
            </p>
          )}
          {siteOutcome && (
            <p>
              <b>SHMI:</b>{' '}
              {siteOutcome.shmi === null
                ? 'Not published in the source (not zero)'
                : `${siteOutcome.shmi.toFixed(4)} (${siteOutcome.banding_label ?? 'band not published'})`}{' '}
              · {siteOutcome.spells === null ? 'spells not published' : `${formatNumber(siteOutcome.spells)} spells`} ·{' '}
              {shmiData?.meta.period}.{' '}
              <Link to={`/site-outcomes?trust=${siteOutcome.provider_code ?? ''}`}>SHMI site outcomes</Link>.
            </p>
          )}
          <p className="fine">
            Sources: CQC care directory (beds) and NHS England SHMI site-level extract. A missing match is
            shown as not published, never as zero.
          </p>
        </section>
      )}

      <section className="trust-standards" aria-label="Related links">
        <div className="chart-title">
          <h2 className="label">Where this provider sits</h2>
          <span className="fine">Trust, ICB and region from the ODS record</span>
        </div>
        <ul className="related-links">
          <li>
            <span className="label">NHS trust</span>
            {trustCode && trustSummary ? (
              <Link to={`/trusts?${trustScope}`}>{trustSummary.name}</Link>
            ) : trustCode ? (
              <span className="muted">Trust {trustCode} (no statistics held for this trust)</span>
            ) : (
              <span className="muted">No parent NHS trust recorded for this provider.</span>
            )}
          </li>
          <li>
            <span className="label">ICB</span>
            {icbCode ? (
              <Link to={`/systems?icb=${icbCode}`}>{icbName ?? icbCode}</Link>
            ) : (
              <span className="muted">No ICB in the ODS mapping.</span>
            )}
          </li>
          <li>
            <span className="label">Region</span>
            {region ? (
              <Link to={`/systems?${regionScope}`}>{region.name}</Link>
            ) : (
              <span className="muted">No NHS region recorded.</span>
            )}
          </li>
          {trustCode && trustSummary && (
            <li>
              <span className="label">Trust figures</span>
              <Link to={`/at-a-glance?${trustScope}`}>Every figure for this trust</Link>
            </li>
          )}
          {provider.cqc_location_id && (
            <li>
              <span className="label">CQC</span>
              <a href={cqcUrl(provider.cqc_location_id) ?? '#'} target="_blank" rel="noreferrer">
                CQC record ↗
              </a>
            </li>
          )}
        </ul>

        {trust && (
          <div className="related-figures">
            <div>
              <span className="label">Pressure score</span>
              <p>{trust.pressure ? `${trust.pressure.score} of ${trust.pressure.max}` : 'Not scored'}</p>
            </div>
            <div>
              <span className="label">A&amp;E within 4 hours</span>
              <p>{trustSummary?.ae_4h != null ? `${trustSummary.ae_4h.toFixed(1)}%` : 'Not held'}</p>
            </div>
            <div>
              <span className="label">Waiting list</span>
              <p>
                {trust.elective?.waiting != null
                  ? trust.elective.waiting.toLocaleString('en-GB')
                  : 'Not held'}
              </p>
            </div>
            <div>
              <span className="label">Bed occupancy</span>
              <p>
                {trust.occupancy?.value != null ? `${trust.occupancy.value.toFixed(1)}%` : 'Not held'}
              </p>
            </div>
          </div>
        )}
        {trust && (
          <p className="fine">
            These are the parent trust's published figures, not a separate return for this site.{' '}
            <Link to={`/trusts?${trustScope}`}>Open the trust page</Link>.
          </p>
        )}
      </section>
    </div>
  );
}

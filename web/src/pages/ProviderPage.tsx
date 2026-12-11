import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { fetchProvider } from '../api/client';
import { MapView } from '../components/MapView';
import { RatingBadge } from '../components/RatingBadge';
import { addressLines, cqcUrl, formatDate, statusLabel, typeLabel } from '../lib/format';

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
  const id = Number(params.id);
  const { data, isPending, error } = useQuery({
    queryKey: ['provider', id],
    queryFn: () => fetchProvider(id),
    enabled: Number.isFinite(id),
    retry: false,
  });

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

  return (
    <div className="container page provider-page">
      <Link to="/explore" className="back">
        ← Back to results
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
          </dl>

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
    </div>
  );
}

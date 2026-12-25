import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  fetchChppd,
  fetchDspt,
  fetchGpListSizes,
  fetchRttWaits,
  fetchSiteOutcomes,
} from '../api/client';
import { CsvButton } from './CsvButton';
import { formatNumber } from '../lib/format';

function num(value: number | null | undefined, digits = 1): string {
  return value === null || value === undefined ? '—' : value.toFixed(digits);
}

export function TrustGapPanels({ code }: { code: string }) {
  const upper = code.toUpperCase();
  const rtt = useQuery({
    queryKey: ['rtt-waits'],
    queryFn: fetchRttWaits,
    staleTime: Infinity,
    retry: false,
  });
  const shmi = useQuery({
    queryKey: ['site-outcomes'],
    queryFn: fetchSiteOutcomes,
    staleTime: Infinity,
    retry: false,
  });
  const chppd = useQuery({
    queryKey: ['chppd'],
    queryFn: fetchChppd,
    staleTime: Infinity,
    retry: false,
  });
  const dspt = useQuery({
    queryKey: ['dspt'],
    queryFn: fetchDspt,
    staleTime: Infinity,
    retry: false,
  });
  const gp = useQuery({
    queryKey: ['gp-list-sizes'],
    queryFn: fetchGpListSizes,
    staleTime: Infinity,
    retry: false,
  });

  if (!rtt.data && !shmi.data && !chppd.data && !dspt.data && !gp.data) return null;

  const rttRow = rtt.data?.providers.find((item) => item.code === upper) ?? null;
  const sites = shmi.data?.sites.filter((item) => item.provider_code === upper) ?? [];
  const chppdRow = chppd.data?.trusts.find((item) => item.code === upper) ?? null;
  const dsptRow =
    dspt.data?.organisations.find((item) => item.code === upper && item.sector === 'NHS Trust') ?? null;
  const gpRow = gp.data?.catchments.find((item) => item.trust_code === upper) ?? null;

  return (
    <section
      id="trust-published-data"
      className="trust-section"
      aria-labelledby="trust-published-data-title"
    >
      <div className="chart-title">
        <h2 className="trust-section-title" id="trust-published-data-title">
          Published extracts
        </h2>
        <span className="fine">SHMI · RTT median series · CHPPD · DSPT · GP registered lists</span>
      </div>
      <p className="fine">
        These figures are copied from the public sources cited in each card. They are separate from the
        atlas measures above and are not combined into a score.
      </p>

      <div className="trust-figures">
        <section className="trust-figure" aria-label="RTT median wait">
          <div className="trust-figure-head">
            <h3 className="label">RTT median wait</h3>
            <span className="trust-latest">
              {rttRow?.latest ? `${num(rttRow.latest.median_weeks)} weeks` : 'No row'}
            </span>
          </div>
          {rttRow?.latest ? (
            <>
              <p className="fine">
                {rttRow.latest.month} · 92nd percentile {num(rttRow.latest.p92_weeks)} weeks · waiting list{' '}
                {rttRow.latest.waiting_list === null ? '—' : formatNumber(rttRow.latest.waiting_list)} ·{' '}
                {rttRow.latest.within_18_pct === null ? '—' : `${rttRow.latest.within_18_pct.toFixed(1)}%`} within 18 weeks
              </p>
              <p className="fine">
                {rttRow.provider_type_label ?? 'Provider type not matched'} peer median:{' '}
                {rttRow.peer_median_weeks == null ? '—' : `${num(rttRow.peer_median_weeks, 1)} weeks`} across{' '}
                {rttRow.peer_trusts ?? '—'} trusts of the same atlas type. Peer median is an atlas calculation,
                includes this trust, and is not a ranking.
              </p>
              {rttRow.series.length > 1 && (
                <div className="table-wrap" tabIndex={0}>
                  <table className="results-table">
                    <caption className="fine">Published monthly median wait for this trust, {rttRow.series[0].month} to {rttRow.series[rttRow.series.length - 1].month}.</caption>
                    <thead>
                      <tr>
                        <th scope="col">Month</th>
                        <th scope="col">Median (weeks)</th>
                        <th scope="col">92nd percentile (weeks)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rttRow.series.map((point) => (
                        <tr key={point.month}>
                          <th scope="row">{point.month}</th>
                          <td className="num">{num(point.median_weeks)}</td>
                          <td className="num">{num(point.p92_weeks)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {rttRow.series.length > 0 && (
                <div className="csv-action">
                  <CsvButton
                    filename={`rtt-trust-series-${rttRow.code}`}
                    headers={['Month', 'Median wait (weeks)', '92nd percentile (weeks)', 'Waiting list', 'Within 18 weeks %']}
                    rows={rttRow.series.map((point) => [
                      point.month,
                      point.median_weeks,
                      point.p92_weeks ?? '',
                      point.waiting_list ?? '',
                      point.within_18_pct ?? '',
                    ])}
                    meta={{
                      source: rtt.data?.meta.source ?? 'NHS England RTT waiting times',
                      period: `${rttRow.series[0].month} to ${rttRow.series[rttRow.series.length - 1].month}`,
                      note: 'Published monthly median wait for this trust. Trust figures are not ranked.',
                    }}
                  />
                </div>
              )}
            </>
          ) : (
            <p className="fine">
              No published Incomplete-Provider row for this trust in the 12 months held. This is not zero.
            </p>
          )}
          <p className="fine">
            Source: <Link to="/waiting-times">RTT waiting times series</Link> ·{' '}
            {rtt.data?.meta.trust_period}.
          </p>
        </section>

        <section className="trust-figure" aria-label="Site outcomes SHMI">
          <div className="trust-figure-head">
            <h3 className="label">Site outcomes (SHMI)</h3>
            <span className="trust-latest">{sites.length} sites</span>
          </div>
          {sites.length === 0 ? (
            <p className="fine">
              No site-level SHMI row for this trust in the {shmi.data?.meta.period ?? 'latest'} extract. This
              does not mean zero deaths or no sites.
            </p>
          ) : (
            <ul className="fine">
              {sites.map((site) => (
                <li key={`${site.site_code}-${site.site_name}`}>
                  {site.site_name ?? 'Unnamed site'}{' '}
                  <span className="mono">{site.site_code}</span> ·{' '}
                  {site.shmi === null ? 'Not published' : `${site.shmi.toFixed(4)} (${site.banding_label ?? 'band not published'})`}
                </li>
              ))}
            </ul>
          )}
          <p className="fine">
            {shmi.data?.meta.period} · source: <Link to={`/site-outcomes?trust=${upper}`}>SHMI site-level extract</Link>.
          </p>
        </section>

        <section className="trust-figure" aria-label="Care hours per patient day">
          <div className="trust-figure-head">
            <h3 className="label">Care hours per patient day (CHPPD)</h3>
            <span className="trust-latest">
              {chppdRow?.overall == null ? 'No row' : `${num(chppdRow.overall, 2)} hours`}
            </span>
          </div>
          {chppdRow?.overall != null ? (
            <>
              <p className="fine">
                {chppd.data?.meta.period} · registered nurses and midwives {num(chppdRow.registered_nurses_midwives, 2)} ·
                healthcare support workers {num(chppdRow.healthcare_support_workers, 2)} · total AHPs{' '}
                {num(chppdRow.total_ahps, 2)}. CHPPD overall is care hours per patient day on inpatient wards.
              </p>
              <p className="fine">
                {chppdRow.provider_type_label ?? 'Provider type not matched'} peer median:{' '}
                {num(chppdRow.peer_median_overall, 2)} hours across {chppdRow.peer_trusts ?? '—'} trusts of the same
                atlas type. This is an atlas calculation, not a ranking or quality rating.
              </p>
            </>
          ) : (
            <p className="fine">
              No CHPPD row for this trust in the {chppd.data?.meta.period ?? 'latest'} trust-level workbook. This
              is not zero care.
            </p>
          )}
          <p className="fine">
            Source: <Link to="/workforce">Workforce · CHPPD</Link> · NHS England.
          </p>
        </section>

        <section className="trust-figure" aria-label="DSPT security status">
          <div className="trust-figure-head">
            <h3 className="label">Data Security and Protection Toolkit</h3>
            <span className="trust-latest">{dsptRow?.status_year ?? 'No row'}</span>
          </div>
          {dsptRow ? (
            <>
              <p className="fine">{dsptRow.status}</p>
              <p className="fine">
                Published {dsptRow.date_of_publication ?? 'date not recorded'}.{' '}
                <a href={dsptRow.organisation_url} target="_blank" rel="noreferrer">
                  DSPT organisation record
                </a>{' '}
                · <Link to={`/dspt`}>all DSPT rows</Link>.
              </p>
            </>
          ) : (
            <p className="fine">
              No DSPT row for this trust code in the NHS England organisation export. Not shown as a pass
              or a failure.
            </p>
          )}
        </section>

        <section className="trust-figure" aria-label="GP registered lists in core catchment">
          <div className="trust-figure-head">
            <h3 className="label">GP registered lists in core catchment</h3>
            <span className="trust-latest">
              {gpRow ? formatNumber(gpRow.list_size) : 'No sum'}
            </span>
          </div>
          {gpRow ? (
            <p className="fine">
              {formatNumber(gpRow.practices)} GP practices with a postcode in this trust&apos;s core MSOAs,
              with {formatNumber(gpRow.list_size)} patients registered at those practices. This is a registered
              list, not the resident population of the catchment.
              {gpRow.resident_population != null && (
                <>
                  {' '}OHID core-catchment resident population: {formatNumber(gpRow.resident_population)};{' '}
                  {gpRow.list_per_1000_residents == null
                    ? 'per-1,000 context not available.'
                    : `${gpRow.list_per_1000_residents.toFixed(1)} registered patients per 1,000 residents (rough context only, not an official rate).`}
                </>
              )}
            </p>
          ) : (
            <p className="fine">
              No GP practice list sum for this trust&apos;s core catchment in the December 2026 publication.
            </p>
          )}
          <p className="fine">
            Source: <Link to="/gp-list-sizes">GP registered list sizes</Link> · NHS England, December 2026.
          </p>
        </section>
      </div>
    </section>
  );
}

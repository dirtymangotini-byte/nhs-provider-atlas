import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { fetchNhsPublicNhsbsa, fetchNhsPublicOverview } from '../api/client';
import {
  FreshnessStrip,
  PeriodBadge,
  SourceLine,
  formatCount,
  formatGbp,
  formatValue,
} from '../components/PublishedFreshness';
import './health-pages.css';
import './PublishedPages.css';

export function PublishedNhsbsaPage() {
  const { data, isPending, isError } = useQuery({
    queryKey: ['nhs-public-nhsbsa'],
    queryFn: fetchNhsPublicNhsbsa,
    staleTime: Infinity,
  });
  const runDate = useQuery({
    queryKey: ['nhs-public-overview'],
    queryFn: fetchNhsPublicOverview,
    staleTime: Infinity,
  }).data?.manifest.run_date;

  if (isPending) {
    return (
      <div className="container page published-page">
        <p className="eyebrow">Published data · NHSBSA</p>
        <p className="lede">Loading the NHSBSA prescribing and pharmacy data…</p>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="container page published-page">
        <p className="eyebrow">Published data · NHSBSA</p>
        <h1 className="display">The NHSBSA data file is not available.</h1>
        <p className="lede">
          Check the <Link to="/published">published data catalogue</Link>.
        </p>
      </div>
    );
  }

  const hospital = data.hospital_prescribing;
  const dispensing = data.pharmacy_dispensing;
  const flu = data.pharmacy_flu;

  return (
    <div className="container page health-page published-page">
      <header className="page-head">
        <p className="eyebrow">Published data · NHSBSA prescribing and pharmacy</p>
        <h1 className="display">Hospital prescribing and community pharmacy</h1>
        <p className="lede health-intro">
          NHSBSA is the NHS Business Services Authority. It publishes prescribing and pharmacy
          data. These rows come from the separate <span className="mono">nhs-public-data</span>{' '}
          pipeline. Every table shows its period, source link and fetch date. Trust totals are
          joined to the atlas trust directory where a trust code is published.
        </p>
      </header>

      <FreshnessStrip />

      <section className="published-section" aria-label="Hospital prescribing dispensed in the community">
        <div className="published-section-head">
          <h2 className="label">Hospital prescribing dispensed in the community</h2>
          <PeriodBadge period={hospital.period} runDate={runDate} />
        </div>
        <SourceLine source={hospital.source} />
        <div className="published-grid">
          <div className="published-card">
            <b>
              {formatCount(hospital.matched_trusts)} of {formatCount(hospital.rows.length)}
            </b>
            <span>Trust codes matched</span>
            <small>Exact code or published 00 suffix removed</small>
          </div>
          <div className="published-card">
            <b>{formatCount(hospital.matched_items)}</b>
            <span>Items in matched trusts</span>
            <small>Sum of published TOTAL_ITEMS</small>
          </div>
          <div className="published-card">
            <b>{formatGbp(hospital.matched_actual_cost_gbp)}</b>
            <span>Actual cost in matched trusts</span>
            <small>Sum of published TOTAL_ACTUAL_COST</small>
          </div>
          <div className="published-card">
            <b>{formatCount(hospital.unmatched_trusts)}</b>
            <span>Unmatched codes</span>
            <small>{hospital.unmatched_codes.join(', ') || 'none'}</small>
          </div>
        </div>
        <div className="published-join">
          <b>Trust join: {hospital.trust_join.matched} of {hospital.trust_join.codes_in_data} codes matched</b>
          <p>{hospital.trust_join.note}</p>
          {hospital.unmatched_codes.length > 0 && (
            <p className="fine">
              Codes left unmatched and not assigned to a trust: {hospital.unmatched_codes.join(', ')}.
            </p>
          )}
        </div>
        <p className="health-note">
          Each published row is one dispensing line. This table adds the published TOTAL_ITEMS and
          TOTAL_ACTUAL_COST lines for each trust. A trust with an unmatched code stays in the table
          with its published name and no link.
        </p>
        <div
          className="table-wrap"
          tabIndex={0}
          role="region"
          aria-label="Hospital prescribing by trust"
        >
          <table className="results-table health-table published-table">
            <caption className="fine">
              One row per published trust code, period {hospital.period ?? 'not held'}. Items and
              cost are sums of the published lines.
            </caption>
            <thead>
              <tr>
                <th scope="col">Trust</th>
                <th scope="col">Published code</th>
                <th scope="col">Atlas trust</th>
                <th scope="col" className="num">Items</th>
                <th scope="col" className="num">Actual cost</th>
              </tr>
            </thead>
            <tbody>
              {hospital.rows.map((row) => (
                <tr key={row.published_code}>
                  <th scope="row" className="health-name">
                    {row.trust_code ? (
                      <Link to={`/trusts/${encodeURIComponent(row.trust_code)}`}>
                        {row.trust_name}
                      </Link>
                    ) : (
                      row.trust_name
                    )}
                    {row.match_method && (
                      <span className="subline">
                        Match: {row.match_method === 'exact' ? 'exact code' : '00 suffix removed'}
                      </span>
                    )}
                  </th>
                  <td className="mono">{row.published_code}</td>
                  <td className="mono">{row.trust_code ?? 'no match'}</td>
                  <td className="num">{formatCount(row.items)}</td>
                  <td className="num">{formatGbp(row.actual_cost_gbp)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="published-section" aria-label="Community pharmacy dispensing">
        <div className="published-section-head">
          <h2 className="label">Community pharmacy prescription items by ICB</h2>
          <PeriodBadge period={dispensing.period} runDate={runDate} />
        </div>
        <SourceLine source={dispensing.source} />
        <p className="health-note">{dispensing.note}</p>
        <p className="health-note">
          <b>ICB page join:</b> {dispensing.system_join.matched_atlas_icb_pages} of{' '}
          {dispensing.system_join.icbs} ICBs link to an atlas ICB page. No trust code is published,
          so no trust join is possible.
        </p>
        <div
          className="table-wrap"
          tabIndex={0}
          role="region"
          aria-label="Community pharmacy items by ICB"
        >
          <table className="results-table health-table published-table">
            <caption className="fine">
              Published 'Items' rows added by ICB for {dispensing.period ?? 'the latest period'}.
              These are counts, not a measure of need.
            </caption>
            <thead>
              <tr>
                <th scope="col">ICB</th>
                <th scope="col">ICB code</th>
                <th scope="col" className="num">Items</th>
                <th scope="col">Atlas page</th>
              </tr>
            </thead>
            <tbody>
              {dispensing.rows.map((row) => (
                <tr key={row.icb_code}>
                  <th scope="row">{row.name}</th>
                  <td className="mono">{row.icb_code}</td>
                  <td className="num">{formatCount(row.items)}</td>
                  <td>
                    {row.system_page ? (
                      <Link to={`/systems/${encodeURIComponent(row.system_page)}`}>
                        ICB page
                      </Link>
                    ) : (
                      'no match'
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="published-section" aria-label="Pharmacy flu vaccination">
        <div className="published-section-head">
          <h2 className="label">Adult flu vaccine doses in community pharmacies</h2>
          <PeriodBadge period={flu.period} runDate={runDate} />
        </div>
        <SourceLine source={flu.source} />
        <p className="health-note">{flu.note}</p>
        <div
          className="table-wrap"
          tabIndex={0}
          role="region"
          aria-label="Pharmacy flu vaccine doses by region"
        >
          <table className="results-table health-table published-table">
            <caption className="fine">
              Season doses published for the latest processed month, added by region.
            </caption>
            <thead>
              <tr>
                <th scope="col">Region</th>
                <th scope="col" className="num">Season doses</th>
                <th scope="col">Latest month</th>
              </tr>
            </thead>
            <tbody>
              {flu.rows.map((row) => (
                <tr key={row.region}>
                  <th scope="row">{row.region}</th>
                  <td className="num">{formatValue(row.doses, 0)}</td>
                  <td className="health-date">{row.period ?? 'not held'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="health-note">
          These rows carry a region name and no trust or provider code. They stay at region level
          and are not split into trusts.
        </p>
        <p className="health-links">
          <Link to="/published">All published data</Link>
          <Link to="/published/nhs-england">NHS England series</Link>
          <Link to="/trusts">Trusts</Link>
          <Link to="/systems">Systems</Link>
        </p>
      </section>
    </div>
  );
}

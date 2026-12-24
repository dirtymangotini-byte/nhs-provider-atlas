import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { fetchNoFPublishedIndex, fetchNoFPublishedVerification } from '../api/client';
import { ExternalLink, SourceNote } from '../components/NoFPublishedBits';
import { NoFError, NoFLoading, NoFPage } from '../components/NoFPublishedNav';
import { formatPublishedDate } from '../lib/nofPublished';

export function NoFAboutPage() {
  const { data: index, isPending: indexPending, isError: indexError } = useQuery({
    queryKey: ['nofp-index'],
    queryFn: fetchNoFPublishedIndex,
    staleTime: Infinity,
    retry: false,
  });
  const { data: verification, isPending: verificationPending, isError: verificationError } = useQuery({
    queryKey: ['nofp-verification'],
    queryFn: fetchNoFPublishedVerification,
    staleTime: Infinity,
    retry: false,
  });

  if (indexPending || verificationPending) return <NoFLoading label="Loading how this extract is built…" />;
  if (indexError || verificationError || !index || !verification) {
    return (
      <NoFPage>
        <NoFError title="The NOF about page is not available." />
      </NoFPage>
    );
  }

  const summary = verification.summary;
  const quality = index.data_quality;
  const current = index.quarters[index.quarters.length - 1];
  const counts = index.counts;

  return (
    <NoFPage className="nofp-about-page">
      <header className="nofp-header">
        <p className="eyebrow">About these pages · Extract generated {formatPublishedDate(index.generated)}</p>
        <h1 className="display">NHS England&apos;s published NOF extract, kept honest.</h1>
        <p className="lede">
          These are Provider Atlas pages built on NHS England&apos;s own published NHS Oversight Framework quarterly CSV
          files. They are independent of NHS England. Every published figure is copied from those files; every gap and
          every unverified comparison is stated plainly.
        </p>
      </header>

      <section className="nofp-section nofp-section--split">
        <div className="nofp-panel">
          <p className="eyebrow">What this is</p>
          <h2>NHS England&apos;s published extract as its own source</h2>
          <p>
            NHS England publishes quarterly NOF data files and league tables for acute, mental health and community, and
            ambulance trusts. The latest quarter in this extract is <strong>{current.label}</strong>, published{' '}
            {formatPublishedDate(current.published)}, covering {current.providers} providers. The extract also holds the four
            quarters of 2025/26 and Q1 2026/27, six published quarters in total.
          </p>
          <p>
            The published extract is kept separate from the atlas&apos;s independently derived NOF layer. The atlas layer,
            shown on trust domain pages and in the Data door league table, uses the atlas&apos;s own arithmetic on a limited
            set of measures. These pages show NHS England&apos;s published segments, scores and metrics next to that derived
            layer and say whether they match.
          </p>
        </div>
        <div className="nofp-panel">
          <p className="eyebrow">What these pages add</p>
          <h2>Built for getting from a question to a trust</h2>
          <ul className="nofp-bullets">
            <li>An overview map coloured by published segment, with provider type and segment filters.</li>
            <li>Rankings by overall league table, by six domains and by any published metric, with add-and-remove filters.</li>
            <li>Region and ICB breakdowns of the filtered view, labelled as simple unweighted means, not official aggregates.</li>
            <li>A page for every published trust: overall position, six domains, every published metric with its threshold and source, and six quarters of movement.</li>
            <li>Trust comparison on overall position, domain scores and every published metric.</li>
            <li>A plain verification page: 3 of 154 published codes derived and matched, 151 not verified, with reasons.</li>
            <li>Every threshold labelled by year, with scoring rules labelled 2025/26 and not shown as 2026/27 rules; every source file recorded with its URL and SHA-256, plus the separate ICB source file.</li>
          </ul>
          <p className="nofp-note">
            NHS England&apos;s own NOF dashboard at data.england.nhs.uk offers the official overview, league table, compare,
            provider, reference and about views for the published data. These atlas pages are an independent alternative and
            should be checked against the official files for formal use.
          </p>
        </div>
      </section>

      <section className="nofp-section" aria-labelledby="nofp-limits-title">
        <div className="nofp-section-head">
          <div>
            <p className="eyebrow">What cannot be computed or is not published</p>
            <h2 id="nofp-limits-title">Limits stated plainly</h2>
          </div>
          <p className="nofp-note">
            Nothing below is filled with an estimate. Where a value is missing, the pages say so.
          </p>
        </div>
        <div className="nofp-limits-grid">
          <article className="nofp-limit-card">
            <h3>No 2026/27 technical metric specification</h3>
            <p>
              As of 20 December 2026 no 2026/27 technical metric specification was found on england.nhs.uk. The latest
              published specification is {index.thresholds.technical_specification.latest_year}. Rules from it are labelled
              2025/26 and are not presented as 2026/27 rules. Metrics with no verified rule show &ldquo;no scoring rule
              verified&rdquo;. The 2026/27 fixed segment thresholds come from the 2026/27 methodology manual.
            </p>
            <p className="nofp-fine">
              <ExternalLink href={index.source.technical_specification_2025_26_url}>Technical metric specification 2025/26</ExternalLink>
            </p>
          </article>
          <article className="nofp-limit-card">
            <h3>122 of 154 is not 122 verified codes</h3>
            <p>
              {counts.published_metric_codes} distinct OF codes appear across the six quarters: {counts.individual_metric_codes}{' '}
              individual metric codes ({counts.base_metric_codes} base values and {counts.score_codes} scores) plus{' '}
              {counts.domain_codes + counts.summary_codes} domain or summary outputs. The pipeline derived and matched{' '}
              <strong>{summary.categories.derived_matched} of 154</strong> codes across {summary.matched_rows} trust-quarter
              rows. The other {summary.published_metric_ids_total - summary.categories.derived_matched} are not verified.
            </p>
            <p className="nofp-fine">
              <Link to="/nof/verification">See every code and its reason →</Link>
            </p>
          </article>
          <article className="nofp-limit-card">
            <h3>RVJ is not in Q2 2026/27</h3>
            <p>
              Q2 2026/27 covers {current.providers} providers. RVJ (North Bristol NHS Trust) was in Q1 2026/27 ({counts.previous_providers}{' '}
              providers) but not Q2. NHS England&apos;s Q2 2026/27 segmentation summary states that North Bristol NHS Trust
              merged into Bristol NHS Foundation Trust (RA7) at the start of the quarter. RVJ&apos;s latest published
              position is Q1 2026/27.
            </p>
          </article>
          <article className="nofp-limit-card">
            <h3>TAD, TAH and TAJ: ICB from the ODS care trusts report and map points from published postcodes</h3>
            <p>
              {quality.unmapped_codes.length > 0
                ? `${quality.unmapped_codes.length} trusts (${quality.unmapped_codes.join(', ')}) have no coordinates in the atlas directory, so they are not on the map. `
                : 'All 202 atlas trusts have a map position. '}
              The published NOF CSVs do not contain ICB or coordinates. ICB for the other{' '}
              {quality.icb_source_counts?.atlas_directory ?? 199} trusts comes from the atlas directory, built from the NHS
              England ODS trust reference report (etr). ICB for TAD, TAH and TAJ comes from the separate NHS England ODS care
              trusts report (ect), and their published postcodes are geocoded with postcodes.io so they appear on the NOF map.
            </p>
            {index.icb_mapping ? (
              <>
                <p className="nofp-fine">
                  {Object.values(index.icb_mapping.mapping)
                    .map((entry) => `${entry.code} → ${entry.icb_name} (${entry.icb})`)
                    .join('; ')}
                  . The same report gives postcode and town. The report has no coordinates; the published postcodes are
                  geocoded with postcodes.io (an ONS Postcode Directory service) to a postcode centroid (
                  {Object.values(index.icb_mapping.mapping)
                    .map((entry) => `${entry.code} ${entry.lat ?? '—'}, ${entry.lon ?? '—'}`)
                    .join('; ')}
                  ), so these trusts appear on the map. A postcode centroid marks the postcode, not a building entrance.
                </p>
                <p className="nofp-fine">
                  <ExternalLink href={index.icb_mapping.source.url}>ODS care trusts report (ect)</ExternalLink>, fetched{' '}
                  {formatPublishedDate(index.icb_mapping.source.fetched)}, bytes at <code>{index.icb_mapping.source.raw_file}</code>,
                  SHA-256 <code className="nofp-sha">{index.icb_mapping.source.sha256}</code>. Kept in its own file, separate
                  from the NOF extract and the atlas directory. No ICB or map position is inferred where a source is silent.
                </p>
              </>
            ) : null}
          </article>
          <article className="nofp-limit-card">
            <h3>Three 2025/26 providers are outside the atlas directory</h3>
            <p>
              {quality.atlas_vs_published_providers.published_2025_26_not_in_atlas.join(', ')} appear in 2025/26 league
              tables but are not in the atlas directory of {counts.atlas_providers} trusts. They are excluded from the atlas
              provider directory, though their rows remain in the published source files. No atlas trust is missing from every
              published league table.
            </p>
          </article>
          <article className="nofp-limit-card">
            <h3>2025/26 and 2026/27 are not directly comparable</h3>
            <p>
              2025/26 used five domains and a quartile model. 2026/27 uses six domains and fixed average-score thresholds.
              Domain labels, codes and the number of domains differ. Six-quarter charts show movement within each published
              file, not a like-for-like trend across the methodology change.
            </p>
          </article>
          <article className="nofp-limit-card">
            <h3>Q1 2025/26 files have no Quarter column</h3>
            <p>
              The Q1 2025/26 data and league files have no Quarter column. Rows are labelled Q1 2025/26 from the file&apos;s
              Reporting_date field and the published metadata page. Other quarters are filtered by their Quarter column.
            </p>
          </article>
          <article className="nofp-limit-card">
            <h3>Metrics are shown in full for Q1 and Q2 2026/27 only</h3>
            <p>
              Provider metric tables show every published metric row for Q1 and Q2 2026/27. Earlier quarters carry the
              overall score, segment, rank and domain scores from their published files; 2025/26 metric rows use different
              codes and are not mixed into the 2026/27 metric table.
            </p>
          </article>
          <article className="nofp-limit-card">
            <h3>No value is imputed</h3>
            <p>
              Where a metric is not published for a trust, it is shown as not published, not as zero. Where NHS England
              publishes a score without a trust value, the pages say score only. Region and ICB means are simple unweighted
              means of the trusts shown and are not NHS England published aggregates.
            </p>
          </article>
        </div>
      </section>

      <section className="nofp-section" aria-labelledby="nofp-checks-title">
        <div className="nofp-section-head">
          <div>
            <p className="eyebrow">Checks run on this extract</p>
            <h2 id="nofp-checks-title">What was checked, and when</h2>
          </div>
          <p className="nofp-note">
            Checked when the extract was generated on {formatPublishedDate(index.generated)}. Tests in the repository read
            the committed extract and check these values and counts.
          </p>
        </div>
        <div className="nofp-panel">
          <ul className="nofp-bullets">
            {quality.checks.map((check) => (
              <li key={check}>{check}</li>
            ))}
            <li>
              Q1 2026/27 restatement check: {quality.restatement_check.compared.toLocaleString('en-GB')} Q1 rows in the Q1 2026/27 data files compared
              with the Q1 rows inside the Q2 2026/27 data files; {quality.restatement_check.different} differ (maximum
              difference {quality.restatement_check.max_abs_diff}); rows only in Q1 file{' '}
              {quality.restatement_check.rows_only_in_q1_file}; rows only in Q2 file {quality.restatement_check.rows_only_in_q2_file}.
            </li>
            <li>
              Q1 2026/27 league table versus Q1 summary rows in the Q2 2026/27 data files: average score and segment compared
              for every provider; no differences found.
            </li>
            <li>
              Pipeline derivation check: {summary.matched_rows} of {summary.comparison_rows} rows matched across{' '}
              {summary.categories.derived_matched} codes (OF0001, OF0005, OF0020); maximum difference{' '}
              {summary.max_abs_diff?.toFixed(6) ?? '—'}; pipeline registry generated {summary.generated_at ?? 'at an unrecorded time'}.
            </li>
            <li>
              Every source file parsed and checksummed: {index.sources.length} CSV files across six quarters, with URL,
              SHA-256 and row counts recorded on the <Link to="/nof/reference">reference page</Link>.
            </li>
          </ul>
        </div>
      </section>

      <section className="nofp-section" aria-labelledby="nofp-built-title">
        <div className="nofp-section-head">
          <div>
            <p className="eyebrow">Manual rebuild</p>
            <h2 id="nofp-built-title">Kept out of scheduled runs</h2>
          </div>
        </div>
        <div className="nofp-panel">
          <p>
            This extract is rebuilt by hand with <code>scripts/fetch_nof_published.py</code> when NHS England publishes the
            next quarterly files. The script is not called by the scheduled ingest, CI or Pages workflows. The downloaded
            CSVs are cached under <code>data/cache/nof-published/</code>, which is never committed. The static output is
            committed under <code>samples/public/data/nof-published/</code> with {index.sources.length} source files,{' '}
            {index.metrics.length} metric codes, {index.counts.atlas_providers} provider files and the verification record.
          </p>
          <p className="nofp-note">
            To rebuild after a new publication, update the quarter URLs in the script if they changed, then run it with the
            derivation folder from the full pipeline run. The script checks that every CSV parses, records checksums, verifies
            Q1 restatement and fails loudly if the code catalogue differs from the pipeline registry. This page does not
            update automatically.
          </p>
        </div>
      </section>

      <section className="nofp-panel" aria-label="Sources and licence">
        <h2>Sources, licence and attribution</h2>
        <ul className="nofp-bullets">
          <li>
            <ExternalLink href={index.source.metadata_url}>NHS Oversight Framework CSV metadata file</ExternalLink> for the
            current quarter, including column definitions. Source of every published number on these pages.
          </li>
          <li>
            <ExternalLink href={index.source.methodology_url}>NHS Oversight Framework 2026/27 methodology manual</ExternalLink>{' '}
            for fixed segment thresholds and the financial override.
          </li>
          <li>
            <ExternalLink href={index.source.technical_specification_2025_26_url}>
              NHS Oversight Framework technical metric specification document – 2025/26
            </ExternalLink>{' '}
            for the scoring rules labelled 2025/26. No 2026/27 technical metric specification was found as of 20 December 2026.
          </li>
          {index.icb_mapping ? (
            <li>
              <ExternalLink href={index.icb_mapping.source.url}>NHS England ODS care trusts report (ect)</ExternalLink> for the
              ICB, postcode and town of {(index.icb_mapping.trusts_without_icb_in_atlas ?? []).join(', ')}, kept as its own source
              file with URL and SHA-256. It has no coordinates.
            </li>
          ) : null}
          <li>
            <ExternalLink href="https://data.england.nhs.uk/nhs-oversight-framework/">NHS England&apos;s own NOF dashboard</ExternalLink>{' '}
            for the official published views.
          </li>
          <li>
            Map positions use postcode coordinates in the atlas directory; basemap © OpenStreetMap contributors. Licence for
            NHS England published data: Open Government Licence v3.0; check the source page for exact terms.
          </li>
        </ul>
        <p className="nofp-note">
          {quality.notes.map((note) => (
            <span key={note} className="nofp-note-block">
              {note}
            </span>
          ))}
        </p>
      </section>

      <SourceNote>
        These pages are part of Provider Atlas v{__APP_VERSION__} and are independent of NHS England. Published NOF values
        are copied from NHS England&apos;s quarterly CSV extracts; the atlas&apos;s own derived NOF layer is kept separate.{' '}
        <Link to="/nof/reference">Reference and sources</Link> · <Link to="/nof/verification">Verification</Link>.
      </SourceNote>
    </NoFPage>
  );
}

import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchNoFPublishedIndex } from '../api/client';
import type { NoFPublishedMetricKind } from '../api/types';
import { ExternalLink, RuleBlock } from '../components/NoFPublishedBits';
import { NoFError, NoFLoading, NoFPage } from '../components/NoFPublishedNav';
import { formatPublishedDate, shortQuarter } from '../lib/nofPublished';

const KIND_LABEL: Record<NoFPublishedMetricKind, string> = {
  base: 'Base value',
  score: 'Score',
  domain: 'Domain output',
  summary: 'Summary output',
};

type QuarterFilter = 'all' | 'q2' | 'current' | 'prior';

export function NoFReferencePage() {
  const { data: index, isPending, isError } = useQuery({
    queryKey: ['nofp-index'],
    queryFn: fetchNoFPublishedIndex,
    staleTime: Infinity,
    retry: false,
  });
  const [search, setSearch] = useState('');
  const [kind, setKind] = useState<'all' | NoFPublishedMetricKind>('all');
  const [quarterFilter, setQuarterFilter] = useState<QuarterFilter>('all');

  const sourcesByQuarter = useMemo(() => {
    if (!index) return [];
    return index.quarters.map((quarter) => ({
      quarter,
      files: index.sources.filter((source) => source.quarter === quarter.quarter),
    }));
  }, [index]);

  if (isPending) return <NoFLoading label="Loading thresholds, metrics and sources…" />;
  if (isError || !index) {
    return (
      <NoFPage>
        <NoFError title="The NOF reference is not available." />
      </NoFPage>
    );
  }

  const thresholds = index.thresholds;
  const icbMapping = index.icb_mapping;
  const icbAtlasCount = index.data_quality.icb_source_counts?.atlas_directory ?? 199;
  const current = thresholds.current;
  const prior = thresholds.prior;
  const specification = thresholds.technical_specification;
  const needle = search.trim().toLowerCase();
  const shown = index.metrics.filter((metric) => {
    if (kind !== 'all' && metric.kind !== kind) return false;
    if (quarterFilter === 'q2' && !metric.published_in_q2) return false;
    if (quarterFilter === 'current' && !metric.published_in_2026_27) return false;
    if (quarterFilter === 'prior' && metric.published_in_2026_27) return false;
    if (!needle) return true;
    return (
      metric.code.toLowerCase().includes(needle) ||
      metric.description.toLowerCase().includes(needle) ||
      metric.domain.toLowerCase().includes(needle) ||
      (metric.sub_domain ?? '').toLowerCase().includes(needle)
    );
  });

  return (
    <NoFPage className="nofp-reference-page">
      <header className="nofp-header">
        <p className="eyebrow">NOF reference · Method, thresholds, 154 codes, 36 CSV files and 1 ICB source</p>
        <h1 className="display">Every threshold, code and source in one place.</h1>
        <p className="lede">
          What the {current.year} fixed thresholds are, how they differ from {prior.year}, which scoring rules are verified
          as {specification.latest_year} rules, and the exact NHS England CSV files and ICB source used to build this extract
          with their SHA-256 checksums.
        </p>
      </header>

      <p className="nofp-alert">
        <strong>Scoring rules on these pages are {specification.latest_year} rules, not {current.year} rules.</strong> They come
        from the NHS Oversight Framework technical metric specification document – {specification.latest_year} (reference{' '}
        {specification.reference}, last updated {formatPublishedDate(specification.last_updated)}).{' '}
        {specification.latest_year === '2025/26' ? 'No 2026/27 technical metric specification was found as of 20 December 2026.' : ''}
      </p>

      <section className="nofp-section" aria-labelledby="nofp-thresholds-title">
        <div className="nofp-section-head">
          <div>
            <p className="eyebrow">Segments · {current.year}</p>
            <h2 id="nofp-thresholds-title">{current.label}</h2>
          </div>
          <p className="nofp-note">
            {current.method} Source: <ExternalLink href={current.source_url}>{current.source}</ExternalLink>, published{' '}
            {formatPublishedDate(current.published)}.
          </p>
        </div>
        <div className="nofp-table-wrap" tabIndex={0} role="region" aria-label="2026/27 fixed segment thresholds">
          <table className="nofp-table">
            <caption>
              2026/27 fixed average-score thresholds with observed Q2 2026/27 published average-score ranges by segment.
            </caption>
            <thead>
              <tr>
                <th scope="col">Segment</th>
                <th scope="col">Threshold rule</th>
                <th scope="col" className="num">Observed Q2 2026/27 lowest average</th>
                <th scope="col" className="num">Observed Q2 2026/27 highest average</th>
                <th scope="col" className="num">Trusts in Q2 2026/27</th>
              </tr>
            </thead>
            <tbody>
              {current.segments.map((rule) => {
                const observed = current.observed_q2_ranges[String(rule.segment)];
                return (
                  <tr key={rule.segment}>
                    <th scope="row">Segment {rule.segment}</th>
                    <td>{rule.rule}</td>
                    <td className="num">{observed ? observed.min.toFixed(2) : '—'}</td>
                    <td className="num">{observed ? observed.max.toFixed(2) : '—'}</td>
                    <td className="num">{observed ? observed.count : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="nofp-note">{current.note}</p>
        <div className="nofp-panel">
          <h3>Financial override</h3>
          <p>{current.financial_override}</p>
          <p className="nofp-note">
            Observed segment 3 includes a trust with average 1.69 and observed segment 2 ends at 2.32; the rule column is
            quoted from the methodology manual, while the observed columns are facts from the Q2 2026/27 league tables.
          </p>
        </div>
      </section>

      <section className="nofp-section" aria-labelledby="nofp-prior-title">
        <div className="nofp-section-head">
          <div>
            <p className="eyebrow">Prior year · {prior.year}</p>
            <h2 id="nofp-prior-title">{prior.label}</h2>
          </div>
          <p className="nofp-note">{prior.method}</p>
        </div>
        <p className="nofp-note">
          Source: <ExternalLink href={prior.source_url}>{prior.source}</ExternalLink>. {specification.note} Reference{' '}
          {specification.reference}, date last updated {formatPublishedDate(specification.last_updated)}.
        </p>

        <div className="nofp-table-wrap" tabIndex={0} role="region" aria-label="Domain definitions in 2025/26 and 2026/27">
          <table className="nofp-table">
            <caption>Published domain codes differ between 2025/26 (five domains) and 2026/27 (six domains).</caption>
            <thead>
              <tr>
                <th scope="col">2025/26 domain (five)</th>
                <th scope="col">Score code</th>
                <th scope="col">Segment code</th>
                <th scope="col">2026/27 domain (six)</th>
                <th scope="col">Score code</th>
                <th scope="col">Segment code</th>
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: Math.max(index.domains.prior.length, index.domains.current.length) }).map((_, position) => {
                const oldDomain = index.domains.prior[position];
                const newDomain = index.domains.current[position];
                return (
                  <tr key={position}>
                    <th scope="row">{oldDomain?.label ?? '—'}</th>
                    <td>{oldDomain?.score_code ?? '—'}</td>
                    <td>{oldDomain?.segment_code ?? '—'}</td>
                    <th scope="row">{newDomain?.label ?? '—'}</th>
                    <td>{newDomain?.score_code ?? '—'}</td>
                    <td>{newDomain?.segment_code ?? '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="nofp-note">
          The 2025/26 specification description of domain segments: domain average scores are divided into quartiles (1 up to
          and including the 25th percentile, 2 up to the 50th, 3 up to the 75th, 4 up to the 100th). For {current.year}, the
          methodology manual gives fixed overall thresholds and describes domain scores as average metric scores placed into
          four equally sized bands. No {current.year} technical metric specification was found as of 20 December 2026.
        </p>
      </section>

      <section className="nofp-section" aria-labelledby="nofp-catalogue-title">
        <div className="nofp-section-head">
          <div>
            <p className="eyebrow">Metric reference · all published codes</p>
            <h2 id="nofp-catalogue-title">Catalogue of {index.metrics.length} codes</h2>
          </div>
          <p className="nofp-note">
            {index.counts.individual_metric_codes} individual metric codes ({index.counts.base_metric_codes} base values +{' '}
            {index.counts.score_codes} scores) and {index.counts.domain_codes + index.counts.summary_codes} domain or summary
            codes across six published quarters. Rules are verified {specification.latest_year} technical specification rules
            only; they are not 2026/27 rules. No 2026/27 technical metric specification was found as of 20 December 2026.
          </p>
        </div>

        <div className="nofp-controls">
          <div className="nofp-controls-row">
            <div className="nofp-field nof-field--search nofp-field--search">
              <label htmlFor="nofp-ref-search">Search code, metric or domain</label>
              <input
                id="nofp-ref-search"
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="e.g. OF0003, waiting, finance"
              />
            </div>
            <div className="nofp-field">
              <label htmlFor="nofp-ref-kind">Code kind</label>
              <select id="nofp-ref-kind" value={kind} onChange={(event) => setKind(event.target.value as typeof kind)}>
                <option value="all">All kinds ({index.metrics.length})</option>
                <option value="base">Base value</option>
                <option value="score">Score</option>
                <option value="domain">Domain output</option>
                <option value="summary">Summary output</option>
              </select>
            </div>
            <div className="nofp-field">
              <label htmlFor="nofp-ref-quarter">Published in</label>
              <select id="nofp-ref-quarter" value={quarterFilter} onChange={(event) => setQuarterFilter(event.target.value as QuarterFilter)}>
                <option value="all">Any published quarter</option>
                <option value="q2">Q2 2026/27 ({index.metrics.filter((metric) => metric.published_in_q2).length})</option>
                <option value="current">2026/27 Q1 or Q2 ({index.metrics.filter((metric) => metric.published_in_2026_27).length})</option>
                <option value="prior">2025/26 only ({index.metrics.filter((metric) => !metric.published_in_2026_27).length})</option>
              </select>
            </div>
          </div>
          <p className="nofp-status" role="status">
            Showing {shown.length} of {index.metrics.length} published codes.
          </p>
        </div>

        {shown.length === 0 ? (
          <div className="nofp-panel nofp-empty">
            <h2>No code matches these filters.</h2>
            <p>Clear the search or filters to see all {index.metrics.length} published codes.</p>
          </div>
        ) : (
          <div className="nofp-ref-grid">
            {shown.map((metric) => (
              <article className="nofp-ref-card" key={metric.code}>
                <div className="nofp-ref-head">
                  <code>{metric.code}</code>
                  <span className="nofp-kind-pill">{KIND_LABEL[metric.kind]}</span>
                  {metric.kind === 'base' && metric.score_code ? <span className="nofp-sub">score {metric.score_code}</span> : null}
                  {metric.kind === 'score' && metric.base_code ? <span className="nofp-sub">base {metric.base_code}</span> : null}
                </div>
                <h3>{metric.description || 'Description not recorded'}</h3>
                <p className="nofp-meta">
                  {metric.domain || 'Domain not recorded'}
                  {metric.sub_domain ? ` · ${metric.sub_domain}` : ''}
                  {metric.units ? ` · units: ${metric.units}` : ''}
                </p>
                <p className="nofp-note">
                  Published in: {metric.quarters.length > 0 ? metric.quarters.map(shortQuarter).join(', ') : 'no quarter recorded'}
                  {metric.published_in_q2 ? ' · includes Q2 2026/27' : ''}
                  {metric.published_in_2026_27 ? '' : ' · 2025/26 only'}
                </p>
                {metric.kind === 'domain' || metric.kind === 'summary' ? (
                  <p className="nofp-rule nofp-rule--missing">
                    <span className="nofp-rule-tag">Methodology output</span>
                    <span>
                      {metric.kind === 'domain'
                        ? `Published domain ${metric.domain_role === 'segment' ? 'segment' : 'score'} output${metric.domain_year ? ` for ${metric.domain_year}` : ''}. Not a base metric; it is produced by the domain scoring rule.`
                        : 'Published summary output (average, quartile, override or adjusted segment). Not a base metric; it is produced by the overall scoring rule.'}
                    </span>
                  </p>
                ) : (
                  <RuleBlock rule={metric.rule} compact />
                )}
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="nofp-section" aria-labelledby="nofp-sources-title">
        <div className="nofp-section-head">
          <div>
            <p className="eyebrow">Sources · {index.sources.length} CSV files</p>
            <h2 id="nofp-sources-title">Every published file used, with checksum</h2>
          </div>
          <p className="nofp-note">
            Downloaded from england.nhs.uk on {formatPublishedDate(index.generated)}. The SHA-256 is over the exact bytes
            used to build this extract. Each quarter also links to its CSV metadata page.
          </p>
        </div>

        {sourcesByQuarter.map(({ quarter, files }) => (
          <section className="nofp-source-group" key={quarter.quarter} aria-label={`${quarter.label} sources`}>
            <div className="nofp-source-head">
              <h3>{quarter.label}</h3>
              <p className="nofp-fine">
                Published {formatPublishedDate(quarter.published)} ·{' '}
                <ExternalLink href={quarter.metadata_url}>CSV metadata file</ExternalLink>
              </p>
            </div>
            <div className="nofp-table-wrap" tabIndex={0} role="region" aria-label={`${quarter.label} published CSV files`}>
              <table className="nofp-table nofp-source-table">
                <caption>{quarter.label} NHS England published files used in this extract.</caption>
                <thead>
                  <tr>
                    <th scope="col">File</th>
                    <th scope="col">Table</th>
                    <th scope="col">Provider type</th>
                    <th scope="col" className="num">Rows for quarter</th>
                    <th scope="col" className="num">Rows in file</th>
                    <th scope="col">SHA-256</th>
                  </tr>
                </thead>
                <tbody>
                  {files.map((source) => (
                    <tr key={source.id}>
                      <th scope="row">
                        <a href={source.url} target="_blank" rel="noreferrer">
                          {source.filename} ↗
                        </a>
                      </th>
                      <td>{source.kind === 'league' ? 'League table' : 'Data'}</td>
                      <td>{source.provider_type_label}</td>
                      <td className="num">{source.rows_for_quarter}</td>
                      <td className="num">{source.rows_total}</td>
                      <td className="nofp-sha">{source.sha256}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ))}
      </section>

      {icbMapping ? (
        <section className="nofp-section" aria-labelledby="nofp-icb-source-title">
          <div className="nofp-section-head">
            <div>
              <p className="eyebrow">ICB source · separate file</p>
              <h2 id="nofp-icb-source-title">ICB mapping for trusts with no ICB in the atlas directory</h2>
            </div>
            <p className="nofp-note">Kept as its own source file, separate from the NOF extract and the atlas directory.</p>
          </div>
          <div className="nofp-panel">
            <p>
              <strong>{icbMapping.source.name}.</strong> URL:{' '}
              <ExternalLink href={icbMapping.source.url}>{icbMapping.source.url}</ExternalLink>. Fetched{' '}
              {formatPublishedDate(icbMapping.source.fetched)}. Exact bytes kept at <code>{icbMapping.source.raw_file}</code>{' '}
              with SHA-256 <code className="nofp-sha">{icbMapping.source.sha256}</code>. Report specification:{' '}
              <ExternalLink href={icbMapping.source.catalogue_url}>ODS Reference Data Catalogue</ExternalLink>.
            </p>
            <p>
              This report gives ICB, postcode and town for:{' '}
              {Object.values(icbMapping.mapping).map((entry, position, list) => (
                <span key={entry.code}>
                  <strong>{entry.code}</strong> → {entry.icb_name} ({entry.icb}), postcode {entry.postcode ?? 'not given'}, town{' '}
                  {entry.town ?? 'not given'}
                  {entry.lat != null && entry.lon != null
                    ? `, postcode centroid ${entry.lat}, ${entry.lon}`
                    : ', no coordinates'}
                  {position < list.length - 1 ? '; ' : '.'}
                </span>
              ))}{' '}
              The report has no latitude or longitude. Their published postcodes were geocoded with postcodes.io (an ONS
              Postcode Directory service; {icbMapping.coordinates_source?.url ?? 'https://postcodes.io/'}) to a postcode
              centroid, so these trusts appear on the NOF map. A postcode centroid marks the postcode, not a building entrance.
              No ICB or coordinate is inferred where the source is silent.
            </p>
            {icbMapping.not_mapped.length > 0 ? (
              <p>
                Not mapped from this source:{' '}
                {icbMapping.not_mapped.map((item) => `${item.code} (${item.reason})`).join('; ')}.
              </p>
            ) : null}
            <p className="nofp-note">
              ICB for the other {icbAtlasCount} atlas trusts comes from the atlas directory, built from the NHS England ODS trust
              reference report (etr): <ExternalLink href={icbMapping.atlas_directory_source.url}>{icbMapping.atlas_directory_source.url}</ExternalLink>.
              The NOF published CSVs do not contain ICB. The separate mapping file is{' '}
              <code>samples/public/data/icb-mapping.json</code>; its raw source is <code>samples/ods/ect.csv</code>.
            </p>
          </div>
        </section>
      ) : null}

      <section className="nofp-panel" aria-label="Reference links">
        <h2>Read next</h2>
        <p className="nofp-link-row">
          <Link to="/nof/verification" className="nofp-button">
            What matches the atlas and what does not →
          </Link>
          <Link to="/nof/about" className="nofp-text-link">
            How this extract is built and what cannot be computed
          </Link>
          <ExternalLink href={index.source.metadata_url}>NHS England CSV metadata file</ExternalLink>
          <ExternalLink href={index.source.methodology_url}>2026/27 methodology manual</ExternalLink>
          <ExternalLink href="https://data.england.nhs.uk/nhs-oversight-framework/">NHS England NOF dashboard</ExternalLink>
        </p>
      </section>
    </NoFPage>
  );
}

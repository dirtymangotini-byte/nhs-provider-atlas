import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { fetchNoFIndex, fetchSiteIndex, fetchSources } from '../api/client';
import { GAP_OWNER, GAP_PRIORITY, buildGapRegister } from '../lib/sourceHealth';
import './health-pages.css';

export function GapsPage() {
  const { data: sources, isPending, isError } = useQuery({
    queryKey: ['sources'],
    queryFn: fetchSources,
    staleTime: Infinity,
  });
  const { data: nof } = useQuery({
    queryKey: ['nof'],
    queryFn: fetchNoFIndex,
    staleTime: Infinity,
    retry: false,
  });
  const { data: index } = useQuery({
    queryKey: ['site-index'],
    queryFn: fetchSiteIndex,
    staleTime: Infinity,
  });

  const register = useMemo(
    () => (sources ? buildGapRegister(sources, nof ?? null, index ?? null) : null),
    [sources, nof, index],
  );

  if (isPending) {
    return (
      <div className="container page">
        <p className="eyebrow">Data gaps</p>
        <p className="lede">Loading the gap register…</p>
      </div>
    );
  }

  if (isError || !sources || !register) {
    return (
      <div className="container page">
        <p className="eyebrow">Data gaps</p>
        <h1 className="display">The gap register is not available.</h1>
        <p className="lede">The static source files were not built for this copy of the site.</p>
      </div>
    );
  }

  const parsedText =
    register.counts.parsedAreas !== null && register.counts.totalAreas !== null
      ? `${register.counts.parsedAreas} of ${register.counts.totalAreas} work areas parsed`
      : 'Parsed work-area count not held';

  return (
    <div className="container page health-page">
      <header className="page-head">
        <p className="eyebrow">Data gaps</p>
        <h1 className="display">What is missing, and what would close it?</h1>
        <p className="lede health-intro">
          This is the public gap register. It lists statistics work areas with no honest join and
          Oversight Framework measures with no trust-level series. A gap is not filled by a guess.
          The source, blocker and closing evidence are shown.
        </p>
        <p className="fine">
          {parsedText}. A work area marked rejected was checked and could not be joined without an
          unsafe assumption. The <Link to="/source-health">source health page</Link> shows the
          current state of every area.
        </p>
      </header>

      <section className="health-summary" aria-label="Gap counts">
        <div className="health-card">
          <b>{register.counts.workAreas.toLocaleString('en-GB')}</b>
          <span>Work areas not ingested</span>
        </div>
        <div className="health-card">
          <b>{register.counts.nofMeasures.toLocaleString('en-GB')}</b>
          <span>Oversight measures not held</span>
        </div>
        <div className="health-card">
          <b>{register.counts.parsedAreas ?? '—'}</b>
          <span>Work areas parsed</span>
        </div>
        <div className="health-card">
          <b>{register.counts.totalAreas ?? '—'}</b>
          <span>Work areas catalogued</span>
        </div>
        <div className="health-card">
          <b>Not held</b>
          <span>Owners assigned</span>
        </div>
      </section>

      <p className="fine health-note">
        Owner and priority are not held by this build. The tables show “{GAP_OWNER}” and “
        {GAP_PRIORITY}”. They are not inferred from a title, a status or a date.
      </p>

      <section className="health-section" aria-labelledby="gap-work-heading">
        <div className="health-section-head">
          <h2 className="label" id="gap-work-heading">
            Statistics work areas
          </h2>
          <span className="fine">
            {register.counts.workAreas.toLocaleString('en-GB')} gaps. Source links open the NHS
            England work-area page.
          </span>
        </div>
        <div className="table-wrap" tabIndex={0}>
          <table className="results-table gap-table">
            <caption className="fine">
              Work areas that are not ingested. The blocker is the recorded reason. The closing
              evidence is a plain description of the kind of publication needed.
            </caption>
            <thead>
              <tr>
                <th scope="col">Source</th>
                <th scope="col">Level</th>
                <th scope="col">Blocker</th>
                <th scope="col">Status</th>
                <th scope="col">Owner</th>
                <th scope="col">Priority</th>
                <th scope="col">What would close it</th>
                <th scope="col">Link</th>
              </tr>
            </thead>
            <tbody>
              {register.workAreas.map((row) => (
                <tr key={row.id}>
                  <th scope="row" className="gap-title">
                    {row.title}
                    <span className="subline mono">{row.id.replace(/^work:/, '')}</span>
                  </th>
                  <td>{row.level}</td>
                  <td className="gap-blocker">{row.blocker}</td>
                  <td>
                    <span
                      className={`health-status is-${row.status.toLowerCase().replace(/\s+/g, '-')}`}
                    >
                      {row.status}
                    </span>
                  </td>
                  <td className="gap-owner">{GAP_OWNER}</td>
                  <td className="gap-owner">{GAP_PRIORITY}</td>
                  <td className="gap-blocker">{row.closure}</td>
                  <td>
                    {row.sourceUrl ? (
                      <a href={row.sourceUrl} target="_blank" rel="noreferrer">
                        Source ↗
                      </a>
                    ) : (
                      <span className="muted">No page held</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="health-section" aria-labelledby="gap-nof-heading">
        <div className="health-section-head">
          <h2 className="label" id="gap-nof-heading">
            Oversight Framework measures
          </h2>
          <span className="fine">
            {register.counts.nofMeasures.toLocaleString('en-GB')} of{' '}
            {(nof?.coverage.nof ?? 86).toLocaleString('en-GB')} measures have no trust-level
            series in this build. They never enter an average.
          </span>
        </div>
        <div className="table-wrap" tabIndex={0}>
          <table className="results-table gap-table">
            <caption className="fine">
              Registry measures with no trust-level series. The metric page shows the full
              registry and its scoring status.
            </caption>
            <thead>
              <tr>
                <th scope="col">Measure</th>
                <th scope="col">Domain</th>
                <th scope="col">Blocker</th>
                <th scope="col">Status</th>
                <th scope="col">Owner</th>
                <th scope="col">Priority</th>
                <th scope="col">What would close it</th>
                <th scope="col">Registry</th>
              </tr>
            </thead>
            <tbody>
              {register.nofMeasures.map((row) => (
                <tr key={row.id}>
                  <th scope="row" className="gap-title">
                    {row.title}
                    <span className="subline mono">{row.id.replace(/^nof:/, '')}</span>
                  </th>
                  <td>{row.domain || '—'}</td>
                  <td className="gap-blocker">{row.blocker}</td>
                  <td>
                    <span className="health-status is-not-ingested">{row.status}</span>
                  </td>
                  <td className="gap-owner">{GAP_OWNER}</td>
                  <td className="gap-owner">{GAP_PRIORITY}</td>
                  <td className="gap-blocker">{row.closure}</td>
                  <td>
                    <Link to="/metrics">Metrics</Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <p className="health-links">
        <Link to="/source-health">Source health</Link>
        <Link to="/community">Primary and community care</Link>
        <Link to="/coverage">Coverage</Link>
        <Link to="/docs">How to add a metric</Link>
      </p>
    </div>
  );
}

import { useQueries, useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { fetchSiteIndex, fetchTrust } from '../api/client';
import { CsvTableButton } from '../components/CsvButton';
import type { SiteMeasure, TrustDetail } from '../api/types';
import { formatDate, providerTypeLabel } from '../lib/format';
import {
  DEFAULT_COMPARE_MEASURES,
  MAX_COMPARE_TRUSTS,
  compareSearch,
  deleteCompareGroup,
  difference,
  exportCompareGroup,
  formatDifference,
  formatMetricValue,
  latestMeasure,
  listCompareGroups,
  nationalFor,
  parseCompareParams,
  periodsDiffer,
  positionFor,
  renameCompareGroup,
  saveCompareGroup,
  type ComparePosition,
  type SavedCompareGroup,
} from '../lib/compare';
import './ComparePage.css';

function downloadText(text: string, filename: string) {
  const blob = new Blob([text], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

function positionLabel(position: ComparePosition): string {
  if (position === 'better') return 'Better than national';
  if (position === 'worse') return 'Worse than national';
  if (position === 'same') return 'Same as national';
  return 'Not held';
}

function rowValue(
  detail: TrustDetail | undefined,
  measureKey: string,
  unit: string,
  loading: boolean,
  failed: boolean,
) {
  if (loading) return 'Loading…';
  if (failed) return 'Not available';
  const latest = latestMeasure(detail, measureKey);
  return latest ? formatMetricValue(latest.value, unit) : 'Not held';
}

export function ComparePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initial = useMemo(() => parseCompareParams(searchParams), [searchParams]);
  const [codes, setCodes] = useState<string[]>(initial.codes);
  const [measureKeys, setMeasureKeys] = useState<string[]>(initial.measures);
  const [region, setRegion] = useState('');
  const [providerType, setProviderType] = useState('');
  const [query, setQuery] = useState('');
  const [groupName, setGroupName] = useState('');
  const [groups, setGroups] = useState<SavedCompareGroup[]>(() => listCompareGroups());
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [notice, setNotice] = useState('');
  const renameInputRef = useRef<HTMLInputElement>(null);
  const renameReturnRef = useRef<string | null>(null);
  const focusSaveTitleRef = useRef(false);

  const { data: index, isPending, isError } = useQuery({
    queryKey: ['site-index'],
    queryFn: fetchSiteIndex,
    staleTime: Infinity,
  });

  const www = index?.trusts ?? [];
  const regions = useMemo(
    () => [...new Set(www.map((trust) => trust.region).filter(Boolean))].sort() as string[],
    [www],
  );
  const providerTypes = useMemo(
    () =>
      [...new Set(www.map((trust) => trust.provider_type).filter(Boolean))].sort() as string[],
    [www],
  );

  const knownCodes = useMemo(
    () => codes.filter((code) => www.some((trust) => trust.code === code)),
    [codes, www],
  );
  const missingCodes = index ? codes.filter((code) => !knownCodes.includes(code)) : [];
  const selectedTrusts = useMemo(
    () => knownCodes.map((code) => www.find((trust) => trust.code === code)).filter(Boolean) as typeof www,
    [knownCodes, www],
  );

  const trustQueries = useQueries({
    queries: knownCodes.map((code) => ({
      queryKey: ['trust', code],
      queryFn: () => fetchTrust(code),
      staleTime: Infinity,
      retry: false,
    })),
  });
  const details = new Map<string, TrustDetail | undefined>();
  knownCodes.forEach((code, position) => {
    details.set(code, trustQueries[position]?.data);
  });
  const queryState = new Map<string, { loading: boolean; failed: boolean }>();
  knownCodes.forEach((code, position) => {
    const query = trustQueries[position];
    queryState.set(code, { loading: Boolean(query?.isPending), failed: Boolean(query?.isError) });
  });

  const availableMeasures = useMemo(() => index?.measures ?? [], [index]);
  const measures = useMemo(
    () =>
      measureKeys
        .map((key) => availableMeasures.find((measure) => measure.key === key))
        .filter((measure): measure is SiteMeasure => Boolean(measure)),
    [measureKeys, availableMeasures],
  );

  useEffect(() => {
    if (!index) return;
    setMeasureKeys((current) => current.filter((key) => index.measures.some((measure) => measure.key === key)));
  }, [index]);

  useEffect(() => {
    const next = new URLSearchParams(compareSearch(codes, measureKeys));
    if (searchParams.toString() !== next.toString()) {
      setSearchParams(next, { replace: true });
    }
  }, [codes, measureKeys, searchParams, setSearchParams]);

  const shown = useMemo(() => {
    const text = query.trim().toLowerCase();
    return www
      .filter((trust) => !region || trust.region === region)
      .filter((trust) => !providerType || trust.provider_type === providerType)
      .filter(
        (trust) =>
          !text ||
          trust.name.toLowerCase().includes(text) ||
          trust.code.toLowerCase().includes(text),
      );
  }, [www, query, region, providerType]);

  const toggleCode = (code: string) => {
    setNotice('');
    setCodes((current) => {
      if (current.includes(code)) return current.filter((item) => item !== code);
      if (current.length >= MAX_COMPARE_TRUSTS) {
        setNotice(`You can compare up to ${MAX_COMPARE_TRUSTS} providers at once.`);
        return current;
      }
      return [...current, code];
    });
  };

  const toggleMeasure = (key: string) => {
    setMeasureKeys((current) =>
      current.includes(key) ? current.filter((item) => item !== key) : [...current, key],
    );
  };

  const applyGroup = (group: SavedCompareGroup) => {
    setCodes(group.codes);
    setMeasureKeys(group.measures.filter((key) => index?.measures.some((measure) => measure.key === key)));
    setGroupName(group.name);
    setNotice(`Applied “${group.name}”.`);
  };

  const saveGroup = () => {
    const saved = saveCompareGroup(groupName, codes, measureKeys);
    if (!saved) {
      setNotice('Give the group a name and choose at least one provider and one measure.');
      return;
    }
    setGroups(listCompareGroups());
    setGroupName('');
    setNotice(`Saved “${saved.name}” in this browser.`);
  };

  // Keep the keyboard in place: the rename input takes focus when it opens,
  // and the Rename button takes it back when the row returns.
  useEffect(() => {
    if (renamingId) {
      renameInputRef.current?.focus();
      renameInputRef.current?.select();
      return;
    }
    const id = renameReturnRef.current;
    if (id) {
      renameReturnRef.current = null;
      document.querySelector<HTMLButtonElement>(`[data-rename-group="${id}"]`)?.focus();
    }
  }, [renamingId]);

  // A deleted group takes its buttons with it, so focus the section title.
  useEffect(() => {
    if (!focusSaveTitleRef.current) return;
    focusSaveTitleRef.current = false;
    document.getElementById('compare-save-title')?.focus();
  }, [groups]);

  const renameGroup = (group: SavedCompareGroup) => {
    if (!renameCompareGroup(group.id, renameValue)) {
      setNotice('The group could not be renamed.');
      return;
    }
    renameReturnRef.current = group.id;
    setGroups(listCompareGroups());
    setRenamingId(null);
    setRenameValue('');
    setNotice('Group renamed.');
  };

  const removeGroup = (group: SavedCompareGroup) => {
    deleteCompareGroup(group.id);
    focusSaveTitleRef.current = true;
    setGroups(listCompareGroups());
    setNotice(`Deleted “${group.name}”.`);
  };

  const stale = index?.freshness?.filter((row) => row.stale) ?? [];
  const differingMeasures = measures.filter((measure) =>
    periodsDiffer(selectedTrusts.map((trust) => latestMeasure(details.get(trust.code), measure.key)?.period ?? null)),
  );

  if (isPending) {
    return (
      <div className="container page compare-page">
        <p className="eyebrow">Compare</p>
        <p className="lede">Loading the trust list…</p>
      </div>
    );
  }

  if (isError || !index) {
    return (
      <div className="container page compare-page">
        <p className="eyebrow">Compare</p>
        <h1 className="display">The trust list is not available.</h1>
        <p className="lede">
          The exported trust files are missing from this build. Try the{' '}
          <Link to="/at-a-glance">national view</Link> while it is fixed.
        </p>
      </div>
    );
  }

  return (
    <div className="container page compare-page">
      <header className="page-head">
        <p className="eyebrow">Compare</p>
        <h1 className="display">Compare providers on the same measure.</h1>
        <p className="lede">
          Pick up to {MAX_COMPARE_TRUSTS} providers and a small set of published measures. The
          address keeps the group, so a copied link returns the same comparison.
        </p>
      </header>

      <section className="compare-picker" aria-labelledby="compare-picker-title">
        <div className="compare-section-head">
          <div>
            <p className="label" id="compare-picker-title">
              Choose providers
            </p>
            <p className="fine">
              {codes.length} selected. The latest value is used for each measure.
            </p>
          </div>
          {codes.length > 0 && (
            <button type="button" className="button-link" onClick={() => setCodes([])}>
              Clear all
            </button>
          )}
        </div>

        <div className="compare-filters">
          <label className="field">
            <span>Search</span>
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Name or ODS code"
            />
          </label>
          <label className="field">
            <span>Region</span>
            <select value={region} onChange={(event) => setRegion(event.target.value)}>
              <option value="">All regions</option>
              {regions.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Provider type</span>
            <select value={providerType} onChange={(event) => setProviderType(event.target.value)}>
              <option value="">All types</option>
              {providerTypes.map((name) => (
                <option key={name} value={name}>
                  {providerTypeLabel(name)}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="compare-trust-list" role="group" aria-label="Provider choices">
          {shown.map((trust) => {
            const checked = codes.includes(trust.code);
            return (
              <label className={`compare-trust-row${checked ? ' is-selected' : ''}`} key={trust.code}>
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={!checked && codes.length >= MAX_COMPARE_TRUSTS}
                  onChange={() => toggleCode(trust.code)}
                />
                <span>
                  <b>{trust.name}</b>
                  <span className="fine">
                    {trust.code} · {providerTypeLabel(trust.provider_type, trust.provider_type_label)}
                    {trust.region ? ` · ${trust.region}` : ''}
                  </span>
                </span>
              </label>
            );
          })}
          {shown.length === 0 && <p className="empty">No provider matches these filters.</p>}
        </div>
        {notice && (
          <p className="compare-notice" role="status">
            {notice}
          </p>
        )}
        {missingCodes.length > 0 && (
          <p className="compare-warning">
            Not in this build: {missingCodes.join(', ')}. The other selected providers still show.
          </p>
        )}
      </section>

      <section className="compare-measures" aria-labelledby="compare-measures-title">
        <div className="compare-section-head">
          <div>
            <p className="label" id="compare-measures-title">
              Choose measures
            </p>
            <p className="fine">
              {measureKeys.length} selected. National figures are shown only where a funnel average
              is published.
            </p>
          </div>
          <button
            type="button"
            className="button-link"
            onClick={() => setMeasureKeys([...DEFAULT_COMPARE_MEASURES])}
          >
            Use default four
          </button>
        </div>
        <div className="compare-measure-grid">
          {availableMeasures.map((measure) => (
            <label className="compare-measure" key={measure.key}>
              <input
                type="checkbox"
                checked={measureKeys.includes(measure.key)}
                onChange={() => toggleMeasure(measure.key)}
              />
              <span>
                {measure.label}
                <span className="fine"> · {measure.unit}</span>
              </span>
            </label>
          ))}
        </div>
      </section>

      <section className="compare-save" aria-labelledby="compare-save-title">
        <div className="compare-section-head">
          <div>
            <p className="label" id="compare-save-title" tabIndex={-1}>
              Save this peer group
            </p>
            <p className="fine">Stored in this browser only. No account and no server copy.</p>
          </div>
        </div>
        <div className="compare-save-form">
          <label className="field">
            <span>Group name</span>
            <input
              value={groupName}
              onChange={(event) => setGroupName(event.target.value)}
              placeholder="e.g. North West acute trusts"
            />
          </label>
          <button
            type="button"
            className="compare-primary"
            onClick={saveGroup}
            disabled={!groupName.trim() || codes.length === 0 || measureKeys.length === 0}
          >
            Save group
          </button>
        </div>
        {groups.length > 0 && (
          <ul className="compare-groups">
            {groups.map((group) => (
              <li key={group.id}>
                <div>
                  {renamingId === group.id ? (
                    <span className="compare-rename">
                      <input
                        ref={renameInputRef}
                        value={renameValue}
                        onChange={(event) => setRenameValue(event.target.value)}
                        aria-label={`New name for ${group.name}`}
                      />
                      <button type="button" className="button-link" onClick={() => renameGroup(group)}>
                        Save name
                      </button>
                      <button
                        type="button"
                        className="button-link"
                        onClick={() => {
                          renameReturnRef.current = group.id;
                          setRenamingId(null);
                          setRenameValue('');
                        }}
                      >
                        Cancel
                      </button>
                    </span>
                  ) : (
                    <>
                      <b>{group.name}</b>
                      <span className="fine">
                        {group.codes.length} providers · {group.measures.length} measures ·{' '}
                        {formatDate(group.createdAt)}
                      </span>
                    </>
                  )}
                </div>
                <div className="compare-group-actions">
                  <button type="button" className="button-link" onClick={() => applyGroup(group)}>
                    Apply
                  </button>
                  <button
                    type="button"
                    className="button-link"
                    data-rename-group={group.id}
                    onClick={() => {
                      setRenamingId(group.id);
                      setRenameValue(group.name);
                    }}
                  >
                    Rename
                  </button>
                  <button
                    type="button"
                    className="button-link"
                    onClick={() =>
                      downloadText(
                        exportCompareGroup(group),
                        `atlas-compare-${group.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`,
                      )
                    }
                  >
                    Export JSON
                  </button>
                  <button type="button" className="button-link" onClick={() => removeGroup(group)}>
                    Delete
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="compare-results" aria-labelledby="compare-results-title">
        <div className="compare-section-head">
          <div>
            <p className="label" id="compare-results-title">
              Comparison
            </p>
            <p className="fine">
              Build periods {index.first_period} to {index.last_period}.
              {stale.length > 0
                ? ` ${stale.length} source series are stale; check Freshness.`
                : ' No source series is marked stale.'}{' '}
              <Link to="/freshness">Check freshness</Link>.
            </p>
          </div>
        </div>

        {codes.length === 0 ? (
          <p className="empty compare-empty">
            Choose at least one provider above. A comparison with no selection has no rows.
          </p>
        ) : measureKeys.length === 0 ? (
          <p className="empty compare-empty">
            Choose at least one measure. A comparison with no measures has no rows.
          </p>
        ) : selectedTrusts.length === 0 ? (
          <p className="empty compare-empty">
            None of the selected provider codes is in this build. Check the code and try again.
          </p>
        ) : (
          <>
            {differingMeasures.length > 0 && (
              <p className="compare-warning">
                These measures have different latest periods across the selected providers:{' '}
                {differingMeasures.map((measure) => measure.label).join('; ')}. A row is only a
                like-for-like comparison when its period is the same.
              </p>
            )}
            <div className="table-wrap" tabIndex={0}>
              <table className="results-table compare-table" id="compare-page-table">
                <caption>
                  Latest published value for each selected provider. The national figure is the
                  published funnel average where held. “Not held” means no value or no national
                  average; it is not zero.
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Provider</th>
                    <th scope="col">Measure</th>
                    <th scope="col" className="num">
                      Latest
                    </th>
                    <th scope="col">Period</th>
                    <th scope="col" className="num">
                      National
                    </th>
                    <th scope="col" className="num">
                      Difference
                    </th>
                    <th scope="col">Position</th>
                    <th scope="col">Coverage</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedTrusts.flatMap((trust) =>
                    measures.map((measure) => {
                      const detail = details.get(trust.code);
                      const state = queryState.get(trust.code);
                      const national = nationalFor(index, measure.key);
                      const latest = latestMeasure(detail, measure.key);
                      const delta = difference(latest?.value ?? null, national);
                      const position = positionFor(
                        latest?.value ?? null,
                        national,
                        measure.higher_is_better,
                      );
                      const display = rowValue(
                        detail,
                        measure.key,
                        measure.unit,
                        Boolean(state?.loading),
                        Boolean(state?.failed),
                      );
                      const holders = selectedTrusts.filter((item) => {
                        const itemState = queryState.get(item.code);
                        if (itemState?.loading || itemState?.failed) return false;
                        return Boolean(latestMeasure(details.get(item.code), measure.key));
                      }).length;
                      const missingCount = selectedTrusts.length - holders;
                      return (
                        <tr key={`${trust.code}-${measure.key}`}>
                          <th scope="row">
                            <Link to={`/trusts/${trust.code}`}>{trust.name}</Link>
                            <span className="subline">{trust.code}</span>
                          </th>
                          <td>
                            {measure.label}
                            <span className="subline">{measure.unit}</span>
                          </td>
                          <td className="num mono">
                            {display}
                          </td>
                          <td>{state?.loading || state?.failed ? '—' : (latest?.period ?? '—')}</td>
                          <td className="num mono">
                            {national === null ? 'Not held' : formatMetricValue(national, measure.unit)}
                          </td>
                          <td className="num mono">
                            {national === null || !latest
                              ? '—'
                              : formatDifference(delta, measure.unit)}
                          </td>
                          <td>{positionLabel(position)}</td>
                          <td>
                            {holders} of {selectedTrusts.length} selected providers hold a value
                            <span className="subline">
                              {missingCount} not held
                              {latest?.period ? ` · ${latest.period}` : ''}
                            </span>
                          </td>
                        </tr>
                      );
                    }),
                  )}
                </tbody>
              </table>
            </div>
            <div className="csv-action">
              <CsvTableButton
                tableId="compare-page-table"
                filename="trust-comparison"
                meta={{
                  source: 'Published NHS England statistics; measure units are shown on each row',
                  period: index ? `${index.first_period} to ${index.last_period} (latest held per provider shown per row)` : 'Latest held per provider',
                  note: 'Exports exactly the comparison table shown. Missing values say not held, never zero.',
                }}
              />
            </div>
            {selectedTrusts.some((trust) => queryState.get(trust.code)?.failed) && (
              <p className="compare-warning">
                One or more trust files could not be loaded. Those rows say “Not available” rather
                than showing a zero.
              </p>
            )}
          </>
        )}
      </section>

      <section className="compare-limits" aria-labelledby="compare-limits-title">
        <p className="label" id="compare-limits-title">
          What this comparison does and does not say
        </p>
        <ul>
          <li>It uses published monthly data. A row is only like-for-like when both periods match.</li>
          <li>
            The national figure is the published funnel average. If no average is held, the row
            says “Not held”; it does not use a different comparator.
          </li>
          <li>It makes no case-mix adjustment. Providers serve different populations and services.</li>
          <li>It does not prove cause. A difference is a prompt to look further, not a conclusion.</li>
          <li>It adds no composite score and no hidden threshold. Better and worse use the direction published for the measure.</li>
          <li>Missing data is not zero. A dash or “Not held” means the build has no published value.</li>
        </ul>
        <p className="fine">
          The source and period for each figure are on the trust page. The{' '}
          <Link to="/docs">docs</Link> explain the correction and suppression rules.
        </p>
      </section>
    </div>
  );
}

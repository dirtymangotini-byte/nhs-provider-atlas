import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchExceptions, fetchSiteIndex } from '../api/client';
import type { ExceptionRow } from '../api/types';
import {
  addWatchEntry,
  listWatchlist,
  removeWatchEntry,
  subscribeWatchlist,
  type WatchEntry,
} from '../lib/watchlist';
import { formatFigure, periodLabel } from '../lib/trusts';
import './WatchlistPage.css';

function rowText(row: ExceptionRow): string {
  return `${formatFigure(row.value, row.unit)} · ${periodLabel(row.period)}`;
}

export function WatchlistPage() {
  const { data: index } = useQuery({
    queryKey: ['site-index'],
    queryFn: fetchSiteIndex,
    staleTime: Infinity,
  });
  const { data: exceptions, isPending } = useQuery({
    queryKey: ['exceptions'],
    queryFn: fetchExceptions,
    staleTime: Infinity,
  });
  const [entries, setEntries] = useState<WatchEntry[]>([]);
  const [trust, setTrust] = useState('');
  const [metric, setMetric] = useState('');

  useEffect(() => {
    const sync = () => setEntries(listWatchlist());
    sync();
    return subscribeWatchlist(sync);
  }, []);

  const metricOptions = useMemo(() => {
    const seen = new Map<string, string>();
    for (const row of exceptions?.rows ?? []) {
      if (!seen.has(row.measure)) seen.set(row.measure, row.label);
    }
    return [...seen.entries()].sort((left, right) => left[1].localeCompare(right[1]));
  }, [exceptions]);

  const readyFor = (entry: WatchEntry) => {
    const rows = exceptions?.rows ?? [];
    return rows.filter((row) => {
      if (row.gate.status !== 'ready' || row.bh_survives !== true) return false;
      return entry.kind === 'trust' ? row.code === entry.code : row.measure === entry.code;
    });
  };

  return (
    <div className="container page watchlist-page">
      <header className="page-head">
        <p className="eyebrow">Watchlist</p>
        <h1 className="display">Only the entries with a corrected flag to act on.</h1>
        <p className="lede">
          Pick a provider or a metric. This page shows the current corrected, ready exception rows
          for that entry. It does not use raw p-values. An entry with no current reading is shown,
          not hidden.
        </p>
      </header>

      <p className="fine">
        This is your saved watchlist. For the atlas ranking of trusts against national figures,
        open the <Link to="/watch">watch list</Link>.
      </p>

      <section className="watchlist-picker" aria-label="Add to watchlist">
        <div className="watchlist-add">
          <label className="field">
            <span>Add a provider</span>
            <select value={trust} onChange={(event) => setTrust(event.target.value)}>
              <option value="">Choose a trust…</option>
              {(index?.trusts ?? [])
                .slice()
                .sort((left, right) => left.name.localeCompare(right.name, 'en-GB'))
                .map((item) => (
                  <option key={item.code} value={item.code}>
                    {item.name}
                  </option>
                ))}
            </select>
          </label>
          <button
            type="button"
            className="link-button"
            disabled={!trust}
            onClick={() => {
              const found = index?.trusts.find((item) => item.code === trust);
              if (!found) return;
              addWatchEntry({ kind: 'trust', code: found.code, name: found.name });
              setTrust('');
            }}
          >
            Add provider
          </button>
        </div>

        <div className="watchlist-add">
          <label className="field">
            <span>Add a metric</span>
            <select value={metric} onChange={(event) => setMetric(event.target.value)}>
              <option value="">Choose a metric…</option>
              {metricOptions.map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="link-button"
            disabled={!metric}
            onClick={() => {
              const label = metricOptions.find(([key]) => key === metric)?.[1];
              if (!label) return;
              addWatchEntry({ kind: 'metric', code: metric, name: label });
              setMetric('');
            }}
          >
            Add metric
          </button>
        </div>
      </section>

      {isPending && <p className="fine">Loading the corrected exception rows…</p>}

      {!isPending && entries.length === 0 && (
        <p className="lede">
          The watchlist is empty. Add a provider or metric above. It is stored only in this browser.
        </p>
      )}

      <div className="watchlist-list">
        {entries.map((entry) => {
          const rows = readyFor(entry);
          return (
            <section className="watchlist-entry" key={entry.id} aria-label={entry.name}>
              <div className="watchlist-head">
                <div>
                  <p className="label">{entry.kind === 'trust' ? 'Provider' : 'Metric'}</p>
                  <h2>{entry.name}</h2>
                </div>
                <button
                  type="button"
                  className="link-button"
                  onClick={() => removeWatchEntry(entry.id)}
                >
                  Remove
                </button>
              </div>

              {rows.length === 0 ? (
                <p className="watchlist-empty">
                  No current corrected, ready flag in this build for this entry. The entry stays
                  here so the gap is visible. This is not a claim that the provider is performing
                  well.
                </p>
              ) : (
                <>
                  <p className="fine">
                    {rows.length} corrected, ready {rows.length === 1 ? 'row' : 'rows'} in this
                    build. Held rows and raw p-values are not shown here.
                  </p>
                  <div className="table-wrap" tabIndex={0}>
                    <table className="results-table watchlist-table">
                      <thead>
                        <tr>
                          <th scope="col">{entry.kind === 'trust' ? 'Measure' : 'Provider'}</th>
                          <th scope="col">Period</th>
                          <th scope="col">Value</th>
                          <th scope="col">Gate</th>
                          <th scope="col">Open</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.slice(0, 30).map((row) => (
                          <tr key={row.id}>
                            <td className="name-cell">
                              {entry.kind === 'trust' ? row.label : row.name}
                              <span className="subline">
                                {entry.kind === 'trust' ? row.label : row.code}
                              </span>
                            </td>
                            <td>{periodLabel(row.period)}</td>
                            <td className="mono">{rowText(row)}</td>
                            <td>Ready after correction</td>
                            <td>
                              <Link to={`/exceptions/${row.code}/${row.measure}`}>Open →</Link>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {rows.length > 30 && (
                    <p className="fine">
                      Showing 30 of {rows.length}. Open the exception queue for the full list.
                    </p>
                  )}
                </>
              )}
            </section>
          );
        })}
      </div>

      <section className="method-block" aria-label="Method">
        <h2 className="label">Method</h2>
        <p>
          A row is shown only when it is ready after the hard data checks and survives the
          Benjamini-Hochberg correction already used by the exception queue. Raw p-values are not
          displayed and do not drive this list.
        </p>
        <p className="fine">
          The watchlist is stored in this browser under <span className="mono">atlas.watchlist.v1</span>.
          It is not an alert. A static site cannot email anyone. An entry with no current reading
          says so.
        </p>
        <p className="fine">
          Source: the <Link to="/exceptions">exception queue</Link>, built from NHS England
          statistics. Period: the latest point named on each row.
        </p>
      </section>
    </div>
  );
}

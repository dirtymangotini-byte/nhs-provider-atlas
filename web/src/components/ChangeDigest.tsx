import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchGlance, fetchManifest, fetchSources } from '../api/client';
import type { Glance, ManifestPayload, Sources } from '../api/types';
import { captureAtlasSnapshot, type AtlasSnapshot } from '../lib/evidence';
import {
  listSavedViews,
  subscribeSavedViews,
  type SavedView,
} from '../lib/savedViews';
import '../pages/EvidencePage.css';

const SNAPSHOT_KEY = 'atlas.changeDigest.snapshots.v1';

type SavedViewWithSnapshot = SavedView & { snapshot?: AtlasSnapshot };

export type SnapshotComparison = {
  buildChanged: boolean;
  periodChanges: { key: string; before: string; after: string }[];
  newPeriods: { key: string; after: string }[];
  refreshChanges: { key: string; before: string; after: string }[];
};

function readSnapshots(): Record<string, AtlasSnapshot> {
  if (typeof window === 'undefined') return {};
  try {
    const parsed = JSON.parse(window.localStorage.getItem(SNAPSHOT_KEY) ?? '{}') as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, AtlasSnapshot>) : {};
  } catch {
    return {};
  }
}

function writeSnapshots(value: Record<string, AtlasSnapshot>): void {
  window.localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(value));
}

export function compareSnapshots(
  saved: AtlasSnapshot,
  current: AtlasSnapshot,
): SnapshotComparison {
  const periodChanges: SnapshotComparison['periodChanges'] = [];
  const newPeriods: SnapshotComparison['newPeriods'] = [];
  for (const [key, after] of Object.entries(current.periods)) {
    const before = saved.periods[key];
    if (!before) {
      newPeriods.push({ key, after });
    } else if (before !== after) {
      periodChanges.push({ key, before, after });
    }
  }
  const refreshChanges: SnapshotComparison['refreshChanges'] = [];
  for (const [key, after] of Object.entries(current.source_refreshes)) {
    const before = saved.source_refreshes[key];
    if (before && before !== after) refreshChanges.push({ key, before, after });
  }
  return {
    buildChanged: saved.version !== current.version || saved.commit !== current.commit,
    periodChanges,
    newPeriods,
    refreshChanges,
  };
}

function currentSnapshot(
  manifest: ManifestPayload | undefined,
  sources: Sources | undefined,
  glance: Glance | undefined,
): AtlasSnapshot | null {
  if (!manifest || !sources || !glance) return null;
  const periods: Record<string, string> = {};
  for (const measure of glance.measures) {
    if (measure.period) periods[measure.key] = measure.period;
  }
  const sourceRefreshes: Record<string, string> = {};
  for (const area of sources.work_areas) {
    if (area.status !== 'ingested') continue;
    const stamp = area.last_refresh || area.latest;
    if (stamp) sourceRefreshes[area.dataset] = stamp;
  }
  return {
    saved_at: new Date().toISOString(),
    version: manifest.atlas.version,
    commit: manifest.atlas.commit,
    periods,
    source_refreshes: sourceRefreshes,
  };
}

function shortDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

function listChanges(
  items: { key: string; before?: string; after: string }[],
  label: string,
): string {
  if (items.length === 0) return '';
  const shown = items
    .slice(0, 6)
    .map((item) => `${item.key}${item.before ? `: ${item.before} → ${item.after}` : `: ${item.after}`}`)
    .join('; ');
  const more = items.length > 6 ? `; and ${items.length - 6} more` : '';
  return `${label}: ${shown}${more}.`;
}

export async function recordDigestSnapshot(viewId: string): Promise<AtlasSnapshot> {
  const snapshot = await captureAtlasSnapshot();
  const next = { ...readSnapshots(), [viewId]: snapshot };
  writeSnapshots(next);
  window.dispatchEvent(new Event('atlas:change-snapshots'));
  return snapshot;
}

export function ChangeDigest() {
  const [views, setViews] = useState<SavedViewWithSnapshot[]>([]);
  const [snapshots, setSnapshots] = useState<Record<string, AtlasSnapshot>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState('');

  const manifest = useQuery({
    queryKey: ['manifest', 'change-digest'],
    queryFn: fetchManifest,
    staleTime: Infinity,
    retry: false,
  });
  const sources = useQuery({
    queryKey: ['sources', 'change-digest'],
    queryFn: fetchSources,
    staleTime: Infinity,
    retry: false,
  });
  const glance = useQuery({
    queryKey: ['glance', 'change-digest'],
    queryFn: fetchGlance,
    staleTime: Infinity,
    retry: false,
  });

  useEffect(() => {
    const sync = () => {
      setViews(listSavedViews() as SavedViewWithSnapshot[]);
      setSnapshots(readSnapshots());
    };
    sync();
    window.addEventListener('atlas:change-snapshots', sync);
    const unsubscribe = subscribeSavedViews(sync);
    return () => {
      unsubscribe();
      window.removeEventListener('atlas:change-snapshots', sync);
    };
  }, []);

  const current = useMemo(
    () => currentSnapshot(manifest.data, sources.data, glance.data),
    [manifest.data, sources.data, glance.data],
  );

  async function record(view: SavedViewWithSnapshot) {
    setBusy(view.id);
    setMessage('');
    try {
      await recordDigestSnapshot(view.id);
      setSnapshots(readSnapshots());
      setMessage(`Snapshot recorded for “${view.name}”. It stays in this browser.`);
    } catch {
      setMessage('The snapshot could not be recorded. Check the data files and try again.');
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="change-digest" aria-label="Atlas change digest">
      <div className="chart-title">
        <h2 className="label">What changed since you saved</h2>
        <span className="fine">Local only · not an alert</span>
      </div>
      <p className="fine">
        This compares a saved view with a snapshot recorded in this browser. It does not watch for
        changes, send email or sync between devices. A missing snapshot means there is nothing
        earlier to compare.
      </p>

      {views.length === 0 ? (
        <p className="fine">
          No saved views yet. <Link to="/my-views">Save a view</Link> to start a digest.
        </p>
      ) : (
        <ul className="change-list">
          {views.map((view) => {
            const saved = snapshots[view.id] ?? view.snapshot ?? null;
            const comparison = saved && current ? compareSnapshots(saved, current) : null;
            return (
              <li key={view.id} className="change-item">
                <div className="change-head">
                  <div>
                    <Link to={view.url}>{view.name}</Link>
                    <p className="fine">Saved {shortDate(view.createdAt)}</p>
                  </div>
                  {!saved && (
                    <button
                      type="button"
                      className="link-button"
                      disabled={busy === view.id}
                      onClick={() => record(view)}
                    >
                      {busy === view.id ? 'Recording…' : 'Record current state'}
                    </button>
                  )}
                </div>

                <p className="fine">
                  Current build:{' '}
                  {manifest.data
                    ? `v${manifest.data.atlas.version} · ${manifest.data.atlas.commit} · built ${shortDate(
                        manifest.data.atlas.built_at,
                      )}`
                    : 'not held'}
                </p>

                {!saved && (
                  <p className="fine">
                    No earlier snapshot. Record the current state to start a digest. Then come back
                    after a new build to see what moved.
                  </p>
                )}

                {saved && !current && (
                  <p className="fine">Current data is loading, so the comparison is not ready.</p>
                )}

                {saved && current && comparison && (
                  <div className="change-facts">
                    <p>
                      <b>Build:</b>{' '}
                      {comparison.buildChanged
                        ? `v${saved.version} (${saved.commit}) → v${current.version} (${current.commit})`
                        : `No version change since ${shortDate(saved.saved_at)}.`}
                    </p>
                    {comparison.periodChanges.length > 0 && (
                      <p>{listChanges(comparison.periodChanges, 'Latest periods changed')}</p>
                    )}
                    {comparison.newPeriods.length > 0 && (
                      <p>{listChanges(comparison.newPeriods, 'New periods held')}</p>
                    )}
                    {comparison.refreshChanges.length > 0 && (
                      <p>{listChanges(comparison.refreshChanges, 'Sources refreshed')}</p>
                    )}
                    {!comparison.buildChanged &&
                      comparison.periodChanges.length === 0 &&
                      comparison.newPeriods.length === 0 &&
                      comparison.refreshChanges.length === 0 && (
                        <p>No change in the checked build, period or source fields.</p>
                      )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {message && (
        <p className="fine" role="status">
          {message}
        </p>
      )}
      <p className="fine">
        A saved view is a link to come back to. It is not an alert. The snapshot is stored under{' '}
        <span className="mono">atlas.changeDigest.snapshots.v1</span> in this browser only.
      </p>
    </section>
  );
}

import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { recordDigestSnapshot } from './ChangeDigest';
import {
  deleteView,
  exportSavedViews,
  listSavedViews,
  renameView,
  saveView,
  subscribeSavedViews,
  type SavedView,
} from '../lib/savedViews';
import './SavedViews.css';

function downloadJson(): void {
  const text = exportSavedViews();
  const blob = new Blob([text], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'provider-atlas-saved-views.json';
  link.click();
  URL.revokeObjectURL(url);
}

export function SaveViewForm({ url }: { url?: string }) {
  const location = useLocation();
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const [saved, setSaved] = useState(false);
  const target = url ?? `${location.pathname}${location.search}`;

  return (
    <form
      className="saved-form"
      onSubmit={(event) => {
        event.preventDefault();
        const created = saveView({ name, note, url: target });
        if (!created) return;
        void recordDigestSnapshot(created.id).catch(() => undefined);
        setName('');
        setNote('');
        setSaved(true);
      }}
    >
      <div className="saved-form-head">
        <span className="label">Save this view</span>
        <span className="fine mono">{target}</span>
      </div>
      <label className="field">
        <span>Name</span>
        <input value={name} onChange={(event) => setName(event.target.value)} required />
      </label>
      <label className="field">
        <span>Note (optional)</span>
        <input value={note} onChange={(event) => setNote(event.target.value)} />
      </label>
      <div className="saved-form-actions">
        <button type="submit" className="pc-button">
          Save view
        </button>
        {saved && <span className="fine" role="status">Saved in this browser.</span>}
      </div>
      <p className="fine">
        A saved view is a thing to come back to, not an alert. It is stored in this browser only.
        A static site cannot email anyone.
      </p>
    </form>
  );
}

export function SavedViews({ limit }: { limit?: number }) {
  const [views, setViews] = useState<SavedView[]>([]);
  const [editing, setEditing] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [note, setNote] = useState('');

  useEffect(() => {
    const sync = () => setViews(listSavedViews());
    sync();
    return subscribeSavedViews(sync);
  }, []);

  const shown = limit ? views.slice(0, limit) : views;

  return (
    <section className="saved-views" aria-label="Saved views">
      <div className="chart-title">
        <h2 className="label">My saved views</h2>
        <span className="fine">
          {views.length} saved · stored only in this browser
        </span>
      </div>
      {views.length === 0 ? (
        <p className="fine">
          No saved views yet. Use <Link to="/my-views">My views</Link> to save the page you are on.
        </p>
      ) : (
        <ul className="saved-list">
          {shown.map((view) => (
            <li key={view.id}>
              <div className="saved-main">
                <Link to={view.url}>{view.name}</Link>
                <span className="fine">{view.note || 'No note'}</span>
                <span className="fine mono">{view.url}</span>
              </div>
              <div className="saved-actions">
                <button
                  type="button"
                  className="link-button"
                  onClick={() => {
                    setEditing(view.id === editing ? null : view.id);
                    setName(view.name);
                    setNote(view.note);
                  }}
                >
                  {editing === view.id ? 'Cancel' : 'Rename'}
                </button>
                <button type="button" className="link-button" onClick={() => deleteView(view.id)}>
                  Delete
                </button>
              </div>
              {editing === view.id && (
                <form
                  className="saved-rename"
                  onSubmit={(event) => {
                    event.preventDefault();
                    renameView(view.id, name, note);
                    setEditing(null);
                  }}
                >
                  <label className="field">
                    <span>Name</span>
                    <input value={name} onChange={(event) => setName(event.target.value)} required />
                  </label>
                  <label className="field">
                    <span>Note</span>
                    <input value={note} onChange={(event) => setNote(event.target.value)} />
                  </label>
                  <button type="submit" className="link-button">
                    Save name
                  </button>
                </form>
              )}
            </li>
          ))}
        </ul>
      )}
      {limit && views.length > limit && (
        <p className="fine">
          <Link to="/my-views">Open all {views.length} saved views →</Link>
        </p>
      )}
      {views.length > 0 && (
        <button type="button" className="link-button" onClick={downloadJson}>
          Export saved views as JSON
        </button>
      )}
      <p className="fine">
        A saved view is a link to come back to. It is not an alert, and this static site cannot
        email anyone.
      </p>
    </section>
  );
}

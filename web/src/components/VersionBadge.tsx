import { useEffect, useRef, useState } from 'react';
import {
  APP_BUILD_DATE,
  APP_COMMIT,
  APP_VERSION,
  CHANGELOG,
  buildDateLabel,
} from '../lib/version';
import './VersionBadge.css';

export function VersionBadge() {
  const [open, setOpen] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false);
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open]);

  return (
    <>
      <button
        type="button"
        className="version-badge"
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={`v${APP_VERSION} ${APP_COMMIT}, app version and commit`}
        onClick={() => setOpen(true)}
      >
        <span>v{APP_VERSION}</span>{' '}
        <span className="version-hash">{APP_COMMIT}</span>
      </button>

      {open && (
        <div
          className="version-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setOpen(false);
          }}
        >
          <section
            className="version-panel"
            role="dialog"
            aria-modal="true"
            aria-labelledby="version-panel-title"
          >
            <div className="version-panel-head">
              <div>
                <p className="eyebrow">App version</p>
                <h2 id="version-panel-title">v{APP_VERSION}</h2>
              </div>
              <button
                type="button"
                className="version-close"
                onClick={() => setOpen(false)}
                ref={closeRef}
              >
                Close
              </button>
            </div>

            <dl className="version-facts">
              <div>
                <dt>Version</dt>
                <dd className="mono">v{APP_VERSION}</dd>
              </div>
              <div>
                <dt>Commit</dt>
                <dd className="mono">{APP_COMMIT}</dd>
              </div>
              <div>
                <dt>Build date</dt>
                <dd>{buildDateLabel(APP_BUILD_DATE)}</dd>
              </div>
            </dl>

            <p className="label version-changelog-title">Released versions</p>
            <ol className="version-changelog">
              {CHANGELOG.map((entry) => (
                <li key={entry.version}>
                  <b>{entry.version}</b>
                  <span>{entry.text}</span>
                </li>
              ))}
            </ol>

            <p className="fine version-note">
              The app version is separate from the data update times shown on Freshness.
            </p>
          </section>
        </div>
      )}
    </>
  );
}

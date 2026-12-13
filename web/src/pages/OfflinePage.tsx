import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  canUseOffline,
  clearOfflineCache,
  formatBytes,
  getCacheEstimate,
  whenServiceWorkerReady,
  type CacheEstimate,
} from '../lib/offline';
import './OfflinePage.css';

type LoadState = 'checking' | 'ready' | 'not-ready' | 'unsupported';

export function OfflinePage() {
  const [online, setOnline] = useState(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine,
  );
  const [loadState, setLoadState] = useState<LoadState>('checking');
  const [estimate, setEstimate] = useState<CacheEstimate | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    const updateOnline = () => setOnline(navigator.onLine);

    setLoadState(canUseOffline() ? 'not-ready' : 'unsupported');
    window.addEventListener('online', updateOnline);
    window.addEventListener('offline', updateOnline);

    void getCacheEstimate().then((value) => {
      if (active) setEstimate(value);
    });
    void whenServiceWorkerReady(1800).then((ready) => {
      if (active) setLoadState(ready ? 'ready' : canUseOffline() ? 'not-ready' : 'unsupported');
    });

    return () => {
      active = false;
      window.removeEventListener('online', updateOnline);
      window.removeEventListener('offline', updateOnline);
    };
  }, []);

  async function handleClear() {
    if (!window.confirm('Clear the offline cache in this browser?')) return;
    setBusy(true);
    const ok = await clearOfflineCache();
    setEstimate(await getCacheEstimate());
    setBusy(false);
    setMessage(
      ok
        ? 'The offline cache is clear. Pages will cache again as you open them online.'
        : 'The cache could not be cleared. Check the browser settings and try again.',
    );
  }

  const readyLabel =
    loadState === 'ready'
      ? 'Cached pages are ready'
      : loadState === 'checking'
        ? 'Checking'
        : loadState === 'unsupported'
          ? 'Not supported in this browser'
          : 'Not ready yet';

  return (
    <div className="container page offline-page">
      <header className="page-head">
        <p className="eyebrow">Offline field kit</p>
        <h1 className="display">Keep the atlas with you when the signal drops.</h1>
        <p className="lede">
          The atlas can keep pages and data that you have already opened in this browser. It is a
          small field kit, not a complete offline copy.
        </p>
      </header>

      <section className="offline-status" aria-label="Connection and cache status">
        <div className="offline-status-item">
          <span className="label">Connection</span>
          <b className={online ? 'offline-good' : 'offline-warn'}>
            {online ? 'Online' : 'Offline'}
          </b>
          <span className="fine">
            {online ? 'New pages can load.' : 'Only pages already cached can open.'}
          </span>
        </div>
        <div className="offline-status-item">
          <span className="label">Offline worker</span>
          <b>{readyLabel}</b>
          <span className="fine">
            {loadState === 'unsupported'
              ? 'This browser does not offer a service worker.'
              : 'The worker runs in this browser only.'}
          </span>
        </div>
        <div className="offline-status-item">
          <span className="label">Browser storage</span>
          <b>{estimate ? `${formatBytes(estimate.usage)} used` : 'Not reported'}</b>
          <span className="fine">
            {estimate?.quota
              ? `${formatBytes(estimate.usage)} of ${formatBytes(estimate.quota)} available. The browser also uses storage for other sites.`
              : 'The browser does not report a storage estimate.'}
          </span>
        </div>
      </section>

      <section className="offline-block" aria-label="What is cached">
        <h2>What is cached</h2>
        <p>
          The worker keeps same-origin pages and data that you have opened, using a network-first
          rule. A page is cached after it loads once. The site shell can open from the cache when
          the network is down.
        </p>
        <p className="fine">
          The cache is versioned for this release. A new release clears older atlas caches on the
          next visit.
        </p>
      </section>

      <section className="offline-block" aria-label="Limits">
        <h2>What still needs a network</h2>
        <ul className="offline-limits">
          <li>Map tiles are not cached. The map can show its frame, but new tiles need a network.</li>
          <li>Data you have not opened is not in the cache. Open a trust, region or page once while online.</li>
          <li>The cache is per browser and per device. It does not follow you to another browser.</li>
          <li>Clearing site data or using a private window removes the cache.</li>
          <li>This page does not make a full offline copy of the whole provider directory or every CSV.</li>
        </ul>
      </section>

      <section className="offline-block offline-actions" aria-label="Cache actions">
        <h2>Clear this browser’s offline cache</h2>
        <p className="fine">
          This removes the atlas pages and data held by the worker. It does not change the published
          site or any other site.
        </p>
        <button type="button" className="offline-button" onClick={() => void handleClear()} disabled={busy}>
          {busy ? 'Clearing…' : 'Clear offline cache'}
        </button>
        <p className="fine offline-message" role="status" aria-live="polite">
          {message}
        </p>
      </section>

      <p className="fine">
        Read how the atlas is built, or check the <Link to="/freshness">freshness of each dataset</Link>.
        The <Link to="/docs">docs page</Link> explains why a static site cannot promise a live feed.
      </p>
    </div>
  );
}

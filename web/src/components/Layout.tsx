import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useSearchParams } from 'react-router-dom';
import { fetchMeta, fetchSiteIndex, mode } from '../api/client';
import { overdueSummary } from '../lib/freshness';
import { rememberArea } from '../lib/lastArea';
import { PRIMARY_NAV_GROUPS } from '../lib/navigation';
import { readScope, withScope } from '../lib/scope';
import { APP_BUILD_DATE, APP_COMMIT, APP_VERSION, buildDateLabel } from '../lib/version';
import { AtlasHero } from './AtlasHero';
import { AutoCsv } from './AutoCsv';
import { FreshnessNotice } from './FreshnessNotice';
import { ScopeBar } from './ScopeBar';
import { VersionBadge } from './VersionBadge';

export function Layout() {
  const { data: meta } = useQuery({
    queryKey: ['meta'],
    queryFn: fetchMeta,
    enabled: mode === 'static',
    staleTime: Infinity,
  });
  const { data: index } = useQuery({
    queryKey: ['site-index'],
    queryFn: fetchSiteIndex,
    staleTime: Infinity,
  });
  const overdue = overdueSummary(index?.freshness);
  const [params] = useSearchParams();
  const scope = readScope(params);
  const location = useLocation();
  const { pathname } = location;
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [menuOpen]);

  useEffect(() => {
    if ((scope.kind === 'icb' || scope.kind === 'region') && scope.code) {
      rememberArea(scope.kind, scope.code);
    }
  }, [scope.kind, scope.code]);

  return (
    <div className={`app scope-${scope.kind} freshness-${overdue ? 'overdue' : 'ok'}${pathname === '/nof' ? ' page-nof-overview' : ''}`} data-scope={scope.kind} data-freshness={overdue ? 'overdue' : 'ok'}>
      <a
        className="skip-link"
        href="#main"
        onClick={(event) => {
          event.preventDefault();
          document.getElementById('main')?.focus();
        }}
      >
        Skip to content
      </a>
      <header className="site-header">
        <NavLink to={withScope('/', scope)} className="brand">
          <span className="name">Provider Atlas</span>
          <span className="sub">Health and care in England</span>
        </NavLink>

        <button
          type="button"
          className="nav-toggle"
          aria-expanded={menuOpen}
          aria-controls="site-nav"
          onClick={() => setMenuOpen((value) => !value)}
        >
          {menuOpen ? 'Close menu' : 'Menu'}
        </button>

        <nav id="site-nav" className={`nav${menuOpen ? ' is-open' : ''}`} aria-label="Sections">
          {PRIMARY_NAV_GROUPS.map((group) => (
            <div className="nav-group" key={group.title}>
              <span className="nav-title">{group.title}</span>
              <div className="nav-links">
                {group.links.map(([label, path]) => (
                  <NavLink key={path} to={withScope(path, scope)}>
                    {label}
                  </NavLink>
                ))}
              </div>
            </div>
          ))}
          <div className="nav-group nav-group--shortcuts">
            <span className="nav-title">Shortcuts</span>
            <div className="nav-links">
              <NavLink to={withScope('/finance', scope)}>Finance</NavLink>
              <NavLink to={withScope('/workforce', scope)}>Workforce</NavLink>
              <NavLink
                to={`/my-views?from=${encodeURIComponent(`${withScope(pathname, scope)}${location.search}`)}`}
              >
                Save view
              </NavLink>
            </div>
          </div>
        </nav>

        <nav className="header-shortcuts" aria-label="Quick links">
          <NavLink to="/search">Search</NavLink>
          <NavLink to={withScope('/finance', scope)}>Finance</NavLink>
          <NavLink to={withScope('/workforce', scope)}>Workforce</NavLink>
          <NavLink
            to={`/my-views?from=${encodeURIComponent(`${withScope(pathname, scope)}${location.search}`)}`}
          >
            Save view
          </NavLink>
        </nav>

        <div className="header-meta">
          <span className="header-rules-tag">NHS rules · 2025/26 legacy</span>
          {mode === 'static' && (
            <span className="sample-chip" title={meta?.note}>
              Provider directory{meta ? ` · ${meta.providers.toLocaleString('en-GB')}` : ''}
            </span>
          )}
          <VersionBadge />
        </div>
      </header>

      <ScopeBar />
      <FreshnessNotice />
      <AtlasHero />

      <main id="main" tabIndex={-1}>
        <Outlet />
      </main>
      <AutoCsv />

      <footer className="site-footer">
        <p>
          Data from the <a href="https://digital.nhs.uk/services/organisation-data-service">NHS England Organisation Data Service</a>{' '}
          and the <a href="https://www.cqc.org.uk/about-us/transparency/using-cqc-data">Care Quality Commission</a>,
          licensed under the{' '}
          <a href="https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/">
            Open Government Licence v3.0
          </a>
          . Basemap &copy; OpenStreetMap contributors.
        </p>
        <p className="fine">
          <NavLink to="/search">Search</NavLink> ·{' '}
          <NavLink to="/docs">Docs</NavLink> · <NavLink to="/manifest">Manifest</NavLink> ·{' '}
          <NavLink to="/my-views">My views</NavLink> · <NavLink to="/watchlist">Watchlist</NavLink>{' '}
          · <NavLink to="/offline">Offline</NavLink> ·{' '}
          <NavLink to="/accessibility">Accessibility</NavLink> ·{' '}
          <NavLink to="/sitemap">Sitemap</NavLink> ·{' '}
          <NavLink to="/about">About this project</NavLink>
        </p>
        <p className="fine footer-version">
          Provider Atlas v{APP_VERSION} · app build {APP_COMMIT} · built {buildDateLabel(APP_BUILD_DATE)}
        </p>
        <p className="fine">
          Postcode coordinates from postcodes.io (ONS Postcode Directory). Contains OS data &copy; Crown
          copyright and database right 2025. Contains Royal Mail data &copy; Royal Mail copyright and
          database right 2025.
        </p>
      </footer>
    </div>
  );
}

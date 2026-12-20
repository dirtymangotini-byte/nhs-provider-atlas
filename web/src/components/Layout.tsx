import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useSearchParams } from 'react-router-dom';
import { fetchMeta, mode } from '../api/client';
import { rememberArea } from '../lib/lastArea';
import { readScope, withScope } from '../lib/scope';
import { APP_BUILD_DATE, APP_COMMIT, APP_VERSION, buildDateLabel } from '../lib/version';
import { ScopeBar } from './ScopeBar';
import { VersionBadge } from './VersionBadge';

const NAV_GROUPS = [
  {
    title: 'Front doors',
    links: [
      ['All doors', '/'],
      ['Data door', '/data'],
      ['Insights door', '/insights'],
      ['Full atlas home', '/hub'],
    ],
  },
  {
    title: 'NHS Oversight Framework',
    links: [
      ['NOF overview', '/nof'],
      ['NOF map', '/nof/map'],
      ['NOF rankings', '/nof/rankings'],
      ['NOF providers', '/nof/providers'],
      ['NOF compare', '/nof/compare'],
      ['NOF verification', '/nof/verification'],
      ['NOF reference', '/nof/reference'],
      ['NOF about', '/nof/about'],
    ],
  },
  {
    title: 'Working path',
    links: [
      ['Triage', '/triage'],
      ['Diagnose', '/diagnose'],
      ['Validate', '/validate'],
      ['Simulate', '/simulate'],
    ],
  },
  {
    title: '2026/27 programme',
    links: [
      ['Standards floors', '/standards-2027'],
      ['Corridor care', '/corridor-care'],
      ['Discharge flow', '/discharge-flow'],
      ['Winter week', '/winter-week'],
      ['Diagnostic tests', '/diagnostics-tests'],
      ['Cancer standards', '/cancer-standards'],
      ['Handover delays', '/handover-delays'],
      ['Segment changes', '/segment-changes'],
      ['Sickness and staff', '/staff'],
      ['Money in one frame', '/finance'],
      ['Estate backlog', '/estate'],
    ],
  },
  {
    title: 'More views',
    links: [
      ['At a glance', '/at-a-glance'],
      ['My views', '/my-views'],
      ['Watchlist', '/watchlist'],
      ['Pressure', '/pressure'],
      ['Systems', '/systems'],
      ['Exceptions', '/exceptions'],
      ['Coupling', '/coupling'],
      ['Escalation', '/escalation'],
      ['Signals', '/signals'],
      ['Flow chain', '/flowchain'],
      ['Capacity', '/capacity'],
      ['Finance position', '/finance/oversight'],
      ['Workforce', '/workforce'],
      ['Catchments', '/catchments'],
      ['Watch', '/watch'],
      ['Patient choice', '/choose'],
      ['Compare', '/compare'],
      ['Community', '/community'],
      ['Changes', '/changes'],
    ],
  },
  {
    title: 'Published data',
    links: [
      ['All published data', '/published'],
      ['UKHSA health', '/published/ukhsa'],
      ['Fingertips profiles', '/published/fingertips'],
      ['ONS mortality', '/published/ons'],
      ['NHSBSA prescribing', '/published/nhsbsa'],
      ['NHS England series', '/published/nhs-england'],
      ['NHS Digital series', '/published/nhs-digital'],
    ],
  },
  {
    title: 'Reference',
    links: [
      ['Metrics', '/metrics'],
      ['Standards', '/standards'],
      ['Flow', '/flow'],
      ['Postcode', '/postcode'],
      ['International', '/international'],
      ['Coverage', '/coverage'],
      ['Source health', '/source-health'],
      ['NHS statistics', '/statistics'],
      ['Data gaps', '/gaps'],
      ['Boundaries', '/boundaries'],
      ['Dictionary', '/dictionary'],
      ['Downloads', '/downloads'],
      ['Evidence', '/evidence'],
      ['Offline', '/offline'],
      ['Accessibility', '/accessibility'],
      ['Manifest', '/manifest'],
      ['Freshness', '/freshness'],
      ['Docs', '/docs'],
      ['API', '/api'],
      ['Style', '/style'],
    ],
  },
  {
    title: 'Directory',
    links: [
      ['Atlas', '/atlas'],
      ['Explore', '/explore'],
      ['Trusts', '/trusts'],
    ],
  },
] as const;

export function Layout() {
  const { data: meta } = useQuery({
    queryKey: ['meta'],
    queryFn: fetchMeta,
    enabled: mode === 'static',
    staleTime: Infinity,
  });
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
    <div className="app">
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
          {NAV_GROUPS.map((group) => (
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
        </nav>

        <nav className="header-shortcuts" aria-label="Quick links">
          <NavLink to={withScope('/finance', scope)}>Finance</NavLink>
          <NavLink to={withScope('/workforce', scope)}>Workforce</NavLink>
          <NavLink
            to={`/my-views?from=${encodeURIComponent(`${withScope(pathname, scope)}${location.search}`)}`}
          >
            Save view
          </NavLink>
        </nav>

        <div className="header-meta">
          {mode === 'static' && (
            <span className="sample-chip" title={meta?.note}>
              Provider directory{meta ? ` · ${meta.providers.toLocaleString('en-GB')}` : ''}
            </span>
          )}
          <VersionBadge />
        </div>
      </header>

      <ScopeBar />

      <main id="main" tabIndex={-1}>
        <Outlet />
      </main>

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
          <NavLink to="/docs">Docs</NavLink> · <NavLink to="/manifest">Manifest</NavLink> ·{' '}
          <NavLink to="/my-views">My views</NavLink> · <NavLink to="/watchlist">Watchlist</NavLink>{' '}
          · <NavLink to="/offline">Offline</NavLink> ·{' '}
          <NavLink to="/accessibility">Accessibility</NavLink>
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

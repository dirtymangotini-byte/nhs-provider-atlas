import { useQuery } from '@tanstack/react-query';
import { Link, NavLink, Outlet, useLocation, useSearchParams } from 'react-router-dom';
import { fetchSiteIndex } from '../api/client';
import { overdueSummary } from '../lib/freshness';
import { readScope } from '../lib/scope';
import { APP_BUILD_DATE, APP_COMMIT, APP_VERSION, buildDateLabel } from '../lib/version';
import { AtlasHero } from './AtlasHero';
import { AutoCsv } from './AutoCsv';
import { FreshnessNotice } from './FreshnessNotice';
import './Doors.css';

type DoorKind = 'entry' | 'data' | 'insights';

function doorForPath(pathname: string): DoorKind {
  if (pathname === '/data' || pathname.startsWith('/data/')) return 'data';
  if (pathname === '/insights' || pathname.startsWith('/insights/')) return 'insights';
  return 'entry';
}

function DoorSwitch({ active }: { active: DoorKind }) {
  return (
    <nav className="door-switch" aria-label="Switch front door">
      <Link
        to="/"
        className={active === 'entry' ? 'is-active' : undefined}
        aria-current={active === 'entry' ? 'page' : undefined}
      >
        All doors
      </Link>
      <Link
        to="/data"
        className={active === 'data' ? 'is-active' : undefined}
        aria-current={active === 'data' ? 'page' : undefined}
      >
        Data
      </Link>
      <Link
        to="/insights"
        className={active === 'insights' ? 'is-active' : undefined}
        aria-current={active === 'insights' ? 'page' : undefined}
      >
        Insights
      </Link>
    </nav>
  );
}

function DoorFooter() {
  return (
    <footer className="door-footer">
      <p>
        Data from <a href="https://digital.nhs.uk/services/organisation-data-service">NHS England Organisation Data Service</a>, the{' '}
        <a href="https://www.cqc.org.uk/about-us/transparency/using-cqc-data">Care Quality Commission</a> and the published series named in each figure source, licensed under the{' '}
        <a href="https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/">
          Open Government Licence v3.0
        </a>
        .
      </p>
      <p className="fine">
        <Link to="/">All doors</Link> · <Link to="/data">Data door</Link> · <Link to="/insights">Insights door</Link> ·{' '}
        <Link to="/hub">Find the path for your role</Link> · <Link to="/about">About this project</Link> ·{' '}
        <Link to="/sitemap">Sitemap</Link> ·{' '}
        <Link to="/docs">Docs</Link> ·{' '}
        <Link to="/accessibility">Accessibility</Link>
      </p>
      <p className="fine">
        Provider Atlas v{APP_VERSION} · app build {APP_COMMIT} · built {buildDateLabel(APP_BUILD_DATE)}
      </p>
    </footer>
  );
}

export function DoorLayout() {
  const { pathname } = useLocation();
  const [params] = useSearchParams();
  const scope = readScope(params);
  const door = doorForPath(pathname);
  const { data: index } = useQuery({
    queryKey: ['site-index'],
    queryFn: fetchSiteIndex,
    staleTime: Infinity,
  });
  const overdue = overdueSummary(index?.freshness);

  return (
    <div
      className={`door-app door-app--${door} scope-${scope.kind} freshness-${overdue ? 'overdue' : 'ok'}`}
      data-scope={scope.kind}
      data-freshness={overdue ? 'overdue' : 'ok'}
    >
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

      {door === 'entry' && (
        <header className="door-header door-header--entry">
          <div className="door-header-inner door-header-top">
            <Link to="/" className="door-brand">
              Provider Atlas <span>Health and care in England</span>
            </Link>
            <div className="door-header-tags">
              <span className="atlas-badge">NHS rules · 2025/26</span>
              <Link to="/hub" className="door-legacy-link">
                Find the path for your role
              </Link>
            </div>
          </div>
        </header>
      )}

      {door === 'data' && (
        <header className="door-header door-header--data">
          <div className="door-header-inner">
            <div className="door-header-top">
              <Link to="/data" className="door-brand">
                Provider Atlas <span>Data door</span>
              </Link>
              <div className="door-header-tags">
                <span className="atlas-badge">NHS rules · 2025/26 legacy</span>
                <DoorSwitch active="data" />
              </div>
            </div>
            <nav className="door-nav" aria-label="Data door">
              <NavLink to="/data" end>
                Data home
              </NavLink>
              <NavLink to="/data/find">Find my provider</NavLink>
              <NavLink to="/data/compare">Compare providers</NavLink>
              <NavLink to="/data/metric">One metric</NavLink>
              <NavLink to="/data/league">League table &amp; oversight</NavLink>
              <NavLink to="/data/bulk">Bulk data</NavLink>
              <NavLink to="/data/sources">Sources</NavLink>
            </nav>
          </div>
        </header>
      )}

      {door === 'insights' && (
        <header className="door-header door-header--insights">
          <div className="door-header-inner">
            <div className="door-header-top">
              <Link to="/insights" className="door-brand">
                Provider Atlas <span>Insights door</span>
              </Link>
              <div className="door-header-tags">
                <span className="atlas-badge">NHS rules · 2025/26 legacy</span>
                <DoorSwitch active="insights" />
              </div>
            </div>
            <nav className="door-nav" aria-label="Insights door">
              <NavLink to="/insights" end>
                Insights home
              </NavLink>
              <NavLink to="/insights/time-series">Time series &amp; SPC</NavLink>
              <NavLink to="/insights/comparisons">Comparisons</NavLink>
              <NavLink to="/insights/similar">Similar trusts</NavLink>
              <NavLink to="/insights/flow">System flow</NavLink>
              <NavLink to="/insights/bulk">Bulk data</NavLink>
            </nav>
          </div>
        </header>
      )}

      <FreshnessNotice />
      <AtlasHero />

      <main id="main" tabIndex={-1}>
        <Outlet />
      </main>
      <AutoCsv />

      <DoorFooter />
    </div>
  );
}

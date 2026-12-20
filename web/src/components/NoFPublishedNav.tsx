import type { ReactNode } from 'react';
import { Link, NavLink } from 'react-router-dom';
import '../pages/NoFPublished.css';

const LINKS: [string, string][] = [
  ['Overview', '/nof'],
  ['Map', '/nof/map'],
  ['Rankings', '/nof/rankings'],
  ['Providers', '/nof/providers'],
  ['Compare', '/nof/compare'],
  ['Verification', '/nof/verification'],
  ['Reference', '/nof/reference'],
  ['About', '/nof/about'],
];

export function NoFPublishedNav() {
  return (
    <nav className="nofp-nav" aria-label="NHS Oversight Framework pages">
      <div className="nofp-nav-head">
        <span className="nofp-nav-kicker">NHS Oversight Framework</span>
        <span className="nofp-nav-latest">Published extract · Q2 2026/27 · 15 Dec 2026</span>
      </div>
      <div className="nofp-nav-links">
        {LINKS.map(([label, path]) => (
          <NavLink key={path} to={path} end={path === '/nof'} className={({ isActive }) => (isActive ? 'is-active' : undefined)}>
            {label}
          </NavLink>
        ))}
      </div>
    </nav>
  );
}

export function NoFPage({
  children,
  className = '',
  showNav = true,
}: {
  children: ReactNode;
  className?: string;
  showNav?: boolean;
}) {
  return (
    <div className={`container page nofp-page ${className}`.trim()}>
      {showNav && <NoFPublishedNav />}
      {children}
    </div>
  );
}

export function NoFLoading({ label = 'Loading the published Oversight Framework extract…' }: { label?: string }) {
  return (
    <NoFPage>
      <p className="nofp-status" role="status">
        {label}
      </p>
    </NoFPage>
  );
}

export function NoFError({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <section className="nofp-panel nofp-panel--error" role="status">
      <h2>{title}</h2>
      {children ?? (
        <p>
          The published NHS Oversight Framework extract is not available in this build. Return to the{' '}
          <Link to="/nof">NOF overview</Link> or the <Link to="/data">Data door</Link>.
        </p>
      )}
    </section>
  );
}

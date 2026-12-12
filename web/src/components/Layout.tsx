import { useQuery } from '@tanstack/react-query';
import { NavLink, Outlet } from 'react-router-dom';
import { fetchMeta, mode } from '../api/client';

export function Layout() {
  const { data: meta } = useQuery({
    queryKey: ['meta'],
    queryFn: fetchMeta,
    enabled: mode === 'static',
    staleTime: Infinity,
  });

  return (
    <div className="app">
      <header className="site-header">
        <NavLink to="/" className="brand">
          <span className="name">Provider Atlas</span>
          <span className="sub">Health and care in England</span>
        </NavLink>
        <nav className="nav" aria-label="Sections">
          <NavLink to="/" end>
            Atlas
          </NavLink>
          <NavLink to="/explore">Explore</NavLink>
          <NavLink to="/coverage">Coverage</NavLink>
          <NavLink to="/trusts">Trusts</NavLink>
          <NavLink to="/at-a-glance">At a glance</NavLink>
          <NavLink to="/flow">Flow</NavLink>
          <NavLink to="/pressure">Pressure</NavLink>
          <NavLink to="/systems">Systems</NavLink>
          <NavLink to="/watch">Watch</NavLink>
          <NavLink to="/international">International</NavLink>
          <NavLink to="/standards">Standards</NavLink>
          <NavLink to="/postcode">Postcode</NavLink>
          <NavLink to="/downloads">Downloads</NavLink>
          <NavLink to="/freshness">Freshness</NavLink>
          <NavLink to="/api">API</NavLink>
        </nav>
        {mode === 'static' && (
          <span className="sample-chip" title={meta?.note}>
            Provider directory{meta ? ` · ${meta.providers.toLocaleString('en-GB')}` : ''}
          </span>
        )}
      </header>

      <main>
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
          Postcode coordinates from postcodes.io (ONS Postcode Directory). Contains OS data &copy; Crown
          copyright and database right 2025. Contains Royal Mail data &copy; Royal Mail copyright and
          database right 2025.
        </p>
      </footer>
    </div>
  );
}

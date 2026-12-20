import { Link } from 'react-router-dom';
import { ALL_NAV_GROUPS } from '../lib/navigation';
import './SitemapPage.css';

export function SitemapPage() {
  return (
    <div className="container page sitemap-page">
      <header className="page-head">
        <p className="eyebrow">Sitemap</p>
        <h1 className="display">Every page in the atlas.</h1>
        <p className="lede">
          The menu carries the two doors and the main tasks. Every other route is listed here, so
          nothing is hidden. Detail pages use an example code or number.
        </p>
      </header>
      <div className="sitemap-groups">
        {ALL_NAV_GROUPS.map((group) => (
          <section className="sitemap-group" key={group.title} aria-labelledby={`sitemap-${group.title.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`}>
            <h2 id={`sitemap-${group.title.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`}>{group.title}</h2>
            <ul>
              {group.links.map(([label, path]) => (
                <li key={path}>
                  <Link to={path}>{label}</Link>
                  <span className="fine mono">{path}</span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}

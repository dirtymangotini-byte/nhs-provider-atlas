import { Link, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { AtAGlancePage } from './pages/AtAGlancePage';
import { AtlasPage } from './pages/AtlasPage';
import { CoveragePage } from './pages/CoveragePage';
import { ExplorePage } from './pages/ExplorePage';
import { ProviderPage } from './pages/ProviderPage';

function NotFound() {
  return (
    <div className="container page">
      <p className="eyebrow">404</p>
      <h1 className="display">This page is not on the map.</h1>
      <p className="lede">
        Return to the <Link to="/">atlas</Link> or search in <Link to="/explore">Explore</Link>.
      </p>
    </div>
  );
}

export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<AtlasPage />} />
        <Route path="explore" element={<ExplorePage />} />
        <Route path="providers/:id" element={<ProviderPage />} />
        <Route path="coverage" element={<CoveragePage />} />
        <Route path="at-a-glance" element={<AtAGlancePage />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}

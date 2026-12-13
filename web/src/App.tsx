import { Link, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { ApiPage } from './pages/ApiPage';
import { AtAGlancePage } from './pages/AtAGlancePage';
import { ChoicePage } from './pages/ChoicePage';
import { DiagnosePage } from './pages/DiagnosePage';
import { TriagePage } from './pages/TriagePage';
import { ValidatePage } from './pages/ValidatePage';
import { AtlasPage } from './pages/AtlasPage';
import { BriefPage } from './pages/BriefPage';
import { CatchmentsPage } from './pages/CatchmentsPage';
import { CapacityPage } from './pages/CapacityPage';
import { CouplingPage } from './pages/CouplingPage';
import { CoveragePage } from './pages/CoveragePage';
import { DocsPage } from './pages/DocsPage';
import { DownloadsPage } from './pages/DownloadsPage';
import { FlowChainPage } from './pages/FlowChainPage';
import { FlowPage } from './pages/FlowPage';
import { FreshnessPage } from './pages/FreshnessPage';
import { HubPage } from './pages/HubPage';
import { WatchPage } from './pages/WatchPage';
import { WorkforcePage } from './pages/WorkforcePage';
import { InternationalPage } from './pages/InternationalPage';
import { ManifestPage } from './pages/ManifestPage';
import { MyViewsPage } from './pages/MyViewsPage';
import { OntologyPage } from './pages/OntologyPage';
import { PressurePage } from './pages/PressurePage';
import { SystemDetailPage } from './pages/SystemDetailPage';
import { SystemsPage } from './pages/SystemsPage';
import { EscalationPage } from './pages/EscalationPage';
import { FinancePage } from './pages/FinancePage';
import { ExceptionDetailPage } from './pages/ExceptionDetailPage';
import { ExceptionsPage } from './pages/ExceptionsPage';
import { ExplorePage } from './pages/ExplorePage';
import { PostcodePage } from './pages/PostcodePage';
import { ProviderPage } from './pages/ProviderPage';
import { SignalsPage } from './pages/SignalsPage';
import { StandardsPage } from './pages/StandardsPage';
import { StylePage } from './pages/StylePage';
import { TrustDomainsPage } from './pages/TrustDomainsPage';
import { TrustSignalPage } from './pages/TrustSignalPage';
import { TrustPage } from './pages/TrustPage';
import { TrustsPage } from './pages/TrustsPage';
import { WatchlistPage } from './pages/WatchlistPage';

function NotFound() {
  return (
    <div className="container page">
      <p className="eyebrow">404</p>
      <h1 className="display">This page is not on the map.</h1>
      <p className="lede">
        Return to the <Link to="/">homepage</Link> or search in{' '}
        <Link to="/explore">Explore</Link>.
      </p>
    </div>
  );
}

export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<HubPage />} />
        <Route path="atlas" element={<AtlasPage />} />
        <Route path="explore" element={<ExplorePage />} />
        <Route path="providers" element={<ProviderPage />} />
        <Route path="providers/:id" element={<ProviderPage />} />
        <Route path="coverage" element={<CoveragePage />} />
        <Route path="at-a-glance" element={<AtAGlancePage />} />
        <Route path="triage" element={<TriagePage />} />
        <Route path="diagnose" element={<DiagnosePage />} />
        <Route path="validate" element={<ValidatePage />} />
        <Route path="simulate" element={<EscalationPage />} />
        <Route path="choose" element={<ChoicePage />} />
        <Route path="trusts" element={<TrustsPage />} />
        <Route path="trusts/:code" element={<TrustPage />} />
        <Route path="trusts/:code/domains" element={<TrustDomainsPage />} />
        <Route path="metrics" element={<OntologyPage />} />
        <Route path="signals" element={<SignalsPage />} />
        <Route path="signals/:code/:measure/:rule?" element={<TrustSignalPage />} />
        <Route path="exceptions" element={<ExceptionsPage />} />
        <Route path="exceptions/:code/:measure" element={<ExceptionDetailPage />} />
        <Route path="coupling" element={<CouplingPage />} />
        <Route path="escalation" element={<EscalationPage />} />
        <Route path="finance" element={<FinancePage />} />
        <Route path="workforce" element={<WorkforcePage />} />
        <Route path="trusts/:code/brief" element={<BriefPage />} />
        <Route path="flow" element={<FlowPage />} />
        <Route path="flowchain" element={<FlowChainPage />} />
        <Route path="pressure" element={<PressurePage />} />
        <Route path="catchments" element={<CatchmentsPage />} />
        <Route path="capacity" element={<CapacityPage />} />
        <Route path="systems" element={<SystemsPage />} />
        <Route path="systems/:code" element={<SystemDetailPage />} />
        <Route path="freshness" element={<FreshnessPage />} />
        <Route path="watch" element={<WatchPage />} />
        <Route path="international" element={<InternationalPage />} />
        <Route path="standards" element={<StandardsPage />} />
        <Route path="postcode" element={<PostcodePage />} />
        <Route path="downloads" element={<DownloadsPage />} />
        <Route path="manifest" element={<ManifestPage />} />
        <Route path="my-views" element={<MyViewsPage />} />
        <Route path="watchlist" element={<WatchlistPage />} />
        <Route path="docs" element={<DocsPage />} />
        <Route path="api" element={<ApiPage />} />
        <Route path="style" element={<StylePage />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}

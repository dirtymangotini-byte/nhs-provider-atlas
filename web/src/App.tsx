import { Link, Route, Routes } from 'react-router-dom';
import { DoorLayout } from './components/DoorLayout';
import { Layout } from './components/Layout';
import { AboutPage } from './pages/AboutPage';
import { AccessibilityPage } from './pages/AccessibilityPage';
import { ApiPage } from './pages/ApiPage';
import { AtAGlancePage } from './pages/AtAGlancePage';
import { ChoicePage } from './pages/ChoicePage';
import { DiagnosePage } from './pages/DiagnosePage';
import { TriagePage } from './pages/TriagePage';
import { ValidatePage } from './pages/ValidatePage';
import { AtlasPage } from './pages/AtlasPage';
import { BoundariesPage } from './pages/BoundariesPage';
import { BriefPage } from './pages/BriefPage';
import { ChangesPage } from './pages/ChangesPage';
import { CatchmentsPage } from './pages/CatchmentsPage';
import { CapacityPage } from './pages/CapacityPage';
import { CouplingPage } from './pages/CouplingPage';
import { CommunityPage } from './pages/CommunityPage';
import { EntryPage } from './pages/EntryPage';
import { InsightsHomePage } from './pages/InsightsHomePage';
import { InsightsTimeSeriesPage } from './pages/InsightsTimeSeriesPage';
import { InsightsComparisonsPage } from './pages/InsightsComparisonsPage';
import { InsightsSimilarPage } from './pages/InsightsSimilarPage';
import { InsightsFlowPage } from './pages/InsightsFlowPage';
import { InsightsBulkPage } from './pages/InsightsBulkPage';
import { DataHomePage } from './pages/DataHomePage';
import { DataFindPage } from './pages/DataFindPage';
import { DataComparePage } from './pages/DataComparePage';
import { DataMetricPage } from './pages/DataMetricPage';
import { DataLeaguePage } from './pages/DataLeaguePage';
import { DataSourcesPage } from './pages/DataSourcesPage';
import { DataBulkPage } from './pages/DataBulkPage';
import { ComparePage } from './pages/ComparePage';
import { CorridorCarePage } from './pages/CorridorCarePage';
import { CoveragePage } from './pages/CoveragePage';
import {
  DeprivationPage,
  DsptPage,
  GpListSizesPage,
  SiteOutcomesPage,
  WaitingTimesPage,
} from './pages/PublicGapPages';
import { CurrentStandardsPage } from './pages/CurrentStandardsPage';
import { DischargeFlowPage } from './pages/DischargeFlowPage';
import { WinterWeekPage } from './pages/WinterWeekPage';
import { DiagnosticsTestsPage } from './pages/DiagnosticsTestsPage';
import { CancerStandardsPage } from './pages/CancerStandardsPage';
import { HandoverDelaysPage } from './pages/HandoverDelaysPage';
import { SegmentChangesPage } from './pages/SegmentChangesPage';
import { StaffPage } from './pages/StaffPage';
import { FinanceAccountsPage } from './pages/FinanceAccountsPage';
import { EstatePage } from './pages/EstatePage';
import { DocsPage } from './pages/DocsPage';
import { DownloadsPage } from './pages/DownloadsPage';
import { EvidencePage } from './pages/EvidencePage';
import { FlowChainPage } from './pages/FlowChainPage';
import { FlowPage } from './pages/FlowPage';
import { FreshnessPage } from './pages/FreshnessPage';
import { GapsPage } from './pages/GapsPage';
import { HubPage } from './pages/HubPage';
import { WatchPage } from './pages/WatchPage';
import { WorkforcePage } from './pages/WorkforcePage';
import { InternationalPage } from './pages/InternationalPage';
import { ManifestPage } from './pages/ManifestPage';
import { MetricDictionaryPage } from './pages/MetricDictionaryPage';
import { MyViewsPage } from './pages/MyViewsPage';
import { OfflinePage } from './pages/OfflinePage';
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
import { PublishedDataPage } from './pages/PublishedDataPage';
import { PublishedFingertipsPage } from './pages/PublishedFingertipsPage';
import { PublishedNhsbsaPage } from './pages/PublishedNhsbsaPage';
import { PublishedNhsEnglandPage } from './pages/PublishedNhsEnglandPage';
import { PublishedNhsDigitalPage } from './pages/PublishedNhsDigitalPage';
import { PublishedOnsPage } from './pages/PublishedOnsPage';
import { PublishedUkhsaPage } from './pages/PublishedUkhsaPage';
import { ProviderPage } from './pages/ProviderPage';
import { SignalsPage } from './pages/SignalsPage';
import { SourceHealthPage } from './pages/SourceHealthPage';
import { StatisticsPage } from './pages/StatisticsPage';
import { StandardsPage } from './pages/StandardsPage';
import { StylePage } from './pages/StylePage';
import { SitemapPage } from './pages/SitemapPage';
import { SearchPage } from './pages/SearchPage';
import { TrustDomainsPage } from './pages/TrustDomainsPage';
import { TrustSignalPage } from './pages/TrustSignalPage';
import { TrustPage } from './pages/TrustPage';
import { TrustsPage } from './pages/TrustsPage';
import { WatchlistPage } from './pages/WatchlistPage';
import { NoFAboutPage } from './pages/NoFAboutPage';
import { NoFComparePage } from './pages/NoFComparePage';
import { NoFOverviewPage } from './pages/NoFOverviewPage';
import { NoFProviderPage } from './pages/NoFProviderPage';
import { NoFProvidersPage } from './pages/NoFProvidersPage';
import { NoFRankingsPage } from './pages/NoFRankingsPage';
import { NoFReferencePage } from './pages/NoFReferencePage';
import { NoFVerificationPage } from './pages/NoFVerificationPage';
import './styles/visual-system.css';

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
      <Route element={<DoorLayout />}>
        <Route index element={<EntryPage />} />
        <Route path="data" element={<DataHomePage />} />
        <Route path="data/find" element={<DataFindPage />} />
        <Route path="data/compare" element={<DataComparePage />} />
        <Route path="data/metric" element={<DataMetricPage />} />
        <Route path="data/league" element={<DataLeaguePage />} />
        <Route path="data/sources" element={<DataSourcesPage />} />
        <Route path="data/bulk" element={<DataBulkPage />} />
        <Route path="insights" element={<InsightsHomePage />} />
        <Route path="insights/time-series" element={<InsightsTimeSeriesPage />} />
        <Route path="insights/comparisons" element={<InsightsComparisonsPage />} />
        <Route path="insights/similar" element={<InsightsSimilarPage />} />
        <Route path="insights/flow" element={<InsightsFlowPage />} />
        <Route path="insights/bulk" element={<InsightsBulkPage />} />
      </Route>
      <Route element={<Layout />}>
        <Route path="hub" element={<HubPage />} />
        <Route path="about" element={<AboutPage />} />
        <Route path="sitemap" element={<SitemapPage />} />
        <Route path="search" element={<SearchPage />} />
        <Route path="atlas" element={<AtlasPage />} />
        <Route path="explore" element={<ExplorePage />} />
        <Route path="providers" element={<ProviderPage />} />
        <Route path="providers/:id" element={<ProviderPage />} />
        <Route path="coverage" element={<CoveragePage />} />
        <Route path="waiting-times" element={<WaitingTimesPage />} />
        <Route path="site-outcomes" element={<SiteOutcomesPage />} />
        <Route path="gp-list-sizes" element={<GpListSizesPage />} />
        <Route path="deprivation" element={<DeprivationPage />} />
        <Route path="dspt" element={<DsptPage />} />
        <Route path="at-a-glance" element={<AtAGlancePage />} />
        <Route path="triage" element={<TriagePage />} />
        <Route path="diagnose" element={<DiagnosePage />} />
        <Route path="validate" element={<ValidatePage />} />
        <Route path="simulate" element={<EscalationPage />} />
        <Route path="choose" element={<ChoicePage />} />
        <Route path="trusts" element={<TrustsPage />} />
        <Route path="trusts/:code" element={<TrustPage />} />
        <Route path="trusts/:code/domains" element={<TrustDomainsPage />} />
        <Route path="nof" element={<NoFOverviewPage />} />
        <Route path="nof/map" element={<NoFOverviewPage />} />
        <Route path="nof/rankings" element={<NoFRankingsPage />} />
        <Route path="nof/providers" element={<NoFProvidersPage />} />
        <Route path="nof/providers/:code" element={<NoFProviderPage />} />
        <Route path="nof/compare" element={<NoFComparePage />} />
        <Route path="nof/verification" element={<NoFVerificationPage />} />
        <Route path="nof/reference" element={<NoFReferencePage />} />
        <Route path="nof/about" element={<NoFAboutPage />} />
        <Route path="metrics" element={<OntologyPage />} />
        <Route path="signals" element={<SignalsPage />} />
        <Route path="signals/:code/:measure/:rule?" element={<TrustSignalPage />} />
        <Route path="exceptions" element={<ExceptionsPage />} />
        <Route path="exceptions/:code/:measure" element={<ExceptionDetailPage />} />
        <Route path="coupling" element={<CouplingPage />} />
        <Route path="escalation" element={<EscalationPage />} />
        <Route path="finance" element={<FinanceAccountsPage />} />
        <Route path="finance/oversight" element={<FinancePage />} />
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
        <Route path="source-health" element={<SourceHealthPage />} />
        <Route path="statistics" element={<StatisticsPage />} />
        <Route path="published" element={<PublishedDataPage />} />
        <Route path="published/ukhsa" element={<PublishedUkhsaPage />} />
        <Route path="published/fingertips" element={<PublishedFingertipsPage />} />
        <Route path="published/ons" element={<PublishedOnsPage />} />
        <Route path="published/nhsbsa" element={<PublishedNhsbsaPage />} />
        <Route path="published/nhs-england" element={<PublishedNhsEnglandPage />} />
        <Route path="published/nhs-digital" element={<PublishedNhsDigitalPage />} />
        <Route path="gaps" element={<GapsPage />} />
        <Route path="community" element={<CommunityPage />} />
        <Route path="compare" element={<ComparePage />} />
        <Route path="changes" element={<ChangesPage />} />
        <Route path="boundaries" element={<BoundariesPage />} />
        <Route path="dictionary" element={<MetricDictionaryPage />} />
        <Route path="offline" element={<OfflinePage />} />
        <Route path="accessibility" element={<AccessibilityPage />} />
        <Route path="evidence" element={<EvidencePage />} />
        <Route path="watch" element={<WatchPage />} />
        <Route path="international" element={<InternationalPage />} />
        <Route path="standards" element={<StandardsPage />} />
        <Route path="standards-2027" element={<CurrentStandardsPage />} />
        <Route path="corridor-care" element={<CorridorCarePage />} />
        <Route path="discharge-flow" element={<DischargeFlowPage />} />
        <Route path="winter-week" element={<WinterWeekPage />} />
        <Route path="diagnostics-tests" element={<DiagnosticsTestsPage />} />
        <Route path="cancer-standards" element={<CancerStandardsPage />} />
        <Route path="handover-delays" element={<HandoverDelaysPage />} />
        <Route path="segment-changes" element={<SegmentChangesPage />} />
        <Route path="staff" element={<StaffPage />} />
        <Route path="estate" element={<EstatePage />} />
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

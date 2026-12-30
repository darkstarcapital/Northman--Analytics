/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { TerminalProvider } from './hooks/useTerminalData';
import { AuthProvider } from './hooks/useAuth';
import { PaperTradingProvider } from './hooks/usePaperTrading';
import { useResolvedTheme } from './hooks/useResolvedTheme';
import {
  hideNativeSplash,
  registerNativeBackHandler,
  syncNativeStatusBar,
} from './utils/capacitorBridge';
import { FirestoreErrorBoundary } from './components/ui/FirestoreErrorBoundary';
import { SeoHead } from './components/seo/SeoHead';
import { PaperAuthGate } from './components/paper/PaperAuthGate';
import { TerminalShell } from './components/layout/TerminalShell';
import { TerminalOverviewPage } from './pages/TerminalOverviewPage';
import { AboutPage } from './pages/AboutPage';
import { FounderPage } from './pages/FounderPage';
import { BrandIntroOverlay } from './components/ui/BrandIntroOverlay';
import { MotionProvider } from './motion';
import {
  AiDisclosurePage,
  ContactPage,
  CookiesPolicyPage,
  EditorialStandardsPage,
  LegalCenterPage,
  MarketDataNoticePage,
  MethodologyPage,
  PrivacyPolicyPage,
  PrivacyRightsPage,
  RiskDisclosurePage,
  TermsPage,
} from './pages/TrustLegalPages';
import { IndexDetailPage } from './pages/IndexDetailPage';
import { MarketNewsPage } from './pages/MarketNewsPage';
import { NewsArticleDetailPage } from './pages/NewsArticleDetailPage';
import { MarketsPage } from './pages/MarketsPage';
import { StockDetailPage } from './pages/StockDetailPage';
import { IndustryDetailPage } from './pages/IndustryDetailPage';
import { IndianIndexDetailPage } from './pages/IndianIndexDetailPage';
import { GlobalIndexDetailPage } from './pages/GlobalIndexDetailPage';
import { GlobalStockDetailPage } from './pages/GlobalStockDetailPage';
import { ExploreIndicesPage } from './pages/ExploreIndicesPage';
import { PortfolioPage } from './pages/PortfolioPage';
import { WatchlistPage } from './pages/WatchlistPage';
import { CompanyResearchPage } from './pages/CompanyResearchPage';
import { SharkLensPage } from './pages/SharkLensPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { RiskRayPage } from './pages/RiskRayPage';
import { SettingsPage } from './pages/SettingsPage';
import { MarketDataMonitorPage } from './pages/admin/MarketDataMonitorPage';
import { NorthManAiPage } from './pages/NorthManAiPage';
import { LearningHomePage } from './pages/LearningHomePage';
import { LearningConceptPage } from './pages/LearningConceptPage';
import { AssetIntelligenceOverviewPage } from './pages/asset/AssetIntelligenceOverviewPage';
import { MutualFundsDirectoryPage } from './pages/asset/MutualFundsDirectoryPage';
import { MutualFundDetailPage } from './pages/asset/MutualFundDetailPage';
import { EtfsDirectoryPage } from './pages/asset/EtfsDirectoryPage';
import { EtfDetailPage } from './pages/asset/EtfDetailPage';
import { DebtDirectoryPage } from './pages/asset/DebtDirectoryPage';
import { DebtDetailPage } from './pages/asset/DebtDetailPage';
import { FixedIncomeAnalyticsPage } from './pages/asset/FixedIncomeAnalyticsPage';
import { PaperTerminalPage } from './pages/paper/PaperTerminalPage';
import { PaperMarketsPage } from './pages/paper/PaperMarketsPage';
import { PaperWatchlistsPage } from './pages/paper/PaperWatchlistsPage';
import {
  PaperHistoryPage,
  PaperHoldingsPage,
  PaperOrdersPage,
  PaperPositionsPage,
} from './pages/paper/PaperOperationsPages';
import {
  PaperAccountSettingsPage,
  PaperAnalyticsPage,
  PaperJournalPage,
} from './pages/paper/PaperInsightsPages';
import { IpoOverviewPage } from './pages/ipo/IpoOverviewPage';
import { IpoCalendarPage } from './pages/ipo/IpoCalendarPage';
import { IpoLibraryPage } from './pages/ipo/IpoLibraryPage';
import { IpoDetailPage } from './pages/ipo/IpoDetailPage';
import { IpoSubscriptionPage } from './pages/ipo/IpoSubscriptionPage';
import { IpoPerformancePage } from './pages/ipo/IpoPerformancePage';
import { IpoLearningPage } from './pages/ipo/IpoLearningPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { EconomiaIntroPage } from './economia/pages/EconomiaIntroPage';
import { EconomiaOverviewPage } from './economia/pages/EconomiaOverviewPage';
import { EconomiaCountriesPage } from './economia/pages/EconomiaCountriesPage';
import { EconomiaCountryProfilePage } from './economia/pages/EconomiaCountryProfilePage';
import { EconomiaIndicatorsPage } from './economia/pages/EconomiaIndicatorsPage';
import { EconomiaIndicatorDetailPage } from './economia/pages/EconomiaIndicatorDetailPage';
import { EconomiaComparePage } from './economia/pages/EconomiaComparePage';
import { EconomiaRankingsPage } from './economia/pages/EconomiaRankingsPage';
import { EconomiaDevelopmentsPage } from './economia/pages/EconomiaDevelopmentsPage';
import { EconomiaSourcesPage } from './economia/pages/EconomiaSourcesPage';

function CapacitorLifecycle() {
  const { resolvedTheme } = useResolvedTheme();
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    void hideNativeSplash();
  }, []);

  useEffect(() => {
    void syncNativeStatusBar(resolvedTheme);
  }, [resolvedTheme]);

  useEffect(() => {
    return registerNativeBackHandler(() => {
      if (location.pathname !== '/') {
        navigate(-1);
        return true;
      }
      return false;
    });
  }, [location.pathname, navigate]);

  return null;
}

export default function App() {
  return (
    <FirestoreErrorBoundary>
      <MotionProvider>
        <BrowserRouter>
          <AuthProvider>
            <TerminalProvider>
              <PaperTradingProvider>
                <CapacitorLifecycle />
                <SeoHead />
                <BrandIntroOverlay />
              <Routes>
                {/* Standalone White-Document Legal & Governance Suite (Immune to Dark Theme) */}
                <Route path="/legal" element={<LegalCenterPage />} />
                <Route path="/legal/ai-disclosure" element={<AiDisclosurePage />} />
                <Route path="/legal/cookies" element={<CookiesPolicyPage />} />
                <Route path="/legal/market-data" element={<MarketDataNoticePage />} />
                <Route path="/legal/privacy-rights" element={<PrivacyRightsPage />} />
                <Route path="/contact" element={<ContactPage />} />
                <Route path="/privacy" element={<PrivacyPolicyPage />} />
                <Route path="/terms" element={<TermsPage />} />
                <Route path="/risk-disclosure" element={<RiskDisclosurePage />} />
                <Route path="/methodology" element={<MethodologyPage />} />
                <Route path="/editorial-standards" element={<EditorialStandardsPage />} />

                {/* Standalone NorthMan Economia Product (Isolated Bright Editorial Theme) */}
                <Route path="/economia/intro" element={<EconomiaIntroPage />} />
                <Route path="/economia" element={<EconomiaOverviewPage />} />
                <Route path="/economia/countries" element={<EconomiaCountriesPage />} />
                <Route path="/economia/countries/:countrySlug" element={<EconomiaCountryProfilePage />} />
                <Route path="/economia/indicators" element={<EconomiaIndicatorsPage />} />
                <Route path="/economia/indicators/:indicatorId" element={<EconomiaIndicatorDetailPage />} />
                <Route path="/economia/compare" element={<EconomiaComparePage />} />
                <Route path="/economia/rankings" element={<EconomiaRankingsPage />} />
                <Route path="/economia/developments" element={<EconomiaDevelopmentsPage />} />
                <Route path="/economia/sources" element={<EconomiaSourcesPage />} />

                {/* Terminal Application Shell */}
                <Route
                  path="*"
                  element={
                    <TerminalShell>
                      <Routes>
                        {/* 100% Public / Guest-Accessible Financial Research Platform */}
                        <Route path="/" element={<TerminalOverviewPage />} />
                        <Route path="/about" element={<AboutPage />} />
                        <Route path="/founder" element={<FounderPage />} />
                  <Route path="/markets" element={<MarketsPage />} />
                  <Route path="/markets/industries/:slug" element={<IndustryDetailPage />} />
                  <Route path="/markets/indices/:slug" element={<IndianIndexDetailPage />} />
                  <Route path="/global/indices/:slug" element={<GlobalIndexDetailPage />} />
                  <Route path="/stocks/:symbol" element={<StockDetailPage />} />
                  <Route path="/global/stocks/:symbol" element={<GlobalStockDetailPage />} />
                  <Route path="/indices" element={<ExploreIndicesPage />} />
                  <Route path="/index/defense" element={<IndexDetailPage forcedIndexId="defense" />} />
                  <Route path="/index/bank" element={<IndexDetailPage forcedIndexId="bank" />} />
                  <Route path="/index/it" element={<IndexDetailPage forcedIndexId="it" />} />
                  <Route path="/index/:id" element={<IndexDetailPage />} />
                  <Route path="/news" element={<MarketNewsPage />} />
                  <Route path="/news/:slug" element={<NewsArticleDetailPage />} />
                  <Route path="/ipo" element={<IpoOverviewPage />} />
                  <Route path="/ipo/upcoming" element={<IpoCalendarPage />} />
                  <Route path="/ipo/calendar" element={<IpoCalendarPage />} />
                  <Route path="/ipo/library" element={<IpoLibraryPage />} />
                  <Route path="/ipo/subscription" element={<IpoSubscriptionPage />} />
                  <Route path="/ipo/performance" element={<IpoPerformancePage />} />
                  <Route path="/ipo/learning" element={<IpoLearningPage />} />
                  <Route path="/ipo/:slug" element={<IpoDetailPage />} />
                  <Route path="/research" element={<CompanyResearchPage />} />
                  <Route path="/shark-lens" element={<SharkLensPage />} />
                  <Route path="/shark-lens/institutions/:institutionId" element={<SharkLensPage />} />
                  <Route path="/analytics" element={<AnalyticsPage />} />
                  <Route path="/riskray" element={<RiskRayPage />} />
                  <Route path="/asset-intelligence" element={<AssetIntelligenceOverviewPage />} />
                  <Route path="/asset-intelligence/mutual-funds" element={<MutualFundsDirectoryPage />} />
                  <Route path="/asset-intelligence/mutual-funds/:schemeCode" element={<MutualFundDetailPage />} />
                  <Route path="/asset-intelligence/etfs" element={<EtfsDirectoryPage />} />
                  <Route path="/asset-intelligence/etfs/:symbol" element={<EtfDetailPage />} />
                  <Route path="/asset-intelligence/debt" element={<DebtDirectoryPage />} />
                  <Route path="/asset-intelligence/debt/:isin" element={<DebtDetailPage />} />
                  <Route path="/asset-intelligence/fixed-income" element={<FixedIncomeAnalyticsPage />} />
                  <Route path="/portfolio" element={<PortfolioPage />} />
                  <Route path="/watchlist" element={<WatchlistPage />} />
                  <Route path="/ai" element={<NorthManAiPage />} />
                  <Route path="/learning" element={<LearningHomePage />} />
                  <Route path="/learning/:slug" element={<LearningConceptPage />} />
                  <Route path="/settings" element={<SettingsPage />} />
                  <Route path="/market-data" element={<MarketDataMonitorPage />} />
                  <Route path="/admin/market-data" element={<MarketDataMonitorPage />} />

                  {/* NorthMan Paper Trading Simulator — Authenticated with Google Sign-In */}
                  <Route path="/paper" element={<Navigate to="/paper/terminal" replace />} />
                  <Route path="/paper/terminal" element={<PaperAuthGate><PaperTerminalPage /></PaperAuthGate>} />
                  <Route path="/paper/markets" element={<PaperAuthGate><PaperMarketsPage /></PaperAuthGate>} />
                  <Route path="/paper/watchlists" element={<PaperAuthGate><PaperWatchlistsPage /></PaperAuthGate>} />
                  <Route path="/paper/orders" element={<PaperAuthGate><PaperOrdersPage /></PaperAuthGate>} />
                  <Route path="/paper/positions" element={<PaperAuthGate><PaperPositionsPage /></PaperAuthGate>} />
                  <Route path="/paper/holdings" element={<PaperAuthGate><PaperHoldingsPage /></PaperAuthGate>} />
                  <Route path="/paper/analytics" element={<PaperAuthGate><PaperAnalyticsPage /></PaperAuthGate>} />
                  <Route path="/paper/history" element={<PaperAuthGate><PaperHistoryPage /></PaperAuthGate>} />
                  <Route path="/paper/journal" element={<PaperAuthGate><PaperJournalPage /></PaperAuthGate>} />
                  <Route path="/paper/account" element={<PaperAuthGate><PaperAccountSettingsPage /></PaperAuthGate>} />

                        <Route path="*" element={<NotFoundPage />} />
                      </Routes>
                    </TerminalShell>
                  }
                />
              </Routes>
            </PaperTradingProvider>
          </TerminalProvider>
        </AuthProvider>
      </BrowserRouter>
      </MotionProvider>
    </FirestoreErrorBoundary>
  );
}

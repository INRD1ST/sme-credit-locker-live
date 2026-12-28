import { useEffect } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { BRAND_BYLINE, BRAND_URL } from './data/catalog';
import { MobileBottomNav, Sidebar } from './components/Sidebar';
import { SpeakToVaultBar } from './components/SpeakToVault';
import { TopBar } from './components/TopBar';
import { ToastStack } from './components/ToastStack';
import { SettingsModal } from './components/SettingsModal';
import { ExportModal } from './components/ExportModal';
import { OverviewPage } from './pages/OverviewPage';
import { LockerPage } from './pages/LockerPage';
import { CollateralPage } from './pages/CollateralPage';
import { StockDPPage } from './pages/StockDPPage';
import { ReconcilerPage } from './pages/ReconcilerPage';
import { CreditAnalyzerPage } from './pages/CreditAnalyzerPage';
import { ConsentManagerPage } from './pages/ConsentManagerPage';
import { CompliancePage } from './pages/CompliancePage';
import { InsurancePage } from './pages/InsurancePage';
import { ContactDeskPage } from './pages/ContactDeskPage';
import { AuditChainPage } from './pages/AuditChainPage';
import { LoanAuctionPage } from './pages/LoanAuctionPage';
import { NpaShieldPage } from './pages/NpaShieldPage';
import { BankAuctionsPage } from './pages/BankAuctionsPage';
import { ForensicXRayPage } from './pages/ForensicXRayPage';
import { PassportPage } from './pages/PassportPage';
import { CaWorkbenchPage } from './pages/CaWorkbenchPage';
import { BrePackPage } from './pages/BrePackPage';
import { LenderDataRoomPage } from './pages/LenderDataRoomPage';
import { LenderMemoPage } from './pages/LenderMemoPage';
import { VerifierQueuePage } from './pages/VerifierQueuePage';
import { SmeOnboardingPage } from './pages/SmeOnboardingPage';

function PageRenderer() {
  const { role, page } = useApp();

  if (role === 'ca') return <CaWorkbenchPage />;
  if (role === 'verifier') return <VerifierQueuePage />;
  if (role === 'lender') {
    if (page === 'lender-data-room') return <LenderDataRoomPage />;
    if (page === 'lender-memo') return <LenderMemoPage />;
    if (page === 'audit-chain') return <AuditChainPage />;
    if (page === 'bank-auctions') return <BankAuctionsPage />;
    return <BrePackPage />;
  }

  switch (page) {
    case 'locker':
      return <LockerPage />;
    case 'collateral':
      return <CollateralPage />;
    case 'stock-dp':
      return <StockDPPage />;
    case 'reconciler':
      return <ReconcilerPage />;
    case 'credit':
      return <CreditAnalyzerPage />;
    case 'consents':
      return <ConsentManagerPage />;
    case 'compliance':
      return <CompliancePage />;
    case 'insurance':
      return <InsurancePage />;
    case 'contact-desk':
      return <ContactDeskPage />;
    case 'audit-chain':
      return <AuditChainPage />;
    case 'loan-auction':
      return <LoanAuctionPage />;
    case 'npa-shield':
      return <NpaShieldPage />;
    case 'forensic-xray':
      return <ForensicXRayPage />;
    case 'credit-passport':
      return <PassportPage />;
    case 'overview':
    default:
      return <OverviewPage />;
  }
}

function AppShell() {
  const { page, role, state } = useApp();

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }, [page, role, state.activeProfileId]);

  if (role === 'sme' && Object.keys(state.profiles).length === 0) {
    return <SmeOnboardingPage />;
  }

  return (
    <div className="min-h-screen overflow-x-clip bg-[#F8F9FB] md:flex">
      <Sidebar />
      <div className="app-shell-wrap flex min-h-screen min-w-0 flex-1 flex-col overflow-x-clip">
        <TopBar />
        <main className="app-shell-main mx-auto w-full min-w-0 max-w-[1500px] flex-1 overflow-x-clip px-4 pb-24 pt-5 sm:px-6 md:pb-8 md:pt-6 lg:px-8">
          {/* Institutional A4 dossier header — visible only when printing */}
          <div className="print-only print-dossier-header">
            <div>
              <p style={{ fontSize: 15, fontWeight: 800, letterSpacing: '-0.01em' }}>SME Credit Locker — Credit Dossier</p>
              <p style={{ fontSize: 10, color: '#475569' }}>
                {role === 'sme' ? 'Borrower' : role === 'ca' ? 'Chartered Accountant' : role === 'lender' ? 'Bank / NBFC BRE' : 'Government / Registry Verifier'} · Confidential
                credit file
              </p>
            </div>
            <div style={{ textAlign: 'right' }}>
              <p style={{ fontSize: 11, fontWeight: 700 }}>
                {role === 'sme' ? Object.values(state.profiles)[0]?.legalName ?? 'SME Credit Dossier' : 'Consent-gated underwriting pack'}
              </p>
              <p style={{ fontSize: 9.5, color: '#475569' }}>Generated {new Date().toLocaleDateString('en-IN')} · SHA-256 audit chained</p>
            </div>
          </div>
          <PageRenderer />
        </main>
        <footer className="no-print mx-auto flex w-full max-w-[1500px] flex-col gap-1.5 px-4 pb-24 pt-2 text-[10.5px] font-medium text-slate-400 sm:flex-row sm:items-center sm:justify-between sm:px-6 md:pb-8 lg:px-8">
          <span>SME Credit Locker · Business Credit Vault, Offline Collateral, Stock &amp; DP, Cash Bridge, Consent Data Room &amp; CA Copilot</span>
          <span>
            India Live · Global Test Mode · Supabase RLS · SHA-256 Mirror Chain ·{' '}
            <a href={BRAND_URL} target="_blank" rel="noreferrer" className="font-semibold text-violet-700 hover:underline">
              {BRAND_BYLINE}
            </a>{' '}
            ·{' '}
            <a href="https://bom.ae" target="_blank" rel="noreferrer" className="font-semibold text-slate-500 hover:text-navy-800 hover:underline">
              bom.ae
            </a>
          </span>
        </footer>
      </div>
      {role === 'sme' && <SpeakToVaultBar context="overview" variant="floating" />}
      <MobileBottomNav />
      <SettingsModal />
      <ExportModal />
      <ToastStack />
    </div>
  );
}

export default function App() {
  return (
    <AppProvider>
      <AppShell />
    </AppProvider>
  );
}

import type { ComponentType } from 'react';
import {
  BadgeCheck,
  Building2,
  Calculator,
  Download,
  FileText,
  Gavel,
  Landmark,
  LayoutDashboard,
  Link2,
  Lock,
  Menu,
  MessageSquare,
  Microscope,
  Package,
  QrCode,
  Receipt,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Umbrella,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  BRAND_BYLINE,
  BRAND_URL,
  OFFLINE_COLLATERAL_CATEGORIES,
  REGISTRY_DOC_CATEGORIES,
  getLender,
} from '../data/catalog';
import { getLenderAccess } from '../lib/access';
import { evaluateInsurance, getInsuranceSummary } from '../lib/insurance';
import { computeStockDP } from '../lib/stock';
import { formatNumberIN, getConsentStatus, initials } from '../lib/format';
import type { PageId } from '../types';
import { BomMark } from './BomMark';
import { cn } from './ui';

interface NavItemDef {
  id: PageId;
  label: string;
  icon: ComponentType<{ className?: string }>;
  meta?: string;
  alert?: boolean;
  highlight?: boolean;
  metaTone?: 'amber' | 'red' | 'emerald' | 'slate';
}

interface NavSectionDef {
  label: string;
  items: NavItemDef[];
}

export function Sidebar() {
  const {
    state,
    profile,
    analytics,
    now,
    role,
    page,
    appUser,
    sidebarOpen,
    setSidebarOpen,
    navigate,
    openSettings,
    openExport,
  } = useApp();

  const activeConsents = profile.consents.filter((consent) => getConsentStatus(consent, now) === 'active');
  const activeLender = getLender(state.activeLenderId);
  const lenderAccess = getLenderAccess(profile, state.activeLenderId, now);

  const offlineDocs = profile.docs.filter((doc) => OFFLINE_COLLATERAL_CATEGORIES.includes(doc.category));
  const pendingRegistryMine = offlineDocs.filter(
    (doc) => REGISTRY_DOC_CATEGORIES.includes(doc.category) && !doc.govVerified && !doc.govRejected,
  ).length;
  const pendingRegistryAll = Object.values(state.profiles).reduce(
    (total, client) =>
      total +
      client.docs.filter(
        (doc) => REGISTRY_DOC_CATEGORIES.includes(doc.category) && !doc.govVerified && !doc.govRejected,
      ).length,
    0,
  );
  const mainDocsCount = profile.docs.length - offlineDocs.length;
  const stockDP = computeStockDP(profile.stockStatement, now);
  const insuranceEvaluation = evaluateInsurance(profile, now);
  const insuranceSummary = getInsuranceSummary(insuranceEvaluation);
  const clients = Object.values(state.profiles);
  const certifiedClients = clients.filter((client) => Boolean(client.caCertification)).length;
  const chainCount = state.chainEvents?.[profile.id]?.length ?? 0;
  const pendingQueries = profile.clarifications.filter((item) => item.status === 'open').length;
  const redFlagCount = analytics.redFlags.length;
  const npaNeedsAction = stockDP.staleness === 'stale' || insuranceSummary.needsAction;

  // Sovereign Fintech 4-pillar SME navigation
  const smeSections: NavSectionDef[] = [
    {
      label: 'Home',
      items: [
        { id: 'overview', label: 'Overview & Vault Card', icon: LayoutDashboard },
        { id: 'credit-passport', label: 'Credit Passport QR', icon: QrCode, meta: 'QR' },
      ],
    },
    {
      label: 'My Vault',
      items: [
        { id: 'locker', label: 'Document Locker', icon: FileText, meta: String(mainDocsCount) },
        {
          id: 'collateral',
          label: 'Offline Collateral',
          icon: Building2,
          meta: String(offlineDocs.length),
          alert: pendingRegistryMine > 0,
        },
        {
          id: 'stock-dp',
          label: 'Stock & DP Builder',
          icon: Package,
          meta: `${formatNumberIN(stockDP.finalDrawingPower, 0)}L`,
        },
        {
          id: 'reconciler',
          label: 'AA & Cash Bridge',
          icon: Landmark,
          alert: analytics.metrics.gstBankVarianceFlag,
        },
      ],
    },
    {
      label: 'Get Funded',
      items: [
        { id: 'loan-auction', label: 'Reverse Loan Auction', icon: Gavel, meta: 'Bid', highlight: true },
        {
          id: 'npa-shield',
          label: 'NPA Shield & Savings',
          icon: ShieldAlert,
          meta: npaNeedsAction ? 'Action' : 'Shield',
          alert: npaNeedsAction,
          metaTone: npaNeedsAction ? 'amber' : 'emerald',
        },
        {
          id: 'forensic-xray',
          label: 'Forensic X-Ray & Time-Machine',
          icon: Microscope,
          meta: redFlagCount > 0 ? String(redFlagCount) : 'Clear',
          alert: redFlagCount > 0,
          metaTone: redFlagCount > 0 ? 'red' : 'emerald',
        },
        { id: 'credit', label: 'CMA & Analyzer', icon: Sparkles, meta: String(analytics.score.total) },
        {
          id: 'insurance',
          label: 'Insurance Marketplace',
          icon: Umbrella,
          alert: insuranceSummary.needsAction,
          meta: insuranceEvaluation.policy ? (insuranceSummary.needsAction ? 'Action' : 'Active') : 'New',
        },
      ],
    },
    {
      label: 'Control',
      items: [
        {
          id: 'consents',
          label: 'Consent Manager',
          icon: ShieldCheck,
          meta: String(activeConsents.length),
        },
        {
          id: 'contact-desk',
          label: 'Contact Desk',
          icon: MessageSquare,
          meta: pendingQueries > 0 ? `${pendingQueries} open` : 'Inbox',
          alert: pendingQueries > 0,
          metaTone: pendingQueries > 0 ? 'amber' : 'slate',
        },
        {
          id: 'compliance',
          label: 'Compliance Copilot',
          icon: Receipt,
          alert: analytics.compliance.overdueCount > 0,
          meta: analytics.compliance.overdueCount > 0 ? String(analytics.compliance.overdueCount) : undefined,
          metaTone: analytics.compliance.overdueCount > 0 ? 'red' : 'slate',
        },
        {
          id: 'audit-chain',
          label: 'Audit Chain',
          icon: Link2,
          meta: String(chainCount),
        },
      ],
    },
  ];

  const caSections: NavSectionDef[] = [
    {
      label: 'CA Workbench',
      items: [
        {
          id: 'ca-workbench',
          label: 'CA Workbench',
          icon: Calculator,
          meta: String(clients.length),
        },
      ],
    },
  ];

  const lenderSections: NavSectionDef[] = [
    {
      label: 'Underwriter workspace',
      items: [
        { id: 'bre-pack', label: 'BRE Underwriting Pack', icon: LayoutDashboard },
        { id: 'bank-auctions', label: 'Open Auctions', icon: Gavel, meta: 'Blind' },
        { id: 'lender-data-room', label: 'Lender Data Room', icon: Lock },
        { id: 'lender-memo', label: 'Credit Exposure Memo', icon: Sparkles },
        { id: 'audit-chain', label: 'Audit Chain', icon: Link2, meta: String(chainCount) },
      ],
    },
  ];

  const verifierSections: NavSectionDef[] = [
    {
      label: 'Registry desk',
      items: [
        {
          id: 'verifier-queue',
          label: 'Registry Queue',
          icon: BadgeCheck,
          meta: String(pendingRegistryAll),
          alert: pendingRegistryAll > 0,
        },
      ],
    },
  ];

  const sections =
    role === 'sme'
      ? smeSections
      : role === 'ca'
        ? caSections
        : role === 'lender'
          ? lenderSections
          : verifierSections;

  const workspaceCard =
    role === 'sme'
      ? {
          avatar: initials(profile.shortName),
          title: profile.shortName,
          subtitle: profile.gstin || 'GSTIN pending',
          mono: true,
          left: 'Verified vault',
          right: profile.entityType,
        }
      : role === 'ca'
        ? {
            avatar: initials(appUser.full_name || appUser.email || 'CA'),
            title: appUser.full_name || 'Chartered Accountant',
            subtitle: `${appUser.org_name || 'CA Practice'} · M.No. ${appUser.credential_id || '—'}`,
            mono: false,
            left: `${certifiedClients}/${clients.length} CA-Certified`,
            right: 'Review desk',
          }
        : role === 'lender'
          ? {
              avatar: (appUser.org_name || activeLender.name).slice(0, 2).toUpperCase(),
              title: appUser.org_name || activeLender.name,
              subtitle: `${appUser.full_name || 'BRE Officer'} · ${appUser.credential_id || 'BRE'}`,
              mono: false,
              left: lenderAccess.hasAccess ? 'Consent active' : 'No active consent',
              right: `${activeConsents.length} active`,
            }
          : {
              avatar: 'GV',
              title: appUser.org_name || 'Registry Node',
              subtitle: `Verifier ID ${appUser.credential_id || appUser.email}`,
              mono: false,
              left: `${pendingRegistryAll} pending`,
              right: 'Gov-Verifier',
            };

  return (
    <>
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-navy-950/60 backdrop-blur-[2px] animate-fadeIn md:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside
        aria-label="Primary navigation"
        className={cn(
          'no-print fixed inset-y-0 left-0 z-50 flex h-screen w-[272px] shrink-0 flex-col overflow-hidden border-r border-emerald-500/20 bg-gradient-to-b from-[#060913] via-[#0a1122] to-[#0e0c26] text-white shadow-[8px_0_44px_-24px_rgba(0,240,255,0.45)] transition-transform duration-300 ease-out md:sticky md:top-0 md:bottom-auto md:h-screen md:max-h-screen md:translate-x-0 md:overflow-y-auto',
          sidebarOpen ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        {/* Role accent strip */}
        <div
          className={cn(
            'portal-strip shrink-0',
            role === 'sme'
              ? 'portal-strip-sme'
              : role === 'ca'
                ? 'portal-strip-ca'
                : role === 'lender'
                  ? 'portal-strip-lender'
                  : 'portal-strip-verifier',
          )}
          aria-hidden="true"
        />
        {/* Brand */}
        <div className="flex items-center justify-between gap-3 px-5 pb-4 pt-5">
          <button
            type="button"
            onClick={() =>
              navigate(role === 'sme' ? 'overview' : role === 'ca' ? 'ca-workbench' : role === 'lender' ? 'bre-pack' : 'verifier-queue')
            }
            className="flex items-center gap-3 text-left focus-visible:outline-none"
          >
            <BomMark size={40} />
            <span>
              <span className="block text-[15px] font-extrabold leading-tight tracking-tight text-white">SME Credit Locker</span>
              <span className="mt-0.5 block font-mono text-[9.5px] font-semibold uppercase tracking-[0.13em] text-violet-300">
                BOM Protocol · Vault
              </span>
            </span>
          </button>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="rounded-none border border-white/10 p-2 text-navy-200 hover:border-emerald-400/40 hover:bg-white/10 hover:text-white md:hidden"
            aria-label="Close navigation"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Workspace / actor card */}
        <div className="tech-corner-bracket relative mx-4 mb-4 rounded-none border border-emerald-500/25 bg-[#0b1220]/90 p-3.5 backdrop-blur-md">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-none bg-gradient-to-br from-emerald-400 to-emerald-600 text-[12px] font-extrabold text-navy-950 shadow-sm">
              {workspaceCard.avatar}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-bold text-white">{workspaceCard.title}</p>
              <p className={cn('mt-0.5 truncate text-[10px] text-navy-300', workspaceCard.mono && 'font-mono')}>{workspaceCard.subtitle}</p>
            </div>
          </div>
          <div className="mt-3 flex items-center justify-between gap-2 border-t border-white/[0.07] pt-2.5">
            <span
              className={cn(
                'inline-flex items-center gap-1.5 text-[10.5px] font-bold',
                role === 'lender' && !lenderAccess.hasAccess ? 'text-amber-300' : 'text-emerald-300',
              )}
            >
              <span
                className={cn(
                  'h-1.5 w-1.5 rounded-full shadow-[0_0_0_3px_rgba(52,211,153,0.15)]',
                  role === 'lender' && !lenderAccess.hasAccess ? 'bg-amber-400' : 'bg-emerald-400',
                )}
              />
              {workspaceCard.left}
            </span>
            <span className="truncate text-[10.5px] font-semibold text-navy-300">{workspaceCard.right}</span>
          </div>
        </div>

        {/* Navigation */}
        <nav className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 pb-3">
          {role === 'lender' && (
            <div className="rounded-none border border-sky-400/20 border-l-2 border-l-sky-400 bg-sky-400/[0.07] px-3 py-2.5">
              <p className="flex items-center gap-1.5 text-[11px] font-bold text-sky-200">
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                Consent-gated BRE session
              </p>
              <p className="mt-1 text-[10.5px] leading-relaxed text-navy-200">
                PostgreSQL RLS returns only lockers with an active, non-expired consent granted to your banker email. Revocation cuts access immediately.
              </p>
            </div>
          )}
          {role === 'ca' && (
            <div className="rounded-none border border-violet-400/20 border-l-2 border-l-violet-400 bg-violet-400/[0.07] px-3 py-2.5">
              <p className="flex items-center gap-1.5 text-[11px] font-bold text-violet-200">
                <Calculator className="h-3.5 w-3.5" aria-hidden="true" />
                CA review &amp; UDIN desk
              </p>
              <p className="mt-1 text-[10.5px] leading-relaxed text-navy-200">
                You can open only lockers where the SME assigned your email. Certify financials to attach a UDIN + SHA-256 stamp and attest the Cash Book.
              </p>
            </div>
          )}
          {role === 'verifier' && (
            <div className="rounded-none border border-emerald-400/20 border-l-2 border-l-emerald-400 bg-emerald-400/[0.07] px-3 py-2.5">
              <p className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-200">
                <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Registry attestation desk
              </p>
              <p className="mt-1 text-[10.5px] leading-relaxed text-navy-200">
                Inspect SHA-256 hashes of offline collateral records, download signed files and stamp or reject registry verification.
              </p>
            </div>
          )}

          {sections.map((section) => (
            <div key={section.label}>
              <p className="mb-2 px-3 text-[10px] font-extrabold uppercase tracking-[0.16em] text-slate-400/90">
                {section.label}
              </p>
              <div className="space-y-1">
                {section.items.map((item) => {
                  const Icon = item.icon;
                  const active = page === item.id;
                  const metaTone = item.metaTone ?? (item.alert ? 'amber' : 'slate');
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => navigate(item.id)}
                      aria-current={active ? 'page' : undefined}
                      className={cn(
                        'nav-item group',
                        active
                          ? 'nav-item-active'
                          : item.highlight
                            ? 'border border-emerald-400/35 bg-gradient-to-r from-emerald-500/[0.20] to-emerald-400/[0.06] text-emerald-50 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] hover:border-emerald-400/55 hover:bg-emerald-400/[0.18]'
                            : 'nav-item-idle',
                      )}
                    >
                      <Icon
                        className={cn(
                          'h-[18px] w-[18px] shrink-0 transition-colors',
                          active ? 'text-emerald-300' : item.highlight ? 'text-emerald-300' : 'text-slate-400 group-hover:text-emerald-300',
                        )}
                        aria-hidden="true"
                      />
                      <span className="flex-1 truncate">{item.label}</span>
                      {item.alert && (
                        <span
                          className={cn(
                            'h-2 w-2 shrink-0 rounded-full shadow-[0_0_0_3px_rgba(251,191,36,0.15)]',
                            metaTone === 'red' ? 'bg-red-400' : 'bg-amber-400',
                          )}
                          title="Needs attention"
                        />
                      )}
                      {item.meta && (
                        <span
                          className={cn(
                            'shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-extrabold leading-none',
                            metaTone === 'red'
                              ? 'bg-red-400/20 text-red-200'
                              : metaTone === 'amber' && item.alert
                                ? 'bg-amber-400/20 text-amber-100'
                                : metaTone === 'emerald'
                                  ? 'bg-emerald-400/15 text-emerald-200'
                                  : active
                                    ? 'bg-emerald-400/15 text-emerald-200'
                                    : item.highlight
                                      ? 'bg-emerald-400/25 text-emerald-100'
                                      : 'bg-white/[0.08] text-slate-300',
                          )}
                        >
                          {item.meta}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* Footer actions */}
        <div className="border-t border-white/[0.07] bg-navy-950/30 px-4 py-4">
          {role === 'sme' && (
            <button
              type="button"
              onClick={openExport}
              className="tech-corner-bracket relative mb-2.5 flex w-full items-center justify-between gap-2 rounded-none border border-emerald-400/30 bg-emerald-400/[0.09] px-3 py-2.5 text-left text-[12.5px] font-bold text-emerald-100 transition hover:border-emerald-400/50 hover:bg-emerald-400/[0.15] hover:shadow-[0_0_24px_-10px_rgba(0,255,157,0.65)]"
            >
              <span className="inline-flex items-center gap-2">
                <Download className="h-4 w-4 text-emerald-300" aria-hidden="true" />
                Export Verifiable Credit Pack
              </span>
            </button>
          )}
          <div className="space-y-0.5">
            <button
              type="button"
              onClick={openSettings}
              className="flex w-full items-center gap-2.5 rounded-none border border-transparent px-3 py-2 text-left text-[12.5px] font-semibold text-navy-100/80 transition hover:border-cyan-400/25 hover:bg-white/[0.06] hover:text-white"
            >
              <Settings className="h-4 w-4 text-navy-300" aria-hidden="true" />
              Settings
            </button>
          </div>
          <div className="mt-3 border-t border-white/[0.06] px-3 pt-2.5">
            <p className="text-[10px] font-medium leading-relaxed text-navy-300/70">
              Production · Supabase Auth, PostgreSQL RLS &amp; private Storage · Tamper-proof audit chain.
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[10.5px] font-semibold tracking-wide">
              <a
                href={BRAND_URL}
                target="_blank"
                rel="noreferrer"
                className="text-violet-300 transition hover:text-emerald-200"
              >
                {BRAND_BYLINE}
              </a>
              <span className="text-white/20">·</span>
              <a
                href="https://bom.ae"
                target="_blank"
                rel="noreferrer"
                className="text-slate-300/80 transition hover:text-white"
              >
                bom.ae
              </a>
              <span className="text-white/20">·</span>
              <a
                href="/verify"
                className="text-emerald-300/90 transition hover:text-emerald-200"
              >
                /verify
              </a>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}

interface BottomTabDef {
  id: PageId | 'menu';
  label: string;
  icon: ComponentType<{ className?: string }>;
  highlight?: boolean;
  /** Pages that light up this pillar tab. */
  pages?: PageId[];
}

/** Fixed mobile bottom navigation — 4 SME pillars + role-appropriate quick tabs for CA / Bank / Gov. */
export function MobileBottomNav() {
  const { role, page, navigate, setSidebarOpen, analytics, profile } = useApp();

  const smeTabs: BottomTabDef[] = [
    { id: 'overview', label: 'Home', icon: LayoutDashboard, pages: ['overview', 'credit-passport'] },
    {
      id: 'locker',
      label: 'Vault',
      icon: FileText,
      pages: ['locker', 'collateral', 'stock-dp', 'reconciler'],
    },
    {
      id: 'loan-auction',
      label: 'Funded',
      icon: Gavel,
      highlight: true,
      pages: ['loan-auction', 'npa-shield', 'forensic-xray', 'credit', 'insurance'],
    },
    {
      id: 'consents',
      label: 'Control',
      icon: ShieldCheck,
      pages: ['consents', 'contact-desk', 'compliance', 'audit-chain'],
    },
  ];
  const caTabs: BottomTabDef[] = [
    { id: 'ca-workbench', label: 'Workbench', icon: Calculator, pages: ['ca-workbench'] },
    { id: 'menu', label: 'Menu', icon: Menu },
  ];
  const bankTabs: BottomTabDef[] = [
    { id: 'bre-pack', label: 'BRE Pack', icon: LayoutDashboard, pages: ['bre-pack'] },
    { id: 'bank-auctions', label: 'Auctions', icon: Gavel, highlight: true, pages: ['bank-auctions'] },
    { id: 'lender-data-room', label: 'Data Room', icon: Lock, pages: ['lender-data-room'] },
    { id: 'lender-memo', label: 'Memo', icon: Sparkles, pages: ['lender-memo'] },
  ];
  const govTabs: BottomTabDef[] = [
    { id: 'verifier-queue', label: 'Queue', icon: BadgeCheck, pages: ['verifier-queue'] },
    { id: 'menu', label: 'Menu', icon: Menu },
  ];

  const tabs = role === 'sme' ? smeTabs : role === 'ca' ? caTabs : role === 'lender' ? bankTabs : govTabs;
  const gridClass = tabs.length === 4 ? 'grid-cols-4' : tabs.length === 3 ? 'grid-cols-3' : 'grid-cols-2';
  const pendingQueries = profile.clarifications.filter((item) => item.status === 'open').length;
  const redFlagCount = analytics.redFlags.length;

  return (
    <nav
      aria-label="Mobile navigation"
      className="mobile-bottom-nav no-print fixed inset-x-0 bottom-0 z-40 border-t border-emerald-500/30 bg-white/95 px-2 pb-safe pt-1.5 shadow-[0_-8px_30px_-16px_rgba(0,240,255,0.35)] backdrop-blur-md md:hidden"
    >
      <div className={cn('mx-auto grid max-w-lg', gridClass)}>
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = tab.id !== 'menu' && (tab.pages ? tab.pages.includes(page) : page === tab.id);
          const badge =
            tab.id === 'consents' && pendingQueries > 0
              ? pendingQueries
              : tab.id === 'loan-auction' && redFlagCount > 0
                ? redFlagCount
                : 0;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                if (tab.id === 'menu') setSidebarOpen(true);
                else navigate(tab.id);
              }}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'relative flex min-h-[56px] flex-col items-center justify-center gap-0.5 rounded-none px-1 py-1.5 text-[10px] font-extrabold transition',
                active ? 'text-emerald-700' : tab.highlight ? 'text-emerald-700' : 'text-slate-500 hover:text-navy-900',
              )}
            >
              {badge > 0 && (
                <span
                  className={cn(
                    'absolute right-[18%] top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 text-[9px] font-extrabold leading-none text-white',
                    tab.id === 'consents' ? 'bg-amber-600' : 'bg-red-600',
                  )}
                >
                  {badge > 9 ? '9+' : badge}
                </span>
              )}
              {tab.highlight && !active && badge === 0 && (
                <span className="absolute right-[22%] top-1.5 h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
              )}
              <span
                className={cn(
                  'flex h-8 w-11 items-center justify-center rounded-none border border-transparent transition',
                  active ? 'bg-emerald-50 text-emerald-700' : tab.highlight ? 'bg-emerald-50/70 text-emerald-700' : 'text-slate-500',
                )}
              >
                <Icon className="h-[19px] w-[19px]" aria-hidden="true" />
              </span>
              {tab.label}
            </button>
          );
        })}
      </div>
    </nav>
  );
}

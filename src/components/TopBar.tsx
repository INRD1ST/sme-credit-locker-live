import { useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react';
import {
  BadgeCheck,
  Bell,
  Briefcase,
  Calculator,
  CheckCheck,
  ChevronDown,
  Landmark,
  LogOut,
  Menu,
  Plus,
  RefreshCw,
  Settings,
  Trash2,
  UserCog,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { getLender } from '../data/catalog';
import { initials, relativeTime } from '../lib/format';
import type { AppNotification, PageId, ProfileId, Role } from '../types';
import { AddBusinessModal } from './AddBusinessModal';
import { AssignCaModal } from './AssignCaModal';
import { RegionStatusPill } from './RegionStatusPill';
import { ThemeToggle } from './ThemeToggle';
import { cn } from './ui';

const PAGE_META: Record<PageId, { title: string; subtitle: string }> = {
  overview: {
    title: 'Credit Command Center',
    subtitle: 'Your live credit health, unlockable limit and next best actions',
  },
  locker: {
    title: 'Business Document Locker',
    subtitle: 'Store and SHA-256 verify every document banks ask for',
  },
  collateral: {
    title: 'Offline Collateral',
    subtitle: 'Register land, lease and physical assets for bank inspection & Patta verification',
  },
  'stock-dp': {
    title: 'Stock & DP Builder',
    subtitle: 'Calculate how much Cash Credit your inventory & debtors unlock',
  },
  reconciler: {
    title: 'Cash & Non-Bank Reconciliation Bridge',
    subtitle: 'Explain cash & credit sales missing from bank statements',
  },
  credit: {
    title: 'CMA & Credit Analyzer',
    subtitle: 'See your readiness score, eligible limit and matched lenders',
  },
  consents: {
    title: 'Consent Manager',
    subtitle: 'Choose exactly who can see your documents, and for how long',
  },
  compliance: {
    title: 'Compliance & CA Copilot',
    subtitle: 'Track GST and tax deadlines and pay in one click',
  },
  insurance: {
    title: 'Insurance & Bank Clause',
    subtitle: 'Get the right cover with your bank’s hypothecation clause',
  },
  'contact-desk': {
    title: 'Contact Desk',
    subtitle: 'Message your CA, Bank RM and insurer — with AI-drafted replies',
  },
  'audit-chain': {
    title: 'Audit Chain',
    subtitle: 'Every critical action sealed in a tamper-proof hash chain',
  },
  'loan-auction': {
    title: 'Reverse Loan Auction',
    subtitle: 'Let banks bid blind for your loan and pick the cheapest term sheet',
  },
  'npa-shield': {
    title: 'NPA Shield & Savings',
    subtitle: 'Protect your Drawing Power & insurance cover — and see what your auction saved',
  },
  'bank-auctions': {
    title: 'Open Auctions (Blind Bidding)',
    subtitle: 'Bid blind on anonymized SME deals and track your submitted term sheets',
  },
  'forensic-xray': {
    title: 'Forensic X-Ray & Time-Machine',
    subtitle: 'Spot red flags privately and simulate a stronger credit profile in 90 days',
  },
  'credit-passport': {
    title: 'Credit Passport',
    subtitle: 'Share a QR-verifiable credit passport without revealing your identity',
  },
  'ca-workbench': {
    title: 'CA Workbench',
    subtitle: 'Certify client UDINs and reconcile GST, ITR and books',
  },
  'bre-pack': {
    title: 'BRE Underwriting Pack',
    subtitle: 'Assess a ₹10L+ SME deal from consent-approved data on one screen',
  },
  'lender-data-room': {
    title: 'Lender Data Room',
    subtitle: 'Review consent-gated borrower documents and verified hashes',
  },
  'lender-memo': {
    title: 'Credit Memo',
    subtitle: 'Generate an AI credit memo from consented data only',
  },
  'verifier-queue': {
    title: 'Registry Verification Queue',
    subtitle: 'Verify physical records, file hashes and stamp Gov-Verified status',
  },
};

const ROLE_META: Record<
  Role,
  {
    label: string;
    short: string;
    icon: ComponentType<{ className?: string }>;
    portal: string;
    strip: string;
    iconTile: string;
    pill: string;
    headerText: string;
  }
> = {
  sme: {
    label: 'SME Owner',
    short: 'SME Owner',
    icon: Briefcase,
    portal: 'SME Owner · Credit Vault',
    strip: 'portal-strip-sme',
    iconTile: 'bg-emerald-600 text-white',
    pill: 'bg-emerald-50 text-emerald-700 ring-emerald-600/15',
    headerText: 'text-emerald-700',
  },
  ca: {
    label: 'Chartered Accountant',
    short: 'CA',
    icon: Calculator,
    portal: 'Chartered Accountant · UDIN Desk',
    strip: 'portal-strip-ca',
    iconTile: 'bg-indigo-600 text-white',
    pill: 'bg-indigo-50 text-indigo-700 ring-indigo-600/15',
    headerText: 'text-indigo-700',
  },
  lender: {
    label: 'Bank / NBFC / BRE Partner',
    short: 'Bank / BRE',
    icon: Landmark,
    portal: 'Bank / NBFC · Underwriter Desk',
    strip: 'portal-strip-lender',
    iconTile: 'bg-[#0F1E32] text-[#E7C978]',
    pill: 'bg-[#0F1E32] text-[#E7C978] ring-[#B48A2C]/30',
    headerText: 'text-[#8A6A1F]',
  },
  verifier: {
    label: 'Government / Registry Verifier',
    short: 'Registry',
    icon: BadgeCheck,
    portal: 'Government Verifier · Registry Desk',
    strip: 'portal-strip-verifier',
    iconTile: 'bg-teal-700 text-white',
    pill: 'bg-teal-50 text-teal-700 ring-teal-600/15',
    headerText: 'text-teal-700',
  },
};

function SelectShell({ children }: { children: ReactNode }) {
  return (
    <div className="relative inline-flex items-center">
      {children}
      <ChevronDown className="pointer-events-none absolute right-2.5 h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
    </div>
  );
}

export function TopBar() {
  const {
    state,
    profile,
    analytics,
    role,
    page,
    settings,
    appUser,
    switchProfile,
    setSidebarOpen,
    openSettings,
    signOut,
    refreshData,
    navigate,
    notifications,
    unreadNotificationCount,
    markNotificationRead,
    markAllNotificationsRead,
    dismissNotification,
    clearNotifications,
  } = useApp();
  const [addBusinessOpen, setAddBusinessOpen] = useState(false);
  const [assignCaOpen, setAssignCaOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const bellRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!bellOpen) return undefined;
    const handlePointerDown = (event: MouseEvent) => {
      if (bellRef.current && !bellRef.current.contains(event.target as Node)) setBellOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setBellOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [bellOpen]);

  useEffect(() => {
    setBellOpen(false);
  }, [page, role]);

  const notificationTone: Record<AppNotification['tone'], string> = {
    success: 'bg-emerald-500',
    info: 'bg-sky-500',
    warning: 'bg-amber-500',
    error: 'bg-red-500',
  };
  const meta = PAGE_META[page];
  const roleMeta = ROLE_META[role];
  const ActiveRoleIcon = roleMeta.icon;
  const activeLender = getLender(state.activeLenderId);
  const clients = Object.values(state.profiles);
  const roleLabel = roleMeta.label;

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshData();
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <>
      <header className="no-print sticky top-0 z-30 border-b border-emerald-500/25 bg-white/92 shadow-[0_14px_40px_-32px_rgba(0,240,255,0.55)] backdrop-blur-md">
        {/* Portal accent strip */}
        <div className={cn('portal-strip', roleMeta.strip)} aria-hidden="true" />
        <div
          className="h-px w-full bg-gradient-to-r from-emerald-400/80 via-cyan-400/60 to-indigo-500/0"
          aria-hidden="true"
        />
        {/* Row 1: page title + user badge + actions */}
        <div className="flex flex-col gap-3 px-4 pb-2.5 pt-3 sm:px-6 xl:flex-row xl:items-center xl:justify-between xl:gap-4 lg:px-8">
          <div className="flex min-w-0 items-center gap-3 xl:flex-1">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-none border border-emerald-500/25 bg-white text-navy-900 shadow-sm transition hover:border-emerald-400/60 hover:bg-slate-50 md:hidden"
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="truncate text-[17px] font-extrabold tracking-tight text-[#0F172A] sm:text-[19px]">{meta.title}</h1>
                <span
                  className={cn(
                    'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[9.5px] font-extrabold uppercase tracking-wider ring-1 ring-inset',
                    roleMeta.pill,
                  )}
                >
                  {roleMeta.portal}
                </span>
              </div>
              <p className="mt-0.5 hidden truncate text-[12px] font-medium text-slate-500 sm:block">{meta.subtitle}</p>
            </div>
          </div>

          <div className="flex max-w-full flex-wrap items-center gap-2 sm:gap-2.5 xl:shrink-0 xl:flex-nowrap">
            <div className="tech-corner-bracket relative flex min-w-0 items-center gap-2.5 rounded-none border border-emerald-500/20 bg-white px-3 py-1.5 shadow-[0_0_24px_-16px_rgba(0,240,255,0.6)]">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-none border border-emerald-400/30 bg-gradient-to-br from-[#060913] to-[#111030] text-[11px] font-extrabold text-emerald-300">
                {initials(appUser.full_name || appUser.email || 'User')}
              </span>
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 truncate text-[11.5px] font-extrabold leading-tight text-navy-950">
                  <ActiveRoleIcon className="h-3 w-3 shrink-0 text-slate-400" aria-hidden="true" />
                  {appUser.full_name || 'Workspace User'}
                </p>
                <p className="truncate text-[10px] font-semibold text-slate-500">
                  {roleLabel}
                  {appUser.org_name ? ` · ${appUser.org_name}` : ''}
                  <span className="hidden sm:inline"> · {appUser.email}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => void signOut()}
                className="ml-1 inline-flex shrink-0 items-center gap-1 rounded-none border border-slate-200 bg-white px-2 py-1 text-[10px] font-bold text-slate-600 transition hover:border-red-300 hover:bg-red-50 hover:text-red-700"
                title={`Sign out ${appUser.email ?? ''}`}
              >
                <LogOut className="h-3 w-3" aria-hidden="true" />
                Sign Out
              </button>
            </div>

            {/* Regional coverage indicator + Light/Dark Theme Toggle */}
            <RegionStatusPill compact align="right" className="hidden sm:inline-flex" />
            <ThemeToggle />

            {/* Live Notification Bell */}
            <div className="relative" ref={bellRef}>
              <button
                type="button"
                onClick={() => setBellOpen((open) => !open)}
                aria-label={`Live notifications${unreadNotificationCount > 0 ? `, ${unreadNotificationCount} unread` : ''}`}
                aria-expanded={bellOpen}
                aria-haspopup="true"
                title="Live notifications"
                className="relative inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-none border border-slate-200 bg-white text-slate-600 shadow-sm transition hover:border-emerald-400/60 hover:text-navy-900 hover:shadow-[0_0_20px_-8px_rgba(0,255,157,0.6)]"
              >
                <Bell className={cn('h-[18px] w-[18px]', unreadNotificationCount > 0 && 'text-emerald-700')} aria-hidden="true" />
                {unreadNotificationCount > 0 && (
                  <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-red-600 px-1 text-[9.5px] font-extrabold leading-none text-white ring-2 ring-white">
                    {unreadNotificationCount > 99 ? '99+' : unreadNotificationCount}
                  </span>
                )}
              </button>

              {bellOpen && (
                <div className="tech-corner-bracket absolute right-0 top-[calc(100%+8px)] z-50 w-[min(380px,calc(100vw-1.5rem))] overflow-hidden rounded-none border border-emerald-500/30 bg-white text-left shadow-modal animate-slideUp">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/70 px-4 py-3">
                    <div>
                      <p className="text-[12.5px] font-extrabold tracking-tight text-[#0F172A]">Live notifications</p>
                      <p className="mt-0.5 text-[10.5px] font-medium text-slate-500">
                        {unreadNotificationCount > 0 ? `${unreadNotificationCount} unread · Supabase Realtime` : 'All caught up · Supabase Realtime'}
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={markAllNotificationsRead}
                        disabled={unreadNotificationCount === 0}
                        className="inline-flex items-center gap-1 rounded-none border border-[#E2E8F0] bg-white px-2 py-1 text-[10px] font-extrabold text-slate-600 transition hover:border-emerald-400/50 hover:text-navy-900 disabled:opacity-40"
                        title="Mark all as read"
                      >
                        <CheckCheck className="h-3 w-3" aria-hidden="true" />
                        Mark all read
                      </button>
                      <button
                        type="button"
                        onClick={clearNotifications}
                        disabled={notifications.length === 0}
                        className="inline-flex items-center gap-1 rounded-none border border-[#E2E8F0] bg-white px-2 py-1 text-[10px] font-bold text-slate-600 transition hover:border-red-300 hover:text-red-700 disabled:opacity-40"
                        title="Clear notification feed"
                      >
                        <Trash2 className="h-3 w-3" aria-hidden="true" />
                        Clear
                      </button>
                    </div>
                  </div>

                  {notifications.length === 0 ? (
                    <div className="px-5 py-8 text-center">
                      <span className="mx-auto flex h-10 w-10 items-center justify-center rounded-2xl bg-slate-100 text-slate-500">
                        <Bell className="h-[18px] w-[18px]" aria-hidden="true" />
                      </span>
                      <p className="mt-2.5 text-[12.5px] font-extrabold text-[#0F172A]">No live notifications yet</p>
                      <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
                        New bank bids, UDINs, registry stamps, messages and consent changes will appear here in real time.
                      </p>
                    </div>
                  ) : (
                    <div className="max-h-[420px] divide-y divide-slate-100 overflow-y-auto">
                      {notifications.map((item) => (
                        <div
                          key={item.id}
                          className={cn(
                            'flex items-start gap-2.5 px-4 py-3 transition',
                            item.read ? 'bg-white hover:bg-slate-50' : 'bg-emerald-50/45 hover:bg-emerald-50/70',
                          )}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              markNotificationRead(item.id);
                              if (item.page) navigate(item.page);
                              setBellOpen(false);
                            }}
                            className="flex min-w-0 flex-1 items-start gap-2.5 text-left"
                          >
                            <span className={cn('mt-1.5 h-2 w-2 shrink-0 rounded-full', notificationTone[item.tone])} aria-hidden="true" />
                            <span className="min-w-0">
                              <span className="block text-[12px] font-extrabold leading-snug text-[#0F172A]">{item.title}</span>
                              <span className="mt-0.5 block text-[11px] leading-relaxed text-slate-600">{item.detail}</span>
                              <span className="mt-1 block text-[10px] font-semibold text-slate-400">
                                {relativeTime(item.createdAt, new Date())}
                                {item.page ? ' · Tap to open' : ''}
                              </span>
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => dismissNotification(item.id)}
                            aria-label="Dismiss notification"
                            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white hover:text-navy-900"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => void handleRefresh()}
              disabled={refreshing}
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-none border border-slate-200 bg-white text-slate-600 shadow-sm transition hover:border-cyan-400/60 hover:text-navy-900 disabled:opacity-60"
              aria-label="Refresh data from Supabase"
              title="Refresh data from Supabase"
            >
              <RefreshCw className={cn('h-[17px] w-[17px]', refreshing && 'animate-spin')} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={openSettings}
              className="relative inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-none border border-slate-200 bg-white text-slate-600 shadow-sm transition hover:border-cyan-400/60 hover:text-navy-900"
              aria-label="Open settings"
              title="Settings"
            >
              <Settings className="h-[18px] w-[18px]" aria-hidden="true" />
              {settings.fireworksApiKey && (
                <span
                  className="absolute right-2 top-2 h-2 w-2 rounded-full bg-emerald-500 ring-2 ring-white"
                  title="Fireworks Nexus Live enabled with saved key"
                />
              )}
            </button>
          </div>
        </div>

        {/* Row 2: role context + business selectors */}
        <div className="border-t border-slate-100 bg-slate-50/70">
          <div className="flex flex-col gap-2 px-4 py-2 sm:px-6 xl:flex-row xl:items-center xl:justify-between xl:gap-4 lg:px-8">
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-none border border-white/15 shadow-sm', roleMeta.iconTile)}>
                <ActiveRoleIcon className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[11.5px] font-extrabold text-[#0F172A]">
                  <span className={roleMeta.headerText}>{roleLabel}</span>
                  <span className="font-semibold text-slate-500">
                    {' '}
                    · {appUser.full_name || 'Workspace User'}
                    {appUser.credential_id ? ` · ${appUser.credential_id}` : ''}
                  </span>
                </p>
                <p className="truncate text-[10.5px] font-medium text-slate-500">
                  {appUser.email}
                  {appUser.org_name ? ` · ${appUser.org_name}` : ''}
                  {appUser.dmail_handle ? ` · DMail ${appUser.dmail_handle}` : ''}
                </p>
              </div>
              <span className="hidden shrink-0 items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-[10px] font-extrabold text-navy-800 ring-1 ring-inset ring-slate-200 2xl:inline-flex">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                {role === 'sme'
                  ? 'Full vault control'
                  : role === 'ca'
                    ? 'Assigned CA files only'
                    : role === 'lender'
                      ? 'Consent-gated BRE access'
                      : 'Registry verification'}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2 xl:shrink-0 xl:flex-nowrap">
              {role === 'sme' && clients.length > 0 && (
                <>
                  {clients.length > 1 ? (
                    <SelectShell>
                      <label className="sr-only" htmlFor="borrower-select">
                        Active business locker
                      </label>
                      <select
                        id="borrower-select"
                        value={state.activeProfileId}
                        onChange={(event) => switchProfile(event.target.value as ProfileId)}
                        className="h-9 max-w-[230px] appearance-none rounded-none border border-slate-200 bg-white pl-3 pr-8 text-[11.5px] font-bold text-navy-950 shadow-sm transition hover:border-emerald-400/50 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                      >
                        {clients.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.name} · {item.gstin}
                          </option>
                        ))}
                      </select>
                    </SelectShell>
                  ) : (
                    <span className="inline-flex h-9 max-w-[280px] items-center gap-1.5 rounded-none border border-slate-200 bg-white px-3 text-[11.5px] font-bold text-navy-950 shadow-sm">
                      <Briefcase className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                      <span className="truncate">{profile.name}</span>
                      <span className="hidden font-mono text-[10px] font-semibold text-slate-400 sm:inline">· {profile.gstin}</span>
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => setAddBusinessOpen(true)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-none border border-emerald-300 bg-emerald-50 px-3 text-[11.5px] font-extrabold text-emerald-800 shadow-sm transition hover:border-emerald-400 hover:bg-emerald-100 hover:shadow-[0_0_18px_-8px_rgba(0,255,157,0.65)]"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Add Business
                  </button>
                  <button
                    type="button"
                    onClick={() => setAssignCaOpen(true)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-none border border-slate-200 bg-white px-3 text-[11.5px] font-bold text-navy-900 shadow-sm transition hover:border-cyan-400/50 hover:bg-slate-50"
                    title={profile.ca.email && /@/.test(profile.ca.email) ? `Assigned CA: ${profile.ca.email}` : 'Assign a CA email'}
                  >
                    <UserCog className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                    {profile.ca.email && /@/.test(profile.ca.email) ? 'Change CA Email' : 'Assign CA Email'}
                  </button>
                </>
              )}

              {(role === 'ca' || role === 'lender') && clients.length > 0 && (
                <>
                  {clients.length > 1 ? (
                    <SelectShell>
                      <label className="sr-only" htmlFor="borrower-select">
                        {role === 'ca' ? 'Active SME client' : 'Active consented borrower'}
                      </label>
                      <select
                        id="borrower-select"
                        value={state.activeProfileId}
                        onChange={(event) => switchProfile(event.target.value as ProfileId)}
                        className="h-9 max-w-[240px] appearance-none rounded-none border border-slate-200 bg-white pl-3 pr-8 text-[11.5px] font-bold text-navy-950 shadow-sm transition hover:border-emerald-400/50 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                      >
                        {clients.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.name} · {item.gstin || 'GSTIN pending'}
                          </option>
                        ))}
                      </select>
                    </SelectShell>
                  ) : (
                    <span className="inline-flex h-9 max-w-[280px] items-center gap-1.5 rounded-none border border-slate-200 bg-white px-3 text-[11.5px] font-bold text-navy-950 shadow-sm">
                      <Briefcase className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                      <span className="truncate">{profile.name}</span>
                      <span className="hidden font-mono text-[10px] font-semibold text-slate-400 sm:inline">· {profile.gstin || 'GSTIN pending'}</span>
                    </span>
                  )}
                  {role === 'lender' && (
                    <span className="inline-flex h-9 max-w-[240px] items-center gap-1.5 rounded-none border border-cyan-500/25 bg-cyan-50/60 px-3 text-[11.5px] font-bold text-navy-950 shadow-sm">
                      <Landmark className="h-3.5 w-3.5 shrink-0 text-navy-600" aria-hidden="true" />
                      <span className="truncate">{appUser.org_name || activeLender.name}</span>
                      <span className="hidden font-mono text-[10px] font-semibold text-slate-500 xl:inline">
                        · {appUser.credential_id || appUser.email}
                      </span>
                    </span>
                  )}
                </>
              )}

              {role === 'verifier' && (
                <span className="inline-flex h-9 max-w-[300px] items-center gap-1.5 rounded-none border border-emerald-300/60 bg-emerald-50/60 px-3 text-[11.5px] font-bold text-emerald-950 shadow-sm">
                  <BadgeCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                  <span className="truncate">{appUser.org_name || 'Government / Registry Verifier'}</span>
                  <span className="hidden font-mono text-[10px] font-semibold text-emerald-700/80 xl:inline">
                    · {appUser.credential_id || appUser.email}
                  </span>
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="sr-only" aria-live="polite">
          Active workspace: {roleLabel}. Signed in as {appUser.email}. Viewing {profile.name}. Readiness score {analytics.score.total} out of 100.
        </div>
      </header>
      <AddBusinessModal open={addBusinessOpen} onClose={() => setAddBusinessOpen(false)} />
      <AssignCaModal open={assignCaOpen} onClose={() => setAssignCaOpen(false)} />
    </>
  );
}

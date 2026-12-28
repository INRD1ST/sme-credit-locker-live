// @refresh reset
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { Session } from '@supabase/supabase-js';
import { Loader2, ShieldCheck } from 'lucide-react';
import { BomMark } from '../components/BomMark';
import {
  CA_MEMBERSHIP_NO,
  CONSENT_SCOPES,
  DOC_CATEGORIES,
  OFFLINE_COLLATERAL_CATEGORIES,
  REGISTRY_DOC_CATEGORIES,
  SESSION_KEY,
  SETTINGS_KEY,
  STATE_VERSION,
  getLender,
  getScope,
} from '../data/catalog';
import { COVER_TYPE_SHORT } from '../data/insurance';
import { ROLE_HOME_PAGE, isPageAllowed } from '../data/roles';
import {
  buildAnonymizedAuctionMetrics,
  effectiveAllInCostPct,
  encodeBidNotes,
  generateAnonymousCode,
} from '../lib/auction';
import { buildBankCertificate, generateSimulatedUdin, getBankCertificateDefinition } from '../lib/ca';
import { buildBlankBusinessProfile, type BlankBusinessInput } from '../lib/blankProfile';
import { resolveCmaState } from '../lib/cma';
import {
  MAX_LENDER_HAIRCUT_PCT,
  MIN_LENDER_HAIRCUT_PCT,
  evaluateCashCompliance,
} from '../lib/cashBridge';
import { buildPolicyFromPlan } from '../lib/insurance';
import { buildPassportSnapshot, generatePassportCode, maskGstin } from '../lib/passport';
import { getRejectionOption } from '../lib/registry';
import type { VoiceVaultPreview } from '../lib/voiceVault';
import { createPaymentReceipt, type CaBrief, type PaymentReceipt } from '../lib/compliance';
import { randomHex, sha256Hex, stableStringify } from '../lib/crypto';
import { computeAnalytics } from '../lib/finance';
import { checkAnalyzeProxy } from '../lib/fireworks';
import { formatLakhs, getPeriodLabels, makeId, round2 } from '../lib/format';
import { supabase } from '../lib/supabase';
import {
  awardLoanRfqRows,
  cancelLoanRfqRow,
  deleteDocumentRowsByIds,
  ensureProfileRow,
  fetchOwnerEmailForLocker,
  fetchOwnerLoanRfqs,
  insertConsentRow,
  insertDocumentRow,
  insertInsurancePlanRow,
  insertLenderBidRow,
  insertLoanRfqRow,
  insertLockerRow,
  insertMessageRow,
  loadAppData,
  logChainEvent,
  mapConsentRow,
  mapDocumentRow,
  mapPlanRow,
  persistDocumentSummaryMeta,
  revokeConsentRow,
  revokeCreditPassportRow,
  saveLockerVault,
  stripProfileForVault,
  updateAssignedCaEmailRow,
  updateDocumentGovStatus,
  updateInsurancePlanPublished,
  updateLockerColumns,
  uploadDocumentToStorage,
  upsertCreditPassportRow,
  type AppDataBundle,
  type DbProfile,
  type DbRole,
  type DocumentBucketCategory,
  type NewInsurancePlanInput,
} from '../lib/supabaseStore';
import type {
  AppNotification,
  AppSettings,
  AppState,
  AssetLiabilityItem,
  AuditAction,
  AuditActor,
  AuditEvent,
  BankAccount,
  BankStatementSummary,
  BreDecisionType,
  BreSanctionDecision,
  CaBankCertificate,
  CaBankCertificateType,
  CaCertification,
  CashBridgeBuckets,
  CashBridgeFile,
  CashComplianceEntry,
  CashEntryType,
  CersaiStepId,
  ChainEvent,
  CmaCertification,
  CmaState,
  CmaYearSnapshot,
  ClarificationCategory,
  ClarificationRequest,
  ClarificationSource,
  ConsentGrant,
  ConsentScopeId,
  ContactActivity,
  ContactChannel,
  CreditPassport,
  Financials,
  GstJsonSummary,
  InsurancePlan,
  InsurancePolicy,
  InsuranceRequirement,
  ItrJsonSummary,
  LenderBid,
  LoanRfq,
  PageId,
  PaymentMode,
  Profile,
  ProfileId,
  RegistryRejectionCode,
  Role,
  StatutoryChecklistId,
  StockStatement,
  ToastItem,
  VaultDocument,
} from '../types';
import { AuthScreen } from '../components/RoleLoginScreen';

export interface AuditInput {
  actor: AuditActor;
  action: AuditAction;
  detail: string;
  lenderId?: string;
  token?: string;
}

export interface CreateConsentInput {
  lenderName: string;
  lenderEmail: string;
  scopes: ConsentScopeId[];
  validityDays: number;
}

export interface FinancialUpdateMeta {
  action: 'data_imported' | 'financials_updated';
  detail: string;
}

export interface ContactMessageInput {
  channel: ContactChannel;
  recipientName: string;
  recipientEmail: string;
  organization: string;
  subject: string;
  body: string;
}

export type CreateBusinessInput = Omit<BlankBusinessInput, 'id' | 'now'> & {
  assignedCaEmail?: string;
};

export interface RaiseClarificationInput {
  source: ClarificationSource;
  category: ClarificationCategory;
  subject: string;
  detail: string;
}

export interface RecordBreDecisionInput {
  decision: BreDecisionType;
  amountLakhs?: number;
  notes: string;
  querySubject?: string;
  queryDetail?: string;
}

export interface CashBridgeUpdateInput {
  buckets?: Partial<CashBridgeBuckets>;
  lenderHaircutPct?: number;
}

export interface PublishLoanRfqInput {
  facilityType: string;
  requestedAmountLakhs: number;
  tenureMonths: number;
  sector: string;
}

export interface SubmitLenderBidInput {
  rfqId: string;
  offeredAmountLakhs: number;
  roiPct: number;
  processingFeePct: number;
  marginPct: number;
  sanctionDays: number;
  collateralRequired: boolean;
  insuranceCover: string;
  remarks: string;
}

export interface CashEntryInput {
  type: CashEntryType;
  date: string;
  party: string;
  amountRupees: number;
  note?: string;
}

interface AppContextValue {
  state: AppState;
  profile: Profile;
  analytics: ReturnType<typeof computeAnalytics>;
  now: Date;
  role: Role;
  dbRole: DbRole;
  appUser: DbProfile;
  page: PageId;
  settings: AppSettings;
  sidebarOpen: boolean;
  settingsOpen: boolean;
  exportOpen: boolean;
  consentComposerOpen: boolean;
  consentPrefillLender: string | null;
  proxyAvailable: boolean;
  toasts: ToastItem[];
  notifications: AppNotification[];
  unreadNotificationCount: number;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  dismissNotification: (id: string) => void;
  clearNotifications: () => void;
  navigate: (page: PageId) => void;
  signOut: () => Promise<void>;
  refreshData: () => Promise<void>;
  createBusiness: (input: CreateBusinessInput) => Promise<Profile>;
  assignCaEmail: (lockerId: string, email: string) => Promise<void>;
  switchProfile: (profileId: ProfileId) => void;
  setSidebarOpen: (open: boolean) => void;
  openSettings: () => void;
  closeSettings: () => void;
  openExport: () => void;
  closeExport: () => void;
  openConsentComposer: (lenderId?: string) => void;
  closeConsentComposer: () => void;
  saveSettings: (apiKey: string, remember: boolean) => void;
  clearApiKey: () => void;
  addUploadedDocument: (doc: VaultDocument, file: File) => Promise<void>;
  upsertFetchedDocuments: (docs: VaultDocument[], detail: string) => Promise<void>;
  applyFinancials: (patch: Partial<Financials>, meta: FinancialUpdateMeta) => void;
  applyItrJson: (
    summary: ItrJsonSummary,
    doc: VaultDocument,
    patch: Partial<Financials>,
    file: File,
  ) => Promise<void>;
  applyGstJson: (
    summary: GstJsonSummary,
    doc: VaultDocument,
    patch: Partial<Financials>,
    file: File,
  ) => Promise<void>;
  applyBankStatement: (
    summary: BankStatementSummary,
    doc: VaultDocument,
    patch: Partial<Financials>,
    file: File,
  ) => Promise<void>;
  updateCmaSnapshots: (
    profileId: ProfileId,
    snapshots: [CmaYearSnapshot, CmaYearSnapshot, CmaYearSnapshot],
  ) => Promise<void>;
  certifyCma: (profileId: ProfileId) => Promise<CmaCertification>;
  updateAssetLiability: (items: AssetLiabilityItem[]) => void;
  applyVoiceVaultProposal: (preview: VoiceVaultPreview, transcript: string) => Promise<void>;
  generateCreditPassport: () => Promise<CreditPassport>;
  revokeCreditPassport: (passportId: string) => Promise<CreditPassport>;
  updateStockStatement: (statement: StockStatement) => void;
  updateInsuranceRequirement: (
    patch: Partial<Pick<InsuranceRequirement, 'coverType' | 'hypothecationBankName' | 'addons' | 'loanFacility'>>,
  ) => Promise<void>;
  activateInsurancePlan: (plan: InsurancePlan, sumInsuredLakhs: number) => Promise<InsurancePolicy>;
  saveUploadedInsurancePolicy: (policy: InsurancePolicy, doc: VaultDocument, file: File) => Promise<void>;
  toggleInsurancePlanPublished: (planId: string, published: boolean) => Promise<void>;
  addInsurancePlan: (input: NewInsurancePlanInput) => Promise<InsurancePlan>;
  sendContactMessage: (input: ContactMessageInput) => Promise<ContactActivity>;
  updateCashBridge: (profileId: ProfileId, patch: CashBridgeUpdateInput) => void;
  attestCashBridge: (profileId: ProfileId, attested: boolean) => Promise<void>;
  saveCashBookFile: (profileId: ProfileId, file: CashBridgeFile, rawFile: File) => Promise<void>;
  addCashComplianceEntry: (profileId: ProfileId, input: CashEntryInput) => Promise<CashComplianceEntry>;
  removeCashComplianceEntry: (profileId: ProfileId, entryId: string) => Promise<void>;
  raiseClarification: (profileId: ProfileId, input: RaiseClarificationInput) => Promise<ClarificationRequest>;
  resolveClarification: (profileId: ProfileId, clarificationId: string) => Promise<void>;
  certifyFinancials: (profileId: ProfileId) => Promise<CaCertification>;
  certifyBankCertificate: (profileId: ProfileId, type: CaBankCertificateType) => Promise<CaBankCertificate>;
  toggleStatutoryChecklist: (profileId: ProfileId, itemId: StatutoryChecklistId, done: boolean) => Promise<void>;
  recordBreDecision: (profileId: ProfileId, input: RecordBreDecisionInput) => Promise<BreSanctionDecision>;
  updateCersaiReadiness: (profileId: ProfileId, step: CersaiStepId, value: boolean) => Promise<void>;
  stampRegistryVerification: (profileId: ProfileId, docId: string) => Promise<{ registryRef: string; stampHash: string } | null>;
  rejectRegistryVerification: (
    profileId: ProfileId,
    docId: string,
    code: RegistryRejectionCode,
    note?: string,
  ) => Promise<void>;
  updateBusinessProfile: (
    patch: Partial<
      Pick<Profile, 'gstin' | 'pan' | 'addressLine' | 'city' | 'state' | 'pincode' | 'udyam' | 'cin' | 'entityType' | 'geoTag'>
    >,
  ) => void;
  saveGeoTag: (input: {
    latitude: number;
    longitude: number;
    displayName?: string;
    district?: string;
    city?: string;
    state?: string;
    postcode?: string;
    country?: string;
    source: 'live' | 'offline';
    target?: 'business' | 'collateral';
  }) => Promise<void>;
  linkBankAccounts: (accounts: BankAccount[], detail: string) => Promise<void>;
  syncAA: () => Promise<void>;
  createConsent: (input: CreateConsentInput) => Promise<ConsentGrant>;
  revokeConsent: (consentId: string) => Promise<void>;
  publishLoanRfq: (input: PublishLoanRfqInput) => Promise<LoanRfq>;
  awardLoanAuction: (rfq: LoanRfq, winningBid: LenderBid, allBids: LenderBid[]) => Promise<ConsentGrant>;
  cancelLoanRfq: (rfq: LoanRfq) => Promise<LoanRfq>;
  submitLenderBid: (input: SubmitLenderBidInput) => Promise<LenderBid>;
  refreshAndOpenLocker: (preferredLockerId?: string) => Promise<{ openedId: string | null; newLockerIds: string[] }>;
  payFiling: (filingId: string, mode: PaymentMode) => Promise<PaymentReceipt | null>;
  sendCaBrief: (brief: CaBrief) => void;
  logAuditEvent: (input: AuditInput) => Promise<void>;
  toast: (message: string, tone?: ToastItem['tone']) => void;
  dismissToast: (id: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

function dbRoleToRole(role: DbRole): Role {
  if (role === 'ca') return 'ca';
  if (role === 'bank') return 'lender';
  if (role === 'gov') return 'verifier';
  return 'sme';
}

function BootSplash({ label = 'Verifying vault & computing SHA-256 fingerprints…' }: { label?: string }) {
  return (
    <div className="hero-grid flex min-h-screen items-center justify-center bg-[#060913] px-6">
      <div className="tech-corner-bracket relative flex w-full max-w-md flex-col items-center rounded-none border border-emerald-500/25 bg-[#0b1220]/90 px-6 py-8 text-center backdrop-blur-md">
        <BomMark size={88} className="drop-shadow-[0_0_28px_rgba(0,255,157,0.45)]" />
        <h1 className="mt-5 text-2xl font-extrabold tracking-tight text-white">SME Credit Locker</h1>
        <p className="mt-1 font-mono text-[9.5px] font-bold uppercase tracking-[0.22em] text-emerald-300">
          BOM PROTOCOL · CREDIT VAULT
        </p>
        <p className="mt-1.5 text-sm font-medium text-slate-300">Business Credit Vault · Consent-first Lender Data Room</p>
        <div className="mt-6 inline-flex items-center gap-2 rounded-none border border-emerald-400/25 bg-emerald-400/10 px-4 py-2 text-xs font-semibold text-emerald-100">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-400" aria-hidden="true" />
          {label}
        </div>
      </div>
    </div>
  );
}

function loadSettings(): AppSettings {
  try {
    const rawSettings = localStorage.getItem(SETTINGS_KEY);
    if (rawSettings) {
      const parsed = JSON.parse(rawSettings) as Partial<AppSettings>;
      if (parsed.rememberKey === false) {
        const sessionKey = sessionStorage.getItem(SESSION_KEY) ?? '';
        return { fireworksApiKey: sessionKey, rememberKey: false };
      }
      return {
        fireworksApiKey: typeof parsed.fireworksApiKey === 'string' ? parsed.fireworksApiKey : '',
        rememberKey: true,
      };
    }
    const sessionKey = sessionStorage.getItem(SESSION_KEY);
    if (sessionKey) return { fireworksApiKey: sessionKey, rememberKey: false };
  } catch {
    // storage unavailable
  }
  return { fireworksApiKey: '', rememberKey: true };
}

function buildPlaceholderProfile(appUser: DbProfile): Profile {
  const now = new Date();
  const role = appUser.role;
  const displayName =
    role === 'ca'
      ? appUser.org_name || appUser.full_name || 'Chartered Accountant'
      : role === 'bank'
        ? appUser.org_name || 'Bank / NBFC Partner'
        : 'No locker selected';
  const base = buildBlankBusinessProfile({
    id: `placeholder_${appUser.id}`,
    name: displayName,
    gstin: '',
    pan: '',
    entityType: '—',
    pincode: '',
    city: '—',
    state: '—',
    addressLine: '',
    ifsc: '',
    bankName: '',
    branch: '',
    now,
  });
  if (role === 'ca') {
    return {
      ...base,
      ca: {
        name: appUser.full_name || 'Chartered Accountant',
        firm: appUser.org_name || 'Chartered Accountant',
        email: appUser.email || '',
        phone: '',
      },
    };
  }
  return {
    ...base,
    ca: { name: 'CA not assigned', firm: '—', email: '', phone: '' },
  };
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [appUser, setAppUser] = useState<DbProfile | null>(null);
  const [bundle, setBundle] = useState<AppDataBundle | null>(null);
  const [bootError, setBootError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [retryTick, setRetryTick] = useState(0);

  useEffect(() => {
    let mounted = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setSession(data.session ?? null);
      setAuthReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession ?? null);
    });
    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  const userId = session?.user?.id ?? null;

  useEffect(() => {
    const user = session?.user;
    if (!userId || !user) {
      setAppUser(null);
      setBundle(null);
      setBootError(null);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setBootError(null);
    void (async () => {
      try {
        const profile = await ensureProfileRow(user);
        if (cancelled) return;
        const data = await loadAppData(profile);
        if (cancelled) return;
        setAppUser(profile);
        setBundle(data);
      } catch (error) {
        if (!cancelled) {
          setBootError(error instanceof Error ? error.message : 'Could not load your workspace.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // Only re-run when the authenticated user changes or the user explicitly retries.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, retryTick]);

  if (!authReady) return <BootSplash label="Checking your secure session…" />;
  if (!session) return <AuthScreen />;
  if (bootError && !appUser) {
    return (
      <div className="hero-grid flex min-h-screen items-center justify-center bg-navy-950 px-6">
        <div className="tech-corner-bracket relative w-full max-w-md rounded-none border border-emerald-500/25 bg-white p-6 text-center shadow-modal">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-red-50 text-red-600">
            <ShieldCheck className="h-6 w-6" aria-hidden="true" />
          </span>
          <h1 className="mt-4 text-[18px] font-extrabold tracking-tight text-navy-950">Could not load your workspace</h1>
          <p className="mt-2 text-[12.5px] leading-relaxed text-slate-600">{bootError}</p>
          <div className="mt-5 flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={() => setRetryTick((tick) => tick + 1)}
              className="flex-1 rounded-xl bg-navy-900 px-4 py-2.5 text-[12.5px] font-bold text-white transition hover:bg-navy-800"
            >
              Retry
            </button>
            <button
              type="button"
              onClick={() => void supabase.auth.signOut()}
              className="flex-1 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-[12.5px] font-bold text-navy-900 transition hover:bg-slate-50"
            >
              Sign out
            </button>
          </div>
        </div>
      </div>
    );
  }
  if (loading && !appUser) return <BootSplash label="Loading your Supabase workspace…" />;
  if (!appUser || !bundle) return <BootSplash label="Loading your Supabase workspace…" />;

  return (
    <LoadedAppProvider appUser={appUser} bundle={bundle}>
      {children}
    </LoadedAppProvider>
  );
}

function LoadedAppProvider({
  appUser,
  bundle,
  children,
}: {
  appUser: DbProfile;
  bundle: AppDataBundle;
  children: ReactNode;
}) {
  const role = dbRoleToRole(appUser.role);
  const dbRole = appUser.role;
  const [state, setState] = useState<AppState>(() => ({
    version: STATE_VERSION,
    activeProfileId: bundle.activeProfileId,
    profiles: bundle.profiles,
    activeLenderId: bundle.activeLenderId,
    publishedInsurancePlans: bundle.publishedInsurancePlans,
    insurancePlans: bundle.insurancePlans,
    chainEvents: bundle.chainEvents,
  }));
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [now, setNow] = useState<Date>(() => new Date());
  const [page, setPage] = useState<PageId>(ROLE_HOME_PAGE[role]);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [consentComposerOpen, setConsentComposerOpen] = useState(false);
  const [consentPrefillLender, setConsentPrefillLender] = useState<string | null>(null);
  const [proxyAvailable, setProxyAvailable] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const recentNoticeRef = useRef<Map<string, number>>(new Map());

  const stateRef = useRef(state);
  stateRef.current = state;
  const saveTimers = useRef<Map<string, number>>(new Map());
  const saveWarned = useRef(false);

  const placeholder = useMemo(() => buildPlaceholderProfile(appUser), [appUser]);
  const profile = state.profiles?.[state.activeProfileId] ?? state.profiles[state.activeProfileId] ?? placeholder;
  const analytics = useMemo(() => computeAnalytics(profile, now), [profile, now]);

  /* ----------------------------- clock ----------------------------- */
  useEffect(() => {
    const tick = () => setNow(new Date());
    const interval = window.setInterval(tick, 30_000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') tick();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  /* -------------------- Vercel Fireworks proxy probe ---------------- */
  useEffect(() => {
    let cancelled = false;
    void checkAnalyzeProxy().then((status) => {
      if (!cancelled) setProxyAvailable(status.available);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  /* --------------------------- toasts ------------------------------ */
  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const toast = useCallback((message: string, tone: ToastItem['tone'] = 'success') => {
    const id = makeId('toast');
    setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 5200);
  }, []);

  /* ------------------------ live notifications --------------------- */
  const pushNotification = useCallback(
    (input: {
      title: string;
      detail: string;
      tone?: AppNotification['tone'];
      page?: PageId;
      toastMessage?: string;
      silent?: boolean;
      source?: AppNotification['source'];
    }) => {
      const nowMs = Date.now();
      const signature = `${input.title}|${input.detail}`;
      const lastSeen = recentNoticeRef.current.get(signature);
      if (lastSeen && nowMs - lastSeen < 5000) return;
      recentNoticeRef.current.set(signature, nowMs);
      if (recentNoticeRef.current.size > 80) {
        recentNoticeRef.current.forEach((timestamp, key) => {
          if (nowMs - timestamp > 30000) recentNoticeRef.current.delete(key);
        });
      }
      const item: AppNotification = {
        id: makeId('notif'),
        title: input.title,
        detail: input.detail,
        tone: input.tone ?? 'info',
        createdAt: new Date(nowMs).toISOString(),
        read: false,
        page: input.page,
        source: input.source ?? 'realtime',
      };
      setNotifications((prev) => [item, ...prev].slice(0, 50));
      if (!input.silent) {
        toast(input.toastMessage ?? `${input.title} — ${input.detail}`, input.tone ?? 'info');
      }
    },
    [toast],
  );

  const markNotificationRead = useCallback((id: string) => {
    setNotifications((prev) => prev.map((item) => (item.id === id ? { ...item, read: true } : item)));
  }, []);

  const markAllNotificationsRead = useCallback(() => {
    setNotifications((prev) => prev.map((item) => ({ ...item, read: true })));
  }, []);

  const dismissNotification = useCallback((id: string) => {
    setNotifications((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const clearNotifications = useCallback(() => {
    setNotifications([]);
  }, []);

  const unreadNotificationCount = useMemo(
    () => notifications.reduce((total, item) => total + (item.read ? 0 : 1), 0),
    [notifications],
  );

  /* ---------------------- Supabase persistence --------------------- */
  const performVaultSave = useCallback(
    async (lockerId: string, profileToSave: Profile) => {
      if (role === 'verifier') return;
      try {
        await saveLockerVault(lockerId, profileToSave);
        saveWarned.current = false;
      } catch (error) {
        console.warn('[vault] save failed', error);
        if (!saveWarned.current) {
          saveWarned.current = true;
          toast('Could not save changes to Supabase. Check your connection and permissions.', 'warning');
        }
      }
    },
    [role, toast],
  );

  const scheduleVaultSave = useCallback(
    (lockerId: string, profileToSave: Profile) => {
      if (role === 'verifier') return;
      const timers = saveTimers.current;
      const existing = timers.get(lockerId);
      if (existing) window.clearTimeout(existing);
      const timer = window.setTimeout(() => {
        timers.delete(lockerId);
        const latest = stateRef.current.profiles[lockerId] ?? profileToSave;
        void performVaultSave(lockerId, latest);
      }, 300);
      timers.set(lockerId, timer);
    },
    [role, performVaultSave],
  );

  const persistVaultNow = useCallback(
    async (lockerId: string) => {
      if (role === 'verifier') return;
      const existing = saveTimers.current.get(lockerId);
      if (existing) {
        window.clearTimeout(existing);
        saveTimers.current.delete(lockerId);
      }
      const latest = stateRef.current.profiles[lockerId];
      if (latest) await performVaultSave(lockerId, latest);
    },
    [role, performVaultSave],
  );

  const updateProfile = useCallback(
    (profileId: ProfileId, updater: (current: Profile) => Profile) => {
      const prev = stateRef.current;
      const current = prev.profiles[profileId];
      if (!current) return;
      const next = updater(current);
      const nextState: AppState = {
        ...prev,
        profiles: { ...prev.profiles, [profileId]: next },
      };
      stateRef.current = nextState;
      setState(nextState);
      scheduleVaultSave(profileId, next);
    },
    [scheduleVaultSave],
  );

  const appendAudit = useCallback(
    async (profileId: ProfileId, input: AuditInput) => {
      if (!stateRef.current.profiles[profileId]) return;
      const timestamp = new Date().toISOString();
      const token =
        input.token ??
        (await sha256Hex(
          stableStringify({
            detail: input.detail,
            action: input.action,
            actor: input.actor,
            timestamp,
            nonce: randomHex(10),
          }),
        ));
      const event: AuditEvent = {
        id: makeId('aud'),
        timestamp,
        actor: input.actor,
        action: input.action,
        detail: input.detail,
        lenderId: input.lenderId,
        token,
      };
      updateProfile(profileId, (current) => ({
        ...current,
        auditLog: [...current.auditLog, event],
      }));
    },
    [updateProfile],
  );

  const logAuditEvent = useCallback(
    async (input: AuditInput) => {
      await appendAudit(stateRef.current.activeProfileId, input);
    },
    [appendAudit],
  );

  const appendChainEvent = useCallback(
    async (
      lockerId: string,
      eventType: string,
      payload: Record<string, unknown>,
      metadata: Record<string, unknown> = {},
    ): Promise<ChainEvent | null> => {
      const event = await logChainEvent(lockerId, appUser.id, appUser.role, eventType, payload, {
        actorName: appUser.full_name ?? '',
        actorOrg: appUser.org_name ?? '',
        ...metadata,
      });
      if (event) {
        const prev = stateRef.current;
        const list = prev.chainEvents?.[lockerId] ?? [];
        const nextState: AppState = {
          ...prev,
          chainEvents: { ...(prev.chainEvents ?? {}), [lockerId]: [...list, event] },
        };
        stateRef.current = nextState;
        setState(nextState);
      }
      return event;
    },
    [appUser],
  );

  /* --------------------------- navigation -------------------------- */
  const navigate = useCallback(
    (nextPage: PageId) => {
      setSidebarOpen(false);
      if (nextPage !== 'consents') {
        setConsentComposerOpen(false);
        setConsentPrefillLender(null);
      }
      if (!isPageAllowed(role, nextPage)) {
        setPage(ROLE_HOME_PAGE[role]);
        return;
      }
      setPage(nextPage);
    },
    [role],
  );

  const switchProfile = useCallback(
    (profileId: ProfileId) => {
      if (profileId === stateRef.current.activeProfileId) return;
      const nextProfile = stateRef.current.profiles[profileId];
      if (!nextProfile) return;
      const nextState = { ...stateRef.current, activeProfileId: profileId };
      stateRef.current = nextState;
      setState(nextState);
      setConsentComposerOpen(false);
      setConsentPrefillLender(null);
      toast(`Switched to ${nextProfile.name}.`, 'info');
    },
    [toast],
  );

  const applyWorkspaceBundle = useCallback(
    (data: AppDataBundle) => {
      const prev = stateRef.current;
      const nextActive = data.profiles[prev.activeProfileId] ? prev.activeProfileId : data.activeProfileId;
      const nextState: AppState = {
        ...prev,
        profiles: data.profiles,
        activeProfileId: nextActive,
        activeLenderId: role === 'lender' ? data.activeLenderId : prev.activeLenderId,
        insurancePlans: data.insurancePlans,
        publishedInsurancePlans: data.publishedInsurancePlans,
        chainEvents: data.chainEvents,
      };
      stateRef.current = nextState;
      setState(nextState);
    },
    [role],
  );

  const syncWorkspaceSilently = useCallback(async () => {
    try {
      const data = await loadAppData(appUser);
      applyWorkspaceBundle(data);
    } catch (error) {
      console.warn('[realtime] workspace sync failed', error);
    }
  }, [appUser, applyWorkspaceBundle]);

  const refreshData = useCallback(async () => {
    try {
      const data = await loadAppData(appUser);
      applyWorkspaceBundle(data);
      toast('Workspace refreshed from Supabase.', 'info');
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Could not refresh data.', 'error');
    }
  }, [appUser, applyWorkspaceBundle, toast]);

  /* ---------------- Supabase Realtime sync & live alerts ----------------
   * Subscribes to postgres_changes on the auction, locker, consent, message,
   * audit-chain and assigned-CA tables. A single channel is cleaned up on
   * unmount / sign-out, and RLS scopes every payload to the signed-in user.
   * -------------------------------------------------------------------- */
  useEffect(() => {
    let disposed = false;
    let syncTimer: number | null = null;
    const myId = appUser.id;
    const myEmail = (appUser.email ?? '').toLowerCase();

    const scheduleSync = () => {
      if (syncTimer !== null) window.clearTimeout(syncTimer);
      syncTimer = window.setTimeout(() => {
        syncTimer = null;
        if (!disposed) void syncWorkspaceSilently();
      }, 450);
    };

    const text = (obj: Record<string, unknown>, key: string): string => {
      const value = obj[key];
      if (typeof value === 'string') return value;
      if (value === null || value === undefined) return '';
      return String(value);
    };
    const numeric = (obj: Record<string, unknown>, key: string): number => {
      const value = Number(obj[key]);
      return Number.isFinite(value) ? value : 0;
    };

    const handlePayload = (table: string, payload: unknown) => {
      if (disposed) return;
      const event = payload as { eventType?: string; new?: Record<string, unknown>; old?: Record<string, unknown> };
      const eventType = String(event.eventType ?? '').toUpperCase();
      const nw = event.new ?? {};
      const old = event.old ?? {};

      if (table === 'lender_bids') {
        if (eventType === 'INSERT' && role === 'sme') {
          const rfqId = text(nw, 'rfq_id');
          const lenderName = text(nw, 'lender_name') || 'Bank partner';
          const offered = numeric(nw, 'offered_amount_lakhs');
          const roi = numeric(nw, 'roi_pct');
          void fetchOwnerLoanRfqs(appUser.id)
            .then((owned) => {
              if (disposed) return;
              if (owned.some((rfq) => rfq.id === rfqId)) {
                pushNotification({
                  title: 'New blind Bank Bid received',
                  detail: `${lenderName} offered ${formatLakhs(offered)} at ${roi.toFixed(2)}% ROI on your loan auction.`,
                  tone: 'success',
                  page: 'loan-auction',
                });
              }
            })
            .catch(() => undefined);
        } else if (eventType === 'UPDATE' && role === 'lender') {
          const bidBanker = text(nw, 'banker_id');
          const bidEmail = text(nw, 'lender_email').toLowerCase();
          const status = text(nw, 'status').toLowerCase();
          const mine = bidBanker === myId || (bidEmail !== '' && bidEmail === myEmail);
          if (mine && (status === 'accepted' || status === 'won' || status === 'awarded')) {
            pushNotification({
              title: 'Your bid WON — Vault Unlocked',
              detail: `${text(nw, 'lender_name') || 'Your bank'} won the auction with ${formatLakhs(numeric(nw, 'offered_amount_lakhs'))} at ${numeric(nw, 'roi_pct').toFixed(2)}% ROI. The SME's vault is now open to you under a 30-day consent.`,
              tone: 'success',
              page: 'bre-pack',
              toastMessage: 'Your bid WON — Vault Unlocked. Open the BRE Pack to review the consented SME file.',
            });
          }
        }
        scheduleSync();
        return;
      }

      if (table === 'loan_rfqs') {
        if (eventType === 'INSERT' && role === 'lender') {
          pushNotification({
            title: 'New Open Loan Auction published',
            detail: `${text(nw, 'anonymous_code') || 'SME-IND'} · ${text(nw, 'facility_type')} · ${formatLakhs(numeric(nw, 'requested_amount_lakhs'))} · ${numeric(nw, 'tenure_months')} months · ${text(nw, 'sector')}, ${text(nw, 'state')}.`,
            tone: 'info',
            page: 'bank-auctions',
          });
        } else if (eventType === 'DELETE' && role === 'lender') {
          pushNotification({
            title: 'Loan auction closed',
            detail: 'An SME closed an auction you were watching.',
            tone: 'info',
            page: 'bank-auctions',
          });
        }
        scheduleSync();
        return;
      }

      if (table === 'locker_documents') {
        const docType = text(nw, 'doc_type') || text(nw, 'file_name') || 'Document';
        const category = text(nw, 'category');
        const docLocker = text(nw, 'locker_id') || text(old, 'locker_id');
        if (eventType === 'INSERT') {
          if (role === 'verifier' && category === 'offline_collateral') {
            pushNotification({
              title: 'New offline collateral to verify',
              detail: `${docType} was uploaded for a borrower locker and is waiting for registry verification.`,
              tone: 'warning',
              page: 'verifier-queue',
            });
          } else if (role === 'ca') {
            pushNotification({
              title: 'New document uploaded by SME',
              detail: `${docType} was added to an assigned client locker.`,
              tone: 'info',
              page: 'ca-workbench',
            });
          }
        } else if (eventType === 'UPDATE' && role === 'sme') {
          if (docLocker && !stateRef.current.profiles[docLocker]) {
            scheduleSync();
            return;
          }
          const status = text(nw, 'gov_status').toLowerCase();
          const prevStatus = text(old, 'gov_status').toLowerCase();
          if (status === 'verified' && prevStatus !== 'verified') {
            pushNotification({
              title: 'Gov-Verified collateral ✓',
              detail: `${docType} was stamped Gov-Verified by the registry verifier.`,
              tone: 'success',
              page: 'collateral',
            });
          } else if (status === 'rejected' && prevStatus !== 'rejected') {
            const notes = text(nw, 'gov_notes');
            pushNotification({
              title: 'Registry rejected collateral',
              detail: `${docType} was flagged by the verifier${notes ? `: ${notes}` : '. Open Offline Collateral to fix and re-upload.'}`,
              tone: 'error',
              page: 'collateral',
            });
          }
        }
        scheduleSync();
        return;
      }

      if (table === 'lender_consents') {
        const lenderEmail = (text(nw, 'lender_email') || text(old, 'lender_email')).toLowerCase();
        const status = text(nw, 'status').toLowerCase();
        const consentLocker = text(nw, 'locker_id') || text(old, 'locker_id');
        if (role === 'lender') {
          const isMine = lenderEmail !== '' && lenderEmail === myEmail;
          if (eventType === 'INSERT' && isMine && status === 'active') {
            const expiresRaw = text(nw, 'expires_at');
            const expiresLabel = expiresRaw ? new Date(expiresRaw).toLocaleString('en-IN') : 'the expiry window';
            pushNotification({
              title: 'Vault unlocked — consent granted',
              detail: `An SME granted your bank consent until ${expiresLabel}. Open the BRE Pack to review the file.`,
              tone: 'success',
              page: 'bre-pack',
            });
          } else if (eventType === 'UPDATE' && status === 'revoked' && (isMine || Boolean(stateRef.current.profiles[consentLocker]))) {
            // Immediately drop the revoked locker from the Bank workspace (RLS also blocks future reads).
            const prev = stateRef.current;
            if (consentLocker && prev.profiles[consentLocker]) {
              const profiles = { ...prev.profiles };
              delete profiles[consentLocker];
              const nextActive =
                prev.activeProfileId === consentLocker ? Object.keys(profiles)[0] ?? '' : prev.activeProfileId;
              const nextState: AppState = { ...prev, profiles, activeProfileId: nextActive };
              stateRef.current = nextState;
              setState(nextState);
            }
            pushNotification({
              title: 'Consent Revoked — vault removed',
              detail: 'The SME revoked your vault access. The locker was immediately removed from your workspace.',
              tone: 'error',
              page: 'bre-pack',
              toastMessage: 'Consent Revoked — the SME cut off vault access. The locker was removed from your workspace.',
            });
          }
        }
        scheduleSync();
        return;
      }

      if (table === 'locker_messages') {
        if (eventType === 'INSERT' && text(nw, 'sender_id') !== myId) {
          const senderRole = text(nw, 'sender_role').toLowerCase();
          const subject = text(nw, 'subject') || 'New message';
          const rawBody = text(nw, 'body');
          const preview = rawBody.length > 140 ? `${rawBody.slice(0, 140)}…` : rawBody;
          const detail = `${subject}${preview ? ` — ${preview}` : ''}`;
          if (role === 'sme' && senderRole !== 'sme') {
            const title =
              senderRole === 'ca'
                ? 'New CA query / message'
                : senderRole === 'bank'
                  ? 'New message from Bank RM'
                  : senderRole === 'gov'
                    ? 'New message from Registry Verifier'
                    : 'New inbox message';
            pushNotification({
              title,
              detail,
              tone: senderRole === 'ca' ? 'warning' : 'info',
              page: 'contact-desk',
            });
          } else if (role === 'ca') {
            pushNotification({ title: 'New message from SME', detail, tone: 'info', page: 'ca-workbench' });
          } else if (role === 'verifier') {
            pushNotification({ title: 'New message from SME', detail, tone: 'info', page: 'verifier-queue' });
          } else if (role === 'lender') {
            pushNotification({ title: 'New message from SME', detail, tone: 'info', page: 'bre-pack' });
          }
        }
        scheduleSync();
        return;
      }

      if (table === 'mirror_chain_events') {
        if (eventType === 'INSERT' && role === 'sme') {
          const eventName = text(nw, 'event_type');
          const chainLocker = text(nw, 'locker_id');
          if (chainLocker && !stateRef.current.profiles[chainLocker]) {
            scheduleSync();
            return;
          }
          const metadata =
            nw.metadata && typeof nw.metadata === 'object' ? (nw.metadata as Record<string, unknown>) : {};
          const desc = typeof metadata.description === 'string' ? metadata.description : '';
          const caLabels: Record<string, string> = {
            ca_udin_issued: 'CA issued a UDIN for your financials',
            ca_cash_book_attested: 'CA attested your Cash Book',
            ca_bank_certificate_certified: 'CA certified a bank certificate',
            cma_certified: 'CA certified your CMA projections',
          };
          if (caLabels[eventName]) {
            pushNotification({
              title: caLabels[eventName],
              detail: desc || `${eventName.replace(/_/g, ' ')} — verified by your Chartered Accountant.`,
              tone: 'success',
              page: 'locker',
            });
          } else if (eventName === 'ca_query_raised') {
            pushNotification({
              title: 'CA raised a query',
              detail: desc || 'Your CA raised a clarification request. Reply from Contact Desk.',
              tone: 'warning',
              page: 'contact-desk',
            });
          } else if (eventName === 'gov_verified') {
            pushNotification({
              title: 'Collateral Gov-Verified ✓',
              detail: desc || 'A physical collateral record was stamped Gov-Verified.',
              tone: 'success',
              page: 'collateral',
            });
          } else if (eventName === 'gov_rejected') {
            pushNotification({
              title: 'Registry rejected a collateral record',
              detail: desc || 'A registry verifier flagged an offline collateral record. Fix and re-upload.',
              tone: 'error',
              page: 'collateral',
            });
          }
        }
        scheduleSync();
        return;
      }

      if (table === 'sme_lockers') {
        if (role === 'ca' && (eventType === 'INSERT' || eventType === 'UPDATE')) {
          const assigned = text(nw, 'assigned_ca_email').toLowerCase();
          const prevAssigned = text(old, 'assigned_ca_email').toLowerCase();
          if (assigned && assigned === myEmail && (eventType === 'INSERT' || prevAssigned !== assigned)) {
            pushNotification({
              title: 'New client locker assigned',
              detail: `${text(nw, 'business_name') || 'An SME'} (${text(nw, 'city') || text(nw, 'state') || 'India'}) was assigned to you.`,
              tone: 'success',
              page: 'ca-workbench',
            });
          }
        }
        scheduleSync();
      }
    };

    const channel = supabase.channel(`workspace-realtime-${appUser.id}`);
    const realtimeTables = [
      'lender_bids',
      'loan_rfqs',
      'locker_documents',
      'lender_consents',
      'locker_messages',
      'mirror_chain_events',
      'sme_lockers',
    ];
    realtimeTables.forEach((table) => {
      channel.on('postgres_changes', { event: '*', schema: 'public', table }, (payload) => handlePayload(table, payload));
    });
    channel.subscribe((status) => {
      if (status === 'CHANNEL_ERROR') console.warn('[realtime] Supabase Realtime channel error — check table publication/RLS.');
    });

    return () => {
      disposed = true;
      if (syncTimer !== null) window.clearTimeout(syncTimer);
      void supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appUser.id, appUser.email, appUser.role, appUser.org_name, role, pushNotification, syncWorkspaceSilently]);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
  }, []);

  /* --------------------------- modals ------------------------------ */
  const openSettings = useCallback(() => setSettingsOpen(true), []);
  const closeSettings = useCallback(() => setSettingsOpen(false), []);
  const openExport = useCallback(() => setExportOpen(true), []);
  const closeExport = useCallback(() => setExportOpen(false), []);

  const openConsentComposer = useCallback((lenderId?: string) => {
    setConsentPrefillLender(lenderId ?? null);
    setConsentComposerOpen(true);
    setPage('consents');
    setSidebarOpen(false);
  }, []);
  const closeConsentComposer = useCallback(() => {
    setConsentComposerOpen(false);
    setConsentPrefillLender(null);
  }, []);

  /* --------------------------- settings ---------------------------- */
  const saveSettings = useCallback(
    (apiKey: string, remember: boolean) => {
      const key = apiKey.trim();
      setSettings({ fireworksApiKey: key, rememberKey: remember });
      try {
        if (remember) {
          localStorage.setItem(SETTINGS_KEY, JSON.stringify({ fireworksApiKey: key, rememberKey: true }));
          sessionStorage.removeItem(SESSION_KEY);
        } else {
          localStorage.setItem(SETTINGS_KEY, JSON.stringify({ fireworksApiKey: '', rememberKey: false }));
          if (key) sessionStorage.setItem(SESSION_KEY, key);
          else sessionStorage.removeItem(SESSION_KEY);
        }
      } catch {
        // storage unavailable — key still lives in memory for this tab
      }
      toast(
        key
          ? 'Settings saved. Fireworks Nexus Live will use your saved browser key.'
          : proxyAvailable
            ? 'Settings saved. Fireworks Nexus Live is active via the sme.bom.ae server proxy.'
            : 'Settings saved. Using the Local Underwriting Engine until a key or proxy is available.',
        'success',
      );
    },
    [toast, proxyAvailable],
  );

  const clearApiKey = useCallback(() => {
    setSettings({ fireworksApiKey: '', rememberKey: true });
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify({ fireworksApiKey: '', rememberKey: true }));
      sessionStorage.removeItem(SESSION_KEY);
    } catch {
      // ignore
    }
    toast(
      proxyAvailable
        ? 'Browser key removed. Live AI now runs through the sme.bom.ae Fireworks proxy.'
        : 'Fireworks API key removed from this browser.',
      'info',
    );
  }, [toast, proxyAvailable]);

  /* ------------------- business creation & CA linking -------------- */
  const createBusiness = useCallback(
    async (input: CreateBusinessInput): Promise<Profile> => {
      const nowDate = new Date();
      const lockerId =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `biz_${Date.now().toString(36)}_${randomHex(3)}`;
      const base = buildBlankBusinessProfile({ ...input, id: lockerId, now: nowDate });
      const assignedCa = input.assignedCaEmail?.trim().toLowerCase() || '';
      const withCa: Profile = {
        ...base,
        ownerEmail: appUser.email ?? undefined,
        ca: assignedCa
          ? { name: 'Assigned CA', firm: 'Chartered Accountant', email: assignedCa, phone: '' }
          : { name: 'CA not assigned', firm: 'Assign your CA email from the header', email: '', phone: '' },
      };
      const token = await sha256Hex(
        stableStringify({
          id: lockerId,
          name: input.name,
          gstin: input.gstin,
          createdAt: nowDate.toISOString(),
          nonce: randomHex(8),
        }),
      );
      const event: AuditEvent = {
        id: makeId('aud'),
        timestamp: nowDate.toISOString(),
        actor: 'SME Owner',
        action: 'business_created',
        detail: `Created a new Credit Locker for ${input.name} — GSTIN ${input.gstin} (PAN ${input.pan}), ${input.entityType}, ${input.city}, ${input.state}; bank ${input.bankName} (${input.ifsc}).${assignedCa ? ` Assigned CA: ${assignedCa}.` : ''}`,
        token,
      };
      let newProfile: Profile = { ...withCa, auditLog: [event] };
      const readiness = computeAnalytics(newProfile, nowDate).score.total;
      const row = await insertLockerRow({
        id: lockerId,
        ownerId: appUser.id,
        businessName: input.name.trim(),
        gstin: input.gstin,
        pan: input.pan,
        entityType: input.entityType,
        pinCode: input.pincode,
        city: input.city,
        state: input.state,
        bankName: input.bankName,
        ifscCode: input.ifsc,
        assignedCaEmail: assignedCa || null,
        vaultData: {
          schema: 'sme-credit-locker.vault.v1',
          profile: stripProfileForVault(newProfile),
          savedAt: nowDate.toISOString(),
        },
        readinessScore: readiness,
      });
      if (row.id !== newProfile.id) {
        newProfile = { ...newProfile, id: row.id };
        try {
          await saveLockerVault(row.id, newProfile);
        } catch (error) {
          console.warn('[vault] could not re-save locker with database id', error);
        }
      }
      const prev = stateRef.current;
      const nextState: AppState = {
        ...prev,
        profiles: { ...prev.profiles, [row.id]: newProfile },
        activeProfileId: row.id,
        chainEvents: { ...(prev.chainEvents ?? {}), [row.id]: [] },
      };
      stateRef.current = nextState;
      setState(nextState);
      setPage('overview');
      setSidebarOpen(false);
      setConsentComposerOpen(false);
      setConsentPrefillLender(null);
      await appendChainEvent(
        row.id,
        'locker_created',
        {
          lockerId: row.id,
          businessName: input.name.trim(),
          gstin: input.gstin,
          pan: input.pan,
          entityType: input.entityType,
        },
        { description: `Business locker created for ${input.name.trim()}` },
      );
      toast(
        `New Credit Locker created for ${input.name}. Upload documents, ITR JSON, collateral and stock to activate underwriting.`,
        'success',
      );
      return newProfile;
    },
    [appUser.id, appendChainEvent, toast],
  );

  const assignCaEmail = useCallback(
    async (lockerId: string, email: string) => {
      const normalized = email.trim().toLowerCase();
      if (normalized && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
        throw new Error('Enter a valid CA email address.');
      }
      await updateAssignedCaEmailRow(lockerId, normalized || null);
      updateProfile(lockerId, (current) => ({
        ...current,
        ca: normalized
          ? {
              ...current.ca,
              email: normalized,
              name: current.ca.name && current.ca.name !== 'CA not assigned' ? current.ca.name : 'Assigned CA',
              firm:
                current.ca.firm && current.ca.firm !== 'Assign your CA email from the header'
                  ? current.ca.firm
                  : 'Chartered Accountant',
            }
          : { name: 'CA not assigned', firm: 'Assign your CA email from the header', email: '', phone: '' },
      }));
      await appendAudit(lockerId, {
        actor: 'SME Owner',
        action: 'business_profile_updated',
        detail: normalized
          ? `Assigned CA email updated to ${normalized} for this locker. The CA can now access this locker via RLS.`
          : 'Assigned CA email removed from this locker.',
      });
      await persistVaultNow(lockerId);
      toast(
        normalized
          ? `Assigned CA email set to ${normalized}. Share this email with your CA to open the file.`
          : 'Assigned CA email cleared.',
        'success',
      );
    },
    [appendAudit, persistVaultNow, toast, updateProfile],
  );

  /* --------------------------- documents --------------------------- */
  const addUploadedDocument = useCallback(
    async (doc: VaultDocument, file: File) => {
      const profileId = stateRef.current.activeProfileId;
      const current = stateRef.current.profiles[profileId];
      if (!current) return;
      const isRegistryUpload = REGISTRY_DOC_CATEGORIES.includes(doc.category);
      const bucket: DocumentBucketCategory = OFFLINE_COLLATERAL_CATEGORIES.includes(doc.category)
        ? 'offline_collateral'
        : 'digital_vault';
      const mimeType = doc.mimeType || file.type || 'application/octet-stream';
      const storagePath = await uploadDocumentToStorage(profileId, bucket, file, doc.name, mimeType);
      const parsedSummary = {
        _doc: persistDocumentSummaryMeta({
          period: doc.period,
          issuer: doc.issuer,
          source: doc.source,
          health: doc.health,
          verified: doc.verified,
          note: doc.note,
          mimeType,
          preview: doc.preview,
          category: doc.category,
        }),
      };
      const row = await insertDocumentRow({
        lockerId: profileId,
        category: bucket,
        docType: doc.category,
        fileName: doc.name,
        storagePath,
        fileSize: file.size || doc.size,
        sha256: doc.sha256,
        uploadedBy: appUser.id,
        parsedSummary,
      });
      const newDoc: VaultDocument = {
        ...doc,
        id: row.id,
        size: row.file_size ?? doc.size,
        sha256: row.sha256_hash ?? doc.sha256,
        storagePath: row.storage_path,
        hasBlob: false,
        uploadedAt: row.created_at,
        mimeType,
      };
      updateProfile(profileId, (profileCurrent) => ({
        ...profileCurrent,
        docs: [
          newDoc,
          ...profileCurrent.docs.map((item) =>
            isRegistryUpload &&
            item.category === doc.category &&
            item.govRejected &&
            !item.govRejectionResolvedByDocId
              ? { ...item, govRejectionResolvedByDocId: newDoc.id }
              : item,
          ),
        ],
      }));
      await appendAudit(profileId, {
        actor: 'SME Owner',
        action: 'document_uploaded',
        detail: `Uploaded "${doc.name}" (${doc.category}) to private Storage (${bucket}) — SHA-256 ${doc.sha256.slice(0, 16)}… verified.${
          isRegistryUpload ? ' Submitted to the registry verification queue for re-verification.' : ''
        }`,
        token: doc.sha256,
      });
      await appendChainEvent(
        profileId,
        'document_uploaded',
        {
          docId: newDoc.id,
          name: doc.name,
          category: doc.category,
          bucket,
          sha256: newDoc.sha256,
        },
        { description: `Document uploaded — ${doc.category} (${doc.name})` },
      );
      await persistVaultNow(profileId);
      toast(
        isRegistryUpload
          ? 'Document uploaded to private Storage and SHA-256 verified — sent to the Registry Verifier queue.'
          : 'Document uploaded to private Storage and SHA-256 verified.',
        'success',
      );
    },
    [appUser.id, appendAudit, appendChainEvent, persistVaultNow, toast, updateProfile],
  );

  const upsertFetchedDocuments = useCallback(
    async (docs: VaultDocument[], detail: string) => {
      const profileId = stateRef.current.activeProfileId;
      if (!stateRef.current.profiles[profileId]) return;
      const newDocs: VaultDocument[] = [];
      for (const doc of docs) {
        await deleteDocumentRowsByIds(
          stateRef.current.profiles[profileId]?.docs
            .filter((item) => item.category === doc.category && item.storagePath === undefined && item.source !== 'upload')
            .map((item) => item.id) ?? [],
          [],
        );
        const row = await insertDocumentRow({
          lockerId: profileId,
          category: 'digital_vault',
          docType: doc.category,
          fileName: doc.name,
          storagePath: '',
          fileSize: doc.size,
          sha256: doc.sha256,
          uploadedBy: appUser.id,
          parsedSummary: {
            _doc: persistDocumentSummaryMeta({
              period: doc.period,
              issuer: doc.issuer,
              source: doc.source,
              health: doc.health,
              verified: doc.verified,
              note: doc.note,
              mimeType: doc.mimeType,
              preview: doc.preview,
              category: doc.category,
            }),
          },
        });
        newDocs.push({
          ...doc,
          id: row.id,
          storagePath: undefined,
          hasBlob: false,
          uploadedAt: row.created_at,
        });
        await appendChainEvent(
          profileId,
          'document_uploaded',
          {
            docId: row.id,
            name: doc.name,
            category: doc.category,
            bucket: 'digital_vault',
            source: doc.source,
            sha256: doc.sha256,
          },
          { description: `Document fetched via ${doc.source} connector (sandbox) — ${doc.category}` },
        );
      }
      updateProfile(profileId, (current) => {
        const byKey = new Map<string, VaultDocument>();
        current.docs.forEach((doc) => byKey.set(`${doc.category}::${doc.period}`, doc));
        newDocs.forEach((doc) => byKey.set(`${doc.category}::${doc.period}`, doc));
        return { ...current, docs: Array.from(byKey.values()) };
      });
      const token = await sha256Hex(docs.map((doc) => doc.sha256).join('|'));
      await appendAudit(profileId, { actor: 'System', action: 'documents_fetched', detail, token });
      await persistVaultNow(profileId);
      toast(
        `${docs.length} document${docs.length === 1 ? '' : 's'} fetched via sandbox connector and SHA-256 verified.`,
        'success',
      );
    },
    [appUser.id, appendAudit, appendChainEvent, persistVaultNow, toast, updateProfile],
  );

  /* -------------------------- financials --------------------------- */
  const applyFinancials = useCallback(
    (patch: Partial<Financials>, meta: FinancialUpdateMeta) => {
      const profileId = stateRef.current.activeProfileId;
      updateProfile(profileId, (current) => ({
        ...current,
        financials: { ...current.financials, ...patch },
      }));
      void appendAudit(profileId, { actor: 'SME Owner', action: meta.action, detail: meta.detail });
      toast('Financials updated — credit scores recalculated instantly.', 'success');
    },
    [appendAudit, toast, updateProfile],
  );

  const applyItrJson = useCallback(
    async (summary: ItrJsonSummary, doc: VaultDocument, patch: Partial<Financials>, file: File) => {
      const profileId = stateRef.current.activeProfileId;
      const current = stateRef.current.profiles[profileId];
      if (!current) return;
      const oldItrDocs = current.docs.filter((item) => item.category === 'ITR JSON');
      const storagePath = await uploadDocumentToStorage(
        profileId,
        'digital_vault',
        file,
        doc.name,
        file.type || 'application/json',
      );
      const row = await insertDocumentRow({
        lockerId: profileId,
        category: 'digital_vault',
        docType: 'ITR JSON',
        fileName: doc.name,
        storagePath,
        fileSize: file.size || doc.size,
        sha256: summary.sha256,
        uploadedBy: appUser.id,
        parsedSummary: {
          ...summary,
          _doc: persistDocumentSummaryMeta({
            period: doc.period,
            issuer: doc.issuer,
            source: 'upload',
            health: 'healthy',
            verified: true,
            note: doc.note,
            mimeType: 'application/json',
            preview: doc.preview,
            category: 'ITR JSON',
          }),
        },
      });
      const summaryNext: ItrJsonSummary = { ...summary, docId: row.id };
      const docNext: VaultDocument = {
        ...doc,
        id: row.id,
        size: row.file_size ?? doc.size,
        sha256: row.sha256_hash ?? summary.sha256,
        storagePath: row.storage_path,
        hasBlob: false,
        uploadedAt: row.created_at,
        mimeType: 'application/json',
      };
      updateProfile(profileId, (profileCurrent) => ({
        ...profileCurrent,
        itrJson: summaryNext,
        financials: { ...profileCurrent.financials, ...patch },
        docs: [docNext, ...profileCurrent.docs.filter((item) => item.category !== 'ITR JSON')],
      }));
      await deleteDocumentRowsByIds(
        oldItrDocs.map((item) => item.id),
        oldItrDocs.map((item) => item.storagePath ?? '').filter(Boolean),
      );
      await appendAudit(profileId, {
        actor: 'SME Owner',
        action: 'itr_parsed',
        detail: `Parsed ${summary.form} JSON (AY ${summary.assessmentYear}) — gross turnover ${formatLakhs(summary.grossTurnover)}, net profit ${formatLakhs(summary.netProfit)}, tax paid ${formatLakhs(summary.taxPaid)}, PAN ${summary.pan}; credit eligibility recalculated.`,
        token: summary.sha256,
      });
      await appendChainEvent(
        profileId,
        'document_uploaded',
        {
          docId: docNext.id,
          name: docNext.name,
          category: 'ITR JSON',
          bucket: 'digital_vault',
          sha256: docNext.sha256,
        },
        { description: `ITR JSON uploaded — ${docNext.name}` },
      );
      await appendChainEvent(
        profileId,
        'itr_parsed',
        {
          docId: docNext.id,
          fileName: summary.fileName,
          assessmentYear: summary.assessmentYear,
          form: summary.form,
          grossTurnover: summary.grossTurnover,
          netProfit: summary.netProfit,
          taxPaid: summary.taxPaid,
          pan: summary.pan,
          sha256: summary.sha256,
        },
        { description: `ITR ${summary.form} AY ${summary.assessmentYear} parsed — turnover ${formatLakhs(summary.grossTurnover)}` },
      );
      await persistVaultNow(profileId);
      toast('ITR .json parsed — credit eligibility recalculated.', 'success');
    },
    [appUser.id, appendAudit, appendChainEvent, persistVaultNow, toast, updateProfile],
  );

  const applyGstJson = useCallback(
    async (summary: GstJsonSummary, doc: VaultDocument, patch: Partial<Financials>, file: File) => {
      const profileId = stateRef.current.activeProfileId;
      const current = stateRef.current.profiles[profileId];
      if (!current) return;
      const oldDocs = current.docs.filter(
        (item) => item.category === summary.returnType && item.period === doc.period,
      );
      const storagePath = await uploadDocumentToStorage(
        profileId,
        'digital_vault',
        file,
        doc.name,
        file.type || 'application/json',
      );
      const row = await insertDocumentRow({
        lockerId: profileId,
        category: 'digital_vault',
        docType: summary.returnType,
        fileName: doc.name,
        storagePath,
        fileSize: file.size || doc.size,
        sha256: summary.sha256,
        uploadedBy: appUser.id,
        parsedSummary: {
          ...summary,
          _doc: persistDocumentSummaryMeta({
            period: doc.period,
            issuer: doc.issuer,
            source: 'upload',
            health: 'healthy',
            verified: true,
            note: doc.note,
            mimeType: 'application/json',
            preview: doc.preview,
            category: summary.returnType,
          }),
        },
      });
      const summaryNext: GstJsonSummary = { ...summary, docId: row.id };
      const docNext: VaultDocument = {
        ...doc,
        id: row.id,
        size: row.file_size ?? doc.size,
        sha256: row.sha256_hash ?? summary.sha256,
        storagePath: row.storage_path,
        hasBlob: false,
        uploadedAt: row.created_at,
        mimeType: 'application/json',
      };
      updateProfile(profileId, (profileCurrent) => ({
        ...profileCurrent,
        gstJson: summaryNext,
        financials: { ...profileCurrent.financials, ...patch },
        docs: [
          docNext,
          ...profileCurrent.docs.filter(
            (item) => !(item.category === summary.returnType && item.period === doc.period),
          ),
        ],
      }));
      await deleteDocumentRowsByIds(
        oldDocs.map((item) => item.id),
        oldDocs.map((item) => item.storagePath ?? '').filter(Boolean),
      );
      await appendAudit(profileId, {
        actor: 'SME Owner',
        action: 'gst_json_parsed',
        detail: `Parsed ${summary.returnType} JSON for ${summary.periodLabel} (GSTIN ${summary.gstin}) — taxable turnover ${formatLakhs(summary.taxableTurnoverLakhs)}${
          summary.returnType === 'GSTR-3B'
            ? `, tax liability ${formatLakhs(summary.taxLiabilityLakhs)}, eligible ITC ${formatLakhs(summary.eligibleItcLakhs)}`
            : summary.invoiceCount
              ? `, ${summary.invoiceCount} invoice(s)`
              : ''
        }; monthly GST series updated.`,
        token: summary.sha256,
      });
      await appendChainEvent(
        profileId,
        'document_uploaded',
        {
          docId: docNext.id,
          name: docNext.name,
          category: summary.returnType,
          bucket: 'digital_vault',
          sha256: docNext.sha256,
        },
        { description: `GST ${summary.returnType} JSON uploaded — ${docNext.name}` },
      );
      await appendChainEvent(
        profileId,
        'GST_JSON_PARSED',
        {
          docId: docNext.id,
          fileName: summary.fileName,
          returnType: summary.returnType,
          gstin: summary.gstin,
          period: summary.period,
          periodLabel: summary.periodLabel,
          taxableTurnoverLakhs: summary.taxableTurnoverLakhs,
          taxLiabilityLakhs: summary.taxLiabilityLakhs,
          eligibleItcLakhs: summary.eligibleItcLakhs,
          sha256: summary.sha256,
        },
        {
          description: `GST ${summary.returnType} ${summary.periodLabel} parsed — taxable turnover ${formatLakhs(summary.taxableTurnoverLakhs)}${summary.returnType === 'GSTR-3B' ? `, ITC ${formatLakhs(summary.eligibleItcLakhs)}` : ''}`,
        },
      );
      await persistVaultNow(profileId);
      toast(
        `${summary.returnType} JSON parsed — monthly GST series${summary.returnType === 'GSTR-3B' ? ' & ITC ratio' : ''} updated.`,
        'success',
      );
    },
    [appUser.id, appendAudit, appendChainEvent, persistVaultNow, toast, updateProfile],
  );

  const applyBankStatement = useCallback(
    async (summary: BankStatementSummary, doc: VaultDocument, patch: Partial<Financials>, file: File) => {
      const profileId = stateRef.current.activeProfileId;
      const current = stateRef.current.profiles[profileId];
      if (!current) return;
      const oldDocs = current.docs.filter((item) => item.issuer === 'Bank Statement CSV (parsed)');
      const storagePath = await uploadDocumentToStorage(
        profileId,
        'digital_vault',
        file,
        doc.name,
        file.type || 'text/csv',
      );
      const row = await insertDocumentRow({
        lockerId: profileId,
        category: 'digital_vault',
        docType: 'Bank Statement',
        fileName: doc.name,
        storagePath,
        fileSize: file.size || doc.size,
        sha256: summary.sha256,
        uploadedBy: appUser.id,
        parsedSummary: {
          ...summary,
          _doc: persistDocumentSummaryMeta({
            period: doc.period,
            issuer: doc.issuer,
            source: 'upload',
            health: 'healthy',
            verified: true,
            note: doc.note,
            mimeType: 'text/csv',
            preview: doc.preview,
            category: 'Bank Statement',
          }),
        },
      });
      const summaryNext: BankStatementSummary = { ...summary, docId: row.id };
      const docNext: VaultDocument = {
        ...doc,
        id: row.id,
        size: row.file_size ?? doc.size,
        sha256: row.sha256_hash ?? summary.sha256,
        storagePath: row.storage_path,
        hasBlob: false,
        uploadedAt: row.created_at,
        mimeType: 'text/csv',
      };
      updateProfile(profileId, (profileCurrent) => ({
        ...profileCurrent,
        bankStatement: summaryNext,
        financials: { ...profileCurrent.financials, ...patch },
        docs: [docNext, ...profileCurrent.docs.filter((item) => item.issuer !== 'Bank Statement CSV (parsed)')],
      }));
      await deleteDocumentRowsByIds(
        oldDocs.map((item) => item.id),
        oldDocs.map((item) => item.storagePath ?? '').filter(Boolean),
      );
      await appendAudit(profileId, {
        actor: 'SME Owner',
        action: 'bank_statement_parsed',
        detail: `Parsed bank statement "${summary.fileName}" — ${summary.transactionCount} transactions, total credits ${formatLakhs(summary.totalCreditsLakhs)}, total debits ${formatLakhs(summary.totalDebitsLakhs)}, AMB ${formatLakhs(summary.averageMonthlyBalanceLakhs)}, ${summary.emiOutflowCount} EMI outflow(s), ${summary.chequeBounceCount} cheque bounce/return(s). AA cashflow, GST-vs-bank variance and discipline score updated.`,
        token: summary.sha256,
      });
      await appendChainEvent(
        profileId,
        'document_uploaded',
        {
          docId: docNext.id,
          name: docNext.name,
          category: 'Bank Statement',
          bucket: 'digital_vault',
          sha256: docNext.sha256,
        },
        { description: `Bank statement CSV uploaded — ${docNext.name}` },
      );
      await appendChainEvent(
        profileId,
        'BANK_STATEMENT_PARSED',
        {
          docId: docNext.id,
          fileName: summary.fileName,
          bankName: summary.bankName ?? null,
          totalCreditsLakhs: summary.totalCreditsLakhs,
          totalDebitsLakhs: summary.totalDebitsLakhs,
          averageMonthlyBalanceLakhs: summary.averageMonthlyBalanceLakhs,
          emiOutflowCount: summary.emiOutflowCount,
          chequeBounceCount: summary.chequeBounceCount,
          transactionCount: summary.transactionCount,
          sha256: summary.sha256,
        },
        {
          description: `Bank statement parsed — ${summary.transactionCount} txns, credits ${formatLakhs(summary.totalCreditsLakhs)}, AMB ${formatLakhs(summary.averageMonthlyBalanceLakhs)}, ${summary.chequeBounceCount} bounce(s)`,
        },
      );
      await persistVaultNow(profileId);
      toast(
        `Bank statement parsed — AA cashflow, AMB, GST-vs-bank variance and discipline score updated.`,
        'success',
      );
    },
    [appUser.id, appendAudit, appendChainEvent, persistVaultNow, toast, updateProfile],
  );

  const updateCmaSnapshots = useCallback(
    async (profileId: ProfileId, snapshots: [CmaYearSnapshot, CmaYearSnapshot, CmaYearSnapshot]) => {
      const target = stateRef.current.profiles[profileId];
      if (!target) throw new Error('Business profile not found.');
      const nowDate = new Date();
      const sanitized = snapshots.map((snapshot, index) => ({
        stage: (['last_audited', 'current_provisional', 'next_projected'] as const)[index],
        yearLabel: snapshot.yearLabel.trim() || `FY ${index + 1}`,
        salesLakhs: round2(Math.max(0, Number(snapshot.salesLakhs) || 0)),
        ebitdaLakhs: round2(Number(snapshot.ebitdaLakhs) || 0),
        netProfitLakhs: round2(Number(snapshot.netProfitLakhs) || 0),
        netWorthLakhs: round2(Number(snapshot.netWorthLakhs) || 0),
        currentRatio: round2(Math.max(0, Number(snapshot.currentRatio) || 0)),
        tolTnw: round2(Math.max(0, Number(snapshot.tolTnw) || 0)),
      })) as [CmaYearSnapshot, CmaYearSnapshot, CmaYearSnapshot];
      const nextCma: CmaState = {
        snapshots: sanitized,
        certified: undefined,
        updatedAt: nowDate.toISOString(),
        updatedBy: appUser.full_name || (role === 'ca' ? target.ca.name : 'SME Owner'),
      };
      updateProfile(profileId, (current) => ({ ...current, cma: nextCma }));
      await appendAudit(profileId, {
        actor: role === 'ca' ? 'CA' : 'SME Owner',
        action: 'cma_updated',
        detail: `CMA 3-year snapshot updated — ${sanitized[2].yearLabel} projected sales ${formatLakhs(sanitized[2].salesLakhs)}, EBITDA ${formatLakhs(sanitized[2].ebitdaLakhs)}, net worth ${formatLakhs(sanitized[2].netWorthLakhs)}. Nayak & Tandon working capital limits recalculated.`,
      });
      await persistVaultNow(profileId);
      toast('CMA snapshot saved — Nayak & Tandon working capital limits recalculated.', 'success');
    },
    [appUser.full_name, appendAudit, persistVaultNow, role, toast, updateProfile],
  );

  const certifyCma = useCallback(
    async (profileId: ProfileId): Promise<CmaCertification> => {
      if (role !== 'ca') throw new Error('Only the assigned Chartered Accountant can certify CMA projections.');
      const target = stateRef.current.profiles[profileId];
      if (!target) throw new Error('Business profile not found.');
      const certifiedAt = new Date();
      const cmaState = resolveCmaState(target, certifiedAt);
      const snapshots = cmaState.snapshots;
      const snapshotHash = await sha256Hex(
        stableStringify({ profileId, pan: target.pan, snapshots }),
      );
      const membershipNo = (appUser.credential_id || '').replace(/\D/g, '') || CA_MEMBERSHIP_NO;
      const caName = appUser.full_name || target.ca.name || 'Chartered Accountant';
      const caFirm = appUser.org_name || target.ca.firm || 'Chartered Accountant';
      const udin = generateSimulatedUdin(membershipNo, certifiedAt);
      const stampHash = await sha256Hex(
        stableStringify({
          udin,
          snapshotHash,
          caName,
          caFirm,
          membershipNo,
          certifiedAt: certifiedAt.toISOString(),
        }),
      );
      const certification: CmaCertification = {
        certifiedAt: certifiedAt.toISOString(),
        certifiedBy: caName,
        caName,
        caFirm,
        membershipNo,
        udin,
        stampHash,
        snapshotHash,
      };
      const nextCma: CmaState = {
        ...cmaState,
        snapshots,
        certified: certification,
        updatedAt: certifiedAt.toISOString(),
        updatedBy: caName,
      };
      updateProfile(profileId, (current) => ({
        ...current,
        cma: nextCma,
        ca: { ...current.ca, name: caName, firm: caFirm, email: appUser.email || current.ca.email },
      }));
      await appendAudit(profileId, {
        actor: 'CA',
        action: 'cma_certified',
        detail: `${caName} (${caFirm}, M.No. ${membershipNo}) certified the 3-year CMA working capital projections for ${target.legalName} — UDIN ${udin} attached; snapshot hash ${snapshotHash.slice(0, 16)}…`,
        token: stampHash,
      });
      await appendChainEvent(
        profileId,
        'ca_udin_issued',
        {
          udin,
          type: 'cma_working_capital',
          stampHash,
          snapshotHash,
          caName,
          caFirm,
          membershipNo,
        },
        { description: `CA UDIN ${udin} issued for CMA working capital projections — ${caName}` },
      );
      await persistVaultNow(profileId);
      toast(`CMA certified — UDIN ${udin} attached to the 3-year working capital projections.`, 'success');
      return certification;
    },
    [appUser, appendAudit, appendChainEvent, persistVaultNow, role, toast, updateProfile],
  );

  const updateAssetLiability = useCallback(
    (items: AssetLiabilityItem[]) => {
      const profileId = stateRef.current.activeProfileId;
      const totalAssets = round2(
        items.filter((item) => item.type === 'asset').reduce((total, item) => total + (Number(item.value) || 0), 0),
      );
      const totalLiabilities = round2(
        items.filter((item) => item.type === 'liability').reduce((total, item) => total + (Number(item.value) || 0), 0),
      );
      const netWorth = round2(totalAssets - totalLiabilities);
      updateProfile(profileId, (current) => ({
        ...current,
        assetLiability: items,
        financials: { ...current.financials, netWorth },
      }));
      void appendAudit(profileId, {
        actor: 'SME Owner',
        action: 'al_statement_updated',
        detail: `A&L statement updated — total assets ${formatLakhs(totalAssets)}, total liabilities ${formatLakhs(totalLiabilities)}, net worth ${formatLakhs(netWorth)}. Net worth synced to underwriting and BRE pack.`,
      });
      toast('A&L statement saved — Net Worth synced to credit ratios and the BRE pack.', 'success');
    },
    [appendAudit, toast, updateProfile],
  );

  const applyVoiceVaultProposal = useCallback(
    async (preview: VoiceVaultPreview, transcript: string) => {
      const profileId = stateRef.current.activeProfileId;
      const current = stateRef.current.profiles[profileId];
      if (!current) throw new Error('Business profile not found.');
      const nowDate = new Date();
      const nowIso = nowDate.toISOString();
      const newStockItems = preview.stockItems
        .filter((item) => Number.isFinite(item.amountLakhs) && item.amountLakhs > 0)
        .map((item) => ({
          id: makeId('stock'),
          category: item.category,
          name: item.name.trim() || `${item.category} — voice entry`,
          quantity: 1,
          unitCost: round2(item.amountLakhs * 100000),
          marketValue: round2(item.amountLakhs * 100000),
        }));
      const newAlItems: AssetLiabilityItem[] = preview.assetLiabilityItems
        .filter((item) => Number.isFinite(item.valueLakhs) && item.valueLakhs > 0)
        .map((item) => ({
          id: makeId('al'),
          type: item.type,
          name: item.name.trim() || (item.type === 'asset' ? 'Asset — voice entry' : 'Liability — voice entry'),
          value: round2(item.valueLakhs),
        }));
      const cashBridgePatch = preview.cashBridge ?? {};
      const hasCashPatch = Object.keys(cashBridgePatch).length > 0;

      updateProfile(profileId, (prof) => {
        const nextStockStatement: StockStatement = { ...prof.stockStatement };
        if (newStockItems.length > 0) {
          nextStockStatement.items = [...prof.stockStatement.items, ...newStockItems];
          nextStockStatement.statementDate = nowIso;
          nextStockStatement.lastStructuredBy = 'manual';
          nextStockStatement.lastStructuredAt = nowIso;
        }
        if (preview.unpaidCreditorsLakhs !== undefined) {
          nextStockStatement.unpaidCreditors = round2(Math.max(0, preview.unpaidCreditorsLakhs));
          nextStockStatement.lastStructuredAt = nowIso;
        }
        if (preview.eligibleReceivablesLakhs !== undefined) {
          nextStockStatement.eligibleReceivables = round2(Math.max(0, preview.eligibleReceivablesLakhs));
          nextStockStatement.lastStructuredAt = nowIso;
        }

        const nextBuckets = { ...prof.cashBridge.buckets };
        (Object.keys(cashBridgePatch) as Array<keyof CashBridgeBuckets>).forEach((key) => {
          const value = Number(cashBridgePatch[key]);
          if (Number.isFinite(value) && value >= 0) nextBuckets[key] = round2(value);
        });

        const nextAssetLiability = newAlItems.length > 0 ? [...prof.assetLiability, ...newAlItems] : prof.assetLiability;
        let nextNetWorth = prof.financials.netWorth;
        if (newAlItems.length > 0) {
          const totalAssets = round2(
            nextAssetLiability
              .filter((item) => item.type === 'asset')
              .reduce((total, item) => total + (Number(item.value) || 0), 0),
          );
          const totalLiabilities = round2(
            nextAssetLiability
              .filter((item) => item.type === 'liability')
              .reduce((total, item) => total + (Number(item.value) || 0), 0),
          );
          nextNetWorth = round2(totalAssets - totalLiabilities);
        }

        return {
          ...prof,
          stockStatement: nextStockStatement,
          cashBridge: {
            ...prof.cashBridge,
            buckets: nextBuckets,
            updatedAt: hasCashPatch ? nowIso : prof.cashBridge.updatedAt,
            updatedBy: hasCashPatch ? appUser.full_name || 'SME Owner (Speak to Vault)' : prof.cashBridge.updatedBy,
          },
          assetLiability: nextAssetLiability,
          financials: { ...prof.financials, netWorth: nextNetWorth },
          voiceLoanRequirementLakhs:
            preview.loanRequirementLakhs !== undefined
              ? round2(preview.loanRequirementLakhs)
              : prof.voiceLoanRequirementLakhs,
        };
      });

      const detailParts: string[] = [];
      if (newStockItems.length > 0) detailParts.push(`${newStockItems.length} stock item(s)`);
      if (hasCashPatch) detailParts.push(`cash bridge (${Object.keys(cashBridgePatch).join(', ')})`);
      if (preview.eligibleReceivablesLakhs !== undefined) {
        detailParts.push(`debtors ${formatLakhs(preview.eligibleReceivablesLakhs)}`);
      }
      if (preview.unpaidCreditorsLakhs !== undefined) {
        detailParts.push(`creditors ${formatLakhs(preview.unpaidCreditorsLakhs)}`);
      }
      if (newAlItems.length > 0) detailParts.push(`${newAlItems.length} A&L item(s)`);
      if (preview.loanRequirementLakhs !== undefined) {
        detailParts.push(`loan requirement ${formatLakhs(preview.loanRequirementLakhs)}`);
      }
      await appendAudit(profileId, {
        actor: 'SME Owner',
        action: 'voice_vault_update',
        detail: `Speak to Vault update applied (${preview.source === 'ai' ? 'AI extraction' : 'local Hinglish parser'}) — ${detailParts.join(' · ') || 'no structured changes'}. ${preview.summary}`,
      });
      await appendChainEvent(
        profileId,
        'VOICE_VAULT_UPDATE',
        {
          summary: preview.summary,
          source: preview.source,
          transcriptPreview: transcript.slice(0, 600),
          stockItemsAdded: newStockItems.length,
          cashBridge: cashBridgePatch,
          eligibleReceivablesLakhs: preview.eligibleReceivablesLakhs ?? null,
          unpaidCreditorsLakhs: preview.unpaidCreditorsLakhs ?? null,
          assetLiabilityItemsAdded: newAlItems.length,
          loanRequirementLakhs: preview.loanRequirementLakhs ?? null,
          appliedAt: nowIso,
        },
        { description: `Speak to Vault update applied — ${detailParts.join(' · ') || 'reviewed voice entry'}` },
      );
      await persistVaultNow(profileId);
      toast('Voice / text update applied to the vault and logged to the audit chain.', 'success');
    },
    [appUser.full_name, appendAudit, appendChainEvent, persistVaultNow, toast, updateProfile],
  );

  const generateCreditPassport = useCallback(async (): Promise<CreditPassport> => {
    if (role !== 'sme') throw new Error('Only the SME Owner can generate a Credit Passport.');
    const profileId = stateRef.current.activeProfileId;
    const current = stateRef.current.profiles[profileId];
    if (!current) throw new Error('Business profile not found.');
    const nowDate = new Date();
    const analyticsNow = computeAnalytics(current, nowDate);
    const chainList = stateRef.current.chainEvents?.[profileId] ?? [];
    const latestChainHash = chainList.length > 0 ? chainList[chainList.length - 1].chainHash : 'GENESIS';
    const snapshot = buildPassportSnapshot(current, analyticsNow, latestChainHash, nowDate);
    const expiresAt = new Date(nowDate.getTime() + 30 * 24 * 3600 * 1000).toISOString();
    const passport = await upsertCreditPassportRow({
      lockerId: profileId,
      ownerId: appUser.id,
      passportCode: generatePassportCode(),
      businessDisplayName: current.legalName,
      maskedGstin: maskGstin(current.gstin),
      state: current.state || 'India',
      snapshot,
      latestChainHash,
      expiresAt,
    });
    await appendAudit(profileId, {
      actor: 'SME Owner',
      action: 'passport_issued',
      detail: `Credit Passport ${passport.passportCode} generated / refreshed — valid for 30 days until ${new Date(passport.expiresAt).toLocaleString('en-IN')}. Public verification: /verify?code=${passport.passportCode}. Snapshot readiness ${snapshot.readiness_score}/100, turnover band ${snapshot.turnover_band}.`,
    });
    await appendChainEvent(
      profileId,
      'PASSPORT_ISSUED',
      {
        passportId: passport.id,
        passportCode: passport.passportCode,
        expiresAt: passport.expiresAt,
        latestChainHash,
        readinessScore: snapshot.readiness_score,
        turnoverBand: snapshot.turnover_band,
        nayakEligible: snapshot.nayak_eligible,
        govVerifiedDocs: snapshot.gov_verified_docs_count,
        caUdinCount: snapshot.ca_udin_count,
        chequeBounces: snapshot.cheque_bounces,
        cashComplianceStatus: snapshot.cash_compliance_status,
      },
      { description: `Zero-Trust Credit Passport ${passport.passportCode} issued / refreshed — valid 30 days` },
    );
    await persistVaultNow(profileId);
    toast(`Credit Passport ${passport.passportCode} is active for 30 days — share the QR or verification link.`, 'success');
    return passport;
  }, [appUser.id, appendAudit, appendChainEvent, persistVaultNow, role, toast]);

  const revokeCreditPassport = useCallback(
    async (passportId: string): Promise<CreditPassport> => {
      if (role !== 'sme') throw new Error('Only the SME Owner can revoke a Credit Passport.');
      const revoked = await revokeCreditPassportRow(passportId);
      const profileId = stateRef.current.profiles[revoked.lockerId] ? revoked.lockerId : stateRef.current.activeProfileId;
      if (stateRef.current.profiles[profileId]) {
        await appendAudit(profileId, {
          actor: 'SME Owner',
          action: 'passport_revoked',
          detail: `Credit Passport ${revoked.passportCode} revoked — public verification will now show an invalid / revoked warning.`,
        });
        await appendChainEvent(
          profileId,
          'PASSPORT_REVOKED',
          { passportId: revoked.id, passportCode: revoked.passportCode, revokedAt: new Date().toISOString() },
          { description: `Zero-Trust Credit Passport ${revoked.passportCode} revoked by SME` },
        );
        await persistVaultNow(profileId);
      }
      toast(`Credit Passport ${revoked.passportCode} revoked.`, 'warning');
      return revoked;
    },
    [appendAudit, appendChainEvent, persistVaultNow, role, toast],
  );

  const updateStockStatement = useCallback(
    (statement: StockStatement) => {
      const profileId = stateRef.current.activeProfileId;
      const stamped: StockStatement = {
        ...statement,
        lastStructuredAt: statement.lastStructuredAt ?? new Date().toISOString(),
      };
      updateProfile(profileId, (current) => ({ ...current, stockStatement: stamped }));
      void appendAudit(profileId, {
        actor: 'SME Owner',
        action: 'stock_updated',
        detail: `Stock statement updated — ${stamped.items.length} inventory item(s), unpaid creditors ${formatLakhs(stamped.unpaidCreditors)}, bank margin ${stamped.bankMarginPct}%, eligible receivables ${formatLakhs(stamped.eligibleReceivables)}. Drawing power refreshed.`,
      });
      toast('Stock statement saved — Drawing Power updated in the BRE pack and Credit Pack.', 'success');
    },
    [appendAudit, toast, updateProfile],
  );

  /* -------------------------- cash bridge -------------------------- */
  const updateCashBridge = useCallback(
    (profileId: ProfileId, patch: CashBridgeUpdateInput) => {
      const lenderName = getLender(stateRef.current.activeLenderId).name;
      updateProfile(profileId, (current) => {
        const bridge = current.cashBridge;
        const nextBuckets: CashBridgeBuckets = { ...bridge.buckets };
        if (patch.buckets) {
          (Object.keys(patch.buckets) as Array<keyof CashBridgeBuckets>).forEach((key) => {
            const value = Number(patch.buckets?.[key]);
            if (Number.isFinite(value)) {
              nextBuckets[key] = value > 0 ? round2(value) : 0;
            }
          });
        }
        let lenderHaircutPct = bridge.lenderHaircutPct;
        if (patch.lenderHaircutPct !== undefined) {
          const value = Number(patch.lenderHaircutPct);
          if (Number.isFinite(value)) {
            lenderHaircutPct = Math.min(MAX_LENDER_HAIRCUT_PCT, Math.max(MIN_LENDER_HAIRCUT_PCT, round2(value)));
          }
        }
        const updatedAt = new Date().toISOString();
        const updatedBy =
          role === 'lender'
            ? `${appUser.full_name || 'BRE Officer'} · ${lenderName}`
            : role === 'ca'
              ? appUser.full_name || current.ca.name
              : appUser.full_name || 'SME Owner';
        return {
          ...current,
          cashBridge: { ...bridge, buckets: nextBuckets, lenderHaircutPct, updatedAt, updatedBy },
        };
      });
    },
    [appUser, role, updateProfile],
  );

  const attestCashBridge = useCallback(
    async (profileId: ProfileId, attested: boolean) => {
      const target = stateRef.current.profiles[profileId];
      if (!target) return;
      const nowDate = new Date();
      const haircut = target.cashBridge.lenderHaircutPct;
      const caName = appUser.full_name || target.ca.name;
      updateProfile(profileId, (current) => ({
        ...current,
        cashBridge: {
          ...current.cashBridge,
          caAttested: attested,
          caAttestedAt: attested ? nowDate.toISOString() : undefined,
          caAttestedBy: attested ? caName : undefined,
          updatedAt: nowDate.toISOString(),
          updatedBy: caName,
        },
      }));
      await appendAudit(profileId, {
        actor: 'CA',
        action: 'cash_bridge_attested',
        detail: attested
          ? `${caName} verified & attested the Cash Book for ${target.legalName} — cash book turnover ${formatLakhs(target.cashBridge.buckets.cashBookSales)} is now eligible for underwriting at ${100 - haircut}% weight (${haircut}% lender haircut).`
          : `${caName} withdrew Cash Book attestation for ${target.legalName} — cash book turnover is excluded from underwriting (0% weight) until re-attested.`,
      });
      await appendChainEvent(
        profileId,
        'ca_cash_book_attested',
        {
          attested,
          cashBookSales: target.cashBridge.buckets.cashBookSales,
          haircutPct: haircut,
          caName,
        },
        {
          description: attested
            ? `Cash Book attested by ${caName} — ${formatLakhs(target.cashBridge.buckets.cashBookSales)} cash turnover accepted at ${100 - haircut}%`
            : `Cash Book attestation withdrawn by ${caName}`,
        },
      );
      await persistVaultNow(profileId);
      toast(
        attested
          ? `Cash Book verified & attested — ${formatLakhs(target.cashBridge.buckets.cashBookSales)} cash turnover now accepted at ${100 - haircut}% weight.`
          : 'Cash Book attestation withdrawn — cash turnover excluded from underwriting.',
        attested ? 'success' : 'info',
      );
    },
    [appUser.full_name, appendAudit, appendChainEvent, persistVaultNow, toast, updateProfile],
  );

  const saveCashBookFile = useCallback(
    async (profileId: ProfileId, file: CashBridgeFile, rawFile: File) => {
      const target = stateRef.current.profiles[profileId];
      if (!target) return;
      const nowDate = new Date();
      const oldDocId = target.cashBridge.cashBookFile?.docId;
      const oldStoragePath = target.cashBridge.cashBookFile?.storagePath;
      const storagePath = await uploadDocumentToStorage(profileId, 'cash_book', rawFile, file.name, file.mimeType);
      const row = await insertDocumentRow({
        lockerId: profileId,
        category: 'cash_book',
        docType: 'Cash Book / Ledger',
        fileName: file.name,
        storagePath,
        fileSize: rawFile.size || file.size,
        sha256: file.sha256,
        uploadedBy: appUser.id,
        parsedSummary: {
          _doc: persistDocumentSummaryMeta({
            period: 'Cash Book',
            issuer: appUser.full_name || 'SME Owner',
            source: 'upload',
            health: 'healthy',
            verified: true,
            note: 'Cash Book / Ledger uploaded to private Supabase Storage; SHA-256 computed in-browser.',
            mimeType: file.mimeType,
            category: 'Cash Book / Ledger',
          }),
        },
      });
      const nextFile: CashBridgeFile = {
        ...file,
        uploadedAt: row.created_at,
        storagePath: row.storage_path,
        docId: row.id,
      };
      updateProfile(profileId, (current) => ({
        ...current,
        cashBridge: {
          ...current.cashBridge,
          cashBookFile: nextFile,
          updatedAt: nowDate.toISOString(),
          updatedBy: appUser.full_name || 'SME Owner',
        },
      }));
      if (oldDocId || oldStoragePath) {
        await deleteDocumentRowsByIds(oldDocId ? [oldDocId] : [], oldStoragePath ? [oldStoragePath] : []);
      }
      await appendAudit(profileId, {
        actor: 'SME Owner',
        action: 'cash_book_uploaded',
        detail: `Uploaded Cash Book / Ledger "${file.name}" (${file.mimeType || 'file'}) to private Storage (cash_book) — client-side SHA-256 ${file.sha256.slice(0, 16)}… verified.`,
        token: file.sha256,
      });
      await appendChainEvent(
        profileId,
        'document_uploaded',
        {
          docId: row.id,
          name: file.name,
          category: 'Cash Book / Ledger',
          bucket: 'cash_book',
          sha256: file.sha256,
        },
        { description: `Cash Book / Ledger uploaded — ${file.name}` },
      );
      await persistVaultNow(profileId);
      toast(`Cash Book / Ledger uploaded — SHA-256 ${file.sha256.slice(0, 12)}… verified and stored in private Storage.`, 'success');
    },
    [appUser, appendAudit, appendChainEvent, persistVaultNow, toast, updateProfile],
  );

  const addCashComplianceEntry = useCallback(
    async (profileId: ProfileId, input: CashEntryInput): Promise<CashComplianceEntry> => {
      const target = stateRef.current.profiles[profileId];
      if (!target) throw new Error('Business profile not found.');
      const party = input.party.trim();
      const amount = round2(Number(input.amountRupees));
      if (!party) throw new Error('Enter the party name or cash entry description.');
      if (!Number.isFinite(amount) || amount <= 0) throw new Error('Enter a valid cash amount in ₹.');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) throw new Error('Enter a valid entry date.');
      const entry: CashComplianceEntry = {
        id: makeId('cash'),
        type: input.type,
        date: input.date,
        party,
        amountRupees: amount,
        note: input.note?.trim() || undefined,
        createdAt: new Date().toISOString(),
      };
      const combinedEntries = [entry, ...target.cashBridge.entries];
      const evaluation = evaluateCashCompliance(combinedEntries);
      const entryFlagged = evaluation.flags.some((flag) => flag.entryId === entry.id);
      updateProfile(profileId, (current) => ({
        ...current,
        cashBridge: {
          ...current.cashBridge,
          entries: [entry, ...current.cashBridge.entries],
          updatedAt: entry.createdAt,
          updatedBy: appUser.full_name || 'SME Owner',
        },
      }));
      const token = await sha256Hex(stableStringify({ profileId, entry, nonce: randomHex(8) }));
      await appendAudit(profileId, {
        actor: 'SME Owner',
        action: 'cash_entry_logged',
        detail: `Logged cash entry — ${input.type.replace(/_/g, ' ')} · ${party} · ₹${amount.toLocaleString('en-IN')} on ${entry.date}. ${
          entryFlagged ? 'Cash compliance checker flagged a statutory limit breach.' : 'Within statutory cash limits.'
        }`,
        token,
      });
      toast(
        entryFlagged
          ? 'Cash entry logged — statutory cash limit breach flagged.'
          : 'Cash entry logged — within statutory cash limits.',
        entryFlagged ? 'warning' : 'success',
      );
      return entry;
    },
    [appUser.full_name, appendAudit, toast, updateProfile],
  );

  const removeCashComplianceEntry = useCallback(
    async (profileId: ProfileId, entryId: string) => {
      const target = stateRef.current.profiles[profileId];
      const entry = target?.cashBridge.entries.find((item) => item.id === entryId);
      if (!target || !entry) return;
      updateProfile(profileId, (current) => ({
        ...current,
        cashBridge: {
          ...current.cashBridge,
          entries: current.cashBridge.entries.filter((item) => item.id !== entryId),
          updatedAt: new Date().toISOString(),
          updatedBy: appUser.full_name || 'SME Owner',
        },
      }));
      await appendAudit(profileId, {
        actor: 'SME Owner',
        action: 'cash_entry_removed',
        detail: `Removed cash entry — ${entry.type.replace(/_/g, ' ')} · ${entry.party} · ₹${entry.amountRupees.toLocaleString('en-IN')} on ${entry.date}.`,
      });
      toast('Cash entry removed — compliance check recalculated.', 'info');
    },
    [appUser.full_name, appendAudit, toast, updateProfile],
  );

  /* --------------------------- insurance --------------------------- */
  const updateInsuranceRequirement = useCallback(
    async (
      patch: Partial<Pick<InsuranceRequirement, 'coverType' | 'hypothecationBankName' | 'addons' | 'loanFacility'>>,
    ) => {
      const profileId = stateRef.current.activeProfileId;
      const current = stateRef.current.profiles[profileId];
      if (!current) return;
      const nowDate = new Date();
      const lenderName = getLender(stateRef.current.activeLenderId).name;
      const next: InsuranceRequirement = {
        ...current.insurance.requirement,
        ...patch,
        updatedAt: nowDate.toISOString(),
        updatedBy:
          role === 'lender'
            ? `${appUser.full_name || 'BRE Officer'} · ${appUser.org_name || lenderName}`
            : appUser.full_name || 'SME Owner',
      };
      updateProfile(profileId, (profileCurrent) => ({
        ...profileCurrent,
        insurance: { ...profileCurrent.insurance, requirement: next },
      }));
      await appendAudit(profileId, {
        actor: role === 'lender' ? 'Lender' : 'SME Owner',
        action: 'insurance_requirement_updated',
        detail: `Bank-insisted insurance requirement updated — ${COVER_TYPE_SHORT[next.coverType]} · hypothecation / Loss Payee in favour of ${next.hypothecationBankName} · add-ons: ${next.addons.join(', ') || 'None'}.`,
        lenderId: role === 'lender' ? stateRef.current.activeLenderId : undefined,
      });
      await persistVaultNow(profileId);
      toast(
        role === 'lender'
          ? 'Insurance requirement synced to the SME Owner Insurance tab.'
          : 'Insurance requirement updated.',
        'success',
      );
    },
    [appUser, role, appendAudit, persistVaultNow, toast, updateProfile],
  );

  const activateInsurancePlan = useCallback(
    async (plan: InsurancePlan, sumInsuredLakhs: number): Promise<InsurancePolicy> => {
      const profileId = stateRef.current.activeProfileId;
      const current = stateRef.current.profiles[profileId];
      if (!current) throw new Error('Business profile not found.');
      const nowDate = new Date();
      const requirement = current.insurance.requirement;
      const policyNumber = `${plan.insurerShort}/${plan.coverType}/${nowDate.getFullYear()}/${Math.floor(100000 + Math.random() * 900000)}`;
      const built = buildPolicyFromPlan({
        plan,
        sumInsuredLakhs,
        requirement,
        borrowerName: current.legalName,
        now: nowDate,
        policyNumber,
      });
      const verificationHash = await sha256Hex(stableStringify({ ...built, verificationHash: '' }));
      const policyWithHash: InsurancePolicy = { ...built, verificationHash };
      const preview = JSON.stringify(
        {
          sandbox: false,
          recordType: 'insurance_policy_schedule',
          marketplace: 'sme.bom.ae',
          borrower: { id: current.id, name: current.legalName, gstin: current.gstin, pan: current.pan },
          policy: policyWithHash,
        },
        null,
        2,
      );
      const docSha = await sha256Hex(preview);
      const docName = `${plan.insurerShort}_${plan.coverType}_Policy_${policyNumber.replace(/[^A-Za-z0-9]+/g, '-')}.json`;
      const row = await insertDocumentRow({
        lockerId: profileId,
        category: 'insurance',
        docType: 'Insurance Policy',
        fileName: docName,
        storagePath: '',
        fileSize: preview.length,
        sha256: docSha,
        uploadedBy: appUser.id,
        parsedSummary: {
          _doc: persistDocumentSummaryMeta({
            period: `${policyWithHash.coverType} · ${policyNumber}`,
            issuer: policyWithHash.insurerName,
            source: 'demo',
            health: 'healthy',
            verified: true,
            note: 'Policy schedule generated from the sme.bom.ae insurer marketplace. SHA-256 covers the schedule with verificationHash set to empty.',
            mimeType: 'application/json',
            preview,
            category: 'Insurance Policy',
          }),
        },
      });
      const policy: InsurancePolicy = { ...policyWithHash, docId: row.id };
      const doc: VaultDocument = {
        id: row.id,
        name: docName,
        category: 'Insurance Policy',
        period: `${policy.coverType} · ${policy.policyNumber}`,
        issuer: policy.insurerName,
        mimeType: 'application/json',
        size: row.file_size ?? preview.length,
        sha256: docSha,
        uploadedAt: row.created_at,
        source: 'demo',
        health: 'healthy',
        verified: true,
        hasBlob: false,
        storagePath: undefined,
        preview,
        note: 'Policy schedule generated from the sme.bom.ae insurer marketplace.',
      };
      const oldInsuranceDocs = current.docs.filter((item) => item.category === 'Insurance Policy');
      updateProfile(profileId, (profileCurrent) => ({
        ...profileCurrent,
        insurance: { ...profileCurrent.insurance, policy },
        docs: [doc, ...profileCurrent.docs.filter((item) => item.category !== 'Insurance Policy')],
      }));
      await deleteDocumentRowsByIds(
        oldInsuranceDocs.map((item) => item.id),
        oldInsuranceDocs.map((item) => item.storagePath ?? '').filter(Boolean),
      );
      await appendAudit(profileId, {
        actor: 'SME Owner',
        action: 'insurance_policy_activated',
        detail: `Activated ${plan.insurerName} plan "${plan.planName}" (${plan.coverType}) — sum insured ${formatLakhs(sumInsuredLakhs)}; Bank Hypothecation clause added in favour of ${requirement.hypothecationBankName}.`,
        token: verificationHash,
      });
      await appendChainEvent(
        profileId,
        'insurance_policy_activated',
        {
          policyId: policy.id,
          planId: plan.id,
          planName: plan.planName,
          insurerName: plan.insurerName,
          coverType: plan.coverType,
          sumInsuredLakhs,
          policyNumber,
          source: 'marketplace',
          verificationHash,
        },
        { description: `Insurance policy activated — ${plan.insurerName} ${plan.coverType}, sum insured ${formatLakhs(sumInsuredLakhs)}` },
      );
      await persistVaultNow(profileId);
      toast(
        `Policy activated — ${plan.insurerName} ${plan.coverType} with Bank Hypothecation clause in favour of ${requirement.hypothecationBankName}.`,
        'success',
      );
      return policy;
    },
    [appUser.id, appendAudit, appendChainEvent, persistVaultNow, toast, updateProfile],
  );

  const saveUploadedInsurancePolicy = useCallback(
    async (policy: InsurancePolicy, doc: VaultDocument, file: File) => {
      const profileId = stateRef.current.activeProfileId;
      const current = stateRef.current.profiles[profileId];
      if (!current) return;
      const oldInsuranceDocs = current.docs.filter((item) => item.category === 'Insurance Policy');
      const mimeType = doc.mimeType || file.type || 'application/octet-stream';
      const storagePath = await uploadDocumentToStorage(profileId, 'insurance', file, doc.name, mimeType);
      const row = await insertDocumentRow({
        lockerId: profileId,
        category: 'insurance',
        docType: 'Insurance Policy',
        fileName: doc.name,
        storagePath,
        fileSize: file.size || doc.size,
        sha256: doc.sha256,
        uploadedBy: appUser.id,
        parsedSummary: {
          _doc: persistDocumentSummaryMeta({
            period: doc.period,
            issuer: doc.issuer,
            source: 'upload',
            health: 'healthy',
            verified: true,
            note: doc.note,
            mimeType,
            category: 'Insurance Policy',
          }),
        },
      });
      const docNext: VaultDocument = {
        ...doc,
        id: row.id,
        size: row.file_size ?? doc.size,
        sha256: row.sha256_hash ?? doc.sha256,
        storagePath: row.storage_path,
        hasBlob: false,
        uploadedAt: row.created_at,
        mimeType,
      };
      const policyNext: InsurancePolicy = {
        ...policy,
        docId: row.id,
        file: policy.file
          ? { ...policy.file, hasBlob: false, mimeType, sha256: doc.sha256 }
          : { name: doc.name, size: file.size || doc.size, mimeType, sha256: doc.sha256, hasBlob: false },
      };
      updateProfile(profileId, (profileCurrent) => ({
        ...profileCurrent,
        insurance: { ...profileCurrent.insurance, policy: policyNext },
        docs: [docNext, ...profileCurrent.docs.filter((item) => item.category !== 'Insurance Policy')],
      }));
      await deleteDocumentRowsByIds(
        oldInsuranceDocs.map((item) => item.id),
        oldInsuranceDocs.map((item) => item.storagePath ?? '').filter(Boolean),
      );
      await appendAudit(profileId, {
        actor: 'SME Owner',
        action: 'insurance_policy_uploaded',
        detail: `Uploaded existing ${policy.insurerName} ${policy.coverType} policy ${policy.policyNumber} — sum insured ${formatLakhs(policy.sumInsuredLakhs)}; Bank Hypothecation clause ${policy.hypothecation.included ? `in favour of ${policy.hypothecation.bankName}` : 'not attached'}.`.replace('Hypothecation', 'Hypothecation'),
        token: policy.verificationHash,
      });
      await appendChainEvent(
        profileId,
        'document_uploaded',
        {
          docId: docNext.id,
          name: docNext.name,
          category: 'Insurance Policy',
          bucket: 'insurance',
          sha256: docNext.sha256,
        },
        { description: `Insurance policy file uploaded — ${docNext.name}` },
      );
      await appendChainEvent(
        profileId,
        'insurance_policy_activated',
        {
          policyId: policyNext.id,
          planName: policyNext.planName,
          insurerName: policyNext.insurerName,
          coverType: policyNext.coverType,
          sumInsuredLakhs: policyNext.sumInsuredLakhs,
          policyNumber: policyNext.policyNumber,
          source: 'upload',
          verificationHash: policyNext.verificationHash,
        },
        { description: `Uploaded insurance policy activated — ${policyNext.insurerName} ${policyNext.coverType} (${policyNext.policyNumber})` },
      );
      await persistVaultNow(profileId);
      toast(`Policy uploaded and SHA-256 verified — ${policyNext.policyNumber} added to Active Policy Vault.`, 'success');
    },
    [appUser.id, appendAudit, appendChainEvent, persistVaultNow, toast, updateProfile],
  );

  const toggleInsurancePlanPublished = useCallback(
    async (planId: string, published: boolean) => {
      try {
        const row = await updateInsurancePlanPublished(planId, published);
        const plan = mapPlanRow(row);
        const prev = stateRef.current;
        const nextState: AppState = {
          ...prev,
          publishedInsurancePlans: { ...prev.publishedInsurancePlans, [planId]: published },
          insurancePlans: (prev.insurancePlans ?? []).map((item) =>
            item.id === planId ? { ...item, publishedByDefault: published } : item,
          ),
        };
        stateRef.current = nextState;
        setState(nextState);
        toast(
          `${plan.planName} ${published ? 'published on' : 'unpublished from'} the insurer marketplace.`,
          published ? 'success' : 'info',
        );
      } catch (error) {
        toast(error instanceof Error ? error.message : 'Could not update plan publication.', 'error');
      }
    },
    [toast],
  );

  const addInsurancePlan = useCallback(
    async (input: NewInsurancePlanInput): Promise<InsurancePlan> => {
      const row = await insertInsurancePlanRow(input);
      const plan = mapPlanRow(row);
      const prev = stateRef.current;
      const nextState: AppState = {
        ...prev,
        insurancePlans: [...(prev.insurancePlans ?? []).filter((item) => item.id !== plan.id), plan],
        publishedInsurancePlans: { ...prev.publishedInsurancePlans, [plan.id]: plan.publishedByDefault !== false },
      };
      stateRef.current = nextState;
      setState(nextState);
      toast(`${plan.insurerName} — ${plan.planName} published to the insurer marketplace.`, 'success');
      return plan;
    },
    [toast],
  );

  /* ------------------------ contact & queries ---------------------- */
  const sendContactMessage = useCallback(
    async (input: ContactMessageInput): Promise<ContactActivity> => {
      const profileId = stateRef.current.activeProfileId;
      const timestamp = new Date().toISOString();
      const messageHash = await sha256Hex(
        JSON.stringify({
          lockerId: profileId,
          senderId: appUser.id,
          channel: input.channel,
          recipientEmail: input.recipientEmail,
          subject: input.subject,
          body: input.body,
          timestamp,
        }),
      );
      const recipientRole: 'ca' | 'bank' = input.channel === 'ca' ? 'ca' : 'bank';
      const row = await insertMessageRow({
        lockerId: profileId,
        senderId: appUser.id,
        senderRole: 'sme',
        recipientRole,
        recipientDmail: input.recipientEmail.trim() || null,
        subject: input.subject,
        body: input.body,
        messageHash,
        messageType: `contact_${input.channel}`,
      });
      const entry: ContactActivity = {
        id: row.id,
        timestamp: row.created_at,
        channel: input.channel,
        recipientName: input.recipientName,
        recipientEmail: input.recipientEmail,
        organization: input.organization,
        subject: input.subject,
        body: input.body,
        status: 'sent_sandbox',
        direction: 'outgoing',
        token: row.message_hash ?? messageHash,
      };
      updateProfile(profileId, (current) => ({
        ...current,
        contactActivity: [entry, ...current.contactActivity],
      }));
      await appendAudit(profileId, {
        actor: 'SME Owner',
        action: 'contact_message_sent',
        detail: `Message sent to ${input.recipientName} (${input.organization}) via Contact Desk — "${input.subject}". Saved to locker_messages with SHA-256 message hash.`,
        token: messageHash,
      });
      await persistVaultNow(profileId);
      toast(`Message sent to ${input.recipientName} and saved to the locker message thread.`, 'success');
      return entry;
    },
    [appUser.id, appendAudit, persistVaultNow, toast, updateProfile],
  );

  const raiseClarification = useCallback(
    async (profileId: ProfileId, input: RaiseClarificationInput): Promise<ClarificationRequest> => {
      const target = stateRef.current.profiles[profileId];
      if (!target) throw new Error('Business profile not found.');
      const timestamp = new Date().toISOString();
      const subject = input.subject.trim();
      const detail = input.detail.trim();
      if (!subject || !detail) throw new Error('Enter both a subject and the clarification detail.');
      const messageHash = await sha256Hex(
        JSON.stringify({
          lockerId: profileId,
          source: input.source,
          senderId: appUser.id,
          subject,
          detail,
          timestamp,
        }),
      );
      const lenderName = getLender(stateRef.current.activeLenderId).name;
      const isCa = input.source === 'ca';
      const requestedBy = isCa ? appUser.full_name || 'Chartered Accountant' : `${lenderName} · ${appUser.full_name || 'BRE Officer'}`;
      const organization = isCa ? appUser.org_name || 'Chartered Accountant'.replace('Chartered', 'Chartered') : lenderName;
      const activitySubject = isCa ? `Clarification request: ${subject}` : `Bank query: ${subject}`;
      const recipientDmail = target.ownerEmail || (await fetchOwnerEmailForLocker(profileId));
      let row;
      try {
        row = await insertMessageRow({
          lockerId: profileId,
          senderId: appUser.id,
          senderRole: isCa ? 'ca' : 'bank',
          recipientRole: 'sme',
          recipientDmail,
          subject: activitySubject,
          body: detail,
          messageHash,
          messageType: isCa ? 'ca_query' : 'bank_query',
        });
      } catch (error) {
        throw new Error(error instanceof Error ? `Could not send query: ${error.message}` : 'Could not send query.');
      }
      const request: ClarificationRequest = {
        id: makeId('clr'),
        source: input.source,
        category: input.category,
        subject,
        detail,
        requestedBy,
        organization,
        requestedAt: row.created_at,
        status: 'open',
        token: messageHash,
        contactActivityId: row.id,
      };
      const activity: ContactActivity = {
        id: row.id,
        timestamp: row.created_at,
        channel: isCa ? 'ca' : 'bank',
        recipientName: requestedBy,
        recipientEmail: appUser.email || '',
        organization,
        subject: activitySubject,
        body: detail,
        status: 'received_sandbox',
        direction: 'incoming',
        relatedClarificationId: request.id,
        token: row.message_hash ?? messageHash,
      };
      updateProfile(profileId, (current) => ({
        ...current,
        clarifications: [request, ...current.clarifications],
        contactActivity: [activity, ...current.contactActivity],
      }));
      await appendAudit(profileId, {
        actor: isCa ? 'CA' : 'Lender',
        action: isCa ? 'ca_query_raised' : 'bank_query_raised',
        detail: isCa
          ? `${requestedBy} raised a clarification request and put ${target.legalName} on file hold — "${subject}". Pushed to the SME dashboard, Contact Desk and locker_messages.`
          : `${requestedBy} raised a bank query on ${target.legalName} — "${subject}". Sent to the SME Contact Desk and locker_messages.`,
        token: messageHash,
        lenderId: isCa ? undefined : stateRef.current.activeLenderId,
      });
      await persistVaultNow(profileId);
      toast(
        isCa
          ? `Clarification sent to ${target.shortName} — file is on hold until resolved.`
          : `Bank query sent to ${target.shortName}'s Contact Desk.`,
        'success',
      );
      return request;
    },
    [appUser, appendAudit, persistVaultNow, toast, updateProfile],
  );

  const resolveClarification = useCallback(
    async (profileId: ProfileId, clarificationId: string) => {
      const target = stateRef.current.profiles[profileId];
      const query = target?.clarifications.find((item) => item.id === clarificationId);
      if (!target || !query || query.status === 'resolved') return;
      const resolvedAt = new Date().toISOString();
      updateProfile(profileId, (current) => ({
        ...current,
        clarifications: current.clarifications.map((item) =>
          item.id === clarificationId
            ? { ...item, status: 'resolved', resolvedAt, resolvedBy: appUser.full_name || 'SME Owner' }
            : item,
        ),
      }));
      await appendAudit(profileId, {
        actor: 'SME Owner',
        action: 'clarification_resolved',
        detail: `Resolved clarification request from ${query.requestedBy} (${query.organization}) — "${query.subject}".`,
        token: query.token,
      });
      toast(
        query.source === 'ca'
          ? 'Clarification marked resolved — the CA file hold is lifted.'
          : 'Bank query marked resolved.',
        'success',
      );
    },
    [appUser.full_name, appendAudit, toast, updateProfile],
  );

  /* --------------------------- profile ----------------------------- */
  const updateBusinessProfile = useCallback(
    (
      patch: Partial<
        Pick<Profile, 'gstin' | 'pan' | 'addressLine' | 'city' | 'state' | 'pincode' | 'udyam' | 'cin' | 'entityType' | 'geoTag'>
      >,
    ) => {
      const profileId = stateRef.current.activeProfileId;
      updateProfile(profileId, (current) => ({ ...current, ...patch }));
      const columnPatch: Partial<
        Pick<import('../lib/supabaseStore').DbLockerRow, 'gstin' | 'pan' | 'pin_code' | 'city' | 'state'>
      > = {};
      if (patch.gstin !== undefined) columnPatch.gstin = patch.gstin;
      if (patch.pan !== undefined) columnPatch.pan = patch.pan;
      if (patch.pincode !== undefined) columnPatch.pin_code = patch.pincode;
      if (patch.city !== undefined) columnPatch.city = patch.city;
      if (patch.state !== undefined) columnPatch.state = patch.state;
      if (Object.keys(columnPatch).length > 0) {
        void updateLockerColumns(profileId, columnPatch).catch((error) => {
          console.warn('[locker] could not sync business columns', error);
        });
      }
      const summary = [
        patch.gstin ? `GSTIN ${patch.gstin}` : '',
        patch.pincode ? `PIN ${patch.pincode}` : '',
        patch.city ? `${patch.city}${patch.state ? `, ${patch.state}` : ''}` : '',
        patch.udyam ? `Udyam ${patch.udyam}` : '',
        patch.cin ? `CIN ${patch.cin}` : '',
        patch.entityType ? `entity ${patch.entityType}` : '',
        patch.geoTag ? `geo-tag ${patch.geoTag.latitude.toFixed(5)}, ${patch.geoTag.longitude.toFixed(5)}` : '',
      ]
        .filter(Boolean)
        .join(' · ');
      void appendAudit(profileId, {
        actor: 'SME Owner',
        action: 'business_profile_updated',
        detail: `Business profile / collateral address updated${summary ? ` — ${summary}` : ''}.`,
      });
      toast('Business profile updated.', 'success');
    },
    [appendAudit, toast, updateProfile],
  );

  const saveGeoTag = useCallback(
    async (input: {
      latitude: number;
      longitude: number;
      displayName?: string;
      district?: string;
      city?: string;
      state?: string;
      postcode?: string;
      country?: string;
      source: 'live' | 'offline';
      target?: 'business' | 'collateral';
    }) => {
      const profileId = stateRef.current.activeProfileId;
      const current = stateRef.current.profiles[profileId];
      if (!current) throw new Error('Business profile not found.');
      const capturedAt = new Date().toISOString();
      const geoTag = {
        latitude: input.latitude,
        longitude: input.longitude,
        displayName: input.displayName || undefined,
        district: input.district || undefined,
        city: input.city || input.district || undefined,
        state: input.state || undefined,
        postcode: input.postcode || undefined,
        country: input.country || undefined,
        capturedAt,
        source: input.source,
        target: input.target ?? 'business',
      };
      const nextCity = current.city && current.city !== '—' ? current.city : input.city || input.district || current.city;
      const nextState = current.state && current.state !== '—' ? current.state : input.state || current.state;
      const nextPincode = current.pincode && current.pincode.trim() ? current.pincode : input.postcode || current.pincode;
      updateProfile(profileId, (prof) => ({
        ...prof,
        geoTag,
        city: nextCity,
        state: nextState,
        pincode: nextPincode,
      }));
      const columnPatch: Partial<
        Pick<import('../lib/supabaseStore').DbLockerRow, 'pin_code' | 'city' | 'state'>
      > = {};
      if (nextPincode && nextPincode !== current.pincode) columnPatch.pin_code = nextPincode;
      if (nextCity && nextCity !== current.city) columnPatch.city = nextCity;
      if (nextState && nextState !== current.state) columnPatch.state = nextState;
      if (Object.keys(columnPatch).length > 0) {
        void updateLockerColumns(profileId, columnPatch).catch((error) => {
          console.warn('[locker] could not sync geo-tag address columns', error);
        });
      }
      const placeLabel = [input.district, input.state].filter(Boolean).join(', ') || input.displayName || 'captured coordinates';
      await appendAudit(profileId, {
        actor: 'SME Owner',
        action: 'geo_tagged',
        detail: `Business / collateral location geo-tagged — ${input.latitude.toFixed(5)}, ${input.longitude.toFixed(5)} (${placeLabel}; ${input.source === 'live' ? 'OpenStreetMap Nominatim reverse geocode' : 'offline coordinates only'}; target ${input.target ?? 'business'}).`,
      });
      await appendChainEvent(
        profileId,
        'GEO_TAG_SAVED',
        {
          latitude: input.latitude,
          longitude: input.longitude,
          displayName: input.displayName ?? null,
          district: input.district ?? null,
          state: input.state ?? null,
          postcode: input.postcode ?? null,
          source: input.source,
          target: input.target ?? 'business',
          capturedAt,
        },
        { description: `Geo-tag captured — ${placeLabel}` },
      );
      await persistVaultNow(profileId);
      toast(`Location geo-tagged${placeLabel ? ` — ${placeLabel}` : ''}. Saved to vault_data and audit chain.`, 'success');
    },
    [appendAudit, appendChainEvent, persistVaultNow, toast, updateProfile],
  );

  /* -------------------------- certifications ----------------------- */
  const certifyFinancials = useCallback(
    async (profileId: ProfileId): Promise<CaCertification> => {
      const target = stateRef.current.profiles[profileId];
      if (!target) throw new Error('Business profile not found.');
      const certifiedAt = new Date();
      const periods = getPeriodLabels(certifiedAt);
      const financialYear = periods.bs.replace(' (Audited)', '');
      const coreDocs = target.docs.filter((doc) => DOC_CATEGORIES.includes(doc.category));
      const statementHash = await sha256Hex(
        stableStringify({
          profileId,
          pan: target.pan,
          financials: target.financials,
          documentHashes: coreDocs.map((doc) => doc.sha256),
          financialYear,
        }),
      );
      const membershipNo = (appUser.credential_id || '').replace(/\D/g, '') || CA_MEMBERSHIP_NO;
      const caName = appUser.full_name || target.ca.name || 'Chartered Accountant';
      const caFirm = appUser.org_name || target.ca.firm || 'Chartered Accountant';
      const udin = generateSimulatedUdin(membershipNo, certifiedAt);
      const stampHash = await sha256Hex(
        stableStringify({
          udin,
          pan: target.pan,
          caName,
          caFirm,
          membershipNo,
          statementHash,
          financialYear,
          certifiedAt: certifiedAt.toISOString(),
        }),
      );
      const certification: CaCertification = {
        udin,
        stampHash,
        statementHash,
        certifiedAt: certifiedAt.toISOString(),
        certifiedBy: caName,
        caName,
        caFirm,
        membershipNo,
        financialYear,
      };
      updateProfile(profileId, (current) => ({
        ...current,
        caCertification: certification,
        ca: { ...current.ca, name: caName, firm: caFirm, email: appUser.email || current.ca.email },
      }));
      await appendAudit(profileId, {
        actor: 'CA',
        action: 'ca_certified',
        detail: `${caName} (${caFirm}, M.No. ${membershipNo}) certified ${financialYear} financials for ${target.legalName} — UDIN ${udin} attached; locker status set to CA-Certified.`,
        token: stampHash,
      });
      await appendChainEvent(
        profileId,
        'ca_udin_issued',
        {
          udin,
          stampHash,
          statementHash,
          financialYear,
          caName,
          caFirm,
          membershipNo,
        },
        { description: `CA UDIN ${udin} issued by ${caName} for ${financialYear} financials` },
      );
      await persistVaultNow(profileId);
      toast(`Financials certified — UDIN ${udin} attached to ${target.shortName}; locker status is CA-Certified.`, 'success');
      return certification;
    },
    [appUser, appendAudit, appendChainEvent, persistVaultNow, toast, updateProfile],
  );

  const certifyBankCertificate = useCallback(
    async (profileId: ProfileId, type: CaBankCertificateType): Promise<CaBankCertificate> => {
      const target = stateRef.current.profiles[profileId];
      if (!target) throw new Error('Business profile not found.');
      const certifiedAt = new Date();
      const membershipNo = (appUser.credential_id || '').replace(/\D/g, '') || CA_MEMBERSHIP_NO;
      const profileForCert: Profile = {
        ...target,
        ca: {
          ...target.ca,
          name: appUser.full_name || target.ca.name,
          firm: appUser.org_name || target.ca.firm,
          email: appUser.email || target.ca.email,
        },
      };
      const certificate = await buildBankCertificate({ profile: profileForCert, type, certifiedAt, membershipNo });
      updateProfile(profileId, (current) => ({
        ...current,
        caBankCertificates: [certificate, ...current.caBankCertificates.filter((item) => item.type !== type)],
      }));
      await appendAudit(profileId, {
        actor: 'CA',
        action: 'ca_bank_certificate_certified',
        detail: `${certificate.caName} certified ${certificate.label} for ${target.legalName} (${certificate.financialYear}) — UDIN ${certificate.udin} attached; synced live to the Bank BRE Pack.`,
        token: certificate.stampHash,
      });
      await appendChainEvent(
        profileId,
        'ca_udin_issued',
        {
          udin: certificate.udin,
          type,
          label: certificate.label,
          stampHash: certificate.stampHash,
          statementHash: certificate.statementHash,
          financialYear: certificate.financialYear,
          caName: certificate.caName,
          caFirm: certificate.caFirm,
          membershipNo,
        },
        { description: `CA bank certificate UDIN ${certificate.udin} issued — ${certificate.label}` },
      );
      await persistVaultNow(profileId);
      toast(
        `${getBankCertificateDefinition(type).shortLabel} certified — UDIN ${certificate.udin} synced to the BRE Pack.`,
        'success',
      );
      return certificate;
    },
    [appUser, appendAudit, appendChainEvent, persistVaultNow, toast, updateProfile],
  );

  const toggleStatutoryChecklist = useCallback(
    async (profileId: ProfileId, itemId: StatutoryChecklistId, done: boolean) => {
      const target = stateRef.current.profiles[profileId];
      const item = target?.statutoryChecklist.find((entry) => entry.id === itemId);
      if (!target || !item || !item.applicable) return;
      const updatedAt = new Date().toISOString();
      const updatedBy = appUser.full_name || target.ca.name;
      updateProfile(profileId, (current) => ({
        ...current,
        statutoryChecklist: current.statutoryChecklist.map((entry) =>
          entry.id === itemId
            ? { ...entry, done, completedAt: done ? updatedAt : undefined, updatedBy: done ? updatedBy : undefined }
            : entry,
        ),
      }));
      await appendAudit(profileId, {
        actor: 'CA',
        action: 'ca_checklist_updated',
        detail: `Statutory audit & filing checklist updated for ${target.legalName} — ${item.label}: ${done ? 'marked complete' : 'reopened'}.`,
      });
      toast(`${item.label} ${done ? 'marked complete' : 'reopened'}.`, 'success');
    },
    [appUser.full_name, appendAudit, toast, updateProfile],
  );

  /* -------------------------- BRE decision ------------------------- */
  const recordBreDecision = useCallback(
    async (profileId: ProfileId, input: RecordBreDecisionInput): Promise<BreSanctionDecision> => {
      const target = stateRef.current.profiles[profileId];
      if (!target) throw new Error('Business profile not found.');
      const activeLenderId = stateRef.current.activeLenderId;
      const lenderName = appUser.org_name || getLender(activeLenderId).name;
      const officerLabel = `${appUser.full_name || 'BRE Officer'}${appUser.credential_id ? ` (${appUser.credential_id})` : ''}`;
      const decidedAt = new Date().toISOString();
      let clarification: ClarificationRequest | undefined;
      if (input.decision === 'query_raised') {
        const subject = input.querySubject?.trim() || `Bank query on ${target.legalName} credit proposal`;
        const detail =
          input.queryDetail?.trim() ||
          input.notes.trim() ||
          'Please review the query and respond through Contact Desk.';
        clarification = await raiseClarification(profileId, {
          source: 'bank',
          category: 'document',
          subject,
          detail,
        });
      }
      const label =
        input.decision === 'in_principle_sanction'
          ? 'In-Principle Sanction'
          : input.decision === 'hold'
            ? 'Hold'
            : 'Bank Query';
      const prefix =
        input.decision === 'in_principle_sanction' ? 'IPS' : input.decision === 'hold' ? 'HOLD' : 'QRY';
      const lenderCode = lenderName.replace(/[^A-Za-z0-9]/g, '').slice(0, 8).toUpperCase() || 'BANK';
      const reference = `${prefix}-${lenderCode}-${new Date().getFullYear()}-${Math.floor(100000 + Math.random() * 900000)}`;
      const amountLakhs =
        input.decision === 'in_principle_sanction' &&
        typeof input.amountLakhs === 'number' &&
        Number.isFinite(input.amountLakhs) &&
        input.amountLakhs > 0
          ? round2(input.amountLakhs)
          : undefined;
      const notes =
        input.notes.trim() ||
        (input.decision === 'in_principle_sanction'
          ? 'In-principle sanction subject to satisfactory insurance, CERSAI charge creation and pre-disbursement conditions.'
          : input.decision === 'hold'
            ? 'Proposal put on hold pending clarification / credit committee review.'
            : 'Bank query raised — awaiting SME response through Contact Desk.');
      const token = await sha256Hex(
        stableStringify({
          profileId,
          lenderId: activeLenderId,
          lenderName,
          decision: input.decision,
          amountLakhs: amountLakhs ?? null,
          notes,
          reference,
          decidedAt,
          nonce: randomHex(8),
        }),
      );
      const decision: BreSanctionDecision = {
        id: makeId('dec'),
        decision: input.decision,
        lenderId: activeLenderId,
        lenderName,
        officer: officerLabel,
        decidedAt,
        amountLakhs,
        notes,
        reference,
        token,
        clarificationId: clarification?.id,
      };
      updateProfile(profileId, (current) => ({
        ...current,
        breDecisions: [decision, ...current.breDecisions],
      }));
      await appendAudit(profileId, {
        actor: 'Lender',
        action: 'sanction_decision_recorded',
        detail: `${lenderName} recorded ${label} for ${target.legalName}${amountLakhs ? ` — ${formatLakhs(amountLakhs)}` : ''}. Ref ${reference}. ${notes}`,
        token,
        lenderId: activeLenderId,
      });
      await appendChainEvent(
        profileId,
        'bre_sanction_decision',
        {
          decisionId: decision.id,
          decision: input.decision,
          amountLakhs: amountLakhs ?? null,
          reference,
          notes,
          lenderName,
          officer: officerLabel,
        },
        {
          description: `${lenderName} recorded ${label}${amountLakhs ? ` — ${formatLakhs(amountLakhs)}` : ''} · Ref ${reference}`,
        },
      );
      await persistVaultNow(profileId);
      toast(
        input.decision === 'in_principle_sanction'
          ? `In-Principle Sanction recorded${amountLakhs ? ` — ${formatLakhs(amountLakhs)}` : ''}. Ref ${reference}.`
          : input.decision === 'hold'
            ? `Proposal put on Hold. Ref ${reference}.`
            : `Bank query sent to ${target.shortName}'s Contact Desk. Ref ${reference}.`,
        'success',
      );
      return decision;
    },
    [appUser, appendAudit, appendChainEvent, persistVaultNow, raiseClarification, toast, updateProfile],
  );

  const updateCersaiReadiness = useCallback(
    async (profileId: ProfileId, step: CersaiStepId, value: boolean) => {
      const target = stateRef.current.profiles[profileId];
      if (!target) return;
      const activeLenderId = stateRef.current.activeLenderId;
      const lenderName = appUser.org_name || getLender(activeLenderId).name;
      const updatedAt = new Date().toISOString();
      const stepLabel =
        step === 'collateral_documents_collected'
          ? 'Collateral documents collected'
          : step === 'registry_verification_complete'
            ? 'Registry verification complete'
            : step === 'charge_holder_consent'
              ? 'Charge-holder & borrower consent'
              : 'CERSAI filing acknowledged';
      updateProfile(profileId, (current) => ({
        ...current,
        cersai: {
          ...current.cersai,
          steps: { ...current.cersai.steps, [step]: value },
          updatedAt,
          updatedBy: `${lenderName} · ${appUser.full_name || 'BRE Officer'}`,
        },
      }));
      await appendAudit(profileId, {
        actor: 'Lender',
        action: 'cersai_readiness_updated',
        detail: `CERSAI security-interest readiness updated for ${target.legalName} — ${stepLabel}: ${value ? 'complete' : 'pending'}.`,
        lenderId: activeLenderId,
      });
      toast(`CERSAI readiness updated — ${stepLabel} ${value ? 'marked complete' : 'set pending'}.`, 'success');
    },
    [appUser, appendAudit, toast, updateProfile],
  );

  /* ------------------------ registry verifier ---------------------- */
  const stampRegistryVerification = useCallback(
    async (profileId: ProfileId, docId: string): Promise<{ registryRef: string; stampHash: string } | null> => {
      const target = stateRef.current.profiles[profileId];
      const doc = target?.docs.find((item) => item.id === docId);
      if (!target || !doc) return null;
      if (!REGISTRY_DOC_CATEGORIES.includes(doc.category)) {
        throw new Error('Only Land Patta / Title Deed, Lease Agreement and Trade License records can be registry-stamped.');
      }
      if (doc.govVerified) return null;
      const verifiedAt = new Date().toISOString();
      const stateCode = target.gstin.slice(0, 2) || 'IN';
      const registryRef = `REG-${stateCode}-${new Date().getFullYear()}-${Math.floor(100000 + Math.random() * 900000)}`;
      const verifiedBy = `${appUser.org_name || 'Government / Registry Verifier'} · ${appUser.full_name || 'Registry Verifier'}`;
      const stampHash = await sha256Hex(
        stableStringify({
          documentSha256: doc.sha256,
          registryRef,
          verifiedAt,
          verifiedBy,
          verifierId: appUser.id,
          profileId,
          documentId: doc.id,
        }),
      );
      const govNotes = JSON.stringify({ registryRef, stampHash, verifiedBy, note: '' });
      const row = await updateDocumentGovStatus(docId, {
        gov_status: 'verified',
        gov_verified_by: appUser.id,
        gov_verified_at: verifiedAt,
        gov_notes: govNotes,
      });
      const updatedDoc = mapDocumentRow(row);
      updateProfile(profileId, (current) => ({
        ...current,
        docs: current.docs.map((item) => (item.id === docId ? updatedDoc : item)),
      }));
      await appendAudit(profileId, {
        actor: 'Government Verifier',
        action: 'registry_verified',
        detail: `Registry verification stamped for ${doc.category} (${doc.name}) — ref ${registryRef}.`,
        token: stampHash,
      });
      await appendChainEvent(
        profileId,
        'gov_verified',
        {
          docId,
          category: doc.category,
          name: doc.name,
          registryRef,
          stampHash,
          verifiedBy,
        },
        { description: `Registry verification stamped — ${doc.category} (${doc.name}) · Ref ${registryRef}` },
      );
      toast(`Registry verification stamped — ${doc.category} is now Gov-Verified.`, 'success');
      return { registryRef, stampHash };
    },
    [appUser, appendAudit, appendChainEvent, toast, updateProfile],
  );

  const rejectRegistryVerification = useCallback(
    async (profileId: ProfileId, docId: string, code: RegistryRejectionCode, note?: string) => {
      const target = stateRef.current.profiles[profileId];
      const doc = target?.docs.find((item) => item.id === docId);
      if (!target || !doc) return;
      if (!REGISTRY_DOC_CATEGORIES.includes(doc.category)) {
        throw new Error('Only Land Patta / Title Deed, Lease Agreement and Trade License records can be flagged or rejected.');
      }
      const option = getRejectionOption(code);
      const rejectedAt = new Date().toISOString();
      const rejectedBy = `${appUser.org_name || 'Government / Registry Verifier'} · ${appUser.full_name || 'Registry Verifier'}`;
      const cleanNote = note?.trim() || undefined;
      const govNotes = JSON.stringify({
        code,
        reason: option.label,
        note: cleanNote ?? '',
        rejectedBy,
      });
      const row = await updateDocumentGovStatus(docId, {
        gov_status: 'rejected',
        gov_verified_by: appUser.id,
        gov_verified_at: rejectedAt,
        gov_notes: govNotes,
      });
      const updatedDoc = mapDocumentRow(row);
      updateProfile(profileId, (current) => ({
        ...current,
        docs: current.docs.map((item) => (item.id === docId ? updatedDoc : item)),
      }));
      const token = await sha256Hex(
        stableStringify({
          documentSha256: doc.sha256,
          code,
          note: cleanNote ?? '',
          rejectedAt,
          rejectedBy,
          profileId,
          documentId: doc.id,
        }),
      );
      await appendAudit(profileId, {
        actor: 'Government Verifier',
        action: 'registry_rejected',
        detail: `Registry verification flagged / rejected for ${doc.category} (${doc.name}) — ${option.label}${cleanNote ? `: ${cleanNote}` : ''}. Fix instruction sent to the SME Offline Collateral tab.`,
        token,
      });
      await appendChainEvent(
        profileId,
        'gov_rejected',
        {
          docId,
          category: doc.category,
          name: doc.name,
          code,
          reason: option.label,
          note: cleanNote ?? '',
          rejectedBy,
        },
        { description: `Registry verification rejected — ${doc.category} (${doc.name}) · ${option.label}${cleanNote ? `: ${cleanNote}` : ''}` },
      );
      toast(
        `${doc.category} flagged — rejection reason and fix instruction sent to ${target.shortName}'s Offline Collateral tab.`,
        'warning',
      );
    },
    [appUser, appendAudit, appendChainEvent, toast, updateProfile],
  );

  /* ------------------------ account aggregator --------------------- */
  const linkBankAccounts = useCallback(
    async (accounts: BankAccount[], detail: string) => {
      const profileId = stateRef.current.activeProfileId;
      updateProfile(profileId, (current) => {
        const existing = new Set(current.bankAccounts.map((account) => account.id));
        return {
          ...current,
          bankAccounts: [...current.bankAccounts, ...accounts.filter((account) => !existing.has(account.id))],
          aaLastSyncedAt: new Date().toISOString(),
        };
      });
      await appendAudit(profileId, { actor: 'SME Owner', action: 'aa_linked', detail });
      toast(`${accounts.length} bank account${accounts.length === 1 ? '' : 's'} linked via sandbox AA consent.`, 'success');
    },
    [appendAudit, toast, updateProfile],
  );

  const syncAA = useCallback(async () => {
    const profileId = stateRef.current.activeProfileId;
    const accountCount = stateRef.current.profiles[profileId]?.bankAccounts.length ?? 0;
    updateProfile(profileId, (current) => ({ ...current, aaLastSyncedAt: new Date().toISOString() }));
    await appendAudit(profileId, {
      actor: 'System',
      action: 'aa_synced',
      detail: `Account Aggregator data refreshed for ${accountCount} linked account(s) (sandbox).`,
    });
    toast('AA data refreshed (sandbox) — ratios recalculated.', 'info');
  }, [appendAudit, toast, updateProfile]);

  /* ---------------------------- consent ---------------------------- */
  const createConsent = useCallback(
    async (input: CreateConsentInput): Promise<ConsentGrant> => {
      const profileId = stateRef.current.activeProfileId;
      const lenderName = input.lenderName.trim();
      const lenderEmail = input.lenderEmail.trim().toLowerCase();
      if (!lenderName) throw new Error('Enter the bank / lender name.');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(lenderEmail)) throw new Error('Enter a valid banker email address.');
      if (input.scopes.length === 0) throw new Error('Select at least one data scope to share.');
      const validityDays = Math.min(365, Math.max(1, Math.round(Number(input.validityDays) || 7)));
      const scopes = CONSENT_SCOPES.map((scope) => scope.id).filter((scopeId) =>
        input.scopes.includes(scopeId),
      );
      const row = await insertConsentRow({
        lockerId: profileId,
        lenderName,
        lenderEmail,
        scopes,
        validityDays,
        grantedBy: appUser.id,
      });
      const consent = await mapConsentRow(row);
      updateProfile(profileId, (current) => ({
        ...current,
        consents: [...current.consents, consent],
      }));
      const scopeLabels = scopes.map((scopeId) => getScope(scopeId).label).join(', ');
      await appendAudit(profileId, {
        actor: 'SME Owner',
        action: 'consent_granted',
        detail: `Granted ${lenderName} (${lenderEmail}) access to ${scopeLabels} for ${validityDays} day(s). Expires ${new Date(row.expires_at).toLocaleString('en-IN')}.`,
        token: consent.token,
        lenderId: consent.lenderId,
      });
      await appendChainEvent(
        profileId,
        'consent_granted',
        {
          consentId: row.id,
          lenderName,
          lenderEmail,
          scopes,
          validityDays,
          expiresAt: row.expires_at,
        },
        { description: `Consent granted to ${lenderName} (${lenderEmail}) for ${validityDays} day(s)` },
      );
      await persistVaultNow(profileId);
      toast(
        `Consent granted to ${lenderName} — banker ${lenderEmail} can access this locker via RLS until ${new Date(row.expires_at).toLocaleDateString('en-IN')}.`,
        'success',
      );
      return consent;
    },
    [appUser.id, appendAudit, appendChainEvent, persistVaultNow, toast, updateProfile],
  );

  const revokeConsent = useCallback(
    async (consentId: string) => {
      const profileId = stateRef.current.activeProfileId;
      const target = stateRef.current.profiles[profileId]?.consents.find((consent) => consent.id === consentId);
      if (!target || target.status === 'revoked') return;
      try {
        const row = await revokeConsentRow(consentId);
        const revokedAt = row.revoked_at ?? new Date().toISOString();
        updateProfile(profileId, (current) => ({
          ...current,
          consents: current.consents.map((consent) =>
            consent.id === consentId ? { ...consent, status: 'revoked', revokedAt } : consent,
          ),
        }));
        const lender = getLender(target.lenderId);
        await appendAudit(profileId, {
          actor: 'SME Owner',
          action: 'consent_revoked',
          detail: `Revoked ${lender.name} (${target.lenderEmail ?? 'banker'}) access. Database and file-storage access terminated immediately via RLS.`,
          token: target.token,
          lenderId: target.lenderId,
        });
        await appendChainEvent(
          profileId,
          'consent_revoked',
          {
            consentId,
            lenderName: lender.name,
            lenderEmail: target.lenderEmail ?? null,
            revokedAt,
          },
          { description: `Consent revoked for ${lender.name} (${target.lenderEmail ?? 'banker'})` },
        );
        await persistVaultNow(profileId);
        toast(`${lender.name}'s access revoked immediately.`, 'warning');
      } catch (error) {
        toast(error instanceof Error ? error.message : 'Could not revoke consent.', 'error');
      }
    },
    [appendAudit, appendChainEvent, persistVaultNow, toast, updateProfile],
  );

  /* ------------------------ reverse loan auction ------------------- */
  const publishLoanRfq = useCallback(
    async (input: PublishLoanRfqInput): Promise<LoanRfq> => {
      if (role !== 'sme') throw new Error('Only the SME Owner can publish a loan auction.');
      const prev = stateRef.current;
      const profileId = prev.activeProfileId;
      const current = prev.profiles[profileId];
      if (!current) throw new Error('Business profile not found.');
      const amount = round2(Number(input.requestedAmountLakhs));
      const tenure = Math.round(Number(input.tenureMonths));
      const sector = input.sector.trim();
      if (!input.facilityType) throw new Error('Select a facility type.');
      if (!Number.isFinite(amount) || amount <= 0) throw new Error('Enter a valid requested amount in ₹ Lakhs.');
      if (!Number.isFinite(tenure) || tenure < 1 || tenure > 360) throw new Error('Enter a tenure between 1 and 360 months.');
      if (!sector) throw new Error('Enter the business sector.');

      const nowDate = new Date();
      const analyticsNow = computeAnalytics(current, nowDate);
      const chainList = prev.chainEvents?.[profileId] ?? [];
      const latestChainHash = chainList.length > 0 ? chainList[chainList.length - 1].chainHash : 'GENESIS';
      const metrics = buildAnonymizedAuctionMetrics(current, analyticsNow, latestChainHash, nowDate);
      const anonymousCode = generateAnonymousCode();
      const expiresAt = new Date(nowDate.getTime() + 14 * 24 * 3600 * 1000).toISOString();
      const rfq = await insertLoanRfqRow({
        lockerId: profileId,
        ownerId: appUser.id,
        anonymousCode,
        facilityType: input.facilityType,
        requestedAmountLakhs: amount,
        tenureMonths: tenure,
        sector,
        state: current.state || 'India',
        anonymizedMetrics: metrics,
        expiresAt,
      });
      await appendAudit(profileId, {
        actor: 'SME Owner',
        action: 'loan_rfq_published',
        detail: `Published anonymized loan RFQ ${rfq.anonymousCode} — ${rfq.facilityType}, ${formatLakhs(rfq.requestedAmountLakhs)} for ${rfq.tenureMonths} months (${rfq.sector}, ${rfq.state}). Zero-PII teaser; banks can submit blind term sheets.`,
      });
      await appendChainEvent(
        profileId,
        'AUCTION_RFQ_PUBLISHED',
        {
          rfqId: rfq.id,
          anonymousCode: rfq.anonymousCode,
          facilityType: rfq.facilityType,
          requestedAmountLakhs: rfq.requestedAmountLakhs,
          tenureMonths: rfq.tenureMonths,
          sector: rfq.sector,
          state: rfq.state,
          readinessScore: metrics.readiness_score,
          latestChainHash: metrics.latest_chain_hash,
        },
        {
          description: `Anonymized loan auction ${rfq.anonymousCode} published — ${rfq.facilityType} ${formatLakhs(rfq.requestedAmountLakhs)} · ${rfq.tenureMonths} months`,
        },
      );
      await persistVaultNow(profileId);
      toast(`Loan auction ${rfq.anonymousCode} is live — banks can now submit blind term sheets.`, 'success');
      return rfq;
    },
    [appUser.id, appendAudit, appendChainEvent, persistVaultNow, role, toast],
  );

  const submitLenderBid = useCallback(
    async (input: SubmitLenderBidInput): Promise<LenderBid> => {
      if (role !== 'lender') throw new Error('Only Bank / NBFC / BRE Partner accounts can submit blind bids.');
      const offered = round2(Number(input.offeredAmountLakhs));
      const roi = round2(Number(input.roiPct));
      const fee = round2(Number(input.processingFeePct));
      const margin = round2(Number(input.marginPct));
      const days = Math.round(Number(input.sanctionDays));
      if (!Number.isFinite(offered) || offered <= 0) throw new Error('Enter a valid offered amount in ₹ Lakhs.');
      if (!Number.isFinite(roi) || roi <= 0 || roi > 60) throw new Error('Enter an interest rate (ROI %) between 0 and 60.');
      if (!Number.isFinite(fee) || fee < 0 || fee > 20) throw new Error('Enter a processing fee between 0% and 20%.');
      if (!Number.isFinite(margin) || margin < 0 || margin > 100) throw new Error('Enter a stock / collateral margin between 0% and 100%.');
      if (!Number.isFinite(days) || days < 1 || days > 365) throw new Error('Enter a sanction turnaround between 1 and 365 days.');
      const lenderName = appUser.org_name || appUser.full_name || 'Bank / NBFC Partner';
      const lenderEmail = appUser.email || '';
      const notes = encodeBidNotes(input.insuranceCover || 'BSUS', input.remarks || '');
      const bid = await insertLenderBidRow({
        rfqId: input.rfqId,
        bankerId: appUser.id,
        lenderName,
        lenderEmail,
        offeredAmountLakhs: offered,
        roiPct: roi,
        processingFeePct: fee,
        marginPct: margin,
        sanctionDays: days,
        collateralRequired: Boolean(input.collateralRequired),
        notes,
      });
      toast(
        `Blind term sheet submitted — ${roi}% ROI + ${fee}% processing fee (all-in ${effectiveAllInCostPct(bid)}%).`,
        'success',
      );
      return bid;
    },
    [appUser, role, toast],
  );

  const awardLoanAuction = useCallback(
    async (rfq: LoanRfq, winningBid: LenderBid, allBids: LenderBid[]): Promise<ConsentGrant> => {
      if (role !== 'sme') throw new Error('Only the SME Owner can award a loan auction.');
      const profileId = rfq.lockerId || stateRef.current.activeProfileId;
      const current = stateRef.current.profiles[profileId];
      if (!current) throw new Error('Business profile not found for this auction.');
      if (current.id !== rfq.lockerId) throw new Error('Switch to the business that owns this auction before awarding it.');

      const otherBidIds = allBids.filter((bid) => bid.id !== winningBid.id).map((bid) => bid.id);
      const updatedRfq = await awardLoanRfqRows(rfq.id, winningBid.id, otherBidIds);

      const scopes = CONSENT_SCOPES.map((scope) => scope.id);
      const consentRow = await insertConsentRow({
        lockerId: profileId,
        lenderName: winningBid.lenderName,
        lenderEmail: winningBid.lenderEmail,
        scopes,
        validityDays: 30,
        grantedBy: appUser.id,
      });
      const consent = await mapConsentRow(consentRow);
      updateProfile(profileId, (prof) => ({ ...prof, consents: [...prof.consents, consent] }));

      const allIn = effectiveAllInCostPct(winningBid);
      await appendAudit(profileId, {
        actor: 'SME Owner',
        action: 'loan_auction_awarded',
        detail: `Awarded loan auction ${rfq.anonymousCode} to ${winningBid.lenderName} (${winningBid.lenderEmail}) — offered ${formatLakhs(winningBid.offeredAmountLakhs)} at ${winningBid.roiPct}% ROI + ${winningBid.processingFeePct}% processing fee (Effective All-In ${allIn}%). 30-day full-vault consent granted automatically; other bids rejected.`,
        token: consent.token,
        lenderId: consent.lenderId,
      });
      await appendChainEvent(
        profileId,
        'AUCTION_AWARDED_CONSENT_GRANTED',
        {
          rfqId: rfq.id,
          bidId: winningBid.id,
          anonymousCode: rfq.anonymousCode,
          lenderName: winningBid.lenderName,
          lenderEmail: winningBid.lenderEmail,
          winningRoiPct: winningBid.roiPct,
          processingFeePct: winningBid.processingFeePct,
          effectiveAllInPct: allIn,
          offeredAmountLakhs: winningBid.offeredAmountLakhs,
          sanctionDays: winningBid.sanctionDays,
          consentId: consentRow.id,
          consentExpiresAt: consentRow.expires_at,
          rfqStatus: updatedRfq.status,
        },
        {
          description: `Auction ${rfq.anonymousCode} awarded to ${winningBid.lenderName} — ROI ${winningBid.roiPct}% · ${formatLakhs(winningBid.offeredAmountLakhs)} · 30-day full vault consent granted`,
        },
      );
      await persistVaultNow(profileId);
      toast(
        `Auction awarded to ${winningBid.lenderName} — 30-day full-vault consent granted to ${winningBid.lenderEmail}.`,
        'success',
      );
      return consent;
    },
    [appUser.id, appendAudit, appendChainEvent, persistVaultNow, role, toast, updateProfile],
  );

  const cancelLoanRfq = useCallback(
    async (rfq: LoanRfq): Promise<LoanRfq> => {
      if (role !== 'sme') throw new Error('Only the SME Owner can cancel a loan auction.');
      const profileId = rfq.lockerId || stateRef.current.activeProfileId;
      const updated = await cancelLoanRfqRow(rfq.id);
      if (stateRef.current.profiles[profileId]) {
        await appendAudit(profileId, {
          actor: 'SME Owner',
          action: 'loan_rfq_cancelled',
          detail: `Closed loan auction ${rfq.anonymousCode} (${rfq.facilityType}, ${formatLakhs(rfq.requestedAmountLakhs)}) — no longer accepting bids.`,
        });
        await appendChainEvent(
          profileId,
          'AUCTION_CANCELLED',
          { rfqId: rfq.id, anonymousCode: rfq.anonymousCode, status: updated.status },
          { description: `Anonymized loan auction ${rfq.anonymousCode} cancelled / closed by SME` },
        );
        await persistVaultNow(profileId);
      }
      toast(`Loan auction ${rfq.anonymousCode} closed — no longer accepting bids.`, 'info');
      return updated;
    },
    [appendAudit, appendChainEvent, persistVaultNow, role, toast],
  );

  const refreshAndOpenLocker = useCallback(
    async (preferredLockerId?: string): Promise<{ openedId: string | null; newLockerIds: string[] }> => {
      const prev = stateRef.current;
      const existingIds = new Set(Object.keys(prev.profiles));
      try {
        const data = await loadAppData(appUser);
        const newLockerIds = Object.keys(data.profiles).filter((id) => !existingIds.has(id));
        let targetId: string | null = null;
        if (preferredLockerId && data.profiles[preferredLockerId]) targetId = preferredLockerId;
        else if (newLockerIds.length > 0) targetId = newLockerIds[0];
        const nextActive = targetId ?? (data.profiles[prev.activeProfileId] ? prev.activeProfileId : data.activeProfileId);
        const nextState: AppState = {
          ...prev,
          profiles: data.profiles,
          activeProfileId: nextActive,
          activeLenderId: role === 'lender' ? data.activeLenderId : prev.activeLenderId,
          insurancePlans: data.insurancePlans,
          publishedInsurancePlans: data.publishedInsurancePlans,
          chainEvents: data.chainEvents,
        };
        stateRef.current = nextState;
        setState(nextState);
        if (targetId) {
          setPage('bre-pack');
          toast('Consented locker unlocked — opening the BRE Underwriting Pack.', 'success');
        } else {
          toast('No newly consented locker found yet — the SME may still be completing the award.', 'info');
        }
        return { openedId: targetId, newLockerIds };
      } catch (error) {
        toast(error instanceof Error ? error.message : 'Could not refresh lockers.', 'error');
        return { openedId: null, newLockerIds: [] };
      }
    },
    [appUser, role, toast],
  );

  /* ----------------------------- tax ------------------------------- */
  const payFiling = useCallback(
    async (filingId: string, mode: PaymentMode): Promise<PaymentReceipt | null> => {
      const profileId = stateRef.current.activeProfileId;
      const filing = stateRef.current.profiles[profileId]?.filings.find((item) => item.id === filingId);
      if (!filing || filing.status === 'paid') return null;
      const receipt = createPaymentReceipt(filing, mode, new Date());
      const storedMode: PaymentMode | 'GSTN Portal' = filing.type === 'GSTR-1' ? 'GSTN Portal' : mode;
      updateProfile(profileId, (current) => ({
        ...current,
        filings: current.filings.map((item) =>
          item.id === filingId
            ? {
                ...item,
                status: 'paid',
                paidAt: receipt.paidAt,
                challanNo: receipt.challanNo,
                utr: receipt.utr,
                paymentMode: storedMode,
                amountPaid: filing.amount,
              }
            : item,
        ),
      }));
      const token = await sha256Hex(stableStringify({ receipt, nonce: randomHex(8) }));
      await appendAudit(profileId, {
        actor: 'SME Owner',
        action: 'tax_paid',
        detail: `${filing.type} ${filing.periodLabel} paid — ${formatLakhs(filing.amount)} via ${
          filing.type === 'GSTR-1' ? 'GSTN Portal' : mode
        } (sandbox). Challan ${receipt.challanNo}.`,
        token,
      });
      toast(
        filing.type === 'GSTR-1'
          ? 'GSTR-1 filed (sandbox) — acknowledgement generated.'
          : 'Payment successful (sandbox) — filing marked Paid.',
        'success',
      );
      return receipt;
    },
    [appendAudit, toast, updateProfile],
  );

  const sendCaBrief = useCallback(
    (brief: CaBrief) => {
      const profileId = stateRef.current.activeProfileId;
      const current = stateRef.current.profiles?.[profileId] ?? stateRef.current.profiles[profileId];
      if (!current) return;
      updateProfile(profileId, (profileCurrent) => ({
        ...profileCurrent,
        caLastSentAt: new Date().toISOString(),
        caLastSentSignature: brief.signature,
      }));
      void appendAudit(profileId, {
        actor: 'SME Owner',
        action: 'ca_brief_sent',
        detail: `Compliance brief sent to ${current.ca.name} (${current.ca.email || 'assigned CA'}) — "${brief.subject}".`,
      });
      toast(`Brief sent to ${current.ca.name} (simulated) and logged.`, 'success');
    },
    [appendAudit, toast, updateProfile],
  );

  const value: AppContextValue = {
    state,
    profile,
    analytics,
    now,
    role,
    dbRole,
    appUser,
    page,
    settings,
    sidebarOpen,
    settingsOpen,
    exportOpen,
    consentComposerOpen,
    consentPrefillLender,
    proxyAvailable,
    toasts,
    notifications,
    unreadNotificationCount,
    markNotificationRead,
    markAllNotificationsRead,
    dismissNotification,
    clearNotifications,
    navigate,
    signOut,
    refreshData,
    createBusiness,
    assignCaEmail,
    switchProfile,
    setSidebarOpen,
    openSettings,
    closeSettings,
    openExport,
    closeExport,
    openConsentComposer,
    closeConsentComposer,
    saveSettings,
    clearApiKey,
    addUploadedDocument,
    upsertFetchedDocuments,
    applyFinancials,
    applyItrJson,
    applyGstJson,
    applyBankStatement,
    updateCmaSnapshots,
    certifyCma,
    updateAssetLiability,
    applyVoiceVaultProposal,
    generateCreditPassport,
    revokeCreditPassport,
    updateStockStatement,
    updateInsuranceRequirement,
    activateInsurancePlan,
    saveUploadedInsurancePolicy,
    toggleInsurancePlanPublished,
    addInsurancePlan,
    sendContactMessage,
    updateCashBridge,
    attestCashBridge,
    saveCashBookFile,
    addCashComplianceEntry,
    removeCashComplianceEntry,
    raiseClarification,
    resolveClarification,
    certifyFinancials,
    certifyBankCertificate,
    toggleStatutoryChecklist,
    recordBreDecision,
    updateCersaiReadiness,
    stampRegistryVerification,
    rejectRegistryVerification,
    updateBusinessProfile,
    saveGeoTag,
    linkBankAccounts,
    syncAA,
    createConsent,
    revokeConsent,
    publishLoanRfq,
    awardLoanAuction,
    cancelLoanRfq,
    submitLenderBid,
    refreshAndOpenLocker,
    payFiling,
    sendCaBrief,
    logAuditEvent,
    toast,
    dismissToast,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const context = useContext(AppContext);
  if (!context) throw new Error('useApp must be used inside <AppProvider>.');
  return context;
}

import { CONSENT_SCOPES, categoryToScope, getLender } from '../data/catalog';
import type {
  ConsentGrant,
  ConsentScopeId,
  ExposureResult,
  FinancialMetrics,
  LenderOffer,
  Profile,
  ProfileAnalytics,
  RedFlag,
  ScoreResult,
  VaultDocument,
} from '../types';
import { getConsentStatus } from './format';

export interface LenderAccess {
  hasAccess: boolean;
  activeConsents: ConsentGrant[];
  allConsents: ConsentGrant[];
  scopes: ConsentScopeId[];
  readOnly: boolean;
  expiresAt?: string;
  latestActive?: ConsentGrant;
  latestGrant?: ConsentGrant;
  lastRevoked?: ConsentGrant;
}

/** Resolve what a lender can currently see, based on active (non-revoked, non-expired) consents. */
export function getLenderAccess(profile: Profile, lenderId: string, now: Date): LenderAccess {
  const allConsents = profile.consents
    .filter((consent) => consent.lenderId === lenderId)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  const activeConsents = allConsents.filter((consent) => getConsentStatus(consent, now) === 'active');
  const scopeSet = new Set<ConsentScopeId>();
  activeConsents.forEach((consent) => consent.scopes.forEach((scope) => scopeSet.add(scope)));
  const scopes = CONSENT_SCOPES.map((scope) => scope.id).filter((scope) => scopeSet.has(scope));
  const readOnly = activeConsents.length > 0 ? activeConsents.every((consent) => consent.readOnly) : true;
  const expiresAt =
    activeConsents.length > 0
      ? new Date(
          Math.max(...activeConsents.map((consent) => new Date(consent.expiresAt).getTime())),
        ).toISOString()
      : undefined;
  const lastRevoked = allConsents.find((consent) => consent.status === 'revoked');

  return {
    hasAccess: activeConsents.length > 0,
    activeConsents,
    allConsents,
    scopes,
    readOnly,
    expiresAt,
    latestActive: activeConsents[0],
    latestGrant: allConsents[0],
    lastRevoked,
  };
}

export function filterDocumentsByScopes(
  docs: VaultDocument[],
  scopes: ConsentScopeId[],
): VaultDocument[] {
  return docs.filter((doc) => scopes.includes(categoryToScope(doc.category)));
}

export interface MemoMetrics {
  mab: number;
  annualBankCredits: number;
  monthlyDebtService: number;
  annualDebtService: number;
  dscr: number;
  currentRatio: number;
  debtToEquity: number;
  disciplineScore: number;
  chequeBounces: number;
  emiDelays: number;
  debtorDays: number;
  gstTurnover?: number;
  gstr1Turnover?: number;
  gstBankVariancePct?: number;
  gstr1Vs3bPct?: number;
  ebitda?: number;
  balanceSheetRevenue?: number;
}

export interface LenderMemo {
  available: boolean;
  unavailableReason?: string;
  memoId: string;
  generatedAt: string;
  lenderId: string;
  lenderName: string;
  borrowerName: string;
  entityType: string;
  scopes: ConsentScopeId[];
  readOnly: boolean;
  expiresAt?: string;
  token?: string;
  score?: ScoreResult;
  exposure?: ExposureResult;
  metrics?: MemoMetrics;
  redFlags: RedFlag[];
  offers: LenderOffer[];
  sharedDocuments: VaultDocument[];
  verificationHashes: Array<{
    id: string;
    name: string;
    category: string;
    period: string;
    sha256: string;
    uploadedAt: string;
    verified: boolean;
  }>;
  conditions: string[];
}

function buildMemoMetrics(
  profile: Profile,
  metrics: FinancialMetrics,
  scopes: ConsentScopeId[],
): MemoMetrics {
  const memoMetrics: MemoMetrics = {
    mab: profile.financials.mab,
    annualBankCredits: metrics.annualBankCredits,
    monthlyDebtService: metrics.monthlyDebtService,
    annualDebtService: metrics.annualDebtService,
    dscr: metrics.dscr,
    currentRatio: metrics.currentRatio,
    debtToEquity: metrics.debtToEquity,
    disciplineScore: metrics.disciplineScore,
    chequeBounces: profile.financials.chequeBounces,
    emiDelays: profile.financials.emiDelays,
    debtorDays: profile.financials.debtorDays,
  };
  if (scopes.includes('gst')) {
    memoMetrics.gstTurnover = metrics.gstTurnover;
    memoMetrics.gstr1Turnover = metrics.gstr1Turnover;
    memoMetrics.gstBankVariancePct = metrics.gstBankVariancePct;
    memoMetrics.gstr1Vs3bPct = metrics.gstr1Vs3bPct;
  }
  if (scopes.includes('financials')) {
    memoMetrics.ebitda = metrics.ebitda;
    memoMetrics.balanceSheetRevenue = metrics.balanceSheetRevenue;
  }
  return memoMetrics;
}

/**
 * Build the AI Credit Exposure Memo using ONLY data permitted by the active consent scopes.
 * The memo itself is unavailable unless the AA Bank Summary scope is active.
 */
export function buildLenderMemo(
  profile: Profile,
  analytics: ProfileAnalytics,
  access: LenderAccess,
  now: Date,
): LenderMemo {
  const lender = getLender(access.latestActive?.lenderId ?? access.latestGrant?.lenderId ?? 'hdfc');
  const token = access.latestActive?.token ?? '';
  const base: LenderMemo = {
    available: false,
    memoId: `SCM-${profile.id.toUpperCase()}-${lender.id.toUpperCase()}-${token.slice(0, 8).toUpperCase() || '00000000'}`,
    generatedAt: now.toISOString(),
    lenderId: lender.id,
    lenderName: lender.name,
    borrowerName: profile.legalName,
    entityType: profile.entityType,
    scopes: access.scopes,
    readOnly: access.readOnly,
    expiresAt: access.expiresAt,
    token: access.latestActive?.token,
    redFlags: [],
    offers: [],
    sharedDocuments: [],
    verificationHashes: [],
    conditions: [],
  };

  if (!access.hasAccess) {
    return {
      ...base,
      unavailableReason: 'No active consent grant exists for this lender.',
    };
  }

  const sharedDocuments = filterDocumentsByScopes(profile.docs, access.scopes);
  const verificationHashes = sharedDocuments.map((doc) => ({
    id: doc.id,
    name: doc.name,
    category: doc.category,
    period: doc.period,
    sha256: doc.sha256,
    uploadedAt: doc.uploadedAt,
    verified: doc.verified,
  }));

  if (!access.scopes.includes('aa')) {
    return {
      ...base,
      sharedDocuments,
      verificationHashes,
      unavailableReason:
        'AA Bank Summary scope is not included in the active consent, so the automated exposure memo cannot be generated.',
    };
  }

  const filteredFlags = analytics.redFlags.filter((flag) => {
    if (flag.area === 'gst' || flag.area === 'compliance') return access.scopes.includes('gst');
    if (flag.area === 'cash') return access.scopes.includes('aa') || access.scopes.includes('gst');
    if (flag.area === 'documents') return false;
    return true;
  });

  const conditions = [
    access.readOnly
      ? 'Read-only consent: downloading and printing are disabled for this lender.'
      : 'Download permitted by the SME under this consent grant.',
    'Memo is generated from consented data only and is not a sanction letter.',
    'Access ends automatically at consent expiry or immediately on revocation.',
    'Figures are in ₹ Lakhs unless stated otherwise; verify originals before credit committee.',
  ];

  return {
    ...base,
    available: true,
    score: analytics.score,
    exposure: analytics.exposure,
    metrics: buildMemoMetrics(profile, analytics.metrics, access.scopes),
    redFlags: filteredFlags,
    offers: analytics.offers,
    sharedDocuments,
    verificationHashes,
    conditions,
  };
}

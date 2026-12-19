import type {
  CaCertification,
  ConsentScopeId,
  ItrJsonSummary,
  Profile,
  ProfileAnalytics,
  StockDPResult,
  StockStatement,
  VaultDocument,
} from '../types';
import { buildLenderMemo, filterDocumentsByScopes, getLenderAccess, type LenderAccess, type LenderMemo } from './access';
import { computeStockDP } from './stock';

export interface BreAssetLiabilitySummary {
  totalAssets: number;
  totalLiabilities: number;
  netWorth: number;
  itemCount: number;
}

export interface BrePack {
  access: LenderAccess;
  memo: LenderMemo;
  hasAccess: boolean;
  scopes: ConsentScopeId[];
  sharedDocs: VaultDocument[];
  gst?: {
    docs: VaultDocument[];
    gstr1Turnover: number;
    gstr3bTurnover: number;
    bankVariancePct: number;
    gstr1Vs3bPct: number;
  };
  itr?: {
    summary?: ItrJsonSummary;
    doc?: VaultDocument;
  };
  financials?: {
    doc?: VaultDocument;
    bookRevenue: number;
    ebitda: number;
    netWorth: number;
    caCertification?: CaCertification;
  };
  aa?: {
    mab: number;
    annualBankCredits: number;
    monthlyDebtService: number;
    dscr: number;
    currentRatio: number;
    debtToEquity: number;
    disciplineScore: number;
    chequeBounces: number;
    emiDelays: number;
    gstBankVariancePct?: number;
    gstBankVarianceFlag?: boolean;
    bankAccounts: number;
    cashflowMonths: number;
  };
  collateral?: {
    docs: VaultDocument[];
    govVerifiedCount: number;
    pendingRegistryCount: number;
    assetLiability: BreAssetLiabilitySummary;
  };
  stock?: {
    statement: StockStatement;
    dp: StockDPResult;
  };
}

export function computeAssetLiabilitySummary(profile: Profile): BreAssetLiabilitySummary {
  const totalAssets = Math.round(
    profile.assetLiability.filter((item) => item.type === 'asset').reduce((total, item) => total + item.value, 0) * 100,
  ) / 100;
  const totalLiabilities = Math.round(
    profile.assetLiability.filter((item) => item.type === 'liability').reduce((total, item) => total + item.value, 0) * 100,
  ) / 100;
  return {
    totalAssets,
    totalLiabilities,
    netWorth: Math.round((totalAssets - totalLiabilities) * 100) / 100,
    itemCount: profile.assetLiability.length,
  };
}

/**
 * Build the single-screen ₹10L+ BRE Underwriting Pack. Every section is gated
 * by the active consent scopes: unconsented data is never populated.
 */
export function buildBrePack(
  profile: Profile,
  analytics: ProfileAnalytics,
  lenderId: string,
  now: Date,
): BrePack {
  const access = getLenderAccess(profile, lenderId, now);
  const memo = buildLenderMemo(profile, analytics, access, now);
  const scopes = access.scopes;
  const sharedDocs = access.hasAccess ? filterDocumentsByScopes(profile.docs, scopes) : [];

  const pack: BrePack = {
    access,
    memo,
    hasAccess: access.hasAccess,
    scopes,
    sharedDocs,
  };

  if (!access.hasAccess) return pack;

  if (scopes.includes('gst')) {
    pack.gst = {
      docs: sharedDocs.filter((doc) => doc.category === 'GSTR-1' || doc.category === 'GSTR-3B'),
      gstr1Turnover: analytics.metrics.gstr1Turnover,
      gstr3bTurnover: analytics.metrics.gstTurnover,
      bankVariancePct: analytics.metrics.gstBankVariancePct,
      gstr1Vs3bPct: analytics.metrics.gstr1Vs3bPct,
    };
  }

  if (scopes.includes('itr')) {
    pack.itr = {
      summary: profile.itrJson,
      doc: sharedDocs.find((doc) => doc.category === 'ITR JSON'),
    };
  }

  if (scopes.includes('financials')) {
    pack.financials = {
      doc: sharedDocs.find((doc) => doc.category === 'Balance Sheet & P&L'),
      bookRevenue: analytics.metrics.balanceSheetRevenue,
      ebitda: analytics.metrics.ebitda,
      netWorth: profile.financials.netWorth,
      caCertification: profile.caCertification,
    };
  }

  if (scopes.includes('aa')) {
    pack.aa = {
      mab: profile.financials.mab,
      annualBankCredits: analytics.metrics.annualBankCredits,
      monthlyDebtService: analytics.metrics.monthlyDebtService,
      dscr: analytics.metrics.dscr,
      currentRatio: analytics.metrics.currentRatio,
      debtToEquity: analytics.metrics.debtToEquity,
      disciplineScore: analytics.metrics.disciplineScore,
      chequeBounces: profile.financials.chequeBounces,
      emiDelays: profile.financials.emiDelays,
      gstBankVariancePct: scopes.includes('gst') ? analytics.metrics.gstBankVariancePct : undefined,
      gstBankVarianceFlag: scopes.includes('gst') ? analytics.metrics.gstBankVarianceFlag : undefined,
      bankAccounts: profile.bankAccounts.length,
      cashflowMonths: 12,
    };
  }

  if (scopes.includes('collateral')) {
    const docs = sharedDocs.filter((doc) =>
      [
        'Land Patta / Title Deed',
        'Lease / Rent Agreement',
        'Shop / Municipal Trade License',
        'Asset & Liability Statement',
      ].includes(doc.category),
    );
    const registryDocs = docs.filter((doc) => doc.category !== 'Asset & Liability Statement');
    pack.collateral = {
      docs,
      govVerifiedCount: registryDocs.filter((doc) => doc.govVerified).length,
      pendingRegistryCount: registryDocs.filter((doc) => !doc.govVerified).length,
      assetLiability: computeAssetLiabilitySummary(profile),
    };
  }

  if (scopes.includes('stock')) {
    pack.stock = {
      statement: profile.stockStatement,
      dp: computeStockDP(profile.stockStatement, now),
    };
  }

  return pack;
}

export function isTenLakhPlusEligible(pack: BrePack): boolean {
  return Boolean(pack.memo.available && pack.memo.exposure && pack.memo.exposure.total >= 10);
}

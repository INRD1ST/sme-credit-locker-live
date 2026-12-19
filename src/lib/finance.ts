import {
  CORE_DOC_CATEGORIES,
  LENDER_PRODUCTS,
  getLender,
} from '../data/catalog';
import type {
  CashBridgeState,
  ExposureProduct,
  ExposureResult,
  Filing,
  FilingCompliance,
  FinancialMetrics,
  Financials,
  FlagSeverity,
  LenderOffer,
  Profile,
  ProfileAnalytics,
  RedFlag,
  ScoreComponent,
  ScoreResult,
  TaxSummary,
} from '../types';
import { evaluateCashBridgeFor, evaluateCashCompliance } from './cashBridge';
import {
  clamp,
  formatLakhs,
  formatNumberIN,
  formatPct,
  formatRatioPlain,
  getConsentStatus,
  getDaysUntil,
  getPreviousMonthLabel,
  round1,
  round2,
} from './format';

const sum = (values: number[]): number =>
  values.reduce((total, value) => total + (Number.isFinite(value) ? value : 0), 0);

export function estimateAnnualTax(ebitda: number, revenue: number): number {
  // Indicative provision: 25% tax + 4% cess on EBITDA less a notional 10% of revenue
  // for depreciation and interest. Used only for advance-tax / ITR planning estimates.
  const pbtProxy = Math.max(0, ebitda - 0.1 * revenue);
  return round2(pbtProxy * 0.25 * 1.04);
}

export function computeFinancialMetrics(
  financials: Financials,
  cashBridge?: CashBridgeState,
): FinancialMetrics {
  const annualBankCredits = round2(sum(financials.monthlyBankCredits));
  const gstTurnover = round2(sum(financials.monthlyGstr3b));
  const gstr1Turnover = round2(sum(financials.monthlyGstr1));
  const balanceSheetRevenue = round2(sum(financials.monthlyBsRevenue));
  const avgMonthlyBankCredits = annualBankCredits / 12;
  const avgMonthlyGst3b = gstTurnover / 12;

  const bridge = evaluateCashBridgeFor(financials, cashBridge);
  const gstBankGap = round2(annualBankCredits - gstTurnover);
  const gstBankVariancePct = bridge.residualUnexplainedPct;
  const gstBankVarianceFlag = bridge.trueMismatchFlag;
  const gstr1Vs3bPct =
    gstTurnover > 0
      ? round2((Math.abs(gstr1Turnover - gstTurnover) / gstTurnover) * 100)
      : gstr1Turnover > 0
        ? 100
        : 0;

  const ebitda = round2(balanceSheetRevenue - financials.operatingExpenses);
  const ebitdaMarginPct =
    balanceSheetRevenue > 0 ? round2((ebitda / balanceSheetRevenue) * 100) : 0;

  const monthlyDebtService = round2(financials.existingMonthlyEmi + financials.proposedMonthlyEmi);
  const annualDebtService = round2(monthlyDebtService * 12);
  const dscr =
    annualDebtService > 0
      ? round2(ebitda / annualDebtService)
      : ebitda > 0
        ? 99
        : 0;

  const currentRatio =
    financials.currentLiabilities > 0
      ? round2(financials.currentAssets / financials.currentLiabilities)
      : financials.currentAssets > 0
        ? 99
        : 0;
  const debtToEquity =
    financials.netWorth > 0
      ? round2(financials.totalDebt / financials.netWorth)
      : financials.totalDebt > 0
        ? 99
        : 0;

  const disciplineScore = clamp(
    100 - financials.chequeBounces * 15 - financials.emiDelays * 8,
    0,
    100,
  );

  const mabCoverage =
    monthlyDebtService > 0
      ? round2(financials.mab / monthlyDebtService)
      : financials.mab > 0
        ? 99
        : 0;

  const cashflowBuffer = ebitda - annualDebtService;
  const cashflowBufferPct =
    balanceSheetRevenue > 0 ? round2((cashflowBuffer / balanceSheetRevenue) * 100) : 0;

  return {
    annualBankCredits,
    gstTurnover,
    gstr1Turnover,
    balanceSheetRevenue,
    avgMonthlyBankCredits: round2(avgMonthlyBankCredits),
    avgMonthlyGst3b: round2(avgMonthlyGst3b),
    gstBankVariancePct,
    rawGstBankVariancePct: bridge.rawGapPct,
    rawGstBankGapLakhs: bridge.rawGapLakhs,
    explainedBridgeLakhs: bridge.explainedBridgeLakhs,
    residualUnexplainedLakhs: bridge.residualUnexplainedLakhs,
    residualUnexplainedPct: bridge.residualUnexplainedPct,
    bridgeCoveragePct: bridge.bridgeCoveragePct,
    cashBookSalesLakhs: bridge.buckets.cashBookSales,
    creditSalesLakhs: bridge.buckets.creditSales,
    unlinkedBankLakhs: bridge.buckets.unlinkedBank,
    contraOffsetsLakhs: bridge.buckets.contraOffsets,
    caAttestedCashBook: bridge.caAttested,
    lenderHaircutPct: bridge.lenderHaircutPct,
    acceptedCashTurnoverLakhs: bridge.acceptedCashTurnoverLakhs,
    unacceptedCashTurnoverLakhs: bridge.unacceptedCashTurnoverLakhs,
    underwritingGstTurnoverLakhs: bridge.underwritingGstTurnoverLakhs,
    underwritingBookRevenueLakhs: bridge.underwritingBookRevenueLakhs,
    effectiveBankCreditsLakhs: bridge.effectiveBankCreditsLakhs,
    underwritingVariancePct: bridge.underwritingVariancePct,
    conservativeTurnoverLakhs: bridge.conservativeTurnoverLakhs,
    cashComplianceFlagCount: bridge.compliance.flags.length,
    cashCompliancePenaltyExposureRupees: bridge.compliance.penaltyExposureRupees,
    gstr1Vs3bPct,
    gstBankGap,
    gstBankVarianceFlag,
    gstr1MismatchFlag: gstr1Vs3bPct > 5,
    ebitda,
    ebitdaMarginPct,
    annualDebtService,
    monthlyDebtService,
    dscr,
    currentRatio,
    debtToEquity,
    disciplineScore,
    mabCoverage,
    cashflowBufferPct,
    annualInterestEstimate: round2(financials.totalDebt * 0.11),
    estimatedAnnualTax: estimateAnnualTax(ebitda, balanceSheetRevenue),
    workingCapitalGap: round2(financials.currentAssets - financials.currentLiabilities),
  };
}

function scoreMabCoverage(coverage: number): number {
  if (coverage >= 4) return 10;
  if (coverage >= 2) return 5 + ((coverage - 2) / 2) * 5;
  if (coverage >= 1) return 2 + (coverage - 1) * 3;
  return clamp(coverage * 2, 0, 2);
}

function scoreCashflowBuffer(bufferPct: number): number {
  if (bufferPct >= 20) return 10;
  if (bufferPct >= 10) return 5 + ((bufferPct - 10) / 10) * 5;
  if (bufferPct >= 0) return (bufferPct / 10) * 5;
  return 0;
}

function scoreGstIntegrity(variancePct: number, gstr1Pct: number): number {
  let points = 20;
  if (variancePct > 3) points -= (variancePct - 3) * 0.85;
  if (gstr1Pct > 2) points -= (gstr1Pct - 2) * 0.75;
  return clamp(points, 0, 20);
}

function scoreDscr(dscr: number): number {
  if (dscr >= 2) return 20;
  if (dscr >= 1.5) return 14 + ((dscr - 1.5) / 0.5) * 6;
  if (dscr >= 1.1) return 8 + ((dscr - 1.1) / 0.4) * 6;
  if (dscr >= 0.9) return 3 + ((dscr - 0.9) / 0.2) * 5;
  return clamp((dscr / 0.9) * 3, 0, 3);
}

function scoreCurrentRatio(ratio: number): number {
  if (ratio >= 1.5) return 8;
  if (ratio >= 1.2) return 5.6 + ((ratio - 1.2) / 0.3) * 2.4;
  if (ratio >= 1) return 3.2 + ((ratio - 1) / 0.2) * 2.4;
  return clamp(ratio * 3.2, 0, 3.2);
}

function scoreDebtToEquity(ratio: number): number {
  if (ratio <= 0.5) return 7;
  if (ratio <= 1) return 7 - ((ratio - 0.5) / 0.5) * 1.5;
  if (ratio <= 2) return 5.5 - (ratio - 1) * 2.5;
  if (ratio <= 3) return 3 - (ratio - 2) * 2;
  return 0;
}

function gradeFromScore(total: number): Pick<ScoreResult, 'grade' | 'band' | 'summary'> {
  if (total >= 90) {
    return {
      grade: 'A+',
      band: 'Prime',
      summary:
        'Bank-ready profile. Cashflow, conduct and documentation support competitive terms from top banks.',
    };
  }
  if (total >= 75) {
    return {
      grade: 'A',
      band: 'Strong',
      summary:
        'Fundable profile with a small number of fixable gaps before approaching prime lenders.',
    };
  }
  if (total >= 60) {
    return {
      grade: 'B',
      band: 'Strong',
      summary:
        'Reasonable credit profile. Fix the flagged gaps to improve approval odds and pricing.',
    };
  }
  if (total >= 50) {
    return {
      grade: 'C',
      band: 'Watch',
      summary:
        'Credit is available, but pricing and approval odds improve materially after fixing the flagged gaps.',
    };
  }
  return {
    grade: 'D',
    band: 'High Risk',
    summary:
      'Material credit concerns. Prioritise reconciliation, debt servicing and conduct before applying.',
  };
}

export function computeScore(
  profile: Profile,
  metrics: FinancialMetrics,
  compliance: FilingCompliance,
): ScoreResult {
  const verifiedCategories = new Set(
    profile.docs.filter((doc) => doc.verified).map((doc) => doc.category),
  );
  const verifiedCoreCount = CORE_DOC_CATEGORIES.filter((category) =>
    verifiedCategories.has(category),
  ).length;

  const docPoints = (verifiedCoreCount / CORE_DOC_CATEGORIES.length) * 4;
  const filingPoints = clamp(6 - compliance.overdueCount * 2.5, 0, 6);

  const cashflowPoints = scoreMabCoverage(metrics.mabCoverage) + scoreCashflowBuffer(metrics.cashflowBufferPct);
  const gstPoints = scoreGstIntegrity(metrics.underwritingVariancePct, metrics.gstr1Vs3bPct);
  const dscrPoints = scoreDscr(metrics.dscr);
  const leveragePoints = scoreCurrentRatio(metrics.currentRatio) + scoreDebtToEquity(metrics.debtToEquity);
  const disciplinePoints = (metrics.disciplineScore / 100) * 15;
  const cashCompliancePenalty = Math.min(3, metrics.cashComplianceFlagCount * 1);
  const cashUnderwritingPenalty =
    metrics.unacceptedCashTurnoverLakhs > 0
      ? Math.min(1.5, (metrics.unacceptedCashTurnoverLakhs / Math.max(1, metrics.gstTurnover)) * 100 * 1.2)
      : 0;
  const compliancePoints = clamp(
    docPoints + filingPoints - cashCompliancePenalty - cashUnderwritingPenalty,
    0,
    10,
  );

  const components: ScoreComponent[] = [
    {
      id: 'cashflow',
      label: 'Cashflow & Banking',
      weight: 20,
      score: round1(cashflowPoints),
      summary: `MAB cover ${metrics.mabCoverage >= 90 ? 'Nil debt' : `${formatRatioPlain(metrics.mabCoverage)}`} · buffer ${formatPct(metrics.cashflowBufferPct)} of revenue`,
    },
    {
      id: 'gst',
      label: 'GST & Turnover Integrity',
      weight: 20,
      score: round1(gstPoints),
      summary: `Residual variance ${formatPct(metrics.residualUnexplainedPct)} · underwriting ${formatPct(metrics.underwritingVariancePct)} · GSTR-1 vs 3B ${formatPct(metrics.gstr1Vs3bPct)}`,
    },
    {
      id: 'dscr',
      label: 'Debt Servicing (DSCR)',
      weight: 20,
      score: round1(dscrPoints),
      summary: `${metrics.dscr >= 90 ? 'No debt service' : `${formatRatioPlain(metrics.dscr)} DSCR`} against 1.50× comfort`,
    },
    {
      id: 'leverage',
      label: 'Leverage & Liquidity',
      weight: 15,
      score: round1(leveragePoints),
      summary: `Current ratio ${formatRatioPlain(metrics.currentRatio)} · D/E ${formatRatioPlain(metrics.debtToEquity)}`,
    },
    {
      id: 'discipline',
      label: 'Credit Discipline',
      weight: 15,
      score: round1(disciplinePoints),
      summary: `${profile.financials.chequeBounces} cheque bounce${profile.financials.chequeBounces === 1 ? '' : 's'} · ${profile.financials.emiDelays} EMI delay${profile.financials.emiDelays === 1 ? '' : 's'} in 12M`,
    },
    {
      id: 'compliance',
      label: 'Compliance & Documentation',
      weight: 10,
      score: round1(compliancePoints),
      summary: `${verifiedCoreCount}/6 core documents verified · ${compliance.overdueCount} overdue filing${compliance.overdueCount === 1 ? '' : 's'}${metrics.cashComplianceFlagCount > 0 ? ` · ${metrics.cashComplianceFlagCount} cash breach(es)` : ''}`,
    },
  ];

  const total = clamp(Math.round(cashflowPoints + gstPoints + dscrPoints + leveragePoints + disciplinePoints + compliancePoints), 0, 100);
  return {
    total,
    ...gradeFromScore(total),
    components,
  };
}

export function computeExposure(
  financials: Financials,
  metrics: FinancialMetrics,
  score: ScoreResult,
): ExposureResult {
  const scoreFactor = 0.25 + (score.total / 100) * 0.75;
  const conservativeTurnover = Math.max(0, metrics.conservativeTurnoverLakhs);

  // 1. Working Capital CC/OD: 20% of conservative turnover, risk-adjusted.
  const wcBase = conservativeTurnover * 0.2;
  const reconciliationHaircut = metrics.gstBankVarianceFlag ? 0.75 : 1;
  const gstr1Haircut = metrics.gstr1MismatchFlag ? 0.9 : 1;
  const wcEligible = Math.max(0, round1(wcBase * scoreFactor * reconciliationHaircut * gstr1Haircut));

  // 2. Term Loan: lower of net-worth and EBITDA capacity, net of existing debt, DSCR-adjusted.
  const netWorthCap = Math.max(0, financials.netWorth) * 1.5;
  const ebitdaCap = Math.max(0, metrics.ebitda) * 3;
  const debtBase = Math.max(0, Math.min(netWorthCap, ebitdaCap) - financials.totalDebt * 0.6);
  const dscrComfort = clamp((metrics.dscr - 0.8) / 0.9, 0.15, 1);
  const termEligible = Math.max(0, round1(debtBase * scoreFactor * dscrComfort));

  // 3. Invoice Discounting: eligible receivables × advance rate × quality factor.
  const receivableBook = (metrics.balanceSheetRevenue * financials.debtorDays) / 365;
  const advanceRate =
    financials.debtorDays <= 60 ? 0.8 : financials.debtorDays <= 75 ? 0.7 : financials.debtorDays <= 90 ? 0.65 : 0.5;
  const qualityFactor =
    score.total >= 80 ? 1 : score.total >= 65 ? 0.8 : score.total >= 50 ? 0.6 : 0.4;
  const invoiceEligible = Math.max(
    0,
    round1(Math.min(receivableBook * advanceRate * qualityFactor, conservativeTurnover * 0.15)),
  );

  const rawProducts: Array<Omit<ExposureProduct, 'sharePct'>> = [
    {
      id: 'wc',
      name: 'Working Capital CC/OD Limit',
      shortName: 'Working Capital',
      eligible: wcEligible,
      min: round1(wcEligible * 0.85),
      max: round1(wcEligible * 1.1),
      formula: '20% of conservative turnover × readiness factor × reconciliation haircuts',
      drivers: [
        `20% of conservative turnover (${formatLakhs(conservativeTurnover)})`,
        metrics.caAttestedCashBook
          ? `AA bank credits 100% + CA-attested cash book at ${formatNumberIN(100 - metrics.lenderHaircutPct, 0)}% weight (${formatLakhs(metrics.acceptedCashTurnoverLakhs)} accepted)`
          : 'AA bank credits 100% · cash book not CA-attested (0% weight)',
        `Readiness factor ${Math.round(scoreFactor * 100)}%`,
        metrics.gstBankVarianceFlag
          ? '25% residual GST–bank mismatch haircut applied'
          : metrics.gstr1MismatchFlag
            ? '10% GSTR-1/3B mismatch haircut applied'
            : 'No reconciliation haircut',
      ],
    },
    {
      id: 'term',
      name: 'Term Loan',
      shortName: 'Term Loan',
      eligible: termEligible,
      min: round1(termEligible * 0.82),
      max: round1(termEligible * 1.1),
      formula: 'Lower of 1.5× net worth and 3× EBITDA, less 60% of existing debt, × readiness × DSCR comfort',
      drivers: [
        `Net-worth cap ${formatLakhs(netWorthCap)} · EBITDA cap ${formatLakhs(ebitdaCap)}`,
        `DSCR comfort factor ${Math.round(dscrComfort * 100)}%`,
        `Readiness factor ${Math.round(scoreFactor * 100)}%`,
      ],
    },
    {
      id: 'invoice',
      name: 'Invoice Discounting',
      shortName: 'Invoice Discounting',
      eligible: invoiceEligible,
      min: round1(invoiceEligible * 0.85),
      max: round1(invoiceEligible * 1.12),
      formula: 'Receivable book × advance rate × quality factor (capped at 15% of turnover)',
      drivers: [
        `Receivable book ${formatLakhs(receivableBook)} (${financials.debtorDays} debtor days)`,
        `Advance rate ${Math.round(advanceRate * 100)}%`,
        `Quality factor ${Math.round(qualityFactor * 100)}%`,
      ],
    },
  ];

  const total = round1(rawProducts.reduce((acc, product) => acc + product.eligible, 0));
  const products: ExposureProduct[] = rawProducts.map((product) => ({
    ...product,
    sharePct: total > 0 ? round1((product.eligible / total) * 100) : 0,
  }));

  return {
    total,
    products,
    summary:
      total > 0
        ? `Indicative eligible exposure of ${formatLakhs(total)} across working capital, term and receivables facilities.`
        : 'No credit exposure is indicated from the current data. Fix the flagged underwriting gaps first.',
  };
}

const severityOrder: Record<FlagSeverity, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
};

export function detectRedFlags(
  profile: Profile,
  metrics: FinancialMetrics,
  compliance: FilingCompliance,
  now: Date,
): RedFlag[] {
  const flags: RedFlag[] = [];
  const fin = profile.financials;

  if (metrics.gstBankVarianceFlag) {
    flags.push({
      id: 'gst-bank-variance',
      severity: metrics.residualUnexplainedPct > 20 ? 'critical' : 'high',
      area: 'gst',
      title: `Residual unexplained GST–bank variance at ${formatPct(metrics.residualUnexplainedPct)} after non-bank bridge`,
      detail: `Raw GST vs bank gap is ${formatLakhs(metrics.rawGstBankGapLakhs)} (${formatPct(metrics.rawGstBankVariancePct)}): annual bank credits ${formatLakhs(metrics.annualBankCredits)} vs GSTR-3B turnover ${formatLakhs(metrics.gstTurnover)}. The Cash & Non-Bank Bridge explains ${formatLakhs(metrics.explainedBridgeLakhs)} (${formatPct(metrics.bridgeCoveragePct)} coverage), leaving ${formatLakhs(metrics.residualUnexplainedLakhs)} unexplained — above the 12% true-mismatch tolerance.`,
      fix: 'Reconcile the residual unexplained gap: upload the Cash Book / Ledger, support credit-sales and unlinked-account settlements, document contra offsets, and explain any non-GST bank receipts (loans, inter-account transfers, capital). File DRC-03 or amend returns where turnover was under-reported.',
      impact: '+8–12 score points; clears the true mismatch red flag for GST-based turnover underwriting',
    });
  }

  const cashCompliance = evaluateCashCompliance(profile.cashBridge?.entries);
  if (cashCompliance.flags.length > 0) {
    const rules = Array.from(
      new Set(cashCompliance.flags.map((flag) => `${flag.section} (${flag.legacySection})`)),
    ).join(', ');
    flags.push({
      id: 'cash-compliance',
      severity: 'critical',
      area: 'cash',
      title: `Statutory cash compliance breach — ${cashCompliance.flags.length} cash transaction${cashCompliance.flags.length === 1 ? '' : 's'} flagged`,
      detail: `${rules}. Flagged cash value / exposure: ₹${formatNumberIN(cashCompliance.penaltyExposureRupees, 0)}. ${cashCompliance.flags
        .slice(0, 2)
        .map((flag) => flag.detail)
        .join(' ')}${cashCompliance.flags.length > 2 ? ` (+${cashCompliance.flags.length - 2} more)` : ''}`,
      fix: 'Keep cash receipts below ₹2,00,000 per person/day, cash business expenses within ₹10,000/day/person (₹35,000 for goods-carriage transporters), and route loans, deposits and property advances of ₹20,000 or more through banking channels. Remove or restructure flagged entries and consult your CA before filing.',
      impact: 'Avoids 100% penalty / expense disallowance exposure and protects credit approval',
    });
  }

  if (metrics.gstr1MismatchFlag) {
    flags.push({
      id: 'gstr1-vs-3b',
      severity: metrics.gstr1Vs3bPct > 8 ? 'high' : 'medium',
      area: 'gst',
      title: `GSTR-1 and GSTR-3B turnover differ by ${formatPct(metrics.gstr1Vs3bPct)}`,
      detail: `GSTR-1 declared outward supplies total ${formatLakhs(metrics.gstr1Turnover)} against ${formatLakhs(metrics.gstTurnover)} in GSTR-3B. Lenders treat a gap above 5% as a return-integrity red flag.`,
      fix: 'Match invoice-level outward supplies to the 3B summary, identify timing differences such as credit notes or amendments, and correct the next GSTR-1 / GSTR-3B cycle.',
      impact: '+3–5 score points; avoids a manual GST reconciliation query',
    });
  }

  if (metrics.dscr < 1.5) {
    const requiredEbitda = metrics.annualDebtService * 1.5;
    const ebitdaGap = Math.max(0, requiredEbitda - metrics.ebitda);
    flags.push({
      id: 'dscr-low',
      severity: metrics.dscr < 1.0 ? 'critical' : metrics.dscr < 1.25 ? 'high' : 'medium',
      area: 'banking',
      title: `DSCR at ${metrics.dscr >= 90 ? 'Nil debt' : formatRatioPlain(metrics.dscr)} is below the 1.50× comfort level`,
      detail: `EBITDA of ${formatLakhs(metrics.ebitda)} covers annual debt service of ${formatLakhs(metrics.annualDebtService)} at ${formatRatioPlain(metrics.dscr)}. At 1.50×, required EBITDA is ${formatLakhs(requiredEbitda)}.`,
      fix:
        ebitdaGap > 0
          ? `Improve EBITDA by ${formatLakhs(ebitdaGap)} (pricing, cost rationalisation), extend tenure to lower EMI, or prepay high-cost debt before applying.`
          : 'Maintain current EBITDA and avoid adding further debt before applying.',
      impact: '+4–8 score points; clears the primary term-loan rejection filter',
    });
  }

  if (metrics.mabCoverage < 1.5) {
    flags.push({
      id: 'mab-low',
      severity: metrics.mabCoverage < 1 ? 'high' : 'medium',
      area: 'banking',
      title: `MAB covers only ${metrics.mabCoverage >= 90 ? 'Nil debt' : formatRatioPlain(metrics.mabCoverage)} of monthly debt service`,
      detail: `Monthly average balance of ${formatLakhs(fin.mab)} against proposed monthly obligations of ${formatLakhs(fin.existingMonthlyEmi + fin.proposedMonthlyEmi)} leaves little buffer for EMIs.`,
      fix: 'Park at least 1–2 months of debt service in the operating current account for 90 days before applying and route all collections through linked accounts.',
      impact: '+2–4 score points; improves banking-conduct assessment',
    });
  }

  if (metrics.currentRatio < 1.33) {
    flags.push({
      id: 'current-ratio-low',
      severity: metrics.currentRatio < 1 ? 'high' : 'medium',
      area: 'leverage',
      title: `Current ratio at ${formatRatioPlain(metrics.currentRatio)} leaves a thin working-capital cushion`,
      detail: `Current assets of ${formatLakhs(fin.currentAssets)} against current liabilities of ${formatLakhs(fin.currentLiabilities)}. Most banks look for at least 1.33×.`,
      fix: 'Collect overdue receivables, induct unsecured promoter capital or quasi-equity, and restructure short-term liabilities to reach ≥1.33× before submission.',
      impact: '+1–3 score points; reduces sanctioned-limit haircuts',
    });
  }

  if (metrics.debtToEquity > 1.5) {
    flags.push({
      id: 'de-high',
      severity: metrics.debtToEquity > 2.5 ? 'high' : 'medium',
      area: 'leverage',
      title: `Debt-to-equity at ${metrics.debtToEquity >= 90 ? 'Negative net worth' : formatRatioPlain(metrics.debtToEquity)} is above the 1.5× comfort zone`,
      detail: `Total debt of ${formatLakhs(fin.totalDebt)} against tangible net worth of ${formatLakhs(fin.netWorth)}. Higher leverage compresses the term-loan eligible amount.`,
      fix: 'Induct equity or quasi-equity, convert promoter loans to equity, and use surplus collections to repay high-cost debt until D/E is below 1.5×.',
      impact: '+1–3 score points; expands term-loan headroom',
    });
  }

  if (fin.debtorDays > 75) {
    flags.push({
      id: 'debtor-days-high',
      severity: fin.debtorDays > 90 ? 'high' : 'medium',
      area: 'banking',
      title: `High debtor days (${fin.debtorDays} days) stretch cash conversion`,
      detail: `Receivables are locking up roughly ${formatLakhs((metrics.balanceSheetRevenue * fin.debtorDays) / 365)} of working capital. Invoice-discounting advance rates step down above 75 days.`,
      fix: 'Tighten collections, offer early-payment discounts, escalate top-5 overdue accounts and share a debtor-ageing report with lenders. Target under 60 days.',
      impact: 'Improves invoice-discounting advance rate and cashflow buffer',
    });
  }

  if (fin.chequeBounces > 0) {
    flags.push({
      id: 'cheque-bounces',
      severity: fin.chequeBounces >= 2 ? 'high' : 'medium',
      area: 'discipline',
      title: `${fin.chequeBounces} cheque bounce${fin.chequeBounces === 1 ? '' : 's'} in the last 12 months`,
      detail: `Cheque bounces / mandate failures directly reduce the Credit Discipline score to ${metrics.disciplineScore}/100 and are visible in banking conduct reports.`,
      fix: 'Maintain a one-EMI buffer in the current account, enable auto-debit alerts, and obtain a no-default conduct letter after six clean months.',
      impact: '+3–6 score points; removes a common bank policy rejection',
    });
  }

  if (fin.emiDelays > 0) {
    flags.push({
      id: 'emi-delays',
      severity: 'medium',
      area: 'discipline',
      title: `${fin.emiDelays} late EMI payment${fin.emiDelays === 1 ? '' : 's'} in the last 12 months`,
      detail: 'Delayed EMI servicing can trigger SMA classification and lower approval probability at banks and NBFCs.',
      fix: 'Enrol in NACH auto-debit with a buffer, align EMI dates with expected collections, and request regularisation of any SMA flag.',
      impact: '+1–2 score points; protects bureau and banking conduct',
    });
  }

  if (compliance.overdueCount > 0) {
    const overdueFilings = profile.filings.filter(
      (filing) => filing.status === 'unpaid' && getDaysUntil(filing.dueDate, now) < 0,
    );
    const names = overdueFilings.map((filing) => `${filing.type} (${filing.periodLabel})`).join(', ');
    flags.push({
      id: 'overdue-filings',
      severity: 'high',
      area: 'compliance',
      title: `${compliance.overdueCount} overdue compliance filing${compliance.overdueCount === 1 ? '' : 's'}`,
      detail: `${names || 'A statutory filing'} remain${compliance.overdueCount === 1 ? 's' : ''} unpaid. Late fees and interest accrue daily, and lenders verify GSTN / income-tax compliance before sanction.`,
      fix: 'Clear overdue GST / advance-tax dues immediately from the Compliance Copilot, download the challan receipts, and keep them in the vault.',
      impact: '+2.5 score points per cleared filing; avoids a policy-level rejection',
    });
  }

  const verifiedCategories = new Set(
    profile.docs.filter((doc) => doc.verified).map((doc) => doc.category),
  );
  const missingDocs = CORE_DOC_CATEGORIES.filter((category) => !verifiedCategories.has(category));
  if (missingDocs.length > 0) {
    flags.push({
      id: 'missing-docs',
      severity: missingDocs.some((category) =>
        ['GSTR-1', 'GSTR-3B', 'Bank Statement', 'Balance Sheet & P&L'].includes(category),
      )
        ? 'high'
        : 'medium',
      area: 'documents',
      title: `Missing verified document${missingDocs.length === 1 ? '' : 's'}: ${missingDocs.join(', ')}`,
      detail: 'Lenders require a complete, hash-verified document set before credit committee review. Missing core documents stall or reject applications.',
      fix: 'Fetch the missing documents through EntityLocker / GSTN (sandbox) or upload certified copies to the vault so each carries a SHA-256 fingerprint.',
      impact: '+0.7 score points per document; required for lender data-room access',
    });
  }

  return flags.sort((a, b) => severityOrder[a.severity] - severityOrder[b.severity]);
}

function limitForProduct(
  exposureProduct: 'wc' | 'term' | 'invoice' | 'flexi',
  exposure: ExposureResult,
  limitFactor: number,
): { limit: number; basis: string } {
  const wc = exposure.products.find((product) => product.id === 'wc')?.eligible ?? 0;
  const term = exposure.products.find((product) => product.id === 'term')?.eligible ?? 0;
  const invoice = exposure.products.find((product) => product.id === 'invoice')?.eligible ?? 0;
  if (exposureProduct === 'wc') {
    return { limit: Math.max(0, round1(wc * limitFactor)), basis: 'Working-capital eligible exposure' };
  }
  if (exposureProduct === 'term') {
    return { limit: Math.max(0, round1(term * limitFactor)), basis: 'Term-loan eligible exposure' };
  }
  if (exposureProduct === 'invoice') {
    return { limit: Math.max(0, round1(invoice * limitFactor)), basis: 'Invoice-discounting eligible exposure' };
  }
  return {
    limit: Math.max(0, round1((wc * 0.4 + term * 0.6) * limitFactor)),
    basis: 'Blended 40% WC + 60% term exposure',
  };
}

export function computeOffers(
  score: ScoreResult,
  exposure: ExposureResult,
  metrics: FinancialMetrics,
  compliance: FilingCompliance,
): LenderOffer[] {
  const offers: LenderOffer[] = LENDER_PRODUCTS.map((product) => {
    const lender = getLender(product.lenderId);
    let probability =
      product.baseProbability + (score.total - product.minScore) * product.scoreSlope;
    if (metrics.gstBankVarianceFlag) probability -= product.mismatchPenalty;
    if (compliance.overdueCount > 0) probability -= product.overduePenalty;
    if (metrics.dscr < 1.0) probability -= 8;
    const { limit, basis } = limitForProduct(product.exposureProduct, exposure, product.limitFactor);
    if (limit < 5) probability -= 10;
    const approvalProbability = clamp(Math.round(probability), 5, 96);
    const matchLabel: LenderOffer['matchLabel'] =
      approvalProbability >= 80
        ? 'Strong Match'
        : approvalProbability >= 58
          ? 'Moderate Match'
          : 'Low Match';
    return {
      id: product.id,
      lenderId: product.lenderId,
      lenderName: lender.name,
      lenderShort: lender.short,
      lenderCategory: lender.category,
      productName: product.productName,
      productType: product.productType,
      rateMin: product.rateMin,
      rateMax: product.rateMax,
      maxLimit: limit,
      limitBasis: basis,
      tenure: product.tenure,
      processingFee: product.processingFee,
      approvalProbability,
      matchLabel,
      keyConditions: product.keyConditions,
      exposureProduct: product.exposureProduct,
    };
  });

  offers.sort((a, b) => b.approvalProbability - a.approvalProbability);
  if (offers.length > 0) offers[0] = { ...offers[0], matchLabel: 'Best Match' };
  return offers;
}

export function computeFilingCompliance(filings: Filing[], now: Date): FilingCompliance {
  let overdueCount = 0;
  let dueSoonCount = 0;
  let upcomingCount = 0;
  let paidCount = 0;

  filings.forEach((filing) => {
    if (filing.status === 'paid') {
      paidCount += 1;
      return;
    }
    const days = getDaysUntil(filing.dueDate, now);
    if (days < 0) overdueCount += 1;
    else if (days <= 7) dueSoonCount += 1;
    else upcomingCount += 1;
  });

  const unpaidSorted = filings
    .filter((filing) => filing.status === 'unpaid')
    .sort((a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime());
  const nextFiling = unpaidSorted[0];

  const complianceScore = clamp(100 - overdueCount * 20 - dueSoonCount * 5, 0, 100);
  const label =
    complianceScore >= 90 ? 'On track' : complianceScore >= 70 ? 'Needs attention' : 'At risk';

  return {
    overdueCount,
    dueSoonCount,
    upcomingCount,
    paidCount,
    nextFiling,
    complianceScore,
    label,
  };
}

export function computeTaxSummary(profile: Profile, now: Date): TaxSummary {
  const periodLabel = getPreviousMonthLabel(now);
  const fin = profile.financials;
  const gstr3b = fin.monthlyGstr3b.length > 0 ? fin.monthlyGstr3b[fin.monthlyGstr3b.length - 1] : 0;
  const taxableTurnover = round2(gstr3b);
  const outputGst = round2(taxableTurnover * (fin.gstRatePct / 100));
  const eligibleItc = round2(outputGst * (fin.itcRatioPct / 100));
  const netPayable = round2(Math.max(0, outputGst - eligibleItc));
  const filing = profile.filings.find(
    (item) => item.type === 'GSTR-3B' && item.periodLabel === periodLabel,
  );
  const missingItcGst = round2(
    profile.missingInvoices.reduce((total, invoice) => total + invoice.gstAmount, 0),
  );

  return {
    periodLabel,
    taxableTurnover,
    gstRatePct: fin.gstRatePct,
    outputGst,
    itcRatioPct: fin.itcRatioPct,
    eligibleItc,
    netPayable,
    cgst: round2(netPayable / 2),
    sgst: round2(netPayable / 2),
    missingItcGst,
    filingId: filing?.id,
    filingStatus: filing ? (filing.status === 'paid' ? 'paid' : 'unpaid') : 'none',
  };
}

export function computeAnalytics(profile: Profile, now: Date): ProfileAnalytics {
  const metrics = computeFinancialMetrics(profile.financials, profile.cashBridge);
  const compliance = computeFilingCompliance(profile.filings, now);
  const score = computeScore(profile, metrics, compliance);
  const exposure = computeExposure(profile.financials, metrics, score);
  const redFlags = detectRedFlags(profile, metrics, compliance, now);
  const offers = computeOffers(score, exposure, metrics, compliance);
  const taxSummary = computeTaxSummary(profile, now);
  return { metrics, score, exposure, redFlags, offers, taxSummary, compliance };
}

export function hasActiveConsentFor(profile: Profile, lenderId: string, now: Date): boolean {
  return profile.consents.some(
    (consent) => consent.lenderId === lenderId && getConsentStatus(consent, now) === 'active',
  );
}

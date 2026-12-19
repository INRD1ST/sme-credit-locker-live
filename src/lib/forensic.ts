import { REGISTRY_DOC_CATEGORIES } from '../data/catalog';
import type { CmaYearSnapshot, Profile, ProfileAnalytics } from '../types';
import { evaluateCashBridge } from './cashBridge';
import { computeWorkingCapital, resolveCmaState } from './cma';
import { computeAnalytics } from './finance';
import { formatLakhs, formatNumberIN, formatPct, round2 } from './format';
import { evaluateInsurance, getInsuranceSummary } from './insurance';
import { activeRegistryRejection } from './registry';
import { computeStockDP } from './stock';

export type ForensicSeverity = 'critical' | 'watchlist' | 'clean';

export type ForensicArea =
  | 'discipline'
  | 'gst'
  | 'cash'
  | 'stock'
  | 'insurance'
  | 'collateral'
  | 'compliance';

export interface ForensicFinding {
  id: string;
  severity: ForensicSeverity;
  area: ForensicArea;
  title: string;
  detail: string;
  fix: string;
}

export interface ForensicReport {
  findings: ForensicFinding[];
  critical: ForensicFinding[];
  watchlist: ForensicFinding[];
  clean: ForensicFinding[];
  counts: Record<ForensicSeverity, number>;
  generatedAt: string;
}

/** Deterministic bank-grade forensic checks run privately on the SME's live locker data. */
export function runForensicXRay(profile: Profile, analytics: ProfileAnalytics, now: Date): ForensicReport {
  const findings: ForensicFinding[] = [];
  const metrics = analytics.metrics;
  const fin = profile.financials;

  // 1. Cheque bounces / return discipline
  if (fin.chequeBounces > 0) {
    findings.push({
      id: 'cheque-bounces',
      severity: fin.chequeBounces >= 2 ? 'critical' : 'watchlist',
      area: 'discipline',
      title: `${fin.chequeBounces} cheque bounce / return${fin.chequeBounces === 1 ? '' : 's'} in the last 12 months`,
      detail: `Discipline score is ${metrics.disciplineScore}/100 with ${fin.chequeBounces} bounce(s) and ${fin.emiDelays} EMI delay(s). Banks treat repeated returns as a conduct red flag even when turnover is strong.`,
      fix: 'Clear outstanding dues, avoid fresh post-dated instructions until conduct improves, and upload the latest real bank statement CSV in AA Reconciler so the bounce count refreshes from actual data.',
    });
  } else {
    findings.push({
      id: 'cheque-bounces',
      severity: 'clean',
      area: 'discipline',
      title: 'No cheque bounces or return transactions detected',
      detail: `Discipline score is ${metrics.disciplineScore}/100 with ${fin.emiDelays} EMI delay(s) in 12 months.`,
      fix: 'No action needed — keep the banking conduct clean and re-upload the latest bank statement CSV periodically.',
    });
  }

  // 2. Unexplained GST vs Bank variance
  if (metrics.gstBankVarianceFlag) {
    findings.push({
      id: 'gst-bank-variance',
      severity: 'critical',
      area: 'gst',
      title: `Residual unexplained GST–bank variance at ${formatPct(metrics.residualUnexplainedPct)} (above 12%)`,
      detail: `Raw gap is ${formatLakhs(metrics.rawGstBankGapLakhs)} (${formatPct(metrics.rawGstBankVariancePct)}): annual bank credits ${formatLakhs(metrics.annualBankCredits)} vs GSTR-3B turnover ${formatLakhs(metrics.gstTurnover)}. The non-bank bridge explains ${formatLakhs(metrics.explainedBridgeLakhs)} (${formatPct(metrics.bridgeCoveragePct)}), leaving ${formatLakhs(metrics.residualUnexplainedLakhs)} unexplained.`,
      fix: 'Upload the real Bank Statement CSV and GST portal JSON, complete the Cash & Non-Bank Bridge buckets (cash sales, credit sales/debtors, unlinked UPI/QR, contra offsets), and document any non-GST bank receipts such as loans or capital introduced.',
    });
  } else if (metrics.residualUnexplainedPct > 6) {
    findings.push({
      id: 'gst-bank-variance',
      severity: 'watchlist',
      area: 'gst',
      title: `GST–bank variance at ${formatPct(metrics.residualUnexplainedPct)} — within tolerance but worth explaining`,
      detail: `Residual unexplained gap is ${formatLakhs(metrics.residualUnexplainedLakhs)} after ${formatLakhs(metrics.explainedBridgeLakhs)} of bridge explanations. A 12% residual triggers a true-mismatch flag.`,
      fix: 'Add supporting entries to the Cash & Non-Bank Bridge and keep the latest GST JSON / bank CSV uploaded so the variance stays below 12%.',
    });
  } else {
    findings.push({
      id: 'gst-bank-variance',
      severity: 'clean',
      area: 'gst',
      title: `GST–bank variance reconciled at ${formatPct(metrics.residualUnexplainedPct)} residual`,
      detail: `Annual bank credits ${formatLakhs(metrics.annualBankCredits)} vs GSTR-3B turnover ${formatLakhs(metrics.gstTurnover)}; bridge explains ${formatLakhs(metrics.explainedBridgeLakhs)} (${formatPct(metrics.bridgeCoveragePct)}).`,
      fix: 'No action needed — refresh bank statement CSV and GST returns each month to keep the reconciliation current.',
    });
  }

  // 3. Statutory cash compliance breaches
  const cashBridge = evaluateCashBridge(profile);
  const cashFlags = cashBridge.compliance.flags;
  if (cashFlags.length > 0) {
    const sections = Array.from(new Set(cashFlags.map((flag) => `${flag.section} (${flag.legacySection})`))).join(', ');
    findings.push({
      id: 'cash-compliance',
      severity: 'critical',
      area: 'cash',
      title: `${cashFlags.length} statutory cash compliance breach${cashFlags.length === 1 ? '' : 'es'} detected`,
      detail: `${sections}. Flagged cash exposure is ₹${formatNumberIN(cashBridge.compliance.penaltyExposureRupees, 0)} with potential 100% penalty / disallowance.`,
      fix: 'Open the Cash Compliance Ledger in AA Reconciler: route receipts above ₹2,00,000 through banking channels, keep cash business expenses within limits, and repay/accept loans or deposits of ₹20,000+ only via cheque / UPI / NEFT. Remove or restructure flagged entries and confirm with your CA.',
    });
  } else {
    findings.push({
      id: 'cash-compliance',
      severity: 'clean',
      area: 'cash',
      title: 'No statutory cash compliance breaches (Sec 186 / 36(4) / 185 / 188)',
      detail: 'Logged cash entries are within the Income-tax Act, 2025 cash limits.',
      fix: 'No action needed — keep logging notable cash entries so the check stays live.',
    });
  }

  // 4. Aged stock >90 days (RBI IRACP)
  const stockDP = computeStockDP(profile.stockStatement, now);
  if (stockDP.staleness === 'stale') {
    findings.push({
      id: 'aged-stock',
      severity: 'critical',
      area: 'stock',
      title: `Stock statement is stale at ${stockDP.statementAgeDays} days (RBI IRACP 90-day limit breached)`,
      detail: `Total stock ${formatLakhs(stockDP.totalStockValue)} · final drawing power ${formatLakhs(stockDP.finalDrawingPower)}. Statements older than 90 days are not accepted for drawing power.`,
      fix: 'Re-run Stock & DP Builder with current quantities and prices, refresh the statement date, and upload the signed stock statement to the vault.',
    });
  } else if (stockDP.staleness === 'approaching' || profile.stockStatement.items.length === 0) {
    findings.push({
      id: 'aged-stock',
      severity: 'watchlist',
      area: 'stock',
      title:
        profile.stockStatement.items.length === 0
          ? 'No inventory items in the stock statement yet'
          : `Stock statement is approaching the 90-day IRACP limit (${stockDP.statementAgeDays} days old)`,
      detail:
        profile.stockStatement.items.length === 0
          ? 'Drawing power is currently zero because no stock items have been added.'
          : `Total stock ${formatLakhs(stockDP.totalStockValue)} · drawing power ${formatLakhs(stockDP.finalDrawingPower)} · ${stockDP.daysToStale} day(s) to the 90-day limit.`,
      fix: 'Open Stock & DP Builder, add or refresh inventory rows (or use Speak to Vault), and save a fresh statement.',
    });
  } else {
    findings.push({
      id: 'aged-stock',
      severity: 'clean',
      area: 'stock',
      title: `Stock statement is fresh (${stockDP.statementAgeDays} days old)`,
      detail: `Total stock ${formatLakhs(stockDP.totalStockValue)} · drawing power ${formatLakhs(stockDP.finalDrawingPower)} · ${stockDP.daysToStale} day(s) to the 90-day IRACP limit.`,
      fix: 'No action needed — refresh within 60 days to stay comfortably inside the RBI IRACP norm.',
    });
  }

  // 5. Underinsurance / missing Bank Hypothecation clause
  const insuranceEval = evaluateInsurance(profile, now);
  const insuranceSummary = getInsuranceSummary(insuranceEval);
  const insuranceCritical =
    insuranceEval.policyStatus === 'none' ||
    insuranceEval.policyStatus === 'expired' ||
    insuranceEval.clauseStatus === 'missing' ||
    insuranceEval.clauseStatus === 'needs_update' ||
    insuranceEval.coverageStatus === 'underinsured';
  const insuranceWatch =
    insuranceEval.policyStatus === 'renewal_due' ||
    insuranceEval.coverageStatus === 'minor_underinsurance' ||
    insuranceEval.missingAddons.length > 0;
  if (insuranceCritical) {
    findings.push({
      id: 'insurance-clause',
      severity: 'critical',
      area: 'insurance',
      title:
        insuranceEval.policyStatus === 'none'
          ? 'No active insurance policy — Bank Hypothecation / Loss Payee clause missing'
          : insuranceEval.clauseStatus !== 'active'
            ? `Bank Hypothecation (Loss Payee) clause ${insuranceEval.clauseStatus === 'missing' ? 'missing' : 'needs update'}`
            : insuranceEval.policyStatus === 'expired'
              ? 'Insurance policy has expired'
              : 'Insurance sum insured is below the live stock value (underinsured)',
      detail: `${insuranceSummary.label}: ${insuranceSummary.detail} Required Loss Payee: ${insuranceEval.requirement.hypothecationBankName} · live stock ${formatLakhs(insuranceEval.stockValueLakhs)} · required cover ${insuranceEval.requirement.coverType}.`,
      fix: 'Open Insurance, activate a published plan or upload the existing policy schedule with the Bank Hypothecation (Loss Payee) clause in favour of the bank and sum insured covering live stock + fixed assets.',
    });
  } else if (insuranceWatch) {
    findings.push({
      id: 'insurance-clause',
      severity: 'watchlist',
      area: 'insurance',
      title:
        insuranceEval.policyStatus === 'renewal_due'
          ? `Insurance renewal due in ${insuranceEval.daysToRenewal} day(s)`
          : insuranceEval.coverageStatus === 'minor_underinsurance'
            ? `Minor underinsurance (${formatPct(insuranceEval.shortfallPct)}) — BSUS waiver applies`
            : `Bank-required add-on(s) missing: ${insuranceEval.missingAddons.join(', ')}`,
      detail: `${insuranceSummary.label}: ${insuranceSummary.detail}`,
      fix: 'Request a renewal quote / add-on endorsement from the insurer and keep the Loss Payee clause continuous.',
    });
  } else {
    findings.push({
      id: 'insurance-clause',
      severity: 'clean',
      area: 'insurance',
      title: 'Active insurance policy with valid Bank Hypothecation clause and adequate cover',
      detail: `${insuranceSummary.label}: ${insuranceSummary.detail}`,
      fix: 'No action needed — renew before expiry to keep the Loss Payee clause continuous.',
    });
  }

  // 6. Unverified offline collateral
  const registryDocs = profile.docs.filter((doc) => REGISTRY_DOC_CATEGORIES.includes(doc.category));
  const rejectedDocs = registryDocs.filter((doc) => activeRegistryRejection(doc));
  const pendingDocs = registryDocs.filter((doc) => !doc.govVerified && !activeRegistryRejection(doc));
  const verifiedDocs = registryDocs.filter((doc) => doc.govVerified);
  if (rejectedDocs.length > 0) {
    findings.push({
      id: 'offline-collateral',
      severity: 'critical',
      area: 'collateral',
      title: `${rejectedDocs.length} offline collateral record${rejectedDocs.length === 1 ? '' : 's'} rejected by the registry verifier`,
      detail: rejectedDocs.map((doc) => `${doc.category}: ${doc.govRejectionReason ?? 'Flagged'}${doc.govRejectionNote ? ` — ${doc.govRejectionNote}` : ''}`).join(' | '),
      fix: 'Open Offline Collateral, read the rejection reason and fix instruction, and upload a corrected replacement record for registry re-verification.',
    });
  } else if (registryDocs.length === 0 || pendingDocs.length > 0) {
    findings.push({
      id: 'offline-collateral',
      severity: 'watchlist',
      area: 'collateral',
      title:
        registryDocs.length === 0
          ? 'No physical collateral records uploaded (Land Patta / Lease / Trade License)'
          : `${pendingDocs.length} offline collateral record${pendingDocs.length === 1 ? '' : 's'} awaiting registry verification`,
      detail: `${verifiedDocs.length} Gov-Verified of ${registryDocs.length} registry record(s). Unverified physical records do not support collateral-backed limits or CERSAI readiness.`,
      fix: 'Upload Land Patta / Title Deed, Registered Lease and Trade License in Offline Collateral and have the Government / Registry Verifier stamp them.',
    });
  } else {
    findings.push({
      id: 'offline-collateral',
      severity: 'clean',
      area: 'collateral',
      title: `All ${verifiedDocs.length} offline collateral record${verifiedDocs.length === 1 ? '' : 's'} are Gov-Verified`,
      detail: registryDocs.map((doc) => `${doc.category}${doc.govRegistryRef ? ` (${doc.govRegistryRef})` : ''}`).join(' · '),
      fix: 'No action needed — keep the registry-verified originals in the vault.',
    });
  }

  // 7. Missing CA UDINs
  const bankCertCount = profile.caBankCertificates.length;
  const cmaCertified = Boolean(profile.cma?.certified);
  if (!profile.caCertification) {
    findings.push({
      id: 'ca-udin',
      severity: 'critical',
      area: 'compliance',
      title: 'Financials are not CA-certified — no UDIN attached',
      detail: `Bank certificates issued: ${bankCertCount}/4 · CMA projections certified: ${cmaCertified ? 'Yes' : 'No'}. Lenders require a CA UDIN on the financials for a complete BRE pack.`,
      fix: 'Assign your CA email from the header, then ask the CA to open the CA Workbench and click “Certify Financials & Attach UDIN”.',
    });
  } else if (bankCertCount < 4 || !cmaCertified) {
    const missing: string[] = [];
    if (bankCertCount < 4) missing.push(`${4 - bankCertCount} bank certificate(s)`);
    if (!cmaCertified) missing.push('CMA working capital projections');
    findings.push({
      id: 'ca-udin',
      severity: 'watchlist',
      area: 'compliance',
      title: `Financials certified (UDIN ${profile.caCertification.udin}) but ${missing.join(' and ')} pending`,
      detail: `Bank certificates issued: ${bankCertCount}/4 · CMA projections certified: ${cmaCertified ? 'Yes' : 'No'}.`,
      fix: 'In the CA Workbench, certify the remaining bank certificates and the 3-year CMA projections with separate UDINs.',
    });
  } else {
    findings.push({
      id: 'ca-udin',
      severity: 'clean',
      area: 'compliance',
      title: 'Financials, 4 bank certificates and CMA projections are CA-certified with UDINs',
      detail: `Financials UDIN ${profile.caCertification.udin} · ${bankCertCount}/4 bank certificates · CMA UDIN ${profile.cma?.certified?.udin ?? '—'}.`,
      fix: 'No action needed — re-certify after any material change in financials or projections.',
    });
  }

  const critical = findings.filter((finding) => finding.severity === 'critical');
  const watchlist = findings.filter((finding) => finding.severity === 'watchlist');
  const clean = findings.filter((finding) => finding.severity === 'clean');
  return {
    findings,
    critical,
    watchlist,
    clean,
    counts: { critical: critical.length, watchlist: watchlist.length, clean: clean.length },
    generatedAt: now.toISOString(),
  };
}

export function buildForensicSnapshot(profile: Profile, analytics: ProfileAnalytics, report: ForensicReport): Record<string, unknown> {
  return {
    business: { legalName: profile.legalName, entityType: profile.entityType, gstin: profile.gstin, state: profile.state },
    readinessScore: analytics.score.total,
    scoreBand: analytics.score.band,
    metrics: analytics.metrics,
    stockDP: computeStockDP(profile.stockStatement, new Date()),
    insurance: evaluateInsurance(profile, new Date()).clauseMessage,
    caCertification: profile.caCertification ? { udin: profile.caCertification.udin, financialYear: profile.caCertification.financialYear } : null,
    cmaCertified: Boolean(profile.cma?.certified),
    forensicCounts: report.counts,
    forensicFindings: report.findings.map((finding) => ({
      severity: finding.severity,
      area: finding.area,
      title: finding.title,
      detail: finding.detail,
      fix: finding.fix,
    })),
  };
}

export function buildForensicMessages(profile: Profile, analytics: ProfileAnalytics, report: ForensicReport): { role: 'system' | 'user'; content: string }[] {
  const system = `You are a senior Indian bank credit-risk forensic reviewer inside SME Credit Locker. Review the deterministic forensic findings and live snapshot below.
Write a concise, private, bank-grade forensic review for the SME owner (under 280 words):
- Start with a one-line verdict on credit readiness.
- Group the top issues into CRITICAL and WATCHLIST with the exact rupee/lakh figures from the snapshot and one concrete fix each.
- End with a 3-step 30-day action plan prioritised by score/limit impact.
- Do not invent figures. All monetary values are ₹ Lakhs unless stated. This review is private to the SME and never shown to banks.`;
  return [
    { role: 'system', content: system },
    { role: 'user', content: `LIVE FORENSIC SNAPSHOT (JSON):\n${JSON.stringify(buildForensicSnapshot(profile, analytics, report))}` },
  ];
}

export function buildLocalForensicReview(report: ForensicReport, profile: Profile, analytics: ProfileAnalytics): string {
  const lines: string[] = [];
  lines.push(`**Private Forensic Verdict — ${profile.shortName}**`);
  lines.push(
    `Readiness score ${analytics.score.total}/100 (${analytics.score.band}, Grade ${analytics.score.grade}) · ${report.counts.critical} critical · ${report.counts.watchlist} watchlist · ${report.counts.clean} clean checks.`,
  );
  lines.push('');
  if (report.critical.length > 0) {
    lines.push('**CRITICAL — fix before granting bank consent**');
    report.critical.slice(0, 4).forEach((finding, index) => {
      lines.push(`${index + 1}. **${finding.title}** — ${finding.detail} Fix: ${finding.fix}`);
    });
    lines.push('');
  } else {
    lines.push('**CRITICAL:** None — no bank-blocking forensic issues detected.');
    lines.push('');
  }
  if (report.watchlist.length > 0) {
    lines.push('**WATCHLIST**');
    report.watchlist.slice(0, 4).forEach((finding) => {
      lines.push(`- **${finding.title}** — ${finding.fix}`);
    });
    lines.push('');
  }
  lines.push('**30-day action plan**');
  const ordered = [...report.critical, ...report.watchlist].slice(0, 3);
  if (ordered.length === 0) {
    lines.push('1. Keep documents, GST JSON, bank CSV and insurance renewal current — the locker is bank-ready.');
  } else {
    ordered.forEach((finding, index) => {
      lines.push(`${index + 1}. ${finding.fix}`);
    });
  }
  lines.push('');
  lines.push('_Local deterministic forensic engine used (no live /api/analyze response available)._');
  return lines.join('\n');
}

/* ------------------------------------------------------------------ */
/* 90-Day Credit Time-Machine simulator                                */
/* ------------------------------------------------------------------ */

export interface TimeMachineLevers {
  collectOverdueDebtorsLakhs: number;
  caCashBookAttestation: boolean;
  govPattaVerification: boolean;
  clearPendingGstFilings: boolean;
  resolveCashComplianceFlags: boolean;
}

export interface TimeMachineResult {
  baselineScore: number;
  projectedScore: number;
  scoreDelta: number;
  baselineLimitLakhs: number;
  projectedLimitLakhs: number;
  limitDeltaLakhs: number;
  rateSavingsBps: number;
  annualInterestSavingsRupees: number;
  projectedRawLimitLakhs: number;
  notes: string[];
}

function cloneProfileForSimulation(profile: Profile): Profile {
  const snapshots = profile.cma
    ? (profile.cma.snapshots.map((snapshot) => ({ ...snapshot })) as [CmaYearSnapshot, CmaYearSnapshot, CmaYearSnapshot])
    : undefined;
  return {
    ...profile,
    financials: {
      ...profile.financials,
      monthlyBankCredits: [...profile.financials.monthlyBankCredits],
      monthlyGstr3b: [...profile.financials.monthlyGstr3b],
      monthlyGstr1: [...profile.financials.monthlyGstr1],
      monthlyBsRevenue: [...profile.financials.monthlyBsRevenue],
    },
    docs: profile.docs.map((doc) => ({ ...doc })),
    filings: profile.filings.map((filing) => ({ ...filing })),
    cashBridge: {
      ...profile.cashBridge,
      buckets: { ...profile.cashBridge.buckets },
      entries: profile.cashBridge.entries.map((entry) => ({ ...entry })),
    },
    stockStatement: {
      ...profile.stockStatement,
      items: profile.stockStatement.items.map((item) => ({ ...item })),
    },
    assetLiability: profile.assetLiability.map((item) => ({ ...item })),
    insurance: {
      ...profile.insurance,
      requirement: { ...profile.insurance.requirement, addons: [...profile.insurance.requirement.addons] },
      policy: profile.insurance.policy,
    },
    cma: profile.cma && snapshots ? { ...profile.cma, snapshots } : undefined,
  };
}

function riskFactor(score: number): number {
  return Math.min(1, Math.max(0.55, 0.55 + (score / 100) * 0.45));
}

function rawWorkingCapitalLimit(profile: Profile, now: Date, extraTurnoverLakhs: number): number {
  const cmaState = resolveCmaState(profile, now);
  const wc = computeWorkingCapital(profile, cmaState, now);
  const nayak = round2((wc.projectedTurnoverLakhs + extraTurnoverLakhs) * 0.2);
  const candidates = [nayak, wc.tandon.mpbfLakhs, wc.drawingPowerLakhs].filter((value) => value > 0);
  return candidates.length > 0 ? round2(Math.min(...candidates)) : 0;
}

/**
 * Simulate a 90-day credit turnaround on a cloned locker. Never mutates the saved profile.
 * Levers change bank credits, cash-book acceptance, collateral verification, GST filing
 * compliance and statutory cash flags; readiness score and risk-adjusted eligible WC limit
 * are recomputed with the real underwriting engine.
 */
export function simulateCreditTimeMachine(
  profile: Profile,
  analytics: ProfileAnalytics,
  now: Date,
  levers: TimeMachineLevers,
): TimeMachineResult {
  const baselineScore = analytics.score.total;
  const baselineRaw = rawWorkingCapitalLimit(profile, now, 0);
  const baselineLimitLakhs = round2(baselineRaw * riskFactor(baselineScore));

  const sim = cloneProfileForSimulation(profile);
  const notes: string[] = [];

  const collected = Math.max(0, round2(levers.collectOverdueDebtorsLakhs));
  if (collected > 0) {
    const credits = sim.financials.monthlyBankCredits;
    if (credits.length === 0) {
      sim.financials.monthlyBankCredits = Array.from({ length: 12 }, (_, index) => (index === 11 ? collected : 0));
    } else {
      credits[credits.length - 1] = round2((credits[credits.length - 1] ?? 0) + collected);
    }
    sim.financials.mab = round2(sim.financials.mab + collected * 0.2);
    const revenue = analytics.metrics.balanceSheetRevenue;
    if (revenue > 0) {
      sim.financials.debtorDays = Math.max(0, Math.round(sim.financials.debtorDays - (collected / revenue) * 365));
    }
    notes.push(`Collected overdue debtors add ${formatLakhs(collected)} to bank credits and improve MAB / debtor days.`);
  }

  let extraTurnover = 0;
  if (levers.caCashBookAttestation) {
    sim.cashBridge = {
      ...sim.cashBridge,
      caAttested: true,
      caAttestedAt: now.toISOString(),
      caAttestedBy: '90-day simulator',
    };
    extraTurnover = round2(
      sim.cashBridge.buckets.cashBookSales * (1 - sim.cashBridge.lenderHaircutPct / 100),
    );
    notes.push(
      extraTurnover > 0
        ? `CA Cash Book attestation accepts ${formatLakhs(extraTurnover)} of cash turnover at ${formatNumberIN(100 - sim.cashBridge.lenderHaircutPct, 0)}% weight, adding ${formatLakhs(round2(extraTurnover * 0.2))} to the Nayak limit.`
        : 'CA Cash Book attestation enabled — add Cash Book sales in AA Reconciler to see the turnover benefit.',
    );
  }

  if (levers.resolveCashComplianceFlags) {
    const flaggedBefore = evaluateCashBridge(profile).compliance.flags.length;
    sim.cashBridge = { ...sim.cashBridge, entries: [] };
    notes.push(
      flaggedBefore > 0
        ? `Resolving statutory cash flags removes ${flaggedBefore} breach(es) and the compliance score penalty.`
        : 'No statutory cash flags to resolve — cash compliance is already clean.',
    );
  }

  if (levers.clearPendingGstFilings) {
    const pending = sim.filings.filter((filing) => filing.status === 'unpaid').length;
    sim.filings = sim.filings.map((filing) =>
      filing.status === 'unpaid'
        ? { ...filing, status: 'paid' as const, paidAt: now.toISOString() }
        : filing,
    );
    notes.push(
      pending > 0
        ? `Clearing ${pending} pending GST / tax filing(s) removes overdue-filing penalties from the compliance pillar.`
        : 'No pending filings tracked — GST returns are up to date.',
    );
  }

  let govBonus = 0;
  if (levers.govPattaVerification) {
    const registryDocs = profile.docs.filter((doc) => REGISTRY_DOC_CATEGORIES.includes(doc.category));
    const unverifiedBefore = registryDocs.filter((doc) => !doc.govVerified).length;
    sim.docs = sim.docs.map((doc) =>
      REGISTRY_DOC_CATEGORIES.includes(doc.category)
        ? {
            ...doc,
            govVerified: true,
            govRejected: false,
            govRejectionResolvedByDocId: undefined,
          }
        : doc,
    );
    govBonus = unverifiedBefore > 0 ? Math.min(3, unverifiedBefore * 1.5) : 0;
    notes.push(
      unverifiedBefore > 0
        ? `Gov registry verification of ${unverifiedBefore} physical record(s) adds a collateral-confidence uplift of +${govBonus.toFixed(1)} score points.`
        : 'All registry records are already Gov-Verified — no additional collateral uplift.',
    );
  }

  const projectedAnalytics = computeAnalytics(sim, now);
  const projectedScore = Math.min(100, Math.round(projectedAnalytics.score.total + govBonus));
  const projectedRaw = rawWorkingCapitalLimit(sim, now, extraTurnover);
  const projectedLimitLakhs = round2(projectedRaw * riskFactor(projectedScore));
  const scoreDelta = projectedScore - baselineScore;
  const limitDeltaLakhs = round2(projectedLimitLakhs - baselineLimitLakhs);

  const bpsRaw = Math.max(0, scoreDelta) * 4 + (limitDeltaLakhs > 0 ? 8 : 0);
  const rateSavingsBps = Math.min(150, Math.max(0, Math.round(bpsRaw)));
  const annualInterestSavingsRupees = Math.round((projectedLimitLakhs * 100000 * rateSavingsBps) / 10000);

  if (notes.length === 0) {
    notes.push('Move the levers to simulate the 90-day credit turnaround. Nothing is saved — this is a private what-if simulation.');
  }

  return {
    baselineScore,
    projectedScore,
    scoreDelta,
    baselineLimitLakhs,
    projectedLimitLakhs,
    limitDeltaLakhs,
    rateSavingsBps,
    annualInterestSavingsRupees,
    projectedRawLimitLakhs: projectedRaw,
    notes,
  };
}

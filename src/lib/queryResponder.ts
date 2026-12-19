import type { Profile, ProfileAnalytics } from '../types';
import { evaluateCashBridge } from './cashBridge';
import type { FireworksMessage } from './fireworks';
import { formatDate, formatLakhs, formatNumberIN, formatPct } from './format';
import { evaluateInsurance, getInsuranceSummary } from './insurance';
import { computeStockDP } from './stock';

export interface QueryReplySnapshot {
  business: {
    legalName: string;
    gstin: string;
    state: string;
    entityType: string;
    caName: string;
    caEmail: string;
  };
  score: { total: number; band: string; grade: string };
  gst: {
    gstr3bTurnoverLakhs: number;
    gstr1TurnoverLakhs: number;
    bookRevenueLakhs: number;
    gstr1Vs3bPct: number;
    gstr1MismatchFlag: boolean;
    rawGstBankGapLakhs: number;
    rawGstBankVariancePct: number;
    residualUnexplainedLakhs: number;
    residualUnexplainedPct: number;
    trueMismatchFlag: boolean;
    bridgeCoveragePct: number;
    explainedBridgeLakhs: number;
  };
  bank: {
    annualBankCreditsLakhs: number;
    mabLakhs: number;
    chequeBounces: number;
    existingMonthlyEmiLakhs: number;
    uploadedStatement: {
      fileName: string;
      bankName: string;
      periodFrom: string;
      periodTo: string;
      totalCreditsLakhs: number;
      totalDebitsLakhs: number;
      averageMonthlyBalanceLakhs: number;
      emiOutflowCount: number;
      emiOutflowLakhs: number;
      chequeBounceCount: number;
      transactionCount: number;
    } | null;
  };
  cashBridge: {
    buckets: { cashBookSales: number; creditSales: number; unlinkedBank: number; contraOffsets: number };
    caAttested: boolean;
    caAttestedBy: string;
    lenderHaircutPct: number;
    acceptedCashTurnoverLakhs: number;
    unacceptedCashTurnoverLakhs: number;
    underwritingTurnoverLakhs: number;
    underwritingVariancePct: number;
    complianceFlagCount: number;
    compliancePenaltyExposureRupees: number;
    complianceFlags: string[];
  };
  stock: {
    itemCount: number;
    totalStockValueLakhs: number;
    unpaidCreditorsLakhs: number;
    eligibleReceivablesLakhs: number;
    finalDrawingPowerLakhs: number;
    statementAgeDays: number;
    staleness: string;
  };
  udin: {
    financialsCertified: boolean;
    financialsUdin: string | null;
    financialYear: string | null;
    caName: string | null;
    bankCertificatesCount: number;
    bankCertificates: Array<{ label: string; udin: string }>;
    cmaCertified: boolean;
    cmaUdin: string | null;
    totalUdinCount: number;
  };
  insurance: {
    coverType: string;
    hypothecationBankName: string;
    requiredAddons: string[];
    policyStatus: string;
    clauseStatus: string;
    clauseMessage: string;
    coverageStatus: string;
    underinsuranceMessage: string;
    summaryLabel: string;
    summaryDetail: string;
    policy: { insurerName: string; planName: string; policyNumber: string; sumInsuredLakhs: number; renewalDate: string; addons: string[] } | null;
  };
  compliance: {
    overdueFilings: number;
    nextFiling: string | null;
    missingItcInvoiceCount: number;
    missingItcGstLakhs: number;
  };
}

function lakhsWithRupees(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return `${formatLakhs(safe)} (₹${formatNumberIN(safe * 100000, 0)})`;
}

export function buildQueryReplySnapshot(profile: Profile, analytics: ProfileAnalytics, now: Date): QueryReplySnapshot {
  const cashBridge = evaluateCashBridge(profile);
  const stockDP = computeStockDP(profile.stockStatement, now);
  const insurance = evaluateInsurance(profile, now);
  const insuranceSummary = getInsuranceSummary(insurance);
  const m = analytics.metrics;
  const bankStatement = profile.bankStatement;
  const bankCertificates = profile.caBankCertificates.map((cert) => ({ label: cert.label, udin: cert.udin }));
  const totalUdinCount =
    (profile.caCertification ? 1 : 0) + profile.caBankCertificates.length + (profile.cma?.certified ? 1 : 0);
  const missingItcGstLakhs = profile.missingInvoices.reduce((total, invoice) => total + invoice.gstAmount, 0);

  return {
    business: {
      legalName: profile.legalName,
      gstin: profile.gstin,
      state: profile.state,
      entityType: profile.entityType,
      caName: profile.ca.name,
      caEmail: profile.ca.email,
    },
    score: { total: analytics.score.total, band: analytics.score.band, grade: analytics.score.grade },
    gst: {
      gstr3bTurnoverLakhs: m.gstTurnover,
      gstr1TurnoverLakhs: m.gstr1Turnover,
      bookRevenueLakhs: m.balanceSheetRevenue,
      gstr1Vs3bPct: m.gstr1Vs3bPct,
      gstr1MismatchFlag: m.gstr1MismatchFlag,
      rawGstBankGapLakhs: m.rawGstBankGapLakhs,
      rawGstBankVariancePct: m.rawGstBankVariancePct,
      residualUnexplainedLakhs: m.residualUnexplainedLakhs,
      residualUnexplainedPct: m.residualUnexplainedPct,
      trueMismatchFlag: m.gstBankVarianceFlag,
      bridgeCoveragePct: m.bridgeCoveragePct,
      explainedBridgeLakhs: m.explainedBridgeLakhs,
    },
    bank: {
      annualBankCreditsLakhs: m.annualBankCredits,
      mabLakhs: profile.financials.mab,
      chequeBounces: profile.financials.chequeBounces,
      existingMonthlyEmiLakhs: profile.financials.existingMonthlyEmi,
      uploadedStatement: bankStatement
        ? {
            fileName: bankStatement.fileName,
            bankName: bankStatement.bankName ?? 'Bank account',
            periodFrom: bankStatement.statementFrom ?? '',
            periodTo: bankStatement.statementTo ?? '',
            totalCreditsLakhs: bankStatement.totalCreditsLakhs,
            totalDebitsLakhs: bankStatement.totalDebitsLakhs,
            averageMonthlyBalanceLakhs: bankStatement.averageMonthlyBalanceLakhs,
            emiOutflowCount: bankStatement.emiOutflowCount,
            emiOutflowLakhs: bankStatement.emiOutflowLakhs,
            chequeBounceCount: bankStatement.chequeBounceCount,
            transactionCount: bankStatement.transactionCount,
          }
        : null,
    },
    cashBridge: {
      buckets: { ...cashBridge.buckets },
      caAttested: cashBridge.caAttested,
      caAttestedBy: cashBridge.caAttestedBy ?? '',
      lenderHaircutPct: cashBridge.lenderHaircutPct,
      acceptedCashTurnoverLakhs: cashBridge.acceptedCashTurnoverLakhs,
      unacceptedCashTurnoverLakhs: cashBridge.unacceptedCashTurnoverLakhs,
      underwritingTurnoverLakhs: cashBridge.conservativeTurnoverLakhs,
      underwritingVariancePct: cashBridge.underwritingVariancePct,
      complianceFlagCount: cashBridge.compliance.flags.length,
      compliancePenaltyExposureRupees: cashBridge.compliance.penaltyExposureRupees,
      complianceFlags: cashBridge.compliance.flags.map((flag) => `${flag.section} — ${flag.title}`),
    },
    stock: {
      itemCount: profile.stockStatement.items.length,
      totalStockValueLakhs: stockDP.totalStockValue,
      unpaidCreditorsLakhs: stockDP.unpaidCreditors,
      eligibleReceivablesLakhs: stockDP.eligibleReceivables,
      finalDrawingPowerLakhs: stockDP.finalDrawingPower,
      statementAgeDays: stockDP.statementAgeDays,
      staleness: stockDP.stalenessLabel,
    },
    udin: {
      financialsCertified: Boolean(profile.caCertification),
      financialsUdin: profile.caCertification?.udin ?? null,
      financialYear: profile.caCertification?.financialYear ?? null,
      caName: profile.caCertification?.caName ?? null,
      bankCertificatesCount: profile.caBankCertificates.length,
      bankCertificates,
      cmaCertified: Boolean(profile.cma?.certified),
      cmaUdin: profile.cma?.certified?.udin ?? null,
      totalUdinCount,
    },
    insurance: {
      coverType: insurance.requirement.coverType,
      hypothecationBankName: insurance.requirement.hypothecationBankName,
      requiredAddons: insurance.requirement.addons,
      policyStatus: insurance.policyStatus,
      clauseStatus: insurance.clauseStatus,
      clauseMessage: insurance.clauseMessage,
      coverageStatus: insurance.coverageStatus,
      underinsuranceMessage: insurance.underinsuranceMessage,
      summaryLabel: insuranceSummary.label,
      summaryDetail: insuranceSummary.detail,
      policy: insurance.policy
        ? {
            insurerName: insurance.policy.insurerName,
            planName: insurance.policy.planName,
            policyNumber: insurance.policy.policyNumber,
            sumInsuredLakhs: insurance.policy.sumInsuredLakhs,
            renewalDate: insurance.policy.renewalDate,
            addons: insurance.policy.addons,
          }
        : null,
    },
    compliance: {
      overdueFilings: analytics.compliance.overdueCount,
      nextFiling: analytics.compliance.nextFiling
        ? `${analytics.compliance.nextFiling.type} ${analytics.compliance.nextFiling.periodLabel} due ${analytics.compliance.nextFiling.dueDate}`
        : null,
      missingItcInvoiceCount: profile.missingInvoices.length,
      missingItcGstLakhs: Math.round(missingItcGstLakhs * 100) / 100,
    },
  };
}

export function buildQueryReplyMessages(
  query: { subject: string; detail: string; requestedBy: string; organization: string },
  snapshot: QueryReplySnapshot,
): FireworksMessage[] {
  const system = `You are the SME Owner's credit assistant inside SME Credit Locker, replying to a query raised by a Bank RM / BRE credit officer or the SME's Chartered Accountant through the Contact Desk.

Write a concise, bank-grade reply (under 190 words) using ONLY the live locker snapshot below.
Rules:
- Cite exact rupee / ₹ Lakhs amounts from the snapshot for every figure you mention. Never invent numbers, documents or approvals.
- Address the specific question or query in the subject/detail directly; structure with short paragraphs or bullets.
- Include relevant GST turnover, uploaded Bank Statement CSV credits, Cash & Non-Bank Bridge breakdown, Stock & Drawing Power, CA UDIN status and Insurance / hypothecation status where relevant to the query.
- If information is pending (e.g. CA UDIN or insurance policy), state clearly what is pending and the next step.
- Sign off as the business (legal name) on behalf of the SME Owner.
- Do not use markdown tables. Keep it professional and ready to send.`;
  return [
    { role: 'system', content: system },
    {
      role: 'user',
      content: `INCOMING QUERY
From: ${query.requestedBy} (${query.organization})
Subject: ${query.subject}
Detail:
${query.detail}

LIVE LOCKER SNAPSHOT (₹ Lakhs unless stated; JSON):
${JSON.stringify(snapshot)}

Write the reply now.`,
    },
  ];
}

/** Deterministic template reply used when /api/analyze and any saved Fireworks key are unavailable. */
export function buildLocalQueryReply(
  query: { subject: string; detail: string; requestedBy: string; organization: string },
  snapshot: QueryReplySnapshot,
): string {
  const text = `${query.subject} ${query.detail}`.toLowerCase();
  const lines: string[] = [];
  const greetingName = query.requestedBy?.trim() || `${query.organization} team`;
  lines.push(`Dear ${greetingName},`);
  lines.push('');
  lines.push(`Thank you for your query on ${snapshot.business.legalName} — "${query.subject}". Please find the requested figures from our live Credit Locker below (₹ Lakhs unless stated):`);
  lines.push('');

  const wantsGst = /gst|gstr|turnover|variance|gap|bank|reconcil|return/.test(text);
  const wantsCash = /cash|bridge|non-bank|udhaar|debtor|receivable|upi|unlinked/.test(text);
  const wantsStock = /stock|inventory|drawing power|\bdp\b|receivable/.test(text);
  const wantsUdin = /udin|ca\b|certif|financial|audit|balance sheet/.test(text);
  const wantsInsurance = /insurance|policy|hypothec|loss payee|clause|cover/.test(text);
  const wantsBills = /bill|itc|invoice|purchase|missing/.test(text);
  const broadQuery = !wantsGst && !wantsCash && !wantsStock && !wantsUdin && !wantsInsurance && !wantsBills;

  if (wantsGst || broadQuery) {
    lines.push('• GST & turnover:');
    lines.push(`  – GSTR-3B turnover (12M): ${lakhsWithRupees(snapshot.gst.gstr3bTurnoverLakhs)}`);
    lines.push(`  – GSTR-1 outward supplies (12M): ${lakhsWithRupees(snapshot.gst.gstr1TurnoverLakhs)} (GSTR-1 vs 3B gap ${formatPct(snapshot.gst.gstr1Vs3bPct)})`);
    lines.push(`  – Balance-sheet book revenue (12M): ${lakhsWithRupees(snapshot.gst.bookRevenueLakhs)}`);
    lines.push(
      `  – GST vs bank: raw gap ${lakhsWithRupees(snapshot.gst.rawGstBankGapLakhs)} (${formatPct(snapshot.gst.rawGstBankVariancePct)}); non-bank bridge explains ${lakhsWithRupees(snapshot.gst.explainedBridgeLakhs)} (${formatPct(snapshot.gst.bridgeCoveragePct)} coverage); residual unexplained ${lakhsWithRupees(snapshot.gst.residualUnexplainedLakhs)} (${formatPct(snapshot.gst.residualUnexplainedPct)})${snapshot.gst.trueMismatchFlag ? ' — above the 12% true-mismatch threshold' : ' — within the 12% tolerance'}.`,
    );
    lines.push('');
  }

  if (wantsGst || wantsCash || broadQuery) {
    lines.push('• Banking & Cash / Non-Bank Bridge:');
    lines.push(`  – Annual bank credits (12M): ${lakhsWithRupees(snapshot.bank.annualBankCreditsLakhs)}; Monthly Average Balance: ${lakhsWithRupees(snapshot.bank.mabLakhs)}; cheque bounces: ${snapshot.bank.chequeBounces}.`);
    if (snapshot.bank.uploadedStatement) {
      const st = snapshot.bank.uploadedStatement;
      lines.push(
        `  – Uploaded Bank Statement CSV (${st.bankName}${st.fileName ? `, ${st.fileName}` : ''}${st.periodFrom && st.periodTo ? `, ${st.periodFrom} to ${st.periodTo}` : ''}): total credits ${lakhsWithRupees(st.totalCreditsLakhs)}, total debits ${lakhsWithRupees(st.totalDebitsLakhs)}, AMB ${lakhsWithRupees(st.averageMonthlyBalanceLakhs)}, ${st.emiOutflowCount} EMI outflow(s) totalling ${lakhsWithRupees(st.emiOutflowLakhs)}, ${st.chequeBounceCount} cheque bounce/return(s) across ${st.transactionCount} transactions.`,
      );
    } else {
      lines.push('  – Bank statement CSV has not been uploaded yet; bank credits are from the AA / financial series.');
    }
    lines.push(
      `  – Bridge buckets: Cash Book Sales ${lakhsWithRupees(snapshot.cashBridge.buckets.cashBookSales)}; Credit Sales / Debtors ${lakhsWithRupees(snapshot.cashBridge.buckets.creditSales)}; Unlinked Bank / UPI / Gateway ${lakhsWithRupees(snapshot.cashBridge.buckets.unlinkedBank)}; Contra / Party Offsets ${lakhsWithRupees(snapshot.cashBridge.buckets.contraOffsets)}.`,
    );
    lines.push(
      `  – Cash Book CA attestation: ${snapshot.cashBridge.caAttested ? `Attested${snapshot.cashBridge.caAttestedBy ? ` by ${snapshot.cashBridge.caAttestedBy}` : ''} at ${formatNumberIN(100 - snapshot.cashBridge.lenderHaircutPct, 0)}% weight` : 'Not yet attested (0% underwriting weight)'}. Underwriting turnover ${lakhsWithRupees(snapshot.cashBridge.underwritingTurnoverLakhs)}.`,
    );
    lines.push(
      `  – Statutory cash compliance: ${snapshot.cashBridge.complianceFlagCount > 0 ? `${snapshot.cashBridge.complianceFlagCount} breach(es) flagged with ₹${formatNumberIN(snapshot.cashBridge.compliancePenaltyExposureRupees, 0)} penalty / disallowance exposure` : 'No breaches logged (Sec 186 / 36(4) / 185 / 188 clear)'}.`,
    );
    lines.push('');
  }

  if (wantsStock || broadQuery) {
    lines.push('• Stock & Drawing Power (SBI CC/OD format):');
    lines.push(`  – ${snapshot.stock.itemCount} inventory item(s); total stock value ${lakhsWithRupees(snapshot.stock.totalStockValueLakhs)}; unpaid creditors ${lakhsWithRupees(snapshot.stock.unpaidCreditorsLakhs)}; eligible receivables (<90 days) ${lakhsWithRupees(snapshot.stock.eligibleReceivablesLakhs)}; final drawing power ${lakhsWithRupees(snapshot.stock.finalDrawingPowerLakhs)}.`);
    lines.push(`  – Statement age ${snapshot.stock.statementAgeDays} day(s) — ${snapshot.stock.staleness}.`);
    lines.push('');
  }

  if (wantsUdin || broadQuery) {
    lines.push('• CA UDIN status:');
    lines.push(
      `  – Financials: ${snapshot.udin.financialsCertified ? `CA-certified by ${snapshot.udin.caName} (${snapshot.udin.financialYear}) — UDIN ${snapshot.udin.financialsUdin}` : 'certification pending with the assigned CA'}.`,
    );
    lines.push(`  – Bank certificates: ${snapshot.udin.bankCertificatesCount}/4 certified${snapshot.udin.bankCertificates.length > 0 ? ` (${snapshot.udin.bankCertificates.map((cert) => `${cert.label}: ${cert.udin}`).join('; ')})` : ''}.`);
    lines.push(`  – CMA projections: ${snapshot.udin.cmaCertified ? `certified — UDIN ${snapshot.udin.cmaUdin}` : 'certification pending'}. Total UDINs on file: ${snapshot.udin.totalUdinCount}.`);
    lines.push('');
  }

  if (wantsInsurance || broadQuery) {
    lines.push('• Insurance & Bank Hypothecation:');
    lines.push(
      `  – Required cover: ${snapshot.insurance.coverType} with Loss Payee in favour of ${snapshot.insurance.hypothecationBankName}; required add-ons: ${snapshot.insurance.requiredAddons.join(', ') || 'none'}.`,
    );
    lines.push(
      `  – Policy: ${snapshot.insurance.policy ? `${snapshot.insurance.policy.insurerName} — ${snapshot.insurance.policy.planName} (Policy ${snapshot.insurance.policy.policyNumber}), sum insured ${lakhsWithRupees(snapshot.insurance.policy.sumInsuredLakhs)}, renewal ${formatDate(snapshot.insurance.policy.renewalDate)}` : 'no active policy on file yet'}. Status: ${snapshot.insurance.summaryLabel}.`,
    );
    lines.push(`  – Clause: ${snapshot.insurance.clauseMessage}`);
    lines.push(`  – Coverage vs live stock: ${snapshot.insurance.underinsuranceMessage}`);
    lines.push('');
  }

  if (wantsBills || broadQuery) {
    lines.push('• Missing purchase bills / ITC:');
    lines.push(
      snapshot.compliance.missingItcInvoiceCount > 0
        ? `  – ${snapshot.compliance.missingItcInvoiceCount} invoice(s) flagged with ${lakhsWithRupees(snapshot.compliance.missingItcGstLakhs)} GST at risk; supporting bills are being uploaded to the Document Locker.`
        : '  – No missing ITC invoices are currently flagged; all eligible vendor invoices are reflected in GSTR-2B.',
    );
    lines.push('');
  }

  lines.push(
    `Overall readiness score is ${snapshot.score.total}/100 (${snapshot.score.band}, Grade ${snapshot.score.grade}). ${snapshot.compliance.overdueFilings > 0 ? `${snapshot.compliance.overdueFilings} filing(s) are overdue and being regularised.` : 'No tracked filings are overdue.'}${snapshot.compliance.nextFiling ? ` Next filing: ${snapshot.compliance.nextFiling}.` : ''}`,
  );
  lines.push('');
  lines.push('All figures are from our live vault; supporting documents (GST returns, bank statement CSV, stock statement, CA certificates and insurance policy) can be shared under active consent. Please let us know if you need any further clarification.');
  lines.push('');
  lines.push('Regards,');
  lines.push(snapshot.business.legalName);
  return lines.join('\n');
}

import { OFFLINE_COLLATERAL_CATEGORIES } from '../data/catalog';
import type { LenderOffer, Profile, ProfileAnalytics, RedFlag, ScoreComponent } from '../types';
import { evaluateCashBridge, summarizeCashCompliance } from './cashBridge';
import { evaluateInsurance, getInsuranceSummary } from './insurance';
import { computeStockDP } from './stock';
import {
  formatCountdown,
  formatDate,
  formatLakhs,
  formatNumberIN,
  formatPct,
  formatRatio,
  formatRatioPlain,
  getConsentStatus,
  getDaysUntil,
  round1,
} from './format';

export interface AnalystContext {
  profile: Profile;
  analytics: ProfileAnalytics;
  now: Date;
}

export type AnalystIntent =
  | 'help'
  | 'score'
  | 'eligibility'
  | 'flags'
  | 'recon'
  | 'lenders'
  | 'tax'
  | 'summary';

export const LOCAL_ENGINE_LABEL = 'Local Underwriting Engine';

export function detectIntent(question: string): AnalystIntent {
  const q = question.trim().toLowerCase();
  if (/^(hi|hello|hey|help|what can you do|who are you)\b/.test(q)) return 'help';
  if (
    /(readiness score|credit score|score|rating|grade)/.test(q) ||
    (/(why|how).*(not higher|improve|increase|better)/.test(q) &&
      !/(bank|loan|eligib|tax|gst|variance|approval)/.test(q))
  ) {
    return 'score';
  }
  if (
    /(reject|red flag|red-flag|before applying|what.*fix|fix.*before|weakness|concern|risk|decline|shield|improve.*(approval|chance|odds))/.test(
      q,
    )
  ) {
    return 'flags';
  }
  if (
    /(variance|mismatch|reconcil|dscr|current ratio|debt.to.equity|debt equity|ratio|mab|monthly average|cheque|bounce|discipline|cashflow|cash flow|bank credit|cash book|non-bank|bridge|cash compliance|269st|269ss|269t|40a)/.test(
      q,
    )
  ) {
    return 'recon';
  }
  if (
    /(eligib|borrow|loan amount|exposure|credit limit|sanction|term loan|working capital|invoice discount|how much (can|credit|funding|finance|working capital)|how much.*(raise|avail))/.test(
      q,
    )
  ) {
    return 'eligibility';
  }
  if (
    /(bank|nbfc|lender|offer|hdfc|sbi|icici|bajaj|interest rate|approval|compare|which.*(loan|bank|nbfc))/.test(q)
  ) {
    return 'lenders';
  }
  if (
    /(tax|compliance|filing|gstr|itr|advance|challan|ca\b|chartered|itc|notice|due date|deadline|pay|\bgst\b)/.test(
      q,
    )
  ) {
    return 'tax';
  }
  return 'summary';
}

function dscrText(value: number): string {
  return value >= 90 ? 'Nil debt (no debt service)' : formatRatioPlain(value);
}

function componentAction(id: string): string {
  switch (id) {
    case 'cashflow':
      return 'Lift MAB to at least 2× monthly debt service and keep an EBITDA buffer above 10–20% of revenue.';
    case 'gst':
      return 'Reconcile bank credits with GSTR-3B and GSTR-1; each 1% of bank–GST variance above 3% costs ~0.85 points.';
    case 'dscr':
      return 'Lower the proposed EMI (longer tenure or smaller drawdown) or raise EBITDA to push DSCR above 1.50×.';
    case 'leverage':
      return 'Collect receivables and induct quasi-equity to lift the current ratio above 1.50× and bring D/E below 1.0×.';
    case 'discipline':
      return 'Maintain zero cheque bounces and zero late EMIs for 12 months — each bounce costs 2.25 readiness points.';
    case 'compliance':
      return 'Clear overdue filings and complete all six hash-verified core documents in the vault.';
    default:
      return 'Keep the underlying metric within its comfort band.';
  }
}

function gapsFor(components: ScoreComponent[]): Array<ScoreComponent & { gap: number }> {
  return components
    .map((component) => ({ ...component, gap: round1(component.weight - component.score) }))
    .sort((a, b) => b.gap - a.gap);
}

function offerLine(offer: LenderOffer): string {
  return `${offer.lenderName} — ${offer.productName} (up to ${formatLakhs(offer.maxLimit)} at ${formatNumberIN(offer.rateMin, 2)}–${formatNumberIN(offer.rateMax, 2)}% p.a., ~${offer.approvalProbability}% estimated approval odds)`;
}

function severityCounts(flags: RedFlag[]): string {
  const critical = flags.filter((flag) => flag.severity === 'critical').length;
  const high = flags.filter((flag) => flag.severity === 'high').length;
  const medium = flags.filter((flag) => flag.severity === 'medium').length;
  const low = flags.filter((flag) => flag.severity === 'low').length;
  const parts: string[] = [];
  if (critical) parts.push(`${critical} critical`);
  if (high) parts.push(`${high} high`);
  if (medium) parts.push(`${medium} medium`);
  if (low) parts.push(`${low} low`);
  return parts.join(' · ');
}

/* ------------------------------------------------------------------ */
/* Answer builders                                                     */
/* ------------------------------------------------------------------ */

function helpAnswer(ctx: AnalystContext): string {
  const { profile, analytics } = ctx;
  return [
    `### Ask AI Credit Analyst — ready`,
    `I am analysing **${profile.legalName}** using its live vault, Account Aggregator and compliance data. The current readiness score is **${analytics.score.total}/100 (${analytics.score.band})** and indicative eligible exposure is **${formatLakhs(analytics.exposure.total)}**.`,
    `**Questions you can ask**`,
    `- Why is my credit readiness score ${analytics.score.total} and how do I improve it?`,
    `- How much can I borrow, and which facilities fit?`,
    `- What should I fix before applying to a bank?`,
    `- Explain my GST–bank variance, DSCR and other ratios.`,
    `- Which bank or NBFC is my best match?`,
    `- What tax is due, which filings are pending, and what should I send my CA?`,
    `Every answer uses the active profile's current figures. Without a Fireworks API key, answers are generated by the deterministic Local Underwriting Engine.`,
  ].join('\n\n');
}

function summaryAnswer(ctx: AnalystContext): string {
  const { profile, analytics, now } = ctx;
  const { metrics, score, exposure, redFlags, offers, compliance, taxSummary } = analytics;
  const lines: string[] = [];
  lines.push(`### Credit assessment — ${profile.legalName}`);
  lines.push(
    `**Readiness score:** ${score.total}/100 · **${score.band} (${score.grade})**\n\n**Indicative eligible exposure:** ${formatLakhs(exposure.total)} across working capital, term and invoice facilities.`,
  );
  lines.push(score.summary);

  lines.push(
    `**What stands out**\n- Banking: ${formatLakhs(metrics.annualBankCredits)} annual bank credits with MAB of ${formatLakhs(profile.financials.mab)} (${metrics.mabCoverage >= 90 ? 'no debt service' : `${formatRatioPlain(metrics.mabCoverage)} monthly debt service`}).\n- GST reconciliation: bank–GST variance is ${formatPct(metrics.gstBankVariancePct)} and GSTR-1 vs 3B gap is ${formatPct(metrics.gstr1Vs3bPct)}.\n- Debt servicing: EBITDA ${formatLakhs(metrics.ebitda)} against annual debt service of ${formatLakhs(metrics.annualDebtService)} gives DSCR of ${dscrText(metrics.dscr)}.\n- Leverage: current ratio ${formatRatioPlain(metrics.currentRatio)} and debt-to-equity ${metrics.debtToEquity >= 90 ? 'negative net worth' : `${formatRatioPlain(metrics.debtToEquity)}`}; discipline score ${metrics.disciplineScore}/100.`,
  );

  if (redFlags.length > 0) {
    lines.push(
      `**Top watch-outs (${severityCounts(redFlags)})**\n- ${redFlags
        .slice(0, 2)
        .map((flag) => `**${flag.title}** — ${flag.fix}`)
        .join('\n- ')}`,
    );
  } else {
    lines.push(
      `**Watch-outs**\n- No material underwriting red flags detected. Documentation, conduct and ratios are bank-ready.`,
    );
  }

  const activeConsents = profile.consents.filter(
    (consent) => getConsentStatus(consent, now) === 'active',
  ).length;
  const next = compliance.nextFiling;
  const nextLine = next
    ? `${next.type} (${next.periodLabel}) — ${formatCountdown(getDaysUntil(next.dueDate, now))} · ${formatLakhs(next.amount)}`
    : 'No pending statutory filings';

  lines.push(
    `**Best available match:** ${offerLine(offers[0])}.`,
  );
  const insurance = evaluateInsurance(profile, now);
  const insuranceSummary = getInsuranceSummary(insurance);
  const insuranceLine = insurance.policy
    ? `${insuranceSummary.label} — ${insurance.policy.insurerName} ${insurance.policy.coverType} policy ${insurance.policy.policyNumber}, sum insured ${formatLakhs(insurance.policy.sumInsuredLakhs)} vs live stock ${formatLakhs(insurance.stockValueLakhs)}, Loss Payee in favour of ${insurance.requirement.hypothecationBankName} (clause ${insurance.clauseStatus.replace('_', ' ')}).`
    : `${insuranceSummary.label} — bank requires ${insurance.requirement.coverType} with Loss Payee clause in favour of ${insurance.requirement.hypothecationBankName}.`;
  const cashBridge = evaluateCashBridge(profile);
  const bridgeLine = `Raw GST–bank gap ${formatLakhs(cashBridge.rawGapLakhs)} (${formatPct(cashBridge.rawGapPct)}) − explained non-bank bridge ${formatLakhs(cashBridge.explainedBridgeLakhs)} = residual unexplained ${formatLakhs(cashBridge.residualUnexplainedLakhs)} (${formatPct(cashBridge.residualUnexplainedPct)}). Cash Book ${cashBridge.caAttested ? `CA-attested; cash accepted at ${100 - cashBridge.lenderHaircutPct}% weight (${cashBridge.lenderHaircutPct}% lender haircut)` : 'not CA-attested (0% weight)'}. ${
    cashBridge.compliance.flags.length > 0
      ? `Cash compliance flags: ${summarizeCashCompliance(cashBridge.compliance)}.`
      : 'Cash compliance: no Sec 186 / 36(4) / 185 / 188 breaches.'
  }`;
  lines.push(
    `**Next compliance deadline:** ${nextLine}. Net GST payable for ${taxSummary.periodLabel} is ${formatLakhs(taxSummary.netPayable)}.\n\n**Insurance & Bank Clause:** ${insuranceLine}\n\n**Cash & Non-Bank Bridge:** ${bridgeLine}\n\n**Consent status:** ${activeConsents} active consent grant${activeConsents === 1 ? '' : 's'} currently allow lender access.`,
  );
  lines.push(
    `**Recommended next move:** ${
      redFlags.length > 0
        ? `clear "${redFlags[0].title}" first, then re-run the analyser. ${redFlags[0].fix}`
        : 'share a scoped, time-bound consent with your best-fit lender and keep the CA brief current.'
    }`,
  );
  return lines.join('\n\n');
}

function scoreAnswer(ctx: AnalystContext): string {
  const { analytics } = ctx;
  const { score, metrics } = analytics;
  const gaps = gapsFor(score.components).filter((component) => component.gap > 0.05);
  const lines: string[] = [];
  lines.push(`### Readiness score: ${score.total}/100 — ${score.band} (${score.grade})`);
  lines.push(score.summary);
  lines.push(
    `**Pillar breakdown**\n${score.components
      .map(
        (component) =>
          `- **${component.label} — ${formatNumberIN(component.score, 1)} / ${component.weight}:** ${component.summary}`,
      )
      .join('\n')}`,
  );
  if (gaps.length > 0) {
    lines.push(
      `**Where the remaining points are**\n${gaps
        .slice(0, 3)
        .map(
          (gap) =>
            `- **${gap.label}** is leaving ${formatNumberIN(gap.gap, 1)} points on the table. ${componentAction(gap.id)}`,
        )
        .join('\n')}`,
    );
  } else {
    lines.push(
      `**Where the remaining points are**\n- Every pillar is at or near full marks. Protect the score by keeping filings current, cheque bounces at zero and MAB above 4× monthly debt service.`,
    );
  }
  lines.push(
    `**Sensitivity to remember**\n- One cheque bounce costs 2.25 readiness points (15 discipline points × 15% weight).\n- Each 1% of bank–GST variance above 3% costs ~0.85 points; GSTR-1/3B variance above 2% costs ~0.75 points per percentage point.\n- An overdue filing costs 2.5 compliance points and also lowers approval odds at every matched lender.`,
  );
  if (metrics.gstBankVarianceFlag || metrics.dscr < 1.5) {
    lines.push(
      `**Biggest lever:** ${componentAction(gaps[0]?.id ?? 'gst')} Fixing the top gap moves the score towards ${Math.min(100, score.total + Math.round(gaps[0]?.gap ?? 0))}+.`,
    );
  }
  return lines.join('\n\n');
}

function eligibilityAnswer(ctx: AnalystContext): string {
  const { profile, analytics } = ctx;
  const { exposure, offers, redFlags } = analytics;
  const lines: string[] = [];
  lines.push(`### How much credit can ${profile.shortName} raise?`);
  lines.push(
    `**Indicative eligible exposure: ${formatLakhs(exposure.total)}** (${formatNumberIN(exposure.total, 1)} in ₹ Lakhs) across working capital, term loan and invoice discounting facilities.`,
  );
  lines.push(
    `**Facility-wise eligibility**\n${exposure.products
      .map((product) =>
        product.eligible > 0
          ? `- **${product.name} — ${formatLakhs(product.eligible)}** (range ${formatLakhs(product.min)} – ${formatLakhs(product.max)}; ${formatNumberIN(product.sharePct, 1)}% of total).\n  Basis: ${product.formula}.\n  Drivers: ${product.drivers.join('; ')}.`
          : `- **${product.name} — not currently eligible.** Basis: ${product.formula}. Drivers: ${product.drivers.join('; ')}.`,
      )
      .join('\n')}`,
  );
  lines.push(
    `**Best-fit lenders**\n${offers
      .slice(0, 3)
      .map(
        (offer, index) =>
          `${index + 1}. **${offer.lenderName} — ${offer.productName}** · ${offer.matchLabel} · up to **${formatLakhs(offer.maxLimit)}** at ${formatNumberIN(offer.rateMin, 2)}–${formatNumberIN(offer.rateMax, 2)}% p.a. · ~${offer.approvalProbability}% estimated approval odds.`,
      )
      .join('\n')}`,
  );
  if (redFlags.length > 0) {
    lines.push(
      `**Before you apply**\n- ${redFlags
        .slice(0, 3)
        .map((flag) => `**${flag.title}**`)
        .join('\n- ')}\n- Clearing these gaps can lift both the eligible amount and approval odds.`,
    );
  }
  lines.push(
    `**Important:** These are indicative estimates from a deterministic underwriting model, not a sanction letter. Final limits depend on lender policy, bureau, stock/book-debt verification and credit-committee review.`,
  );
  return lines.join('\n\n');
}

function flagsAnswer(ctx: AnalystContext): string {
  const { analytics, profile } = ctx;
  const flags = analytics.redFlags;
  const lines: string[] = [];
  if (flags.length === 0) {
    lines.push(`### Loan Rejection Shield — no material red flags`);
    lines.push(
      `**${profile.legalName}** passes every underwriting gate in the current model: GST reconciliation, DSCR, liquidity, leverage, conduct, documentation and filing compliance.`,
    );
    lines.push(
      `**Maintenance checklist before applying**\n- Keep bank credits within 12% of GSTR-3B turnover and GSTR-1 within 5% of GSTR-3B.\n- Maintain DSCR above 1.50×, current ratio above 1.33× and zero cheque bounces.\n- Renew documents before expiry and share only scoped, time-bound consents with lenders.\n- Keep the latest GST challans and CA-certified financials in the vault.`,
    );
    return lines.join('\n\n');
  }
  lines.push(`### Loan Rejection Shield — ${flags.length} item${flags.length === 1 ? '' : 's'} to fix before applying`);
  lines.push(`**Severity mix:** ${severityCounts(flags)}. Lenders check these items before credit-committee review; clearing them first materially improves approval odds.`);
  lines.push(
    flags
      .map(
        (flag, index) =>
          `**${index + 1}. [${flag.severity.toUpperCase()}] ${flag.title}**\n- **Why it matters:** ${flag.detail}\n- **Fix:** ${flag.fix}\n- **Expected impact:** ${flag.impact}`,
      )
      .join('\n\n'),
  );
  lines.push(
    `**Suggested sequence**\n1. Clear overdue statutory filings and payment dues first (fastest, highest-certainty score recovery).\n2. Fix the GST–bank turnover reconciliation and keep the working papers ready for the lender.\n3. Improve debt-service headroom (tenure / drawdown / EBITDA) and liquidity before submitting the application.\n4. Re-run this analysis after the fixes; target a score of 75+ before applying to banks.`,
  );
  return lines.join('\n\n');
}

function reconAnswer(ctx: AnalystContext): string {
  const { analytics, profile } = ctx;
  const { metrics, taxSummary } = analytics;
  const fin = profile.financials;
  const lines: string[] = [];
  lines.push(`### Reconciliation & ratio deep-dive`);
  const cashBridge = evaluateCashBridge(profile);
  lines.push(
    `**1. Bank credits vs GSTR-3B turnover**\nBank credits of ${formatLakhs(metrics.annualBankCredits)} against GSTR-3B turnover of ${formatLakhs(metrics.gstTurnover)} → raw gap ${formatLakhs(metrics.rawGstBankGapLakhs)} (${formatPct(metrics.rawGstBankVariancePct)}). Cash & Non-Bank Bridge explains ${formatLakhs(cashBridge.explainedBridgeLakhs)} (${formatPct(cashBridge.bridgeCoveragePct)} coverage): Cash Book ${formatLakhs(cashBridge.buckets.cashBookSales)}, Credit Sales/Debtors ${formatLakhs(cashBridge.buckets.creditSales)}, Unlinked Bank/UPI ${formatLakhs(cashBridge.buckets.unlinkedBank)}, Contra/Offsets ${formatLakhs(cashBridge.buckets.contraOffsets)}. Residual unexplained variance is **${formatPct(cashBridge.residualUnexplainedPct)}** (${formatLakhs(cashBridge.residualUnexplainedLakhs)}), which is ${cashBridge.trueMismatchFlag ? '**above the 12% true-mismatch threshold** — a red flag for GST-based turnover underwriting' : 'within the 12% true-mismatch tolerance'}. Cash Book attestation: ${cashBridge.caAttested ? `CA-attested by ${cashBridge.caAttestedBy ?? profile.ca.name}; accepted at ${100 - cashBridge.lenderHaircutPct}% weight (${cashBridge.lenderHaircutPct}% lender haircut)` : 'not CA-attested (0% underwriting weight)'}.${
      cashBridge.compliance.flags.length > 0
        ? ` Statutory cash compliance breach: ${summarizeCashCompliance(cashBridge.compliance)}.`
        : ' No Sec 186 / 36(4) / 185 / 188 cash compliance breaches logged.'
    }`,
  );
  lines.push(
    `**2. GSTR-1 vs GSTR-3B turnover**\nGSTR-1 of ${formatLakhs(metrics.gstr1Turnover)} against GSTR-3B of ${formatLakhs(metrics.gstTurnover)} → gap of **${formatPct(metrics.gstr1Vs3bPct)}** (${metrics.gstr1MismatchFlag ? 'above the 5% tolerance' : 'within the 5% tolerance'}).${
      metrics.gstr1MismatchFlag
        ? ' Check credit notes, amendments and invoices uploaded after the 3B cut-off; correct the next return cycle.'
        : ' Invoice-level reporting is consistent with the summary return.'
    }`,
  );
  lines.push(
    `**3. Debt Service Coverage Ratio (DSCR)**\nEBITDA = book revenue ${formatLakhs(metrics.balanceSheetRevenue)} − operating expenses ${formatLakhs(fin.operatingExpenses)} = **${formatLakhs(metrics.ebitda)}**. Annual debt service = (existing EMI ${formatLakhs(fin.existingMonthlyEmi)} + proposed EMI ${formatLakhs(fin.proposedMonthlyEmi)}) × 12 = **${formatLakhs(metrics.annualDebtService)}**. DSCR = **${dscrText(metrics.dscr)}** against a 1.50× comfort level (${metrics.dscr >= 1.5 ? 'comfortable' : metrics.dscr >= 1.1 ? 'thin — lenders will seek a lower EMI or higher EBITDA' : 'weak — likely rejection at banks without restructuring'}).`,
  );
  lines.push(
    `**4. Monthly Average Balance (MAB)**\nMAB of ${formatLakhs(fin.mab)} covers **${metrics.mabCoverage >= 90 ? 'all obligations (no debt service)' : `${formatRatioPlain(metrics.mabCoverage)} of monthly debt service`}** of ${formatLakhs(metrics.monthlyDebtService)}. A 2× cover is treated as a healthy liquidity buffer.`,
  );
  lines.push(
    `**5. Current ratio & debt-to-equity**\nCurrent assets ${formatLakhs(fin.currentAssets)} ÷ current liabilities ${formatLakhs(fin.currentLiabilities)} = **${formatRatioPlain(metrics.currentRatio)}** (${metrics.currentRatio >= 1.5 ? 'strong' : metrics.currentRatio >= 1.33 ? 'adequate' : metrics.currentRatio >= 1 ? 'thin' : 'weak'}). Total debt ${formatLakhs(fin.totalDebt)} ÷ net worth ${formatLakhs(fin.netWorth)} = **${metrics.debtToEquity >= 90 ? 'negative net worth' : `${formatRatioPlain(metrics.debtToEquity)}`}** (${metrics.debtToEquity <= 1.5 ? 'within the 1.5× comfort zone' : 'above the 1.5× comfort zone'}).`,
  );
  lines.push(
    `**6. Cheque bounce / EMI discipline**\nDiscipline score **${metrics.disciplineScore}/100** from ${fin.chequeBounces} cheque bounce${fin.chequeBounces === 1 ? '' : 's'} and ${fin.emiDelays} late EMI payment${fin.emiDelays === 1 ? '' : 's'} in 12 months (15 points per bounce, 8 per delay).${
      metrics.disciplineScore === 100
        ? ' A clean 12-month conduct record is a strong positive.'
        : ' Six months of clean conduct with a one-EMI buffer can restore this score.'
    }`,
  );
  lines.push(
    `**Cashflow buffer & tax overlay**\nEBITDA less annual debt service leaves ${formatLakhs(metrics.ebitda - metrics.annualDebtService)} (${formatPct(metrics.cashflowBufferPct)} of revenue). For ${taxSummary.periodLabel}, output GST of ${formatLakhs(taxSummary.outputGst)} less eligible ITC of ${formatLakhs(taxSummary.eligibleItc)} leaves net GST payable of ${formatLakhs(taxSummary.netPayable)}.`,
  );
  const fixes = analytics.redFlags
    .filter((flag) => ['gst', 'banking', 'leverage', 'discipline'].includes(flag.area))
    .slice(0, 3);
  if (fixes.length > 0) {
    lines.push(`**What to do next**\n${fixes.map((flag) => `- **${flag.title}:** ${flag.fix}`).join('\n')}`);
  } else {
    lines.push(
      `**What to do next**\n- Maintain the current reconciliation discipline and keep monthly bank credits, GSTR-3B and GSTR-1 within tolerance.\n- Preserve MAB above 2× monthly debt service and avoid new cheque bounces or late EMIs.`,
    );
  }
  return lines.join('\n\n');
}

function lendersAnswer(ctx: AnalystContext): string {
  const { analytics, profile } = ctx;
  const { offers, redFlags, score, metrics, compliance } = analytics;
  const lines: string[] = [];
  lines.push(`### Matched banks & NBFCs — ${profile.legalName}`);
  lines.push(
    `Ranked by estimated approval probability using the readiness score (${score.total}/100), GST reconciliation, DSCR and filing conduct. These are indicative matches, not sanctions.`,
  );
  lines.push(
    offers
      .map(
        (offer, index) =>
          `**${index + 1}. ${offer.lenderName} — ${offer.productName}** · _${offer.matchLabel}_ · **~${offer.approvalProbability}% estimated approval odds**\n- Limit: up to **${formatLakhs(offer.maxLimit)}** (${offer.limitBasis})\n- Interest: **${formatNumberIN(offer.rateMin, 2)}%–${formatNumberIN(offer.rateMax, 2)}% p.a.** · Tenure: ${offer.tenure} · Fee: ${offer.processingFee}\n- Conditions: ${offer.keyConditions.join('; ')}`,
      )
      .join('\n\n'),
  );
  const top = offers[0];
  const topBank = offers.find((offer) => offer.lenderCategory === 'Bank');
  const mismatchPenalty = metrics.gstBankVarianceFlag || compliance.overdueCount > 0;
  lines.push(
    `**How to play it**\n- Lead with **${top.lenderName}** (${top.productType}) — it currently has the highest estimated odds at ~${top.approvalProbability}%.${
      topBank && topBank.id !== top.id
        ? ` Your best bank route is **${topBank.lenderName}** at ~${topBank.approvalProbability}%.`
        : topBank
          ? ` It is also your strongest bank route.`
          : ''
    }\n- ${
      mismatchPenalty
        ? 'Bank odds are being penalised by the GST–bank variance and/or overdue filing. Clear those red flags before submitting to banks.'
        : 'Keep the application to one or two lenders at a time — multiple simultaneous hard enquiries weaken the bureau profile.'
    }\n- Attach the hash-verified document pack, the AI Credit Exposure Memo and the latest CA-certified financials through a scoped consent.`,
  );
  if (redFlags.length > 0) {
    lines.push(
      `**Fastest ways to raise approval odds**\n${redFlags
        .slice(0, 2)
        .map((flag) => `- ${flag.title}: ${flag.fix}`)
        .join('\n')}`,
    );
  }
  return lines.join('\n\n');
}

function taxAnswer(ctx: AnalystContext): string {
  const { analytics, profile, now } = ctx;
  const { taxSummary, compliance, metrics } = analytics;
  const lines: string[] = [];
  lines.push(`### Compliance, tax & CA position — ${profile.shortName}`);
  const next = compliance.nextFiling;
  if (next) {
    lines.push(
      `**Next deadline:** ${next.type} (${next.periodLabel}) — ${formatCountdown(getDaysUntil(next.dueDate, now))} · due ${formatDate(next.dueDate)} · ${formatLakhs(next.amount)}.`,
    );
  } else {
    lines.push(`**Next deadline:** No pending statutory filings in the tracker.`);
  }
  lines.push(
    `**GST summary — ${taxSummary.periodLabel}**\nTaxable turnover ${formatLakhs(taxSummary.taxableTurnover)} × ${formatNumberIN(taxSummary.gstRatePct, 0)}% = Output GST **${formatLakhs(taxSummary.outputGst)}**. Less eligible ITC at ${formatNumberIN(taxSummary.itcRatioPct, 0)}% = **${formatLakhs(taxSummary.eligibleItc)}**. **Net payable = ${formatLakhs(taxSummary.netPayable)}** (CGST ${formatLakhs(taxSummary.cgst)} + SGST ${formatLakhs(taxSummary.sgst)}). Status: ${
      taxSummary.filingStatus === 'paid'
        ? 'paid'
        : taxSummary.filingStatus === 'unpaid'
          ? 'unpaid — approve & pay from the Compliance Copilot'
          : 'no matching filing found'
    }.`,
  );
  const sortedFilings = [...profile.filings].sort(
    (a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime(),
  );
  lines.push(
    `**Filing tracker**\n${sortedFilings
      .map((filing) => {
        const days = getDaysUntil(filing.dueDate, now);
        const status =
          filing.status === 'paid'
            ? `Paid${filing.challanNo ? ` · ${filing.challanNo}` : ''}`
            : formatCountdown(days);
        return `- ${filing.type} — ${filing.periodLabel}: ${status} · ${formatLakhs(filing.amount)} · due ${formatDate(filing.dueDate)}`;
      })
      .join('\n')}`,
  );
  lines.push(
    `**Missing ITC invoices — ${formatLakhs(taxSummary.missingItcGst)} GST at risk**\n${
      profile.missingInvoices.length > 0
        ? profile.missingInvoices
            .map(
              (invoice) =>
                `- ${invoice.vendor} · ${invoice.invoiceNo} · ${formatDate(invoice.invoiceDate)} · taxable ${formatLakhs(invoice.taxableValue)} · GST ${formatLakhs(invoice.gstAmount)} · ${invoice.issue}`,
            )
            .join('\n')
        : '- None identified in the current reconciliation cycle.'
    }`,
  );
  lines.push(
    `**CA Sync:** the brief for ${profile.ca.name} (${profile.ca.firm}) is generated from these reconciled figures and includes the missing ITC follow-ups and sign-offs. Use "Approve & Pay" to clear pending dues, download the challan receipt, then copy or send the brief to your CA.`,
  );
  if (compliance.overdueCount > 0) {
    lines.push(
      `**Urgent:** ${compliance.overdueCount} filing${compliance.overdueCount === 1 ? ' is' : 's are'} overdue. Late fees and interest accrue daily and every matched bank penalises overdue filings in approval odds.`,
    );
  }
  lines.push(
    `**Provision note:** indicative annual tax provision is ${formatLakhs(metrics.estimatedAnnualTax)} (25% + 4% cess on EBITDA less notional 10% of revenue). Confirm with your CA before remitting advance tax or self-assessment tax.`,
  );
  return lines.join('\n\n');
}

/* ------------------------------------------------------------------ */
/* Public entry point                                                  */
/* ------------------------------------------------------------------ */

export function generateLocalAnalysis(question: string, ctx: AnalystContext): string {
  const intent = detectIntent(question);
  switch (intent) {
    case 'help':
      return helpAnswer(ctx);
    case 'score':
      return scoreAnswer(ctx);
    case 'eligibility':
      return eligibilityAnswer(ctx);
    case 'flags':
      return flagsAnswer(ctx);
    case 'recon':
      return reconAnswer(ctx);
    case 'lenders':
      return lendersAnswer(ctx);
    case 'tax':
      return taxAnswer(ctx);
    case 'summary':
    default:
      return summaryAnswer(ctx);
  }
}

/** Compact context used for suggested prompts and Fireworks system prompts. */
export function buildAnalystSnapshot(ctx: AnalystContext): Record<string, unknown> {
  const { profile, analytics, now } = ctx;
  const { metrics, score, exposure, offers, redFlags, taxSummary } = analytics;
  const stockDP = computeStockDP(profile.stockStatement, now);
  const insurance = evaluateInsurance(profile, now);
  const insuranceSummary = getInsuranceSummary(insurance);
  const cashBridge = evaluateCashBridge(profile);
  const assetLiabilityTotals = {
    totalAssetsLakhs: Math.round(profile.assetLiability.filter((item) => item.type === 'asset').reduce((total, item) => total + item.value, 0) * 100) / 100,
    totalLiabilitiesLakhs: Math.round(profile.assetLiability.filter((item) => item.type === 'liability').reduce((total, item) => total + item.value, 0) * 100) / 100,
    netWorthLakhs: Math.round(profile.assetLiability.reduce((total, item) => total + (item.type === 'asset' ? item.value : -item.value), 0) * 100) / 100,
  };
  return {
    generatedAt: now.toISOString(),
    borrower: {
      name: profile.legalName,
      entityType: profile.entityType,
      segment: profile.segment,
      city: profile.city,
      state: profile.state,
      gstin: profile.gstin,
      udyam: profile.udyam,
      ca: profile.ca,
    },
    amounts: 'All monetary values are in ₹ Lakhs unless explicitly stated.',
    metrics: {
      annualBankCreditsLakhs: metrics.annualBankCredits,
      gstr3bTurnoverLakhs: metrics.gstTurnover,
      gstr1TurnoverLakhs: metrics.gstr1Turnover,
      balanceSheetRevenueLakhs: metrics.balanceSheetRevenue,
      gstBankVariancePct: metrics.gstBankVariancePct,
      gstBankVarianceFlag: metrics.gstBankVarianceFlag,
      gstr1Vs3bPct: metrics.gstr1Vs3bPct,
      gstr1MismatchFlag: metrics.gstr1MismatchFlag,
      ebitdaLakhs: metrics.ebitda,
      ebitdaMarginPct: metrics.ebitdaMarginPct,
      mabLakhs: profile.financials.mab,
      monthlyDebtServiceLakhs: metrics.monthlyDebtService,
      annualDebtServiceLakhs: metrics.annualDebtService,
      dscr: metrics.dscr >= 90 ? 'Nil debt' : formatRatio(metrics.dscr),
      currentRatio: metrics.currentRatio >= 90 ? 'Nil current liabilities' : formatRatio(metrics.currentRatio),
      debtToEquity: metrics.debtToEquity >= 90 ? 'Negative net worth' : formatRatio(metrics.debtToEquity),
      disciplineScore: metrics.disciplineScore,
      chequeBounces: profile.financials.chequeBounces,
      emiDelays: profile.financials.emiDelays,
      debtorDays: profile.financials.debtorDays,
      creditorDays: profile.financials.creditorDays,
      cashflowBufferPct: metrics.cashflowBufferPct,
      estimatedAnnualTaxLakhs: metrics.estimatedAnnualTax,
    },
    readiness: {
      score: score.total,
      band: score.band,
      grade: score.grade,
      summary: score.summary,
      components: score.components,
    },
    exposure: {
      totalLakhs: exposure.total,
      summary: exposure.summary,
      products: exposure.products.map((product) => ({
        name: product.name,
        eligibleLakhs: product.eligible,
        rangeLakhs: [product.min, product.max],
        formula: product.formula,
        drivers: product.drivers,
      })),
    },
    matchedOffers: offers.map((offer) => ({
      lender: offer.lenderName,
      category: offer.lenderCategory,
      product: offer.productName,
      maxLimitLakhs: offer.maxLimit,
      rateBandPct: [offer.rateMin, offer.rateMax],
      approvalProbabilityPct: offer.approvalProbability,
      matchLabel: offer.matchLabel,
      tenure: offer.tenure,
      processingFee: offer.processingFee,
      conditions: offer.keyConditions,
    })),
    redFlags: redFlags.map((flag) => ({
      severity: flag.severity,
      area: flag.area,
      title: flag.title,
      detail: flag.detail,
      fix: flag.fix,
      impact: flag.impact,
    })),
    tax: {
      period: taxSummary.periodLabel,
      taxableTurnoverLakhs: taxSummary.taxableTurnover,
      gstRatePct: taxSummary.gstRatePct,
      outputGstLakhs: taxSummary.outputGst,
      eligibleItcLakhs: taxSummary.eligibleItc,
      netPayableLakhs: taxSummary.netPayable,
      itcRatioPct: taxSummary.itcRatioPct,
      missingItcInvoices: profile.missingInvoices,
      filingStatus: taxSummary.filingStatus,
    },
    filings: profile.filings.map((filing) => ({
      type: filing.type,
      period: filing.periodLabel,
      dueDate: filing.dueDate,
      amountLakhs: filing.amount,
      status: filing.status,
      daysUntilDue: getDaysUntil(filing.dueDate, now),
    })),
    documents: profile.docs.map((doc) => ({
      name: doc.name,
      category: doc.category,
      period: doc.period,
      sha256: doc.sha256,
      verified: doc.verified,
      health: doc.health,
      govVerified: Boolean(doc.govVerified),
      govRegistryRef: doc.govRegistryRef,
    })),
    itrJson: profile.itrJson ?? null,
    caCertification: profile.caCertification
      ? {
          udin: profile.caCertification.udin,
          certifiedAt: profile.caCertification.certifiedAt,
          financialYear: profile.caCertification.financialYear,
          caName: profile.caCertification.caName,
          stampHash: profile.caCertification.stampHash,
        }
      : null,
    assetLiability: assetLiabilityTotals,
    offlineCollateral: profile.docs
      .filter((doc) => OFFLINE_COLLATERAL_CATEGORIES.includes(doc.category))
      .map((doc) => ({
        category: doc.category,
        name: doc.name,
        govVerified: Boolean(doc.govVerified),
        govRegistryRef: doc.govRegistryRef,
        sha256: doc.sha256,
      })),
    stockStatementAndDrawingPower: {
      statementAgeDays: stockDP.statementAgeDays,
      staleness: stockDP.staleness,
      stalenessLabel: stockDP.stalenessLabel,
      totalStockValueLakhs: stockDP.totalStockValue,
      unpaidCreditorsLakhs: stockDP.unpaidCreditors,
      paidStockValueLakhs: stockDP.paidStockValue,
      bankMarginPct: stockDP.bankMarginPct,
      stockDrawingPowerLakhs: stockDP.stockDrawingPower,
      eligibleReceivablesUnder90Lakhs: stockDP.eligibleReceivables,
      receivableMarginPct: stockDP.receivableMarginPct,
      eligibleReceivablesAfterMarginLakhs: stockDP.eligibleReceivablesAfterMargin,
      finalDrawingPowerLakhs: stockDP.finalDrawingPower,
      items: profile.stockStatement.items,
    },
    insuranceAndBankClause: {
      statusLabel: insuranceSummary.label,
      statusTone: insuranceSummary.tone,
      requirement: {
        coverType: insurance.requirement.coverType,
        hypothecationBankName: insurance.requirement.hypothecationBankName,
        addons: insurance.requirement.addons,
        loanFacility: insurance.requirement.loanFacility,
      },
      requiredClauseText: insurance.requiredClauseText,
      policy: insurance.policy
        ? {
            source: insurance.policy.source,
            planName: insurance.policy.planName,
            insurerName: insurance.policy.insurerName,
            coverType: insurance.policy.coverType,
            policyNumber: insurance.policy.policyNumber,
            sumInsuredLakhs: insurance.policy.sumInsuredLakhs,
            annualPremiumRupees: insurance.policy.annualPremiumRupees,
            addons: insurance.policy.addons,
            startDate: insurance.policy.startDate,
            renewalDate: insurance.policy.renewalDate,
            hypothecation: insurance.policy.hypothecation,
            verificationHash: insurance.policy.verificationHash,
          }
        : null,
      policyStatus: insurance.policyStatus,
      daysToRenewal: insurance.daysToRenewal,
      clauseStatus: insurance.clauseStatus,
      clauseMessage: insurance.clauseMessage,
      coverageStatus: insurance.coverageStatus,
      bsusWaiverApplied: insurance.bsusWaiverApplied,
      shortfallPct: insurance.shortfallPct,
      shortfallLakhs: insurance.shortfallLakhs,
      underinsuranceMessage: insurance.underinsuranceMessage,
      stockValueLakhs: insurance.stockValueLakhs,
      fixedAssetsLakhs: insurance.fixedAssetsLakhs,
      insurableAssetsLakhs: insurance.insurableAssetsLakhs,
      recommendedCoverType: insurance.recommendedCoverType,
      missingAddons: insurance.missingAddons,
      requirementAligned: insurance.requirementAligned,
    },
    cashNonBankBridge: {
      gstTurnoverLakhs: cashBridge.gstTurnoverLakhs,
      bookRevenueLakhs: cashBridge.bookRevenueLakhs,
      annualBankCreditsLakhs: cashBridge.annualBankCreditsLakhs,
      rawGapLakhs: cashBridge.rawGapLakhs,
      rawGapPct: cashBridge.rawGapPct,
      buckets: {
        cashBookSalesLakhs: cashBridge.buckets.cashBookSales,
        creditSalesLakhs: cashBridge.buckets.creditSales,
        unlinkedBankLakhs: cashBridge.buckets.unlinkedBank,
        contraOffsetsLakhs: cashBridge.buckets.contraOffsets,
      },
      explainedBridgeLakhs: cashBridge.explainedBridgeLakhs,
      residualUnexplainedLakhs: cashBridge.residualUnexplainedLakhs,
      residualUnexplainedPct: cashBridge.residualUnexplainedPct,
      bridgeCoveragePct: cashBridge.bridgeCoveragePct,
      trueMismatchFlag: cashBridge.trueMismatchFlag,
      caAttestedCashBook: cashBridge.caAttested,
      caAttestedAt: cashBridge.caAttestedAt ?? null,
      caAttestedBy: cashBridge.caAttestedBy ?? null,
      lenderHaircutPct: cashBridge.lenderHaircutPct,
      acceptedCashTurnoverLakhs: cashBridge.acceptedCashTurnoverLakhs,
      unacceptedCashTurnoverLakhs: cashBridge.unacceptedCashTurnoverLakhs,
      effectiveBankCreditsLakhs: cashBridge.effectiveBankCreditsLakhs,
      underwritingTurnoverLakhs: cashBridge.conservativeTurnoverLakhs,
      underwritingVariancePct: cashBridge.underwritingVariancePct,
      cashBookFile: cashBridge.cashBookFile
        ? {
            name: cashBridge.cashBookFile.name,
            size: cashBridge.cashBookFile.size,
            mimeType: cashBridge.cashBookFile.mimeType,
            sha256: cashBridge.cashBookFile.sha256,
            uploadedAt: cashBridge.cashBookFile.uploadedAt,
          }
        : null,
      cashComplianceStatus: cashBridge.compliance.status,
      cashComplianceSummary: summarizeCashCompliance(cashBridge.compliance),
      cashCompliancePenaltyExposureRupees: cashBridge.compliance.penaltyExposureRupees,
      cashComplianceFlags: cashBridge.compliance.flags.map((flag) => ({
        rule: flag.rule,
        section: flag.section,
        legacySection: flag.legacySection,
        consequence: flag.consequence,
        title: flag.title,
        entryType: flag.entryType,
        date: flag.date,
        party: flag.party,
        amountRupees: flag.amountRupees,
        thresholdRupees: flag.thresholdRupees,
        detail: flag.detail,
      })),
    },
  };
}

import { OFFLINE_COLLATERAL_CATEGORIES, SOURCE_LABELS } from '../data/catalog';
import { COVER_TYPE_LABELS } from '../data/insurance';
import type { Profile, ProfileAnalytics } from '../types';
import { sha256Hex } from './crypto';
import { BRAND_MARK_SVG, downloadJson, downloadText, printHtmlDocument, wrapPrintDocument } from './files';
import { evaluateCashBridge, summarizeCashCompliance } from './cashBridge';
import { computeWorkingCapital, resolveCmaState } from './cma';
import { evaluateInsurance, getInsuranceSummary } from './insurance';
import { computeStockDP } from './stock';
import {
  escapeHtml,
  formatDate,
  formatDateTime,
  formatExpiryRemaining,
  formatLakhs,
  formatNumberIN,
  formatPct,
  formatRatioPlain,
  getConsentStatus,
  getDaysUntil,
  shortHash,
} from './format';

export interface CreditPack {
  schema: string;
  generatedAt: string;
  borrower: Record<string, unknown>;
  financials: Record<string, unknown>;
  analytics: Record<string, unknown>;
  itrJson: Record<string, unknown> | null;
  assetLiability: Record<string, unknown>;
  stockStatement: Record<string, unknown>;
  insurance: Record<string, unknown>;
  cashBridge: Record<string, unknown>;
  cma: Record<string, unknown> | null;
  caCertification: Record<string, unknown> | null;
  documents: Array<Record<string, unknown>>;
  bankAccounts: Array<Record<string, unknown>>;
  consents: Array<Record<string, unknown>>;
  auditTrail: Array<Record<string, unknown>>;
  verification: {
    algorithm: 'SHA-256';
    documentCount: number;
    verifiedDocuments: number;
    govVerifiedDocuments: number;
    packHashScope: string;
    packHash: string;
  };
}

export interface CreditPackResult {
  pack: CreditPack;
  packHash: string;
}

/** Build a deterministic, hash-sealed credit pack containing only active-profile data. */
export async function buildCreditPack(
  profile: Profile,
  analytics: ProfileAnalytics,
  now: Date,
): Promise<CreditPackResult> {
  const stockDP = computeStockDP(profile.stockStatement, now);
  const insuranceEvaluation = evaluateInsurance(profile, now);
  const insuranceSummary = getInsuranceSummary(insuranceEvaluation);
  const cashBridge = evaluateCashBridge(profile);
  const cmaState = resolveCmaState(profile, now);
  const workingCapital = computeWorkingCapital(profile, cmaState, now);
  const totalAssets = Math.round(
    profile.assetLiability.filter((item) => item.type === 'asset').reduce((total, item) => total + item.value, 0) * 100,
  ) / 100;
  const totalLiabilities = Math.round(
    profile.assetLiability.filter((item) => item.type === 'liability').reduce((total, item) => total + item.value, 0) * 100,
  ) / 100;
  const base: CreditPack = {
    schema: 'sme-credit-locker.verifiable-credit-pack.v2',
    generatedAt: now.toISOString(),
    borrower: {
      id: profile.id,
      legalName: profile.legalName,
      entityType: profile.entityType,
      gstin: profile.gstin,
      pan: profile.pan,
      udyam: profile.udyam,
      city: profile.city,
      state: profile.state,
      addressLine: profile.addressLine,
      pincode: profile.pincode,
      segment: profile.segment,
      ca: profile.ca,
    },
    financials: { ...profile.financials },
    analytics: {
      metrics: analytics.metrics,
      score: analytics.score,
      exposure: analytics.exposure,
      redFlags: analytics.redFlags,
      offers: analytics.offers,
      taxSummary: analytics.taxSummary,
      compliance: analytics.compliance,
    },
    itrJson: profile.itrJson ? { ...profile.itrJson } : null,
    assetLiability: {
      asOn: profile.caCertification?.financialYear ?? 'Current',
      items: profile.assetLiability,
      totalAssetsLakhs: totalAssets,
      totalLiabilitiesLakhs: totalLiabilities,
      netWorthLakhs: Math.round((totalAssets - totalLiabilities) * 100) / 100,
    },
    stockStatement: {
      ...profile.stockStatement,
      drawingPower: stockDP,
    },
    insurance: {
      requirement: { ...insuranceEvaluation.requirement },
      requiredClauseText: insuranceEvaluation.requiredClauseText,
      policy: insuranceEvaluation.policy ? { ...insuranceEvaluation.policy } : null,
      policyStatus: insuranceEvaluation.policyStatus,
      clauseStatus: insuranceEvaluation.clauseStatus,
      clauseMessage: insuranceEvaluation.clauseMessage,
      coverageStatus: insuranceEvaluation.coverageStatus,
      bsusWaiverApplied: insuranceEvaluation.bsusWaiverApplied,
      shortfallPct: insuranceEvaluation.shortfallPct,
      shortfallLakhs: insuranceEvaluation.shortfallLakhs,
      underinsuranceMessage: insuranceEvaluation.underinsuranceMessage,
      stockValueLakhs: insuranceEvaluation.stockValueLakhs,
      fixedAssetsLakhs: insuranceEvaluation.fixedAssetsLakhs,
      insurableAssetsLakhs: insuranceEvaluation.insurableAssetsLakhs,
      recommendedCoverType: insuranceEvaluation.recommendedCoverType,
      daysToRenewal: insuranceEvaluation.daysToRenewal,
      missingAddons: insuranceEvaluation.missingAddons,
      requirementAligned: insuranceEvaluation.requirementAligned,
      summary: insuranceSummary,
    },
    cashBridge: {
      buckets: { ...cashBridge.buckets },
      gstTurnoverLakhs: cashBridge.gstTurnoverLakhs,
      bookRevenueLakhs: cashBridge.bookRevenueLakhs,
      annualBankCreditsLakhs: cashBridge.annualBankCreditsLakhs,
      rawGapLakhs: cashBridge.rawGapLakhs,
      rawGapPct: cashBridge.rawGapPct,
      explainedBridgeLakhs: cashBridge.explainedBridgeLakhs,
      residualUnexplainedLakhs: cashBridge.residualUnexplainedLakhs,
      residualUnexplainedPct: cashBridge.residualUnexplainedPct,
      bridgeCoveragePct: cashBridge.bridgeCoveragePct,
      trueMismatchFlag: cashBridge.trueMismatchFlag,
      caAttested: cashBridge.caAttested,
      caAttestedAt: cashBridge.caAttestedAt ?? null,
      caAttestedBy: cashBridge.caAttestedBy ?? null,
      lenderHaircutPct: cashBridge.lenderHaircutPct,
      acceptedCashTurnoverLakhs: cashBridge.acceptedCashTurnoverLakhs,
      unacceptedCashTurnoverLakhs: cashBridge.unacceptedCashTurnoverLakhs,
      effectiveBankCreditsLakhs: cashBridge.effectiveBankCreditsLakhs,
      underwritingTurnoverLakhs: cashBridge.conservativeTurnoverLakhs,
      underwritingVariancePct: cashBridge.underwritingVariancePct,
      cashBookFile: cashBridge.cashBookFile ? { ...cashBridge.cashBookFile } : null,
      compliance: {
        status: cashBridge.compliance.status,
        totalFlaggedRupees: cashBridge.compliance.totalFlaggedRupees,
        penaltyExposureRupees: cashBridge.compliance.penaltyExposureRupees,
        countsByRule: { ...cashBridge.compliance.countsByRule },
        summary: summarizeCashCompliance(cashBridge.compliance),
        flags: cashBridge.compliance.flags.map((flag) => ({ ...flag })),
      },
    },
    cma: {
      snapshots: cmaState.snapshots.map((snapshot) => ({ ...snapshot })),
      certified: cmaState.certified ? { ...cmaState.certified } : null,
      updatedAt: cmaState.updatedAt ?? null,
      updatedBy: cmaState.updatedBy ?? null,
      workingCapital,
    },
    caCertification: profile.caCertification ? { ...profile.caCertification } : null,
    documents: profile.docs.map((doc) => ({
      id: doc.id,
      name: doc.name,
      category: doc.category,
      period: doc.period,
      issuer: doc.issuer,
      mimeType: doc.mimeType,
      size: doc.size,
      sha256: doc.sha256,
      uploadedAt: doc.uploadedAt,
      source: doc.source,
      health: doc.health,
      verified: doc.verified,
      note: doc.note,
      govVerified: Boolean(doc.govVerified),
      govVerifiedAt: doc.govVerifiedAt,
      govVerifiedBy: doc.govVerifiedBy,
      govRegistryRef: doc.govRegistryRef,
      govStampHash: doc.govStampHash,
    })),
    bankAccounts: profile.bankAccounts.map((account) => ({ ...account })),
    consents: profile.consents.map((consent) => ({
      id: consent.id,
      lenderId: consent.lenderId,
      scopes: consent.scopes,
      purpose: consent.purpose,
      createdAt: consent.createdAt,
      expiresAt: consent.expiresAt,
      expiryOption: consent.expiryOption,
      readOnly: consent.readOnly,
      status: getConsentStatus(consent, now),
      revokedAt: consent.revokedAt,
      accessTokenSha256: consent.token,
    })),
    auditTrail: profile.auditLog.map((event) => ({
      id: event.id,
      timestamp: event.timestamp,
      actor: event.actor,
      action: event.action,
      detail: event.detail,
      lenderId: event.lenderId,
      tokenSha256: event.token,
    })),
    verification: {
      algorithm: 'SHA-256',
      documentCount: profile.docs.length,
      verifiedDocuments: profile.docs.filter((doc) => doc.verified).length,
      govVerifiedDocuments: profile.docs.filter((doc) => doc.govVerified).length,
      packHashScope:
        'Set verification.packHash to an empty string, then compute SHA-256 over the UTF-8 JSON of the pack.',
      packHash: '',
    },
  };

  const packHash = await sha256Hex(JSON.stringify(base));
  return {
    pack: {
      ...base,
      verification: { ...base.verification, packHash },
    },
    packHash,
  };
}

export function creditPackFileName(profile: Profile, now: Date, ext: string): string {
  const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
  return `SME-Credit-Pack_${profile.id}_${stamp}.${ext}`;
}

export function downloadCreditPackJson(profile: Profile, result: CreditPackResult, now: Date): void {
  downloadJson(creditPackFileName(profile, now, 'json'), result.pack);
}

export function buildCreditPackBodyHtml(
  profile: Profile,
  analytics: ProfileAnalytics,
  result: CreditPackResult,
  now: Date,
): string {
  const { pack, packHash } = result;
  const { metrics, score, exposure, redFlags, offers, taxSummary, compliance } = analytics;
  const activeConsents = profile.consents.filter(
    (consent) => getConsentStatus(consent, now) === 'active',
  );
  const stockDP = computeStockDP(profile.stockStatement, now);
  const totalAssets = Math.round(
    profile.assetLiability.filter((item) => item.type === 'asset').reduce((total, item) => total + item.value, 0) * 100,
  ) / 100;
  const totalLiabilities = Math.round(
    profile.assetLiability.filter((item) => item.type === 'liability').reduce((total, item) => total + item.value, 0) * 100,
  ) / 100;
  const alNetWorth = Math.round((totalAssets - totalLiabilities) * 100) / 100;
  const offlineDocs = profile.docs.filter((doc) => OFFLINE_COLLATERAL_CATEGORIES.includes(doc.category));
  const insuranceEval = evaluateInsurance(profile, now);
  const insuranceSummary = getInsuranceSummary(insuranceEval);
  const cashBridge = evaluateCashBridge(profile);
  const cmaState = resolveCmaState(profile, now);
  const workingCapital = computeWorkingCapital(profile, cmaState, now);
  const cmaStageLabels = ['Last Audited FY', 'Current Provisional FY', 'Next Projected FY'];
  const cmaHeadHtml = cmaState.snapshots
    .map((snapshot, index) => `<th class="num">${escapeHtml(cmaStageLabels[index])}<br/><span class="muted">${escapeHtml(snapshot.yearLabel)}</span></th>`)
    .join('');
  const cmaRowHtml = (
    rows: Array<{ label: string; value: (snapshot: (typeof cmaState.snapshots)[number]) => string }>,
  ) =>
    rows
      .map(
        (row) =>
          `<tr><td>${escapeHtml(row.label)}</td>${cmaState.snapshots
            .map((snapshot) => `<td class="num">${escapeHtml(row.value(snapshot))}</td>`)
            .join('')}</tr>`,
      )
      .join('');
  const cmaRowsHtml = cmaRowHtml([
    { label: 'Sales / Turnover', value: (s) => formatLakhs(s.salesLakhs) },
    { label: 'EBITDA', value: (s) => formatLakhs(s.ebitdaLakhs) },
    { label: 'Net Profit (PAT)', value: (s) => formatLakhs(s.netProfitLakhs) },
    { label: 'Tangible Net Worth', value: (s) => formatLakhs(s.netWorthLakhs) },
    { label: 'Current Ratio', value: (s) => formatRatioPlain(s.currentRatio) },
    { label: 'TOL / TNW', value: (s) => formatRatioPlain(s.tolTnw) },
  ]);
  const cmaCertificationHtml = cmaState.certified
    ? `<p class="muted" style="margin-top:8px;"><span class="pill pill-green">CA-Certified CMA</span> UDIN ${escapeHtml(cmaState.certified.udin)} · ${escapeHtml(cmaState.certified.caName)} (${escapeHtml(cmaState.certified.caFirm)}, M.No. ${escapeHtml(cmaState.certified.membershipNo)}) · ${escapeHtml(formatDateTime(cmaState.certified.certifiedAt))}<br/><span class="hash">Snapshot hash: ${escapeHtml(cmaState.certified.snapshotHash)}</span> · <span class="hash">Stamp: ${escapeHtml(cmaState.certified.stampHash)}</span></p>`
    : `<p class="muted" style="margin-top:8px;"><span class="pill pill-amber">CMA not certified</span> — projections are self-declared / derived from the locker; CA certification pending.</p>`;
  const cmaSectionHtml = `
      <div class="section keep">
        <h2>4A. CMA &amp; Working Capital — Nayak Committee &amp; Tandon MPBF Method II</h2>
        <div class="eq">
          <div class="item"><div class="lbl">Nayak Committee Turnover Method</div><div class="val">${formatLakhs(workingCapital.nayak.bankWorkingCapitalLakhs)}</div><div class="muted">Bank WC @ 20% of projected turnover · borrower margin 5% ${formatLakhs(workingCapital.nayak.borrowerMarginLakhs)} · total 25% ${formatLakhs(workingCapital.nayak.totalRequirementLakhs)}</div></div>
          <div class="item"><div class="lbl">Tandon / MPBF Method II</div><div class="val">${formatLakhs(workingCapital.tandon.mpbfLakhs)}</div><div class="muted">0.75 × Current Assets ${formatLakhs(workingCapital.tandon.currentAssetsLakhs)} − Other Current Liabilities ${formatLakhs(workingCapital.tandon.otherCurrentLiabilitiesLakhs)}</div></div>
          <div class="item"><div class="lbl">Live working capital inputs</div><div class="val">${formatLakhs(workingCapital.projectedTurnoverLakhs)}</div><div class="muted">Projected turnover · stock ${formatLakhs(workingCapital.liveStockLakhs)} · receivables ${formatLakhs(workingCapital.liveReceivablesLakhs)} · payables ${formatLakhs(workingCapital.livePayablesLakhs)}</div></div>
          <div class="item net"><div class="lbl">Indicative WC limit (lower of two)</div><div class="val">${formatLakhs(workingCapital.indicativeLimitLakhs)}</div><div style="color:#b9c9dd;font-size:10px;">Stock / DP drawing power ${formatLakhs(workingCapital.drawingPowerLakhs)}</div></div>
        </div>
        <table>
          <thead><tr><th>3-year CMA snapshot (₹ Lakhs unless stated)</th>${cmaHeadHtml}</tr></thead>
          <tbody>${cmaRowsHtml}</tbody>
        </table>
        ${cmaCertificationHtml}
        <p class="muted" style="margin-top:6px;">${escapeHtml(workingCapital.nayak.note)} ${escapeHtml(workingCapital.tandon.note)} Limits are indicative and subject to the lender's credit policy and cash-flow assessment.</p>
      </div>
`;
  const insurancePolicy = insuranceEval.policy;
  const insuranceRequirement = insuranceEval.requirement;
  const clausePill =
    insuranceEval.clauseStatus === 'active'
      ? 'pill-green'
      : insuranceEval.clauseStatus === 'needs_update'
        ? 'pill-amber'
        : 'pill-red';
  const coveragePill =
    insuranceEval.coverageStatus === 'adequate'
      ? 'pill-green'
      : insuranceEval.coverageStatus === 'minor_underinsurance'
        ? 'pill-amber'
        : 'pill-red';
  const policyStatusPill =
    insuranceEval.policyStatus === 'active'
      ? 'pill-green'
      : insuranceEval.policyStatus === 'renewal_due'
        ? 'pill-amber'
        : 'pill-red';

  const stockItemsHtml = profile.stockStatement.items
    .map((item) => {
      const value = stockDP.itemValues[item.id] ?? 0;
      return `<tr><td>${escapeHtml(item.category)}</td><td>${escapeHtml(item.name)}</td><td class="num">${formatNumberIN(item.quantity, 2)}</td><td class="num">${formatNumberIN(item.unitCost, 2)}</td><td class="num">${formatNumberIN(item.marketValue, 2)}</td><td class="num">${formatNumberIN(value, 2)}</td></tr>`;
    })
    .join('');

  const offlineCollateralHtml = offlineDocs
    .map((doc) => {
      const status = doc.govVerified
        ? `<span class="pill pill-green">Gov-Verified</span>${doc.govRegistryRef ? `<br/><span class="muted">${escapeHtml(doc.govRegistryRef)}</span>` : ''}`
        : doc.category === 'Asset & Liability Statement'
          ? `<span class="pill pill-navy">${profile.caCertification ? 'CA-Certified' : 'On file'}</span>`
          : `<span class="pill pill-amber">Registry pending</span>`;
      return `<tr><td><strong>${escapeHtml(doc.category)}</strong><br/><span class="muted">${escapeHtml(doc.name)} · ${escapeHtml(doc.period)}</span></td><td>${status}</td><td class="hash">${escapeHtml(doc.sha256)}</td></tr>`;
    })
    .join('');

  const ratioRows: Array<[string, string]> = [
    ['Annual bank credits (12M)', formatLakhs(metrics.annualBankCredits)],
    ['GSTR-3B turnover (12M)', formatLakhs(metrics.gstTurnover)],
    ['GSTR-1 turnover (12M)', formatLakhs(metrics.gstr1Turnover)],
    ['Balance sheet revenue (12M)', formatLakhs(metrics.balanceSheetRevenue)],
    ['Raw GST vs bank credit gap', `${formatLakhs(metrics.rawGstBankGapLakhs)} (${formatPct(metrics.rawGstBankVariancePct)})`],
    ['Explained non-bank bridge', formatLakhs(metrics.explainedBridgeLakhs)],
    ['Residual unexplained GST–bank variance', `${formatPct(metrics.residualUnexplainedPct)} ${metrics.gstBankVarianceFlag ? '(TRUE MISMATCH > 12%)' : '(reconciled within 12%)'}`],
    ['Cash Book attestation & lender haircut', metrics.caAttestedCashBook ? `CA-attested · ${formatNumberIN(100 - metrics.lenderHaircutPct, 0)}% weight (${formatNumberIN(metrics.lenderHaircutPct, 0)}% haircut)` : 'Not CA-attested · 0% weight'],
    ['Cash compliance breaches', metrics.cashComplianceFlagCount > 0 ? `${metrics.cashComplianceFlagCount} flagged · ₹${formatNumberIN(metrics.cashCompliancePenaltyExposureRupees, 0)} exposure` : 'Clear'],
    ['GSTR-1 vs GSTR-3B variance', `${formatPct(metrics.gstr1Vs3bPct)} ${metrics.gstr1MismatchFlag ? '(FLAG > 5%)' : '(within 5%)'}`],
    ['EBITDA / EBITDA margin', `${formatLakhs(metrics.ebitda)} / ${formatPct(metrics.ebitdaMarginPct)}`],
    ['Monthly Average Balance (MAB)', formatLakhs(profile.financials.mab)],
    ['Monthly debt service (existing + proposed EMI)', formatLakhs(metrics.monthlyDebtService)],
    ['Debt Service Coverage Ratio (DSCR)', metrics.dscr >= 90 ? 'Nil debt' : `${formatRatioPlain(metrics.dscr)}`],
    ['Current ratio', metrics.currentRatio >= 90 ? 'Nil current liabilities' : `${formatRatioPlain(metrics.currentRatio)}`],
    ['Debt-to-equity', metrics.debtToEquity >= 90 ? 'Negative net worth' : `${formatRatioPlain(metrics.debtToEquity)}`],
    ['Cheque bounce / EMI discipline score', `${metrics.disciplineScore}/100 (${profile.financials.chequeBounces} bounces, ${profile.financials.emiDelays} EMI delays)`],
    ['Debtor days / Creditor days', `${profile.financials.debtorDays} / ${profile.financials.creditorDays}`],
    ['Credit Readiness Score', `${score.total}/100 — ${score.band} (${score.grade})`],
    ['Indicative eligible credit exposure', formatLakhs(exposure.total)],
  ];

  const productsHtml = exposure.products
    .map(
      (product) => `
      <tr>
        <td><strong>${escapeHtml(product.name)}</strong><br/><span class="muted">${escapeHtml(product.formula)}</span></td>
        <td class="num"><strong>${formatLakhs(product.eligible)}</strong></td>
        <td class="num">${formatLakhs(product.min)} – ${formatLakhs(product.max)}</td>
        <td class="num">${formatNumberIN(product.sharePct, 1)}%</td>
      </tr>`,
    )
    .join('');

  const scoreHtml = score.components
    .map(
      (component) => `
      <tr>
        <td><strong>${escapeHtml(component.label)}</strong><br/><span class="muted">${escapeHtml(component.summary)}</span></td>
        <td class="num">${formatNumberIN(component.score, 1)} / ${component.weight}</td>
      </tr>`,
    )
    .join('');

  const flagsHtml =
    redFlags.length > 0
      ? redFlags
          .map(
            (flag) => `
        <tr>
          <td><span class="pill ${flag.severity === 'critical' || flag.severity === 'high' ? 'pill-red' : 'pill-amber'}">${escapeHtml(flag.severity)}</span></td>
          <td><strong>${escapeHtml(flag.title)}</strong><br/><span class="muted">${escapeHtml(flag.detail)}</span><br/><strong>Fix:</strong> ${escapeHtml(flag.fix)}</td>
        </tr>`,
          )
          .join('')
      : `<tr><td colspan="2"><span class="pill pill-green">Clear</span> No material underwriting red flags detected.</td></tr>`;

  const offersHtml = offers
    .map(
      (offer) => `
      <tr>
        <td><strong>${escapeHtml(offer.lenderName)}</strong> <span class="muted">(${escapeHtml(offer.lenderCategory)})</span><br/><span class="muted">${escapeHtml(offer.productName)}</span></td>
        <td class="num">${formatLakhs(offer.maxLimit)}</td>
        <td class="num">${formatNumberIN(offer.rateMin, 2)}–${formatNumberIN(offer.rateMax, 2)}%</td>
        <td class="num">${offer.approvalProbability}%<br/><span class="muted">${escapeHtml(offer.matchLabel)}</span></td>
      </tr>`,
    )
    .join('');

  const docsHtml = profile.docs
    .map(
      (doc) => `
      <tr>
        <td><strong>${escapeHtml(doc.name)}</strong><br/><span class="muted">${escapeHtml(doc.category)} · ${escapeHtml(doc.period)} · ${escapeHtml(SOURCE_LABELS[doc.source])}</span></td>
        <td>${doc.verified ? '<span class="pill pill-green">SHA-256 verified</span>' : '<span class="pill pill-amber">Unverified</span>'}${
          doc.govVerified
            ? `<br/><span class="pill pill-green">Gov-Verified</span>${doc.govRegistryRef ? `<br/><span class="muted">${escapeHtml(doc.govRegistryRef)}</span>` : ''}`
            : doc.category === 'Balance Sheet & P&L' && profile.caCertification
              ? `<br/><span class="pill pill-navy">CA-Certified</span>`
              : ''
        }<br/><span class="muted">${escapeHtml(formatDate(doc.uploadedAt))}</span></td>
        <td class="hash">${escapeHtml(doc.sha256)}${doc.govStampHash ? `<br/><span class="muted">Registry stamp: ${escapeHtml(doc.govStampHash)}</span>` : ''}</td>
      </tr>`,
    )
    .join('');

  const consentsHtml =
    profile.consents.length > 0
      ? profile.consents
          .map((consent) => {
            const status = getConsentStatus(consent, now);
            const pill = status === 'active' ? 'pill-green' : status === 'revoked' ? 'pill-red' : 'pill-amber';
            return `
          <tr>
            <td><strong>${escapeHtml(consent.lenderId.toUpperCase())}</strong><br/><span class="muted">${escapeHtml(consent.scopes.join(', '))}</span></td>
            <td><span class="pill ${pill}">${escapeHtml(status)}</span><br/><span class="muted">${escapeHtml(consent.readOnly ? 'Read-only' : 'Download allowed')}</span></td>
            <td>${escapeHtml(formatDateTime(consent.expiresAt))}<br/><span class="muted">${status === 'active' ? escapeHtml(formatExpiryRemaining(consent.expiresAt, now)) : escapeHtml(consent.revokedAt ? `Revoked ${formatDate(consent.revokedAt)}` : 'Expired')}</span></td>
            <td class="hash">${escapeHtml(consent.token)}</td>
          </tr>`;
          })
          .join('')
      : `<tr><td colspan="4">No consents have been granted yet.</td></tr>`;

  const auditHtml = [...profile.auditLog]
    .reverse()
    .slice(0, 12)
    .map(
      (event) => `
      <tr>
        <td>${escapeHtml(formatDateTime(event.timestamp))}<br/><span class="muted">${escapeHtml(event.actor)}</span></td>
        <td><strong>${escapeHtml(event.action.replace(/_/g, ' '))}</strong><br/><span class="muted">${escapeHtml(event.detail)}</span></td>
        <td class="hash">${escapeHtml(shortHash(event.token, 12, 10))}</td>
      </tr>`,
    )
    .join('');

  const pendingFilings = profile.filings
    .filter((filing) => filing.status === 'unpaid')
    .sort((a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime());
  const nextFiling = compliance.nextFiling;

  return `
  <div class="sheet">
    <div class="sheet-head">
      <div class="brand">
        <div class="brand-mark">${BRAND_MARK_SVG}</div>
        <div>
          <h1>Verifiable Credit Pack</h1>
          <p>SME Credit Locker · AI-powered Business Credit Vault</p>
        </div>
      </div>
      <div class="head-right">
        <span class="pill pill-green">SHA-256 sealed</span>
        <div style="margin-top:8px;">Generated ${escapeHtml(formatDateTime(now))}<br/>Schema ${escapeHtml(pack.schema)}</div>
      </div>
    </div>
    <div class="sheet-body">
      <div class="sandbox-note"><strong>Verification notice.</strong> This pack is generated from the active SME profile, sandbox connectors and locally entered data. SHA-256 fingerprints prove integrity of the listed documents and pack, not the truth of the underlying figures. Lending estimates are model outputs, not a sanction letter.</div>

      <div class="box box-green keep">
        <div style="display:flex;justify-content:space-between;gap:20px;flex-wrap:wrap;align-items:flex-start;">
          <div>
            <div class="muted" style="font-size:10px;text-transform:uppercase;letter-spacing:.08em;font-weight:700;">Borrower</div>
            <div style="font-size:18px;font-weight:800;margin-top:3px;">${escapeHtml(profile.legalName)}</div>
            <div class="muted" style="margin-top:2px;">${escapeHtml(profile.entityType)} · ${escapeHtml(profile.city)}, ${escapeHtml(profile.state)} · ${escapeHtml(profile.segment)}</div>
            <div class="mono" style="margin-top:6px;font-size:10.5px;">GSTIN ${escapeHtml(profile.gstin)} · PAN ${escapeHtml(profile.pan)} · Udyam ${escapeHtml(profile.udyam)}</div>
          </div>
          <div style="text-align:right;">
            <div class="muted" style="font-size:10px;text-transform:uppercase;letter-spacing:.08em;font-weight:700;">Readiness score</div>
            <div class="big">${score.total}<span style="font-size:13px;font-weight:600;color:#64748b;">/100</span></div>
            <span class="pill pill-navy">${escapeHtml(score.band)} · ${escapeHtml(score.grade)}</span>
          </div>
        </div>
      </div>

      <div class="section keep">
        <h2>1. Credit assessment summary</h2>
        <p style="margin:0 0 8px;">${escapeHtml(score.summary)}</p>
        <div class="eq">
          <div class="item"><div class="lbl">Readiness score</div><div class="val">${score.total} / 100</div></div>
          <div class="item"><div class="lbl">Indicative exposure</div><div class="val">${formatLakhs(exposure.total)}</div></div>
          <div class="item"><div class="lbl">Red flags</div><div class="val">${redFlags.length}</div></div>
          <div class="item net"><div class="lbl">Active consents</div><div class="val">${activeConsents.length}</div></div>
        </div>
        <table>
          <thead><tr><th>Facility</th><th class="num">Eligible</th><th class="num">Indicative range</th><th class="num">Share</th></tr></thead>
          <tbody>${productsHtml}<tr class="total-row"><td>Total indicative exposure</td><td class="num">${formatLakhs(exposure.total)}</td><td class="num"></td><td class="num">100%</td></tr></tbody>
        </table>
      </div>

      <div class="section keep">
        <h2>2. Underwriting ratios (derived dynamically)</h2>
        <div class="grid">
          ${ratioRows
            .map(
              ([label, value]) =>
                `<div class="kv"><div class="k">${escapeHtml(label)}</div><div class="v">${escapeHtml(value)}</div></div>`,
            )
            .join('')}
        </div>
      </div>

      <div class="section keep">
        <h2>3. Credit Readiness Score breakdown</h2>
        <table>
          <thead><tr><th>Pillar</th><th class="num">Score</th></tr></thead>
          <tbody>${scoreHtml}<tr class="total-row"><td>Total</td><td class="num">${score.total} / 100</td></tr></tbody>
        </table>
      </div>

      <div class="section keep">
        <h2>4. Stock statement &amp; drawing power (SBI CC/OD format)</h2>
        <div class="eq">
          <div class="item"><div class="lbl">Total stock value</div><div class="val">${formatLakhs(stockDP.totalStockValue)}</div><div class="muted">Lower of cost or market</div></div>
          <div class="item"><div class="lbl">Paid stock value</div><div class="val">${formatLakhs(stockDP.paidStockValue)}</div><div class="muted">After ${formatLakhs(stockDP.unpaidCreditors)} unpaid creditors</div></div>
          <div class="item"><div class="lbl">Bank margin @ ${formatNumberIN(stockDP.bankMarginPct, 0)}%</div><div class="val">− ${formatLakhs(stockDP.bankMarginAmount)}</div><div class="muted">Stock DP ${formatLakhs(stockDP.stockDrawingPower)}</div></div>
          <div class="item net"><div class="lbl">Final eligible drawing power</div><div class="val">${formatLakhs(stockDP.finalDrawingPower)}</div><div style="color:#b9c9dd;font-size:10px;">RBI IRACP: ${escapeHtml(stockDP.staleness)} · ${stockDP.statementAgeDays} days old</div></div>
        </div>
        <table>
          <thead><tr><th>Category</th><th>Item</th><th class="num">Qty</th><th class="num">Unit cost (₹)</th><th class="num">Market (₹)</th><th class="num">Value @ lower (₹ L)</th></tr></thead>
          <tbody>${stockItemsHtml || '<tr><td colspan="6">No inventory items.</td></tr>'}<tr class="total-row"><td colspan="5">Total stock value</td><td class="num">${formatNumberIN(stockDP.totalStockValue, 2)}</td></tr></tbody>
        </table>
        <p class="muted" style="margin-top:8px;">Eligible receivables (&lt; 90 days) ${formatLakhs(stockDP.eligibleReceivables)} less ${formatNumberIN(stockDP.receivableMarginPct, 0)}% margin = ${formatLakhs(stockDP.eligibleReceivablesAfterMargin)}. Final DP = stock DP ${formatLakhs(stockDP.stockDrawingPower)} + receivables DP ${formatLakhs(stockDP.eligibleReceivablesAfterMargin)} = <strong>${formatLakhs(stockDP.finalDrawingPower)}</strong>. Statement date ${escapeHtml(formatDate(profile.stockStatement.statementDate))}; ${escapeHtml(stockDP.stalenessLabel)}.</p>
      </div>

      ${cmaSectionHtml}

      <div class="section keep">
        <h2>5. Cash &amp; Non-Bank Reconciliation Bridge and statutory cash compliance</h2>
        <div class="eq">
          <div class="item"><div class="lbl">Raw GST vs Bank Gap</div><div class="val">${formatLakhs(cashBridge.rawGapLakhs)}</div><div class="muted">${formatPct(cashBridge.rawGapPct)} · bank ${formatLakhs(cashBridge.annualBankCreditsLakhs)} vs GSTR-3B ${formatLakhs(cashBridge.gstTurnoverLakhs)}</div></div>
          <div class="item"><div class="lbl">Explained Non-Bank Bridge</div><div class="val">${formatLakhs(cashBridge.explainedBridgeLakhs)}</div><div class="muted">${formatPct(cashBridge.bridgeCoveragePct)} of raw gap explained</div></div>
          <div class="item"><div class="lbl">Residual Unexplained Variance</div><div class="val">${formatLakhs(cashBridge.residualUnexplainedLakhs)}</div><div class="muted">${formatPct(cashBridge.residualUnexplainedPct)} · ${cashBridge.trueMismatchFlag ? 'TRUE MISMATCH > 12%' : 'within 12% threshold'}</div></div>
          <div class="item net"><div class="lbl">Underwriting Turnover</div><div class="val">${formatLakhs(cashBridge.conservativeTurnoverLakhs)}</div><div style="color:#b9c9dd;font-size:10px;">AA bank credits 100%${cashBridge.caAttested ? ` + CA-attested cash at ${formatNumberIN(100 - cashBridge.lenderHaircutPct, 0)}% weight` : ' · cash book not CA-attested (0% weight)'}</div></div>
        </div>
        <div class="grid">
          <div class="kv"><div class="k">Bridge buckets (₹ Lakhs)</div><div class="v">Cash Book Sales ${formatLakhs(cashBridge.buckets.cashBookSales)} · Credit Sales / Debtors ${formatLakhs(cashBridge.buckets.creditSales)} · Unlinked Bank / UPI / Gateway ${formatLakhs(cashBridge.buckets.unlinkedBank)} · Contra / Party Offsets ${formatLakhs(cashBridge.buckets.contraOffsets)}</div></div>
          <div class="kv"><div class="k">Cash Book attestation</div><div class="v">${cashBridge.caAttested ? `<span class="pill pill-green">CA-Attested</span> by ${escapeHtml(cashBridge.caAttestedBy ?? profile.ca.name)}${cashBridge.caAttestedAt ? ` on ${escapeHtml(formatDate(cashBridge.caAttestedAt))}` : ''}` : '<span class="pill pill-amber">Not CA-attested</span> — 0% underwriting weight'}</div></div>
          <div class="kv"><div class="k">Lender haircut / weight on Cash Book turnover</div><div class="v">${formatNumberIN(cashBridge.lenderHaircutPct, 0)}% haircut · accepted cash ${formatLakhs(cashBridge.acceptedCashTurnoverLakhs)} · excluded cash ${formatLakhs(cashBridge.unacceptedCashTurnoverLakhs)} · underwriting variance ${formatPct(cashBridge.underwritingVariancePct)}</div></div>
          <div class="kv"><div class="k">Cash Book / Ledger evidence</div><div class="v">${cashBridge.cashBookFile ? `${escapeHtml(cashBridge.cashBookFile.name)} · ${escapeHtml(formatDate(cashBridge.cashBookFile.uploadedAt))} · SHA-256 <span class="hash">${escapeHtml(cashBridge.cashBookFile.sha256)}</span>` : 'No Cash Book / Ledger file uploaded'}</div></div>
          <div class="kv"><div class="k">Statutory cash compliance status</div><div class="v">${cashBridge.compliance.flags.length > 0 ? `<span class="pill pill-red">${cashBridge.compliance.flags.length} breach(es)</span> · ₹${formatNumberIN(cashBridge.compliance.penaltyExposureRupees, 0)} penalty / disallowance exposure` : '<span class="pill pill-green">Clear</span> No Sec 186 / 36(4) / 185 / 188 breaches logged'}</div></div>
        </div>
        <table>
          <thead><tr><th style="width:78px;">Status</th><th>Statutory cash compliance flag (Income-tax Act, 2025 — FY 2026-27)</th></tr></thead>
          <tbody>${
            cashBridge.compliance.flags.length > 0
              ? cashBridge.compliance.flags
                  .map(
                    (flag) =>
                      `<tr><td><span class="pill pill-red">${escapeHtml(flag.consequence)}</span></td><td><strong>${escapeHtml(flag.title)}</strong><br/><span class="muted">${escapeHtml(flag.detail)}</span><br/><strong>Section:</strong> ${escapeHtml(flag.section)} · ${escapeHtml(flag.legacySection)}</td></tr>`,
                  )
                  .join('')
              : `<tr><td><span class="pill pill-green">Clear</span></td><td>No Sec 186 (old 269ST), Sec 36(4)/36(6) (old 40A(3)) or Sec 185/188 (old 269SS/269T) cash compliance breaches logged.</td></tr>`
          }</tbody>
        </table>
        <p class="muted" style="margin-top:8px;">AA linked bank credits are taken at 100% underwriting weight. Cash Book turnover is accepted only when CA-attested, at (100 − lender haircut)% weight. Residual unexplained variance is used to flag true GST–bank mismatches instead of penalising genuine cash / credit businesses. Statutory cash alerts are indicative and must be confirmed with the CA.</p>
      </div>

      <div class="section keep">
        <h2>6. Insurance, Bank Hypothecation Clause &amp; sum-insured vs live stock</h2>
        <div class="eq">
          <div class="item"><div class="lbl">Bank-insisted cover</div><div class="val">${escapeHtml(insuranceRequirement.coverType)}</div><div class="muted">${escapeHtml(COVER_TYPE_LABELS[insuranceRequirement.coverType])}</div></div>
          <div class="item"><div class="lbl">Loss Payee / hypothecation bank</div><div class="val" style="font-size:13px;">${escapeHtml(insuranceRequirement.hypothecationBankName)}</div><div class="muted">Required add-ons: ${escapeHtml(insuranceRequirement.addons.length > 0 ? insuranceRequirement.addons.join(', ') : 'None')}</div></div>
          <div class="item"><div class="lbl">Live stock value</div><div class="val">${formatLakhs(insuranceEval.stockValueLakhs)}</div><div class="muted">Insurable assets ${formatLakhs(insuranceEval.insurableAssetsLakhs)} incl. fixed assets ${formatLakhs(insuranceEval.fixedAssetsLakhs)}</div></div>
          <div class="item net"><div class="lbl">Insurance &amp; Bank Clause status</div><div class="val" style="font-size:13px;">${escapeHtml(insuranceSummary.label)}</div><div style="color:#b9c9dd;font-size:10px;">${escapeHtml(insuranceSummary.detail)}</div></div>
        </div>
        <div class="grid">
          <div class="kv"><div class="k">Bank-insisted requirement</div><div class="v">${escapeHtml(COVER_TYPE_LABELS[insuranceRequirement.coverType])} · ${escapeHtml(insuranceRequirement.loanFacility)}</div></div>
          <div class="kv"><div class="k">Verified policy</div><div class="v">${
            insurancePolicy
              ? `<span class="pill ${policyStatusPill}">${escapeHtml(insuranceEval.policyStatus.replace(/_/g, ' '))}</span> ${escapeHtml(insurancePolicy.insurerName)} · ${escapeHtml(insurancePolicy.coverType)} · Policy <span class="mono">${escapeHtml(insurancePolicy.policyNumber)}</span> (${escapeHtml(insurancePolicy.source === 'marketplace' ? 'sme.bom.ae marketplace' : 'uploaded policy')})`
              : '<span class="pill pill-amber">No active policy</span> — policy not yet placed'
          }</div></div>
          <div class="kv"><div class="k">Sum insured / annual premium / renewal</div><div class="v">${
            insurancePolicy
              ? `${formatLakhs(insurancePolicy.sumInsuredLakhs)} / ₹${formatNumberIN(insurancePolicy.annualPremiumRupees, 0)} / ${escapeHtml(formatDate(insurancePolicy.renewalDate))} (${insuranceEval.policyStatus === 'expired' ? 'expired' : `${insuranceEval.daysToRenewal} day(s) left`})`
              : '—'
          }</div></div>
          <div class="kv"><div class="k">Coverage vs live stock</div><div class="v"><span class="pill ${coveragePill}">${escapeHtml(insuranceEval.coverageStatus === 'adequate' ? 'Adequate' : insuranceEval.coverageStatus === 'minor_underinsurance' ? 'Minor underinsurance — BSUS 15% waiver' : insuranceEval.coverageStatus === 'underinsured' ? 'Underinsured' : 'No policy')}</span>${insuranceEval.shortfallPct > 0 ? ` · shortfall ${formatNumberIN(insuranceEval.shortfallPct, 1)}% (${formatLakhs(insuranceEval.shortfallLakhs)})` : ''}</div></div>
          <div class="kv"><div class="k">Bank Hypothecation Clause (Loss Payee)</div><div class="v"><span class="pill ${clausePill}">${escapeHtml(insuranceEval.clauseStatus === 'active' ? 'Clause active' : insuranceEval.clauseStatus === 'needs_update' ? 'Update required' : 'Clause missing')}</span> ${escapeHtml(insuranceEval.clauseMessage)}</div></div>
          <div class="kv"><div class="k">Add-ons on policy</div><div class="v">${
            insurancePolicy
              ? `${escapeHtml(insurancePolicy.addons.length > 0 ? insurancePolicy.addons.join(', ') : 'None')}${insuranceEval.missingAddons.length > 0 ? ` · <span class="pill pill-amber">Missing: ${escapeHtml(insuranceEval.missingAddons.join(', '))}</span>` : ''}`
              : '—'
          }</div></div>
        </div>
        <p class="muted" style="margin-top:8px;">${escapeHtml(insuranceEval.underinsuranceMessage)} BSUS waives minor underinsurance only up to 15%; BLUS has no such waiver. Live stock value is drawn from the Stock &amp; DP Builder statement above.</p>
        ${
          insurancePolicy
            ? `<p class="muted" style="margin-top:8px;font-size:10px;">Policy SHA-256 verification hash: <span class="hash">${escapeHtml(insurancePolicy.verificationHash)}</span></p>
        <p style="margin:8px 0 0;font-size:10.5px;white-space:pre-wrap;"><strong>Bank Hypothecation Clause (Loss Payee) recorded on the policy:</strong><br/>${escapeHtml(insurancePolicy.hypothecation.text)}</p>`
            : `<p style="margin:8px 0 0;font-size:10.5px;white-space:pre-wrap;"><strong>Required Bank Hypothecation Clause (Loss Payee):</strong><br/>${escapeHtml(insuranceEval.requiredClauseText)}</p>`
        }
      </div>

      <div class="section keep">
        <h2>7. ITR JSON, offline collateral, A&amp;L net worth &amp; CA UDIN</h2>
        <div class="grid">
          <div class="kv"><div class="k">ITR JSON — assessment year / form</div><div class="v">${profile.itrJson ? `${escapeHtml(profile.itrJson.assessmentYear)} · ${escapeHtml(profile.itrJson.form)}` : 'Not parsed'}</div></div>
          <div class="kv"><div class="k">ITR — gross turnover / net profit / tax paid</div><div class="v">${profile.itrJson ? `${formatLakhs(profile.itrJson.grossTurnover)} / ${formatLakhs(profile.itrJson.netProfit)} / ${formatLakhs(profile.itrJson.taxPaid)}` : '—'}</div></div>
          <div class="kv"><div class="k">ITR — PAN</div><div class="v mono">${profile.itrJson ? escapeHtml(profile.itrJson.pan) : '—'}</div></div>
          <div class="kv"><div class="k">A&amp;L — total assets / liabilities / net worth</div><div class="v">${formatLakhs(totalAssets)} / ${formatLakhs(totalLiabilities)} / <strong>${formatLakhs(alNetWorth)}</strong></div></div>
          <div class="kv"><div class="k">CA certification status</div><div class="v">${profile.caCertification ? `<span class="pill pill-green">CA-Certified</span> · UDIN ${escapeHtml(profile.caCertification.udin)} · ${escapeHtml(profile.caCertification.financialYear)}` : '<span class="pill pill-amber">Pending</span> — not certified'}</div></div>
          <div class="kv"><div class="k">Gov-verified physical records</div><div class="v">${offlineDocs.filter((doc) => doc.govVerified).length} of ${offlineDocs.length} offline records</div></div>
        </div>
        ${
          profile.caCertification
            ? `<p class="muted" style="margin-top:8px;font-size:10px;">CA UDIN stamp SHA-256: <span class="hash">${escapeHtml(profile.caCertification.stampHash)}</span> · statement hash: <span class="hash">${escapeHtml(profile.caCertification.statementHash)}</span></p>`
            : ''
        }
        <table>
          <thead><tr><th>Offline collateral / A&amp;L record</th><th>Verification</th><th style="width:34%;">SHA-256 fingerprint</th></tr></thead>
          <tbody>${offlineCollateralHtml || '<tr><td colspan="3">No offline collateral records on file.</td></tr>'}</tbody>
        </table>
      </div>

      <div class="section">
        <h2>8. Loan Rejection Shield — red flags &amp; fixes</h2>
        <table>
          <thead><tr><th style="width:78px;">Severity</th><th>Finding and recommended fix</th></tr></thead>
          <tbody>${flagsHtml}</tbody>
        </table>
      </div>

      <div class="section keep">
        <h2>9. Matched bank &amp; NBFC offers (indicative)</h2>
        <table>
          <thead><tr><th>Lender / product</th><th class="num">Max limit</th><th class="num">Rate band</th><th class="num">Est. approval</th></tr></thead>
          <tbody>${offersHtml}</tbody>
        </table>
      </div>

      <div class="section keep">
        <h2>10. Tax &amp; compliance snapshot</h2>
        <div class="grid">
          <div class="kv"><div class="k">GST period</div><div class="v">${escapeHtml(taxSummary.periodLabel)}</div></div>
          <div class="kv"><div class="k">Taxable turnover (GSTR-3B)</div><div class="v">${formatLakhs(taxSummary.taxableTurnover)}</div></div>
          <div class="kv"><div class="k">Output GST @ ${formatNumberIN(taxSummary.gstRatePct, 0)}%</div><div class="v">${formatLakhs(taxSummary.outputGst)}</div></div>
          <div class="kv"><div class="k">Eligible ITC (${formatNumberIN(taxSummary.itcRatioPct, 0)}%)</div><div class="v">− ${formatLakhs(taxSummary.eligibleItc)}</div></div>
          <div class="kv"><div class="k">Net GST payable</div><div class="v">${formatLakhs(taxSummary.netPayable)}</div></div>
          <div class="kv"><div class="k">Filing status</div><div class="v">${taxSummary.filingStatus === 'paid' ? 'Paid' : taxSummary.filingStatus === 'unpaid' ? 'Unpaid' : 'Not tracked'}</div></div>
          <div class="kv"><div class="k">Next filing</div><div class="v">${nextFiling ? `${escapeHtml(nextFiling.type)} (${escapeHtml(nextFiling.periodLabel)}) — ${escapeHtml(formatDate(nextFiling.dueDate))} · ${getDaysUntil(nextFiling.dueDate, now) < 0 ? 'OVERDUE' : `${getDaysUntil(nextFiling.dueDate, now)} day(s) left`}` : 'None pending'}</div></div>
          <div class="kv"><div class="k">Missing ITC invoices</div><div class="v">${profile.missingInvoices.length} invoice(s) · ${formatLakhs(taxSummary.missingItcGst)} GST at risk</div></div>
        </div>
        ${
          pendingFilings.length > 0
            ? `<p class="muted" style="margin-top:10px;">Pending: ${pendingFilings
                .map(
                  (filing) =>
                    `${escapeHtml(filing.type)} ${escapeHtml(filing.periodLabel)} (${formatLakhs(filing.amount)}, due ${escapeHtml(formatDate(filing.dueDate))})`,
                )
                .join('; ')}.</p>`
            : ''
        }
      </div>

      <div class="section">
        <h2>11. Document vault &amp; SHA-256 verification</h2>
        <table>
          <thead><tr><th>Document</th><th>Status</th><th style="width:34%;">SHA-256 fingerprint</th></tr></thead>
          <tbody>${docsHtml}</tbody>
        </table>
      </div>

      <div class="section">
        <h2>12. Consent grants &amp; access tokens</h2>
        <table>
          <thead><tr><th>Lender / scopes</th><th>Status</th><th>Expiry</th><th style="width:34%;">Access token (SHA-256)</th></tr></thead>
          <tbody>${consentsHtml}</tbody>
        </table>
      </div>

      <div class="section">
        <h2>13. Recent audit trail (append-only)</h2>
        <table>
          <thead><tr><th>Timestamp / actor</th><th>Event</th><th>Token</th></tr></thead>
          <tbody>${auditHtml}</tbody>
        </table>
      </div>

      <div class="box keep" style="margin-top:22px;">
        <div class="k muted" style="font-size:9.5px;text-transform:uppercase;letter-spacing:.08em;font-weight:700;">Pack SHA-256 fingerprint</div>
        <div class="hash" style="margin-top:5px;font-size:10.5px;color:#0b1f3a;">${escapeHtml(packHash)}</div>
        <div class="muted" style="font-size:10px;margin-top:6px;">To verify: set <span class="mono">verification.packHash</span> to an empty string in the exported JSON, then compute SHA-256 over the UTF-8 JSON. The result must equal the fingerprint above.</div>
      </div>

      <div class="footer">
        Prepared by SME Credit Locker (by BOM Protocol · sme.bom.ae) for ${escapeHtml(profile.legalName)} on ${escapeHtml(formatDateTime(now))}. Confidential. Figures in ₹ Lakhs unless stated. This pack is not a credit sanction, offer letter, tax advice or legal opinion. Lenders must rely on their own credit policy, bureau checks and independent verification. Sandbox connectors (EntityLocker, GSTN, Account Aggregator, payment gateway) are simulated for demonstration; IFSC / PIN checks use live public APIs when online.
      </div>
    </div>
  </div>`;
}

export function downloadCreditPackHtml(
  profile: Profile,
  analytics: ProfileAnalytics,
  result: CreditPackResult,
  now: Date,
): void {
  const body = buildCreditPackBodyHtml(profile, analytics, result, now);
  const html = wrapPrintDocument(`Verifiable Credit Pack — ${profile.legalName}`, body);
  downloadText(creditPackFileName(profile, now, 'html'), html, 'text/html;charset=utf-8');
}

export function printCreditPack(
  profile: Profile,
  analytics: ProfileAnalytics,
  result: CreditPackResult,
  now: Date,
): boolean {
  const body = buildCreditPackBodyHtml(profile, analytics, result, now);
  return printHtmlDocument(`Verifiable Credit Pack — ${profile.legalName}`, body, true);
}

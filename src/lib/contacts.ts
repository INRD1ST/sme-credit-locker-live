import { CA_MEMBERSHIP_NO, LENDERS } from '../data/catalog';
import {
  BANK_RM_CONTACTS,
  INSURANCE_PLANS,
  getInsurerContact,
  type BankRmContact,
  type InsurerContact,
} from '../data/insurance';
import type {
  ContactChannel,
  InsuranceEvaluation,
  Profile,
  ProfileAnalytics,
} from '../types';
import {
  formatDate,
  formatLakhs,
  formatNumberIN,
  formatPct,
  round2,
} from './format';

export interface ContactTemplate {
  id: string;
  title: string;
  subject: string;
  body: string;
}

export interface ContactDeskView {
  channel: ContactChannel;
  label: string;
  name: string;
  role: string;
  organization: string;
  email: string;
  phone: string;
  reference: string;
  meta: string;
  context: string;
  templates: ContactTemplate[];
}

function assetLiabilityNetWorth(profile: Profile): number {
  return round2(
    profile.assetLiability.reduce(
      (total, item) => total + (item.type === 'asset' ? item.value : -item.value),
      0,
    ),
  );
}

function resolveBankContact(bankName: string): { lenderId: string; lenderName: string; contact: BankRmContact } {
  const normalized = bankName.trim().toLowerCase();
  const lender =
    LENDERS.find((item) => item.name.toLowerCase() === normalized) ??
    LENDERS.find((item) => normalized.includes(item.name.toLowerCase())) ??
    LENDERS[0];
  const contact = BANK_RM_CONTACTS[lender.id] ?? BANK_RM_CONTACTS.hdfc;
  return { lenderId: lender.id, lenderName: lender.name, contact };
}

function resolveInsurerContact(evaluation: InsuranceEvaluation): InsurerContact {
  if (evaluation.policy) return getInsurerContact(evaluation.policy.insurerName);
  const fallbackPlan =
    INSURANCE_FALLBACK_PLAN(evaluation.requirement.coverType) ??
    INSURANCE_PLANS.find((plan) => plan.insurerCategory === 'bank_recommended');
  return getInsurerContact(fallbackPlan?.insurerName ?? 'HDFC ERGO');
}

function INSURANCE_FALLBACK_PLAN(coverType: 'BSUS' | 'BLUS') {
  return INSURANCE_PLANS.find(
    (plan) => plan.coverType === coverType && plan.insurerCategory === 'bank_recommended' && plan.publishedByDefault,
  );
}

function buildCaView(
  profile: Profile,
  analytics: ProfileAnalytics,
): ContactDeskView {
  const ca = profile.ca;
  const metrics = analytics.metrics;
  const tax = analytics.taxSummary;
  const cert = profile.caCertification;
  const itr = profile.itrJson;
  const alNetWorth = assetLiabilityNetWorth(profile);
  const missingItc = tax.missingItcGst;
  const caStatus = cert
    ? `Certified — UDIN ${cert.udin} attached on ${formatDate(cert.certifiedAt)} (${cert.financialYear})`
    : 'Pending — UDIN not yet attached';

  const missingInvoicesText =
    profile.missingInvoices.length > 0
      ? profile.missingInvoices
          .map(
            (invoice) =>
              `• ${invoice.vendor} — Invoice ${invoice.invoiceNo} (${formatDate(invoice.invoiceDate)}): taxable ${formatLakhs(invoice.taxableValue)}, GST ${formatLakhs(invoice.gstAmount)} — ${invoice.issue}`,
          )
          .join('\n')
      : '• No missing ITC invoices identified in the current reconciliation cycle.';

  const udiBody = `Dear ${ca.name},

Please review and certify the financials for ${profile.legalName} (PAN ${profile.pan}, GSTIN ${profile.gstin}) for lender submission.

Live figures from SME Credit Locker:
• Book revenue (12M): ${formatLakhs(metrics.balanceSheetRevenue)}
• EBITDA: ${formatLakhs(metrics.ebitda)} (${formatPct(metrics.ebitdaMarginPct)} margin)
• Net worth: ${formatLakhs(profile.financials.netWorth)} (A&L statement net worth: ${formatLakhs(alNetWorth)})
• Total debt: ${formatLakhs(profile.financials.totalDebt)}
• DSCR: ${metrics.dscr >= 90 ? 'Nil debt' : `${formatNumberIN(metrics.dscr, 2)}×`} · Current ratio: ${formatNumberIN(metrics.currentRatio, 2)}× · Debt-to-equity: ${formatNumberIN(metrics.debtToEquity, 2)}×
• CA certification status: ${caStatus}

${itr ? `Parsed ITR JSON: ${itr.form}, AY ${itr.assessmentYear} — gross turnover ${formatLakhs(itr.grossTurnover)}, net profit ${formatLakhs(itr.netProfit)}, tax paid ${formatLakhs(itr.taxPaid)}.` : 'ITR JSON has not been parsed yet — please share the ITR .json for the three-way reconciliation.'}

Please confirm the figures, complete your review of the GST vs ITR vs Balance Sheet reconciliation and attach the UDIN so the locker status becomes CA-Certified.

Regards,
${profile.legalName}
${ca.firm} · M.No. ${CA_MEMBERSHIP_NO} on record`;

  const itcBody = `Dear ${ca.name},

We have identified ${profile.missingInvoices.length} purchase invoice(s) where input tax credit is at risk for ${profile.legalName}. Total GST at risk: ${formatLakhs(missingItc)}.

${missingInvoicesText}

GST position for ${tax.periodLabel}: output GST ${formatLakhs(tax.outputGst)} less eligible ITC ${formatLakhs(tax.eligibleItc)} = net payable ${formatLakhs(tax.netPayable)}.

Please confirm ITC eligibility for these invoices, help us follow up with the vendors for GSTR-1 filing, and advise whether any reversal is required in the next GSTR-3B.

Regards,
${profile.legalName}`;

  const reconBody = `Dear ${ca.name},

Please review the GST vs ITR vs Balance Sheet reconciliation for ${profile.legalName} before the next filing / lender submission.

• GSTR-3B turnover (12M): ${formatLakhs(metrics.gstTurnover)}
• GSTR-1 turnover (12M): ${formatLakhs(metrics.gstr1Turnover)} (gap vs 3B: ${formatPct(metrics.gstr1Vs3bPct)})
• Bank credits (12M): ${formatLakhs(metrics.annualBankCredits)} (variance vs GSTR-3B: ${formatPct(metrics.gstBankVariancePct)})
• Balance Sheet revenue (12M): ${formatLakhs(metrics.balanceSheetRevenue)}
• Parsed ITR gross turnover: ${itr ? formatLakhs(itr.grossTurnover) : 'ITR JSON not parsed'}
• Credit Readiness Score: ${analytics.score.total}/100 (${analytics.score.band})

Key points to confirm:
1. Whether the bank-credit vs GSTR-3B gap of ${formatLakhs(Math.abs(metrics.gstBankGap))} is explained by non-GST receipts or timing differences.
2. Whether the ITR turnover${itr ? ` of ${formatLakhs(itr.grossTurnover)}` : ''} reconciles with books and GST.
3. Any amendment / DRC-03 or next-cycle correction required.

Regards,
${profile.legalName}`;

  return {
    channel: 'ca',
    label: 'Chartered Accountant',
    name: ca.name,
    role: `Chartered Accountant · UDIN certifier`,
    organization: ca.firm,
    email: ca.email,
    phone: ca.phone,
    reference: `M.No. ${CA_MEMBERSHIP_NO}`,
    meta: 'GST · ITR · Audit · UDIN',
    context: cert
      ? `CA-Certified for ${cert.financialYear} · UDIN ${cert.udin}`
      : 'Financials pending CA certification & UDIN',
    templates: [
      { id: 'ca-udin', title: 'UDIN & financials certification request', subject: `UDIN / financials certification — ${profile.legalName}`, body: udiBody },
      { id: 'ca-itc', title: 'Missing ITC follow-up', subject: `Missing ITC invoices (${formatLakhs(missingItc)} at risk) — ${profile.shortName}`, body: itcBody },
      { id: 'ca-recon', title: 'GST vs ITR vs Balance Sheet reconciliation', subject: `Reconciliation review — GST ${formatLakhs(metrics.gstTurnover)} · ITR ${itr ? formatLakhs(itr.grossTurnover) : 'pending'} · Books ${formatLakhs(metrics.balanceSheetRevenue)}`, body: reconBody },
    ],
  };
}

function buildBankView(profile: Profile, analytics: ProfileAnalytics, evaluation: InsuranceEvaluation): ContactDeskView {
  const { lenderId, lenderName, contact } = resolveBankContact(evaluation.requirement.hypothecationBankName);
  const metrics = analytics.metrics;
  const requirement = evaluation.requirement;
  const policy = evaluation.policy;
  const topOffer = analytics.offers[0];
  const clauseQueryBody = `Dear ${contact.name},

We are reviewing the loan and insurance requirements for ${profile.legalName} (GSTIN ${profile.gstin}) with ${lenderName}.

Live position:
• Loan facility: ${requirement.loanFacility}
• Indicative eligible exposure: ${formatLakhs(analytics.exposure.total)} (Credit Readiness Score ${analytics.score.total}/100)
• Live stock value (Stock & DP Builder): ${formatLakhs(evaluation.stockValueLakhs)} · Final Drawing Power: ${formatLakhs(analytics.exposure.products.find((p) => p.id === 'wc')?.eligible ?? 0)}
• Insurable assets (live stock + fixed assets): ${formatLakhs(evaluation.insurableAssetsLakhs)}

Bank-insisted insurance requirement on record:
• Cover type: ${requirement.coverType === 'BSUS' ? 'Bharat Sookshma Udyam Suraksha (BSUS)' : 'Bharat Laghu Udyam Suraksha (BLUS)'}
• Hypothecation bank / Loss Payee: ${requirement.hypothecationBankName}
• Required add-ons: ${requirement.addons.length > 0 ? requirement.addons.join(', ') : 'None'}
• Active policy: ${policy ? `${policy.insurerName} ${policy.policyNumber} — sum insured ${formatLakhs(policy.sumInsuredLakhs)}, clause status ${evaluation.clauseStatus}` : 'Not yet placed'}

Please confirm the required cover type, add-ons, Loss Payee clause wording and expected sum insured so we can complete the placement / endorsement.

Regards,
${profile.legalName}`;

  const breBody = `Dear ${contact.name},

Sharing a quick update on the ${lenderName} credit proposal for ${profile.legalName}.

• Credit Readiness Score: ${analytics.score.total}/100 (${analytics.score.band}, Grade ${analytics.score.grade})
• Indicative eligible exposure: ${formatLakhs(analytics.exposure.total)}
• Best-fit facility: ${topOffer ? `${topOffer.lenderName} — ${topOffer.productName} (up to ${formatLakhs(topOffer.maxLimit)}, ~${topOffer.approvalProbability}% estimated approval odds)` : '—'}
• GST vs bank credit variance: ${formatPct(metrics.gstBankVariancePct)} · DSCR: ${metrics.dscr >= 90 ? 'Nil debt' : `${formatNumberIN(metrics.dscr, 2)}×`}
• Final eligible Drawing Power: ${formatLakhs(analytics.exposure.products.find((p) => p.id === 'wc')?.eligible ?? 0)} (indicative WC eligibility)
• CA UDIN status: ${profile.caCertification ? `CA-Certified — UDIN ${profile.caCertification.udin}` : 'Pending'}
• Insurance: ${policy ? `${policy.coverType} with ${policy.insurerName}; Loss Payee clause ${evaluation.clauseStatus}` : 'Not yet placed'}
• Red flags in current scope: ${analytics.redFlags.length}

Our consent-gated data room and single-screen BRE Underwriting Pack are ready. Please confirm any pending conditions or documents required for credit committee.

Regards,
${profile.legalName}`;

  const endorsementBody = `Dear ${contact.name},

Please confirm the Bank Hypothecation (Loss Payee) clause on the insurance policy for ${profile.legalName}.

• Insurer: ${policy?.insurerName ?? '—'}
• Policy number: ${policy?.policyNumber ?? '—'}
• Cover type: ${policy ? (policy.coverType === 'BSUS' ? 'Bharat Sookshma Udyam Suraksha (BSUS)' : 'Bharat Laghu Udyam Suraksha (BLUS)') : requirement.coverType}
• Sum insured: ${policy ? formatLakhs(policy.sumInsuredLakhs) : '—'} · Live stock value: ${formatLakhs(evaluation.stockValueLakhs)}
• Loss Payee / hypothecation bank: ${policy?.hypothecation.bankName ?? requirement.hypothecationBankName}
• Clause status in SME Credit Locker: ${evaluation.clauseStatus === 'active' ? 'Active' : evaluation.clauseStatus === 'needs_update' ? 'Update required' : 'Missing'}
• Required clause wording: ${requirement.hypothecationBankName} as sole Loss Payee to the extent of outstanding dues; no alteration / cancellation without prior written consent.

${evaluation.clauseStatus === 'active' ? 'Please confirm the clause is recorded correctly in your records and advise if any endorsement is needed before disbursement.' : `Please confirm the updated clause in favour of ${requirement.hypothecationBankName} and let us know if any endorsement is required.`}

Regards,
${profile.legalName}`;

  return {
    channel: 'bank',
    label: 'Bank RM / BRE Partner',
    name: contact.name,
    role: contact.title,
    organization: lenderName,
    email: contact.email,
    phone: contact.phone,
    reference: `${contact.empId} · ${lenderId.toUpperCase()}`,
    meta: contact.desk,
    context: `${requirement.loanFacility} · ${requirement.coverType} required · Hypothecation: ${requirement.hypothecationBankName}`,
    templates: [
      { id: 'bank-clause', title: 'Loan & insurance clause query', subject: `Loan / insurance clause query — ${profile.legalName}`, body: clauseQueryBody },
      { id: 'bank-bre', title: 'BRE pack & underwriting follow-up', subject: `BRE underwriting pack follow-up — ${profile.shortName} (Score ${analytics.score.total}/100)`, body: breBody },
      { id: 'bank-endorsement', title: 'Insurance Loss Payee confirmation', subject: `Policy ${policy?.policyNumber ?? '—'} — Loss Payee clause confirmation`, body: endorsementBody },
    ],
  };
}

function buildInsurerView(profile: Profile, evaluation: InsuranceEvaluation): ContactDeskView {
  const insurer = resolveInsurerContact(evaluation);
  const requirement = evaluation.requirement;
  const policy = evaluation.policy;
  const policyRef = policy?.policyNumber ?? '[policy number to be allotted]';
  const sumInsured = policy?.sumInsuredLakhs ?? 0;
  const recommendedSumInsured = Math.max(
    Math.ceil(evaluation.insurableAssetsLakhs),
    Math.ceil(evaluation.stockValueLakhs),
    policy ? Math.ceil(policy.sumInsuredLakhs) : 0,
    10,
  );

  const endorsementBody = `Dear ${insurer.name},

We request a Bank Hypothecation (Loss Payee) endorsement on our policy for ${profile.legalName} (PAN ${profile.pan}, GSTIN ${profile.gstin}).

Policy details:
• Insurer: ${policy?.insurerName ?? insurer.insurerName}
• Policy number: ${policyRef}
• Plan: ${policy?.planName ?? `${requirement.coverType} — ${requirement.loanFacility}`}
• Cover type: ${policy ? (policy.coverType === 'BSUS' ? 'Bharat Sookshma Udyam Suraksha (BSUS)' : 'Bharat Laghu Udyam Suraksha (BLUS)') : requirement.coverType === 'BSUS' ? 'Bharat Sookshma Udyam Suraksha (BSUS)' : 'Bharat Laghu Udyam Suraksha (BLUS)'}
• Sum insured: ${sumInsured > 0 ? formatLakhs(sumInsured) : '[to be confirmed]'}
• Required add-ons: ${requirement.addons.length > 0 ? requirement.addons.join(', ') : 'None'}

Please add the following Bank Hypothecation Clause (Loss Payee):
"The policy is hypothecated to ${requirement.hypothecationBankName} in respect of the loan facility availed by ${profile.legalName}. ${requirement.hypothecationBankName} shall be recorded as the sole Loss Payee to the extent of its outstanding dues. Any claim settlement, cancellation, endorsement, assignment or alteration of the policy shall be made only with the prior written consent of ${requirement.hypothecationBankName}."

Kindly share the endorsement copy and revised policy schedule once issued.

Regards,
${profile.legalName}`;

  const topUpBody = `Dear ${insurer.name},

Please review the sum insured on our policy for ${profile.legalName} against our live stock value.

• Policy number: ${policyRef}
• Current sum insured: ${sumInsured > 0 ? formatLakhs(sumInsured) : '—'}
• Live stock value (Stock & DP Builder): ${formatLakhs(evaluation.stockValueLakhs)}
• Insurable assets (stock + fixed assets): ${formatLakhs(evaluation.insurableAssetsLakhs)}
• Coverage status: ${evaluation.coverageStatus === 'adequate' ? 'Adequate' : evaluation.coverageStatus === 'minor_underinsurance' ? `Minor underinsurance of ${formatNumberIN(evaluation.shortfallPct, 1)}% (within BSUS 15% waiver)` : `Underinsured by ${formatNumberIN(evaluation.shortfallPct, 1)}% — shortfall ${formatLakhs(evaluation.shortfallLakhs)}`}

${evaluation.coverageStatus === 'underinsured' ? `We request an endorsement to increase the sum insured to ${formatLakhs(recommendedSumInsured)} and a quote for the additional premium.` : evaluation.coverageStatus === 'minor_underinsurance' ? `We understand BSUS waives minor underinsurance up to 15%. Please confirm no proportionate deduction applies and share a quote to top up the sum insured to ${formatLakhs(recommendedSumInsured)}.` : `Please confirm that the sum insured is adequate for the current stock value and advise the top-up premium for ${formatLakhs(recommendedSumInsured)} at renewal.`}

Please also confirm that the Loss Payee clause in favour of ${requirement.hypothecationBankName} remains active after the endorsement.

Regards,
${profile.legalName}`;

  const renewalBody = `Dear ${insurer.name},

We request a renewal quotation for our ${policy ? (policy.coverType === 'BSUS' ? 'Bharat Sookshma Udyam Suraksha (BSUS)' : 'Bharat Laghu Udyam Suraksha (BLUS)') : requirement.coverType} policy for ${profile.legalName}.

• Policy number: ${policyRef}
• Current sum insured: ${sumInsured > 0 ? formatLakhs(sumInsured) : '—'} · Proposed renewal sum insured: ${formatLakhs(recommendedSumInsured)}
• Renewal date: ${policy ? `${formatDate(policy.renewalDate)} (${evaluation.daysToRenewal} day${evaluation.daysToRenewal === 1 ? '' : 's'} remaining)` : '—'}
• Add-ons required: ${requirement.addons.length > 0 ? requirement.addons.join(', ') : 'None'}
• Loss Payee / hypothecation: ${requirement.hypothecationBankName}
• Live stock value: ${formatLakhs(evaluation.stockValueLakhs)}

Please share the renewal premium, confirm continuation of the Bank Hypothecation (Loss Payee) clause in favour of ${requirement.hypothecationBankName}, and advise any risk-inspection requirements.

Regards,
${profile.legalName}`;

  return {
    channel: 'insurer',
    label: 'Insurer',
    name: insurer.name,
    role: insurer.title,
    organization: insurer.insurerName,
    email: insurer.email,
    phone: insurer.phone,
    reference: insurer.ref,
    meta: insurer.portal,
    context: policy
      ? `${policy.planName} · Policy ${policy.policyNumber} · ${evaluation.coverageStatus.replace(/_/g, ' ')}`
      : `No active policy yet — showing ${insurer.insurerName} MSME desk for the required ${requirement.coverType} cover`,
    templates: [
      { id: 'insurer-endorsement', title: 'Bank Hypothecation / Loss Payee endorsement request', subject: `Loss Payee endorsement request — Policy ${policyRef} — ${profile.legalName}`, body: endorsementBody },
      { id: 'insurer-topup', title: 'Sum insured / underinsurance top-up', subject: `Sum insured review — live stock ${formatLakhs(evaluation.stockValueLakhs)} — ${profile.shortName}`, body: topUpBody },
      { id: 'insurer-renewal', title: 'Renewal quote request', subject: `Renewal quote — Policy ${policyRef} — ${profile.shortName}`, body: renewalBody },
    ],
  };
}

/** Build the three Contact Desk tabs, pre-filled with the active SME's live figures. */
export function buildContactDesk(
  profile: Profile,
  analytics: ProfileAnalytics,
  evaluation: InsuranceEvaluation,
): Record<ContactChannel, ContactDeskView> {
  return {
    ca: buildCaView(profile, analytics),
    bank: buildBankView(profile, analytics, evaluation),
    insurer: buildInsurerView(profile, evaluation),
  };
}

export function contactChannelLabel(channel: ContactChannel): string {
  if (channel === 'ca') return 'Chartered Accountant';
  if (channel === 'bank') return 'Bank RM / BRE Partner';
  return 'Insurer';
}

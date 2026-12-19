import type {
  InsuranceAddon,
  InsuranceCoverType,
  InsuranceEvaluation,
  InsurancePolicy,
  InsuranceRequirement,
  Profile,
} from '../types';
import {
  COVER_TYPE_SHORT,
  computePlanPremium,
  type InsurancePlan,
} from '../data/insurance';
import {
  formatDate,
  formatLakhs,
  formatNumberIN,
  getDaysUntil,
  round2,
} from './format';
import { computeStockDP } from './stock';

const FIXED_ASSET_PATTERN =
  /plant|machinery|equipment|land|building|furniture|vehicle|fixed\s*asset|computer|tool|warehouse|cold[\s-]*chain/i;

export function computeFixedAssetsLakhs(profile: Profile): number {
  const fixed = profile.assetLiability
    .filter((item) => item.type === 'asset' && FIXED_ASSET_PATTERN.test(item.name))
    .reduce((total, item) => total + (Number(item.value) || 0), 0);
  return round2(fixed);
}

/** Required Bank Hypothecation Clause (Loss Payee) wording. */
export function buildHypothecationClauseText(args: {
  bankName: string;
  borrowerName: string;
  coverType: InsuranceCoverType;
  policyNumber?: string;
  addons?: InsuranceAddon[];
}): string {
  const bank = args.bankName.trim() || 'the lending bank';
  const borrower = args.borrowerName.trim().replace(/\.+$/, '') || 'the borrower';
  const cover = args.coverType === 'BSUS' ? 'Bharat Sookshma Udyam Suraksha (BSUS)' : 'Bharat Laghu Udyam Suraksha (BLUS)';
  const policyRef = args.policyNumber ? ` under Policy No. ${args.policyNumber}` : '';
  const addonText =
    args.addons && args.addons.length > 0
      ? ` Add-on covers required: ${args.addons.join(' and ')}.`
      : '';
  return `BANK HYPOTHECATION CLAUSE (LOSS PAYEE)\n\nThe policy${policyRef} is hypothecated to ${bank} in respect of the loan facility availed by ${borrower}. ${bank} shall be recorded as the sole Loss Payee to the extent of its outstanding dues. Any claim settlement, cancellation, endorsement, assignment or alteration of the policy shall be made only with the prior written consent of ${bank}. The insured shall not create any other charge, lien or assignment over the insured assets. The cover is issued under ${cover} and is subject to the insurer's policy wording.${addonText}`;
}

export function recommendedCoverFor(insurableAssetsLakhs: number): InsuranceCoverType {
  return insurableAssetsLakhs <= 500 ? 'BSUS' : 'BLUS';
}

export function recommendedCoverReason(insurableAssetsLakhs: number): string {
  if (insurableAssetsLakhs <= 500) {
    return `Insurable assets of ${formatLakhs(insurableAssetsLakhs)} are up to ₹5 Cr — Bharat Sookshma Udyam Suraksha (BSUS) applies.`;
  }
  if (insurableAssetsLakhs <= 5000) {
    return `Insurable assets of ${formatLakhs(insurableAssetsLakhs)} are between ₹5 Cr and ₹50 Cr — Bharat Laghu Udyam Suraksha (BLUS) applies.`;
  }
  return `Insurable assets of ${formatLakhs(insurableAssetsLakhs)} exceed ₹50 Cr — BLUS applies with mandatory custom risk inspection.`;
}

function normalizeName(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

/**
 * Evaluate the active insurance policy against the bank's requirement, the live
 * stock value from Stock & DP Builder, renewal timing, add-ons and the Bank
 * Hypothecation (Loss Payee) clause.
 */
export function evaluateInsurance(profile: Profile, now: Date = new Date()): InsuranceEvaluation {
  const stock = computeStockDP(profile.stockStatement, now);
  const stockValueLakhs = stock.totalStockValue;
  const fixedAssetsLakhs = computeFixedAssetsLakhs(profile);
  const insurableAssetsLakhs = round2(stockValueLakhs + fixedAssetsLakhs);
  const recommendedCoverType = recommendedCoverFor(insurableAssetsLakhs);
  const requirement = profile.insurance.requirement;
  const policy = profile.insurance.policy;
  const requiredClauseText = buildHypothecationClauseText({
    bankName: requirement.hypothecationBankName,
    borrowerName: profile.legalName,
    coverType: requirement.coverType,
    addons: requirement.addons,
  });

  if (!policy) {
    return {
      stockValueLakhs,
      fixedAssetsLakhs,
      insurableAssetsLakhs,
      recommendedCoverType,
      recommendedCoverReason: recommendedCoverReason(insurableAssetsLakhs),
      requirement,
      requiredClauseText,
      policyStatus: 'none',
      daysToRenewal: 0,
      renewalFlag: false,
      clauseStatus: 'missing',
      clauseMessage: `No active policy. ${requirement.hypothecationBankName} requires ${COVER_TYPE_SHORT[requirement.coverType]} with a Bank Hypothecation (Loss Payee) clause in its favour.`,
      coverageStatus: 'no_policy',
      shortfallPct: stockValueLakhs > 0 ? 100 : 0,
      shortfallLakhs: stockValueLakhs,
      bsusWaiverApplied: false,
      underinsuranceMessage: `No active policy on file — live stock value of ${formatLakhs(stockValueLakhs)} is uninsured.`,
      coverTypeMismatch: false,
      missingAddons: [...requirement.addons],
      requirementAligned: false,
    };
  }

  const daysToRenewal = getDaysUntil(policy.renewalDate, now);
  const policyStatus: InsuranceEvaluation['policyStatus'] =
    daysToRenewal < 0 ? 'expired' : daysToRenewal <= 30 ? 'renewal_due' : 'active';
  const renewalFlag = daysToRenewal <= 30;

  const bankMatches = normalizeName(policy.hypothecation.bankName) === normalizeName(requirement.hypothecationBankName);
  const coverTypeMismatch = policy.coverType !== requirement.coverType;
  let clauseStatus: InsuranceEvaluation['clauseStatus'];
  let clauseMessage: string;
  if (!policy.hypothecation.included) {
    clauseStatus = 'missing';
    clauseMessage = 'The uploaded policy does not include a Bank Hypothecation (Loss Payee) clause. Request an endorsement from the insurer.';
  } else if (!bankMatches) {
    clauseStatus = 'needs_update';
    clauseMessage = `Policy is hypothecated to ${policy.hypothecation.bankName}, but the bank requirement is ${requirement.hypothecationBankName}. Request a Loss Payee endorsement.`;
  } else if (coverTypeMismatch) {
    clauseStatus = 'needs_update';
    clauseMessage = `Policy is issued under ${COVER_TYPE_SHORT[policy.coverType]}, but the bank now requires ${COVER_TYPE_SHORT[requirement.coverType]}. Select a ${COVER_TYPE_SHORT[requirement.coverType]} plan or upload the updated policy.`;
  } else {
    clauseStatus = 'active';
    clauseMessage = `Bank Hypothecation (Loss Payee) clause active in favour of ${requirement.hypothecationBankName}.`;
  }

  let coverageStatus: InsuranceEvaluation['coverageStatus'];
  let shortfallPct = 0;
  let shortfallLakhs = 0;
  let bsusWaiverApplied = false;
  let underinsuranceMessage: string;
  if (stockValueLakhs <= 0) {
    coverageStatus = 'adequate';
    underinsuranceMessage = 'No live stock value to compare yet — add inventory in Stock & DP Builder for an automatic underinsurance check.';
  } else if (policy.sumInsuredLakhs >= stockValueLakhs) {
    coverageStatus = 'adequate';
    const coverRatio = (policy.sumInsuredLakhs / stockValueLakhs) * 100;
    underinsuranceMessage = `Sum insured of ${formatLakhs(policy.sumInsuredLakhs)} covers the live stock value of ${formatLakhs(stockValueLakhs)} (${formatNumberIN(coverRatio, 0)}% cover).`;
  } else {
    shortfallLakhs = round2(stockValueLakhs - policy.sumInsuredLakhs);
    shortfallPct = round2((shortfallLakhs / stockValueLakhs) * 100);
    const bsusWaiverAvailable = policy.coverType === 'BSUS' && requirement.coverType === 'BSUS';
    if (bsusWaiverAvailable && shortfallPct <= 15) {
      coverageStatus = 'minor_underinsurance';
      bsusWaiverApplied = true;
      underinsuranceMessage = `Minor underinsurance of ${formatNumberIN(shortfallPct, 1)}% (shortfall ${formatLakhs(shortfallLakhs)}) — within the BSUS 15% waiver, so no proportionate deduction applies. Top up to ${formatLakhs(stockValueLakhs)} at renewal.`;
    } else {
      coverageStatus = 'underinsured';
      underinsuranceMessage = `Underinsured by ${formatNumberIN(shortfallPct, 1)}% — sum insured of ${formatLakhs(policy.sumInsuredLakhs)} is below the live stock value of ${formatLakhs(stockValueLakhs)} by ${formatLakhs(shortfallLakhs)}.${bsusWaiverAvailable ? ' The shortfall exceeds the BSUS 15% minor-underinsurance waiver.' : ' BLUS does not provide the 15% minor-underinsurance waiver.'} Top up the sum insured.`;
    }
  }

  const missingAddons = requirement.addons.filter((addon) => !policy.addons.includes(addon));
  const requirementAligned = clauseStatus === 'active' && missingAddons.length === 0;

  return {
    stockValueLakhs,
    fixedAssetsLakhs,
    insurableAssetsLakhs,
    recommendedCoverType,
    recommendedCoverReason: recommendedCoverReason(insurableAssetsLakhs),
    requirement,
    requiredClauseText,
    policy,
    policyStatus,
    daysToRenewal,
    renewalFlag,
    clauseStatus,
    clauseMessage,
    coverageStatus,
    shortfallPct,
    shortfallLakhs,
    bsusWaiverApplied,
    underinsuranceMessage,
    coverTypeMismatch,
    missingAddons,
    requirementAligned,
  };
}

export interface InsuranceSummary {
  label: string;
  tone: 'emerald' | 'amber' | 'red' | 'slate';
  detail: string;
  needsAction: boolean;
}

export function getInsuranceSummary(evaluation: InsuranceEvaluation): InsuranceSummary {
  const { requirement, policy } = evaluation;
  if (!policy) {
    return {
      label: 'No active policy',
      tone: 'amber',
      detail: `Bank requires ${COVER_TYPE_SHORT[requirement.coverType]} with Loss Payee clause in favour of ${requirement.hypothecationBankName}.`,
      needsAction: true,
    };
  }
  if (evaluation.coverageStatus === 'underinsured') {
    return {
      label: 'Underinsured',
      tone: 'red',
      detail: evaluation.underinsuranceMessage,
      needsAction: true,
    };
  }
  if (evaluation.clauseStatus !== 'active') {
    return {
      label: evaluation.clauseStatus === 'missing' ? 'Clause missing' : 'Clause update needed',
      tone: 'red',
      detail: evaluation.clauseMessage,
      needsAction: true,
    };
  }
  if (evaluation.policyStatus === 'expired') {
    return {
      label: 'Policy expired',
      tone: 'red',
      detail: `Policy renewal date was ${formatDate(policy.renewalDate)}. Renew immediately to keep the bank clause active.`,
      needsAction: true,
    };
  }
  if (evaluation.policyStatus === 'renewal_due') {
    return {
      label: 'Renewal due',
      tone: 'amber',
      detail: `Policy renews on ${formatDate(policy.renewalDate)} (${evaluation.daysToRenewal} day${evaluation.daysToRenewal === 1 ? '' : 's'} left).`,
      needsAction: true,
    };
  }
  if (evaluation.coverageStatus === 'minor_underinsurance') {
    return {
      label: 'Minor underinsurance · BSUS waiver',
      tone: 'amber',
      detail: evaluation.underinsuranceMessage,
      needsAction: false,
    };
  }
  if (evaluation.missingAddons.length > 0) {
    return {
      label: 'Add-ons pending',
      tone: 'amber',
      detail: `Missing required add-on${evaluation.missingAddons.length === 1 ? '' : 's'}: ${evaluation.missingAddons.join(', ')}.`,
      needsAction: true,
    };
  }
  return {
    label: 'Active & aligned',
    tone: 'emerald',
    detail: `${COVER_TYPE_SHORT[policy.coverType]} active · Loss Payee: ${requirement.hypothecationBankName} · renews ${formatDate(policy.renewalDate)}.`,
    needsAction: false,
  };
}

export function getPolicyStatusLabel(policyStatus: InsuranceEvaluation['policyStatus']): string {
  if (policyStatus === 'active') return 'Active';
  if (policyStatus === 'renewal_due') return 'Renewal due';
  if (policyStatus === 'expired') return 'Expired';
  return 'No policy';
}

export function buildPolicyFromPlan(args: {
  plan: InsurancePlan;
  sumInsuredLakhs: number;
  requirement: InsuranceRequirement;
  borrowerName: string;
  now: Date;
  policyNumber: string;
  startDate?: Date;
}): InsurancePolicy {
  const { plan, requirement, borrowerName, now, policyNumber } = args;
  const start = args.startDate ?? now;
  const renewal = new Date(start);
  renewal.setFullYear(renewal.getFullYear() + 1);
  const premium = computePlanPremium(plan, args.sumInsuredLakhs);
  return {
    id: `pol_${plan.id}_${now.getTime().toString(36)}`,
    source: 'marketplace',
    planId: plan.id,
    planName: plan.planName,
    insurerName: plan.insurerName,
    insurerShort: plan.insurerShort,
    insurerCategory: plan.insurerCategory,
    coverType: plan.coverType,
    policyNumber,
    sumInsuredLakhs: round2(args.sumInsuredLakhs),
    annualPremiumRupees: premium,
    addons: [...plan.addons],
    startDate: start.toISOString(),
    renewalDate: renewal.toISOString(),
    activatedAt: now.toISOString(),
    verificationHash: '',
    hypothecation: {
      included: true,
      bankName: requirement.hypothecationBankName,
      lossPayee: requirement.hypothecationBankName,
      text: buildHypothecationClauseText({
        bankName: requirement.hypothecationBankName,
        borrowerName,
        coverType: plan.coverType,
        policyNumber,
        addons: plan.addons,
      }),
    },
  };
}

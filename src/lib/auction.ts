import type { AnonymizedAuctionMetrics, LenderBid, Profile, ProfileAnalytics } from '../types';
import { evaluateCashBridge } from './cashBridge';
import { computeWorkingCapital, resolveCmaState } from './cma';
import { randomHex } from './crypto';
import { round2 } from './format';
import { computeStockDP } from './stock';

export const AUCTION_INSURANCE_COVERS = ['BSUS', 'BLUS', 'Burglary'] as const;

export const AUCTION_FACILITY_TYPES = [
  'Cash Credit / OD',
  'Term Loan',
  'Working Capital + Term Loan',
] as const;

/** Generate an anonymized auction code such as SME-IND-7F3A. */
export function generateAnonymousCode(): string {
  return `SME-IND-${randomHex(2).toUpperCase()}`;
}

/** Build the zero-PII anonymized credit teaser metrics from live locker data. */
export function buildAnonymizedAuctionMetrics(
  profile: Profile,
  analytics: ProfileAnalytics,
  latestChainHash: string,
  now: Date,
): AnonymizedAuctionMetrics {
  const cmaState = resolveCmaState(profile, now);
  const workingCapital = computeWorkingCapital(profile, cmaState, now);
  const stockDP = computeStockDP(profile.stockStatement, now);
  const totalAssets = round2(
    profile.assetLiability
      .filter((item) => item.type === 'asset')
      .reduce((total, item) => total + (Number(item.value) || 0), 0),
  );
  const collateralValueLakhs =
    totalAssets > 0 ? totalAssets : round2(stockDP.totalStockValue + stockDP.eligibleReceivables);
  const cashBridge = evaluateCashBridge(profile);
  const caUdinCount =
    (profile.caCertification ? 1 : 0) +
    profile.caBankCertificates.length +
    (profile.cma?.certified ? 1 : 0);
  const nayakLimitLakhs = workingCapital.nayak.bankWorkingCapitalLakhs;

  return {
    readiness_score: analytics.score.total,
    annual_gst_turnover_lakhs: round2(analytics.metrics.gstTurnover),
    nayak_limit_lakhs: nayakLimitLakhs,
    collateral_value_lakhs: collateralValueLakhs,
    gov_verified_docs_count: profile.docs.filter((doc) => doc.govVerified).length,
    ca_udin_count: caUdinCount,
    cheque_bounces: profile.financials.chequeBounces,
    cash_compliance_clean: cashBridge.compliance.flags.length === 0,
    latest_chain_hash: latestChainHash || 'GENESIS',
    nayak_eligible: nayakLimitLakhs > 0 && nayakLimitLakhs <= 500,
  };
}

/** Effective All-In Year-1 Cost % = ROI % + Processing Fee %. */
export function effectiveAllInCostPct(bid: Pick<LenderBid, 'roiPct' | 'processingFeePct'>): number {
  return round2((Number(bid.roiPct) || 0) + (Number(bid.processingFeePct) || 0));
}

/** Encode required insurance cover + banker remarks into the lender_bids.notes column. */
export function encodeBidNotes(insuranceCover: string, remarks: string): string {
  const cover = insuranceCover.trim() || 'BSUS';
  const cleanRemarks = remarks.trim();
  return cleanRemarks ? `[Insurance Cover: ${cover}]\n${cleanRemarks}` : `[Insurance Cover: ${cover}]`;
}

/** Decode lender_bids.notes back into structured insurance cover + remarks. */
export function decodeBidNotes(notes: string | null | undefined): { insuranceCover: string; remarks: string } {
  const raw = (notes ?? '').trim();
  const match = raw.match(/^\[Insurance Cover:\s*([^\]]+)\]\s*/i);
  if (match) {
    return {
      insuranceCover: match[1].trim(),
      remarks: raw.slice(match[0].length).trim(),
    };
  }
  return { insuranceCover: 'BSUS', remarks: raw };
}

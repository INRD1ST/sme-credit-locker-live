import type { CmaStage, CmaState, CmaYearSnapshot, Profile } from '../types';
import { round2 } from './format';
import { computeStockDP } from './stock';

export interface CmaYearLabels {
  lastAudited: string;
  currentProvisional: string;
  nextProjected: string;
}

export function getCmaYearLabels(now: Date): CmaYearLabels {
  const startYear = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  const fmt = (year: number) => `FY ${year}-${String((year + 1) % 100).padStart(2, '0')}`;
  return {
    lastAudited: fmt(startYear - 1),
    currentProvisional: fmt(startYear),
    nextProjected: fmt(startYear + 1),
  };
}

function sumSeries(values: number[] | undefined): number {
  return round2((values ?? []).reduce((total, value) => total + (Number.isFinite(value) ? value : 0), 0));
}

function safeRatio(numerator: number, denominator: number, nilValue = 0): number {
  if (denominator <= 0) return numerator > 0 ? nilValue : 0;
  return round2(numerator / denominator);
}

/** Derive an editable 3-year CMA starting point from the locker's live financials. */
export function buildDefaultCmaState(profile: Profile, now: Date): CmaState {
  const labels = getCmaYearLabels(now);
  const fin = profile.financials;
  const bsRevenue = sumSeries(fin.monthlyBsRevenue);
  const gstTurnover = sumSeries(fin.monthlyGstr3b);
  const itr = profile.itrJson;

  const salesLast = round2(bsRevenue > 0 ? bsRevenue : itr ? itr.grossTurnover : gstTurnover);
  const ebitdaLast = round2(
    bsRevenue > 0 ? bsRevenue - fin.operatingExpenses : itr ? itr.netProfit + itr.taxPaid : 0,
  );
  const netProfitLast = round2(itr ? itr.netProfit : Math.max(0, ebitdaLast * 0.74));
  const netWorthLast = round2(fin.netWorth);
  const currentRatioLast = safeRatio(fin.currentAssets, fin.currentLiabilities, 99);
  const tolTnwLast =
    netWorthLast > 0 ? round2((fin.totalDebt + fin.currentLiabilities) / netWorthLast) : 0;

  const salesCurrent = round2(salesLast > 0 ? salesLast * 1.08 : 0);
  const ebitdaCurrent = round2(ebitdaLast > 0 ? ebitdaLast * 1.1 : ebitdaLast);
  const netProfitCurrent = round2(netProfitLast > 0 ? netProfitLast * 1.1 : netProfitLast);
  const netWorthCurrent = round2(netWorthLast + netProfitCurrent * 0.5);
  const currentRatioCurrent = currentRatioLast > 0 ? round2(currentRatioLast * 1.02) : 0;
  const tolTnwCurrent = tolTnwLast > 0 ? round2(Math.max(0.1, tolTnwLast * 0.92)) : 0;

  const salesNext = round2(salesCurrent > 0 ? salesCurrent * 1.12 : 0);
  const ebitdaNext = round2(ebitdaCurrent > 0 ? ebitdaCurrent * 1.15 : ebitdaCurrent);
  const netProfitNext = round2(netProfitCurrent > 0 ? netProfitCurrent * 1.15 : netProfitCurrent);
  const netWorthNext = round2(netWorthCurrent + netProfitNext * 0.6);
  const currentRatioNext = currentRatioCurrent > 0 ? round2(currentRatioCurrent * 1.03) : 0;
  const tolTnwNext = tolTnwCurrent > 0 ? round2(Math.max(0.1, tolTnwCurrent * 0.88)) : 0;

  return {
    snapshots: [
      {
        stage: 'last_audited',
        yearLabel: labels.lastAudited,
        salesLakhs: salesLast,
        ebitdaLakhs: ebitdaLast,
        netProfitLakhs: netProfitLast,
        netWorthLakhs: netWorthLast,
        currentRatio: currentRatioLast,
        tolTnw: tolTnwLast,
      },
      {
        stage: 'current_provisional',
        yearLabel: labels.currentProvisional,
        salesLakhs: salesCurrent,
        ebitdaLakhs: ebitdaCurrent,
        netProfitLakhs: netProfitCurrent,
        netWorthLakhs: netWorthCurrent,
        currentRatio: currentRatioCurrent,
        tolTnw: tolTnwCurrent,
      },
      {
        stage: 'next_projected',
        yearLabel: labels.nextProjected,
        salesLakhs: salesNext,
        ebitdaLakhs: ebitdaNext,
        netProfitLakhs: netProfitNext,
        netWorthLakhs: netWorthNext,
        currentRatio: currentRatioNext,
        tolTnw: tolTnwNext,
      },
    ],
    updatedAt: now.toISOString(),
    updatedBy: 'Auto-derived from locker financials',
  };
}

const STAGES: CmaStage[] = ['last_audited', 'current_provisional', 'next_projected'];

/** Return the saved CMA state or derive defaults, filling any missing fields from live financials. */
export function resolveCmaState(profile: Profile, now: Date): CmaState {
  const defaults = buildDefaultCmaState(profile, now);
  const saved = profile.cma;
  if (!saved || !Array.isArray(saved.snapshots) || saved.snapshots.length !== 3) return defaults;
  const snapshots = STAGES.map((stage, index) => {
    const fallback = defaults.snapshots[index];
    const candidate = saved.snapshots[index] as Partial<CmaYearSnapshot> | undefined;
    const pickNumber = (value: unknown, fallbackValue: number): number => {
      const numeric = Number(value);
      return Number.isFinite(numeric) ? round2(numeric) : fallbackValue;
    };
    return {
      stage,
      yearLabel:
        typeof candidate?.yearLabel === 'string' && candidate.yearLabel.trim()
          ? candidate.yearLabel
          : fallback.yearLabel,
      salesLakhs: pickNumber(candidate?.salesLakhs, fallback.salesLakhs),
      ebitdaLakhs: pickNumber(candidate?.ebitdaLakhs, fallback.ebitdaLakhs),
      netProfitLakhs: pickNumber(candidate?.netProfitLakhs, fallback.netProfitLakhs),
      netWorthLakhs: pickNumber(candidate?.netWorthLakhs, fallback.netWorthLakhs),
      currentRatio: pickNumber(candidate?.currentRatio, fallback.currentRatio),
      tolTnw: pickNumber(candidate?.tolTnw, fallback.tolTnw),
    } satisfies CmaYearSnapshot;
  }) as [CmaYearSnapshot, CmaYearSnapshot, CmaYearSnapshot];
  return {
    snapshots,
    certified: saved.certified,
    updatedAt: saved.updatedAt ?? defaults.updatedAt,
    updatedBy: saved.updatedBy ?? defaults.updatedBy,
  };
}

export interface NayakResult {
  projectedTurnoverLakhs: number;
  bankWorkingCapitalLakhs: number;
  borrowerMarginLakhs: number;
  totalRequirementLakhs: number;
  applicable: boolean;
  note: string;
}

export interface TandonResult {
  currentAssetsLakhs: number;
  otherCurrentLiabilitiesLakhs: number;
  mpbfLakhs: number;
  note: string;
}

export interface WorkingCapitalAnalysis {
  projectedTurnoverLakhs: number;
  liveStockLakhs: number;
  liveReceivablesLakhs: number;
  livePayablesLakhs: number;
  drawingPowerLakhs: number;
  nayak: NayakResult;
  tandon: TandonResult;
  indicativeLimitLakhs: number;
}

/**
 * Compute working capital limits from live revenue, stock, receivables and payables:
 * - Nayak Committee Turnover Method: 20% of projected turnover as bank WC, 5% borrower margin.
 * - Tandon / MPBF Method II: 0.75 × Current Assets − Other Current Liabilities.
 */
export function computeWorkingCapital(profile: Profile, cma: CmaState, now: Date): WorkingCapitalAnalysis {
  const stockDP = computeStockDP(profile.stockStatement, now);
  const liveStockLakhs = round2(stockDP.totalStockValue);
  const liveReceivablesLakhs = round2(profile.stockStatement.eligibleReceivables);
  const livePayablesLakhs = round2(profile.stockStatement.unpaidCreditors);
  const fin = profile.financials;

  const nextSales = cma.snapshots[2]?.salesLakhs ?? 0;
  const currentSales = cma.snapshots[1]?.salesLakhs ?? 0;
  const fallbackSales =
    sumSeries(fin.monthlyGstr3b) > 0 ? sumSeries(fin.monthlyGstr3b) : sumSeries(fin.monthlyBsRevenue);
  const projectedTurnoverLakhs = round2(
    nextSales > 0 ? nextSales : currentSales > 0 ? currentSales : fallbackSales,
  );

  const bankWorkingCapitalLakhs = round2(projectedTurnoverLakhs * 0.2);
  const borrowerMarginLakhs = round2(projectedTurnoverLakhs * 0.05);
  const totalRequirementLakhs = round2(projectedTurnoverLakhs * 0.25);
  const nayakApplicable = bankWorkingCapitalLakhs > 0 && bankWorkingCapitalLakhs <= 500;
  const nayak: NayakResult = {
    projectedTurnoverLakhs,
    bankWorkingCapitalLakhs,
    borrowerMarginLakhs,
    totalRequirementLakhs,
    applicable: nayakApplicable,
    note:
      bankWorkingCapitalLakhs <= 0
        ? 'Enter projected sales in the Next Projected FY column to compute the Nayak limit.'
        : nayakApplicable
          ? 'Nayak Committee Turnover Method applies to MSE working capital limits up to ₹5 Cr (turnover up to ₹25 Cr).'
          : 'Computed bank WC exceeds ₹5 Cr — Nayak Turnover Method is normally used for MSE limits up to ₹5 Cr; use Tandon MPBF / cash-flow assessment.',
  };

  const currentAssetsLakhs = round2(
    fin.currentAssets > 0 ? fin.currentAssets : liveStockLakhs + liveReceivablesLakhs,
  );
  const otherCurrentLiabilitiesLakhs = round2(
    fin.currentLiabilities > 0 ? fin.currentLiabilities : livePayablesLakhs,
  );
  const mpbfLakhs = Math.max(0, round2(0.75 * currentAssetsLakhs - otherCurrentLiabilitiesLakhs));
  const tandon: TandonResult = {
    currentAssetsLakhs,
    otherCurrentLiabilitiesLakhs,
    mpbfLakhs,
    note:
      'Tandon / MPBF Method II: Maximum Permissible Bank Finance = 0.75 × Current Assets − Other Current Liabilities (excluding bank WC finance).',
  };

  const positiveLimits = [bankWorkingCapitalLakhs, mpbfLakhs].filter((value) => value > 0);
  const indicativeLimitLakhs = positiveLimits.length > 0 ? round2(Math.min(...positiveLimits)) : 0;

  return {
    projectedTurnoverLakhs,
    liveStockLakhs,
    liveReceivablesLakhs,
    livePayablesLakhs,
    drawingPowerLakhs: round2(stockDP.finalDrawingPower),
    nayak,
    tandon,
    indicativeLimitLakhs,
  };
}

import type {
  CashBridgeBuckets,
  CashBridgeState,
  CashComplianceEntry,
  CashComplianceEvaluation,
  CashComplianceFlag,
  CashComplianceRule,
  CashEntryType,
  Financials,
  Profile,
} from '../types';
import { formatLakhs, formatNumberIN, round2 } from './format';

export const DEFAULT_LENDER_HAIRCUT_PCT = 25;
export const MIN_LENDER_HAIRCUT_PCT = 0;
export const MAX_LENDER_HAIRCUT_PCT = 50;
export const RESIDUAL_MISMATCH_THRESHOLD_PCT = 12;

export const CASH_RULE_SHORT_LABEL: Record<CashComplianceRule, string> = {
  sec_186: 'Sec 186',
  sec_36_4: 'Sec 36(4)',
  sec_185: 'Sec 185',
  sec_188: 'Sec 188',
};

export const CASH_BRIDGE_BUCKET_KEYS: Array<keyof CashBridgeBuckets> = [
  'cashBookSales',
  'creditSales',
  'unlinkedBank',
  'contraOffsets',
];

export interface CashBridgeBucketDefinition {
  key: keyof CashBridgeBuckets;
  label: string;
  shortLabel: string;
  description: string;
  color: string;
}

export const CASH_BRIDGE_BUCKET_DEFINITIONS: CashBridgeBucketDefinition[] = [
  {
    key: 'cashBookSales',
    label: 'Cash Book Sales (Counter Cash & Direct Cash Expenses)',
    shortLabel: 'Cash Book Sales',
    description:
      'Cash turnover recorded in GST/books used directly for local labour, petty expenses, or held as cash-in-hand without hitting the bank.',
    color: '#0E9F6E',
  },
  {
    key: 'creditSales',
    label: 'Credit Sales / Pending Debtors (Receivables)',
    shortLabel: 'Credit Sales / Debtors',
    description:
      'Billed in GST on 30–90 day credit terms, not yet collected in the bank.',
    color: '#1E3B61',
  },
  {
    key: 'unlinkedBank',
    label: 'Unlinked Bank / UPI QR / Net Gateway Settlements',
    shortLabel: 'Unlinked Bank / UPI',
    description:
      'Collections routed to secondary accounts or settled net of MDR/platform fees/TDS.',
    color: '#7C3AED',
  },
  {
    key: 'contraOffsets',
    label: 'Contra / Direct Party Offsets',
    shortLabel: 'Contra / Party Offsets',
    description:
      'Mutual buyer–supplier set-offs settled without bank movement.',
    color: '#D97706',
  },
];

export interface CashEntryTypeDefinition {
  type: CashEntryType;
  label: string;
  rule: CashComplianceRule;
  section: string;
  legacySection: string;
  consequence: string;
  title: string;
  thresholdRupees: number;
  comparator: 'gte' | 'gt';
  thresholdLabel: string;
  sampleAmountRupees: number;
  sampleParty: string;
  sampleNote: string;
}

export const CASH_ENTRY_TYPE_DEFINITIONS: CashEntryTypeDefinition[] = [
  {
    type: 'cash_receipt',
    label: 'Cash receipt (sales / other receipt)',
    rule: 'sec_186',
    section: 'Sec 186 (Income-tax Act, 2025)',
    legacySection: 'old Sec 269ST',
    consequence: '100% penalty u/s 451',
    title: 'Cash receipt ≥ ₹2,00,000 — Sec 186 (old 269ST)',
    thresholdRupees: 200000,
    comparator: 'gte',
    thresholdLabel: '₹2,00,000 per person/day, single transaction or one event',
    sampleAmountRupees: 250000,
    sampleParty: 'Shree Traders (counter cash sale)',
    sampleNote: 'Single cash sale invoice settled in counter cash',
  },
  {
    type: 'cash_expense',
    label: 'Cash business expense',
    rule: 'sec_36_4',
    section: 'Sec 36(4) / 36(6) (Income-tax Act, 2025)',
    legacySection: 'old Sec 40A(3)',
    consequence: '100% expense disallowance',
    title: 'Cash business expense > ₹10,000/day/person — Sec 36(4)/36(6) (old 40A(3))',
    thresholdRupees: 10000,
    comparator: 'gt',
    thresholdLabel: '₹10,000 per day/person (₹35,000 for goods-carriage transporters)',
    sampleAmountRupees: 18000,
    sampleParty: 'Local labour & petty repairs',
    sampleNote: 'Daily cash labour and miscellaneous site expense',
  },
  {
    type: 'cash_expense_transport',
    label: 'Cash business expense — goods-carriage transporter',
    rule: 'sec_36_4',
    section: 'Sec 36(4) / 36(6) (Income-tax Act, 2025)',
    legacySection: 'old Sec 40A(3)',
    consequence: '100% expense disallowance',
    title: 'Cash business expense > ₹35,000/day/person (goods-carriage transporter) — Sec 36(4)/36(6) (old 40A(3))',
    thresholdRupees: 35000,
    comparator: 'gt',
    thresholdLabel: '₹35,000 per day/person for goods-carriage transporters',
    sampleAmountRupees: 42000,
    sampleParty: 'Highway diesel & driver cash allowance',
    sampleNote: 'Goods-carriage transport operating expense paid in cash',
  },
  {
    type: 'cash_loan_deposit_accepted',
    label: 'Cash loan / deposit / property advance accepted',
    rule: 'sec_185',
    section: 'Sec 185 (Income-tax Act, 2025)',
    legacySection: 'old Sec 269SS',
    consequence: '100% penalty u/s 450',
    title: 'Cash loan / deposit / property advance accepted ≥ ₹20,000 — Sec 185 (old 269SS)',
    thresholdRupees: 20000,
    comparator: 'gte',
    thresholdLabel: '₹20,000 per person/day for loan, deposit or property advance accepted',
    sampleAmountRupees: 50000,
    sampleParty: 'Promoter / director current account',
    sampleNote: 'Unsecured cash advance received from promoter',
  },
  {
    type: 'cash_loan_deposit_repaid',
    label: 'Cash loan / deposit / property advance repaid',
    rule: 'sec_188',
    section: 'Sec 188 (Income-tax Act, 2025)',
    legacySection: 'old Sec 269T',
    consequence: '100% penalty u/s 453',
    title: 'Cash loan / deposit / property advance repaid ≥ ₹20,000 — Sec 188 (old 269T)',
    thresholdRupees: 20000,
    comparator: 'gte',
    thresholdLabel: '₹20,000 per person/day for loan, deposit or property advance repaid',
    sampleAmountRupees: 30000,
    sampleParty: 'Supplier advance refund',
    sampleNote: 'Cash repayment of trade advance',
  },
];

export function getCashEntryTypeDefinition(type: CashEntryType): CashEntryTypeDefinition {
  return CASH_ENTRY_TYPE_DEFINITIONS.find((item) => item.type === type) ?? CASH_ENTRY_TYPE_DEFINITIONS[0];
}

export function createDefaultCashBridgeState(): CashBridgeState {
  return {
    buckets: {
      cashBookSales: 0,
      creditSales: 0,
      unlinkedBank: 0,
      contraOffsets: 0,
    },
    lenderHaircutPct: DEFAULT_LENDER_HAIRCUT_PCT,
    caAttested: false,
    entries: [],
  };
}

function safeAmount(value: unknown): number {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? round2(number) : 0;
}

function sumBuckets(buckets: CashBridgeBuckets): number {
  return round2(
    safeAmount(buckets.cashBookSales) +
      safeAmount(buckets.creditSales) +
      safeAmount(buckets.unlinkedBank) +
      safeAmount(buckets.contraOffsets),
  );
}

export function evaluateCashCompliance(entries: CashComplianceEntry[] | undefined): CashComplianceEvaluation {
  const list = (entries ?? []).filter((entry) => entry && Number.isFinite(Number(entry.amountRupees)) && Number(entry.amountRupees) > 0);
  const groupTotals = new Map<string, number>();
  list.forEach((entry) => {
    const key = `${entry.type}|${entry.party.trim().toLowerCase()}|${entry.date}`;
    groupTotals.set(key, round2((groupTotals.get(key) ?? 0) + Number(entry.amountRupees)));
  });

  const flags: CashComplianceFlag[] = [];
  list.forEach((entry) => {
    const definition = getCashEntryTypeDefinition(entry.type);
    const amount = round2(Number(entry.amountRupees));
    const key = `${entry.type}|${entry.party.trim().toLowerCase()}|${entry.date}`;
    const groupTotal = round2(groupTotals.get(key) ?? amount);
    const individuallyBreaches =
      definition.comparator === 'gte' ? amount >= definition.thresholdRupees : amount > definition.thresholdRupees;
    const groupBreaches =
      definition.comparator === 'gte' ? groupTotal >= definition.thresholdRupees : groupTotal > definition.thresholdRupees;
    if (!individuallyBreaches && !groupBreaches) return;
    const aggregateNote =
      groupTotal > amount
        ? ` Aggregate cash for ${entry.party || 'this party'} on ${entry.date} is ${formatLakhs(groupTotal / 100000)}.`
        : '';
    flags.push({
      entryId: entry.id,
      rule: definition.rule,
      section: definition.section,
      legacySection: definition.legacySection,
      consequence: definition.consequence,
      title: definition.title,
      entryType: entry.type,
      date: entry.date,
      party: entry.party || 'Unnamed party',
      amountRupees: amount,
      thresholdRupees: definition.thresholdRupees,
      groupTotalRupees: groupTotal > amount ? groupTotal : undefined,
      detail: `${definition.label} of ₹${formatNumberIN(amount, 0)} on ${entry.date} for ${entry.party || 'unnamed party'} breaches the ${definition.thresholdLabel}.${aggregateNote} Consequence: ${definition.consequence}.`,
    });
  });

  const countsByRule: Record<CashComplianceRule, number> = {
    sec_186: 0,
    sec_36_4: 0,
    sec_185: 0,
    sec_188: 0,
  };
  flags.forEach((flag) => {
    countsByRule[flag.rule] += 1;
  });
  const totalFlaggedRupees = round2(flags.reduce((total, flag) => total + flag.amountRupees, 0));
  return {
    flags,
    totalFlaggedRupees,
    penaltyExposureRupees: totalFlaggedRupees,
    status: flags.length > 0 ? 'breach' : 'clear',
    countsByRule,
  };
}

export interface CashBridgeEvaluation {
  buckets: CashBridgeBuckets;
  gstTurnoverLakhs: number;
  bookRevenueLakhs: number;
  annualBankCreditsLakhs: number;
  rawGapLakhs: number;
  rawGapPct: number;
  explainedBridgeLakhs: number;
  residualUnexplainedLakhs: number;
  residualUnexplainedPct: number;
  bridgeCoveragePct: number;
  trueMismatchFlag: boolean;
  caAttested: boolean;
  caAttestedAt?: string;
  caAttestedBy?: string;
  lenderHaircutPct: number;
  acceptedCashTurnoverLakhs: number;
  unacceptedCashTurnoverLakhs: number;
  underwritingGstTurnoverLakhs: number;
  underwritingBookRevenueLakhs: number;
  effectiveBankCreditsLakhs: number;
  conservativeTurnoverLakhs: number;
  underwritingVariancePct: number;
  cashBookFile?: CashBridgeState['cashBookFile'];
  compliance: CashComplianceEvaluation;
}

function sumSeries(values: number[] | undefined): number {
  return round2((values ?? []).reduce((total, value) => total + (Number.isFinite(value) ? value : 0), 0));
}

/** Evaluate the bridge from raw financials + bridge state (used by analytics and previews). */
export function evaluateCashBridgeFor(
  financials: Financials,
  cashBridge?: CashBridgeState,
): CashBridgeEvaluation {
  const fin = financials;
  const state = cashBridge ?? createDefaultCashBridgeState();
  const buckets: CashBridgeBuckets = {
    cashBookSales: safeAmount(state.buckets?.cashBookSales),
    creditSales: safeAmount(state.buckets?.creditSales),
    unlinkedBank: safeAmount(state.buckets?.unlinkedBank),
    contraOffsets: safeAmount(state.buckets?.contraOffsets),
  };
  const gstTurnoverLakhs = sumSeries(fin.monthlyGstr3b);
  const bookRevenueLakhs = sumSeries(fin.monthlyBsRevenue);
  const annualBankCreditsLakhs = sumSeries(fin.monthlyBankCredits);
  const rawGapLakhs = round2(Math.abs(gstTurnoverLakhs - annualBankCreditsLakhs));
  const rawGapPct =
    gstTurnoverLakhs > 0 ? round2((rawGapLakhs / gstTurnoverLakhs) * 100) : annualBankCreditsLakhs > 0 ? 100 : 0;
  const explainedBridgeLakhs = sumBuckets(buckets);
  const residualUnexplainedLakhs = round2(Math.max(0, rawGapLakhs - explainedBridgeLakhs));
  const residualUnexplainedPct =
    gstTurnoverLakhs > 0
      ? round2((residualUnexplainedLakhs / gstTurnoverLakhs) * 100)
      : annualBankCreditsLakhs > 0
        ? 100
        : 0;
  const bridgeCoveragePct = rawGapLakhs > 0 ? Math.min(100, round2((explainedBridgeLakhs / rawGapLakhs) * 100)) : 0;
  const trueMismatchFlag = residualUnexplainedPct > RESIDUAL_MISMATCH_THRESHOLD_PCT;

  const haircutRaw = Number(state.lenderHaircutPct);
  const lenderHaircutPct = Number.isFinite(haircutRaw)
    ? Math.min(MAX_LENDER_HAIRCUT_PCT, Math.max(MIN_LENDER_HAIRCUT_PCT, round2(haircutRaw)))
    : DEFAULT_LENDER_HAIRCUT_PCT;
  const caAttested = Boolean(state.caAttested);
  const acceptedCashTurnoverLakhs = caAttested
    ? round2(buckets.cashBookSales * (1 - lenderHaircutPct / 100))
    : 0;
  const unacceptedCashTurnoverLakhs = round2(Math.max(0, buckets.cashBookSales - acceptedCashTurnoverLakhs));
  const underwritingGstTurnoverLakhs = round2(Math.max(0, gstTurnoverLakhs - unacceptedCashTurnoverLakhs));
  const underwritingBookRevenueLakhs = round2(Math.max(0, bookRevenueLakhs - unacceptedCashTurnoverLakhs));
  const effectiveBankCreditsLakhs = round2(annualBankCreditsLakhs + acceptedCashTurnoverLakhs);
  const conservativeTurnoverLakhs = round2(
    Math.max(0, Math.min(underwritingGstTurnoverLakhs, effectiveBankCreditsLakhs, underwritingBookRevenueLakhs)),
  );
  const underwritingVariancePct =
    gstTurnoverLakhs > 0
      ? round2(((residualUnexplainedLakhs + unacceptedCashTurnoverLakhs) / gstTurnoverLakhs) * 100)
      : effectiveBankCreditsLakhs > 0
        ? 100
        : 0;
  const compliance = evaluateCashCompliance(state.entries);

  return {
    buckets,
    gstTurnoverLakhs,
    bookRevenueLakhs,
    annualBankCreditsLakhs,
    rawGapLakhs,
    rawGapPct,
    explainedBridgeLakhs,
    residualUnexplainedLakhs,
    residualUnexplainedPct,
    bridgeCoveragePct,
    trueMismatchFlag,
    caAttested,
    caAttestedAt: state.caAttestedAt,
    caAttestedBy: state.caAttestedBy,
    lenderHaircutPct,
    acceptedCashTurnoverLakhs,
    unacceptedCashTurnoverLakhs,
    underwritingGstTurnoverLakhs,
    underwritingBookRevenueLakhs,
    effectiveBankCreditsLakhs,
    conservativeTurnoverLakhs,
    underwritingVariancePct,
    cashBookFile: state.cashBookFile,
    compliance,
  };
}

/** Evaluate the Cash & Non-Bank Reconciliation Bridge and statutory cash compliance for a profile. */
export function evaluateCashBridge(profile: Profile): CashBridgeEvaluation {
  return evaluateCashBridgeFor(profile.financials, profile.cashBridge);
}

/** Compact text summary of statutory flags for AI context / cards. */
export function summarizeCashCompliance(compliance: CashComplianceEvaluation): string {
  if (compliance.flags.length === 0) return 'No statutory cash transaction breaches detected.';
  return compliance.flags
    .map(
      (flag) =>
        `${flag.section} (${flag.legacySection}) — ${flag.party} on ${flag.date}: ₹${formatNumberIN(flag.amountRupees, 0)} (${flag.consequence})`,
    )
    .join('; ');
}

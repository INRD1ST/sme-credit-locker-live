import type { Financials, ItrJsonSummary, Profile } from '../types';
import { computeFinancialMetrics } from './finance';
import { formatLakhs, getPeriodLabels, round2 } from './format';

export interface ParsedItrResult {
  assessmentYear: string;
  pan: string;
  taxpayerName: string;
  form: string;
  filedDate?: string;
  unit: string;
  grossTurnoverLakhs: number;
  netProfitLakhs: number;
  taxPaidLakhs: number;
  warnings: string[];
}

function normalizeKey(key: string): string {
  return key.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Depth-first search for the first matching key in an ITR JSON tree. */
function findValue(
  node: unknown,
  aliases: string[],
  depth = 0,
  seen = new Set<string>(),
): unknown {
  if (depth > 7 || node === null || node === undefined) return undefined;
  if (Array.isArray(node)) {
    for (const item of node.slice(0, 20)) {
      const found = findValue(item, aliases, depth + 1, seen);
      if (found !== undefined) return found;
    }
    return undefined;
  }
  if (!isRecord(node)) return undefined;
  for (const [key, value] of Object.entries(node)) {
    if (seen.has(key)) continue;
    seen.add(key);
    if (aliases.includes(normalizeKey(key)) && (typeof value !== 'object' || value === null)) {
      return value;
    }
  }
  for (const value of Object.values(node)) {
    if (isRecord(value) || Array.isArray(value)) {
      const found = findValue(value, aliases, depth + 1, seen);
      if (found !== undefined) return found;
    }
  }
  return undefined;
}

function toNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string') return null;
  const cleaned = value.trim().replace(/[₹,\s]/g, '').replace(/^(rs\.?|inr)/i, '');
  if (cleaned === '' || !/^-?\d+(\.\d+)?$/.test(cleaned)) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

function amountToLakhs(value: unknown, unit: string): number | null {
  const num = toNumber(value);
  if (num === null) return null;
  const normalizedUnit = unit.trim().toUpperCase();
  if (normalizedUnit.includes('CR')) return round2(num * 100);
  if (normalizedUnit.includes('LAKH') || normalizedUnit.includes('LAC')) return round2(num);
  if (normalizedUnit.includes('THOUSAND') || normalizedUnit === 'K') return round2(num / 100);
  // Default: Indian Rupees.
  return round2(num / 100000);
}

function normalizeAssessmentYear(value: unknown, fallback: string): string {
  if (value === null || value === undefined) return fallback;
  let ay = String(value).trim().toUpperCase().replace(/^AY\s*/, '').replace(/\s+/g, '');
  if (/^\d{4}$/.test(ay)) {
    const start = Number(ay);
    ay = `${start}-${String((start + 1) % 100).padStart(2, '0')}`;
  }
  if (/^\d{4}-\d{2}$/.test(ay)) return ay;
  return fallback;
}

const GROSS_ALIASES = [
  'grossturnover',
  'turnover',
  'totalturnover',
  'grossturnoverorreceipts',
  'grossreceipts',
  'salesturnover',
  'sales',
  'revenuefromoperations',
  'totalincome',
  'grossincome',
];
const NET_PROFIT_ALIASES = [
  'netprofit',
  'profitnetoftax',
  'profitfortheperiod',
  'profitfortheyear',
  'profitaftertax',
  'pat',
  'netprofitbeforetax',
];
const PBT_ALIASES = ['profitbeforetax', 'pbt', 'profitbeforetaxation'];
const TAX_PAID_ALIASES = [
  'taxpaid',
  'incometaxpaid',
  'totaltaxpaid',
  'taxespaid',
  'incometax',
  'taxexpense',
  'advancetax',
  'taxesandduties',
];
const AY_ALIASES = ['assessmentyear', 'ay'];
const PAN_ALIASES = ['pan', 'permanentaccountnumber', 'panofassessee'];
const NAME_ALIASES = ['taxpayername', 'name', 'assesseename', 'legalname', 'fullname'];
const FORM_ALIASES = ['form', 'itrform', 'returnform', 'formname'];
const DATE_ALIASES = ['fileddate', 'dateoffiling', 'filingdate', 'dateoffile'];
const UNIT_ALIASES = ['unit', 'currencyunit', 'amountunit', 'units'];

/**
 * Parse an Income Tax Return .json file. Supports the sample schema and common
 * flattened / nested ITR JSON field names. All monetary results are in ₹ Lakhs.
 */
export function parseItrJson(text: string, now: Date = new Date()): ParsedItrResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new Error(`Invalid ITR JSON: ${error instanceof Error ? error.message : 'could not parse file.'}`);
  }
  if (!isRecord(parsed) && !Array.isArray(parsed)) {
    throw new Error('ITR JSON must contain an object or array.');
  }

  const warnings: string[] = [];
  const unitRaw = findValue(parsed, UNIT_ALIASES);
  const unit = typeof unitRaw === 'string' && unitRaw.trim() ? unitRaw.trim().toUpperCase() : 'INR';
  if (unitRaw === undefined) {
    warnings.push('No "unit" field found — amounts were treated as Indian Rupees (INR).');
  }

  const grossRaw = findValue(parsed, GROSS_ALIASES);
  const grossTurnoverLakhs = amountToLakhs(grossRaw, unit);
  if (grossTurnoverLakhs === null || grossTurnoverLakhs <= 0) {
    throw new Error(
      'ITR JSON is missing a valid gross turnover. Include "grossTurnover" (e.g. 69200000 with "unit": "INR") or use the sample file.',
    );
  }

  let netRaw = findValue(parsed, NET_PROFIT_ALIASES);
  if (netRaw === undefined) {
    netRaw = findValue(parsed, PBT_ALIASES);
    if (netRaw !== undefined) warnings.push('Net profit not found — Profit Before Tax was used as the net-profit proxy.');
  }
  let netProfitLakhs = amountToLakhs(netRaw, unit);
  if (netProfitLakhs === null) {
    netProfitLakhs = 0;
    warnings.push('Net profit not found — treated as ₹0 for eligibility recalculation.');
  }

  const taxRaw = findValue(parsed, TAX_PAID_ALIASES);
  let taxPaidLakhs = amountToLakhs(taxRaw, unit);
  if (taxRaw === undefined) {
    taxPaidLakhs = 0;
    warnings.push('Tax paid not found — treated as ₹0.');
  } else if (taxPaidLakhs === null) {
    taxPaidLakhs = 0;
    warnings.push('Tax paid value is not numeric — treated as ₹0.');
  }

  const panRaw = findValue(parsed, PAN_ALIASES);
  const pan = typeof panRaw === 'string' ? panRaw.trim().toUpperCase() : '';
  if (!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(pan)) {
    throw new Error('ITR JSON is missing a valid 10-character PAN (expected format ABCDE1234F).');
  }

  const fallbackAy = getPeriodLabels(now).itr.replace(/^AY\s+/, '');
  const ayRaw = findValue(parsed, AY_ALIASES);
  const assessmentYear = normalizeAssessmentYear(ayRaw, fallbackAy);
  if (ayRaw === undefined) warnings.push(`Assessment year not found — defaulted to AY ${fallbackAy}.`);

  const nameRaw = findValue(parsed, NAME_ALIASES);
  const taxpayerName = typeof nameRaw === 'string' && nameRaw.trim() ? nameRaw.trim() : 'Taxpayer (name not in file)';
  if (typeof nameRaw !== 'string') warnings.push('Taxpayer name not found in ITR JSON.');

  const formRaw = findValue(parsed, FORM_ALIASES);
  const form = typeof formRaw === 'string' && formRaw.trim() ? formRaw.trim().toUpperCase() : 'ITR';
  const filedRaw = findValue(parsed, DATE_ALIASES);
  const filedDate = typeof filedRaw === 'string' ? filedRaw : undefined;

  return {
    assessmentYear,
    pan,
    taxpayerName,
    form,
    filedDate,
    unit,
    grossTurnoverLakhs,
    netProfitLakhs: round2(netProfitLakhs),
    taxPaidLakhs: round2(taxPaidLakhs ?? 0),
    warnings,
  };
}

function scaleMonthlyToAnnual(current: number[], target: number): number[] {
  const total = current.reduce((acc, value) => acc + value, 0);
  if (total > 0) return current.map((value) => round2((value / total) * target));
  return Array.from({ length: 12 }, () => round2(target / 12));
}

/**
 * Convert parsed ITR figures into a financial patch:
 *  - Balance-sheet revenue is aligned to ITR gross turnover.
 *  - Operating expenses are derived so EBITDA equals Net Profit + Tax Paid.
 */
export function buildItrFinancialPatch(
  summary: Pick<ItrJsonSummary, 'grossTurnover' | 'netProfit' | 'taxPaid'>,
  current: Financials,
): Partial<Financials> {
  const gross = Math.max(0, round2(summary.grossTurnover));
  const ebitdaProxy = Math.max(0, round2(summary.netProfit + summary.taxPaid));
  return {
    monthlyBsRevenue: scaleMonthlyToAnnual(current.monthlyBsRevenue, gross),
    operatingExpenses: Math.max(0, round2(gross - ebitdaProxy)),
  };
}

/** Build a ready-to-upload sample ITR JSON for the active profile. */
export function buildSampleItrJson(profile: Profile, now: Date = new Date()): string {
  const metrics = computeFinancialMetrics(profile.financials, profile.cashBridge);
  const periods = getPeriodLabels(now);
  const grossTurnover = round2(metrics.balanceSheetRevenue);
  const taxPaid = round2(metrics.estimatedAnnualTax);
  const netProfit = Math.max(0, round2(metrics.ebitda - taxPaid));
  const ay = periods.itr.replace(/^AY\s+/, '');
  const filedDate = new Date(now.getFullYear(), 6, 18).toISOString().slice(0, 10);
  const sample = {
    schema: 'sme-credit-locker.itr-sample.v1',
    form: profile.entityType === 'Proprietorship' ? 'ITR-3' : 'ITR-6',
    assessmentYear: ay,
    pan: profile.pan,
    taxpayerName: profile.legalName,
    filedDate,
    unit: 'INR',
    grossTurnover: Math.round(grossTurnover * 100000),
    netProfit: Math.round(netProfit * 100000),
    taxPaid: Math.round(taxPaid * 100000),
    notes:
      'Sample ITR JSON generated by SME Credit Locker for testing the real .json parser. Monetary values are in Indian Rupees (INR). Edit any figure and re-upload to see eligibility recalculate.',
  };
  return `${JSON.stringify(sample, null, 2)}\n`;
}

export function formatItrSummaryLine(summary: ItrJsonSummary): string {
  return `AY ${summary.assessmentYear} · Gross turnover ${formatLakhs(summary.grossTurnover)} · Net profit ${formatLakhs(summary.netProfit)} · Tax paid ${formatLakhs(summary.taxPaid)}`;
}

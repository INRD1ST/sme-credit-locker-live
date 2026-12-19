import type { Financials } from '../types';
import { formatLakhs, formatNumberIN, getTrailingMonthLabels, round2 } from './format';

type MonthlyField = 'monthlyBankCredits' | 'monthlyGstr3b' | 'monthlyGstr1' | 'monthlyBsRevenue';
type ScalarField = Exclude<keyof Financials, MonthlyField>;

export interface ImportChange {
  field: string;
  label: string;
  oldValue: string;
  newValue: string;
}

export interface FinancialImportResult {
  patch: Partial<Financials>;
  changes: ImportChange[];
  warnings: string[];
  error?: string;
  format: 'json' | 'csv';
}

const MONTHLY_FIELDS: MonthlyField[] = [
  'monthlyBankCredits',
  'monthlyGstr3b',
  'monthlyGstr1',
  'monthlyBsRevenue',
];

const SCALAR_FIELDS: ScalarField[] = [
  'mab',
  'operatingExpenses',
  'existingMonthlyEmi',
  'proposedMonthlyEmi',
  'currentAssets',
  'currentLiabilities',
  'totalDebt',
  'netWorth',
  'debtorDays',
  'creditorDays',
  'chequeBounces',
  'emiDelays',
  'gstRatePct',
  'itcRatioPct',
];

const FIELD_ORDER: Array<keyof Financials> = [...MONTHLY_FIELDS, ...SCALAR_FIELDS];

function normalizeKey(key: string): string {
  return key
    .trim()
    .toLowerCase()
    .replace(/[\s\-%()/]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');
}

const MONTHLY_ALIASES: Record<MonthlyField, string[]> = {
  monthlyBankCredits: [
    'monthlybankcredits',
    'bankcredits',
    'bank_credits',
    'bank_credits_monthly',
    'monthly_bank_credits',
    'bank_credits_12m',
  ],
  monthlyGstr3b: [
    'monthlygstr3b',
    'gstr3b',
    'gstr_3b',
    'gstr3bturnover',
    'gstr3b',
    'gstr_3b_turnover',
    'monthly_gstr3b',
    'gstr_3_b',
  ],
  monthlyGstr1: [
    'monthlygstr1',
    'gstr1',
    'gstr_1',
    'gstr1turnover',
    'gstr_1_turnover',
    'monthly_gstr1',
  ],
  monthlyBsRevenue: [
    'monthlybsrevenue',
    'bsrevenue',
    'bs_revenue',
    'bookrevenue',
    'book_revenue',
    'balancesheetrevenue',
    'balance_sheet_revenue',
    'monthly_bs_revenue',
    'revenue',
  ],
};

const ANNUAL_ALIASES: Record<MonthlyField, string[]> = {
  monthlyBankCredits: [
    'annualbankcredits',
    'annual_bank_credits',
    'annualbankcredit',
    'bankcreditsannual',
    'bank_credits_annual',
  ],
  monthlyGstr3b: [
    'annualgstr3b',
    'annual_gstr3b',
    'annual_gstr_3b',
    'annualgstr3bturnover',
    'annual_gstr3b_turnover',
  ],
  monthlyGstr1: [
    'annualgstr1',
    'annual_gstr1',
    'annual_gstr_1',
    'annualgstr1turnover',
    'annual_gstr1_turnover',
  ],
  monthlyBsRevenue: [
    'annualbsrevenue',
    'annual_bs_revenue',
    'annualbookrevenue',
    'annual_book_revenue',
    'annual_balance_sheet_revenue',
  ],
};

const SCALAR_ALIASES: Record<ScalarField, string[]> = {
  mab: ['mab', 'monthly_average_balance', 'monthlyaveragebalance'],
  operatingExpenses: ['operating_expenses', 'opex', 'operatingexpenses', 'operating_expense'],
  existingMonthlyEmi: [
    'existing_monthly_emi',
    'existing_emi',
    'existingmonthlyemi',
    'existing_emi_lakhs',
  ],
  proposedMonthlyEmi: [
    'proposed_monthly_emi',
    'proposed_emi',
    'proposedmonthlyemi',
    'proposed_emi_lakhs',
  ],
  currentAssets: ['current_assets', 'currentassets'],
  currentLiabilities: ['current_liabilities', 'currentliabilities'],
  totalDebt: ['total_debt', 'totaldebt'],
  netWorth: ['net_worth', 'networth', 'tangible_net_worth'],
  debtorDays: ['debtor_days', 'debtordays', 'dso', 'dso_days'],
  creditorDays: ['creditor_days', 'creditordays', 'dpo', 'dpo_days'],
  chequeBounces: ['cheque_bounces', 'bounces', 'chequebounces', 'cheque_bounce_count'],
  emiDelays: ['emi_delays', 'emidelays', 'late_emi', 'late_emi_count'],
  gstRatePct: ['gst_rate_pct', 'gst_rate', 'gstratepct', 'gst_rate_percent'],
  itcRatioPct: [
    'itc_ratio_pct',
    'itc_ratio',
    'itcratiopct',
    'itc_ratio_percent',
    'eligible_itc_pct',
  ],
};

const monthlyAliasMap = new Map<string, MonthlyField>();
const annualAliasMap = new Map<string, MonthlyField>();
const scalarAliasMap = new Map<string, ScalarField>();

MONTHLY_FIELDS.forEach((field) => {
  [field, ...MONTHLY_ALIASES[field]].forEach((alias) => monthlyAliasMap.set(normalizeKey(alias), field));
});
MONTHLY_FIELDS.forEach((field) => {
  ANNUAL_ALIASES[field].forEach((alias) => annualAliasMap.set(normalizeKey(alias), field));
});
SCALAR_FIELDS.forEach((field) => {
  [field, ...SCALAR_ALIASES[field]].forEach((alias) => scalarAliasMap.set(normalizeKey(alias), field));
});

const SCALAR_META: Record<ScalarField, { label: string; unit: 'lakhs' | 'days' | 'count' | 'percent' }> = {
  mab: { label: 'Monthly Average Balance', unit: 'lakhs' },
  operatingExpenses: { label: 'Operating Expenses (annual)', unit: 'lakhs' },
  existingMonthlyEmi: { label: 'Existing Monthly EMI', unit: 'lakhs' },
  proposedMonthlyEmi: { label: 'Proposed Monthly EMI', unit: 'lakhs' },
  currentAssets: { label: 'Current Assets', unit: 'lakhs' },
  currentLiabilities: { label: 'Current Liabilities', unit: 'lakhs' },
  totalDebt: { label: 'Total Debt', unit: 'lakhs' },
  netWorth: { label: 'Tangible Net Worth', unit: 'lakhs' },
  debtorDays: { label: 'Debtor Days', unit: 'days' },
  creditorDays: { label: 'Creditor Days', unit: 'days' },
  chequeBounces: { label: 'Cheque Bounces (12M)', unit: 'count' },
  emiDelays: { label: 'EMI Delays (12M)', unit: 'count' },
  gstRatePct: { label: 'GST Rate', unit: 'percent' },
  itcRatioPct: { label: 'ITC Ratio', unit: 'percent' },
};

const MONTHLY_META: Record<MonthlyField, string> = {
  monthlyBankCredits: 'Bank Credits (12 months)',
  monthlyGstr3b: 'GSTR-3B Turnover (12 months)',
  monthlyGstr1: 'GSTR-1 Turnover (12 months)',
  monthlyBsRevenue: 'Book Revenue (12 months)',
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string') return null;
  let cleaned = value.trim().replace(/[₹,\s]/g, '');
  if (cleaned === '') return null;
  let multiplier = 1;
  if (/(crores?|cr)$/i.test(cleaned)) {
    multiplier = 100;
    cleaned = cleaned.replace(/(crores?|cr)$/i, '');
  } else if (/(lakhs?|lacs?|l)$/i.test(cleaned)) {
    cleaned = cleaned.replace(/(lakhs?|lacs?|l)$/i, '');
  }
  cleaned = cleaned.replace(/%$/, '');
  if (cleaned === '' || !/^-?\d+(\.\d+)?$/.test(cleaned)) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num * multiplier : null;
}

function normalizeScalarValue(field: ScalarField, value: number): { value?: number; warning?: string } {
  if (!Number.isFinite(value) || value < 0) {
    return { warning: `${SCALAR_META[field].label} must be a non-negative number — value ignored.` };
  }
  if (field === 'gstRatePct' && value > 28) {
    return { warning: 'GST Rate above 28% is not valid for this demo — value ignored.' };
  }
  if (field === 'itcRatioPct' && value > 100) {
    return { warning: 'ITC Ratio cannot exceed 100% — value ignored.' };
  }
  if ((field === 'debtorDays' || field === 'creditorDays') && value > 365) {
    return { warning: `${SCALAR_META[field].label} cannot exceed 365 — value ignored.` };
  }
  if (field === 'chequeBounces' || field === 'emiDelays') {
    return { value: Math.round(value) };
  }
  return { value: round2(value) };
}

function scaleToAnnual(current: number[], target: number): number[] {
  const total = current.reduce((acc, value) => acc + value, 0);
  if (total > 0) {
    return current.map((value) => round2((value / total) * target));
  }
  return Array.from({ length: 12 }, () => round2(target / 12));
}

function formatFieldValue(field: keyof Financials, working: Financials): string {
  if ((MONTHLY_FIELDS as string[]).includes(field)) {
    const monthlyField = field as MonthlyField;
    const values = working[monthlyField];
    const total = values.reduce((acc, value) => acc + value, 0);
    return `${formatLakhs(total)} annual total (12 months)`;
  }
  const scalarField = field as ScalarField;
  const meta = SCALAR_META[scalarField];
  const value = working[scalarField];
  if (meta.unit === 'lakhs') return formatLakhs(value);
  if (meta.unit === 'days') return `${formatNumberIN(value, 0)} days`;
  if (meta.unit === 'percent') return `${formatNumberIN(value, 2)}%`;
  return `${formatNumberIN(value, 0)}`;
}

interface WorkingContext {
  working: Financials;
  touched: Set<keyof Financials>;
  warnings: string[];
  explicitMonthly: Set<MonthlyField>;
}

function setMonthly(ctx: WorkingContext, field: MonthlyField, rawValues: unknown[]): void {
  if (rawValues.length !== 12) {
    ctx.warnings.push(`${MONTHLY_META[field]} needs exactly 12 monthly values (received ${rawValues.length}) — field ignored.`);
    return;
  }
  const parsed: number[] = [];
  for (const raw of rawValues) {
    const num = parseNumber(raw);
    if (num === null || num < 0) {
      ctx.warnings.push(`${MONTHLY_META[field]} contains an invalid or negative value — field ignored.`);
      return;
    }
    parsed.push(round2(num));
  }
  ctx.working[field] = parsed;
  ctx.touched.add(field);
  ctx.explicitMonthly.add(field);
}

function setAnnual(ctx: WorkingContext, field: MonthlyField, rawValue: unknown): void {
  const target = parseNumber(rawValue);
  if (target === null || target < 0) {
    ctx.warnings.push(`Annual total for ${MONTHLY_META[field]} is invalid or negative — value ignored.`);
    return;
  }
  if (ctx.explicitMonthly.has(field)) {
    const monthlyTotal = round2(ctx.working[field].reduce((acc, value) => acc + value, 0));
    if (Math.abs(monthlyTotal - round2(target)) > 0.01) {
      ctx.warnings.push(`Annual total for ${MONTHLY_META[field]} ignored because monthly values were also supplied.`);
    }
    return;
  }
  ctx.working[field] = scaleToAnnual(ctx.working[field], round2(target));
  ctx.touched.add(field);
}

function setScalar(ctx: WorkingContext, field: ScalarField, rawValue: unknown): void {
  const parsed = parseNumber(rawValue);
  if (parsed === null) {
    ctx.warnings.push(`${SCALAR_META[field].label} is not a valid number — value ignored.`);
    return;
  }
  const normalized = normalizeScalarValue(field, parsed);
  if (normalized.warning) {
    ctx.warnings.push(normalized.warning);
    return;
  }
  if (normalized.value !== undefined) {
    ctx.working[field] = normalized.value;
    ctx.touched.add(field);
  }
}

function finalize(current: Financials, ctx: WorkingContext, format: 'json' | 'csv'): FinancialImportResult {
  const patch: Partial<Financials> = {};
  const changes: ImportChange[] = [];
  FIELD_ORDER.forEach((field) => {
    if (!ctx.touched.has(field)) return;
    const before = current[field];
    const after = ctx.working[field];
    if (JSON.stringify(before) === JSON.stringify(after)) return;
    (patch as Record<string, unknown>)[field] = after;
    let label: string;
    if ((MONTHLY_FIELDS as string[]).includes(field)) {
      label = MONTHLY_META[field as MonthlyField];
    } else {
      label = SCALAR_META[field as ScalarField].label;
    }
    changes.push({
      field,
      label,
      oldValue: formatFieldValue(field, current),
      newValue: formatFieldValue(field, ctx.working),
    });
  });
  return { patch, changes, warnings: ctx.warnings, format };
}

/* ------------------------------------------------------------------ */
/* JSON import                                                         */
/* ------------------------------------------------------------------ */

function importJson(text: string, current: Financials): FinancialImportResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    return {
      patch: {},
      changes: [],
      warnings: [],
      error: `Invalid JSON: ${error instanceof Error ? error.message : 'parse error'}`,
      format: 'json',
    };
  }
  if (!isRecord(parsed)) {
    return {
      patch: {},
      changes: [],
      warnings: [],
      error: 'JSON root must be an object with financial fields (or { "financials": { ... } }).',
      format: 'json',
    };
  }

  const ctx: WorkingContext = {
    working: cloneFinancials(current),
    touched: new Set(),
    warnings: [],
    explicitMonthly: new Set(),
  };

  const source = isRecord(parsed.financials) ? parsed.financials : parsed;
  const monthlyObject = isRecord(source.monthly) ? source.monthly : undefined;
  const assumptionsObject = isRecord(source.assumptions) ? source.assumptions : undefined;

  // 1. Monthly arrays from explicit "monthly" object and top-level array fields.
  const monthlyCandidates: Array<[string, unknown]> = [];
  if (monthlyObject) {
    Object.entries(monthlyObject).forEach(([key, value]) => monthlyCandidates.push([key, value]));
  }
  Object.entries(source).forEach(([key, value]) => {
    if (key === 'monthly' || key === 'assumptions' || key === 'financials') return;
    if (Array.isArray(value)) monthlyCandidates.push([key, value]);
  });
  monthlyCandidates.forEach(([key, value]) => {
    const field = monthlyAliasMap.get(normalizeKey(key));
    if (!field) return;
    if (!Array.isArray(value)) {
      ctx.warnings.push(`${key} must be an array of 12 monthly values — field ignored.`);
      return;
    }
    setMonthly(ctx, field, value);
  });

  // 2. Scalar and annual fields from assumptions object and top-level fields.
  const processEntries = (object: Record<string, unknown>, skipArrays: boolean) => {
    Object.entries(object).forEach(([key, value]) => {
      if (key === 'monthly' || key === 'assumptions' || key === 'financials') return;
      if (Array.isArray(value)) {
        if (skipArrays) return;
        return;
      }
      if (isRecord(value)) return;
      const normalized = normalizeKey(key);
      const annualField = annualAliasMap.get(normalized);
      if (annualField) {
        setAnnual(ctx, annualField, value);
        return;
      }
      const scalarField = scalarAliasMap.get(normalized);
      if (scalarField) {
        setScalar(ctx, scalarField, value);
      }
    });
  };

  if (assumptionsObject) {
    processEntries(assumptionsObject, true);
  } else {
    processEntries(source, true);
  }

  return finalize(current, ctx, 'json');
}

/* ------------------------------------------------------------------ */
/* CSV import                                                          */
/* ------------------------------------------------------------------ */

function parseCsvRows(text: string): string[][] {
  const input = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < input.length; i += 1) {
    const char = input[i];
    if (inQuotes) {
      if (char === '"') {
        if (input[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += char;
      }
      continue;
    }
    if (char === '"' && cell.trim() === '') {
      inQuotes = true;
      cell = '';
    } else if (char === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (char === '\n') {
      row.push(cell.trim());
      if (row.some((value) => value !== '')) rows.push(row);
      row = [];
      cell = '';
    } else if (char !== '\r') {
      cell += char;
    }
  }
  row.push(cell.trim());
  if (row.some((value) => value !== '')) rows.push(row);
  return rows;
}

function importCsv(text: string, current: Financials): FinancialImportResult {
  const rows = parseCsvRows(text);
  if (rows.length < 2) {
    return {
      patch: {},
      changes: [],
      warnings: [],
      error: 'CSV needs a header row and at least one data row. Download the template to get started.',
      format: 'csv',
    };
  }

  const ctx: WorkingContext = {
    working: cloneFinancials(current),
    touched: new Set(),
    warnings: [],
    explicitMonthly: new Set(),
  };

  const header = rows[0].map(normalizeKey);
  const dataRows = rows.slice(1);

  // Layout A: key/metric/field,value[,month1..month12]
  const keyIndex = header.findIndex((cell) => ['key', 'metric', 'field', 'parameter'].includes(cell));
  const valueIndex = header.findIndex((cell) => ['value', 'amount', 'figure', 'input'].includes(cell));

  if (keyIndex >= 0 && valueIndex >= 0) {
    const monthStart = Math.max(keyIndex, valueIndex) + 1;
    dataRows.forEach((row) => {
      const rawKey = row[keyIndex] ?? '';
      if (!rawKey) return;
      const normalized = normalizeKey(rawKey);
      const rawValue = row[valueIndex] ?? '';
      const monthCells = row.slice(monthStart).filter((cell) => cell !== '');
      const monthlyField = monthlyAliasMap.get(normalized);
      if (monthlyField) {
        if (monthCells.length > 0) setMonthly(ctx, monthlyField, monthCells);
        return;
      }
      const annualField = annualAliasMap.get(normalized);
      if (annualField) {
        if (rawValue !== '') setAnnual(ctx, annualField, rawValue);
        return;
      }
      const scalarField = scalarAliasMap.get(normalized);
      if (scalarField) {
        if (rawValue !== '') setScalar(ctx, scalarField, rawValue);
      }
    });
    return finalize(current, ctx, 'csv');
  }

  // Layout B: month,bank_credits,gstr_3b,gstr_1,bs_revenue (12 rows)
  const monthIndex = header.findIndex((cell) => ['month', 'period', 'month_label'].includes(cell));
  const columnMap = new Map<MonthlyField, number>();
  header.forEach((cell, index) => {
    const field = monthlyAliasMap.get(cell);
    if (field) columnMap.set(field, index);
  });

  if (monthIndex >= 0 && columnMap.size > 0) {
    if (dataRows.length !== 12) {
      ctx.warnings.push(`Expected 12 monthly rows in CSV but received ${dataRows.length} — monthly fields ignored.`);
      return finalize(current, ctx, 'csv');
    }
    columnMap.forEach((columnIndex, field) => {
      const values = dataRows.map((row) => row[columnIndex] ?? '');
      setMonthly(ctx, field, values);
    });
    return finalize(current, ctx, 'csv');
  }

  return {
    patch: {},
    changes: [],
    warnings: ctx.warnings,
    error:
      'Unrecognised CSV layout. Use "key,value" rows (optionally with 12 month columns after value) or a "month,bank_credits,gstr_3b,gstr_1,bs_revenue" table. Download a template to see the exact format.',
    format: 'csv',
  };
}

function cloneFinancials(financials: Financials): Financials {
  return {
    ...financials,
    monthlyBankCredits: [...financials.monthlyBankCredits],
    monthlyGstr3b: [...financials.monthlyGstr3b],
    monthlyGstr1: [...financials.monthlyGstr1],
    monthlyBsRevenue: [...financials.monthlyBsRevenue],
  };
}

export function parseFinancialImport(
  text: string,
  fileName: string,
  current: Financials,
): FinancialImportResult {
  const trimmed = text.trim();
  const looksJson =
    fileName.toLowerCase().endsWith('.json') || trimmed.startsWith('{') || trimmed.startsWith('[');
  if (looksJson) return importJson(trimmed, current);
  return importCsv(text, current);
}

/* ------------------------------------------------------------------ */
/* Templates                                                           */
/* ------------------------------------------------------------------ */

export function buildJsonTemplate(financials: Financials): string {
  const template = {
    monthly: {
      bankCredits: financials.monthlyBankCredits,
      gstr3b: financials.monthlyGstr3b,
      gstr1: financials.monthlyGstr1,
      bsRevenue: financials.monthlyBsRevenue,
    },
    assumptions: {
      mab: financials.mab,
      operatingExpenses: financials.operatingExpenses,
      existingMonthlyEmi: financials.existingMonthlyEmi,
      proposedMonthlyEmi: financials.proposedMonthlyEmi,
      currentAssets: financials.currentAssets,
      currentLiabilities: financials.currentLiabilities,
      totalDebt: financials.totalDebt,
      netWorth: financials.netWorth,
      debtorDays: financials.debtorDays,
      creditorDays: financials.creditorDays,
      chequeBounces: financials.chequeBounces,
      emiDelays: financials.emiDelays,
      gstRatePct: financials.gstRatePct,
      itcRatioPct: financials.itcRatioPct,
    },
  };
  return `${JSON.stringify(template, null, 2)}\n`;
}

export function buildCsvTemplate(financials: Financials, now: Date = new Date()): string {
  const monthLabels = getTrailingMonthLabels(now).map((label) => label.short);
  const lines: string[] = [`key,value,${monthLabels.join(',')}`];
  const blanks = ',,' + Array.from({ length: 11 }, () => '').join(',');

  SCALAR_FIELDS.forEach((field) => {
    const meta = SCALAR_SAFE(field);
    lines.push(`${meta},${financials[field]}${blanks}`);
  });

  const monthlyRows: Array<[string, MonthlyField]> = [
    ['bank_credits', 'monthlyBankCredits'],
    ['gstr_3b', 'monthlyGstr3b'],
    ['gstr_1', 'monthlyGstr1'],
    ['bs_revenue', 'monthlyBsRevenue'],
  ];
  monthlyRows.forEach(([key, field]) => {
    lines.push(`${key},,${financials[field].join(',')}`);
  });

  lines.push(`annual_bank_credits,${financials.monthlyBankCredits.reduce((a, b) => a + b, 0)}${blanks}`);
  lines.push(`annual_gstr_3b,${financials.monthlyGstr3b.reduce((a, b) => a + b, 0)}${blanks}`);
  lines.push(`annual_gstr_1,${financials.monthlyGstr1.reduce((a, b) => a + b, 0)}${blanks}`);
  lines.push(`annual_bs_revenue,${financials.monthlyBsRevenue.reduce((a, b) => a + b, 0)}${blanks}`);
  return `${lines.join('\n')}\n`;
}

// Maps a scalar field to the snake_case key used in CSV templates.
function SCALAR_SAFE(field: ScalarField): string {
  const map: Record<ScalarField, string> = {
    mab: 'mab',
    operatingExpenses: 'operating_expenses',
    existingMonthlyEmi: 'existing_monthly_emi',
    proposedMonthlyEmi: 'proposed_monthly_emi',
    currentAssets: 'current_assets',
    currentLiabilities: 'current_liabilities',
    totalDebt: 'total_debt',
    netWorth: 'net_worth',
    debtorDays: 'debtor_days',
    creditorDays: 'creditor_days',
    chequeBounces: 'cheque_bounces',
    emiDelays: 'emi_delays',
    gstRatePct: 'gst_rate_pct',
    itcRatioPct: 'itc_ratio_pct',
  };
  return map[field];
}

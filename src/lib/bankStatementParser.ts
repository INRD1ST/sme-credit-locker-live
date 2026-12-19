import type { BankStatementSummary, Financials } from '../types';
import { getTrailingMonthLabels, round2 } from './format';
import { trailingMonthKeys } from './gstParser';

/* ------------------------------------------------------------------ */
/* CSV parsing                                                         */
/* ------------------------------------------------------------------ */

function countOutsideQuotes(text: string, char: string): number {
  let count = 0;
  let inQuotes = false;
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (c === '"') {
      if (inQuotes && text[i + 1] === '"') i += 1;
      else inQuotes = !inQuotes;
    } else if (!inQuotes && c === char) {
      count += 1;
    }
  }
  return count;
}

function detectDelimiter(text: string): string {
  const sample = text.split(/\r?\n/).slice(0, 30).join('\n');
  const candidates = [',', ';', '\t'];
  let best = ',';
  let bestCount = 0;
  for (const candidate of candidates) {
    const count = countOutsideQuotes(sample, candidate);
    if (count > bestCount) {
      best = candidate;
      bestCount = count;
    }
  }
  return best;
}

function parseDelimitedRows(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  const pushRow = () => {
    row.push(field);
    field = '';
    if (row.some((cell) => cell.trim() !== '')) {
      rows.push(row.map((cell) => cell.trim()));
    }
    row = [];
  };

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (inQuotes) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"' && field.trim() === '') {
      inQuotes = true;
    } else if (char === delimiter) {
      row.push(field);
      field = '';
    } else if (char === '\r' || char === '\n') {
      if (char === '\r' && text[i + 1] === '\n') i += 1;
      pushRow();
    } else {
      field += char;
    }
  }
  if (field !== '' || row.length > 0) pushRow();
  return rows;
}

/* ------------------------------------------------------------------ */
/* Header / column detection                                           */
/* ------------------------------------------------------------------ */

export interface BankColumnMapping {
  headerRowIndex: number;
  date: number;
  narration: number;
  debit: number | null;
  credit: number | null;
  balance: number | null;
  amount: number | null;
}

export interface BankCsvInspection {
  delimiter: string;
  rows: string[][];
  headerRowIndex: number;
  headers: string[];
  mapping: BankColumnMapping;
  confidence: 'high' | 'medium' | 'low';
  score: number;
  previewRows: string[][];
  rowCount: number;
}

function normalizeHeader(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function isDebitHeader(h: string): boolean {
  return (
    /(debit|withdraw|paidout|payment)/.test(h) ||
    h === 'dr' ||
    h === 'dramt' ||
    h === 'dramount' ||
    h === 'withdrawalamt'
  ) && !/balance/.test(h);
}

function isCreditHeader(h: string): boolean {
  return (
    /(credit|deposit|paidin|receipt)/.test(h) ||
    h === 'cr' ||
    h === 'cramt' ||
    h === 'cramount'
  ) && !/balance/.test(h);
}

function isBalanceHeader(h: string): boolean {
  return /(closingbalance|closingbal|balance|availbalance|availablebalance)/.test(h) || h === 'bal';
}

function isNarrationHeader(h: string): boolean {
  return /(narration|description|particulars|remarks|details|transactionremarks|transactiondescription|paymentdetails)/.test(h);
}

function isAmountHeader(h: string): boolean {
  return h === 'amount' || h === 'amt' || h === 'transactionamount' || h === 'amountinr' || h === 'txnamt';
}

interface HeaderAnalysis {
  score: number;
  date: number;
  narration: number;
  debit: number | null;
  credit: number | null;
  balance: number | null;
  amount: number | null;
}

function analyzeHeaderRow(cells: string[]): HeaderAnalysis {
  const headers = cells.map(normalizeHeader);
  const used = new Set<number>();
  const pick = (predicate: (h: string, index: number) => boolean): number | null => {
    for (let i = 0; i < headers.length; i += 1) {
      if (used.has(i)) continue;
      if (predicate(headers[i], i)) {
        used.add(i);
        return i;
      }
    }
    return null;
  };

  // Date: prefer transaction / txn date over value date.
  let date = pick(
    (h) =>
      /(transactiondate|txndate|trandate|txdate|dateoftxn|bookingdate|postdate|valuedate)/.test(h) &&
      !/value/.test(h),
  );
  if (date === null) date = pick((h) => /date/.test(h));
  if (date === null) date = pick((h) => /^(txn|tran|trans)/.test(h));

  const narration = pick((h) => isNarrationHeader(h));
  const balance = pick((h) => isBalanceHeader(h));
  const debit = pick((h) => isDebitHeader(h));
  const credit = pick((h) => isCreditHeader(h));
  const amount = debit === null && credit === null ? pick((h) => isAmountHeader(h)) : null;

  let score = 0;
  if (date !== null) score += 3;
  if (narration !== null) score += 3;
  if (debit !== null) score += 2;
  if (credit !== null) score += 2;
  if (balance !== null) score += 2;
  if (amount !== null) score += 1;

  return {
    score,
    date: date ?? -1,
    narration: narration ?? -1,
    debit,
    credit,
    balance,
    amount,
  };
}

/** Inspect a bank CSV and return detected header row, columns and preview rows for manual mapping. */
export function inspectBankCsv(text: string): BankCsvInspection {
  const clean = text.replace(/^\uFEFF/, '');
  const delimiter = detectDelimiter(clean);
  const rows = parseDelimitedRows(clean, delimiter);
  const scanLimit = Math.min(rows.length, 60);
  let bestIndex = 0;
  let best: HeaderAnalysis = analyzeHeaderRow(rows[0] ?? []);
  for (let i = 0; i < scanLimit; i += 1) {
    const analysis = analyzeHeaderRow(rows[i] ?? []);
    if (analysis.score > best.score) {
      best = analysis;
      bestIndex = i;
    }
  }
  const headers = rows[bestIndex] ?? [];
  const mapping: BankColumnMapping = {
    headerRowIndex: bestIndex,
    date: best.date,
    narration: best.narration,
    debit: best.debit,
    credit: best.credit,
    balance: best.balance,
    amount: best.amount,
  };
  const confidence: BankCsvInspection['confidence'] = best.score >= 10 ? 'high' : best.score >= 7 ? 'medium' : 'low';
  return {
    delimiter,
    rows,
    headerRowIndex: bestIndex,
    headers,
    mapping,
    confidence,
    score: best.score,
    previewRows: rows.slice(bestIndex + 1, bestIndex + 6),
    rowCount: Math.max(0, rows.length - bestIndex - 1),
  };
}

export function isMappingUsable(mapping: BankColumnMapping): boolean {
  return (
    mapping.headerRowIndex >= 0 &&
    mapping.date >= 0 &&
    mapping.narration >= 0 &&
    ((mapping.debit !== null && mapping.debit >= 0) ||
      (mapping.credit !== null && mapping.credit >= 0) ||
      (mapping.amount !== null && mapping.amount >= 0))
  );
}

/* ------------------------------------------------------------------ */
/* Indian amount & date parsing                                        */
/* ------------------------------------------------------------------ */

export interface ParsedIndianAmount {
  value: number;
  direction?: 'credit' | 'debit';
}

/** Parse Indian currency formats: 1,25,000.00 · ₹1,25,000 · 1,25,000.00 Cr / Dr · (1,000.00). */
export function parseIndianAmount(raw: string): ParsedIndianAmount {
  let text = (raw ?? '').trim();
  if (!text || text === '-' || text === '--' || /^(nil|na|n\/a)$/i.test(text)) return { value: Number.NaN };
  let direction: 'credit' | 'debit' | undefined;

  const suffix = text.match(/(cr|credit|dr|debit)\.?\s*$/i);
  if (suffix) {
    direction = /^c/i.test(suffix[1]) ? 'credit' : 'debit';
    text = text.slice(0, text.length - suffix[0].length).trim();
  } else {
    const prefix = text.match(/^(cr|credit|dr|debit)\.?\s+/i);
    if (prefix) {
      direction = /^c/i.test(prefix[1]) ? 'credit' : 'debit';
      text = text.slice(prefix[0].length).trim();
    }
  }

  let negative = false;
  if (/^\(.*\)$/.test(text)) {
    negative = true;
    text = text.slice(1, -1);
  }
  text = text.replace(/(rs\.?|inr|₹)/gi, '').replace(/[,\s]/g, '');
  if (text.startsWith('+')) text = text.slice(1);
  if (text.startsWith('-')) {
    negative = true;
    text = text.slice(1);
  }
  if (!/^\d+(\.\d+)?$/.test(text)) return { value: Number.NaN, direction };
  const value = Number.parseFloat(text);
  if (!Number.isFinite(value)) return { value: Number.NaN, direction };
  if (direction === undefined && negative) direction = 'debit';
  return { value: negative ? -value : value, direction };
}

const MONTH_ABBREVIATIONS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
};

function makeValidDate(year: number, month: number, day: number): Date | null {
  if (year < 1990 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(year, month - 1, day, 12, 0, 0, 0);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
  return date;
}

function expandYear(value: number): number {
  if (value >= 100) return value;
  return value < 70 ? 2000 + value : 1900 + value;
}

/** Parse common Indian bank statement date formats (day-first DD/MM/YYYY, DD-MMM-YYYY, ISO). */
export function parseIndianDate(raw: string): Date | null {
  const text = (raw ?? '').trim().replace(/^["']|["']$/g, '');
  if (!text) return null;

  const iso = text.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (iso) return makeValidDate(Number(iso[1]), Number(iso[2]), Number(iso[3]));

  const numeric = text.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
  if (numeric) {
    const day = Number(numeric[1]);
    const month = Number(numeric[2]);
    const year = expandYear(Number(numeric[3]));
    const dayFirst = makeValidDate(year, month, day);
    if (dayFirst) return dayFirst;
    // Tolerate MM/DD/YYYY exports when day-first is impossible.
    return makeValidDate(year, day, month);
  }

  const named = text.match(/^(\d{1,2})[\s\-/]+([A-Za-z]{3,9})[\s\-/,]+(\d{2,4})/);
  if (named) {
    const month = MONTH_ABBREVIATIONS[named[2].toLowerCase().slice(0, 4)] ?? MONTH_ABBREVIATIONS[named[2].toLowerCase().slice(0, 3)];
    if (month) return makeValidDate(expandYear(Number(named[3])), month, Number(named[1]));
  }

  const parsed = new Date(text);
  if (!Number.isNaN(parsed.getTime()) && parsed.getFullYear() >= 1990 && parsed.getFullYear() <= 2100) {
    return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate(), 12, 0, 0, 0);
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Statement parsing                                                   */
/* ------------------------------------------------------------------ */

interface ParsedTransaction {
  date: Date;
  narration: string;
  debitRupees: number;
  creditRupees: number;
  balanceRupees?: number;
}

export interface ParseBankStatementOptions {
  fileName?: string;
  mapping?: BankColumnMapping;
  sha256?: string;
  uploadedAt?: string;
  docId?: string;
  now?: Date;
}

const EMI_PATTERN = /\b(?:emi|loan|nach|ecs|ach)\b/i;
const BOUNCE_PATTERN =
  /(chq\s*[./-]?\s*ret|cheque\s*[./-]?\s*ret|bounce|insufficient|nach\s*[./-]?\s*(rtn|return)|ecs\s*[./-]?\s*(rtn|return)|inward\s*[./-]?\s*return|return\s*charges|dishonou?r)/i;

function detectBankName(text: string): string | undefined {
  const sample = text.slice(0, 6000);
  const known: Array<[RegExp, string]> = [
    [/hdfc\s*bank/i, 'HDFC Bank'],
    [/state\s*bank\s*of\s*india|\bsbi\b/i, 'State Bank of India'],
    [/icici\s*bank/i, 'ICICI Bank'],
    [/axis\s*bank/i, 'Axis Bank'],
    [/kotak\s*mahindra\s*bank|\bkotak\b/i, 'Kotak Mahindra Bank'],
    [/bank\s*of\s*baroda/i, 'Bank of Baroda'],
    [/punjab\s*national\s*bank|\bpnb\b/i, 'Punjab National Bank'],
    [/canara\s*bank/i, 'Canara Bank'],
    [/union\s*bank\s*of\s*india/i, 'Union Bank of India'],
    [/idfc\s*first\s*bank|\bidfc\b/i, 'IDFC FIRST Bank'],
    [/yes\s*bank/i, 'Yes Bank'],
    [/indusind\s*bank/i, 'IndusInd Bank'],
    [/federal\s*bank/i, 'Federal Bank'],
  ];
  for (const [pattern, name] of known) {
    if (pattern.test(sample)) return name;
  }
  return undefined;
}

function detectAccountNumberMasked(text: string): string | undefined {
  const sample = text.slice(0, 6000);
  const match = sample.match(/(?:account\s*(?:no\.?|number)?|a\/c\s*(?:no\.?)?|acct\.?\s*(?:no\.?)?)\s*[:\-]?\s*([xX*0-9]{4,})/i);
  if (!match) return undefined;
  const digits = match[1].replace(/[^0-9]/g, '');
  if (digits.length < 4) return undefined;
  return `•••• ${digits.slice(-4)}`;
}

function toIsoLocalDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function dayStartTime(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

/**
 * Parse an Indian bank statement CSV into real cashflow metrics. All monetary outputs are in ₹ Lakhs.
 */
export function parseBankStatementCsv(text: string, options: ParseBankStatementOptions = {}): BankStatementSummary {
  if (!text.trim()) throw new Error('The selected bank statement CSV is empty.');
  const inspection = inspectBankCsv(text);
  const mapping = options.mapping ?? inspection.mapping;
  if (!isMappingUsable(mapping)) {
    throw new Error(
      'Could not auto-detect Date / Narration / Debit-Credit columns. Map the columns manually to continue.',
    );
  }
  const rows = inspection.rows;
  const dataRows = rows.slice(mapping.headerRowIndex + 1);
  const transactions: ParsedTransaction[] = [];
  const warnings: string[] = [];
  let skipped = 0;
  let previousBalance: number | undefined;

  const cell = (row: string[], index: number | null): string => {
    if (index === null || index < 0 || index >= row.length) return '';
    return row[index] ?? '';
  };

  for (const row of dataRows) {
    const date = parseIndianDate(cell(row, mapping.date));
    if (!date) {
      if (row.some((value) => value.trim() !== '')) skipped += 1;
      continue;
    }
    const narration = cell(row, mapping.narration).replace(/\s+/g, ' ').trim();

    const debitParsed = parseIndianAmount(cell(row, mapping.debit));
    const creditParsed = parseIndianAmount(cell(row, mapping.credit));
    const amountParsed = parseIndianAmount(cell(row, mapping.amount));
    const hasSeparate = Number.isFinite(debitParsed.value) || Number.isFinite(creditParsed.value);

    let debitRupees = 0;
    let creditRupees = 0;
    if (Number.isFinite(debitParsed.value) && debitParsed.value !== 0) debitRupees = Math.abs(debitParsed.value);
    if (Number.isFinite(creditParsed.value) && creditParsed.value !== 0) creditRupees = Math.abs(creditParsed.value);

    const balanceParsed = parseIndianAmount(cell(row, mapping.balance));
    const balanceValue = Number.isFinite(balanceParsed.value) ? balanceParsed.value : undefined;

    if (!hasSeparate && Number.isFinite(amountParsed.value) && amountParsed.value !== 0) {
      let direction = amountParsed.direction;
      if (!direction) {
        if (balanceValue !== undefined && previousBalance !== undefined) {
          direction = balanceValue >= previousBalance ? 'credit' : 'debit';
        } else {
          direction = amountParsed.value < 0 ? 'debit' : 'credit';
        }
      }
      if (direction === 'debit') debitRupees = Math.abs(amountParsed.value);
      else creditRupees = Math.abs(amountParsed.value);
    }

    if (debitRupees === 0 && creditRupees === 0 && balanceValue === undefined) {
      skipped += 1;
      continue;
    }
    if (balanceValue !== undefined) previousBalance = balanceValue;
    transactions.push({ date, narration, debitRupees, creditRupees, balanceRupees: balanceValue });
  }

  if (transactions.length === 0) {
    throw new Error('No transaction rows could be parsed from this CSV. Check the column mapping or file format.');
  }

  // Normalise order to chronological ascending (handles both newest-first and oldest-first exports).
  if (transactions.length > 1 && transactions[0].date.getTime() > transactions[transactions.length - 1].date.getTime()) {
    transactions.reverse();
  }
  transactions.sort((a, b) => a.date.getTime() - b.date.getTime());

  let totalCreditRupees = 0;
  let totalDebitRupees = 0;
  let emiOutflowCount = 0;
  let emiOutflowRupees = 0;
  let chequeBounceCount = 0;
  const chequeBounceSamples: string[] = [];
  const monthlyMap = new Map<string, { credit: number; debit: number }>();

  for (const tx of transactions) {
    totalCreditRupees += tx.creditRupees;
    totalDebitRupees += tx.debitRupees;
    const monthKey = `${tx.date.getFullYear()}-${String(tx.date.getMonth() + 1).padStart(2, '0')}`;
    const bucket = monthlyMap.get(monthKey) ?? { credit: 0, debit: 0 };
    bucket.credit += tx.creditRupees;
    bucket.debit += tx.debitRupees;
    monthlyMap.set(monthKey, bucket);

    const bounce = BOUNCE_PATTERN.test(tx.narration);
    if (bounce) {
      chequeBounceCount += 1;
      if (chequeBounceSamples.length < 5) {
        const dd = String(tx.date.getDate()).padStart(2, '0');
        const mm = String(tx.date.getMonth() + 1).padStart(2, '0');
        chequeBounceSamples.push(`${dd}/${mm}/${tx.date.getFullYear()} · ${tx.narration.slice(0, 110)}`);
      }
    }
    if (!bounce && tx.debitRupees > 0 && EMI_PATTERN.test(tx.narration)) {
      emiOutflowCount += 1;
      emiOutflowRupees += tx.debitRupees;
    }
  }

  // AMB: average daily closing balance across the statement period.
  const firstTx = transactions[0];
  const lastTx = transactions[transactions.length - 1];
  const startDay = dayStartTime(firstTx.date);
  const endDay = dayStartTime(lastTx.date);
  const totalDays = Math.min(3660, Math.max(1, Math.round((endDay - startDay) / 86400000) + 1));
  const hasBalanceColumn = mapping.balance !== null && mapping.balance >= 0;
  let runningBalance = transactions.find((tx) => tx.balanceRupees !== undefined)?.balanceRupees ?? 0;
  let balanceSum = 0;
  let txIndex = 0;
  for (let dayOffset = 0; dayOffset < totalDays; dayOffset += 1) {
    const dayTime = startDay + dayOffset * 86400000;
    while (txIndex < transactions.length && dayStartTime(transactions[txIndex].date) === dayTime) {
      const tx = transactions[txIndex];
      if (tx.balanceRupees !== undefined) runningBalance = tx.balanceRupees;
      else runningBalance = runningBalance + tx.creditRupees - tx.debitRupees;
      txIndex += 1;
    }
    balanceSum += runningBalance;
  }
  const ambRupees = balanceSum / totalDays;
  let closingBalanceRupees: number | undefined;
  for (let i = transactions.length - 1; i >= 0; i -= 1) {
    if (transactions[i].balanceRupees !== undefined) {
      closingBalanceRupees = transactions[i].balanceRupees;
      break;
    }
  }
  if (closingBalanceRupees === undefined) closingBalanceRupees = runningBalance;

  const now = options.now ?? new Date();
  const labels = getTrailingMonthLabels(now);
  const keys = trailingMonthKeys(now);
  const monthlyCreditsLakhs = keys.map((key) => round2((monthlyMap.get(key)?.credit ?? 0) / 100000));
  const monthlyCreditLabels = labels.map((label) => label.long);
  const monthsCovered = monthlyMap.size;

  if (skipped > 0) {
    warnings.push(`${skipped} non-transaction / unparseable row(s) were skipped (preamble, footer or summary rows).`);
  }
  if (!hasBalanceColumn) {
    warnings.push('Closing Balance column was not mapped — AMB is approximated from running net cashflows.');
  }
  if (inspection.confidence === 'low' && !options.mapping) {
    warnings.push('Column headers looked unusual; verify the parsed totals against the source statement.');
  }
  if (totalCreditRupees > 0 && monthlyCreditsLakhs.every((value) => value === 0)) {
    warnings.push(
      'Statement months fall outside the trailing 12-month window ending this month — totals, AMB and discipline were updated, but the 12-month chart series was not shifted.',
    );
  }

  return {
    fileName: options.fileName ?? 'Bank_Statement.csv',
    bankName: detectBankName(text),
    accountNumberMasked: detectAccountNumberMasked(text),
    statementFrom: toIsoLocalDate(firstTx.date),
    statementTo: toIsoLocalDate(lastTx.date),
    totalCreditsLakhs: round2(totalCreditRupees / 100000),
    totalDebitsLakhs: round2(totalDebitRupees / 100000),
    monthlyCreditsLakhs,
    monthlyCreditLabels,
    averageMonthlyBalanceLakhs: round2(ambRupees / 100000),
    closingBalanceLakhs: round2(closingBalanceRupees / 100000),
    emiOutflowCount,
    emiOutflowLakhs: round2(emiOutflowRupees / 100000),
    chequeBounceCount,
    chequeBounceSamples,
    transactionCount: transactions.length,
    monthsCovered,
    sha256: options.sha256 ?? '',
    uploadedAt: options.uploadedAt ?? new Date().toISOString(),
    docId: options.docId,
    warnings,
  };
}

/** Build the Financials patch that feeds the parsed bank statement into AA cashflow, variance and discipline. */
export function buildBankFinancialPatch(
  summary: BankStatementSummary,
  financials: Financials,
): Partial<Financials> {
  const monthlyTotal = round2(summary.monthlyCreditsLakhs.reduce((total, value) => total + value, 0));
  const patch: Partial<Financials> = {
    mab: summary.averageMonthlyBalanceLakhs,
    chequeBounces: summary.chequeBounceCount,
  };
  if (monthlyTotal > 0 && summary.monthlyCreditsLakhs.length === 12) {
    patch.monthlyBankCredits = [...summary.monthlyCreditsLakhs];
  } else {
    patch.monthlyBankCredits = [...financials.monthlyBankCredits];
  }
  if (summary.emiOutflowCount > 0 && summary.monthsCovered > 0) {
    patch.existingMonthlyEmi = round2(summary.emiOutflowLakhs / summary.monthsCovered);
  }
  return patch;
}

/* ------------------------------------------------------------------ */
/* Sample bank statement CSV generator                                 */
/* ------------------------------------------------------------------ */

function formatIndianAmount(value: number): string {
  return new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);
}

function formatCsvDate(date: Date): string {
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  return `${dd}/${mm}/${date.getFullYear()}`;
}

/** Generate a realistic 12-month Indian bank statement CSV with preamble rows, quoted commas and Indian amounts. */
export function buildSampleBankStatementCsv(now: Date = new Date()): string {
  const lines: string[] = [];
  const txRows: string[] = [];
  let balance = 850000;
  let refCounter = 400000;

  const pushTxn = (date: Date, narration: string, debit: number | null, credit: number | null) => {
    if (credit !== null) balance += credit;
    if (debit !== null) balance -= debit;
    refCounter += 1;
    const ref = `REF${refCounter}`;
    txRows.push(
      [
        formatCsvDate(date),
        `"${narration}"`,
        ref,
        debit !== null ? `"${formatIndianAmount(debit)}"` : '',
        credit !== null ? `"${formatIndianAmount(credit)}"` : '',
        `"${formatIndianAmount(balance)}"`,
      ].join(','),
    );
  };

  for (let offset = 11; offset >= 0; offset -= 1) {
    const monthAnchor = new Date(now.getFullYear(), now.getMonth() - offset, 1);
    const year = monthAnchor.getFullYear();
    const month = monthAnchor.getMonth();
    const growth = 11 - offset;

    pushTxn(new Date(year, month, 3, 12), 'NEFT INWARD REMITTANCE, M/s SHREE TRADERS', null, 425000 + growth * 18000);
    pushTxn(new Date(year, month, 7, 12), 'UPI/QR SETTLEMENT, Retail Collections', null, 120000 + growth * 4000);
    pushTxn(new Date(year, month, 10, 12), 'NEFT OUTWARD VENDOR PAYMENT', 310000 + growth * 9000, null);
    pushTxn(new Date(year, month, 14, 12), 'ACH/NACH EMI HOME LOAN', 28500, null);
    pushTxn(new Date(year, month, 18, 12), 'GST PAYMENT CHALLAN', 65000, null);
    if (offset === 4) {
      pushTxn(new Date(year, month, 16, 12), 'CHQ RET/INSUFFICIENT FUNDS - CHQ 004512', 18000, null);
      pushTxn(new Date(year, month, 17, 12), 'RETURN CHARGES - CHQ RETURN', 590, null);
    }
    pushTxn(new Date(year, month, 22, 12), 'CASH WITHDRAWAL ATM', 15000, null);
    pushTxn(new Date(year, month, 25, 12), 'UPI/EXPENSE, Office Rent & Utilities', 45000, null);
  }

  const fromDate = new Date(now.getFullYear(), now.getMonth() - 11, 1);
  lines.push('HDFC Bank Limited');
  lines.push('Account Statement');
  lines.push('Account No: XXXXXXXX4821');
  lines.push(`Statement Period: ${formatCsvDate(fromDate)} to ${formatCsvDate(now)}`);
  lines.push('Date,Narration,Chq./Ref.No.,Withdrawal Amt.,Deposit Amt.,Closing Balance');
  lines.push(...txRows);
  return lines.join('\n');
}

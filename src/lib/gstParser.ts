import type { Financials, GstJsonSummary, GstReturnType } from '../types';
import { round2 } from './format';

/* ------------------------------------------------------------------ */
/* Low-level tolerant readers for real GST portal JSON shapes          */
/* ------------------------------------------------------------------ */

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function asArray(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  return value === undefined || value === null ? [] : [value];
}

function normalizeKey(key: string): string {
  return key.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/** Case / underscore tolerant property lookup (osup_det, osupDet, Osup Det all match). */
function getField(record: Record<string, unknown> | null | undefined, ...names: string[]): unknown {
  if (!record) return undefined;
  const wanted = names.map(normalizeKey);
  const map = new Map<string, unknown>();
  for (const [key, value] of Object.entries(record)) {
    map.set(normalizeKey(key), value);
  }
  for (const name of wanted) {
    if (map.has(name)) return map.get(name);
  }
  return undefined;
}

function toNumber(value: unknown): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (typeof value !== 'string') return 0;
  let text = value.trim();
  if (!text || text === '-' || text.toLowerCase() === 'null' || text.toLowerCase() === 'na') return 0;
  let negative = false;
  if (/^\(.*\)$/.test(text)) {
    negative = true;
    text = text.slice(1, -1);
  }
  text = text.replace(/[₹,\s]/g, '');
  const parsed = Number.parseFloat(text);
  if (!Number.isFinite(parsed)) return 0;
  return negative ? -Math.abs(parsed) : parsed;
}

function toText(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return '';
}

function sumSpecificTaxHeads(record: Record<string, unknown> | null, keys: string[]): number {
  if (!record) return 0;
  return keys.reduce((total, key) => total + toNumber(getField(record, key)), 0);
}

/** Sum tax head amounts (iamt / camt / samt / cess) across object or array shapes. */
function sumTaxHeads(node: unknown): number {
  if (node === undefined || node === null) return 0;
  if (Array.isArray(node)) return node.reduce((total, item) => total + sumTaxHeads(item), 0);
  const rec = asRecord(node);
  if (!rec) return 0;
  const headKeys = ['iamt', 'camt', 'samt', 'cess', 'csamt'];
  const present = headKeys.filter((key) => getField(rec, key) !== undefined);
  if (present.length > 0) {
    return present.reduce((total, key) => total + toNumber(getField(rec, key)), 0);
  }
  return Object.values(rec).reduce<number>(
    (total, value) => total + (value && typeof value === 'object' ? sumTaxHeads(value) : 0),
    0,
  );
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export interface NormalizedGstPeriod {
  /** MMYYYY (e.g. 032026). */
  period: string;
  /** e.g. Mar 2026. */
  label: string;
  month: number;
  year: number;
}

/** Normalise GST filing period values: MMYYYY, YYYY-MM, MM-YYYY, YYYYMM. */
export function normalizeGstPeriod(raw: unknown): NormalizedGstPeriod | null {
  const text = toText(raw).replace(/[^0-9]/g, '');
  if (!text) return null;
  let month = 0;
  let year = 0;
  if (text.length === 6) {
    const firstTwo = Number(text.slice(0, 2));
    const firstFour = Number(text.slice(0, 4));
    if (firstTwo >= 1 && firstTwo <= 12) {
      month = firstTwo;
      year = Number(text.slice(2));
    } else if (firstFour >= 2000 && firstFour <= 2099) {
      year = firstFour;
      month = Number(text.slice(4));
    }
  } else if (text.length === 8) {
    const y = Number(text.slice(0, 4));
    const m = Number(text.slice(4));
    if (y >= 2000 && y <= 2099 && m >= 1 && m <= 12) {
      year = y;
      month = m;
    }
  }
  if (!month || !year || month < 1 || month > 12 || year < 2000 || year > 2099) return null;
  return {
    period: `${String(month).padStart(2, '0')}${year}`,
    label: `${MONTH_NAMES[month - 1]} ${year}`,
    month,
    year,
  };
}

/* ------------------------------------------------------------------ */
/* Return detection & context extraction                               */
/* ------------------------------------------------------------------ */

function hasAnyKey(record: Record<string, unknown>, names: string[]): boolean {
  return names.some((name) => getField(record, name) !== undefined);
}

const GSTR3B_KEYS = ['sup_details', 'itc_elg'];
const GSTR1_KEYS = ['b2b', 'b2cl', 'b2cs', 'exp', 'cdnr', 'cdnur'];

function findReturnContext(root: Record<string, unknown>): Record<string, unknown> {
  const candidates: Array<Record<string, unknown> | null> = [
    root,
    asRecord(getField(root, 'data')),
    asRecord(getField(root, 'gstr1', 'gstr_1')),
    asRecord(getField(root, 'gstr3b', 'gstr_3b')),
    asRecord(getField(root, 'result')),
    asRecord(getField(root, 'return')),
  ];
  for (const candidate of candidates) {
    if (!candidate) continue;
    if (hasAnyKey(candidate, GSTR3B_KEYS) || hasAnyKey(candidate, GSTR1_KEYS)) return candidate;
  }
  return root;
}

function detectReturnType(
  root: Record<string, unknown>,
  ctx: Record<string, unknown>,
  fileName: string,
  hint?: GstReturnType,
): GstReturnType | null {
  if (hint) return hint;
  if (hasAnyKey(ctx, GSTR3B_KEYS) || hasAnyKey(root, GSTR3B_KEYS)) return 'GSTR-3B';
  if (hasAnyKey(ctx, GSTR1_KEYS) || hasAnyKey(root, GSTR1_KEYS)) return 'GSTR-1';
  const lower = fileName.toLowerCase();
  if (/gstr[\s_-]*3b/.test(lower)) return 'GSTR-3B';
  if (/gstr[\s_-]*1(?![0-9])/.test(lower)) return 'GSTR-1';
  return null;
}

/* ------------------------------------------------------------------ */
/* GSTR-3B extraction                                                  */
/* ------------------------------------------------------------------ */

function extract3bSupplies(supDetails: unknown): { taxableRupees: number; taxRupees: number } {
  let taxableRupees = 0;
  let taxRupees = 0;
  for (const container of asArray(supDetails)) {
    const rec = asRecord(container);
    if (!rec) continue;
    for (const det of asArray(getField(rec, 'osup_det'))) {
      const row = asRecord(det);
      if (!row) continue;
      taxableRupees += toNumber(getField(row, 'txval'));
      taxRupees += sumSpecificTaxHeads(row, ['iamt', 'camt', 'samt']);
    }
    for (const zero of asArray(getField(rec, 'osup_zero'))) {
      const row = asRecord(zero);
      if (row) taxableRupees += toNumber(getField(row, 'txval'));
    }
    for (const nil of asArray(getField(rec, 'osup_nil_exmp', 'osup_nil'))) {
      const row = asRecord(nil);
      if (row) taxableRupees += toNumber(getField(row, 'txval'));
    }
  }
  return { taxableRupees, taxRupees };
}

function extract3bItc(ctx: Record<string, unknown>): number {
  const itcElg = asRecord(getField(ctx, 'itc_elg', 'itcElg'));
  if (!itcElg) return 0;
  const avlNode = getField(itcElg, 'itc_avl', 'itcAvl');
  const revNode = getField(itcElg, 'itc_rev', 'itcRev');
  if (avlNode !== undefined) {
    const available = sumTaxHeads(avlNode);
    const reversed = revNode !== undefined ? sumTaxHeads(revNode) : 0;
    return Math.max(0, available - reversed);
  }
  const netNode = getField(itcElg, 'itc_net', 'itcNet');
  if (netNode !== undefined) return sumTaxHeads(netNode);
  return sumTaxHeads(itcElg);
}

/* ------------------------------------------------------------------ */
/* GSTR-1 extraction                                                   */
/* ------------------------------------------------------------------ */

/** Sum every txval / taxable_value leaf inside an item-detail tree. */
function sumTxvalLeaf(node: unknown): number {
  if (node === undefined || node === null) return 0;
  if (Array.isArray(node)) return node.reduce((total, item) => total + sumTxvalLeaf(item), 0);
  const rec = asRecord(node);
  if (!rec) return 0;
  let total = 0;
  for (const [key, value] of Object.entries(rec)) {
    const normalized = normalizeKey(key);
    if (normalized === 'txval' || normalized === 'taxablevalue') {
      total += toNumber(value);
    } else if (value && typeof value === 'object') {
      total += sumTxvalLeaf(value);
    }
  }
  return total;
}

/** Sum taxable value for one GSTR-1 invoice / note / entry without double counting. */
function sumInvoiceTxval(node: unknown): number {
  if (node === undefined || node === null) return 0;
  if (Array.isArray(node)) return node.reduce((total, item) => total + sumInvoiceTxval(item), 0);
  const rec = asRecord(node);
  if (!rec) return 0;

  const itmDet = getField(rec, 'itm_det', 'itmDet');
  if (itmDet !== undefined) return sumTxvalLeaf(itmDet);

  const itm = getField(rec, 'itm');
  if (Array.isArray(itm)) return itm.reduce<number>((total, item) => total + sumInvoiceTxval(item), 0);

  if (getField(rec, 'txval', 'taxable_value') !== undefined) {
    return toNumber(getField(rec, 'txval', 'taxable_value'));
  }

  const inv = getField(rec, 'inv');
  if (Array.isArray(inv)) return inv.reduce<number>((total, item) => total + sumInvoiceTxval(item), 0);

  const nt = getField(rec, 'nt');
  if (Array.isArray(nt)) return nt.reduce<number>((total, item) => total + sumInvoiceTxval(item), 0);

  return sumTxvalLeaf(rec);
}

function countGstr1Invoices(section: unknown): number {
  let count = 0;
  for (const entry of asArray(section)) {
    const rec = asRecord(entry);
    if (!rec) continue;
    const inv = getField(rec, 'inv');
    if (Array.isArray(inv)) count += inv.length;
    else if (getField(rec, 'inum') !== undefined) count += 1;
    const nt = getField(rec, 'nt');
    if (Array.isArray(nt)) count += nt.length;
  }
  return count;
}

function extractGstr1(ctx: Record<string, unknown>): {
  b2b: number;
  b2cl: number;
  b2cs: number;
  exp: number;
  cdn: number;
  invoiceCount: number;
} {
  const b2b = sumInvoiceTxval(getField(ctx, 'b2b'));
  const b2cl = sumInvoiceTxval(getField(ctx, 'b2cl'));
  const b2cs = sumInvoiceTxval(getField(ctx, 'b2cs'));
  const exp = sumInvoiceTxval(getField(ctx, 'exp'));
  const cdn = sumInvoiceTxval(getField(ctx, 'cdnr')) + sumInvoiceTxval(getField(ctx, 'cdnur'));
  const invoiceCount =
    countGstr1Invoices(getField(ctx, 'b2b')) +
    countGstr1Invoices(getField(ctx, 'b2cl')) +
    countGstr1Invoices(getField(ctx, 'exp')) +
    countGstr1Invoices(getField(ctx, 'cdnr')) +
    countGstr1Invoices(getField(ctx, 'cdnur'));
  return { b2b, b2cl, b2cs, exp, cdn, invoiceCount };
}

/* ------------------------------------------------------------------ */
/* Public parser                                                       */
/* ------------------------------------------------------------------ */

export interface ParseGstJsonOptions {
  fileName?: string;
  sha256?: string;
  uploadedAt?: string;
  docId?: string;
  returnTypeHint?: GstReturnType;
}

/**
 * Parse a real GST portal JSON export (GSTR-3B or GSTR-1). All monetary outputs are in ₹ Lakhs.
 */
export function parseGstJson(text: string, options: ParseGstJsonOptions = {}): GstJsonSummary {
  const trimmed = text.trim();
  if (!trimmed) throw new Error('The selected GST JSON file is empty.');
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    throw new Error('This file is not valid JSON. Upload the .json export downloaded from the GST portal.');
  }
  const root = asRecord(parsed);
  if (!root) throw new Error('Unrecognised GST JSON: the root of the file must be a JSON object.');

  const ctx = findReturnContext(root);
  const fileName = options.fileName ?? 'GST_Return.json';
  const returnType = detectReturnType(root, ctx, fileName, options.returnTypeHint);
  if (!returnType) {
    throw new Error(
      'Could not recognise this JSON as a GSTR-3B or GSTR-1 return. Expected keys like sup_details / itc_elg (GSTR-3B) or b2b / b2cl / b2cs / exp (GSTR-1).',
    );
  }

  const warnings: string[] = [];
  const gstinRaw = toText(getField(ctx, 'gstin') ?? getField(root, 'gstin')).toUpperCase();
  if (!gstinRaw) warnings.push('GSTIN was not found in the JSON — verify this is the original GST portal export.');
  else if (!/^[0-9A-Z]{15}$/.test(gstinRaw)) warnings.push(`GSTIN "${gstinRaw}" does not look like a 15-character GSTIN.`);

  const periodInfo = normalizeGstPeriod(getField(ctx, 'ret_period', 'fp', 'period', 'tax_period') ?? getField(root, 'ret_period', 'fp'));
  if (!periodInfo) warnings.push('Filing period (ret_period / fp) was not found or could not be parsed.');
  const filingDate =
    toText(getField(ctx, 'fil_dt', 'filing_date', 'date_of_filing', 'filed_on', 'filingDate')) ||
    toText(getField(root, 'fil_dt', 'filing_date', 'date_of_filing', 'filed_on')) ||
    undefined;

  const base = {
    fileName,
    returnType,
    gstin: gstinRaw,
    period: periodInfo?.period ?? '000000',
    periodLabel: periodInfo?.label ?? 'Unknown period',
    filingDate,
    sha256: options.sha256 ?? '',
    uploadedAt: options.uploadedAt ?? new Date().toISOString(),
    docId: options.docId,
    warnings,
  };

  if (returnType === 'GSTR-3B') {
    const supDetails = getField(ctx, 'sup_details', 'supDetails') ?? getField(root, 'sup_details', 'supDetails');
    if (supDetails === undefined) warnings.push('sup_details was not found — taxable supplies and tax liability could not be extracted.');
    const { taxableRupees, taxRupees } = extract3bSupplies(supDetails);
    const itcRupees = extract3bItc(ctx);
    if (taxableRupees <= 0) warnings.push('Taxable outward supplies are zero — confirm this is the right return period.');
    return {
      ...base,
      taxableTurnoverLakhs: round2(taxableRupees / 100000),
      taxLiabilityLakhs: round2(taxRupees / 100000),
      eligibleItcLakhs: round2(itcRupees / 100000),
    };
  }

  const g1 = extractGstr1(ctx);
  const totalRupees = g1.b2b + g1.b2cl + g1.b2cs + g1.exp + g1.cdn;
  if (totalRupees <= 0) warnings.push('No taxable value was found across b2b, b2cl, b2cs, exp or cdnr/cdnur.');
  return {
    ...base,
    taxableTurnoverLakhs: round2(totalRupees / 100000),
    taxLiabilityLakhs: 0,
    eligibleItcLakhs: 0,
    b2bLakhs: round2(g1.b2b / 100000),
    b2clLakhs: round2(g1.b2cl / 100000),
    b2csLakhs: round2(g1.b2cs / 100000),
    expLakhs: round2(g1.exp / 100000),
    cdnLakhs: round2(g1.cdn / 100000),
    invoiceCount: g1.invoiceCount,
  };
}

/* ------------------------------------------------------------------ */
/* Financial-series integration helpers                                */
/* ------------------------------------------------------------------ */

export function trailingMonthKeys(now: Date): string[] {
  const keys: string[] = [];
  for (let offset = 11; offset >= 0; offset -= 1) {
    const date = new Date(now.getFullYear(), now.getMonth() - offset, 1);
    keys.push(`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`);
  }
  return keys;
}

export function gstPeriodToMonthKey(period: string): string | null {
  if (!/^\d{6}$/.test(period)) return null;
  const month = Number(period.slice(0, 2));
  const year = Number(period.slice(2));
  if (month < 1 || month > 12 || year < 2000 || year > 2099) return null;
  return `${year}-${String(month).padStart(2, '0')}`;
}

export function isGstPeriodInTrailingWindow(period: string, now: Date): boolean {
  const key = gstPeriodToMonthKey(period);
  return key !== null && trailingMonthKeys(now).includes(key);
}

/** Build the Financials patch that writes the parsed GST return into the 12-month series and ITC ratio. */
export function buildGstFinancialPatch(
  summary: GstJsonSummary,
  financials: Financials,
  now: Date,
): Partial<Financials> {
  const patch: Partial<Financials> = {};
  const monthKey = gstPeriodToMonthKey(summary.period);
  const index = monthKey ? trailingMonthKeys(now).indexOf(monthKey) : -1;

  if (summary.returnType === 'GSTR-3B') {
    if (index >= 0) {
      const next = [...financials.monthlyGstr3b];
      while (next.length < 12) next.push(0);
      next[index] = round2(summary.taxableTurnoverLakhs);
      patch.monthlyGstr3b = next.slice(0, 12);
    }
    if (summary.taxLiabilityLakhs > 0) {
      patch.itcRatioPct = Math.max(
        0,
        Math.min(100, round2((summary.eligibleItcLakhs / summary.taxLiabilityLakhs) * 100)),
      );
      if (summary.taxableTurnoverLakhs > 0) {
        const effectiveRate = round2((summary.taxLiabilityLakhs / summary.taxableTurnoverLakhs) * 100);
        if (effectiveRate > 0 && effectiveRate <= 40) patch.gstRatePct = effectiveRate;
      }
    }
  } else if (index >= 0) {
    const next = [...financials.monthlyGstr1];
    while (next.length < 12) next.push(0);
    next[index] = round2(summary.taxableTurnoverLakhs);
    patch.monthlyGstr1 = next.slice(0, 12);
  }
  return patch;
}

/* ------------------------------------------------------------------ */
/* Sample GSTR-3B generator for instant testing                        */
/* ------------------------------------------------------------------ */

export function buildSampleGstr3bJson(input: {
  gstin?: string;
  period?: string;
  taxableTurnoverLakhs?: number;
  gstRatePct?: number;
  itcRatioPct?: number;
  now?: Date;
}): string {
  const now = input.now ?? new Date();
  const prevMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const defaultPeriod = `${String(prevMonth.getMonth() + 1).padStart(2, '0')}${prevMonth.getFullYear()}`;
  const periodInfo = normalizeGstPeriod(input.period ?? defaultPeriod) ?? normalizeGstPeriod(defaultPeriod);
  const period = periodInfo?.period ?? defaultPeriod;
  const gstin = (input.gstin || '27AAPFU0939F1ZV').toUpperCase();
  const taxableLakhs = Math.max(1, input.taxableTurnoverLakhs ?? 25);
  const gstRate = Math.max(0, Math.min(28, input.gstRatePct && input.gstRatePct > 0 && input.gstRatePct <= 28 ? input.gstRatePct : 18));
  const itcRatio = Math.max(0, Math.min(100, input.itcRatioPct && input.itcRatioPct > 0 ? input.itcRatioPct : 65));

  const taxableRupees = Math.round(taxableLakhs * 100000);
  const outputTax = Math.round((taxableRupees * gstRate) / 100);
  const camt = Math.round(outputTax / 2);
  const samt = outputTax - camt;
  const netItc = Math.round((outputTax * itcRatio) / 100);
  const reversal = Math.round(netItc * 0.03);
  const grossItc = netItc + reversal;
  const itcCgst = Math.round(grossItc / 2);
  const itcSgst = grossItc - itcCgst;
  const revCgst = Math.round(reversal / 2);
  const revSgst = reversal - revCgst;

  const pad = (n: number) => String(n).padStart(2, '0');
  const filingDate = `${pad(Math.min(20, now.getDate()))}-${pad(now.getMonth() + 1)}-${now.getFullYear()}`;

  return JSON.stringify(
    {
      gstin,
      ret_period: period,
      fil_dt: filingDate,
      sup_details: {
        osup_det: {
          txval: taxableRupees,
          iamt: 0,
          camt,
          samt,
          cess: 0,
        },
        osup_zero: { txval: 0, iamt: 0, camt: 0, samt: 0, cess: 0 },
        osup_nil_exmp: { txval: 0 },
        isup_rev: { txval: 0, iamt: 0, camt: 0, samt: 0, cess: 0 },
      },
      itc_elg: {
        itc_avl: [
          { ty: 'IMPG', iamt: 0, camt: itcCgst, samt: itcSgst, cess: 0 },
          { ty: 'ISRC', iamt: 0, camt: 0, samt: 0, cess: 0 },
        ],
        itc_rev: [{ ty: 'RUL', iamt: 0, camt: revCgst, samt: revSgst, cess: 0 }],
      },
    },
    null,
    2,
  );
}

import type { CashBridgeBuckets, StockCategory } from '../types';
import type { FireworksMessage } from './fireworks';
import { round2 } from './format';

export interface VoiceStockItemPreview {
  category: StockCategory;
  name: string;
  amountLakhs: number;
}

export interface VoiceAssetLiabilityPreview {
  type: 'asset' | 'liability';
  name: string;
  valueLakhs: number;
}

export interface VoiceVaultPreview {
  summary: string;
  source: 'ai' | 'local';
  stockItems: VoiceStockItemPreview[];
  cashBridge: Partial<CashBridgeBuckets>;
  eligibleReceivablesLakhs?: number;
  unpaidCreditorsLakhs?: number;
  assetLiabilityItems: VoiceAssetLiabilityPreview[];
  loanRequirementLakhs?: number;
  notes: string[];
}

export function hasVoicePreviewUpdates(preview: VoiceVaultPreview): boolean {
  return (
    preview.stockItems.length > 0 ||
    Object.keys(preview.cashBridge).length > 0 ||
    preview.eligibleReceivablesLakhs !== undefined ||
    preview.unpaidCreditorsLakhs !== undefined ||
    preview.assetLiabilityItems.length > 0 ||
    preview.loanRequirementLakhs !== undefined
  );
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function toFiniteNumber(value: unknown): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (typeof value !== 'string') return 0;
  const cleaned = value.replace(/[₹,\s]/g, '');
  const parsed = Number.parseFloat(cleaned);
  return Number.isFinite(parsed) ? parsed : 0;
}

/** Parse an Indian/Hinglish amount phrase from a clause and return ₹ Lakhs (rounded to 2 decimals). */
export function extractAmountLakhs(clause: string): number | null {
  const withoutPercents = clause.replace(/\d+(?:\.\d+)?\s*%/g, ' ');
  const regex =
    /(?:₹|rs\.?|inr)?\s*(\d[\d,]*(?:\.\d+)?)\s*(crores?|cr\b|करोड़|lakhs?|lacs?|lac|lakh|लाखों|लाख|l\b|thousands?|hazaar|hazar|हज़ार|हजार|k\b)?/i;
  const match = withoutPercents.match(regex);
  if (!match) return null;
  const rawValue = Number.parseFloat(match[1].replace(/,/g, ''));
  if (!Number.isFinite(rawValue) || rawValue <= 0) return null;
  const unit = (match[2] ?? '').toLowerCase();
  let multiplier = 1;
  if (/crore|cr\b|करोड़/.test(unit)) multiplier = 10_000_000;
  else if (/lakh|lac|लाख|l\b/.test(unit)) multiplier = 100_000;
  else if (/thousand|hazaar|hazar|हज़ार|हजार|k\b/.test(unit)) multiplier = 1_000;
  return round2((rawValue * multiplier) / 100_000);
}

function splitClauses(transcript: string): string[] {
  return transcript
    .split(/[,;\n।|]+|\b(?:and|aur|plus)\b|और/gi)
    .map((part) => part.replace(/\s+/g, ' ').trim())
    .filter((part) => part.length > 0);
}

/** Smart deterministic Hindi / Hinglish / English regex parser used when /api/analyze is unavailable. */
export function parseVoiceVaultLocal(transcript: string): VoiceVaultPreview {
  const preview: VoiceVaultPreview = {
    summary: '',
    source: 'local',
    stockItems: [],
    cashBridge: {},
    assetLiabilityItems: [],
    notes: [],
  };
  const clauses = splitClauses(transcript);

  const stockPattern = /\b(stock|inventory|maal|raw\s*material|raw-material|work[\s-]*in[\s-]*progress|wip|finished\s*goods|fg|goods)\b|स्टॉक|माल|कच्चा\s*माल|कच्चे\s*माल|तैयार\s*माल|इन्वेंटरी/i;
  const wipPattern = /\b(work[\s-]*in[\s-]*progress|wip)\b|प्रगति/i;
  const finishedPattern = /\b(finished\s*goods|fg|finished)\b|तैयार\s*माल/i;
  const debtorPattern = /\b(debtor|debtors|receivable|receivables|udhaar|udhar|udhaari|udhari|outstanding|dues)\b|उधार|बकाया|पावना/i;
  const creditSalesPattern = /\b(credit\s*sales?|udhaar\s*sales?|udhar\s*sales?|credit\s*revenue)\b|उधार\s*बिक्री/i;
  const cashBookPattern = /\b(cash\s*book|cashbook|cash\s*sales?|counter\s*cash|cash\s*received|cash\s*collection)\b|कैश\s*बुक|नकद\s*बिक्री|नगद\s*बिक्री|कैश\s*सेल/i;
  const unlinkedPattern = /\b(unlinked|upi|qr|gateway|payment\s*gateway|settlement|settlements|net\s*banking\s*collection)\b|अनलिंक्ड|यूपीआई/i;
  const contraPattern = /\b(contra|offset|offsets|party\s*offset|set[\s-]*off|adjustment)\b|कोंट्रा/i;
  const creditorPattern = /\b(creditor|creditors|payable|payables|unpaid\s*sundry|supplier\s*dues|vendor\s*dues)\b|लेनदार|देय/i;
  const loanNeedPattern = /\b(loan|cc|od|cash\s*credit|working\s*capital|funding|finance|credit\s*facility)\b|लोन|कर्ज|ऋण/i;
  const needWordPattern = /\b(chahiye|chaiye|chahiya|required|require|need|needed|want|apply|applying|raise|arrange|sanction)\b|चाहिए|चाहिये/i;
  const assetPattern = /\b(asset|assets|machinery|machine|plant|property|land|building|vehicle|equipment|furniture|fixed\s*deposit|fd)\b|संपत्ति|मशीन|जमीन|मकान|वाहन|फर्निचर/i;
  const liabilityPattern = /\b(liability|liabilities|existing\s*loan|loan\s*from|borrowing|borrowings|unsecured\s*loan|debt)\b|देनदारी|ऋण/i;

  for (const clause of clauses) {
    const amountLakhs = extractAmountLakhs(clause);
    if (amountLakhs === null || amountLakhs <= 0) continue;
    let matched = false;

    if (stockPattern.test(clause) && !debtorPattern.test(clause) && !cashBookPattern.test(clause)) {
      const category: StockCategory = wipPattern.test(clause)
        ? 'Work-in-Progress'
        : finishedPattern.test(clause)
          ? 'Finished Goods'
          : 'Raw Material';
      preview.stockItems.push({
        category,
        name: `${category} — voice entry`,
        amountLakhs,
      });
      matched = true;
    }

    if (debtorPattern.test(clause)) {
      preview.eligibleReceivablesLakhs = round2((preview.eligibleReceivablesLakhs ?? 0) + amountLakhs);
      matched = true;
    }

    if (creditSalesPattern.test(clause)) {
      preview.cashBridge.creditSales = round2((preview.cashBridge.creditSales ?? 0) + amountLakhs);
      matched = true;
    }
    if (cashBookPattern.test(clause)) {
      preview.cashBridge.cashBookSales = round2((preview.cashBridge.cashBookSales ?? 0) + amountLakhs);
      matched = true;
    }
    if (unlinkedPattern.test(clause)) {
      preview.cashBridge.unlinkedBank = round2((preview.cashBridge.unlinkedBank ?? 0) + amountLakhs);
      matched = true;
    }
    if (contraPattern.test(clause)) {
      preview.cashBridge.contraOffsets = round2((preview.cashBridge.contraOffsets ?? 0) + amountLakhs);
      matched = true;
    }

    if (creditorPattern.test(clause)) {
      preview.unpaidCreditorsLakhs = round2((preview.unpaidCreditorsLakhs ?? 0) + amountLakhs);
      matched = true;
    }

    if (loanNeedPattern.test(clause) && needWordPattern.test(clause)) {
      preview.loanRequirementLakhs = round2((preview.loanRequirementLakhs ?? 0) + amountLakhs);
      matched = true;
    } else if (liabilityPattern.test(clause)) {
      preview.assetLiabilityItems.push({
        type: 'liability',
        name: 'Liability — voice entry',
        valueLakhs: amountLakhs,
      });
      matched = true;
    } else if (assetPattern.test(clause)) {
      preview.assetLiabilityItems.push({
        type: 'asset',
        name: 'Asset — voice entry',
        valueLakhs: amountLakhs,
      });
      matched = true;
    }

    if (!matched) {
      // Unclassified amount — keep an advisory note instead of guessing.
      preview.notes.push(`Could not classify "${clause.slice(0, 80)}" — edit or ignore this item in the preview.`);
    }
  }

  const parts: string[] = [];
  if (preview.stockItems.length > 0) {
    const total = round2(preview.stockItems.reduce((sum, item) => sum + item.amountLakhs, 0));
    parts.push(`${preview.stockItems.length} stock item(s) worth ₹${total} L`);
  }
  if (Object.keys(preview.cashBridge).length > 0) parts.push('cash bridge buckets');
  if (preview.eligibleReceivablesLakhs !== undefined) parts.push(`debtors ₹${preview.eligibleReceivablesLakhs} L`);
  if (preview.unpaidCreditorsLakhs !== undefined) parts.push(`creditors ₹${preview.unpaidCreditorsLakhs} L`);
  if (preview.assetLiabilityItems.length > 0) parts.push(`${preview.assetLiabilityItems.length} A&L item(s)`);
  if (preview.loanRequirementLakhs !== undefined) parts.push(`loan requirement ₹${preview.loanRequirementLakhs} L`);

  preview.summary =
    parts.length > 0
      ? `Detected ${parts.join(' · ')} from your voice / text update.`
      : 'No structured vault updates could be detected. Mention stock, debtors, cash sales, unlinked UPI, assets or a loan requirement with an amount.';
  if (!hasVoicePreviewUpdates(preview)) {
    preview.notes.push('Example: "Aaj 6 lakh raw material stock aaya, 1.5 lakh udhaar debtors hai, 45 hazaar cash book sales hai, aur 25 lakh CC loan chahiye."');
  } else {
    preview.notes.push('Parsed locally with the Hinglish regex engine — review every number before applying.');
  }
  return preview;
}

export function buildVoiceExtractionMessages(transcript: string): FireworksMessage[] {
  const system = `You are the Speak-to-Vault extractor inside SME Credit Locker for Indian MSMEs. Convert the user's Hindi / Hinglish / English business update into STRICT JSON only (no markdown, no prose).

Return exactly this JSON shape:
{
  "summary": string,
  "stockItems": [{ "category": "Raw Material" | "Work-in-Progress" | "Finished Goods", "name": string, "amountLakhs": number }],
  "cashBridge": { "cashBookSales"?: number, "creditSales"?: number, "unlinkedBank"?: number, "contraOffsets"?: number },
  "eligibleReceivablesLakhs"?: number,
  "unpaidCreditorsLakhs"?: number,
  "assetLiabilityItems": [{ "type": "asset" | "liability", "name": string, "valueLakhs": number }],
  "loanRequirementLakhs"?: number,
  "notes": string[]
}

Rules:
- All monetary values in the JSON are in ₹ Lakhs (1 lakh = 100,000 rupees; 1 hazaar/thousand = 1,000 rupees; 1 crore = 100 lakhs).
- "udhaar / debtors / receivables" -> eligibleReceivablesLakhs (and creditSales if described as credit sales).
- "cash book / cash sales / counter cash" -> cashBridge.cashBookSales.
- "UPI / QR / gateway / unlinked settlement" -> cashBridge.unlinkedBank.
- "contra / party offset / set-off" -> cashBridge.contraOffsets.
- Stock / raw material / WIP / finished goods -> stockItems with the rupee amount converted to amountLakhs.
- Existing assets (machinery, land, vehicle, FD) or liabilities/borrowings -> assetLiabilityItems.
- A requested / needed loan / CC / OD / working capital facility ("chahiye", "need", "required") -> loanRequirementLakhs (NOT a liability).
- Only include fields explicitly mentioned; omit unmentioned optional fields and use empty arrays when none.
- Never invent numbers or documents.`;
  return [
    { role: 'system', content: system },
    { role: 'user', content: `Business update transcript:\n"""${transcript.trim()}"""\n\nReturn JSON only.` },
  ];
}

/** Parse the AI JSON response into a safe VoiceVaultPreview. Throws when the response is not valid JSON. */
export function parseAiVoicePreview(content: string, transcript: string): VoiceVaultPreview {
  const cleaned = content
    .trim()
    .replace(/^```(?:json)?/i, '')
    .replace(/```$/i, '')
    .trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('AI response did not contain a JSON object.');
  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned.slice(start, end + 1));
  } catch {
    throw new Error('AI response was not valid JSON.');
  }
  const obj = asRecord(parsed);
  if (!obj) throw new Error('AI response JSON was not an object.');

  const preview: VoiceVaultPreview = {
    summary: typeof obj.summary === 'string' && obj.summary.trim() ? obj.summary.trim() : 'AI extracted vault updates from your voice note.',
    source: 'ai',
    stockItems: [],
    cashBridge: {},
    assetLiabilityItems: [],
    notes: [],
  };

  const rawStock = Array.isArray(obj.stockItems) ? obj.stockItems : Array.isArray(obj.stock_items) ? obj.stock_items : [];
  for (const item of rawStock) {
    const rec = asRecord(item);
    if (!rec) continue;
    const rawCategory = String(rec.category ?? rec.type ?? 'Raw Material').toLowerCase();
    const category: StockCategory = /work|wip/.test(rawCategory)
      ? 'Work-in-Progress'
      : /finished|\bfg\b/.test(rawCategory)
        ? 'Finished Goods'
        : 'Raw Material';
    const amountLakhs = toFiniteNumber(rec.amountLakhs ?? rec.amount_lakhs ?? rec.valueLakhs);
    if (amountLakhs > 0) {
      preview.stockItems.push({
        category,
        name: typeof rec.name === 'string' && rec.name.trim() ? rec.name.trim() : `${category} — voice entry`,
        amountLakhs: round2(amountLakhs),
      });
    }
  }

  const rawBridge = asRecord(obj.cashBridge ?? obj.cash_bridge);
  if (rawBridge) {
    const map: Array<[keyof CashBridgeBuckets, string[]]> = [
      ['cashBookSales', ['cashBookSales', 'cash_book_sales']],
      ['creditSales', ['creditSales', 'credit_sales']],
      ['unlinkedBank', ['unlinkedBank', 'unlinked_bank']],
      ['contraOffsets', ['contraOffsets', 'contra_offsets']],
    ];
    for (const [key, aliases] of map) {
      for (const alias of aliases) {
        const value = toFiniteNumber(rawBridge[alias]);
        if (value > 0) {
          preview.cashBridge[key] = round2(value);
          break;
        }
      }
    }
  }

  const receivables = toFiniteNumber(obj.eligibleReceivablesLakhs ?? obj.eligible_receivables_lakhs ?? obj.debtorsLakhs);
  if (receivables > 0) preview.eligibleReceivablesLakhs = round2(receivables);
  const creditors = toFiniteNumber(obj.unpaidCreditorsLakhs ?? obj.unpaid_creditors_lakhs ?? obj.payablesLakhs);
  if (creditors > 0) preview.unpaidCreditorsLakhs = round2(creditors);

  const rawAssets = Array.isArray(obj.assetLiabilityItems)
    ? obj.assetLiabilityItems
    : Array.isArray(obj.asset_liability_items)
      ? obj.asset_liability_items
      : [];
  for (const item of rawAssets) {
    const rec = asRecord(item);
    if (!rec) continue;
    const type = String(rec.type ?? 'asset').toLowerCase() === 'liability' ? 'liability' : 'asset';
    const valueLakhs = toFiniteNumber(rec.valueLakhs ?? rec.value_lakhs ?? rec.value ?? rec.amountLakhs);
    if (valueLakhs > 0) {
      preview.assetLiabilityItems.push({
        type,
        name: typeof rec.name === 'string' && rec.name.trim() ? rec.name.trim() : `${type === 'asset' ? 'Asset' : 'Liability'} — voice entry`,
        valueLakhs: round2(valueLakhs),
      });
    }
  }

  const loanReq = toFiniteNumber(obj.loanRequirementLakhs ?? obj.loan_requirement_lakhs ?? obj.loanLakhs);
  if (loanReq > 0) preview.loanRequirementLakhs = round2(loanReq);

  if (Array.isArray(obj.notes)) {
    preview.notes = obj.notes.filter((note): note is string => typeof note === 'string' && note.trim().length > 0);
  }
  if (!hasVoicePreviewUpdates(preview)) {
    // AI returned nothing usable — fall back to the deterministic parser.
    const local = parseVoiceVaultLocal(transcript);
    local.notes.unshift('AI response had no structured updates — used the local Hinglish parser instead.');
    return local;
  }
  return preview;
}

import type { Profile, StockCategory, StockDPResult, StockItem, StockStatement } from '../types';
import { BRAND_MARK_SVG, downloadText, printHtmlDocument, wrapPrintDocument } from './files';
import { callFireworksAuto } from './fireworks';
import {
  clamp,
  escapeHtml,
  formatDate,
  formatDateTime,
  formatLakhs,
  formatNumberIN,
  formatPct,
  makeId,
  round2,
} from './format';

const DAY_MS = 86_400_000;
export const IRACP_STALE_DAYS = 90;
export const IRACP_APPROACHING_DAYS = 60;

/* ------------------------------------------------------------------ */
/* Drawing Power engine                                                */
/* ------------------------------------------------------------------ */

export function itemStockValueLakhs(item: Pick<StockItem, 'quantity' | 'unitCost' | 'marketValue'>): number {
  const qty = Math.max(0, Number(item.quantity) || 0);
  const cost = Math.max(0, Number(item.unitCost) || 0);
  const market = Math.max(0, Number(item.marketValue) || 0);
  const lower = market > 0 ? Math.min(cost, market) : cost;
  return (qty * lower) / 100000;
}

export function computeStockDP(stock: StockStatement, now: Date = new Date()): StockDPResult {
  let totalRupees = 0;
  const itemValues: Record<string, number> = {};
  stock.items.forEach((item) => {
    const value = itemStockValueLakhs(item);
    itemValues[item.id] = round2(value);
    totalRupees += value;
  });

  const totalStockValue = round2(totalRupees);
  const unpaidCreditors = Math.max(0, round2(Number(stock.unpaidCreditors) || 0));
  const paidStockValue = Math.max(0, round2(totalStockValue - unpaidCreditors));
  const bankMarginPct = clamp(Number(stock.bankMarginPct) || 0, 0, 100);
  const bankMarginAmount = round2((paidStockValue * bankMarginPct) / 100);
  const stockDrawingPower = Math.max(0, round2(paidStockValue - bankMarginAmount));

  const eligibleReceivables = Math.max(0, round2(Number(stock.eligibleReceivables) || 0));
  const receivableMarginPct = clamp(Number(stock.receivableMarginPct) || 0, 0, 100);
  const eligibleReceivablesAfterMargin = Math.max(
    0,
    round2(eligibleReceivables * (1 - receivableMarginPct / 100)),
  );
  const finalDrawingPower = round2(stockDrawingPower + eligibleReceivablesAfterMargin);

  let statementAgeDays = 0;
  const parsedDate = new Date(stock.statementDate);
  if (!Number.isNaN(parsedDate.getTime())) {
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const statementDay = new Date(
      parsedDate.getFullYear(),
      parsedDate.getMonth(),
      parsedDate.getDate(),
    ).getTime();
    statementAgeDays = Math.max(0, Math.floor((today - statementDay) / DAY_MS));
  }

  const staleness: StockDPResult['staleness'] =
    statementAgeDays >= IRACP_STALE_DAYS
      ? 'stale'
      : statementAgeDays >= IRACP_APPROACHING_DAYS
        ? 'approaching'
        : 'fresh';
  const stalenessLabel =
    staleness === 'stale'
      ? `Stale — ${statementAgeDays} days old (exceeds 90-day RBI IRACP norm)`
      : staleness === 'approaching'
        ? `Approaching limit — ${statementAgeDays} days old`
        : `Fresh — ${statementAgeDays} days old`;
  const daysToStale = Math.max(0, IRACP_STALE_DAYS - statementAgeDays);

  return {
    totalStockValue,
    unpaidCreditors,
    paidStockValue,
    bankMarginPct,
    bankMarginAmount,
    stockDrawingPower,
    eligibleReceivables,
    receivableMarginPct,
    eligibleReceivablesAfterMargin,
    finalDrawingPower,
    statementAgeDays,
    staleness,
    stalenessLabel,
    daysToStale,
    itemValues,
  };
}

export function stockCategoryBadge(category: StockCategory): 'Raw Material' | 'WIP' | 'Finished Goods' {
  if (category === 'Raw Material') return 'Raw Material';
  if (category === 'Work-in-Progress') return 'WIP';
  return 'Finished Goods';
}

/* ------------------------------------------------------------------ */
/* Plain-text stock structuring: local parser + Fireworks Nexus        */
/* ------------------------------------------------------------------ */

const UNIT_PATTERN =
  'kg|kgs|mt|tonnes?|tons?|units?|nos?|pcs|pieces?|litres?|ltr|rolls?|boxes?|bags?|cartons?|sets?|pairs?|dozen|dozen|meters?|mtr';

function parseNumericToken(raw: string): number | null {
  const cleaned = raw.replace(/[₹,\s]/g, '').replace(/^(rs\.?|inr)/i, '');
  if (cleaned === '' || !/^-?\d+(\.\d+)?$/.test(cleaned)) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

function detectCategory(text: string): StockCategory {
  const lower = text.toLowerCase();
  if (/work[\s-]*in[\s-]*progress|\bwip\b|semi[\s-]*finished/.test(lower)) return 'Work-in-Progress';
  if (/\braw\b|raw[\s-]*material|\brm\b/.test(lower)) return 'Raw Material';
  if (/finish(ed)?[\s-]*goods|\bfg\b|ready[\s-]*stock|packed/.test(lower)) return 'Finished Goods';
  return 'Finished Goods';
}

export interface LocalStockParseResult {
  items: StockItem[];
  skipped: string[];
}

/** Smart deterministic parser for pasted shop goods lists (fallback for Fireworks). */
export function parseStockTextLocally(text: string): LocalStockParseResult {
  const items: StockItem[] = [];
  const skipped: string[] = [];

  text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .forEach((line) => {
      if (!/\d/.test(line) || /^[-=]+$/.test(line)) return;
      const parts = line.split('|').map((part) => part.trim());
      const category = detectCategory(line);
      const costLabelMatch = line.match(
        /(?:unit\s*)?(?:cost|rate|purchase(?:\s*price)?)\s*[:=@]?\s*(?:₹|rs\.?|inr)?\s*([\d,]+(?:\.\d+)?)/i,
      );
      const marketLabelMatch = line.match(
        /(?:market(?:\s*value)?|mrp|selling(?:\s*price)?)\s*[:=@]?\s*(?:₹|rs\.?|inr)?\s*([\d,]+(?:\.\d+)?)/i,
      );
      const qtyLabelMatch = line.match(
        /(?:qty|quantity)\s*[:=]?\s*(\d+(?:\.\d+)?)\s*(?:${UNIT_PATTERN})?/i,
      );
      const qtyUnitMatch = line.match(new RegExp(`(\\d+(?:\\.\\d+)?)\\s*(?:${UNIT_PATTERN})`, 'i'));

      let quantity: number | null = qtyLabelMatch ? parseNumericToken(qtyLabelMatch[1]) : null;
      let cost: number | null = costLabelMatch ? parseNumericToken(costLabelMatch[1]) : null;
      let market: number | null = marketLabelMatch ? parseNumericToken(marketLabelMatch[1]) : null;

      if (quantity === null && qtyUnitMatch) quantity = parseNumericToken(qtyUnitMatch[1]);

      // Pipe-table fallback: Name | 20 MT | Raw Material | 52000 | 54500
      if (parts.length >= 3) {
        if (quantity === null) {
          const qtyPart = parts.find((part, index) => index > 0 && new RegExp(`^\\d+(?:\\.\\d+)?(?:\\s*(?:${UNIT_PATTERN}))?$`, 'i').test(part));
          if (qtyPart) quantity = parseNumericToken(qtyPart.match(/^\d+(?:\.\d+)?/)?.[0] ?? '');
        }
        const numericParts = parts
          .slice(1)
          .filter((part) => /^[₹]?\s*(?:rs\.?|inr)?\s*[\d,]+(?:\.\d+)?$/i.test(part))
          .map((part) => parseNumericToken(part))
          .filter((value): value is number => value !== null);
        if (cost === null && numericParts.length > 0) {
          // If the only number is the quantity part, don't reuse it as cost.
          const qtyNumber = quantity;
          const withoutQty = numericParts.filter((value) => value !== qtyNumber);
          if (withoutQty.length > 0) cost = withoutQty[0];
          if (market === null && withoutQty.length > 1) market = withoutQty[1];
        }
      }

      if (quantity === null || quantity <= 0 || cost === null || cost <= 0) {
        skipped.push(line);
        return;
      }

      let name = parts[0];
      if (parts.length === 1) {
        const cutoffCandidates = [qtyLabelMatch?.index, qtyUnitMatch?.index].filter(
          (value): value is number => typeof value === 'number' && value > 0,
        );
        const cutoff = cutoffCandidates.length > 0 ? Math.min(...cutoffCandidates) : line.length;
        name = line.slice(0, cutoff);
      }
      name = name
        .replace(/^(raw\s*material|finished\s*goods|work[\s-]*in[\s-]*progress|wip)\s*[:\-]?\s*/i, '')
        .replace(/\b(cost|rate|market|mrp|qty|quantity)\b.*$/i, '')
        .replace(/[:\-–|,]+$/g, '')
        .replace(/\s{2,}/g, ' ')
        .trim();
      if (!name) name = parts[0] || 'Stock item';

      items.push({
        id: makeId('stk'),
        category,
        name: name.slice(0, 80),
        quantity: round2(quantity),
        unitCost: round2(cost),
        marketValue: round2(market !== null && market > 0 ? market : cost),
      });
    });

  return { items, skipped };
}

function normalizeAiCategory(value: unknown): StockCategory {
  const lower = String(value ?? '').toLowerCase();
  if (lower.includes('raw') || lower === 'rm') return 'Raw Material';
  if (lower.includes('wip') || lower.includes('progress') || lower.includes('semi')) return 'Work-in-Progress';
  return 'Finished Goods';
}

function parseAiStockJson(content: string): StockItem[] {
  const cleaned = content.replace(/```json/gi, '').replace(/```/g, '').trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  const candidate = start >= 0 && end > start ? cleaned.slice(start, end + 1) : cleaned;
  const parsed: unknown = JSON.parse(candidate);
  const rawItems = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === 'object' && Array.isArray((parsed as { items?: unknown[] }).items)
      ? (parsed as { items: unknown[] }).items
      : [];
  const items: StockItem[] = [];
  rawItems.slice(0, 120).forEach((raw) => {
    if (!raw || typeof raw !== 'object') return;
    const record = raw as Record<string, unknown>;
    const name = String(record.name ?? record.item ?? record.description ?? '').trim();
    const quantity = Number(record.quantity ?? record.qty ?? 0);
    const unitCost = Number(record.unitCost ?? record.unit_cost ?? record.cost ?? record.rate ?? 0);
    const marketValue = Number(record.marketValue ?? record.market_value ?? record.market ?? record.mrp ?? unitCost);
    if (!name || !Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(unitCost) || unitCost <= 0) return;
    items.push({
      id: makeId('stk'),
      category: normalizeAiCategory(record.category),
      name: name.slice(0, 80),
      quantity: round2(quantity),
      unitCost: round2(unitCost),
      marketValue: round2(Number.isFinite(marketValue) && marketValue > 0 ? marketValue : unitCost),
    });
  });
  return items;
}

export interface StockStructureResult {
  items: StockItem[];
  mode: 'fireworks' | 'local';
  modelLabel: string;
  note?: string;
  skipped?: string[];
}

/**
 * Structure a plain-text goods list into inventory rows. Uses Fireworks Nexus
 * (browser key or /api/analyze proxy) when available and falls back to the
 * deterministic local parser on any failure or when no AI engine is connected.
 */
export async function structureStockText(
  text: string,
  options: { apiKey: string; proxyAvailable: boolean },
): Promise<StockStructureResult> {
  const trimmed = text.trim();
  if (!trimmed) throw new Error('Paste a plain-text list of shop goods first.');

  const engineConnected = Boolean(options.apiKey.trim()) || options.proxyAvailable;
  if (engineConnected) {
    try {
      const response = await callFireworksAuto(options.apiKey, [
        {
          role: 'system',
          content:
            'You convert an Indian shop / factory goods list into inventory rows for a bank stock statement. Return ONLY strict JSON of the form {"items":[{"category":"Raw Material"|"Work-in-Progress"|"Finished Goods","name":"string","quantity":number,"unitCost":number,"marketValue":number}]}. quantity is the number of units; unitCost and marketValue are per-unit prices in Indian Rupees (INR). Infer sensible categories. Do not include markdown fences or commentary.',
        },
        { role: 'user', content: trimmed.slice(0, 6000) },
      ], { maxTokens: 1300, temperature: 0.1 });
      const items = parseAiStockJson(response.content);
      if (items.length === 0) throw new Error('Fireworks returned no usable stock rows.');
      return {
        items,
        mode: 'fireworks',
        modelLabel: `Fireworks Nexus Live (${response.model})`,
      };
    } catch (error) {
      const local = parseStockTextLocally(trimmed);
      if (local.items.length === 0) throw error;
      return {
        items: local.items,
        mode: 'local',
        modelLabel: 'Local Stock Parser (fallback)',
        note: `AI structuring was unavailable — used the deterministic local parser. ${error instanceof Error ? error.message : ''}`.trim(),
        skipped: local.skipped,
      };
    }
  }

  const local = parseStockTextLocally(trimmed);
  if (local.items.length === 0) {
    throw new Error(
      'Could not find any complete item rows. Use one item per line, e.g. "TMT Bars 12mm | 20 MT | Raw Material | cost 52000 | market 54500" or "Copper Wire 500 kg cost 420 market 460".',
    );
  }
  return {
    items: local.items,
    mode: 'local',
    modelLabel: 'Local Stock Parser',
    note: local.skipped.length > 0 ? `${local.skipped.length} line(s) could not be parsed and were skipped.` : undefined,
    skipped: local.skipped,
  };
}

/* ------------------------------------------------------------------ */
/* Printable bank stock statement (SBI CC/OD format)                   */
/* ------------------------------------------------------------------ */

export function buildStockStatementBodyHtml(
  profile: Profile,
  stock: StockStatement,
  result: StockDPResult,
  now: Date,
): string {
  const rows = stock.items
    .map((item) => {
      const value = result.itemValues[item.id] ?? 0;
      const lowerOf = Math.min(item.unitCost, item.marketValue || item.unitCost);
      return `
        <tr>
          <td>${escapeHtml(stockCategoryBadge(item.category))}</td>
          <td><strong>${escapeHtml(item.name)}</strong></td>
          <td class="num">${formatNumberIN(item.quantity, 2)}</td>
          <td class="num">${formatNumberIN(item.unitCost, 2)}</td>
          <td class="num">${formatNumberIN(item.marketValue, 2)}</td>
          <td class="num">${formatNumberIN(lowerOf, 2)}</td>
          <td class="num"><strong>${formatNumberIN(value, 2)}</strong></td>
        </tr>`;
    })
    .join('');

  const stalenessClass =
    result.staleness === 'stale'
      ? 'pill-red'
      : result.staleness === 'approaching'
        ? 'pill-amber'
        : 'pill-green';

  return `
  <div class="sheet">
    <div class="sheet-head">
      <div class="brand">
        <div class="brand-mark">${BRAND_MARK_SVG}</div>
        <div>
          <h1>Bank-Ready Stock Statement &amp; Drawing Power</h1>
          <p>SBI CC/OD format · Borrower-prepared working-capital statement</p>
        </div>
      </div>
      <div class="head-right">
        <span class="pill ${stalenessClass}">RBI IRACP · ${escapeHtml(result.staleness.toUpperCase())}</span>
        <div style="margin-top:8px;">Statement date ${escapeHtml(formatDate(stock.statementDate))}<br/>Generated ${escapeHtml(formatDateTime(now))}</div>
      </div>
    </div>
    <div class="sheet-body">
      <div class="sandbox-note"><strong>Borrower-prepared statement.</strong> Prepared from the SME's stock statement builder for working-capital assessment. Monetary totals are in ₹ Lakhs; unit cost and market value are per-unit prices in ₹. RBI IRACP freshness is measured against a 90-day stock-statement norm. Not a bank-sanctioned document.</div>

      <div class="grid">
        <div>
          <div class="kv"><div class="k">Borrower</div><div class="v">${escapeHtml(profile.legalName)}</div></div>
          <div class="kv"><div class="k">Entity / segment</div><div class="v">${escapeHtml(profile.entityType)} · ${escapeHtml(profile.segment)}</div></div>
          <div class="kv"><div class="k">GSTIN / PAN</div><div class="v mono">${escapeHtml(profile.gstin)} · ${escapeHtml(profile.pan)}</div></div>
        </div>
        <div>
          <div class="kv"><div class="k">Facility</div><div class="v">Cash Credit / Overdraft (CC/OD) — stock &amp; receivables drawing power</div></div>
          <div class="kv"><div class="k">Statement date / age</div><div class="v">${escapeHtml(formatDate(stock.statementDate))} · ${result.statementAgeDays} days old</div></div>
          <div class="kv"><div class="k">IRACP freshness</div><div class="v">${escapeHtml(result.stalenessLabel)}</div></div>
        </div>
      </div>

      <div class="section">
        <h2>1. Stock statement (valued at lower of cost or market value)</h2>
        <table>
          <thead><tr><th>Category</th><th>Item</th><th class="num">Qty</th><th class="num">Unit cost (₹)</th><th class="num">Market / unit (₹)</th><th class="num">Lower (₹)</th><th class="num">Value (₹ L)</th></tr></thead>
          <tbody>
            ${rows || '<tr><td colspan="7">No inventory items.</td></tr>'}
            <tr class="total-row"><td colspan="6">Total Stock Value [A] — lower of cost or market</td><td class="num">${formatNumberIN(result.totalStockValue, 2)}</td></tr>
          </tbody>
        </table>
      </div>

      <div class="section keep">
        <h2>2. Drawing power computation</h2>
        <table>
          <thead><tr><th>Particulars</th><th class="num">₹ Lakhs</th></tr></thead>
          <tbody>
            <tr><td><strong>A. Total stock value</strong> (lower of cost or market value)</td><td class="num">${formatNumberIN(result.totalStockValue, 2)}</td></tr>
            <tr><td>B. Less: Unpaid sundry creditors</td><td class="num">− ${formatNumberIN(result.unpaidCreditors, 2)}</td></tr>
            <tr><td><strong>C. Paid stock value</strong> (A − B)</td><td class="num">${formatNumberIN(result.paidStockValue, 2)}</td></tr>
            <tr><td>D. Less: Bank margin @ ${formatNumberIN(result.bankMarginPct, 0)}% of paid stock</td><td class="num">− ${formatNumberIN(result.bankMarginAmount, 2)}</td></tr>
            <tr><td><strong>E. Net stock drawing power</strong> (C − D)</td><td class="num">${formatNumberIN(result.stockDrawingPower, 2)}</td></tr>
            <tr><td>F. Eligible receivables (&lt; 90 days)</td><td class="num">${formatNumberIN(result.eligibleReceivables, 2)}</td></tr>
            <tr><td>G. Less: Receivable margin @ ${formatNumberIN(result.receivableMarginPct, 0)}%</td><td class="num">− ${formatNumberIN(result.eligibleReceivables - result.eligibleReceivablesAfterMargin, 2)}</td></tr>
            <tr><td><strong>H. Eligible receivables after margin</strong> (F − G)</td><td class="num">${formatNumberIN(result.eligibleReceivablesAfterMargin, 2)}</td></tr>
            <tr class="total-row"><td>FINAL ELIGIBLE DRAWING POWER (E + H)</td><td class="num">${formatNumberIN(result.finalDrawingPower, 2)}</td></tr>
          </tbody>
        </table>
        <div class="eq" style="margin-top:14px;">
          <div class="item"><div class="lbl">Stock DP</div><div class="val">${formatLakhs(result.stockDrawingPower)}</div></div>
          <div class="item"><div class="lbl">Receivables DP</div><div class="val">${formatLakhs(result.eligibleReceivablesAfterMargin)}</div></div>
          <div class="item net"><div class="lbl">Final eligible drawing power</div><div class="val">${formatLakhs(result.finalDrawingPower)}</div></div>
        </div>
        <p class="muted" style="margin-top:8px;font-size:10px;">Final DP = Paid stock × (1 − bank margin ${formatPct(result.bankMarginPct, 0)}) + Eligible receivables &lt; 90 days × (1 − receivable margin ${formatPct(result.receivableMarginPct, 0)}). Stock statement age is ${result.statementAgeDays} days; ${result.staleness === 'stale' ? 'it exceeds the 90-day RBI IRACP freshness norm and must be refreshed.' : `${result.daysToStale} days remain before the 90-day RBI IRACP freshness limit.`}</p>
      </div>

      <div class="sign-row">
        <div class="sign">Borrower / authorised signatory<br/><span class="muted">${escapeHtml(profile.legalName)}</span></div>
        <div class="sign">Bank credit officer — verification<br/><span class="muted">Stock &amp; book-debt verification pending</span></div>
      </div>

      <div class="footer">
        Generated by SME Credit Locker — Stock Statement &amp; Drawing Power Builder (by BOM Protocol · sme.bom.ae) on ${escapeHtml(formatDateTime(now))}. Values are based on borrower-entered / AI-structured inventory and receivables. Banks must independently verify stock, creditors and receivables before sanction or disbursement.
      </div>
    </div>
  </div>`;
}

export function printStockStatement(
  profile: Profile,
  stock: StockStatement,
  result: StockDPResult,
  now: Date,
): boolean {
  const body = buildStockStatementBodyHtml(profile, stock, result, now);
  return printHtmlDocument(`Bank Stock Statement & Drawing Power — ${profile.legalName}`, body, true);
}

export function downloadStockStatementHtml(
  profile: Profile,
  stock: StockStatement,
  result: StockDPResult,
  now: Date,
): void {
  const body = buildStockStatementBodyHtml(profile, stock, result, now);
  const html = wrapPrintDocument(`Bank Stock Statement & Drawing Power — ${profile.legalName}`, body);
  downloadText(
    `Stock-Statement-DP_${profile.id}_${new Date(now).toISOString().slice(0, 10)}.html`,
    html,
    'text/html;charset=utf-8',
  );
}

import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  Clock,
  Download,
  Loader2,
  Package,
  Plus,
  Printer,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  formatDate,
  formatDateTime,
  formatLakhs,
  formatNumberIN,
  makeId,
  round2,
} from '../lib/format';
import {
  IRACP_STALE_DAYS,
  computeStockDP,
  downloadStockStatementHtml,
  printStockStatement,
  stockCategoryBadge,
  structureStockText,
} from '../lib/stock';
import type { StockCategory, StockItem, StockStatement } from '../types';
import { ForexHelper } from '../components/ForexHelper';
import { SpeakToVaultBar } from '../components/SpeakToVault';
import { Badge, Button, ProgressBar, cn } from '../components/ui';

const STOCK_CATEGORIES: StockCategory[] = ['Raw Material', 'Work-in-Progress', 'Finished Goods'];

const SAMPLE_GOODS_TEXT = `TMT Bars 12mm | 20 MT | Raw Material | cost 52000 | market 54500
Copper Wire 2.5mm | 500 kg | Raw Material | cost 420 | market 460
Machined Brackets | 300 pcs | Work-in-Progress | cost 1200 | market 1350
LED Panel Housings | 450 pcs | Finished Goods | cost 2400 | market 2650
Stainless Steel Fasteners | 8000 pcs | Finished Goods | cost 48 | market 54`;

function dateInputValue(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return new Date().toISOString().slice(0, 10);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function cloneStatement(statement: StockStatement): StockStatement {
  return {
    ...statement,
    items: statement.items.map((item) => ({ ...item })),
  };
}

export function StockDPPage() {
  const { profile, now, settings, proxyAvailable, updateStockStatement, toast } = useApp();
  const [draft, setDraft] = useState<StockStatement>(() => cloneStatement(profile.stockStatement));
  const [pasteText, setPasteText] = useState('');
  const [structuring, setStructuring] = useState(false);
  const [structureNote, setStructureNote] = useState<string | null>(null);
  const [structureError, setStructureError] = useState<string | null>(null);
  const [lastStructuredBy, setLastStructuredBy] = useState<'fireworks' | 'local' | null>(
    profile.stockStatement.lastStructuredBy === 'manual' ? null : profile.stockStatement.lastStructuredBy ?? null,
  );

  useEffect(() => {
    setDraft(cloneStatement(profile.stockStatement));
    setLastStructuredBy(
      profile.stockStatement.lastStructuredBy === 'manual' ? null : profile.stockStatement.lastStructuredBy ?? null,
    );
    setStructureNote(null);
    setStructureError(null);
    setPasteText('');
  }, [profile.id, profile.stockStatement]);

  const result = useMemo(() => computeStockDP(draft, now), [draft, now]);
  const dirty = JSON.stringify(draft) !== JSON.stringify(profile.stockStatement);
  const engineLive = Boolean(settings.fireworksApiKey) || proxyAvailable;

  const updateItem = (id: string, patch: Partial<StockItem>) => {
    setDraft((prev) => ({
      ...prev,
      items: prev.items.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    }));
  };

  const addItem = () => {
    setDraft((prev) => ({
      ...prev,
      items: [
        ...prev.items,
        { id: makeId('stk'), category: 'Raw Material', name: 'New inventory item', quantity: 1, unitCost: 0, marketValue: 0 },
      ],
    }));
    setLastStructuredBy(null);
  };

  const removeItem = (id: string) => {
    setDraft((prev) => ({ ...prev, items: prev.items.filter((item) => item.id !== id) }));
  };

  const handleStructure = async () => {
    setStructureError(null);
    setStructureNote(null);
    if (!pasteText.trim()) {
      setStructureError('Paste a plain-text list of shop goods first, or click “Load sample goods list”.');
      return;
    }
    setStructuring(true);
    try {
      const response = await structureStockText(pasteText, {
        apiKey: settings.fireworksApiKey,
        proxyAvailable,
      });
      setDraft((prev) => ({
        ...prev,
        items: response.items,
        lastStructuredBy: response.mode,
        lastStructuredAt: new Date().toISOString(),
      }));
      setLastStructuredBy(response.mode);
      setStructureNote(
        `${response.items.length} item(s) structured via ${response.modelLabel}.${response.note ? ` ${response.note}` : ''} Review quantities and prices, then save.`,
      );
      toast(`Stock list structured via ${response.modelLabel} — ${response.items.length} item(s) added.`, response.mode === 'fireworks' ? 'success' : 'info');
    } catch (error) {
      setStructureError(error instanceof Error ? error.message : 'Could not structure the goods list.');
    } finally {
      setStructuring(false);
    }
  };

  const statementForSave = (): StockStatement => ({
    ...draft,
    items: draft.items.map((item) => ({
      ...item,
      name: item.name.trim() || 'Inventory item',
      quantity: Math.max(0, round2(Number(item.quantity) || 0)),
      unitCost: Math.max(0, round2(Number(item.unitCost) || 0)),
      marketValue: Math.max(0, round2(Number(item.marketValue) || 0)),
    })),
    unpaidCreditors: Math.max(0, round2(Number(draft.unpaidCreditors) || 0)),
    bankMarginPct: Math.min(100, Math.max(0, round2(Number(draft.bankMarginPct) || 0))),
    eligibleReceivables: Math.max(0, round2(Number(draft.eligibleReceivables) || 0)),
    receivableMarginPct: Math.min(100, Math.max(0, round2(Number(draft.receivableMarginPct) || 0))),
    lastStructuredBy: lastStructuredBy ?? draft.lastStructuredBy ?? 'manual',
    lastStructuredAt: new Date().toISOString(),
  });

  const handleSave = (): StockStatement => {
    const next = statementForSave();
    updateStockStatement(next);
    return next;
  };

  const handlePrint = () => {
    const next = statementForSave();
    if (dirty) updateStockStatement(next);
    const nextResult = computeStockDP(next, new Date());
    const opened = printStockStatement(profile, next, nextResult, new Date());
    if (!opened) {
      downloadStockStatementHtml(profile, next, nextResult, new Date());
      toast('Print window was blocked — downloaded the bank-ready HTML statement instead.', 'warning');
    }
  };

  const handleDownload = () => {
    const next = statementForSave();
    if (dirty) updateStockStatement(next);
    const nextResult = computeStockDP(next, new Date());
    downloadStockStatementHtml(profile, next, nextResult, new Date());
    toast('Bank stock statement downloaded as print-ready HTML.', 'success');
  };

  const stalenessTone =
    result.staleness === 'stale' ? 'red' : result.staleness === 'approaching' ? 'amber' : 'emerald';
  const agePct = Math.min(100, (result.statementAgeDays / IRACP_STALE_DAYS) * 100);

  const computationRows: Array<{ label: string; value: number; prefix?: string; bold?: boolean; note?: string }> = [
    { label: 'A. Total Stock Value (lower of cost or market)', value: result.totalStockValue, bold: true, note: `${draft.items.length} item(s)` },
    { label: 'B. Less: Unpaid Sundry Creditors', value: result.unpaidCreditors, prefix: '− ' },
    { label: 'C. Paid Stock Value (A − B)', value: result.paidStockValue, bold: true },
    { label: `D. Less: Bank Margin @ ${formatNumberIN(result.bankMarginPct, 0)}%`, value: result.bankMarginAmount, prefix: '− ' },
    { label: 'E. Net Stock Drawing Power (C − D)', value: result.stockDrawingPower, bold: true },
    { label: 'F. Eligible Receivables (< 90 days)', value: result.eligibleReceivables },
    { label: `G. Less: Receivable Margin @ ${formatNumberIN(result.receivableMarginPct, 0)}%`, value: result.eligibleReceivables - result.eligibleReceivablesAfterMargin, prefix: '− ' },
    { label: 'H. Eligible Receivables after margin (F − G)', value: result.eligibleReceivablesAfterMargin, bold: true },
  ];

  return (
    <div className="space-y-5">
      {/* Intro */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="text-[18px] font-extrabold tracking-tight text-navy-950">Stock &amp; DP Builder.</h2>
          <p className="mt-1 max-w-3xl text-[12.5px] leading-relaxed text-slate-500">
            Calculate how much Cash Credit your inventory &amp; debtors unlock — build a bank-ready CC/OD stock statement in SBI format for {profile.shortName}. Add inventory rows manually or paste a plain-text goods list and let Fireworks Nexus structure it; Drawing Power flows straight into the BRE Pack and Credit Pack.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge tone={engineLive ? 'emerald' : 'navy'} dot>
            {settings.fireworksApiKey
              ? 'AI structuring via saved Fireworks key'
              : proxyAvailable
                ? 'AI structuring via sme.bom.ae proxy'
                : 'Local stock parser fallback'}
          </Badge>
          <Badge tone="amber">RBI IRACP 90-day check</Badge>
        </div>
      </div>

      <SpeakToVaultBar context="stock-dp" />

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Left column: AI structuring + inventory */}
        <div className="space-y-4 xl:col-span-7">
          {/* AI structure */}
          <section className="card p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-navy-800 to-navy-950 text-white shadow-sm">
                  <Sparkles className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <h3 className="text-[15px] font-extrabold tracking-tight text-navy-950">AI Structure Stock Statement</h3>
                  <p className="mt-0.5 text-[12px] font-medium text-slate-500">
                    Paste shop goods in plain text — Fireworks Nexus (<span className="font-mono">model: auto</span>) when connected, smart local parser fallback otherwise.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPasteText(SAMPLE_GOODS_TEXT)}
                className="shrink-0 self-start rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-navy-800 shadow-sm transition hover:border-navy-300 hover:bg-slate-50"
              >
                Load sample goods list
              </button>
            </div>

            <label htmlFor="stock-paste" className="sr-only">
              Plain-text shop goods list
            </label>
            <textarea
              id="stock-paste"
              value={pasteText}
              onChange={(event) => setPasteText(event.target.value)}
              rows={5}
              spellCheck={false}
              placeholder={'One item per line, e.g.\nTMT Bars 12mm | 20 MT | Raw Material | cost 52000 | market 54500\nCopper Wire 2.5mm | 500 kg | Raw Material | cost 420 | market 460\nor natural text: "LED Panel Housings 450 pcs finished goods cost 2400 market 2650"'}
              className="mt-3 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-3 font-mono text-[11.5px] leading-relaxed text-navy-950 placeholder:text-slate-400 focus:border-navy-500 focus:outline-none focus:ring-2 focus:ring-navy-500/15"
            />

            <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-[10.5px] leading-relaxed text-slate-400">
                Unit cost and market value are per-unit prices in ₹. Existing rows are replaced when you structure a new list.
              </p>
              <Button variant="emerald" onClick={() => void handleStructure()} disabled={structuring || !pasteText.trim()} className="shrink-0">
                {structuring ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Sparkles className="h-4 w-4" aria-hidden="true" />}
                {structuring ? 'Structuring…' : 'AI Structure Stock Statement'}
              </Button>
            </div>

            {structureError && (
              <p className="mt-3 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-[11.5px] font-semibold leading-relaxed text-red-800" role="alert">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                {structureError}
              </p>
            )}
            {structureNote && (
              <p className="mt-3 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-[11.5px] font-semibold leading-relaxed text-emerald-900">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                {structureNote}
              </p>
            )}
          </section>

          {/* Inventory table */}
          <section className="card overflow-hidden">
            <div className="flex flex-col gap-2 border-b border-slate-100 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="text-[15px] font-extrabold tracking-tight text-navy-950">Inventory items</h3>
                <p className="mt-0.5 text-[12px] font-medium text-slate-500">
                  Raw Material · Work-in-Progress · Finished Goods — valued at lower of cost or market value.
                </p>
              </div>
              <Button variant="secondary" size="sm" onClick={addItem} className="shrink-0 self-start sm:self-auto">
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Add item
              </Button>
            </div>

            {draft.items.length === 0 ? (
              <div className="flex flex-col items-center justify-center px-6 py-10 text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-500">
                  <Package className="h-5 w-5" aria-hidden="true" />
                </div>
                <p className="mt-3 text-[14px] font-extrabold text-navy-950">No inventory rows yet</p>
                <p className="mt-1 max-w-sm text-[12px] leading-relaxed text-slate-500">
                  Add items manually or paste a goods list above and click “AI Structure Stock Statement”.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[860px] border-collapse text-left">
                  <thead className="table-head">
                    <tr>
                      <th className="px-4 py-3">Category</th>
                      <th className="px-4 py-3">Item name</th>
                      <th className="px-3 py-3 text-right">Qty</th>
                      <th className="px-3 py-3 text-right">Unit cost (₹)</th>
                      <th className="px-3 py-3 text-right">Market / unit (₹)</th>
                      <th className="px-3 py-3 text-right">Value @ lower (₹ L)</th>
                      <th className="px-4 py-3 text-right">Remove</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {draft.items.map((item) => (
                      <tr key={item.id} className="hover:bg-slate-50/60">
                        <td className="px-4 py-2.5">
                          <select
                            value={item.category}
                            onChange={(event) => updateItem(item.id, { category: event.target.value as StockCategory })}
                            aria-label={`Category for ${item.name}`}
                            className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-[11.5px] font-bold text-navy-950 focus:border-navy-500 focus:outline-none focus:ring-2 focus:ring-navy-500/15"
                          >
                            {STOCK_CATEGORIES.map((category) => (
                              <option key={category} value={category}>
                                {stockCategoryBadge(category)}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-4 py-2.5">
                          <input
                            type="text"
                            value={item.name}
                            onChange={(event) => updateItem(item.id, { name: event.target.value })}
                            aria-label="Inventory item name"
                            className="h-9 w-full min-w-[150px] rounded-lg border border-slate-200 bg-white px-2.5 text-[12px] font-semibold text-navy-950 focus:border-navy-500 focus:outline-none focus:ring-2 focus:ring-navy-500/15"
                          />
                        </td>
                        <td className="px-3 py-2.5">
                          <input
                            type="number"
                            min={0}
                            step="any"
                            value={item.quantity}
                            onChange={(event) => updateItem(item.id, { quantity: Number(event.target.value) || 0 })}
                            aria-label={`Quantity for ${item.name}`}
                            className="h-9 w-24 rounded-lg border border-slate-200 bg-white px-2 text-right font-mono text-[11.5px] font-semibold text-navy-950 focus:border-navy-500 focus:outline-none focus:ring-2 focus:ring-navy-500/15"
                          />
                        </td>
                        <td className="px-3 py-2.5">
                          <input
                            type="number"
                            min={0}
                            step="any"
                            value={item.unitCost}
                            onChange={(event) => updateItem(item.id, { unitCost: Number(event.target.value) || 0 })}
                            aria-label={`Unit cost for ${item.name}`}
                            className="h-9 w-28 rounded-lg border border-slate-200 bg-white px-2 text-right font-mono text-[11.5px] font-semibold text-navy-950 focus:border-navy-500 focus:outline-none focus:ring-2 focus:ring-navy-500/15"
                          />
                        </td>
                        <td className="px-3 py-2.5">
                          <input
                            type="number"
                            min={0}
                            step="any"
                            value={item.marketValue}
                            onChange={(event) => updateItem(item.id, { marketValue: Number(event.target.value) || 0 })}
                            aria-label={`Market value for ${item.name}`}
                            className="h-9 w-28 rounded-lg border border-slate-200 bg-white px-2 text-right font-mono text-[11.5px] font-semibold text-navy-950 focus:border-navy-500 focus:outline-none focus:ring-2 focus:ring-navy-500/15"
                          />
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono text-[12px] font-extrabold text-navy-950">
                          {formatNumberIN(result.itemValues[item.id] ?? 0, 2)}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => removeItem(item.id)}
                            className="rounded-lg p-2 text-slate-400 transition hover:bg-red-50 hover:text-red-600"
                            aria-label={`Remove ${item.name}`}
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-50 font-extrabold text-navy-950">
                      <td colSpan={5} className="px-4 py-3 text-[11px] uppercase tracking-wider text-slate-500">
                        Total stock value (lower of cost or market)
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-[13px]">{formatNumberIN(result.totalStockValue, 2)}</td>
                      <td />
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </section>
        </div>

        {/* Right column: bank-ready statement */}
        <div className="space-y-4 xl:col-span-5">
          <section className="card overflow-hidden">
            <div className="flex flex-col gap-2 border-b border-slate-100 px-5 py-4 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <h3 className="text-[15px] font-extrabold tracking-tight text-navy-950">Bank-Ready Stock Statement</h3>
                <p className="mt-0.5 text-[12px] font-medium text-slate-500">SBI CC/OD format · Drawing Power computation</p>
              </div>
              <Badge tone={dirty ? 'amber' : 'emerald'} dot>
                {dirty ? 'Unsaved draft' : 'Saved'}
              </Badge>
            </div>

            <div className="p-5">
              {/* Inputs */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1 block text-[11px] font-bold text-slate-600">Unpaid Sundry Creditors (₹ L)</span>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={draft.unpaidCreditors}
                    onChange={(event) => setDraft((prev) => ({ ...prev, unpaidCreditors: Number(event.target.value) || 0 }))}
                    className="field h-9 py-1.5 text-right font-mono text-[12px] font-semibold"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[11px] font-bold text-slate-600">Eligible Receivables &lt; 90d (₹ L)</span>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={draft.eligibleReceivables}
                    onChange={(event) => setDraft((prev) => ({ ...prev, eligibleReceivables: Number(event.target.value) || 0 }))}
                    className="field h-9 py-1.5 text-right font-mono text-[12px] font-semibold"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[11px] font-bold text-slate-600">Receivable margin (%)</span>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step="any"
                    value={draft.receivableMarginPct}
                    onChange={(event) => setDraft((prev) => ({ ...prev, receivableMarginPct: Number(event.target.value) || 0 }))}
                    className="field h-9 py-1.5 text-right font-mono text-[12px] font-semibold"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[11px] font-bold text-slate-600">Statement date</span>
                  <input
                    type="date"
                    value={dateInputValue(draft.statementDate)}
                    onChange={(event) => {
                      const value = event.target.value;
                      if (value) setDraft((prev) => ({ ...prev, statementDate: new Date(`${value}T12:00:00`).toISOString() }));
                    }}
                    className="field h-9 py-1.5 text-[12px] font-semibold"
                  />
                </label>
              </div>

              <div className="mt-3.5 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-3">
                <div className="flex items-center justify-between gap-3">
                  <label htmlFor="bank-margin-range" className="text-[11px] font-bold text-slate-600">
                    Bank margin on paid stock
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step="any"
                      value={draft.bankMarginPct}
                      onChange={(event) => setDraft((prev) => ({ ...prev, bankMarginPct: Number(event.target.value) || 0 }))}
                      aria-label="Bank margin percentage"
                      className="h-8 w-20 rounded-lg border border-slate-200 bg-white px-2 text-right font-mono text-[12px] font-bold text-navy-950 focus:border-navy-500 focus:outline-none focus:ring-2 focus:ring-navy-500/15"
                    />
                    <span className="text-[12px] font-extrabold text-navy-950">%</span>
                  </div>
                </div>
                <input
                  id="bank-margin-range"
                  type="range"
                  min={0}
                  max={60}
                  step={1}
                  value={Math.min(60, Math.max(0, draft.bankMarginPct))}
                  onChange={(event) => setDraft((prev) => ({ ...prev, bankMarginPct: Number(event.target.value) }))}
                  className="mt-2.5 w-full accent-emerald-600"
                />
                <div className="mt-1 flex justify-between text-[10px] font-semibold text-slate-400">
                  <span>0%</span>
                  <span>Default 25%</span>
                  <span>60%</span>
                </div>
              </div>

              {/* Computation */}
              <dl className="mt-4 space-y-0">
                {computationRows.map((row) => (
                  <div
                    key={row.label}
                    className={cn(
                      'flex items-baseline justify-between gap-3 border-b border-slate-100 py-2.5 last:border-0',
                      row.bold && 'font-extrabold',
                    )}
                  >
                    <dt className={cn('text-[11.5px] leading-snug', row.bold ? 'text-navy-950' : 'font-medium text-slate-600')}>
                      {row.label}
                      {row.note && <span className="ml-1.5 text-[10px] font-semibold text-slate-400">({row.note})</span>}
                    </dt>
                    <dd className={cn('shrink-0 font-mono text-[12.5px]', row.bold ? 'font-extrabold text-navy-950' : 'font-semibold text-slate-600')}>
                      {row.prefix}
                      {formatNumberIN(row.value, 2)}
                    </dd>
                  </div>
                ))}
              </dl>

              <div className="mt-4 rounded-2xl bg-gradient-to-br from-navy-900 to-navy-950 px-4 py-4 text-white shadow-sm">
                <p className="text-[10px] font-extrabold uppercase tracking-[0.11em] text-navy-200">
                  Final Eligible Drawing Power (E + H)
                </p>
                <div className="mt-1.5 flex flex-wrap items-end justify-between gap-2">
                  <p className="text-[30px] font-extrabold leading-none tracking-tight text-emerald-300">{formatLakhs(result.finalDrawingPower)}</p>
                  <p className="pb-0.5 text-[11.5px] font-semibold text-navy-200">
                    {formatNumberIN(result.finalDrawingPower, 2)} Lakhs · {formatNumberIN(result.finalDrawingPower / 100, 2)} Crore
                  </p>
                </div>
              </div>

              {/* RBI IRACP staleness */}
              <div
                className={cn(
                  'mt-3.5 rounded-2xl border p-3.5',
                  stalenessTone === 'red'
                    ? 'border-red-200 bg-red-50/70'
                    : stalenessTone === 'amber'
                      ? 'border-amber-200 bg-amber-50/70'
                      : 'border-emerald-200 bg-emerald-50/60',
                )}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p
                    className={cn(
                      'flex items-center gap-1.5 text-[11.5px] font-extrabold',
                      stalenessTone === 'red' ? 'text-red-800' : stalenessTone === 'amber' ? 'text-amber-800' : 'text-emerald-800',
                    )}
                  >
                    {result.staleness === 'fresh' ? (
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                    )}
                    RBI IRACP stock statement freshness
                  </p>
                  <span className="inline-flex items-center gap-1 text-[10.5px] font-bold text-slate-500">
                    <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                    {result.statementAgeDays} / 90 days
                  </span>
                </div>
                <div className="mt-2">
                  <ProgressBar value={agePct} tone={stalenessTone} height="h-2" label="Stock statement age toward 90-day RBI IRACP limit" />
                </div>
                <p className="mt-2 text-[11px] font-medium leading-relaxed text-slate-600">
                  {result.staleness === 'stale'
                    ? `Statement dated ${formatDate(draft.statementDate)} is ${result.statementAgeDays} days old — it exceeds the 90-day RBI IRACP freshness norm. Refresh the stock statement before bank submission.`
                    : result.staleness === 'approaching'
                      ? `Statement dated ${formatDate(draft.statementDate)} is ${result.statementAgeDays} days old — approaching the 90-day RBI IRACP limit. Refresh within ${result.daysToStale} day(s) to avoid a stale-stock classification.`
                      : `Statement dated ${formatDate(draft.statementDate)} is fresh (${result.statementAgeDays} days old). ${result.daysToStale} day(s) remain before the 90-day RBI IRACP limit.`}
                </p>
              </div>

              <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                <Button variant="emerald" onClick={handleSave} disabled={!dirty} className="flex-1">
                  <Save className="h-4 w-4" aria-hidden="true" />
                  {dirty ? 'Save Stock Statement' : 'Statement saved'}
                </Button>
                <Button variant="primary" onClick={handlePrint} className="flex-1">
                  <Printer className="h-4 w-4" aria-hidden="true" />
                  Print / Export Bank Statement
                </Button>
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={handleDownload}
                  className="inline-flex items-center gap-1.5 text-[11px] font-bold text-navy-700 hover:underline"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  Download print-ready HTML instead
                </button>
                <span className="text-[10.5px] font-medium text-slate-400">
                  {draft.lastStructuredAt ? `Last structured ${formatDateTime(draft.lastStructuredAt)}` : 'Manual inventory'}
                </span>
              </div>
            </div>
          </section>

          {/* Export receivables forex helper (free live INR rates) */}
          <ForexHelper />

          <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3.5 text-[11px] leading-relaxed text-slate-500 shadow-card">
            <p className="flex items-start gap-2">
              <CalendarDays className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
              <span>
                <strong className="font-bold text-navy-950">Flow to BRE Pack:</strong> saving updates {profile.shortName}&apos;s stock statement in the browser. The Bank / NBFC / BRE Partner sees this Drawing Power in the single-screen BRE Pack only when the SME grants the <strong>Stock Statement &amp; Drawing Power</strong> consent scope.
              </span>
            </p>
          </div>
        </div>
      </div>

      <p className="text-[11px] leading-relaxed text-slate-400">
        Sandbox note: the stock statement is borrower-prepared in SBI CC/OD format. AI structuring calls Fireworks Nexus (model: auto) when connected; otherwise a deterministic local parser is used. Banks must independently verify stock, creditors and receivables before sanction.
      </p>
    </div>
  );
}

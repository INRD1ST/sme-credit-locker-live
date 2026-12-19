import { useRef, useState, type DragEvent } from 'react';
import {
  AlertTriangle,
  BadgeCheck,
  CheckCircle2,
  Download,
  FileJson,
  Loader2,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { sha256Hex } from '../lib/crypto';
import {
  buildGstFinancialPatch,
  buildSampleGstr3bJson,
  isGstPeriodInTrailingWindow,
  normalizeGstPeriod,
  parseGstJson,
} from '../lib/gstParser';
import {
  formatDateTime,
  formatLakhs,
  formatNumberIN,
  getTrailingMonthLabels,
  makeId,
} from '../lib/format';
import type { GstJsonSummary, VaultDocument } from '../types';
import { Badge, Button, CopyButton, cn } from './ui';

const MAX_GST_JSON_BYTES = 5 * 1024 * 1024;

export function GstJsonPanel() {
  const { profile, applyGstJson, toast } = useApp();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const summary = profile.gstJson;

  const handleDownloadSample = () => {
    const lastGstr3b = profile.financials.monthlyGstr3b[profile.financials.monthlyGstr3b.length - 1] ?? 0;
    const avgBookRevenue =
      profile.financials.monthlyBsRevenue.reduce((total, value) => total + value, 0) / 12;
    const taxable = lastGstr3b > 0 ? lastGstr3b : avgBookRevenue > 0 ? avgBookRevenue : 25;
    const now = new Date();
    const prevMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const period = `${String(prevMonth.getMonth() + 1).padStart(2, '0')}${prevMonth.getFullYear()}`;
    const content = buildSampleGstr3bJson({
      gstin: profile.gstin,
      period,
      taxableTurnoverLakhs: taxable,
      gstRatePct: profile.financials.gstRatePct,
      itcRatioPct: profile.financials.itcRatioPct,
      now,
    });
    const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `Sample_GSTR-3B_${profile.gstin || 'SME'}_${period}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    window.setTimeout(() => {
      anchor.remove();
      URL.revokeObjectURL(url);
    }, 700);
    toast('Sample GSTR-3B .json downloaded — upload it here to test the real GST parser.', 'success');
  };

  const handleFile = async (file: File) => {
    setError(null);
    setWarnings([]);
    if (!file.name.toLowerCase().endsWith('.json')) {
      setError('Upload a GST portal .json export (GSTR-3B or GSTR-1).');
      return;
    }
    if (file.size > MAX_GST_JSON_BYTES) {
      setError('GST JSON file is larger than 5 MB.');
      return;
    }
    setBusy(true);
    try {
      const buffer = await file.arrayBuffer();
      const text = new TextDecoder('utf-8').decode(buffer);
      if (!text.trim()) throw new Error('The selected GST JSON file is empty.');
      const sha256 = await sha256Hex(buffer);
      const uploadedAt = new Date().toISOString();
      const parsed = parseGstJson(text, { fileName: file.name, sha256, uploadedAt });
      const nextWarnings = [...parsed.warnings];
      if (parsed.gstin && profile.gstin && parsed.gstin !== profile.gstin.toUpperCase()) {
        nextWarnings.push(
          `GSTIN ${parsed.gstin} in the return differs from the locker GSTIN ${profile.gstin}. Confirm this return belongs to the business.`,
        );
      }
      if (parsed.period !== '000000' && !isGstPeriodInTrailingWindow(parsed.period, new Date())) {
        nextWarnings.push(
          `Return period ${parsed.periodLabel} is outside the trailing 12-month window — the summary is saved and the tax/ITC rate is updated, but the 12-month series was not shifted.`,
        );
      }
      const summaryNext: GstJsonSummary = { ...parsed, warnings: nextWarnings };
      const docId = makeId('doc');
      const doc: VaultDocument = {
        id: docId,
        name: file.name,
        category: parsed.returnType,
        period: parsed.periodLabel,
        issuer: 'GST Portal (parsed)',
        mimeType: 'application/json',
        size: file.size,
        sha256,
        uploadedAt,
        source: 'upload',
        health: 'healthy',
        verified: true,
        hasBlob: false,
        preview: text.length <= 30000 ? text : undefined,
        note: `Parsed GST ${parsed.returnType} JSON for ${parsed.periodLabel} (GSTIN ${parsed.gstin || '—'}). Stored in private Supabase Storage.`,
      };
      const patch = buildGstFinancialPatch(summaryNext, profile.financials, new Date());
      setWarnings(nextWarnings);
      await applyGstJson(summaryNext, doc, patch, file);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not parse the GST JSON file.');
    } finally {
      setBusy(false);
    }
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragActive(false);
    const file = event.dataTransfer.files?.[0];
    if (file) void handleFile(file);
  };

  const trailingLabels = getTrailingMonthLabels(new Date());
  const parsedPeriod = summary ? normalizeGstPeriod(summary.period) : null;
  const seriesMonthLabel =
    parsedPeriod !== null
      ? trailingLabels.find((label) => label.long === parsedPeriod.label)?.long ?? parsedPeriod.label
      : '—';

  return (
    <section className="card p-5 sm:p-6">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex items-start gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-700 to-navy-950 text-white shadow-sm">
            <FileJson className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-[15px] font-extrabold tracking-tight text-navy-950">Real GST Portal .json Parser (GSTR-3B &amp; GSTR-1)</h3>
              <Badge tone="emerald">
                <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                Parsed locally
              </Badge>
            </div>
            <p className="mt-0.5 max-w-2xl text-[12px] leading-relaxed text-slate-500">
              Drop an original GST portal <span className="font-mono">.json</span> export. GSTR-3B extracts taxable outward supplies, output tax liability and eligible ITC
              (net of reversals); GSTR-1 sums taxable value across B2B, B2CL, B2CS, exports and credit/debit notes. The monthly GST series and ITC ratio update instantly.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            ref={inputRef}
            type="file"
            accept=".json,application/json"
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void handleFile(file);
              event.target.value = '';
            }}
          />
          <Button variant="secondary" size="sm" onClick={handleDownloadSample}>
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Download Sample GSTR-3B .json
          </Button>
          <Button variant="primary" size="sm" disabled={busy} onClick={() => inputRef.current?.click()}>
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Upload className="h-3.5 w-3.5" aria-hidden="true" />}
            {busy ? 'Parsing GST…' : 'Upload GST .json'}
          </Button>
        </div>
      </div>

      {error && (
        <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[12px] font-semibold leading-relaxed text-red-800" role="alert">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {warnings.length > 0 && (
        <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[11.5px] leading-relaxed text-amber-900">
          <p className="flex items-center gap-1.5 font-bold">
            <AlertTriangle className="h-4 w-4" aria-hidden="true" />
            Parser notes ({warnings.length})
          </p>
          <ul className="mt-1.5 list-disc space-y-1 pl-5">
            {warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </div>
      )}

      <div
        onDragOver={(event) => {
          event.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={handleDrop}
        className={cn(
          'mt-4 rounded-2xl border-2 border-dashed px-4 py-4 transition',
          dragActive ? 'border-emerald-500 bg-emerald-50/70' : 'border-slate-200 bg-slate-50/50',
        )}
      >
        {summary ? (
          <div>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                <div>
                  <p className="text-[12.5px] font-extrabold text-navy-950">
                    Parsed {summary.returnType} · {summary.periodLabel} · {summary.fileName}
                  </p>
                  <p className="mt-0.5 text-[11px] font-medium text-slate-500">
                    GSTIN <span className="font-mono font-bold">{summary.gstin || '—'}</span> · uploaded {formatDateTime(summary.uploadedAt)} · monthly series updated
                  </p>
                </div>
              </div>
              <Badge tone="emerald" dot>
                GST JSON parsed
              </Badge>
            </div>

            <div className="mt-3.5 grid grid-cols-2 gap-2.5 lg:grid-cols-5">
              {[
                { label: 'Return type', value: summary.returnType, hint: `Period ${summary.period}` },
                { label: 'Taxable turnover', value: formatLakhs(summary.taxableTurnoverLakhs), hint: `₹${formatNumberIN(summary.taxableTurnoverLakhs * 100000, 0)}` },
                {
                  label: 'Tax liability',
                  value: summary.returnType === 'GSTR-3B' ? formatLakhs(summary.taxLiabilityLakhs) : '—',
                  hint: summary.returnType === 'GSTR-3B' ? 'IGST + CGST + SGST' : 'GSTR-1 has no liability block',
                },
                {
                  label: 'Eligible ITC',
                  value: summary.returnType === 'GSTR-3B' ? formatLakhs(summary.eligibleItcLakhs) : '—',
                  hint: summary.returnType === 'GSTR-3B' ? 'itc_avl net of reversals' : 'GSTR-1 has no ITC block',
                },
                {
                  label: 'Invoices',
                  value: summary.invoiceCount !== undefined ? formatNumberIN(summary.invoiceCount, 0) : '—',
                  hint: summary.returnType === 'GSTR-1' ? 'B2B + B2CL + exports + notes' : 'GSTR-3B summary return',
                },
              ].map((cell) => (
                <div key={cell.label} className="rounded-xl border border-slate-200 bg-white px-3 py-2.5">
                  <p className="text-[9.5px] font-extrabold uppercase tracking-[0.1em] text-slate-400">{cell.label}</p>
                  <p className="mt-1 text-[16px] font-extrabold leading-tight tracking-tight text-navy-950">{cell.value}</p>
                  <p className="mt-0.5 truncate text-[10px] font-medium text-slate-400">{cell.hint}</p>
                </div>
              ))}
            </div>

            {summary.returnType === 'GSTR-1' && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {[
                  ['B2B', summary.b2bLakhs ?? 0],
                  ['B2CL', summary.b2clLakhs ?? 0],
                  ['B2CS', summary.b2csLakhs ?? 0],
                  ['Exports', summary.expLakhs ?? 0],
                  ['Credit / Debit notes', summary.cdnLakhs ?? 0],
                ].map(([label, value]) => (
                  <span key={String(label)} className="rounded-lg bg-navy-50 px-2.5 py-1 text-[10.5px] font-bold text-navy-800">
                    {label}: {formatLakhs(Number(value))}
                  </span>
                ))}
              </div>
            )}

            <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[10.5px] font-medium text-slate-500">
              <span className="inline-flex items-center gap-1.5">
                <BadgeCheck className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                Series slot: <strong className="font-bold text-navy-950">{seriesMonthLabel}</strong>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                SHA-256 <span className="hash">{summary.sha256.slice(0, 20)}…</span>
              </span>
              <CopyButton text={summary.sha256} compact />
              <span>Drag another GST .json here to replace this period.</span>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center py-2 text-center">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white text-navy-700 shadow-sm ring-1 ring-slate-200">
              <FileJson className="h-[18px] w-[18px]" aria-hidden="true" />
            </div>
            <p className="mt-2.5 text-[12.5px] font-extrabold text-navy-950">Drop your GSTR-3B or GSTR-1 .json here</p>
            <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
              No GST JSON handy? Click “Download Sample GSTR-3B .json”, then drag it back to watch the monthly GST series and ITC ratio update.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}

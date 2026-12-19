import { useRef, useState, type DragEvent } from 'react';
import {
  AlertTriangle,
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
  formatDateTime,
  formatLakhs,
  formatNumberIN,
  getPeriodLabels,
  makeId,
} from '../lib/format';
import {
  buildItrFinancialPatch,
  buildSampleItrJson,
  parseItrJson,
} from '../lib/itr';
import type { ItrJsonSummary, VaultDocument } from '../types';
import { Badge, Button, CopyButton, cn } from './ui';

const MAX_ITR_JSON_BYTES = 2 * 1024 * 1024;

export function ItrJsonPanel() {
  const { profile, applyItrJson, toast } = useApp();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const summary = profile.itrJson;

  const handleDownloadSample = () => {
    const content = buildSampleItrJson(profile, new Date());
    const ay = getPeriodLabels(new Date()).itr.replace(/^AY\s+/, '').replace(/[^0-9-]/g, '');
    const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `Sample_ITR_${profile.id}_AY${ay}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    window.setTimeout(() => {
      anchor.remove();
      URL.revokeObjectURL(url);
    }, 700);
    toast('Sample ITR .json downloaded — drag it back to test the real parser.', 'success');
  };

  const handleFile = async (file: File) => {
    setError(null);
    setWarnings([]);
    if (!file.name.toLowerCase().endsWith('.json')) {
      setError('Upload an Income Tax Return .json file (for example the downloaded Sample ITR .json).');
      return;
    }
    if (file.size > MAX_ITR_JSON_BYTES) {
      setError('ITR JSON file is larger than 2 MB. Upload the return JSON exported from the e-filing portal.');
      return;
    }
    setBusy(true);
    try {
      const text = await file.text();
      if (!text.trim()) throw new Error('The selected ITR JSON file is empty.');
      const parsed = parseItrJson(text, new Date());
      const sha256 = await sha256Hex(text);
      const docId = makeId('doc');
      const uploadedAt = new Date().toISOString();
      const ayLabel = `AY ${parsed.assessmentYear}`;
      const doc: VaultDocument = {
        id: docId,
        name: file.name,
        category: 'ITR JSON',
        period: ayLabel,
        issuer: 'Income Tax Department (parsed)',
        mimeType: 'application/json',
        size: file.size,
        sha256,
        uploadedAt,
        source: 'upload',
        health: 'healthy',
        verified: true,
        hasBlob: false,
        preview: text.length <= 30000 ? text : undefined,
        note: `Parsed ITR .json (${parsed.form}, ${ayLabel}) and uploaded to private Supabase Storage. Gross turnover, net profit, tax paid, assessment year and PAN extracted automatically; credit eligibility recalculated.`,
      };
      const summaryNext: ItrJsonSummary = {
        fileName: file.name,
        assessmentYear: parsed.assessmentYear,
        pan: parsed.pan,
        taxpayerName: parsed.taxpayerName,
        form: parsed.form,
        filedDate: parsed.filedDate,
        grossTurnover: parsed.grossTurnoverLakhs,
        netProfit: parsed.netProfitLakhs,
        taxPaid: parsed.taxPaidLakhs,
        unit: parsed.unit,
        uploadedAt,
        sha256,
        docId,
      };
      const nextWarnings = [...parsed.warnings];
      if (parsed.pan !== profile.pan) {
        nextWarnings.push(`PAN ${parsed.pan} in the ITR JSON differs from the profile PAN ${profile.pan}. Review before lender submission.`);
      }
      if (parsed.taxpayerName !== 'Taxpayer (name not in file)' && parsed.taxpayerName.toLowerCase() !== profile.legalName.toLowerCase()) {
        nextWarnings.push(`Taxpayer name "${parsed.taxpayerName}" differs from profile name "${profile.legalName}".`);
      }
      setWarnings(nextWarnings);
      const patch = buildItrFinancialPatch(summaryNext, profile.financials);
      await applyItrJson(summaryNext, doc, patch, file);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not parse the ITR JSON file.');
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

  return (
    <section className="card p-5 sm:p-6">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex items-start gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-navy-800 to-navy-950 text-white shadow-sm">
            <FileJson className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-[15px] font-extrabold tracking-tight text-navy-950">Real ITR .json Auto-Parser</h3>
              <Badge tone="emerald">
                <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                Parsed locally
              </Badge>
            </div>
            <p className="mt-0.5 max-w-2xl text-[12px] leading-relaxed text-slate-500">
              Drop an Income Tax Return <span className="font-mono">.json</span> file — Gross Turnover, Net Profit, Tax Paid, Assessment Year and PAN are extracted automatically, then book revenue and credit eligibility recalculate instantly.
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
            Download Sample ITR .json
          </Button>
          <Button variant="primary" size="sm" disabled={busy} onClick={() => inputRef.current?.click()}>
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Upload className="h-3.5 w-3.5" aria-hidden="true" />}
            {busy ? 'Parsing ITR…' : 'Upload ITR .json'}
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
                    Parsed {summary.form} · {summary.fileName}
                  </p>
                  <p className="mt-0.5 text-[11px] font-medium text-slate-500">
                    {summary.taxpayerName} · uploaded {formatDateTime(summary.uploadedAt)} · eligibility recalculated from ITR figures
                  </p>
                </div>
              </div>
              <Badge tone="emerald" dot>
                ITR JSON parsed
              </Badge>
            </div>

            <div className="mt-3.5 grid grid-cols-2 gap-2.5 lg:grid-cols-5">
              {[
                { label: 'Gross Turnover', value: formatLakhs(summary.grossTurnover), hint: `₹${formatNumberIN(summary.grossTurnover * 100000, 0)}` },
                { label: 'Net Profit', value: formatLakhs(summary.netProfit), hint: `₹${formatNumberIN(summary.netProfit * 100000, 0)}` },
                { label: 'Tax Paid', value: formatLakhs(summary.taxPaid), hint: `₹${formatNumberIN(summary.taxPaid * 100000, 0)}` },
                { label: 'Assessment Year', value: `AY ${summary.assessmentYear}`, hint: summary.form },
                { label: 'PAN', value: summary.pan, hint: summary.pan === profile.pan ? 'Matches profile PAN' : 'Differs from profile PAN', mono: true },
              ].map((cell) => (
                <div key={cell.label} className="rounded-xl border border-slate-200 bg-white px-3 py-2.5">
                  <p className="text-[9.5px] font-extrabold uppercase tracking-[0.1em] text-slate-400">{cell.label}</p>
                  <p className={cn('mt-1 text-[16px] font-extrabold leading-tight tracking-tight text-navy-950', cell.mono && 'font-mono text-[13px] tracking-normal')}>
                    {cell.value}
                  </p>
                  <p className="mt-0.5 truncate text-[10px] font-medium text-slate-400">{cell.hint}</p>
                </div>
              ))}
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[10.5px] font-medium text-slate-500">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                SHA-256 <span className="hash">{summary.sha256.slice(0, 20)}…</span>
              </span>
              <CopyButton text={summary.sha256} compact />
              <span>Drag another ITR .json here or use Upload ITR .json to replace.</span>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center py-2 text-center">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white text-navy-700 shadow-sm ring-1 ring-slate-200">
              <FileJson className="h-[18px] w-[18px]" aria-hidden="true" />
            </div>
            <p className="mt-2.5 text-[12.5px] font-extrabold text-navy-950">Drop your ITR .json here</p>
            <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
              No ITR JSON handy? Click “Download Sample ITR .json”, then drag it back to watch the parser recalculate eligibility.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}

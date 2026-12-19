import { useRef, useState, type DragEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileText,
  Landmark,
  Loader2,
  ShieldCheck,
  SlidersHorizontal,
  Upload,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { sha256Hex } from '../lib/crypto';
import {
  buildBankFinancialPatch,
  buildSampleBankStatementCsv,
  inspectBankCsv,
  isMappingUsable,
  parseBankStatementCsv,
  type BankColumnMapping,
  type BankCsvInspection,
} from '../lib/bankStatementParser';
import {
  formatDate,
  formatDateTime,
  formatLakhs,
  formatNumberIN,
  makeId,
} from '../lib/format';
import type { BankStatementSummary, VaultDocument } from '../types';
import { Badge, Button, CopyButton, cn } from './ui';

const MAX_CSV_BYTES = 15 * 1024 * 1024;

interface PendingCsv {
  file: File;
  text: string;
  sha256: string;
  uploadedAt: string;
}

function mappingFromSelects(values: {
  headerRowIndex: number;
  date: string;
  narration: string;
  debit: string;
  credit: string;
  balance: string;
  amount: string;
}): BankColumnMapping {
  const num = (value: string): number | null => (value === '' ? null : Number(value));
  return {
    headerRowIndex: values.headerRowIndex,
    date: values.date === '' ? -1 : Number(values.date),
    narration: values.narration === '' ? -1 : Number(values.narration),
    debit: num(values.debit),
    credit: num(values.credit),
    balance: num(values.balance),
    amount: num(values.amount),
  };
}

export function BankStatementUploadPanel() {
  const { profile, applyBankStatement, toast } = useApp();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [pending, setPending] = useState<PendingCsv | null>(null);
  const [inspection, setInspection] = useState<BankCsvInspection | null>(null);
  const [mapperOpen, setMapperOpen] = useState(false);
  const [headerRowIndex, setHeaderRowIndex] = useState(0);
  const [dateCol, setDateCol] = useState('');
  const [narrationCol, setNarrationCol] = useState('');
  const [debitCol, setDebitCol] = useState('');
  const [creditCol, setCreditCol] = useState('');
  const [balanceCol, setBalanceCol] = useState('');
  const [amountCol, setAmountCol] = useState('');
  const summary = profile.bankStatement;

  const openMapper = (insp: BankCsvInspection, text: string, file: File, sha256: string, uploadedAt: string) => {
    setPending({ file, text, sha256, uploadedAt });
    setInspection(insp);
    setHeaderRowIndex(insp.headerRowIndex);
    setDateCol(insp.mapping.date >= 0 ? String(insp.mapping.date) : '');
    setNarrationCol(insp.mapping.narration >= 0 ? String(insp.mapping.narration) : '');
    setDebitCol(insp.mapping.debit !== null && insp.mapping.debit >= 0 ? String(insp.mapping.debit) : '');
    setCreditCol(insp.mapping.credit !== null && insp.mapping.credit >= 0 ? String(insp.mapping.credit) : '');
    setBalanceCol(insp.mapping.balance !== null && insp.mapping.balance >= 0 ? String(insp.mapping.balance) : '');
    setAmountCol(insp.mapping.amount !== null && insp.mapping.amount >= 0 ? String(insp.mapping.amount) : '');
    setMapperOpen(true);
  };

  const runParse = async (source: PendingCsv, mapping: BankColumnMapping): Promise<boolean> => {
    setBusy(true);
    setError(null);
    setWarnings([]);
    try {
      const parsed = parseBankStatementCsv(source.text, {
        fileName: source.file.name,
        mapping,
        sha256: source.sha256,
        uploadedAt: source.uploadedAt,
      });
      const nextWarnings = [...parsed.warnings];
      if (parsed.chequeBounceCount > 0) {
        nextWarnings.push(
          `${parsed.chequeBounceCount} cheque bounce / return transaction(s) detected — discipline score reduced and red flags refreshed.`,
        );
      }
      const summaryNext: BankStatementSummary = { ...parsed, warnings: nextWarnings };
      const fromLabel = parsed.statementFrom ? formatDate(parsed.statementFrom) : 'Start';
      const toLabel = parsed.statementTo ? formatDate(parsed.statementTo) : 'End';
      const doc: VaultDocument = {
        id: makeId('doc'),
        name: source.file.name,
        category: 'Bank Statement',
        period: `${fromLabel} – ${toLabel}`,
        issuer: 'Bank Statement CSV (parsed)',
        mimeType: 'text/csv',
        size: source.file.size,
        sha256: source.sha256,
        uploadedAt: source.uploadedAt,
        source: 'upload',
        health: 'healthy',
        verified: true,
        hasBlob: false,
        preview: source.text.length <= 30000 ? source.text : undefined,
        note: `Parsed bank statement CSV — ${parsed.transactionCount} transaction(s), ${parsed.monthsCovered} month(s) covered. Stored in private Supabase Storage.`,
      };
      const patch = buildBankFinancialPatch(summaryNext, profile.financials);
      setWarnings(nextWarnings);
      await applyBankStatement(summaryNext, doc, patch, source.file);
      setMapperOpen(false);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not parse the bank statement CSV.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleFile = async (file: File) => {
    setError(null);
    setWarnings([]);
    if (!file.name.toLowerCase().endsWith('.csv')) {
      setError('Upload a bank statement .csv file (exported from net-banking).');
      return;
    }
    if (file.size > MAX_CSV_BYTES) {
      setError('Bank statement CSV is larger than 15 MB.');
      return;
    }
    setBusy(true);
    try {
      const buffer = await file.arrayBuffer();
      const text = new TextDecoder('utf-8').decode(buffer);
      if (!text.trim()) throw new Error('The selected bank statement CSV is empty.');
      const sha256 = await sha256Hex(buffer);
      const uploadedAt = new Date().toISOString();
      const insp = inspectBankCsv(text);
      const source: PendingCsv = { file, text, sha256, uploadedAt };
      if (!isMappingUsable(insp.mapping)) {
        setBusy(false);
        openMapper(insp, text, file, sha256, uploadedAt);
        setError(
          'Column headers were unusual — map Date, Narration and Debit/Credit (or single Amount) columns below, then parse.',
        );
        return;
      }
      setPending(source);
      setInspection(insp);
      setBusy(false);
      const ok = await runParse(source, insp.mapping);
      if (!ok) {
        openMapper(insp, text, file, sha256, uploadedAt);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read the bank statement CSV.');
      setBusy(false);
    }
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragActive(false);
    const file = event.dataTransfer.files?.[0];
    if (file) void handleFile(file);
  };

  const handleDownloadSample = () => {
    const content = buildSampleBankStatementCsv(new Date());
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `Sample_Bank_Statement_${profile.shortName.replace(/[^A-Za-z0-9]+/g, '_') || 'SME'}.csv`;
    document.body.appendChild(anchor);
    anchor.click();
    window.setTimeout(() => {
      anchor.remove();
      URL.revokeObjectURL(url);
    }, 700);
    toast('Sample bank statement CSV downloaded — upload it here to test the real CSV parser.', 'success');
  };

  const handleManualParse = async () => {
    if (!pending || !inspection) return;
    const mapping = mappingFromSelects({
      headerRowIndex,
      date: dateCol,
      narration: narrationCol,
      debit: debitCol,
      credit: creditCol,
      balance: balanceCol,
      amount: amountCol,
    });
    if (!isMappingUsable(mapping)) {
      setError('Map Date, Narration and at least one of Debit, Credit or single Amount columns.');
      return;
    }
    await runParse(pending, mapping);
  };

  const mapperHeaders = inspection?.rows[headerRowIndex] ?? [];
  const maxMonthly = summary ? Math.max(1, ...summary.monthlyCreditsLakhs) : 1;

  return (
    <section className="card overflow-hidden">
      <div className="flex flex-col gap-3 border-b border-slate-100 px-5 py-4 sm:px-6 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex items-start gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-navy-800 to-navy-950 text-emerald-300 shadow-sm">
            <Landmark className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-[15px] font-extrabold tracking-tight text-navy-950">Upload Real Bank Statement (.csv)</h3>
              <Badge tone="emerald">
                <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                SHA-256 · private Storage
              </Badge>
            </div>
            <p className="mt-0.5 max-w-3xl text-[12px] leading-relaxed text-slate-500">
              Drop a net-banking CSV from SBI, HDFC, ICICI, Axis or any Indian bank. The parser handles preamble rows, quoted commas and Indian amounts
              (<span className="font-mono">1,25,000.00</span>, <span className="font-mono">Cr</span>/<span className="font-mono">Dr</span>) — auto-detecting Date, Narration,
              Debit, Credit and Closing Balance, with a manual column mapper for unusual headers.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            ref={inputRef}
            type="file"
            accept=".csv,text/csv"
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void handleFile(file);
              event.target.value = '';
            }}
          />
          <Button variant="secondary" size="sm" onClick={handleDownloadSample}>
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Download Sample Bank Statement .csv
          </Button>
          <Button variant="primary" size="sm" disabled={busy} onClick={() => inputRef.current?.click()}>
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Upload className="h-3.5 w-3.5" aria-hidden="true" />}
            {busy ? 'Parsing statement…' : 'Upload CSV'}
          </Button>
        </div>
      </div>

      <div className="space-y-4 p-4 sm:p-5 sm:px-6">
        {error && (
          <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[12px] font-semibold leading-relaxed text-red-800" role="alert">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {(warnings.length > 0 || (summary && summary.warnings.length > 0)) && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[11.5px] leading-relaxed text-amber-900">
            <p className="flex items-center gap-1.5 font-bold">
              <AlertTriangle className="h-4 w-4" aria-hidden="true" />
              Parser notes ({(warnings.length > 0 ? warnings : summary?.warnings ?? []).length})
            </p>
            <ul className="mt-1.5 list-disc space-y-1 pl-5">
              {(warnings.length > 0 ? warnings : summary?.warnings ?? []).map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          </div>
        )}

        {mapperOpen && inspection && pending && (
          <div className="rounded-2xl border border-navy-200 bg-navy-50/40 p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="flex items-center gap-1.5 text-[12.5px] font-extrabold text-navy-950">
                  <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
                  Manual column mapper — {pending.file.name}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  {inspection.rows.length} row(s) detected, delimiter <span className="font-mono">{inspection.delimiter === '\t' ? 'TAB' : inspection.delimiter}</span>, confidence{' '}
                  {inspection.confidence}. Pick the header row and the columns to use.
                </p>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setMapperOpen(false);
                  setError(null);
                  setPending(null);
                  setInspection(null);
                }}
              >
                Cancel
              </Button>
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <label className="block lg:col-span-4">
                <span className="mb-1 block text-[10.5px] font-bold text-slate-600">Header row</span>
                <select
                  value={headerRowIndex}
                  onChange={(event) => {
                    const next = Number(event.target.value);
                    setHeaderRowIndex(next);
                    setInspection({
                      ...inspection,
                      headerRowIndex: next,
                      headers: inspection.rows[next] ?? [],
                      previewRows: inspection.rows.slice(next + 1, next + 4),
                    });
                    setDateCol('');
                    setNarrationCol('');
                    setDebitCol('');
                    setCreditCol('');
                    setBalanceCol('');
                    setAmountCol('');
                  }}
                  className="field h-9 py-1.5 text-[11.5px] font-semibold"
                >
                  {inspection.rows.slice(0, 40).map((row, index) => (
                    <option key={index} value={index}>
                      Row {index + 1}: {row.join(' | ').slice(0, 110)}
                    </option>
                  ))}
                </select>
              </label>
              {[
                { label: 'Date *', value: dateCol, set: setDateCol, optional: false },
                { label: 'Narration / Description *', value: narrationCol, set: setNarrationCol, optional: false },
                { label: 'Debit / Withdrawal', value: debitCol, set: setDebitCol, optional: true },
                { label: 'Credit / Deposit', value: creditCol, set: setCreditCol, optional: true },
                { label: 'Closing Balance', value: balanceCol, set: setBalanceCol, optional: true },
                { label: 'Single Amount (Cr/Dr)', value: amountCol, set: setAmountCol, optional: true },
              ].map((field) => (
                <label key={field.label} className="block">
                  <span className="mb-1 block text-[10.5px] font-bold text-slate-600">{field.label}</span>
                  <select
                    value={field.value}
                    onChange={(event) => field.set(event.target.value)}
                    className="field h-9 py-1.5 text-[11.5px] font-semibold"
                  >
                    <option value="">{field.optional ? '— Not mapped —' : '— Select column —'}</option>
                    {mapperHeaders.map((header, index) => (
                      <option key={`${index}-${header}`} value={String(index)}>
                        {String.fromCharCode(65 + (index % 26))} · {header || `Column ${index + 1}`}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
            {inspection.previewRows.length > 0 && (
              <div className="mt-3 overflow-x-auto rounded-xl border border-slate-200 bg-white">
                <table className="w-full min-w-[520px] text-left text-[10.5px]">
                  <thead className="bg-slate-50 text-slate-500">
                    <tr>
                      {mapperHeaders.map((header, index) => (
                        <th key={`${index}-${header}`} className="px-2.5 py-2 font-extrabold">
                          {header || `Col ${index + 1}`}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {inspection.previewRows.slice(0, 3).map((row, rowIndex) => (
                      <tr key={rowIndex}>
                        {mapperHeaders.map((_, index) => (
                          <td key={index} className="max-w-[180px] truncate px-2.5 py-1.5 text-slate-600">
                            {row[index] ?? ''}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Button variant="emerald" size="sm" disabled={busy} onClick={() => void handleManualParse()}>
                {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />}
                {busy ? 'Parsing…' : 'Parse CSV with selected columns'}
              </Button>
              <span className="text-[10.5px] text-slate-500">Use either Debit + Credit columns, or a single Amount column with Cr/Dr suffix or balance movement.</span>
            </div>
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
            'flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-5 py-5 text-center transition',
            dragActive ? 'border-emerald-500 bg-emerald-50/70' : 'border-slate-200 bg-slate-50/50',
          )}
        >
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white text-navy-700 shadow-sm ring-1 ring-slate-200">
            <FileText className="h-[18px] w-[18px]" aria-hidden="true" />
          </div>
          <p className="mt-2.5 text-[12.5px] font-extrabold text-navy-950">Drop a bank statement .csv here, or browse</p>
          <p className="mt-0.5 max-w-xl text-[11px] leading-relaxed text-slate-500">
            SBI / HDFC / ICICI / Axis / Kotak / PNB / BoB / Canara / generic formats · quoted commas · Indian currency · preamble rows · up to 15 MB
          </p>
        </div>

        {summary && (
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                <div>
                  <p className="text-[12.5px] font-extrabold text-navy-950">
                    Parsed statement · {summary.bankName ?? 'Bank account'} {summary.accountNumberMasked ? `· ${summary.accountNumberMasked}` : ''} · {summary.fileName}
                  </p>
                  <p className="mt-0.5 text-[11px] font-medium text-slate-500">
                    {summary.statementFrom ? formatDate(summary.statementFrom) : '—'} to {summary.statementTo ? formatDate(summary.statementTo) : '—'} ·{' '}
                    {formatNumberIN(summary.transactionCount, 0)} transaction(s) · {summary.monthsCovered} month(s) covered · uploaded {formatDateTime(summary.uploadedAt)}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge tone="emerald" dot>
                  AA cashflow updated
                </Badge>
                <CopyButton text={summary.sha256} compact />
              </div>
            </div>

            <div className="mt-3.5 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
              {[
                { label: 'Total credits', value: formatLakhs(summary.totalCreditsLakhs), hint: 'All deposits in period' },
                { label: 'Total debits', value: formatLakhs(summary.totalDebitsLakhs), hint: 'All withdrawals in period' },
                { label: 'Average monthly balance', value: formatLakhs(summary.averageMonthlyBalanceLakhs), hint: 'Daily closing balance average' },
                { label: 'Closing balance', value: summary.closingBalanceLakhs !== undefined ? formatLakhs(summary.closingBalanceLakhs) : '—', hint: 'Latest statement balance' },
                { label: 'EMI outflows', value: `${formatNumberIN(summary.emiOutflowCount, 0)} · ${formatLakhs(summary.emiOutflowLakhs)}`, hint: 'EMI / LOAN / NACH / ECS / ACH' },
                {
                  label: 'Cheque bounce / returns',
                  value: formatNumberIN(summary.chequeBounceCount, 0),
                  hint: summary.chequeBounceCount > 0 ? 'Discipline score reduced' : 'Clean conduct',
                },
              ].map((cell) => (
                <div key={cell.label} className="rounded-xl border border-slate-200 bg-white px-3 py-2.5">
                  <p className="text-[9.5px] font-extrabold uppercase tracking-[0.1em] text-slate-400">{cell.label}</p>
                  <p className="mt-1 text-[15px] font-extrabold leading-tight tracking-tight text-navy-950">{cell.value}</p>
                  <p className="mt-0.5 truncate text-[9.5px] font-medium text-slate-400">{cell.hint}</p>
                </div>
              ))}
            </div>

            <div className="mt-3.5">
              <p className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-slate-400">Monthly credit series (₹ Lakhs · trailing 12 months)</p>
              <div className="mt-2 grid grid-cols-6 gap-1.5 sm:grid-cols-12">
                {summary.monthlyCreditsLakhs.map((value, index) => (
                  <div key={`${summary.monthlyCreditLabels[index] ?? index}-${index}`} className="rounded-lg bg-white px-1.5 py-1.5 ring-1 ring-slate-200" title={`${summary.monthlyCreditLabels[index] ?? ''}: ${formatLakhs(value)}`}>
                    <div className="flex h-12 items-end">
                      <div
                        className="w-full rounded-t bg-emerald-500/80"
                        style={{ height: `${Math.max(4, Math.round((value / maxMonthly) * 100))}%` }}
                      />
                    </div>
                    <p className="mt-1 truncate text-center text-[8.5px] font-bold text-slate-500">
                      {(summary.monthlyCreditLabels[index] ?? '').split(' ')[0]}
                    </p>
                    <p className="truncate text-center font-mono text-[8.5px] font-bold text-navy-900">{value.toFixed(1)}</p>
                  </div>
                ))}
              </div>
            </div>

            {summary.chequeBounceSamples.length > 0 && (
              <div className="mt-3 rounded-xl border border-red-200 bg-red-50/70 px-3.5 py-2.5 text-[10.5px] leading-relaxed text-red-900">
                <p className="font-extrabold">Detected cheque bounce / return transactions</p>
                <ul className="mt-1 list-disc space-y-0.5 pl-4">
                  {summary.chequeBounceSamples.map((sample) => (
                    <li key={sample}>{sample}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="mt-3 flex flex-wrap items-center gap-2">
              {pending && inspection && !mapperOpen && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => openMapper(inspection, pending.text, pending.file, pending.sha256, pending.uploadedAt)}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                  Adjust columns
                </Button>
              )}
              <Button variant="secondary" size="sm" onClick={handleDownloadSample}>
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Download Sample CSV
              </Button>
              <span className="text-[10px] font-medium text-slate-400">
                CSV stored in private Storage (digital_vault) · SHA-256 <span className="font-mono">{summary.sha256.slice(0, 16)}…</span>
              </span>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

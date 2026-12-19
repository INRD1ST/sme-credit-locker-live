import { useEffect, useRef, useState, type DragEvent } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Download,
  FileJson,
  FileText,
  Upload,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { downloadText } from '../lib/files';
import {
  buildCsvTemplate,
  buildJsonTemplate,
  parseFinancialImport,
  type FinancialImportResult,
} from '../lib/parsers';
import { Button, Modal, cn } from './ui';

const MAX_IMPORT_BYTES = 2 * 1024 * 1024;

export function ImportDataModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { profile, now, applyFinancials } = useApp();
  const [result, setResult] = useState<FinancialImportResult | null>(null);
  const [fileName, setFileName] = useState('');
  const [dragActive, setDragActive] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [pastedText, setPastedText] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setResult(null);
    setFileName('');
    setDragActive(false);
    setFileError(null);
    setPastedText('');
  }, [open]);

  const processText = (text: string, name: string) => {
    const parsed = parseFinancialImport(text, name, profile.financials);
    setResult(parsed);
    setFileName(name);
    setFileError(null);
  };

  const handleFile = async (file: File) => {
    setFileError(null);
    setResult(null);
    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.csv') && !lower.endsWith('.json')) {
      setFileError('Unsupported file type. Upload a .csv or .json file using the template format.');
      return;
    }
    if (file.size > MAX_IMPORT_BYTES) {
      setFileError('File is larger than 2 MB. Financial import files should be small CSV or JSON documents.');
      return;
    }
    try {
      const text = await file.text();
      if (!text.trim()) {
        setFileError('The selected file is empty.');
        return;
      }
      processText(text, file.name);
    } catch {
      setFileError('Could not read the selected file. Check that it is a valid UTF-8 CSV or JSON file.');
    }
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragActive(false);
    const file = event.dataTransfer.files?.[0];
    if (file) void handleFile(file);
  };

  const handleApply = () => {
    if (!result || result.error || result.changes.length === 0) return;
    const labels = result.changes.map((change) => change.label);
    applyFinancials(result.patch, {
      action: 'data_imported',
      detail: `Imported ${fileName || 'pasted data'} — ${result.changes.length} field${result.changes.length === 1 ? '' : 's'} updated from ${result.format.toUpperCase()} (${labels.slice(0, 4).join(', ')}${labels.length > 4 ? '…' : ''}).`,
    });
    onClose();
  };

  const downloadCsv = () => {
    downloadText(`sme-financials-template_${profile.id}.csv`, buildCsvTemplate(profile.financials, now), 'text/csv;charset=utf-8');
  };
  const downloadJson = () => {
    downloadText(`sme-financials-template_${profile.id}.json`, buildJsonTemplate(profile.financials), 'application/json;charset=utf-8');
  };

  const errorMessage = fileError ?? result?.error ?? null;
  const canApply = Boolean(result && !result.error && result.changes.length > 0);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Import CSV / JSON financials"
      subtitle="Upload or paste real figures to replace the demo assumptions. The file is parsed in your browser and all scores, ratios and lender matches recalculate instantly."
      icon={<Upload className="h-5 w-5" aria-hidden="true" />}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="emerald" onClick={handleApply} disabled={!canApply}>
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            Apply &amp; Recalculate{result && result.changes.length > 0 ? ` (${result.changes.length})` : ''}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[12px] leading-relaxed text-slate-600">
            Start from the current figures: download a ready-to-edit template, change the values, then upload it here.
          </p>
          <div className="flex shrink-0 flex-wrap gap-2">
            <button
              type="button"
              onClick={downloadCsv}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11.5px] font-bold text-navy-900 shadow-sm transition hover:border-slate-300 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              CSV template
            </button>
            <button
              type="button"
              onClick={downloadJson}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11.5px] font-bold text-navy-900 shadow-sm transition hover:border-slate-300 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              JSON template
            </button>
          </div>
        </div>

        <div
          onDragOver={(event) => {
            event.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={handleDrop}
          className={cn(
            'relative flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-7 text-center transition',
            dragActive
              ? 'border-emerald-500 bg-emerald-50/70'
              : 'border-slate-300 bg-white hover:border-navy-300 hover:bg-slate-50/60',
          )}
        >
          <input
            ref={inputRef}
            id="financial-import-file"
            type="file"
            accept=".csv,.json,text/csv,application/json"
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void handleFile(file);
              event.target.value = '';
            }}
          />
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-navy-50 text-navy-800">
            <Upload className="h-5 w-5" aria-hidden="true" />
          </div>
          <p className="mt-3 text-[13.5px] font-extrabold text-navy-950">
            Drop a CSV or JSON file here
          </p>
          <p className="mt-1 text-[11.5px] text-slate-500">Up to 2 MB · parsed locally, never uploaded to a server</p>
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="mt-3 inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-navy-900 shadow-sm transition hover:border-navy-400 hover:bg-slate-50"
          >
            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
            Browse files
          </button>
          {fileName && (
            <p className="mt-2 inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-slate-500">
              <FileJson className="h-3.5 w-3.5" aria-hidden="true" />
              {fileName}
            </p>
          )}
        </div>

        <details className="group rounded-2xl border border-slate-200 bg-slate-50/50">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 text-[12px] font-bold text-navy-950">
            <span>Or paste CSV / JSON directly</span>
            <span className="text-[11px] font-semibold text-slate-400 group-open:hidden">Show</span>
            <span className="hidden text-[11px] font-semibold text-slate-400 group-open:inline">Hide</span>
          </summary>
          <div className="border-t border-slate-200 p-3.5">
            <textarea
              value={pastedText}
              onChange={(event) => setPastedText(event.target.value)}
              rows={5}
              spellCheck={false}
              placeholder={'key,value,...\nmab,9.2\nbank_credits,,...'}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 font-mono text-[11.5px] leading-relaxed text-navy-950 placeholder:text-slate-400 focus:border-navy-500 focus:outline-none focus:ring-2 focus:ring-navy-500/15"
            />
            <div className="mt-2.5 flex justify-end">
              <Button
                variant="secondary"
                size="sm"
                disabled={!pastedText.trim()}
                onClick={() => processText(pastedText, 'pasted-data')}
              >
                Parse pasted data
              </Button>
            </div>
          </div>
        </details>

        {errorMessage && (
          <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[12.5px] font-semibold leading-relaxed text-red-800" role="alert">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
        )}

        {result && !result.error && result.warnings.length > 0 && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[12px] leading-relaxed text-amber-900">
            <p className="flex items-center gap-1.5 font-bold">
              <AlertTriangle className="h-4 w-4" aria-hidden="true" />
              Warnings ({result.warnings.length})
            </p>
            <ul className="mt-1.5 list-disc space-y-1 pl-5">
              {result.warnings.map((warning, index) => (
                <li key={index}>{warning}</li>
              ))}
            </ul>
          </div>
        )}

        {result && !result.error && result.changes.length === 0 && (
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-[12.5px] font-semibold text-slate-600">
            No changes detected — the imported values match the current figures for {profile.shortName}.
          </div>
        )}

        {result && !result.error && result.changes.length > 0 && (
          <div>
            <div className="mb-2 flex items-center justify-between gap-2">
              <p className="text-[12.5px] font-extrabold text-navy-950">
                Preview changes ({result.changes.length} field{result.changes.length === 1 ? '' : 's'})
              </p>
              <span className="rounded-full bg-navy-50 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-navy-700">
                {result.format}
              </span>
            </div>
            <div className="max-h-64 overflow-auto rounded-2xl border border-slate-200">
              <table className="w-full min-w-[520px] border-collapse text-left">
                <thead className="table-head sticky top-0 z-10">
                  <tr>
                    <th className="px-3.5 py-2.5">Field</th>
                    <th className="px-3.5 py-2.5">Current</th>
                    <th className="px-3.5 py-2.5">Imported</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {result.changes.map((change) => (
                    <tr key={change.field}>
                      <td className="px-3.5 py-2.5 text-[12px] font-bold text-navy-950">{change.label}</td>
                      <td className="px-3.5 py-2.5 text-[12px] text-slate-500">{change.oldValue}</td>
                      <td className="px-3.5 py-2.5 text-[12px] font-bold text-emerald-700">{change.newValue}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-[11px] leading-relaxed text-slate-500">
              Applying replaces only the listed fields. All ratios, the Credit Readiness Score, eligible exposure, rejection
              flags, matched offers and CA brief recalculate immediately.
            </p>
          </div>
        )}
      </div>
    </Modal>
  );
}

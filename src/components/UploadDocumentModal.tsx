import { useEffect, useRef, useState, type DragEvent } from 'react';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  FileText,
  Loader2,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ACCEPTED_UPLOAD_TYPES, DOC_CATEGORIES, MAX_UPLOAD_BYTES } from '../data/catalog';
import { sha256Hex } from '../lib/crypto';
import { formatFileSize, getPeriodLabels, makeId } from '../lib/format';
import type { DocCategory, VaultDocument } from '../types';
import { Button, Modal, cn } from './ui';

const ALLOWED_EXTENSIONS = ['pdf', 'csv', 'json', 'txt', 'png', 'jpg', 'jpeg', 'webp'];

function defaultPeriod(category: DocCategory, periods: ReturnType<typeof getPeriodLabels>): string {
  switch (category) {
    case 'GSTR-1':
    case 'GSTR-3B':
      return periods.gstr;
    case 'ITR Acknowledgement':
    case 'ITR JSON':
      return periods.itr;
    case 'Balance Sheet & P&L':
    case 'Asset & Liability Statement':
      return periods.bs;
    case 'Udyam Registration':
      return periods.udyam;
    case 'Bank Statement':
      return periods.bank;
    case 'Land Patta / Title Deed':
    case 'Lease / Rent Agreement':
      return 'Registered';
    case 'Shop / Municipal Trade License':
    case 'Insurance Policy':
      return periods.fy;
  }
}

function detectCategory(name: string): DocCategory | null {
  const lower = name.toLowerCase();
  if (/patta|title[\s_-]*deed|land[\s_-]*record/.test(lower)) return 'Land Patta / Title Deed';
  if (/lease|rent[\s_-]*agreement/.test(lower)) return 'Lease / Rent Agreement';
  if (/trade[\s_-]*licen[cs]e|municipal|shop[\s_-]*licen[cs]e/.test(lower)) return 'Shop / Municipal Trade License';
  if (/a[\s_-]*&\s*[\s_-]*l|asset[\s_-]*(and|&)[\s_-]*liabilit|balance[\s_-]*liabilit/.test(lower)) return 'Asset & Liability Statement';
  if (/gstr[\s_-]*1(?![0-9])/.test(lower)) return 'GSTR-1';
  if (/gstr[\s_-]*3b/.test(lower)) return 'GSTR-3B';
  if (/\bitr\b|income[\s_-]*tax|acknowledg/.test(lower)) return 'ITR Acknowledgement';
  if (/balance[\s_-]*sheet|financial|p&l|pnl|audited/.test(lower)) return 'Balance Sheet & P&L';
  if (/udyam/.test(lower)) return 'Udyam Registration';
  if (/bank|statement/.test(lower)) return 'Bank Statement';
  return null;
}

function mimeFromName(name: string): string {
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  switch (ext) {
    case 'pdf':
      return 'application/pdf';
    case 'csv':
      return 'text/csv';
    case 'json':
      return 'application/json';
    case 'txt':
      return 'text/plain';
    case 'png':
      return 'image/png';
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg';
    case 'webp':
      return 'image/webp';
    default:
      return 'application/octet-stream';
  }
}

export function UploadDocumentModal({
  open,
  onClose,
  allowedCategories,
  initialCategory,
}: {
  open: boolean;
  onClose: () => void;
  allowedCategories?: DocCategory[];
  initialCategory?: DocCategory;
}) {
  const { profile, addUploadedDocument } = useApp();
  const categories = allowedCategories ?? DOC_CATEGORIES;
  const [file, setFile] = useState<File | null>(null);
  const [category, setCategory] = useState<DocCategory>(initialCategory ?? categories[0]);
  const [period, setPeriod] = useState('');
  const [issuer, setIssuer] = useState('');
  const [dragActive, setDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const periods = getPeriodLabels(new Date());
    const list = allowedCategories ?? DOC_CATEGORIES;
    const startCategory = initialCategory && list.includes(initialCategory) ? initialCategory : list[0];
    setFile(null);
    setCategory(startCategory);
    setPeriod(defaultPeriod(startCategory, periods));
    setIssuer('');
    setDragActive(false);
    setUploading(false);
    setError(null);
    if (inputRef.current) inputRef.current.value = '';
    if (cameraInputRef.current) cameraInputRef.current.value = '';
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialCategory]);

  const acceptFile = (candidate: File) => {
    setError(null);
    const ext = candidate.name.split('.').pop()?.toLowerCase() ?? '';
    if (!ALLOWED_EXTENSIONS.includes(ext)) {
      setError('Unsupported file type. Upload PDF, CSV, JSON, TXT, PNG, JPG or WEBP.');
      return;
    }
    if (candidate.size === 0) {
      setError('The selected file is empty.');
      return;
    }
    if (candidate.size > MAX_UPLOAD_BYTES) {
      setError(`File is too large (${formatFileSize(candidate.size)}). Maximum size is ${formatFileSize(MAX_UPLOAD_BYTES)}.`);
      return;
    }
    setFile(candidate);
    const detected = detectCategory(candidate.name);
    if (detected && categories.includes(detected)) {
      setCategory(detected);
      setPeriod(defaultPeriod(detected, getPeriodLabels(new Date())));
    }
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragActive(false);
    const dropped = event.dataTransfer.files?.[0];
    if (dropped) acceptFile(dropped);
  };

  const handleCategoryChange = (next: DocCategory) => {
    setCategory(next);
    setPeriod(defaultPeriod(next, getPeriodLabels(new Date())));
  };

  const handleUpload = async () => {
    if (!file) {
      setError('Choose a file to upload first.');
      return;
    }
    if (!period.trim()) {
      setError('Enter a document period (for example "Nov 2026" or "FY 2025-26").');
      return;
    }
    setUploading(true);
    setError(null);
    try {
      const buffer = await file.arrayBuffer();
      const sha256 = await sha256Hex(buffer);
      const id = makeId('doc');
      const doc: VaultDocument = {
        id,
        name: file.name,
        category,
        period: period.trim(),
        issuer: issuer.trim() || 'Local Upload',
        mimeType: file.type || mimeFromName(file.name),
        size: file.size,
        sha256,
        uploadedAt: new Date().toISOString(),
        source: 'upload',
        health: 'healthy',
        verified: true,
        hasBlob: false,
        note: 'Uploaded to the private Supabase Storage bucket (credit-documents). SHA-256 was computed in-browser over the original file bytes before upload.',
      };
      await addUploadedDocument(doc, file);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed while computing the SHA-256 fingerprint.');
      setUploading(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!uploading) onClose();
      }}
      title="Upload a document"
      subtitle={`Add a real file to ${profile.shortName}'s vault. SHA-256 is computed locally with Web Crypto, then the file is uploaded to private Supabase Storage.`}
      icon={<Upload className="h-5 w-5" aria-hidden="true" />}
      size="lg"
      hideClose={uploading}
      closeOnBackdrop={!uploading}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={uploading}>
            Cancel
          </Button>
          <Button variant="emerald" onClick={() => void handleUpload()} disabled={!file || uploading}>
            {uploading ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            )}
            {uploading ? 'Hashing & uploading…' : 'Upload & Verify (SHA-256)'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error && (
          <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[12.5px] font-semibold leading-relaxed text-red-800" role="alert">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {!file ? (
          <div
            onDragOver={(event) => {
              event.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={handleDrop}
            className={cn(
              'flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-8 text-center transition',
              dragActive
                ? 'border-emerald-500 bg-emerald-50/70'
                : 'border-slate-300 bg-white hover:border-navy-300 hover:bg-slate-50/60',
            )}
          >
            <input
              ref={inputRef}
              id="vault-upload-file"
              type="file"
              accept={ACCEPTED_UPLOAD_TYPES}
              className="sr-only"
              onChange={(event) => {
                const selected = event.target.files?.[0];
                if (selected) acceptFile(selected);
              }}
            />
            <input
              ref={cameraInputRef}
              id="vault-upload-camera"
              type="file"
              accept="image/*"
              capture="environment"
              className="sr-only"
              aria-label="Scan document with camera"
              onChange={(event) => {
                const selected = event.target.files?.[0];
                if (selected) acceptFile(selected);
                event.target.value = '';
              }}
            />
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-navy-50 text-navy-800">
              <Upload className="h-5 w-5" aria-hidden="true" />
            </div>
            <p className="mt-3 text-[13.5px] font-extrabold text-navy-950">Drop a file here, or browse</p>
            <p className="mt-1 text-[11.5px] leading-relaxed text-slate-500">
              PDF, CSV, JSON, TXT, PNG, JPG or WEBP · up to {formatFileSize(MAX_UPLOAD_BYTES)}
            </p>
            <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-navy-900 shadow-sm transition hover:border-navy-400 hover:bg-slate-50"
              >
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                Choose file
              </button>
              <button
                type="button"
                onClick={() => cameraInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2 text-xs font-extrabold text-emerald-800 shadow-sm transition hover:border-emerald-400 hover:bg-emerald-100"
              >
                <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                Scan with Camera
              </button>
            </div>
            <p className="mt-2 text-[10px] font-medium text-slate-400">On mobile, “Scan with Camera” opens your rear camera to photograph Land Pattas, invoices or certificates directly into the vault.</p>
          </div>
        ) : (
          <div className="flex items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/50 px-4 py-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white text-emerald-700 shadow-sm ring-1 ring-emerald-100">
              <FileText className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-extrabold text-navy-950">{file.name}</p>
              <p className="mt-0.5 text-[11.5px] text-slate-500">
                {formatFileSize(file.size)} · {file.type || mimeFromName(file.name)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setFile(null);
                setError(null);
                if (inputRef.current) inputRef.current.value = '';
              }}
              disabled={uploading}
              className="rounded-lg p-2 text-slate-400 transition hover:bg-white hover:text-navy-900 disabled:opacity-50"
              aria-label="Remove selected file"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1 block text-[11.5px] font-bold text-slate-700">Document category</span>
            <select
              value={category}
              onChange={(event) => handleCategoryChange(event.target.value as DocCategory)}
              disabled={uploading}
              className="field h-10 py-2 text-[12.5px] font-bold"
            >
              {categories.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-[11.5px] font-bold text-slate-700">Period / assessment year</span>
            <input
              type="text"
              value={period}
              onChange={(event) => setPeriod(event.target.value)}
              disabled={uploading}
              placeholder="e.g. Nov 2026 or FY 2025-26"
              className="field h-10 py-2 text-[12.5px] font-semibold"
            />
          </label>
          <label className="block sm:col-span-2">
            <span className="mb-1 block text-[11.5px] font-bold text-slate-700">
              Issuer / source <span className="font-medium text-slate-400">(optional)</span>
            </span>
            <input
              type="text"
              value={issuer}
              onChange={(event) => setIssuer(event.target.value)}
              disabled={uploading}
              placeholder="e.g. Deshmukh & Associates, CA"
              className="field h-10 py-2 text-[12.5px] font-semibold"
            />
          </label>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 text-[11.5px] leading-relaxed text-slate-500">
          <p className="flex items-start gap-2">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
            <span>
              The file is read with <span className="font-mono">File.arrayBuffer()</span> and hashed with{' '}
              <span className="font-mono">crypto.subtle.digest('SHA-256')</span>. It is then uploaded to the private{' '}
              <span className="font-mono">credit-documents</span> Storage bucket under{' '}
              <span className="font-mono">{'{lockerId}/{category}/…'}</span> and its metadata row is saved in{' '}
              <span className="font-mono">public.locker_documents</span>. Downloads use short-lived signed URLs.
            </span>
          </p>
        </div>
      </div>
    </Modal>
  );
}

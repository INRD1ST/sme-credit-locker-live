import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileJson,
  FileText,
  Loader2,
  Printer,
  ShieldCheck,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  buildCreditPack,
  downloadCreditPackHtml,
  downloadCreditPackJson,
  printCreditPack,
  type CreditPackResult,
} from '../lib/export';
import { formatDateTime, getConsentStatus } from '../lib/format';
import { Button, CopyButton, Modal } from './ui';

interface PackState {
  result: CreditPackResult;
  generatedAt: Date;
}

export function ExportModal() {
  const { exportOpen, closeExport, profile, analytics, logAuditEvent, toast } = useApp();
  const [packState, setPackState] = useState<PackState | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    if (!exportOpen) {
      setPackState(null);
      setError(null);
      setLoading(false);
      return;
    }
    let cancelled = false;
    const generatedAt = new Date();
    setLoading(true);
    setError(null);
    setPackState(null);
    buildCreditPack(profile, analytics, generatedAt)
      .then((result) => {
        if (!cancelled) setPackState({ result, generatedAt });
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Unable to build the credit pack.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // Rebuild only when the modal opens (or the user explicitly retries).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exportOpen, retryKey]);

  const activeConsents = profile.consents.filter(
    (consent) => getConsentStatus(consent, new Date()) === 'active',
  ).length;

  const recordExport = (format: string, packHash: string) => {
    void logAuditEvent({
      actor: 'SME Owner',
      action: 'pack_exported',
      detail: `Exported Verifiable Credit Pack (${format}) — pack SHA-256 ${packHash.slice(0, 16)}…`,
      token: packHash,
    });
  };

  const handleJson = () => {
    if (!packState) return;
    downloadCreditPackJson(profile, packState.result, packState.generatedAt);
    recordExport('JSON', packState.result.packHash);
    toast('Verifiable Credit Pack (JSON) downloaded.', 'success');
  };

  const handleHtml = () => {
    if (!packState) return;
    downloadCreditPackHtml(profile, analytics, packState.result, packState.generatedAt);
    recordExport('printable HTML', packState.result.packHash);
    toast('Print-ready Credit Pack (HTML) downloaded.', 'success');
  };

  const handlePrint = () => {
    if (!packState) return;
    const opened = printCreditPack(profile, analytics, packState.result, packState.generatedAt);
    if (!opened) {
      toast('Print window was blocked — downloaded the print-ready HTML instead.', 'warning');
      downloadCreditPackHtml(profile, analytics, packState.result, packState.generatedAt);
      recordExport('printable HTML (popup blocked)', packState.result.packHash);
      return;
    }
    recordExport('printable PDF view', packState.result.packHash);
  };

  return (
    <Modal
      open={exportOpen}
      onClose={closeExport}
      title="Export Verifiable Credit Pack"
      subtitle={`A hash-sealed snapshot of ${profile.legalName} — documents, ratios, score, consents, audit trail and pack fingerprint.`}
      icon={<ShieldCheck className="h-5 w-5" aria-hidden="true" />}
      size="lg"
      footer={
        <Button variant="secondary" onClick={closeExport}>
          Close
        </Button>
      }
    >
      {loading && (
        <div className="flex flex-col items-center justify-center gap-3 py-14 text-center">
          <Loader2 className="h-7 w-7 animate-spin text-emerald-600" aria-hidden="true" />
          <p className="text-sm font-bold text-navy-950">Sealing your credit pack…</p>
          <p className="text-xs text-slate-500">Computing SHA-256 pack hash and verifying document fingerprints.</p>
        </div>
      )}

      {!loading && error && (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-5 text-center">
          <AlertCircle className="mx-auto h-6 w-6 text-red-600" aria-hidden="true" />
          <p className="mt-2 text-sm font-bold text-red-800">Could not build the credit pack</p>
          <p className="mt-1 text-xs text-red-700">{error}</p>
          <Button variant="secondary" size="sm" className="mt-4" onClick={() => setRetryKey((key) => key + 1)}>
            Try again
          </Button>
        </div>
      )}

      {!loading && !error && packState && (
        <div className="space-y-5">
          <div className="rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50 via-white to-white p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[10.5px] font-extrabold uppercase tracking-[0.12em] text-emerald-700">
                  Pack SHA-256 fingerprint
                </p>
                <p className="mt-1.5 break-all font-mono text-[11.5px] leading-relaxed text-navy-950">
                  {packState.result.packHash}
                </p>
              </div>
              <CopyButton text={packState.result.packHash} compact className="shrink-0" />
            </div>
            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[11px] font-medium text-slate-500">
              <span>Sealed {formatDateTime(packState.generatedAt)}</span>
              <span>Schema v2 · includes stock DP, ITR JSON, A&L, UDIN &amp; registry stamps</span>
              <span>Verification instructions included</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {[
              { label: 'Documents', value: `${profile.docs.filter((doc) => doc.verified).length}/${profile.docs.length}`, hint: 'SHA-256 verified' },
              { label: 'Readiness', value: `${analytics.score.total}/100`, hint: analytics.score.band },
              { label: 'Active consents', value: String(activeConsents), hint: 'at export time' },
              { label: 'Audit events', value: String(profile.auditLog.length), hint: 'append-only trail' },
            ].map((stat) => (
              <div key={stat.label} className="rounded-xl border border-slate-200 bg-white px-3 py-3 text-center">
                <p className="text-lg font-extrabold tracking-tight text-navy-950">{stat.value}</p>
                <p className="mt-0.5 text-[10.5px] font-bold uppercase tracking-wider text-slate-500">{stat.label}</p>
                <p className="mt-0.5 text-[10px] text-slate-400">{stat.hint}</p>
              </div>
            ))}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={handleJson}
              className="group rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-sm transition hover:border-navy-300 hover:shadow-card"
            >
              <div className="flex items-center justify-between">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-navy-50 text-navy-800">
                  <FileJson className="h-5 w-5" aria-hidden="true" />
                </span>
                <Download className="h-4 w-4 text-slate-400 transition group-hover:text-navy-800" aria-hidden="true" />
              </div>
              <p className="mt-3 text-[13.5px] font-extrabold text-navy-950">Download JSON pack</p>
              <p className="mt-1 text-[11.5px] leading-relaxed text-slate-500">
                Machine-verifiable data pack with document hashes, ratios, score, flags, offers, consents and audit trail.
              </p>
            </button>

            <button
              type="button"
              onClick={handlePrint}
              className="group rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4 text-left shadow-sm transition hover:border-emerald-300 hover:bg-emerald-50 hover:shadow-card"
            >
              <div className="flex items-center justify-between">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-600 text-white">
                  <Printer className="h-5 w-5" aria-hidden="true" />
                </span>
                <Download className="h-4 w-4 text-emerald-600/60 transition group-hover:text-emerald-700" aria-hidden="true" />
              </div>
              <p className="mt-3 text-[13.5px] font-extrabold text-navy-950">Printable PDF view</p>
              <p className="mt-1 text-[11.5px] leading-relaxed text-slate-600">
                Opens a bank-style credit pack in a new tab and launches print — choose “Save as PDF” to share with lenders.
              </p>
            </button>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4">
            <p className="text-[11px] font-extrabold uppercase tracking-[0.1em] text-slate-500">What’s inside</p>
            <ul className="mt-2.5 grid gap-2 text-[12.5px] font-medium text-slate-700 sm:grid-cols-2">
              {[
                'Borrower identity & entity details',
                'Readiness score with six-pillar breakdown',
                'Eligible exposure across 3 facilities',
                'Loan Rejection Shield red flags & fixes',
                'Matched bank / NBFC offers',
                'Document SHA-256 verification table',
                'ITR JSON, A&L net worth, stock & DP, CA UDIN',
                'Consent grants, audit trail & pack hash',
              ].map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                  {item}
                </li>
              ))}
            </ul>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <button
              type="button"
              onClick={handleHtml}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-bold text-navy-900 shadow-sm transition hover:border-slate-300 hover:bg-slate-50"
            >
              <FileText className="h-4 w-4" aria-hidden="true" />
              Download print-ready HTML instead
            </button>
            <p className="text-[11px] leading-relaxed text-slate-500">
              Exports never include your Fireworks API key.
            </p>
          </div>
        </div>
      )}
    </Modal>
  );
}

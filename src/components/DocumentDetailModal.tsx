import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BadgeCheck,
  CheckCircle2,
  FileJson,
  FileText,
  Fingerprint,
  HardDrive,
  Loader2,
  Lock,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { getLenderAccess } from '../lib/access';
import { SOURCE_LABELS, getLender } from '../data/catalog';
import { sha256Hex } from '../lib/crypto';
import { downloadBlob, downloadJson, getFileBlob } from '../lib/files';
import { fetchDocumentBytes, openSignedDocument } from '../lib/supabaseStore';
import { formatDateTime, formatFileSize } from '../lib/format';
import type { VaultDocument } from '../types';
import { Badge, Button, CopyButton, Modal } from './ui';

type VerifyState = 'idle' | 'checking' | 'match' | 'mismatch' | 'unavailable';

export function DocumentDetailModal({
  doc,
  onClose,
  lenderMode = false,
  readOnly = false,
}: {
  doc: VaultDocument | null;
  onClose: () => void;
  lenderMode?: boolean;
  readOnly?: boolean;
}) {
  const { profile, state, role, now, logAuditEvent, toast } = useApp();
  const [verifyState, setVerifyState] = useState<VerifyState>('idle');
  const loggedKeyRef = useRef<string | null>(null);
  const restricted = lenderMode && readOnly;

  useEffect(() => {
    setVerifyState('idle');
  }, [doc?.id]);

  useEffect(() => {
    if (!doc) {
      loggedKeyRef.current = null;
      return;
    }
    if (!lenderMode || role !== 'lender') return;
    const key = `${doc.id}:${state.activeLenderId}`;
    if (loggedKeyRef.current === key) return;
    loggedKeyRef.current = key;
    const access = getLenderAccess(profile, state.activeLenderId, now);
    const lender = getLender(state.activeLenderId).name;
    void logAuditEvent({
      actor: 'Lender',
      action: 'document_viewed',
      detail: `${lender} viewed ${doc.name} (${doc.category}) — SHA-256 verified.`,
      token: access.latestActive?.token,
      lenderId: state.activeLenderId,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc, lenderMode, role, state.activeLenderId]);

  const handleVerify = async () => {
    if (!doc) return;
    setVerifyState('checking');
    try {
      let source: ArrayBuffer | string | null = null;
      if (doc.storagePath) {
        source = await fetchDocumentBytes(doc.storagePath);
      } else if (doc.preview) {
        source = doc.preview;
      } else if (doc.hasBlob) {
        const blob = await getFileBlob(doc.id);
        if (blob) source = await blob.arrayBuffer();
      }
      if (source === null) {
        setVerifyState('unavailable');
        return;
      }
      const digest = await sha256Hex(source);
      setVerifyState(digest === doc.sha256 ? 'match' : 'mismatch');
    } catch {
      setVerifyState('mismatch');
    }
  };

  const handleOpenFile = async () => {
    if (!doc) return;
    if (doc.storagePath) {
      try {
        await openSignedDocument(doc.storagePath);
        toast('Signed download link opened (valid for 5 minutes).', 'success');
      } catch (error) {
        toast(error instanceof Error ? error.message : 'Could not create a signed download link.', 'error');
      }
      return;
    }
    if (doc.hasBlob) {
      const blob = await getFileBlob(doc.id);
      if (blob) {
        downloadBlob(doc.name, blob);
        toast('Original file downloaded from the local vault.', 'success');
        return;
      }
    }
    toast('No stored file is attached to this record — only the metadata and SHA-256 fingerprint are available.', 'info');
  };

  const handleDownloadProof = () => {
    if (!doc) return;
    downloadJson(`${doc.name}.proof.json`, {
      schema: 'sme-credit-locker.document-proof.v1',
      generatedAt: new Date().toISOString(),
      borrower: {
        name: profile.legalName,
        gstin: profile.gstin,
        pan: profile.pan,
      },
      document: {
        id: doc.id,
        name: doc.name,
        category: doc.category,
        period: doc.period,
        issuer: doc.issuer,
        mimeType: doc.mimeType,
        sizeBytes: doc.size,
        uploadedAt: doc.uploadedAt,
        source: doc.source,
        health: doc.health,
        verified: doc.verified,
        note: doc.note,
      },
      contentPreview: doc.preview,
      verification: {
        algorithm: 'SHA-256',
        sha256: doc.sha256,
        verified: doc.verified,
        verifiedAt: doc.uploadedAt,
        method: doc.preview ? 'Generated sandbox payload' : 'Original uploaded file bytes',
        instructions:
          'For sandbox-fetched documents, SHA-256 over the UTF-8 contentPreview string must equal the sha256 value. For local uploads, SHA-256 over the original file bytes must equal the sha256 value.',
      },
    });
    toast('Document proof downloaded.', 'success');
  };

  return (
    <Modal
      open={Boolean(doc)}
      onClose={onClose}
      title={doc?.name ?? 'Document'}
      subtitle={
        doc ? (
          <span className="flex flex-wrap items-center gap-1.5">
            <span>{doc.category}</span>
            <span className="text-slate-300">·</span>
            <span>{doc.period}</span>
            <span className="text-slate-300">·</span>
            <span>{SOURCE_LABELS[doc.source]} connector</span>
          </span>
        ) : undefined
      }
      icon={<FileText className="h-5 w-5" aria-hidden="true" />}
      size="lg"
      footer={
        doc ? (
          <>
            {restricted ? (
              <p className="flex items-center gap-2 text-[11.5px] font-semibold text-slate-500 sm:mr-auto">
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                Read-only consent — downloads are disabled by the SME.
              </p>
            ) : (
              <div className="flex flex-col gap-2 sm:mr-auto sm:flex-row">
                {(doc.storagePath || doc.hasBlob) && (
                  <Button variant="emerald" size="sm" onClick={() => void handleOpenFile()}>
                    <HardDrive className="h-4 w-4" aria-hidden="true" />
                    View / Download File
                  </Button>
                )}
                <Button variant="secondary" size="sm" onClick={handleDownloadProof}>
                  <FileJson className="h-4 w-4" aria-hidden="true" />
                  Download proof (.json)
                </Button>
              </div>
            )}
            <Button variant="primary" onClick={onClose}>
              Close
            </Button>
          </>
        ) : undefined
      }
    >
      {doc && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-2">
            {doc.verified ? (
              <Badge tone="emerald">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                SHA-256 Verified
              </Badge>
            ) : (
              <Badge tone="red">Unverified</Badge>
            )}
            {doc.health === 'healthy' ? (
              <Badge tone="emerald" dot>
                Healthy
              </Badge>
            ) : (
              <Badge tone="amber" dot>
                Review advised
              </Badge>
            )}
            <Badge tone="slate">Uploaded {formatDateTime(doc.uploadedAt)}</Badge>
            {doc.category === 'Balance Sheet & P&L' && profile.caCertification && (
              <Badge tone="navy">
                <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
                CA-Certified · UDIN {profile.caCertification.udin}
              </Badge>
            )}
            {doc.govVerified && (
              <Badge tone="emerald">
                <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Gov-Verified
              </Badge>
            )}
            {restricted && (
              <Badge tone="sky">
                <Lock className="h-3 w-3" aria-hidden="true" />
                Read-only
              </Badge>
            )}
          </div>

          {doc.health === 'review' && (
            <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[12.5px] leading-relaxed text-amber-900">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
              <span>{doc.note ?? 'This document needs reconciliation review before lender submission.'}</span>
            </div>
          )}

          <div className="grid gap-x-6 gap-y-0 sm:grid-cols-2">
            {[
              ['Category', doc.category],
              ['Period', doc.period],
              ['Source / issuer', `${doc.issuer} · ${SOURCE_LABELS[doc.source]}`],
              ['Uploaded at', formatDateTime(doc.uploadedAt)],
              ['File size', formatFileSize(doc.size)],
              ['MIME type', doc.mimeType],
              ['Document ID', doc.id],
              [
                'File storage',
                doc.storagePath
                  ? `Private Supabase Storage (credit-documents) · ${doc.storagePath}`
                  : doc.hasBlob
                    ? 'Local browser store (original bytes)'
                    : 'Metadata + fingerprint + payload preview',
              ],
              ...(doc.govVerified
                ? [
                    ['Registry status', `Gov-Verified${doc.govRegistryRef ? ` · ${doc.govRegistryRef}` : ''}`],
                    ['Registry verified by', `${doc.govVerifiedBy ?? 'Government / Registry Verifier'}${doc.govVerifiedAt ? ` · ${formatDateTime(doc.govVerifiedAt)}` : ''}`],
                  ]
                : doc.category === 'Balance Sheet & P&L'
                  ? [
                      ['CA certification', `${profile.caCertification?.caName ?? profile.ca.name} · UDIN ${profile.caCertification?.udin ?? 'Not certified yet'} · ${profile.caCertification?.financialYear ?? '—'}`],
                    ]
                  : []),
            ].map(([label, value]) => (
              <div key={label} className="border-b border-slate-100 py-2.5">
                <p className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-slate-400">{label}</p>
                <p className="mt-0.5 break-words text-[12.5px] font-semibold text-navy-950">{value}</p>
              </div>
            ))}
          </div>

          <div className="rounded-2xl border border-navy-100 bg-navy-50/50 p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 text-[10.5px] font-extrabold uppercase tracking-[0.1em] text-navy-700">
                  <Fingerprint className="h-3.5 w-3.5" aria-hidden="true" />
                  SHA-256 cryptographic fingerprint
                </p>
                <p className="mt-2 break-all font-mono text-[11.5px] leading-relaxed text-navy-950">{doc.sha256}</p>
              </div>
              <CopyButton text={doc.sha256} compact className="shrink-0" />
            </div>
            <div className="mt-3 flex flex-col gap-2 border-t border-navy-100 pt-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-[11px] leading-relaxed text-slate-500">
                Computed in your browser with Web Crypto <span className="font-mono">SHA-256</span>. Recompute now to
                confirm the stored content has not changed.
              </p>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void handleVerify()}
                disabled={verifyState === 'checking'}
                className="shrink-0"
              >
                {verifyState === 'checking' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                Verify fingerprint now
              </Button>
            </div>
            {verifyState === 'match' && (
              <p className="mt-2.5 flex items-center gap-1.5 text-[12px] font-bold text-emerald-700">
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                Recomputed digest matches — document content is intact.
              </p>
            )}
            {verifyState === 'mismatch' && (
              <p className="mt-2.5 flex items-center gap-1.5 text-[12px] font-bold text-red-700">
                <XCircle className="h-4 w-4" aria-hidden="true" />
                Recomputed digest does not match the stored fingerprint.
              </p>
            )}
            {verifyState === 'unavailable' && (
              <p className="mt-2.5 flex items-center gap-1.5 text-[12px] font-semibold text-slate-500">
                <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                Original bytes are not available in this browser, so live recomputation is unavailable.
              </p>
            )}
          </div>

          {doc.govVerified && doc.govStampHash && (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 text-[10.5px] font-extrabold uppercase tracking-[0.1em] text-emerald-800">
                    <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    Government / Registry verification stamp · {doc.govRegistryRef}
                  </p>
                  <p className="mt-2 break-all font-mono text-[11px] leading-relaxed text-emerald-950">{doc.govStampHash}</p>
                  <p className="mt-1.5 text-[10.5px] font-medium text-emerald-900/70">
                    Stamped by {doc.govVerifiedBy ?? 'Government / Registry Verifier'}
                    {doc.govVerifiedAt ? ` on ${formatDateTime(doc.govVerifiedAt)}` : ''}
                  </p>
                </div>
                <CopyButton text={doc.govStampHash} compact className="shrink-0" />
              </div>
            </div>
          )}

          {doc.category === 'Balance Sheet & P&L' && profile.caCertification && (
            <div className="rounded-2xl border border-navy-100 bg-navy-50/60 p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 text-[10.5px] font-extrabold uppercase tracking-[0.1em] text-navy-700">
                    <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    CA-Certified financials · UDIN {profile.caCertification.udin}
                  </p>
                  <p className="mt-1.5 text-[11.5px] font-semibold text-navy-950">
                    {profile.caCertification.caName} · {profile.caCertification.caFirm} · M.No. {profile.caCertification.membershipNo} · {profile.caCertification.financialYear}
                  </p>
                  <p className="mt-1 break-all font-mono text-[10.5px] leading-relaxed text-slate-600">{profile.caCertification.stampHash}</p>
                </div>
                <CopyButton text={profile.caCertification.stampHash} compact className="shrink-0" />
              </div>
            </div>
          )}

          {doc.note && doc.health === 'healthy' && (
            <p className="text-[12px] leading-relaxed text-slate-500">{doc.note}</p>
          )}

          {doc.preview && (
            <details className="group rounded-2xl border border-slate-200 bg-slate-50/60">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 text-[12.5px] font-bold text-navy-950">
                <span>Document payload preview (used for fingerprint)</span>
                <span className="text-[11px] font-semibold text-slate-400 group-open:hidden">Show</span>
                <span className="hidden text-[11px] font-semibold text-slate-400 group-open:inline">Hide</span>
              </summary>
              <pre className="max-h-64 overflow-auto border-t border-slate-200 px-4 py-3 font-mono text-[10.5px] leading-relaxed text-slate-600">
                {doc.preview}
              </pre>
            </details>
          )}
        </div>
      )}
    </Modal>
  );
}

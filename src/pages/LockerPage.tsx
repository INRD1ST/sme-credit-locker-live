import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BadgeCheck,
  CheckCircle2,
  CloudDownload,
  Eye,
  FileText,
  HardDrive,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Upload,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  ALL_DOC_CATEGORIES,
  CORE_DOC_CATEGORIES,
  OFFLINE_COLLATERAL_CATEGORIES,
  SOURCE_LABELS,
} from '../data/catalog';
import {
  formatDate,
  formatDateTime,
  formatFileSize,
  formatNumberIN,
  relativeTime,
  shortHash,
} from '../lib/format';
import type { DocCategory, DocSource, VaultDocument } from '../types';
import { BusinessIdentityCard } from '../components/BusinessIdentityCard';
import { DocumentDetailModal } from '../components/DocumentDetailModal';
import { FinancialEditorModal } from '../components/FinancialEditorModal';
import { ImportDataModal } from '../components/ImportDataModal';
import { GstJsonPanel } from '../components/GstJsonPanel';
import { ItrJsonPanel } from '../components/ItrJsonPanel';
import { SandboxFetchModal } from '../components/SandboxFetchModal';
import { UploadDocumentModal } from '../components/UploadDocumentModal';
import { VaultTabs } from '../components/VaultTabs';
import { Badge, Button, CopyButton, cn, type BadgeTone } from '../components/ui';

const SOURCE_TONES: Record<DocSource, BadgeTone> = {
  upload: 'navy',
  gstn: 'sky',
  entitylocker: 'violet',
  demo: 'slate',
};

export function LockerPage() {
  const { profile, now } = useApp();
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | DocCategory>('all');
  const [uploadOpen, setUploadOpen] = useState(false);
  const [fetchOpen, setFetchOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [selectedDoc, setSelectedDoc] = useState<VaultDocument | null>(null);

  const verifiedDocs = profile.docs.filter((doc) => doc.verified);
  const reviewDocs = profile.docs.filter((doc) => doc.health === 'review');
  const verifiedCategories = new Set(verifiedDocs.map((doc) => doc.category));
  const missingCore = CORE_DOC_CATEGORIES.filter((category) => !verifiedCategories.has(category));
  const totalBytes = profile.docs.reduce((total, doc) => total + doc.size, 0);
  const offlineDocsCount = profile.docs.filter((doc) => OFFLINE_COLLATERAL_CATEGORIES.includes(doc.category)).length;
  const mainDocs = useMemo(
    () => profile.docs.filter((doc) => !OFFLINE_COLLATERAL_CATEGORIES.includes(doc.category)),
    [profile.docs],
  );
  const mainCategoryOptions = useMemo(
    () => ALL_DOC_CATEGORIES.filter((category) => !OFFLINE_COLLATERAL_CATEGORIES.includes(category)),
    [],
  );

  const filteredDocs = useMemo(() => {
    const query = search.trim().toLowerCase();
    return [...mainDocs]
      .filter((doc) => {
        if (categoryFilter !== 'all' && doc.category !== categoryFilter) return false;
        if (!query) return true;
        return [doc.name, doc.category, doc.period, doc.issuer, doc.sha256, SOURCE_LABELS[doc.source]]
          .join(' ')
          .toLowerCase()
          .includes(query);
      })
      .sort((a, b) => new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime());
  }, [mainDocs, search, categoryFilter]);

  const hasFilters = search.trim() !== '' || categoryFilter !== 'all';

  return (
    <div className="space-y-5">
      <VaultTabs active="documents" />

      {/* Business setup validators — Udyam, PAN/GSTIN cross-check & CIN */}
      <BusinessIdentityCard compact defaultOpen={false} />

      {/* Locker certification status */}
      {profile.caCertification ? (
        <div className="flex flex-col gap-2 rounded-2xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
              <BadgeCheck className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <p className="text-[12.5px] font-extrabold text-navy-950">
                Locker status: CA-Certified · {profile.caCertification.financialYear}
              </p>
              <p className="mt-0.5 text-[11.5px] leading-relaxed text-slate-600">
                Certified by {profile.caCertification.caName} ({profile.caCertification.caFirm}, M.No. {profile.caCertification.membershipNo}) · UDIN{' '}
                <span className="font-mono font-bold text-navy-950">{profile.caCertification.udin}</span> · stamped {formatDateTime(profile.caCertification.certifiedAt)}
              </p>
            </div>
          </div>
          <Badge tone="emerald" className="shrink-0 self-start sm:self-auto">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            UDIN SHA-256 attached
          </Badge>
        </div>
      ) : (
        <div className="flex flex-col gap-2 rounded-2xl border border-amber-200 bg-amber-50/70 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
              <AlertTriangle className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <p className="text-[12.5px] font-extrabold text-navy-950">Locker status: Financials not yet CA-certified</p>
              <p className="mt-0.5 text-[11.5px] leading-relaxed text-slate-600">
                The Chartered Accountant can certify the financials and attach a simulated UDIN + SHA-256 stamp from the CA Workbench. Certified status is required for a complete BRE pack.
              </p>
            </div>
          </div>
          <Badge tone="amber" className="shrink-0 self-start sm:self-auto">
            UDIN pending
          </Badge>
        </div>
      )}

      {/* Vault controls */}
      <section className="card flex flex-col gap-4 p-4 sm:p-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <h2 className="text-[15px] font-extrabold tracking-tight text-navy-950">Vault controls</h2>
          <p className="mt-0.5 text-[12px] leading-relaxed text-slate-500">
            Fetch from sandbox connectors, upload real local files with SHA-256 verification, or import CSV / JSON to replace demo figures.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" className="relative" onClick={() => setFetchOpen(true)}>
            <CloudDownload className="h-4 w-4 text-navy-700" aria-hidden="true" />
            Fetch via EntityLocker / GSTN
            <span className="ml-0.5 rounded-md bg-amber-100 px-1.5 py-0.5 text-[9.5px] font-extrabold uppercase tracking-wide text-amber-800">
              Sandbox
            </span>
          </Button>
          <Button variant="primary" onClick={() => setUploadOpen(true)}>
            <Upload className="h-4 w-4" aria-hidden="true" />
            Upload document
          </Button>
          <Button variant="secondary" onClick={() => setImportOpen(true)}>
            <Upload className="h-4 w-4 text-slate-500" aria-hidden="true" />
            Import CSV / JSON
          </Button>
          <Button variant="secondary" onClick={() => setEditorOpen(true)}>
            <SlidersHorizontal className="h-4 w-4 text-slate-500" aria-hidden="true" />
            Edit financials
          </Button>
        </div>
      </section>

      {/* Stats */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          {
            label: 'Documents in vault',
            value: String(profile.docs.length),
            hint: `${formatFileSize(totalBytes)} · ${offlineDocsCount} offline`,
            icon: FileText,
            iconClass: 'bg-navy-50 text-navy-800',
          },
          {
            label: 'SHA-256 verified',
            value: String(verifiedDocs.length),
            hint: 'Computed in-browser',
            icon: ShieldCheck,
            iconClass: 'bg-emerald-50 text-emerald-700',
          },
          {
            label: 'Review advised',
            value: String(reviewDocs.length),
            hint: reviewDocs.length > 0 ? 'Reconciliation needed' : 'No issues flagged',
            icon: AlertTriangle,
            iconClass: reviewDocs.length > 0 ? 'bg-amber-50 text-amber-700' : 'bg-slate-100 text-slate-500',
          },
          {
            label: 'Core lender set',
            value: `${6 - missingCore.length}/6`,
            hint: missingCore.length > 0 ? `Missing: ${missingCore.join(', ')}` : 'Complete & verified',
            icon: CheckCircle2,
            iconClass: missingCore.length > 0 ? 'bg-amber-50 text-amber-700' : 'bg-emerald-50 text-emerald-700',
          },
        ].map((stat) => {
          const Icon = stat.icon;
          return (
            <div key={stat.label} className="card flex items-start gap-3 p-4">
              <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-xl', stat.iconClass)}>
                <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-slate-400">{stat.label}</p>
                <p className="mt-0.5 text-[21px] font-extrabold leading-tight text-navy-950">{stat.value}</p>
                <p className="mt-0.5 truncate text-[11px] font-medium text-slate-500" title={stat.hint}>
                  {stat.hint}
                </p>
              </div>
            </div>
          );
        })}
      </div>

      {/* Real ITR .json parser */}
      <ItrJsonPanel />

      {/* Real GST portal .json parser (GSTR-3B & GSTR-1) */}
      <GstJsonPanel />

      {/* Missing docs / review notices */}
      {missingCore.length > 0 && (
        <div className="flex flex-col gap-3 rounded-2xl border border-amber-200 bg-amber-50/80 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
              <AlertTriangle className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <p className="text-[13px] font-extrabold text-navy-950">
                Core lender document set incomplete — missing {missingCore.join(', ')}
              </p>
              <p className="mt-0.5 text-[12px] leading-relaxed text-slate-600">
                Lenders expect all six core documents, hash-verified, before credit-committee review. Fetch the missing record from the sandbox connector or upload a certified copy.
              </p>
            </div>
          </div>
          <Button variant="secondary" size="sm" className="shrink-0" onClick={() => setFetchOpen(true)}>
            <CloudDownload className="h-3.5 w-3.5" aria-hidden="true" />
            Fetch now
          </Button>
        </div>
      )}

      {/* Documents table */}
      <section className="card overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-slate-100 px-4 py-4 sm:px-5 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-[15px] font-extrabold tracking-tight text-navy-950">Vault documents</h2>
            <p className="mt-0.5 text-[12px] font-medium text-slate-500">
              Showing {filteredDocs.length} of {mainDocs.length} online vault document{mainDocs.length === 1 ? '' : 's'} · {offlineDocsCount} offline collateral record{offlineDocsCount === 1 ? '' : 's'} in the Offline Collateral tab · every verified file carries a browser-computed SHA-256 fingerprint
            </p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search name, period, hash…"
                aria-label="Search documents"
                className="h-9 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-[12px] font-medium text-navy-950 placeholder:text-slate-400 focus:border-navy-500 focus:outline-none focus:ring-2 focus:ring-navy-500/15 sm:w-56"
              />
            </div>
            <select
              value={categoryFilter}
              onChange={(event) => setCategoryFilter(event.target.value as 'all' | DocCategory)}
              aria-label="Filter by document category"
              className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-[12px] font-bold text-navy-950 focus:border-navy-500 focus:outline-none focus:ring-2 focus:ring-navy-500/15"
            >
              <option value="all">All categories</option>
              {mainCategoryOptions.map((category) => (
                <option key={category} value={category}>
                  {category}
                </option>
              ))}
            </select>
            {hasFilters && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setCategoryFilter('all');
                }}
                className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl px-2.5 text-[11.5px] font-bold text-slate-500 transition hover:bg-slate-100 hover:text-navy-900"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                Clear
              </button>
            )}
          </div>
        </div>

        {filteredDocs.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-500">
              <Search className="h-5 w-5" aria-hidden="true" />
            </div>
            <p className="mt-3 text-[14px] font-extrabold text-navy-950">No documents match your filters</p>
            <p className="mt-1 max-w-sm text-[12px] leading-relaxed text-slate-500">
              Try a different search term or category, or clear the filters to see the full vault.
            </p>
            {hasFilters && (
              <Button
                variant="secondary"
                size="sm"
                className="mt-4"
                onClick={() => {
                  setSearch('');
                  setCategoryFilter('all');
                }}
              >
                Clear filters
              </Button>
            )}
          </div>
        ) : (
          <>
            {/* Mobile card view */}
            <div className="space-y-3 p-4 md:hidden">
              {filteredDocs.map((doc) => (
                <article key={doc.id} className="rounded-2xl border border-[#E2E8F0] bg-white p-4 shadow-sm">
                  <div className="flex items-start gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-navy-800">
                      {doc.hasBlob ? <HardDrive className="h-4 w-4" aria-hidden="true" /> : <FileText className="h-4 w-4" aria-hidden="true" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => setSelectedDoc(doc)}
                        className="block max-w-full break-words text-left text-[13px] font-extrabold leading-snug text-navy-950 hover:underline"
                      >
                        {doc.name}
                      </button>
                      <p className="mt-0.5 text-[10.5px] font-medium text-slate-500">
                        {doc.issuer} · {formatFileSize(doc.size)}
                      </p>
                    </div>
                    <Badge tone={doc.health === 'healthy' ? 'emerald' : 'amber'} dot className="shrink-0">
                      {doc.health === 'healthy' ? 'Healthy' : 'Review'}
                    </Badge>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-1.5">
                    <Badge tone="navy">{doc.category}</Badge>
                    <Badge tone={SOURCE_TONES[doc.source]} dot>
                      {SOURCE_LABELS[doc.source]}
                    </Badge>
                    <span className="text-[10.5px] font-semibold text-slate-500">{doc.period}</span>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl bg-slate-50 px-3 py-2">
                    <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                    <span className="hash" title={doc.sha256}>
                      {shortHash(doc.sha256, 12, 10)}
                    </span>
                    <CopyButton text={doc.sha256} compact />
                    <span className="text-[10px] font-bold text-emerald-700">{doc.verified ? 'Verified' : 'Unverified'}</span>
                  </div>

                  <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
                    <span className="text-[10.5px] font-medium text-slate-500">
                      {formatDate(doc.uploadedAt)} · {relativeTime(doc.uploadedAt, now)}
                    </span>
                    <Button variant="secondary" size="sm" onClick={() => setSelectedDoc(doc)}>
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      View
                    </Button>
                  </div>
                </article>
              ))}
            </div>

            {/* Desktop table view */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[1080px] border-collapse text-left">
              <thead className="table-head">
                <tr>
                  <th className="px-5 py-3">Document</th>
                  <th className="px-4 py-3">Category &amp; period</th>
                  <th className="px-4 py-3">Source</th>
                  <th className="px-4 py-3">SHA-256 fingerprint</th>
                  <th className="px-4 py-3">Uploaded</th>
                  <th className="px-4 py-3">Health</th>
                  <th className="px-5 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredDocs.map((doc) => (
                  <tr key={doc.id} className="group transition hover:bg-slate-50/70">
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-navy-800 transition group-hover:bg-navy-900 group-hover:text-white">
                          {doc.hasBlob ? <HardDrive className="h-4 w-4" aria-hidden="true" /> : <FileText className="h-4 w-4" aria-hidden="true" />}
                        </span>
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => setSelectedDoc(doc)}
                            className="block max-w-[270px] truncate text-left text-[12.5px] font-extrabold text-navy-950 hover:underline"
                            title={doc.name}
                          >
                            {doc.name}
                          </button>
                          <p className="mt-0.5 truncate text-[10.5px] font-medium text-slate-500">
                            {doc.issuer} · {formatFileSize(doc.size)}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <Badge tone="navy">{doc.category}</Badge>
                      <p className="mt-1 text-[10.5px] font-semibold text-slate-500">{doc.period}</p>
                    </td>
                    <td className="px-4 py-3.5">
                      <Badge tone={SOURCE_TONES[doc.source]} dot>
                        {SOURCE_LABELS[doc.source]}
                      </Badge>
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-1">
                        <span className="hash" title={doc.sha256}>
                          {shortHash(doc.sha256, 10, 8)}
                        </span>
                        <CopyButton text={doc.sha256} compact />
                      </div>
                      <span className="mt-1 inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700">
                        <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                        {doc.verified ? 'Verified' : 'Unverified'}
                      </span>
                    </td>
                    <td className="px-4 py-3.5">
                      <p className="text-[12px] font-bold text-navy-950">{formatDate(doc.uploadedAt)}</p>
                      <p className="mt-0.5 text-[10.5px] font-medium text-slate-500">{relativeTime(doc.uploadedAt, now)}</p>
                    </td>
                    <td className="px-4 py-3.5">
                      {doc.health === 'healthy' ? (
                        <Badge tone="emerald" dot>
                          Healthy
                        </Badge>
                      ) : (
                        <Badge tone="amber" dot>
                          Review advised
                        </Badge>
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <Button variant="secondary" size="sm" onClick={() => setSelectedDoc(doc)}>
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        View
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
              </table>
            </div>
          </>
        )}
        <div className="flex flex-col gap-1 border-t border-slate-100 bg-slate-50/50 px-5 py-3 text-[11px] font-medium text-slate-500 sm:flex-row sm:items-center sm:justify-between">
          <span>
            Total vault size: <strong className="font-bold text-navy-950">{formatFileSize(totalBytes)}</strong> · {formatNumberIN(profile.docs.length, 0)} document(s)
          </span>
          <span>SHA-256 via Web Crypto API · sandbox connectors are simulated</span>
        </div>
      </section>

      <UploadDocumentModal open={uploadOpen} onClose={() => setUploadOpen(false)} />
      <SandboxFetchModal open={fetchOpen} onClose={() => setFetchOpen(false)} />
      <ImportDataModal open={importOpen} onClose={() => setImportOpen(false)} />
      <FinancialEditorModal open={editorOpen} onClose={() => setEditorOpen(false)} />
      <DocumentDetailModal doc={selectedDoc} onClose={() => setSelectedDoc(null)} />
    </div>
  );
}

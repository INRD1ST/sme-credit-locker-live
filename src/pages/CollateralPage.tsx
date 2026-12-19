import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BadgeCheck,
  Building2,
  CheckCircle2,
  Clock,
  Eye,
  FileText,
  Landmark,
  Plus,
  Save,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  OFFLINE_COLLATERAL_CATEGORIES,
  REGISTRY_DOC_CATEGORIES,
} from '../data/catalog';
import {
  activeRegistryRejection,
  rejectionFixInstruction,
} from '../lib/registry';
import {
  formatDate,
  formatDateTime,
  formatLakhs,
  formatNumberIN,
  makeId,
  relativeTime,
  round2,
  shortHash,
} from '../lib/format';
import type { AssetLiabilityItem, VaultDocument } from '../types';
import { BusinessVerificationPanel } from '../components/BusinessVerificationPanel';
import { DocumentDetailModal } from '../components/DocumentDetailModal';
import { GeoTagCard } from '../components/GeoTagCard';
import { OfficialRegistryLinks } from '../components/OfficialRegistryLinks';
import { UploadDocumentModal } from '../components/UploadDocumentModal';
import { VaultTabs } from '../components/VaultTabs';
import { Badge, Button, CopyButton, cn } from '../components/ui';

export function CollateralPage() {
  const { profile, now, updateAssetLiability } = useApp();
  const [uploadOpen, setUploadOpen] = useState(false);
  const [selectedDoc, setSelectedDoc] = useState<VaultDocument | null>(null);
  const [draft, setDraft] = useState<AssetLiabilityItem[]>(() => profile.assetLiability.map((item) => ({ ...item })));

  useEffect(() => {
    setDraft(profile.assetLiability.map((item) => ({ ...item })));
  }, [profile.id, profile.assetLiability]);

  const offlineDocs = useMemo(
    () =>
      profile.docs
        .filter((doc) => OFFLINE_COLLATERAL_CATEGORIES.includes(doc.category))
        .sort((a, b) => new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime()),
    [profile.docs],
  );
  const registryDocs = offlineDocs.filter((doc) => REGISTRY_DOC_CATEGORIES.includes(doc.category));
  const govVerifiedCount = registryDocs.filter((doc) => doc.govVerified).length;
  const rejectedDocs = registryDocs.filter((doc) => activeRegistryRejection(doc));
  const pendingCount = registryDocs.filter(
    (doc) => !doc.govVerified && !doc.govRejected,
  ).length;

  const totalAssets = round2(
    draft.filter((item) => item.type === 'asset').reduce((total, item) => total + (Number(item.value) || 0), 0),
  );
  const totalLiabilities = round2(
    draft.filter((item) => item.type === 'liability').reduce((total, item) => total + (Number(item.value) || 0), 0),
  );
  const netWorth = round2(totalAssets - totalLiabilities);
  const dirty = JSON.stringify(draft) !== JSON.stringify(profile.assetLiability);

  const addItem = (type: AssetLiabilityItem['type']) => {
    setDraft((prev) => [
      ...prev,
      {
        id: makeId('al'),
        type,
        name: type === 'asset' ? 'New asset' : 'New liability',
        value: 0,
      },
    ]);
  };

  const updateItem = (id: string, patch: Partial<AssetLiabilityItem>) => {
    setDraft((prev) => prev.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  };

  const removeItem = (id: string) => {
    setDraft((prev) => prev.filter((item) => item.id !== id));
  };

  const handleSaveAl = () => {
    updateAssetLiability(draft.map((item) => ({ ...item, value: round2(Number(item.value) || 0), name: item.name.trim() || 'Untitled item' })));
  };

  return (
    <div className="space-y-5">
      <VaultTabs active="collateral" />

      {/* Intro */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="text-[18px] font-extrabold tracking-tight text-navy-950">Offline collateral &amp; physical records.</h2>
          <p className="mt-1 max-w-3xl text-[12.5px] leading-relaxed text-slate-500">
            Register land, lease and physical assets for bank inspection &amp; Patta verification — every file is SHA-256 hashed in your browser and stamped{' '}
            <strong className="font-bold text-navy-950">Gov-Verified</strong> by the Registry Verifier role.
          </p>
        </div>
        <Button variant="primary" className="shrink-0 self-start lg:self-auto" onClick={() => setUploadOpen(true)}>
          <Upload className="h-4 w-4" aria-hidden="true" />
          Upload physical record
        </Button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {[
          { label: 'Physical records', value: String(offlineDocs.length), hint: 'Offline collateral + A&L', icon: Building2, tone: 'bg-navy-50 text-navy-800' },
          { label: 'Gov-Verified', value: String(govVerifiedCount), hint: 'Registry stamp attached', icon: BadgeCheck, tone: 'bg-emerald-50 text-emerald-700' },
          { label: 'Registry pending', value: String(pendingCount), hint: 'In verifier queue', icon: Clock, tone: pendingCount > 0 ? 'bg-amber-50 text-amber-700' : 'bg-slate-100 text-slate-500' },
          { label: 'Flagged / Rejected', value: String(rejectedDocs.length), hint: rejectedDocs.length > 0 ? 'Fix & re-upload required' : 'No rejected records', icon: AlertTriangle, tone: rejectedDocs.length > 0 ? 'bg-red-50 text-red-700' : 'bg-slate-100 text-slate-500' },
          { label: 'A&L Net Worth (live)', value: formatLakhs(netWorth), hint: 'Total assets − total liabilities', icon: Landmark, tone: netWorth >= 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700' },
        ].map((stat) => {
          const Icon = stat.icon;
          return (
            <div key={stat.label} className="card flex items-start gap-3 p-4">
              <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-xl', stat.tone)}>
                <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-slate-400">{stat.label}</p>
                <p className="mt-0.5 text-[20px] font-extrabold leading-tight text-navy-950">{stat.value}</p>
                <p className="mt-0.5 truncate text-[11px] font-medium text-slate-500">{stat.hint}</p>
              </div>
            </div>
          );
        })}
      </div>

      {/* Offline records */}
      <section className="card overflow-hidden">
        <div className="flex flex-col gap-2 border-b border-slate-100 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-[15px] font-extrabold tracking-tight text-navy-950">Offline Collateral &amp; Physical Records</h3>
            <p className="mt-0.5 text-[12px] font-medium text-slate-500">
              Real file upload + browser-side SHA-256 · Gov-Verified badges are stamped by the Registry Verifier role.
            </p>
          </div>
          <Badge tone="emerald">SHA-256 verified</Badge>
        </div>

        {offlineDocs.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-10 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-500">
              <Building2 className="h-5 w-5" aria-hidden="true" />
            </div>
            <p className="mt-3 text-[14px] font-extrabold text-navy-950">No offline records uploaded yet</p>
            <p className="mt-1 max-w-md text-[12px] leading-relaxed text-slate-500">
              Upload a Land Patta / Title Deed, Lease Agreement, Trade License or A&amp;L Statement to add it to the vault and the registry verification queue.
            </p>
            <Button variant="primary" size="sm" className="mt-4" onClick={() => setUploadOpen(true)}>
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              Upload physical record
            </Button>
          </div>
        ) : (
          <div className="grid gap-3 p-4 sm:p-5 xl:grid-cols-2">
            {offlineDocs.map((doc) => {
              const isRegistry = REGISTRY_DOC_CATEGORIES.includes(doc.category);
              const isAl = doc.category === 'Asset & Liability Statement';
              const rejectedActive = isRegistry && activeRegistryRejection(doc);
              const rejectedResolved = isRegistry && Boolean(doc.govRejected && doc.govRejectionResolvedByDocId);
              return (
                <article
                  key={doc.id}
                  className={cn(
                    'flex flex-col rounded-2xl border bg-white p-4 transition hover:shadow-card',
                    rejectedActive
                      ? 'border-red-300 ring-1 ring-red-200'
                      : 'border-slate-200 hover:border-navy-200',
                  )}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-start gap-3">
                      <span
                        className={cn(
                          'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl',
                          rejectedActive ? 'bg-red-50 text-red-700' : 'bg-navy-50 text-navy-800',
                        )}
                      >
                        {rejectedActive ? (
                          <AlertTriangle className="h-[18px] w-[18px]" aria-hidden="true" />
                        ) : (
                          <FileText className="h-[18px] w-[18px]" aria-hidden="true" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <p className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-slate-400">{doc.category}</p>
                        <button
                          type="button"
                          onClick={() => setSelectedDoc(doc)}
                          className="mt-0.5 block max-w-full truncate text-left text-[12.5px] font-extrabold text-navy-950 hover:underline"
                          title={doc.name}
                        >
                          {doc.name}
                        </button>
                        <p className="mt-0.5 text-[10.5px] font-medium text-slate-500">
                          {doc.period} · {doc.issuer} · {relativeTime(doc.uploadedAt, now)}
                        </p>
                      </div>
                    </div>
                    {isRegistry ? (
                      doc.govVerified ? (
                        <Badge tone="emerald" className="shrink-0">
                          <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
                          Gov-Verified
                        </Badge>
                      ) : rejectedActive ? (
                        <Badge tone="red" dot className="shrink-0">
                          Registry rejected
                        </Badge>
                      ) : rejectedResolved ? (
                        <Badge tone="slate" dot className="shrink-0">
                          Replaced
                        </Badge>
                      ) : (
                        <Badge tone="amber" dot className="shrink-0">
                          Registry pending
                        </Badge>
                      )
                    ) : isAl ? (
                      <Badge tone="emerald" className="shrink-0">
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        On file
                      </Badge>
                    ) : (
                      <Badge tone="slate" className="shrink-0">
                        On file
                      </Badge>
                    )}
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl bg-slate-50 px-3 py-2">
                    <span className="flex items-center gap-1.5">
                      <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                      <span className="hash">{shortHash(doc.sha256, 14, 10)}</span>
                    </span>
                    <CopyButton text={doc.sha256} compact />
                    <span className="text-[10.5px] font-medium text-slate-400">SHA-256 fingerprint</span>
                  </div>

                  {doc.govVerified && (
                    <p className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-semibold text-emerald-800">
                      <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
                      {doc.govRegistryRef}
                      <span className="font-medium text-emerald-700/70">· {doc.govVerifiedAt ? formatDate(doc.govVerifiedAt) : ''} · {doc.govVerifiedBy}</span>
                    </p>
                  )}
                  {rejectedActive && (
                    <div className="mt-3 rounded-xl border border-red-200 bg-red-50/80 px-3.5 py-3 text-[11px] leading-relaxed text-red-950" role="alert">
                      <p className="flex items-start gap-2 font-extrabold">
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
                        <span>Registry verification rejected — {doc.govRejectionReason ?? 'Flagged by verifier'}</span>
                      </p>
                      {doc.govRejectionNote && (
                        <p className="mt-1.5 pl-6 text-[11px] text-red-900">
                          Verifier note: “{doc.govRejectionNote}”
                        </p>
                      )}
                      <p className="mt-1.5 pl-6 text-[11px] font-semibold text-red-900">
                        <strong className="font-extrabold">How to fix:</strong> {rejectionFixInstruction(doc.govRejectionCode)}
                      </p>
                      <p className="mt-1.5 pl-6 text-[10px] font-medium text-red-800/70">
                        {doc.govRejectedBy} · {doc.govRejectedAt ? formatDateTime(doc.govRejectedAt) : ''}
                      </p>
                      <Button
                        variant="danger"
                        size="sm"
                        className="mt-2.5 ml-6"
                        onClick={() => setUploadOpen(true)}
                      >
                        <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                        Upload corrected record
                      </Button>
                    </div>
                  )}
                  {rejectedResolved && (
                    <p className="mt-2.5 flex items-start gap-1.5 text-[11px] font-medium leading-relaxed text-slate-500">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                      Earlier rejection ({doc.govRejectionReason ?? 'flagged'}) was resolved by a corrected upload — retained for audit history.
                    </p>
                  )}
                  {isRegistry && !doc.govVerified && !doc.govRejected && (
                    <p className="mt-2.5 flex items-start gap-1.5 text-[11px] font-medium leading-relaxed text-amber-800">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      In the Government / Registry Verifier queue — switch role to stamp registry verification.
                    </p>
                  )}
                  {isAl && (
                    <p className="mt-2.5 text-[11px] font-medium leading-relaxed text-slate-500">
                      Snapshot record on file. Edit the live A&amp;L table below to update Net Worth in the BRE pack.
                    </p>
                  )}

                  <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
                    <span className="text-[10.5px] font-medium text-slate-400">Uploaded {formatDate(doc.uploadedAt)}</span>
                    <Button variant="secondary" size="sm" onClick={() => setSelectedDoc(doc)}>
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      Inspect hash
                    </Button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Collateral geo-tag + state-aware official land records / CERSAI deep links */}
      <div className="grid gap-4 xl:grid-cols-1">
        <GeoTagCard target="collateral" />
      </div>
      <OfficialRegistryLinks state={profile.state} gstin={profile.gstin} cin={profile.cin} />

      {/* Business profile + live verification */}
      <BusinessVerificationPanel />

      {/* A&L editor */}
      <section className="card overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-slate-100 px-5 py-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
              <Landmark className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-[15px] font-extrabold tracking-tight text-navy-950">Asset &amp; Liability (A&amp;L) Statement editor</h3>
                <Badge tone={dirty ? 'amber' : 'emerald'} dot>
                  {dirty ? 'Unsaved changes' : 'Saved · live'}
                </Badge>
              </div>
              <p className="mt-0.5 text-[12px] font-medium text-slate-500">
                Net Worth = Total Assets − Total Liabilities. Saving syncs Net Worth to underwriting, the BRE Pack and the Credit Pack.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" onClick={() => addItem('asset')}>
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Add asset
            </Button>
            <Button variant="secondary" size="sm" onClick={() => addItem('liability')}>
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Add liability
            </Button>
            <Button variant="emerald" size="sm" disabled={!dirty} onClick={handleSaveAl}>
              <Save className="h-3.5 w-3.5" aria-hidden="true" />
              Save &amp; sync Net Worth
            </Button>
          </div>
        </div>

        {/* Mobile A&L card editor */}
        <div className="space-y-3 p-4 md:hidden">
          {draft.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-4 py-6 text-center text-[11.5px] text-slate-500">
              No asset or liability rows yet. Add an asset or liability above.
            </p>
          ) : (
            draft.map((item) => (
              <article key={item.id} className="rounded-2xl border border-[#E2E8F0] bg-white p-3.5 shadow-sm">
                <div className="flex items-center gap-2">
                  <select
                    value={item.type}
                    onChange={(event) => updateItem(item.id, { type: event.target.value as AssetLiabilityItem['type'] })}
                    aria-label={`Type for ${item.name}`}
                    className={cn(
                      'h-11 flex-1 rounded-lg border px-2.5 text-[12px] font-bold focus:outline-none focus:ring-2 focus:ring-navy-500/15',
                      item.type === 'asset'
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                        : 'border-amber-200 bg-amber-50 text-amber-800',
                    )}
                  >
                    <option value="asset">Asset</option>
                    <option value="liability">Liability</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => removeItem(item.id)}
                    className="rounded-lg p-2.5 text-slate-400 transition hover:bg-red-50 hover:text-red-600"
                    aria-label={`Remove ${item.name}`}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
                <label className="mt-2.5 block">
                  <span className="mb-1 block text-[10px] font-extrabold uppercase tracking-[0.08em] text-slate-500">Line item</span>
                  <input
                    type="text"
                    value={item.name}
                    onChange={(event) => updateItem(item.id, { name: event.target.value })}
                    aria-label="Line item name"
                    className="h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-[12.5px] font-semibold text-navy-950 focus:border-navy-500 focus:outline-none focus:ring-2 focus:ring-navy-500/15"
                  />
                </label>
                <label className="mt-2.5 block">
                  <span className="mb-1 block text-[10px] font-extrabold uppercase tracking-[0.08em] text-slate-500">Amount (₹ Lakhs)</span>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={item.value}
                    onChange={(event) => updateItem(item.id, { value: Number(event.target.value) || 0 })}
                    aria-label={`Amount in lakhs for ${item.name}`}
                    className="h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-right font-mono text-[12.5px] font-semibold text-navy-950 focus:border-navy-500 focus:outline-none focus:ring-2 focus:ring-navy-500/15"
                  />
                </label>
              </article>
            ))
          )}
          <div className="space-y-1.5 rounded-2xl border border-[#E2E8F0] bg-slate-50 px-4 py-3 text-[12px]">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-slate-500">Total assets</span>
              <span className="font-mono font-extrabold text-emerald-700">{formatNumberIN(totalAssets, 2)}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-slate-500">Total liabilities</span>
              <span className="font-mono font-extrabold text-amber-700">{formatNumberIN(totalLiabilities, 2)}</span>
            </div>
            <div className="flex items-center justify-between gap-2 rounded-xl bg-navy-950 px-3 py-2.5 text-white">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-navy-200">Net Worth</span>
              <span className="font-mono text-[15px] font-extrabold text-emerald-300">{formatLakhs(netWorth)}</span>
            </div>
          </div>
        </div>

        {/* Desktop A&L table */}
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full min-w-[760px] border-collapse text-left">
            <thead className="table-head">
              <tr>
                <th className="px-5 py-3">Type</th>
                <th className="px-4 py-3">Line item</th>
                <th className="px-4 py-3 text-right">Amount (₹ Lakhs)</th>
                <th className="px-5 py-3 text-right">Remove</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {draft.map((item) => (
                <tr key={item.id} className="hover:bg-slate-50/60">
                  <td className="px-5 py-2.5">
                    <select
                      value={item.type}
                      onChange={(event) => updateItem(item.id, { type: event.target.value as AssetLiabilityItem['type'] })}
                      aria-label={`Type for ${item.name}`}
                      className={cn(
                        'h-9 rounded-lg border px-2.5 text-[11.5px] font-bold focus:outline-none focus:ring-2 focus:ring-navy-500/15',
                        item.type === 'asset'
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                          : 'border-amber-200 bg-amber-50 text-amber-800',
                      )}
                    >
                      <option value="asset">Asset</option>
                      <option value="liability">Liability</option>
                    </select>
                  </td>
                  <td className="px-4 py-2.5">
                    <input
                      type="text"
                      value={item.name}
                      onChange={(event) => updateItem(item.id, { name: event.target.value })}
                      aria-label="Line item name"
                      className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-[12px] font-semibold text-navy-950 focus:border-navy-500 focus:outline-none focus:ring-2 focus:ring-navy-500/15"
                    />
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={item.value}
                      onChange={(event) => updateItem(item.id, { value: Number(event.target.value) || 0 })}
                      aria-label={`Amount in lakhs for ${item.name}`}
                      className="h-9 w-36 rounded-lg border border-slate-200 bg-white px-3 text-right font-mono text-[12px] font-semibold text-navy-950 focus:border-navy-500 focus:outline-none focus:ring-2 focus:ring-navy-500/15"
                    />
                  </td>
                  <td className="px-5 py-2.5 text-right">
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
              <tr className="bg-slate-50">
                <td colSpan={2} className="px-5 py-3 text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                  Total assets
                </td>
                <td className="px-4 py-3 text-right font-mono text-[13px] font-extrabold text-emerald-700">{formatNumberIN(totalAssets, 2)}</td>
                <td />
              </tr>
              <tr className="bg-slate-50">
                <td colSpan={2} className="px-5 py-2 text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                  Total liabilities
                </td>
                <td className="px-4 py-2 text-right font-mono text-[13px] font-extrabold text-amber-700">{formatNumberIN(totalLiabilities, 2)}</td>
                <td />
              </tr>
              <tr className="bg-navy-950 text-white">
                <td colSpan={2} className="px-5 py-3.5 text-[11.5px] font-extrabold uppercase tracking-wider text-navy-200">
                  Net Worth = Total Assets − Total Liabilities
                </td>
                <td className="px-4 py-3.5 text-right font-mono text-[17px] font-extrabold text-emerald-300">
                  {formatLakhs(netWorth)}
                </td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
        <div className="flex flex-col gap-1 border-t border-slate-100 bg-slate-50/50 px-5 py-3 text-[11px] font-medium text-slate-500 sm:flex-row sm:items-center sm:justify-between">
          <span>
            Profile net worth currently used in ratios: <strong className="font-bold text-navy-950">{formatLakhs(profile.financials.netWorth)}</strong>
          </span>
          <span>{draft.length} line items · values in ₹ Lakhs</span>
        </div>
      </section>

      <p className="text-[11px] leading-relaxed text-slate-400">
        Sandbox note: physical record uploads, SHA-256 fingerprints and registry stamps are real browser operations; registry verification itself is simulated and performed by the Government / Registry Verifier role. Offline collateral data is shared with lenders only when the <strong>Offline Collateral &amp; A&amp;L</strong> consent scope is active.
      </p>

      <UploadDocumentModal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        allowedCategories={OFFLINE_COLLATERAL_CATEGORIES}
        initialCategory="Land Patta / Title Deed"
      />
      <DocumentDetailModal doc={selectedDoc} onClose={() => setSelectedDoc(null)} />
    </div>
  );
}

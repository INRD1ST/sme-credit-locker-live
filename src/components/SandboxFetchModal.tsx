import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CloudDownload,
  Database,
  Loader2,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { SANDBOX_DATASETS } from '../data/catalog';
import { fetchSandboxDocuments } from '../lib/sandbox';
import { formatFileSize, shortHash } from '../lib/format';
import type { VaultDocument } from '../types';
import { Badge, Button, Modal, ProgressBar, cn } from './ui';

const RUN_STEPS = [
  'Creating consent artefact with the sandbox connector…',
  'Verifying requester identity against GSTIN / PAN…',
  'Fetching returns and registrations from EntityLocker (Mock API)…',
  'Fetching GSTR-1 & GSTR-3B from GSTN (Mock API)…',
  'Computing SHA-256 fingerprints in your browser…',
];

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

export function SandboxFetchModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { profile, upsertFetchedDocuments } = useApp();
  const [selected, setSelected] = useState<Set<string>>(new Set(SANDBOX_DATASETS.map((item) => item.id)));
  const [step, setStep] = useState<'select' | 'running' | 'done'>('select');
  const [progress, setProgress] = useState(0);
  const [docs, setDocs] = useState<VaultDocument[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setSelected(new Set(SANDBOX_DATASETS.map((item) => item.id)));
    setStep('select');
    setProgress(0);
    setDocs([]);
    setError(null);
  }, [open]);

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectedDatasets = SANDBOX_DATASETS.filter((item) => selected.has(item.id));
  const gstnDatasets = SANDBOX_DATASETS.filter((item) => item.connector === 'GSTN');
  const entityDatasets = SANDBOX_DATASETS.filter((item) => item.connector === 'EntityLocker');

  const handleFetch = async () => {
    if (selectedDatasets.length === 0) return;
    setStep('running');
    setError(null);
    setProgress(0);
    try {
      for (let index = 0; index < RUN_STEPS.length; index += 1) {
        setProgress(index);
        await sleep(index === 0 ? 380 : 460);
      }
      const generated = await fetchSandboxDocuments(profile, selectedDatasets.map((item) => item.id), new Date());
      setProgress(RUN_STEPS.length);
      setDocs(generated);
      await upsertFetchedDocuments(
        generated,
        `${generated.length} document${generated.length === 1 ? '' : 's'} fetched via EntityLocker / GSTN (sandbox) and SHA-256 fingerprinted.`,
      );
      setStep('done');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sandbox fetch failed. Please try again.');
      setStep('select');
    }
  };

  const renderDataset = (item: (typeof SANDBOX_DATASETS)[number]) => {
    const checked = selected.has(item.id);
    return (
      <label
        key={item.id}
        className={cn(
          'flex cursor-pointer items-start gap-3 rounded-xl border px-3 py-2.5 transition',
          checked ? 'border-navy-200 bg-navy-50/50' : 'border-slate-200 bg-white hover:border-slate-300',
        )}
      >
        <input
          type="checkbox"
          checked={checked}
          onChange={() => toggle(item.id)}
          disabled={step !== 'select'}
          className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 accent-emerald-600"
        />
        <span className="min-w-0">
          <span className="block text-[12.5px] font-bold text-navy-950">{item.title}</span>
          <span className="mt-0.5 block text-[11px] leading-relaxed text-slate-500">{item.description}</span>
        </span>
      </label>
    );
  };

  return (
    <Modal
      open={open}
      onClose={() => {
        if (step !== 'running') onClose();
      }}
      title="Fetch via EntityLocker / GSTN"
      subtitle={`Pull verified-looking records for ${profile.legalName} through simulated government / account-holder connectors.`}
      icon={<CloudDownload className="h-5 w-5" aria-hidden="true" />}
      size="lg"
      hideClose={step === 'running'}
      closeOnBackdrop={step !== 'running'}
      footer={
        step === 'done' ? (
          <Button variant="primary" onClick={onClose}>
            Done
          </Button>
        ) : (
          <>
            <Button variant="secondary" onClick={onClose} disabled={step === 'running'}>
              Cancel
            </Button>
            <Button
              variant="emerald"
              onClick={() => void handleFetch()}
              disabled={step === 'running' || selectedDatasets.length === 0}
            >
              {step === 'running' ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <CloudDownload className="h-4 w-4" aria-hidden="true" />
              )}
              {step === 'running'
                ? 'Fetching…'
                : `Fetch ${selectedDatasets.length} document${selectedDatasets.length === 1 ? '' : 's'} (Sandbox)`}
            </Button>
          </>
        )
      }
    >
      <div className="space-y-4">
        <div className="sandbox-stripe flex items-start gap-2.5 rounded-xl border border-amber-300/80 bg-amber-50/70 px-4 py-3 text-[12px] leading-relaxed text-amber-950">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
          <span>
            <strong>Sandbox / Mock API.</strong> No real EntityLocker, GSTN or government connection is made. Document
            payloads are generated locally from the active profile, then hashed with real browser-side SHA-256.
          </span>
        </div>

        {step === 'select' && (
          <>
            {error && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[12.5px] font-semibold text-red-800">
                {error}
              </div>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <p className="mb-2 flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-[0.1em] text-slate-500">
                  <Database className="h-3.5 w-3.5" aria-hidden="true" />
                  GSTN · Mock connector
                  <Badge tone="amber" className="ml-auto">
                    Sandbox
                  </Badge>
                </p>
                <div className="space-y-2">{gstnDatasets.map(renderDataset)}</div>
              </div>
              <div>
                <p className="mb-2 flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-[0.1em] text-slate-500">
                  <Database className="h-3.5 w-3.5" aria-hidden="true" />
                  EntityLocker · Mock connector
                  <Badge tone="amber" className="ml-auto">
                    Sandbox
                  </Badge>
                </p>
                <div className="space-y-2">{entityDatasets.map(renderDataset)}</div>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5">
              <p className="text-[11.5px] text-slate-500">
                Existing documents with the same category &amp; period are refreshed. New documents are added to the vault.
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setSelected(new Set(SANDBOX_DATASETS.map((item) => item.id)))}
                  className="text-[11.5px] font-bold text-navy-700 hover:underline"
                >
                  Select all
                </button>
                <button
                  type="button"
                  onClick={() => setSelected(new Set())}
                  className="text-[11.5px] font-bold text-slate-500 hover:underline"
                >
                  Clear
                </button>
              </div>
            </div>
          </>
        )}

        {step === 'running' && (
          <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-5">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-navy-900 text-white">
                <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
              </div>
              <div>
                <p className="text-[13px] font-extrabold text-navy-950">Sandbox fetch in progress</p>
                <p className="text-[11.5px] text-slate-500">
                  Step {Math.min(progress + 1, RUN_STEPS.length)} of {RUN_STEPS.length} · {selectedDatasets.length} document
                  {selectedDatasets.length === 1 ? '' : 's'} requested
                </p>
              </div>
            </div>
            <ProgressBar value={(progress / RUN_STEPS.length) * 100} tone="emerald" className="mt-4" height="h-2.5" />
            <ul className="mt-4 space-y-2">
              {RUN_STEPS.map((label, index) => {
                const state = index < progress ? 'done' : index === progress ? 'active' : 'pending';
                return (
                  <li
                    key={label}
                    className={cn(
                      'flex items-center gap-2 text-[12px] font-semibold',
                      state === 'done' ? 'text-emerald-700' : state === 'active' ? 'text-navy-950' : 'text-slate-400',
                    )}
                  >
                    {state === 'done' ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    ) : state === 'active' ? (
                      <RefreshCw className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
                    ) : (
                      <span className="h-4 w-4 shrink-0 rounded-full border border-slate-300" />
                    )}
                    {label}
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {step === 'done' && (
          <div className="space-y-4">
            <div className="flex items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white">
                <ShieldCheck className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <p className="text-[13.5px] font-extrabold text-navy-950">
                  {docs.length} document{docs.length === 1 ? '' : 's'} fetched &amp; SHA-256 verified
                </p>
                <p className="mt-1 text-[12px] leading-relaxed text-slate-600">
                  Stored in the vault for {profile.shortName}. Health status, credit scores and the CA brief are already
                  updated.
                </p>
              </div>
            </div>
            <div className="overflow-hidden rounded-2xl border border-slate-200">
              <table className="w-full border-collapse text-left">
                <thead className="table-head">
                  <tr>
                    <th className="px-3.5 py-2.5">Document</th>
                    <th className="px-3.5 py-2.5">Size</th>
                    <th className="px-3.5 py-2.5">SHA-256</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {docs.map((doc) => (
                    <tr key={doc.id}>
                      <td className="px-3.5 py-2.5">
                        <p className="text-[12px] font-bold text-navy-950">{doc.category}</p>
                        <p className="text-[10.5px] text-slate-500">{doc.period}</p>
                      </td>
                      <td className="whitespace-nowrap px-3.5 py-2.5 text-[11.5px] text-slate-500">
                        {formatFileSize(doc.size)}
                      </td>
                      <td className="px-3.5 py-2.5">
                        <span className="hash">{shortHash(doc.sha256, 10, 8)}</span>
                        <span className="ml-2 inline-flex items-center gap-1 text-[10.5px] font-bold text-emerald-700">
                          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                          Verified
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}

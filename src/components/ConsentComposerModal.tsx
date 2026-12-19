import { useEffect, useMemo, useState, type ComponentType } from 'react';
import {
  Building2,
  Clock,
  FileText,
  Landmark,
  Loader2,
  Mail,
  Package,
  Receipt,
  Scale,
  ShieldCheck,
  Umbrella,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { CONSENT_SCOPES, categoryToScope, getLender, type ConsentScopeDefinition } from '../data/catalog';
import type { ConsentScopeId } from '../types';
import { Badge, Button, Modal, cn } from './ui';

const SCOPE_ICONS: Record<ConsentScopeId, ComponentType<{ className?: string }>> = {
  gst: FileText,
  itr: Receipt,
  financials: Scale,
  aa: Landmark,
  udyam: ShieldCheck,
  collateral: Building2,
  stock: Package,
  insurance: Umbrella,
};

const DEFAULT_SCOPES: ConsentScopeId[] = ['gst', 'itr', 'financials', 'aa', 'collateral', 'stock', 'insurance'];

export function ConsentComposerModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { profile, consentPrefillLender, createConsent } = useApp();
  const [lenderName, setLenderName] = useState('');
  const [lenderEmail, setLenderEmail] = useState('');
  const [scopes, setScopes] = useState<Set<ConsentScopeId>>(new Set(DEFAULT_SCOPES));
  const [validityDays, setValidityDays] = useState('7');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setLenderName(consentPrefillLender ? getLender(consentPrefillLender).name : '');
    setLenderEmail('');
    setScopes(new Set(DEFAULT_SCOPES));
    setValidityDays('7');
    setSubmitting(false);
    setError(null);
  }, [open, consentPrefillLender]);

  const docCounts = useMemo(() => {
    const counts: Record<ConsentScopeId, number> = {
      gst: 0,
      itr: 0,
      financials: 0,
      aa: 0,
      udyam: 0,
      collateral: 0,
      stock: 0,
      insurance: 0,
    };
    profile.docs.forEach((doc) => {
      counts[categoryToScope(doc.category)] += 1;
    });
    return counts;
  }, [profile.docs]);

  const toggleScope = (scope: ConsentScopeDefinition) => {
    setScopes((prev) => {
      const next = new Set(prev);
      if (next.has(scope.id)) next.delete(scope.id);
      else next.add(scope.id);
      return next;
    });
    setError(null);
  };

  const selectedScopes = CONSENT_SCOPES.filter((scope) => scopes.has(scope.id));
  const memoEnabled = scopes.has('aa');
  const parsedDays = Number(validityDays);
  const daysValid = Number.isFinite(parsedDays) && parsedDays >= 1 && parsedDays <= 365;

  const handleSubmit = async () => {
    if (lenderName.trim().length < 2) {
      setError('Enter the bank / lender name.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(lenderEmail.trim())) {
      setError('Enter the banker email address that the Bank / NBRE account was registered with.');
      return;
    }
    if (scopes.size === 0) {
      setError('Select at least one data scope to share.');
      return;
    }
    if (!daysValid) {
      setError('Validity must be between 1 and 365 days.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await createConsent({
        lenderName: lenderName.trim(),
        lenderEmail: lenderEmail.trim().toLowerCase(),
        scopes: Array.from(scopes),
        validityDays: Math.round(parsedDays),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create the consent grant.');
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!submitting) onClose();
      }}
      title="Grant lender consent"
      subtitle={`Choose a real Bank / NBFC account and exactly what ${profile.shortName}'s locker can share. PostgreSQL RLS enforces this grant on every table and private Storage object until expiry or revocation.`}
      icon={<ShieldCheck className="h-5 w-5" aria-hidden="true" />}
      size="xl"
      hideClose={submitting}
      closeOnBackdrop={!submitting}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button variant="emerald" onClick={() => void handleSubmit()} disabled={submitting || scopes.size === 0}>
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <ShieldCheck className="h-4 w-4" aria-hidden="true" />}
            {submitting ? 'Saving consent to Supabase…' : 'Grant Consent'}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[12.5px] font-semibold text-red-800" role="alert">
            {error}
          </div>
        )}

        {/* Bank / lender identity */}
        <div>
          <p className="label mb-2">1 · Bank / NBFC account</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-[11.5px] font-bold text-slate-700">
                Bank / Lender name <span className="text-red-500">*</span>
              </span>
              <div className="relative">
                <Landmark className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                <input
                  type="text"
                  value={lenderName}
                  onChange={(event) => setLenderName(event.target.value)}
                  placeholder="e.g. HDFC Bank, SBI, Bajaj Finance"
                  className="field h-10 py-2 pl-9 text-[12.5px] font-semibold"
                />
              </div>
            </label>
            <label className="block">
              <span className="mb-1 block text-[11.5px] font-bold text-slate-700">
                Banker email <span className="text-red-500">*</span>
              </span>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                <input
                  type="email"
                  value={lenderEmail}
                  onChange={(event) => setLenderEmail(event.target.value)}
                  placeholder="officer@bank.in — the banker's Supabase account email"
                  spellCheck={false}
                  className="field h-10 py-2 pl-9 text-[12.5px] font-semibold"
                />
              </div>
            </label>
          </div>
          <p className="mt-1.5 text-[10.5px] leading-relaxed text-slate-500">
            The banker must sign up with this exact email. Only lockers with an active, non-expired consent matching their email are returned by RLS.
          </p>
        </div>

        {/* Scopes */}
        <div>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <p className="label">2 · Choose documents &amp; data to share</p>
            <div className="flex items-center gap-2 text-[11px] font-semibold text-slate-500">
              <span>
                {selectedScopes.length} of {CONSENT_SCOPES.length} scopes selected
              </span>
              <button
                type="button"
                onClick={() => setScopes(new Set(CONSENT_SCOPES.map((scope) => scope.id)))}
                className="font-bold text-navy-700 hover:underline"
              >
                Select all
              </button>
              <button type="button" onClick={() => setScopes(new Set())} className="font-bold text-slate-500 hover:underline">
                Clear
              </button>
            </div>
          </div>
          <div className="space-y-2">
            {CONSENT_SCOPES.map((scope) => {
              const checked = scopes.has(scope.id);
              const Icon = SCOPE_ICONS[scope.id];
              const count = docCounts[scope.id];
              return (
                <label
                  key={scope.id}
                  className={cn(
                    'flex cursor-pointer items-start gap-3 rounded-xl border px-3.5 py-3 transition',
                    checked ? 'border-navy-200 bg-navy-50/40' : 'border-slate-200 bg-white hover:border-slate-300',
                  )}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleScope(scope)}
                    className="mt-1 h-4 w-4 shrink-0 rounded border-slate-300 accent-emerald-600"
                  />
                  <span
                    className={cn(
                      'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl',
                      checked ? 'bg-navy-900 text-white' : 'bg-slate-100 text-slate-500',
                    )}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="text-[12.5px] font-extrabold text-navy-950">{scope.label}</span>
                      {scope.id === 'aa' && <Badge tone="navy">Required for AI Credit Exposure Memo</Badge>}
                      {scope.id === 'aa' && <Badge tone="amber">Sensitive</Badge>}
                      {scope.id === 'stock' && <Badge tone="navy">Feeds BRE Pack</Badge>}
                      {scope.id === 'collateral' && <Badge tone="amber">Sensitive</Badge>}
                      {scope.id === 'insurance' && <Badge tone="navy">Feeds BRE Pack</Badge>}
                    </span>
                    <span className="mt-0.5 block text-[11.5px] leading-relaxed text-slate-500">{scope.description}</span>
                    <span className="mt-1 block text-[10.5px] font-bold text-slate-400">
                      {count > 0 ? `${count} verified document${count === 1 ? '' : 's'} in vault` : 'No document in vault yet — summary data only'}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
        </div>

        {/* Validity */}
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="label mb-1.5 block">3 · Validity (days)</span>
            <div className="relative">
              <Clock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
              <input
                type="number"
                min={1}
                max={365}
                step={1}
                value={validityDays}
                onChange={(event) => setValidityDays(event.target.value)}
                className="field h-10 py-2 pl-9 text-[12.5px] font-bold"
              />
            </div>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {[1, 7, 30, 90].map((days) => (
                <button
                  key={days}
                  type="button"
                  onClick={() => setValidityDays(String(days))}
                  className={cn(
                    'rounded-lg px-2.5 py-1 text-[10.5px] font-bold transition',
                    validityDays === String(days) ? 'bg-navy-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200',
                  )}
                >
                  {days} day{days === 1 ? '' : 's'}
                </button>
              ))}
            </div>
          </label>
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-3 text-[11.5px] leading-relaxed text-slate-600">
            <p className="font-extrabold text-navy-950">What happens on grant</p>
            <ul className="mt-1.5 list-disc space-y-1 pl-4">
              <li>A row is inserted into <span className="font-mono">public.lender_consents</span> with status <span className="font-mono">active</span>.</li>
              <li>RLS immediately allows the banker email to read this locker and its shared documents.</li>
              <li>A <span className="font-mono">consent_granted</span> event is hash-chained into the audit ledger.</li>
            </ul>
          </div>
        </div>

        {/* Summary */}
        <div className="rounded-2xl border border-navy-100 bg-navy-50/50 p-4">
          <p className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-[0.1em] text-navy-700">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Consent preview
          </p>
          <p className="mt-2 text-[12px] leading-relaxed text-slate-600">
            <strong className="font-bold text-navy-950">{lenderName.trim() || 'The bank'}</strong>
            {lenderEmail.trim() ? (
              <>
                {' '}
                (<strong className="font-bold text-navy-950">{lenderEmail.trim().toLowerCase()}</strong>)
              </>
            ) : null}{' '}
            will get access to{' '}
            <strong className="font-bold text-navy-950">
              {selectedScopes.length} scope{selectedScopes.length === 1 ? '' : 's'}
            </strong>{' '}
            ({selectedScopes.map((scope) => scope.shortLabel).join(', ') || 'none'}) for{' '}
            <strong className="font-bold text-navy-950">
              {daysValid ? `${Math.round(parsedDays)} day${Math.round(parsedDays) === 1 ? '' : 's'}` : 'an invalid duration'}
            </strong>
            .
          </p>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {selectedScopes.map((scope) => (
              <span key={scope.id} className="rounded-md bg-white px-2 py-1 text-[10.5px] font-bold text-navy-800 ring-1 ring-inset ring-navy-600/10">
                {scope.label}
              </span>
            ))}
          </div>
          {!memoEnabled && (
            <p className="mt-2.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-semibold leading-relaxed text-amber-900">
              AA Bank Summary is not selected, so the lender will only see shared documents — the AI Credit Exposure Memo will be unavailable in their data room.
            </p>
          )}
          <p className="mt-2.5 text-[11px] leading-relaxed text-slate-500">
            Revoking consent updates <span className="font-mono">status = &apos;revoked&apos;</span> and <span className="font-mono">revoked_at = now()</span> — database and file-storage access is cut off immediately by RLS.
          </p>
        </div>
      </div>
    </Modal>
  );
}

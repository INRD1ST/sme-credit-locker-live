import { useState } from 'react';
import { Loader2, Plus, RefreshCw, Sparkles, Umbrella } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { COVER_TYPE_SHORT, INSURER_CATEGORY_LABELS } from '../data/insurance';
import type { InsuranceCoverType, InsurerCategory } from '../types';
import { Badge, Button, Toggle, cn } from './ui';

const INSURER_TYPES: Array<{ id: 'psu' | 'private' | 'bank_recommended'; label: string }> = [
  { id: 'psu', label: 'Government (PSU)' },
  { id: 'private', label: 'Private Insurer' },
  { id: 'bank_recommended', label: 'Bank-Recommended' },
];

function categoryLabel(category: InsurerCategory): string {
  return INSURER_CATEGORY_LABELS[category] ?? category;
}

export function InsurerPublisherPanel() {
  const { state, toggleInsurancePlanPublished, addInsurancePlan, toast } = useApp();
  const plans = state.insurancePlans ?? [];
  const [cover, setCover] = useState<InsuranceCoverType>('BSUS');
  const [insurerName, setInsurerName] = useState('');
  const [planName, setPlanName] = useState('');
  const [insurerType, setInsurerType] = useState<'psu' | 'private' | 'bank_recommended'>('private');
  const [newCoverType, setNewCoverType] = useState<InsuranceCoverType>('BSUS');
  const [maxCover, setMaxCover] = useState('500');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const coverPlans = plans.filter((plan) => plan.coverType === cover);

  const handleToggle = async (planId: string, published: boolean) => {
    setBusyId(planId);
    try {
      await toggleInsurancePlanPublished(planId, published);
    } finally {
      setBusyId(null);
    }
  };

  const handleAdd = async () => {
    setError(null);
    const maxCoverLakhs = Number(maxCover);
    if (insurerName.trim().length < 2) {
      setError('Enter the insurer name.');
      return;
    }
    if (planName.trim().length < 2) {
      setError('Enter the plan name.');
      return;
    }
    if (!Number.isFinite(maxCoverLakhs) || maxCoverLakhs <= 0) {
      setError('Enter a valid maximum cover in ₹ Lakhs.');
      return;
    }
    setAdding(true);
    try {
      await addInsurancePlan({
        insurerName: insurerName.trim(),
        planName: planName.trim(),
        coverType: newCoverType,
        insurerType,
        maxCoverLakhs,
      });
      setInsurerName('');
      setPlanName('');
      setMaxCover(newCoverType === 'BLUS' ? '5000' : '500');
      setCover(newCoverType);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not publish the insurer plan.';
      setError(message);
      toast(message, 'error');
    } finally {
      setAdding(false);
    }
  };

  return (
    <section className="card overflow-hidden border-sky-200">
      <div className="flex flex-col gap-3 border-b border-sky-100 bg-sky-50/60 px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-sky-700 shadow-sm ring-1 ring-sky-100">
            <Umbrella className="h-[18px] w-[18px]" aria-hidden="true" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-[14.5px] font-extrabold tracking-tight text-navy-950">Insurer Marketplace Publisher</h3>
              <Badge tone="sky">
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                Bank / BRE control
              </Badge>
            </div>
            <p className="mt-0.5 max-w-3xl text-[11.5px] leading-relaxed text-slate-600">
              Publish or unpublish insurer plans stored in <span className="font-mono">public.insurance_plans</span>, or add a new published MSME plan. Changes are
              written directly to Supabase and appear immediately in the SME Insurance marketplace.
            </p>
          </div>
        </div>
        <div className="inline-flex shrink-0 self-start rounded-xl bg-white p-1 ring-1 ring-inset ring-sky-200 lg:self-auto">
          {(['BSUS', 'BLUS'] as InsuranceCoverType[]).map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setCover(item)}
              className={cn(
                'rounded-lg px-3 py-1.5 text-[11.5px] font-bold transition',
                cover === item ? 'bg-navy-900 text-white shadow-sm' : 'text-slate-500 hover:text-navy-900',
              )}
            >
              {item} plans
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-4 p-5 lg:grid-cols-12">
        <div className="space-y-2 lg:col-span-7">
          {coverPlans.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-4 py-5 text-[12px] text-slate-500">
              No {cover} plans in <span className="font-mono">insurance_plans</span> yet. Add one using the form on the right.
            </p>
          ) : (
            coverPlans.map((plan) => {
              const published = state.publishedInsurancePlans[plan.id] !== false;
              return (
                <div key={plan.id} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-[12px] font-extrabold text-navy-950">{plan.insurerName}</p>
                    <p className="truncate text-[10.5px] font-medium text-slate-500">{plan.planName}</p>
                    <p className="mt-0.5 text-[10px] font-bold text-slate-400">
                      {categoryLabel(plan.insurerCategory)} · up to ₹{plan.maxSumInsuredLakhs} L ·{' '}
                      <span className={published ? 'text-emerald-700' : 'text-slate-400'}>{published ? 'Published' : 'Unpublished'}</span>
                    </p>
                  </div>
                  <Toggle
                    checked={published}
                    onChange={(next) => {
                      if (busyId === plan.id) return;
                      void handleToggle(plan.id, next);
                    }}
                    label={`${published ? 'Unpublish' : 'Publish'} ${plan.planName}`}
                    size="sm"
                  />
                </div>
              );
            })
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 lg:col-span-5">
          <p className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-[0.1em] text-slate-500">
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Add published insurer plan
          </p>
          {error && (
            <p className="mt-2.5 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[11px] font-semibold text-red-800" role="alert">
              {error}
            </p>
          )}
          <div className="mt-3 space-y-2.5">
            <label className="block">
              <span className="mb-1 block text-[10.5px] font-bold text-slate-600">Insurer name</span>
              <input
                type="text"
                value={insurerName}
                onChange={(event) => setInsurerName(event.target.value)}
                placeholder="e.g. New India Assurance"
                className="field h-9 py-1.5 text-[12px] font-semibold"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[10.5px] font-bold text-slate-600">Plan name</span>
              <input
                type="text"
                value={planName}
                onChange={(event) => setPlanName(event.target.value)}
                placeholder="e.g. New India Udyam Suraksha"
                className="field h-9 py-1.5 text-[12px] font-semibold"
              />
            </label>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block text-[10.5px] font-bold text-slate-600">Cover type</span>
                <select
                  value={newCoverType}
                  onChange={(event) => {
                    const next = event.target.value as InsuranceCoverType;
                    setNewCoverType(next);
                    setMaxCover(next === 'BLUS' ? '5000' : '500');
                  }}
                  className="field h-9 py-1.5 text-[12px] font-bold"
                >
                  <option value="BSUS">{COVER_TYPE_SHORT.BSUS} · up to ₹5 Cr</option>
                  <option value="BLUS">{COVER_TYPE_SHORT.BLUS} · ₹5–50 Cr</option>
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-[10.5px] font-bold text-slate-600">Max cover (₹ Lakhs)</span>
                <input
                  type="number"
                  min={1}
                  value={maxCover}
                  onChange={(event) => setMaxCover(event.target.value)}
                  className="field h-9 py-1.5 text-right font-mono text-[12px] font-bold"
                />
              </label>
            </div>
            <label className="block">
              <span className="mb-1 block text-[10.5px] font-bold text-slate-600">Insurer type</span>
              <select
                value={insurerType}
                onChange={(event) => setInsurerType(event.target.value as 'psu' | 'private' | 'bank_recommended')}
                className="field h-9 py-1.5 text-[12px] font-bold"
              >
                {INSURER_TYPES.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>
            <Button variant="emerald" size="sm" className="w-full" onClick={() => void handleAdd()} disabled={adding}>
              {adding ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
              {adding ? 'Publishing…' : 'Publish Plan to Marketplace'}
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
}

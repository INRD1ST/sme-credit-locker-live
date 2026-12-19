import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BadgeCheck,
  Calculator,
  RefreshCw,
  Save,
  Scale,
  ShieldCheck,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  buildDefaultCmaState,
  computeWorkingCapital,
  resolveCmaState,
} from '../lib/cma';
import { formatDateTime, formatLakhs, formatPct, formatRatioPlain } from '../lib/format';
import type { CmaYearSnapshot } from '../types';
import { ForexHelper } from './ForexHelper';
import { Badge, Button, CopyButton, cn } from './ui';

function cloneSnapshots(
  snapshots: [CmaYearSnapshot, CmaYearSnapshot, CmaYearSnapshot],
): [CmaYearSnapshot, CmaYearSnapshot, CmaYearSnapshot] {
  return [
    { ...snapshots[0] },
    { ...snapshots[1] },
    { ...snapshots[2] },
  ];
}

const STAGE_LABELS: Record<CmaYearSnapshot['stage'], string> = {
  last_audited: 'Last Audited FY',
  current_provisional: 'Current Provisional FY',
  next_projected: 'Next Projected FY',
};

type NumericCmaKey = 'salesLakhs' | 'ebitdaLakhs' | 'netProfitLakhs' | 'netWorthLakhs' | 'currentRatio' | 'tolTnw';

const ROWS: Array<{ key: NumericCmaKey; label: string; hint: string; step: string; ratio?: boolean }> = [
  { key: 'salesLakhs', label: 'Sales / Turnover', hint: '₹ Lakhs', step: 'any' },
  { key: 'ebitdaLakhs', label: 'EBITDA', hint: '₹ Lakhs', step: 'any' },
  { key: 'netProfitLakhs', label: 'Net Profit (PAT)', hint: '₹ Lakhs', step: 'any' },
  { key: 'netWorthLakhs', label: 'Tangible Net Worth', hint: '₹ Lakhs', step: 'any' },
  { key: 'currentRatio', label: 'Current Ratio', hint: '×', step: '0.01', ratio: true },
  { key: 'tolTnw', label: 'TOL / TNW', hint: '×', step: '0.01', ratio: true },
];

export function CmaPanel() {
  const { profile, role, now, updateCmaSnapshots, certifyCma, toast } = useApp();
  const resolved = useMemo(() => resolveCmaState(profile, now), [profile, now]);
  const [draft, setDraft] = useState<[CmaYearSnapshot, CmaYearSnapshot, CmaYearSnapshot]>(() =>
    cloneSnapshots(resolved.snapshots),
  );
  const [saving, setSaving] = useState(false);
  const [certifying, setCertifying] = useState(false);
  const resolvedKey = `${JSON.stringify(resolved.snapshots)}|${resolved.certified?.stampHash ?? ''}`;

  useEffect(() => {
    setDraft(cloneSnapshots(resolved.snapshots));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile.id, resolvedKey]);

  const editable = role !== 'lender';
  const dirty = JSON.stringify(draft) !== JSON.stringify(resolved.snapshots);
  const analysis = useMemo(
    () => computeWorkingCapital(profile, { ...resolved, snapshots: draft }, now),
    [profile, resolved, draft, now],
  );
  const certified = resolved.certified;

  const updateCell = (index: number, key: NumericCmaKey, raw: string) => {
    const value = raw.trim() === '' ? 0 : Number(raw);
    if (!Number.isFinite(value)) return;
    setDraft((prev) => {
      const next = cloneSnapshots(prev);
      next[index] = { ...next[index], [key]: value };
      return next;
    });
  };

  const updateYearLabel = (index: number, value: string) => {
    setDraft((prev) => {
      const next = cloneSnapshots(prev);
      next[index] = { ...next[index], yearLabel: value };
      return next;
    });
  };

  const handleResetFromLocker = () => {
    const defaults = buildDefaultCmaState(profile, now);
    setDraft(cloneSnapshots(defaults.snapshots));
    toast('CMA rows reset from live locker financials — click Save to persist.', 'info');
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await updateCmaSnapshots(profile.id, draft);
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Could not save the CMA snapshot.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleCertify = async () => {
    setCertifying(true);
    try {
      await certifyCma(profile.id);
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Could not certify the CMA projections.', 'error');
    } finally {
      setCertifying(false);
    }
  };

  return (
    <section className="card overflow-hidden border-navy-200">
      <div className="relative overflow-hidden bg-gradient-to-br from-navy-950 via-navy-900 to-[#173B66] px-5 py-5 text-white sm:px-6">
        <div className="hero-grid pointer-events-none absolute inset-0 opacity-60" aria-hidden="true" />
        <div className="relative z-10 flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex items-start gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-emerald-400/30 bg-white/[0.07]">
              <Calculator className="h-5 w-5 text-emerald-300" aria-hidden="true" />
            </span>
            <div>
              <p className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.06] px-3 py-1 text-[10px] font-extrabold uppercase tracking-[0.12em] text-emerald-200">
                CMA Data &amp; Working Capital
              </p>
              <h3 className="mt-2 text-[20px] font-extrabold leading-tight tracking-tight sm:text-[22px]">
                Nayak Committee &amp; Tandon MPBF working capital limits
              </h3>
              <p className="mt-1 max-w-3xl text-[12px] leading-relaxed text-navy-100/90">
                Computed from {profile.shortName}&apos;s live revenue, stock, receivables and payables. Edit the 3-year CMA snapshot below; values are saved in the
                locker&apos;s Supabase <span className="font-mono">vault_data</span> and flow into the Credit Analyzer, CA Workbench, Bank BRE Pack and printable Credit Pack.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Badge tone={certified ? 'emerald' : 'amber'} dot className="!bg-white/10 !text-white !ring-white/15">
              {certified ? 'CA-Certified CMA' : 'CMA not certified'}
            </Badge>
            {editable && (
              <Button variant="secondary" size="sm" onClick={handleResetFromLocker}>
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Reset from locker
              </Button>
            )}
          </div>
        </div>
      </div>

      <div className="space-y-5 p-5 sm:p-6">
        {/* Live inputs */}
        <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-5">
          {[
            { label: 'Projected annual turnover', value: formatLakhs(analysis.projectedTurnoverLakhs), hint: 'Next Projected FY sales' },
            { label: 'Live stock value', value: formatLakhs(analysis.liveStockLakhs), hint: 'Lower of cost or market' },
            { label: 'Eligible receivables', value: formatLakhs(analysis.liveReceivablesLakhs), hint: 'From Stock & DP Builder' },
            { label: 'Payables / unpaid creditors', value: formatLakhs(analysis.livePayablesLakhs), hint: 'From Stock & DP Builder' },
            { label: 'Stock / DP drawing power', value: formatLakhs(analysis.drawingPowerLakhs), hint: 'SBI CC/OD format' },
          ].map((cell) => (
            <div key={cell.label} className="rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2.5">
              <p className="text-[9.5px] font-extrabold uppercase tracking-[0.1em] text-slate-400">{cell.label}</p>
              <p className="mt-1 text-[17px] font-extrabold leading-tight tracking-tight text-navy-950">{cell.value}</p>
              <p className="mt-0.5 truncate text-[10px] font-medium text-slate-400">{cell.hint}</p>
            </div>
          ))}
        </div>

        {/* Method comparison */}
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="text-[10px] font-extrabold uppercase tracking-[0.11em] text-emerald-700">Method 1 · Nayak Committee Turnover Method</p>
                <p className="mt-0.5 text-[11.5px] font-medium text-slate-600">Standard for MSE working capital limits up to ₹5 Cr</p>
              </div>
              <Badge tone={analysis.nayak.applicable ? 'emerald' : 'amber'} dot>
                {analysis.nayak.applicable ? 'Applicable' : 'Review method'}
              </Badge>
            </div>
            <p className="mt-3 text-[28px] font-extrabold leading-none tracking-tight text-navy-950">
              {formatLakhs(analysis.nayak.bankWorkingCapitalLakhs)}
            </p>
            <p className="mt-1 text-[11px] font-semibold text-slate-500">Minimum bank working capital (20% of projected turnover)</p>
            <dl className="mt-3 space-y-1.5 text-[11.5px]">
              <div className="flex justify-between gap-2 border-b border-emerald-100 pb-1.5">
                <dt className="font-medium text-slate-500">Projected annual turnover</dt>
                <dd className="font-mono font-extrabold text-navy-950">{formatLakhs(analysis.nayak.projectedTurnoverLakhs)}</dd>
              </div>
              <div className="flex justify-between gap-2 border-b border-emerald-100 pb-1.5">
                <dt className="font-medium text-slate-500">Bank working capital @ 20%</dt>
                <dd className="font-mono font-extrabold text-emerald-700">{formatLakhs(analysis.nayak.bankWorkingCapitalLakhs)}</dd>
              </div>
              <div className="flex justify-between gap-2 border-b border-emerald-100 pb-1.5">
                <dt className="font-medium text-slate-500">Borrower margin @ 5%</dt>
                <dd className="font-mono font-extrabold text-navy-950">{formatLakhs(analysis.nayak.borrowerMarginLakhs)}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="font-bold text-navy-950">Total WC requirement @ 25%</dt>
                <dd className="font-mono font-extrabold text-navy-950">{formatLakhs(analysis.nayak.totalRequirementLakhs)}</dd>
              </div>
            </dl>
            <p className="mt-2.5 flex items-start gap-1.5 rounded-xl bg-white/70 px-3 py-2 text-[10.5px] leading-relaxed text-slate-600">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
              {analysis.nayak.note}
            </p>
          </div>

          <div className="rounded-2xl border border-sky-200 bg-sky-50/50 p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="text-[10px] font-extrabold uppercase tracking-[0.11em] text-sky-700">Method 2 · Tandon / MPBF Method II</p>
                <p className="mt-0.5 text-[11.5px] font-medium text-slate-600">Maximum Permissible Bank Finance from current assets</p>
              </div>
              <Badge tone="sky">0.75 × CA − OCL</Badge>
            </div>
            <p className="mt-3 text-[28px] font-extrabold leading-none tracking-tight text-navy-950">
              {formatLakhs(analysis.tandon.mpbfLakhs)}
            </p>
            <p className="mt-1 text-[11px] font-semibold text-slate-500">MPBF = 0.75 × Current Assets − Other Current Liabilities</p>
            <dl className="mt-3 space-y-1.5 text-[11.5px]">
              <div className="flex justify-between gap-2 border-b border-sky-100 pb-1.5">
                <dt className="font-medium text-slate-500">Current assets (balance sheet / live stock + receivables)</dt>
                <dd className="font-mono font-extrabold text-navy-950">{formatLakhs(analysis.tandon.currentAssetsLakhs)}</dd>
              </div>
              <div className="flex justify-between gap-2 border-b border-sky-100 pb-1.5">
                <dt className="font-medium text-slate-500">Other current liabilities (excl. bank WC)</dt>
                <dd className="font-mono font-extrabold text-navy-950">{formatLakhs(analysis.tandon.otherCurrentLiabilitiesLakhs)}</dd>
              </div>
              <div className="flex justify-between gap-2 border-b border-sky-100 pb-1.5">
                <dt className="font-medium text-slate-500">0.75 × Current Assets</dt>
                <dd className="font-mono font-extrabold text-navy-950">{formatLakhs(analysis.tandon.currentAssetsLakhs * 0.75)}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="font-bold text-navy-950">Maximum Permissible Bank Finance</dt>
                <dd className="font-mono font-extrabold text-sky-700">{formatLakhs(analysis.tandon.mpbfLakhs)}</dd>
              </div>
            </dl>
            <p className="mt-2.5 flex items-start gap-1.5 rounded-xl bg-white/70 px-3 py-2 text-[10.5px] leading-relaxed text-slate-600">
              <Scale className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-600" aria-hidden="true" />
              {analysis.tandon.note}
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-2 rounded-2xl border border-navy-100 bg-navy-50/60 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-[10px] font-extrabold uppercase tracking-[0.11em] text-navy-600">Indicative working capital limit (lower of the two methods)</p>
            <p className="mt-0.5 text-[22px] font-extrabold leading-tight text-navy-950">{formatLakhs(analysis.indicativeLimitLakhs)}</p>
          </div>
          <p className="max-w-xl text-[10.5px] leading-relaxed text-slate-500">
            Banks take the lower of Nayak / Tandon (or a cash-flow assessed limit) and then cap by drawing power on stock &amp; receivables ({formatLakhs(analysis.drawingPowerLakhs)}). Edit
            the 3-year CMA below to change projected turnover and recompute instantly.
          </p>
        </div>

        {/* 3-year CMA snapshot */}
        <div className="overflow-hidden rounded-2xl border border-slate-200">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/70 px-4 py-3">
            <div>
              <h4 className="text-[13.5px] font-extrabold tracking-tight text-navy-950">3-Year CMA Snapshot</h4>
              <p className="mt-0.5 text-[11px] font-medium text-slate-500">
                Last Audited FY · Current Provisional FY · Next Projected FY — all monetary values in ₹ Lakhs, ratios in ×.
              </p>
            </div>
            <Badge tone={dirty ? 'amber' : 'emerald'} dot>
              {dirty ? 'Unsaved changes' : 'Saved · live'}
            </Badge>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] border-collapse text-left">
              <thead className="table-head">
                <tr>
                  <th className="px-4 py-3">CMA metric</th>
                  {draft.map((snapshot, index) => (
                    <th key={snapshot.stage} className="px-4 py-3">
                      <p className="text-[9.5px] font-extrabold uppercase tracking-[0.1em] text-slate-400">{STAGE_LABELS[snapshot.stage]}</p>
                      {editable ? (
                        <input
                          type="text"
                          value={snapshot.yearLabel}
                          onChange={(event) => updateYearLabel(index, event.target.value)}
                          aria-label={`${STAGE_LABELS[snapshot.stage]} year label`}
                          className="mt-1 h-8 w-full rounded-lg border border-slate-200 bg-white px-2 text-[11.5px] font-extrabold text-navy-950 focus:border-navy-500 focus:outline-none focus:ring-2 focus:ring-navy-500/15"
                        />
                      ) : (
                        <p className="mt-1 text-[11.5px] font-extrabold text-navy-950">{snapshot.yearLabel}</p>
                      )}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {ROWS.map((row) => (
                  <tr key={row.key} className="hover:bg-slate-50/60">
                    <td className="px-4 py-2.5">
                      <p className="text-[12px] font-extrabold text-navy-950">{row.label}</p>
                      <p className="text-[10px] font-medium text-slate-400">{row.hint}</p>
                    </td>
                    {draft.map((snapshot, index) => (
                      <td key={`${snapshot.stage}-${row.key}`} className="px-4 py-2.5">
                        {editable ? (
                          <input
                            type="number"
                            step={row.step}
                            value={snapshot[row.key]}
                            onChange={(event) => updateCell(index, row.key, event.target.value)}
                            aria-label={`${row.label} for ${STAGE_LABELS[snapshot.stage]}`}
                            className={cn(
                              'h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-right font-mono text-[12px] font-semibold text-navy-950 focus:border-navy-500 focus:outline-none focus:ring-2 focus:ring-navy-500/15',
                              row.ratio && 'max-w-[120px]',
                            )}
                          />
                        ) : (
                          <p className="text-right font-mono text-[12px] font-extrabold text-navy-950">
                            {row.ratio ? formatRatioPlain(snapshot[row.key]) : formatLakhs(snapshot[row.key])}
                          </p>
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
                <tr className="bg-slate-50/70">
                  <td className="px-4 py-2.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-500">EBITDA margin</td>
                  {draft.map((snapshot) => (
                    <td key={`${snapshot.stage}-margin`} className="px-4 py-2.5 text-right font-mono text-[12px] font-extrabold text-emerald-700">
                      {snapshot.salesLakhs > 0 ? formatPct((snapshot.ebitdaLakhs / snapshot.salesLakhs) * 100) : '—'}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
          {editable && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/50 px-4 py-3">
              <p className="text-[10.5px] font-medium text-slate-500">
                Saving overwrites the CMA snapshot in <span className="font-mono">sme_lockers.vault_data</span> and updates the readiness score. Editing after certification clears the
                CA certification until re-certified.
              </p>
              <div className="flex flex-wrap gap-2">
                {dirty && (
                  <Button variant="secondary" size="sm" onClick={() => setDraft(cloneSnapshots(resolved.snapshots))}>
                    Discard changes
                  </Button>
                )}
                <Button variant="emerald" size="sm" disabled={!dirty || saving} onClick={() => void handleSave()}>
                  {saving ? <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Save className="h-3.5 w-3.5" aria-hidden="true" />}
                  {saving ? 'Saving CMA…' : 'Save CMA Snapshot'}
                </Button>
              </div>
            </div>
          )}
        </div>

        {/* Certification */}
        {certified ? (
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white">
                  <BadgeCheck className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-[10px] font-extrabold uppercase tracking-[0.11em] text-emerald-700">CA-Certified CMA projections</p>
                  <p className="mt-0.5 font-mono text-[17px] font-extrabold tracking-[0.06em] text-navy-950">UDIN {certified.udin}</p>
                  <p className="mt-1 text-[11.5px] font-semibold text-emerald-900">
                    Certified by {certified.caName} · {certified.caFirm} · M.No. {certified.membershipNo} · {formatDateTime(certified.certifiedAt)}
                  </p>
                  <div className="mt-2 space-y-1">
                    <p className="break-all font-mono text-[10px] leading-relaxed text-slate-600">
                      Snapshot SHA-256: {certified.snapshotHash}
                    </p>
                    <p className="break-all font-mono text-[10px] leading-relaxed text-slate-600">
                      Stamp SHA-256: {certified.stampHash}
                    </p>
                  </div>
                </div>
              </div>
              <div className="flex flex-col gap-1.5">
                <CopyButton text={certified.udin} label="Copy UDIN" compact />
                <CopyButton text={certified.stampHash} label="Copy stamp" compact />
              </div>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-3 rounded-2xl border border-amber-200 bg-amber-50/70 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
              <div>
                <p className="text-[12px] font-extrabold text-navy-950">CMA projections are not CA-certified yet</p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-slate-600">
                  {role === 'ca'
                    ? 'Review the 3-year CMA snapshot above, then certify it with a UDIN + SHA-256 stamp bound to the snapshot hash.'
                    : role === 'lender'
                      ? 'The assigned Chartered Accountant can certify the CMA projections from the CA Workbench; the certification will appear here automatically.'
                      : 'Your assigned Chartered Accountant can certify the CMA projections from the CA Workbench.'}
                </p>
              </div>
            </div>
            {role === 'ca' && (
              <Button variant="emerald" size="sm" disabled={certifying || dirty} onClick={() => void handleCertify()} className="shrink-0">
                {certifying ? <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />}
                {certifying ? 'Certifying CMA…' : dirty ? 'Save changes before certifying' : 'Certify CMA & Attach UDIN'}
              </Button>
            )}
          </div>
        )}

        {/* Export-oriented MSMEs: convert foreign buyer invoices to INR at live rates */}
        <ForexHelper />

        <p className="text-[10.5px] leading-relaxed text-slate-400">
          Working capital limits are indicative decision-support calculations based on the Nayak Committee Turnover Method and Tandon / MPBF Method II. Banks apply their own
          credit policy, cash-flow assessment, drawing power and risk haircuts. Confirm final limits with the lender and your Chartered Accountant.
        </p>
      </div>
    </section>
  );
}

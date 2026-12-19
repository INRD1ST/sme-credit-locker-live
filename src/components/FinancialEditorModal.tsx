import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Check, RotateCcw, SlidersHorizontal, Table2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { computeAnalytics } from '../lib/finance';
import {
  formatLakhs,
  formatPct,
  formatRatioPlain,
  getTrailingMonthLabels,
  round2,
} from '../lib/format';
import type { Financials } from '../types';
import { Button, Modal, cn } from './ui';

type MonthlyField = 'monthlyBankCredits' | 'monthlyGstr3b' | 'monthlyGstr1' | 'monthlyBsRevenue';
type ScalarField = Exclude<keyof Financials, MonthlyField>;
type AnnualKey = 'annualBankCredits' | 'annualGstr3b' | 'annualGstr1' | 'annualBsRevenue';
type FormKey = AnnualKey | ScalarField;

const MONTHLY_FIELDS: MonthlyField[] = [
  'monthlyBankCredits',
  'monthlyGstr3b',
  'monthlyGstr1',
  'monthlyBsRevenue',
];

const ANNUAL_TO_MONTHLY: Record<AnnualKey, MonthlyField> = {
  annualBankCredits: 'monthlyBankCredits',
  annualGstr3b: 'monthlyGstr3b',
  annualGstr1: 'monthlyGstr1',
  annualBsRevenue: 'monthlyBsRevenue',
};

const MONTHLY_TO_ANNUAL: Record<MonthlyField, AnnualKey> = {
  monthlyBankCredits: 'annualBankCredits',
  monthlyGstr3b: 'annualGstr3b',
  monthlyGstr1: 'annualGstr1',
  monthlyBsRevenue: 'annualBsRevenue',
};

const SCALAR_FIELDS: ScalarField[] = [
  'mab',
  'operatingExpenses',
  'existingMonthlyEmi',
  'proposedMonthlyEmi',
  'currentAssets',
  'currentLiabilities',
  'totalDebt',
  'netWorth',
  'debtorDays',
  'creditorDays',
  'chequeBounces',
  'emiDelays',
  'gstRatePct',
  'itcRatioPct',
];

const FIELD_LABELS: Record<keyof Financials, string> = {
  monthlyBankCredits: 'Bank credits (12M)',
  monthlyGstr3b: 'GSTR-3B turnover (12M)',
  monthlyGstr1: 'GSTR-1 turnover (12M)',
  monthlyBsRevenue: 'Book revenue (12M)',
  mab: 'Monthly Average Balance',
  operatingExpenses: 'Operating expenses',
  existingMonthlyEmi: 'Existing monthly EMI',
  proposedMonthlyEmi: 'Proposed monthly EMI',
  currentAssets: 'Current assets',
  currentLiabilities: 'Current liabilities',
  totalDebt: 'Total debt',
  netWorth: 'Tangible net worth',
  debtorDays: 'Debtor days',
  creditorDays: 'Creditor days',
  chequeBounces: 'Cheque bounces',
  emiDelays: 'EMI delays',
  gstRatePct: 'GST rate',
  itcRatioPct: 'ITC ratio',
};

const TURNOVER_FIELDS: Array<{ key: AnnualKey; label: string; hint: string }> = [
  { key: 'annualBankCredits', label: 'Annual Bank Credits', hint: 'Sum of linked-account credits (12M)' },
  { key: 'annualGstr3b', label: 'GSTR-3B Turnover', hint: 'Declared taxable turnover (12M)' },
  { key: 'annualGstr1', label: 'GSTR-1 Turnover', hint: 'Outward supplies (12M)' },
  { key: 'annualBsRevenue', label: 'Balance Sheet Revenue', hint: 'Revenue from operations (12M)' },
];

const BALANCE_FIELDS: Array<{ key: ScalarField; label: string; hint: string }> = [
  { key: 'mab', label: 'Monthly Avg. Balance (MAB)', hint: 'Average across linked accounts' },
  { key: 'operatingExpenses', label: 'Operating Expenses (annual)', hint: 'Excl. interest, tax & depreciation' },
  { key: 'existingMonthlyEmi', label: 'Existing Monthly EMI', hint: 'All current debt obligations' },
  { key: 'proposedMonthlyEmi', label: 'Proposed Monthly EMI', hint: 'New facility being assessed' },
  { key: 'currentAssets', label: 'Current Assets', hint: 'Inventory + receivables + cash' },
  { key: 'currentLiabilities', label: 'Current Liabilities', hint: 'Payables + short-term debt' },
  { key: 'totalDebt', label: 'Total Debt', hint: 'Interest-bearing borrowings' },
  { key: 'netWorth', label: 'Tangible Net Worth', hint: 'Share capital + reserves − intangibles' },
];

const CONDUCT_FIELDS: Array<{ key: ScalarField; label: string; hint: string }> = [
  { key: 'debtorDays', label: 'Debtor Days (DSO)', hint: 'Collection period' },
  { key: 'creditorDays', label: 'Creditor Days (DPO)', hint: 'Payment period to suppliers' },
  { key: 'chequeBounces', label: 'Cheque Bounces (12M)', hint: 'Count of bounces / mandate failures' },
  { key: 'emiDelays', label: 'EMI Delays (12M)', hint: 'Count of late EMI payments' },
  { key: 'gstRatePct', label: 'GST Rate (%)', hint: 'Effective rate on GSTR-3B turnover' },
  { key: 'itcRatioPct', label: 'ITC Ratio (% of output)', hint: 'Eligible input tax credit share' },
];

function sumStrings(values: string[]): number {
  return values.reduce((total, value) => total + (Number(value) || 0), 0);
}

function scaleMonthlyStrings(current: string[], target: number): string[] {
  const numeric = current.map((value) => Number(value) || 0);
  const total = numeric.reduce((acc, value) => acc + value, 0);
  if (total > 0) {
    return numeric.map((value) => String(round2((value / total) * target)));
  }
  return Array.from({ length: 12 }, () => String(round2(target / 12)));
}

function formFromFinancials(fin: Financials): Record<FormKey, string> {
  const form = {} as Record<FormKey, string>;
  form.annualBankCredits = String(round2(fin.monthlyBankCredits.reduce((a, b) => a + b, 0)));
  form.annualGstr3b = String(round2(fin.monthlyGstr3b.reduce((a, b) => a + b, 0)));
  form.annualGstr1 = String(round2(fin.monthlyGstr1.reduce((a, b) => a + b, 0)));
  form.annualBsRevenue = String(round2(fin.monthlyBsRevenue.reduce((a, b) => a + b, 0)));
  SCALAR_FIELDS.forEach((key) => {
    form[key] = String(fin[key]);
  });
  return form;
}

function monthlyFromFinancials(fin: Financials): Record<MonthlyField, string[]> {
  return {
    monthlyBankCredits: fin.monthlyBankCredits.map(String),
    monthlyGstr3b: fin.monthlyGstr3b.map(String),
    monthlyGstr1: fin.monthlyGstr1.map(String),
    monthlyBsRevenue: fin.monthlyBsRevenue.map(String),
  };
}

export function FinancialEditorModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { profile, analytics, now, applyFinancials, toast } = useApp();
  const [tab, setTab] = useState<'key' | 'monthly'>('key');
  const [form, setForm] = useState<Record<FormKey, string>>(() => formFromFinancials(profile.financials));
  const [monthly, setMonthly] = useState<Record<MonthlyField, string[]>>(() =>
    monthlyFromFinancials(profile.financials),
  );

  useEffect(() => {
    if (!open) return;
    setForm(formFromFinancials(profile.financials));
    setMonthly(monthlyFromFinancials(profile.financials));
    setTab('key');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const monthLabels = useMemo(() => getTrailingMonthLabels(now), [now]);

  const candidate = useMemo<Financials | null>(() => {
    const next: Financials = {
      ...profile.financials,
      monthlyBankCredits: [...profile.financials.monthlyBankCredits],
      monthlyGstr3b: [...profile.financials.monthlyGstr3b],
      monthlyGstr1: [...profile.financials.monthlyGstr1],
      monthlyBsRevenue: [...profile.financials.monthlyBsRevenue],
    };

    for (const field of MONTHLY_FIELDS) {
      const parsed: number[] = [];
      for (const raw of monthly[field]) {
        if (raw.trim() === '') return null;
        const value = Number(raw);
        if (!Number.isFinite(value) || value < 0) return null;
        parsed.push(round2(value));
      }
      if (parsed.length !== 12) return null;
      next[field] = parsed;
    }

    for (const annualKey of Object.keys(ANNUAL_TO_MONTHLY) as AnnualKey[]) {
      const raw = form[annualKey];
      if (raw.trim() === '') return null;
      const value = Number(raw);
      if (!Number.isFinite(value) || value < 0) return null;
      const monthlyTotal = next[ANNUAL_TO_MONTHLY[annualKey]].reduce((acc, item) => acc + item, 0);
      if (Math.abs(monthlyTotal - value) > 0.1) return null;
    }

    for (const field of SCALAR_FIELDS) {
      const raw = form[field];
      if (raw.trim() === '') return null;
      const value = Number(raw);
      if (!Number.isFinite(value) || value < 0) return null;
      if (field === 'gstRatePct' && value > 28) return null;
      if (field === 'itcRatioPct' && value > 100) return null;
      if ((field === 'debtorDays' || field === 'creditorDays') && value > 365) return null;
      next[field] = field === 'chequeBounces' || field === 'emiDelays' ? Math.round(value) : round2(value);
    }
    return next;
  }, [form, monthly, profile.financials]);

  const previewAnalytics = useMemo(() => {
    if (!candidate) return null;
    return computeAnalytics({ ...profile, financials: candidate }, now);
  }, [candidate, profile, now]);

  const isDirty = useMemo(
    () => Boolean(candidate) && JSON.stringify(candidate) !== JSON.stringify(profile.financials),
    [candidate, profile.financials],
  );

  const handleAnnualChange = (key: AnnualKey, value: string) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    const target = Number(value);
    if (value.trim() !== '' && Number.isFinite(target) && target >= 0) {
      const monthlyField = ANNUAL_TO_MONTHLY[key];
      setMonthly((prev) => ({
        ...prev,
        [monthlyField]: scaleMonthlyStrings(prev[monthlyField], target),
      }));
    }
  };

  const handleMonthlyChange = (field: MonthlyField, index: number, value: string) => {
    const nextValues = monthly[field].map((item, itemIndex) => (itemIndex === index ? value : item));
    setMonthly((prev) => ({ ...prev, [field]: nextValues }));
    if (nextValues.every((item) => item.trim() !== '' && Number.isFinite(Number(item)) && Number(item) >= 0)) {
      const total = sumStrings(nextValues);
      setForm((prev) => ({ ...prev, [MONTHLY_TO_ANNUAL[field]]: String(round2(total)) }));
    }
  };

  const handleReset = () => {
    setForm(formFromFinancials(profile.financials));
    setMonthly(monthlyFromFinancials(profile.financials));
  };

  const handleSave = () => {
    if (!candidate) return;
    const patch: Partial<Financials> = {};
    (Object.keys(candidate) as Array<keyof Financials>).forEach((key) => {
      if (JSON.stringify(candidate[key]) !== JSON.stringify(profile.financials[key])) {
        (patch as Record<string, unknown>)[key] = candidate[key];
      }
    });
    const changed = Object.keys(patch) as Array<keyof Financials>;
    if (changed.length === 0) {
      toast('No changes to save — figures already match.', 'info');
      onClose();
      return;
    }
    const labels = changed.map((key) => FIELD_LABELS[key]);
    applyFinancials(patch, {
      action: 'financials_updated',
      detail: `Manual financial override — updated ${labels.slice(0, 6).join(', ')}${labels.length > 6 ? '…' : ''} (${labels.length} field${labels.length === 1 ? '' : 's'}).`,
    });
    onClose();
  };

  const renderInput = (_key: FormKey, value: string, onChange: (next: string) => void) => (
    <input
      type="number"
      inputMode="decimal"
      min={0}
      step="any"
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className="field h-10 py-2 text-right font-mono text-[12.5px] font-semibold"
    />
  );

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Edit financial figures"
      subtitle="Manual overrides in ₹ Lakhs. Every ratio, the readiness score, eligible exposure and lender matches recalculate instantly when you apply."
      icon={<SlidersHorizontal className="h-5 w-5" aria-hidden="true" />}
      size="2xl"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="emerald" onClick={handleSave} disabled={!candidate || !isDirty}>
            <Check className="h-4 w-4" aria-hidden="true" />
            Apply &amp; Recalculate
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {/* Live preview strip */}
        <div className="rounded-2xl border border-navy-100 bg-gradient-to-br from-navy-50/80 via-white to-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[10.5px] font-extrabold uppercase tracking-[0.12em] text-navy-700">
              Live recalculation preview
            </p>
            <span className="text-[11px] font-semibold text-slate-500">
              {!candidate
                ? 'Fix invalid values to see the impact'
                : isDirty
                  ? 'Unsaved changes'
                  : 'Matches current figures'}
            </span>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
            {[
              {
                label: 'Readiness score',
                before: `${analytics.score.total}`,
                after: previewAnalytics ? `${previewAnalytics.score.total}` : '—',
                suffix: '/100',
              },
              {
                label: 'Eligible exposure',
                before: formatLakhs(analytics.exposure.total),
                after: previewAnalytics ? formatLakhs(previewAnalytics.exposure.total) : '—',
                suffix: '',
              },
              {
                label: 'DSCR',
                before: analytics.metrics.dscr >= 90 ? 'Nil' : `${formatRatioPlain(analytics.metrics.dscr)}`,
                after: previewAnalytics
                  ? previewAnalytics.metrics.dscr >= 90
                    ? 'Nil'
                    : `${formatRatioPlain(previewAnalytics.metrics.dscr)}`
                  : '—',
                suffix: '',
              },
              {
                label: 'GST–bank variance',
                before: formatPct(analytics.metrics.gstBankVariancePct),
                after: previewAnalytics ? formatPct(previewAnalytics.metrics.gstBankVariancePct) : '—',
                suffix: '',
              },
            ].map((item) => (
              <div key={item.label} className="rounded-xl border border-slate-200 bg-white px-3 py-2.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{item.label}</p>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  <span className="text-[13px] font-semibold text-slate-400 line-through decoration-slate-300">
                    {item.before}
                    {item.suffix}
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 text-slate-300" aria-hidden="true" />
                  <span className="text-[15px] font-extrabold text-navy-950">
                    {item.after}
                    {item.after !== '—' ? item.suffix : ''}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {!candidate && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[12.5px] font-semibold text-red-800">
            One or more values are invalid. Use non-negative numbers; GST rate must be 0–28%, ITC ratio 0–100%, and day
            counts 0–365.
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-xl bg-slate-100 p-1 ring-1 ring-inset ring-slate-200">
            <button
              type="button"
              onClick={() => setTab('key')}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition',
                tab === 'key' ? 'bg-white text-navy-950 shadow-sm' : 'text-slate-500 hover:text-navy-900',
              )}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              Key figures
            </button>
            <button
              type="button"
              onClick={() => setTab('monthly')}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition',
                tab === 'monthly' ? 'bg-white text-navy-950 shadow-sm' : 'text-slate-500 hover:text-navy-900',
              )}
            >
              <Table2 className="h-3.5 w-3.5" aria-hidden="true" />
              Monthly data (12M)
            </button>
          </div>
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11.5px] font-bold text-slate-500 transition hover:bg-slate-100 hover:text-navy-900"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Reset to current
          </button>
        </div>

        {tab === 'key' ? (
          <div className="space-y-5">
            <section>
              <div className="mb-2.5 flex items-baseline justify-between gap-2">
                <h3 className="text-[12.5px] font-extrabold text-navy-950">Turnover &amp; cashflow</h3>
                <span className="text-[10.5px] font-semibold text-slate-400">Annual totals in ₹ Lakhs — monthly data scales proportionally</span>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {TURNOVER_FIELDS.map((field) => (
                  <label key={field.key} className="block">
                    <span className="mb-1 block text-[11.5px] font-bold text-slate-700">{field.label}</span>
                    {renderInput(field.key, form[field.key], (next) => handleAnnualChange(field.key, next))}
                    <span className="mt-1 block text-[10.5px] leading-snug text-slate-400">{field.hint}</span>
                  </label>
                ))}
              </div>
            </section>

            <section>
              <h3 className="mb-2.5 text-[12.5px] font-extrabold text-navy-950">
                Balance sheet, liquidity &amp; debt service <span className="font-semibold text-slate-400">(₹ Lakhs)</span>
              </h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {BALANCE_FIELDS.map((field) => (
                  <label key={field.key} className="block">
                    <span className="mb-1 block text-[11.5px] font-bold text-slate-700">{field.label}</span>
                    {renderInput(field.key, form[field.key], (next) => setForm((prev) => ({ ...prev, [field.key]: next })))}
                    <span className="mt-1 block text-[10.5px] leading-snug text-slate-400">{field.hint}</span>
                  </label>
                ))}
              </div>
            </section>

            <section>
              <h3 className="mb-2.5 text-[12.5px] font-extrabold text-navy-950">Credit conduct &amp; tax assumptions</h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6">
                {CONDUCT_FIELDS.map((field) => (
                  <label key={field.key} className="block">
                    <span className="mb-1 block text-[11.5px] font-bold text-slate-700">{field.label}</span>
                    {renderInput(field.key, form[field.key], (next) => setForm((prev) => ({ ...prev, [field.key]: next })))}
                    <span className="mt-1 block text-[10px] leading-snug text-slate-400">{field.hint}</span>
                  </label>
                ))}
              </div>
            </section>
          </div>
        ) : (
          <div>
            <div className="mb-3 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-[11.5px] leading-relaxed text-slate-500">
              Enter monthly values in ₹ Lakhs for the trailing 12 months. Editing a month updates the matching annual
              total automatically; editing an annual total on the Key figures tab scales these months proportionally.
            </div>
            <div className="overflow-x-auto rounded-2xl border border-slate-200">
              <table className="w-full min-w-[720px] border-collapse text-left">
                <thead className="table-head">
                  <tr>
                    <th className="px-3.5 py-2.5">Month</th>
                    <th className="px-3 py-2.5 text-right">Bank Credits</th>
                    <th className="px-3 py-2.5 text-right">GSTR-3B</th>
                    <th className="px-3 py-2.5 text-right">GSTR-1</th>
                    <th className="px-3 py-2.5 text-right">Book Revenue</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {monthLabels.map((label, index) => (
                    <tr key={`${label.long}-${index}`} className="hover:bg-slate-50/60">
                      <td className="whitespace-nowrap px-3.5 py-2 text-[12px] font-bold text-navy-950">
                        {label.long}
                      </td>
                      {MONTHLY_FIELDS.map((field) => (
                        <td key={field} className="px-2 py-1.5">
                          <input
                            type="number"
                            inputMode="decimal"
                            min={0}
                            step="any"
                            value={monthly[field][index] ?? ''}
                            onChange={(event) => handleMonthlyChange(field, index, event.target.value)}
                            aria-label={`${label.long} ${FIELD_LABELS[field]}`}
                            className="h-8 w-full min-w-[82px] rounded-lg border border-slate-200 bg-white px-2 text-right font-mono text-[11.5px] font-semibold text-navy-950 transition focus:border-navy-500 focus:outline-none focus:ring-2 focus:ring-navy-500/15"
                          />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-50 font-extrabold text-navy-950">
                    <td className="px-3.5 py-2.5 text-[11px] uppercase tracking-wider text-slate-500">12M Total</td>
                    {MONTHLY_FIELDS.map((field) => (
                      <td key={field} className="px-3 py-2.5 text-right font-mono text-[12px]">
                        {formatLakhs(sumStrings(monthly[field]), { space: false })}
                      </td>
                    ))}
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}

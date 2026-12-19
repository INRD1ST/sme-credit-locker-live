import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  CreditCard,
  Landmark,
  Loader2,
  Lock,
  Receipt,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  deriveGstBreakup,
  type PaymentReceipt,
} from '../lib/compliance';
import {
  formatDate,
  formatDateTime,
  formatLakhs,
  formatNumberIN,
} from '../lib/format';
import type { Filing, PaymentMode } from '../types';
import { Badge, Button, Modal, ProgressBar, cn } from './ui';

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

const PAYMENT_STEPS = [
  'Creating secure payment session (sandbox)…',
  'Awaiting bank / UPI confirmation (sandbox)…',
  'Verifying UTR and generating challan receipt…',
];

export function PaymentModal({
  filing,
  onClose,
  onViewReceipt,
}: {
  filing: Filing | null;
  onClose: () => void;
  onViewReceipt: (filingId: string) => void;
}) {
  const { profile, analytics, payFiling } = useApp();
  const [step, setStep] = useState<'review' | 'processing' | 'success'>('review');
  const [mode, setMode] = useState<PaymentMode>('UPI');
  const [upiId, setUpiId] = useState('');
  const [bankName, setBankName] = useState('HDFC Bank');
  const [agreed, setAgreed] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<PaymentReceipt | null>(null);

  const isGstr1 = filing?.type === 'GSTR-1';

  useEffect(() => {
    if (!filing) return;
    setStep('review');
    setMode('UPI');
    setUpiId(profile.id === 'apex' ? 'apexprecision@okhdfcbank' : 'metrologistics@okhdfcbank');
    setBankName('HDFC Bank');
    setAgreed(false);
    setProgress(0);
    setError(null);
    setReceipt(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filing?.id]);

  if (!filing) return null;

  const breakup = filing.type === 'GSTR-3B' ? deriveGstBreakup(profile, filing) : null;
  const methodValid = isGstr1 || (mode === 'UPI' ? upiId.trim().length > 3 : bankName.trim().length > 0);
  const canSubmit = agreed && methodValid && step === 'review';

  const handlePay = async () => {
    if (!canSubmit) return;
    setError(null);
    setStep('processing');
    setProgress(0);
    try {
      for (let index = 0; index < PAYMENT_STEPS.length; index += 1) {
        setProgress(index);
        await sleep(index === 0 ? 520 : 640);
      }
      setProgress(PAYMENT_STEPS.length);
      const result = await payFiling(filing.id, mode);
      if (!result) {
        setError('This filing is already paid or could not be found.');
        setStep('review');
        return;
      }
      setReceipt(result);
      setStep('success');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The sandbox payment could not be completed.');
      setStep('review');
    }
  };

  const handleDownloadFromSuccess = () => {
    if (!receipt) return;
    onViewReceipt(receipt.filingId);
  };

  const amountLabel = isGstr1 ? '₹0.00' : formatLakhs(filing.amount);

  return (
    <Modal
      open={Boolean(filing)}
      onClose={() => {
        if (step !== 'processing') onClose();
      }}
      title={
        step === 'success'
          ? isGstr1
            ? 'GSTR-1 filed successfully (sandbox)'
            : 'Payment successful (sandbox)'
          : isGstr1
            ? `File ${filing.type} — ${filing.periodLabel}`
            : `Approve & pay ${filing.type} — ${filing.periodLabel}`
      }
      subtitle={
        step === 'success'
          ? 'The filing has been marked Paid and a printable challan receipt has been generated.'
          : 'Click-only payment flow — review the auto-calculated demand, approve once, and the filing is marked Paid.'
      }
      icon={
        step === 'success' ? (
          <CheckCircle2 className="h-5 w-5 text-emerald-600" aria-hidden="true" />
        ) : (
          <CreditCard className="h-5 w-5" aria-hidden="true" />
        )
      }
      size="lg"
      hideClose={step === 'processing'}
      closeOnBackdrop={step !== 'processing'}
      footer={
        step === 'review' ? (
          <>
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button variant="emerald" onClick={() => void handlePay()} disabled={!canSubmit}>
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              {isGstr1 ? 'Approve & File Return (₹0)' : `Approve & Pay ${amountLabel}`}
            </Button>
          </>
        ) : step === 'success' ? (
          <>
            <Button variant="secondary" onClick={onClose}>
              Done
            </Button>
            <Button variant="primary" onClick={handleDownloadFromSuccess}>
              <Receipt className="h-4 w-4" aria-hidden="true" />
              View / Print Receipt
            </Button>
          </>
        ) : undefined
      }
    >
      <div className="space-y-4">
        <div className="sandbox-stripe flex items-start gap-2.5 rounded-xl border border-amber-300/80 bg-amber-50/70 px-4 py-3 text-[12px] leading-relaxed text-amber-950">
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
          <span>
            <strong>Sandbox payment gateway.</strong> No real money is debited and no real challan is generated with GSTN / CBDT / NSDL. This flow simulates a UPI or NetBanking payment and stores a printable receipt locally.
          </span>
        </div>

        {error && (
          <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[12.5px] font-semibold text-red-800" role="alert">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {step === 'review' && (
          <>
            <div className="rounded-2xl border border-navy-100 bg-navy-50/50 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-[10px] font-extrabold uppercase tracking-[0.11em] text-navy-600">Amount payable</p>
                  <p className="mt-1 text-[30px] font-extrabold leading-none tracking-tight text-navy-950">
                    {isGstr1 ? '₹0.00' : formatLakhs(filing.amount)}
                  </p>
                  <p className="mt-1.5 text-[11.5px] font-medium text-slate-500">
                    Due {formatDate(filing.dueDate)} · {filing.periodLabel}
                  </p>
                </div>
                <Badge tone={isGstr1 ? 'navy' : 'emerald'}>
                  {isGstr1 ? 'Return filing' : 'Auto-calculated demand'}
                </Badge>
              </div>

              <div className="mt-4 space-y-1.5 border-t border-navy-100 pt-3.5 text-[12px]">
                {filing.type === 'GSTR-3B' && breakup && (
                  <>
                    <div className="flex justify-between gap-3">
                      <span className="text-slate-500">Taxable turnover (GSTR-3B)</span>
                      <span className="font-mono font-bold text-navy-950">{formatLakhs(breakup.taxableTurnover)}</span>
                    </div>
                    <div className="flex justify-between gap-3">
                      <span className="text-slate-500">Output GST @ {formatNumberIN(breakup.gstRatePct, 0)}%</span>
                      <span className="font-mono font-bold text-navy-950">{formatLakhs(breakup.outputGst)}</span>
                    </div>
                    <div className="flex justify-between gap-3">
                      <span className="text-slate-500">Less: Eligible ITC ({formatNumberIN(profile.financials.itcRatioPct, 0)}%)</span>
                      <span className="font-mono font-bold text-emerald-700">− {formatLakhs(breakup.eligibleItc)}</span>
                    </div>
                    <div className="flex justify-between gap-3 border-t border-navy-100 pt-2 text-[13px]">
                      <span className="font-extrabold text-navy-950">Net GST payable (CGST + SGST)</span>
                      <span className="font-mono font-extrabold text-navy-950">{formatLakhs(breakup.netPayable)}</span>
                    </div>
                  </>
                )}
                {filing.type === 'Advance Tax' && (
                  <>
                    <div className="flex justify-between gap-3">
                      <span className="text-slate-500">Instalment</span>
                      <span className="font-bold text-navy-950">{filing.periodLabel}</span>
                    </div>
                    <div className="flex justify-between gap-3">
                      <span className="text-slate-500">Basis</span>
                      <span className="max-w-[280px] text-right font-medium text-slate-600">
                        {filing.installmentPct ?? 15}% of indicative annual tax provision ({formatLakhs(analytics.metrics.estimatedAnnualTax)})
                      </span>
                    </div>
                  </>
                )}
                {filing.type === 'ITR' && (
                  <>
                    <div className="flex justify-between gap-3">
                      <span className="text-slate-500">Assessment year</span>
                      <span className="font-bold text-navy-950">{filing.periodLabel}</span>
                    </div>
                    <div className="flex justify-between gap-3">
                      <span className="text-slate-500">Basis</span>
                      <span className="max-w-[280px] text-right font-medium text-slate-600">
                        Indicative self-assessment tax provision — confirm with your CA before filing
                      </span>
                    </div>
                  </>
                )}
                {isGstr1 && (
                  <div className="flex justify-between gap-3">
                    <span className="text-slate-500">Filing type</span>
                    <span className="max-w-[300px] text-right font-medium text-slate-600">
                      Outward supplies return — no tax payable at GSTR-1 stage; tax is discharged in GSTR-3B
                    </span>
                  </div>
                )}
              </div>
            </div>

            {!isGstr1 && (
              <div>
                <p className="label mb-2">Choose payment method</p>
                <div className="grid grid-cols-2 gap-2.5">
                  {(
                    [
                      { id: 'UPI' as PaymentMode, label: 'UPI', hint: 'BHIM UPI · instant', icon: Smartphone },
                      { id: 'NetBanking' as PaymentMode, label: 'NetBanking', hint: 'Bank account debit', icon: Landmark },
                    ]
                  ).map((method) => {
                    const Icon = method.icon;
                    const active = mode === method.id;
                    return (
                      <button
                        key={method.id}
                        type="button"
                        onClick={() => setMode(method.id)}
                        aria-pressed={active}
                        className={cn(
                          'flex items-center gap-3 rounded-xl border px-3.5 py-3 text-left transition',
                          active ? 'border-navy-900 bg-navy-50/60 ring-1 ring-navy-900' : 'border-slate-200 bg-white hover:border-slate-300',
                        )}
                      >
                        <span
                          className={cn(
                            'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl',
                            active ? 'bg-navy-900 text-white' : 'bg-slate-100 text-slate-500',
                          )}
                        >
                          <Icon className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <span>
                          <span className="block text-[12.5px] font-extrabold text-navy-950">{method.label}</span>
                          <span className="block text-[10.5px] font-semibold text-slate-500">{method.hint}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="mt-3">
                  {mode === 'UPI' ? (
                    <label className="block">
                      <span className="mb-1 block text-[11.5px] font-bold text-slate-700">UPI ID (sandbox)</span>
                      <input
                        type="text"
                        value={upiId}
                        onChange={(event) => setUpiId(event.target.value)}
                        placeholder="business@okhdfcbank"
                        className="field h-10 py-2 font-mono text-[12.5px] font-semibold"
                      />
                    </label>
                  ) : (
                    <label className="block">
                      <span className="mb-1 block text-[11.5px] font-bold text-slate-700">Select bank (sandbox)</span>
                      <select
                        value={bankName}
                        onChange={(event) => setBankName(event.target.value)}
                        className="field h-10 py-2 text-[12.5px] font-bold"
                      >
                        {['HDFC Bank', 'SBI', 'ICICI Bank', 'Bajaj Finance'].map((bank) => (
                          <option key={bank}>{bank}</option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>
              </div>
            )}

            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-3">
              <input
                type="checkbox"
                checked={agreed}
                onChange={(event) => setAgreed(event.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 accent-emerald-600"
              />
              <span className="text-[11.5px] font-medium leading-relaxed text-slate-600">
                {isGstr1
                  ? `I confirm the outward supplies summary for ${filing.periodLabel} is accurate and authorise ${profile.legalName} to file GSTR-1 (sandbox).`
                  : `I authorise ${profile.legalName} to ${mode === 'UPI' ? `debit ${upiId || 'the registered UPI ID'}` : `debit the ${bankName} account`} for ${formatLakhs(filing.amount)} towards ${filing.type} ${filing.periodLabel} (sandbox).`}
              </span>
            </label>
            <p className="text-[11px] leading-relaxed text-slate-400">
              {filing.type === 'Advance Tax' || filing.type === 'ITR'
                ? 'Advance tax and self-assessment tax figures are indicative provisions (25% + 4% cess on EBITDA less notional 10% of revenue). Confirm the final computation with your CA.'
                : 'Output GST and ITC are computed from GSTR-3B turnover, the effective GST rate and eligible ITC ratio in your financial profile. Adjust them via Edit financials.'}
            </p>
          </>
        )}

        {step === 'processing' && (
          <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-5">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-navy-900 text-white">
                <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
              </div>
              <div>
                <p className="text-[14px] font-extrabold text-navy-950">
                  {isGstr1 ? 'Filing return in sandbox…' : `Processing ${formatLakhs(filing.amount)} payment (sandbox)…`}
                </p>
                <p className="mt-0.5 text-[11.5px] font-medium text-slate-500">Do not close this window — generating your receipt.</p>
              </div>
            </div>
            <ProgressBar value={(progress / PAYMENT_STEPS.length) * 100} tone="emerald" className="mt-4" height="h-2.5" />
            <ul className="mt-4 space-y-2.5">
              {PAYMENT_STEPS.map((label, index) => {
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
                      <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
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

        {step === 'success' && receipt && (
          <div className="space-y-4">
            <div className="flex flex-col items-center rounded-2xl border border-emerald-200 bg-emerald-50/70 px-5 py-6 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-600 text-white shadow-lg shadow-emerald-600/20">
                <CheckCircle2 className="h-7 w-7" aria-hidden="true" />
              </div>
              <h3 className="mt-3 text-[17px] font-extrabold tracking-tight text-navy-950">
                {isGstr1 ? 'GSTR-1 filed' : `${formatLakhs(filing.amount)} paid successfully`}
              </h3>
              <p className="mt-1 max-w-md text-[12px] leading-relaxed text-slate-600">
                {filing.type} for {filing.periodLabel} is now marked <strong>Paid</strong>. The receipt is stored in your compliance records.
              </p>
            </div>
            <div className="grid gap-x-5 gap-y-2 rounded-2xl border border-slate-200 bg-white px-4 py-4 text-[12px] sm:grid-cols-2">
              {[
                ['Challan / acknowledgement no.', receipt.challanNo],
                ['UTR / reference', receipt.utr],
                ['Paid on', formatDateTime(receipt.paidAt)],
                ['Payment mode', isGstr1 ? 'GSTN Portal (filed)' : mode === 'UPI' ? `UPI (${upiId})` : `NetBanking (${bankName})`],
                ['Amount paid', formatLakhs(receipt.amount)],
                ['Filing', `${filing.type} · ${filing.periodLabel}`],
              ].map(([label, value]) => (
                <div key={label} className="border-b border-slate-100 py-2 last:border-0">
                  <p className="text-[9.5px] font-extrabold uppercase tracking-[0.1em] text-slate-400">{label}</p>
                  <p className="mt-0.5 break-all font-mono text-[11.5px] font-semibold text-navy-950">{value}</p>
                </div>
              ))}
            </div>
            <p className="text-[11px] leading-relaxed text-slate-400">
              Sandbox receipt only — not valid for statutory purposes. Use the View / Print Receipt button to download or print a challan-style copy.
            </p>
          </div>
        )}
      </div>
    </Modal>
  );
}

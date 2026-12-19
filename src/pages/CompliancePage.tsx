import { useMemo, useState, type ComponentType } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  FileText,
  Landmark,
  Receipt,
  Send,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { buildCaBrief } from '../lib/compliance';
import { copyToClipboard, downloadText } from '../lib/files';
import {
  formatCountdown,
  formatDate,
  formatDateTime,
  formatLakhs,
  formatNumberIN,
  formatPct,
  getDaysUntil,
  initials,
  relativeTime,
} from '../lib/format';
import type { Filing, FilingType } from '../types';
import { PaymentModal } from '../components/PaymentModal';
import { ReceiptModal } from '../components/ReceiptModal';
import { Badge, Button, InfoHint, ProgressBar, cn, type BadgeTone } from '../components/ui';

const FILING_ICONS: Record<FilingType, ComponentType<{ className?: string }>> = {
  'GSTR-1': FileText,
  'GSTR-3B': Receipt,
  'Advance Tax': CalendarDays,
  ITR: Landmark,
};

function filingState(filing: Filing, now: Date): { key: 'paid' | 'overdue' | 'due-soon' | 'upcoming'; days: number } {
  if (filing.status === 'paid') return { key: 'paid', days: getDaysUntil(filing.dueDate, now) };
  const days = getDaysUntil(filing.dueDate, now);
  if (days < 0) return { key: 'overdue', days };
  if (days <= 7) return { key: 'due-soon', days };
  return { key: 'upcoming', days };
}

export function CompliancePage() {
  const { profile, analytics, now, sendCaBrief, toast } = useApp();
  const { taxSummary, compliance } = analytics;
  const [payingFiling, setPayingFiling] = useState<Filing | null>(null);
  const [receiptFilingId, setReceiptFilingId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const brief = useMemo(() => buildCaBrief(profile, analytics, now), [profile, analytics, now]);
  const briefCurrent = Boolean(profile.caLastSentAt) && profile.caLastSentSignature === brief.signature;
  const briefOutdated = Boolean(profile.caLastSentAt) && !briefCurrent;

  const filings = useMemo(
    () => [...profile.filings].sort((a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime()),
    [profile.filings],
  );

  const nextFiling = compliance.nextFiling;
  const nextDays = nextFiling ? getDaysUntil(nextFiling.dueDate, now) : null;
  const taxFiling = taxSummary.filingId ? profile.filings.find((filing) => filing.id === taxSummary.filingId) : undefined;

  const complianceTone: BadgeTone =
    compliance.complianceScore >= 90 ? 'emerald' : compliance.complianceScore >= 70 ? 'amber' : 'red';
  const itcShare = taxSummary.outputGst > 0 ? (taxSummary.eligibleItc / taxSummary.outputGst) * 100 : 0;

  const handleCopyBrief = async () => {
    const ok = await copyToClipboard(brief.text);
    if (ok) {
      setCopied(true);
      toast('CA brief copied to clipboard.', 'success');
      window.setTimeout(() => setCopied(false), 1800);
    } else {
      toast('Could not access the clipboard. Use Download .txt instead.', 'error');
    }
  };

  const handleSendBrief = () => {
    sendCaBrief(brief);
  };

  const handleDownloadBrief = () => {
    downloadText(
      `CA-Brief_${profile.id}_${new Date().toISOString().slice(0, 10)}.txt`,
      brief.text,
      'text/plain;charset=utf-8',
    );
    toast('CA brief downloaded.', 'success');
  };

  return (
    <div className="space-y-5">
      {/* Intro */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-[18px] font-extrabold tracking-tight text-navy-950">Click only to pay. Let your CA review the rest.</h2>
          <p className="mt-1 max-w-2xl text-[12.5px] leading-relaxed text-slate-500">
            Filing countdowns, auto-calculated GST demand, one-click sandbox challan payments, printable receipts and a ready-to-send CA brief — all in one place for {profile.shortName}.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge tone="amber">Sandbox payments</Badge>
          <Badge tone="emerald">
            <ShieldCheck className="h-3 w-3" aria-hidden="true" />
            Receipts generated locally
          </Badge>
        </div>
      </div>

      {/* Health + tax summary */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <section className="card flex flex-col p-5 xl:col-span-4 sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="flex items-center gap-1.5 text-[15px] font-extrabold tracking-tight text-navy-950">
                Compliance health
                <InfoHint text="Score starts at 100 and deducts 20 per overdue filing and 5 per filing due within 7 days. Countdowns update live." />
              </h3>
              <p className="mt-0.5 text-[12px] font-medium text-slate-500">Statutory filings for {profile.legalName}</p>
            </div>
            <Badge tone={complianceTone} dot>
              {compliance.label}
            </Badge>
          </div>

          <div className="mt-4">
            <div className="flex items-baseline justify-between gap-2">
              <p className="text-[11.5px] font-bold text-slate-600">Compliance score</p>
              <p className="text-[18px] font-extrabold text-navy-950">{compliance.complianceScore}/100</p>
            </div>
            <div className="mt-2">
              <ProgressBar value={compliance.complianceScore} tone={complianceTone === 'emerald' ? 'emerald' : complianceTone === 'amber' ? 'amber' : 'red'} height="h-2" label="Compliance score" />
            </div>
          </div>

          {nextFiling && nextDays !== null ? (
            <div
              className={cn(
                'mt-4 flex-1 rounded-2xl border p-4',
                nextDays < 0
                  ? 'border-red-200 bg-red-50/60'
                  : nextDays <= 7
                    ? 'border-amber-200 bg-amber-50/60'
                    : 'border-navy-100 bg-navy-50/50',
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-[10px] font-extrabold uppercase tracking-[0.11em] text-slate-500">Next deadline</p>
                <Badge tone={nextDays < 0 ? 'red' : nextDays <= 7 ? 'amber' : 'navy'} dot>
                  {formatCountdown(nextDays)}
                </Badge>
              </div>
              <p className="mt-2 text-[16px] font-extrabold tracking-tight text-navy-950">
                {nextFiling.type} · {nextFiling.periodLabel}
              </p>
              <p className="mt-1 text-[11.5px] font-medium text-slate-500">
                Due {formatDate(nextFiling.dueDate)} ·{' '}
                {nextFiling.type === 'GSTR-1' ? 'No tax payable at filing stage' : `${formatLakhs(nextFiling.amount)} payable`}
              </p>
              <Button
                variant="emerald"
                className="mt-3.5 w-full"
                onClick={() => setPayingFiling(nextFiling)}
              >
                <Receipt className="h-4 w-4" aria-hidden="true" />
                {nextFiling.type === 'GSTR-1' ? 'File Return (₹0)' : `Pay ${formatLakhs(nextFiling.amount)} Now`}
              </Button>
            </div>
          ) : (
            <div className="mt-4 flex flex-1 items-start gap-2 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
              <p className="text-[12px] leading-relaxed text-emerald-900">All tracked filings and challans are paid. No action pending.</p>
            </div>
          )}

          <div className="mt-4 grid grid-cols-4 gap-2">
            {[
              { label: 'Paid', value: compliance.paidCount, tone: 'text-emerald-700' },
              { label: 'Due soon', value: compliance.dueSoonCount, tone: 'text-amber-700' },
              { label: 'Overdue', value: compliance.overdueCount, tone: 'text-red-700' },
              { label: 'Upcoming', value: compliance.upcomingCount, tone: 'text-slate-600' },
            ].map((item) => (
              <div key={item.label} className="rounded-xl bg-slate-50 px-2 py-2.5 text-center">
                <p className={cn('text-[18px] font-extrabold leading-none', item.tone)}>{item.value}</p>
                <p className="mt-1 text-[9.5px] font-bold uppercase tracking-wider text-slate-400">{item.label}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="card flex flex-col p-5 xl:col-span-8 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="flex items-center gap-1.5 text-[15px] font-extrabold tracking-tight text-navy-950">
                Tax summary — {taxSummary.periodLabel}
                <InfoHint text="Auto-calculated as Output GST (taxable turnover × effective GST rate) minus eligible ITC (ITC ratio × output GST). Change the rate or ITC assumption in Edit financials." />
              </h3>
              <p className="mt-0.5 text-[12px] font-medium text-slate-500">
                Output GST − Eligible ITC = Net GST payable · CGST + SGST (intra-state assumed)
              </p>
            </div>
            {taxSummary.filingStatus === 'paid' ? (
              <Badge tone="emerald" dot>
                GSTR-3B paid
              </Badge>
            ) : taxSummary.filingStatus === 'unpaid' ? (
              <Badge tone="amber" dot>
                GSTR-3B unpaid
              </Badge>
            ) : (
              <Badge tone="slate">Filing not tracked</Badge>
            )}
          </div>

          <div className="mt-4 grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4">
              <p className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-slate-400">Taxable turnover</p>
              <p className="mt-1.5 text-[22px] font-extrabold leading-none tracking-tight text-navy-950">{formatLakhs(taxSummary.taxableTurnover)}</p>
              <p className="mt-1.5 text-[11px] font-medium text-slate-500">GSTR-3B declared turnover</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4">
              <p className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-slate-400">Output GST @ {formatNumberIN(taxSummary.gstRatePct, 0)}%</p>
              <p className="mt-1.5 text-[22px] font-extrabold leading-none tracking-tight text-navy-950">{formatLakhs(taxSummary.outputGst)}</p>
              <p className="mt-1.5 text-[11px] font-medium text-slate-500">Tax on outward supplies</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4">
              <p className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-slate-400">Less: Eligible ITC ({formatNumberIN(taxSummary.itcRatioPct, 0)}%)</p>
              <p className="mt-1.5 text-[22px] font-extrabold leading-none tracking-tight text-emerald-700">− {formatLakhs(taxSummary.eligibleItc)}</p>
              <p className="mt-1.5 text-[11px] font-medium text-slate-500">Input tax credit utilised</p>
            </div>
            <div className="rounded-2xl bg-gradient-to-br from-navy-900 to-navy-950 p-4 text-white shadow-sm">
              <p className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-navy-200">Net GST payable</p>
              <p className="mt-1.5 text-[22px] font-extrabold leading-none tracking-tight text-emerald-300">{formatLakhs(taxSummary.netPayable)}</p>
              <p className="mt-1.5 text-[11px] font-medium text-navy-200">CGST {formatLakhs(taxSummary.cgst)} + SGST {formatLakhs(taxSummary.sgst)}</p>
            </div>
          </div>

          <div className="mt-4">
            <div className="flex items-center justify-between gap-2 text-[10.5px] font-bold text-slate-500">
              <span>Composition of output GST</span>
              <span>
                ITC {formatPct(itcShare, 0)} · Cash {formatPct(100 - itcShare, 0)}
              </span>
            </div>
            <div className="mt-1.5 flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div className="h-full bg-emerald-500 transition-all duration-700" style={{ width: `${itcShare}%` }} title={`Eligible ITC ${formatLakhs(taxSummary.eligibleItc)}`} />
              <div className="h-full bg-navy-900 transition-all duration-700" style={{ width: `${100 - itcShare}%` }} title={`Net payable ${formatLakhs(taxSummary.netPayable)}`} />
            </div>
          </div>

          <div className="mt-4 flex flex-1 flex-col gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="text-[11.5px] leading-relaxed text-slate-500">
              <p>
                <strong className="font-bold text-navy-950">{profile.missingInvoices.length} missing ITC invoice{profile.missingInvoices.length === 1 ? '' : 's'}</strong> worth{' '}
                <strong className="font-bold text-amber-700">{formatLakhs(taxSummary.missingItcGst)}</strong> GST could reduce your cash outflow once vendors file GSTR-1.
              </p>
              <p className="mt-0.5 text-[10.5px] text-slate-400">
                Effective GST rate {formatNumberIN(taxSummary.gstRatePct, 0)}% and ITC ratio {formatNumberIN(taxSummary.itcRatioPct, 0)}% come from your financial profile — adjust them in Edit financials.
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap gap-2">
              {taxFiling && taxFiling.status === 'unpaid' && (
                <Button variant="emerald" onClick={() => setPayingFiling(taxFiling)}>
                  <Receipt className="h-4 w-4" aria-hidden="true" />
                  Approve &amp; Pay Challan
                </Button>
              )}
              {taxFiling && taxFiling.status === 'paid' && (
                <Button variant="secondary" onClick={() => setReceiptFilingId(taxFiling.id)}>
                  <FileText className="h-4 w-4" aria-hidden="true" />
                  View Challan Receipt
                </Button>
              )}
              {!taxFiling && (
                <Button variant="secondary" disabled>
                  No GSTR-3B filing for {taxSummary.periodLabel}
                </Button>
              )}
            </div>
          </div>
        </section>
      </div>

      {/* Filing tracker */}
      <section className="card overflow-hidden">
        <div className="flex flex-col gap-2 border-b border-slate-100 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-[15px] font-extrabold tracking-tight text-navy-950">Filing tracker</h3>
            <p className="mt-0.5 text-[12px] font-medium text-slate-500">
              GSTR-1 (11th) · GSTR-3B (20th) · Advance Tax instalments · ITR — countdowns update live
            </p>
          </div>
          <div className="flex items-center gap-2 text-[10.5px] font-bold text-slate-500">
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            As of {formatDateTime(now)}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] border-collapse text-left">
            <thead className="table-head">
              <tr>
                <th className="px-5 py-3">Filing</th>
                <th className="px-4 py-3">Period</th>
                <th className="px-4 py-3">Due date</th>
                <th className="px-4 py-3">Countdown / status</th>
                <th className="px-4 py-3 text-right">Amount</th>
                <th className="px-5 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filings.map((filing) => {
                const state = filingState(filing, now);
                const Icon = FILING_ICONS[filing.type];
                const statusTone: BadgeTone =
                  state.key === 'paid' ? 'emerald' : state.key === 'overdue' ? 'red' : state.key === 'due-soon' ? 'amber' : 'slate';
                const statusLabel =
                  state.key === 'paid'
                    ? 'Paid'
                    : state.key === 'overdue'
                      ? formatCountdown(state.days)
                      : state.key === 'due-soon'
                        ? formatCountdown(state.days)
                        : formatCountdown(state.days);
                return (
                  <tr
                    key={filing.id}
                    className={cn(
                      'transition hover:bg-slate-50/70',
                      state.key === 'overdue' && 'bg-red-50/30',
                      state.key === 'due-soon' && 'bg-amber-50/20',
                    )}
                  >
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-3">
                        <span
                          className={cn(
                            'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl',
                            state.key === 'paid'
                              ? 'bg-emerald-50 text-emerald-700'
                              : state.key === 'overdue'
                                ? 'bg-red-50 text-red-700'
                                : state.key === 'due-soon'
                                  ? 'bg-amber-50 text-amber-700'
                                  : 'bg-navy-50 text-navy-800',
                          )}
                        >
                          <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                        </span>
                        <div>
                          <p className="text-[12.5px] font-extrabold text-navy-950">{filing.type}</p>
                          <p className="mt-0.5 text-[10.5px] font-medium text-slate-500">
                            {filing.type === 'GSTR-1'
                              ? 'Outward supplies return'
                              : filing.type === 'GSTR-3B'
                                ? 'Monthly summary return & tax'
                                : filing.type === 'Advance Tax'
                                  ? 'Income-tax instalment'
                                  : 'Income-tax return'}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-[12px] font-bold text-navy-950">{filing.periodLabel}</td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-[12px] font-semibold text-slate-600">{formatDate(filing.dueDate)}</td>
                    <td className="px-4 py-3.5">
                      <Badge tone={statusTone} dot>
                        {statusLabel}
                      </Badge>
                      <p className="mt-1 text-[10.5px] font-medium text-slate-500">
                        {state.key === 'paid'
                          ? `Paid ${filing.paidAt ? formatDate(filing.paidAt) : 'on time'}${filing.challanNo ? ` · ${filing.challanNo}` : ''}`
                          : state.key === 'overdue'
                            ? `Overdue since ${formatDate(filing.dueDate)} · late fee may apply`
                            : `Due ${formatDate(filing.dueDate)}`}
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-right">
                      <p className="font-mono text-[12.5px] font-extrabold text-navy-950">
                        {filing.type === 'GSTR-1' ? '₹0.00' : formatLakhs(filing.amount)}
                      </p>
                      <p className="mt-0.5 text-[10.5px] font-medium text-slate-500">
                        {filing.type === 'GSTR-1' ? 'No tax at filing stage' : filing.status === 'paid' ? 'Paid' : 'Payable'}
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-right">
                      {filing.status === 'paid' ? (
                        <Button variant="secondary" size="sm" onClick={() => setReceiptFilingId(filing.id)}>
                          <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                          View Receipt
                        </Button>
                      ) : (
                        <Button
                          variant={state.key === 'overdue' ? 'primary' : 'emerald'}
                          size="sm"
                          onClick={() => setPayingFiling(filing)}
                        >
                          <Receipt className="h-3.5 w-3.5" aria-hidden="true" />
                          {filing.type === 'GSTR-1' ? 'File Return' : 'Pay Now'}
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="border-t border-slate-100 bg-slate-50/50 px-5 py-3 text-[11px] leading-relaxed text-slate-500">
          <strong className="font-bold text-navy-950">Due-date rules:</strong> GSTR-1 by the 11th and GSTR-3B by the 20th of the following month. Advance tax: 15% by 15 Jun, 15% by 15 Sep, 30% by 15 Dec, 40% by 15 Mar. ITR: 31 Jul (non-audit). Advance tax and ITR amounts are indicative provisions — confirm with your CA.
        </div>
      </section>

      {/* CA Sync + missing invoices */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <section className="card flex flex-col p-5 xl:col-span-7 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-navy-800 to-navy-950 text-white shadow-sm">
                <Sparkles className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-[15px] font-extrabold tracking-tight text-navy-950">Auto-CA Sync</h3>
                  <Badge tone="violet">AI draft</Badge>
                </div>
                <p className="mt-0.5 max-w-xl text-[12px] leading-relaxed text-slate-500">
                  Ready-to-send brief for your Chartered Accountant — reconciled figures, missing ITC invoices and the sign-offs you need.
                </p>
              </div>
            </div>
            {briefCurrent ? (
              <Badge tone="emerald" dot>
                Sent {relativeTime(profile.caLastSentAt ?? '', now)}
              </Badge>
            ) : briefOutdated ? (
              <Badge tone="amber" dot>
                Figures changed — resend
              </Badge>
            ) : (
              <Badge tone="navy" dot>
                Draft ready
              </Badge>
            )}
          </div>

          <div className="mt-4 flex flex-col gap-3 rounded-2xl border border-slate-200 bg-slate-50/60 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-navy-900 text-[11px] font-extrabold text-white">
                {initials(profile.ca.name.replace(/^CA\s+/i, ''))}
              </span>
              <div className="min-w-0">
                <p className="text-[12.5px] font-extrabold text-navy-950">{profile.ca.name}</p>
                <p className="mt-0.5 truncate text-[11px] font-medium text-slate-500">
                  {profile.ca.firm} · {profile.ca.email} · {profile.ca.phone}
                </p>
              </div>
            </div>
            <Badge tone="navy" className="shrink-0">
              {profile.ca.firm}
            </Badge>
          </div>

          {briefCurrent && (
            <div className="mt-3 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-[11.5px] font-semibold leading-relaxed text-emerald-900">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
              <span>Sent to {profile.ca.name} on {formatDateTime(profile.caLastSentAt ?? '')}. The reconciled figures have not changed since.</span>
            </div>
          )}
          {briefOutdated && (
            <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-[11.5px] font-semibold leading-relaxed text-amber-900">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
              <span>
                Figures changed since this brief was last sent on {formatDateTime(profile.caLastSentAt ?? '')}. Review the updated draft and send it again so your CA works from the latest numbers.
              </span>
            </div>
          )}

          <div className="mt-4 flex-1 overflow-auto rounded-2xl border border-slate-200 bg-slate-50/70">
            <pre className="max-h-[380px] whitespace-pre-wrap px-4 py-4 font-sans text-[11.5px] leading-relaxed text-slate-700">
              {brief.text}
            </pre>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Button variant="secondary" onClick={() => void handleCopyBrief()}>
              {copied ? <Check className="h-4 w-4 text-emerald-600" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
              {copied ? 'Copied!' : 'Copy Brief'}
            </Button>
            <Button variant="emerald" onClick={handleSendBrief}>
              <Send className="h-4 w-4" aria-hidden="true" />
              {briefCurrent ? 'Send Again to CA' : 'Send to CA'}
            </Button>
            <Button variant="ghost" onClick={handleDownloadBrief}>
              <Download className="h-4 w-4" aria-hidden="true" />
              Download .txt
            </Button>
            <span className="ml-auto text-[10.5px] font-medium text-slate-400">Sending is simulated — no email is dispatched.</span>
          </div>
        </section>

        <section className="card flex flex-col p-5 xl:col-span-5 sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-[15px] font-extrabold tracking-tight text-navy-950">Missing ITC invoices</h3>
              <p className="mt-0.5 text-[12px] font-medium text-slate-500">Invoices in your purchase register not reflected in GSTR-2B</p>
            </div>
            <Badge tone={profile.missingInvoices.length > 0 ? 'amber' : 'emerald'}>
              {formatLakhs(taxSummary.missingItcGst)} GST at risk
            </Badge>
          </div>

          <div className="mt-4 flex-1 space-y-2.5">
            {profile.missingInvoices.length === 0 ? (
              <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50/60 px-3.5 py-3">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                <p className="text-[12px] leading-relaxed text-emerald-900">
                  No missing ITC invoices identified in the current reconciliation cycle. All eligible vendor invoices are reflected in GSTR-2B.
                </p>
              </div>
            ) : (
              profile.missingInvoices.map((invoice) => (
                <div key={invoice.id} className="rounded-2xl border border-slate-200 bg-white px-4 py-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-[12.5px] font-extrabold text-navy-950">{invoice.vendor}</p>
                      <p className="mt-0.5 font-mono text-[10.5px] font-semibold text-slate-500">
                        {invoice.invoiceNo} · {formatDate(invoice.invoiceDate)}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="font-mono text-[13px] font-extrabold text-amber-700">{formatLakhs(invoice.gstAmount)}</p>
                      <p className="mt-0.5 text-[10px] font-semibold text-slate-400">GST</p>
                    </div>
                  </div>
                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-slate-500">Taxable value {formatLakhs(invoice.taxableValue)}</span>
                    <Badge tone="amber">{invoice.issue}</Badge>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="mt-4 rounded-xl bg-slate-50 px-3.5 py-3 text-[11px] leading-relaxed text-slate-500">
            <strong className="font-bold text-navy-950">Next step:</strong> follow up with vendors to file GSTR-1 before your next GSTR-3B. Recovering this ITC reduces net GST payable by up to {formatLakhs(taxSummary.missingItcGst)}. These invoices are already listed in the CA brief.
          </div>
        </section>
      </div>

      <p className="text-[11px] leading-relaxed text-slate-400">
        Sandbox note: tax payments, UPI / NetBanking confirmation, challan generation, receipt printing and CA delivery are simulated locally. Actual filings must be made on the official GST and income-tax portals. Tax positions are indicative and should be confirmed by your Chartered Accountant.
      </p>

      <PaymentModal
        filing={payingFiling}
        onClose={() => setPayingFiling(null)}
        onViewReceipt={(filingId) => {
          setPayingFiling(null);
          setReceiptFilingId(filingId);
        }}
      />
      <ReceiptModal filingId={receiptFilingId} onClose={() => setReceiptFilingId(null)} />
    </div>
  );
}

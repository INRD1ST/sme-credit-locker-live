import { useEffect, useRef } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  FileText,
  Lock,
  Printer,
  ShieldCheck,
  Sparkles,
  Unlock,
  Zap,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { buildLenderMemo, getLenderAccess } from '../lib/access';
import { getLender, getScope } from '../data/catalog';
import {
  formatDateTime,
  formatExpiryRemaining,
  formatLakhs,
  formatNumberIN,
  formatPct,
  formatRatioPlain,
  shortHash,
} from '../lib/format';
import { printLenderMemo } from '../lib/memoPrint';
import type { FlagSeverity } from '../types';
import { LenderAccessDenied } from '../components/LenderAccessDenied';
import { Badge, Button, CopyButton, ScoreGauge, cn, type BadgeTone } from '../components/ui';

function severityTone(severity: FlagSeverity): BadgeTone {
  if (severity === 'critical' || severity === 'high') return 'red';
  if (severity === 'medium') return 'amber';
  return 'slate';
}

export function LenderMemoPage() {
  const { state, profile, analytics, now, navigate, logAuditEvent, toast } = useApp();
  const lender = getLender(state.activeLenderId);
  const access = getLenderAccess(profile, state.activeLenderId, now);
  const memo = buildLenderMemo(profile, analytics, access, now);
  const loggedRef = useRef<string | null>(null);

  useEffect(() => {
    if (!access.hasAccess || !memo.available) return;
    const key = `${profile.id}:${state.activeLenderId}:${access.latestActive?.id ?? ''}`;
    if (loggedRef.current === key) return;
    loggedRef.current = key;
    void logAuditEvent({
      actor: 'Lender',
      action: 'memo_viewed',
      detail: `${lender.name} opened the AI Credit Exposure Memo for ${profile.legalName} (${memo.memoId}).`,
      token: access.latestActive?.token,
      lenderId: state.activeLenderId,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [access.hasAccess, access.latestActive?.id, memo.available, memo.memoId, profile.id, state.activeLenderId]);

  if (!access.hasAccess) {
    return <LenderAccessDenied />;
  }

  if (!memo.available || !memo.metrics || !memo.score || !memo.exposure) {
    return (
      <div className="mx-auto max-w-3xl">
        <div className="card p-6 text-center sm:p-10">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-500">
            <Lock className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 className="mt-4 text-xl font-extrabold tracking-tight text-navy-950">AI Credit Exposure Memo unavailable</h2>
          <p className="mx-auto mt-2 max-w-xl text-[13px] leading-relaxed text-slate-500">
            {memo.unavailableReason ?? 'The AA Bank Summary scope is not included in the active consent.'} Only documents covered by the consented scopes are visible in the data room.
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-1.5">
            {access.scopes.map((scopeId) => (
              <Badge key={scopeId} tone="emerald">
                {getScope(scopeId).label}
              </Badge>
            ))}
          </div>
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            <Button variant="primary" onClick={() => navigate('lender-data-room')}>
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Back to shared documents
            </Button>
          </div>
        </div>
      </div>
    );
  }

  const m = memo.metrics;
  const score = memo.score;
  const exposure = memo.exposure;
  const hasGst = memo.scopes.includes('gst');
  const hasFinancials = memo.scopes.includes('financials');
  const expiresAt = memo.expiresAt ?? access.expiresAt ?? '';

  const handlePrint = () => {
    if (memo.readOnly) return;
    const opened = printLenderMemo(profile, analytics, memo, now);
    if (!opened) {
      toast('Print window was blocked by the browser. Allow pop-ups to print the memo.', 'warning');
    }
  };

  const ratioCards: Array<{ label: string; value: string; sub: string; tone: BadgeTone; badge: string }> = [
    {
      label: 'Monthly Avg. Balance',
      value: formatLakhs(m.mab),
      sub: 'Across linked bank accounts',
      tone: 'emerald',
      badge: 'Consented AA data',
    },
    {
      label: 'Debt Service Coverage',
      value: m.dscr >= 90 ? 'Nil debt' : `${formatRatioPlain(m.dscr)}`,
      sub: `EBITDA vs ${formatLakhs(m.annualDebtService)} annual debt service`,
      tone: m.dscr >= 1.5 ? 'emerald' : m.dscr >= 1.1 ? 'amber' : 'red',
      badge: m.dscr >= 1.5 ? 'Comfortable' : m.dscr >= 1.1 ? 'Thin cover' : 'Weak cover',
    },
    {
      label: 'Current Ratio',
      value: m.currentRatio >= 90 ? 'Nil CL' : `${formatRatioPlain(m.currentRatio)}`,
      sub: 'Current assets ÷ current liabilities',
      tone: m.currentRatio >= 1.5 ? 'emerald' : m.currentRatio >= 1.2 ? 'amber' : 'red',
      badge: m.currentRatio >= 1.5 ? 'Strong' : m.currentRatio >= 1.2 ? 'Adequate' : 'Thin',
    },
    {
      label: 'Debt-to-Equity',
      value: m.debtToEquity >= 90 ? 'Negative NW' : `${formatRatioPlain(m.debtToEquity)}`,
      sub: 'Total debt ÷ tangible net worth',
      tone: m.debtToEquity <= 1.5 ? 'emerald' : m.debtToEquity <= 2.5 ? 'amber' : 'red',
      badge: m.debtToEquity <= 1.5 ? 'Comfortable' : m.debtToEquity <= 2.5 ? 'Elevated' : 'High leverage',
    },
    {
      label: 'Discipline Score',
      value: `${m.disciplineScore}/100`,
      sub: `${m.chequeBounces} cheque bounces · ${m.emiDelays} EMI delays in 12M`,
      tone: m.disciplineScore === 100 ? 'emerald' : m.disciplineScore >= 70 ? 'amber' : 'red',
      badge: m.disciplineScore === 100 ? 'Clean conduct' : m.disciplineScore >= 70 ? 'Minor slips' : 'High risk',
    },
    ...(hasGst && m.gstBankVariancePct !== undefined
      ? [
          {
            label: 'GST vs Bank Variance',
            value: formatPct(m.gstBankVariancePct),
            sub: `GSTR-3B ${formatLakhs(m.gstTurnover ?? 0)} vs bank credits ${formatLakhs(m.annualBankCredits)}`,
            tone: (m.gstBankVariancePct > 12 ? 'red' : 'emerald') as BadgeTone,
            badge: m.gstBankVariancePct > 12 ? 'Above 12% threshold' : 'Within 12% threshold',
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-5">
      {/* Top controls */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Button variant="ghost" size="sm" onClick={() => navigate('lender-data-room')} className="self-start">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to shared documents
        </Button>
        <div className="flex flex-wrap items-center gap-2">
          {memo.readOnly ? (
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-navy-200 bg-navy-50 px-3 py-2 text-[11.5px] font-bold text-navy-800">
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              Read-only consent — printing &amp; downloads disabled
            </span>
          ) : (
            <>
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11.5px] font-bold text-amber-900">
                <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
                Download permitted by SME
              </span>
              <Button variant="secondary" size="sm" onClick={handlePrint}>
                <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                Print / Save Memo
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Memo cover */}
      <section className="card overflow-hidden">
        <div className="relative overflow-hidden bg-gradient-to-br from-navy-950 via-navy-900 to-[#173B66] px-5 py-6 text-white sm:px-7 sm:py-7">
          <div className="hero-grid pointer-events-none absolute inset-0 opacity-60" aria-hidden="true" />
          <div className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full bg-emerald-400/10 blur-3xl" aria-hidden="true" />
          <div className="relative z-10 flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
            <div className="min-w-0">
              <p className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.06] px-3 py-1 text-[10px] font-extrabold uppercase tracking-[0.12em] text-emerald-200">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                AI Credit Exposure Memo · Confidential
              </p>
              <h2 className="mt-3 text-[24px] font-extrabold leading-tight tracking-tight sm:text-[28px]">
                {profile.legalName}
              </h2>
              <p className="mt-1.5 text-[12.5px] font-medium text-navy-100/90">
                Prepared for <strong className="font-bold text-white">{lender.name}</strong> ({lender.category}) · {profile.entityType} · {profile.city}
              </p>
              <div className="mt-3.5 flex flex-wrap gap-2">
                <span className="rounded-full border border-white/10 bg-white/[0.06] px-2.5 py-1 font-mono text-[10.5px] text-navy-100">
                  {memo.memoId}
                </span>
                <span className="rounded-full border border-white/10 bg-white/[0.06] px-2.5 py-1 text-[10.5px] font-semibold text-navy-100">
                  {memo.scopes.length} consented scope{memo.scopes.length === 1 ? '' : 's'}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.06] px-2.5 py-1 text-[10.5px] font-semibold text-navy-100">
                  <Clock className="h-3 w-3" aria-hidden="true" />
                  Valid until {formatDateTime(expiresAt)} · {formatExpiryRemaining(expiresAt, now)}
                </span>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-5">
              <ScoreGauge score={score.total} band={score.band} onDark size={136} stroke={10} caption="Readiness" />
              <div>
                <p className="text-[10px] font-extrabold uppercase tracking-[0.11em] text-navy-300">Indicative eligible exposure</p>
                <p className="mt-1 text-[30px] font-extrabold leading-none tracking-tight text-white">{formatLakhs(exposure.total)}</p>
                <p className="mt-1.5 text-[11.5px] font-medium text-navy-200">
                  Grade {score.grade} · {memo.redFlags.length} red flag{memo.redFlags.length === 1 ? '' : 's'} in scope
                </p>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {memo.scopes.map((scopeId) => (
                    <span key={scopeId} className="rounded-md border border-white/10 bg-white/[0.06] px-1.5 py-0.5 text-[10px] font-bold text-navy-100">
                      {getScope(scopeId).shortLabel}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
        <div className="flex flex-col gap-2 p-5 sm:flex-row sm:items-start sm:justify-between sm:p-6">
          <p className="max-w-3xl text-[13px] font-semibold leading-relaxed text-navy-950">{score.summary}</p>
          <p className="shrink-0 text-[11px] font-medium text-slate-400">Generated {formatDateTime(memo.generatedAt)}</p>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Main memo column */}
        <div className="space-y-4 xl:col-span-8">
          {/* Exposure */}
          <section className="card p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-[15px] font-extrabold tracking-tight text-navy-950">Eligible credit exposure</h3>
                <p className="mt-0.5 text-[12px] font-medium text-slate-500">
                  Facility-wise indicative limits from the consented AA summary and readiness score
                </p>
              </div>
              <Badge tone="navy">Indicative · ₹ Lakhs</Badge>
            </div>
            <div className="mt-4 grid gap-3 md:grid-cols-3">
              {exposure.products.map((product) => (
                <div key={product.id} className="rounded-2xl border border-slate-200 bg-slate-50/40 p-4">
                  <p className="text-[11.5px] font-extrabold text-navy-950">{product.name}</p>
                  <p className="mt-1.5 text-[22px] font-extrabold leading-none tracking-tight text-navy-950">
                    {product.eligible > 0 ? formatLakhs(product.eligible) : 'Not eligible'}
                  </p>
                  <p className="mt-1.5 text-[11px] font-semibold text-slate-500">
                    Range {formatLakhs(product.min)} – {formatLakhs(product.max)}
                  </p>
                  <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200/70">
                    <div className="h-full rounded-full bg-navy-800" style={{ width: `${Math.max(2, product.sharePct)}%` }} />
                  </div>
                  <p className="mt-1.5 text-[10.5px] font-medium text-slate-500">{formatNumberIN(product.sharePct, 1)}% of total exposure</p>
                </div>
              ))}
            </div>
            <p className="mt-3.5 text-[11px] leading-relaxed text-slate-400">
              Basis: working capital — 20% of conservative turnover adjusted for readiness and reconciliation; term loan — lower of net-worth / EBITDA capacity net of existing debt, DSCR-adjusted; invoice discounting — receivable book × advance rate × quality factor.
            </p>
          </section>

          {/* Ratios */}
          <section className="card p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-[15px] font-extrabold tracking-tight text-navy-950">Key ratios &amp; consented metrics</h3>
                <p className="mt-0.5 text-[12px] font-medium text-slate-500">
                  Only metrics permitted by the active scopes are shown; unshared fields are omitted.
                </p>
              </div>
              <Badge tone="emerald">Consent-scoped</Badge>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {ratioCards.map((card) => (
                <div key={card.label} className="rounded-2xl border border-slate-200 bg-white p-4">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-slate-400">{card.label}</p>
                    <Badge tone={card.tone} dot>
                      {card.badge}
                    </Badge>
                  </div>
                  <p className="mt-2 text-[23px] font-extrabold leading-none tracking-tight text-navy-950">{card.value}</p>
                  <p className="mt-1.5 text-[11px] font-medium leading-relaxed text-slate-500">{card.sub}</p>
                </div>
              ))}
            </div>
            {hasFinancials && m.balanceSheetRevenue !== undefined && (
              <p className="mt-3.5 rounded-xl bg-slate-50 px-3.5 py-2.5 text-[11.5px] leading-relaxed text-slate-500">
                <strong className="font-bold text-navy-950">From shared financials:</strong> book revenue {formatLakhs(m.balanceSheetRevenue)} · EBITDA {formatLakhs(m.ebitda ?? 0)} · debtor days {m.debtorDays}.
              </p>
            )}
          </section>

          {/* Red flags */}
          <section className="card p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-[15px] font-extrabold tracking-tight text-navy-950">Red flags &amp; mitigants</h3>
                <p className="mt-0.5 text-[12px] font-medium text-slate-500">
                  Findings derived from the consented data — recommended fixes before credit-committee review.
                </p>
              </div>
              <Badge tone={memo.redFlags.length > 0 ? 'amber' : 'emerald'} dot>
                {memo.redFlags.length} in scope
              </Badge>
            </div>
            {memo.redFlags.length === 0 ? (
              <div className="mt-4 flex items-start gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" aria-hidden="true" />
                <p className="text-[12.5px] leading-relaxed text-slate-700">
                  No material underwriting red flags within the consented scope. GST and documentation findings are included only if those scopes are shared.
                </p>
              </div>
            ) : (
              <div className="mt-4 space-y-2.5">
                {memo.redFlags.map((flag) => (
                  <article key={flag.id} className="rounded-2xl border border-slate-200 bg-white p-4">
                    <div className="flex items-start justify-between gap-3">
                      <p className="text-[12.5px] font-extrabold leading-snug text-navy-950">{flag.title}</p>
                      <Badge tone={severityTone(flag.severity)} className="shrink-0">
                        {flag.severity}
                      </Badge>
                    </div>
                    <p className="mt-1.5 text-[11.5px] leading-relaxed text-slate-600">{flag.detail}</p>
                    <div className="mt-2.5 rounded-xl bg-slate-50 px-3 py-2 text-[11.5px] leading-relaxed text-navy-950">
                      <strong className="font-bold">Mitigant:</strong> {flag.fix}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          {/* Offers */}
          <section className="card overflow-hidden">
            <div className="border-b border-slate-100 px-5 py-4 sm:px-6">
              <h3 className="text-[15px] font-extrabold tracking-tight text-navy-950">Matched bank &amp; NBFC offers (indicative)</h3>
              <p className="mt-0.5 text-[12px] font-medium text-slate-500">Model-matched facilities for this borrower profile — not sanctions.</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] border-collapse text-left">
                <thead className="table-head">
                  <tr>
                    <th className="px-5 py-3 sm:px-6">Lender / product</th>
                    <th className="px-4 py-3 text-right">Max limit</th>
                    <th className="px-4 py-3 text-right">Rate band</th>
                    <th className="px-5 py-3 text-right sm:px-6">Est. approval</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {memo.offers.map((offer) => (
                    <tr key={offer.id} className="transition hover:bg-slate-50/70">
                      <td className="px-5 py-3.5 sm:px-6">
                        <div className="flex items-center gap-2.5">
                          <span
                            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[9px] font-extrabold"
                            style={{ backgroundColor: getLender(offer.lenderId).bg, color: getLender(offer.lenderId).color }}
                          >
                            {offer.lenderShort}
                          </span>
                          <div>
                            <p className="text-[12.5px] font-extrabold text-navy-950">
                              {offer.lenderName} <span className="font-semibold text-slate-400">· {offer.lenderCategory}</span>
                            </p>
                            <p className="mt-0.5 text-[10.5px] font-medium text-slate-500">{offer.productName}</p>
                          </div>
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-right font-mono text-[12px] font-extrabold text-navy-950">
                        {offer.maxLimit > 0 ? formatLakhs(offer.maxLimit) : '—'}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-right font-mono text-[12px] font-semibold text-slate-600">
                        {formatNumberIN(offer.rateMin, 2)}–{formatNumberIN(offer.rateMax, 2)}%
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5 text-right sm:px-6">
                        <p className={cn('text-[14px] font-extrabold', offer.approvalProbability >= 80 ? 'text-emerald-700' : offer.approvalProbability >= 58 ? 'text-amber-700' : 'text-red-700')}>
                          ~{offer.approvalProbability}%
                        </p>
                        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{offer.matchLabel}</p>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>

        {/* Verification column */}
        <aside className="space-y-4 xl:col-span-4">
          <section className="card p-5">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                <ShieldCheck className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <h3 className="text-[14.5px] font-extrabold tracking-tight text-navy-950">Consent &amp; verification</h3>
                <p className="mt-0.5 text-[11.5px] font-medium text-slate-500">Access is bound to this consent artefact</p>
              </div>
            </div>

            <dl className="mt-4 space-y-2.5">
              {[
                ['Memo reference', memo.memoId],
                ['Generated', formatDateTime(memo.generatedAt)],
                ['Consent expires', `${formatDateTime(expiresAt)} (${formatExpiryRemaining(expiresAt, now)})`],
                ['Access mode', memo.readOnly ? 'Read-only · downloads disabled' : 'Read & download permitted'],
              ].map(([label, value]) => (
                <div key={label} className="border-b border-slate-100 pb-2.5 last:border-0 last:pb-0">
                  <dt className="text-[9.5px] font-extrabold uppercase tracking-[0.1em] text-slate-400">{label}</dt>
                  <dd className="mt-0.5 break-words text-[11.5px] font-bold text-navy-950">{value}</dd>
                </div>
              ))}
            </dl>

            <div className="mt-3.5">
              <p className="text-[9.5px] font-extrabold uppercase tracking-[0.1em] text-slate-400">Consented scopes</p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {memo.scopes.map((scopeId) => (
                  <span key={scopeId} className="rounded-lg bg-emerald-50 px-2 py-1 text-[10.5px] font-bold text-emerald-800 ring-1 ring-inset ring-emerald-600/15">
                    {getScope(scopeId).label}
                  </span>
                ))}
              </div>
            </div>

            <div className="mt-3.5 rounded-xl bg-slate-50 px-3.5 py-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[9.5px] font-extrabold uppercase tracking-[0.1em] text-slate-400">Consent token (SHA-256)</p>
                {memo.token && <CopyButton text={memo.token} compact />}
              </div>
              <p className="mt-1 break-all font-mono text-[10.5px] leading-relaxed text-slate-600">
                {memo.token ? shortHash(memo.token, 28, 18) : '—'}
              </p>
            </div>

            <div className="mt-4 rounded-xl border border-slate-200 bg-white px-3.5 py-3">
              <p className="text-[9.5px] font-extrabold uppercase tracking-[0.1em] text-slate-400">Conditions of use</p>
              <ul className="mt-1.5 space-y-1.5">
                {memo.conditions.map((condition) => (
                  <li key={condition} className="flex items-start gap-1.5 text-[11px] leading-relaxed text-slate-600">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-300" aria-hidden="true" />
                    <span>{condition}</span>
                  </li>
                ))}
              </ul>
            </div>
          </section>

          <section className="card p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-navy-50 text-navy-800">
                  <FileText className="h-[18px] w-[18px]" aria-hidden="true" />
                </span>
                <div>
                  <h3 className="text-[14.5px] font-extrabold tracking-tight text-navy-950">Document SHA-256 hashes</h3>
                  <p className="mt-0.5 text-[11.5px] font-medium text-slate-500">
                    {memo.verificationHashes.length} shared document{memo.verificationHashes.length === 1 ? '' : 's'} · browser-verified
                  </p>
                </div>
              </div>
              <Badge tone="emerald">Verified</Badge>
            </div>

            {memo.verificationHashes.length === 0 ? (
              <p className="mt-4 rounded-xl border border-dashed border-slate-300 bg-slate-50/60 px-3.5 py-3 text-[11.5px] leading-relaxed text-slate-500">
                No documents are covered by the active consent scopes. Hashes will appear here when the SME shares document scopes.
              </p>
            ) : (
              <div className="mt-4 space-y-2.5">
                {memo.verificationHashes.map((doc) => (
                  <div key={doc.id} className="rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-[12px] font-extrabold text-navy-950" title={doc.name}>
                          {doc.category}
                        </p>
                        <p className="mt-0.5 text-[10.5px] font-medium text-slate-500">{doc.period} · {doc.name}</p>
                      </div>
                      <Badge tone="emerald" dot className="shrink-0">
                        Valid
                      </Badge>
                    </div>
                    <div className="mt-2 flex items-start justify-between gap-2">
                      <p className="break-all font-mono text-[10px] leading-relaxed text-slate-500">{doc.sha256}</p>
                      <CopyButton text={doc.sha256} compact className="shrink-0" />
                    </div>
                  </div>
                ))}
              </div>
            )}

            <p className="mt-3.5 flex items-start gap-1.5 text-[10.5px] leading-relaxed text-slate-400">
              <Zap className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              Recompute SHA-256 over the original file bytes (or sandbox payload) to verify integrity. Fingerprints prove integrity, not truth of the underlying figures.
            </p>
          </section>

          <div className="rounded-2xl border border-amber-200 bg-amber-50/70 px-4 py-3.5 text-[11.5px] leading-relaxed text-amber-950">
            <p className="flex items-center gap-1.5 font-extrabold">
              <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
              Important
            </p>
            <p className="mt-1">
              This memo is decision support generated from consented data. It is not a sanction letter, valuation or tax opinion. Complete independent bureau, financial and legal verification before approving credit.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}

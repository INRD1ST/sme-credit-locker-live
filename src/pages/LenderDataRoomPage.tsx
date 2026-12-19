import { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Eye,
  FileText,
  Landmark,
  Lock,
  ShieldCheck,
  Sparkles,
  Unlock,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { buildLenderMemo, filterDocumentsByScopes, getLenderAccess } from '../lib/access';
import { SOURCE_LABELS, getLender, getScope } from '../data/catalog';
import {
  formatDate,
  formatDateTime,
  formatExpiryRemaining,
  formatLakhs,
  formatPct,
  formatRatioPlain,
  relativeTime,
  shortHash,
} from '../lib/format';
import type { VaultDocument } from '../types';
import { CashflowChart } from '../components/CashflowChart';
import { DocumentDetailModal } from '../components/DocumentDetailModal';
import { LenderAccessDenied } from '../components/LenderAccessDenied';
import { Badge, Button, CopyButton, EmptyState, InfoHint, cn } from '../components/ui';

export function LenderDataRoomPage() {
  const { state, profile, analytics, now, navigate } = useApp();
  const [selectedDoc, setSelectedDoc] = useState<VaultDocument | null>(null);

  const lender = getLender(state.activeLenderId);
  const access = getLenderAccess(profile, state.activeLenderId, now);

  if (!access.hasAccess) {
    return <LenderAccessDenied />;
  }

  const memo = buildLenderMemo(profile, analytics, access, now);
  const sharedDocs = filterDocumentsByScopes(profile.docs, access.scopes).sort(
    (a, b) => new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime(),
  );
  const activeConsent = access.latestActive;
  const hasAa = access.scopes.includes('aa');
  const hasGst = access.scopes.includes('gst');
  const hasFinancials = access.scopes.includes('financials');
  const m = memo.metrics;

  const aaMetricCards = m
    ? [
        {
          label: 'Monthly Average Balance',
          value: formatLakhs(m.mab),
          subtext:
            m.monthlyDebtService > 0
              ? `${formatRatioPlain(m.mab / m.monthlyDebtService)} cover of ${formatLakhs(m.monthlyDebtService)} monthly debt service`
              : 'Across linked bank accounts · no debt service',
          tone: (m.monthlyDebtService === 0 || m.mab >= 2 * m.monthlyDebtService
            ? 'emerald'
            : m.mab >= m.monthlyDebtService
              ? 'amber'
              : 'red') as 'emerald' | 'amber' | 'red',
        },
        {
          label: 'Debt Service Coverage',
          value: m.dscr >= 90 ? 'Nil debt' : `${formatRatioPlain(m.dscr)}`,
          subtext: `EBITDA vs ${formatLakhs(m.annualDebtService)} annual debt service`,
          tone: m.dscr >= 1.5 ? ('emerald' as const) : m.dscr >= 1.1 ? ('amber' as const) : ('red' as const),
        },
        {
          label: 'Current Ratio',
          value: m.currentRatio >= 90 ? 'Nil CL' : `${formatRatioPlain(m.currentRatio)}`,
          subtext: 'Current assets ÷ current liabilities',
          tone: m.currentRatio >= 1.5 ? ('emerald' as const) : m.currentRatio >= 1.2 ? ('amber' as const) : ('red' as const),
        },
        {
          label: 'Debt-to-Equity',
          value: m.debtToEquity >= 90 ? 'Negative NW' : `${formatRatioPlain(m.debtToEquity)}`,
          subtext: 'Total debt ÷ tangible net worth',
          tone: m.debtToEquity <= 1.5 ? ('emerald' as const) : m.debtToEquity <= 2.5 ? ('amber' as const) : ('red' as const),
        },
        {
          label: 'Discipline Score',
          value: `${m.disciplineScore}/100`,
          subtext: `${m.chequeBounces} cheque bounce${m.chequeBounces === 1 ? '' : 's'} · ${m.emiDelays} EMI delay${m.emiDelays === 1 ? '' : 's'} (12M)`,
          tone: m.disciplineScore === 100 ? ('emerald' as const) : m.disciplineScore >= 70 ? ('amber' as const) : ('red' as const),
        },
        {
          label: 'Residual GST vs Bank Variance',
          value: hasGst && m.gstBankVariancePct !== undefined ? formatPct(m.gstBankVariancePct) : '—',
          subtext:
            hasGst && m.gstBankVariancePct !== undefined
              ? m.gstBankVariancePct > 12
                ? 'Residual unexplained above 12% · true mismatch'
                : 'Residual within 12% · bridge-reconciled'
              : 'GST scope not shared by SME',
          tone:
            hasGst && m.gstBankVariancePct !== undefined
              ? m.gstBankVariancePct > 12
                ? ('red' as const)
                : ('emerald' as const)
              : ('slate' as const),
        },
      ]
    : [];

  return (
    <div className="space-y-5">
      {/* Access banner */}
      <section className="card overflow-hidden border-emerald-200">
        <div className="h-1 w-full bg-gradient-to-r from-emerald-500 via-emerald-400 to-sky-400" aria-hidden="true" />
        <div className="flex flex-col gap-5 p-5 sm:p-6 xl:flex-row xl:items-start xl:justify-between">
          <div className="flex min-w-0 items-start gap-3.5">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-emerald-600 text-white shadow-lg shadow-emerald-600/20">
              <ShieldCheck className="h-6 w-6" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-emerald-700">
                  Consent-verified access · {lender.name} underwriting
                </p>
                <Badge tone={access.readOnly ? 'navy' : 'amber'}>
                  {access.readOnly ? (
                    <>
                      <Lock className="h-3 w-3" aria-hidden="true" />
                      Read-only consent
                    </>
                  ) : (
                    <>
                      <Unlock className="h-3 w-3" aria-hidden="true" />
                      Download permitted
                    </>
                  )}
                </Badge>
              </div>
              <h2 className="mt-1.5 text-[22px] font-extrabold tracking-tight text-navy-950">{profile.legalName}</h2>
              <p className="mt-1 text-[12.5px] font-medium text-slate-500">
                {profile.entityType} · {profile.segment} · {profile.city}, {profile.state}
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11.5px] font-semibold text-slate-500">
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                  Consent valid until {formatDateTime(access.expiresAt ?? '')} ({formatExpiryRemaining(access.expiresAt ?? '', now)})
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <FileText className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                  {activeConsent ? `Consent ${activeConsent.id.slice(-10).toUpperCase()}` : 'Active consent'}
                </span>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {access.scopes.map((scopeId) => (
                  <span
                    key={scopeId}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2 py-1 text-[10.5px] font-bold text-emerald-800 ring-1 ring-inset ring-emerald-600/15"
                  >
                    <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                    {getScope(scopeId).label}
                  </span>
                ))}
              </div>
            </div>
          </div>

          <div className="flex shrink-0 flex-col gap-2 xl:w-64">
            <Button variant="primary" onClick={() => navigate('lender-memo')} disabled={!memo.available}>
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              Open AI Credit Memo
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
            <p className="text-center text-[10.5px] leading-relaxed text-slate-500 xl:text-left">
              {memo.available
                ? 'Memo is built only from the scopes this SME has shared.'
                : 'AA Bank Summary is not shared, so the exposure memo is unavailable.'}
            </p>
          </div>
        </div>
      </section>

      {/* Stats */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: 'Shared documents', value: String(sharedDocs.length), hint: 'Consent-covered only', icon: FileText, tone: 'bg-navy-50 text-navy-800' },
          { label: 'Scopes granted', value: `${access.scopes.length} / 5`, hint: 'Granular SME consent', icon: ShieldCheck, tone: 'bg-emerald-50 text-emerald-700' },
          {
            label: 'Credit exposure memo',
            value: memo.available ? 'Available' : 'Unavailable',
            hint: memo.available ? 'AA summary shared' : 'AA summary not shared',
            icon: Sparkles,
            tone: memo.available ? 'bg-violet-50 text-violet-700' : 'bg-slate-100 text-slate-500',
          },
          {
            label: 'Access remaining',
            value: formatExpiryRemaining(access.expiresAt ?? '', now),
            hint: access.readOnly ? 'Read-only · no downloads' : 'Download & print allowed',
            icon: Clock,
            tone: 'bg-sky-50 text-sky-700',
          },
        ].map((stat) => {
          const Icon = stat.icon;
          return (
            <div key={stat.label} className="card flex items-start gap-3 p-4">
              <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-xl', stat.tone)}>
                <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-slate-400">{stat.label}</p>
                <p className="mt-0.5 truncate text-[19px] font-extrabold leading-tight text-navy-950">{stat.value}</p>
                <p className="mt-0.5 truncate text-[11px] font-medium text-slate-500">{stat.hint}</p>
              </div>
            </div>
          );
        })}
      </div>

      {/* Shared documents */}
      <section className="card overflow-hidden">
        <div className="flex flex-col gap-2 border-b border-slate-100 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-[15px] font-extrabold tracking-tight text-navy-950">Shared documents</h3>
            <p className="mt-0.5 text-[12px] font-medium text-slate-500">
              Only documents covered by {lender.name}&apos;s active consent are loaded into this data room. Every file is SHA-256 verified.
            </p>
          </div>
          <Badge tone="emerald" dot>
            {sharedDocs.length} shared · {sharedDocs.filter((doc) => doc.verified).length} verified
          </Badge>
        </div>

        {sharedDocs.length === 0 ? (
          <EmptyState
            icon={<FileText className="h-6 w-6" aria-hidden="true" />}
            title="No documents in the consented scopes"
            description={`The SME has shared ${access.scopes.map((scopeId) => getScope(scopeId).label).join(', ')}, but no verified document is currently in the vault for those scopes.`}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] border-collapse text-left">
              <thead className="table-head">
                <tr>
                  <th className="px-5 py-3">Document</th>
                  <th className="px-4 py-3">Category &amp; period</th>
                  <th className="px-4 py-3">Source</th>
                  <th className="px-4 py-3">SHA-256 fingerprint</th>
                  <th className="px-4 py-3">Uploaded</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sharedDocs.map((doc) => (
                  <tr key={doc.id} className="transition hover:bg-slate-50/70">
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-navy-50 text-navy-800">
                          <FileText className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => setSelectedDoc(doc)}
                            className="block max-w-[260px] truncate text-left text-[12.5px] font-extrabold text-navy-950 hover:underline"
                            title={doc.name}
                          >
                            {doc.name}
                          </button>
                          <p className="mt-0.5 text-[10.5px] font-medium text-slate-500">{doc.issuer}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <Badge tone="navy">{doc.category}</Badge>
                      <p className="mt-1 text-[10.5px] font-semibold text-slate-500">{doc.period}</p>
                    </td>
                    <td className="px-4 py-3.5">
                      <Badge tone="slate">{SOURCE_LABELS[doc.source]}</Badge>
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-1">
                        <span className="hash" title={doc.sha256}>
                          {shortHash(doc.sha256, 12, 10)}
                        </span>
                        <CopyButton text={doc.sha256} compact />
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <p className="text-[12px] font-bold text-navy-950">{formatDate(doc.uploadedAt)}</p>
                      <p className="mt-0.5 text-[10.5px] font-medium text-slate-500">{relativeTime(doc.uploadedAt, now)}</p>
                    </td>
                    <td className="px-4 py-3.5">
                      <Badge tone={doc.health === 'healthy' ? 'emerald' : 'amber'} dot>
                        {doc.health === 'healthy' ? 'Verified · Healthy' : 'Verified · Review'}
                      </Badge>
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
        )}
      </section>

      {/* AA summary */}
      {hasAa && m ? (
        <>
          <section className="card p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-navy-50 text-navy-800">
                  <Landmark className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="flex items-center gap-1.5 text-[15px] font-extrabold tracking-tight text-navy-950">
                      AA Bank Summary &amp; underwriting ratios
                      <InfoHint text="Derived from the linked-account cashflow and ratios included in the AA Bank Summary scope. GST figures are shown only if the SME also shared the GST scope." />
                    </h3>
                    <Badge tone="emerald">Shared under consent</Badge>
                  </div>
                  <p className="mt-0.5 text-[12px] font-medium text-slate-500">
                    12-month banking behaviour, leverage and conduct — as consented by the SME.
                  </p>
                </div>
              </div>
              <Badge tone="amber">Sandbox AA data</Badge>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {aaMetricCards.map((card) => (
                <div key={card.label} className="rounded-2xl border border-slate-200 bg-slate-50/40 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-slate-400">{card.label}</p>
                    <Badge tone={card.tone} dot>
                      {card.tone === 'emerald' ? 'Comfortable' : card.tone === 'amber' ? 'Watch' : card.tone === 'red' ? 'Red flag' : 'Restricted'}
                    </Badge>
                  </div>
                  <p className="mt-2 text-[24px] font-extrabold leading-none tracking-tight text-navy-950">{card.value}</p>
                  <p className="mt-1.5 text-[11.5px] font-medium leading-relaxed text-slate-500">{card.subtext}</p>
                </div>
              ))}
            </div>

            {hasFinancials && m.balanceSheetRevenue !== undefined && m.ebitda !== undefined && (
              <p className="mt-3.5 rounded-xl bg-slate-50 px-3.5 py-2.5 text-[11.5px] leading-relaxed text-slate-500">
                <strong className="font-bold text-navy-950">From shared financials:</strong> book revenue {formatLakhs(m.balanceSheetRevenue)} · EBITDA {formatLakhs(m.ebitda)} · annual bank credits {formatLakhs(m.annualBankCredits)}.
                {hasGst && m.gstTurnover !== undefined ? ` GSTR-3B turnover ${formatLakhs(m.gstTurnover)} · GSTR-1 ${formatLakhs(m.gstr1Turnover ?? 0)}.` : ''}
              </p>
            )}
          </section>

          <section className="card min-w-0 p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-[15px] font-extrabold tracking-tight text-navy-950">Cashflow view — consented series only</h3>
                <p className="mt-0.5 text-[12px] font-medium text-slate-500">
                  Trailing 12 months · ₹ Lakhs · showing bank credits
                  {hasGst ? ' · GSTR-3B turnover' : ''}
                  {hasFinancials ? ' · balance sheet revenue' : ''}
                </p>
              </div>
              <Badge tone="navy">AA + consented overlays</Badge>
            </div>
            <div className="mt-4">
              <CashflowChart
                financials={profile.financials}
                now={now}
                height={310}
                showGst={hasGst}
                showBook={hasFinancials}
              />
            </div>
          </section>
        </>
      ) : (
        <section className="card flex items-start gap-3.5 border-slate-200 p-5 sm:p-6">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-slate-100 text-slate-500">
            <Lock className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h3 className="text-[15px] font-extrabold tracking-tight text-navy-950">AA Bank Summary not shared</h3>
            <p className="mt-1 max-w-3xl text-[12.5px] leading-relaxed text-slate-500">
              The SME has not included the <strong className="font-bold text-navy-950">AA Bank Summary</strong> scope in {lender.name}&apos;s consent. Bank cashflow, MAB, underwriting ratios and the AI Credit Exposure Memo are therefore unavailable. Only the shared documents listed above can be reviewed.
            </p>
          </div>
        </section>
      )}

      <p className="text-[11px] leading-relaxed text-slate-400">
        Consent-gated data room. Hidden vault documents are never loaded into this view. Access ends automatically at expiry or immediately when the SME clicks “Revoke Consent”. Every document view by {lender.name} is written to the SME&apos;s audit log.
      </p>

      <DocumentDetailModal
        doc={selectedDoc}
        onClose={() => setSelectedDoc(null)}
        lenderMode
        readOnly={access.readOnly}
      />
    </div>
  );
}

import { useEffect, useState, type ReactNode } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BadgeCheck,
  Building2,
  CheckCircle2,
  Clock,
  FileJson,
  FileSignature,
  FileText,
  Landmark,
  Loader2,
  Lock,
  Package,
  Scale,
  ShieldCheck,
  Sparkles,
  Umbrella,
  Wallet,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { BRE_OFFICER_CREDENTIALS, LENDERS, getLender } from '../data/catalog';
import {
  COVER_TYPE_DESCRIPTION,
  COVER_TYPE_SHORT,
  INSURANCE_ADDONS,
} from '../data/insurance';
import { buildBrePack, isTenLakhPlusEligible } from '../lib/bre';
import { BANK_CERTIFICATE_DEFINITIONS } from '../lib/ca';
import {
  CASH_BRIDGE_BUCKET_DEFINITIONS,
  MAX_LENDER_HAIRCUT_PCT,
  MIN_LENDER_HAIRCUT_PCT,
  RESIDUAL_MISMATCH_THRESHOLD_PCT,
  evaluateCashBridge,
} from '../lib/cashBridge';
import { evaluateInsurance, getInsuranceSummary } from '../lib/insurance';
import { CERSAI_STEPS, computeCersaiReadiness } from '../lib/registry';
import { openSignedDocument } from '../lib/supabaseStore';
import type {
  BreDecisionType,
  CersaiStepId,
  InsuranceAddon,
  InsuranceCoverType,
} from '../types';
import {
  formatDate,
  formatDateTime,
  formatExpiryRemaining,
  formatLakhs,
  formatNumberIN,
  formatPct,
  formatRatioPlain,
  shortHash,
} from '../lib/format';
import { CashflowChart } from '../components/CashflowChart';
import { AuditChainPanel } from '../components/AuditChainPanel';
import { CmaPanel } from '../components/CmaPanel';
import { InsurerPublisherPanel } from '../components/InsurerPublisherPanel';
import { LenderAccessDenied } from '../components/LenderAccessDenied';
import { OfficialRegistryLinks } from '../components/OfficialRegistryLinks';
import { RoleEmptyState } from '../components/RoleEmptyState';
import { Badge, Button, CopyButton, cn, type BadgeTone } from '../components/ui';

const BRE_DECISION_META: Record<BreDecisionType, { label: string; tone: BadgeTone }> = {
  in_principle_sanction: { label: 'In-Principle Sanction', tone: 'emerald' },
  hold: { label: 'Hold', tone: 'amber' },
  query_raised: { label: 'Bank Query', tone: 'sky' },
};

function LockedCard({ title, message, className }: { title: string; message: string; className?: string }) {
  return (
    <section className={cn('card flex items-start gap-3.5 border-slate-200 p-5', className)}>
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-500">
        <Lock className="h-[18px] w-[18px]" aria-hidden="true" />
      </span>
      <div>
        <h3 className="text-[14px] font-extrabold tracking-tight text-navy-950">{title}</h3>
        <p className="mt-1 text-[12px] leading-relaxed text-slate-500">{message}</p>
      </div>
    </section>
  );
}

function CardHeader({
  icon,
  title,
  subtitle,
  badge,
}: {
  icon: ReactNode;
  title: string;
  subtitle: string;
  badge?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-navy-50 text-navy-800">{icon}</span>
        <div>
          <h3 className="text-[14.5px] font-extrabold tracking-tight text-navy-950">{title}</h3>
          <p className="mt-0.5 text-[11.5px] font-medium leading-relaxed text-slate-500">{subtitle}</p>
        </div>
      </div>
      {badge}
    </div>
  );
}

function SmallStat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2.5">
      <p className="text-[9.5px] font-extrabold uppercase tracking-[0.1em] text-slate-400">{label}</p>
      <p className="mt-1 text-[17px] font-extrabold leading-tight tracking-tight text-navy-950">{value}</p>
      {hint && <p className="mt-0.5 text-[10px] font-medium leading-snug text-slate-500">{hint}</p>}
    </div>
  );
}

export function BrePackPage() {
  const {
    state,
    profile,
    analytics,
    now,
    role,
    appUser,
    navigate,
    updateInsuranceRequirement,
    updateCashBridge,
    recordBreDecision,
    updateCersaiReadiness,
    toast,
  } = useApp();
  const lender = getLender(state.activeLenderId);
  const pack = buildBrePack(profile, analytics, state.activeLenderId, now);
  const officer = BRE_OFFICER_CREDENTIALS[lender.id] ?? BRE_OFFICER_CREDENTIALS.hdfc;
  const bankerName = appUser.full_name || officer.officer;
  const bankerId = appUser.credential_id || officer.empId;
  const bankerOrg = appUser.org_name || lender.name;
  const insuranceEvaluation = evaluateInsurance(profile, now);
  const insuranceSummary = getInsuranceSummary(insuranceEvaluation);
  const insuranceRequirement = insuranceEvaluation.requirement;
  const insurancePolicy = insuranceEvaluation.policy;
  const insuranceScope = pack.scopes.includes('insurance');
  const bankOptions = Array.from(
    new Set([...LENDERS.map((item) => item.name), insuranceRequirement.hypothecationBankName]),
  );
  const showRecommendation = pack.scopes.includes('stock') || pack.scopes.includes('collateral');
  const cersaiReadiness = computeCersaiReadiness(profile.cersai);
  const cashBridge = evaluateCashBridge(profile);
  const indicativeExposure = pack.memo.exposure?.total ?? 0;

  const [decisionMode, setDecisionMode] = useState<BreDecisionType>('in_principle_sanction');
  const [sanctionAmount, setSanctionAmount] = useState(() =>
    indicativeExposure > 0 ? String(Math.round(indicativeExposure)) : '',
  );
  const [decisionNotes, setDecisionNotes] = useState('');
  const [querySubject, setQuerySubject] = useState('');
  const [queryDetail, setQueryDetail] = useState('');
  const [decisionBusy, setDecisionBusy] = useState(false);
  const [cersaiBusy, setCersaiBusy] = useState<CersaiStepId | null>(null);

  useEffect(() => {
    setDecisionMode('in_principle_sanction');
    setSanctionAmount(indicativeExposure > 0 ? String(Math.round(indicativeExposure)) : '');
    setDecisionNotes('');
    setQuerySubject('');
    setQueryDetail('');
    setDecisionBusy(false);
    setCersaiBusy(null);
  }, [profile.id, state.activeLenderId, indicativeExposure]);

  const selectDecisionMode = (mode: BreDecisionType) => {
    setDecisionMode(mode);
    if (mode === 'in_principle_sanction') {
      if (!sanctionAmount && indicativeExposure > 0) setSanctionAmount(String(Math.round(indicativeExposure)));
      setDecisionNotes(
        'In-principle sanction subject to satisfactory insurance with Bank Hypothecation clause, CERSAI charge creation and pre-disbursement conditions.',
      );
    } else if (mode === 'hold') {
      setDecisionNotes('Proposal put on hold pending clarification / credit committee review.');
    } else {
      setQuerySubject(`Bank query on ${profile.legalName} credit proposal`);
      setQueryDetail(
        'Please share the pending documents / clarification requested by the credit team and respond through Contact Desk.',
      );
    }
  };

  const handleRecordDecision = async () => {
    if (decisionMode === 'query_raised' && (!querySubject.trim() || !queryDetail.trim())) {
      toast('Enter both a query subject and detail before raising the bank query.', 'warning');
      return;
    }
    if (decisionMode === 'hold' && !decisionNotes.trim()) {
      toast('Add a short reason / note for putting the proposal on hold.', 'warning');
      return;
    }
    setDecisionBusy(true);
    try {
      const parsedAmount = Number(sanctionAmount);
      await recordBreDecision(profile.id, {
        decision: decisionMode,
        amountLakhs:
          decisionMode === 'in_principle_sanction' && Number.isFinite(parsedAmount) && parsedAmount > 0
            ? parsedAmount
            : undefined,
        notes: decisionMode === 'query_raised' ? queryDetail : decisionNotes,
        querySubject: decisionMode === 'query_raised' ? querySubject : undefined,
        queryDetail: decisionMode === 'query_raised' ? queryDetail : undefined,
      });
      if (decisionMode === 'query_raised') {
        setQuerySubject('');
        setQueryDetail('');
      }
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Could not record the BRE decision.', 'error');
    } finally {
      setDecisionBusy(false);
    }
  };

  const handleCersaiToggle = async (stepId: CersaiStepId, value: boolean) => {
    setCersaiBusy(stepId);
    try {
      await updateCersaiReadiness(profile.id, stepId, value);
    } finally {
      setCersaiBusy(null);
    }
  };

  const handleBridgeHaircutChange = (raw: string) => {
    const value = Number(raw);
    if (!Number.isFinite(value)) return;
    updateCashBridge(profile.id, {
      lenderHaircutPct: Math.min(MAX_LENDER_HAIRCUT_PCT, Math.max(MIN_LENDER_HAIRCUT_PCT, value)),
    });
  };

  const handleInsuranceAddonToggle = (addon: InsuranceAddon) => {
    const nextAddons = insuranceRequirement.addons.includes(addon)
      ? insuranceRequirement.addons.filter((item) => item !== addon)
      : [...insuranceRequirement.addons, addon];
    void updateInsuranceRequirement({ addons: nextAddons });
  };

  if (role === 'lender' && Object.keys(state.profiles).length === 0) {
    return (
      <RoleEmptyState
        icon={<Landmark className="h-7 w-7" aria-hidden="true" />}
        badge="BRE Underwriting Workspace"
        title="No consented SME lockers yet"
        description="PostgreSQL RLS only returns lockers where the SME has granted an active, non-expired consent to your banker email. Share the email below with your SME client so they can grant consent from their Consent Manager."
        email={appUser.email ?? ''}
        emailLabel="Your banker email — consent must be granted to this exact address"
      >
        <div className="rounded-2xl border border-slate-200 bg-slate-50/70 px-4 py-3.5 text-[11.5px] leading-relaxed text-slate-600">
          <strong className="font-bold text-navy-950">Once an SME grants consent:</strong> you can open the single-screen ₹10L+ BRE pack, download consented documents via signed URLs, set the
          bank-insisted insurance cover and cash haircut, publish insurer plans, raise bank queries, record a BRE sanction decision and verify the audit chain.
        </div>
      </RoleEmptyState>
    );
  }

  if (!pack.hasAccess) {
    return <LenderAccessDenied />;
  }

  const memo = pack.memo;
  const score = memo.score;
  const exposure = memo.exposure;
  const expiresAt = pack.access.expiresAt ?? '';
  const readOnly = pack.access.readOnly;
  const tenLakhPlus = isTenLakhPlusEligible(pack);
  const topOffer = memo.offers[0];
  const scopeSet = new Set(pack.scopes);

  const checklist: Array<{ label: string; ok: boolean; received: boolean; detail: string; icon: ReactNode }> = [
    {
      label: 'GST Returns',
      ok: scopeSet.has('gst'),
      received: Boolean(pack.gst && pack.gst.docs.length > 0),
      detail: pack.gst ? `${pack.gst.docs.length} return doc(s)` : 'Scope not consented',
      icon: <FileText className="h-4 w-4" aria-hidden="true" />,
    },
    {
      label: 'Parsed ITR .json',
      ok: scopeSet.has('itr'),
      received: Boolean(pack.itr?.summary),
      detail: pack.itr ? (pack.itr.summary ? `${pack.itr.summary.form} · AY ${pack.itr.summary.assessmentYear}` : 'ITR JSON not on file') : 'Scope not consented',
      icon: <FileJson className="h-4 w-4" aria-hidden="true" />,
    },
    {
      label: 'Balance Sheet & P&L',
      ok: scopeSet.has('financials'),
      received: Boolean(pack.financials?.doc),
      detail: pack.financials ? (pack.financials.doc ? 'Verified on file' : 'Not on file') : 'Scope not consented',
      icon: <FileText className="h-4 w-4" aria-hidden="true" />,
    },
    {
      label: 'AA Bank Cashflow',
      ok: scopeSet.has('aa'),
      received: Boolean(pack.aa),
      detail: pack.aa ? `${pack.aa.bankAccounts} linked a/c · 12M cashflow` : 'Scope not consented',
      icon: <Landmark className="h-4 w-4" aria-hidden="true" />,
    },
    {
      label: 'Offline Collateral',
      ok: scopeSet.has('collateral'),
      received: Boolean(pack.collateral && pack.collateral.docs.length > 0),
      detail: pack.collateral ? `${pack.collateral.govVerifiedCount}/${pack.collateral.docs.filter((doc) => doc.category !== 'Asset & Liability Statement').length} Gov-Verified` : 'Scope not consented',
      icon: <Building2 className="h-4 w-4" aria-hidden="true" />,
    },
    {
      label: 'CA UDIN status',
      ok: scopeSet.has('financials'),
      received: Boolean(pack.financials?.caCertification),
      detail: pack.financials ? (pack.financials.caCertification ? `UDIN ${shortHash(pack.financials.caCertification.udin, 4, 4)}` : 'Certification pending') : 'Scope not consented',
      icon: <BadgeCheck className="h-4 w-4" aria-hidden="true" />,
    },
    {
      label: 'Stock Statement & DP',
      ok: scopeSet.has('stock'),
      received: Boolean(pack.stock),
      detail: pack.stock ? `DP ${formatLakhs(pack.stock.dp.finalDrawingPower)} · ${pack.stock.dp.staleness}` : 'Scope not consented',
      icon: <Package className="h-4 w-4" aria-hidden="true" />,
    },
    {
      label: 'Insurance & Clause',
      ok: scopeSet.has('insurance'),
      received: Boolean(insurancePolicy),
      detail: scopeSet.has('insurance')
        ? insurancePolicy
          ? `${insurancePolicy.coverType} · clause ${insuranceEvaluation.clauseStatus.replace('_', ' ')}`
          : 'No active policy'
        : 'Scope not consented',
      icon: <Umbrella className="h-4 w-4" aria-hidden="true" />,
    },
  ];

  return (
    <div className="space-y-5">
      {/* Hero */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-navy-950 via-navy-900 to-[#173B66] p-5 text-white shadow-lift sm:p-6">
        <div className="hero-grid pointer-events-none absolute inset-0 opacity-60" aria-hidden="true" />
        <div className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full bg-emerald-400/10 blur-3xl" aria-hidden="true" />
        <div className="relative z-10 flex flex-col gap-5 xl:flex-row xl:items-start xl:justify-between">
          <div className="min-w-0">
            <p className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.06] px-3 py-1 text-[10px] font-extrabold uppercase tracking-[0.12em] text-emerald-200">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Single-Screen ₹10L+ BRE Underwriting Pack
            </p>
            <h2 className="mt-3 text-[24px] font-extrabold leading-tight tracking-tight sm:text-[28px]">{profile.legalName}</h2>
            <p className="mt-1.5 text-[12.5px] font-medium text-navy-100/90">
              Prepared for <strong className="font-bold text-white">{bankerOrg}</strong> · {bankerName} ({bankerId}) · {profile.entityType}, {profile.city}
            </p>
            <div className="mt-3.5 flex flex-wrap items-center gap-2">
              <span
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10.5px] font-extrabold ring-1 ring-inset',
                  tenLakhPlus ? 'bg-emerald-400/15 text-emerald-200 ring-emerald-400/25' : 'bg-amber-400/15 text-amber-200 ring-amber-400/25',
                )}
              >
                {tenLakhPlus ? <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> : <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />}
                {tenLakhPlus ? '₹10L+ BRE threshold met' : memo.available ? 'Below ₹10L BRE threshold' : 'AA summary not consented'}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.06] px-2.5 py-1 text-[10.5px] font-semibold text-navy-100">
                <Clock className="h-3 w-3" aria-hidden="true" />
                Consent valid until {formatDateTime(expiresAt)} · {formatExpiryRemaining(expiresAt, now)}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.06] px-2.5 py-1 text-[10.5px] font-semibold text-navy-100">
                {readOnly ? <Lock className="h-3 w-3" aria-hidden="true" /> : <ShieldCheck className="h-3 w-3" aria-hidden="true" />}
                {readOnly ? 'Read-only consent' : 'Download permitted'}
              </span>
              <span className="rounded-full border border-white/10 bg-white/[0.06] px-2.5 py-1 text-[10.5px] font-semibold text-navy-100">
                {pack.scopes.length} consented scope{pack.scopes.length === 1 ? '' : 's'} · {pack.sharedDocs.length} shared doc{pack.sharedDocs.length === 1 ? '' : 's'}
              </span>
            </div>
            <p className="mt-3 max-w-3xl text-[11.5px] leading-relaxed text-navy-200">
              Replaces the multi-tab <span className="font-semibold text-white">sbiloansin59minutes</span>-style ₹10L+ BRE workflow with one consent-gated screen — GST, parsed ITR JSON, Balance Sheet, AA cashflow, offline collateral, CA UDIN and stock/DP together. Zero manual logins to GST or ITR portals.
            </p>
          </div>
          <div className="flex shrink-0 flex-col gap-2 xl:w-60">
            <Button variant="emerald" onClick={() => navigate('lender-memo')} disabled={!memo.available}>
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              Open Credit Memo
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
            <Button variant="outline-light" onClick={() => navigate('lender-data-room')}>
              <FileText className="h-4 w-4" aria-hidden="true" />
              Open Data Room
            </Button>
            <p className="text-center text-[10px] leading-relaxed text-navy-300 xl:text-left">
              Access is bound to the SME&apos;s active consent. Revocation locks every BRE screen immediately.
            </p>
          </div>
        </div>
      </section>

      {/* Official registry cross-check deep links for the BRE officer */}
      <section className="card flex flex-col gap-2.5 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <div>
          <p className="text-[10px] font-extrabold uppercase tracking-[0.11em] text-slate-400">Bank BRE — official registry cross-check</p>
          <p className="mt-0.5 text-[11.5px] font-medium text-slate-500">
            State-mapped land records ({profile.state}), CERSAI charge search, GST taxpayer status and MCA records — 1 click, no API key.
          </p>
        </div>
        <OfficialRegistryLinks state={profile.state} gstin={profile.gstin} cin={profile.cin} compact className="shrink-0" />
      </section>

      {/* Zero-login data assembly checklist */}
      <section className="card p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-[14px] font-extrabold tracking-tight text-navy-950">Zero-login data assembly</h3>
            <p className="mt-0.5 text-[11.5px] font-medium text-slate-500">Each source is pulled from the SME&apos;s consent-approved vault — no separate portal logins or uploads.</p>
          </div>
          <Badge tone="emerald">
            <ShieldCheck className="h-3 w-3" aria-hidden="true" />
            Consent-scoped only
          </Badge>
        </div>
        <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4 2xl:grid-cols-8">
          {checklist.map((item) => (
            <div
              key={item.label}
              className={cn(
                'rounded-2xl border px-3 py-2.5',
                !item.ok
                  ? 'border-slate-200 bg-slate-50/70'
                  : item.received
                    ? 'border-emerald-200 bg-emerald-50/60'
                    : 'border-amber-200 bg-amber-50/60',
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={cn(
                    'flex h-7 w-7 items-center justify-center rounded-lg',
                    !item.ok
                      ? 'bg-white text-slate-400'
                      : item.received
                        ? 'bg-emerald-600 text-white'
                        : 'bg-amber-500 text-white',
                  )}
                >
                  {item.ok ? item.icon : <Lock className="h-3.5 w-3.5" aria-hidden="true" />}
                </span>
                {item.ok ? (
                  item.received ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                  ) : (
                    <AlertTriangle className="h-4 w-4 text-amber-600" aria-hidden="true" />
                  )
                ) : null}
              </div>
              <p className="mt-2 text-[11.5px] font-extrabold text-navy-950">{item.label}</p>
              <p className="mt-0.5 text-[10px] font-medium leading-snug text-slate-500">{item.detail}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Summary metrics */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {[
          {
            label: 'Readiness score',
            value: memo.available && score ? `${score.total}/100` : 'Locked',
            hint: memo.available && score ? `${score.band} · Grade ${score.grade}` : 'AA summary not consented',
            icon: Wallet,
            tone: memo.available ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500',
          },
          {
            label: 'Indicative exposure',
            value: memo.available && exposure ? formatLakhs(exposure.total) : 'Locked',
            hint: memo.available ? 'Across 3 facilities' : 'AA summary not consented',
            icon: Landmark,
            tone: memo.available ? 'bg-navy-50 text-navy-800' : 'bg-slate-100 text-slate-500',
          },
          {
            label: 'Final drawing power',
            value: pack.stock ? formatLakhs(pack.stock.dp.finalDrawingPower) : 'Locked',
            hint: pack.stock ? `Stock ${formatLakhs(pack.stock.dp.stockDrawingPower)} + receivables ${formatLakhs(pack.stock.dp.eligibleReceivablesAfterMargin)}` : 'Stock scope not consented',
            icon: Package,
            tone: pack.stock ? 'bg-violet-50 text-violet-700' : 'bg-slate-100 text-slate-500',
          },
          {
            label: 'CA UDIN status',
            value: pack.financials ? (pack.financials.caCertification ? 'Certified' : 'Pending') : 'Locked',
            hint: pack.financials
              ? pack.financials.caCertification
                ? `UDIN ${pack.financials.caCertification.udin}`
                : 'CA certification not attached'
              : 'Financials scope not consented',
            icon: BadgeCheck,
            tone: pack.financials ? (pack.financials.caCertification ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700') : 'bg-slate-100 text-slate-500',
          },
          {
            label: 'Gov-verified collateral',
            value: pack.collateral ? `${pack.collateral.govVerifiedCount}/${Math.max(1, pack.collateral.docs.filter((doc) => doc.category !== 'Asset & Liability Statement').length)}` : 'Locked',
            hint: pack.collateral
              ? pack.collateral.pendingRegistryCount > 0
                ? `${pack.collateral.pendingRegistryCount} pending registry stamp(s)`
                : 'All registry records stamped'
              : 'Collateral scope not consented',
            icon: ShieldCheck,
            tone: pack.collateral ? (pack.collateral.pendingRegistryCount === 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700') : 'bg-slate-100 text-slate-500',
          },
        ].map((stat) => {
          const Icon = stat.icon;
          return (
            <div key={stat.label} className="card flex items-start gap-3 p-4">
              <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-xl', stat.tone)}>
                <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-[9.5px] font-extrabold uppercase tracking-[0.1em] text-slate-400">{stat.label}</p>
                <p className="mt-0.5 truncate text-[19px] font-extrabold leading-tight text-navy-950">{stat.value}</p>
                <p className="mt-0.5 line-clamp-2 text-[10.5px] font-medium leading-snug text-slate-500" title={stat.hint}>
                  {stat.hint}
                </p>
              </div>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Left main column */}
        <div className="space-y-4 xl:col-span-8">
          {/* GST / ITR / BS trio */}
          <div className="grid gap-4 lg:grid-cols-3">
            {/* GST */}
            {pack.gst ? (
              <section className="card flex flex-col p-4">
                <CardHeader
                  icon={<FileText className="h-[18px] w-[18px]" aria-hidden="true" />}
                  title="GST Returns"
                  subtitle="Consent-approved GSTR-1 & GSTR-3B"
                  badge={<Badge tone={pack.gst.bankVariancePct > 12 ? 'red' : 'emerald'}>{pack.gst.bankVariancePct > 12 ? 'Variance flag' : 'Aligned'}</Badge>}
                />
                <div className="mt-3.5 grid grid-cols-2 gap-2.5">
                  <SmallStat label="GSTR-3B turnover" value={formatLakhs(pack.gst.gstr3bTurnover)} />
                  <SmallStat label="GSTR-1 turnover" value={formatLakhs(pack.gst.gstr1Turnover)} />
                  <SmallStat label="Residual GST–bank variance" value={formatPct(pack.gst.bankVariancePct)} hint="After non-bank bridge · 12% true-mismatch tolerance" />
                  <SmallStat label="GSTR-1 vs 3B" value={formatPct(pack.gst.gstr1Vs3bPct)} hint="5% tolerance" />
                </div>
                <div className="mt-3 flex-1 space-y-1.5">
                  {pack.gst.docs.map((doc) => (
                    <div key={doc.id} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5">
                      <span className="truncate text-[10.5px] font-bold text-navy-950">{doc.category} · {doc.period}</span>
                      <span className="flex shrink-0 items-center gap-1 font-mono text-[9.5px] text-slate-500">
                        <CheckCircle2 className="h-3 w-3 text-emerald-600" aria-hidden="true" />
                        {shortHash(doc.sha256, 6, 4)}
                      </span>
                    </div>
                  ))}
                  {pack.gst.docs.length === 0 && <p className="text-[11px] text-amber-700">GST scope consented, but no return documents are on file.</p>}
                </div>
              </section>
            ) : (
              <LockedCard title="GST Returns" message="GST scope not consented by the SME — turnover, variance and returns are hidden." className="flex-col" />
            )}

            {/* ITR JSON */}
            {pack.itr ? (
              <section className="card flex flex-col p-4">
                <CardHeader
                  icon={<FileJson className="h-[18px] w-[18px]" aria-hidden="true" />}
                  title="Parsed ITR .json"
                  subtitle="Auto-parsed, no ITR portal login"
                  badge={<Badge tone={pack.itr.summary ? 'emerald' : 'amber'}>{pack.itr.summary ? 'Parsed' : 'Missing'}</Badge>}
                />
                {pack.itr.summary ? (
                  <>
                    <div className="mt-3.5 grid grid-cols-2 gap-2.5">
                      <SmallStat label="Gross turnover" value={formatLakhs(pack.itr.summary.grossTurnover)} />
                      <SmallStat label="Net profit" value={formatLakhs(pack.itr.summary.netProfit)} />
                      <SmallStat label="Tax paid" value={formatLakhs(pack.itr.summary.taxPaid)} />
                      <SmallStat label="Assessment year" value={`AY ${pack.itr.summary.assessmentYear}`} hint={pack.itr.summary.form} />
                    </div>
                    <div className="mt-3 flex-1 rounded-xl bg-slate-50 px-3 py-2.5">
                      <p className="text-[9.5px] font-extrabold uppercase tracking-[0.1em] text-slate-400">PAN · file · SHA-256</p>
                      <p className="mt-1 font-mono text-[11.5px] font-bold text-navy-950">{pack.itr.summary.pan}</p>
                      <p className="mt-0.5 truncate text-[10.5px] font-medium text-slate-500">{pack.itr.summary.fileName}</p>
                      <p className="mt-1 flex items-center gap-1 font-mono text-[10px] text-slate-500">
                        <CheckCircle2 className="h-3 w-3 text-emerald-600" aria-hidden="true" />
                        {shortHash(pack.itr.summary.sha256, 12, 8)}
                      </p>
                    </div>
                  </>
                ) : (
                  <div className="mt-3.5 flex-1 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-3 text-[11.5px] leading-relaxed text-amber-900">
                    ITR scope is consented, but no parsed ITR .json is on file yet. Ask the SME to upload it in Document Locker.
                  </div>
                )}
              </section>
            ) : (
              <LockedCard title="Parsed ITR .json" message="ITR scope not consented by the SME — gross turnover, net profit, tax paid and PAN are hidden." className="flex-col" />
            )}

            {/* Balance Sheet + CA UDIN */}
            {pack.financials ? (
              <section className="card flex flex-col p-4">
                <CardHeader
                  icon={<Building2 className="h-[18px] w-[18px]" aria-hidden="true" />}
                  title="Financials & CA UDIN"
                  subtitle="Audited Balance Sheet & P&L"
                  badge={
                    <Badge tone={pack.financials.caCertification ? 'emerald' : 'amber'}>
                      {pack.financials.caCertification ? 'CA-Certified' : 'UDIN pending'}
                    </Badge>
                  }
                />
                <div className="mt-3.5 grid grid-cols-2 gap-2.5">
                  <SmallStat label="Book revenue" value={formatLakhs(pack.financials.bookRevenue)} />
                  <SmallStat label="EBITDA" value={formatLakhs(pack.financials.ebitda)} />
                  <SmallStat label="Net worth" value={formatLakhs(pack.financials.netWorth)} />
                  <SmallStat label="A&L net worth" value={pack.collateral ? formatLakhs(pack.collateral.assetLiability.netWorth) : 'Locked'} hint={pack.collateral ? 'From A&L scope' : 'Collateral scope not consented'} />
                </div>
                <div className="mt-3 flex-1 rounded-xl bg-slate-50 px-3 py-2.5">
                  {pack.financials.caCertification ? (
                    <>
                      <p className="flex items-center gap-1.5 text-[9.5px] font-extrabold uppercase tracking-[0.1em] text-emerald-700">
                        <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
                        UDIN {pack.financials.caCertification.udin}
                      </p>
                      <p className="mt-1 text-[10.5px] font-semibold text-navy-950">
                        {pack.financials.caCertification.caName} · {pack.financials.caCertification.financialYear}
                      </p>
                      <p className="mt-1 break-all font-mono text-[9.5px] leading-relaxed text-slate-500">{shortHash(pack.financials.caCertification.stampHash, 24, 12)}</p>
                    </>
                  ) : (
                    <p className="text-[11px] leading-relaxed text-amber-800">
                      Financials scope consented, but CA certification is pending. The CA can certify and attach UDIN in the CA Workbench.
                    </p>
                  )}
                </div>
              </section>
            ) : (
              <LockedCard title="Financials & CA UDIN" message="Financials scope not consented by the SME — Balance Sheet figures and CA UDIN status are hidden." className="flex-col" />
            )}
          </div>

          {/* CA Bank Certificates & CMA Desk — synced live from CA Workbench */}
          {pack.financials ? (
            <section className="card p-5">
              <CardHeader
                icon={<FileSignature className="h-[18px] w-[18px]" aria-hidden="true" />}
                title="CA Bank Certificates & CMA"
                subtitle="Audited BS & P&L, Net Worth, Turnover and CMA / End-Use certificates — each with its own simulated UDIN, synced live from the CA Workbench"
                badge={
                  <Badge tone={profile.caBankCertificates.length === BANK_CERTIFICATE_DEFINITIONS.length ? 'emerald' : 'amber'}>
                    {profile.caBankCertificates.length} of {BANK_CERTIFICATE_DEFINITIONS.length} certified
                  </Badge>
                }
              />
              <div className="mt-4 grid gap-3 md:grid-cols-2">
                {BANK_CERTIFICATE_DEFINITIONS.map((definition) => {
                  const certificate = profile.caBankCertificates.find((item) => item.type === definition.type);
                  return (
                    <article
                      key={definition.type}
                      className={cn(
                        'rounded-2xl border p-3.5',
                        certificate ? 'border-emerald-200 bg-emerald-50/50' : 'border-slate-200 bg-slate-50/50',
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-[12px] font-extrabold leading-snug text-navy-950">{definition.label}</p>
                        <Badge tone={certificate ? 'emerald' : 'amber'} className="shrink-0">
                          {certificate ? 'Certified' : 'Pending'}
                        </Badge>
                      </div>
                      {certificate ? (
                        <>
                          <p className="mt-2 break-all font-mono text-[11px] font-extrabold tracking-[0.03em] text-emerald-900">
                            UDIN {certificate.udin}
                          </p>
                          <p className="mt-0.5 text-[10px] font-semibold text-slate-500">
                            {certificate.caName} · {certificate.financialYear} · {formatDate(certificate.certifiedAt)}
                          </p>
                          <div className="mt-2.5 grid grid-cols-2 gap-2">
                            {certificate.figures.map((figure) => (
                              <div key={figure.label} className="rounded-lg bg-white px-2.5 py-2 ring-1 ring-slate-200/80">
                                <p className="text-[8.5px] font-extrabold uppercase tracking-[0.08em] text-slate-400">{figure.label}</p>
                                <p className="mt-0.5 text-[11px] font-extrabold text-navy-950">{figure.value}</p>
                              </div>
                            ))}
                          </div>
                          <div className="mt-2 flex items-center justify-between gap-2 rounded-lg bg-white px-2.5 py-1.5 ring-1 ring-slate-200/80">
                            <span className="truncate font-mono text-[9.5px] text-slate-500">Stamp {shortHash(certificate.stampHash, 18, 10)}</span>
                            <CopyButton text={certificate.stampHash} compact />
                          </div>
                        </>
                      ) : (
                        <p className="mt-2 text-[11px] leading-relaxed text-slate-500">
                          Not yet certified. The CA can certify and attach a separate UDIN in the CA Workbench — it will appear here automatically.
                        </p>
                      )}
                    </article>
                  );
                })}
              </div>
            </section>
          ) : (
            <LockedCard
              title="CA Bank Certificates & CMA"
              message="Financials scope not consented by the SME — certified Balance Sheet, Net Worth, Turnover and CMA certificates are hidden."
            />
          )}

          {/* AA cashflow */}
          {pack.aa && pack.memo.available && pack.memo.metrics ? (
            <section className="card min-w-0 p-5">
              <CardHeader
                icon={<Landmark className="h-[18px] w-[18px]" aria-hidden="true" />}
                title="AA Bank Cashflow & underwriting ratios"
                subtitle="12-month linked-account cashflow, MAB, DSCR, leverage and conduct — consented AA summary"
                badge={<Badge tone="amber">Sandbox AA data</Badge>}
              />
              <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-6">
                <SmallStat label="MAB" value={formatLakhs(pack.aa.mab)} hint={`${pack.aa.bankAccounts} linked a/c`} />
                <SmallStat label="Bank credits (12M)" value={formatLakhs(pack.aa.annualBankCredits)} />
                <SmallStat label="DSCR" value={pack.aa.dscr >= 90 ? 'Nil debt' : `${formatRatioPlain(pack.aa.dscr)}`} hint="Comfort ≥ 1.50×" />
                <SmallStat label="Current ratio" value={pack.aa.currentRatio >= 90 ? 'Nil CL' : `${formatRatioPlain(pack.aa.currentRatio)}`} hint="Comfort ≥ 1.33×" />
                <SmallStat label="Debt-to-equity" value={pack.aa.debtToEquity >= 90 ? 'Neg. NW' : `${formatRatioPlain(pack.aa.debtToEquity)}`} hint="Comfort ≤ 1.5×" />
                <SmallStat label="Discipline score" value={`${pack.aa.disciplineScore}/100`} hint={`${pack.aa.chequeBounces} cheque bounce${pack.aa.chequeBounces === 1 ? '' : 's'} · ${pack.aa.emiDelays} EMI delay${pack.aa.emiDelays === 1 ? '' : 's'}`} />
              </div>
              {pack.aa.gstBankVariancePct !== undefined && (
                <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] font-semibold text-slate-500">
                  <span>GST vs bank variance</span>
                  <Badge tone={pack.aa.gstBankVarianceFlag ? 'red' : 'emerald'}>{formatPct(pack.aa.gstBankVariancePct)}</Badge>
                  <span>· GSTR-3B overlay is shown because the GST scope is active.</span>
                </div>
              )}
              <div className="mt-4">
                <CashflowChart
                  financials={profile.financials}
                  now={now}
                  height={250}
                  showGst={scopeSet.has('gst')}
                  showBook={scopeSet.has('financials')}
                />
              </div>
            </section>
          ) : (
            <LockedCard
              title="AA Bank Cashflow & underwriting ratios"
              message="The AA Bank Summary scope is not included in the active consent. Bank cashflow, MAB, ratios, score, exposure and matched offers are unavailable in this BRE pack."
            />
          )}

          {/* Cash & Non-Bank Reconciliation Bridge */}
          {pack.aa ? (
            <section className="card overflow-hidden border-emerald-200">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 bg-gradient-to-r from-emerald-50/50 via-white to-white px-5 py-4">
                <div className="flex items-start gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                    <Wallet className="h-[18px] w-[18px]" aria-hidden="true" />
                  </span>
                  <div>
                    <h3 className="text-[14.5px] font-extrabold tracking-tight text-navy-950">
                      Cash &amp; Non-Bank Reconciliation Bridge
                    </h3>
                    <p className="mt-0.5 text-[11.5px] font-medium leading-relaxed text-slate-500">
                      AA Bank Credits + Explained Non-Bank Bridge + Unexplained Variance + Cash Compliance Status
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={cashBridge.trueMismatchFlag ? 'red' : 'emerald'} dot className="shrink-0">
                    {cashBridge.trueMismatchFlag
                      ? `Residual true mismatch · ${formatPct(cashBridge.residualUnexplainedPct)}`
                      : 'Bridge reconciled'}
                  </Badge>
                  <Badge tone={cashBridge.caAttested ? 'emerald' : 'amber'} dot className="shrink-0">
                    {cashBridge.caAttested ? 'Cash Book CA-attested' : 'Cash Book not attested'}
                  </Badge>
                  {cashBridge.compliance.flags.length > 0 && (
                    <Badge tone="red" dot className="shrink-0">
                      {cashBridge.compliance.flags.length} cash breach{cashBridge.compliance.flags.length === 1 ? '' : 'es'}
                    </Badge>
                  )}
                </div>
              </div>

              <div className="grid gap-5 p-5 lg:grid-cols-12">
                <div className="space-y-3 lg:col-span-7">
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    <SmallStat
                      label="AA Bank Credits · 100%"
                      value={formatLakhs(cashBridge.annualBankCreditsLakhs)}
                      hint="Linked bank accounts"
                    />
                    <SmallStat
                      label="Explained Non-Bank Bridge"
                      value={formatLakhs(cashBridge.explainedBridgeLakhs)}
                      hint={`${formatPct(cashBridge.bridgeCoveragePct)} of raw gap`}
                    />
                    <SmallStat
                      label="Unexplained Variance"
                      value={formatLakhs(cashBridge.residualUnexplainedLakhs)}
                      hint={`${formatPct(cashBridge.residualUnexplainedPct)} residual · threshold ${RESIDUAL_MISMATCH_THRESHOLD_PCT}%`}
                    />
                    <SmallStat
                      label="Underwriting Turnover"
                      value={formatLakhs(cashBridge.conservativeTurnoverLakhs)}
                      hint={`Effective bank ${formatLakhs(cashBridge.effectiveBankCreditsLakhs)}`}
                    />
                  </div>

                  <div className="rounded-2xl border border-slate-200 bg-white p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-slate-400">
                        Raw GST vs Bank gap waterfall
                      </p>
                      <span className="text-[10px] font-semibold text-slate-400">
                        Bank {formatLakhs(cashBridge.annualBankCreditsLakhs)} vs GSTR-3B {formatLakhs(cashBridge.gstTurnoverLakhs)}
                      </span>
                    </div>
                    <div className="mt-3 space-y-2.5">
                      <div>
                        <div className="mb-1 flex justify-between text-[10.5px] font-bold text-slate-600">
                          <span>Raw GST vs Bank Gap</span>
                          <span className="font-mono text-navy-950">{formatLakhs(cashBridge.rawGapLakhs)} ({formatPct(cashBridge.rawGapPct)})</span>
                        </div>
                        <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                          <div className="h-full rounded-full bg-slate-400" style={{ width: cashBridge.rawGapLakhs > 0 ? '100%' : '0%' }} />
                        </div>
                      </div>
                      <div>
                        <div className="mb-1 flex justify-between text-[10.5px] font-bold text-slate-600">
                          <span>Explained Non-Bank Bridge</span>
                          <span className="font-mono text-emerald-800">{formatLakhs(cashBridge.explainedBridgeLakhs)}</span>
                        </div>
                        <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                          {cashBridge.explainedBridgeLakhs > 0 && (
                            <div
                              className="flex h-full overflow-hidden rounded-full"
                              style={{ width: `${Math.min(100, cashBridge.rawGapLakhs > 0 ? (cashBridge.explainedBridgeLakhs / cashBridge.rawGapLakhs) * 100 : 100)}%` }}
                            >
                              {CASH_BRIDGE_BUCKET_DEFINITIONS.map((definition) => {
                                const value = cashBridge.buckets[definition.key];
                                if (value <= 0) return null;
                                return (
                                  <div
                                    key={definition.key}
                                    title={`${definition.shortLabel}: ${formatLakhs(value)}`}
                                    style={{
                                      width: `${(value / cashBridge.explainedBridgeLakhs) * 100}%`,
                                      backgroundColor: definition.color,
                                    }}
                                    className="h-full"
                                  />
                                );
                              })}
                            </div>
                          )}
                        </div>
                      </div>
                      <div>
                        <div className="mb-1 flex justify-between text-[10.5px] font-bold text-slate-600">
                          <span>Residual Unexplained Variance</span>
                          <span className={cn('font-mono', cashBridge.trueMismatchFlag ? 'text-red-700' : 'text-emerald-700')}>
                            {formatLakhs(cashBridge.residualUnexplainedLakhs)} ({formatPct(cashBridge.residualUnexplainedPct)})
                          </span>
                        </div>
                        <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                          <div
                            className={cn('h-full rounded-full', cashBridge.trueMismatchFlag ? 'bg-red-500' : 'bg-emerald-500')}
                            style={{ width: `${Math.min(100, cashBridge.rawGapLakhs > 0 ? (cashBridge.residualUnexplainedLakhs / cashBridge.rawGapLakhs) * 100 : 0)}%` }}
                          />
                        </div>
                      </div>
                    </div>
                    <div className="mt-3 grid gap-2 sm:grid-cols-2">
                      {CASH_BRIDGE_BUCKET_DEFINITIONS.map((definition) => (
                        <div key={definition.key} className="flex items-start justify-between gap-2 rounded-xl bg-slate-50/80 px-3 py-2">
                          <div className="flex min-w-0 items-start gap-2">
                            <span className="mt-1 h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: definition.color }} />
                            <span className="text-[10.5px] font-semibold leading-snug text-slate-600">{definition.shortLabel}</span>
                          </div>
                          <span className="shrink-0 font-mono text-[11px] font-extrabold text-navy-950">
                            {formatLakhs(cashBridge.buckets[definition.key])}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Cash compliance status */}
                  {cashBridge.compliance.flags.length > 0 ? (
                    <div className="rounded-2xl border border-red-200 bg-red-50/70 p-4" role="alert">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="flex items-center gap-1.5 text-[11.5px] font-extrabold text-red-900">
                          <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                          Cash Compliance Status — {cashBridge.compliance.flags.length} statutory breach{cashBridge.compliance.flags.length === 1 ? '' : 'es'}
                        </p>
                        <Badge tone="red">₹{formatNumberIN(cashBridge.compliance.penaltyExposureRupees, 0)} exposure</Badge>
                      </div>
                      <div className="mt-2 space-y-2">
                        {cashBridge.compliance.flags.slice(0, 4).map((flag, index) => (
                          <div key={`${flag.entryId}-${index}`} className="rounded-xl bg-white/85 px-3 py-2 ring-1 ring-red-200/70">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="text-[10.5px] font-extrabold text-red-950">{flag.title}</p>
                              <Badge tone="red">{flag.consequence}</Badge>
                            </div>
                            <p className="mt-1 text-[10px] leading-relaxed text-red-900/90">{flag.detail}</p>
                            <p className="mt-1 text-[9px] font-bold uppercase tracking-[0.08em] text-red-700/70">{flag.section} · {flag.legacySection}</p>
                          </div>
                        ))}
                        {cashBridge.compliance.flags.length > 4 && (
                          <p className="text-[10px] font-semibold text-red-800">+{cashBridge.compliance.flags.length - 4} more breaches in the SME Cash Compliance Ledger.</p>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-start gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50/60 px-4 py-3">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                      <div>
                        <p className="text-[11.5px] font-extrabold text-emerald-900">Cash Compliance Status — clear</p>
                        <p className="mt-0.5 text-[10.5px] leading-relaxed text-emerald-800/80">
                          No active Sec 186 (old 269ST), Sec 36(4)/36(6) (old 40A(3)) or Sec 185/188 (old 269SS/269T) breach logged in the SME&apos;s Cash Compliance Ledger.
                        </p>
                      </div>
                    </div>
                  )}
                </div>

                {/* Haircut / underwriting weight */}
                <div className="space-y-3 lg:col-span-5">
                  <div className="rounded-2xl border border-navy-100 bg-navy-50/40 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-navy-700">Conservative underwriting weight</p>
                        <p className="mt-0.5 text-[12.5px] font-extrabold text-navy-950">Lender haircut on Cash Book turnover</p>
                      </div>
                      <Badge tone={cashBridge.caAttested ? 'emerald' : 'amber'} dot className="shrink-0">
                        {cashBridge.caAttested ? 'CA-attested' : 'Not attested'}
                      </Badge>
                    </div>
                    <div className="mt-3 space-y-2 rounded-xl bg-white px-3.5 py-3 ring-1 ring-slate-200/80">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-medium text-slate-600">AA Linked Bank Credits — 100% weight</span>
                        <span className="font-mono font-extrabold text-navy-950">{formatLakhs(cashBridge.annualBankCreditsLakhs)}</span>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-medium text-slate-600">Cash Book Sales bucket</span>
                        <span className="font-mono font-extrabold text-navy-950">{formatLakhs(cashBridge.buckets.cashBookSales)}</span>
                      </div>
                      <div className="border-t border-slate-100 pt-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10.5px] font-bold text-slate-700">Lender haircut / weight (0–50%)</span>
                          <span className="font-mono text-[12.5px] font-extrabold text-navy-950">{formatNumberIN(cashBridge.lenderHaircutPct, 0)}%</span>
                        </div>
                        <input
                          type="range"
                          min={MIN_LENDER_HAIRCUT_PCT}
                          max={MAX_LENDER_HAIRCUT_PCT}
                          step={5}
                          value={cashBridge.lenderHaircutPct}
                          onChange={(event) => handleBridgeHaircutChange(event.target.value)}
                          aria-label="Bank lender haircut on Cash Book turnover"
                          className="mt-1.5 w-full accent-emerald-600"
                        />
                        <div className="flex justify-between text-[9px] font-bold text-slate-400">
                          <span>0%</span>
                          <span>25% default</span>
                          <span>50%</span>
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-2 text-[11px]">
                        <span className="font-medium text-slate-600">Accepted cash ({formatNumberIN(100 - cashBridge.lenderHaircutPct, 0)}% weight)</span>
                        <span className="font-mono font-extrabold text-emerald-700">{formatLakhs(cashBridge.acceptedCashTurnoverLakhs)}</span>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-medium text-slate-600">Cash excluded from underwriting</span>
                        <span className="font-mono font-extrabold text-amber-700">{formatLakhs(cashBridge.unacceptedCashTurnoverLakhs)}</span>
                      </div>
                      <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-2 text-[11px]">
                        <span className="font-bold text-navy-950">Underwriting-adjusted variance</span>
                        <span className={cn('font-mono font-extrabold', cashBridge.underwritingVariancePct > RESIDUAL_MISMATCH_THRESHOLD_PCT ? 'text-red-700' : 'text-emerald-700')}>
                          {formatPct(cashBridge.underwritingVariancePct)}
                        </span>
                      </div>
                    </div>
                    <p className={cn('mt-2.5 rounded-xl px-3 py-2 text-[10px] leading-relaxed', cashBridge.caAttested ? 'bg-emerald-50 text-emerald-900' : 'bg-amber-50 text-amber-950')}>
                      {cashBridge.caAttested
                        ? `Cash Book attested by ${cashBridge.caAttestedBy ?? profile.ca.name}${cashBridge.caAttestedAt ? ` on ${formatDate(cashBridge.caAttestedAt)}` : ''}. Cash turnover is included at ${formatNumberIN(100 - cashBridge.lenderHaircutPct, 0)}% weight; AA bank credits remain at 100%.`
                        : 'Cash Book is not CA-attested yet — cash turnover is excluded (0% weight). Ask the SME / CA to complete “Verify & Attest Cash Book” in the CA Workbench. The haircut applies once attested.'}
                    </p>
                    {cashBridge.cashBookFile && (
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-2.5 py-2">
                        <p className="text-[9.5px] font-medium leading-relaxed text-slate-500">
                          Cash Book evidence: {cashBridge.cashBookFile.name} · SHA-256{' '}
                          <span className="font-mono">{shortHash(cashBridge.cashBookFile.sha256, 14, 8)}</span>
                        </p>
                        {cashBridge.cashBookFile.storagePath && (
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => {
                              void openSignedDocument(cashBridge.cashBookFile?.storagePath ?? '').catch((error) => {
                                toast(error instanceof Error ? error.message : 'Could not open the signed file link.', 'error');
                              });
                            }}
                          >
                            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                            View / Download File
                          </Button>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 text-[10.5px] leading-relaxed text-slate-500">
                    <strong className="font-bold text-navy-950">Underwriting treatment:</strong> AA linked bank credits are always taken at 100%. Cash Book turnover is accepted only when CA-attested, and then at (100 − lender haircut)% weight. The resulting turnover feeds the readiness score and eligible exposure in this pack.
                  </div>
                </div>
              </div>
            </section>
          ) : (
            <LockedCard
              title="Cash & Non-Bank Reconciliation Bridge"
              message="AA Bank Summary scope is not consented by the SME — AA bank credits, the non-bank bridge, unexplained variance and cash compliance status are hidden."
            />
          )}

          {/* Offline collateral & A&L */}
          {pack.collateral ? (
            <section className="card p-5">
              <CardHeader
                icon={<Building2 className="h-[18px] w-[18px]" aria-hidden="true" />}
                title="Offline collateral, registry status & A&L net worth"
                subtitle="Physical records that are not available on online portals — hashed in the SME vault"
                badge={
                  <Badge tone={pack.collateral.pendingRegistryCount > 0 ? 'amber' : 'emerald'}>
                    {pack.collateral.govVerifiedCount} Gov-Verified · {pack.collateral.pendingRegistryCount} pending
                  </Badge>
                }
              />
              <div className="mt-4 grid gap-4 lg:grid-cols-12">
                <div className="space-y-2 lg:col-span-8">
                  {pack.collateral.docs.length === 0 ? (
                    <p className="rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-3 text-[11.5px] text-amber-900">
                      Collateral scope is consented, but no offline records are on file yet.
                    </p>
                  ) : (
                    pack.collateral.docs.map((doc) => {
                      const isAl = doc.category === 'Asset & Liability Statement';
                      return (
                        <div key={doc.id} className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between">
                          <div className="min-w-0">
                            <p className="text-[11.5px] font-extrabold text-navy-950">{doc.category}</p>
                            <p className="mt-0.5 truncate text-[10.5px] font-medium text-slate-500">{doc.name} · {doc.period}</p>
                            <p className="mt-1 flex items-center gap-1.5 font-mono text-[10px] text-slate-500">
                              <ShieldCheck className="h-3 w-3 text-emerald-600" aria-hidden="true" />
                              {shortHash(doc.sha256, 14, 8)}
                              {doc.govRegistryRef && <span>· {doc.govRegistryRef}</span>}
                            </p>
                          </div>
                          {isAl ? (
                            <Badge tone={pack.financials?.caCertification ? 'navy' : 'slate'} className="shrink-0 self-start sm:self-auto">
                              {pack.financials?.caCertification ? 'CA-Certified' : 'On file'}
                            </Badge>
                          ) : doc.govVerified ? (
                            <Badge tone="emerald" className="shrink-0 self-start sm:self-auto">
                              <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
                              Gov-Verified
                            </Badge>
                          ) : doc.govRejected && !doc.govRejectionResolvedByDocId ? (
                            <Badge tone="red" dot className="shrink-0 self-start sm:self-auto">
                              Registry rejected
                            </Badge>
                          ) : (
                            <Badge tone="amber" dot className="shrink-0 self-start sm:self-auto">
                              Registry pending
                            </Badge>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
                <div className="lg:col-span-4">
                  <div className="rounded-2xl border border-navy-100 bg-navy-50/50 p-4">
                    <p className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-navy-700">Asset & Liability statement</p>
                    <dl className="mt-2.5 space-y-2 text-[11.5px]">
                      <div className="flex justify-between gap-2">
                        <dt className="font-medium text-slate-500">Total assets</dt>
                        <dd className="font-mono font-extrabold text-emerald-700">{formatLakhs(pack.collateral.assetLiability.totalAssets)}</dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="font-medium text-slate-500">Total liabilities</dt>
                        <dd className="font-mono font-extrabold text-amber-700">{formatLakhs(pack.collateral.assetLiability.totalLiabilities)}</dd>
                      </div>
                      <div className="flex justify-between gap-2 border-t border-navy-100 pt-2">
                        <dt className="font-extrabold text-navy-950">Net worth</dt>
                        <dd className="font-mono text-[15px] font-extrabold text-navy-950">{formatLakhs(pack.collateral.assetLiability.netWorth)}</dd>
                      </div>
                    </dl>
                    <p className="mt-2.5 text-[10px] leading-relaxed text-slate-500">
                      {pack.collateral.assetLiability.itemCount} A&L line items · live editor syncs net worth to underwriting and this pack.
                    </p>
                  </div>
                </div>
              </div>
            </section>
          ) : (
            <LockedCard
              title="Offline collateral & A&L net worth"
              message="Offline Collateral & A&L scope not consented by the SME — Land Patta, Lease, Trade License, registry status and A&L figures are hidden."
            />
          )}

          {/* BRE sanction decision & CERSAI charge note */}
          <section className="card overflow-hidden border-navy-200">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-navy-50 text-navy-800">
                  <Scale className="h-[18px] w-[18px]" aria-hidden="true" />
                </span>
                <div>
                  <h3 className="text-[14.5px] font-extrabold tracking-tight text-navy-950">BRE Sanction Decision &amp; CERSAI Charge Note</h3>
                  <p className="mt-0.5 text-[11.5px] font-medium leading-relaxed text-slate-500">
                    Record the underwriting decision, raise a bank query to the SME Contact Desk, and track CERSAI security-interest registration readiness.
                  </p>
                </div>
              </div>
              {profile.breDecisions[0] ? (
                <Badge tone={BRE_DECISION_META[profile.breDecisions[0].decision].tone} dot className="shrink-0">
                  Latest: {BRE_DECISION_META[profile.breDecisions[0].decision].label}
                </Badge>
              ) : (
                <Badge tone="slate" className="shrink-0">No decision recorded</Badge>
              )}
            </div>

            <div className="grid gap-5 p-5 lg:grid-cols-12">
              {/* Decision form */}
              <div className="space-y-3 lg:col-span-7">
                <div className="grid gap-2 sm:grid-cols-3">
                  {(
                    [
                      { id: 'in_principle_sanction' as const, label: 'In-Principle Sanction', hint: 'Approve with conditions', activeClass: 'border-emerald-500 bg-emerald-50 text-emerald-900 ring-1 ring-emerald-300' },
                      { id: 'query_raised' as const, label: 'Raise Bank Query', hint: 'Sent to SME Contact Desk', activeClass: 'border-sky-500 bg-sky-50 text-sky-900 ring-1 ring-sky-300' },
                      { id: 'hold' as const, label: 'Hold', hint: 'Pause the proposal', activeClass: 'border-amber-500 bg-amber-50 text-amber-900 ring-1 ring-amber-300' },
                    ]
                  ).map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      onClick={() => selectDecisionMode(option.id)}
                      aria-pressed={decisionMode === option.id}
                      className={cn(
                        'rounded-xl border px-3 py-2.5 text-left transition',
                        decisionMode === option.id
                          ? option.activeClass
                          : 'border-slate-200 bg-white text-slate-600 hover:border-navy-300 hover:bg-slate-50',
                      )}
                    >
                      <span className="block text-[11.5px] font-extrabold">{option.label}</span>
                      <span className="mt-0.5 block text-[10px] font-medium opacity-75">{option.hint}</span>
                    </button>
                  ))}
                </div>

                {decisionMode === 'in_principle_sanction' && (
                  <label className="block">
                    <span className="mb-1 block text-[11px] font-bold text-slate-600">In-principle sanction amount (₹ Lakhs)</span>
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={sanctionAmount}
                      onChange={(event) => setSanctionAmount(event.target.value)}
                      placeholder={indicativeExposure > 0 ? String(Math.round(indicativeExposure)) : 'e.g. 150'}
                      className="field h-10 py-2 text-right font-mono text-[12.5px] font-bold"
                    />
                    <span className="mt-1 block text-[10.5px] text-slate-500">
                      Indicative eligible exposure: {indicativeExposure > 0 ? formatLakhs(indicativeExposure) : 'not available — AA scope may not be consented'}.
                    </span>
                  </label>
                )}

                {decisionMode === 'query_raised' && (
                  <>
                    <label className="block">
                      <span className="mb-1 block text-[11px] font-bold text-slate-600">Bank query subject</span>
                      <input
                        type="text"
                        value={querySubject}
                        onChange={(event) => setQuerySubject(event.target.value)}
                        placeholder="e.g. GST vs bank turnover gap — supporting bills required"
                        className="field h-10 py-2 text-[12px] font-semibold"
                      />
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-[11px] font-bold text-slate-600">Query detail sent to SME Contact Desk</span>
                      <textarea
                        value={queryDetail}
                        onChange={(event) => setQueryDetail(event.target.value)}
                        rows={4}
                        placeholder="Explain what the credit team needs from the SME…"
                        className="w-full resize-y rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 font-sans text-[11.5px] leading-relaxed text-slate-700 focus:border-navy-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-navy-500/15"
                      />
                    </label>
                  </>
                )}

                {decisionMode !== 'query_raised' && (
                  <label className="block">
                    <span className="mb-1 block text-[11px] font-bold text-slate-600">
                      {decisionMode === 'hold' ? 'Hold reason / internal note' : 'Sanction conditions / notes'}
                    </span>
                    <textarea
                      value={decisionNotes}
                      onChange={(event) => setDecisionNotes(event.target.value)}
                      rows={4}
                      placeholder={
                        decisionMode === 'hold'
                          ? 'e.g. Awaiting GST–bank reconciliation and revised stock statement'
                          : 'e.g. Sanction subject to insurance Loss Payee clause, CERSAI filing and promoter guarantee'
                      }
                      className="w-full resize-y rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 font-sans text-[11.5px] leading-relaxed text-slate-700 focus:border-navy-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-navy-500/15"
                    />
                  </label>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant={decisionMode === 'in_principle_sanction' ? 'emerald' : decisionMode === 'hold' ? 'danger' : 'primary'}
                    onClick={() => void handleRecordDecision()}
                    disabled={decisionBusy}
                  >
                    {decisionBusy ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : decisionMode === 'in_principle_sanction' ? (
                      <BadgeCheck className="h-4 w-4" aria-hidden="true" />
                    ) : decisionMode === 'hold' ? (
                      <Clock className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    )}
                    {decisionBusy
                      ? 'Recording…'
                      : decisionMode === 'in_principle_sanction'
                        ? 'Record In-Principle Sanction'
                        : decisionMode === 'hold'
                          ? 'Put Proposal on Hold'
                          : 'Raise Bank Query & Send to Contact Desk'}
                  </Button>
                  <span className="text-[10px] font-medium text-slate-400">
                    Recorded by {bankerOrg} · {bankerName} ({bankerId})
                  </span>
                </div>

                {profile.breDecisions.length > 0 && (
                  <div className="space-y-2 border-t border-slate-100 pt-3">
                    <p className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-slate-400">Decision history</p>
                    {profile.breDecisions.slice(0, 4).map((decision) => {
                      const meta = BRE_DECISION_META[decision.decision];
                      return (
                        <div key={decision.id} className="rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <Badge tone={meta.tone} dot>{meta.label}</Badge>
                              {decision.amountLakhs !== undefined && (
                                <span className="font-mono text-[11.5px] font-extrabold text-navy-950">{formatLakhs(decision.amountLakhs)}</span>
                              )}
                              <span className="font-mono text-[10px] font-bold text-slate-500">{decision.reference}</span>
                            </div>
                            <span className="text-[10px] font-medium text-slate-400">{formatDateTime(decision.decidedAt)}</span>
                          </div>
                          <p className="mt-1.5 text-[11px] leading-relaxed text-slate-600">{decision.notes}</p>
                          <p className="mt-1 text-[10px] font-medium text-slate-400">
                            {decision.lenderName} · {decision.officer} · token {shortHash(decision.token, 10, 6)}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* CERSAI charge note & readiness */}
              <div className="space-y-3 lg:col-span-5">
                <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-slate-400">CERSAI security-interest readiness</p>
                      <p className="mt-0.5 text-[13px] font-extrabold text-navy-950">{cersaiReadiness.label}</p>
                    </div>
                    <Badge tone={cersaiReadiness.tone} dot className="shrink-0">{cersaiReadiness.pct}%</Badge>
                  </div>
                  <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-white ring-1 ring-slate-200">
                    <div
                      className={cn(
                        'h-full rounded-full transition-all duration-500',
                        cersaiReadiness.tone === 'emerald'
                          ? 'bg-emerald-500'
                          : cersaiReadiness.tone === 'sky'
                            ? 'bg-sky-500'
                            : cersaiReadiness.tone === 'amber'
                              ? 'bg-amber-500'
                              : 'bg-slate-300',
                      )}
                      style={{ width: `${cersaiReadiness.pct}%` }}
                    />
                  </div>
                  <p className="mt-1.5 text-[10.5px] font-semibold text-slate-500">
                    {cersaiReadiness.completed} of {cersaiReadiness.total} steps complete
                  </p>

                  <div className="mt-3 space-y-2">
                    {CERSAI_STEPS.map((step) => {
                      const checked = Boolean(profile.cersai.steps[step.id]);
                      const busy = cersaiBusy === step.id;
                      return (
                        <label
                          key={step.id}
                          className={cn(
                            'flex cursor-pointer items-start gap-2.5 rounded-xl border px-3 py-2 transition',
                            checked ? 'border-emerald-200 bg-emerald-50/70' : 'border-slate-200 bg-white hover:border-slate-300',
                          )}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={busy}
                            onChange={(event) => void handleCersaiToggle(step.id, event.target.checked)}
                            className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-emerald-600 disabled:opacity-40"
                          />
                          <span className="min-w-0">
                            <span className={cn('block text-[11.5px] font-extrabold', checked ? 'text-emerald-900' : 'text-navy-950')}>{step.label}</span>
                            <span className="mt-0.5 block text-[10px] font-medium leading-snug text-slate-500">{step.description}</span>
                          </span>
                        </label>
                      );
                    })}
                  </div>

                  {profile.cersai.updatedBy && (
                    <p className="mt-2.5 text-[10px] font-medium text-slate-400">
                      Updated by {profile.cersai.updatedBy}
                      {profile.cersai.updatedAt ? ` · ${formatDateTime(profile.cersai.updatedAt)}` : ''}
                    </p>
                  )}
                </div>

                <div className="rounded-2xl border border-navy-100 bg-navy-50/50 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-navy-700">CERSAI Charge Note</p>
                    <CopyButton
                      text={`CERSAI Charge Note — ${profile.legalName} (GSTIN ${profile.gstin})\nCharge holder: ${lender.name}\nSecurity interest: hypothecation of current assets (stock & book debts) and charge over eligible immovable collateral as per sanctioned terms.\nInsurance: ${insuranceRequirement.coverType} policy with Bank Hypothecation / Loss Payee clause in favour of ${insuranceRequirement.hypothecationBankName}.\nCERSAI readiness: ${cersaiReadiness.pct}% (${cersaiReadiness.label}).\nBorrower consent: as per sanction letter and charge creation documents.`}
                      compact
                    />
                  </div>
                  <p className="mt-2 text-[11px] leading-relaxed text-navy-950">
                    Charge creation in favour of <strong className="font-extrabold">{lender.name}</strong> over the secured collateral of {profile.legalName} — hypothecation of current assets (stock &amp; book debts) and charge over eligible immovable property. CERSAI security-interest registration is to be filed within 30 days of creation of charge.
                  </p>
                  <p className="mt-2 border-t border-navy-100 pt-2 text-[10.5px] leading-relaxed text-slate-500">
                    Insurance linkage: {insuranceRequirement.coverType} cover with Loss Payee in favour of {insuranceRequirement.hypothecationBankName}. {profile.cersai.note ? profile.cersai.note : 'Update the readiness checklist as charge creation progresses.'}
                  </p>
                </div>
              </div>
            </div>
          </section>

          {/* Red flags */}
          {memo.available ? (
            <section className="card p-5">
              <CardHeader
                icon={<AlertTriangle className="h-[18px] w-[18px]" aria-hidden="true" />}
                title="Red flags & mitigants in consented scope"
                subtitle="Findings derived only from the data scopes shared by the SME"
                badge={<Badge tone={memo.redFlags.length > 0 ? 'amber' : 'emerald'} dot>{memo.redFlags.length} in scope</Badge>}
              />
              {memo.redFlags.length === 0 ? (
                <div className="mt-4 flex items-start gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" aria-hidden="true" />
                  <p className="text-[12px] leading-relaxed text-slate-700">
                    No material underwriting red flags within the consented scope. GST and documentation findings are included only if those scopes are shared.
                  </p>
                </div>
              ) : (
                <div className="mt-4 grid gap-2.5 lg:grid-cols-2">
                  {memo.redFlags.slice(0, 6).map((flag) => (
                    <article key={flag.id} className="rounded-2xl border border-slate-200 bg-white p-3.5">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-[12px] font-extrabold leading-snug text-navy-950">{flag.title}</p>
                        <Badge tone={flag.severity === 'critical' || flag.severity === 'high' ? 'red' : 'amber'} className="shrink-0">
                          {flag.severity}
                        </Badge>
                      </div>
                      <p className="mt-1.5 text-[11px] leading-relaxed text-slate-600">{flag.detail}</p>
                      <p className="mt-2 rounded-xl bg-slate-50 px-3 py-2 text-[11px] leading-relaxed text-navy-950">
                        <strong className="font-bold">Mitigant:</strong> {flag.fix}
                      </p>
                    </article>
                  ))}
                </div>
              )}
            </section>
          ) : (
            <LockedCard title="Red flags & mitigants" message="AA Bank Summary is not consented, so the underwriting red-flag engine is not run for this BRE pack." />
          )}
        </div>

        {/* Right column */}
        <aside className="space-y-4 xl:col-span-4">
          {/* BRE recommendation */}
          {memo.available && score && exposure && topOffer ? (
            <section className="card overflow-hidden border-emerald-200">
              <div className="h-1 w-full bg-gradient-to-r from-emerald-500 via-emerald-400 to-sky-400" aria-hidden="true" />
              <div className="p-5">
                <p className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-[0.11em] text-emerald-700">
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  BRE decision summary
                </p>
                <div className="mt-3 flex items-end justify-between gap-3">
                  <div>
                    <p className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-slate-400">Indicative eligible exposure</p>
                    <p className="mt-1 text-[30px] font-extrabold leading-none tracking-tight text-navy-950">{formatLakhs(exposure.total)}</p>
                  </div>
                  <Badge tone={score.total >= 75 ? 'emerald' : score.total >= 50 ? 'amber' : 'red'}>
                    {score.total}/100 · {score.band}
                  </Badge>
                </div>
                <div className="mt-3 rounded-xl bg-slate-50 px-3.5 py-3">
                  <p className="text-[9.5px] font-extrabold uppercase tracking-[0.1em] text-slate-400">Best-fit facility</p>
                  <p className="mt-1 text-[12.5px] font-extrabold text-navy-950">
                    {topOffer.lenderName} — {topOffer.productName}
                  </p>
                  <p className="mt-0.5 text-[11px] font-semibold text-slate-500">
                    Up to {formatLakhs(topOffer.maxLimit)} · {formatNumberIN(topOffer.rateMin, 2)}–{formatNumberIN(topOffer.rateMax, 2)}% p.a. · ~{topOffer.approvalProbability}% est. approval odds
                  </p>
                </div>
                {pack.stock && (
                  <div className="mt-2.5 rounded-xl border border-violet-200 bg-violet-50/60 px-3.5 py-2.5 text-[11px] leading-relaxed text-violet-950">
                    <strong className="font-extrabold">Drawing power support:</strong> {formatLakhs(pack.stock.dp.finalDrawingPower)} eligible CC/OD DP ({formatLakhs(pack.stock.dp.stockDrawingPower)} stock + {formatLakhs(pack.stock.dp.eligibleReceivablesAfterMargin)} receivables). RBI IRACP: {pack.stock.dp.staleness} · {pack.stock.dp.statementAgeDays} days old.
                  </div>
                )}
                {pack.financials && (
                  <div
                    className={cn(
                      'mt-2.5 rounded-xl border px-3.5 py-2.5 text-[11px] leading-relaxed',
                      pack.financials.caCertification
                        ? 'border-emerald-200 bg-emerald-50/60 text-emerald-950'
                        : 'border-amber-200 bg-amber-50/60 text-amber-950',
                    )}
                  >
                    <strong className="font-extrabold">CA UDIN:</strong>{' '}
                    {pack.financials.caCertification
                      ? `Certified — UDIN ${pack.financials.caCertification.udin} (${pack.financials.caCertification.financialYear}), stamp ${shortHash(pack.financials.caCertification.stampHash, 10, 6)}.`
                      : 'Pending — CA certification not yet attached. Treat financials as uncertified.'}
                  </div>
                )}
                {insuranceScope && (
                  <div
                    className={cn(
                      'mt-2.5 rounded-xl border px-3.5 py-2.5 text-[11px] leading-relaxed',
                      insuranceSummary.tone === 'emerald'
                        ? 'border-emerald-200 bg-emerald-50/60 text-emerald-950'
                        : insuranceSummary.tone === 'amber'
                          ? 'border-amber-200 bg-amber-50/60 text-amber-950'
                          : 'border-red-200 bg-red-50/60 text-red-950',
                    )}
                  >
                    <strong className="font-extrabold">Insurance &amp; Bank Clause:</strong>{' '}
                    {insurancePolicy
                      ? `${insurancePolicy.coverType} · ${insurancePolicy.insurerName} · Policy ${insurancePolicy.policyNumber} · Sum insured ${formatLakhs(insurancePolicy.sumInsuredLakhs)} vs live stock ${formatLakhs(insuranceEvaluation.stockValueLakhs)} · ${insuranceSummary.label} · Loss Payee: ${insuranceRequirement.hypothecationBankName}.`
                      : `No active policy — bank requires ${insuranceRequirement.coverType} with Loss Payee in favour of ${insuranceRequirement.hypothecationBankName}.`}
                  </div>
                )}
                <div className="mt-3 flex items-start gap-2 text-[10.5px] leading-relaxed text-slate-500">
                  <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                  <span>Consent verified · {memo.memoId} · model estimates are decision support, not a sanction letter.</span>
                </div>
              </div>
            </section>
          ) : (
            <LockedCard
              title="BRE decision summary"
              message="AA Bank Summary scope is not active. Readiness score, eligible exposure, matched offers and the BRE recommendation are locked."
            />
          )}

          {/* Bank-insisted insurance requirement editor */}
          <section className="card overflow-hidden border-sky-200">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-700">
                  <Umbrella className="h-[18px] w-[18px]" aria-hidden="true" />
                </span>
                <div>
                  <h3 className="text-[14.5px] font-extrabold tracking-tight text-navy-950">Bank-Insisted Insurance Requirement</h3>
                  <p className="mt-0.5 text-[11.5px] font-medium leading-relaxed text-slate-500">
                    Select the cover your loan requires. Changes sync immediately to the SME Owner&apos;s Insurance tab.
                  </p>
                </div>
              </div>
              <Badge tone="emerald" dot className="shrink-0">
                Live sync
              </Badge>
            </div>
            <div className="space-y-3 p-5">
              <label className="block">
                <span className="mb-1 block text-[11px] font-bold text-slate-600">Required cover type (linked to loan)</span>
                <select
                  value={insuranceRequirement.coverType}
                  onChange={(event) =>
                    void updateInsuranceRequirement({ coverType: event.target.value as InsuranceCoverType })
                  }
                  aria-label="Bank-required insurance cover type"
                  className="field h-10 py-2 text-[12.5px] font-bold"
                >
                  <option value="BSUS">BSUS — Bharat Sookshma Udyam Suraksha (up to ₹5 Cr)</option>
                  <option value="BLUS">BLUS — Bharat Laghu Udyam Suraksha (₹5 Cr–₹50 Cr)</option>
                </select>
                <span className="mt-1 block text-[10.5px] leading-relaxed text-slate-500">
                  {COVER_TYPE_DESCRIPTION[insuranceRequirement.coverType]}
                </span>
              </label>

              <label className="block">
                <span className="mb-1 block text-[11px] font-bold text-slate-600">Hypothecation bank name / Loss Payee</span>
                <select
                  value={insuranceRequirement.hypothecationBankName}
                  onChange={(event) =>
                    void updateInsuranceRequirement({ hypothecationBankName: event.target.value })
                  }
                  aria-label="Hypothecation bank name"
                  className="field h-10 py-2 text-[12.5px] font-bold"
                >
                  {bankOptions.map((bankName) => (
                    <option key={bankName} value={bankName}>
                      {bankName}
                    </option>
                  ))}
                </select>
                <span className="mt-1 block text-[10.5px] leading-relaxed text-slate-500">
                  Added as the sole Loss Payee in the Bank Hypothecation Clause on the policy schedule.
                </span>
              </label>

              <div>
                <span className="mb-1.5 block text-[11px] font-bold text-slate-600">Required add-ons</span>
                <div className="flex flex-wrap gap-2">
                  {INSURANCE_ADDONS.map((addon) => {
                    const checked = insuranceRequirement.addons.includes(addon);
                    return (
                      <label
                        key={addon}
                        className={cn(
                          'inline-flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-[11.5px] font-bold transition',
                          checked
                            ? 'border-navy-200 bg-navy-50 text-navy-900'
                            : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300',
                        )}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => handleInsuranceAddonToggle(addon)}
                          className="h-4 w-4 rounded border-slate-300 accent-emerald-600"
                        />
                        {addon}
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-slate-400">Required clause (Loss Payee)</p>
                    <p className="mt-1 text-[11.5px] font-extrabold text-navy-950">
                      {insuranceRequirement.hypothecationBankName} · Loss Payee to the extent of outstanding dues
                    </p>
                  </div>
                  <CopyButton text={insuranceEvaluation.requiredClauseText} compact />
                </div>
                <p className="mt-2 text-[10.5px] leading-relaxed text-slate-500">
                  No claim settlement, cancellation or alteration without prior written consent of {insuranceRequirement.hypothecationBankName}.
                </p>
              </div>

              {showRecommendation && (
                <p className="rounded-xl bg-navy-50/70 px-3.5 py-2.5 text-[10.5px] leading-relaxed text-navy-900">
                  <strong className="font-extrabold">Asset-size ladder:</strong> {insuranceEvaluation.recommendedCoverReason} Current bank selection:{' '}
                  <strong className="font-extrabold">{COVER_TYPE_SHORT[insuranceRequirement.coverType]}</strong>.
                </p>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-medium text-slate-400">
                <span>Synced by {insuranceRequirement.updatedBy}</span>
                <span>{formatDateTime(insuranceRequirement.updatedAt)}</span>
              </div>
            </div>
          </section>

          {/* Stock & DP */}
          {pack.stock ? (
            <section className="card overflow-hidden">
              <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
                <div className="flex items-start gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-50 text-violet-700">
                    <Package className="h-[18px] w-[18px]" aria-hidden="true" />
                  </span>
                  <div>
                    <h3 className="text-[14.5px] font-extrabold tracking-tight text-navy-950">AI Stock Statement &amp; Drawing Power</h3>
                    <p className="mt-0.5 text-[11.5px] font-medium text-slate-500">SBI CC/OD format · AI-structured inventory</p>
                  </div>
                </div>
                <Badge
                  tone={pack.stock.dp.staleness === 'stale' ? 'red' : pack.stock.dp.staleness === 'approaching' ? 'amber' : 'emerald'}
                  className="shrink-0"
                >
                  {pack.stock.dp.staleness === 'stale' ? 'IRACP stale' : pack.stock.dp.staleness === 'approaching' ? 'IRACP approaching' : 'IRACP fresh'}
                </Badge>
              </div>
              <div className="p-5">
                <div className="rounded-2xl bg-gradient-to-br from-navy-900 to-navy-950 px-4 py-4 text-white">
                  <p className="text-[10px] font-extrabold uppercase tracking-[0.11em] text-navy-200">Final eligible drawing power</p>
                  <p className="mt-1 text-[30px] font-extrabold leading-none tracking-tight text-emerald-300">{formatLakhs(pack.stock.dp.finalDrawingPower)}</p>
                  <p className="mt-1.5 text-[11px] font-medium text-navy-200">
                    {formatNumberIN(pack.stock.dp.finalDrawingPower, 2)} Lakhs · statement dated {formatDate(pack.stock.statement.statementDate)} · {pack.stock.dp.statementAgeDays} days old
                  </p>
                </div>
                <dl className="mt-4 space-y-0">
                  {[
                    ['Total stock value (lower of cost / market)', pack.stock.dp.totalStockValue],
                    ['Less: Unpaid sundry creditors', -pack.stock.dp.unpaidCreditors],
                    ['Paid stock value', pack.stock.dp.paidStockValue],
                    [`Less: Bank margin @ ${formatNumberIN(pack.stock.dp.bankMarginPct, 0)}%`, -pack.stock.dp.bankMarginAmount],
                    ['Net stock drawing power', pack.stock.dp.stockDrawingPower],
                    ['Eligible receivables (< 90 days)', pack.stock.dp.eligibleReceivables],
                    [`Less: Receivable margin @ ${formatNumberIN(pack.stock.dp.receivableMarginPct, 0)}%`, -(pack.stock.dp.eligibleReceivables - pack.stock.dp.eligibleReceivablesAfterMargin)],
                    ['Eligible receivables after margin', pack.stock.dp.eligibleReceivablesAfterMargin],
                  ].map(([label, value], index) => (
                    <div key={String(label)} className={cn('flex items-baseline justify-between gap-3 border-b border-slate-100 py-2 last:border-0', index === 4 && 'font-extrabold')}>
                      <dt className={cn('text-[11px] leading-snug', index === 4 ? 'text-navy-950' : 'font-medium text-slate-600')}>{label}</dt>
                      <dd className={cn('shrink-0 font-mono text-[11.5px]', index === 4 ? 'font-extrabold text-navy-950' : 'font-semibold text-slate-600')}>
                        {Number(value) < 0 ? '− ' : ''}
                        {formatNumberIN(Math.abs(Number(value)), 2)}
                      </dd>
                    </div>
                  ))}
                </dl>
                <details className="group mt-3 rounded-xl border border-slate-200 bg-slate-50/60">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3.5 py-2.5 text-[11.5px] font-bold text-navy-950">
                    <span>Stock items ({pack.stock.statement.items.length})</span>
                    <span className="text-[10.5px] font-semibold text-slate-400 group-open:hidden">Show</span>
                    <span className="hidden text-[10.5px] font-semibold text-slate-400 group-open:inline">Hide</span>
                  </summary>
                  <div className="border-t border-slate-200 px-3.5 py-2.5">
                    <ul className="space-y-1.5">
                      {pack.stock.statement.items.map((item) => (
                        <li key={item.id} className="flex items-start justify-between gap-2 text-[10.5px]">
                          <span className="min-w-0 font-medium text-slate-600">
                            <span className="font-bold text-navy-950">{item.name}</span> · {item.category} · {formatNumberIN(item.quantity, 0)} units @ ₹{formatNumberIN(Math.min(item.unitCost, item.marketValue || item.unitCost), 0)}
                          </span>
                          <span className="shrink-0 font-mono font-bold text-navy-950">{formatLakhs(pack.stock?.dp.itemValues[item.id] ?? 0)}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </details>
                {pack.stock.dp.staleness !== 'fresh' && (
                  <p className="mt-3 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2.5 text-[11px] leading-relaxed text-amber-900">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    {pack.stock.dp.staleness === 'stale'
                      ? `Stock statement is ${pack.stock.dp.statementAgeDays} days old — exceeds the 90-day RBI IRACP freshness norm. Refresh before credit committee.`
                      : `Stock statement is ${pack.stock.dp.statementAgeDays} days old — approaching the 90-day RBI IRACP limit (${pack.stock.dp.daysToStale} days left). Refresh before sanction.`}
                  </p>
                )}
              </div>
            </section>
          ) : (
            <LockedCard
              title="AI Stock Statement & Drawing Power"
              message="Stock Statement & Drawing Power scope not consented by the SME — inventory, margins and drawing power are hidden."
            />
          )}

          {/* Verified policy & Bank Hypothecation clause */}
          {insuranceScope ? (
            insurancePolicy ? (
              <section className="card overflow-hidden border-emerald-200">
                <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
                  <div className="flex items-start gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                      <Umbrella className="h-[18px] w-[18px]" aria-hidden="true" />
                    </span>
                    <div>
                      <h3 className="text-[14.5px] font-extrabold tracking-tight text-navy-950">Verified Policy &amp; Bank Hypothecation Clause</h3>
                      <p className="mt-0.5 text-[11.5px] font-medium leading-relaxed text-slate-500">
                        Consented policy record · sum insured vs live stock · Loss Payee status
                      </p>
                    </div>
                  </div>
                  <Badge
                    tone={insuranceSummary.tone === 'emerald' ? 'emerald' : insuranceSummary.tone === 'amber' ? 'amber' : 'red'}
                    dot
                    className="shrink-0"
                  >
                    {insuranceSummary.label}
                  </Badge>
                </div>
                <div className="space-y-3 p-5">
                  <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="text-[12.5px] font-extrabold text-navy-950">{insurancePolicy.planName}</p>
                        <p className="mt-0.5 text-[11px] font-semibold text-slate-500">
                          {insurancePolicy.insurerName} · Policy No. <span className="font-mono text-navy-950">{insurancePolicy.policyNumber}</span>
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <Badge tone="navy">{insurancePolicy.coverType}</Badge>
                        <Badge tone={insurancePolicy.source === 'marketplace' ? 'emerald' : 'sky'}>
                          {insurancePolicy.source === 'marketplace' ? 'sme.bom.ae marketplace' : 'Uploaded policy'}
                        </Badge>
                      </div>
                    </div>
                    <div className="mt-3 grid grid-cols-2 gap-2.5">
                      <SmallStat label="Sum insured" value={formatLakhs(insurancePolicy.sumInsuredLakhs)} hint={`Live stock ${formatLakhs(insuranceEvaluation.stockValueLakhs)}`} />
                      <SmallStat label="Annual premium" value={`₹${formatNumberIN(insurancePolicy.annualPremiumRupees, 0)}`} />
                      <SmallStat
                        label="Renewal"
                        value={formatDate(insurancePolicy.renewalDate)}
                        hint={insuranceEvaluation.policyStatus === 'expired' ? 'Expired — renew now' : `${insuranceEvaluation.daysToRenewal} day(s) remaining`}
                      />
                      <SmallStat
                        label="Coverage check"
                        value={insuranceEvaluation.coverageStatus === 'adequate' ? 'Adequate' : insuranceEvaluation.coverageStatus === 'minor_underinsurance' ? 'BSUS 15% waiver' : 'Underinsured'}
                        hint={insuranceEvaluation.shortfallPct > 0 ? `${formatNumberIN(insuranceEvaluation.shortfallPct, 1)}% shortfall · ${formatLakhs(insuranceEvaluation.shortfallLakhs)}` : 'Covers live stock'}
                      />
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-1.5">
                      <span className="text-[9.5px] font-extrabold uppercase tracking-[0.1em] text-slate-400">Add-ons</span>
                      {insurancePolicy.addons.length > 0 ? (
                        insurancePolicy.addons.map((addon) => (
                          <Badge key={addon} tone="navy">
                            {addon}
                          </Badge>
                        ))
                      ) : (
                        <span className="text-[10.5px] font-medium text-slate-500">None</span>
                      )}
                      {insuranceEvaluation.missingAddons.length > 0 && (
                        <Badge tone="amber">Missing: {insuranceEvaluation.missingAddons.join(', ')}</Badge>
                      )}
                    </div>
                    <p
                      className={cn(
                        'mt-3 rounded-xl border px-3 py-2.5 text-[11px] leading-relaxed',
                        insuranceEvaluation.coverageStatus === 'adequate'
                          ? 'border-emerald-200 bg-emerald-50/70 text-emerald-950'
                          : insuranceEvaluation.coverageStatus === 'minor_underinsurance'
                            ? 'border-amber-200 bg-amber-50/70 text-amber-950'
                            : 'border-red-200 bg-red-50/70 text-red-950',
                      )}
                    >
                      {insuranceEvaluation.underinsuranceMessage}
                    </p>
                  </div>

                  <div
                    className={cn(
                      'rounded-2xl border p-4',
                      insuranceEvaluation.clauseStatus === 'active'
                        ? 'border-emerald-200 bg-emerald-50/60'
                        : 'border-amber-200 bg-amber-50/70',
                    )}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-slate-500">Bank Hypothecation Clause (Loss Payee)</p>
                        <p className="mt-1 text-[12px] font-extrabold text-navy-950">{insuranceEvaluation.clauseMessage}</p>
                      </div>
                      <Badge tone={insuranceEvaluation.clauseStatus === 'active' ? 'emerald' : 'amber'} dot className="shrink-0">
                        {insuranceEvaluation.clauseStatus === 'active' ? 'Clause active' : insuranceEvaluation.clauseStatus === 'needs_update' ? 'Update required' : 'Clause missing'}
                      </Badge>
                    </div>
                    <pre className="mt-2.5 whitespace-pre-wrap rounded-xl border border-slate-200/80 bg-white/85 px-3.5 py-3 font-sans text-[10.5px] leading-relaxed text-slate-700">
                      {insurancePolicy.hypothecation.text}
                    </pre>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3.5 py-2.5">
                    <div className="min-w-0">
                      <p className="text-[9.5px] font-extrabold uppercase tracking-[0.1em] text-slate-400">Policy SHA-256 verification hash</p>
                      <p className="mt-0.5 break-all font-mono text-[10px] text-slate-600">{insurancePolicy.verificationHash}</p>
                    </div>
                    <CopyButton text={insurancePolicy.verificationHash} compact className="shrink-0" />
                  </div>
                </div>
              </section>
            ) : (
              <section className="card flex items-start gap-3.5 border-amber-200 p-5">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
                  <Umbrella className="h-[18px] w-[18px]" aria-hidden="true" />
                </span>
                <div>
                  <h3 className="text-[14px] font-extrabold tracking-tight text-navy-950">Insurance policy &amp; Bank Hypothecation clause</h3>
                  <p className="mt-1 text-[12px] leading-relaxed text-slate-600">
                    Insurance scope is consented, but no active policy is on file yet. The SME must activate a plan published for{' '}
                    <strong className="font-bold text-navy-950">{insuranceRequirement.coverType}</strong> or upload the existing policy with a Loss Payee clause in favour of{' '}
                    <strong className="font-bold text-navy-950">{insuranceRequirement.hypothecationBankName}</strong>.
                  </p>
                </div>
              </section>
            )
          ) : (
            <LockedCard
              title="Insurance policy & Bank Hypothecation clause"
              message="Insurance & Bank Hypothecation scope not consented by the SME — policy details, sum insured, renewal status and Loss Payee clause are hidden."
            />
          )}

          {/* Consent conditions */}
          <section className="card p-5">
            <h3 className="flex items-center gap-1.5 text-[14px] font-extrabold tracking-tight text-navy-950">
              <ShieldCheck className="h-4 w-4 text-emerald-600" aria-hidden="true" />
              Consent &amp; verification
            </h3>
            <dl className="mt-3 space-y-2">
              {[
                ['Consent expires', `${formatDateTime(expiresAt)} (${formatExpiryRemaining(expiresAt, now)})`],
                ['Access mode', readOnly ? 'Read-only · downloads disabled' : 'Download & print allowed'],
                ['Consent token', pack.access.latestActive ? shortHash(pack.access.latestActive.token, 16, 10) : '—'],
                ['Shared docs', `${pack.sharedDocs.length} hash-verified documents`],
              ].map(([label, value]) => (
                <div key={label} className="flex items-baseline justify-between gap-3 border-b border-slate-100 pb-2 last:border-0 last:pb-0">
                  <dt className="shrink-0 text-[10.5px] font-bold uppercase tracking-wider text-slate-400">{label}</dt>
                  <dd className="break-words text-right text-[11px] font-bold text-navy-950">{value}</dd>
                </div>
              ))}
            </dl>
            {pack.access.latestActive && (
              <div className="mt-3 flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2">
                <span className="font-mono text-[10px] text-slate-500">{shortHash(pack.access.latestActive.token, 20, 12)}</span>
                <CopyButton text={pack.access.latestActive.token} compact />
              </div>
            )}
            <p className="mt-3 text-[10.5px] leading-relaxed text-slate-400">
              Every section above is gated by the active consent scopes. Revoking consent or expiry locks this page immediately; unconsented data is never loaded into the pack.
            </p>
          </section>
        </aside>
      </div>

      {/* Consented documents — signed downloads */}
      <section className="card overflow-hidden">
        <div className="flex flex-col gap-2 border-b border-slate-100 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-navy-50 text-navy-800">
              <FileText className="h-[18px] w-[18px]" aria-hidden="true" />
            </span>
            <div>
              <h3 className="text-[14.5px] font-extrabold tracking-tight text-navy-950">Consented Documents — Signed Downloads</h3>
              <p className="mt-0.5 text-[11.5px] font-medium leading-relaxed text-slate-500">
                Files shared under the active consent scopes. Each button creates a 5-minute signed URL from the private <span className="font-mono">credit-documents</span> bucket
                — storage RLS re-checks consent on every request.
              </p>
            </div>
          </div>
          <Badge tone="emerald">{pack.sharedDocs.length} shared document{pack.sharedDocs.length === 1 ? '' : 's'}</Badge>
        </div>
        {pack.sharedDocs.length === 0 ? (
          <p className="px-5 py-5 text-[12px] leading-relaxed text-slate-500">
            No documents are shared under the current consent scopes. Ask the SME to upload documents or include the relevant scopes in a new consent grant.
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {pack.sharedDocs.map((doc) => (
              <div key={doc.id} className="flex flex-col gap-2 px-5 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 text-[12px] font-extrabold text-navy-950">
                    <Badge tone="navy">{doc.category}</Badge>
                    <span className="truncate">{doc.name}</span>
                  </p>
                  <p className="mt-1 text-[10.5px] font-medium text-slate-500">
                    {doc.period} · {doc.issuer} · SHA-256 <span className="font-mono">{shortHash(doc.sha256, 12, 8)}</span>
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {doc.govVerified && <Badge tone="emerald">Gov-Verified</Badge>}
                  {doc.storagePath ? (
                    <Button
                      variant="emerald"
                      size="sm"
                      onClick={() => {
                        void openSignedDocument(doc.storagePath ?? '').catch((error) => {
                          toast(error instanceof Error ? error.message : 'Could not open the signed file link.', 'error');
                        });
                      }}
                    >
                      <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                      View / Download File
                    </Button>
                  ) : (
                    <span className="text-[10px] font-semibold text-slate-400">Metadata only (sandbox record)</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <CmaPanel />

      {role === 'lender' && <InsurerPublisherPanel />}

      <AuditChainPanel lockerId={profile.id} />

      <p className="text-[11px] leading-relaxed text-slate-400">
        Note: AA, GSTN, EntityLocker and CA UDIN remain sandbox simulations; IFSC / PIN verification use live public APIs when online. Model outputs (score, exposure, drawing power, approval odds) are decision support, not a sanction letter. Lenders must complete independent credit, legal and technical verification.
      </p>
    </div>
  );
}

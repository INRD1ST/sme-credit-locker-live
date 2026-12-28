import { useState, type ComponentType } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  CalendarDays,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  Flag,
  Gavel,
  Landmark,
  Lock,
  MapPin,
  MessageSquarePlus,
  Package,
  PiggyBank,
  QrCode,
  Receipt,
  ShieldCheck,
  Sparkles,
  Umbrella,
  Zap,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { CORE_DOC_CATEGORIES, REGISTRY_DOC_CATEGORIES, getLender, getScope } from '../data/catalog';
import { COVER_TYPE_SHORT } from '../data/insurance';
import { evaluateInsurance, getInsuranceSummary } from '../lib/insurance';
import { activeRegistryRejection, rejectionFixInstruction } from '../lib/registry';
import { computeStockDP } from '../lib/stock';
import {
  formatCountdown,
  formatDate,
  formatExpiryRemaining,
  formatLakhs,
  formatNumberIN,
  formatPct,
  formatRatioPlain,
  getConsentStatus,
  getDaysUntil,
  relativeTime,
} from '../lib/format';
import type { PageId, RedFlag } from '../types';
import { CashflowChart } from '../components/CashflowChart';
import { CreditPipelineAnimation } from '../components/CreditPipelineAnimation';
import { HeroCreditPassportCard } from '../components/HeroCreditPassportCard';
import { SpeakToVaultBar } from '../components/SpeakToVault';
import { Badge, Button, cn } from '../components/ui';

interface ActionItem {
  title: string;
  description: string;
  cta: string;
  onClick: () => void;
  icon: ComponentType<{ className?: string }>;
  tone: 'emerald' | 'amber' | 'navy' | 'red';
}

interface BestAction extends ActionItem {
  impact: string;
  weight: number;
}

function pageForFlag(flag: RedFlag): PageId {
  if (flag.area === 'gst' || flag.area === 'cash') return 'reconciler';
  if (flag.area === 'compliance') return 'compliance';
  if (flag.area === 'documents') return 'locker';
  return 'credit';
}

function flagIcon(flag: RedFlag): ComponentType<{ className?: string }> {
  if (flag.area === 'gst') return Landmark;
  if (flag.area === 'cash') return PiggyBank;
  if (flag.area === 'compliance') return Receipt;
  if (flag.area === 'documents') return FileText;
  return ShieldCheck;
}

export function OverviewPage() {
  const {
    state,
    profile,
    analytics,
    now,
    navigate,
    openExport,
    openConsentComposer,
    resolveClarification,
  } = useApp();
  const [resolvingQueryId, setResolvingQueryId] = useState<string | null>(null);
  const { metrics, offers, redFlags, compliance, taxSummary } = analytics;
  const fin = profile.financials;
  const chainCount = state.chainEvents?.[profile.id]?.length ?? 0;
  const openQueries = [...profile.clarifications]
    .filter((item) => item.status === 'open')
    .sort((a, b) => new Date(b.requestedAt).getTime() - new Date(a.requestedAt).getTime());
  const rejectedCollateral = profile.docs.filter(
    (doc) => REGISTRY_DOC_CATEGORIES.includes(doc.category) && activeRegistryRejection(doc),
  );
  const handleResolveQuery = async (clarificationId: string) => {
    setResolvingQueryId(clarificationId);
    try {
      await resolveClarification(profile.id, clarificationId);
    } finally {
      setResolvingQueryId(null);
    }
  };

  const activeConsents = profile.consents
    .filter((consent) => getConsentStatus(consent, now) === 'active')
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  const verifiedDocs = profile.docs.filter((doc) => doc.verified);
  const reviewDocs = profile.docs.filter((doc) => doc.health === 'review');
  const verifiedCategories = new Set(verifiedDocs.map((doc) => doc.category));
  const missingDocs = CORE_DOC_CATEGORIES.filter((category) => !verifiedCategories.has(category));
  const nextFiling = compliance.nextFiling;
  const nextDays = nextFiling ? getDaysUntil(nextFiling.dueDate, now) : null;
  const unpaidFilings = profile.filings
    .filter((filing) => filing.status === 'unpaid')
    .sort((a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime())
    .slice(0, 3);

  const topFlag = redFlags[0];
  const topOffer = offers[0];
  const stockDP = computeStockDP(profile.stockStatement, now);
  const insuranceEvaluation = evaluateInsurance(profile, now);
  const insuranceSummary = getInsuranceSummary(insuranceEvaluation);
  const stockTone: 'emerald' | 'amber' | 'red' =
    stockDP.staleness === 'stale' ? 'red' : stockDP.staleness === 'approaching' ? 'amber' : 'emerald';
  const stockTitle =
    stockDP.staleness === 'fresh'
      ? 'Stock statement fresh'
      : stockDP.staleness === 'approaching'
        ? 'Approaching 90-day IRACP limit'
        : 'Stock statement stale — refresh needed';
  const insuranceTone: 'emerald' | 'amber' | 'red' | 'slate' = insuranceSummary.tone;

  const actions: ActionItem[] = [];
  if (redFlags.length > 0) {
    redFlags.slice(0, 3).forEach((flag) => {
      actions.push({
        title: flag.title,
        description: flag.fix,
        cta: flag.area === 'documents' ? 'Open locker' : flag.area === 'compliance' ? 'Open copilot' : flag.area === 'gst' || flag.area === 'cash' ? 'Reconcile' : 'Open shield',
        onClick: () => navigate(pageForFlag(flag)),
        icon: flagIcon(flag),
        tone: flag.severity === 'critical' || flag.severity === 'high' ? 'red' : 'amber',
      });
    });
  } else {
    if (nextFiling && nextDays !== null) {
      actions.push({
        title: `Pay ${nextFiling.type} for ${nextFiling.periodLabel}`,
        description: `${formatCountdown(nextDays)} · net payable ${formatLakhs(nextFiling.amount)}. Approve and pay in one click, then download the challan receipt.`,
        cta: 'Open copilot',
        onClick: () => navigate('compliance'),
        icon: Receipt,
        tone: 'amber',
      });
    }
    actions.push({
      title: 'Share a scoped consent',
      description: 'Choose exactly which documents a bank or NBFC can view, set a 24h / 7d / 30d expiry, and revoke access instantly.',
      cta: 'Manage consents',
      onClick: () => navigate('consents'),
      icon: ShieldCheck,
      tone: 'emerald',
    });
    actions.push({
      title: 'Export your Verifiable Credit Pack',
      description: 'Hash-sealed JSON or a printable PDF view with document fingerprints, ratios, score and audit trail for lender submission.',
      cta: 'Export pack',
      onClick: openExport,
      icon: Download,
      tone: 'navy',
    });
  }

  const kpis: Array<{
    label: string;
    value: string;
    footer: string;
    icon: ComponentType<{ className?: string }>;
    iconClass: string;
    page: PageId;
  }> = [
    {
      label: 'Annual bank credits',
      value: formatLakhs(metrics.annualBankCredits),
      footer: `vs GSTR-3B ${formatLakhs(metrics.gstTurnover)} · ${formatPct(metrics.gstBankVariancePct)} residual (${formatLakhs(metrics.explainedBridgeLakhs)} bridge)`,
      icon: Landmark,
      iconClass: 'bg-emerald-50 text-emerald-700',
      page: 'reconciler',
    },
    {
      label: 'Monthly average balance',
      value: formatLakhs(fin.mab),
      footer:
        metrics.mabCoverage >= 90
          ? 'No debt service · fully liquid'
          : `${formatRatioPlain(metrics.mabCoverage)} of monthly debt service (${formatLakhs(metrics.monthlyDebtService)})`,
      icon: PiggyBank,
      iconClass: 'bg-sky-50 text-sky-700',
      page: 'reconciler',
    },
    {
      label: 'Cheque bounce / EMI discipline',
      value: `${metrics.disciplineScore}/100`,
      footer: `${fin.chequeBounces} cheque bounce${fin.chequeBounces === 1 ? '' : 's'} · ${fin.emiDelays} EMI delay${fin.emiDelays === 1 ? '' : 's'} in 12M`,
      icon: ShieldCheck,
      iconClass: metrics.disciplineScore >= 90 ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700',
      page: 'reconciler',
    },
    {
      label: 'Next compliance deadline',
      value: nextFiling && nextDays !== null ? formatCountdown(nextDays) : 'All clear',
      footer: nextFiling
        ? `${nextFiling.type} · ${nextFiling.periodLabel} · ${formatLakhs(nextFiling.amount)}`
        : 'No pending statutory filings',
      icon: CalendarDays,
      iconClass:
        nextDays !== null && nextDays < 0
          ? 'bg-red-50 text-red-700'
          : nextDays !== null && nextDays <= 7
            ? 'bg-amber-50 text-amber-700'
            : 'bg-navy-50 text-navy-800',
      page: 'compliance',
    },
  ];

  // ---- Next Best Actions: dynamically rank the top 3 steps that unlock score / limit ----
  const nextBestCandidates: BestAction[] = [];
  const pushBest = (action: BestAction) => nextBestCandidates.push(action);

  if (metrics.cashComplianceFlagCount > 0) {
    pushBest({
      title: `Resolve ${metrics.cashComplianceFlagCount} statutory cash compliance flag${metrics.cashComplianceFlagCount === 1 ? '' : 's'}`,
      description: `Sec 186 / 36(4) / 185 / 188 breach exposure of ₹${formatNumberIN(metrics.cashCompliancePenaltyExposureRupees, 0)} — clearing it removes a direct score penalty.`,
      cta: 'Open AA & Cash Bridge',
      onClick: () => navigate('reconciler'),
      icon: ShieldCheck,
      tone: 'red',
      impact: 'Removes score penalty',
      weight: 106,
    });
  }
  if (stockDP.staleness !== 'fresh') {
    pushBest({
      title: stockDP.staleness === 'stale' ? 'Refresh your stale stock statement' : 'Refresh stock statement before the 90-day limit',
      description:
        stockDP.staleness === 'stale'
          ? `Statement is ${stockDP.statementAgeDays} days old — exceeds the RBI IRACP 90-day norm and puts Drawing Power of ${formatLakhs(stockDP.finalDrawingPower)} at risk.`
          : `${stockDP.statementAgeDays} days old — ${stockDP.daysToStale} day(s) left before the 90-day RBI IRACP limit. Keep DP of ${formatLakhs(stockDP.finalDrawingPower)} fresh.`,
      cta: 'Update Stock & DP',
      onClick: () => navigate('stock-dp'),
      icon: Package,
      tone: stockDP.staleness === 'stale' ? 'red' : 'amber',
      impact: `Protects DP ${formatLakhs(stockDP.finalDrawingPower)}`,
      weight: 102,
    });
  }
  if (!profile.caCertification) {
    pushBest({
      title: 'Get financials certified with a CA UDIN',
      description: 'A CA UDIN stamp on your financials completes the lender document set and unlocks verified trust on your Credit Passport.',
      cta: 'Message your CA',
      onClick: () => navigate('contact-desk'),
      icon: BadgeCheck,
      tone: 'amber',
      impact: 'CA UDIN ✓ · BRE pack ready',
      weight: 99,
    });
  }
  if (metrics.gstBankVarianceFlag) {
    pushBest({
      title: 'Explain the GST vs bank turnover gap',
      description: `${formatPct(metrics.gstBankVariancePct)} residual variance is unexplained (above the 12% threshold). Add the missing cash / non-bank bridge entries.`,
      cta: 'Open Cash Bridge',
      onClick: () => navigate('reconciler'),
      icon: Landmark,
      tone: 'red',
      impact: `Closes ${formatLakhs(metrics.residualUnexplainedLakhs)} gap`,
      weight: 97,
    });
  }
  if (!profile.bankStatement) {
    pushBest({
      title: 'Upload your bank statement CSV',
      description: 'Parse real bank credits, average monthly balance, EMI outflows and cheque bounces to verify your cashflow automatically.',
      cta: 'Upload Bank CSV',
      onClick: () => navigate('reconciler'),
      icon: Landmark,
      tone: 'amber',
      impact: 'Bank CSV ✓',
      weight: 95,
    });
  }
  if (insuranceSummary.needsAction) {
    pushBest({
      title: insuranceEvaluation.policy ? 'Fix insurance hypothecation / underinsurance' : 'Activate a bank-approved insurance policy',
      description: `${insuranceSummary.detail} A valid policy with the bank Loss Payee clause clears a key sanction covenant.`,
      cta: 'Open Insurance Marketplace',
      onClick: () => navigate('insurance'),
      icon: Umbrella,
      tone: 'amber',
      impact: 'Clears bank covenant',
      weight: 93,
    });
  }
  if (profile.cashBridge.buckets.cashBookSales > 0 && !profile.cashBridge.caAttested) {
    pushBest({
      title: 'Get your Cash Book attested by your CA',
      description: `Attesting ${formatLakhs(profile.cashBridge.buckets.cashBookSales)} of cash-book sales accepts it at 75% weight and lifts the Nayak working-capital limit.`,
      cta: 'Open AA & Cash Bridge',
      onClick: () => navigate('reconciler'),
      icon: PiggyBank,
      tone: 'emerald',
      impact: 'Working-capital limit uplift',
      weight: 91,
    });
  }
  if (compliance.overdueCount > 0) {
    pushBest({
      title: `Clear ${compliance.overdueCount} overdue GST / tax filing${compliance.overdueCount === 1 ? '' : 's'}`,
      description: 'Overdue statutory filings drag the compliance pillar and raise lender red flags. Pay and download challans in one click.',
      cta: 'Open Compliance Copilot',
      onClick: () => navigate('compliance'),
      icon: Receipt,
      tone: 'red',
      impact: 'Improves compliance score',
      weight: 90,
    });
  }
  const pendingRegistryDocs = profile.docs.filter(
    (doc) => REGISTRY_DOC_CATEGORIES.includes(doc.category) && !doc.govVerified && !doc.govRejected,
  ).length;
  const govVerifiedCount = profile.docs.filter((doc) => doc.govVerified).length;
  if (pendingRegistryDocs > 0 || govVerifiedCount === 0) {
    pushBest({
      title: pendingRegistryDocs > 0 ? 'Get your land / collateral records Gov-Verified' : 'Geo-tag & upload land collateral for verification',
      description:
        pendingRegistryDocs > 0
          ? `${pendingRegistryDocs} physical record(s) are awaiting the Registry Verifier stamp. Geo-tag the location for faster physical inspection.`
          : 'Capture GPS coordinates and upload Patta / lease records so the Registry Verifier can stamp them Gov-Verified.',
      cta: 'Open Offline Collateral',
      onClick: () => navigate('collateral'),
      icon: MapPin,
      tone: 'amber',
      impact: 'Collateral value uplift',
      weight: 88,
    });
  }
  if (missingDocs.length > 0) {
    pushBest({
      title: `Complete your core document set — ${missingDocs[0]}`,
      description: `${missingDocs.length} core lender document${missingDocs.length === 1 ? ' is' : 's are'} still missing from your vault. Add them to move toward a 6/6 locker.`,
      cta: 'Open Document Locker',
      onClick: () => navigate('locker'),
      icon: FileText,
      tone: 'amber',
      impact: 'Locker completeness',
      weight: 86,
    });
  }
  redFlags.slice(0, 4).forEach((flag, index) => {
    pushBest({
      title: flag.title,
      description: flag.fix,
      cta: flag.area === 'documents' ? 'Open locker' : flag.area === 'compliance' ? 'Open copilot' : flag.area === 'gst' || flag.area === 'cash' ? 'Reconcile' : 'Open shield',
      onClick: () => navigate(pageForFlag(flag)),
      icon: flagIcon(flag),
      tone: flag.severity === 'critical' || flag.severity === 'high' ? 'red' : 'amber',
      impact: flag.impact,
      weight: 84 - index,
    });
  });
  if (activeConsents.length === 0) {
    pushBest({
      title: 'Grant a scoped, time-bound lender consent',
      description: 'Choose exactly which documents a bank can view, set a 24h / 7d / 30d expiry and revoke access instantly.',
      cta: 'Manage consents',
      onClick: () => navigate('consents'),
      icon: ShieldCheck,
      tone: 'emerald',
      impact: 'Unlocks lender review',
      weight: 62,
    });
  }
  // Always-available fallbacks so the strip is never empty
  pushBest({
    title: 'Share your QR Credit Passport',
    description: 'Generate a 30-day zero-trust QR passport so banks and CA partners can verify your credit file instantly.',
    cta: 'Open Credit Passport',
    onClick: () => navigate('credit-passport'),
    icon: QrCode,
    tone: 'emerald',
    impact: 'Instant trust · zero PII',
    weight: 42,
  });
  pushBest({
    title: 'Start a Reverse Loan Auction',
    description: 'Publish an anonymized deal teaser and let banks compete with blind term sheets — you pick the cheapest offer.',
    cta: 'Start Loan Auction',
    onClick: () => navigate('loan-auction'),
    icon: Gavel,
    tone: 'navy',
    impact: 'Banks bid for you',
    weight: 36,
  });
  pushBest({
    title: 'Export your Verifiable Credit Pack',
    description: 'Hash-sealed JSON or a printable A4 bank dossier with document fingerprints, ratios, score and audit trail.',
    cta: 'Export pack',
    onClick: openExport,
    icon: Download,
    tone: 'navy',
    impact: 'Lender-ready dossier',
    weight: 30,
  });

  const seenTitles = new Set<string>();
  const nextBestActions = [...nextBestCandidates]
    .sort((a, b) => b.weight - a.weight)
    .filter((action) => {
      if (seenTitles.has(action.title)) return false;
      seenTitles.add(action.title);
      return true;
    })
    .slice(0, 3);

  return (
    <div className="space-y-5">
      {/* Hero Business Credit Passport Card */}
      <HeroCreditPassportCard
        profile={profile}
        analytics={analytics}
        now={now}
        chainCount={chainCount}
        onSharePassport={() => navigate('credit-passport')}
        onStartAuction={() => navigate('loan-auction')}
      />

      {/* Live Animated SME-to-Loan Credit Flow connected to current vault metrics */}
      <CreditPipelineAnimation
        readinessScore={analytics.score.total}
        verifiedDocsCount={verifiedDocs.length}
        eligibleLimitLabel={formatLakhs(analytics.exposure.total)}
        chainCount={chainCount}
      />

      {/* Next Best Actions strip — directly under the hero card */}
      <section aria-label="Next Best Actions">
        <div className="mb-2.5 flex flex-wrap items-end justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-600 text-white">
              <Zap className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h3 className="text-[15px] font-extrabold tracking-tight text-[#0F172A]">Next Best Actions</h3>
              <p className="text-[11.5px] font-medium text-slate-500">Top 3 moves that unlock the highest score &amp; limit boost</p>
            </div>
          </div>
          <span className="hidden items-center gap-1.5 text-[10.5px] font-bold font-semibold text-slate-400 sm:inline-flex">
            <Sparkles className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
            Refreshes live from your vault
          </span>
        </div>
        <div className="grid gap-3 md:grid-cols-3">
          {nextBestActions.map((action, index) => {
            const Icon = action.icon;
            const toneClasses: Record<ActionItem['tone'], string> = {
              emerald: 'bg-emerald-50 text-emerald-700',
              amber: 'bg-amber-50 text-amber-700',
              navy: 'bg-navy-50 text-navy-800',
              red: 'bg-red-50 text-red-700',
            };
            return (
              <button
                key={action.title}
                type="button"
                onClick={action.onClick}
                className="card tech-corner-bracket group flex h-full flex-col p-4 text-left transition duration-200 hover:-translate-y-0.5 hover:border-emerald-300 hover:shadow-[0_0_30px_-14px_rgba(0,240,255,0.55)]"
              >
                <div className="flex items-start gap-3">
                  <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-xl', toneClasses[action.tone])}>
                    <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[9.5px] font-extrabold uppercase tracking-[0.12em] text-slate-400">
                        <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#0F172A] text-[9px] font-extrabold text-white">
                          {index + 1}
                        </span>
                        Action {index + 1}
                      </span>
                      <Badge tone={action.tone === 'red' ? 'red' : action.tone === 'amber' ? 'amber' : action.tone === 'emerald' ? 'emerald' : 'navy'}>
                        {action.impact}
                      </Badge>
                    </div>
                    <p className="mt-1.5 text-[13px] font-extrabold leading-snug text-[#0F172A]">{action.title}</p>
                  </div>
                </div>
                <p className="mt-2 flex-1 text-[11.5px] leading-relaxed text-slate-500">{action.description}</p>
                <span className="mt-3 inline-flex items-center gap-1.5 text-[11.5px] font-extrabold text-emerald-700 transition group-hover:gap-2.5">
                  {action.cta}
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Speak to Vault — voice / Hinglish quick entry */}
      <SpeakToVaultBar context="overview" />

      {/* KPI cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <button
              key={kpi.label}
              type="button"
              onClick={() => navigate(kpi.page)}
              className="card tech-corner-bracket group flex flex-col p-5 text-left transition duration-200 hover:-translate-y-0.5 hover:border-emerald-300/70 hover:shadow-[0_0_30px_-14px_rgba(0,255,157,0.55)]"
            >
              <span
                className="pointer-events-none absolute left-0 top-0 h-[2px] w-14 bg-gradient-to-r from-emerald-400 via-cyan-400 to-transparent"
                aria-hidden="true"
              />
              <div className="flex items-start justify-between gap-3">
                <p className="label">{kpi.label}</p>
                <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-xl', kpi.iconClass)}>
                  <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                </span>
              </div>
              <p className="mt-2.5 text-[24px] font-extrabold leading-tight tracking-tight text-navy-950">{kpi.value}</p>
              <p className="mt-1.5 flex-1 text-[11.5px] font-medium leading-relaxed text-slate-500">{kpi.footer}</p>
              <span className="mt-3 inline-flex items-center gap-1 text-[11.5px] font-bold text-navy-700 transition group-hover:gap-1.5">
                View details
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
            </button>
          );
        })}
      </div>

      {/* Insight banner */}
      {topFlag ? (
        <div className="tech-corner-bracket relative flex flex-col gap-3 rounded-none border border-amber-200 border-l-2 border-l-amber-400 bg-amber-50/80 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
              <AlertTriangle className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <p className="text-[13px] font-extrabold text-navy-950">
                {redFlags.length} red flag{redFlags.length === 1 ? '' : 's'} to clear before applying — top issue: {topFlag.title}
              </p>
              <p className="mt-0.5 text-[12px] leading-relaxed text-slate-600">
                {topFlag.impact}. Fixing this first improves both the readiness score and lender approval odds.
              </p>
            </div>
          </div>
          <Button variant="secondary" size="sm" onClick={() => navigate(pageForFlag(topFlag))} className="shrink-0">
            {topFlag.area === 'documents' ? 'Open locker' : topFlag.area === 'compliance' ? 'Open copilot' : topFlag.area === 'gst' || topFlag.area === 'cash' ? 'Reconcile now' : 'Open shield'}
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
        </div>
      ) : (
        <div className="tech-corner-bracket relative flex flex-col gap-3 rounded-none border border-emerald-200 border-l-2 border-l-emerald-500 bg-emerald-50/70 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <p className="text-[13px] font-extrabold text-navy-950">
                Bank-ready profile — no material underwriting red flags.
              </p>
              <p className="mt-0.5 text-[12px] leading-relaxed text-slate-600">
                Best available match: <strong className="font-bold text-navy-950">{topOffer.lenderName} — {topOffer.productName}</strong> at ~{topOffer.approvalProbability}% estimated approval odds, up to {formatLakhs(topOffer.maxLimit)}.
              </p>
            </div>
          </div>
          <Button variant="secondary" size="sm" onClick={() => navigate('credit')} className="shrink-0">
            Review matched offers
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
        </div>
      )}

      {/* Covenant strip: Stock Statement & Insurance / Bank Clause */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <button
          type="button"
          onClick={() => navigate('stock-dp')}
          className="card tech-corner-bracket group flex items-center gap-3.5 p-4 text-left transition duration-200 hover:-translate-y-0.5 hover:border-emerald-300 hover:shadow-[0_0_30px_-14px_rgba(0,240,255,0.55)]"
        >
          <span
            className={cn(
              'flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl',
              stockTone === 'emerald'
                ? 'bg-emerald-50 text-emerald-700'
                : stockTone === 'amber'
                  ? 'bg-amber-50 text-amber-700'
                  : 'bg-red-50 text-red-700',
            )}
          >
            <Package className="h-5 w-5" aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-2">
              <span className="text-[10px] font-extrabold uppercase tracking-[0.11em] text-slate-400">Stock Statement Status</span>
              <Badge tone={stockTone} dot>
                {stockDP.staleness === 'fresh' ? 'Fresh' : stockDP.staleness === 'approaching' ? 'Approaching' : 'Stale'}
              </Badge>
            </span>
            <span className="mt-1 block truncate text-[13.5px] font-extrabold text-navy-950">{stockTitle}</span>
            <span className="mt-0.5 block truncate text-[11.5px] font-medium text-slate-500">
              Final Drawing Power {formatLakhs(stockDP.finalDrawingPower)} · {stockDP.statementAgeDays} days old ·{' '}
              {stockDP.staleness === 'stale' ? 'exceeds 90-day RBI IRACP norm' : `${stockDP.daysToStale} days to 90-day RBI IRACP limit`}
            </span>
          </span>
          <span className="flex shrink-0 flex-col items-end gap-1.5">
            <ArrowUpRight className="h-4 w-4 text-slate-400 transition group-hover:text-navy-900" aria-hidden="true" />
            <span className="hidden text-[10.5px] font-bold text-navy-700 sm:inline">Open Stock &amp; DP</span>
          </span>
        </button>

        <button
          type="button"
          onClick={() => navigate('insurance')}
          className="card tech-corner-bracket group flex items-center gap-3.5 p-4 text-left transition duration-200 hover:-translate-y-0.5 hover:border-emerald-300 hover:shadow-[0_0_30px_-14px_rgba(0,240,255,0.55)]"
        >
          <span
            className={cn(
              'flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl',
              insuranceTone === 'emerald'
                ? 'bg-emerald-50 text-emerald-700'
                : insuranceTone === 'amber'
                  ? 'bg-amber-50 text-amber-700'
                  : insuranceTone === 'red'
                    ? 'bg-red-50 text-red-700'
                    : 'bg-slate-100 text-slate-500',
            )}
          >
            <Umbrella className="h-5 w-5" aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-2">
              <span className="text-[10px] font-extrabold uppercase tracking-[0.11em] text-slate-400">Insurance &amp; Bank Clause Status</span>
              <Badge tone={insuranceTone} dot>
                {insuranceSummary.label}
              </Badge>
            </span>
            <span className="mt-1 block truncate text-[13.5px] font-extrabold text-navy-950">
              {COVER_TYPE_SHORT[insuranceEvaluation.requirement.coverType]} · Loss Payee: {insuranceEvaluation.requirement.hypothecationBankName}
              {insuranceEvaluation.policy ? ` · ${insuranceEvaluation.policy.insurerName}` : ' · no policy on file'}
            </span>
            <span className="mt-0.5 block truncate text-[11.5px] font-medium text-slate-500">
              {insuranceEvaluation.policy
                ? `Sum insured ${formatLakhs(insuranceEvaluation.policy.sumInsuredLakhs)} vs live stock ${formatLakhs(insuranceEvaluation.stockValueLakhs)} · ${insuranceSummary.detail}`
                : insuranceSummary.detail}
            </span>
          </span>
          <span className="flex shrink-0 flex-col items-end gap-1.5">
            <ArrowUpRight className="h-4 w-4 text-slate-400 transition group-hover:text-navy-900" aria-hidden="true" />
            <span className="hidden text-[10.5px] font-bold text-navy-700 sm:inline">Open Insurance</span>
          </span>
        </button>
      </div>

      {/* Clarification requests from CA / Bank + rejected collateral alerts */}
      {(openQueries.length > 0 || rejectedCollateral.length > 0) && (
        <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
          {openQueries.length > 0 && (
            <section className="card tech-corner-bracket relative overflow-hidden border-amber-200">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-100 bg-amber-50/70 px-4 py-3">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-white">
                    <MessageSquarePlus className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div>
                    <h3 className="text-[13.5px] font-extrabold tracking-tight text-navy-950">Clarification Requests — action needed</h3>
                    <p className="mt-0.5 text-[10.5px] font-medium text-amber-900/80">
                      Pushed from your CA Workbench or Bank BRE Partner. {profile.clarifications.some((q) => q.source === 'ca' && q.status === 'open') ? 'Your CA file is on hold until resolved.' : 'Respond via Contact Desk.'}
                    </p>
                  </div>
                </div>
                <Badge tone="amber" dot>{openQueries.length} open</Badge>
              </div>
              <div className="divide-y divide-slate-100">
                {openQueries.slice(0, 3).map((query) => (
                  <article key={query.id} className="px-4 py-3.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={query.source === 'ca' ? 'violet' : 'sky'}>
                        {query.source === 'ca' ? 'CA' : 'Bank / BRE'}
                      </Badge>
                      <Badge tone="amber">{query.category.replace(/_/g, ' ')}</Badge>
                      <span className="text-[10px] font-medium text-slate-400">
                        {relativeTime(query.requestedAt, now)}
                      </span>
                    </div>
                    <p className="mt-1.5 text-[12px] font-extrabold text-navy-950">{query.subject}</p>
                    <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-slate-600">{query.detail}</p>
                    <p className="mt-1 text-[10px] font-semibold text-slate-400">
                      From {query.requestedBy} · {query.organization}
                    </p>
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      <Button variant="secondary" size="sm" onClick={() => navigate('contact-desk')}>
                        Open Contact Desk
                      </Button>
                      <Button
                        variant="emerald"
                        size="sm"
                        disabled={resolvingQueryId === query.id}
                        onClick={() => void handleResolveQuery(query.id)}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        {resolvingQueryId === query.id ? 'Resolving…' : 'Mark Resolved'}
                      </Button>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          )}

          {rejectedCollateral.length > 0 && (
            <section className="card tech-corner-bracket relative overflow-hidden border-red-200" role="alert">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-red-100 bg-red-50/70 px-4 py-3">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-red-600 text-white">
                    <Flag className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div>
                    <h3 className="text-[13.5px] font-extrabold tracking-tight text-red-950">Registry rejected collateral — fix required</h3>
                    <p className="mt-0.5 text-[10.5px] font-medium text-red-900/80">
                      The Government / Registry Verifier flagged records in your Offline Collateral vault.
                    </p>
                  </div>
                </div>
                <Badge tone="red" dot>{rejectedCollateral.length} rejected</Badge>
              </div>
              <div className="divide-y divide-slate-100">
                {rejectedCollateral.slice(0, 3).map((doc) => (
                  <article key={doc.id} className="px-4 py-3.5">
                    <p className="text-[12px] font-extrabold text-red-950">
                      {doc.category} — {doc.govRejectionReason ?? 'Flagged'}
                    </p>
                    <p className="mt-0.5 truncate text-[10.5px] font-medium text-slate-500">{doc.name}</p>
                    {doc.govRejectionNote && (
                      <p className="mt-1 text-[11px] leading-relaxed text-red-900">Verifier note: “{doc.govRejectionNote}”</p>
                    )}
                    <p className="mt-1.5 text-[11px] font-semibold leading-relaxed text-red-900">
                      Fix: {rejectionFixInstruction(doc.govRejectionCode)}
                    </p>
                  </article>
                ))}
              </div>
              <div className="border-t border-slate-100 px-4 py-3">
                <Button variant="danger" size="sm" onClick={() => navigate('collateral')}>
                  Open Offline Collateral &amp; re-upload
                </Button>
              </div>
            </section>
          )}
        </div>
      )}

      {/* Chart + priority actions */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <section className="card tech-corner-bracket relative flex flex-col p-5 shadow-[0_0_42px_-30px_rgba(0,240,255,0.65)] xl:col-span-8 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="text-[15px] font-extrabold tracking-tight text-navy-950">Cashflow vs GST vs book revenue</h3>
              <p className="mt-0.5 text-[12px] font-medium text-slate-500">
                Trailing 12 months · ₹ Lakhs · bank credits from linked accounts (sandbox AA)
              </p>
            </div>
            <Badge tone={metrics.gstBankVarianceFlag ? 'amber' : 'emerald'} dot>
              {metrics.gstBankVarianceFlag ? `Residual variance ${formatPct(metrics.gstBankVariancePct)} · true mismatch` : `Residual variance ${formatPct(metrics.gstBankVariancePct)} · bridge-reconciled`}
            </Badge>
          </div>
          <div className="mt-4 flex-1 pt-4">
            <CashflowChart financials={fin} now={now} height={286} />
          </div>
          <div className="mt-4 flex flex-col gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-[11.5px] leading-relaxed text-slate-500">
              GSTR-1 declared {formatLakhs(metrics.gstr1Turnover)} vs GSTR-3B {formatLakhs(metrics.gstTurnover)} — gap {formatPct(metrics.gstr1Vs3bPct)}.
            </p>
            <button
              type="button"
              onClick={() => navigate('reconciler')}
              className="inline-flex shrink-0 items-center gap-1.5 text-[12px] font-bold text-navy-800 transition hover:gap-2 hover:text-navy-950"
            >
              Open AA Reconciler
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </section>

        <section className="card tech-corner-bracket relative flex flex-col p-5 shadow-[0_0_42px_-30px_rgba(0,240,255,0.65)] xl:col-span-4 sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-[15px] font-extrabold tracking-tight text-navy-950">Priority actions</h3>
              <p className="mt-0.5 text-[12px] font-medium text-slate-500">
                {redFlags.length > 0 ? 'Fix these before approaching a lender' : 'Keep your credit file application-ready'}
              </p>
            </div>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-navy-50 text-navy-800">
              <Sparkles className="h-[18px] w-[18px]" aria-hidden="true" />
            </span>
          </div>

          <div className="mt-4 flex-1 space-y-2.5">
            {actions.map((action) => {
              const Icon = action.icon;
              const toneClasses: Record<ActionItem['tone'], string> = {
                emerald: 'bg-emerald-50 text-emerald-700',
                amber: 'bg-amber-50 text-amber-700',
                navy: 'bg-navy-50 text-navy-800',
                red: 'bg-red-50 text-red-700',
              };
              return (
                <button
                  key={action.title}
                  type="button"
                  onClick={action.onClick}
                  className="group flex w-full items-start gap-3 rounded-none border border-slate-200/80 bg-white px-3 py-3 text-left transition hover:border-emerald-400/50 hover:bg-slate-50/60 hover:shadow-[0_0_22px_-12px_rgba(0,240,255,0.5)]"
                >
                  <span className={cn('mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg', toneClasses[action.tone])}>
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[12.5px] font-extrabold leading-snug text-navy-950">{action.title}</span>
                    <span className="mt-1 line-clamp-2 block text-[11.5px] leading-relaxed text-slate-500">{action.description}</span>
                    <span className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-bold text-navy-700">
                      {action.cta}
                      <ArrowRight className="h-3 w-3 transition group-hover:translate-x-0.5" aria-hidden="true" />
                    </span>
                  </span>
                </button>
              );
            })}
          </div>

          {topOffer && (
            <div className="mt-4 rounded-none border border-cyan-500/25 bg-gradient-to-br from-cyan-50/70 to-white p-3.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[10px] font-extrabold uppercase tracking-[0.11em] text-navy-600">Best lender match</p>
                <Badge tone="emerald">{topOffer.matchLabel}</Badge>
              </div>
              <div className="mt-2 flex items-center gap-2.5">
                <span
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[10px] font-extrabold"
                  style={{ backgroundColor: getLender(topOffer.lenderId).bg, color: getLender(topOffer.lenderId).color }}
                >
                  {topOffer.lenderShort}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[12.5px] font-extrabold text-navy-950">{topOffer.lenderName}</p>
                  <p className="truncate text-[11px] font-medium text-slate-500">{topOffer.productName}</p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-[15px] font-extrabold text-emerald-700">~{topOffer.approvalProbability}%</p>
                  <p className="text-[10px] font-semibold text-slate-400">est. odds</p>
                </div>
              </div>
              <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px] font-semibold text-slate-500">
                <span>Up to {formatLakhs(topOffer.maxLimit)} · {topOffer.rateMin.toFixed(2)}–{topOffer.rateMax.toFixed(2)}% p.a.</span>
                <button
                  type="button"
                  onClick={() => navigate('credit')}
                  className="inline-flex items-center gap-1 font-bold text-navy-800 hover:underline"
                >
                  Offers
                  <ArrowRight className="h-3 w-3" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Bottom row */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Vault health */}
        <section className="card tech-corner-bracket relative flex h-full flex-col p-5 shadow-[0_0_42px_-30px_rgba(0,255,157,0.6)]">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-[15px] font-extrabold tracking-tight text-navy-950">Vault health</h3>
              <p className="mt-0.5 text-[12px] font-medium text-slate-500">SHA-256 verified document locker</p>
            </div>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
              <FileText className="h-[18px] w-[18px]" aria-hidden="true" />
            </span>
          </div>
          <div className="mt-4 grid grid-cols-3 gap-2">
            <div className="rounded-xl bg-emerald-50/70 px-3 py-2.5 text-center">
              <p className="text-[20px] font-extrabold leading-none text-emerald-700">{verifiedDocs.length}</p>
              <p className="mt-1 text-[10px] font-bold uppercase tracking-wider text-emerald-800/70">Verified</p>
            </div>
            <div className="rounded-xl bg-amber-50/70 px-3 py-2.5 text-center">
              <p className="text-[20px] font-extrabold leading-none text-amber-700">{reviewDocs.length}</p>
              <p className="mt-1 text-[10px] font-bold uppercase tracking-wider text-amber-800/70">Review</p>
            </div>
            <div className="rounded-xl bg-slate-100 px-3 py-2.5 text-center">
              <p className="text-[20px] font-extrabold leading-none text-slate-700">{missingDocs.length}</p>
              <p className="mt-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">Missing</p>
            </div>
          </div>
          <div className="mt-4 flex-1">
            {missingDocs.length > 0 ? (
              <>
                <p className="text-[11.5px] font-bold text-slate-600">Missing from the core lender set</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {missingDocs.map((category) => (
                    <Badge key={category} tone="amber">
                      {category}
                    </Badge>
                  ))}
                </div>
                <p className="mt-2.5 text-[11.5px] leading-relaxed text-slate-500">
                  Fetch missing records from the EntityLocker / GSTN sandbox or upload certified copies to complete the set.
                </p>
              </>
            ) : (
              <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50/60 px-3 py-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                <p className="text-[11.5px] leading-relaxed text-emerald-900">
                  All six core lender documents are present and hash-verified.
                </p>
              </div>
            )}
          </div>
          <Button variant="secondary" size="sm" className="mt-4 w-full" onClick={() => navigate('locker')}>
            Manage documents
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
        </section>

        {/* Active consents */}
        <section className="card tech-corner-bracket relative flex h-full flex-col p-5 shadow-[0_0_42px_-30px_rgba(0,255,157,0.6)]">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-[15px] font-extrabold tracking-tight text-navy-950">Active consents</h3>
              <p className="mt-0.5 text-[12px] font-medium text-slate-500">Who can see what, right now</p>
            </div>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-700">
              <Lock className="h-[18px] w-[18px]" aria-hidden="true" />
            </span>
          </div>
          <div className="mt-4 flex-1 space-y-2.5">
            {activeConsents.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/60 px-3.5 py-4 text-center">
                <p className="text-[12.5px] font-bold text-navy-950">No active consent grants</p>
                <p className="mt-1 text-[11.5px] leading-relaxed text-slate-500">
                  Lenders cannot see any documents until you grant scoped, time-bound access.
                </p>
              </div>
            ) : (
              activeConsents.slice(0, 2).map((consent) => {
                const lender = getLender(consent.lenderId);
                return (
                  <div key={consent.id} className="rounded-xl border border-slate-200/80 bg-white px-3 py-3">
                    <div className="flex items-center gap-2.5">
                      <span
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[9.5px] font-extrabold"
                        style={{ backgroundColor: lender.bg, color: lender.color }}
                      >
                        {lender.short}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[12.5px] font-extrabold text-navy-950">{lender.name}</p>
                        <p className="mt-0.5 flex items-center gap-1 text-[10.5px] font-semibold text-slate-500">
                          <Clock className="h-3 w-3" aria-hidden="true" />
                          {formatExpiryRemaining(consent.expiresAt, now)}
                          {consent.readOnly && <span>· Read-only</span>}
                        </p>
                      </div>
                      <Badge tone="emerald" dot>
                        Active
                      </Badge>
                    </div>
                    <div className="mt-2.5 flex flex-wrap gap-1">
                      {consent.scopes.slice(0, 3).map((scopeId) => (
                        <span key={scopeId} className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600">
                          {getScope(scopeId).shortLabel}
                        </span>
                      ))}
                      {consent.scopes.length > 3 && (
                        <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-500">
                          +{consent.scopes.length - 3}
                        </span>
                      )}
                    </div>
                    <p className="mt-2.5 text-[10.5px] font-semibold text-slate-400">
                      RLS-enforced access for {consent.lenderEmail ?? 'the banker email on record'} — revoke any time in Consent Manager.
                    </p>
                  </div>
                );
              })
            )}
          </div>
          <div className="mt-4 flex gap-2">
            <Button variant="secondary" size="sm" className="flex-1" onClick={() => navigate('consents')}>
              Manage consents
            </Button>
            <Button variant="primary" size="sm" className="flex-1" onClick={() => openConsentComposer()}>
              Grant consent
            </Button>
          </div>
        </section>

        {/* Compliance calendar */}
        <section className="card tech-corner-bracket relative flex h-full flex-col p-5 shadow-[0_0_42px_-30px_rgba(0,255,157,0.6)]">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-[15px] font-extrabold tracking-tight text-navy-950">Compliance calendar</h3>
              <p className="mt-0.5 text-[12px] font-medium text-slate-500">
                Net GST payable for {taxSummary.periodLabel}: {formatLakhs(taxSummary.netPayable)}
              </p>
            </div>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
              <Receipt className="h-[18px] w-[18px]" aria-hidden="true" />
            </span>
          </div>
          <div className="mt-4 flex-1 space-y-2">
            {unpaidFilings.length === 0 ? (
              <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50/60 px-3 py-3">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                <p className="text-[12px] leading-relaxed text-emerald-900">All tracked filings and challans are paid.</p>
              </div>
            ) : (
              unpaidFilings.map((filing) => {
                const days = getDaysUntil(filing.dueDate, now);
                const overdue = days < 0;
                const soon = days >= 0 && days <= 7;
                return (
                  <div
                    key={filing.id}
                    className="flex items-center gap-3 rounded-xl border border-slate-200/80 bg-white px-3 py-2.5"
                  >
                    <span
                      className={cn(
                        'h-2 w-2 shrink-0 rounded-full',
                        overdue ? 'bg-red-500' : soon ? 'bg-amber-500' : 'bg-slate-300',
                      )}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[12px] font-extrabold text-navy-950">
                        {filing.type} · {filing.periodLabel}
                      </p>
                      <p className="mt-0.5 text-[10.5px] font-medium text-slate-500">
                        Due {formatDate(filing.dueDate)} · {formatLakhs(filing.amount)}
                      </p>
                    </div>
                    <span
                      className={cn(
                        'shrink-0 rounded-full px-2 py-0.5 text-[10px] font-extrabold',
                        overdue
                          ? 'bg-red-50 text-red-700'
                          : soon
                            ? 'bg-amber-50 text-amber-800'
                            : 'bg-slate-100 text-slate-600',
                      )}
                    >
                      {formatCountdown(days)}
                    </span>
                  </div>
                );
              })
            )}
          </div>
          <Button variant="secondary" size="sm" className="mt-4 w-full" onClick={() => navigate('compliance')}>
            Open Compliance Copilot
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
        </section>
      </div>
    </div>
  );
}

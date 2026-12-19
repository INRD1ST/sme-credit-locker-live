import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BadgeCheck,
  Loader2,
  Package,
  PiggyBank,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Umbrella,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { computeStockDP } from '../lib/stock';
import { evaluateInsurance } from '../lib/insurance';
import { formatDate, formatLakhs, formatNumberIN, formatPct, round2 } from '../lib/format';
import { fetchLenderBidsForRfqs, fetchOwnerLoanRfqs } from '../lib/supabaseStore';
import type { LenderBid, LoanRfq } from '../types';
import { Badge, ProgressBar, cn } from './ui';

const MSME_CC_BENCHMARK_PCT = 11.25;

export function NpaShieldPanel() {
  const { profile, analytics, now, appUser, role } = useApp();
  const [rfqs, setRfqs] = useState<LoanRfq[]>([]);
  const [bids, setBids] = useState<LenderBid[]>([]);
  const [auctionLoading, setAuctionLoading] = useState(true);
  const [auctionError, setAuctionError] = useState<string | null>(null);

  const loadAuctions = useCallback(async () => {
    if (role !== 'sme') {
      setAuctionLoading(false);
      return;
    }
    setAuctionLoading(true);
    setAuctionError(null);
    try {
      const list = await fetchOwnerLoanRfqs(appUser.id);
      setRfqs(list);
      if (list.length > 0) {
        try {
          setBids(await fetchLenderBidsForRfqs(list.map((rfq) => rfq.id)));
        } catch {
          setBids([]);
        }
      } else {
        setBids([]);
      }
    } catch (error) {
      setAuctionError(error instanceof Error ? error.message : 'Could not load auction results.');
    } finally {
      setAuctionLoading(false);
    }
  }, [appUser.id, role]);

  useEffect(() => {
    void loadAuctions();
  }, [loadAuctions, profile.id]);

  /* ---------------- 1. RBI IRACP 90-day Stock & DP Guard ---------------- */
  const stockDP = useMemo(() => computeStockDP(profile.stockStatement, now), [profile.stockStatement, now]);
  const stockTone: 'emerald' | 'amber' | 'red' =
    stockDP.staleness === 'stale' ? 'red' : stockDP.staleness === 'approaching' ? 'amber' : 'emerald';
  const stockAgePct = Math.max(0, Math.min(100, (stockDP.statementAgeDays / 90) * 100));
  const dpAtRiskRupees = Math.round(Math.max(0, stockDP.finalDrawingPower) * 100000);
  const daysToStale = stockDP.daysToStale;
  const stockStatusLabel =
    stockDP.staleness === 'stale' ? 'Stale — DP at risk' : stockDP.staleness === 'approaching' ? 'Approaching 90-day limit' : 'Fresh & protected';
  const stockStatementDate = profile.stockStatement.statementDate;
  const stockNarrative =
    stockDP.staleness === 'stale'
      ? `Statement dated ${formatDate(stockStatementDate)} is ${stockDP.statementAgeDays} days old — beyond the 90-day RBI IRACP norm. ₹${formatNumberIN(dpAtRiskRupees, 0)} of Drawing Power is at risk until you refresh the stock & receivables statement.`
      : stockDP.staleness === 'approaching'
        ? `Statement is ${stockDP.statementAgeDays} days old with ${daysToStale} day(s) remaining. Refresh before the 90-day limit to protect ₹${formatNumberIN(dpAtRiskRupees, 0)} of Drawing Power.`
        : `Statement is ${stockDP.statementAgeDays} days old with ${daysToStale} day(s) remaining before the 90-day RBI IRACP limit. Drawing Power of ₹${formatNumberIN(dpAtRiskRupees, 0)} is protected.`;

  /* ---------------- 2. Insurance & Hypothecation Guard ---------------- */
  const insurance = useMemo(() => evaluateInsurance(profile, now), [profile, now]);
  const policy = insurance.policy;
  const shortfallRupees = Math.round(Math.max(0, insurance.shortfallLakhs) * 100000);
  const insuranceTone: 'emerald' | 'amber' | 'red' =
    insurance.policyStatus === 'expired' || insurance.coverageStatus === 'underinsured'
      ? 'red'
      : insurance.policyStatus === 'none' ||
          insurance.policyStatus === 'renewal_due' ||
          insurance.coverageStatus === 'minor_underinsurance' ||
          insurance.clauseStatus !== 'active'
        ? 'amber'
        : 'emerald';
  const insuranceStatusLabel =
    insurance.policyStatus === 'expired'
      ? 'Policy expired'
      : insurance.policyStatus === 'renewal_due'
        ? `Renewal due in ${Math.max(0, insurance.daysToRenewal)} day(s)`
        : insurance.policyStatus === 'none'
          ? 'No policy on file'
          : insurance.coverageStatus === 'underinsured'
            ? 'Underinsured'
            : insurance.coverageStatus === 'minor_underinsurance'
              ? 'Minor underinsurance'
              : insurance.clauseStatus !== 'active'
                ? 'Hypothecation clause needs attention'
                : 'Cover & clause aligned';
  const policyExpiryLabel = policy ? formatDate(policy.renewalDate) : '—';
  const daysToExpiryLabel = policy
    ? insurance.daysToRenewal >= 0
      ? `${insurance.daysToRenewal} day(s) left`
      : `${Math.abs(insurance.daysToRenewal)} day(s) overdue`
    : 'No active policy';

  /* ---------------- 3. Reverse Auction Savings Meter ---------------- */
  const auctionSavings = useMemo(() => {
    const awardedRfq = rfqs.find((rfq) => rfq.status === 'awarded' && rfq.winningBidId);
    const winningBid = awardedRfq ? bids.find((bid) => bid.id === awardedRfq.winningBidId) : undefined;
    const activeRfqIds = new Set(rfqs.filter((rfq) => rfq.status !== 'cancelled').map((rfq) => rfq.id));
    const bestBid = [...bids]
      .filter((bid) => bid.status !== 'rejected' && activeRfqIds.has(bid.rfqId))
      .sort((a, b) => a.roiPct - b.roiPct)[0];

    let basis: 'winning' | 'best_bid' | 'preview' = 'preview';
    let principalLakhs = 0;
    let roiPct = MSME_CC_BENCHMARK_PCT;
    let lenderName = '';
    let sourceLabel = '';

    if (winningBid && awardedRfq) {
      basis = 'winning';
      principalLakhs = winningBid.offeredAmountLakhs || awardedRfq.requestedAmountLakhs;
      roiPct = winningBid.roiPct;
      lenderName = winningBid.lenderName;
      sourceLabel = `Winning bid · ${awardedRfq.anonymousCode}`;
    } else if (bestBid) {
      const rfq = rfqs.find((item) => item.id === bestBid.rfqId);
      basis = 'best_bid';
      principalLakhs = bestBid.offeredAmountLakhs || rfq?.requestedAmountLakhs || 0;
      roiPct = bestBid.roiPct;
      lenderName = bestBid.lenderName;
      sourceLabel = `Best live auction bid${rfq ? ` · ${rfq.anonymousCode}` : ''}`;
    } else {
      const wcEligible = analytics.exposure.products.find((product) => product.id === 'wc')?.eligible ?? 0;
      principalLakhs = profile.voiceLoanRequirementLakhs || wcEligible || analytics.exposure.total || 0;
      const bestOffer = analytics.offers[0];
      roiPct = bestOffer?.rateMin ?? MSME_CC_BENCHMARK_PCT;
      lenderName = bestOffer ? `${bestOffer.lenderName} · ${bestOffer.productName}` : 'MSME CC benchmark';
      sourceLabel = 'Readiness preview — best matched offer vs 11.25% MSME CC benchmark';
    }

    const rateDiff = round2(MSME_CC_BENCHMARK_PCT - roiPct);
    const savingsBps = Math.max(0, Math.round(rateDiff * 100));
    const annualSavingsRupees = Math.max(0, Math.round(principalLakhs * 100000 * (rateDiff / 100)));
    const threeYearSavingsRupees = annualSavingsRupees * 3;
    return {
      basis,
      principalLakhs,
      roiPct,
      lenderName,
      sourceLabel,
      rateDiff,
      savingsBps,
      annualSavingsRupees,
      threeYearSavingsRupees,
    };
  }, [rfqs, bids, analytics, profile.voiceLoanRequirementLakhs]);

  const overallHealthy = stockTone === 'emerald' && insuranceTone === 'emerald';

  return (
    <section className="space-y-4">
      {/* NPA Shield header */}
      <div className="relative overflow-hidden rounded-3xl border border-emerald-300/20 bg-gradient-to-br from-[#0B1626] via-[#0F2135] to-[#0C2A2B] p-5 text-white shadow-passport sm:p-6">
        <div className="hero-grid pointer-events-none absolute inset-0 opacity-40" aria-hidden="true" />
        <div className="relative z-10 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex items-start gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-emerald-300/25 bg-emerald-400/15 text-emerald-200">
              <ShieldAlert className="h-[22px] w-[22px]" aria-hidden="true" />
            </span>
            <div>
              <p className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.06] px-3 py-1 text-[10px] font-extrabold uppercase tracking-[0.12em] text-emerald-200">
                Post-sanction protection · Get Funded
              </p>
              <h2 className="mt-2 text-[21px] font-extrabold leading-tight tracking-tight sm:text-[25px]">NPA Shield &amp; Savings</h2>
              <p className="mt-1 max-w-3xl text-[12px] leading-relaxed text-slate-200/90">
                Keep your sanctioned credit line healthy: guard the 90-day RBI IRACP stock freshness, track insurance &amp; hypothecation cover, and measure the
                interest your reverse loan auction saved against the 11.25% MSME cash-credit benchmark.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Badge tone={overallHealthy ? 'emerald' : 'amber'} className="!bg-white/10 !text-white !ring-white/15">
              {overallHealthy ? <ShieldCheck className="h-3 w-3" aria-hidden="true" /> : <AlertTriangle className="h-3 w-3" aria-hidden="true" />}
              {overallHealthy ? 'NPA Shield healthy' : 'NPA Shield needs attention'}
            </Badge>
            <span className="rounded-full border border-white/10 bg-white/[0.06] px-2.5 py-1 text-[10px] font-semibold text-slate-200">
              Live from your vault
            </span>
          </div>
        </div>

        <div className="relative z-10 mt-5 grid grid-cols-1 gap-2.5 border-t border-white/10 pt-4 sm:grid-cols-3">
          <div className="rounded-xl border border-white/10 bg-white/[0.05] px-3.5 py-3">
            <p className="text-[9px] font-extrabold uppercase tracking-[0.12em] text-slate-300">Drawing Power at risk</p>
            <p className={cn('mt-1 text-[20px] font-extrabold leading-none', stockTone === 'red' ? 'text-red-300' : stockTone === 'amber' ? 'text-amber-200' : 'text-emerald-200')}>
              ₹{formatNumberIN(dpAtRiskRupees, 0)}
            </p>
            <p className="mt-1 text-[10px] font-medium text-slate-300">{stockStatusLabel}</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/[0.05] px-3.5 py-3">
            <p className="text-[9px] font-extrabold uppercase tracking-[0.12em] text-slate-300">Underinsurance gap</p>
            <p className={cn('mt-1 text-[20px] font-extrabold leading-none', shortfallRupees > 0 ? 'text-amber-200' : 'text-emerald-200')}>
              ₹{formatNumberIN(shortfallRupees, 0)}
            </p>
            <p className="mt-1 text-[10px] font-medium text-slate-300">{insuranceStatusLabel}</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/[0.05] px-3.5 py-3">
            <p className="text-[9px] font-extrabold uppercase tracking-[0.12em] text-slate-300">3-year auction savings</p>
            <p className="mt-1 text-[20px] font-extrabold leading-none text-emerald-200">₹{formatNumberIN(auctionSavings.threeYearSavingsRupees, 0)}</p>
            <p className="mt-1 text-[10px] font-medium text-slate-300">
              {auctionSavings.savingsBps > 0 ? `${auctionSavings.savingsBps} bps below 11.25% benchmark` : 'At / above 11.25% benchmark'}
            </p>
          </div>
        </div>
      </div>

      {/* Three guards */}
      <div className="grid gap-4 lg:grid-cols-3">
        {/* 1. Stock & DP Guard */}
        <article className="card flex flex-col p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <span
                className={cn(
                  'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl',
                  stockTone === 'emerald' ? 'bg-emerald-50 text-emerald-700' : stockTone === 'amber' ? 'bg-amber-50 text-amber-700' : 'bg-red-50 text-red-700',
                )}
              >
                <Package className="h-[18px] w-[18px]" aria-hidden="true" />
              </span>
              <div>
                <p className="text-[10px] font-extrabold uppercase tracking-[0.11em] text-slate-400">RBI IRACP · 90-Day Guard</p>
                <h3 className="mt-0.5 text-[14.5px] font-extrabold tracking-tight text-[#0F172A]">Stock &amp; DP Guard</h3>
              </div>
            </div>
            <Badge tone={stockTone} dot className="shrink-0">
              {stockDP.staleness === 'fresh' ? 'Fresh' : stockDP.staleness === 'approaching' ? 'Approaching' : 'Stale'}
            </Badge>
          </div>

          <div className="mt-4 rounded-2xl border border-slate-200 bg-slate-50/70 px-4 py-3.5">
            <div className="flex items-end justify-between gap-2">
              <div>
                <p className="text-[9.5px] font-extrabold uppercase tracking-[0.1em] text-slate-400">Days remaining</p>
                <p className={cn('mt-0.5 text-[28px] font-extrabold leading-none', stockTone === 'red' ? 'text-red-700' : stockTone === 'amber' ? 'text-amber-700' : 'text-emerald-700')}>
                  {daysToStale >= 0 ? daysToStale : `+${Math.abs(daysToStale)}`}
                  <span className="ml-1 text-[11px] font-bold text-slate-500">{daysToStale >= 0 ? 'days left' : 'days overdue'}</span>
                </p>
              </div>
              <div className="text-right">
                <p className="text-[9.5px] font-extrabold uppercase tracking-[0.1em] text-slate-400">Drawing Power</p>
                <p className="mt-0.5 text-[15px] font-extrabold text-[#0F172A]">{formatLakhs(stockDP.finalDrawingPower)}</p>
                <p className="text-[10px] font-semibold text-slate-500">₹{formatNumberIN(dpAtRiskRupees, 0)} at risk</p>
              </div>
            </div>
            <div className="mt-3">
              <ProgressBar value={stockAgePct} tone={stockTone} height="h-2" label="Stock statement age toward 90-day RBI IRACP limit" />
              <div className="mt-1 flex justify-between text-[9.5px] font-bold text-slate-400">
                <span>{stockDP.statementAgeDays} days old</span>
                <span>90-day limit</span>
              </div>
            </div>
          </div>

          <p className="mt-3 flex-1 text-[11.5px] leading-relaxed text-slate-600">{stockNarrative}</p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <div className="rounded-xl border border-slate-200 bg-white px-3 py-2">
              <p className="text-[9px] font-extrabold uppercase tracking-[0.1em] text-slate-400">Statement date</p>
              <p className="mt-0.5 text-[11.5px] font-extrabold text-[#0F172A]">{formatDate(stockStatementDate)}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white px-3 py-2">
              <p className="text-[9px] font-extrabold uppercase tracking-[0.1em] text-slate-400">Eligible receivables</p>
              <p className="mt-0.5 text-[11.5px] font-extrabold text-[#0F172A]">{formatLakhs(stockDP.eligibleReceivables)}</p>
            </div>
          </div>
        </article>

        {/* 2. Insurance & Hypothecation Guard */}
        <article className="card flex flex-col p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <span
                className={cn(
                  'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl',
                  insuranceTone === 'emerald' ? 'bg-emerald-50 text-emerald-700' : insuranceTone === 'amber' ? 'bg-amber-50 text-amber-700' : 'bg-red-50 text-red-700',
                )}
              >
                <Umbrella className="h-[18px] w-[18px]" aria-hidden="true" />
              </span>
              <div>
                <p className="text-[10px] font-extrabold uppercase tracking-[0.11em] text-slate-400">BSUS / BLUS Policy Guard</p>
                <h3 className="mt-0.5 text-[14.5px] font-extrabold tracking-tight text-[#0F172A]">Insurance &amp; Hypothecation Guard</h3>
              </div>
            </div>
            <Badge tone={insuranceTone} dot className="shrink-0">
              {insuranceTone === 'emerald' ? 'Protected' : insuranceTone === 'amber' ? 'Action due' : 'At risk'}
            </Badge>
          </div>

          <div className="mt-4 rounded-2xl border border-slate-200 bg-slate-50/70 px-4 py-3.5">
            <div className="flex items-end justify-between gap-2">
              <div>
                <p className="text-[9.5px] font-extrabold uppercase tracking-[0.1em] text-slate-400">Policy expiry</p>
                <p className="mt-0.5 text-[14px] font-extrabold text-[#0F172A]">{policyExpiryLabel}</p>
                <p className={cn('mt-0.5 text-[10.5px] font-bold', insuranceTone === 'red' ? 'text-red-700' : insuranceTone === 'amber' ? 'text-amber-700' : 'text-emerald-700')}>
                  {daysToExpiryLabel}
                </p>
              </div>
              <div className="text-right">
                <p className="text-[9.5px] font-extrabold uppercase tracking-[0.1em] text-slate-400">Underinsurance gap</p>
                <p className={cn('mt-0.5 text-[18px] font-extrabold leading-none', shortfallRupees > 0 ? 'text-amber-700' : 'text-emerald-700')}>
                  ₹{formatNumberIN(shortfallRupees, 0)}
                </p>
                <p className="mt-1 text-[10px] font-semibold text-slate-500">
                  {policy ? `${formatLakhs(policy.sumInsuredLakhs)} insured` : 'No policy'}
                </p>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Badge tone={insurance.clauseStatus === 'active' ? 'emerald' : insurance.clauseStatus === 'needs_update' ? 'amber' : 'red'}>
                <BadgeCheck className="h-3 w-3" aria-hidden="true" />
                {insurance.clauseStatus === 'active' ? 'Hypothecation clause active' : insurance.clauseStatus === 'needs_update' ? 'Clause needs update' : 'Clause missing'}
              </Badge>
              <span className="text-[10px] font-semibold text-slate-500">
                {insurance.requirement.coverType} · Loss Payee: {insurance.requirement.hypothecationBankName}
              </span>
            </div>
          </div>

          <p className="mt-3 text-[11.5px] leading-relaxed text-slate-600">
            {policy ? (
              <>
                <strong className="font-bold text-[#0F172A]">{policy.insurerName}</strong> · {policy.planName} (Policy {policy.policyNumber}). {insurance.underinsuranceMessage}
              </>
            ) : (
              insurance.underinsuranceMessage
            )}
          </p>
          <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500">{insurance.clauseMessage}</p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <div className="rounded-xl border border-slate-200 bg-white px-3 py-2">
              <p className="text-[9px] font-extrabold uppercase tracking-[0.1em] text-slate-400">Insurable assets</p>
              <p className="mt-0.5 text-[11.5px] font-extrabold text-[#0F172A]">{formatLakhs(insurance.insurableAssetsLakhs)}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white px-3 py-2">
              <p className="text-[9px] font-extrabold uppercase tracking-[0.1em] text-slate-400">Shortfall</p>
              <p className="mt-0.5 text-[11.5px] font-extrabold text-[#0F172A]">
                {insurance.shortfallLakhs > 0 ? `${formatLakhs(insurance.shortfallLakhs)} (${formatPct(insurance.shortfallPct)})` : 'Nil'}
              </p>
            </div>
          </div>
        </article>

        {/* 3. Reverse Auction Savings Meter */}
        <article className="card flex flex-col p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                <PiggyBank className="h-[18px] w-[18px]" aria-hidden="true" />
              </span>
              <div>
                <p className="text-[10px] font-extrabold uppercase tracking-[0.11em] text-slate-400">Auction vs 11.25% benchmark</p>
                <h3 className="mt-0.5 text-[14.5px] font-extrabold tracking-tight text-[#0F172A]">Reverse Auction Savings Meter</h3>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void loadAuctions()}
              disabled={auctionLoading}
              className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 transition hover:border-slate-300 hover:text-navy-900 disabled:opacity-50"
              aria-label="Refresh auction results"
              title="Refresh auction results"
            >
              <RefreshCw className={cn('h-3.5 w-3.5', auctionLoading && 'animate-spin')} aria-hidden="true" />
            </button>
          </div>

          {auctionLoading && rfqs.length === 0 ? (
            <div className="mt-4 flex flex-1 items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-slate-50/70 px-4 py-8 text-[11.5px] font-semibold text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              Loading auction results…
            </div>
          ) : (
            <>
              <div className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50/60 px-4 py-3.5">
                <p className="text-[9.5px] font-extrabold uppercase tracking-[0.1em] text-emerald-700">Estimated annual interest saved</p>
                <p className="mt-1 text-[28px] font-extrabold leading-none tracking-tight text-[#0F172A]">
                  ₹{formatNumberIN(auctionSavings.annualSavingsRupees, 0)}
                </p>
                <p className="mt-1.5 text-[11px] font-semibold text-slate-600">
                  3-Year Total Savings: <strong className="font-extrabold text-emerald-800">₹{formatNumberIN(auctionSavings.threeYearSavingsRupees, 0)}</strong>
                </p>
              </div>

              <div className="mt-3 grid grid-cols-3 gap-2">
                <div className="rounded-xl border border-slate-200 bg-white px-2.5 py-2">
                  <p className="text-[8.5px] font-extrabold uppercase tracking-[0.08em] text-slate-400">Your ROI</p>
                  <p className="mt-0.5 text-[13px] font-extrabold text-emerald-700">{formatPct(auctionSavings.roiPct, 2)}</p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white px-2.5 py-2">
                  <p className="text-[8.5px] font-extrabold uppercase tracking-[0.08em] text-slate-400">Benchmark</p>
                  <p className="mt-0.5 text-[13px] font-extrabold text-[#0F172A]">{formatPct(MSME_CC_BENCHMARK_PCT, 2)}</p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white px-2.5 py-2">
                  <p className="text-[8.5px] font-extrabold uppercase tracking-[0.08em] text-slate-400">Saved</p>
                  <p className="mt-0.5 text-[13px] font-extrabold text-emerald-700">{auctionSavings.savingsBps} bps</p>
                </div>
              </div>

              <div className="mt-3 space-y-1.5 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-3 text-[11px]">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-slate-500">Facility amount</span>
                  <span className="font-mono font-extrabold text-[#0F172A]">{formatLakhs(auctionSavings.principalLakhs)}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-slate-500">Rate basis</span>
                  <span className="text-right font-bold text-[#0F172A]">{auctionSavings.lenderName || '—'}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-slate-500">Basis</span>
                  <span className="text-right font-semibold text-slate-600">{auctionSavings.sourceLabel}</span>
                </div>
              </div>

              <p className="mt-3 flex-1 text-[10.5px] leading-relaxed text-slate-500">
                Compares your {auctionSavings.basis === 'winning' ? 'winning' : auctionSavings.basis === 'best_bid' ? 'best live' : 'best matched offer'} ROI against the standard
                Indian MSME cash-credit benchmark of 11.25% p.a. Savings = facility amount × (11.25% − your ROI). Indicative only — actual interest depends on utilisation and
                lender terms.
              </p>
              {auctionError && <p className="mt-2 text-[10.5px] font-semibold text-amber-700">{auctionError}</p>}
            </>
          )}
        </article>
      </div>

      <p className="flex items-start gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-[10.5px] leading-relaxed text-slate-500">
        <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
        NPA Shield is a borrower-side early-warning guard. Refresh the stock statement every 90 days (RBI IRACP), keep the BSUS/BLUS policy and bank Loss Payee clause current, and
        use the savings meter to track the value of competitive blind bidding. It is decision support, not a lender sanction or guarantee.
      </p>
    </section>
  );
}

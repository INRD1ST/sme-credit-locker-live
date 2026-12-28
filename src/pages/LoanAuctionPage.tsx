import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  BadgeCheck,
  CheckCircle2,
  Clock,
  EyeOff,
  Gavel,
  Loader2,
  Lock,
  RefreshCw,
  ShieldCheck,
  Timer,
  Trophy,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  AUCTION_FACILITY_TYPES,
  buildAnonymizedAuctionMetrics,
  effectiveAllInCostPct,
} from '../lib/auction';
import { computeWorkingCapital, resolveCmaState } from '../lib/cma';
import { fetchLenderBidsForRfqs, fetchOwnerLoanRfqs } from '../lib/supabaseStore';
import {
  formatDate,
  formatDateTime,
  formatLakhs,
  formatNumberIN,
  formatPct,
  shortHash,
} from '../lib/format';
import type { LenderBid, LoanRfq } from '../types';
import { LoanAuctionPulseVisual } from '../components/CreditPipelineAnimation';
import { NpaShieldPanel } from '../components/NpaShieldPanel';
import { Badge, Button, cn, type BadgeTone } from '../components/ui';

function rfqStatusMeta(rfq: LoanRfq): { label: string; tone: BadgeTone } {
  const expired = rfq.expiresAt ? new Date(rfq.expiresAt).getTime() <= Date.now() : false;
  if (rfq.status === 'awarded') return { label: 'Awarded', tone: 'emerald' };
  if (rfq.status === 'cancelled' || rfq.status === 'closed') return { label: 'Closed', tone: 'slate' };
  if (rfq.status === 'open' && expired) return { label: 'Expired', tone: 'amber' };
  return { label: 'Open · accepting bids', tone: 'sky' };
}

function HiddenField({ label }: { label: string }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2">
      <span className="text-[10.5px] font-bold text-slate-500">{label}</span>
      <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-extrabold tracking-[0.14em] text-slate-400">
        <Lock className="h-3 w-3" aria-hidden="true" />
        ████████
      </span>
    </div>
  );
}

export function LoanAuctionPage() {
  const {
    profile,
    analytics,
    state,
    now,
    appUser,
    publishLoanRfq,
    awardLoanAuction,
    cancelLoanRfq,
    toast,
  } = useApp();
  const cmaState = useMemo(() => resolveCmaState(profile, now), [profile, now]);
  const workingCapital = useMemo(() => computeWorkingCapital(profile, cmaState, now), [profile, cmaState, now]);
  const nayakLimit = workingCapital.nayak.bankWorkingCapitalLakhs;

  const [facilityType, setFacilityType] = useState<string>('Working Capital + Term Loan');
  const [requestedAmount, setRequestedAmount] = useState(() =>
    String(nayakLimit > 0 ? Math.round(nayakLimit * 100) / 100 : 25),
  );
  const [tenureMonths, setTenureMonths] = useState('60');
  const [sector, setSector] = useState(() =>
    profile.segment && !/new business/i.test(profile.segment) ? profile.segment : 'Manufacturing & Trading',
  );
  const [publishing, setPublishing] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [rfqs, setRfqs] = useState<LoanRfq[]>([]);
  const [bids, setBids] = useState<LenderBid[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedRfqId, setSelectedRfqId] = useState<string | null>(null);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);

  useEffect(() => {
    setFacilityType('Working Capital + Term Loan');
    setRequestedAmount(String(nayakLimit > 0 ? Math.round(nayakLimit * 100) / 100 : 25));
    setTenureMonths('60');
    setSector(profile.segment && !/new business/i.test(profile.segment) ? profile.segment : 'Manufacturing & Trading');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile.id]);

  const loadData = useCallback(
    async (preferredId?: string) => {
      try {
        const list = await fetchOwnerLoanRfqs(appUser.id);
        let bidList: LenderBid[] = [];
        try {
          bidList = await fetchLenderBidsForRfqs(list.map((rfq) => rfq.id));
        } catch (bidErr) {
          console.warn('[auction] could not load bids', bidErr);
        }
        setRfqs(list);
        setBids(bidList);
        setError(null);
        setSelectedRfqId((prev) => {
          if (preferredId && list.some((rfq) => rfq.id === preferredId)) return preferredId;
          if (prev && list.some((rfq) => rfq.id === prev)) return prev;
          return list.find((rfq) => rfq.status === 'open')?.id ?? list[0]?.id ?? null;
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not load your loan auctions.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [appUser.id],
  );

  useEffect(() => {
    void loadData();
    const timer = window.setInterval(() => {
      void loadData();
    }, 12000);
    return () => window.clearInterval(timer);
  }, [loadData]);

  const chainEvents = state.chainEvents?.[profile.id] ?? [];
  const latestChainHash = chainEvents.length > 0 ? chainEvents[chainEvents.length - 1].chainHash : 'GENESIS';
  const previewMetrics = useMemo(
    () => buildAnonymizedAuctionMetrics(profile, analytics, latestChainHash, now),
    [profile, analytics, latestChainHash, now],
  );

  const selectedRfq = rfqs.find((rfq) => rfq.id === selectedRfqId) ?? null;
  const selectedBids = useMemo(
    () =>
      bids
        .filter((bid) => bid.rfqId === selectedRfqId)
        .sort((a, b) => effectiveAllInCostPct(a) - effectiveAllInCostPct(b)),
    [bids, selectedRfqId],
  );
  const bidCountByRfq = useMemo(() => {
    const map = new Map<string, number>();
    bids.forEach((bid) => map.set(bid.rfqId, (map.get(bid.rfqId) ?? 0) + 1));
    return map;
  }, [bids]);

  const minRoi = selectedBids.length > 0 ? Math.min(...selectedBids.map((bid) => bid.roiPct)) : null;
  const minAllIn =
    selectedBids.length > 0 ? Math.min(...selectedBids.map((bid) => effectiveAllInCostPct(bid))) : null;
  const minDays = selectedBids.length > 0 ? Math.min(...selectedBids.map((bid) => bid.sanctionDays)) : null;

  const handlePublish = async () => {
    setFormError(null);
    setPublishing(true);
    try {
      const rfq = await publishLoanRfq({
        facilityType,
        requestedAmountLakhs: Number(requestedAmount),
        tenureMonths: Number(tenureMonths),
        sector,
      });
      await loadData(rfq.id);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not publish the loan auction.');
    } finally {
      setPublishing(false);
    }
  };

  const handleAccept = async (rfq: LoanRfq, bid: LenderBid) => {
    setActionBusyId(bid.id);
    try {
      await awardLoanAuction(rfq, bid, bids.filter((item) => item.rfqId === rfq.id));
      await loadData(rfq.id);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not award the auction.', 'error');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleCancel = async (rfq: LoanRfq) => {
    setActionBusyId(rfq.id);
    try {
      await cancelLoanRfq(rfq);
      await loadData(rfq.id);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not close the auction.', 'error');
    } finally {
      setActionBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Hero */}
      <section className="relative overflow-hidden rounded-3xl border border-violet-400/20 bg-gradient-to-br from-[#070B14] via-[#10182E] to-[#1A1335] p-5 text-white shadow-lift sm:p-6">
        <div className="hero-grid pointer-events-none absolute inset-0 opacity-60" aria-hidden="true" />
        <div className="pointer-events-none absolute -left-24 -top-24 h-64 w-64 rounded-full bg-violet-500/20 blur-3xl" aria-hidden="true" />
        <div className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full bg-emerald-400/15 blur-3xl" aria-hidden="true" />
        <div className="relative z-10">
          <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
            <div>
              <p className="inline-flex items-center gap-2 rounded-full border border-violet-300/25 bg-violet-400/10 px-3 py-1 font-mono text-[10px] font-extrabold uppercase tracking-[0.12em] text-violet-200">
                <Gavel className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
                BOM Protocol · Blind Term-Sheet Bidding
              </p>
              <h2 className="mt-3 text-[23px] font-extrabold leading-tight tracking-tight sm:text-[27px]">
                Make banks compete for {profile.shortName}&apos;s credit — without revealing who you are.
              </h2>
              <p className="mt-1.5 max-w-3xl text-[12.5px] leading-relaxed text-slate-200/90">
                Publish a zero-PII anonymized credit teaser. Banks submit blind term sheets with ROI, processing fee, margin and sanction turnaround. Compare the
                Effective All-In Year-1 Cost side-by-side and accept the winner — the full vault is unlocked for only that bank via a 30-day RLS consent.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 xl:shrink-0">
              <Badge tone="emerald" className="!bg-white/10 !text-white !ring-white/15">
                <ShieldCheck className="h-3 w-3 text-emerald-300" aria-hidden="true" />
                Zero-PII until award
              </Badge>
              <Badge tone="violet" className="!bg-violet-400/15 !text-violet-100 !ring-violet-300/25">
                <Lock className="h-3 w-3" aria-hidden="true" />
                RLS-enforced blind bids
              </Badge>
            </div>
          </div>
          <LoanAuctionPulseVisual />
        </div>
      </section>

      {/* Publish + Privacy Shield */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <section className="card p-5 xl:col-span-5">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-navy-900 text-emerald-300">
              <Gavel className="h-[18px] w-[18px]" aria-hidden="true" />
            </span>
            <div>
              <h3 className="text-[15px] font-extrabold tracking-tight text-navy-950">Publish Anonymized Credit Teaser</h3>
              <p className="mt-0.5 text-[11.5px] leading-relaxed text-slate-500">
                Creates a <span className="font-mono">loan_rfqs</span> row visible to Bank / NBRE accounts with only anonymized metrics — no business identity.
              </p>
            </div>
          </div>

          {formError && (
            <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-[11.5px] font-semibold leading-relaxed text-red-800" role="alert">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{formError}</span>
            </div>
          )}

          <div className="mt-4 space-y-3">
            <label className="block">
              <span className="mb-1 block text-[11.5px] font-bold text-slate-700">Facility type</span>
              <select
                value={facilityType}
                onChange={(event) => setFacilityType(event.target.value)}
                className="field h-10 py-2 text-[12.5px] font-bold"
              >
                {AUCTION_FACILITY_TYPES.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </label>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block text-[11.5px] font-bold text-slate-700">Requested amount (₹ Lakhs)</span>
                <input
                  type="number"
                  min={1}
                  step="any"
                  value={requestedAmount}
                  onChange={(event) => setRequestedAmount(event.target.value)}
                  className="field h-10 py-2 text-right font-mono text-[12.5px] font-bold"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[11.5px] font-bold text-slate-700">Tenure (months)</span>
                <input
                  type="number"
                  min={1}
                  max={360}
                  step={1}
                  value={tenureMonths}
                  onChange={(event) => setTenureMonths(event.target.value)}
                  className="field h-10 py-2 text-right font-mono text-[12.5px] font-bold"
                />
              </label>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-navy-100 bg-navy-50/60 px-3 py-2 text-[10.5px] font-medium text-navy-900">
              <span>
                Nayak working capital limit:{' '}
                <strong className="font-mono font-extrabold">{nayakLimit > 0 ? formatLakhs(nayakLimit) : 'Not computed yet'}</strong>
              </span>
              {nayakLimit > 0 && (
                <button
                  type="button"
                  onClick={() => setRequestedAmount(String(Math.round(nayakLimit * 100) / 100))}
                  className="font-extrabold text-navy-800 hover:underline"
                >
                  Use Nayak limit
                </button>
              )}
            </div>

            <label className="block">
              <span className="mb-1 block text-[11.5px] font-bold text-slate-700">Business sector</span>
              <input
                type="text"
                value={sector}
                onChange={(event) => setSector(event.target.value)}
                placeholder="e.g. Auto components manufacturing"
                className="field h-10 py-2 text-[12.5px] font-semibold"
              />
            </label>

            <Button variant="emerald" className="w-full" onClick={() => void handlePublish()} disabled={publishing}>
              {publishing ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Gavel className="h-4 w-4" aria-hidden="true" />}
              {publishing ? 'Publishing anonymized RFQ…' : 'Publish Anonymized Loan Auction'}
            </Button>
            <p className="text-[10.5px] leading-relaxed text-slate-400">
              Auctions stay open for 14 days unless you award a winning bid or close them earlier. You can close / cancel an open RFQ at any time.
            </p>
          </div>
        </section>

        <section className="card overflow-hidden xl:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/70 px-5 py-4">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                <EyeOff className="h-[18px] w-[18px]" aria-hidden="true" />
              </span>
              <div>
                <h3 className="text-[15px] font-extrabold tracking-tight text-navy-950">Privacy Shield Preview</h3>
                <p className="mt-0.5 text-[11.5px] font-medium text-slate-500">
                  What banks see while bidding — every identity field is withheld behind an anonymous code.
                </p>
              </div>
            </div>
            <Badge tone="emerald" dot>
              Zero-PII Guarantee
            </Badge>
          </div>

          <div className="grid gap-4 p-5 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <p className="text-[10px] font-extrabold uppercase tracking-[0.11em] text-slate-400">What banks see</p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <span className="rounded-xl bg-navy-900 px-3 py-1.5 font-mono text-[12px] font-extrabold tracking-[0.1em] text-emerald-300">
                  SME-IND-XXXX
                </span>
                <Badge tone="slate">{previewMetrics.nayak_eligible ? 'Nayak eligible' : 'Review method'}</Badge>
                <Badge tone={previewMetrics.cash_compliance_clean ? 'emerald' : 'amber'} dot>
                  {previewMetrics.cash_compliance_clean ? 'Cash compliance clean' : 'Cash compliance flagged'}
                </Badge>
              </div>
              <p className="mt-1.5 text-[10.5px] font-medium text-slate-500">
                Anonymous code is generated on publish. Facility: <strong className="font-bold text-navy-950">{facilityType}</strong> · Requested{' '}
                <strong className="font-bold text-navy-950">{formatLakhs(Number(requestedAmount) || 0)}</strong> · {tenureMonths || '—'} months ·{' '}
                {profile.state || 'India'} · {sector || 'Sector not set'}
              </p>

              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                {[
                  { label: 'Readiness score', value: `${previewMetrics.readiness_score}/100` },
                  { label: 'Annual GST turnover', value: formatLakhs(previewMetrics.annual_gst_turnover_lakhs) },
                  { label: 'Nayak WC limit', value: formatLakhs(previewMetrics.nayak_limit_lakhs) },
                  { label: 'Collateral value', value: formatLakhs(previewMetrics.collateral_value_lakhs) },
                  { label: 'Gov-verified docs', value: formatNumberIN(previewMetrics.gov_verified_docs_count, 0) },
                  { label: 'CA UDINs', value: formatNumberIN(previewMetrics.ca_udin_count, 0) },
                  { label: 'Cheque bounces', value: formatNumberIN(previewMetrics.cheque_bounces, 0) },
                  {
                    label: 'Audit chain hash',
                    value: previewMetrics.latest_chain_hash === 'GENESIS' ? 'GENESIS' : shortHash(previewMetrics.latest_chain_hash, 8, 6),
                    mono: true,
                  },
                ].map((cell) => (
                  <div key={cell.label} className="rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2">
                    <p className="text-[9px] font-extrabold uppercase tracking-[0.1em] text-slate-400">{cell.label}</p>
                    <p className={cn('mt-1 truncate text-[13px] font-extrabold text-navy-950', cell.mono && 'font-mono text-[11px]')}>{cell.value}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4 lg:col-span-5">
              <p className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-[0.11em] text-emerald-800">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Hidden until you accept a winning bid
              </p>
              <div className="mt-2.5 space-y-2">
                <HiddenField label="Business Name" />
                <HiddenField label="Owner Name" />
                <HiddenField label="PAN" />
                <HiddenField label="GSTIN" />
                <HiddenField label="Email" />
                <HiddenField label="Bank Account" />
              </div>
              <p className="mt-3 text-[10.5px] leading-relaxed text-emerald-900/80">
                <strong className="font-extrabold">Zero-PII guarantee:</strong> the public RFQ carries only the anonymized metrics above plus state, sector, facility and amount.
                Identity and full vault documents unlock for <strong>only the winning bank</strong> when you accept its bid and a 30-day consent is inserted.
              </p>
            </div>
          </div>
        </section>
      </div>

      {error && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-[12px] font-semibold text-red-800" role="alert">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {/* My RFQs */}
      <section className="card tech-corner-bracket relative overflow-hidden border-emerald-500/25 shadow-[0_0_48px_-32px_rgba(0,255,157,0.6)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div>
            <h3 className="text-[15px] font-extrabold tracking-tight text-navy-950">Your Loan Auctions</h3>
            <p className="mt-0.5 text-[11.5px] font-medium text-slate-500">
              Select an auction to compare competing blind bank term sheets. Bids refresh automatically every 12 seconds.
            </p>
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setRefreshing(true);
              void loadData();
            }}
            disabled={refreshing}
          >
            <RefreshCw className={cn('h-3.5 w-3.5', refreshing && 'animate-spin')} aria-hidden="true" />
            Refresh bids
          </Button>
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-2 px-5 py-10 text-[12px] font-semibold text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            Loading your loan auctions…
          </div>
        ) : rfqs.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-10 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-500">
              <Gavel className="h-5 w-5" aria-hidden="true" />
            </div>
            <p className="mt-3 text-[14px] font-extrabold text-navy-950">No loan auctions published yet</p>
            <p className="mt-1 max-w-md text-[12px] leading-relaxed text-slate-500">
              Publish your first anonymized credit teaser above. Banks will see only anonymized metrics and can submit blind term sheets for you to compare.
            </p>
          </div>
        ) : (
          <div className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3 sm:p-5">
            {rfqs.map((rfq) => {
              const status = rfqStatusMeta(rfq);
              const selected = rfq.id === selectedRfqId;
              const bidCount = bidCountByRfq.get(rfq.id) ?? 0;
              const isOpen = rfq.status === 'open' && (!rfq.expiresAt || new Date(rfq.expiresAt).getTime() > Date.now());
              return (
                <article
                  key={rfq.id}
                  className={cn(
                    'tech-corner-bracket relative flex flex-col rounded-none border bg-white p-4 transition',
                    selected
                      ? 'border-emerald-400 shadow-[0_0_28px_-12px_rgba(0,255,157,0.6)] ring-2 ring-emerald-400/35'
                      : 'border-emerald-500/20 hover:border-emerald-400/60 hover:shadow-[0_0_24px_-14px_rgba(0,240,255,0.5)]',
                  )}
                >
                  <button type="button" onClick={() => setSelectedRfqId(rfq.id)} className="text-left">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="rounded-lg bg-navy-900 px-2.5 py-1 font-mono text-[10.5px] font-extrabold tracking-[0.08em] text-emerald-300">
                        {rfq.anonymousCode}
                      </span>
                      <Badge tone={status.tone} dot>
                        {status.label}
                      </Badge>
                    </div>
                    <p className="mt-2.5 text-[13px] font-extrabold leading-snug text-navy-950">{rfq.facilityType}</p>
                    <p className="mt-1 text-[19px] font-extrabold leading-none text-navy-950">{formatLakhs(rfq.requestedAmountLakhs)}</p>
                    <p className="mt-1 text-[10.5px] font-semibold text-slate-500">
                      {rfq.tenureMonths} months · {rfq.sector} · {rfq.state}
                    </p>
                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-extrabold text-slate-600">
                        <Clock className="h-3 w-3" aria-hidden="true" />
                        {bidCount} bid{bidCount === 1 ? '' : 's'}
                      </span>
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-500">
                        Published {formatDate(rfq.createdAt)}
                      </span>
                    </div>
                  </button>
                  <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
                    <span className="text-[10px] font-medium text-slate-400">
                      {rfq.expiresAt ? `Closes ${formatDateTime(rfq.expiresAt)}` : 'No expiry'}
                    </span>
                    {isOpen && (
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={actionBusyId === rfq.id}
                        onClick={() => void handleCancel(rfq)}
                      >
                        {actionBusyId === rfq.id ? (
                          <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                        ) : (
                          <Ban className="h-3 w-3" aria-hidden="true" />
                        )}
                        Close / Cancel
                      </Button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Competing blind offers */}
      {selectedRfq && (
        <section className="card tech-corner-bracket relative overflow-hidden border-emerald-500/25 shadow-[0_0_52px_-30px_rgba(0,240,255,0.6)]">
          <div className="flex flex-col gap-3 border-b border-slate-100 bg-gradient-to-r from-slate-50 via-white to-emerald-50/40 px-5 py-4 lg:flex-row lg:items-start lg:justify-between">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-navy-900 text-emerald-300">
                <Trophy className="h-[18px] w-[18px]" aria-hidden="true" />
              </span>
              <div>
                <h3 className="text-[15px] font-extrabold tracking-tight text-navy-950">
                  Competing Blind Offers — <span className="font-mono">{selectedRfq.anonymousCode}</span>
                </h3>
                <p className="mt-0.5 text-[11.5px] font-medium text-slate-500">
                  {selectedRfq.facilityType} · {formatLakhs(selectedRfq.requestedAmountLakhs)} · {selectedRfq.tenureMonths} months · {selectedRfq.sector},{' '}
                  {selectedRfq.state}. Effective All-In Year-1 Cost % = ROI % + Processing Fee %.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
              <Badge tone={rfqStatusMeta(selectedRfq).tone} dot>
                {rfqStatusMeta(selectedRfq).label}
              </Badge>
              <Badge tone="slate">{selectedBids.length} blind bid{selectedBids.length === 1 ? '' : 's'}</Badge>
            </div>
          </div>

          {selectedBids.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-6 py-10 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-500">
                <Gavel className="h-5 w-5" aria-hidden="true" />
              </div>
              <p className="mt-3 text-[14px] font-extrabold text-navy-950">No blind bids yet</p>
              <p className="mt-1 max-w-md text-[12px] leading-relaxed text-slate-500">
                Banks will appear here as they submit blind term sheets. Click “Refresh bids” or wait for the automatic refresh.
              </p>
            </div>
          ) : (
            <>
              {/* Mobile bid cards */}
              <div className="space-y-3 p-4 md:hidden">
                {selectedBids.map((bid) => {
                  const allIn = effectiveAllInCostPct(bid);
                  const isLowestRoi = minRoi !== null && bid.roiPct === minRoi;
                  const isLowestAllIn = minAllIn !== null && allIn === minAllIn;
                  const isFastest = minDays !== null && bid.sanctionDays === minDays;
                  const isWinner = selectedRfq.status === 'awarded' && selectedRfq.winningBidId === bid.id;
                  const isOpen =
                    selectedRfq.status === 'open' &&
                    (!selectedRfq.expiresAt || new Date(selectedRfq.expiresAt).getTime() > Date.now());
                  const busy = actionBusyId === bid.id;
                  return (
                    <article
                      key={bid.id}
                      className={cn(
                        'tech-corner-bracket relative rounded-none border bg-white p-4 shadow-sm',
                        isWinner ? 'border-emerald-400 bg-emerald-50/40' : 'border-emerald-500/20',
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-[13px] font-extrabold text-navy-950">{bid.lenderName}</p>
                          <p className="mt-0.5 break-all text-[10px] font-medium text-slate-500">{bid.lenderEmail}</p>
                          <p className="mt-0.5 text-[9.5px] font-medium text-slate-400">{formatDateTime(bid.createdAt)}</p>
                        </div>
                        {isWinner && (
                          <Badge tone="emerald" dot className="shrink-0">
                            Winner
                          </Badge>
                        )}
                      </div>

                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {isLowestRoi && (
                          <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-1.5 py-0.5 text-[9px] font-extrabold text-emerald-700 ring-1 ring-inset ring-emerald-600/15">
                            <Trophy className="h-2.5 w-2.5" aria-hidden="true" />
                            Lowest ROI
                          </span>
                        )}
                        {isLowestAllIn && (
                          <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-1.5 py-0.5 text-[9px] font-extrabold text-emerald-700 ring-1 ring-inset ring-emerald-600/15">
                            <BadgeCheck className="h-2.5 w-2.5" aria-hidden="true" />
                            Lowest All-In Cost
                          </span>
                        )}
                        {isFastest && (
                          <span className="inline-flex items-center gap-1 rounded-md bg-sky-50 px-1.5 py-0.5 text-[9px] font-extrabold text-sky-700 ring-1 ring-inset ring-sky-600/15">
                            <Timer className="h-2.5 w-2.5" aria-hidden="true" />
                            Fastest Sanction
                          </span>
                        )}
                      </div>

                      <div className="mt-3 grid grid-cols-2 gap-2">
                        <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-2.5 py-2">
                          <p className="text-[8.5px] font-extrabold uppercase tracking-[0.08em] text-slate-400">Offered</p>
                          <p className="mt-0.5 font-mono text-[13px] font-extrabold text-navy-950">{formatNumberIN(bid.offeredAmountLakhs, 2)} L</p>
                        </div>
                        <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-2.5 py-2">
                          <p className="text-[8.5px] font-extrabold uppercase tracking-[0.08em] text-slate-400">ROI</p>
                          <p className="mt-0.5 font-mono text-[13px] font-extrabold text-navy-950">{formatPct(bid.roiPct, 2)}</p>
                        </div>
                        <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 px-2.5 py-2">
                          <p className="text-[8.5px] font-extrabold uppercase tracking-[0.08em] text-emerald-700">Effective All-In Yr-1</p>
                          <p className="mt-0.5 font-mono text-[13px] font-extrabold text-emerald-700">{formatPct(allIn, 2)}</p>
                        </div>
                        <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-2.5 py-2">
                          <p className="text-[8.5px] font-extrabold uppercase tracking-[0.08em] text-slate-400">Processing fee</p>
                          <p className="mt-0.5 font-mono text-[12px] font-bold text-slate-700">{formatPct(bid.processingFeePct, 2)}</p>
                        </div>
                        <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-2.5 py-2">
                          <p className="text-[8.5px] font-extrabold uppercase tracking-[0.08em] text-slate-400">Margin</p>
                          <p className="mt-0.5 font-mono text-[12px] font-bold text-slate-700">{formatPct(bid.marginPct, 1)}</p>
                        </div>
                        <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-2.5 py-2">
                          <p className="text-[8.5px] font-extrabold uppercase tracking-[0.08em] text-slate-400">Sanction</p>
                          <p className="mt-0.5 font-mono text-[12px] font-bold text-slate-700">{bid.sanctionDays} days</p>
                        </div>
                      </div>

                      <p className="mt-2.5 text-[11px] font-bold text-navy-950">
                        Collateral: {bid.collateralRequired ? 'Required' : 'Not required'} · <span className="font-semibold text-slate-500">Insurance: {bid.insuranceCover}</span>
                      </p>
                      <p className="mt-1 whitespace-pre-line text-[10.5px] leading-relaxed text-slate-600">
                        {bid.remarks || <span className="text-slate-400">No remarks</span>}
                      </p>

                      <div className="mt-3 border-t border-slate-100 pt-3">
                        {isOpen ? (
                          <Button
                            variant="emerald"
                            size="sm"
                            className="w-full"
                            disabled={busy}
                            onClick={() => void handleAccept(selectedRfq, bid)}
                            title="Accept this bid, reject all other bids, mark the RFQ awarded and grant a 30-day full-vault consent to this bank"
                          >
                            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />}
                            {busy ? 'Awarding…' : 'Accept Winning Bid & Grant Consent'}
                          </Button>
                        ) : isWinner ? (
                          <Badge tone="emerald" dot>
                            Winning Bid · Vault Unlocked
                          </Badge>
                        ) : selectedRfq.status === 'awarded' ? (
                          <Badge tone="slate">Not Selected</Badge>
                        ) : (
                          <span className="text-[10.5px] font-semibold text-slate-400">Auction closed</span>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>

              {/* Desktop bid table */}
              <div className="tech-corner-bracket relative hidden overflow-x-auto border border-emerald-500/20 md:block">
                <table className="w-full min-w-[1080px] border-collapse text-left">
                <thead className="table-head">
                  <tr>
                    <th className="px-5 py-3">Bank / Lender</th>
                    <th className="px-4 py-3 text-right">Offered (₹ L)</th>
                    <th className="px-4 py-3 text-right">ROI %</th>
                    <th className="px-4 py-3 text-right">Processing Fee %</th>
                    <th className="px-4 py-3 text-right">Effective All-In Yr-1 %</th>
                    <th className="px-4 py-3 text-right">Margin %</th>
                    <th className="px-4 py-3 text-right">Sanction (days)</th>
                    <th className="px-4 py-3">Collateral / Insurance</th>
                    <th className="px-4 py-3">Remarks</th>
                    <th className="px-5 py-3 text-right">Decision</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {selectedBids.map((bid) => {
                    const allIn = effectiveAllInCostPct(bid);
                    const isLowestRoi = minRoi !== null && bid.roiPct === minRoi;
                    const isLowestAllIn = minAllIn !== null && allIn === minAllIn;
                    const isFastest = minDays !== null && bid.sanctionDays === minDays;
                    const isWinner = selectedRfq.status === 'awarded' && selectedRfq.winningBidId === bid.id;
                    const isOpen =
                      selectedRfq.status === 'open' &&
                      (!selectedRfq.expiresAt || new Date(selectedRfq.expiresAt).getTime() > Date.now());
                    const busy = actionBusyId === bid.id;
                    return (
                      <tr key={bid.id} className={cn('align-top transition', isWinner ? 'bg-emerald-50/60' : 'hover:bg-slate-50/70')}>
                        <td className="px-5 py-3.5">
                          <p className="text-[12.5px] font-extrabold text-navy-950">{bid.lenderName}</p>
                          <p className="mt-0.5 break-all text-[10px] font-medium text-slate-500">{bid.lenderEmail}</p>
                          <p className="mt-0.5 text-[9.5px] font-medium text-slate-400">{formatDateTime(bid.createdAt)}</p>
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono text-[12.5px] font-extrabold text-navy-950">
                          {formatNumberIN(bid.offeredAmountLakhs, 2)}
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          <p className="font-mono text-[13px] font-extrabold text-navy-950">{formatPct(bid.roiPct, 2)}</p>
                          {isLowestRoi && (
                            <span className="mt-1 inline-flex items-center gap-1 rounded-md bg-emerald-50 px-1.5 py-0.5 text-[9px] font-extrabold text-emerald-700 ring-1 ring-inset ring-emerald-600/15">
                              <Trophy className="h-2.5 w-2.5" aria-hidden="true" />
                              Lowest ROI
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono text-[12px] font-bold text-slate-700">{formatPct(bid.processingFeePct, 2)}</td>
                        <td className="px-4 py-3.5 text-right">
                          <p className="font-mono text-[13.5px] font-extrabold text-emerald-700">{formatPct(allIn, 2)}</p>
                          {isLowestAllIn && (
                            <span className="mt-1 inline-flex items-center gap-1 rounded-md bg-emerald-50 px-1.5 py-0.5 text-[9px] font-extrabold text-emerald-700 ring-1 ring-inset ring-emerald-600/15">
                              <BadgeCheck className="h-2.5 w-2.5" aria-hidden="true" />
                              Lowest All-In Cost
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono text-[12px] font-bold text-slate-700">{formatPct(bid.marginPct, 1)}</td>
                        <td className="px-4 py-3.5 text-right">
                          <p className="font-mono text-[12.5px] font-extrabold text-navy-950">{bid.sanctionDays} d</p>
                          {isFastest && (
                            <span className="mt-1 inline-flex items-center gap-1 rounded-md bg-sky-50 px-1.5 py-0.5 text-[9px] font-extrabold text-sky-700 ring-1 ring-inset ring-sky-600/15">
                              <Timer className="h-2.5 w-2.5" aria-hidden="true" />
                              Fastest Sanction
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3.5">
                          <p className="text-[11px] font-bold text-navy-950">
                            Collateral: {bid.collateralRequired ? 'Required' : 'Not required'}
                          </p>
                          <p className="mt-0.5 text-[10.5px] font-semibold text-slate-500">Insurance: {bid.insuranceCover}</p>
                        </td>
                        <td className="max-w-[220px] px-4 py-3.5">
                          <p className="whitespace-pre-line text-[10.5px] leading-relaxed text-slate-600">
                            {bid.remarks || <span className="text-slate-400">No remarks</span>}
                          </p>
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          {isOpen ? (
                            <Button
                              variant="emerald"
                              size="sm"
                              disabled={busy}
                              onClick={() => void handleAccept(selectedRfq, bid)}
                              title="Accept this bid, reject all other bids, mark the RFQ awarded and grant a 30-day full-vault consent to this bank"
                            >
                              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />}
                              {busy ? 'Awarding…' : 'Accept Winning Bid & Grant Consent'}
                            </Button>
                          ) : isWinner ? (
                            <Badge tone="emerald" dot>
                              Winning Bid · Vault Unlocked
                            </Badge>
                          ) : selectedRfq.status === 'awarded' ? (
                            <Badge tone="slate">Not Selected</Badge>
                          ) : (
                            <span className="text-[10.5px] font-semibold text-slate-400">Auction closed</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                </table>
              </div>
            </>
          )}

          <div className="border-t border-slate-100 bg-slate-50/50 px-5 py-3 text-[10.5px] leading-relaxed text-slate-500">
            Accepting a bid updates the winning bid to <span className="font-mono">accepted</span>, all other bids on this RFQ to <span className="font-mono">rejected</span>,
            marks the RFQ <span className="font-mono">awarded</span> with <span className="font-mono">winning_bid_id</span>, inserts an active 30-day consent row for the winning
            lender in <span className="font-mono">public.lender_consents</span>, and logs <span className="font-mono">AUCTION_AWARDED_CONSENT_GRANTED</span> to the audit chain.
          </div>
        </section>
      )}

      {/* Post-sanction NPA Shield & Savings preview */}
      <NpaShieldPanel />

      <p className="text-[11px] leading-relaxed text-slate-400">
        Blind bidding note: banks cannot see competitors&apos; bids (enforced by PostgreSQL RLS on <span className="font-mono">public.lender_bids</span>). The anonymized teaser
        contains only aggregate underwriting metrics; business identity and documents are revealed only through the consent grant created when you accept a winning bid. Banks must
        still complete their independent credit, legal and technical due diligence.
      </p>
    </div>
  );
}

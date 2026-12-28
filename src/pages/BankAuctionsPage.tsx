import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  EyeOff,
  Gavel,
  Landmark,
  Loader2,
  Lock,
  RefreshCw,
  ShieldCheck,
  Trophy,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { AUCTION_INSURANCE_COVERS, effectiveAllInCostPct } from '../lib/auction';
import { fetchLoanRfqsByIds, fetchMyLenderBids, fetchOpenLoanRfqs } from '../lib/supabaseStore';
import {
  formatDate,
  formatDateTime,
  formatLakhs,
  formatNumberIN,
  formatPct,
  shortHash,
} from '../lib/format';
import type { LenderBid, LoanRfq } from '../types';
import { Badge, Button, Modal, cn, type BadgeTone } from '../components/ui';

function myBidStatusMeta(bid: LenderBid, rfq?: LoanRfq): { label: string; tone: BadgeTone; hint: string } {
  if (bid.status === 'accepted') {
    return {
      label: 'WON — Vault Unlocked!',
      tone: 'emerald',
      hint: 'The SME accepted your term sheet and inserted a 30-day full-vault consent for your email.',
    };
  }
  if (bid.status === 'rejected' || (rfq && rfq.status === 'awarded')) {
    return { label: 'Not Selected', tone: 'slate', hint: 'The SME awarded this auction to another bank.' };
  }
  if (rfq && (rfq.status === 'cancelled' || rfq.status === 'closed')) {
    return { label: 'Not Selected', tone: 'slate', hint: 'The SME closed this auction before awarding a bid.' };
  }
  return { label: 'Pending SME Review', tone: 'sky', hint: 'The SME is comparing blind term sheets.' };
}

export function BankAuctionsPage() {
  const { appUser, navigate, submitLenderBid, refreshAndOpenLocker, toast } = useApp();
  const [openRfqs, setOpenRfqs] = useState<LoanRfq[]>([]);
  const [myBids, setMyBids] = useState<LenderBid[]>([]);
  const [rfqLookup, setRfqLookup] = useState<Record<string, LoanRfq>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [bidTarget, setBidTarget] = useState<LoanRfq | null>(null);
  const [offeredAmount, setOfferedAmount] = useState('');
  const [roiPct, setRoiPct] = useState('11.5');
  const [processingFeePct, setProcessingFeePct] = useState('1.0');
  const [marginPct, setMarginPct] = useState('25');
  const [sanctionDays, setSanctionDays] = useState('21');
  const [collateralRequired, setCollateralRequired] = useState(false);
  const [insuranceCover, setInsuranceCover] = useState<string>('BSUS');
  const [remarks, setRemarks] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [bidError, setBidError] = useState<string | null>(null);
  const [openingBidId, setOpeningBidId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      const [rfqs, bids] = await Promise.all([fetchOpenLoanRfqs(), fetchMyLenderBids(appUser.id)]);
      const lookup: Record<string, LoanRfq> = {};
      rfqs.forEach((rfq) => {
        lookup[rfq.id] = rfq;
      });
      const missingIds = Array.from(new Set(bids.map((bid) => bid.rfqId))).filter((id) => !lookup[id]);
      if (missingIds.length > 0) {
        const extra = await fetchLoanRfqsByIds(missingIds);
        extra.forEach((rfq) => {
          lookup[rfq.id] = rfq;
        });
      }
      setOpenRfqs(rfqs);
      setMyBids(bids);
      setRfqLookup(lookup);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load open auctions.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [appUser.id]);

  useEffect(() => {
    void loadData();
    const timer = window.setInterval(() => {
      void loadData();
    }, 15000);
    return () => window.clearInterval(timer);
  }, [loadData]);

  const myBidRfqIds = useMemo(() => new Set(myBids.map((bid) => bid.rfqId)), [myBids]);
  const wonBidsCount = myBids.filter((bid) => bid.status === 'accepted').length;
  const previewAllIn =
    (Number(roiPct) || 0) + (Number(processingFeePct) || 0);

  const openBidModal = (rfq: LoanRfq) => {
    setBidTarget(rfq);
    setOfferedAmount(String(rfq.requestedAmountLakhs));
    setRoiPct('11.5');
    setProcessingFeePct('1.0');
    setMarginPct('25');
    setSanctionDays('21');
    setCollateralRequired(false);
    setInsuranceCover('BSUS');
    setRemarks('');
    setBidError(null);
    setSubmitting(false);
  };

  const handleSubmitBid = async () => {
    if (!bidTarget) return;
    setBidError(null);
    setSubmitting(true);
    try {
      await submitLenderBid({
        rfqId: bidTarget.id,
        offeredAmountLakhs: Number(offeredAmount),
        roiPct: Number(roiPct),
        processingFeePct: Number(processingFeePct),
        marginPct: Number(marginPct),
        sanctionDays: Number(sanctionDays),
        collateralRequired,
        insuranceCover,
        remarks,
      });
      setBidTarget(null);
      await loadData();
    } catch (err) {
      setBidError(err instanceof Error ? err.message : 'Could not submit the blind term sheet.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenWonLocker = async (bid: LenderBid) => {
    setOpeningBidId(bid.id);
    try {
      const rfq = rfqLookup[bid.rfqId];
      const result = await refreshAndOpenLocker(rfq?.lockerId);
      if (result.openedId) navigate('bre-pack');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not open the consented locker.', 'error');
    } finally {
      setOpeningBidId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Hero */}
      <section className="tech-corner-bracket relative overflow-hidden rounded-none border border-emerald-400/25 bg-gradient-to-br from-navy-950 via-navy-900 to-[#173B66] p-5 text-white shadow-lift sm:p-6">
        <div className="hero-grid pointer-events-none absolute inset-0 opacity-60" aria-hidden="true" />
        <div className="relative z-10 flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.06] px-3 py-1 text-[10px] font-extrabold uppercase tracking-[0.12em] text-emerald-200">
              <Gavel className="h-3.5 w-3.5" aria-hidden="true" />
              Open Auctions · Blind Term-Sheet Bidding
            </p>
            <h2 className="mt-3 text-[23px] font-extrabold leading-tight tracking-tight sm:text-[27px]">
              Compete for anonymized SME credit — without seeing who they are.
            </h2>
            <p className="mt-1.5 max-w-3xl text-[12.5px] leading-relaxed text-navy-100/90">
              Open RFQs expose only anonymized underwriting metrics (readiness, GST turnover, Nayak eligibility, collateral, CA UDINs, bounce count and audit-chain anchor).
              Submit a blind term sheet; your bid is visible only to you and the SME. If you win, the SME&apos;s full vault unlocks for your email automatically.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 xl:shrink-0">
            <Badge tone="emerald" className="!bg-white/10 !text-white !ring-white/15">
              <ShieldCheck className="h-3 w-3" aria-hidden="true" />
              Blind bids · RLS isolated
            </Badge>
            {wonBidsCount > 0 && (
              <Badge tone="emerald" className="!bg-emerald-400/20 !text-emerald-100 !ring-emerald-300/30">
                <Trophy className="h-3 w-3" aria-hidden="true" />
                {wonBidsCount} won auction{wonBidsCount === 1 ? '' : 's'}
              </Badge>
            )}
            <Button variant="secondary" size="sm" onClick={() => navigate('bre-pack')}>
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              Consented BRE Lockers
            </Button>
          </div>
        </div>
      </section>

      {error && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-[12px] font-semibold text-red-800" role="alert">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {/* Open auctions */}
      <section className="card tech-corner-bracket relative overflow-hidden border-emerald-500/25 shadow-[0_0_48px_-32px_rgba(0,240,255,0.6)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-navy-50 text-navy-800">
              <EyeOff className="h-[18px] w-[18px]" aria-hidden="true" />
            </span>
            <div>
              <h3 className="text-[15px] font-extrabold tracking-tight text-navy-950">Open Auctions — Identity Masked</h3>
              <p className="mt-0.5 text-[11.5px] font-medium text-slate-500">
                Every card is an anonymized credit teaser from <span className="font-mono">public.loan_rfqs</span>. Submit a blind bid to compete; competitor bids are never visible.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="amber">
              <EyeOff className="h-3 w-3" aria-hidden="true" />
              Identity Masked — Submit Blind Bid to Compete
            </Badge>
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
              Refresh
            </Button>
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-2 px-5 py-10 text-[12px] font-semibold text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            Loading open auctions…
          </div>
        ) : openRfqs.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-10 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-500">
              <Gavel className="h-5 w-5" aria-hidden="true" />
            </div>
            <p className="mt-3 text-[14px] font-extrabold text-navy-950">No open loan auctions right now</p>
            <p className="mt-1 max-w-md text-[12px] leading-relaxed text-slate-500">
              When an SME publishes an anonymized credit teaser, it will appear here. Open auctions refresh automatically every 15 seconds.
            </p>
          </div>
        ) : (
          <div className="grid gap-4 p-4 sm:p-5 xl:grid-cols-2">
            {openRfqs.map((rfq) => {
              const metrics = rfq.anonymizedMetrics;
              const alreadyBid = myBidRfqIds.has(rfq.id);
              const chainLabel =
                metrics.latest_chain_hash === 'GENESIS' ? 'GENESIS' : shortHash(metrics.latest_chain_hash, 10, 8);
              return (
                <article key={rfq.id} className="tech-corner-bracket relative flex flex-col rounded-none border border-emerald-500/20 bg-white p-4 shadow-card transition hover:border-emerald-400/60 hover:shadow-[0_0_28px_-12px_rgba(0,240,255,0.55)]">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <span className="rounded-lg bg-navy-900 px-2.5 py-1 font-mono text-[11px] font-extrabold tracking-[0.08em] text-emerald-300">
                        {rfq.anonymousCode}
                      </span>
                      <p className="mt-2 text-[10px] font-extrabold uppercase tracking-[0.11em] text-amber-700">
                        Identity Masked — Submit Blind Bid to Compete
                      </p>
                    </div>
                    <Badge tone="sky">{rfq.facilityType}</Badge>
                  </div>

                  <div className="mt-3 flex flex-wrap items-end justify-between gap-2">
                    <div>
                      <p className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-slate-400">Requested facility</p>
                      <p className="mt-0.5 text-[24px] font-extrabold leading-none tracking-tight text-navy-950">
                        {formatLakhs(rfq.requestedAmountLakhs)}
                      </p>
                      <p className="mt-1 text-[11px] font-semibold text-slate-500">
                        {rfq.tenureMonths} months · {rfq.sector} · {rfq.state}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-slate-400">Readiness score</p>
                      <p className="mt-0.5 text-[22px] font-extrabold leading-none text-navy-950">
                        {metrics.readiness_score}
                        <span className="text-[12px] font-bold text-slate-400">/100</span>
                      </p>
                    </div>
                  </div>

                  <div className="mt-3.5 grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {[
                      { label: 'GST turnover (12M)', value: formatLakhs(metrics.annual_gst_turnover_lakhs) },
                      {
                        label: 'Nayak WC limit',
                        value: formatLakhs(metrics.nayak_limit_lakhs),
                        badge: metrics.nayak_eligible ? 'Eligible' : 'Review',
                        badgeTone: metrics.nayak_eligible ? ('emerald' as const) : ('amber' as const),
                      },
                      { label: 'Gov-verified collateral', value: formatNumberIN(metrics.gov_verified_docs_count, 0) },
                      { label: 'CA UDINs', value: formatNumberIN(metrics.ca_udin_count, 0) },
                      { label: 'Cheque bounces', value: formatNumberIN(metrics.cheque_bounces, 0) },
                      { label: 'Collateral value', value: formatLakhs(metrics.collateral_value_lakhs) },
                    ].map((cell) => (
                      <div key={cell.label} className="rounded-xl border border-slate-200 bg-slate-50/60 px-2.5 py-2">
                        <p className="text-[8.5px] font-extrabold uppercase tracking-[0.09em] text-slate-400">{cell.label}</p>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1">
                          <p className="text-[12.5px] font-extrabold leading-tight text-navy-950">{cell.value}</p>
                          {cell.badge && <Badge tone={cell.badgeTone}>{cell.badge}</Badge>}
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <Badge tone={metrics.cash_compliance_clean ? 'emerald' : 'amber'} dot>
                      {metrics.cash_compliance_clean ? 'Cash compliance clean' : 'Cash compliance flagged'}
                    </Badge>
                    <Badge tone={metrics.latest_chain_hash === 'GENESIS' ? 'slate' : 'navy'}>
                      <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                      Audit chain {chainLabel}
                    </Badge>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                    <span className="text-[10px] font-medium text-slate-400">
                      Published {formatDate(rfq.createdAt)}
                      {rfq.expiresAt ? ` · closes ${formatDateTime(rfq.expiresAt)}` : ''}
                    </span>
                    {alreadyBid ? (
                      <Badge tone="emerald" dot>
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                        Bid submitted — track below
                      </Badge>
                    ) : (
                      <Button variant="primary" size="sm" onClick={() => openBidModal(rfq)}>
                        <Gavel className="h-3.5 w-3.5" aria-hidden="true" />
                        Submit Blind Bid
                      </Button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* My bids tracker */}
      <section className="card tech-corner-bracket relative overflow-hidden border-emerald-500/25 shadow-[0_0_48px_-32px_rgba(0,255,157,0.6)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
              <Landmark className="h-[18px] w-[18px]" aria-hidden="true" />
            </span>
            <div>
              <h3 className="text-[15px] font-extrabold tracking-tight text-navy-950">My Submitted Bids</h3>
              <p className="mt-0.5 text-[11.5px] font-medium text-slate-500">
                Only your bank&apos;s own bids are shown — enforced by PostgreSQL RLS on <span className="font-mono">public.lender_bids</span> so banks can never see competitors&apos; rates.
              </p>
            </div>
          </div>
          <Badge tone="navy">{myBids.length} bid{myBids.length === 1 ? '' : 's'}</Badge>
        </div>

        {myBids.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-10 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-500">
              <Trophy className="h-5 w-5" aria-hidden="true" />
            </div>
            <p className="mt-3 text-[14px] font-extrabold text-navy-950">No bids submitted yet</p>
            <p className="mt-1 max-w-md text-[12px] leading-relaxed text-slate-500">
              Pick an open auction above and submit a blind term sheet. Your offers and their live status will appear here.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {myBids.map((bid) => {
              const rfq = rfqLookup[bid.rfqId];
              const status = myBidStatusMeta(bid, rfq);
              const allIn = effectiveAllInCostPct(bid);
              const won = bid.status === 'accepted';
              const opening = openingBidId === bid.id;
              return (
                <article key={bid.id} className={cn('px-5 py-4 transition', won ? 'bg-emerald-50/50' : 'hover:bg-slate-50/60')}>
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {rfq ? (
                          <span className="rounded-lg bg-navy-900 px-2.5 py-1 font-mono text-[10.5px] font-extrabold tracking-[0.08em] text-emerald-300">
                            {rfq.anonymousCode}
                          </span>
                        ) : (
                          <span className="rounded-lg bg-slate-200 px-2.5 py-1 font-mono text-[10.5px] font-extrabold text-slate-600">
                            RFQ {bid.rfqId.slice(0, 8)}…
                          </span>
                        )}
                        {rfq && <Badge tone="sky">{rfq.facilityType}</Badge>}
                        <Badge tone={status.tone} dot>
                          {status.label}
                        </Badge>
                        {won && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-extrabold text-white">
                            <Trophy className="h-3 w-3" aria-hidden="true" />
                            Winner
                          </span>
                        )}
                      </div>
                      <p className="mt-2 text-[12px] font-semibold text-slate-600">
                        {rfq
                          ? `${formatLakhs(rfq.requestedAmountLakhs)} requested · ${rfq.tenureMonths} months · ${rfq.sector}, ${rfq.state}`
                          : `Offered ${formatLakhs(bid.offeredAmountLakhs)}`}
                      </p>
                      <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-6">
                        {[
                          { label: 'Offered', value: formatLakhs(bid.offeredAmountLakhs) },
                          { label: 'ROI', value: formatPct(bid.roiPct, 2) },
                          { label: 'Processing fee', value: formatPct(bid.processingFeePct, 2) },
                          { label: 'Effective all-in', value: formatPct(allIn, 2), highlight: true },
                          { label: 'Margin', value: formatPct(bid.marginPct, 1) },
                          { label: 'Sanction', value: `${bid.sanctionDays} days` },
                        ].map((cell) => (
                          <div key={cell.label} className="rounded-xl border border-slate-200 bg-white px-2.5 py-2">
                            <p className="text-[8.5px] font-extrabold uppercase tracking-[0.09em] text-slate-400">{cell.label}</p>
                            <p className={cn('mt-0.5 text-[12px] font-extrabold', cell.highlight ? 'text-emerald-700' : 'text-navy-950')}>
                              {cell.value}
                            </p>
                          </div>
                        ))}
                      </div>
                      <p className="mt-2 text-[10.5px] font-medium leading-relaxed text-slate-500">
                        Collateral: <strong className="font-bold text-navy-950">{bid.collateralRequired ? 'Required' : 'Not required'}</strong> · Insurance cover:{' '}
                        <strong className="font-bold text-navy-950">{bid.insuranceCover}</strong> · Submitted {formatDateTime(bid.createdAt)}
                      </p>
                      {bid.remarks && (
                        <p className="mt-1.5 whitespace-pre-line rounded-xl bg-slate-50 px-3 py-2 text-[10.5px] leading-relaxed text-slate-600">
                          {bid.remarks}
                        </p>
                      )}
                      <p className="mt-1.5 text-[10.5px] font-semibold text-slate-400">{status.hint}</p>
                    </div>

                    {won && (
                      <div className="flex shrink-0 flex-col items-stretch gap-2 lg:w-64">
                        <div className="rounded-2xl border border-emerald-200 bg-white p-3 text-center">
                          <p className="flex items-center justify-center gap-1.5 text-[10px] font-extrabold uppercase tracking-[0.1em] text-emerald-700">
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            Vault Unlocked
                          </p>
                          <p className="mt-1 text-[10.5px] leading-relaxed text-slate-500">
                            The SME accepted your term sheet. Open the consented BRE Pack to underwrite the full locker.
                          </p>
                        </div>
                        <Button variant="emerald" onClick={() => void handleOpenWonLocker(bid)} disabled={opening}>
                          {opening ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <ArrowRight className="h-4 w-4" aria-hidden="true" />}
                          {opening ? 'Unlocking locker…' : 'Open Consented BRE Pack →'}
                        </Button>
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <p className="text-[11px] leading-relaxed text-slate-400">
        Blind bidding note: your bid is written to <span className="font-mono">public.lender_bids</span> with your profile id, organization name and email. RLS ensures you only see
        your own bids while the SME sees all bids on their RFQ. If the SME accepts your bid, the RFQ is marked awarded and a 30-day full-vault consent is inserted for your email —
        refresh lockers to open the BRE Underwriting Pack.
      </p>

      {/* Blind bid modal */}
      <Modal
        open={Boolean(bidTarget)}
        onClose={() => {
          if (!submitting) setBidTarget(null);
        }}
        title="Submit Blind Term Sheet"
        subtitle={
          bidTarget
            ? `${bidTarget.anonymousCode} · ${bidTarget.facilityType} · ${formatLakhs(bidTarget.requestedAmountLakhs)} · ${bidTarget.tenureMonths} months · ${bidTarget.sector}, ${bidTarget.state}`
            : undefined
        }
        icon={<Gavel className="h-5 w-5" aria-hidden="true" />}
        size="lg"
        hideClose={submitting}
        closeOnBackdrop={!submitting}
        footer={
          <>
            <Button variant="secondary" onClick={() => setBidTarget(null)} disabled={submitting}>
              Cancel
            </Button>
            <Button variant="emerald" onClick={() => void handleSubmitBid()} disabled={submitting}>
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Gavel className="h-4 w-4" aria-hidden="true" />}
              {submitting ? 'Submitting blind bid…' : 'Submit Blind Term Sheet'}
            </Button>
          </>
        }
      >
        {bidTarget && (
          <div className="space-y-4">
            <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-[11.5px] leading-relaxed text-amber-950">
              <EyeOff className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
              <span>
                <strong className="font-extrabold">Identity masked.</strong> You are bidding on anonymized metrics only. Competitor bids are hidden by RLS. Your bid is submitted as{' '}
                <strong className="font-bold">{appUser.org_name || appUser.full_name}</strong> ({appUser.email}).
              </span>
            </div>

            {bidError && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[12px] font-semibold leading-relaxed text-red-800" role="alert">
                {bidError}
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block text-[11.5px] font-bold text-slate-700">Offered amount (₹ Lakhs)</span>
                <input
                  type="number"
                  min={1}
                  step="any"
                  value={offeredAmount}
                  onChange={(event) => setOfferedAmount(event.target.value)}
                  className="field h-10 py-2 text-right font-mono text-[12.5px] font-bold"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[11.5px] font-bold text-slate-700">Interest rate — ROI (% p.a.)</span>
                <input
                  type="number"
                  min={0}
                  max={60}
                  step="0.05"
                  value={roiPct}
                  onChange={(event) => setRoiPct(event.target.value)}
                  className="field h-10 py-2 text-right font-mono text-[12.5px] font-bold"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[11.5px] font-bold text-slate-700">Processing fee (%)</span>
                <input
                  type="number"
                  min={0}
                  max={20}
                  step="0.05"
                  value={processingFeePct}
                  onChange={(event) => setProcessingFeePct(event.target.value)}
                  className="field h-10 py-2 text-right font-mono text-[12.5px] font-bold"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[11.5px] font-bold text-slate-700">Stock / collateral margin (%)</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="1"
                  value={marginPct}
                  onChange={(event) => setMarginPct(event.target.value)}
                  className="field h-10 py-2 text-right font-mono text-[12.5px] font-bold"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[11.5px] font-bold text-slate-700">Sanction turnaround (days)</span>
                <input
                  type="number"
                  min={1}
                  max={365}
                  step={1}
                  value={sanctionDays}
                  onChange={(event) => setSanctionDays(event.target.value)}
                  className="field h-10 py-2 text-right font-mono text-[12.5px] font-bold"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[11.5px] font-bold text-slate-700">Collateral required</span>
                <select
                  value={collateralRequired ? 'yes' : 'no'}
                  onChange={(event) => setCollateralRequired(event.target.value === 'yes')}
                  className="field h-10 py-2 text-[12.5px] font-bold"
                >
                  <option value="no">No — unsecured / cash-flow based</option>
                  <option value="yes">Yes — collateral / security required</option>
                </select>
              </label>
              <label className="block sm:col-span-2">
                <span className="mb-1 block text-[11.5px] font-bold text-slate-700">Required insurance cover</span>
                <select
                  value={insuranceCover}
                  onChange={(event) => setInsuranceCover(event.target.value)}
                  className="field h-10 py-2 text-[12.5px] font-bold"
                >
                  {AUCTION_INSURANCE_COVERS.map((cover) => (
                    <option key={cover} value={cover}>
                      {cover}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block sm:col-span-2">
                <span className="mb-1 block text-[11.5px] font-bold text-slate-700">Remarks / term-sheet conditions</span>
                <textarea
                  value={remarks}
                  onChange={(event) => setRemarks(event.target.value)}
                  rows={4}
                  placeholder="e.g. Sanction subject to satisfactory insurance Loss Payee clause, CERSAI charge and promoter guarantee. No collateral for limits up to ₹50 L."
                  className="w-full resize-y rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 font-sans text-[11.5px] leading-relaxed text-slate-700 focus:border-navy-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-navy-500/15"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-navy-100 bg-navy-50/60 px-4 py-3">
              <div>
                <p className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-navy-600">Effective All-In Year-1 Cost %</p>
                <p className="mt-0.5 text-[20px] font-extrabold leading-tight text-navy-950">{formatPct(previewAllIn, 2)}</p>
              </div>
              <p className="max-w-sm text-[10.5px] leading-relaxed text-slate-500">
                Auto-computed as ROI % + Processing Fee %. The SME sees this side-by-side with competing blind bids and badges for Lowest ROI, Lowest All-In Cost and Fastest Sanction.
              </p>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

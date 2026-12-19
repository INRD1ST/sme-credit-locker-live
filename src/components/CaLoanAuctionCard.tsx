import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BadgeCheck,
  Gavel,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Timer,
  Trophy,
} from 'lucide-react';
import { effectiveAllInCostPct } from '../lib/auction';
import { fetchLenderBidsForRfqs, fetchLoanRfqsByLocker } from '../lib/supabaseStore';
import { formatDate, formatDateTime, formatLakhs, formatPct, shortHash } from '../lib/format';
import type { LenderBid, LoanRfq } from '../types';
import { Badge, Button, cn, type BadgeTone } from './ui';

function rfqStatusMeta(rfq: LoanRfq): { label: string; tone: BadgeTone } {
  const expired = rfq.expiresAt ? new Date(rfq.expiresAt).getTime() <= Date.now() : false;
  if (rfq.status === 'awarded') return { label: 'Awarded', tone: 'emerald' };
  if (rfq.status === 'cancelled' || rfq.status === 'closed') return { label: 'Closed', tone: 'slate' };
  if (rfq.status === 'open' && expired) return { label: 'Expired', tone: 'amber' };
  return { label: 'Open · accepting bids', tone: 'sky' };
}

export function CaLoanAuctionCard({ lockerId }: { lockerId: string }) {
  const [rfqs, setRfqs] = useState<LoanRfq[]>([]);
  const [bids, setBids] = useState<LenderBid[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      const rfqList = await fetchLoanRfqsByLocker(lockerId);
      let bidList: LenderBid[] = [];
      try {
        bidList = await fetchLenderBidsForRfqs(rfqList.map((rfq) => rfq.id));
      } catch {
        bidList = [];
      }
      setRfqs(rfqList);
      setBids(bidList);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load client loan auctions.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [lockerId]);

  useEffect(() => {
    setLoading(true);
    void loadData();
    const timer = window.setInterval(() => {
      void loadData();
    }, 20000);
    return () => window.clearInterval(timer);
  }, [loadData]);

  const bidsByRfq = useMemo(() => {
    const map = new Map<string, LenderBid[]>();
    bids.forEach((bid) => {
      const list = map.get(bid.rfqId) ?? [];
      list.push(bid);
      map.set(bid.rfqId, list);
    });
    map.forEach((list, key) => {
      map.set(
        key,
        [...list].sort((a, b) => effectiveAllInCostPct(a) - effectiveAllInCostPct(b)),
      );
    });
    return map;
  }, [bids]);

  return (
    <section className="card overflow-hidden border-sky-200">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-sky-100 bg-sky-50/60 px-5 py-4">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-sky-700 shadow-sm ring-1 ring-sky-100">
            <Gavel className="h-[18px] w-[18px]" aria-hidden="true" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-[15px] font-extrabold tracking-tight text-navy-950">Client Loan Auctions — Advisory</h3>
              <Badge tone="sky">Read-only · CA view</Badge>
            </div>
            <p className="mt-0.5 max-w-3xl text-[11.5px] leading-relaxed text-slate-600">
              Open and awarded reverse-auction RFQs for this client, with competing bank term sheets ranked by Effective All-In Year-1 Cost (ROI % + Processing Fee %). Use this to
              advise the SME on which offer is genuinely best.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Badge tone="navy">{rfqs.length} RFQ{rfqs.length === 1 ? '' : 's'}</Badge>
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

      <div className="space-y-4 p-4 sm:p-5">
        {error && (
          <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[11.5px] font-semibold text-red-800" role="alert">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center gap-2 py-6 text-[12px] font-semibold text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            Loading client loan auctions…
          </div>
        ) : rfqs.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-4 py-4 text-[11.5px] leading-relaxed text-slate-500">
            No loan auctions published for this client yet. When the SME publishes an anonymized RFQ from their Loan Auction tab, competing bank term sheets will appear here
            for your review and advisory.
          </p>
        ) : (
          rfqs.map((rfq) => {
            const status = rfqStatusMeta(rfq);
            const rfqBids = bidsByRfq.get(rfq.id) ?? [];
            const minRoi = rfqBids.length > 0 ? Math.min(...rfqBids.map((bid) => bid.roiPct)) : null;
            const minAllIn = rfqBids.length > 0 ? Math.min(...rfqBids.map((bid) => effectiveAllInCostPct(bid))) : null;
            const minDays = rfqBids.length > 0 ? Math.min(...rfqBids.map((bid) => bid.sanctionDays)) : null;
            const metrics = rfq.anonymizedMetrics;
            return (
              <article key={rfq.id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 bg-slate-50/70 px-4 py-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-lg bg-navy-900 px-2.5 py-1 font-mono text-[10.5px] font-extrabold tracking-[0.08em] text-emerald-300">
                        {rfq.anonymousCode}
                      </span>
                      <Badge tone={status.tone} dot>
                        {status.label}
                      </Badge>
                      <Badge tone="slate">{rfq.facilityType}</Badge>
                    </div>
                    <p className="mt-1.5 text-[12.5px] font-extrabold text-navy-950">
                      {formatLakhs(rfq.requestedAmountLakhs)} · {rfq.tenureMonths} months · {rfq.sector}, {rfq.state}
                    </p>
                    <p className="mt-0.5 text-[10.5px] font-medium text-slate-500">
                      Published {formatDate(rfq.createdAt)}
                      {rfq.expiresAt ? ` · closes ${formatDateTime(rfq.expiresAt)}` : ''} · Readiness {metrics.readiness_score}/100 · GST turnover{' '}
                      {formatLakhs(metrics.annual_gst_turnover_lakhs)} · Nayak limit {formatLakhs(metrics.nayak_limit_lakhs)} · Gov-verified docs{' '}
                      {metrics.gov_verified_docs_count} · CA UDINs {metrics.ca_udin_count} · Bounces {metrics.cheque_bounces}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge tone={metrics.nayak_eligible ? 'emerald' : 'amber'}>
                      <BadgeCheck className="h-3 w-3" aria-hidden="true" />
                      {metrics.nayak_eligible ? 'Nayak eligible' : 'Review method'}
                    </Badge>
                    <Badge tone="navy">
                      <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                      Chain {metrics.latest_chain_hash === 'GENESIS' ? 'GENESIS' : shortHash(metrics.latest_chain_hash, 8, 6)}
                    </Badge>
                  </div>
                </div>

                {rfqBids.length === 0 ? (
                  <p className="px-4 py-4 text-[11.5px] leading-relaxed text-slate-500">
                    {status.label.startsWith('Open')
                      ? 'No blind bids received yet. The SME is waiting for bank term sheets.'
                      : 'No competing bids are visible for this auction.'}
                  </p>
                ) : (
                  <>
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[980px] border-collapse text-left">
                        <thead className="table-head">
                          <tr>
                            <th className="px-4 py-2.5">Bank / Lender</th>
                            <th className="px-3 py-2.5 text-right">Offered (₹ L)</th>
                            <th className="px-3 py-2.5 text-right">ROI %</th>
                            <th className="px-3 py-2.5 text-right">Processing Fee %</th>
                            <th className="px-3 py-2.5 text-right">Effective All-In Yr-1 %</th>
                            <th className="px-3 py-2.5 text-right">Margin %</th>
                            <th className="px-3 py-2.5 text-right">Sanction</th>
                            <th className="px-3 py-2.5">Collateral / Insurance</th>
                            <th className="px-4 py-2.5">Remarks</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {rfqBids.map((bid) => {
                            const allIn = effectiveAllInCostPct(bid);
                            const isWinner = rfq.status === 'awarded' && rfq.winningBidId === bid.id;
                            return (
                              <tr key={bid.id} className={cn('align-top', isWinner ? 'bg-emerald-50/60' : 'hover:bg-slate-50/60')}>
                                <td className="px-4 py-2.5">
                                  <p className="flex flex-wrap items-center gap-1.5 text-[11.5px] font-extrabold text-navy-950">
                                    {bid.lenderName}
                                    {isWinner && (
                                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-1.5 py-0.5 text-[9px] font-extrabold text-white">
                                        <Trophy className="h-2.5 w-2.5" aria-hidden="true" />
                                        Winning bid
                                      </span>
                                    )}
                                  </p>
                                  <p className="text-[9.5px] font-medium text-slate-400">{formatDateTime(bid.createdAt)}</p>
                                </td>
                                <td className="px-3 py-2.5 text-right font-mono text-[11.5px] font-extrabold text-navy-950">
                                  {formatLakhs(bid.offeredAmountLakhs)}
                                </td>
                                <td className="px-3 py-2.5 text-right">
                                  <p className="font-mono text-[11.5px] font-extrabold text-navy-950">{formatPct(bid.roiPct, 2)}</p>
                                  {minRoi !== null && bid.roiPct === minRoi && (
                                    <span className="mt-0.5 inline-flex items-center gap-1 rounded-md bg-emerald-50 px-1.5 py-0.5 text-[8.5px] font-extrabold text-emerald-700">
                                      <Trophy className="h-2.5 w-2.5" aria-hidden="true" />
                                      Lowest ROI
                                    </span>
                                  )}
                                </td>
                                <td className="px-3 py-2.5 text-right font-mono text-[11px] font-bold text-slate-700">{formatPct(bid.processingFeePct, 2)}</td>
                                <td className="px-3 py-2.5 text-right">
                                  <p className="font-mono text-[12px] font-extrabold text-emerald-700">{formatPct(allIn, 2)}</p>
                                  {minAllIn !== null && allIn === minAllIn && (
                                    <span className="mt-0.5 inline-flex items-center gap-1 rounded-md bg-emerald-50 px-1.5 py-0.5 text-[8.5px] font-extrabold text-emerald-700">
                                      <BadgeCheck className="h-2.5 w-2.5" aria-hidden="true" />
                                      Lowest All-In Cost
                                    </span>
                                  )}
                                </td>
                                <td className="px-3 py-2.5 text-right font-mono text-[11px] font-bold text-slate-700">{formatPct(bid.marginPct, 1)}</td>
                                <td className="px-3 py-2.5 text-right">
                                  <p className="font-mono text-[11.5px] font-extrabold text-navy-950">{bid.sanctionDays} d</p>
                                  {minDays !== null && bid.sanctionDays === minDays && (
                                    <span className="mt-0.5 inline-flex items-center gap-1 rounded-md bg-sky-50 px-1.5 py-0.5 text-[8.5px] font-extrabold text-sky-700">
                                      <Timer className="h-2.5 w-2.5" aria-hidden="true" />
                                      Fastest Sanction
                                    </span>
                                  )}
                                </td>
                                <td className="px-3 py-2.5 text-[10.5px] font-semibold text-slate-600">
                                  {bid.collateralRequired ? 'Collateral required' : 'No collateral'} · {bid.insuranceCover}
                                </td>
                                <td className="max-w-[220px] px-4 py-2.5 whitespace-pre-line text-[10px] leading-relaxed text-slate-500">
                                  {bid.remarks || '—'}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                    <div className="border-t border-slate-100 bg-slate-50/50 px-4 py-2.5 text-[10.5px] leading-relaxed text-slate-500">
                      {rfq.status === 'awarded' ? (
                        <>
                          <strong className="font-bold text-navy-950">Awarded:</strong> the SME accepted{' '}
                          {rfqBids.find((bid) => bid.id === rfq.winningBidId)?.lenderName ?? 'the winning bank'} and a 30-day full-vault consent was granted. Competing bids are
                          shown for advisory history.
                        </>
                      ) : (
                        <>
                          <strong className="font-bold text-navy-950">Advisory:</strong> compare the Effective All-In Year-1 Cost (ROI + processing fee) together with margin, collateral
                          and sanction turnaround. The lowest all-in bid is not always best if collateral or insurance conditions are stricter.
                        </>
                      )}
                    </div>
                  </>
                )}
              </article>
            );
          })
        )}
      </div>
    </section>
  );
}

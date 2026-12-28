import { useEffect, useState } from 'react';
import {
  BadgeCheck,
  FileText,
  Gavel,
  Landmark,
  Lock,
  ShieldCheck,
  Sparkles,
  TrendingDown,
} from 'lucide-react';
import { cn } from './ui';

interface BidCycleFrame {
  label: string;
  savings: string;
  bids: Array<{ bank: string; type: string; rate: string; limit: string; winning?: boolean }>;
}

const AUCTION_FRAMES: BidCycleFrame[] = [
  {
    label: 'Round 1 · Anonymized RFQ published to lenders',
    savings: '₹0.95 L / yr est. saved',
    bids: [
      { bank: 'PSU Bank A', type: 'Working Capital CC', rate: '10.65%', limit: '₹18.0 L', winning: true },
      { bank: 'Private Bank B', type: 'Dropline OD', rate: '11.20%', limit: '₹20.0 L' },
      { bank: 'NBFC Desk C', type: 'Flexi Term Loan', rate: '11.85%', limit: '₹22.0 L' },
    ],
  },
  {
    label: 'Round 2 · Private Bank undercuts blind bid',
    savings: '₹1.42 L / yr est. saved',
    bids: [
      { bank: 'Private Bank B', type: 'Dropline OD', rate: '9.75%', limit: '₹20.0 L', winning: true },
      { bank: 'PSU Bank A', type: 'Working Capital CC', rate: '10.10%', limit: '₹18.5 L' },
      { bank: 'NBFC Desk C', type: 'Flexi Term Loan', rate: '10.90%', limit: '₹22.0 L' },
    ],
  },
  {
    label: 'Round 3 · Lowest All-In Year-1 Cost locked',
    savings: '₹1.88 L / yr est. saved',
    bids: [
      { bank: 'PSU Bank A', type: 'Working Capital CC', rate: '9.15%', limit: '₹19.5 L', winning: true },
      { bank: 'Private Bank B', type: 'Dropline OD', rate: '9.60%', limit: '₹20.0 L' },
      { bank: 'NBFC Desk C', type: 'Flexi Term Loan', rate: '10.35%', limit: '₹22.0 L' },
    ],
  },
];

export interface CreditPipelineProps {
  compact?: boolean;
  readinessScore?: number;
  verifiedDocsCount?: number;
  eligibleLimitLabel?: string;
  chainCount?: number;
  className?: string;
}

/**
 * Interactive institutional animation illustrating how SME financial records
 * flow into the BOM Protocol SHA-256 Vault and trigger blind bank rate competition.
 */
export function CreditPipelineAnimation({
  compact = false,
  readinessScore = 88,
  verifiedDocsCount = 6,
  eligibleLimitLabel = '₹19.5 L',
  chainCount = 12,
  className,
}: CreditPipelineProps) {
  const [frameIdx, setFrameIdx] = useState(0);

  useEffect(() => {
    const media = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (media?.matches) return undefined;
    const timer = window.setInterval(() => {
      setFrameIdx((prev) => (prev + 1) % AUCTION_FRAMES.length);
    }, 3400);
    return () => window.clearInterval(timer);
  }, []);

  const frame = AUCTION_FRAMES[frameIdx];

  return (
    <div
      className={cn(
        'relative overflow-hidden rounded-2xl border border-violet-400/25 bg-gradient-to-br from-[#080C18] via-[#10162B] to-[#161030] text-white shadow-passport',
        compact ? 'p-4' : 'p-4 sm:p-5',
        className,
      )}
    >
      <div className="hero-grid pointer-events-none absolute inset-0 opacity-45" aria-hidden="true" />
      <div className="pointer-events-none absolute -left-16 -top-16 h-48 w-48 rounded-full bg-violet-500/20 blur-3xl" aria-hidden="true" />
      <div className="pointer-events-none absolute -bottom-16 -right-12 h-48 w-48 rounded-full bg-emerald-500/15 blur-3xl" aria-hidden="true" />

      {/* Header bar */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-3">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_10px_#34D399] animate-pulseSoft" />
          <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-violet-200">
            BOM PROTOCOL // LIVE SME-TO-LOAN ENGINE
          </span>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/25 bg-emerald-400/10 px-2.5 py-0.5 font-mono text-[10px] font-bold text-emerald-200">
          <TrendingDown className="h-3 w-3" aria-hidden="true" />
          {frame.savings}
        </span>
      </div>

      {/* 3-Stage Animated Pipeline */}
      <div className="relative z-10 mt-4 grid items-center gap-3 md:grid-cols-[1fr_auto_0.95fr_auto_1.2fr]">
        {/* Stage 1: Verified SME Inputs */}
        <div className="space-y-1.5">
          <p className="font-mono text-[9px] font-bold uppercase tracking-[0.14em] text-slate-400">
            01 · Verified Vault ({verifiedDocsCount} files)
          </p>
          {[
            { name: 'GSTR-3B & GSTR-1', tag: 'Tax' },
            { name: 'Bank CSV / AA', tag: 'Cash' },
            { name: 'ITR & Stock DP', tag: 'Limit' },
            { name: 'Gov Patta / UDIN', tag: 'Proof' },
          ].map((doc, idx) => (
            <div
              key={doc.name}
              className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.09] bg-white/[0.04] px-2.5 py-1.5 text-[10.5px] font-semibold text-slate-100"
            >
              <span className="flex min-w-0 items-center gap-1.5 truncate">
                <FileText className={cn('h-3 w-3 shrink-0', idx % 2 === 0 ? 'text-violet-300' : 'text-emerald-300')} aria-hidden="true" />
                <span className="truncate">{doc.name}</span>
              </span>
              <span className="shrink-0 rounded bg-white/[0.07] px-1.5 py-0.5 font-mono text-[8.5px] uppercase text-slate-300">
                {doc.tag}
              </span>
            </div>
          ))}
        </div>

        {/* Connector 1 */}
        <div className="hidden items-center justify-center md:flex" aria-hidden="true">
          <svg width="46" height="96" viewBox="0 0 46 96" fill="none">
            <path d="M0 16 C22 16, 22 48, 46 48" stroke="rgba(167,139,250,0.28)" strokeWidth="1.5" />
            <path d="M0 48 L46 48" stroke="rgba(52,211,153,0.34)" strokeWidth="1.5" />
            <path d="M0 80 C22 80, 22 48, 46 48" stroke="rgba(167,139,250,0.28)" strokeWidth="1.5" />
            <path d="M0 16 C22 16, 22 48, 46 48" stroke="#A78BFA" strokeWidth="2" strokeDasharray="6 14" className="animate-flowDash" />
            <path d="M0 48 L46 48" stroke="#34D399" strokeWidth="2" strokeDasharray="6 12" className="animate-flowDash" />
            <path d="M0 80 C22 80, 22 48, 46 48" stroke="#A78BFA" strokeWidth="2" strokeDasharray="6 16" className="animate-flowDash" />
          </svg>
        </div>

        {/* Stage 2: Center BOM SHA-256 Vault */}
        <div className="relative overflow-hidden rounded-2xl border border-violet-400/35 bg-gradient-to-b from-violet-500/15 via-[#131932] to-emerald-500/10 p-3.5 text-center">
          <div
            className="animate-scanBeam pointer-events-none absolute inset-y-0 w-10 bg-gradient-to-r from-transparent via-violet-300/20 to-transparent"
            aria-hidden="true"
          />
          <div className="relative mx-auto flex h-12 w-12 items-center justify-center">
            <svg className="animate-orbitSlow absolute inset-0 h-12 w-12" viewBox="0 0 48 48" fill="none" aria-hidden="true">
              <circle cx="24" cy="24" r="21" stroke="rgba(167,139,250,0.38)" strokeWidth="1.5" strokeDasharray="5 5" />
              <circle cx="24" cy="3" r="2.3" fill="#34D399" />
            </svg>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-violet-600 to-emerald-600 text-white shadow-sm">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <p className="mt-2 font-mono text-[9px] font-bold uppercase tracking-[0.14em] text-violet-200">SHA-256 Vault</p>
          <p className="mt-0.5 text-[22px] font-extrabold leading-none tracking-tight text-white tnum">
            {readinessScore}
            <span className="text-[11px] font-bold text-emerald-300">/100</span>
          </p>
          <p className="mt-1 font-mono text-[9.5px] font-semibold text-slate-300 tnum">
            WC Limit {eligibleLimitLabel}
          </p>
          <div className="mt-2 inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.06] px-2 py-0.5 font-mono text-[8.5px] font-bold text-emerald-200">
            <Lock className="h-2.5 w-2.5" aria-hidden="true" />
            {chainCount} Chain Seals
          </div>
        </div>

        {/* Connector 2 */}
        <div className="hidden items-center justify-center md:flex" aria-hidden="true">
          <svg width="46" height="96" viewBox="0 0 46 96" fill="none">
            <path d="M0 48 C24 48, 24 18, 46 18" stroke="rgba(52,211,153,0.35)" strokeWidth="1.5" />
            <path d="M0 48 L46 48" stroke="rgba(167,139,250,0.28)" strokeWidth="1.5" />
            <path d="M0 48 C24 48, 24 78, 46 78" stroke="rgba(167,139,250,0.25)" strokeWidth="1.5" />
            <path d="M0 48 C24 48, 24 18, 46 18" stroke="#34D399" strokeWidth="2.2" strokeDasharray="6 12" className="animate-flowDash" />
            <path d="M0 48 L46 48" stroke="#A78BFA" strokeWidth="1.8" strokeDasharray="6 14" className="animate-flowDash" />
            <path d="M0 48 C24 48, 24 78, 46 78" stroke="#A78BFA" strokeWidth="1.8" strokeDasharray="6 16" className="animate-flowDash" />
          </svg>
        </div>

        {/* Stage 3: Live Blind Bank Bidding */}
        <div>
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <p className="font-mono text-[9px] font-bold uppercase tracking-[0.14em] text-slate-400">
              03 · Blind Bank Bids
            </p>
            <span className="inline-flex items-center gap-1 text-[9px] font-bold text-emerald-300">
              <Gavel className="h-2.5 w-2.5" aria-hidden="true" />
              Zero-PII
            </span>
          </div>
          <div className="space-y-1.5">
            {frame.bids.map((bid) => (
              <div
                key={`${frameIdx}-${bid.bank}`}
                className={cn(
                  'flex items-center justify-between gap-2 rounded-xl border px-2.5 py-2 transition-all duration-300',
                  bid.winning
                    ? 'border-emerald-400/45 bg-emerald-400/15 shadow-[0_0_20px_-8px_rgba(16,185,129,0.55)]'
                    : 'border-white/[0.08] bg-white/[0.035]',
                )}
              >
                <div className="min-w-0">
                  <p className="flex items-center gap-1 truncate text-[11px] font-extrabold text-white">
                    <Landmark className={cn('h-3 w-3 shrink-0', bid.winning ? 'text-emerald-300' : 'text-slate-400')} aria-hidden="true" />
                    <span className="truncate">{bid.bank}</span>
                  </p>
                  <p className="truncate text-[9px] font-medium text-slate-300">
                    {bid.limit} · {bid.type}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className={cn('font-mono text-[13.5px] font-extrabold leading-none tnum', bid.winning ? 'text-emerald-300' : 'text-slate-200')}>
                    {bid.rate}
                  </p>
                  {bid.winning && (
                    <span className="mt-0.5 inline-block font-mono text-[8px] font-bold uppercase tracking-wider text-emerald-200">
                      Best bid
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Round status footer */}
      <div className="relative z-10 mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.07] pt-2.5 text-[10px] font-semibold text-slate-300">
        <span className="inline-flex items-center gap-1.5">
          <Sparkles className="h-3 w-3 text-violet-300" aria-hidden="true" />
          {frame.label}
        </span>
        <div className="flex items-center gap-1.5">
          {AUCTION_FRAMES.map((item, idx) => (
            <button
              key={item.label}
              type="button"
              onClick={() => setFrameIdx(idx)}
              className={cn(
                'h-1.5 rounded-full transition-all',
                idx === frameIdx ? 'w-5 bg-emerald-400' : 'w-1.5 bg-white/25 hover:bg-white/45',
              )}
              aria-label={`Show auction round ${idx + 1}`}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * Sleek 4-stage institutional telemetry strip for the Reverse Loan Auction hero.
 */
export function LoanAuctionPulseVisual() {
  const steps = [
    { step: '01', title: 'Zero-PII Teaser', sub: 'SME-IND-XXXX code', icon: Lock, tone: 'text-violet-300 border-violet-400/30 bg-violet-500/15' },
    { step: '02', title: 'Blind Bank Bidding', sub: 'ROI, fees & TAT', icon: Gavel, tone: 'text-emerald-300 border-emerald-400/30 bg-emerald-500/15' },
    { step: '03', title: 'All-In Cost Rank', sub: 'Sorted Year-1 APR', icon: TrendingDown, tone: 'text-sky-300 border-sky-400/30 bg-sky-500/15' },
    { step: '04', title: '30-Day RLS Unlock', sub: 'Winner-only consent', icon: BadgeCheck, tone: 'text-amber-200 border-amber-400/30 bg-amber-500/15' },
  ];

  return (
    <div className="mt-4 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
      {steps.map((item) => {
        const Icon = item.icon;
        return (
          <div
            key={item.step}
            className="relative overflow-hidden rounded-xl border border-white/10 bg-white/[0.045] px-3 py-2.5 backdrop-blur-sm"
          >
            <div className="flex items-center gap-2">
              <span className={cn('flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border', item.tone)}>
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="font-mono text-[9px] font-bold uppercase tracking-[0.14em] text-slate-400">Step {item.step}</p>
                <p className="truncate text-[11.5px] font-extrabold text-white">{item.title}</p>
              </div>
            </div>
            <p className="mt-1.5 truncate font-mono text-[9.5px] text-slate-300">{item.sub}</p>
          </div>
        );
      })}
    </div>
  );
}

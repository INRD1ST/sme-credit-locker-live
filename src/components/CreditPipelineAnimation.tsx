import { useEffect, useRef, useState, type TouchEvent as ReactTouchEvent } from 'react';
import {
  BadgeCheck,
  ChevronLeft,
  ChevronRight,
  FileText,
  Fingerprint,
  Gavel,
  Landmark,
  Lock,
  ShieldCheck,
  TrendingDown,
} from 'lucide-react';
import { cn } from './ui';

const SLIDE_MS = 4200;

const SLIDES = [
  { id: 'vault', label: '01 · VERIFIED VAULT' },
  { id: 'seal', label: '02 · SHA-256 VAULT SEAL' },
  { id: 'bids', label: '03 · BLIND BANK BIDS' },
] as const;

const VERIFIED_DOCS: Array<{ name: string; tag: string }> = [
  { name: 'GSTR-3B & GSTR-1', tag: 'TAX' },
  { name: 'Bank CSV', tag: 'CASH' },
  { name: 'ITR & Stock DP', tag: 'LIMIT' },
  { name: 'Gov Patta', tag: 'PROOF' },
];

const BLIND_BIDS: Array<{
  bank: string;
  type: string;
  rate: number;
  limit: number;
  winning?: boolean;
}> = [
  { bank: 'PSU Bank A', type: 'Working Capital CC', rate: 9.15, limit: 19.5, winning: true },
  { bank: 'Private Bank B', type: 'Dropline OD', rate: 9.6, limit: 20.0 },
  { bank: 'NBFC Desk C', type: 'Flexi Term Loan', rate: 10.35, limit: 22.0 },
];

const EST_SAVINGS_LAKHS = 1.88;

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    try {
      const media = window.matchMedia('(prefers-reduced-motion: reduce)');
      setReduced(media.matches);
      const listener = (event: MediaQueryListEvent) => setReduced(event.matches);
      media.addEventListener('change', listener);
      return () => media.removeEventListener('change', listener);
    } catch {
      return undefined;
    }
  }, []);
  return reduced;
}

/** Eased 0 -> 1 count-up progress used for numeric tick-up animations. */
function useCountProgress(active: boolean, duration = 950): number {
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    if (!active) {
      setProgress(0);
      return undefined;
    }
    const prefersReduced =
      typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      setProgress(1);
      return undefined;
    }
    let frame = 0;
    let start: number | null = null;
    setProgress(0);
    const tick = (timestamp: number) => {
      if (start === null) start = timestamp;
      const t = Math.min(1, (timestamp - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setProgress(eased);
      if (t < 1) {
        frame = window.requestAnimationFrame(tick);
      }
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [active, duration]);

  return progress;
}

function parseLimitLabel(label: string): { prefix: string; value: number; suffix: string; decimals: number } | null {
  const match = label.match(/^([^\d]*)(\d+(?:\.\d+)?)(.*)$/);
  if (!match) return null;
  const value = Number(match[2]);
  if (!Number.isFinite(value)) return null;
  const decimals = match[2].includes('.') ? match[2].split('.')[1].length : 0;
  return { prefix: match[1] ?? '', value, suffix: match[3] ?? ' L', decimals };
}

export interface CreditPipelineProps {
  compact?: boolean;
  readinessScore?: number;
  verifiedDocsCount?: number;
  eligibleLimitLabel?: string;
  chainCount?: number;
  className?: string;
}

/**
 * Interactive institutional 3-slide mobile carousel illustrating how SME
 * financial records flow into the BOM Protocol SHA-256 Vault and trigger
 * blind bank rate competition. Auto-cycles with a progress timer, supports
 * swipe + dot + arrow navigation and counts numeric metrics up per slide.
 */
export function CreditPipelineAnimation({
  compact = false,
  readinessScore = 88,
  verifiedDocsCount = 6,
  eligibleLimitLabel = '₹19.5 L',
  chainCount = 12,
  className,
}: CreditPipelineProps) {
  const [slide, setSlide] = useState(0);
  const [paused, setPaused] = useState(false);
  const [timerKey, setTimerKey] = useState(0);
  const reducedMotion = usePrefersReducedMotion();
  const touchStartX = useRef<number | null>(null);
  const touchStartY = useRef<number | null>(null);

  const slotProgress = useCountProgress(slide === 0);
  const sealProgress = useCountProgress(slide === 1);
  const bidProgress = useCountProgress(slide === 2);

  const parsedLimit = parseLimitLabel(eligibleLimitLabel);
  const limitDisplay = parsedLimit
    ? `${parsedLimit.prefix}${(parsedLimit.value * sealProgress).toFixed(parsedLimit.decimals)}${parsedLimit.suffix}`
    : eligibleLimitLabel;

  const changeSlide = (direction: 1 | -1) => {
    setSlide((prev) => (prev + direction + SLIDES.length) % SLIDES.length);
    setTimerKey((key) => key + 1);
  };

  const selectSlide = (index: number) => {
    setSlide(index);
    setTimerKey((key) => key + 1);
  };

  useEffect(() => {
    if (paused || reducedMotion) return undefined;
    const timer = window.setTimeout(() => {
      setSlide((prev) => (prev + 1) % SLIDES.length);
      setTimerKey((key) => key + 1);
    }, SLIDE_MS);
    return () => window.clearTimeout(timer);
  }, [slide, paused, reducedMotion, timerKey]);

  const handleTouchStart = (event: ReactTouchEvent<HTMLDivElement>) => {
    const touch = event.touches[0];
    if (!touch) return;
    touchStartX.current = touch.clientX;
    touchStartY.current = touch.clientY;
    setPaused(true);
  };

  const handleTouchEnd = (event: ReactTouchEvent<HTMLDivElement>) => {
    const startX = touchStartX.current;
    const startY = touchStartY.current;
    touchStartX.current = null;
    touchStartY.current = null;
    setPaused(false);
    const touch = event.changedTouches[0];
    if (startX === null || startY === null || !touch) return;
    const dx = touch.clientX - startX;
    const dy = touch.clientY - startY;
    if (Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy)) {
      changeSlide(dx < 0 ? 1 : -1);
    }
  };

  const handleTouchCancel = () => {
    touchStartX.current = null;
    touchStartY.current = null;
    setPaused(false);
  };

  const slideHeadingClass = 'font-mono text-[10px] font-bold uppercase tracking-[0.16em]';

  return (
    <div
      className={cn('tech-neon-border-loop relative isolate bg-[#060913] text-white', className)}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      aria-roledescription="carousel"
      aria-label="BOM Protocol SME-to-loan credit pipeline"
    >
      <div
        className={cn(
          'tech-corner-bracket relative overflow-hidden rounded-none border border-emerald-500/20 bg-[#060913]/95 text-white shadow-[0_24px_60px_-28px_rgba(0,0,0,0.85)]',
          compact ? 'p-3.5' : 'p-4 sm:p-5',
        )}
      >
        <div className="hero-grid pointer-events-none absolute inset-0 opacity-40" aria-hidden="true" />
        <div
          className="pointer-events-none absolute -left-16 -top-20 h-52 w-52 rounded-full bg-cyan-500/15 blur-3xl"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -bottom-20 -right-16 h-52 w-52 rounded-full bg-indigo-600/20 blur-3xl"
          aria-hidden="true"
        />

        {/* Header bar */}
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 border-b border-emerald-400/15 pb-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <span className="inline-flex h-2 w-2 shrink-0 animate-pulseSoft rounded-full bg-emerald-400 shadow-[0_0_10px_#00FF9D]" />
            <span className="truncate font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-cyan-100/90">
              BOM PROTOCOL // LIVE SME-TO-LOAN ENGINE
            </span>
          </div>
          <span className="inline-flex items-center gap-1.5 border border-cyan-400/25 bg-cyan-400/[0.08] px-2 py-0.5 font-mono text-[9.5px] font-bold tabular-nums text-cyan-200">
            <span className="h-1.5 w-1.5 rounded-full bg-cyan-300 shadow-[0_0_8px_#00F0FF]" />
            0{slide + 1}/03
          </span>
        </div>

        {/* Swipeable 3-slide viewport */}
        <div
          className="relative z-10 overflow-hidden"
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
          onTouchCancel={handleTouchCancel}
        >
          <div
            className={cn(
              'flex items-stretch transition-transform duration-500 ease-out',
              reducedMotion && 'transition-none',
            )}
            style={{ transform: `translate3d(-${slide * 100}%, 0, 0)` }}
          >
            {/* ---------------------------------------------------------- */}
            {/* Slide 1 — 01 · VERIFIED VAULT                              */}
            {/* ---------------------------------------------------------- */}
            <section
              aria-roledescription="slide"
              aria-label="Slide 1 of 3: 01 · Verified Vault"
              aria-hidden={slide !== 0}
              className="flex w-full min-w-full shrink-0 flex-col justify-center py-3"
            >
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                <p className={cn(slideHeadingClass, 'text-emerald-300')}>01 · VERIFIED VAULT</p>
                <span className="inline-flex items-center gap-1 border border-emerald-400/30 bg-emerald-400/10 px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-emerald-200">
                  <Lock className="h-2.5 w-2.5" aria-hidden="true" />
                  {verifiedDocsCount} files sealed
                </span>
              </div>
              <div className="space-y-1.5">
                {VERIFIED_DOCS.map((doc, idx) => (
                  <div
                    key={doc.name}
                    className="flex items-center justify-between gap-2 rounded-none border border-emerald-400/15 bg-[#0b1220]/85 px-2.5 py-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="relative flex h-5 w-5 shrink-0 items-center justify-center border border-emerald-400/25 bg-emerald-400/10">
                        <Lock
                          className={cn(
                            'h-2.5 w-2.5 text-emerald-300',
                            idx % 2 === 0 ? 'animate-pulseSoft' : 'drop-shadow-[0_0_5px_rgba(0,255,157,0.7)]',
                          )}
                          aria-hidden="true"
                        />
                      </span>
                      <FileText
                        className={cn('h-3 w-3 shrink-0', idx % 2 === 0 ? 'text-cyan-300' : 'text-emerald-300')}
                        aria-hidden="true"
                      />
                      <span className="truncate text-[11.5px] font-bold text-slate-100">{doc.name}</span>
                    </span>
                    <span
                      className="flex shrink-0 items-center gap-1.5 transition-opacity duration-300"
                      style={{ opacity: Math.min(1, Math.max(0, slotProgress * 4.4 - idx * 0.9)) }}
                    >
                      <span className="border border-cyan-400/25 bg-cyan-400/10 px-1.5 py-0.5 font-mono text-[8.5px] font-bold uppercase tracking-wider text-cyan-200">
                        {doc.tag}
                      </span>
                      <BadgeCheck
                        className="h-3.5 w-3.5 text-emerald-400 drop-shadow-[0_0_6px_rgba(0,255,157,0.65)]"
                        aria-hidden="true"
                      />
                    </span>
                  </div>
                ))}
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 border border-emerald-400/20 bg-emerald-400/[0.05] px-2.5 py-2">
                <span className="inline-flex items-center gap-1.5 font-mono text-[9px] font-bold uppercase tracking-[0.11em] text-emerald-200">
                  <BadgeCheck className="h-3 w-3 text-emerald-300" aria-hidden="true" />
                  4/4 rails parsed · zero raw files leave device
                </span>
                <span className="font-mono text-[9px] font-bold tabular-nums text-cyan-200">
                  {Math.round(verifiedDocsCount * slotProgress)} files SHA-256 sealed
                </span>
              </div>
            </section>

            {/* ---------------------------------------------------------- */}
            {/* Slide 2 — 02 · SHA-256 VAULT SEAL                          */}
            {/* ---------------------------------------------------------- */}
            <section
              aria-roledescription="slide"
              aria-label="Slide 2 of 3: 02 · SHA-256 Vault Seal"
              aria-hidden={slide !== 1}
              className="flex w-full min-w-full shrink-0 flex-col justify-center py-3"
            >
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                <p className={cn(slideHeadingClass, 'text-cyan-300')}>02 · SHA-256 VAULT SEAL</p>
                <span className="inline-flex items-center gap-1.5 border border-emerald-400/30 bg-emerald-400/10 px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-emerald-200">
                  <Lock className="h-2.5 w-2.5" aria-hidden="true" />
                  Zero-PII
                </span>
              </div>
              <div className="relative mx-auto w-full max-w-[340px] overflow-hidden border border-cyan-400/25 bg-[#060913]/90 px-3.5 py-3">
                {/* Biometric scan line + center laser */}
                <div
                  className="pointer-events-none absolute inset-x-0 top-0 z-10 h-10 animate-scanVertical bg-gradient-to-b from-transparent via-cyan-300/25 to-transparent"
                  aria-hidden="true"
                />
                <div
                  className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-gradient-to-r from-transparent via-emerald-300/60 to-transparent"
                  aria-hidden="true"
                />
                <div
                  className="splash-shield-halo pointer-events-none absolute -right-8 -top-10 h-32 w-32 rounded-full bg-cyan-500/15 blur-2xl"
                  aria-hidden="true"
                />
                <div className="relative flex items-center gap-3.5">
                  <div className="relative flex h-16 w-16 shrink-0 items-center justify-center">
                    <svg
                      className="absolute inset-0 h-16 w-16 animate-orbitSlow"
                      viewBox="0 0 64 64"
                      fill="none"
                      aria-hidden="true"
                    >
                      <circle
                        cx="32"
                        cy="32"
                        r="29"
                        stroke="rgba(0,240,255,0.38)"
                        strokeWidth="1.2"
                        strokeDasharray="4 5"
                      />
                      <circle cx="32" cy="3" r="2.2" fill="#00FF9D" />
                      <circle cx="3" cy="32" r="1.5" fill="#00F0FF" />
                    </svg>
                    <span className="flex h-11 w-11 items-center justify-center border border-emerald-400/40 bg-gradient-to-br from-emerald-500/25 to-cyan-500/15 text-emerald-200 shadow-[0_0_22px_-6px_rgba(0,255,157,0.65)]">
                      <Fingerprint className="h-5 w-5" aria-hidden="true" />
                    </span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-mono text-[8.5px] font-bold uppercase tracking-[0.14em] text-slate-400">
                      Zero-PII Vault Rating
                    </p>
                    <p className="mt-0.5 flex items-baseline gap-1 text-white">
                      <span className="text-[32px] font-extrabold leading-none tabular-nums">
                        {Math.round(readinessScore * sealProgress)}
                      </span>
                      <span className="text-[12px] font-bold text-emerald-300">/100</span>
                    </p>
                    <div className="mt-2 h-1.5 w-full overflow-hidden border border-white/10 bg-white/[0.04]">
                      <div
                        className="h-full bg-gradient-to-r from-emerald-400 via-cyan-400 to-indigo-500"
                        style={{ width: `${Math.max(0, Math.min(100, readinessScore * sealProgress))}%` }}
                      />
                    </div>
                  </div>
                </div>
                <div className="relative mt-3 grid grid-cols-2 gap-2">
                  <div className="border border-white/10 bg-white/[0.04] px-2.5 py-2">
                    <p className="font-mono text-[8.5px] font-bold uppercase tracking-[0.12em] text-slate-400">WC Limit</p>
                    <p className="mt-0.5 text-[17px] font-extrabold leading-none text-emerald-300 tabular-nums">
                      {limitDisplay}
                    </p>
                  </div>
                  <div className="border border-white/10 bg-white/[0.04] px-2.5 py-2">
                    <p className="font-mono text-[8.5px] font-bold uppercase tracking-[0.12em] text-slate-400">
                      Chain Seals
                    </p>
                    <p className="mt-0.5 flex items-center gap-1.5 text-[17px] font-extrabold leading-none text-cyan-200 tabular-nums">
                      <ShieldCheck className="h-4 w-4 text-cyan-300" aria-hidden="true" />
                      {Math.round(chainCount * sealProgress)}
                    </p>
                  </div>
                </div>
              </div>
              <p className="mt-2 text-center font-mono text-[8.5px] font-semibold uppercase tracking-[0.12em] text-slate-400">
                SHA-256 hash chain · {chainCount} seals · Zero PII exposed
              </p>
            </section>

            {/* ---------------------------------------------------------- */}
            {/* Slide 3 — 03 · BLIND BANK BIDS                             */}
            {/* ---------------------------------------------------------- */}
            <section
              aria-roledescription="slide"
              aria-label="Slide 3 of 3: 03 · Blind Bank Bids"
              aria-hidden={slide !== 2}
              className="flex w-full min-w-full shrink-0 flex-col justify-center py-3"
            >
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                <p className={cn(slideHeadingClass, 'text-emerald-300')}>03 · BLIND BANK BIDS</p>
                <span className="inline-flex items-center gap-1 border border-emerald-400/30 bg-emerald-400/10 px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-emerald-200">
                  <Gavel className="h-2.5 w-2.5" aria-hidden="true" />
                  Zero-PII
                </span>
              </div>
              <div className="space-y-1.5">
                {BLIND_BIDS.map((bid) => (
                  <div
                    key={bid.bank}
                    className={cn(
                      'flex items-center justify-between gap-2 border px-2.5 py-2 transition-all duration-300',
                      bid.winning
                        ? 'border-emerald-400/55 bg-emerald-400/[0.12] shadow-[0_0_24px_-10px_rgba(0,255,157,0.8)]'
                        : 'border-white/10 bg-white/[0.035]',
                    )}
                  >
                    <div className="min-w-0">
                      <p className="flex items-center gap-1.5 truncate text-[11.5px] font-extrabold text-white">
                        <Landmark
                          className={cn('h-3 w-3 shrink-0', bid.winning ? 'text-emerald-300' : 'text-slate-400')}
                          aria-hidden="true"
                        />
                        <span className="truncate">{bid.bank}</span>
                        {bid.winning && (
                          <span className="shrink-0 border border-emerald-400/40 bg-emerald-400/15 px-1.5 py-px font-mono text-[8px] font-bold uppercase tracking-wider text-emerald-200">
                            Best bid
                          </span>
                        )}
                      </p>
                      <p className="mt-0.5 truncate font-mono text-[9.5px] font-semibold text-slate-300 tabular-nums">
                        ₹{(bid.limit * bidProgress).toFixed(1)} L · {bid.type}
                      </p>
                    </div>
                    <p
                      className={cn(
                        'shrink-0 font-mono text-[15px] font-extrabold leading-none tabular-nums',
                        bid.winning ? 'text-emerald-300' : 'text-slate-200',
                      )}
                    >
                      {(bid.rate * bidProgress).toFixed(2)}%
                    </p>
                  </div>
                ))}
              </div>
              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 border border-emerald-400/25 bg-gradient-to-r from-emerald-500/15 via-cyan-500/10 to-indigo-500/15 px-3 py-2">
                <span className="inline-flex items-center gap-1.5 text-[10.5px] font-bold text-emerald-100">
                  <TrendingDown className="h-3.5 w-3.5 shrink-0 text-emerald-300" aria-hidden="true" />
                  Lowest All-In Year-1 Cost locked
                </span>
                <span className="font-mono text-[11px] font-extrabold text-emerald-300 tabular-nums">
                  ₹{(EST_SAVINGS_LAKHS * bidProgress).toFixed(2)} L / yr est. saved
                </span>
              </div>
            </section>
          </div>
        </div>

        {/* Progress timer + dots + arrow controls */}
        <div className="relative z-10 mt-2.5 border-t border-emerald-400/15 pt-2.5">
          <div className="mb-2 flex items-center gap-2">
            <div className="h-1 flex-1 overflow-hidden border border-white/10 bg-white/[0.05]">
              <span
                key={`${slide}-${timerKey}`}
                className="pipeline-progress-bar"
                style={{ animationPlayState: paused || reducedMotion ? 'paused' : 'running' }}
              />
            </div>
            <span className="font-mono text-[8.5px] font-bold uppercase tracking-[0.12em] text-slate-400">
              Auto-cycle
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5" role="tablist" aria-label="Pipeline slides">
              {SLIDES.map((item, idx) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => selectSlide(idx)}
                  aria-label={`Show ${item.label}`}
                  aria-pressed={slide === idx}
                  className={cn(
                    'flex min-h-0 items-center gap-1.5 rounded-none border px-2 py-1 font-mono text-[8.5px] font-bold uppercase tracking-[0.1em] transition',
                    slide === idx
                      ? 'border-emerald-400/50 bg-emerald-400/15 text-emerald-100'
                      : 'border-white/10 bg-white/[0.03] text-slate-400 hover:border-cyan-400/40 hover:text-cyan-200',
                  )}
                >
                  <span
                    className={cn(
                      'h-1.5 w-1.5 rounded-full',
                      slide === idx ? 'bg-emerald-400 shadow-[0_0_8px_#00FF9D]' : 'bg-white/25',
                    )}
                    aria-hidden="true"
                  />
                  <span className="hidden sm:inline">0{idx + 1}</span>
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => changeSlide(-1)}
                aria-label="Previous pipeline slide"
                className="flex h-7 w-7 min-h-0 items-center justify-center rounded-none border border-white/15 bg-white/[0.04] text-slate-300 transition hover:border-cyan-400/50 hover:text-cyan-200"
              >
                <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => changeSlide(1)}
                aria-label="Next pipeline slide"
                className="flex h-7 w-7 min-h-0 items-center justify-center rounded-none border border-white/15 bg-white/[0.04] text-slate-300 transition hover:border-cyan-400/50 hover:text-cyan-200"
              >
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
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
    {
      step: '01',
      title: 'Zero-PII Teaser',
      sub: 'SME-IND-XXXX code',
      icon: Lock,
      tone: 'text-cyan-300 border-cyan-400/30 bg-cyan-500/15',
    },
    {
      step: '02',
      title: 'Blind Bank Bidding',
      sub: 'ROI, fees & TAT',
      icon: Gavel,
      tone: 'text-emerald-300 border-emerald-400/30 bg-emerald-500/15',
    },
    {
      step: '03',
      title: 'All-In Cost Rank',
      sub: 'Sorted Year-1 APR',
      icon: TrendingDown,
      tone: 'text-sky-300 border-sky-400/30 bg-sky-500/15',
    },
    {
      step: '04',
      title: '30-Day RLS Unlock',
      sub: 'Winner-only consent',
      icon: BadgeCheck,
      tone: 'text-amber-200 border-amber-400/30 bg-amber-500/15',
    },
  ];

  return (
    <div className="mt-4 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
      {steps.map((item) => {
        const Icon = item.icon;
        return (
          <div
            key={item.step}
            className="tech-corner-bracket relative overflow-hidden rounded-none border border-emerald-500/20 bg-[#0b1220]/85 px-3 py-2.5 backdrop-blur-sm"
          >
            <div className="flex items-center gap-2">
              <span className={cn('flex h-7 w-7 shrink-0 items-center justify-center rounded-none border', item.tone)}>
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="font-mono text-[9px] font-bold uppercase tracking-[0.14em] text-slate-400">
                  Step {item.step}
                </p>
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

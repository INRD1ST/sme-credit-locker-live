import { useEffect, useId, useMemo, useState } from 'react';
import {
  ArrowRight,
  BadgeCheck,
  Building2,
  Check,
  Clock,
  Gavel,
  Loader2,
  MessageCircle,
  QrCode,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { decodePan, validateUdyam } from '../lib/govPublicApis';
import { formatLakhs, formatNumberIN, getFinancialYearLabel } from '../lib/format';
import { passportIsActive } from '../lib/passport';
import { fetchActiveCreditPassportRow } from '../lib/supabaseStore';
import { buildPassportWhatsAppUrl, openWhatsAppShare } from '../lib/whatsapp';
import type { Profile, ProfileAnalytics } from '../types';
import { Button, cn } from './ui';

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    try {
      const query = window.matchMedia('(prefers-reduced-motion: reduce)');
      setReduced(query.matches);
      const listener = (event: MediaQueryListEvent) => setReduced(event.matches);
      query.addEventListener('change', listener);
      return () => query.removeEventListener('change', listener);
    } catch {
      return undefined;
    }
  }, []);
  return reduced;
}

function AnimatedReadinessGauge({ score, band, grade }: { score: number; band: string; grade: string }) {
  const gradientId = useId().replace(/[^a-zA-Z0-9]/g, '');
  const reducedMotion = usePrefersReducedMotion();
  const [progress, setProgress] = useState(0);
  const size = 188;
  const stroke = 13;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, score));

  useEffect(() => {
    if (reducedMotion) {
      setProgress(clamped);
      return undefined;
    }
    let frame = 0;
    let start: number | null = null;
    const duration = 1100;
    setProgress(0);
    const tick = (timestamp: number) => {
      if (start === null) start = timestamp;
      const t = Math.min(1, (timestamp - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setProgress(clamped * eased);
      if (t < 1) frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [clamped, reducedMotion]);

  const offset = circumference * (1 - progress / 100);
  const from = clamped >= 75 ? '#059669' : clamped >= 50 ? '#D97706' : '#DC2626';
  const to = clamped >= 75 ? '#34D399' : clamped >= 50 ? '#FBBF24' : '#F87171';
  const bandTone = clamped >= 75 ? 'text-emerald-300' : clamped >= 50 ? 'text-amber-300' : 'text-red-300';

  return (
    <div
      className="relative inline-flex shrink-0 items-center justify-center"
      style={{ width: size, height: size }}
      role="img"
      aria-label={`Credit readiness score ${clamped} out of 100, ${band}, grade ${grade}`}
    >
      <svg width={size} height={size} className="-rotate-90 drop-shadow-[0_0_18px_rgba(16,185,129,0.18)]">
        <defs>
          <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={from} />
            <stop offset="100%" stopColor={to} />
          </linearGradient>
        </defs>
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="rgba(255,255,255,0.11)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={`url(#${gradientId})`}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          style={{ transition: reducedMotion ? 'none' : 'stroke-dashoffset 80ms linear' }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-[9px] font-extrabold uppercase tracking-[0.18em] text-emerald-200/90">Readiness</span>
        <span className="mt-0.5 text-[48px] font-extrabold leading-none tracking-tight text-white tnum">{Math.round(progress)}</span>
        <span className="mt-0.5 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-300">/ 100</span>
        <span className={cn('mt-1.5 rounded-full border border-white/10 bg-white/[0.07] px-2 py-0.5 text-[10px] font-extrabold', bandTone)}>
          {band} · {grade}
        </span>
      </div>
    </div>
  );
}

function AnimatedLakhsDisplay({ value }: { value: number }) {
  const reducedMotion = usePrefersReducedMotion();
  const [display, setDisplay] = useState(value);

  useEffect(() => {
    const target = Number.isFinite(value) ? Math.max(0, value) : 0;
    if (reducedMotion) {
      setDisplay(target);
      return undefined;
    }
    let frame = 0;
    let start: number | null = null;
    const duration = 950;
    const tick = (timestamp: number) => {
      if (start === null) start = timestamp;
      const t = Math.min(1, (timestamp - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(target * eased);
      if (t < 1) frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [value, reducedMotion]);

  return <>{formatLakhs(display)}</>;
}

export function HeroCreditPassportCard({
  profile,
  analytics,
  now,
  chainCount,
  onSharePassport,
  onStartAuction,
}: {
  profile: Profile;
  analytics: ProfileAnalytics;
  now: Date;
  chainCount: number;
  onSharePassport: () => void;
  onStartAuction: () => void;
}) {
  const { score, exposure, metrics } = analytics;
  const { generateCreditPassport, toast } = useApp();
  const [passportCode, setPassportCode] = useState<string | null>(null);
  const [sharingWhatsApp, setSharingWhatsApp] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void fetchActiveCreditPassportRow(profile.id)
      .then((passport) => {
        if (cancelled) return;
        setPassportCode(passport && passportIsActive(passport) ? passport.passportCode : null);
      })
      .catch(() => {
        if (!cancelled) setPassportCode(null);
      });
    return () => {
      cancelled = true;
    };
  }, [profile.id, chainCount]);

  const govVerifiedCount = profile.docs.filter((doc) => doc.govVerified).length;
  const caUdinCount =
    (profile.caCertification ? 1 : 0) + profile.caBankCertificates.length + (profile.cma?.certified ? 1 : 0);

  const handleWhatsAppShare = async () => {
    if (sharingWhatsApp) return;
    setSharingWhatsApp(true);
    try {
      let code = passportCode;
      if (!code) {
        const passport = await generateCreditPassport();
        code = passport.passportCode;
        setPassportCode(code);
      }
      openWhatsAppShare(
        buildPassportWhatsAppUrl({
          readinessScore: score.total,
          govVerifiedCount,
          caUdinCount,
          chainSealed: chainCount > 0,
          passportCode: code,
        }),
      );
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Could not prepare the WhatsApp share link.', 'error');
    } finally {
      setSharingWhatsApp(false);
    }
  };

  const panDecoded = useMemo(() => decodePan(profile.pan), [profile.pan]);
  const udyamCheck = useMemo(
    () => validateUdyam(profile.udyam && profile.udyam !== 'Not linked yet' ? profile.udyam : ''),
    [profile.udyam],
  );

  const entityLabel = panDecoded.valid ? panDecoded.entityLabel : profile.entityType;
  const turnoverLakhs = metrics.gstTurnover;
  const msmeTier = turnoverLakhs <= 1000 ? 'Micro' : turnoverLakhs <= 10000 ? 'Small' : turnoverLakhs <= 50000 ? 'Medium' : 'Large';
  const wcProduct = exposure.products.find((product) => product.id === 'wc');
  const eligibleWcLimit = wcProduct && wcProduct.eligible > 0 ? wcProduct.eligible : exposure.total;

  const trustPills = useMemo(() => {
    const hasItr =
      Boolean(profile.itrJson) ||
      profile.docs.some((doc) => doc.verified && (doc.category === 'ITR Acknowledgement' || doc.category === 'ITR JSON'));
    const hasGst =
      Boolean(profile.gstJson) ||
      profile.docs.some((doc) => doc.verified && (doc.category === 'GSTR-1' || doc.category === 'GSTR-3B')) ||
      (metrics.gstTurnover > 0 && metrics.gstr1Turnover > 0);
    const hasBankCsv = Boolean(profile.bankStatement);
    const hasUdin =
      Boolean(profile.caCertification) || profile.caBankCertificates.length > 0 || Boolean(profile.cma?.certified);
    const hasGovPatta = profile.docs.some((doc) => doc.govVerified);
    const hasChain = chainCount > 0;
    return [
      { label: 'ITR', ok: hasItr, pendingHint: 'Upload / parse ITR JSON in Document Locker' },
      { label: 'GST', ok: hasGst, pendingHint: 'Add GSTR-1 & GSTR-3B data in Document Locker' },
      { label: 'Bank CSV', ok: hasBankCsv, pendingHint: 'Upload a bank statement CSV in AA & Cash Bridge' },
      { label: 'CA UDIN', ok: hasUdin, pendingHint: 'Get financials / CMA certified by your CA' },
      { label: 'Gov Patta', ok: hasGovPatta, pendingHint: 'Upload land records & get registry verification' },
      { label: 'Chain', ok: hasChain, pendingHint: 'Audit chain events appear after your first vault action' },
    ];
  }, [profile, metrics.gstTurnover, metrics.gstr1Turnover, chainCount]);

  return (
    <section className="passport-metal relative isolate overflow-hidden rounded-3xl border border-violet-400/25 p-5 text-white shadow-passport sm:p-7">
      <div className="hero-grid pointer-events-none absolute inset-0 opacity-45" aria-hidden="true" />
      <div className="animate-scanBeam pointer-events-none absolute inset-y-0 w-24 bg-gradient-to-r from-transparent via-violet-300/[0.07] to-transparent" aria-hidden="true" />
      <div className="pointer-events-none absolute -left-20 -top-24 h-72 w-72 rounded-full bg-violet-500/20 blur-3xl" aria-hidden="true" />
      <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-emerald-400/20 blur-3xl" aria-hidden="true" />
      <div className="pointer-events-none absolute -bottom-28 left-1/4 h-64 w-64 rounded-full bg-teal-300/10 blur-3xl" aria-hidden="true" />

      <div className="relative z-10 grid gap-6 xl:grid-cols-[minmax(0,1fr)_auto] xl:items-center">
        {/* Business identity */}
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-violet-300/30 bg-violet-400/15 px-3 py-1 font-mono text-[10px] font-extrabold uppercase tracking-[0.14em] text-violet-100">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
              BOM Protocol · Credit Passport
            </span>
            <span className="rounded-full border border-white/10 bg-white/[0.06] px-2.5 py-1 text-[10px] font-bold text-slate-200">
              {getFinancialYearLabel(now)}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300/20 bg-white/[0.05] px-2.5 py-1 text-[10px] font-bold text-emerald-100">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_0_3px_rgba(52,211,153,0.18)]" />
              Live · recalculated from vault
            </span>
          </div>

          <h2 className="mt-3.5 flex items-start gap-2.5 text-[25px] font-extrabold leading-tight tracking-tight text-white sm:text-[31px]">
            <Building2 className="mt-1 hidden h-7 w-7 shrink-0 text-emerald-300 sm:block" aria-hidden="true" />
            <span className="min-w-0 break-words">{profile.legalName}</span>
          </h2>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.07] px-2.5 py-1 text-[10.5px] font-bold text-slate-100"
              title={panDecoded.valid ? `PAN ${panDecoded.normalized} · 4th character ${panDecoded.entityCode} decodes to ${panDecoded.entityLabel}` : 'PAN entity decode unavailable'}
            >
              <Sparkles className="h-3 w-3 text-emerald-300" aria-hidden="true" />
              {entityLabel}
              {panDecoded.valid && <span className="font-mono text-[9.5px] font-semibold text-slate-300">· PAN {panDecoded.normalized}</span>}
            </span>
            <span
              className={cn(
                'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[10.5px] font-extrabold',
                udyamCheck.valid
                  ? 'border-emerald-300/30 bg-emerald-400/15 text-emerald-100'
                  : 'border-amber-300/25 bg-amber-400/10 text-amber-100',
              )}
              title={udyamCheck.valid ? `Udyam ${udyamCheck.normalized} · ${udyamCheck.stateName}` : 'Add your Udyam number in Document Locker → Business Identity to unlock PSL / CGTMSE badges'}
            >
              <BadgeCheck className="h-3 w-3" aria-hidden="true" />
              {udyamCheck.valid ? `Udyam ${msmeTier} · MSME` : 'Udyam not linked'}
            </span>
            <span className="rounded-lg border border-white/10 bg-white/[0.05] px-2.5 py-1 font-mono text-[10px] font-semibold text-slate-200">
              GSTIN {profile.gstin || '—'}
            </span>
            <span className="rounded-lg border border-white/10 bg-white/[0.05] px-2.5 py-1 text-[10.5px] font-semibold text-slate-200">
              {profile.city}, {profile.state}
            </span>
          </div>

          {/* Verified trust pills */}
          <div className="mt-4">
            <p className="text-[9.5px] font-extrabold uppercase tracking-[0.14em] text-slate-300/80">Verified trust signals</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {trustPills.map((pill) => (
                <span
                  key={pill.label}
                  title={pill.ok ? `${pill.label} verified` : pill.pendingHint}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10.5px] font-extrabold transition',
                    pill.ok
                      ? 'border-emerald-300/35 bg-emerald-400/15 text-emerald-100'
                      : 'border-white/10 bg-white/[0.04] text-slate-300/70',
                  )}
                >
                  <span>{pill.label}</span>
                  {pill.ok ? (
                    <Check className="h-3 w-3 text-emerald-300" aria-hidden="true" />
                  ) : (
                    <Clock className="h-3 w-3 text-slate-400" aria-hidden="true" />
                  )}
                </span>
              ))}
            </div>
          </div>

          {/* CTAs */}
          <div className="mt-5 flex flex-wrap gap-2.5">
            <Button variant="emerald" onClick={onSharePassport}>
              <QrCode className="h-4 w-4" aria-hidden="true" />
              Share Passport QR
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
            <Button
              variant="secondary"
              onClick={() => void handleWhatsAppShare()}
              disabled={sharingWhatsApp}
              title={passportCode ? 'Share a zero-PII verification message on WhatsApp' : 'Generates a 30-day QR passport if none is active, then opens WhatsApp'}
              className="!border-emerald-300/40 !bg-white/10 !text-white hover:!bg-white/15"
            >
              {sharingWhatsApp ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <MessageCircle className="h-4 w-4" aria-hidden="true" />
              )}
              {sharingWhatsApp ? 'Preparing…' : 'Share on WhatsApp'}
            </Button>
            <Button
              variant="outline-light"
              onClick={onStartAuction}
              className="!border-[#E7C978]/40 !bg-[#B48A2C]/20 !text-[#F8E7B5] hover:!bg-[#B48A2C]/30"
            >
              <Gavel className="h-4 w-4" aria-hidden="true" />
              Start Loan Auction
            </Button>
          </div>
        </div>

        {/* Gauge + eligible working capital limit */}
        <div className="flex flex-col items-center gap-4 xl:w-[268px] xl:shrink-0">
          <AnimatedReadinessGauge score={score.total} band={score.band} grade={score.grade} />

          <div className="w-full rounded-2xl border border-white/10 bg-white/[0.07] px-4 py-3.5 text-center backdrop-blur-sm">
            <p className="text-[9.5px] font-extrabold uppercase tracking-[0.14em] text-emerald-200/90">Eligible Working Capital Limit</p>
            <p className="mt-1 text-[28px] font-extrabold leading-none tracking-tight text-white tnum">
              <AnimatedLakhsDisplay value={eligibleWcLimit} />
            </p>
            <p className="mt-1.5 text-[10.5px] font-semibold text-slate-300 tnum">
              ≈ ₹{formatNumberIN(eligibleWcLimit * 100000, 0)}
            </p>
            <p className="mt-1 text-[9.5px] font-medium text-slate-400">
              Indicative WC limit · total exposure {formatLakhs(exposure.total)}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

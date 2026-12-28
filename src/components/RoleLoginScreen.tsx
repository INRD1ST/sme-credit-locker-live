import { useEffect, useMemo, useState, type ComponentType } from 'react';
import {
  ArrowRight,
  BadgeCheck,
  Briefcase,
  Calculator,
  CheckCircle2,
  EyeOff,
  KeyRound,
  Landmark,
  Link2,
  Loader2,
  Lock,
  Mail,
  QrCode,
  ShieldCheck,
  SkipForward,
  Sparkles,
  Unplug,
  UserPlus,
} from 'lucide-react';
import { BRAND_BYLINE } from '../data/catalog';
import { supabase } from '../lib/supabase';
import { clearPendingDmail, rememberPendingDmail, type DbRole } from '../lib/supabaseStore';
import { BomMark } from './BomMark';
import { CreditPipelineAnimation } from './CreditPipelineAnimation';
import { RegionStatusPill } from './RegionStatusPill';
import { ThemeToggle } from './ThemeToggle';
import { Badge, Button, cn } from './ui';

interface RoleOption {
  id: DbRole;
  label: string;
  shortLabel: string;
  tileDescription: string;
  description: string;
  icon: ComponentType<{ className?: string }>;
  accent: string;
  credentialLabel: string;
  credentialPlaceholder: string;
  orgPlaceholder: string;
}

const ROLE_OPTIONS: RoleOption[] = [
  {
    id: 'sme',
    label: 'SME Owner',
    shortLabel: 'SME',
    tileDescription: 'Build your credit vault & unlock the best loan offers',
    description: 'Build your business credit locker, upload documents, collateral, stock & DP and grant time-bound lender consent.',
    icon: Briefcase,
    accent: 'bg-emerald-600 text-white',
    credentialLabel: 'GSTIN',
    credentialPlaceholder: '27AAPFU0939F1ZV',
    orgPlaceholder: 'e.g. Sunrise Components Pvt Ltd',
  },
  {
    id: 'ca',
    label: 'Chartered Accountant',
    shortLabel: 'CA',
    tileDescription: 'Certify UDINs and reconcile assigned client files',
    description: 'Open SME files assigned to your email, reconcile GST / ITR / books, certify UDINs and attest the Cash Book.',
    icon: Calculator,
    accent: 'bg-indigo-600 text-white',
    credentialLabel: 'ICAI MRN',
    credentialPlaceholder: '148293',
    orgPlaceholder: 'e.g. Deshmukh & Associates',
  },
  {
    id: 'bank',
    label: 'Bank / NBFC / BRE Partner',
    shortLabel: 'Bank / BRE',
    tileDescription: 'Bid blind on consented, anonymized SME deals',
    description: 'Access only lockers with an active, non-expired consent granted to your banker email. Publish insurer plans and record BRE decisions.',
    icon: Landmark,
    accent: 'bg-[#0F1E32] text-[#E7C978]',
    credentialLabel: 'Employee / Institution ID',
    credentialPlaceholder: 'HDFC-BRE-2041',
    orgPlaceholder: 'e.g. HDFC Bank',
  },
  {
    id: 'gov',
    label: 'Government / Registry Verifier',
    shortLabel: 'Gov / Registry',
    tileDescription: 'Stamp land, lease and physical collateral records',
    description: 'Inspect offline collateral records, verify file SHA-256 hashes and stamp or reject registry verification.',
    icon: BadgeCheck,
    accent: 'bg-teal-700 text-white',
    credentialLabel: 'Registry Node ID',
    credentialPlaceholder: 'GOV-MH-0412',
    orgPlaceholder: 'e.g. Maharashtra e-Registry Node',
  },
];

const TRUST_BULLETS = [
  {
    icon: EyeOff,
    title: 'Zero-PII Bidding',
    detail: 'Banks see anonymized metrics only — never your name, GSTIN or documents until you consent.',
  },
  {
    icon: Unplug,
    title: 'Instant Consent Revocation',
    detail: 'Every access grant is scoped, time-bound and revocable in one click with immediate RLS cut-off.',
  },
  {
    icon: Link2,
    title: 'Tamper-Proof SHA-256 Audit Chain',
    detail: 'Every critical vault event is hash-chained, so any edit or deletion is instantly detectable.',
  },
];

const HEX_CHARS = '0123456789abcdef';

function randomHex(length: number): string {
  let out = '';
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(Math.ceil(length / 2));
    crypto.getRandomValues(bytes);
    for (let i = 0; i < bytes.length; i += 1) out += bytes[i].toString(16).padStart(2, '0');
    return out.slice(0, length);
  }
  for (let i = 0; i < length; i += 1) out += HEX_CHARS[Math.floor(Math.random() * HEX_CHARS.length)];
  return out;
}

interface SplashTelemetry {
  columns: string[][];
  microHashes: string[];
  ticker: string[];
}

function buildSplashTelemetry(): SplashTelemetry {
  const columns = Array.from({ length: 4 }, () =>
    Array.from({ length: 16 }, () => `${randomHex(8)} ${randomHex(12)} ${randomHex(6)} ${randomHex(4)}`),
  );
  const microHashes = Array.from({ length: 12 }, () => randomHex(16));
  const ticker = Array.from({ length: 12 }, () => randomHex(64));
  return { columns, microHashes, ticker };
}

/**
 * Cinematic dark opening scene: holographic grid, scrolling SHA-256 telemetry,
 * orbital rings around the glowing BOM cryptographic shield, a sweeping laser
 * scan and a terminal-style credential-vault boot readout.
 */
function VaultIntroSplash({ exiting, onSkip }: { exiting: boolean; onSkip: () => void }) {
  const telemetry = useMemo(buildSplashTelemetry, []);
  const [microIdx, setMicroIdx] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => {
      setMicroIdx((prev) => (prev + 1) % telemetry.microHashes.length);
    }, 140);
    return () => window.clearInterval(id);
  }, [telemetry.microHashes.length]);

  const renderColumn = (rows: string[], keyPrefix: string, duration: number, delay: number, alignRight = false) => (
    <div key={keyPrefix} className="h-full min-h-0 flex-1 overflow-hidden">
      <div className="splash-telemetry-col" style={{ animationDuration: `${duration}s`, animationDelay: `${delay}s` }}>
        {[...rows, ...rows].map((line, idx) => (
          <p
            key={`${keyPrefix}-${idx}`}
            className={cn(
              'whitespace-nowrap font-mono text-[8.5px] leading-[1.85] tracking-[0.08em]',
              alignRight ? 'text-right' : 'text-left',
              idx % 4 === 0 ? 'text-cyan-300/30' : idx % 3 === 0 ? 'text-indigo-300/25' : 'text-emerald-300/20',
            )}
          >
            {line}
          </p>
        ))}
      </div>
    </div>
  );

  return (
    <div
      className={cn(
        'splash-root fixed inset-0 z-[100] flex items-center justify-center overflow-hidden bg-[#060913] px-4 py-6 text-white',
        exiting && 'splash-root-exit',
      )}
      role="status"
      aria-label="Establishing secure credential vault"
    >
      {/* Holographic cybernetic grid + volumetric glows */}
      <div className="splash-grid pointer-events-none absolute inset-0" aria-hidden="true" />
      <div
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_44%,rgba(0,240,255,0.16),transparent_38%),radial-gradient(circle_at_50%_52%,rgba(0,255,157,0.12),transparent_58%),linear-gradient(180deg,rgba(6,9,19,0.2)_0%,transparent_28%,transparent_72%,rgba(6,9,19,0.94)_100%)]"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.16] [background-image:repeating-linear-gradient(0deg,rgba(0,240,255,0.4)_0px,rgba(0,240,255,0.4)_1px,transparent_1px,transparent_4px)]"
        aria-hidden="true"
      />

      {/* Scrolling SHA-256 telemetry columns */}
      <div
        className="pointer-events-none absolute inset-y-0 left-0 hidden w-[26%] gap-3 pl-4 sm:flex lg:w-[28%] lg:pl-8"
        aria-hidden="true"
      >
        {renderColumn(telemetry.columns[0], 'l0', 22, 0)}
        {renderColumn(telemetry.columns[1], 'l1', 30, -8)}
      </div>
      <div
        className="pointer-events-none absolute inset-y-0 right-0 hidden w-[26%] gap-3 pr-4 sm:flex lg:w-[28%] lg:pr-8"
        aria-hidden="true"
      >
        {renderColumn(telemetry.columns[2], 'r0', 26, -4, true)}
        {renderColumn(telemetry.columns[3], 'r1', 19, -12, true)}
      </div>

      {/* Sweeping laser scan */}
      <div className="splash-laser pointer-events-none absolute inset-x-0" aria-hidden="true" />

      {/* Corner Skip button */}
      <button
        type="button"
        onClick={onSkip}
        className="group absolute right-4 top-4 z-30 inline-flex min-h-0 items-center gap-1.5 rounded-none border border-emerald-400/30 bg-[#060913]/80 px-3 py-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-emerald-200 backdrop-blur-md transition hover:border-cyan-300/60 hover:text-cyan-100 sm:right-6 sm:top-6"
      >
        Skip
        <SkipForward className="h-3 w-3 transition group-hover:translate-x-0.5" aria-hidden="true" />
      </button>

      {/* Centered cryptographic reveal */}
      <div className="relative z-10 flex w-full max-w-[560px] flex-col items-center text-center">
        <div className="relative mb-5 flex h-[172px] w-[172px] items-center justify-center sm:h-[204px] sm:w-[204px]">
          <div className="splash-shield-halo absolute inset-6 rounded-full bg-cyan-400/20 blur-2xl" aria-hidden="true" />
          <span className="splash-orbit absolute inset-0" aria-hidden="true" />
          <span className="splash-orbit splash-orbit-reverse absolute inset-[16px]" aria-hidden="true" />
          <span className="splash-orbit splash-orbit-fast absolute inset-[32px]" aria-hidden="true" />
          <BomMark size={112} className="relative z-10 drop-shadow-[0_0_34px_rgba(0,255,157,0.5)]" />
        </div>

        <p className="font-mono text-[9.5px] font-bold uppercase tracking-[0.34em] text-emerald-300/90 sm:text-[10.5px]">
          INSTITUTIONAL CREDIT VAULT
        </p>
        <h1 className="splash-title-glow mt-2 text-[34px] font-extrabold leading-none tracking-[0.06em] text-white sm:text-[46px]">
          BOM PROTOCOL
        </h1>
        <p className="mt-2.5 font-mono text-[11px] font-bold uppercase tracking-[0.28em] text-cyan-200/90 sm:text-[12.5px]">
          SME CREDIT LOCKER
        </p>

        <div className="mt-5 flex items-center gap-2 font-mono text-[9px] font-semibold uppercase tracking-[0.16em] text-slate-400">
          <span
            className="splash-blink h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_#00FF9D]"
            aria-hidden="true"
          />
          SHA256::{telemetry.microHashes[microIdx]}
        </div>

        {/* Secure credential vault loading bar */}
        <div className="mt-4 w-full max-w-[420px]">
          <div
            className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 font-mono text-[8.5px] font-bold uppercase tracking-[0.12em] text-emerald-200/90 sm:text-[9.5px]"
            aria-label="ESTABLISHING SECURE CREDENTIAL VAULT... [ 88/100 READY ]"
          >
            <span>ESTABLISHING SECURE CREDENTIAL VAULT...</span>
            <span className="text-cyan-200">[ 88/100 READY ]</span>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden border border-emerald-400/25 bg-white/[0.04]">
            <div className="splash-progress-fill h-full bg-gradient-to-r from-emerald-400 via-cyan-400 to-indigo-500 shadow-[0_0_12px_rgba(0,240,255,0.75)]" />
          </div>
          <p className="mt-2.5 font-mono text-[9px] font-bold uppercase tracking-[0.2em] text-cyan-300/90">
            [ // SECURE TUNNEL ACTIVE ]
          </p>
        </div>
      </div>

      {/* Bottom SHA-256 micro-hash ticker */}
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 overflow-hidden border-t border-emerald-400/15 bg-[#060913]/75 py-1.5"
        aria-hidden="true"
      >
        <div className="splash-hash-ticker flex w-max">
          {[...telemetry.ticker, ...telemetry.ticker].map((hash, idx) => (
            <span
              key={idx}
              className="whitespace-nowrap px-3 font-mono text-[8.5px] tracking-[0.1em] text-emerald-300/35"
            >
              SHA-256 {hash}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

export function AuthScreen() {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState<DbRole>('sme');
  const [orgName, setOrgName] = useState('');
  const [credentialId, setCredentialId] = useState('');
  const [dmail, setDmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ tone: 'info' | 'success' | 'warning'; message: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [successBusy, setSuccessBusy] = useState(false);
  const [splashPhase, setSplashPhase] = useState<'active' | 'exiting' | 'done'>(() => {
    if (typeof window === 'undefined') return 'done';
    return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'done' : 'active';
  });

  useEffect(() => {
    if (splashPhase !== 'active') return undefined;
    const timer = window.setTimeout(() => setSplashPhase('exiting'), 2000);
    return () => window.clearTimeout(timer);
  }, [splashPhase]);

  useEffect(() => {
    if (splashPhase !== 'exiting') return undefined;
    const timer = window.setTimeout(() => setSplashPhase('done'), 520);
    return () => window.clearTimeout(timer);
  }, [splashPhase]);

  useEffect(() => {
    if (splashPhase !== 'active') return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSplashPhase('exiting');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [splashPhase]);

  const splashNode =
    splashPhase !== 'done' ? (
      <VaultIntroSplash exiting={splashPhase === 'exiting'} onSkip={() => setSplashPhase('exiting')} />
    ) : null;

  const option = ROLE_OPTIONS.find((item) => item.id === role) ?? ROLE_OPTIONS[0];

  const switchMode = (next: 'signin' | 'signup') => {
    setMode(next);
    setError(null);
    setBusy(false);
  };

  const validateSignup = (): string | null => {
    if (fullName.trim().length < 2) return 'Enter your full name.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return 'Enter a valid email address.';
    if (password.length < 6) return 'Password must be at least 6 characters.';
    if (orgName.trim().length < 2) return 'Enter your organization name.';
    if (credentialId.trim().length < 2) return `Enter your ${option.credentialLabel}.`;
    if (dmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(dmail.trim())) {
      return 'Enter a valid DMail handle (for example name@dmail.bom.ae) or leave it blank.';
    }
    return null;
  };

  const handleSignIn = async () => {
    setError(null);
    setBanner(null);
    if (!email.trim() || !password) {
      setError('Enter your email and password.');
      return;
    }
    setBusy(true);
    try {
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });
      if (signInError) {
        const message = signInError.message || 'Sign in failed.';
        if (/confirm/i.test(message)) {
          setBanner({
            tone: 'warning',
            message: `Your email address is not confirmed yet. Open the confirmation link sent to ${email.trim()} and then sign in.`,
          });
        } else {
          setError(message);
        }
        setBusy(false);
      } else {
        setSuccessBusy(true);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign in failed.');
      setBusy(false);
    }
  };

  const handleSignUp = async () => {
    setError(null);
    setBanner(null);
    const validation = validateSignup();
    if (validation) {
      setError(validation);
      return;
    }
    setBusy(true);
    try {
      const cleanEmail = email.trim().toLowerCase();
      const cleanDmail = dmail.trim();
      if (cleanDmail) rememberPendingDmail(cleanEmail, cleanDmail);
      const { data, error: signUpError } = await supabase.auth.signUp({
        email: cleanEmail,
        password,
        options: {
          data: {
            full_name: fullName.trim(),
            role,
            org_name: orgName.trim(),
            credential_id: credentialId.trim(),
            dmail_handle: cleanDmail || null,
          },
        },
      });
      if (signUpError) {
        if (cleanDmail) clearPendingDmail();
        setError(signUpError.message || 'Could not create the account.');
        setBusy(false);
        return;
      }
      if (!data.session) {
        setBanner({
          tone: 'info',
          message: `Account created for ${cleanEmail}. Email confirmation is enabled — open the confirmation link in your inbox, then sign in below.`,
        });
        setMode('signin');
        setPassword('');
        setBusy(false);
        return;
      }
      // Session is active immediately (email confirmation disabled): persist DMail handle.
      if (cleanDmail && data.user) {
        try {
          await supabase.from('profiles').update({ dmail_handle: cleanDmail }).eq('id', data.user.id);
        } catch {
          // ensureProfileRow applies the pending DMail handle on first load as well.
        }
      }
      setSuccessBusy(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create the account.');
      setBusy(false);
    }
  };

  if (successBusy) {
    return (
      <>
        <div className="hero-grid flex min-h-screen items-center justify-center bg-[#060913] px-6">
          <div className="tech-corner-bracket relative w-full max-w-sm rounded-none border border-emerald-500/25 bg-[#0b1220]/90 px-8 py-8 text-center backdrop-blur-md">
            <div className="mx-auto flex h-20 w-20 items-center justify-center">
              <BomMark size={76} className="drop-shadow-[0_0_24px_rgba(0,255,157,0.45)]" />
            </div>
            <h1 className="mt-4 text-2xl font-extrabold tracking-tight text-white">SME Credit Locker</h1>
            <p className="mt-1 font-mono text-[9.5px] font-bold uppercase tracking-[0.22em] text-emerald-300">
              BOM PROTOCOL
            </p>
            <div className="mt-5 inline-flex items-center gap-2 rounded-none border border-emerald-400/25 bg-emerald-400/10 px-4 py-2 text-xs font-semibold text-emerald-100">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-400" aria-hidden="true" />
              Signing you in and loading your Supabase workspace…
            </div>
          </div>
        </div>
        {splashNode}
      </>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8F9FB] text-ink lg:grid lg:grid-cols-[1.04fr_0.96fr]">
      {/* ------------------------------------------------------------------ */}
      {/* Left showcase panel — institutional obsidian × BOM lavender/emerald */}
      {/* ------------------------------------------------------------------ */}
      <section className="relative isolate overflow-x-clip bg-gradient-to-br from-[#070B14] via-[#0D1426] to-[#171130] px-5 pb-10 pt-6 text-white sm:px-8 lg:flex lg:flex-col lg:justify-between lg:px-12 lg:py-9 xl:px-16">
        <div className="hero-grid pointer-events-none absolute inset-0 opacity-60" aria-hidden="true" />
        <div className="pointer-events-none absolute -left-24 top-10 h-80 w-80 rounded-full bg-violet-500/20 blur-3xl" aria-hidden="true" />
        <div className="pointer-events-none absolute -right-24 bottom-0 h-96 w-96 rounded-full bg-emerald-500/15 blur-3xl" aria-hidden="true" />

        <div className="relative z-10">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <BomMark size={44} className="shadow-lift" />
              <div>
                <p className="text-[16px] font-extrabold leading-tight tracking-tight">SME Credit Locker</p>
                <p className="font-mono text-[10px] font-bold uppercase tracking-[0.15em] text-violet-300">
                  BOM Protocol · Credit Vault
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <RegionStatusPill surface="dark" compact align="right" />
              <span className="hidden items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.06] px-2.5 py-1 text-[10px] font-extrabold text-emerald-200 xl:inline-flex">
                <Lock className="h-3 w-3" aria-hidden="true" />
                RLS enforced
              </span>
            </div>
          </div>

          <div className="mt-8 max-w-xl lg:mt-12">
            <p className="inline-flex items-center gap-2 rounded-full border border-emerald-400/25 bg-emerald-400/10 px-3 py-1 text-[10px] font-extrabold uppercase tracking-[0.14em] text-emerald-200">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Consent-first credit marketplace
            </p>
            <h1 className="mt-4 text-[32px] font-extrabold leading-[1.08] tracking-tight text-balance sm:text-[42px] xl:text-[48px]">
              Make Banks Compete for Your Business Loan.
            </h1>
            <p className="mt-3.5 max-w-lg text-[13px] leading-relaxed text-slate-200/90 sm:text-[14px]">
              Build one verified credit vault, share an anonymized Credit Passport, and let banks bid blind for your business — you pick the
              cheapest term sheet.
            </p>
          </div>

          {/* Live Animated SME-to-Loan Pipeline */}
          <div className="mt-7">
            <CreditPipelineAnimation
              compact
              readinessScore={88}
              verifiedDocsCount={6}
              eligibleLimitLabel="₹19.5 L"
              chainCount={14}
            />
          </div>

          {/* Trust bullets */}
          <ul className="mt-7 grid gap-3 sm:grid-cols-3">
            {TRUST_BULLETS.map((bullet) => {
              const Icon = bullet.icon;
              return (
                <li
                  key={bullet.title}
                  className="tech-corner-bracket relative rounded-none border border-emerald-400/15 bg-white/[0.04] p-3.5 backdrop-blur-sm"
                >
                  <span className="flex h-8 w-8 items-center justify-center rounded-none border border-emerald-400/25 bg-emerald-400/15 text-emerald-300">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <p className="mt-2.5 text-[12px] font-extrabold text-white">{bullet.title}</p>
                  <p className="mt-1 text-[10.5px] leading-relaxed text-slate-300">{bullet.detail}</p>
                </li>
              );
            })}
          </ul>
        </div>

        <div className="relative z-10 mt-8 hidden items-center justify-between gap-3 border-t border-white/10 pt-4 text-[10px] font-semibold text-slate-400 lg:flex">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
            Supabase Auth · PostgreSQL RLS · private Storage
          </span>
          <span>{BRAND_BYLINE}</span>
        </div>
      </section>

      {/* ------------------------------------------------------------------ */}
      {/* Right auth card                                                     */}
      {/* ------------------------------------------------------------------ */}
      <section className="flex items-center justify-center px-4 py-8 sm:px-8 lg:px-10 lg:py-10">
        <div className="w-full max-w-[540px]">
          <div className="tech-corner-bracket relative rounded-none border border-emerald-500/25 bg-white p-5 shadow-card backdrop-blur-md sm:p-7">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="font-mono text-[10px] font-extrabold uppercase tracking-[0.14em] text-violet-700">
                  Secure workspace access · India Live / Global Test
                </p>
                <h2 className="mt-1 text-[22px] font-extrabold tracking-tight text-[#0F172A]">
                  {mode === 'signin' ? 'Sign in to your workspace' : 'Create your workspace account'}
                </h2>
              </div>
              <div className="flex items-center gap-1.5">
                <Badge tone="emerald">
                  <Lock className="h-3 w-3" aria-hidden="true" />
                  RLS Auth
                </Badge>
                <ThemeToggle showLabel className="h-8 px-2.5 text-[10.5px]" />
              </div>
            </div>

            {/* Mode switcher */}
            <div className="mt-4 inline-flex w-full rounded-xl bg-slate-100 p-1 ring-1 ring-inset ring-slate-200">
              <button
                type="button"
                onClick={() => switchMode('signin')}
                aria-pressed={mode === 'signin'}
                className={cn(
                  'inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-[12px] font-extrabold transition',
                  mode === 'signin' ? 'bg-[#0F172A] text-white shadow-sm' : 'text-slate-500 hover:text-[#0F172A]',
                )}
              >
                <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                Sign In
              </button>
              <button
                type="button"
                onClick={() => switchMode('signup')}
                aria-pressed={mode === 'signup'}
                className={cn(
                  'inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-[12px] font-extrabold transition',
                  mode === 'signup' ? 'bg-[#0F172A] text-white shadow-sm' : 'text-slate-500 hover:text-[#0F172A]',
                )}
              >
                <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                Create Account
              </button>
            </div>

            {/* Role tiles */}
            <div className="mt-4">
              <p className="mb-1.5 text-[11px] font-bold uppercase tracking-[0.1em] text-slate-500">
                {mode === 'signin' ? 'Choose your workspace portal' : 'Choose your role'}
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {ROLE_OPTIONS.map((item) => {
                  const Icon = item.icon;
                  const active = role === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setRole(item.id)}
                      aria-pressed={active}
                      className={cn(
                        'flex items-start gap-2.5 rounded-xl border px-3 py-2.5 text-left transition',
                        active
                          ? 'border-emerald-600 bg-emerald-50/70 shadow-[0_0_0_1px_rgba(5,150,105,0.35)]'
                          : 'border-[#E2E8F0] bg-white hover:border-slate-300 hover:bg-slate-50',
                      )}
                    >
                      <span
                        className={cn(
                          'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl',
                          active ? item.accent : 'bg-slate-100 text-slate-500',
                        )}
                      >
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <span className="min-w-0">
                        <span className={cn('block text-[12px] font-extrabold leading-tight', active ? 'text-[#0F172A]' : 'text-slate-700')}>
                          {item.label}
                        </span>
                        <span className="mt-0.5 block text-[10px] leading-snug text-slate-500">{item.tileDescription}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {banner && (
              <div
                className={cn(
                  'mt-4 flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-[11.5px] font-semibold leading-relaxed',
                  banner.tone === 'warning'
                    ? 'border-amber-200 bg-amber-50 text-amber-900'
                    : banner.tone === 'success'
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                      : 'border-sky-200 bg-sky-50 text-sky-900',
                )}
                role="status"
              >
                <Mail className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{banner.message}</span>
              </div>
            )}

            {error && (
              <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-[11.5px] font-semibold leading-relaxed text-red-800" role="alert">
                {error}
              </div>
            )}

            {mode === 'signin' ? (
              <div className="mt-5 space-y-3.5">
                <label className="block">
                  <span className="mb-1 block text-[11.5px] font-bold text-slate-700">Email address</span>
                  <input
                    type="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="you@business.in"
                    autoComplete="email"
                    className="field h-10 py-2 text-[12.5px] font-semibold"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[11.5px] font-bold text-slate-700">Password</span>
                  <input
                    type="password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') void handleSignIn();
                    }}
                    placeholder="••••••••"
                    autoComplete="current-password"
                    className="field h-10 py-2 text-[12.5px] font-semibold"
                  />
                </label>
                <Button variant="emerald" className="w-full" onClick={() => void handleSignIn()} disabled={busy}>
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <ArrowRight className="h-4 w-4" aria-hidden="true" />}
                  {busy ? 'Signing in…' : 'Sign in to workspace'}
                </Button>
                <p className="text-[11px] leading-relaxed text-slate-500">
                  New here?{' '}
                  <button type="button" onClick={() => switchMode('signup')} className="font-extrabold text-emerald-700 hover:underline">
                    Create an account
                  </button>{' '}
                  and choose your role. Your workspace is locked to that role after sign-in.
                </p>
              </div>
            ) : (
              <div className="mt-5 space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block sm:col-span-2">
                    <span className="mb-1 block text-[11.5px] font-bold text-slate-700">
                      Full name <span className="text-red-500">*</span>
                    </span>
                    <input
                      type="text"
                      value={fullName}
                      onChange={(event) => setFullName(event.target.value)}
                      placeholder="e.g. Ananya Sharma"
                      autoComplete="name"
                      className="field h-10 py-2 text-[12.5px] font-semibold"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[11.5px] font-bold text-slate-700">
                      Email <span className="text-red-500">*</span>
                    </span>
                    <input
                      type="email"
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                      placeholder="you@business.in"
                      autoComplete="email"
                      className="field h-10 py-2 text-[12.5px] font-semibold"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[11.5px] font-bold text-slate-700">
                      Password <span className="text-red-500">*</span>
                    </span>
                    <input
                      type="password"
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      placeholder="At least 6 characters"
                      autoComplete="new-password"
                      className="field h-10 py-2 text-[12.5px] font-semibold"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[11.5px] font-bold text-slate-700">
                      Organization name <span className="text-red-500">*</span>
                    </span>
                    <input
                      type="text"
                      value={orgName}
                      onChange={(event) => setOrgName(event.target.value)}
                      placeholder={option.orgPlaceholder}
                      className="field h-10 py-2 text-[12.5px] font-semibold"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 flex items-center justify-between gap-2 text-[11.5px] font-bold text-slate-700">
                      <span>
                        {option.credentialLabel} <span className="text-red-500">*</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => setCredentialId(option.credentialPlaceholder)}
                        className="font-mono text-[9.5px] font-bold text-violet-700 hover:underline"
                        title="Testing from outside India? Pre-fill a valid sample test ID"
                      >
                        Use sample ID
                      </button>
                    </span>
                    <input
                      type="text"
                      value={credentialId}
                      onChange={(event) => setCredentialId(role === 'sme' ? event.target.value.toUpperCase() : event.target.value)}
                      placeholder={option.credentialPlaceholder}
                      spellCheck={false}
                      className="field h-10 py-2 font-mono text-[12.5px] font-bold tracking-wide"
                    />
                    <span className="mt-1 block text-[10px] leading-snug text-slate-500">
                      India rails live; testers worldwide can click &ldquo;Use sample ID&rdquo;.
                    </span>
                  </label>
                  <label className="block sm:col-span-2">
                    <span className="mb-1 block text-[11.5px] font-bold text-slate-700">
                      DMail handle <span className="font-medium text-slate-400">(optional)</span>
                    </span>
                    <input
                      type="text"
                      value={dmail}
                      onChange={(event) => setDmail(event.target.value)}
                      placeholder="name@dmail.bom.ae"
                      spellCheck={false}
                      className="field h-10 py-2 font-mono text-[12.5px] font-semibold"
                    />
                    <span className="mt-1 block text-[10.5px] leading-relaxed text-slate-500">
                      Used as the recipient address for locker queries and Contact Desk messages.
                    </span>
                  </label>
                </div>

                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <Button variant="emerald" onClick={() => void handleSignUp()} disabled={busy}>
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <UserPlus className="h-4 w-4" aria-hidden="true" />}
                    {busy ? 'Creating account…' : 'Create Account'}
                  </Button>
                  <p className="text-[10.5px] leading-relaxed text-slate-500">
                    Your role and profile are written to <span className="font-mono">public.profiles</span> on sign-up.
                  </p>
                </div>
              </div>
            )}

            {/* Prominent public verification entry */}
            <a
              href="/verify"
              className="mt-5 flex w-full items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-gradient-to-r from-emerald-50 to-white px-4 py-3 text-left transition hover:border-emerald-300 hover:shadow-sm"
            >
              <span className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white">
                  <QrCode className="h-4 w-4" aria-hidden="true" />
                </span>
                <span>
                  <span className="block text-[12.5px] font-extrabold text-[#0F172A]">Verify a Credit Passport / Hash →</span>
                  <span className="block text-[10.5px] font-medium text-slate-500">
                    Public zero-trust certificate check — no login required
                  </span>
                </span>
              </span>
              <ArrowRight className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
            </a>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3.5 text-[10px] font-medium text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                Role isolation · RLS on every table · private document bucket
              </span>
              <span>{BRAND_BYLINE}</span>
            </div>
          </div>
        </div>
      </section>
      {splashNode}
    </div>
  );
}

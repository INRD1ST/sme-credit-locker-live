import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BadgeCheck,
  CheckCircle2,
  Hash,
  Loader2,
  QrCode,
  Search,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { BRAND_BYLINE, BRAND_URL } from '../data/catalog';
import {
  normalizeVerificationResult,
  type NormalizedVerification,
} from '../lib/passport';
import { verifyCreditPassportRpc } from '../lib/supabaseStore';
import { formatDateTime, formatNumberIN, shortHash } from '../lib/format';
import { BomMark } from '../components/BomMark';
import { RegionStatusPill } from '../components/RegionStatusPill';
import { ThemeToggle } from '../components/ThemeToggle';

function MetricCell({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5">
      <p className="text-[9.5px] font-extrabold uppercase tracking-[0.1em] text-slate-400">{label}</p>
      <p className={mono ? 'mt-1 break-all font-mono text-[11px] font-extrabold text-navy-950' : 'mt-1 text-[14px] font-extrabold text-navy-950'}>
        {value}
      </p>
    </div>
  );
}

function VerificationCertificate({ result }: { result: NormalizedVerification }) {
  const snap = result.snapshot;
  const readiness = Number(snap.readiness_score);
  const turnoverBand = typeof snap.turnover_band === 'string' && snap.turnover_band ? snap.turnover_band : '—';
  const nayakEligible = Boolean(snap.nayak_eligible);
  const govDocs = Number(snap.gov_verified_docs_count);
  const caUdins = Number(snap.ca_udin_count);
  const bounces = Number(snap.cheque_bounces);
  const cashCompliance = typeof snap.cash_compliance_status === 'string' ? snap.cash_compliance_status : '—';
  const hasSnapshot = Object.keys(snap).length > 0 && (Number.isFinite(readiness) || typeof snap.turnover_band === 'string');

  if (result.kind === 'chain_event' || (!result.passportCode && result.eventType)) {
    return (
      <section className="overflow-hidden rounded-3xl border border-emerald-200 bg-white shadow-modal">
        <div className="relative overflow-hidden bg-gradient-to-br from-emerald-800 via-emerald-900 to-navy-950 px-5 py-6 text-white sm:px-8">
          <div className="hero-grid pointer-events-none absolute inset-0 opacity-40" aria-hidden="true" />
          <div className="relative z-10 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-3">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-white/20 bg-white/10">
                <Hash className="h-6 w-6 text-emerald-200" aria-hidden="true" />
              </span>
              <div>
                <p className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-emerald-200">Mirror Chain Event · Verified</p>
                <h2 className="mt-1 text-[22px] font-extrabold leading-tight tracking-tight">Audit-Chain Hash Verified</h2>
                <p className="mt-1 text-[12px] font-medium text-emerald-50/90">
                  This SHA-256 hash matches an immutable event in <span className="font-mono">public.mirror_chain_events</span>.
                </p>
              </div>
            </div>
            <span className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-full bg-white/15 px-3 py-1.5 text-[10.5px] font-extrabold text-white ring-1 ring-inset ring-white/25">
              <ShieldCheck className="h-4 w-4 text-emerald-200" aria-hidden="true" />
              Cryptographically Verified
            </span>
          </div>
        </div>
        <div className="space-y-4 p-5 sm:p-7">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <MetricCell label="Event type" value={result.eventType ?? 'Mirror chain event'} />
            <MetricCell label="Actor role" value={result.actorRole ?? '—'} />
            <MetricCell label="Event timestamp" value={result.eventCreatedAt ? formatDateTime(result.eventCreatedAt) : '—'} />
            {result.lockerId && <MetricCell label="Locker reference" value={shortHash(result.lockerId, 10, 6)} mono />}
            {result.payloadHash && <MetricCell label="Payload hash" value={result.payloadHash} mono />}
            {result.prevHash && <MetricCell label="Previous chain hash" value={result.prevHash} mono />}
          </div>
          {result.latestChainHash && (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 px-4 py-3.5">
              <p className="flex items-center gap-1.5 text-[9.5px] font-extrabold uppercase tracking-[0.11em] text-emerald-800">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Verified chain hash (SHA-256)
              </p>
              <p className="mt-1.5 break-all font-mono text-[11px] leading-relaxed text-emerald-950">{result.latestChainHash}</p>
            </div>
          )}
          {hasSnapshot && (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <MetricCell label="Readiness score" value={Number.isFinite(readiness) ? `${readiness}/100` : '—'} />
              <MetricCell label="Turnover band" value={turnoverBand} />
              <MetricCell label="Gov-verified docs" value={Number.isFinite(govDocs) ? formatNumberIN(govDocs, 0) : '—'} />
              <MetricCell label="CA UDINs" value={Number.isFinite(caUdins) ? formatNumberIN(caUdins, 0) : '—'} />
            </div>
          )}
          <p className="text-[11px] leading-relaxed text-slate-500">
            Verified live through Supabase RPC <span className="font-mono">verify_credit_passport</span> against the tamper-proof audit chain. Each event stores{' '}
            <span className="font-mono">chain_hash = SHA-256(prev_hash | event_type | payload_hash | timestamp)</span>, so any edit breaks every subsequent hash.
          </p>
        </div>
      </section>
    );
  }

  return (
    <section className="overflow-hidden rounded-3xl border border-emerald-200 bg-white shadow-modal">
      <div className="relative overflow-hidden bg-gradient-to-br from-navy-950 via-navy-900 to-emerald-900 px-5 py-6 text-white sm:px-8">
        <div className="hero-grid pointer-events-none absolute inset-0 opacity-50" aria-hidden="true" />
        <div className="relative z-10 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-white/20 bg-white/10">
              <QrCode className="h-6 w-6 text-emerald-300" aria-hidden="true" />
            </span>
            <div>
              <p className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-emerald-200">Zero-Trust Credit Passport · Verified</p>
              <h2 className="mt-1 text-[22px] font-extrabold leading-tight tracking-tight sm:text-[25px]">
                {result.businessDisplayName || 'Verified SME Credit Passport'}
              </h2>
              <p className="mt-1 text-[12px] font-semibold text-navy-100">
                GSTIN <span className="font-mono">{result.maskedGstin || '••••••••'}</span>
                {result.state ? ` · ${result.state}` : ''}
                {result.passportCode ? ` · ${result.passportCode}` : ''}
              </p>
            </div>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-full bg-emerald-400/20 px-3 py-1.5 text-[10.5px] font-extrabold text-emerald-100 ring-1 ring-inset ring-emerald-300/35">
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            Cryptographically Verified
          </span>
        </div>
      </div>

      <div className="space-y-4 p-5 sm:p-7">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 px-4 py-3.5">
            <p className="text-[9.5px] font-extrabold uppercase tracking-[0.1em] text-emerald-700">Readiness score</p>
            <p className="mt-1 text-[30px] font-extrabold leading-none tracking-tight text-navy-950">
              {Number.isFinite(readiness) ? readiness : '—'}
              <span className="text-[13px] font-bold text-slate-400">/100</span>
            </p>
          </div>
          <MetricCell label="Turnover band" value={turnoverBand} />
          <MetricCell label="Nayak eligibility" value={nayakEligible ? 'Eligible' : 'Review method'} />
          <MetricCell label="Cash compliance" value={cashCompliance} />
          <MetricCell label="Gov-verified docs" value={Number.isFinite(govDocs) ? formatNumberIN(govDocs, 0) : '—'} />
          <MetricCell label="CA UDINs" value={Number.isFinite(caUdins) ? formatNumberIN(caUdins, 0) : '—'} />
          <MetricCell label="Cheque bounces" value={Number.isFinite(bounces) ? formatNumberIN(bounces, 0) : '—'} />
          <MetricCell label="Passport code" value={result.passportCode ?? '—'} mono />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <MetricCell label="Issued / created" value={result.issuedAt ? formatDateTime(result.issuedAt) : '—'} />
          <MetricCell label="Expires" value={result.expiresAt ? formatDateTime(result.expiresAt) : '—'} />
        </div>

        {result.latestChainHash && (
          <div className="rounded-2xl border border-navy-100 bg-navy-50/50 px-4 py-3.5">
            <p className="flex items-center gap-1.5 text-[9.5px] font-extrabold uppercase tracking-[0.11em] text-navy-700">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Latest audit-chain anchor (SHA-256)
            </p>
            <p className="mt-1.5 break-all font-mono text-[11px] leading-relaxed text-navy-950">{result.latestChainHash}</p>
          </div>
        )}

        <div className="flex items-start gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50/50 px-4 py-3 text-[11px] leading-relaxed text-emerald-950">
          <BadgeCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
          <span>
            This passport was verified live against Supabase <span className="font-mono">public.credit_passports</span> using the RPC{' '}
            <span className="font-mono">verify_credit_passport</span>. Only a sanitized snapshot and masked GSTIN are disclosed — no PAN, bank account, email or documents. The SME can
            revoke this passport at any time, after which verification fails immediately.
          </span>
        </div>
      </div>
    </section>
  );
}

export function VerifyPassportPage() {
  const initialQuery = (() => {
    if (typeof window === 'undefined') return '';
    const params = new URLSearchParams(window.location.search);
    return params.get('code') ?? params.get('hash') ?? params.get('q') ?? '';
  })();
  const [query, setQuery] = useState(initialQuery);
  const [result, setResult] = useState<NormalizedVerification | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checkedQuery, setCheckedQuery] = useState<string | null>(null);

  const runVerify = useCallback(async (rawQuery: string) => {
    const clean = rawQuery.trim();
    if (!clean) {
      setError('Enter a Credit Passport code (SME-PASS-XXXX) or a 64-character Mirror Chain SHA-256 hash.');
      return;
    }
    setLoading(true);
    setError(null);
    setResult(null);
    setCheckedQuery(clean);
    try {
      const raw = await verifyCreditPassportRpc(clean);
      const normalized = normalizeVerificationResult(raw);
      setResult(normalized);
      const paramName = /^[a-f0-9]{64}$/i.test(clean) ? 'hash' : 'code';
      window.history.replaceState(null, '', `/verify?${paramName}=${encodeURIComponent(clean)}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed. Please try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (initialQuery.trim()) void runVerify(initialQuery);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="min-h-screen overflow-x-clip bg-[#F8F9FB]">
      <header className="border-b border-slate-200/80 bg-white/95 backdrop-blur">
        <div className="mx-auto flex w-full max-w-[1040px] flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <a href="/" className="flex items-center gap-3">
            <BomMark size={40} />
            <span>
              <span className="block text-[15px] font-extrabold leading-tight tracking-tight text-navy-950">SME Credit Locker</span>
              <span className="block font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-violet-700">
                BOM Protocol · Zero-Trust Verify
              </span>
            </span>
          </a>
          <div className="flex flex-wrap items-center gap-2">
            <RegionStatusPill compact align="right" />
            <span className="hidden items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-extrabold text-emerald-700 ring-1 ring-inset ring-emerald-600/15 sm:inline-flex">
              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
              No login required
            </span>
            <ThemeToggle className="h-9 w-9" />
            <a
              href="/"
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-[11px] font-bold text-navy-900 shadow-sm transition hover:border-navy-300 hover:bg-slate-50"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              SME Sign In
            </a>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1040px] space-y-5 px-4 py-6 sm:px-6 lg:py-8">
        <div className="text-center">
          <p className="inline-flex items-center gap-2 rounded-full border border-navy-200 bg-white px-3 py-1 text-[10px] font-extrabold uppercase tracking-[0.12em] text-navy-700 shadow-sm">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
            Zero-Trust Verification Certificate
          </p>
          <h1 className="mt-3 text-[26px] font-extrabold leading-tight tracking-tight text-navy-950 sm:text-[32px]">
            Verify a Credit Passport or Audit-Chain Hash
          </h1>
          <p className="mx-auto mt-2 max-w-2xl text-[12.5px] leading-relaxed text-slate-500">
            Scan the QR code on an SME&apos;s Credit Passport or paste its passport code / Mirror Chain event hash below. Verification runs live against Supabase with no login
            and returns a cryptographically verified certificate or a clear red warning.
          </p>
        </div>

        <section className="card p-4 sm:p-5">
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void runVerify(query);
            }}
            className="flex flex-col gap-2.5 sm:flex-row"
          >
            <label className="relative flex-1">
              <span className="sr-only">Credit Passport code or Mirror Chain SHA-256 hash</span>
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
              <input
                type="text"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="SME-PASS-XXXX or 64-character SHA-256 chain hash"
                spellCheck={false}
                autoComplete="off"
                className="field h-11 w-full py-2 pl-10 pr-3 font-mono text-[12.5px] font-semibold"
              />
            </label>
            <button
              type="submit"
              disabled={loading}
              className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-navy-900 px-5 text-[12.5px] font-extrabold text-white shadow-sm transition hover:bg-navy-800 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <ShieldCheck className="h-4 w-4 text-emerald-300" aria-hidden="true" />}
              {loading ? 'Verifying…' : 'Verify Certificate'}
            </button>
          </form>
          {error && (
            <div className="mt-3 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[12px] font-semibold leading-relaxed text-red-800" role="alert">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}
        </section>

        {result && !result.valid && (
          <section className="overflow-hidden rounded-3xl border border-red-200 bg-white shadow-modal">
            <div className="flex flex-col items-center px-6 py-8 text-center">
              <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-red-50 text-red-600 ring-1 ring-inset ring-red-100">
                <ShieldAlert className="h-8 w-8" aria-hidden="true" />
              </span>
              <span className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-red-50 px-3 py-1 text-[10px] font-extrabold uppercase tracking-[0.12em] text-red-700 ring-1 ring-inset ring-red-600/15">
                Verification Failed
              </span>
              <h2 className="mt-3 text-[22px] font-extrabold tracking-tight text-red-950">Invalid, revoked or expired Credit Passport</h2>
              <p className="mt-2 max-w-xl text-[12.5px] leading-relaxed text-red-900/85">
                {result.reason ?? 'No active Credit Passport or Audit Chain hash matched this entry.'}
              </p>
              {checkedQuery && (
                <p className="mt-3 break-all rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 font-mono text-[10.5px] text-slate-500">
                  Checked: {checkedQuery}
                </p>
              )}
              <div className="mt-4 max-w-xl rounded-2xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-[11.5px] leading-relaxed text-amber-950">
                <strong className="font-extrabold">What to do:</strong> confirm the code/hash with the SME, ask them to refresh an expired passport, or note that a revoked passport
                cannot be re-enabled — a fresh QR Credit Passport must be generated from the SME&apos;s Credit Passport panel.
              </div>
            </div>
          </section>
        )}

        {result && result.valid && <VerificationCertificate result={result} />}

        {result && (
          <details className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-[11px] text-slate-500">
            <summary className="cursor-pointer list-none font-extrabold text-navy-900">Verification details</summary>
            <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-all rounded-xl bg-slate-50 px-3 py-2.5 font-mono text-[10px] leading-relaxed text-slate-600">
              {JSON.stringify(result.raw, null, 2)}
            </pre>
          </details>
        )}

        <footer className="pb-4 text-center text-[10.5px] font-medium text-slate-400">
          Zero-Trust verification by SME Credit Locker ·{' '}
          <a href={BRAND_URL} target="_blank" rel="noreferrer" className="font-semibold text-slate-500 hover:text-navy-800 hover:underline">
            {BRAND_BYLINE}
          </a>
        </footer>
      </main>
    </div>
  );
}

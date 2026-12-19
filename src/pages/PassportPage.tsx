import { useCallback, useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  BadgeCheck,
  Ban,
  CheckCircle2,
  Copy,
  Loader2,
  MessageCircle,
  Printer,
  QrCode,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { BRAND_MARK_SVG, downloadText, printHtmlDocument, wrapPrintDocument } from '../lib/files';
import {
  escapeHtml,
  formatDateTime,
  formatNumberIN,
  shortHash,
} from '../lib/format';
import { passportIsActive } from '../lib/passport';
import { fetchActiveCreditPassportRow } from '../lib/supabaseStore';
import { buildPassportWhatsAppUrl, openWhatsAppShare } from '../lib/whatsapp';
import type { CreditPassport } from '../types';
import { Badge, Button, cn } from '../components/ui';

function buildPrintHtml(passport: CreditPassport, qrDataUrl: string, verifyUrl: string): string {
  const snap = passport.snapshot;
  const kv = [
    ['Readiness Score', `${snap.readiness_score}/100`],
    ['Turnover Band', snap.turnover_band],
    ['Nayak Eligibility', snap.nayak_eligible ? 'Eligible' : 'Review method'],
    ['Gov-Verified Docs', formatNumberIN(snap.gov_verified_docs_count, 0)],
    ['CA UDINs', formatNumberIN(snap.ca_udin_count, 0)],
    ['Cheque Bounces', formatNumberIN(snap.cheque_bounces, 0)],
    ['Cash Compliance', snap.cash_compliance_status],
    ['Issued On', formatDateTime(passport.createdAt)],
    ['Valid Till', formatDateTime(passport.expiresAt)],
  ];
  return `
  <div class="sheet">
    <div class="sheet-head">
      <div class="brand">
        <div class="brand-mark">${BRAND_MARK_SVG}</div>
        <div>
          <h1>Zero-Trust Credit Passport</h1>
          <p>SME Credit Locker · Public verification certificate</p>
        </div>
      </div>
      <div class="head-right">
        <span class="pill pill-green">QR Verified Snapshot</span>
        <div style="margin-top:8px;">${escapeHtml(passport.passportCode)}<br/>Valid till ${escapeHtml(formatDateTime(passport.expiresAt))}</div>
      </div>
    </div>
    <div class="sheet-body">
      <div class="box box-green">
        <div style="display:flex;justify-content:space-between;gap:24px;flex-wrap:wrap;align-items:center;">
          <div>
            <div class="muted" style="font-size:10px;text-transform:uppercase;letter-spacing:.08em;font-weight:700;">Business</div>
            <div style="font-size:20px;font-weight:800;margin-top:4px;">${escapeHtml(passport.businessDisplayName)}</div>
            <div class="muted" style="margin-top:3px;">GSTIN ${escapeHtml(passport.maskedGstin)} · ${escapeHtml(passport.state)}</div>
            <div style="margin-top:10px;"><span class="pill pill-navy">${escapeHtml(passport.passportCode)}</span></div>
          </div>
          <div style="text-align:center;">
            <img src="${qrDataUrl}" width="150" height="150" alt="Credit Passport QR code" style="border:1px solid #dbe3ee;border-radius:10px;padding:4px;background:#fff;" />
            <div class="muted mono" style="font-size:8.5px;margin-top:4px;word-break:break-all;max-width:200px;">${escapeHtml(verifyUrl)}</div>
          </div>
        </div>
      </div>
      <div class="section">
        <h2>Verified credit metrics</h2>
        <div class="grid">
          ${kv
            .map(
              ([label, value]) =>
                `<div class="kv"><div class="k">${escapeHtml(label)}</div><div class="v">${escapeHtml(value)}</div></div>`,
            )
            .join('')}
        </div>
      </div>
      <div class="section keep">
        <h2>Latest audit-chain anchor</h2>
        <p class="hash" style="margin:0;word-break:break-all;">${escapeHtml(passport.latestChainHash)}</p>
        <p class="muted" style="margin-top:8px;">Scan the QR code or open <span class="mono">${escapeHtml(verifyUrl)}</span> to verify this passport live against Supabase. Only a masked GSTIN and sanitized aggregate metrics are disclosed — no PAN, bank account or documents.</p>
      </div>
      <div class="footer">
        Issued by SME Credit Locker (by BOM Protocol · sme.bom.ae) on ${escapeHtml(formatDateTime(passport.createdAt))}. This passport is valid for 30 days and can be revoked instantly by the SME. Verification uses the zero-trust Supabase RPC verify_credit_passport and the mirror_chain_events hash chain. It is an indicative credit snapshot, not a sanction letter or guarantee.
      </div>
    </div>
  </div>`;
}

export function PassportPage() {
  const { profile, now, generateCreditPassport, revokeCreditPassport, toast } = useApp();
  const [passport, setPassport] = useState<CreditPassport | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<'generate' | 'revoke' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);

  const loadPassport = useCallback(async () => {
    setLoading(true);
    try {
      const active = await fetchActiveCreditPassportRow(profile.id);
      setPassport(active);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load the active Credit Passport.');
      setPassport(null);
    } finally {
      setLoading(false);
    }
  }, [profile.id]);

  useEffect(() => {
    void loadPassport();
  }, [loadPassport]);

  const verifyUrl = useMemo(() => {
    if (!passport) return '';
    return `${window.location.origin}/verify?code=${encodeURIComponent(passport.passportCode)}`;
  }, [passport]);

  useEffect(() => {
    let cancelled = false;
    if (!passport) {
      setQrDataUrl(null);
      return;
    }
    void QRCode.toDataURL(verifyUrl, {
      width: 420,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#0b1f3a', light: '#ffffff' },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [passport, verifyUrl]);

  const active = passportIsActive(passport, now);

  const whatsAppShareUrl = useMemo(() => {
    if (!passport) return '';
    return buildPassportWhatsAppUrl({
      readinessScore: Number(passport.snapshot.readiness_score) || 0,
      govVerifiedCount: Number(passport.snapshot.gov_verified_docs_count) || 0,
      caUdinCount: Number(passport.snapshot.ca_udin_count) || 0,
      chainSealed: Boolean(passport.latestChainHash && passport.latestChainHash !== 'GENESIS'),
      passportCode: passport.passportCode,
    });
  }, [passport]);

  const handleGenerate = async () => {
    setBusy('generate');
    setError(null);
    try {
      const next = await generateCreditPassport();
      setPassport(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not generate the Credit Passport.');
    } finally {
      setBusy(null);
    }
  };

  const handleRevoke = async () => {
    if (!passport) return;
    setBusy('revoke');
    setError(null);
    try {
      const revoked = await revokeCreditPassport(passport.id);
      setPassport(revoked);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not revoke the Credit Passport.');
    } finally {
      setBusy(null);
    }
  };

  const handleCopyLink = async () => {
    if (!verifyUrl) return;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(verifyUrl);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = verifyUrl;
        textarea.style.position = 'fixed';
        textarea.style.left = '-9999px';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        textarea.remove();
      }
      toast('Verification link copied — share it or the QR code with any bank.', 'success');
    } catch {
      toast('Could not copy automatically — select and copy the verification URL manually.', 'warning');
    }
  };

  const handlePrint = () => {
    if (!passport || !qrDataUrl) {
      toast('Generate the QR code first before printing the passport.', 'warning');
      return;
    }
    const body = buildPrintHtml(passport, qrDataUrl, verifyUrl);
    const opened = printHtmlDocument(`Credit Passport — ${passport.passportCode}`, body, true);
    if (!opened) {
      downloadText(`${passport.passportCode}.html`, wrapPrintDocument(`Credit Passport — ${passport.passportCode}`, body), 'text/html;charset=utf-8');
      toast('Print window was blocked — downloaded a print-ready HTML passport instead.', 'info');
    }
  };

  return (
    <div className="space-y-5">
      {/* Hero */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-navy-950 via-navy-900 to-[#173B66] p-5 text-white shadow-lift sm:p-6">
        <div className="hero-grid pointer-events-none absolute inset-0 opacity-60" aria-hidden="true" />
        <div className="relative z-10 flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.06] px-3 py-1 text-[10px] font-extrabold uppercase tracking-[0.12em] text-emerald-200">
              <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
              Zero-Trust QR Credit Passport
            </p>
            <h2 className="mt-3 text-[23px] font-extrabold leading-tight tracking-tight sm:text-[27px]">
              Share a cryptographically verifiable credit snapshot — not your private documents.
            </h2>
            <p className="mt-1.5 max-w-3xl text-[12.5px] leading-relaxed text-navy-100/90">
              Generate a 30-day passport with a scannable QR code pointing to the public <span className="font-mono">/verify</span> certificate. Banks and counterparties can verify
              readiness, turnover band, Nayak eligibility, Gov-verified docs, CA UDINs, bounce count, cash compliance and the audit-chain hash — without logging in or seeing PAN,
              GSTIN or bank accounts. Revoke instantly at any time.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 xl:shrink-0">
            <Badge tone="emerald" className="!bg-white/10 !text-white !ring-white/15">
              <ShieldCheck className="h-3 w-3" aria-hidden="true" />
              Public /verify · no login
            </Badge>
            <Badge tone="sky" className="!bg-white/10 !text-white !ring-white/15">
              30-day expiry · instant revoke
            </Badge>
          </div>
        </div>
      </section>

      {error && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-[12px] font-semibold text-red-800" role="alert">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Passport card */}
        <section className="xl:col-span-7">
          {loading ? (
            <div className="card flex items-center justify-center gap-2 px-6 py-16 text-[12px] font-semibold text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              Loading your Credit Passport…
            </div>
          ) : !passport ? (
            <div className="card flex flex-col items-center justify-center px-6 py-12 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-navy-900 text-emerald-300">
                <QrCode className="h-7 w-7" aria-hidden="true" />
              </div>
              <h3 className="mt-4 text-[17px] font-extrabold tracking-tight text-navy-950">No active Credit Passport yet</h3>
              <p className="mt-1.5 max-w-md text-[12px] leading-relaxed text-slate-500">
                Generate a Zero-Trust QR Credit Passport from {profile.shortName}&apos;s live locker. It captures a sanitized snapshot and anchors it to your latest audit-chain hash
                for 30 days.
              </p>
              <Button variant="emerald" className="mt-5" onClick={() => void handleGenerate()} disabled={busy === 'generate'}>
                {busy === 'generate' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <QrCode className="h-4 w-4" aria-hidden="true" />}
                {busy === 'generate' ? 'Generating passport…' : 'Generate Credit Passport'}
              </Button>
            </div>
          ) : (
            <div className={cn('card overflow-hidden', active ? 'border-emerald-200' : 'border-red-200')}>
              <div className="relative overflow-hidden bg-gradient-to-br from-navy-950 via-navy-900 to-[#173B66] px-5 py-5 text-white sm:px-6">
                <div className="hero-grid pointer-events-none absolute inset-0 opacity-50" aria-hidden="true" />
                <div className="relative z-10 flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-emerald-200">Zero-Trust Credit Passport</p>
                    <h3 className="mt-1 text-[21px] font-extrabold leading-tight tracking-tight">{passport.businessDisplayName}</h3>
                    <p className="mt-1 text-[11.5px] font-semibold text-navy-100">
                      GSTIN <span className="font-mono">{passport.maskedGstin}</span> · {passport.state}
                    </p>
                    <div className="mt-2.5 flex flex-wrap items-center gap-2">
                      <span className="rounded-lg bg-white/10 px-2.5 py-1 font-mono text-[11px] font-extrabold tracking-[0.08em] text-emerald-300">
                        {passport.passportCode}
                      </span>
                      <Badge tone={active ? 'emerald' : 'red'} className="!bg-white/10 !text-white !ring-white/15">
                        {active ? <CheckCircle2 className="h-3 w-3" aria-hidden="true" /> : <ShieldAlert className="h-3 w-3" aria-hidden="true" />}
                        {active ? 'Active · verifiable' : passport.isActive ? 'Expired' : 'Revoked'}
                      </Badge>
                    </div>
                  </div>
                  <div className="rounded-2xl bg-white p-2 shadow-lift">
                    {qrDataUrl ? (
                      <img
                        src={qrDataUrl}
                        alt={`QR code to verify Credit Passport ${passport.passportCode}`}
                        className={cn('h-[132px] w-[132px]', !active && 'opacity-30 grayscale')}
                      />
                    ) : (
                      <div className="flex h-[132px] w-[132px] items-center justify-center text-slate-400">
                        <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="space-y-4 p-5">
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  {[
                    { label: 'Readiness Score', value: `${passport.snapshot.readiness_score}/100` },
                    { label: 'Turnover Band', value: passport.snapshot.turnover_band },
                    { label: 'Nayak Eligibility', value: passport.snapshot.nayak_eligible ? 'Eligible' : 'Review method' },
                    { label: 'Cash Compliance', value: passport.snapshot.cash_compliance_status },
                    { label: 'Gov-Verified Docs', value: formatNumberIN(passport.snapshot.gov_verified_docs_count, 0) },
                    { label: 'CA UDINs', value: formatNumberIN(passport.snapshot.ca_udin_count, 0) },
                    { label: 'Cheque Bounces', value: formatNumberIN(passport.snapshot.cheque_bounces, 0) },
                    { label: 'Validity', value: `${Math.max(0, Math.ceil((new Date(passport.expiresAt).getTime() - now.getTime()) / 86400000))} days left` },
                  ].map((cell) => (
                    <div key={cell.label} className="rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2.5">
                      <p className="text-[9px] font-extrabold uppercase tracking-[0.1em] text-slate-400">{cell.label}</p>
                      <p className="mt-1 truncate text-[13px] font-extrabold text-navy-950">{cell.value}</p>
                    </div>
                  ))}
                </div>

                <div className="rounded-2xl border border-navy-100 bg-navy-50/50 px-4 py-3">
                  <p className="flex items-center gap-1.5 text-[9.5px] font-extrabold uppercase tracking-[0.11em] text-navy-600">
                    <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    Latest audit-chain anchor (SHA-256)
                  </p>
                  <p className="mt-1.5 break-all font-mono text-[10.5px] leading-relaxed text-slate-600">{passport.latestChainHash}</p>
                  <p className="mt-1 text-[10px] font-medium text-slate-400">
                    Issued {formatDateTime(passport.createdAt)} · valid till {formatDateTime(passport.expiresAt)}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button variant="emerald" size="sm" onClick={() => void handleGenerate()} disabled={busy !== null}>
                    {busy === 'generate' ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
                    {busy === 'generate' ? 'Refreshing…' : 'Generate / Refresh Credit Passport'}
                  </Button>
                  <Button variant="secondary" size="sm" onClick={() => void handleCopyLink()} disabled={!active}>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    Copy Verification Link
                  </Button>
                  <Button
                    variant="emerald"
                    size="sm"
                    onClick={() => {
                      if (whatsAppShareUrl) openWhatsAppShare(whatsAppShareUrl);
                    }}
                    disabled={!active || !whatsAppShareUrl}
                    title="Share a zero-PII readiness + verification message on WhatsApp"
                  >
                    <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                    Share on WhatsApp
                  </Button>
                  <Button variant="secondary" size="sm" onClick={handlePrint} disabled={!qrDataUrl}>
                    <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                    Print / Save Passport Card
                  </Button>
                  {active && (
                    <Button variant="danger" size="sm" onClick={() => void handleRevoke()} disabled={busy !== null}>
                      {busy === 'revoke' ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Ban className="h-3.5 w-3.5" aria-hidden="true" />}
                      {busy === 'revoke' ? 'Revoking…' : 'Revoke Passport'}
                    </Button>
                  )}
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Controls / explainer */}
        <aside className="space-y-4 xl:col-span-5">
          {passport && (
            <section className="card p-5">
              <h3 className="flex items-center gap-1.5 text-[14px] font-extrabold tracking-tight text-navy-950">
                <QrCode className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                Public verification link
              </h3>
              <p className="mt-1 text-[11.5px] leading-relaxed text-slate-500">
                The QR code points to this URL. Anyone can open it without logging in — the page calls the Supabase RPC{' '}
                <span className="font-mono">verify_credit_passport</span> and renders a zero-trust certificate.
              </p>
              <div className="mt-3 break-all rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 font-mono text-[10.5px] leading-relaxed text-slate-600">
                {verifyUrl}
              </div>
              <div className="mt-2.5 flex flex-wrap gap-2">
                <Button variant="secondary" size="sm" onClick={() => void handleCopyLink()} disabled={!active}>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  Copy Verification Link
                </Button>
                <a
                  href={verifyUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-[11.5px] font-bold text-navy-900 shadow-sm transition hover:border-navy-300 hover:bg-slate-50"
                >
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                  Open /verify preview
                </a>
              </div>
              <p className="mt-2.5 text-[10.5px] leading-relaxed text-slate-400">
                Passport code: <span className="font-mono font-bold text-navy-900">{passport.passportCode}</span> · chain anchor{' '}
                <span className="font-mono">{shortHash(passport.latestChainHash, 12, 8)}</span>
              </p>
            </section>
          )}

          <section className="card p-5">
            <h3 className="flex items-center gap-1.5 text-[14px] font-extrabold tracking-tight text-navy-950">
              <BadgeCheck className="h-4 w-4 text-emerald-600" aria-hidden="true" />
              How Zero-Trust verification works
            </h3>
            <ul className="mt-3 space-y-2.5">
              {[
                'Sanitized snapshot only: readiness score, turnover band, Nayak eligibility, Gov-verified docs, CA UDIN count, bounce count, cash compliance status and latest audit-chain hash. No PAN, GSTIN, email, bank account or documents.',
                'Passport row is stored in public.credit_passports with a masked GSTIN and 30-day expiry; QR code is generated locally with the qrcode library (no external image API).',
                'Scanning the QR opens /verify?code=SME-PASS-XXXX. The public page calls supabase.rpc("verify_credit_passport", { p_query }) — no login required.',
                'Revoking sets is_active = false immediately and logs PASSPORT_REVOKED to mirror_chain_events; /verify then shows a red revoked warning.',
                'Issuing or refreshing logs PASSPORT_ISSUED to the tamper-proof audit chain, so the passport is cryptographically anchored to your locker history.',
              ].map((line) => (
                <li key={line} className="flex items-start gap-2 text-[11.5px] leading-relaxed text-slate-600">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>

      <p className="text-[11px] leading-relaxed text-slate-400">
        Zero-trust note: the public /verify page can verify both active Credit Passports and raw Mirror Chain event hashes. Passports expire after 30 days; refresh or revoke at
        any time. The certificate is an indicative credit snapshot, not a sanction letter, tax advice or legal opinion.
      </p>
    </div>
  );
}

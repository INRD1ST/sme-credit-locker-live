import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Languages,
  Loader2,
  MessageSquare,
  Mic,
  MicOff,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { CORE_DOC_CATEGORIES } from '../data/catalog';
import { callAnalyzeProxy, callFireworks } from '../lib/fireworks';
import { formatLakhs, formatNumberIN } from '../lib/format';
import { computeStockDP } from '../lib/stock';
import {
  VOICE_TAB_TARGETS,
  buildVoiceExtractionMessages,
  hasVoicePreviewUpdates,
  parseAiVoicePreview,
  parseVoiceVaultLocal,
  type VoiceVaultContext,
  type VoiceVaultPreview,
} from '../lib/voiceVault';
import type { CashBridgeBuckets, StockCategory } from '../types';
import { Badge, Button, Modal, cn } from './ui';

interface SpeechAlternativeLike {
  transcript: string;
  confidence: number;
}
interface SpeechResultLike {
  readonly isFinal: boolean;
  readonly length: number;
  [index: number]: SpeechAlternativeLike;
}
interface SpeechResultListLike {
  readonly length: number;
  [index: number]: SpeechResultLike;
}
interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: SpeechResultListLike;
}
interface SpeechRecognitionErrorEventLike {
  error?: string;
  message?: string;
}
interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

const CONTEXT_HINT: Record<'overview' | 'stock-dp' | 'reconciler', string> = {
  overview: 'Ask a question (documents, loan limit, GST gap) or speak a business update — stock, debtors, cash sales, assets or loan requirement.',
  'stock-dp': 'Ask how to lift Drawing Power, or say “6 lakh raw material stock aaya” / “2 lakh finished goods” to update inventory instantly.',
  reconciler: 'Ask how to explain the GST–bank gap, or say “45 hazaar cash book sales, 1.5 lakh udhaar debtors, 1 lakh UPI settlement”.',
};

const CASH_BUCKET_LABELS: Record<keyof CashBridgeBuckets, string> = {
  cashBookSales: 'Cash Book Sales (₹ L)',
  creditSales: 'Credit Sales / Debtors (₹ L)',
  unlinkedBank: 'Unlinked Bank / UPI / Gateway (₹ L)',
  contraOffsets: 'Contra / Party Offsets (₹ L)',
};

const STOCK_CATEGORIES: StockCategory[] = ['Raw Material', 'Work-in-Progress', 'Finished Goods'];

export function SpeakToVaultBar({
  context,
  variant = 'bar',
}: {
  context: 'overview' | 'stock-dp' | 'reconciler';
  variant?: 'bar' | 'floating';
}) {
  const { settings, applyVoiceVaultProposal, profile, analytics, now, navigate } = useApp();
  const [open, setOpen] = useState(false);
  const [language, setLanguage] = useState<'en-IN' | 'hi-IN'>('hi-IN');
  const [transcript, setTranscript] = useState('');
  const [interim, setInterim] = useState('');
  const [listening, setListening] = useState(false);
  const [speechError, setSpeechError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<VoiceVaultPreview | null>(null);
  const [engineLabel, setEngineLabel] = useState<string | null>(null);
  const [applying, setApplying] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const micSupported = useMemo(() => Boolean(getSpeechRecognitionCtor()), []);

  // Concise live-locker context sent with every /api/analyze call so answers name this business's real gaps.
  const lockerContext = useMemo<VoiceVaultContext>(() => {
    const verifiedCategories = new Set(profile.docs.filter((doc) => doc.verified).map((doc) => doc.category));
    const missingDocs = CORE_DOC_CATEGORIES.filter((category) => !verifiedCategories.has(category));
    const verifiedCoreCount = CORE_DOC_CATEGORIES.filter((category) => verifiedCategories.has(category)).length;
    const hasItr =
      Boolean(profile.itrJson) ||
      profile.docs.some((doc) => doc.verified && (doc.category === 'ITR Acknowledgement' || doc.category === 'ITR JSON'));
    const hasGst =
      Boolean(profile.gstJson) ||
      profile.docs.some((doc) => doc.verified && (doc.category === 'GSTR-1' || doc.category === 'GSTR-3B')) ||
      (analytics.metrics.gstTurnover > 0 && analytics.metrics.gstr1Turnover > 0);
    const hasBankCsv = Boolean(profile.bankStatement);
    const hasCaUdin =
      Boolean(profile.caCertification) || profile.caBankCertificates.length > 0 || Boolean(profile.cma?.certified);
    const govVerifiedDocs = profile.docs.filter((doc) => doc.govVerified).length;
    const stockDP = computeStockDP(profile.stockStatement, now);
    const wcProduct = analytics.exposure.products.find((product) => product.id === 'wc');
    const eligibleWc = wcProduct && wcProduct.eligible > 0 ? wcProduct.eligible : analytics.exposure.total;
    return {
      entityType: profile.entityType,
      readinessScore: analytics.score.total,
      missingDocs,
      verifiedDocsCount: verifiedCoreCount,
      coreDocsCount: CORE_DOC_CATEGORIES.length,
      hasItr,
      hasGst,
      hasBankCsv,
      hasCaUdin,
      govVerifiedDocs,
      stockStatus: stockDP.staleness,
      stockAgeDays: stockDP.statementAgeDays,
      pendingQueries: profile.clarifications.filter((item) => item.status === 'open').length,
      loanRequirementLakhs: profile.voiceLoanRequirementLakhs,
      eligibleWcLimitLakhs: eligibleWc,
      indicativeExposureLakhs: analytics.exposure.total,
    };
  }, [profile, analytics, now]);

  const stopListening = () => {
    try {
      recognitionRef.current?.stop();
    } catch {
      // ignore
    }
    recognitionRef.current = null;
    setListening(false);
    setInterim('');
  };

  useEffect(() => {
    if (open) return;
    try {
      recognitionRef.current?.abort();
    } catch {
      // ignore
    }
    recognitionRef.current = null;
    setListening(false);
    setInterim('');
    setSpeechError(null);
    setError(null);
  }, [open]);

  useEffect(
    () => () => {
      try {
        recognitionRef.current?.abort();
      } catch {
        // ignore
      }
    },
    [],
  );

  const startListening = () => {
    setSpeechError(null);
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setSpeechError('Web Speech API is not available in this browser. Type your update in the box below instead.');
      return;
    }
    try {
      const recognition = new Ctor();
      recognition.lang = language;
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;
      let finalText = transcript.trim() ? `${transcript.trim()} ` : '';
      recognition.onresult = (event) => {
        let interimText = '';
        let appended = '';
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const result = event.results[i];
          const text = result[0]?.transcript ?? '';
          if (result.isFinal) appended += `${text} `;
          else interimText += text;
        }
        if (appended.trim()) {
          finalText = `${finalText}${appended}`.replace(/\s+/g, ' ').trimStart();
          setTranscript(finalText);
        }
        setInterim(interimText);
      };
      recognition.onerror = (event) => {
        const code = event.error ?? 'unknown';
        setSpeechError(
          code === 'not-allowed' || code === 'service-not-allowed'
            ? 'Microphone permission denied. Allow mic access in the browser or type your update below.'
            : code === 'no-speech'
              ? 'No speech detected — tap the mic again or type below.'
              : code === 'network'
                ? 'Speech recognition network error — type your update below instead.'
                : `Speech recognition error: ${code}`,
        );
        setListening(false);
        setInterim('');
        recognitionRef.current = null;
      };
      recognition.onend = () => {
        setListening(false);
        setInterim('');
        recognitionRef.current = null;
      };
      recognitionRef.current = recognition;
      recognition.start();
      setListening(true);
    } catch (err) {
      setSpeechError(err instanceof Error ? err.message : 'Could not start speech recognition.');
      setListening(false);
    }
  };

  const handleLanguageChange = (next: 'en-IN' | 'hi-IN') => {
    if (next === language) return;
    if (listening) stopListening();
    setLanguage(next);
  };

  const handleExtract = async () => {
    const text = transcript.trim();
    if (text.length < 3) {
      setError('Speak or type a business update first (for example “6 lakh raw material stock aaya, 1.5 lakh udhaar debtors”).');
      return;
    }
    if (listening) stopListening();
    setBusy(true);
    setError(null);
    setPreview(null);
    setEngineLabel(null);
    const messages = buildVoiceExtractionMessages(text, lockerContext);
    try {
      const result = await callAnalyzeProxy(messages, { maxTokens: 1200, temperature: 0.15, timeoutMs: 35_000 });
      const aiPreview = parseAiVoicePreview(result.content, text, lockerContext);
      setPreview(aiPreview);
      setEngineLabel(`Fireworks Nexus AI via /api/analyze proxy${result.model ? ` · ${result.model}` : ''}`);
    } catch (proxyError) {
      if (settings.fireworksApiKey.trim()) {
        try {
          const direct = await callFireworks(settings.fireworksApiKey, messages, { maxTokens: 1200, temperature: 0.15, timeoutMs: 35_000 });
          const aiPreview = parseAiVoicePreview(direct.content, text, lockerContext);
          setPreview(aiPreview);
          setEngineLabel(`Fireworks Nexus AI via saved browser key${direct.model ? ` · ${direct.model}` : ''}`);
          setBusy(false);
          return;
        } catch {
          // fall through to local parser
        }
      }
      const local = parseVoiceVaultLocal(text, lockerContext);
      local.notes.unshift(
        proxyError instanceof Error && /404|No server proxy|not available/i.test(proxyError.message)
          ? 'Live /api/analyze is unavailable on local vite dev — used the smart local Hinglish dual-mode fallback instead.'
          : 'Live /api/analyze was unreachable — used the smart local Hinglish dual-mode fallback instead.',
      );
      setPreview(local);
      setEngineLabel('Local Hinglish dual-mode fallback');
    } finally {
      setBusy(false);
    }
  };

  const updatePreview = (updater: (current: VoiceVaultPreview) => VoiceVaultPreview) => {
    setPreview((prev) => (prev ? updater(prev) : prev));
  };

  const handleApply = async () => {
    if (!preview) return;
    if (!hasVoicePreviewUpdates(preview)) {
      setError('No structured updates to apply — edit the extracted values or add stock / debtors / cash / loan figures.');
      return;
    }
    setApplying(true);
    setError(null);
    try {
      await applyVoiceVaultProposal(preview, transcript.trim());
      setPreview(null);
      setEngineLabel(null);
      setTranscript('');
      setInterim('');
      setOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not apply the voice update to the vault.');
    } finally {
      setApplying(false);
    }
  };

  const closeModal = () => {
    if (applying) return;
    if (listening) stopListening();
    setOpen(false);
    setError(null);
    setSpeechError(null);
    setPreview(null);
    setEngineLabel(null);
    setTranscript('');
    setInterim('');
  };

  return (
    <>
      {variant === 'floating' ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open Speak to Vault — Bol-ke-Banao voice update"
          className="floating-voice-pill no-print group fixed bottom-20 right-4 z-40 inline-flex animate-floatIn items-center gap-2.5 rounded-full border border-emerald-300/50 bg-gradient-to-r from-[#0A1A2C] via-[#0F2E33] to-[#065F46] py-2 pl-2 pr-4 text-white shadow-[0_18px_44px_-14px_rgba(5,150,105,0.65)] transition hover:-translate-y-0.5 hover:shadow-[0_22px_52px_-14px_rgba(5,150,105,0.8)] md:bottom-6 md:right-6"
        >
          <span className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-white shadow-inner">
            <Mic className="h-[18px] w-[18px]" aria-hidden="true" />
            <span className="absolute inset-0 animate-ping rounded-full border border-emerald-300/50" aria-hidden="true" />
          </span>
          <span className="text-left leading-tight">
            <span className="block text-[11.5px] font-extrabold tracking-tight">Bol-ke-Banao</span>
            <span className="block text-[9.5px] font-bold uppercase tracking-[0.1em] text-emerald-200">Speak to Vault</span>
          </span>
        </button>
      ) : (
        <section className="flex flex-col gap-3 rounded-2xl border border-navy-200 bg-gradient-to-r from-navy-950 via-navy-900 to-[#173B66] px-4 py-3.5 text-white shadow-card sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div className="flex min-w-0 items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-400/30 bg-white/[0.07] text-emerald-300">
              <Mic className="h-[18px] w-[18px]" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="flex flex-wrap items-center gap-2 text-[13px] font-extrabold tracking-tight">
                Speak to Vault — <span className="text-emerald-300">Bol-ke-Banao</span>
                <span className="rounded-full border border-white/10 bg-white/[0.06] px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-emerald-200">
                  Hindi · Hinglish · English
                </span>
              </p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-navy-100/85">{CONTEXT_HINT[context]}</p>
            </div>
          </div>
          <Button variant="emerald" size="sm" className="shrink-0 self-start sm:self-auto" onClick={() => setOpen(true)}>
            <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
            Speak / Type Update
          </Button>
        </section>
      )}

      <Modal
        open={open}
        onClose={closeModal}
        title="Speak to Vault — Bol-ke-Banao"
        subtitle={`Ask a question or speak a Hindi / Hinglish / English update for ${profile.shortName}. Fireworks Nexus answers from your live locker snapshot; extracted numbers are previewed before anything is saved to sme_lockers.vault_data.`}
        icon={<Mic className="h-5 w-5" aria-hidden="true" />}
        size="xl"
        hideClose={applying}
        closeOnBackdrop={!applying && !listening}
        footer={
          <Button variant="secondary" onClick={closeModal} disabled={applying}>
            Close
          </Button>
        }
      >
        <div className="space-y-4">
          {/* Language + mic */}
          <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              <Languages className="h-4 w-4 text-slate-400" aria-hidden="true" />
              <span className="text-[11.5px] font-bold text-slate-600">Recognition language</span>
              <div className="inline-flex rounded-xl bg-white p-1 ring-1 ring-inset ring-slate-200">
                {(
                  [
                    { id: 'en-IN' as const, label: 'en-IN · English' },
                    { id: 'hi-IN' as const, label: 'hi-IN · Hinglish / हिंदी' },
                  ]
                ).map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => handleLanguageChange(option.id)}
                    aria-pressed={language === option.id}
                    className={cn(
                      'rounded-lg px-2.5 py-1.5 text-[11px] font-extrabold transition',
                      language === option.id ? 'bg-navy-900 text-white shadow-sm' : 'text-slate-500 hover:text-navy-900',
                    )}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>
            <Badge tone={micSupported ? 'emerald' : 'amber'} dot>
              {micSupported ? 'Web Speech API ready' : 'Mic unavailable — type below'}
            </Badge>
          </div>

          <div className="flex flex-col items-center gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-5 text-center">
            <button
              type="button"
              onClick={() => {
                if (listening) stopListening();
                else startListening();
              }}
              disabled={!micSupported || busy}
              className={cn(
                'relative flex h-16 w-16 items-center justify-center rounded-full text-white shadow-lift transition',
                listening ? 'bg-red-600 hover:bg-red-700' : 'bg-gradient-to-br from-navy-800 to-navy-950 hover:brightness-110',
                (!micSupported || busy) && 'cursor-not-allowed opacity-50',
              )}
              aria-label={listening ? 'Stop listening' : 'Start voice input'}
            >
              {listening ? <MicOff className="h-7 w-7" aria-hidden="true" /> : <Mic className="h-7 w-7 text-emerald-300" aria-hidden="true" />}
              {listening && <span className="absolute inset-0 animate-ping rounded-full border-2 border-red-400/60" aria-hidden="true" />}
            </button>
            <div>
              <p className="text-[12.5px] font-extrabold text-navy-950">
                {listening
                  ? `Listening in ${language === 'hi-IN' ? 'हिंदी / Hinglish' : 'English (India)'}… tap to stop`
                  : micSupported
                    ? 'Tap the mic and speak naturally'
                    : 'Type your update in the box below'}
              </p>
              {interim && <p className="mt-1 text-[11.5px] font-semibold italic text-emerald-700">“{interim}”</p>}
              {!micSupported && (
                <p className="mt-1 text-[10.5px] text-slate-500">This browser does not expose SpeechRecognition / webkitSpeechRecognition.</p>
              )}
            </div>
            {speechError && (
              <p className="max-w-xl rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-semibold text-amber-900" role="status">
                {speechError}
              </p>
            )}
          </div>

          {/* Typed fallback */}
          <label className="block">
            <span className="mb-1 flex items-center justify-between gap-2 text-[11.5px] font-bold text-slate-700">
              Transcript — edit or type (Hinglish / Hindi / English)
              {transcript.trim() && (
                <button
                  type="button"
                  onClick={() => {
                    setTranscript('');
                    setInterim('');
                    setPreview(null);
                    setEngineLabel(null);
                  }}
                  className="inline-flex items-center gap-1 text-[10.5px] font-bold text-slate-400 hover:text-red-600"
                >
                  <Trash2 className="h-3 w-3" aria-hidden="true" />
                  Clear
                </button>
              )}
            </span>
            <textarea
              value={transcript}
              onChange={(event) => setTranscript(event.target.value)}
              rows={3}
              placeholder={'Ask: "Which documents do I need to upload for a bank loan?" or "How do I increase my limit?"\nUpdate: "Aaj 6 lakh raw material stock aaya, 1.5 lakh udhaar debtors hai, 45 hazaar cash book sales hai, aur 25 lakh CC loan chahiye"'}
              className="w-full resize-y rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 font-sans text-[12px] leading-relaxed text-navy-950 placeholder:text-slate-400 focus:border-navy-500 focus:outline-none focus:ring-2 focus:ring-navy-500/15"
            />
          </label>

          {error && (
            <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[12px] font-semibold leading-relaxed text-red-800" role="alert">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary" onClick={() => void handleExtract()} disabled={busy || transcript.trim().length < 3}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Sparkles className="h-4 w-4" aria-hidden="true" />}
              {busy ? 'Thinking with your live vault…' : 'Ask Copilot / Extract Updates'}
            </Button>
            <span className="text-[10.5px] leading-relaxed text-slate-500">
              Sends your question or update plus a live locker snapshot (missing docs, readiness, entity type, verification) to{' '}
              <span className="font-mono">/api/analyze</span> (Fireworks Nexus) with a local Hinglish dual-mode fallback.
            </span>
          </div>

          {/* AI Loan Copilot Answer (shown whenever the user asks a question — even with no vault updates) */}
          {preview?.answer && (() => {
            const target = preview.recommendedTab ? VOICE_TAB_TARGETS[preview.recommendedTab] : null;
            return (
              <div className="overflow-hidden rounded-2xl border border-indigo-200 bg-gradient-to-br from-indigo-50/80 via-white to-emerald-50/60">
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-indigo-100 bg-white/75 px-4 py-3">
                  <div className="flex items-start gap-2.5">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#0F172A] text-emerald-300">
                      <MessageSquare className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div>
                      <p className="text-[12.5px] font-extrabold text-navy-950">AI Loan Copilot Answer</p>
                      <p className="mt-0.5 text-[10.5px] font-medium text-slate-500">
                        Grounded in your live locker · {engineLabel ?? (preview.source === 'ai' ? 'Fireworks Nexus' : 'Local fallback')}
                      </p>
                    </div>
                  </div>
                  <Badge tone={preview.source === 'ai' ? 'emerald' : 'amber'} dot>
                    {preview.source === 'ai' ? 'AI answer' : 'Offline fallback'}
                  </Badge>
                </div>
                <div className="space-y-3 p-4">
                  <p className="whitespace-pre-line text-[12.5px] font-medium leading-relaxed text-navy-950">{preview.answer}</p>
                  {!hasVoicePreviewUpdates(preview) && preview.notes.length > 0 && (
                    <ul className="space-y-1 rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-[10.5px] leading-relaxed text-amber-900">
                      {preview.notes.map((note) => (
                        <li key={note}>• {note}</li>
                      ))}
                    </ul>
                  )}
                  {target && (
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        variant="emerald"
                        size="sm"
                        onClick={() => {
                          navigate(target.page);
                          closeModal();
                        }}
                      >
                        Go to {target.label}
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                      <span className="text-[10.5px] font-medium text-slate-500">1-click jump to the tab that fixes this.</span>
                    </div>
                  )}
                </div>
              </div>
            );
          })()}

          {/* Preview & Apply (shown when structured vault updates are present, or when no answer was returned) */}
          {preview && (hasVoicePreviewUpdates(preview) || !preview.answer) && (
            <div className="overflow-hidden rounded-2xl border border-emerald-200 bg-emerald-50/40">
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-emerald-100 bg-white/70 px-4 py-3">
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                  <div>
                    <p className="text-[12.5px] font-extrabold text-navy-950">Preview &amp; Apply to Vault</p>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-slate-600">{preview.summary}</p>
                  </div>
                </div>
                <Badge tone={preview.source === 'ai' ? 'emerald' : 'amber'} dot>
                  {engineLabel ?? (preview.source === 'ai' ? 'AI extraction' : 'Local parser')}
                </Badge>
              </div>

              <div className="space-y-4 p-4">
                {preview.notes.length > 0 && (
                  <ul className="space-y-1 rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-[10.5px] leading-relaxed text-amber-900">
                    {preview.notes.map((note) => (
                      <li key={note}>• {note}</li>
                    ))}
                  </ul>
                )}

                {preview.stockItems.length > 0 && (
                  <div>
                    <p className="mb-1.5 text-[10px] font-extrabold uppercase tracking-[0.11em] text-slate-500">Stock &amp; DP items</p>
                    <div className="space-y-2">
                      {preview.stockItems.map((item, index) => (
                        <div key={`${index}-${item.name}`} className="grid gap-2 rounded-xl border border-slate-200 bg-white p-2.5 sm:grid-cols-12 sm:items-center">
                          <select
                            value={item.category}
                            onChange={(event) =>
                              updatePreview((current) => {
                                const next = [...current.stockItems];
                                next[index] = { ...item, category: event.target.value as StockCategory };
                                return { ...current, stockItems: next };
                              })
                            }
                            className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-bold text-navy-950 sm:col-span-3"
                          >
                            {STOCK_CATEGORIES.map((category) => (
                              <option key={category} value={category}>
                                {category}
                              </option>
                            ))}
                          </select>
                          <input
                            type="text"
                            value={item.name}
                            onChange={(event) =>
                              updatePreview((current) => {
                                const next = [...current.stockItems];
                                next[index] = { ...item, name: event.target.value };
                                return { ...current, stockItems: next };
                              })
                            }
                            className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-[11.5px] font-semibold text-navy-950 sm:col-span-5"
                          />
                          <div className="flex items-center gap-1.5 sm:col-span-3">
                            <span className="text-[10px] font-bold text-slate-400">₹ L</span>
                            <input
                              type="number"
                              min={0}
                              step="any"
                              value={item.amountLakhs}
                              onChange={(event) =>
                                updatePreview((current) => {
                                  const next = [...current.stockItems];
                                  next[index] = { ...item, amountLakhs: Number(event.target.value) || 0 };
                                  return { ...current, stockItems: next };
                                })
                              }
                              className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-right font-mono text-[11.5px] font-bold text-navy-950"
                            />
                          </div>
                          <div className="flex items-center justify-between gap-2 sm:col-span-1 sm:justify-end">
                            <button
                              type="button"
                              onClick={() =>
                                updatePreview((current) => ({
                                  ...current,
                                  stockItems: current.stockItems.filter((_, itemIndex) => itemIndex !== index),
                                }))
                              }
                              className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                              aria-label="Remove stock item"
                            >
                              <X className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {(preview.eligibleReceivablesLakhs !== undefined ||
                  preview.unpaidCreditorsLakhs !== undefined ||
                  preview.loanRequirementLakhs !== undefined) && (
                  <div>
                    <p className="mb-1.5 text-[10px] font-extrabold uppercase tracking-[0.11em] text-slate-500">Debtors, creditors &amp; loan requirement</p>
                    <div className="grid gap-2 sm:grid-cols-3">
                      {preview.eligibleReceivablesLakhs !== undefined && (
                        <label className="block rounded-xl border border-slate-200 bg-white px-3 py-2">
                          <span className="block text-[9.5px] font-extrabold uppercase tracking-[0.09em] text-slate-400">Debtors / Receivables (₹ L)</span>
                          <input
                            type="number"
                            min={0}
                            step="any"
                            value={preview.eligibleReceivablesLakhs}
                            onChange={(event) =>
                              updatePreview((current) => ({ ...current, eligibleReceivablesLakhs: Number(event.target.value) || 0 }))
                            }
                            className="mt-1 h-8 w-full rounded-lg border border-slate-200 px-2 text-right font-mono text-[12px] font-bold text-navy-950"
                          />
                          <span className="mt-0.5 block text-[9.5px] text-slate-400">≈ ₹{formatNumberIN((preview.eligibleReceivablesLakhs || 0) * 100000, 0)}</span>
                        </label>
                      )}
                      {preview.unpaidCreditorsLakhs !== undefined && (
                        <label className="block rounded-xl border border-slate-200 bg-white px-3 py-2">
                          <span className="block text-[9.5px] font-extrabold uppercase tracking-[0.09em] text-slate-400">Unpaid Creditors (₹ L)</span>
                          <input
                            type="number"
                            min={0}
                            step="any"
                            value={preview.unpaidCreditorsLakhs}
                            onChange={(event) =>
                              updatePreview((current) => ({ ...current, unpaidCreditorsLakhs: Number(event.target.value) || 0 }))
                            }
                            className="mt-1 h-8 w-full rounded-lg border border-slate-200 px-2 text-right font-mono text-[12px] font-bold text-navy-950"
                          />
                          <span className="mt-0.5 block text-[9.5px] text-slate-400">≈ ₹{formatNumberIN((preview.unpaidCreditorsLakhs || 0) * 100000, 0)}</span>
                        </label>
                      )}
                      {preview.loanRequirementLakhs !== undefined && (
                        <label className="block rounded-xl border border-navy-200 bg-navy-50/60 px-3 py-2">
                          <span className="block text-[9.5px] font-extrabold uppercase tracking-[0.09em] text-navy-600">Loan Requirement (₹ L · advisory)</span>
                          <input
                            type="number"
                            min={0}
                            step="any"
                            value={preview.loanRequirementLakhs}
                            onChange={(event) =>
                              updatePreview((current) => ({ ...current, loanRequirementLakhs: Number(event.target.value) || 0 }))
                            }
                            className="mt-1 h-8 w-full rounded-lg border border-navy-200 px-2 text-right font-mono text-[12px] font-bold text-navy-950"
                          />
                          <span className="mt-0.5 block text-[9.5px] text-navy-500">≈ {formatLakhs(preview.loanRequirementLakhs || 0)} · publish in Loan Auction</span>
                        </label>
                      )}
                    </div>
                  </div>
                )}

                {Object.keys(preview.cashBridge).length > 0 && (
                  <div>
                    <p className="mb-1.5 text-[10px] font-extrabold uppercase tracking-[0.11em] text-slate-500">Cash &amp; Non-Bank Bridge buckets</p>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {(Object.keys(preview.cashBridge) as Array<keyof CashBridgeBuckets>).map((key) => (
                        <label key={key} className="block rounded-xl border border-slate-200 bg-white px-3 py-2">
                          <span className="block text-[9.5px] font-extrabold uppercase tracking-[0.09em] text-slate-400">{CASH_BUCKET_LABELS[key]}</span>
                          <input
                            type="number"
                            min={0}
                            step="any"
                            value={preview.cashBridge[key] ?? 0}
                            onChange={(event) =>
                              updatePreview((current) => ({
                                ...current,
                                cashBridge: { ...current.cashBridge, [key]: Number(event.target.value) || 0 },
                              }))
                            }
                            className="mt-1 h-8 w-full rounded-lg border border-slate-200 px-2 text-right font-mono text-[12px] font-bold text-navy-950"
                          />
                        </label>
                      ))}
                    </div>
                  </div>
                )}

                {preview.assetLiabilityItems.length > 0 && (
                  <div>
                    <p className="mb-1.5 text-[10px] font-extrabold uppercase tracking-[0.11em] text-slate-500">Asset &amp; Liability items</p>
                    <div className="space-y-2">
                      {preview.assetLiabilityItems.map((item, index) => (
                        <div key={`${index}-${item.name}`} className="grid gap-2 rounded-xl border border-slate-200 bg-white p-2.5 sm:grid-cols-12 sm:items-center">
                          <select
                            value={item.type}
                            onChange={(event) =>
                              updatePreview((current) => {
                                const next = [...current.assetLiabilityItems];
                                next[index] = { ...item, type: event.target.value === 'liability' ? 'liability' : 'asset' };
                                return { ...current, assetLiabilityItems: next };
                              })
                            }
                            className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-bold text-navy-950 sm:col-span-3"
                          >
                            <option value="asset">Asset</option>
                            <option value="liability">Liability</option>
                          </select>
                          <input
                            type="text"
                            value={item.name}
                            onChange={(event) =>
                              updatePreview((current) => {
                                const next = [...current.assetLiabilityItems];
                                next[index] = { ...item, name: event.target.value };
                                return { ...current, assetLiabilityItems: next };
                              })
                            }
                            className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-[11.5px] font-semibold text-navy-950 sm:col-span-5"
                          />
                          <div className="flex items-center gap-1.5 sm:col-span-3">
                            <span className="text-[10px] font-bold text-slate-400">₹ L</span>
                            <input
                              type="number"
                              min={0}
                              step="any"
                              value={item.valueLakhs}
                              onChange={(event) =>
                                updatePreview((current) => {
                                  const next = [...current.assetLiabilityItems];
                                  next[index] = { ...item, valueLakhs: Number(event.target.value) || 0 };
                                  return { ...current, assetLiabilityItems: next };
                                })
                              }
                              className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-right font-mono text-[11.5px] font-bold text-navy-950"
                            />
                          </div>
                          <div className="flex justify-end sm:col-span-1">
                            <button
                              type="button"
                              onClick={() =>
                                updatePreview((current) => ({
                                  ...current,
                                  assetLiabilityItems: current.assetLiabilityItems.filter((_, itemIndex) => itemIndex !== index),
                                }))
                              }
                              className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                              aria-label="Remove A&L item"
                            >
                              <X className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-emerald-100 pt-3">
                  <p className="text-[10.5px] leading-relaxed text-slate-500">
                    Applying saves to <span className="font-mono">sme_lockers.vault_data</span>, recalculates readiness and logs{' '}
                    <span className="font-mono">VOICE_VAULT_UPDATE</span> to the audit chain.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Button variant="secondary" size="sm" onClick={() => setPreview(null)} disabled={applying}>
                      Discard preview
                    </Button>
                    <Button variant="emerald" size="sm" onClick={() => void handleApply()} disabled={applying || !hasVoicePreviewUpdates(preview)}>
                      {applying ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />}
                      {applying ? 'Applying to vault…' : 'Apply to Vault'}
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </Modal>
    </>
  );
}

import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Cpu,
  FileText,
  Landmark,
  Loader2,
  Lock,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Wallet,
  Zap,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { getLender } from '../data/catalog';
import { getLenderAccess } from '../lib/access';
import {
  callFireworksAuto,
  buildCreditSystemPrompt,
  formatFireworksModelLabel,
  type FireworksMessage,
} from '../lib/fireworks';
import { computeStockDP } from '../lib/stock';
import {
  LOCAL_ENGINE_LABEL,
  buildAnalystSnapshot,
  generateLocalAnalysis,
  type AnalystContext,
} from '../lib/localAnalyst';
import {
  formatLakhs,
  formatNumberIN,
  formatPct,
  formatRatioPlain,
  makeId,
} from '../lib/format';
import type { ChatMessage, LenderOffer, RedFlag } from '../types';
import {
  Badge,
  Button,
  InfoHint,
  MarkdownText,
  ProgressBar,
  ScoreGauge,
  cn,
  type BadgeTone,
} from '../components/ui';
import { CmaPanel } from '../components/CmaPanel';

const SUGGESTED_PROMPTS = [
  'Why is my score what it is, and how do I improve it?',
  'How much can I borrow, and which lenders fit best?',
  'What should I fix before applying to a bank?',
  'Explain my GST–bank variance, DSCR and other ratios.',
];

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function welcomeMessage(profileName: string, score: number, band: string, exposure: string): ChatMessage {
  return {
    id: 'welcome',
    role: 'assistant',
    content: `### Welcome to your AI Credit Analyst\nI am looking at **${profileName}**'s live vault, Account Aggregator and compliance data. The current readiness score is **${score}/100 (${band})** with indicative eligible exposure of **${exposure}**.\n\nAsk me about your score, eligible limits, red flags to fix before applying, matched banks and NBFCs, GST–bank reconciliation or tax compliance. I answer from the active profile's figures only.`,
    createdAt: new Date().toISOString(),
    engine: 'local',
    engineLabel: LOCAL_ENGINE_LABEL,
  };
}

function formatFireworksLabelWithVia(model: string, via?: 'direct' | 'proxy'): string {
  const base = formatFireworksModelLabel(model);
  if (via === 'proxy') return `${base} · sme.bom.ae proxy`;
  if (via === 'direct') return `${base} · saved key`;
  return base;
}

function severityBadge(severity: RedFlag['severity']): { tone: BadgeTone; label: string } {
  if (severity === 'critical') return { tone: 'red', label: 'Critical' };
  if (severity === 'high') return { tone: 'red', label: 'High' };
  if (severity === 'medium') return { tone: 'amber', label: 'Medium' };
  return { tone: 'slate', label: 'Low' };
}

const OFFER_ICONS: Record<LenderOffer['exposureProduct'], typeof Wallet> = {
  wc: Wallet,
  term: Landmark,
  invoice: FileText,
  flexi: Sparkles,
};

export function CreditAnalyzerPage() {
  const {
    profile,
    analytics,
    now,
    settings,
    proxyAvailable,
    navigate,
    openSettings,
    openConsentComposer,
  } = useApp();
  const { score, exposure, redFlags, offers, metrics } = analytics;
  const stockDP = computeStockDP(profile.stockStatement, now);

  const makeCtx = (): AnalystContext => ({ profile, analytics, now: new Date() });

  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    welcomeMessage(profile.shortName, score.total, score.band, formatLakhs(exposure.total)),
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  // Reset the conversation when the borrower profile changes.
  useEffect(() => {
    setMessages([welcomeMessage(profile.shortName, score.total, score.band, formatLakhs(exposure.total))]);
    setInput('');
    setLoading(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile.id]);

  useEffect(() => {
    const element = scrollRef.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [messages, loading]);

  const engineLive = Boolean(settings.fireworksApiKey) || proxyAvailable;

  const sendMessage = async (raw: string) => {
    const question = raw.trim();
    if (!question || loading) return;
    const userMessage: ChatMessage = {
      id: makeId('msg'),
      role: 'user',
      content: question,
      createdAt: new Date().toISOString(),
    };
    const history = [...messages, userMessage];
    setMessages(history);
    setInput('');
    setLoading(true);

    const ctx = makeCtx();
    const localAnswer = generateLocalAnalysis(question, ctx);

    try {
      if (engineLive) {
        const conversation: FireworksMessage[] = history
          .filter((message) => message.id !== 'welcome')
          .slice(-8)
          .map((message) => ({ role: message.role, content: message.content }));
        try {
          const response = await callFireworksAuto(settings.fireworksApiKey, [
            { role: 'system', content: buildCreditSystemPrompt(buildAnalystSnapshot(ctx)) },
            ...conversation,
          ]);
          setMessages((prev) => [
            ...prev,
            {
              id: makeId('msg'),
              role: 'assistant',
              content: response.content,
              createdAt: new Date().toISOString(),
              engine: 'fireworks',
              engineLabel: formatFireworksLabelWithVia(response.model, response.via),
              engineVia: response.via,
            },
          ]);
        } catch (error) {
          const fallbackNote = error instanceof Error ? error.message : 'Fireworks request failed.';
          setMessages((prev) => [
            ...prev,
            {
              id: makeId('msg'),
              role: 'assistant',
              content: localAnswer,
              createdAt: new Date().toISOString(),
              engine: 'local',
              engineLabel: LOCAL_ENGINE_LABEL,
              fallbackNote,
            },
          ]);
        }
      } else {
        await sleep(320);
        setMessages((prev) => [
          ...prev,
          {
            id: makeId('msg'),
            role: 'assistant',
            content: localAnswer,
            createdAt: new Date().toISOString(),
            engine: 'local',
            engineLabel: LOCAL_ENGINE_LABEL,
          },
        ]);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    void sendMessage(input);
  };

  const criticalCount = redFlags.filter((flag) => flag.severity === 'critical').length;
  const highCount = redFlags.filter((flag) => flag.severity === 'high').length;
  const mediumCount = redFlags.filter((flag) => flag.severity === 'medium').length;

  return (
    <div className="space-y-5">
      {/* Intro */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-[18px] font-extrabold tracking-tight text-navy-950">
            Underwriting view for {profile.legalName}
          </h2>
          <p className="mt-1 text-[12.5px] leading-relaxed text-slate-500">
            Score, eligible credit, rejection triggers and matched lenders — all derived live from {profile.shortName}'s vault, AA cashflow and compliance data.
          </p>
        </div>
        <Badge tone={score.total >= 75 ? 'emerald' : score.total >= 50 ? 'amber' : 'red'} dot className="self-start sm:self-auto">
          {score.band} · Grade {score.grade} · {score.total}/100
        </Badge>
      </div>

      {/* Score + exposure */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <section className="card flex flex-col p-5 xl:col-span-5 sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="flex items-center gap-1.5 text-[15px] font-extrabold tracking-tight text-navy-950">
                Credit Readiness Score
                <InfoHint text="Weighted score out of 100 across cashflow, GST integrity, debt servicing, leverage, discipline and compliance. Recalculated live whenever your data changes." />
              </h3>
              <p className="mt-0.5 text-[12px] font-medium text-slate-500">Six underwriting pillars, weighted to 100 points</p>
            </div>
            <Badge tone={score.total >= 75 ? 'emerald' : score.total >= 50 ? 'amber' : 'red'}>{score.band}</Badge>
          </div>

          <div className="mt-5 flex flex-col items-center gap-5 sm:flex-row sm:items-center">
            <ScoreGauge score={score.total} band={score.band} size={154} caption="Readiness" />
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-extrabold uppercase tracking-[0.1em] text-slate-400">Analyst take</p>
              <p className="mt-1.5 text-[13px] font-semibold leading-relaxed text-navy-950">{score.summary}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-600">
                  Grade {score.grade}
                </span>
                <span className="rounded-lg bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700">
                  {score.total >= 75 ? 'Bank-ready' : 'Needs fixes'}
                </span>
                <span className="rounded-lg bg-navy-50 px-2.5 py-1 text-[11px] font-bold text-navy-800">
                  {redFlags.length} red flag{redFlags.length === 1 ? '' : 's'}
                </span>
              </div>
            </div>
          </div>

          <div className="mt-6 space-y-3">
            {score.components.map((component) => {
              const ratio = component.weight > 0 ? component.score / component.weight : 0;
              const tone = ratio >= 0.85 ? 'emerald' : ratio >= 0.65 ? 'navy' : ratio >= 0.45 ? 'amber' : 'red';
              return (
                <div key={component.id}>
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="text-[12px] font-extrabold text-navy-950">{component.label}</p>
                    <p className="shrink-0 font-mono text-[11.5px] font-bold text-slate-600">
                      {formatNumberIN(component.score, 1)} <span className="font-medium text-slate-400">/ {component.weight}</span>
                    </p>
                  </div>
                  <div className="mt-1.5">
                    <ProgressBar value={ratio * 100} tone={tone} height="h-1.5" label={component.label} />
                  </div>
                  <p className="mt-1 text-[10.5px] font-medium leading-snug text-slate-500">{component.summary}</p>
                </div>
              );
            })}
          </div>
        </section>

        <section className="card flex flex-col p-5 xl:col-span-7 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="flex items-center gap-1.5 text-[15px] font-extrabold tracking-tight text-navy-950">
                Estimated Eligible Credit Exposure
                <InfoHint text="Indicative facility-wise eligibility from a deterministic underwriting model. Final limits depend on lender policy, bureau, stock/book-debt verification and credit committee." />
              </h3>
              <p className="mt-0.5 text-[12px] font-medium text-slate-500">Across working capital, term loan and invoice discounting</p>
            </div>
            <Badge tone="navy">Indicative · ₹ Lakhs</Badge>
          </div>

          <div className="mt-4 flex flex-wrap items-end gap-x-4 gap-y-1 rounded-2xl border border-navy-100 bg-gradient-to-br from-navy-50/80 via-white to-white px-4 py-4">
            <div>
              <p className="text-[10px] font-extrabold uppercase tracking-[0.11em] text-navy-600">Total eligible exposure</p>
              <p className="mt-1 text-[32px] font-extrabold leading-none tracking-tight text-navy-950">{formatLakhs(exposure.total)}</p>
            </div>
            <p className="pb-0.5 text-[12px] font-semibold text-slate-500">
              {exposure.total >= 100 ? `${formatNumberIN(exposure.total / 100, 2)} Crore` : `${formatNumberIN(exposure.total, 1)} Lakh`} across 3 facilities
            </p>
          </div>

          <div className="mt-3 flex flex-col gap-2 rounded-2xl border border-emerald-200 bg-emerald-50/60 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="text-[11px] font-extrabold uppercase tracking-[0.1em] text-emerald-800">
                Stock statement drawing power · SBI CC/OD format
              </p>
              <p className="mt-0.5 text-[11.5px] font-medium leading-relaxed text-slate-600">
                <strong className="font-extrabold text-navy-950">{formatLakhs(stockDP.finalDrawingPower)}</strong> eligible DP
                ({formatLakhs(stockDP.stockDrawingPower)} stock + {formatLakhs(stockDP.eligibleReceivablesAfterMargin)} receivables) ·{' '}
                <span className={stockDP.staleness === 'stale' ? 'font-bold text-red-700' : stockDP.staleness === 'approaching' ? 'font-bold text-amber-700' : 'font-bold text-emerald-700'}>
                  RBI IRACP: {stockDP.staleness} ({stockDP.statementAgeDays} days)
                </span>
              </p>
            </div>
            <Button variant="secondary" size="sm" className="shrink-0" onClick={() => navigate('stock-dp')}>
              Open Stock &amp; DP Builder
            </Button>
          </div>

          <div className="mt-4 grid flex-1 gap-3 lg:grid-cols-3">
            {exposure.products.map((product) => {
              const Icon = product.id === 'wc' ? Wallet : product.id === 'term' ? Landmark : FileText;
              const tone: 'emerald' | 'navy' | 'amber' = product.id === 'wc' ? 'emerald' : product.id === 'term' ? 'navy' : 'amber';
              return (
                <div key={product.id} className="flex flex-col rounded-2xl border border-slate-200 bg-slate-50/40 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white text-navy-800 shadow-sm ring-1 ring-slate-200">
                      <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                    </span>
                    <span className="text-[10.5px] font-extrabold text-slate-400">{formatNumberIN(product.sharePct, 0)}% of total</span>
                  </div>
                  <p className="mt-3 text-[12px] font-extrabold text-navy-950">{product.name}</p>
                  <p className="mt-1.5 text-[23px] font-extrabold leading-none tracking-tight text-navy-950">
                    {product.eligible > 0 ? formatLakhs(product.eligible) : 'Not eligible'}
                  </p>
                  <p className="mt-1.5 text-[11px] font-semibold text-slate-500">
                    Range {formatLakhs(product.min)} – {formatLakhs(product.max)}
                  </p>
                  <div className="mt-2.5">
                    <ProgressBar value={product.sharePct} tone={tone} height="h-1.5" label={product.name} />
                  </div>
                  <ul className="mt-3 space-y-1.5">
                    {product.drivers.map((driver) => (
                      <li key={driver} className="flex items-start gap-1.5 text-[11px] leading-snug text-slate-600">
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                        <span>{driver}</span>
                      </li>
                    ))}
                  </ul>
                  <details className="group mt-auto pt-3">
                    <summary className="cursor-pointer list-none text-[10.5px] font-bold text-navy-700 hover:underline">
                      How it&apos;s calculated
                    </summary>
                    <p className="mt-1.5 text-[10.5px] leading-relaxed text-slate-500">{product.formula}.</p>
                  </details>
                </div>
              );
            })}
          </div>

          <p className="mt-4 text-[11px] leading-relaxed text-slate-400">
            Indicative only — not a sanction letter. Final limits depend on lender policy, bureau checks, stock/book-debt verification and credit-committee review.
          </p>
        </section>
      </div>

      {/* Loan Rejection Shield */}
      <section className="card p-5 sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-3.5">
            <span
              className={cn(
                'flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl',
                redFlags.length > 0 ? 'bg-amber-50 text-amber-700' : 'bg-emerald-50 text-emerald-700',
              )}
            >
              {redFlags.length > 0 ? (
                <ShieldAlert className="h-5 w-5" aria-hidden="true" />
              ) : (
                <ShieldCheck className="h-5 w-5" aria-hidden="true" />
              )}
            </span>
            <div>
              <h3 className="text-[15px] font-extrabold tracking-tight text-navy-950">Loan Rejection Shield</h3>
              <p className="mt-0.5 max-w-2xl text-[12px] leading-relaxed text-slate-500">
                Actionable red flags to fix <strong className="font-bold text-navy-950">before</strong> applying to a bank. Lenders run these checks first; clearing them improves both approval odds and pricing.
              </p>
            </div>
          </div>
          {redFlags.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {criticalCount > 0 && <Badge tone="red">{criticalCount} critical</Badge>}
              {highCount > 0 && <Badge tone="red">{highCount} high</Badge>}
              {mediumCount > 0 && <Badge tone="amber">{mediumCount} medium</Badge>}
              {redFlags.length - criticalCount - highCount - mediumCount > 0 && (
                <Badge tone="slate">{redFlags.length - criticalCount - highCount - mediumCount} low</Badge>
              )}
            </div>
          )}
        </div>

        {redFlags.length === 0 ? (
          <div className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" aria-hidden="true" />
              <div>
                <p className="text-[13px] font-extrabold text-navy-950">No material red flags detected</p>
                <p className="mt-1 text-[12px] leading-relaxed text-slate-600">
                  GST reconciliation (residual variance within 12% after the non-bank bridge), statutory cash compliance, DSCR, liquidity, leverage, conduct, documentation and filing compliance all pass the underwriting gates. Keep them in range: reconcile any residual GST–bank gap, keep DSCR above 1.50×, zero bounces, and filings paid on time.
                </p>
              </div>
            </div>
          </div>
        ) : (
          <div className="mt-4 grid gap-3 lg:grid-cols-2">
            {redFlags.map((flag, index) => {
              const badge = severityBadge(flag.severity);
              const borderClass =
                flag.severity === 'critical'
                  ? 'border-l-red-600'
                  : flag.severity === 'high'
                    ? 'border-l-red-400'
                    : flag.severity === 'medium'
                      ? 'border-l-amber-400'
                      : 'border-l-slate-300';
              return (
                <article
                  key={flag.id}
                  className={cn('flex flex-col rounded-2xl border border-slate-200 border-l-4 bg-white p-4 shadow-sm', borderClass)}
                >
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-[12.5px] font-extrabold leading-snug text-navy-950">
                      <span className="mr-1.5 text-slate-400">{String(index + 1).padStart(2, '0')}.</span>
                      {flag.title}
                    </p>
                    <Badge tone={badge.tone} className="shrink-0">
                      {badge.label}
                    </Badge>
                  </div>
                  <p className="mt-2 text-[11.5px] leading-relaxed text-slate-600">{flag.detail}</p>
                  <div className="mt-3 rounded-xl bg-slate-50 px-3 py-2.5">
                    <p className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-slate-400">How to fix</p>
                    <p className="mt-1 text-[11.5px] font-medium leading-relaxed text-navy-950">{flag.fix}</p>
                  </div>
                  <p className="mt-2.5 flex items-start gap-1.5 text-[11px] font-bold text-emerald-700">
                    <Zap className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    {flag.impact}
                  </p>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Matched offers */}
      <section>
        <div className="mb-3 flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h3 className="text-[15px] font-extrabold tracking-tight text-navy-950">Matched Bank &amp; NBFC Offers</h3>
            <p className="mt-0.5 text-[12px] font-medium text-slate-500">
              Ranked by estimated approval probability for {profile.shortName} — indicative matches, not sanctions.
            </p>
          </div>
          <p className="text-[10.5px] font-semibold text-slate-400">Interest rates &amp; fees are indicative bands</p>
        </div>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {offers.map((offer) => {
            const lender = getLender(offer.lenderId);
            const access = getLenderAccess(profile, offer.lenderId, now);
            const Icon = OFFER_ICONS[offer.exposureProduct];
            const best = offer.matchLabel === 'Best Match';
            const matchTone: BadgeTone =
              offer.matchLabel === 'Best Match' || offer.matchLabel === 'Strong Match'
                ? 'emerald'
                : offer.matchLabel === 'Moderate Match'
                  ? 'amber'
                  : 'slate';
            const probTone = offer.approvalProbability >= 80 ? 'emerald' : offer.approvalProbability >= 58 ? 'amber' : 'red';
            return (
              <article
                key={offer.id}
                className={cn(
                  'card flex flex-col p-5 transition duration-200 hover:-translate-y-0.5 hover:shadow-lift',
                  best && 'border-emerald-300 ring-1 ring-emerald-200',
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[10px] font-extrabold"
                      style={{ backgroundColor: lender.bg, color: lender.color }}
                    >
                      {offer.lenderShort}
                    </span>
                    <div>
                      <p className="text-[13px] font-extrabold leading-tight text-navy-950">{offer.lenderName}</p>
                      <p className="mt-0.5 text-[10.5px] font-semibold text-slate-500">
                        {offer.lenderCategory} · {offer.productType}
                      </p>
                    </div>
                  </div>
                  <Badge tone={matchTone} className="shrink-0">
                    {offer.matchLabel}
                  </Badge>
                </div>

                <p className="mt-3 flex items-start gap-2 text-[12.5px] font-extrabold leading-snug text-navy-950">
                  <Icon className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                  {offer.productName}
                </p>

                <div className="mt-4 grid grid-cols-2 gap-2.5">
                  <div className="rounded-xl bg-slate-50 px-3 py-2.5">
                    <p className="text-[9.5px] font-extrabold uppercase tracking-[0.1em] text-slate-400">Interest band</p>
                    <p className="mt-1 font-mono text-[13px] font-extrabold text-navy-950">
                      {formatNumberIN(offer.rateMin, 2)}–{formatNumberIN(offer.rateMax, 2)}%
                    </p>
                    <p className="text-[10px] font-medium text-slate-400">p.a.</p>
                  </div>
                  <div className="rounded-xl bg-slate-50 px-3 py-2.5">
                    <p className="text-[9.5px] font-extrabold uppercase tracking-[0.1em] text-slate-400">Max limit</p>
                    <p className="mt-1 text-[15px] font-extrabold text-navy-950">
                      {offer.maxLimit > 0 ? formatLakhs(offer.maxLimit) : '—'}
                    </p>
                    <p className="truncate text-[10px] font-medium text-slate-400" title={offer.limitBasis}>
                      {offer.limitBasis}
                    </p>
                  </div>
                </div>

                <div className="mt-3.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="text-[11px] font-bold text-slate-600">Estimated approval odds</p>
                    <p
                      className={cn(
                        'text-[15px] font-extrabold',
                        offer.approvalProbability >= 80 ? 'text-emerald-700' : offer.approvalProbability >= 58 ? 'text-amber-700' : 'text-red-700',
                      )}
                    >
                      ~{offer.approvalProbability}%
                    </p>
                  </div>
                  <div className="mt-1.5">
                    <ProgressBar value={offer.approvalProbability} tone={probTone} height="h-2" label={`${offer.lenderName} approval probability`} />
                  </div>
                </div>

                <dl className="mt-3.5 space-y-1 text-[11px]">
                  <div className="flex justify-between gap-2">
                    <dt className="font-medium text-slate-500">Tenure</dt>
                    <dd className="text-right font-bold text-navy-950">{offer.tenure}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="font-medium text-slate-500">Processing fee</dt>
                    <dd className="text-right font-bold text-navy-950">{offer.processingFee}</dd>
                  </div>
                </dl>

                <ul className="mt-3.5 flex-1 space-y-1.5 border-t border-slate-100 pt-3">
                  {offer.keyConditions.map((condition) => (
                    <li key={condition} className="flex items-start gap-1.5 text-[11px] leading-snug text-slate-600">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-300" aria-hidden="true" />
                      <span>{condition}</span>
                    </li>
                  ))}
                </ul>

                <div className="mt-4 flex gap-2">
                  {access.hasAccess ? (
                    <>
                      <span className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11.5px] font-extrabold text-emerald-800">
                        <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                        Consent active
                      </span>
                      <Button variant="secondary" size="sm" onClick={() => openConsentComposer(offer.lenderId)} title="Create a new consent grant">
                        New consent
                      </Button>
                    </>
                  ) : (
                    <Button variant="primary" size="sm" className="w-full" onClick={() => openConsentComposer(offer.lenderId)}>
                      <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                      Create consent grant
                    </Button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* CMA & Working Capital — Nayak Committee & Tandon MPBF */}
      <CmaPanel />

      {/* AI Credit Analyst */}
      <section className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="card flex min-w-0 flex-col overflow-hidden xl:col-span-8">
          <div className="flex flex-col gap-3 border-b border-slate-100 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-navy-800 to-navy-950 text-white shadow-sm">
                <Bot className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <h3 className="text-[15px] font-extrabold tracking-tight text-navy-950">Ask AI Credit Analyst</h3>
                <p className="mt-0.5 text-[11.5px] font-medium text-slate-500">
                  Grounded in {profile.shortName}&apos;s live vault, AA cashflow and compliance data
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {engineLive ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-[10.5px] font-extrabold text-emerald-700 ring-1 ring-inset ring-emerald-600/15">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  Fireworks Nexus Live (auto) · {settings.fireworksApiKey ? 'saved key' : 'sme.bom.ae proxy'}
                </span>
              ) : (
                <>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-navy-50 px-2.5 py-1 text-[10.5px] font-extrabold text-navy-800 ring-1 ring-inset ring-navy-600/10">
                    <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
                    Local Underwriting Engine
                  </span>
                  <button
                    type="button"
                    onClick={openSettings}
                    className="text-[11px] font-bold text-navy-700 underline decoration-navy-300 underline-offset-2 transition hover:text-navy-950"
                  >
                    Add Fireworks key
                  </button>
                </>
              )}
            </div>
          </div>

          <div ref={scrollRef} className="max-h-[520px] min-h-[380px] flex-1 space-y-4 overflow-y-auto bg-slate-50/50 px-4 py-5 sm:px-5">
            {messages.map((message) =>
              message.role === 'user' ? (
                <div key={message.id} className="flex justify-end">
                  <div className="max-w-[88%] rounded-2xl rounded-br-md bg-navy-900 px-4 py-2.5 text-[12.5px] font-semibold leading-relaxed text-white shadow-sm">
                    {message.content}
                  </div>
                </div>
              ) : (
                <div key={message.id} className="flex items-start gap-2.5 sm:gap-3">
                  <span
                    className={cn(
                      'mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl shadow-sm',
                      message.engine === 'fireworks'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-white text-navy-800 ring-1 ring-slate-200',
                    )}
                  >
                    {message.engine === 'fireworks' ? (
                      <Zap className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Sparkles className="h-4 w-4" aria-hidden="true" />
                    )}
                  </span>
                  <div className="min-w-0 max-w-[92%]">
                    <div className="mb-1.5 flex flex-wrap items-center gap-2">
                      <span
                        className={cn(
                          'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-extrabold ring-1 ring-inset',
                          message.engine === 'fireworks'
                            ? 'bg-emerald-50 text-emerald-700 ring-emerald-600/15'
                            : 'bg-white text-slate-600 ring-slate-200',
                        )}
                      >
                        {message.engine === 'fireworks' ? (
                          <Zap className="h-3 w-3" aria-hidden="true" />
                        ) : (
                          <Cpu className="h-3 w-3" aria-hidden="true" />
                        )}
                        {message.engineLabel ?? LOCAL_ENGINE_LABEL}
                      </span>
                      <span className="text-[10px] font-medium text-slate-400">
                        {new Intl.DateTimeFormat('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true }).format(
                          new Date(message.createdAt),
                        )}
                      </span>
                    </div>
                    {message.fallbackNote && (
                      <div className="mb-2 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-semibold leading-relaxed text-amber-900">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>
                          Fireworks Nexus call failed — automatically fell back to the Local Underwriting Engine. {message.fallbackNote}
                        </span>
                      </div>
                    )}
                    <div className="rounded-2xl rounded-tl-md border border-slate-200 bg-white px-4 py-3.5 shadow-sm">
                      <MarkdownText content={message.content} />
                    </div>
                  </div>
                </div>
              ),
            )}
            {loading && (
              <div className="flex items-start gap-3">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white text-navy-800 ring-1 ring-slate-200">
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="inline-flex items-center gap-2 rounded-2xl rounded-tl-md border border-slate-200 bg-white px-4 py-3 text-[12px] font-semibold text-slate-500 shadow-sm">
                  <Loader2 className="h-4 w-4 animate-spin text-emerald-600" aria-hidden="true" />
                  Analysing {profile.shortName}&apos;s live figures…
                </div>
              </div>
            )}
          </div>

          <div className="border-t border-slate-100 bg-white px-4 py-4 sm:px-5">
            <div className="mb-3 flex flex-wrap gap-1.5">
              {SUGGESTED_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  disabled={loading}
                  onClick={() => void sendMessage(prompt)}
                  className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-left text-[11px] font-semibold text-slate-600 transition hover:border-navy-300 hover:bg-navy-50 hover:text-navy-900 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {prompt}
                </button>
              ))}
            </div>
            <form onSubmit={handleSubmit} className="flex items-center gap-2">
              <label htmlFor="analyst-question" className="sr-only">
                Ask the AI Credit Analyst
              </label>
              <input
                id="analyst-question"
                type="text"
                value={input}
                onChange={(event) => setInput(event.target.value)}
                placeholder="Ask about eligibility, score, red flags, lenders, GST variance, tax…"
                autoComplete="off"
                disabled={loading}
                className="field h-11 flex-1 py-2.5 text-[12.5px] disabled:bg-slate-50"
              />
              <Button type="submit" variant="emerald" className="h-11 shrink-0 px-4" disabled={loading || !input.trim()}>
                {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Send className="h-4 w-4" aria-hidden="true" />}
                <span className="hidden sm:inline">Send</span>
              </Button>
            </form>
            <p className="mt-2 text-[10.5px] leading-relaxed text-slate-400">
              {engineLive
                ? `Live mode via ${settings.fireworksApiKey ? 'your saved Fireworks key' : 'the sme.bom.ae /api/analyze proxy'}: questions and the computed snapshot are sent to Fireworks Nexus (model: auto). If the call fails, the Local Underwriting Engine answers automatically.`
                : 'Local mode: answers are generated by a deterministic underwriting engine from your live figures. Add a Fireworks API key in Settings, or deploy on Vercel with FIREWORKS_API_KEY, for live Nexus inference.'}
            </p>
          </div>
        </div>

        {/* Context sidebar */}
        <aside className="flex flex-col gap-4 xl:col-span-4">
          <div className="card p-5">
            <h3 className="text-[14px] font-extrabold tracking-tight text-navy-950">Live underwriting context</h3>
            <p className="mt-0.5 text-[11.5px] font-medium text-slate-500">Every answer is grounded in these figures</p>
            <dl className="mt-3.5 space-y-2">
              {[
                ['Readiness score', `${score.total}/100 · ${score.band}`],
                ['Eligible exposure', formatLakhs(exposure.total)],
                ['Bank credits (12M)', formatLakhs(metrics.annualBankCredits)],
                ['GSTR-3B turnover', formatLakhs(metrics.gstTurnover)],
                ['Raw GST–bank gap', `${formatLakhs(metrics.rawGstBankGapLakhs)} (${formatPct(metrics.rawGstBankVariancePct)})`],
                ['Explained non-bank bridge', formatLakhs(metrics.explainedBridgeLakhs)],
                ['Residual unexplained variance', `${formatPct(metrics.residualUnexplainedPct)}${metrics.gstBankVarianceFlag ? ' · true mismatch' : ' · reconciled'}`],
                ['Cash Book attestation', metrics.caAttestedCashBook ? `CA-attested · ${formatNumberIN(100 - metrics.lenderHaircutPct, 0)}% weight` : 'Not attested · 0% weight'],
                ['Cash compliance', metrics.cashComplianceFlagCount > 0 ? `${metrics.cashComplianceFlagCount} breach(es) · ₹${formatNumberIN(metrics.cashCompliancePenaltyExposureRupees, 0)}` : 'Clear'],
                ['DSCR', metrics.dscr >= 90 ? 'Nil debt' : `${formatRatioPlain(metrics.dscr)}`],
                ['Current ratio', metrics.currentRatio >= 90 ? 'Nil CL' : `${formatRatioPlain(metrics.currentRatio)}`],
                ['Debt-to-equity', metrics.debtToEquity >= 90 ? 'Negative NW' : `${formatRatioPlain(metrics.debtToEquity)}`],
                ['Discipline score', `${metrics.disciplineScore}/100`],
                ['Red flags', `${redFlags.length} (${criticalCount} critical, ${highCount} high)`],
                ['Top match', `${offers[0]?.lenderName ?? '—'} · ~${offers[0]?.approvalProbability ?? 0}%`],
              ].map(([label, value]) => (
                <div key={label} className="flex items-baseline justify-between gap-3 border-b border-slate-100 pb-2 last:border-0 last:pb-0">
                  <dt className="text-[11.5px] font-medium text-slate-500">{label}</dt>
                  <dd className="text-right text-[11.5px] font-extrabold text-navy-950">{value}</dd>
                </div>
              ))}
            </dl>
          </div>

          <div className="card p-5">
            <h3 className="text-[14px] font-extrabold tracking-tight text-navy-950">How answers are generated</h3>
            <div className="mt-3 space-y-3">
              <div className="flex items-start gap-2.5">
                <span className={cn('mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg', engineLive ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-400')}>
                  <Zap className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-[12px] font-extrabold text-navy-950">Fireworks Nexus Live (model: auto)</p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
                    {settings.fireworksApiKey
                      ? 'Enabled with your saved browser key. Questions plus a compact snapshot of computed metrics are sent directly to Fireworks.'
                      : proxyAvailable
                        ? 'Enabled through the sme.bom.ae Vercel proxy (/api/analyze) using the server-side FIREWORKS_API_KEY — no key needed from you.'
                        : 'Add your own API key in Settings, or deploy on Vercel with FIREWORKS_API_KEY to enable live inference automatically.'}
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-navy-50 text-navy-800">
                  <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-[12px] font-extrabold text-navy-950">Local Underwriting Engine</p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
                    Deterministic fallback that reads your score, ratios, red flags, offers, filings and ITC gaps. Always available, no network required.
                  </p>
                </div>
              </div>
            </div>
            <div className="mt-3.5 rounded-xl bg-slate-50 px-3.5 py-3 text-[11px] leading-relaxed text-slate-500">
              Model outputs are decision support, not a sanction letter or tax opinion. Confirm tax positions with your CA.
            </div>
          </div>
        </aside>
      </section>
    </div>
  );
}

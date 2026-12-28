import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BadgeCheck,
  BadgeIndianRupee,
  CheckCircle2,
  Clock,
  Loader2,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { callAnalyzeProxy, callFireworks } from '../lib/fireworks';
import {
  buildForensicMessages,
  buildLocalForensicReview,
  runForensicXRay,
  simulateCreditTimeMachine,
  type ForensicFinding,
  type TimeMachineLevers,
} from '../lib/forensic';
import { formatDateTime, formatLakhs, formatNumberIN } from '../lib/format';
import { Badge, Button, MarkdownText, Toggle, cn } from '../components/ui';

const DEFAULT_LEVERS: TimeMachineLevers = {
  collectOverdueDebtorsLakhs: 0,
  caCashBookAttestation: false,
  govPattaVerification: false,
  clearPendingGstFilings: false,
  resolveCashComplianceFlags: false,
};

function FindingCard({ finding, tone }: { finding: ForensicFinding; tone: 'red' | 'amber' | 'emerald' }) {
  const toneClasses =
    tone === 'red'
      ? 'border-red-200 bg-red-50/60'
      : tone === 'amber'
        ? 'border-amber-200 bg-amber-50/60'
        : 'border-emerald-200 bg-emerald-50/50';
  const titleTone = tone === 'red' ? 'text-red-950' : tone === 'amber' ? 'text-amber-950' : 'text-emerald-950';
  return (
    <article className={cn('tech-corner-bracket relative rounded-none border p-3.5', toneClasses)}>
      <p className={cn('text-[12px] font-extrabold leading-snug', titleTone)}>{finding.title}</p>
      <p className="mt-1 text-[11px] leading-relaxed text-slate-600">{finding.detail}</p>
      <p className="mt-2 rounded-xl bg-white/75 px-2.5 py-2 text-[10.5px] leading-relaxed text-slate-600 ring-1 ring-inset ring-black/[0.04]">
        <strong className="font-extrabold text-navy-950">Fix:</strong> {finding.fix}
      </p>
    </article>
  );
}

export function ForensicXRayPage() {
  const { profile, analytics, now, settings } = useApp();
  const report = useMemo(() => runForensicXRay(profile, analytics, now), [profile, analytics, now]);
  const [levers, setLevers] = useState<TimeMachineLevers>(DEFAULT_LEVERS);
  const simulation = useMemo(
    () => simulateCreditTimeMachine(profile, analytics, now, levers),
    [profile, analytics, now, levers],
  );
  const [aiBusy, setAiBusy] = useState(false);
  const [aiReview, setAiReview] = useState<string | null>(null);
  const [aiEngine, setAiEngine] = useState<string | null>(null);

  const debtorsSliderMax = Math.max(
    10,
    Math.ceil((profile.stockStatement.eligibleReceivables || 0) + (profile.financials.debtorDays > 0 ? 10 : 5)),
  );

  const updateLever = <K extends keyof TimeMachineLevers>(key: K, value: TimeMachineLevers[K]) => {
    setLevers((prev) => ({ ...prev, [key]: value }));
  };

  const handleAiReview = async () => {
    setAiBusy(true);
    const messages = buildForensicMessages(profile, analytics, report);
    try {
      const result = await callAnalyzeProxy(messages, { maxTokens: 900, temperature: 0.2, timeoutMs: 40_000 });
      setAiReview(result.content);
      setAiEngine(`Fireworks Nexus AI via /api/analyze${result.model ? ` · ${result.model}` : ''}`);
    } catch (proxyError) {
      if (settings.fireworksApiKey.trim()) {
        try {
          const direct = await callFireworks(settings.fireworksApiKey, messages, { maxTokens: 900, temperature: 0.2, timeoutMs: 40_000 });
          setAiReview(direct.content);
          setAiEngine(`Fireworks Nexus AI via saved browser key${direct.model ? ` · ${direct.model}` : ''}`);
          setAiBusy(false);
          return;
        } catch {
          // fall through to local fallback
        }
      }
      const local = buildLocalForensicReview(report, profile, analytics);
      setAiReview(
        `${
          proxyError instanceof Error && /404|No server proxy|not available/i.test(proxyError.message)
            ? '_Live /api/analyze is unavailable on local vite dev — using the deterministic local forensic engine._\n\n'
            : '_Live /api/analyze was unreachable — using the deterministic local forensic engine._\n\n'
        }${local}`,
      );
      setAiEngine('Local deterministic forensic engine (graceful fallback)');
    } finally {
      setAiBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Hero */}
      <section className="tech-corner-bracket relative overflow-hidden rounded-none border border-emerald-400/25 bg-gradient-to-br from-[#1a0b2e] via-navy-950 to-navy-900 p-5 text-white shadow-lift sm:p-6">
        <div className="hero-grid pointer-events-none absolute inset-0 opacity-50" aria-hidden="true" />
        <div className="relative z-10 flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full border border-violet-300/25 bg-violet-400/10 px-3 py-1 text-[10px] font-extrabold uppercase tracking-[0.12em] text-violet-200">
              <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
              Forensic X-Ray &amp; 90-Day Credit Time-Machine
            </p>
            <h2 className="mt-3 text-[23px] font-extrabold leading-tight tracking-tight sm:text-[27px]">
              See every red flag privately — and fix it before banks ever look.
            </h2>
            <p className="mt-1.5 max-w-3xl text-[12.5px] leading-relaxed text-navy-100/90">
              This workspace is strictly SME-only and hidden from Bank / BRE accounts. Run bank-grade forensic checks on live locker data, then simulate a 90-day turnaround
              with what-if levers without changing anything that is saved.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 xl:shrink-0">
            <Badge tone="violet" className="!bg-white/10 !text-white !ring-white/15">
              <ShieldCheck className="h-3 w-3" aria-hidden="true" />
              Private · hidden from Banks
            </Badge>
            <Badge tone="amber" className="!bg-white/10 !text-white !ring-white/15">
              Simulation never overwrites vault data
            </Badge>
          </div>
        </div>
      </section>

      {/* Forensic X-Ray */}
      <section className="card tech-corner-bracket relative overflow-hidden border-emerald-500/25 shadow-[0_0_48px_-32px_rgba(0,255,157,0.6)]">
        <div className="flex flex-col gap-3 border-b border-slate-100 px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-50 text-violet-700">
              <ShieldAlert className="h-[18px] w-[18px]" aria-hidden="true" />
            </span>
            <div>
              <h3 className="text-[15px] font-extrabold tracking-tight text-navy-950">Forensic X-Ray — Deterministic Bank-Grade Checks</h3>
              <p className="mt-0.5 text-[11.5px] font-medium text-slate-500">
                Generated {formatDateTime(report.generatedAt)} from {profile.shortName}&apos;s live locker: bounces, GST–bank variance, statutory cash breaches, IRACP stock age,
                insurance / hypothecation clause, registry-verified collateral and CA UDINs.
              </p>
            </div>
          </div>
          <Button variant="primary" size="sm" onClick={() => void handleAiReview()} disabled={aiBusy} className="shrink-0 self-start lg:self-auto">
            {aiBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />}
            {aiBusy ? 'Running deep forensic review…' : 'Run Deep AI Forensic Review'}
          </Button>
        </div>

        <div className="space-y-4 p-4 sm:p-5">
          <div className="grid grid-cols-3 gap-3">
            {[
              { label: 'Critical', value: report.counts.critical, icon: ShieldAlert, tone: 'border-red-200 bg-red-50/70 text-red-800' },
              { label: 'Watchlist', value: report.counts.watchlist, icon: AlertTriangle, tone: 'border-amber-200 bg-amber-50/70 text-amber-800' },
              { label: 'Clean', value: report.counts.clean, icon: BadgeCheck, tone: 'border-emerald-200 bg-emerald-50/70 text-emerald-800' },
            ].map((stat) => {
              const Icon = stat.icon;
              return (
                <div key={stat.label} className={cn('tech-corner-bracket relative flex items-center gap-3 rounded-none border px-3.5 py-3', stat.tone)}>
                  <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                  <div>
                    <p className="text-[9.5px] font-extrabold uppercase tracking-[0.1em] opacity-80">{stat.label}</p>
                    <p className="text-[22px] font-extrabold leading-none">{stat.value}</p>
                  </div>
                </div>
              );
            })}
          </div>

          {aiReview && (
            <div className="rounded-2xl border border-violet-200 bg-violet-50/40 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-[0.1em] text-violet-800">
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  Deep AI Forensic Review
                </p>
                <Badge tone={aiEngine?.startsWith('Fireworks') ? 'emerald' : 'amber'} dot>
                  {aiEngine ?? 'Forensic engine'}
                </Badge>
              </div>
              <div className="mt-2 text-[12px] leading-relaxed text-slate-700">
                <MarkdownText content={aiReview} />
              </div>
            </div>
          )}

          <div className="grid gap-4 xl:grid-cols-3">
            <div>
              <p className="mb-2 flex items-center gap-1.5 text-[10.5px] font-extrabold uppercase tracking-[0.11em] text-red-700">
                <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                Critical — fix before bank consent ({report.critical.length})
              </p>
              <div className="space-y-2.5">
                {report.critical.length === 0 ? (
                  <p className="rounded-2xl border border-emerald-200 bg-emerald-50/60 px-3.5 py-3 text-[11.5px] font-semibold text-emerald-900">
                    No critical forensic issues detected. Review the watchlist below.
                  </p>
                ) : (
                  report.critical.map((finding) => <FindingCard key={finding.id} finding={finding} tone="red" />)
                )}
              </div>
            </div>
            <div>
              <p className="mb-2 flex items-center gap-1.5 text-[10.5px] font-extrabold uppercase tracking-[0.11em] text-amber-700">
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                Watchlist ({report.watchlist.length})
              </p>
              <div className="space-y-2.5">
                {report.watchlist.length === 0 ? (
                  <p className="rounded-2xl border border-slate-200 bg-slate-50/70 px-3.5 py-3 text-[11.5px] font-medium text-slate-500">
                    Nothing on the watchlist right now.
                  </p>
                ) : (
                  report.watchlist.map((finding) => <FindingCard key={finding.id} finding={finding} tone="amber" />)
                )}
              </div>
            </div>
            <div>
              <p className="mb-2 flex items-center gap-1.5 text-[10.5px] font-extrabold uppercase tracking-[0.11em] text-emerald-700">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                Clean ({report.clean.length})
              </p>
              <div className="space-y-2.5">
                {report.clean.map((finding) => (
                  <FindingCard key={finding.id} finding={finding} tone="emerald" />
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 90-Day Credit Time-Machine */}
      <section className="card tech-corner-bracket relative overflow-hidden border-cyan-500/25 shadow-[0_0_48px_-32px_rgba(0,240,255,0.6)]">
        <div className="flex flex-col gap-3 border-b border-slate-100 bg-gradient-to-r from-slate-50 via-white to-emerald-50/40 px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-navy-900 text-emerald-300">
              <Clock className="h-[18px] w-[18px]" aria-hidden="true" />
            </span>
            <div>
              <h3 className="text-[15px] font-extrabold tracking-tight text-navy-950">90-Day Credit Time-Machine — Interactive Eligibility Simulator</h3>
              <p className="mt-0.5 text-[11.5px] font-medium text-slate-500">
                Move the levers to preview how fixing credit issues changes readiness, eligible working capital limit and estimated interest cost. Nothing is saved or overwritten.
              </p>
            </div>
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setLevers(DEFAULT_LEVERS)}
            disabled={
              levers.collectOverdueDebtorsLakhs === 0 &&
              !levers.caCashBookAttestation &&
              !levers.govPattaVerification &&
              !levers.clearPendingGstFilings &&
              !levers.resolveCashComplianceFlags
            }
            className="shrink-0 self-start lg:self-auto"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Reset simulation
          </Button>
        </div>

        <div className="grid gap-5 p-4 sm:p-5 xl:grid-cols-12">
          <div className="space-y-3 xl:col-span-5">
            <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <p className="flex items-center gap-1.5 text-[11.5px] font-extrabold text-navy-950">
                  <SlidersHorizontal className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                  Collect Overdue Debtors (₹ Lakhs)
                </p>
                <span className="font-mono text-[12px] font-extrabold text-emerald-700">{formatLakhs(levers.collectOverdueDebtorsLakhs)}</span>
              </div>
              <input
                type="range"
                min={0}
                max={debtorsSliderMax}
                step={0.5}
                value={levers.collectOverdueDebtorsLakhs}
                onChange={(event) => updateLever('collectOverdueDebtorsLakhs', Number(event.target.value))}
                aria-label="Collect overdue debtors in lakhs"
                className="mt-2.5 w-full accent-emerald-600"
              />
              <p className="mt-1 text-[10px] leading-relaxed text-slate-500">
                0 to {debtorsSliderMax} L · adds collected cash to bank credits, lifts MAB and reduces debtor days.
              </p>
            </div>

            {(
              [
                {
                  key: 'caCashBookAttestation' as const,
                  label: 'Get CA Cash Book Attestation',
                  hint: 'Accepts Cash Book turnover at (100 − lender haircut)% weight and removes the unaccepted-cash score penalty.',
                },
                {
                  key: 'govPattaVerification' as const,
                  label: 'Get Gov Patta Verification',
                  hint: 'Marks offline collateral as registry-verified and adds a collateral-confidence score uplift.',
                },
                {
                  key: 'clearPendingGstFilings' as const,
                  label: 'Clear Pending GST Filings',
                  hint: 'Marks tracked unpaid GST / tax filings as paid, removing overdue-filing penalties.',
                },
                {
                  key: 'resolveCashComplianceFlags' as const,
                  label: 'Resolve Cash Compliance Flags',
                  hint: 'Clears statutory cash breach flags (Sec 186 / 36(4) / 185 / 188) and the compliance score penalty.',
                },
              ]
            ).map((lever) => (
              <div key={lever.key} className="flex items-start justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-3.5 py-3">
                <div className="min-w-0">
                  <p className="text-[11.5px] font-extrabold text-navy-950">{lever.label}</p>
                  <p className="mt-0.5 text-[10px] leading-relaxed text-slate-500">{lever.hint}</p>
                </div>
                <Toggle
                  checked={levers[lever.key]}
                  onChange={(next) => updateLever(lever.key, next)}
                  label={lever.label}
                  size="sm"
                />
              </div>
            ))}
          </div>

          <div className="space-y-3 xl:col-span-7">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4">
                <p className="flex items-center gap-1.5 text-[9.5px] font-extrabold uppercase tracking-[0.1em] text-emerald-700">
                  <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
                  Projected Readiness Score
                </p>
                <p className="mt-1.5 text-[26px] font-extrabold leading-none tracking-tight text-navy-950">
                  {simulation.projectedScore}
                  <span className="text-[12px] font-bold text-slate-400">/100</span>
                </p>
                <p className="mt-1 text-[10.5px] font-semibold text-slate-500">
                  Baseline {simulation.baselineScore}/100 ·{' '}
                  <span className={simulation.scoreDelta > 0 ? 'text-emerald-700' : 'text-slate-500'}>
                    {simulation.scoreDelta >= 0 ? '+' : ''}
                    {simulation.scoreDelta} pts
                  </span>
                </p>
              </div>

              <div className="rounded-2xl border border-sky-200 bg-sky-50/60 p-4">
                <p className="flex items-center gap-1.5 text-[9.5px] font-extrabold uppercase tracking-[0.1em] text-sky-700">
                  <BadgeIndianRupee className="h-3.5 w-3.5" aria-hidden="true" />
                  Projected Eligible WC Limit
                </p>
                <p className="mt-1.5 text-[24px] font-extrabold leading-none tracking-tight text-navy-950">
                  {formatLakhs(simulation.projectedLimitLakhs)}
                </p>
                <p className="mt-1 text-[10.5px] font-semibold text-slate-500">
                  Baseline {formatLakhs(simulation.baselineLimitLakhs)} ·{' '}
                  <span className={simulation.limitDeltaLakhs > 0 ? 'text-emerald-700' : 'text-slate-500'}>
                    {simulation.limitDeltaLakhs >= 0 ? '+' : ''}
                    {formatLakhs(simulation.limitDeltaLakhs)}
                  </span>
                </p>
              </div>

              <div className="rounded-2xl border border-violet-200 bg-violet-50/60 p-4">
                <p className="flex items-center gap-1.5 text-[9.5px] font-extrabold uppercase tracking-[0.1em] text-violet-700">
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  Est. Interest Rate Savings
                </p>
                <p className="mt-1.5 text-[24px] font-extrabold leading-none tracking-tight text-navy-950">
                  {simulation.rateSavingsBps} <span className="text-[12px] font-bold text-slate-400">bps</span>
                </p>
                <p className="mt-1 text-[10.5px] font-semibold text-slate-500">
                  ≈ ₹{formatNumberIN(simulation.annualInterestSavingsRupees, 0)} / year on projected limit
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4">
              <p className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-slate-500">How the simulation moves the numbers</p>
              <ul className="mt-2 space-y-1.5">
                {simulation.notes.map((note) => (
                  <li key={note} className="flex items-start gap-2 text-[11px] leading-relaxed text-slate-600">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                    <span>{note}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-3 border-t border-slate-200 pt-2.5 text-[10px] leading-relaxed text-slate-400">
                Eligible WC limit is risk-adjusted from the lower of the Nayak Committee limit, Tandon / MPBF Method II and stock / DP drawing power, scaled by the readiness
                score. Interest savings are illustrative (score improvement × 4 bps + limit uplift, capped at 150 bps) and must be confirmed with lenders.
              </p>
            </div>
          </div>
        </div>
      </section>

      <p className="text-[11px] leading-relaxed text-slate-400">
        Privacy note: the Forensic X-Ray and Time-Machine are visible only to the SME Owner role and never included in Bank / BRE consent views. The Deep AI Forensic Review
        calls <span className="font-mono">/api/analyze</span> (Fireworks Nexus) when available and falls back to the deterministic local forensic engine. Simulated figures are
        decision-support estimates, not a sanction or guarantee.
      </p>
    </div>
  );
}

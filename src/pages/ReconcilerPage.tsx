import { useEffect, useMemo, useRef, useState, type ComponentType } from 'react';
import {
  Activity,
  AlertTriangle,
  BadgeCheck,
  Building2,
  Camera,
  CheckCircle2,
  Clock,
  Eye,
  FileText,
  Landmark,
  Link2,
  PiggyBank,
  Plus,
  RefreshCw,
  Scale,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Upload,
  Wallet,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { AVAILABLE_AA_ACCOUNTS } from '../data/catalog';
import {
  CASH_BRIDGE_BUCKET_DEFINITIONS,
  CASH_ENTRY_TYPE_DEFINITIONS,
  CASH_RULE_SHORT_LABEL,
  MAX_LENDER_HAIRCUT_PCT,
  MIN_LENDER_HAIRCUT_PCT,
  RESIDUAL_MISMATCH_THRESHOLD_PCT,
  evaluateCashBridge,
  getCashEntryTypeDefinition,
} from '../lib/cashBridge';
import { sha256Hex } from '../lib/crypto';
import { openSignedDocument } from '../lib/supabaseStore';
import {
  formatDate,
  formatDateTime,
  formatFileSize,
  formatLakhs,
  formatNumberIN,
  formatPct,
  formatRatioPlain,
  getTrailingMonthLabels,
  relativeTime,
  round2,
} from '../lib/format';
import type { CashBridgeBuckets, CashEntryType } from '../types';
import { AAConnectModal } from '../components/AAConnectModal';
import { BankStatementUploadPanel } from '../components/BankStatementUploadPanel';
import { CashflowChart } from '../components/CashflowChart';
import { SpeakToVaultBar } from '../components/SpeakToVault';
import { FinancialEditorModal } from '../components/FinancialEditorModal';
import { IfscVerifier } from '../components/IfscVerifier';
import { ImportDataModal } from '../components/ImportDataModal';
import { Badge, Button, CopyButton, InfoHint, ProgressBar, cn, type BadgeTone } from '../components/ui';

interface MetricCard {
  id: string;
  label: string;
  value: string;
  status: string;
  tone: BadgeTone;
  barTone: 'emerald' | 'navy' | 'amber' | 'red';
  barValue: number;
  subtext: string;
  hint: string;
  icon: ComponentType<{ className?: string }>;
  iconClass: string;
}

export function ReconcilerPage() {
  const {
    profile,
    analytics,
    now,
    syncAA,
    updateCashBridge,
    saveCashBookFile,
    addCashComplianceEntry,
    removeCashComplianceEntry,
    toast,
  } = useApp();
  const [aaOpen, setAaOpen] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const { metrics } = analytics;
  const fin = profile.financials;
  const allAccounts = useMemo(() => {
    const mapped = AVAILABLE_AA_ACCOUNTS[profile.id];
    if (mapped && mapped.length > 0) return mapped;
    const primary = profile.bankAccounts[0];
    if (!primary) return [];
    return [
      primary,
      {
        id: `${profile.id}-od-aa`,
        bankName: primary.bankName,
        accountType: 'OD A/C',
        maskedNumber: '•••• 7734',
        ifsc: primary.ifsc || 'HDFC0000240',
      },
    ];
  }, [profile.id, profile.bankAccounts]);
  const unlinkedCount = allAccounts.length - profile.bankAccounts.length;
  const monthLabels = getTrailingMonthLabels(now);

  const bridge = useMemo(() => evaluateCashBridge(profile), [profile]);
  const cashFileInputRef = useRef<HTMLInputElement | null>(null);
  const cashCameraInputRef = useRef<HTMLInputElement | null>(null);
  const [bucketDrafts, setBucketDrafts] = useState<Record<keyof CashBridgeBuckets, string>>(() => ({
    cashBookSales: String(profile.cashBridge.buckets.cashBookSales),
    creditSales: String(profile.cashBridge.buckets.creditSales),
    unlinkedBank: String(profile.cashBridge.buckets.unlinkedBank),
    contraOffsets: String(profile.cashBridge.buckets.contraOffsets),
  }));
  const [cashFileBusy, setCashFileBusy] = useState(false);
  const [cashFileError, setCashFileError] = useState<string | null>(null);
  const [entryType, setEntryType] = useState<CashEntryType>('cash_receipt');
  const [entryDate, setEntryDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [entryParty, setEntryParty] = useState('');
  const [entryAmount, setEntryAmount] = useState('');
  const [entryNote, setEntryNote] = useState('');
  const [entryBusy, setEntryBusy] = useState(false);
  const [entryError, setEntryError] = useState<string | null>(null);
  const [removingEntryId, setRemovingEntryId] = useState<string | null>(null);

  useEffect(() => {
    setBucketDrafts({
      cashBookSales: String(profile.cashBridge.buckets.cashBookSales),
      creditSales: String(profile.cashBridge.buckets.creditSales),
      unlinkedBank: String(profile.cashBridge.buckets.unlinkedBank),
      contraOffsets: String(profile.cashBridge.buckets.contraOffsets),
    });
    setCashFileError(null);
    setCashFileBusy(false);
    setEntryError(null);
    setEntryBusy(false);
    setRemovingEntryId(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile.id]);

  // Keep bucket inputs in sync when buckets change externally (e.g. Speak to Vault) without disturbing in-progress typing.
  useEffect(() => {
    setBucketDrafts((prev) => {
      const next = { ...prev };
      let changed = false;
      (Object.keys(next) as Array<keyof CashBridgeBuckets>).forEach((key) => {
        const typedNumber = Number(prev[key]);
        const target = profile.cashBridge.buckets[key];
        if (prev[key].trim() === '' || !Number.isFinite(typedNumber) || typedNumber !== target) {
          if (!(Number.isFinite(typedNumber) && typedNumber === target)) {
            next[key] = String(target);
            changed = true;
          }
        }
      });
      return changed ? next : prev;
    });
  }, [profile.cashBridge.buckets]);

  const handleBucketChange = (key: keyof CashBridgeBuckets, raw: string) => {
    setBucketDrafts((prev) => ({ ...prev, [key]: raw }));
    if (raw.trim() === '') {
      updateCashBridge(profile.id, { buckets: { [key]: 0 } });
      return;
    }
    const value = Number(raw);
    if (Number.isFinite(value) && value >= 0) {
      updateCashBridge(profile.id, { buckets: { [key]: value } });
    }
  };

  const normalizeBucketDraft = (key: keyof CashBridgeBuckets) => {
    setBucketDrafts((prev) => ({
      ...prev,
      [key]: String(profile.cashBridge.buckets[key]),
    }));
  };

  const handleHaircutChange = (raw: string) => {
    const value = Number(raw);
    if (!Number.isFinite(value)) return;
    updateCashBridge(profile.id, {
      lenderHaircutPct: Math.min(MAX_LENDER_HAIRCUT_PCT, Math.max(MIN_LENDER_HAIRCUT_PCT, value)),
    });
  };

  const handleCashBookFile = async (file: File) => {
    setCashFileError(null);
    const lower = file.name.toLowerCase();
    if (!/\.(csv|pdf|jpe?g|png|webp)$/.test(lower)) {
      setCashFileError('Upload the Cash Book / Ledger as CSV, PDF or a clear photo (JPG / PNG / WEBP).');
      return;
    }
    if (file.size === 0) {
      setCashFileError('The selected file is empty.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setCashFileError('Cash Book / Ledger file is larger than 10 MB.');
      return;
    }
    setCashFileBusy(true);
    try {
      const buffer = await file.arrayBuffer();
      const sha256 = await sha256Hex(buffer);
      const mimeType =
        file.type ||
        (lower.endsWith('.pdf')
          ? 'application/pdf'
          : lower.endsWith('.csv')
            ? 'text/csv'
            : lower.endsWith('.png')
              ? 'image/png'
              : lower.endsWith('.webp')
                ? 'image/webp'
                : 'image/jpeg');
      await saveCashBookFile(
        profile.id,
        {
          name: file.name,
          size: file.size,
          mimeType,
          sha256,
          uploadedAt: new Date().toISOString(),
        },
        file,
      );
    } catch (error) {
      setCashFileError(error instanceof Error ? error.message : 'Could not hash the Cash Book file.');
    } finally {
      setCashFileBusy(false);
      if (cashFileInputRef.current) cashFileInputRef.current.value = '';
      if (cashCameraInputRef.current) cashCameraInputRef.current.value = '';
    }
  };

  const applySampleEntry = (type: CashEntryType) => {
    const definition = getCashEntryTypeDefinition(type);
    setEntryType(type);
    setEntryDate(new Date().toISOString().slice(0, 10));
    setEntryParty(definition.sampleParty);
    setEntryAmount(String(definition.sampleAmountRupees));
    setEntryNote(definition.sampleNote);
    setEntryError(null);
  };

  const handleAddEntry = async () => {
    setEntryError(null);
    const amount = Number(entryAmount);
    if (!entryParty.trim()) {
      setEntryError('Enter the party / description for the cash entry.');
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      setEntryError('Enter a valid cash amount in ₹.');
      return;
    }
    if (!entryDate) {
      setEntryError('Select the entry date.');
      return;
    }
    setEntryBusy(true);
    try {
      await addCashComplianceEntry(profile.id, {
        type: entryType,
        date: entryDate,
        party: entryParty,
        amountRupees: amount,
        note: entryNote,
      });
      setEntryParty('');
      setEntryAmount('');
      setEntryNote('');
    } catch (error) {
      setEntryError(error instanceof Error ? error.message : 'Could not log the cash entry.');
    } finally {
      setEntryBusy(false);
    }
  };

  const handleRemoveEntry = async (entryId: string) => {
    setRemovingEntryId(entryId);
    try {
      await removeCashComplianceEntry(profile.id, entryId);
    } finally {
      setRemovingEntryId(null);
    }
  };

  const entryFlagsById = useMemo(() => {
    const map = new Map<string, typeof bridge.compliance.flags>();
    bridge.compliance.flags.forEach((flag) => {
      const existing = map.get(flag.entryId) ?? [];
      map.set(flag.entryId, [...existing, flag]);
    });
    return map;
  }, [bridge.compliance.flags]);

  const handleSync = async () => {
    setRefreshing(true);
    try {
      await syncAA();
    } finally {
      setRefreshing(false);
    }
  };

  const varianceStatus = (pct: number): { label: string; tone: BadgeTone } => {
    if (pct > 12) return { label: 'Above 12%', tone: 'red' };
    if (pct > 5) return { label: 'Watch', tone: 'amber' };
    return { label: 'Aligned', tone: 'emerald' };
  };

  const metricsCards: MetricCard[] = [
    {
      id: 'mab',
      label: 'Monthly Average Balance',
      value: formatLakhs(fin.mab),
      status:
        metrics.mabCoverage >= 2 ? 'Healthy buffer' : metrics.mabCoverage >= 1 ? 'Adequate buffer' : 'Thin buffer',
      tone: metrics.mabCoverage >= 2 ? 'emerald' : metrics.mabCoverage >= 1 ? 'amber' : 'red',
      barTone: metrics.mabCoverage >= 2 ? 'emerald' : metrics.mabCoverage >= 1 ? 'amber' : 'red',
      barValue: Math.min(100, (metrics.mabCoverage / 4) * 100),
      subtext:
        metrics.mabCoverage >= 90
          ? 'No existing or proposed monthly debt service.'
          : `Covers ${formatRatioPlain(metrics.mabCoverage)} of ${formatLakhs(metrics.monthlyDebtService)} monthly debt service.`,
      hint: 'Average daily balance across linked current / OD accounts. A 2× cover of monthly debt service is treated as healthy.',
      icon: PiggyBank,
      iconClass: 'bg-sky-50 text-sky-700',
    },
    {
      id: 'gst-variance',
      label: 'Residual GST vs Bank Variance',
      value: formatPct(metrics.gstBankVariancePct),
      status: metrics.gstBankVarianceFlag ? 'Above 12% residual threshold' : 'Bridge-reconciled',
      tone: metrics.gstBankVarianceFlag ? 'red' : 'emerald',
      barTone: metrics.gstBankVarianceFlag ? 'red' : 'emerald',
      barValue: Math.min(100, (metrics.gstBankVariancePct / 25) * 100),
      subtext: `Raw gap ${formatLakhs(metrics.rawGstBankGapLakhs)} (${formatPct(metrics.rawGstBankVariancePct)}) − explained bridge ${formatLakhs(metrics.explainedBridgeLakhs)} = residual ${formatLakhs(metrics.residualUnexplainedLakhs)}.`,
      hint: 'Residual unexplained variance after the Cash & Non-Bank Bridge ÷ GSTR-3B turnover. Genuine cash, credit-sales, unlinked-account and contra gaps are explained before flagging a true mismatch above 12%.',
      icon: Landmark,
      iconClass: metrics.gstBankVarianceFlag ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-700',
    },
    {
      id: 'dscr',
      label: 'Debt Service Coverage Ratio',
      value: metrics.dscr >= 90 ? 'Nil debt' : `${formatRatioPlain(metrics.dscr)}`,
      status: metrics.dscr >= 1.5 ? 'Comfortable' : metrics.dscr >= 1.1 ? 'Thin cover' : 'Weak cover',
      tone: metrics.dscr >= 1.5 ? 'emerald' : metrics.dscr >= 1.1 ? 'amber' : 'red',
      barTone: metrics.dscr >= 1.5 ? 'emerald' : metrics.dscr >= 1.1 ? 'amber' : 'red',
      barValue: Math.min(100, (Math.min(metrics.dscr, 99) / 2.5) * 100),
      subtext: `EBITDA ${formatLakhs(metrics.ebitda)} ÷ annual debt service ${formatLakhs(metrics.annualDebtService)}.`,
      hint: 'DSCR = EBITDA ÷ [(existing monthly EMI + proposed monthly EMI) × 12]. Comfort level is 1.50×.',
      icon: Activity,
      iconClass: 'bg-violet-50 text-violet-700',
    },
    {
      id: 'current-ratio',
      label: 'Current Ratio',
      value: metrics.currentRatio >= 90 ? 'Nil CL' : `${formatRatioPlain(metrics.currentRatio)}`,
      status: metrics.currentRatio >= 1.5 ? 'Strong' : metrics.currentRatio >= 1.2 ? 'Adequate' : 'Thin',
      tone: metrics.currentRatio >= 1.5 ? 'emerald' : metrics.currentRatio >= 1.2 ? 'amber' : 'red',
      barTone: metrics.currentRatio >= 1.5 ? 'emerald' : metrics.currentRatio >= 1.2 ? 'amber' : 'red',
      barValue: Math.min(100, (Math.min(metrics.currentRatio, 99) / 2.5) * 100),
      subtext: `Current assets ${formatLakhs(fin.currentAssets)} ÷ current liabilities ${formatLakhs(fin.currentLiabilities)}.`,
      hint: 'Current assets ÷ current liabilities. Most banks look for at least 1.33×; 1.50× is strong.',
      icon: Wallet,
      iconClass: 'bg-navy-50 text-navy-800',
    },
    {
      id: 'de',
      label: 'Debt-to-Equity Ratio',
      value: metrics.debtToEquity >= 90 ? 'Negative NW' : `${formatRatioPlain(metrics.debtToEquity)}`,
      status:
        metrics.debtToEquity <= 1
          ? 'Conservative'
          : metrics.debtToEquity <= 1.5
            ? 'Comfortable'
            : metrics.debtToEquity <= 2.5
              ? 'Elevated'
              : 'High leverage',
      tone:
        metrics.debtToEquity <= 1.5 ? 'emerald' : metrics.debtToEquity <= 2.5 ? 'amber' : 'red',
      barTone: metrics.debtToEquity <= 1.5 ? 'emerald' : metrics.debtToEquity <= 2.5 ? 'amber' : 'red',
      barValue: Math.min(100, (Math.min(metrics.debtToEquity, 99) / 3) * 100),
      subtext: `Total debt ${formatLakhs(fin.totalDebt)} ÷ tangible net worth ${formatLakhs(fin.netWorth)}.`,
      hint: 'Total interest-bearing debt ÷ tangible net worth. A ratio up to 1.5× is within the comfort zone.',
      icon: Scale,
      iconClass: 'bg-amber-50 text-amber-700',
    },
    {
      id: 'discipline',
      label: 'Cheque Bounce / EMI Discipline',
      value: `${metrics.disciplineScore}/100`,
      status:
        metrics.disciplineScore === 100
          ? 'Clean conduct'
          : metrics.disciplineScore >= 70
            ? 'Minor slips'
            : 'High risk',
      tone: metrics.disciplineScore === 100 ? 'emerald' : metrics.disciplineScore >= 70 ? 'amber' : 'red',
      barTone: metrics.disciplineScore === 100 ? 'emerald' : metrics.disciplineScore >= 70 ? 'amber' : 'red',
      barValue: metrics.disciplineScore,
      subtext: `${fin.chequeBounces} cheque bounce${fin.chequeBounces === 1 ? '' : 's'} · ${fin.emiDelays} EMI delay${fin.emiDelays === 1 ? '' : 's'} in the last 12 months.`,
      hint: 'Starts at 100 and deducts 15 points per cheque bounce and 8 points per late EMI payment over 12 months.',
      icon: ShieldCheck,
      iconClass:
        metrics.disciplineScore === 100 ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700',
    },
  ];

  const gstr1Status = varianceStatus(metrics.gstr1Vs3bPct);
  const bankStatus = varianceStatus(metrics.rawGstBankVariancePct);
  const bookVariancePct =
    metrics.gstTurnover > 0
      ? round2((Math.abs(metrics.balanceSheetRevenue - metrics.gstTurnover) / metrics.gstTurnover) * 100)
      : 0;
  const bookStatus = varianceStatus(bookVariancePct);

  return (
    <div className="space-y-5">
      {/* Intro + data controls */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="text-[18px] font-extrabold tracking-tight text-navy-950">Cash &amp; Non-Bank Reconciliation Bridge.</h2>
          <p className="mt-1 max-w-2xl text-[12.5px] leading-relaxed text-slate-500">
            Explain cash &amp; credit sales missing from bank statements — link accounts through a simulated Account Aggregator and compare 12 months of bank credits with GSTR-3B, GSTR-1 and book revenue. Every ratio below is computed live from your vault.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={() => setImportOpen(true)}>
            <Upload className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
            Import CSV / JSON
          </Button>
          <Button variant="secondary" size="sm" onClick={() => setEditorOpen(true)}>
            <SlidersHorizontal className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
            Edit financials
          </Button>
        </div>
      </div>

      <SpeakToVaultBar context="reconciler" />

      {/* AA connection card */}
      <section className="card p-5 sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex items-start gap-3.5">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-navy-800 to-navy-950 text-white shadow-sm">
              <Landmark className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-slate-400">
                  RBI Account Aggregator · Sahamati-style
                </p>
                <Badge tone="amber">Sandbox</Badge>
              </div>
              <h3 className="mt-1 text-[16px] font-extrabold tracking-tight text-navy-950">
                {profile.bankAccounts.length > 0 ? 'Finvu AA consent active' : 'No bank account linked yet'}
              </h3>
              <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] font-medium text-slate-500">
                <span>
                  {profile.bankAccounts.length} of {allAccounts.length} available account{allAccounts.length === 1 ? '' : 's'} linked
                </span>
                {profile.aaLastSyncedAt && (
                  <>
                    <span className="text-slate-300">·</span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                      Last synced {relativeTime(profile.aaLastSyncedAt, now)} ({formatDateTime(profile.aaLastSyncedAt)})
                    </span>
                  </>
                )}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => void handleSync()} disabled={refreshing || profile.bankAccounts.length === 0}>
              <RefreshCw className={cn('h-4 w-4 text-slate-500', refreshing && 'animate-spin')} aria-hidden="true" />
              {refreshing ? 'Refreshing…' : 'Refresh AA data'}
            </Button>
            <Button variant="primary" onClick={() => setAaOpen(true)}>
              <Link2 className="h-4 w-4" aria-hidden="true" />
              {unlinkedCount > 0 ? 'Link bank accounts' : 'View AA connection'}
            </Button>
          </div>
        </div>

        {profile.bankAccounts.length > 0 ? (
          <div className="mt-4 grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
            {profile.bankAccounts.map((account) => (
              <div key={account.id} className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-navy-800 shadow-sm ring-1 ring-slate-200">
                  <Building2 className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[12.5px] font-extrabold text-navy-950">
                    {account.bankName} · {account.accountType}
                  </p>
                  <p className="mt-0.5 truncate font-mono text-[10.5px] text-slate-500">
                    {account.maskedNumber} · IFSC {account.ifsc}
                  </p>
                </div>
                <Badge tone="emerald" dot className="shrink-0">
                  Linked
                </Badge>
              </div>
            ))}
            {unlinkedCount > 0 && (
              <button
                type="button"
                onClick={() => setAaOpen(true)}
                className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-white px-3.5 py-3 text-[12px] font-bold text-navy-700 transition hover:border-navy-400 hover:bg-navy-50/40"
              >
                <Link2 className="h-4 w-4" aria-hidden="true" />
                Link {unlinkedCount} more account{unlinkedCount === 1 ? '' : 's'} via OTP
              </button>
            )}
          </div>
        ) : (
          <div className="mt-4 rounded-xl border border-dashed border-slate-300 bg-slate-50/60 px-4 py-5 text-center">
            <p className="text-[12.5px] font-bold text-navy-950">Link a current / OD account to start reconciliation</p>
            <p className="mt-1 text-[11.5px] text-slate-500">Use the simulated AA OTP consent flow — no real bank connection is made.</p>
          </div>
        )}
      </section>

      {/* Real bank statement CSV parser */}
      <BankStatementUploadPanel />

      {/* Live IFSC bank details verification */}
      <IfscVerifier
        defaultIfsc={profile.bankAccounts[0]?.ifsc ?? 'HDFC0000240'}
        heading="Bank details — live IFSC verifier"
      />

      {/* Metrics */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {metricsCards.map((card) => {
          const Icon = card.icon;
          return (
            <section key={card.id} className="card flex flex-col p-5">
              <div className="flex items-start justify-between gap-3">
                <p className="flex items-center gap-1.5 text-[10.5px] font-extrabold uppercase tracking-[0.1em] text-slate-500">
                  {card.label}
                  <InfoHint text={card.hint} />
                </p>
                <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-xl', card.iconClass)}>
                  <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                </span>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2.5">
                <p className="text-[27px] font-extrabold leading-none tracking-tight text-navy-950">{card.value}</p>
                <Badge tone={card.tone} dot>
                  {card.status}
                </Badge>
              </div>
              <p className="mt-2.5 flex-1 text-[11.5px] font-medium leading-relaxed text-slate-500">{card.subtext}</p>
              <div className="mt-3.5">
                <ProgressBar value={card.barValue} tone={card.barTone} height="h-1.5" label={card.label} />
              </div>
            </section>
          );
        })}
      </div>

      {/* Cash & Non-Bank Reconciliation Bridge */}
      <section className="card overflow-hidden border-navy-200">
        <div className="flex flex-col gap-3 border-b border-slate-100 bg-gradient-to-r from-slate-50 via-white to-emerald-50/40 px-5 py-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
              <Wallet className="h-[18px] w-[18px]" aria-hidden="true" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-[15px] font-extrabold tracking-tight text-navy-950">
                  Cash &amp; Non-Bank Reconciliation Bridge
                </h3>
                <Badge tone={bridge.trueMismatchFlag ? 'red' : 'emerald'} dot>
                  {bridge.trueMismatchFlag
                    ? `Residual true mismatch · ${formatPct(bridge.residualUnexplainedPct)}`
                    : 'Bridge reconciled · no true mismatch'}
                </Badge>
              </div>
              <p className="mt-0.5 max-w-3xl text-[11.5px] leading-relaxed text-slate-500">
                Explain cash &amp; credit sales missing from bank statements — the gap between GSTR-3B / book turnover and AA-linked bank credits is split across four real MSME non-bank buckets. The residual unexplained variance — not the raw gap — drives true mismatch alerts.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={bridge.caAttested ? 'emerald' : 'amber'} dot>
              {bridge.caAttested ? 'CA-attested Cash Book' : 'Cash Book not CA-attested'}
            </Badge>
            <Badge tone="navy">Lender haircut {formatNumberIN(bridge.lenderHaircutPct, 0)}%</Badge>
            {bridge.compliance.flags.length > 0 && (
              <Badge tone="red" dot>
                {bridge.compliance.flags.length} cash compliance breach{bridge.compliance.flags.length === 1 ? '' : 'es'}
              </Badge>
            )}
          </div>
        </div>

        <div className="space-y-5 p-5">
          <div className="grid gap-5 xl:grid-cols-12">
            {/* Left: bridge summary + editable buckets */}
            <div className="space-y-4 xl:col-span-7">
              <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
                <div className="rounded-2xl border border-slate-200 bg-slate-50/70 px-3.5 py-3">
                  <p className="text-[9.5px] font-extrabold uppercase tracking-[0.1em] text-slate-400">Raw GST vs Bank Gap</p>
                  <p className="mt-1 text-[20px] font-extrabold leading-none tracking-tight text-navy-950">{formatLakhs(bridge.rawGapLakhs)}</p>
                  <p className="mt-1 text-[10px] font-semibold text-slate-500">
                    {formatPct(bridge.rawGapPct)} of GSTR-3B · bank {formatLakhs(bridge.annualBankCreditsLakhs)} vs GST {formatLakhs(bridge.gstTurnoverLakhs)}
                  </p>
                </div>
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 px-3.5 py-3">
                  <p className="text-[9.5px] font-extrabold uppercase tracking-[0.1em] text-emerald-700">Explained Non-Bank Bridge</p>
                  <p className="mt-1 text-[20px] font-extrabold leading-none tracking-tight text-emerald-900">{formatLakhs(bridge.explainedBridgeLakhs)}</p>
                  <p className="mt-1 text-[10px] font-semibold text-emerald-800/80">{formatPct(bridge.bridgeCoveragePct)} of raw gap explained</p>
                </div>
                <div className={cn('rounded-2xl border px-3.5 py-3', bridge.trueMismatchFlag ? 'border-red-200 bg-red-50/70' : 'border-slate-200 bg-slate-50/70')}>
                  <p className={cn('text-[9.5px] font-extrabold uppercase tracking-[0.1em]', bridge.trueMismatchFlag ? 'text-red-700' : 'text-slate-400')}>Residual Unexplained Variance</p>
                  <p className={cn('mt-1 text-[20px] font-extrabold leading-none tracking-tight', bridge.trueMismatchFlag ? 'text-red-900' : 'text-navy-950')}>{formatLakhs(bridge.residualUnexplainedLakhs)}</p>
                  <p className={cn('mt-1 text-[10px] font-semibold', bridge.trueMismatchFlag ? 'text-red-800/80' : 'text-slate-500')}>
                    {formatPct(bridge.residualUnexplainedPct)} · true mismatch above {RESIDUAL_MISMATCH_THRESHOLD_PCT}%
                  </p>
                </div>
                <div className="rounded-2xl border border-navy-100 bg-navy-50/50 px-3.5 py-3">
                  <p className="text-[9.5px] font-extrabold uppercase tracking-[0.1em] text-navy-600">Underwriting Turnover</p>
                  <p className="mt-1 text-[20px] font-extrabold leading-none tracking-tight text-navy-950">{formatLakhs(bridge.conservativeTurnoverLakhs)}</p>
                  <p className="mt-1 text-[10px] font-semibold text-slate-500">Score &amp; exposure recalculate live</p>
                </div>
              </div>

              {/* Waterfall */}
              <div className="rounded-2xl border border-slate-200 bg-white p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[11px] font-extrabold uppercase tracking-[0.1em] text-slate-500">Waterfall · GST / book turnover to AA bank credits</p>
                  <span className="text-[10px] font-semibold text-slate-400">₹ Lakhs · raw gap = |GSTR-3B − AA bank credits|</span>
                </div>
                <div className="mt-3 space-y-3">
                  <div>
                    <div className="mb-1 flex items-center justify-between text-[11px] font-bold text-slate-600">
                      <span>Raw GST vs Bank Gap</span>
                      <span className="font-mono text-navy-950">{formatLakhs(bridge.rawGapLakhs)}</span>
                    </div>
                    <div className="h-3 w-full overflow-hidden rounded-full bg-slate-100">
                      <div className="h-full rounded-full bg-slate-400" style={{ width: bridge.rawGapLakhs > 0 ? '100%' : '0%' }} />
                    </div>
                  </div>
                  <div>
                    <div className="mb-1 flex items-center justify-between text-[11px] font-bold text-slate-600">
                      <span>Explained Non-Bank Bridge</span>
                      <span className="font-mono text-emerald-800">{formatLakhs(bridge.explainedBridgeLakhs)}</span>
                    </div>
                    <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-100">
                      {bridge.explainedBridgeLakhs > 0 && (
                        <div
                          className="flex h-full overflow-hidden rounded-full"
                          style={{ width: `${Math.min(100, bridge.rawGapLakhs > 0 ? (bridge.explainedBridgeLakhs / bridge.rawGapLakhs) * 100 : 100)}%` }}
                        >
                          {CASH_BRIDGE_BUCKET_DEFINITIONS.map((definition) => {
                            const value = bridge.buckets[definition.key];
                            if (value <= 0) return null;
                            return (
                              <div
                                key={definition.key}
                                title={`${definition.shortLabel}: ${formatLakhs(value)}`}
                                style={{
                                  width: `${(value / bridge.explainedBridgeLakhs) * 100}%`,
                                  backgroundColor: definition.color,
                                }}
                                className="h-full"
                              />
                            );
                          })}
                        </div>
                      )}
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[10px] font-semibold text-slate-500">
                      {CASH_BRIDGE_BUCKET_DEFINITIONS.map((definition) => (
                        <span key={definition.key} className="inline-flex items-center gap-1.5">
                          <span className="h-2 w-2 rounded-full" style={{ backgroundColor: definition.color }} />
                          {definition.shortLabel} {formatLakhs(bridge.buckets[definition.key])}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div>
                    <div className="mb-1 flex items-center justify-between text-[11px] font-bold text-slate-600">
                      <span>Residual Unexplained Variance</span>
                      <span className={cn('font-mono', bridge.trueMismatchFlag ? 'text-red-700' : 'text-emerald-700')}>{formatLakhs(bridge.residualUnexplainedLakhs)}</span>
                    </div>
                    <div className="h-3 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={cn('h-full rounded-full', bridge.trueMismatchFlag ? 'bg-red-500' : 'bg-emerald-500')}
                        style={{ width: `${Math.min(100, bridge.rawGapLakhs > 0 ? (bridge.residualUnexplainedLakhs / bridge.rawGapLakhs) * 100 : 0)}%` }}
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Editable buckets */}
              <div className="grid gap-3 sm:grid-cols-2">
                {CASH_BRIDGE_BUCKET_DEFINITIONS.map((definition) => (
                  <div key={definition.key} className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2.5">
                        <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: definition.color }} />
                        <div>
                          <p className="text-[11.5px] font-extrabold leading-snug text-navy-950">{definition.label}</p>
                          <p className="mt-0.5 text-[10px] leading-relaxed text-slate-500">{definition.description}</p>
                        </div>
                      </div>
                    </div>
                    <label className="mt-2.5 block">
                      <span className="mb-1 block text-[9.5px] font-extrabold uppercase tracking-[0.1em] text-slate-400">Amount (₹ Lakhs)</span>
                      <div className="relative">
                        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[11px] font-bold text-slate-400">₹</span>
                        <input
                          type="number"
                          min={0}
                          step="any"
                          value={bucketDrafts[definition.key]}
                          onChange={(event) => handleBucketChange(definition.key, event.target.value)}
                          onBlur={() => normalizeBucketDraft(definition.key)}
                          aria-label={`${definition.shortLabel} bridge amount in ₹ Lakhs`}
                          className="field h-9 py-1.5 pl-7 pr-3 text-right font-mono text-[12px] font-bold"
                        />
                      </div>
                    </label>
                  </div>
                ))}
              </div>
            </div>

            {/* Right: underwriting weight + cash book upload */}
            <div className="space-y-4 xl:col-span-5">
              <div className="rounded-2xl border border-navy-100 bg-navy-50/40 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-navy-700">Conservative underwriting weight</p>
                    <p className="mt-0.5 text-[13px] font-extrabold text-navy-950">Lender haircut on Cash Book turnover</p>
                  </div>
                  <Badge tone={bridge.caAttested ? 'emerald' : 'amber'} dot className="shrink-0">
                    {bridge.caAttested ? 'CA-attested' : 'Not attested'}
                  </Badge>
                </div>
                <div className="mt-3 space-y-2 rounded-xl bg-white px-3.5 py-3 ring-1 ring-slate-200/80">
                  <div className="flex items-center justify-between gap-2 text-[11.5px]">
                    <span className="font-medium text-slate-600">AA Linked Bank Credits — 100% weight</span>
                    <span className="font-mono font-extrabold text-navy-950">{formatLakhs(bridge.annualBankCreditsLakhs)}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[11.5px]">
                    <span className="font-medium text-slate-600">Cash Book Sales bucket</span>
                    <span className="font-mono font-extrabold text-navy-950">{formatLakhs(bridge.buckets.cashBookSales)}</span>
                  </div>
                  <div className="border-t border-slate-100 pt-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-slate-700">Lender haircut / weight</span>
                      <span className="font-mono text-[13px] font-extrabold text-navy-950">{formatNumberIN(bridge.lenderHaircutPct, 0)}%</span>
                    </div>
                    <input
                      type="range"
                      min={MIN_LENDER_HAIRCUT_PCT}
                      max={MAX_LENDER_HAIRCUT_PCT}
                      step={5}
                      value={bridge.lenderHaircutPct}
                      onChange={(event) => handleHaircutChange(event.target.value)}
                      aria-label="Lender haircut on Cash Book turnover"
                      className="mt-1.5 w-full accent-emerald-600"
                    />
                    <div className="flex justify-between text-[9.5px] font-bold text-slate-400">
                      <span>0% (full cash credit)</span>
                      <span>25% default</span>
                      <span>50% max haircut</span>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-2 text-[11.5px]">
                    <span className="font-medium text-slate-600">
                      Accepted cash turnover ({formatNumberIN(100 - bridge.lenderHaircutPct, 0)}% weight)
                    </span>
                    <span className="font-mono font-extrabold text-emerald-700">{formatLakhs(bridge.acceptedCashTurnoverLakhs)}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[11.5px]">
                    <span className="font-medium text-slate-600">Unaccepted cash excluded</span>
                    <span className="font-mono font-extrabold text-amber-700">{formatLakhs(bridge.unacceptedCashTurnoverLakhs)}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-2 text-[11.5px]">
                    <span className="font-bold text-navy-950">Effective bank + accepted cash</span>
                    <span className="font-mono font-extrabold text-navy-950">{formatLakhs(bridge.effectiveBankCreditsLakhs)}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[11.5px]">
                    <span className="font-bold text-navy-950">Underwriting-adjusted variance</span>
                    <span className={cn('font-mono font-extrabold', bridge.underwritingVariancePct > RESIDUAL_MISMATCH_THRESHOLD_PCT ? 'text-red-700' : 'text-emerald-700')}>
                      {formatPct(bridge.underwritingVariancePct)}
                    </span>
                  </div>
                </div>
                <p className={cn('mt-2.5 rounded-xl px-3 py-2 text-[10.5px] leading-relaxed', bridge.caAttested ? 'bg-emerald-50 text-emerald-900' : 'bg-amber-50 text-amber-950')}>
                  {bridge.caAttested
                    ? `Cash Book verified & attested by ${bridge.caAttestedBy ?? profile.ca.name}${bridge.caAttestedAt ? ` on ${formatDate(bridge.caAttestedAt)}` : ''}. Cash turnover is accepted at ${formatNumberIN(100 - bridge.lenderHaircutPct, 0)}% weight; AA bank credits remain at 100%.`
                    : 'Cash Book is not CA-attested yet — cash turnover is excluded (0% weight) until your CA clicks “Verify & Attest Cash Book” in the CA Workbench.'}
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-slate-400">Cash Book / Ledger upload</p>
                    <p className="mt-0.5 text-[12px] font-extrabold text-navy-950">CSV, PDF or camera photo · client-side SHA-256</p>
                  </div>
                  <FileText className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                </div>
                <input
                  ref={cashFileInputRef}
                  type="file"
                  accept=".csv,.pdf,text/csv,application/pdf"
                  className="sr-only"
                  aria-label="Upload Cash Book or Ledger CSV or PDF"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) void handleCashBookFile(file);
                  }}
                />
                <input
                  ref={cashCameraInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="sr-only"
                  aria-label="Scan Cash Book with camera"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) void handleCashBookFile(file);
                  }}
                />
                {bridge.cashBookFile ? (
                  <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50/60 px-3.5 py-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-[11.5px] font-extrabold text-navy-950">{bridge.cashBookFile.name}</p>
                        <p className="mt-0.5 text-[10px] font-medium text-slate-500">
                          {formatFileSize(bridge.cashBookFile.size)} · {bridge.cashBookFile.mimeType} · uploaded {formatDate(bridge.cashBookFile.uploadedAt)}
                        </p>
                      </div>
                      <Badge tone="emerald">
                        <BadgeCheck className="h-3 w-3" aria-hidden="true" />
                        SHA-256 verified
                      </Badge>
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-2 rounded-lg bg-white px-2.5 py-1.5 ring-1 ring-emerald-100">
                      <span className="break-all font-mono text-[9.5px] leading-relaxed text-slate-600">{bridge.cashBookFile.sha256}</span>
                      <CopyButton text={bridge.cashBookFile.sha256} compact className="shrink-0" />
                    </div>
                    {bridge.cashBookFile.storagePath && (
                      <Button
                        variant="emerald"
                        size="sm"
                        className="mt-2.5 w-full"
                        onClick={() => {
                          void openSignedDocument(bridge.cashBookFile?.storagePath ?? '').catch((error) => {
                            toast(error instanceof Error ? error.message : 'Could not open the signed file link.', 'error');
                          });
                        }}
                      >
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        View / Download File
                      </Button>
                    )}
                  </div>
                ) : (
                  <p className="mt-2.5 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-3 py-3 text-[10.5px] leading-relaxed text-slate-500">
                    No Cash Book / Ledger attached yet. Upload the cash book or ledger extract (CSV / PDF) to fingerprint it and support the cash bridge.
                  </p>
                )}
                {cashFileError && (
                  <p className="mt-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[11px] font-semibold text-red-800" role="alert">
                    {cashFileError}
                  </p>
                )}
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={cashFileBusy}
                    onClick={() => cashFileInputRef.current?.click()}
                  >
                    {cashFileBusy ? (
                      <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    {cashFileBusy ? 'Hashing file…' : bridge.cashBookFile ? 'Replace Cash Book file' : 'Upload Cash Book / Ledger'}
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={cashFileBusy}
                    onClick={() => cashCameraInputRef.current?.click()}
                    className="border-emerald-300 bg-emerald-50 text-emerald-800 hover:border-emerald-400 hover:bg-emerald-100"
                  >
                    <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                    Scan with Camera
                  </Button>
                  <span className="text-[10px] font-medium text-slate-400">CSV, PDF or photo · up to 10 MB · private Supabase Storage</span>
                </div>
              </div>
            </div>
          </div>

          {/* Cash Compliance Ledger & Limit Checker */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50/50 p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex items-start gap-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-700">
                  <Scale className="h-[18px] w-[18px]" aria-hidden="true" />
                </span>
                <div>
                  <h4 className="text-[13.5px] font-extrabold tracking-tight text-navy-950">
                    Cash Compliance Ledger &amp; Limit Checker
                  </h4>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
                    Income-tax Act, 2025 — FY 2026-27 · log notable cash entries and see live statutory alerts for Sec 186 (old 269ST), Sec 36(4)/36(6) (old 40A(3)) and Sec 185/188 (old 269SS/269T).
                  </p>
                </div>
              </div>
              <Badge tone={bridge.compliance.flags.length > 0 ? 'red' : 'emerald'} dot className="shrink-0">
                {bridge.compliance.flags.length > 0
                  ? `${bridge.compliance.flags.length} breach${bridge.compliance.flags.length === 1 ? '' : 'es'} · ₹${formatNumberIN(bridge.compliance.penaltyExposureRupees, 0)} exposure`
                  : 'No cash compliance breaches'}
              </Badge>
            </div>

            <div className="mt-4 grid gap-4 lg:grid-cols-12">
              {/* Entry form */}
              <div className="rounded-2xl border border-slate-200 bg-white p-4 lg:col-span-5">
                <p className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-slate-400">Log a cash entry</p>
                <div className="mt-3 space-y-2.5">
                  <label className="block">
                    <span className="mb-1 block text-[10.5px] font-bold text-slate-600">Cash entry type</span>
                    <select
                      value={entryType}
                      onChange={(event) => setEntryType(event.target.value as CashEntryType)}
                      aria-label="Cash entry type"
                      className="field h-9 py-1.5 text-[11.5px] font-bold"
                      style={{ height: 36 }}
                    >
                      {CASH_ENTRY_TYPE_DEFINITIONS.map((definition) => (
                        <option key={definition.type} value={definition.type}>
                          {definition.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <label className="block">
                      <span className="mb-1 block text-[10.5px] font-bold text-slate-600">Date</span>
                      <input
                        type="date"
                        value={entryDate}
                        onChange={(event) => setEntryDate(event.target.value)}
                        aria-label="Cash entry date"
                        className="field h-9 py-1.5 text-[11.5px] font-semibold"
                      />
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-[10.5px] font-bold text-slate-600">Amount (₹)</span>
                      <input
                        type="number"
                        min={1}
                        step="any"
                        value={entryAmount}
                        onChange={(event) => setEntryAmount(event.target.value)}
                        placeholder="e.g. 250000"
                        aria-label="Cash entry amount in rupees"
                        className="field h-9 py-1.5 text-right font-mono text-[11.5px] font-bold"
                      />
                    </label>
                  </div>
                  <label className="block">
                    <span className="mb-1 block text-[10.5px] font-bold text-slate-600">Party / description</span>
                    <input
                      type="text"
                      value={entryParty}
                      onChange={(event) => setEntryParty(event.target.value)}
                      placeholder="e.g. Counter cash sale — Shree Traders"
                      aria-label="Cash entry party or description"
                      className="field h-9 py-1.5 text-[11.5px] font-semibold"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[10.5px] font-bold text-slate-600">Note (optional)</span>
                    <input
                      type="text"
                      value={entryNote}
                      onChange={(event) => setEntryNote(event.target.value)}
                      placeholder="Invoice / voucher reference or context"
                      aria-label="Cash entry note"
                      className="field h-9 py-1.5 text-[11.5px] font-semibold"
                    />
                  </label>
                  {entryError && (
                    <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[11px] font-semibold text-red-800" role="alert">
                      {entryError}
                    </p>
                  )}
                  <div className="flex flex-wrap items-center gap-2">
                    <Button variant="primary" size="sm" onClick={() => void handleAddEntry()} disabled={entryBusy}>
                      {entryBusy ? (
                        <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      {entryBusy ? 'Logging…' : 'Add Cash Entry'}
                    </Button>
                    <span className="text-[10px] font-medium text-slate-400">or prefill a test case:</span>
                    {(
                      [
                        { type: 'cash_receipt' as const, label: 'Sec 186 test' },
                        { type: 'cash_expense' as const, label: 'Sec 36(4) test' },
                        { type: 'cash_loan_deposit_accepted' as const, label: 'Sec 185 test' },
                      ]
                    ).map((sample) => (
                      <button
                        key={sample.type}
                        type="button"
                        onClick={() => applySampleEntry(sample.type)}
                        className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[10px] font-bold text-navy-800 transition hover:border-navy-300 hover:bg-white"
                      >
                        {sample.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="mt-3 rounded-xl bg-slate-50 px-3 py-2.5 text-[10px] leading-relaxed text-slate-500">
                  <strong className="font-bold text-navy-950">Limits:</strong> Cash receipt ≥ ₹2,00,000 per person/day/event → Sec 186 (old 269ST), 100% penalty u/s 451. Cash business expense &gt; ₹10,000/day/person (&gt; ₹35,000 for goods-carriage transporters) → Sec 36(4)/36(6) (old 40A(3)), 100% disallowance. Cash loan/deposit/property advance accepted or repaid ≥ ₹20,000 → Sec 185/188 (old 269SS/269T), 100% penalty u/s 450/453.
                </div>
              </div>

              {/* Alerts + entries */}
              <div className="space-y-3 lg:col-span-7">
                {bridge.compliance.flags.length > 0 ? (
                  <div className="rounded-2xl border border-red-200 bg-red-50/70 p-3.5" role="alert">
                    <p className="flex items-center gap-1.5 text-[11.5px] font-extrabold text-red-900">
                      <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                      Statutory cash compliance alerts ({bridge.compliance.flags.length})
                    </p>
                    <div className="mt-2 space-y-2">
                      {bridge.compliance.flags.map((flag, index) => (
                        <div key={`${flag.entryId}-${flag.rule}-${index}`} className="rounded-xl bg-white/80 px-3 py-2.5 ring-1 ring-red-200/70">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-[11.5px] font-extrabold text-red-950">{flag.title}</p>
                            <Badge tone="red">{flag.consequence}</Badge>
                          </div>
                          <p className="mt-1 text-[10.5px] leading-relaxed text-red-900/90">{flag.detail}</p>
                          <p className="mt-1 text-[9.5px] font-bold uppercase tracking-[0.08em] text-red-700/70">
                            {flag.section} · {flag.legacySection}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50/70 px-4 py-3">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                    <div>
                      <p className="text-[11.5px] font-extrabold text-emerald-900">No statutory cash breaches logged</p>
                      <p className="mt-0.5 text-[10.5px] leading-relaxed text-emerald-800/80">
                        Logged cash entries are within Sec 186, Sec 36(4)/36(6) and Sec 185/188 limits. Any breach appears here and as a red flag in Credit Analyzer, CA Workbench and the Bank BRE Pack.
                      </p>
                    </div>
                  </div>
                )}

                <div className="rounded-2xl border border-slate-200 bg-white">
                  <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-3.5 py-2.5">
                    <p className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-slate-400">
                      Logged cash entries ({profile.cashBridge.entries.length})
                    </p>
                    <span className="text-[10px] font-semibold text-slate-400">per person / day aggregation applied</span>
                  </div>
                  {profile.cashBridge.entries.length === 0 ? (
                    <p className="px-3.5 py-4 text-[11px] leading-relaxed text-slate-500">
                      No cash entries logged yet. Use the form to test cash receipts, cash expenses or cash loans/deposits.
                    </p>
                  ) : (
                    <div className="max-h-[360px] divide-y divide-slate-100 overflow-y-auto">
                      {profile.cashBridge.entries.map((entry) => {
                        const flags = entryFlagsById.get(entry.id) ?? [];
                        const definition = getCashEntryTypeDefinition(entry.type);
                        const isRemoving = removingEntryId === entry.id;
                        return (
                          <div key={entry.id} className={cn('flex flex-col gap-2 px-3.5 py-3 sm:flex-row sm:items-start sm:justify-between', flags.length > 0 && 'bg-red-50/40')}>
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <Badge tone={flags.length > 0 ? 'red' : 'emerald'} dot>
                                  {flags.length > 0 ? flags.map((flag) => CASH_RULE_SHORT_LABEL[flag.rule]).join(' · ') : 'Within limit'}
                                </Badge>
                                <span className="text-[10.5px] font-bold text-slate-500">{formatDate(entry.date)}</span>
                              </div>
                              <p className="mt-1 text-[11.5px] font-extrabold text-navy-950">{entry.party}</p>
                              <p className="mt-0.5 text-[10px] font-medium text-slate-500">{definition.label}</p>
                              {entry.note && <p className="mt-0.5 text-[10.5px] leading-relaxed text-slate-500">{entry.note}</p>}
                            </div>
                            <div className="flex shrink-0 items-center gap-2 sm:flex-col sm:items-end">
                              <p className="font-mono text-[12px] font-extrabold text-navy-950">₹{formatNumberIN(entry.amountRupees, 0)}</p>
                              <button
                                type="button"
                                onClick={() => void handleRemoveEntry(entry.id)}
                                disabled={isRemoving}
                                aria-label={`Remove cash entry ${entry.party}`}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] font-bold text-slate-500 transition hover:border-red-300 hover:text-red-700 disabled:opacity-50"
                              >
                                {isRemoving ? (
                                  <RefreshCw className="h-3 w-3 animate-spin" aria-hidden="true" />
                                ) : (
                                  <Trash2 className="h-3 w-3" aria-hidden="true" />
                                )}
                                Remove
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Chart + reconciliation summary */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <section className="card flex min-w-0 flex-col p-5 xl:col-span-8 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="text-[15px] font-extrabold tracking-tight text-navy-950">
                Bank cashflow vs GSTR-3B vs balance sheet revenue
              </h3>
              <p className="mt-0.5 text-[12px] font-medium text-slate-500">
                Trailing 12 months ending {monthLabels[monthLabels.length - 1]?.long} · ₹ Lakhs
              </p>
            </div>
            <Badge tone="amber">AA data · Sandbox</Badge>
          </div>
          <div className="mt-4 flex-1">
            <CashflowChart financials={fin} now={now} height={310} />
          </div>
        </section>

        <section className="card flex flex-col p-5 xl:col-span-4 sm:p-6">
          <h3 className="text-[15px] font-extrabold tracking-tight text-navy-950">Turnover reconciliation</h3>
          <p className="mt-0.5 text-[12px] font-medium text-slate-500">Annual totals compared with GSTR-3B</p>
          <div className="mt-4 space-y-2.5">
            {[
              { label: 'Bank credits', value: metrics.annualBankCredits, status: bankStatus, note: 'AA linked accounts' },
              { label: 'GSTR-3B turnover', value: metrics.gstTurnover, status: { label: 'Reference', tone: 'navy' as BadgeTone }, note: 'Declared taxable turnover' },
              { label: 'GSTR-1 turnover', value: metrics.gstr1Turnover, status: gstr1Status, note: 'Outward supplies' },
              { label: 'Book revenue', value: metrics.balanceSheetRevenue, status: bookStatus, note: 'Audited P&L basis' },
            ].map((row) => (
              <div key={row.label} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-white px-3.5 py-2.5">
                <div className="min-w-0">
                  <p className="text-[12px] font-extrabold text-navy-950">{row.label}</p>
                  <p className="mt-0.5 text-[10.5px] font-medium text-slate-500">{row.note}</p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="font-mono text-[13px] font-extrabold text-navy-950">{formatLakhs(row.value)}</p>
                  <Badge tone={row.status.tone} className="mt-1">
                    {row.status.label}
                  </Badge>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-4 flex-1">
            {metrics.gstBankVarianceFlag ? (
              <div className="rounded-xl border border-red-200 bg-red-50/70 p-3.5">
                <p className="flex items-center gap-1.5 text-[12px] font-extrabold text-red-800">
                  <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                  Residual unexplained variance above 12% — true mismatch red flag
                </p>
                <p className="mt-1.5 text-[11.5px] leading-relaxed text-red-900/80">
                  Raw GST-vs-bank gap is {formatLakhs(metrics.rawGstBankGapLakhs)} ({formatPct(metrics.rawGstBankVariancePct)}). The Non-Bank Bridge explains {formatLakhs(metrics.explainedBridgeLakhs)} ({formatPct(metrics.bridgeCoveragePct)} coverage), leaving {formatLakhs(metrics.residualUnexplainedLakhs)} ({formatPct(metrics.residualUnexplainedPct)}) unexplained. Reconcile the residual gap — non-GST receipts, unreported sales or unsupported bridge buckets — before applying.
                </p>
              </div>
            ) : (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5">
                <p className="flex items-center gap-1.5 text-[12px] font-extrabold text-emerald-800">
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  Residual unexplained variance within the 12% threshold
                </p>
                <p className="mt-1.5 text-[11.5px] leading-relaxed text-emerald-900/80">
                  Raw GST-vs-bank gap is {formatLakhs(metrics.rawGstBankGapLakhs)} ({formatPct(metrics.rawGstBankVariancePct)}). The Non-Bank Bridge explains {formatLakhs(metrics.explainedBridgeLakhs)} ({formatPct(metrics.bridgeCoveragePct)} coverage), leaving {formatLakhs(metrics.residualUnexplainedLakhs)} ({formatPct(metrics.residualUnexplainedPct)}) unexplained. GSTR-1 vs GSTR-3B gap is {formatPct(metrics.gstr1Vs3bPct)}. Keep the bridge working paper with the lender pack.
                </p>
              </div>
            )}
          </div>

          <div className="mt-4 rounded-xl bg-slate-50 px-3.5 py-3 text-[11.5px] leading-relaxed text-slate-500">
            <strong className="font-bold text-navy-950">Cashflow buffer:</strong> EBITDA less annual debt service leaves{' '}
            {formatLakhs(metrics.ebitda - metrics.annualDebtService)} ({formatPct(metrics.cashflowBufferPct)} of book revenue).
          </div>
        </section>
      </div>

      {/* Monthly reconciliation table */}
      <section className="card overflow-hidden">
        <div className="flex flex-col gap-2 border-b border-slate-100 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-[15px] font-extrabold tracking-tight text-navy-950">Monthly reconciliation</h3>
            <p className="mt-0.5 text-[12px] font-medium text-slate-500">
              Month-wise bank credits, GST returns and book revenue · variance = |Bank − GSTR-3B| ÷ GSTR-3B
            </p>
          </div>
          <div className="flex items-center gap-2 text-[10.5px] font-bold text-slate-500">
            <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-emerald-500" /> ≤5%</span>
            <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-amber-500" /> 5–12%</span>
            <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-red-500" /> &gt;12%</span>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] border-collapse text-left">
            <thead className="table-head">
              <tr>
                <th className="px-5 py-3">Month</th>
                <th className="px-4 py-3 text-right">Bank Credits</th>
                <th className="px-4 py-3 text-right">GSTR-3B</th>
                <th className="px-4 py-3 text-right">GSTR-1</th>
                <th className="px-4 py-3 text-right">Book Revenue</th>
                <th className="px-4 py-3 text-right">Bank vs 3B</th>
                <th className="px-5 py-3 text-right">Gap (₹ L)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {monthLabels.map((label, index) => {
                const bank = fin.monthlyBankCredits[index] ?? 0;
                const gst3b = fin.monthlyGstr3b[index] ?? 0;
                const gstr1 = fin.monthlyGstr1[index] ?? 0;
                const book = fin.monthlyBsRevenue[index] ?? 0;
                const variance = gst3b > 0 ? (Math.abs(bank - gst3b) / gst3b) * 100 : bank > 0 ? 100 : 0;
                const gap = bank - gst3b;
                return (
                  <tr key={`${label.long}-${index}`} className="transition hover:bg-slate-50/70">
                    <td className="whitespace-nowrap px-5 py-2.5 text-[12px] font-bold text-navy-950">{label.long}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-[12px] font-semibold text-navy-950">{formatNumberIN(bank, 2)}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-[12px] font-semibold text-navy-950">{formatNumberIN(gst3b, 2)}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-[12px] text-slate-600">{formatNumberIN(gstr1, 2)}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-[12px] text-slate-600">{formatNumberIN(book, 2)}</td>
                    <td className="px-4 py-2.5 text-right">
                      <Badge tone={variance > 12 ? 'red' : variance > 5 ? 'amber' : 'emerald'} dot>
                        {formatPct(variance, 1)}
                      </Badge>
                    </td>
                    <td className={`px-5 py-2.5 text-right font-mono text-[12px] font-semibold ${gap > 0 ? 'text-navy-700' : gap < 0 ? 'text-amber-700' : 'text-slate-400'}`}>
                      {gap > 0 ? '+' : ''}
                      {formatNumberIN(gap, 2)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="bg-slate-50 font-extrabold text-navy-950">
                <td className="px-5 py-3 text-[11px] uppercase tracking-wider text-slate-500">12-month total</td>
                <td className="px-4 py-3 text-right font-mono text-[12px]">{formatNumberIN(metrics.annualBankCredits, 2)}</td>
                <td className="px-4 py-3 text-right font-mono text-[12px]">{formatNumberIN(metrics.gstTurnover, 2)}</td>
                <td className="px-4 py-3 text-right font-mono text-[12px]">{formatNumberIN(metrics.gstr1Turnover, 2)}</td>
                <td className="px-4 py-3 text-right font-mono text-[12px]">{formatNumberIN(metrics.balanceSheetRevenue, 2)}</td>
                <td className="px-4 py-3 text-right">
                  <Badge tone={metrics.gstBankVarianceFlag ? 'red' : 'emerald'}>{formatPct(metrics.gstBankVariancePct, 1)}</Badge>
                </td>
                <td className="px-5 py-3 text-right font-mono text-[12px]">
                  {metrics.gstBankGap > 0 ? '+' : ''}
                  {formatNumberIN(metrics.gstBankGap, 2)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      <p className="text-[11px] leading-relaxed text-slate-400">
        Sandbox note: bank account linkage, OTP verification and AA data refreshes are simulated. Ratios, flags and the monthly reconciliation table are computed live from the active profile and update instantly when you edit financials or import CSV / JSON.
      </p>

      <AAConnectModal open={aaOpen} onClose={() => setAaOpen(false)} />
      <FinancialEditorModal open={editorOpen} onClose={() => setEditorOpen(false)} />
      <ImportDataModal open={importOpen} onClose={() => setImportOpen(false)} />
    </div>
  );
}

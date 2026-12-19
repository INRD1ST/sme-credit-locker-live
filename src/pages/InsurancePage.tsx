import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  BadgeCheck,
  Camera,
  CheckCircle2,
  Clock,
  FileText,
  Landmark,
  Loader2,
  ShieldCheck,
  Sparkles,
  Umbrella,
  Upload,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  COVER_TYPE_DESCRIPTION,
  COVER_TYPE_LABELS,
  COVER_TYPE_SHORT,
  INSURANCE_ADDONS,
  INSURANCE_PLANS,
  INSURER_CATEGORY_LABELS,
  INSURER_CONTACTS,
  computePlanPremium,
  type InsurancePlan,
} from '../data/insurance';
import { sha256Hex } from '../lib/crypto';
import { openSignedDocument } from '../lib/supabaseStore';
import {
  formatDate,
  formatDateTime,
  formatLakhs,
  formatNumberIN,
  makeId,
  round2,
} from '../lib/format';
import {
  buildHypothecationClauseText,
  evaluateInsurance,
  getInsuranceSummary,
  getPolicyStatusLabel,
} from '../lib/insurance';
import type {
  InsuranceAddon,
  InsuranceCoverType,
  InsurancePolicy,
  InsurerCategory,
  VaultDocument,
} from '../types';
import {
  Badge,
  Button,
  CopyButton,
  Modal,
  Toggle,
  cn,
  type BadgeTone,
} from '../components/ui';

const CATEGORY_ORDER: InsurerCategory[] = ['bank_recommended', 'psu', 'private'];

const CATEGORY_TONES: Record<InsurerCategory, BadgeTone> = {
  bank_recommended: 'emerald',
  psu: 'navy',
  private: 'violet',
};

const PSU_INSURERS = ['New India Assurance', 'National Insurance', 'Oriental Insurance'];
const PRIVATE_INSURERS = ['SBI General', 'HDFC ERGO', 'ICICI Lombard'];
const MAX_POLICY_UPLOAD_BYTES = 10 * 1024 * 1024;

function insurerCategoryForName(name: string): InsurerCategory {
  if (PSU_INSURERS.includes(name)) return 'psu';
  if (PRIVATE_INSURERS.includes(name)) return 'private';
  return 'private';
}

function insurerShortForName(name: string): string {
  const fromPlan = INSURANCE_PLANS.find((plan) => plan.insurerName === name)?.insurerShort;
  if (fromPlan) return fromPlan;
  return name
    .split(/\s+/)
    .map((word) => word[0])
    .join('')
    .slice(0, 6)
    .toUpperCase();
}

function formatBytesLabel(bytes: number): string {
  if (bytes < 1024) return `${formatNumberIN(bytes, 0)} B`;
  if (bytes < 1024 * 1024) return `${formatNumberIN(bytes / 1024, 0)} KB`;
  return `${formatNumberIN(bytes / (1024 * 1024), 1)} MB`;
}

function mimeFromName(name: string): string {
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  if (ext === 'pdf') return 'application/pdf';
  if (ext === 'png') return 'image/png';
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  return 'application/octet-stream';
}

function clauseStatusTone(status: 'missing' | 'needs_update' | 'active'): BadgeTone {
  return status === 'active' ? 'emerald' : status === 'needs_update' ? 'amber' : 'red';
}

function coverageTone(status: 'no_policy' | 'adequate' | 'minor_underinsurance' | 'underinsured'): BadgeTone {
  if (status === 'adequate') return 'emerald';
  if (status === 'minor_underinsurance') return 'amber';
  return 'red';
}

function coverageLabel(status: 'no_policy' | 'adequate' | 'minor_underinsurance' | 'underinsured'): string {
  if (status === 'adequate') return 'Adequate cover';
  if (status === 'minor_underinsurance') return 'Minor underinsurance · BSUS waiver';
  if (status === 'underinsured') return 'Underinsured';
  return 'No policy';
}

export function InsurancePage() {
  const {
    state,
    profile,
    now,
    navigate,
    activateInsurancePlan,
    saveUploadedInsurancePolicy,
    toast,
  } = useApp();

  const evaluation = useMemo(() => evaluateInsurance(profile, now), [profile, now]);
  const summary = useMemo(() => getInsuranceSummary(evaluation), [evaluation]);
  const requirement = evaluation.requirement;
  const policy = evaluation.policy;
  const publishedMap = state.publishedInsurancePlans;

  const [category, setCategory] = useState<'all' | InsurerCategory>('all');
  const [browseAll, setBrowseAll] = useState(false);
  const [activatePlan, setActivatePlan] = useState<InsurancePlan | null>(null);
  const [sumInsuredInput, setSumInsuredInput] = useState('');
  const [activating, setActivating] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);

  // Upload-existing-policy form state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const [policyFile, setPolicyFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [upInsurer, setUpInsurer] = useState('ICICI Lombard');
  const [upPolicyNumber, setUpPolicyNumber] = useState('');
  const [upCoverType, setUpCoverType] = useState<InsuranceCoverType>('BSUS');
  const [upSumInsured, setUpSumInsured] = useState('');
  const [upPremium, setUpPremium] = useState('14990');
  const [upStartDate, setUpStartDate] = useState('');
  const [upRenewalDate, setUpRenewalDate] = useState('');
  const [upAddons, setUpAddons] = useState<Set<InsuranceAddon>>(new Set());
  const [upClauseIncluded, setUpClauseIncluded] = useState(true);
  const [upClauseBank, setUpClauseBank] = useState('');
  const [upError, setUpError] = useState<string | null>(null);
  const [upBusy, setUpBusy] = useState(false);

  useEffect(() => {
    setCategory('all');
    setBrowseAll(false);
  }, [profile.id, requirement.coverType]);

  const allPlans = state.insurancePlans ?? [];
  const plansForCover = useMemo(
    () => (browseAll ? allPlans : allPlans.filter((plan) => plan.coverType === requirement.coverType)),
    [allPlans, browseAll, requirement.coverType],
  );
  const publishedForCover = plansForCover.filter((plan) => publishedMap[plan.id] !== false);
  const visiblePlans = publishedForCover.filter((plan) => category === 'all' || plan.insurerCategory === category);
  const categoryCounts = useMemo(() => {
    const counts: Record<'all' | InsurerCategory, number> = {
      all: publishedForCover.length,
      bank_recommended: 0,
      psu: 0,
      private: 0,
    };
    publishedForCover.forEach((plan) => {
      counts[plan.insurerCategory] += 1;
    });
    return counts;
  }, [publishedForCover]);

  const recommendedPlan = useMemo(
    () =>
      publishedForCover.find(
        (plan) => plan.insurerCategory === 'bank_recommended' && plan.addons.includes('Burglary'),
      ) ?? publishedForCover[0],
    [publishedForCover],
  );

  /* ------------------------- activation modal ------------------------- */
  useEffect(() => {
    if (!activatePlan) return;
    const isCurrent = policy?.planId === activatePlan.id;
    const defaultSum = isCurrent && policy
      ? policy.sumInsuredLakhs
      : Math.min(
          activatePlan.maxSumInsuredLakhs,
          Math.max(activatePlan.minSumInsuredLakhs, Math.ceil(evaluation.insurableAssetsLakhs)),
        );
    setSumInsuredInput(String(defaultSum));
    setActivating(false);
  }, [activatePlan, policy, evaluation.insurableAssetsLakhs]);

  const parsedSumInsured = Number(sumInsuredInput);
  const activationSumValid =
    activatePlan !== null &&
    Number.isFinite(parsedSumInsured) &&
    parsedSumInsured >= activatePlan.minSumInsuredLakhs &&
    parsedSumInsured <= activatePlan.maxSumInsuredLakhs;
  const activationPremium = activatePlan && activationSumValid
    ? computePlanPremium(activatePlan, parsedSumInsured)
    : 0;
  const activationShortfallPct =
    activatePlan && activationSumValid && evaluation.stockValueLakhs > 0 && parsedSumInsured < evaluation.stockValueLakhs
      ? ((evaluation.stockValueLakhs - parsedSumInsured) / evaluation.stockValueLakhs) * 100
      : 0;
  const activationCoverageOk =
    activatePlan && activationSumValid
      ? parsedSumInsured >= evaluation.stockValueLakhs ||
        (activatePlan.coverType === 'BSUS' && requirement.coverType === 'BSUS' && activationShortfallPct <= 15)
      : false;
  const activationClauseText = activatePlan
    ? buildHypothecationClauseText({
        bankName: requirement.hypothecationBankName,
        borrowerName: profile.legalName,
        coverType: activatePlan.coverType,
        addons: activatePlan.addons,
      })
    : '';
  const activationMissingAddons = activatePlan
    ? requirement.addons.filter((addon) => !activatePlan.addons.includes(addon))
    : [];

  const handleActivate = async () => {
    if (!activatePlan || !activationSumValid) return;
    setActivating(true);
    try {
      await activateInsurancePlan(activatePlan, parsedSumInsured);
      setActivatePlan(null);
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Could not activate the policy.', 'error');
    } finally {
      setActivating(false);
    }
  };

  /* --------------------------- upload modal -------------------------- */
  const resetUploadForm = () => {
    const today = new Date();
    const renewal = new Date(today);
    renewal.setFullYear(renewal.getFullYear() + 1);
    setPolicyFile(null);
    setDragActive(false);
    setUpInsurer(policy?.insurerName ?? 'ICICI Lombard');
    setUpPolicyNumber(
      `POL/${profile.id.toUpperCase()}/${today.getFullYear()}/${Math.floor(100000 + Math.random() * 900000)}`,
    );
    setUpCoverType(requirement.coverType);
    setUpSumInsured(String(Math.max(10, Math.ceil(evaluation.insurableAssetsLakhs))));
    setUpPremium('14990');
    setUpStartDate(today.toISOString().slice(0, 10));
    setUpRenewalDate(renewal.toISOString().slice(0, 10));
    setUpAddons(new Set(requirement.addons));
    setUpClauseIncluded(true);
    setUpClauseBank(requirement.hypothecationBankName);
    setUpError(null);
    setUpBusy(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const openUploadModal = () => {
    resetUploadForm();
    setUploadOpen(true);
  };

  const acceptPolicyFile = (file: File) => {
    setUpError(null);
    const lower = file.name.toLowerCase();
    const validType = /\.(pdf|png|jpe?g)$/.test(lower);
    if (!validType) {
      setUpError('Upload an existing policy as PDF, JPG, JPEG or PNG.');
      return;
    }
    if (file.size === 0) {
      setUpError('The selected policy file is empty.');
      return;
    }
    if (file.size > MAX_POLICY_UPLOAD_BYTES) {
      setUpError('Policy file is larger than 10 MB. Upload the policy schedule or first pages as PDF/JPG/PNG.');
      return;
    }
    setPolicyFile(file);
  };

  const handlePolicyDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragActive(false);
    const file = event.dataTransfer.files?.[0];
    if (file) acceptPolicyFile(file);
  };

  const uploadClausePreview =
    upClauseIncluded && upClauseBank.trim()
      ? buildHypothecationClauseText({
          bankName: upClauseBank.trim(),
          borrowerName: profile.legalName,
          coverType: upCoverType,
          policyNumber: upPolicyNumber.trim() || undefined,
          addons: Array.from(upAddons),
        })
      : 'No Bank Hypothecation (Loss Payee) clause will be attached. The lender will flag the clause as missing.';

  const handleUploadPolicy = async () => {
    setUpError(null);
    if (!policyFile) {
      setUpError('Choose a policy file (PDF, JPG or PNG) first.');
      return;
    }
    const sumInsured = Number(upSumInsured);
    const premium = Number(upPremium);
    if (!upPolicyNumber.trim()) {
      setUpError('Enter the policy number.');
      return;
    }
    if (!Number.isFinite(sumInsured) || sumInsured <= 0) {
      setUpError('Enter a valid Sum Insured in ₹ Lakhs.');
      return;
    }
    if (!Number.isFinite(premium) || premium < 0) {
      setUpError('Enter a valid annual premium in ₹.');
      return;
    }
    const start = new Date(`${upStartDate}T12:00:00`);
    const renewal = new Date(`${upRenewalDate}T12:00:00`);
    if (Number.isNaN(start.getTime()) || Number.isNaN(renewal.getTime())) {
      setUpError('Enter valid policy start and renewal dates.');
      return;
    }
    if (renewal.getTime() <= start.getTime()) {
      setUpError('Renewal date must be after the policy start date.');
      return;
    }
    if (upClauseIncluded && !upClauseBank.trim()) {
      setUpError('Enter the hypothecation bank name for the Loss Payee clause, or untick the clause.');
      return;
    }
    setUpBusy(true);
    try {
      const buffer = await policyFile.arrayBuffer();
      const sha256 = await sha256Hex(buffer);
      const docId = makeId('doc');
      const uploadedAt = new Date().toISOString();
      const addons = INSURANCE_ADDONS.filter((addon) => upAddons.has(addon));
      const bankName = upClauseBank.trim();
      const mimeType = policyFile.type || mimeFromName(policyFile.name);
      const policyNumber = upPolicyNumber.trim();
      const newPolicy: InsurancePolicy = {
        id: makeId('pol'),
        source: 'upload',
        planName: `${upInsurer} ${upCoverType} (uploaded policy)`,
        insurerName: upInsurer,
        insurerShort: insurerShortForName(upInsurer),
        insurerCategory: insurerCategoryForName(upInsurer),
        coverType: upCoverType,
        policyNumber,
        sumInsuredLakhs: round2(sumInsured),
        annualPremiumRupees: Math.round(premium),
        addons,
        startDate: start.toISOString(),
        renewalDate: renewal.toISOString(),
        activatedAt: uploadedAt,
        verificationHash: sha256,
        file: {
          name: policyFile.name,
          size: policyFile.size,
          mimeType,
          sha256,
          hasBlob: false,
        },
        hypothecation: {
          included: upClauseIncluded,
          bankName: upClauseIncluded ? bankName : '',
          lossPayee: upClauseIncluded ? bankName : '',
          text: upClauseIncluded
            ? buildHypothecationClauseText({
                bankName,
                borrowerName: profile.legalName,
                coverType: upCoverType,
                policyNumber,
                addons,
              })
            : 'No Bank Hypothecation (Loss Payee) clause attached to the uploaded policy.',
        },
        docId,
      };
      const doc: VaultDocument = {
        id: docId,
        name: policyFile.name,
        category: 'Insurance Policy',
        period: `${upCoverType} · ${policyNumber}`,
        issuer: upInsurer,
        mimeType,
        size: policyFile.size,
        sha256,
        uploadedAt,
        source: 'upload',
        health: 'healthy',
        verified: true,
        hasBlob: false,
        note: 'Existing policy uploaded by the SME to private Supabase Storage (credit-documents). SHA-256 was computed in-browser over the original file bytes.',
      };
      await saveUploadedInsurancePolicy(newPolicy, doc, policyFile);
      setUploadOpen(false);
    } catch (error) {
      setUpError(error instanceof Error ? error.message : 'Could not upload the policy.');
      setUpBusy(false);
    }
  };

  const liveStock = evaluation.stockValueLakhs;
  const coveragePct =
    policy && liveStock > 0 ? (policy.sumInsuredLakhs / Math.max(policy.sumInsuredLakhs, liveStock)) * 100 : 0;
  const policyStatusTone: BadgeTone =
    evaluation.policyStatus === 'active'
      ? 'emerald'
      : evaluation.policyStatus === 'renewal_due'
        ? 'amber'
        : evaluation.policyStatus === 'expired'
          ? 'red'
          : 'slate';

  return (
    <div className="space-y-5">
      {/* Intro */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="text-[18px] font-extrabold tracking-tight text-navy-950">Insurance &amp; Bank Hypothecation.</h2>
          <p className="mt-1 max-w-3xl text-[12.5px] leading-relaxed text-slate-500">
            Bank-insisted cover for {profile.shortName}&apos;s active loan, plans published on <strong className="font-semibold text-navy-950">sme.bom.ae</strong>, active policy vault and automatic sum-insured vs live-stock checks. The Bank / BRE Partner sets the requirement; changes sync here immediately.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge tone="amber">Insurer marketplace · Sandbox</Badge>
          <Badge tone="emerald">SHA-256 policy vault</Badge>
        </div>
      </div>

      {/* Bank-insisted cover requirement */}
      <section className="card overflow-hidden">
        <div className="relative overflow-hidden bg-gradient-to-br from-navy-950 via-navy-900 to-[#173B66] px-5 py-5 text-white sm:px-6">
          <div className="hero-grid pointer-events-none absolute inset-0 opacity-60" aria-hidden="true" />
          <div className="relative z-10 flex flex-col gap-5 xl:flex-row xl:items-start xl:justify-between">
            <div className="min-w-0">
              <p className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.06] px-3 py-1 text-[10px] font-extrabold uppercase tracking-[0.12em] text-emerald-200">
                <Umbrella className="h-3.5 w-3.5" aria-hidden="true" />
                Bank-Insisted Cover Type · Linked to Loan
              </p>
              <h3 className="mt-3 text-[24px] font-extrabold leading-tight tracking-tight sm:text-[27px]">
                {COVER_TYPE_LABELS[requirement.coverType]}
              </h3>
              <p className="mt-1.5 text-[12.5px] leading-relaxed text-navy-100/90">{COVER_TYPE_DESCRIPTION[requirement.coverType]}</p>
              <div className="mt-3.5 flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-400/15 px-2.5 py-1 text-[10.5px] font-extrabold text-emerald-200 ring-1 ring-inset ring-emerald-400/25">
                  <Landmark className="h-3.5 w-3.5" aria-hidden="true" />
                  Loss Payee: {requirement.hypothecationBankName}
                </span>
                <span className="rounded-full border border-white/10 bg-white/[0.06] px-2.5 py-1 text-[10.5px] font-semibold text-navy-100">
                  {requirement.loanFacility}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.06] px-2.5 py-1 text-[10.5px] font-semibold text-navy-100">
                  <Clock className="h-3 w-3" aria-hidden="true" />
                  Synced {formatDateTime(requirement.updatedAt)}
                </span>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-navy-300">Required add-ons</span>
                {requirement.addons.length > 0 ? (
                  requirement.addons.map((addon) => (
                    <span key={addon} className="rounded-md border border-white/10 bg-white/[0.06] px-2 py-0.5 text-[10.5px] font-bold text-white">
                      {addon}
                    </span>
                  ))
                ) : (
                  <span className="text-[11px] font-medium text-navy-200">None specified by the bank</span>
                )}
              </div>
              <p className="mt-2.5 text-[10.5px] text-navy-300">
                Set by {requirement.updatedBy}. In the Bank / NBFC / BRE Partner portal, the banker can change the cover type, hypothecation bank and add-ons — the requirement updates here live.
              </p>
            </div>
            <div className="flex shrink-0 flex-col gap-2 xl:w-56">
              <div className="rounded-2xl border border-white/10 bg-white/[0.06] px-4 py-3">
                <p className="text-[9.5px] font-extrabold uppercase tracking-[0.11em] text-navy-300">Policy health</p>
                <div className="mt-1.5">
                  <Badge
                    tone={summary.tone === 'emerald' ? 'emerald' : summary.tone === 'amber' ? 'amber' : summary.tone === 'red' ? 'red' : 'slate'}
                    className="!bg-white/10 !text-white !ring-white/15"
                  >
                    {summary.label}
                  </Badge>
                </div>
                <p className="mt-2 text-[10.5px] leading-relaxed text-navy-200">{summary.detail}</p>
              </div>
              <Button variant="emerald" onClick={openUploadModal}>
                <Upload className="h-4 w-4" aria-hidden="true" />
                Upload existing policy
              </Button>
            </div>
          </div>
        </div>

        <div className="grid gap-4 p-5 lg:grid-cols-12 lg:p-6">
          <div className="lg:col-span-7">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="flex items-center gap-1.5 text-[14.5px] font-extrabold tracking-tight text-navy-950">
                  <BadgeCheck className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                  Required Bank Hypothecation Clause (Loss Payee)
                </h3>
                <p className="mt-0.5 text-[11.5px] font-medium text-slate-500">
                  Mandatory clause wording for the policy schedule in favour of {requirement.hypothecationBankName}.
                </p>
              </div>
              <CopyButton text={evaluation.requiredClauseText} label="Copy clause" />
            </div>
            <pre className="mt-3 whitespace-pre-wrap rounded-2xl border border-slate-200 bg-slate-50/70 px-4 py-3.5 font-sans text-[11.5px] leading-relaxed text-slate-700">
              {evaluation.requiredClauseText}
            </pre>
          </div>
          <div className="lg:col-span-5">
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-slate-400">Standard cover ladder &amp; recommendation</p>
              <div className="mt-2.5 grid grid-cols-2 gap-2">
                <div className={cn('rounded-2xl border px-3 py-2.5', requirement.coverType === 'BSUS' ? 'border-emerald-300 bg-emerald-50/70' : 'border-slate-200 bg-slate-50')}>
                  <p className="text-[11.5px] font-extrabold text-navy-950">BSUS</p>
                  <p className="mt-0.5 text-[10.5px] font-medium leading-snug text-slate-600">Insurable assets up to ₹5 Cr · 15% minor-underinsurance waiver</p>
                </div>
                <div className={cn('rounded-2xl border px-3 py-2.5', requirement.coverType === 'BLUS' ? 'border-emerald-300 bg-emerald-50/70' : 'border-slate-200 bg-slate-50')}>
                  <p className="text-[11.5px] font-extrabold text-navy-950">BLUS</p>
                  <p className="mt-0.5 text-[10.5px] font-medium leading-snug text-slate-600">Insurable assets ₹5 Cr–₹50 Cr · no 15% waiver</p>
                </div>
              </div>
              <dl className="mt-3 space-y-1.5 text-[11.5px]">
                <div className="flex justify-between gap-2">
                  <dt className="font-medium text-slate-500">Live stock value (Stock &amp; DP)</dt>
                  <dd className="font-mono font-extrabold text-navy-950">{formatLakhs(evaluation.stockValueLakhs)}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="font-medium text-slate-500">Fixed assets (A&amp;L editor)</dt>
                  <dd className="font-mono font-extrabold text-navy-950">{formatLakhs(evaluation.fixedAssetsLakhs)}</dd>
                </div>
                <div className="flex justify-between gap-2 border-t border-slate-100 pt-1.5">
                  <dt className="font-extrabold text-navy-950">Insurable assets</dt>
                  <dd className="font-mono text-[13px] font-extrabold text-navy-950">{formatLakhs(evaluation.insurableAssetsLakhs)}</dd>
                </div>
              </dl>
              <p className="mt-2.5 rounded-xl bg-navy-50/70 px-3 py-2 text-[10.5px] leading-relaxed text-navy-900">
                <strong className="font-extrabold">Model recommendation:</strong> {evaluation.recommendedCoverType} — {evaluation.recommendedCoverReason}
              </p>
              {requirement.coverType !== evaluation.recommendedCoverType && (
                <p className="mt-2 flex items-start gap-1.5 text-[10.5px] font-semibold leading-relaxed text-amber-800">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  The bank has selected {requirement.coverType} while the asset-size ladder recommends {evaluation.recommendedCoverType}. Confirm with the RM; the bank&apos;s requirement prevails.
                </p>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Policy health + vault */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <section className="card p-5 xl:col-span-7">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                <ShieldCheck className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <h3 className="text-[15px] font-extrabold tracking-tight text-navy-950">Active Policy Vault</h3>
                <p className="mt-0.5 text-[12px] font-medium text-slate-500">
                  Verified policy schedule with SHA-256 fingerprint and Bank Hypothecation clause status.
                </p>
              </div>
            </div>
            <Badge tone={policyStatusTone} dot>
              {getPolicyStatusLabel(evaluation.policyStatus)}
            </Badge>
          </div>

          {policy ? (
            <div className="mt-4 space-y-3">
              <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-slate-400">Policy on record</p>
                    <p className="mt-1 text-[14px] font-extrabold text-navy-950">{policy.planName}</p>
                    <p className="mt-0.5 text-[11.5px] font-semibold text-slate-600">
                      {policy.insurerName} · {policy.coverType} · Policy No. <span className="font-mono">{policy.policyNumber}</span>
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <Badge tone={CATEGORY_TONES[policy.insurerCategory]}>{INSURER_CATEGORY_LABELS[policy.insurerCategory]}</Badge>
                    <Badge tone={policy.source === 'marketplace' ? 'emerald' : 'navy'}>
                      {policy.source === 'marketplace' ? 'Activated from sme.bom.ae' : 'Uploaded existing policy'}
                    </Badge>
                  </div>
                </div>
                <div className="mt-3.5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  {[
                    ['Sum insured', formatLakhs(policy.sumInsuredLakhs)],
                    ['Annual premium', `₹${formatNumberIN(policy.annualPremiumRupees, 0)}`],
                    ['Policy start', formatDate(policy.startDate)],
                    ['Renewal date', formatDate(policy.renewalDate)],
                  ].map(([label, value]) => (
                    <div key={label} className="rounded-xl border border-slate-200 bg-white px-3 py-2.5">
                      <p className="text-[9.5px] font-extrabold uppercase tracking-[0.1em] text-slate-400">{label}</p>
                      <p className="mt-1 text-[15px] font-extrabold leading-tight text-navy-950">{value}</p>
                    </div>
                  ))}
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-slate-400">Add-ons</span>
                  {policy.addons.length > 0 ? (
                    policy.addons.map((addon) => (
                      <Badge key={addon} tone="navy">
                        {addon}
                      </Badge>
                    ))
                  ) : (
                    <span className="text-[11px] font-medium text-slate-500">None</span>
                  )}
                </div>
                <div className="mt-3 rounded-xl bg-white px-3 py-2.5 ring-1 ring-slate-200">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[9.5px] font-extrabold uppercase tracking-[0.1em] text-slate-400">Policy SHA-256 fingerprint</p>
                    <CopyButton text={policy.verificationHash} compact />
                  </div>
                  <p className="mt-1 break-all font-mono text-[10.5px] leading-relaxed text-slate-600">{policy.verificationHash}</p>
                  {policy.file && (
                    <p className="mt-1.5 text-[10.5px] font-medium text-slate-500">
                      File: {policy.file.name} · {formatBytesLabel(policy.file.size)} ·{' '}
                      {profile.docs.some((doc) => doc.id === policy.docId && doc.storagePath)
                        ? 'Stored in private Supabase Storage'
                        : 'Schedule metadata only'}
                    </p>
                  )}
                  {(() => {
                    const policyDoc = profile.docs.find((doc) => doc.id === policy.docId);
                    if (!policyDoc?.storagePath) return null;
                    return (
                      <Button
                        variant="emerald"
                        size="sm"
                        className="mt-2.5"
                        onClick={() => {
                          void openSignedDocument(policyDoc.storagePath ?? '').catch((error) => {
                            toast(error instanceof Error ? error.message : 'Could not open the signed file link.', 'error');
                          });
                        }}
                      >
                        <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                        View / Download File
                      </Button>
                    );
                  })()}
                </div>
              </div>

              <div
                className={cn(
                  'rounded-2xl border p-4',
                  evaluation.clauseStatus === 'active'
                    ? 'border-emerald-200 bg-emerald-50/60'
                    : 'border-amber-200 bg-amber-50/70',
                )}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-slate-500">Bank Hypothecation Clause (Loss Payee)</p>
                    <p className="mt-1 text-[12.5px] font-extrabold text-navy-950">{evaluation.clauseMessage}</p>
                  </div>
                  <Badge tone={clauseStatusTone(evaluation.clauseStatus)} dot>
                    {evaluation.clauseStatus === 'active' ? 'Clause active' : evaluation.clauseStatus === 'needs_update' ? 'Update required' : 'Clause missing'}
                  </Badge>
                </div>
                <p className="mt-2 text-[11px] font-medium text-slate-600">
                  Bank named in policy: <strong className="font-bold text-navy-950">{policy.hypothecation.bankName || '—'}</strong> · Loss Payee:{' '}
                  <strong className="font-bold text-navy-950">{policy.hypothecation.lossPayee || '—'}</strong>
                </p>
                <pre className="mt-2.5 whitespace-pre-wrap rounded-xl border border-slate-200/80 bg-white/80 px-3.5 py-3 font-sans text-[11px] leading-relaxed text-slate-700">
                  {policy.hypothecation.text}
                </pre>
              </div>
            </div>
          ) : (
            <div className="mt-4 flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-slate-50/60 px-6 py-8 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-navy-700 shadow-sm ring-1 ring-slate-200">
                <Umbrella className="h-5 w-5" aria-hidden="true" />
              </div>
              <p className="mt-3 text-[14px] font-extrabold text-navy-950">No active policy in the vault</p>
              <p className="mt-1 max-w-md text-[12px] leading-relaxed text-slate-500">
                Select a plan published for {requirement.coverType} below or upload the existing policy schedule. The bank requires a Loss Payee clause in favour of {requirement.hypothecationBankName}.
              </p>
            </div>
          )}
        </section>

        <div className="space-y-4 xl:col-span-5">
          {/* Coverage vs live stock */}
          <section className="card p-5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="text-[14.5px] font-extrabold tracking-tight text-navy-950">Sum insured vs live stock value</h3>
                <p className="mt-0.5 text-[11.5px] font-medium text-slate-500">Automatic underinsurance check from Stock &amp; DP Builder</p>
              </div>
              <Badge tone={coverageTone(evaluation.coverageStatus)} dot>
                {coverageLabel(evaluation.coverageStatus)}
              </Badge>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2.5">
              <div className="rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2.5">
                <p className="text-[9.5px] font-extrabold uppercase tracking-[0.1em] text-slate-400">Live stock value</p>
                <p className="mt-1 text-[19px] font-extrabold text-navy-950">{formatLakhs(liveStock)}</p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2.5">
                <p className="text-[9.5px] font-extrabold uppercase tracking-[0.1em] text-slate-400">Sum insured</p>
                <p className="mt-1 text-[19px] font-extrabold text-navy-950">{policy ? formatLakhs(policy.sumInsuredLakhs) : '—'}</p>
              </div>
            </div>
            {policy && liveStock > 0 && (
              <div className="mt-3">
                <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className={cn(
                      'h-full transition-all duration-700',
                      evaluation.coverageStatus === 'adequate'
                        ? 'bg-emerald-500'
                        : evaluation.coverageStatus === 'minor_underinsurance'
                          ? 'bg-amber-500'
                          : 'bg-red-500',
                    )}
                    style={{ width: `${Math.min(100, coveragePct)}%` }}
                  />
                  {coveragePct < 100 && <div className="h-full flex-1 bg-red-100" />}
                </div>
                <p className="mt-1.5 text-[10.5px] font-semibold text-slate-500">
                  Sum insured covers {formatNumberIN((policy.sumInsuredLakhs / liveStock) * 100, 0)}% of live stock
                  {evaluation.shortfallPct > 0 ? ` · shortfall ${formatNumberIN(evaluation.shortfallPct, 1)}% (${formatLakhs(evaluation.shortfallLakhs)})` : ''}.
                </p>
              </div>
            )}
            <div
              className={cn(
                'mt-3 rounded-2xl border px-3.5 py-3 text-[11.5px] leading-relaxed',
                evaluation.coverageStatus === 'adequate'
                  ? 'border-emerald-200 bg-emerald-50/60 text-emerald-950'
                  : evaluation.coverageStatus === 'minor_underinsurance'
                    ? 'border-amber-200 bg-amber-50/70 text-amber-950'
                    : 'border-red-200 bg-red-50/70 text-red-950',
              )}
            >
              <p className="flex items-start gap-2">
                {evaluation.coverageStatus === 'adequate' ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                ) : (
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                )}
                <span>{evaluation.underinsuranceMessage}</span>
              </p>
              <p className="mt-1.5 border-t border-current/10 pt-1.5 text-[10.5px] opacity-80">
                BSUS waives minor underinsurance only up to 15% (no proportionate deduction). BLUS has no such waiver. Live stock value comes from Stock &amp; DP Builder and updates automatically.
              </p>
            </div>
          </section>

          {/* Renewal + add-ons */}
          <section className="card p-5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="text-[14.5px] font-extrabold tracking-tight text-navy-950">Renewal &amp; add-on watch</h3>
                <p className="mt-0.5 text-[11.5px] font-medium text-slate-500">Upcoming renewal dates and bank-required add-ons</p>
              </div>
              <Badge
                tone={
                  evaluation.policyStatus === 'active'
                    ? 'emerald'
                    : evaluation.policyStatus === 'renewal_due'
                      ? 'amber'
                      : evaluation.policyStatus === 'expired'
                        ? 'red'
                        : 'slate'
                }
                dot
              >
                {policy ? `${evaluation.daysToRenewal} day${evaluation.daysToRenewal === 1 ? '' : 's'} to renewal` : 'No policy'}
              </Badge>
            </div>
            <div className="mt-3 space-y-2.5">
              <div
                className={cn(
                  'flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-[11.5px] leading-relaxed',
                  evaluation.renewalFlag
                    ? 'border-amber-200 bg-amber-50/70 text-amber-950'
                    : 'border-slate-200 bg-slate-50/60 text-slate-600',
                )}
              >
                <Clock className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                <span>
                  {policy
                    ? evaluation.policyStatus === 'expired'
                      ? `Policy expired on ${formatDate(policy.renewalDate)}. Renew immediately to keep the bank clause active.`
                      : evaluation.renewalFlag
                        ? `Renewal due on ${formatDate(policy.renewalDate)} — ${evaluation.daysToRenewal} day${evaluation.daysToRenewal === 1 ? '' : 's'} remaining. Request a renewal quote from the insurer before expiry to keep the Loss Payee clause continuous.`
                        : `Policy renews on ${formatDate(policy.renewalDate)} (${evaluation.daysToRenewal} days remaining). No immediate action needed.`
                    : 'No active policy — renewal tracking begins once a plan is activated or an existing policy is uploaded.'}
                </span>
              </div>
              <div
                className={cn(
                  'flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-[11.5px] leading-relaxed',
                  evaluation.missingAddons.length > 0
                    ? 'border-amber-200 bg-amber-50/70 text-amber-950'
                    : 'border-emerald-200 bg-emerald-50/60 text-emerald-950',
                )}
              >
                {evaluation.missingAddons.length > 0 ? (
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                )}
                <span>
                  {evaluation.missingAddons.length > 0
                    ? `Required add-on${evaluation.missingAddons.length === 1 ? '' : 's'} missing from the active policy: ${evaluation.missingAddons.join(', ')}. Ask the insurer for an endorsement.`
                    : policy
                      ? `All bank-required add-ons are present (${policy.addons.length > 0 ? policy.addons.join(', ') : 'none required'}).`
                      : `Bank requires: ${requirement.addons.length > 0 ? requirement.addons.join(', ') : 'no additional add-ons'}.`}
                </span>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button variant="secondary" size="sm" onClick={() => navigate('contact-desk')}>
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                Ask insurer via Contact Desk
              </Button>
              <Button variant="ghost" size="sm" onClick={() => navigate('stock-dp')}>
                Open Stock &amp; DP Builder
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            </div>
          </section>
        </div>
      </div>

      {/* Marketplace */}
      <section className="card overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-slate-100 px-5 py-5 sm:px-6 xl:flex-row xl:items-start xl:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-[16px] font-extrabold tracking-tight text-navy-950">Published Insurer Marketplace</h3>
              <Badge tone="emerald">Live · public.insurance_plans</Badge>
            </div>
            <p className="mt-1 max-w-3xl text-[12px] leading-relaxed text-slate-500">
              Plans are loaded live from <span className="font-mono">public.insurance_plans</span>. By default only <strong className="font-semibold text-navy-950">published plans matching the bank-insisted cover type ({COVER_TYPE_SHORT[requirement.coverType]})</strong> are shown — use “Browse all published plans” to see every published MSME plan. Compare annual premium and coverage, then select a plan to add the Bank Hypothecation Clause in favour of {requirement.hypothecationBankName}.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="emerald" dot>
              {publishedForCover.length} of {plansForCover.length} {browseAll ? 'published' : requirement.coverType} plans live
            </Badge>
            <Button variant={browseAll ? 'primary' : 'secondary'} size="sm" onClick={() => setBrowseAll((prev) => !prev)}>
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              {browseAll ? `Show only ${requirement.coverType} plans` : 'Browse all published plans'}
            </Button>
          </div>
        </div>

        <div className="flex flex-col gap-3 border-b border-slate-100 px-5 py-4 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap gap-1.5">
            {(['all', ...CATEGORY_ORDER] as Array<'all' | InsurerCategory>).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setCategory(key)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-[11.5px] font-bold transition',
                  category === key
                    ? 'bg-navy-900 text-white shadow-sm'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70 hover:text-navy-900',
                )}
              >
                {key === 'all' ? 'All published' : INSURER_CATEGORY_LABELS[key]}
                <span
                  className={cn(
                    'rounded-full px-1.5 py-0.5 text-[10px] font-extrabold leading-none',
                    category === key ? 'bg-white/15 text-emerald-200' : 'bg-white text-slate-500',
                  )}
                >
                  {categoryCounts[key]}
                </span>
              </button>
            ))}
          </div>
          <p className="text-[10.5px] font-medium text-slate-400">
            Required cover: <strong className="font-bold text-navy-950">{COVER_TYPE_SHORT[requirement.coverType]}</strong> · Bank: <strong className="font-bold text-navy-950">{requirement.hypothecationBankName}</strong>
          </p>
        </div>

        {visiblePlans.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-10 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-500">
              <Umbrella className="h-5 w-5" aria-hidden="true" />
            </div>
            <p className="mt-3 text-[14px] font-extrabold text-navy-950">No published plans in this view</p>
            <p className="mt-1 max-w-md text-[12px] leading-relaxed text-slate-500">
              No {browseAll ? 'published' : requirement.coverType} plan is currently live for this category. Try another category, browse all published plans, or ask your Bank / BRE
              Partner to publish a plan from their Insurer Marketplace Publisher.
            </p>
          </div>
        ) : (
          <div className="grid gap-4 p-5 sm:p-6 lg:grid-cols-2 xl:grid-cols-3">
            {visiblePlans.map((plan) => {
              const isCurrent = policy?.planId === plan.id;
              const isRecommended = recommendedPlan?.id === plan.id;
              const missingForPlan = requirement.addons.filter((addon) => !plan.addons.includes(addon));
              const indicativePremium = computePlanPremium(
                plan,
                Math.min(plan.maxSumInsuredLakhs, Math.max(plan.minSumInsuredLakhs, Math.ceil(evaluation.insurableAssetsLakhs))),
              );
              return (
                <article
                  key={plan.id}
                  className={cn(
                    'flex flex-col rounded-2xl border bg-white p-4 shadow-sm transition duration-200 hover:-translate-y-0.5 hover:shadow-lift',
                    isCurrent ? 'border-emerald-300 ring-1 ring-emerald-200' : 'border-slate-200/80',
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-navy-50 text-[9.5px] font-extrabold text-navy-800">
                        {plan.insurerShort}
                      </span>
                      <div>
                        <p className="text-[12.5px] font-extrabold leading-tight text-navy-950">{plan.insurerName}</p>
                        <p className="mt-0.5 text-[10.5px] font-semibold text-slate-500">{INSURER_CATEGORY_LABELS[plan.insurerCategory]}</p>
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <Badge tone={CATEGORY_TONES[plan.insurerCategory]}>{plan.coverType}</Badge>
                      {isCurrent && <Badge tone="emerald">Current plan</Badge>}
                    </div>
                  </div>

                  <p className="mt-3 text-[13px] font-extrabold leading-snug text-navy-950">{plan.planName}</p>
                  <p className="mt-1 flex items-center gap-1 text-[10px] font-bold text-emerald-700">
                    <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                    Published on sme.bom.ae
                  </p>
                  {isRecommended && (
                    <p className="mt-2 inline-flex w-fit items-center gap-1 rounded-md bg-emerald-50 px-2 py-1 text-[10px] font-extrabold text-emerald-800 ring-1 ring-inset ring-emerald-600/15">
                      <Sparkles className="h-3 w-3" aria-hidden="true" />
                      Recommended for {requirementLabel(requirement.coverType)} · {requirement.hypothecationBankName}
                    </p>
                  )}

                  <div className="mt-3.5 grid grid-cols-2 gap-2.5">
                    <div className="rounded-xl bg-slate-50 px-3 py-2.5">
                      <p className="text-[9.5px] font-extrabold uppercase tracking-[0.1em] text-slate-400">Annual premium</p>
                      <p className="mt-1 text-[19px] font-extrabold leading-none text-navy-950">₹{formatNumberIN(indicativePremium, 0)}</p>
                      <p className="mt-1 text-[9.5px] font-medium text-slate-400">indicative at {formatLakhs(Math.max(plan.minSumInsuredLakhs, Math.min(plan.maxSumInsuredLakhs, Math.ceil(evaluation.insurableAssetsLakhs))))} sum insured</p>
                    </div>
                    <div className="rounded-xl bg-slate-50 px-3 py-2.5">
                      <p className="text-[9.5px] font-extrabold uppercase tracking-[0.1em] text-slate-400">Coverage limit</p>
                      <p className="mt-1 text-[19px] font-extrabold leading-none text-navy-950">up to {plan.maxSumInsuredLakhs >= 100 ? formatLakhs(plan.maxSumInsuredLakhs) : `${plan.maxSumInsuredLakhs} L`}</p>
                      <p className="mt-1 text-[9.5px] font-medium text-slate-400">min {formatLakhs(plan.minSumInsuredLakhs)} · list ₹{formatNumberIN(plan.annualPremiumRupees, 0)}/yr</p>
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {plan.addons.map((addon) => (
                      <span key={addon} className="rounded-md bg-navy-50 px-2 py-1 text-[10px] font-bold text-navy-800">
                        {addon}
                      </span>
                    ))}
                    {plan.addons.length === 0 && <span className="text-[10.5px] font-medium text-slate-500">Base cover only</span>}
                  </div>
                  {missingForPlan.length > 0 && (
                    <p className="mt-2 text-[10px] font-semibold leading-relaxed text-amber-700">
                      Bank add-on not bundled: {missingForPlan.join(', ')} — request endorsement after activation.
                    </p>
                  )}

                  <ul className="mt-3 flex-1 space-y-1.5 border-t border-slate-100 pt-3">
                    {plan.highlights.map((highlight) => (
                      <li key={highlight} className="flex items-start gap-1.5 text-[10.5px] leading-snug text-slate-600">
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-300" aria-hidden="true" />
                        <span>{highlight}</span>
                      </li>
                    ))}
                  </ul>

                  <Button
                    variant={isCurrent ? 'secondary' : 'primary'}
                    size="sm"
                    className="mt-4 w-full"
                    onClick={() => setActivatePlan(plan)}
                  >
                    <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    {isCurrent ? 'Re-select Plan & Update Clause' : 'Select Plan & Add Bank Hypothecation Clause'}
                  </Button>
                </article>
              );
            })}
          </div>
        )}
        <div className="border-t border-slate-100 bg-slate-50/50 px-5 py-3 text-[11px] leading-relaxed text-slate-500 sm:px-6">
          Live marketplace: plan names, cover types, maximum cover and publication status come from Supabase (<span className="font-mono">public.insurance_plans</span>); premiums are indicative and
          subject to insurer underwriting. The Bank Hypothecation (Loss Payee) clause is added to the policy schedule automatically when you activate a plan.
        </div>
      </section>

      <p className="text-[11px] leading-relaxed text-slate-400">
        Sandbox note: insurance plans, premiums, policy numbers, insurer contacts and publication status are simulated. BSUS applies to insurable assets up to ₹5 Cr (with minor-underinsurance waiver up to 15%); BLUS applies from ₹5 Cr to ₹50 Cr. Always confirm the final policy wording, sum insured and Loss Payee clause with the insurer and lender before disbursement.
      </p>

      {/* Activation modal */}
      <Modal
        open={Boolean(activatePlan)}
        onClose={() => {
          if (!activating) setActivatePlan(null);
        }}
        title="Select Plan & Add Bank Hypothecation Clause"
        subtitle={
          activatePlan
            ? `${activatePlan.insurerName} · ${activatePlan.planName} · ${COVER_TYPE_SHORT[activatePlan.coverType]}`
            : undefined
        }
        icon={<Umbrella className="h-5 w-5" aria-hidden="true" />}
        size="lg"
        hideClose={activating}
        closeOnBackdrop={!activating}
        footer={
          <>
            <Button variant="secondary" onClick={() => setActivatePlan(null)} disabled={activating}>
              Cancel
            </Button>
            <Button variant="emerald" onClick={() => void handleActivate()} disabled={!activationSumValid || activating}>
              {activating ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <BadgeCheck className="h-4 w-4" aria-hidden="true" />}
              {activating ? 'Activating policy…' : 'Activate Policy & Add Clause'}
            </Button>
          </>
        }
      >
        {activatePlan && (
          <div className="space-y-4">
            <div className="rounded-2xl border border-navy-100 bg-navy-50/50 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-navy-600">Selected plan</p>
                  <p className="mt-1 text-[14px] font-extrabold text-navy-950">{activatePlan.planName}</p>
                  <p className="mt-0.5 text-[11.5px] font-semibold text-slate-600">
                    {activatePlan.insurerName} · {INSURER_CATEGORY_LABELS[activatePlan.insurerCategory]} · {activatePlan.coverType}
                  </p>
                </div>
                <Badge tone="emerald">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Published on sme.bom.ae
                </Badge>
              </div>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1 block text-[11.5px] font-bold text-slate-700">Sum insured (₹ Lakhs)</span>
                  <input
                    type="number"
                    min={activatePlan.minSumInsuredLakhs}
                    max={activatePlan.maxSumInsuredLakhs}
                    step="any"
                    value={sumInsuredInput}
                    onChange={(event) => setSumInsuredInput(event.target.value)}
                    className="field h-10 py-2 text-right font-mono text-[13px] font-bold"
                  />
                  <span className="mt-1 block text-[10.5px] font-medium text-slate-500">
                    Allowed {formatLakhs(activatePlan.minSumInsuredLakhs)} – {formatLakhs(activatePlan.maxSumInsuredLakhs)} · insurable assets {formatLakhs(evaluation.insurableAssetsLakhs)}
                  </span>
                </label>
                <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5">
                  <p className="text-[9.5px] font-extrabold uppercase tracking-[0.1em] text-slate-400">Indicative annual premium</p>
                  <p className="mt-1 text-[20px] font-extrabold leading-none text-navy-950">
                    {activationSumValid ? `₹${formatNumberIN(activationPremium, 0)}` : '—'}
                  </p>
                  <p className="mt-1 text-[10.5px] font-medium text-slate-500">Scales with sum insured; final premium subject to insurer underwriting.</p>
                </div>
              </div>
              {!activationSumValid && (
                <p className="mt-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[11.5px] font-semibold text-red-800">
                  Enter a sum insured between {formatLakhs(activatePlan.minSumInsuredLakhs)} and {formatLakhs(activatePlan.maxSumInsuredLakhs)}.
                </p>
              )}
              {activationSumValid && (
                <p
                  className={cn(
                    'mt-2.5 flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-[11.5px] font-semibold leading-relaxed',
                    activationCoverageOk
                      ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
                      : 'border-red-200 bg-red-50/70 text-red-900',
                  )}
                >
                  {activationCoverageOk ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                  ) : (
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  )}
                  <span>
                    {parsedSumInsured >= evaluation.stockValueLakhs
                      ? `Sum insured of ${formatLakhs(parsedSumInsured)} covers the live stock value of ${formatLakhs(evaluation.stockValueLakhs)}.`
                      : activatePlan.coverType === 'BSUS' && activationShortfallPct <= 15
                        ? `Shortfall of ${formatNumberIN(activationShortfallPct, 1)}% is within the BSUS 15% minor-underinsurance waiver — no proportionate deduction, but top-up is recommended.`
                        : `Sum insured is below the live stock value of ${formatLakhs(evaluation.stockValueLakhs)} by ${formatNumberIN(activationShortfallPct, 1)}%. Underinsurance will be flagged in the BRE pack.`}
                  </span>
                </p>
              )}
            </div>

            {activationMissingAddons.length > 0 && (
              <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-[11.5px] leading-relaxed text-amber-950">
                <strong className="font-bold">Add-on note:</strong> the bank requires {activationMissingAddons.join(', ')}, which this plan does not bundle. You can activate the plan and request the add-on endorsement from the insurer via Contact Desk.
              </div>
            )}

            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-emerald-800">Bank Hypothecation Clause (Loss Payee) to be added</p>
                  <p className="mt-1 text-[11.5px] font-semibold text-slate-600">
                    In favour of <strong className="font-bold text-navy-950">{requirement.hypothecationBankName}</strong> · Loss Payee: <strong className="font-bold text-navy-950">{requirement.hypothecationBankName}</strong>
                  </p>
                </div>
                <CopyButton text={activationClauseText} label="Copy clause" />
              </div>
              <pre className="mt-2.5 whitespace-pre-wrap rounded-xl border border-emerald-200/80 bg-white/85 px-3.5 py-3 font-sans text-[11px] leading-relaxed text-slate-700">
                {activationClauseText}
              </pre>
            </div>
            <p className="text-[11px] leading-relaxed text-slate-500">
              On activation, a verified policy schedule with SHA-256 fingerprint is added to the Active Policy Vault and Document Locker, the Loss Payee clause is marked active, and the policy appears in the Bank / BRE Partner pack if the Insurance consent scope is active.
            </p>
          </div>
        )}
      </Modal>

      {/* Upload existing policy modal */}
      <Modal
        open={uploadOpen}
        onClose={() => {
          if (!upBusy) setUploadOpen(false);
        }}
        title="Upload existing policy"
        subtitle="Upload the policy schedule (PDF, JPG or PNG). SHA-256 is computed in your browser; the file never leaves this device."
        icon={<Upload className="h-5 w-5" aria-hidden="true" />}
        size="xl"
        hideClose={upBusy}
        closeOnBackdrop={!upBusy}
        footer={
          <>
            <Button variant="secondary" onClick={() => setUploadOpen(false)} disabled={upBusy}>
              Cancel
            </Button>
            <Button variant="emerald" onClick={() => void handleUploadPolicy()} disabled={upBusy || !policyFile}>
              {upBusy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <ShieldCheck className="h-4 w-4" aria-hidden="true" />}
              {upBusy ? 'Hashing & saving…' : 'Upload, Hash & Verify Policy'}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {upError && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[12px] font-semibold leading-relaxed text-red-800" role="alert">
              {upError}
            </div>
          )}

          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) acceptPolicyFile(file);
              event.target.value = '';
            }}
          />
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="sr-only"
            aria-label="Scan insurance policy with camera"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) acceptPolicyFile(file);
              event.target.value = '';
            }}
          />

          {!policyFile ? (
            <div
              onDragOver={(event) => {
                event.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={handlePolicyDrop}
              className={cn(
                'flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-7 text-center transition',
                dragActive ? 'border-emerald-500 bg-emerald-50/70' : 'border-slate-300 bg-white hover:border-navy-300 hover:bg-slate-50/60',
              )}
            >
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-navy-50 text-navy-800">
                <Upload className="h-5 w-5" aria-hidden="true" />
              </div>
              <p className="mt-3 text-[13px] font-extrabold text-navy-950">Drop the existing policy here, or browse</p>
              <p className="mt-1 text-[11.5px] text-slate-500">PDF, JPG, JPEG or PNG · up to 10 MB</p>
              <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-navy-900 shadow-sm transition hover:border-navy-400 hover:bg-slate-50"
                >
                  <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                  Choose policy file
                </button>
                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2 text-xs font-extrabold text-emerald-800 shadow-sm transition hover:border-emerald-400 hover:bg-emerald-100"
                >
                  <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                  Scan with Camera
                </button>
              </div>
              <p className="mt-2 text-[10px] font-medium text-slate-400">On mobile, “Scan with Camera” opens your rear camera to photograph the policy schedule directly.</p>
            </div>
          ) : (
            <div className="flex items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/60 px-4 py-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white text-emerald-700 shadow-sm ring-1 ring-emerald-100">
                <FileText className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-extrabold text-navy-950">{policyFile.name}</p>
                <p className="mt-0.5 text-[11.5px] text-slate-500">
                  {formatBytesLabel(policyFile.size)} · {policyFile.type || mimeFromName(policyFile.name)}
                </p>
              </div>
              <Button variant="secondary" size="sm" onClick={() => fileInputRef.current?.click()} disabled={upBusy}>
                Replace
              </Button>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className="block">
              <span className="mb-1 block text-[11.5px] font-bold text-slate-700">Insurer</span>
              <select
                value={upInsurer}
                onChange={(event) => setUpInsurer(event.target.value)}
                className="field h-10 py-2 text-[12.5px] font-bold"
              >
                {Object.keys(INSURER_CONTACTS).map((insurer) => (
                  <option key={insurer} value={insurer}>
                    {insurer}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-[11.5px] font-bold text-slate-700">Policy number</span>
              <input
                type="text"
                value={upPolicyNumber}
                onChange={(event) => setUpPolicyNumber(event.target.value)}
                className="field h-10 py-2 font-mono text-[12px] font-semibold"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11.5px] font-bold text-slate-700">Cover type</span>
              <select
                value={upCoverType}
                onChange={(event) => setUpCoverType(event.target.value as InsuranceCoverType)}
                className="field h-10 py-2 text-[12.5px] font-bold"
              >
                <option value="BSUS">BSUS — up to ₹5 Cr</option>
                <option value="BLUS">BLUS — ₹5 Cr to ₹50 Cr</option>
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-[11.5px] font-bold text-slate-700">Sum insured (₹ Lakhs)</span>
              <input
                type="number"
                min={1}
                step="any"
                value={upSumInsured}
                onChange={(event) => setUpSumInsured(event.target.value)}
                className="field h-10 py-2 text-right font-mono text-[12.5px] font-semibold"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11.5px] font-bold text-slate-700">Annual premium (₹)</span>
              <input
                type="number"
                min={0}
                step="any"
                value={upPremium}
                onChange={(event) => setUpPremium(event.target.value)}
                className="field h-10 py-2 text-right font-mono text-[12.5px] font-semibold"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11.5px] font-bold text-slate-700">Policy start date</span>
              <input
                type="date"
                value={upStartDate}
                onChange={(event) => setUpStartDate(event.target.value)}
                className="field h-10 py-2 text-[12.5px] font-semibold"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11.5px] font-bold text-slate-700">Renewal date</span>
              <input
                type="date"
                value={upRenewalDate}
                onChange={(event) => setUpRenewalDate(event.target.value)}
                className="field h-10 py-2 text-[12.5px] font-semibold"
              />
            </label>
            <div className="sm:col-span-2">
              <span className="mb-1 block text-[11.5px] font-bold text-slate-700">Add-ons in policy</span>
              <div className="flex flex-wrap gap-2">
                {INSURANCE_ADDONS.map((addon) => {
                  const checked = upAddons.has(addon);
                  return (
                    <label
                      key={addon}
                      className={cn(
                        'inline-flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-[11.5px] font-bold transition',
                        checked ? 'border-navy-200 bg-navy-50 text-navy-900' : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300',
                      )}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setUpAddons((prev) => {
                            const next = new Set(prev);
                            if (next.has(addon)) next.delete(addon);
                            else next.add(addon);
                            return next;
                          })
                        }
                        className="h-4 w-4 rounded border-slate-300 accent-emerald-600"
                      />
                      {addon}
                    </label>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[12.5px] font-extrabold text-navy-950">Bank Hypothecation Clause (Loss Payee)</p>
                <p className="mt-0.5 text-[11px] font-medium leading-relaxed text-slate-500">
                  Confirm the uploaded policy includes a Loss Payee clause. The bank requirement is in favour of {requirement.hypothecationBankName}.
                </p>
              </div>
              <Toggle checked={upClauseIncluded} onChange={setUpClauseIncluded} label="Bank Hypothecation Clause included" />
            </div>
            {upClauseIncluded && (
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1 block text-[11px] font-bold text-slate-600">Hypothecation bank name in policy</span>
                  <input
                    type="text"
                    value={upClauseBank}
                    onChange={(event) => setUpClauseBank(event.target.value)}
                    className="field h-9 py-1.5 text-[12px] font-semibold"
                  />
                </label>
                <div className="sm:col-span-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-slate-400">Clause preview</span>
                    <CopyButton text={uploadClausePreview} compact />
                  </div>
                  <pre className="mt-1 max-h-36 overflow-auto whitespace-pre-wrap rounded-xl border border-slate-200 bg-white px-3 py-2.5 font-sans text-[10.5px] leading-relaxed text-slate-600">
                    {uploadClausePreview}
                  </pre>
                </div>
              </div>
            )}
          </div>
        </div>
      </Modal>
    </div>
  );
}

function requirementLabel(coverType: InsuranceCoverType): string {
  return coverType === 'BSUS' ? 'BSUS' : 'BLUS';
}

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BadgeCheck,
  Building2,
  CheckCircle2,
  ExternalLink,
  Landmark,
  Loader2,
  MapPin,
  ShieldCheck,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  UDYAM_VERIFY_URL,
  crossCheckPanGstinEntity,
  decodeCin,
  msmeEligibilityBadge,
  validateUdyam,
} from '../lib/govPublicApis';
import { validateGstin, verifyIfsc, verifyPin, type IfscResult, type PinResult } from '../lib/indiaVerify';
import { Button, Modal, cn } from './ui';

const ENTITY_TYPES = ['Proprietorship', 'Partnership', 'Pvt Ltd', 'LLP'] as const;

export function AddBusinessModal({
  open = true,
  onClose,
  variant = 'modal',
}: {
  open?: boolean;
  onClose?: () => void;
  variant?: 'modal' | 'inline';
}) {
  const { createBusiness } = useApp();
  const [name, setName] = useState('');
  const [gstin, setGstin] = useState('');
  const [entityType, setEntityType] = useState<string>('Proprietorship');
  const [pincode, setPincode] = useState('');
  const [addressLine, setAddressLine] = useState('');
  const [ifsc, setIfsc] = useState('');
  const [assignedCaEmail, setAssignedCaEmail] = useState('');
  const [udyam, setUdyam] = useState('');
  const [cin, setCin] = useState('');
  const [pinResult, setPinResult] = useState<PinResult | null>(null);
  const [pinBusy, setPinBusy] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);
  const [ifscResult, setIfscResult] = useState<IfscResult | null>(null);
  const [ifscBusy, setIfscBusy] = useState(false);
  const [ifscError, setIfscError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const lastPinLookup = useRef('');
  const lastIfscLookup = useRef('');

  const active = variant === 'inline' ? true : open;

  useEffect(() => {
    if (!active) return;
    setName('');
    setGstin('');
    setEntityType('Proprietorship');
    setPincode('');
    setAddressLine('');
    setIfsc('');
    setAssignedCaEmail('');
    setUdyam('');
    setCin('');
    setPinResult(null);
    setPinError(null);
    setPinBusy(false);
    setIfscResult(null);
    setIfscError(null);
    setIfscBusy(false);
    setSubmitting(false);
    setSubmitError(null);
    lastPinLookup.current = '';
    lastIfscLookup.current = '';
  }, [active]);

  const normalizedGstin = gstin.trim().toUpperCase().replace(/\s+/g, '');
  const gstinCheck = useMemo(() => validateGstin(normalizedGstin), [normalizedGstin]);
  const showGstinFeedback = normalizedGstin.length >= 2;
  const caEmailValid = !assignedCaEmail.trim() || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(assignedCaEmail.trim());
  const udyamCheck = useMemo(() => validateUdyam(udyam), [udyam]);
  const msmeBadge = useMemo(() => msmeEligibilityBadge(udyamCheck.valid), [udyamCheck.valid]);
  const panCrossCheck = useMemo(
    () => crossCheckPanGstinEntity(gstinCheck.pan, gstinCheck.pan ? normalizedGstin : '', entityType),
    [gstinCheck.pan, normalizedGstin, entityType],
  );
  const cinCheck = useMemo(() => decodeCin(cin), [cin]);
  const udyamInvalid = udyam.trim().length > 0 && !udyamCheck.valid;
  const cinInvalid = cin.trim().length > 0 && !cinCheck.valid;
  const showPanCrossCheck = normalizedGstin.length === 15 && gstinCheck.valid && Boolean(panCrossCheck.reasons.length > 0);
  const suggestedEntityType = panCrossCheck.expectedEntityCode
    ? panCrossCheck.expectedEntityCode === 'C'
      ? 'Pvt Ltd'
      : panCrossCheck.expectedEntityCode === 'P'
        ? 'Proprietorship'
        : panCrossCheck.expectedEntityCode === 'F'
          ? entityType === 'LLP'
            ? 'LLP'
            : 'Partnership'
          : null
    : null;

  const runPinLookup = async (value: string) => {
    const clean = value.trim();
    if (!/^[1-9][0-9]{5}$/.test(clean)) {
      setPinError('Enter a valid 6-digit Indian PIN code (e.g. 411001 or 110001).');
      setPinResult(null);
      return;
    }
    if (lastPinLookup.current === clean && pinResult?.pin === clean) return;
    lastPinLookup.current = clean;
    setPinBusy(true);
    setPinError(null);
    try {
      const result = await verifyPin(clean);
      if (lastPinLookup.current !== clean) return;
      if (result.state === '—') {
        setPinResult(result);
        setPinError(result.note ?? 'PIN code not found. Check the 6-digit PIN and try again.');
      } else {
        setPinResult(result);
      }
    } catch (error) {
      if (lastPinLookup.current !== clean) return;
      setPinResult(null);
      setPinError(error instanceof Error ? error.message : 'PIN lookup failed.');
    } finally {
      if (lastPinLookup.current === clean) setPinBusy(false);
    }
  };

  const runIfscLookup = async (value: string) => {
    const clean = value.trim().toUpperCase();
    if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(clean)) {
      setIfscError('Enter a valid 11-character IFSC (e.g. HDFC0000240 or SBIN0000300).');
      setIfscResult(null);
      return;
    }
    if (lastIfscLookup.current === clean && ifscResult?.ifsc === clean) return;
    lastIfscLookup.current = clean;
    setIfscBusy(true);
    setIfscError(null);
    try {
      const result = await verifyIfsc(clean);
      if (lastIfscLookup.current !== clean) return;
      setIfscResult(result);
      if (!result.bank || result.bank.startsWith('Bank code')) {
        setIfscError('IFSC could not be verified. Check the 11-character code and try again.');
      }
    } catch (error) {
      if (lastIfscLookup.current !== clean) return;
      setIfscResult(null);
      setIfscError(error instanceof Error ? error.message : 'IFSC lookup failed.');
    } finally {
      if (lastIfscLookup.current === clean) setIfscBusy(false);
    }
  };

  useEffect(() => {
    if (!active) return;
    const clean = pincode.trim();
    if (!/^[1-9][0-9]{5}$/.test(clean)) {
      setPinResult(null);
      setPinError(null);
      lastPinLookup.current = '';
      return;
    }
    if (lastPinLookup.current === clean) return;
    const timer = window.setTimeout(() => {
      void runPinLookup(clean);
    }, 350);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pincode, active]);

  useEffect(() => {
    if (!active) return;
    const clean = ifsc.trim().toUpperCase();
    if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(clean)) {
      setIfscResult(null);
      setIfscError(null);
      lastIfscLookup.current = '';
      return;
    }
    if (lastIfscLookup.current === clean) return;
    const timer = window.setTimeout(() => {
      void runIfscLookup(clean);
    }, 350);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ifsc, active]);

  const pinState = pinResult && pinResult.state !== '—' ? pinResult.state : '';
  const gstinState = gstinCheck.valid ? gstinCheck.stateName : '';
  const stateMismatch = Boolean(pinState && gstinState && pinState.toLowerCase() !== gstinState.toLowerCase());
  const pinOk = Boolean(pinResult && pinResult.state !== '—' && !pinBusy);
  const ifscOk = Boolean(ifscResult && ifscResult.bank && !ifscResult.bank.startsWith('Bank code') && !ifscBusy);
  const canSubmit =
    name.trim().length >= 2 &&
    gstinCheck.valid &&
    Boolean(entityType) &&
    pinOk &&
    ifscOk &&
    caEmailValid &&
    !udyamInvalid &&
    !cinInvalid &&
    !submitting;

  const handleSubmit = async () => {
    setSubmitError(null);
    if (!canSubmit || !pinResult || !ifscResult) return;
    setSubmitting(true);
    try {
      await createBusiness({
        name: name.trim(),
        gstin: gstinCheck.normalized,
        pan: gstinCheck.pan,
        entityType,
        pincode: pincode.trim(),
        city:
          pinResult.district && pinResult.district !== '—'
            ? pinResult.district
            : pinResult.postOffice !== '—'
              ? pinResult.postOffice
              : pinResult.state,
        state: gstinState || pinResult.state,
        addressLine: addressLine.trim(),
        ifsc: ifscResult.ifsc,
        bankName: ifscResult.bank,
        branch: ifscResult.branch,
        assignedCaEmail: assignedCaEmail.trim() || undefined,
        udyam: udyamCheck.valid ? udyamCheck.normalized : undefined,
        cin: cinCheck.valid ? cinCheck.normalized : undefined,
      });
      onClose?.();
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : 'Could not create the business locker.');
    } finally {
      setSubmitting(false);
    }
  };

  const formBody = (
    <div className="space-y-4">
      <div className="flex items-start gap-2.5 rounded-2xl border border-navy-100 bg-navy-50/60 px-4 py-3 text-[11.5px] leading-relaxed text-navy-900">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-navy-700" aria-hidden="true" />
        <span>
          A new locker starts with zero financials and no documents. Everything you add is saved to your private Supabase locker
          (<span className="font-mono">sme_lockers</span>, row-level secured to your account) and can be shared with a CA or consented bank at any time.
        </span>
      </div>

      {submitError && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[12px] font-semibold text-red-800" role="alert">
          {submitError}
        </div>
      )}

      <div className="grid gap-3.5 sm:grid-cols-2">
        <label className="block sm:col-span-2">
          <span className="mb-1 block text-[11.5px] font-bold text-slate-700">
            Business / legal name <span className="text-red-500">*</span>
          </span>
          <input
            type="text"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="e.g. Sunrise Components Pvt Ltd"
            className="field h-10 py-2 text-[12.5px] font-semibold"
            autoFocus={variant === 'modal'}
          />
        </label>

        <label className="block">
          <span className="mb-1 block text-[11.5px] font-bold text-slate-700">
            GSTIN <span className="text-red-500">*</span>
          </span>
          <input
            type="text"
            value={gstin}
            onChange={(event) => setGstin(event.target.value.toUpperCase())}
            placeholder="27AAPFU0939F1ZV"
            maxLength={15}
            spellCheck={false}
            className={cn(
              'field h-10 py-2 font-mono text-[12.5px] font-bold uppercase tracking-wide',
              normalizedGstin.length === 15 && (gstinCheck.valid ? 'border-emerald-400' : 'border-red-300'),
            )}
          />
          <span className="mt-1 block text-[10.5px] font-medium text-slate-500">
            15 characters · official Mod-36 checksum + embedded PAN validation.
          </span>
        </label>

        <label className="block">
          <span className="mb-1 block text-[11.5px] font-bold text-slate-700">
            Entity type <span className="text-red-500">*</span>
          </span>
          <select
            value={entityType}
            onChange={(event) => setEntityType(event.target.value)}
            className="field h-10 py-2 text-[12.5px] font-bold"
            style={{ height: 40 }}
          >
            {ENTITY_TYPES.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
          <span className="mt-1 block text-[10.5px] font-medium text-slate-500">
            ROC / MCA checklist items apply automatically to Pvt Ltd and LLP.
          </span>
        </label>

        {showGstinFeedback && (
          <div
            className={cn(
              'rounded-2xl border px-3.5 py-3 text-[11.5px] leading-relaxed sm:col-span-2',
              gstinCheck.valid
                ? 'border-emerald-200 bg-emerald-50/70 text-emerald-950'
                : 'border-amber-200 bg-amber-50/70 text-amber-950',
            )}
          >
            {gstinCheck.valid ? (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <span className="inline-flex items-center gap-1.5 font-extrabold text-emerald-800">
                  <BadgeCheck className="h-4 w-4" aria-hidden="true" />
                  GSTIN valid
                </span>
                <span>
                  PAN extracted: <strong className="font-mono font-extrabold">{gstinCheck.pan}</strong>
                </span>
                <span>
                  State: <strong className="font-bold">{gstinCheck.stateName}</strong> ({gstinCheck.stateCode})
                </span>
              </div>
            ) : (
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <div>
                  <p className="font-extrabold">GSTIN validation</p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[11px]">
                    {(gstinCheck.reasons.length > 0 ? gstinCheck.reasons : ['Keep typing the 15-character GSTIN.'])
                      .slice(0, 3)
                      .map((reason) => (
                        <li key={reason}>{reason}</li>
                      ))}
                  </ul>
                  {normalizedGstin.length === 15 && gstinCheck.panValid && (
                    <p className="mt-1">
                      PAN extracted: <strong className="font-mono font-extrabold">{gstinCheck.pan}</strong>
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {showPanCrossCheck && (
          <div className="rounded-2xl border border-amber-200 bg-amber-50/80 px-3.5 py-3 text-[11.5px] leading-relaxed text-amber-950 sm:col-span-2" role="alert">
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
              <div>
                <p className="font-extrabold">PAN entity-type mismatch flagged</p>
                <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[11px]">
                  {panCrossCheck.reasons.map((reason) => (
                    <li key={reason}>{reason}</li>
                  ))}
                </ul>
                <p className="mt-1 text-[10.5px] text-amber-900/80">
                  PAN {panCrossCheck.pan.normalized} decodes to <strong>{panCrossCheck.pan.entityLabel}</strong> from its 4th character &ldquo;
                  {panCrossCheck.pan.entityCode}&rdquo;. Cross-checked against GSTIN embedded PAN {panCrossCheck.gstinPan} and selected entity type{' '}
                  {entityType}.
                </p>
                {suggestedEntityType && suggestedEntityType !== entityType && (ENTITY_TYPES as readonly string[]).includes(suggestedEntityType) && (
                  <button
                    type="button"
                    onClick={() => setEntityType(suggestedEntityType)}
                    className="mt-1.5 rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-[10.5px] font-extrabold text-amber-900 transition hover:bg-amber-100"
                  >
                    Set entity type to {suggestedEntityType}
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        <div>
          <label className="block">
            <span className="mb-1 flex items-center justify-between gap-2 text-[11.5px] font-bold text-slate-700">
              <span>
                Udyam Registration Number <span className="font-medium text-slate-400">(optional)</span>
              </span>
              <a href={UDYAM_VERIFY_URL} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[10px] font-extrabold text-emerald-700 hover:underline">
                Verify on Udyam
                <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
              </a>
            </span>
            <input
              type="text"
              value={udyam}
              onChange={(event) => setUdyam(event.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 19))}
              placeholder="UDYAM-MH-03-0001234"
              spellCheck={false}
              className={cn(
                'field h-10 py-2 font-mono text-[12.5px] font-bold uppercase tracking-[0.06em]',
                udyam.trim() && (udyamCheck.valid ? 'border-emerald-400' : 'border-amber-300'),
              )}
            />
          </label>
          <div className="mt-1.5 text-[10.5px] leading-relaxed">
            {!udyam.trim() && <p className="text-slate-500">Format UDYAM-XX-00-0000000 · validated with State / UT code.</p>}
            {udyam.trim() && udyamCheck.valid && (
              <p className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-2.5 py-2 text-emerald-950">
                <strong className="font-extrabold">MSME · PSL eligible · CGTMSE</strong> — {msmeBadge.detail}
              </p>
            )}
            {udyamInvalid && (
              <p className="rounded-xl border border-amber-200 bg-amber-50/70 px-2.5 py-2 text-amber-900">
                {udyamCheck.reasons[0] ?? 'Invalid Udyam number.'}
              </p>
            )}
          </div>
        </div>

        <div>
          <label className="block">
            <span className="mb-1 block text-[11.5px] font-bold text-slate-700">
              CIN <span className="font-medium text-slate-400">(optional · Pvt Ltd / Public Ltd)</span>
            </span>
            <input
              type="text"
              value={cin}
              onChange={(event) => setCin(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 21))}
              placeholder="U29100MH1998PTC123456"
              spellCheck={false}
              className={cn(
                'field h-10 py-2 font-mono text-[12.5px] font-bold uppercase tracking-[0.06em]',
                cin.trim() && (cinCheck.valid ? 'border-emerald-400' : 'border-amber-300'),
              )}
            />
          </label>
          <div className="mt-1.5 text-[10.5px] leading-relaxed">
            {!cin.trim() && <p className="text-slate-500">21-character MCA CIN — decodes listing status, State, incorporation year and ownership type.</p>}
            {cin.trim() && cinCheck.valid && (
              <p className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-2.5 py-2 text-emerald-950">
                <strong className="font-extrabold">{cinCheck.ownershipType}</strong> · {cinCheck.listingStatus} · incorporated {cinCheck.incorporationYear} ·{' '}
                {cinCheck.stateName}
              </p>
            )}
            {cinInvalid && (
              <p className="rounded-xl border border-amber-200 bg-amber-50/70 px-2.5 py-2 text-amber-900">{cinCheck.reasons[0] ?? 'Invalid CIN.'}</p>
            )}
          </div>
        </div>

        <div>
          <label className="block">
            <span className="mb-1 block text-[11.5px] font-bold text-slate-700">
              PIN code <span className="text-red-500">*</span>
            </span>
            <div className="relative">
              <input
                type="text"
                inputMode="numeric"
                value={pincode}
                onChange={(event) => setPincode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="411001"
                maxLength={6}
                className={cn(
                  'field h-10 py-2 pr-10 font-mono text-[12.5px] font-bold tracking-wide',
                  pinOk ? 'border-emerald-400' : pinError ? 'border-amber-300' : '',
                )}
              />
              <span className="absolute right-3 top-1/2 -translate-y-1/2">
                {pinBusy ? (
                  <Loader2 className="h-4 w-4 animate-spin text-slate-400" aria-hidden="true" />
                ) : pinOk ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                ) : (
                  <MapPin className="h-4 w-4 text-slate-300" aria-hidden="true" />
                )}
              </span>
            </div>
          </label>
          <div className="mt-1.5 text-[10.5px] leading-relaxed">
            {pinBusy && <p className="text-slate-500">Looking up PIN code via India Post…</p>}
            {!pinBusy && pinResult && pinResult.state !== '—' && (
              <p className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-2.5 py-2 text-emerald-950">
                <strong className="font-bold">{pinResult.postOffice}</strong> · {pinResult.district}, {pinResult.state}
                <span className="mt-0.5 block text-[10px] font-semibold text-emerald-700">
                  {pinResult.source === 'live' ? 'Live India Post lookup' : 'Offline cache fallback'}
                  {pinResult.branchType ? ` · ${pinResult.branchType}` : ''}
                </span>
              </p>
            )}
            {!pinBusy && pinError && <p className="rounded-xl border border-amber-200 bg-amber-50/70 px-2.5 py-2 text-amber-900">{pinError}</p>}
            {!pinBusy && !pinResult && !pinError && (
              <p className="text-slate-500">6-digit PIN · live India Post lookup fills city and state.</p>
            )}
          </div>
        </div>

        <div>
          <label className="block">
            <span className="mb-1 block text-[11.5px] font-bold text-slate-700">
              Bank IFSC <span className="text-red-500">*</span>
            </span>
            <div className="relative">
              <input
                type="text"
                value={ifsc}
                onChange={(event) => setIfsc(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 11))}
                placeholder="HDFC0000240"
                maxLength={11}
                spellCheck={false}
                className={cn(
                  'field h-10 py-2 pr-10 font-mono text-[12.5px] font-bold uppercase tracking-wide',
                  ifscOk ? 'border-emerald-400' : ifscError ? 'border-amber-300' : '',
                )}
                style={{ height: 40 }}
              />
              <span className="absolute right-3 top-1/2 -translate-y-1/2">
                {ifscBusy ? (
                  <Loader2 className="h-4 w-4 animate-spin text-slate-400" aria-hidden="true" />
                ) : ifscOk ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                ) : (
                  <Landmark className="h-4 w-4 text-slate-300" aria-hidden="true" />
                )}
              </span>
            </div>
          </label>
          <div className="mt-1.5 text-[10.5px] leading-relaxed">
            {ifscBusy && <p className="text-slate-500">Looking up IFSC via Razorpay IFSC directory…</p>}
            {!ifscBusy && ifscResult && !ifscError && (
              <p className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-2.5 py-2 text-emerald-950">
                <strong className="font-bold">{ifscResult.bank}</strong>
                <span className="block">
                  {ifscResult.branch}
                  {ifscResult.city !== '—' ? ` · ${ifscResult.city}` : ''}
                </span>
                <span className="mt-0.5 block text-[10px] font-semibold text-emerald-700">
                  {ifscResult.source === 'live' ? 'Live Razorpay IFSC lookup' : 'Offline cache fallback'}
                </span>
              </p>
            )}
            {!ifscBusy && ifscError && <p className="rounded-xl border border-amber-200 bg-amber-50/70 px-2.5 py-2 text-amber-900">{ifscError}</p>}
            {!ifscBusy && !ifscResult && !ifscError && (
              <p className="text-slate-500">11-character IFSC · live Razorpay lookup fills bank and branch.</p>
            )}
          </div>
        </div>

        {stateMismatch && (
          <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-[11px] leading-relaxed text-amber-950 sm:col-span-2">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              PIN code state (<strong>{pinResult?.state}</strong>) differs from GSTIN state (<strong>{gstinState}</strong>). The GSTIN state will be used as the
              registered state; confirm this is your place of business.
            </span>
          </div>
        )}

        <label className="block sm:col-span-2">
          <span className="mb-1 block text-[11.5px] font-bold text-slate-700">Registered address / premises (optional)</span>
          <input
            type="text"
            value={addressLine}
            onChange={(event) => setAddressLine(event.target.value)}
            placeholder="Plot / building, street, area — auto-filled from bank branch if left blank"
            className="field h-10 py-2 text-[12.5px] font-semibold"
          />
        </label>

        <label className="block sm:col-span-2">
          <span className="mb-1 block text-[11.5px] font-bold text-slate-700">
            Assigned CA email <span className="font-medium text-slate-400">(optional)</span>
          </span>
          <input
            type="email"
            value={assignedCaEmail}
            onChange={(event) => setAssignedCaEmail(event.target.value)}
            placeholder="ca@firm.in — the CA account that can open this locker"
            className={cn('field h-10 py-2 text-[12.5px] font-semibold', !caEmailValid && 'border-red-300')}
          />
          <span className="mt-1 block text-[10.5px] leading-relaxed text-slate-500">
            The CA must sign up with this exact email. You can assign or change it later from the header.
          </span>
        </label>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-slate-50/70 px-4 py-3 text-[11px] leading-relaxed text-slate-600">
        <strong className="font-bold text-navy-950">What gets created:</strong> a clean locker in Supabase with your GSTIN + extracted PAN, linked bank account from IFSC,
        BSUS insurance requirement placeholder, statutory checklist and a genesis audit-chain event. Upload GSTR-1/3B, ITR JSON, Balance Sheet, collateral and stock from the
        left navigation to build your credit file.
      </div>
    </div>
  );

  const footerButtons = (
    <>
      {onClose && (
        <Button variant="secondary" onClick={onClose} disabled={submitting}>
          Cancel
        </Button>
      )}
      <Button variant="emerald" onClick={() => void handleSubmit()} disabled={!canSubmit}>
        {submitting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Building2 className="h-4 w-4" aria-hidden="true" />}
        {submitting ? 'Creating locker…' : variant === 'inline' ? 'Create Your Business Credit Locker' : 'Create Business Locker'}
      </Button>
    </>
  );

  if (variant === 'inline') {
    return (
      <section className="card overflow-hidden">
        <div className="relative overflow-hidden bg-gradient-to-br from-navy-950 via-navy-900 to-[#173B66] px-5 py-5 text-white sm:px-6">
          <div className="hero-grid pointer-events-none absolute inset-0 opacity-60" aria-hidden="true" />
          <div className="relative z-10 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-emerald-400/30 bg-white/[0.07]">
                <Building2 className="h-5 w-5 text-emerald-300" aria-hidden="true" />
              </span>
              <div>
                <p className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-emerald-200">SME Owner onboarding</p>
                <h1 className="mt-1 text-[21px] font-extrabold tracking-tight sm:text-[24px]">Create Your Business Credit Locker</h1>
                <p className="mt-1 max-w-2xl text-[12px] leading-relaxed text-navy-100/90">
                  Your account is verified. Add your first business — GSTIN, PIN code and IFSC are validated live against public Indian registries.
                </p>
              </div>
            </div>
            <span className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-full border border-white/10 bg-white/[0.06] px-3 py-1 text-[10px] font-extrabold text-emerald-200">
              <ShieldCheck className="h-3 w-3" aria-hidden="true" />
              RLS-protected locker
            </span>
          </div>
        </div>
        <div className="p-4 sm:p-6">
          {formBody}
          <div className="mt-5 flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">{footerButtons}</div>
        </div>
      </section>
    );
  }

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!submitting) onClose?.();
      }}
      title="Add New Business — Real Credit Locker"
      subtitle="Create a new locker for your business. GSTIN, PIN code and IFSC are validated live; everything is saved to your Supabase account."
      icon={<Building2 className="h-5 w-5" aria-hidden="true" />}
      size="lg"
      hideClose={submitting}
      closeOnBackdrop={!submitting}
      footer={footerButtons}
    >
      {formBody}
    </Modal>
  );
}

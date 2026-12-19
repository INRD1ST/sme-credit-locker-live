import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BadgeCheck,
  CheckCircle2,
  ExternalLink,
  Landmark,
  Save,
  XCircle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  MCA_LOOKUP_URL,
  UDYAM_VERIFY_URL,
  crossCheckPanGstinEntity,
  decodeCin,
  decodePan,
  msmeEligibilityBadge,
  validateUdyam,
} from '../lib/govPublicApis';
import { Badge, Button, cn } from './ui';

function InfoCell({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="rounded-xl border border-[#E2E8F0] bg-slate-50/70 px-3 py-2">
      <p className="text-[9px] font-extrabold uppercase tracking-[0.1em] text-slate-400">{label}</p>
      <p className={cn('mt-1 break-words text-[11.5px] font-extrabold text-[#0F172A]', mono && 'font-mono')}>{value}</p>
    </div>
  );
}

export function BusinessIdentityCard({
  compact = false,
  defaultOpen = true,
}: {
  compact?: boolean;
  defaultOpen?: boolean;
}) {
  const { profile, updateBusinessProfile } = useApp();
  const [udyamInput, setUdyamInput] = useState(profile.udyam && profile.udyam !== 'Not linked yet' ? profile.udyam : '');
  const [cinInput, setCinInput] = useState(profile.cin ?? '');

  useEffect(() => {
    setUdyamInput(profile.udyam && profile.udyam !== 'Not linked yet' ? profile.udyam : '');
    setCinInput(profile.cin ?? '');
  }, [profile.id, profile.udyam, profile.cin]);

  const udyam = useMemo(() => validateUdyam(udyamInput), [udyamInput]);
  const savedUdyam = useMemo(() => validateUdyam(profile.udyam && profile.udyam !== 'Not linked yet' ? profile.udyam : ''), [profile.udyam]);
  const msmeBadge = useMemo(() => msmeEligibilityBadge(udyam.valid || savedUdyam.valid), [udyam.valid, savedUdyam.valid]);
  const pan = useMemo(() => decodePan(profile.pan), [profile.pan]);
  const crossCheck = useMemo(
    () => crossCheckPanGstinEntity(profile.pan, profile.gstin, profile.entityType),
    [profile.pan, profile.gstin, profile.entityType],
  );
  const cin = useMemo(() => decodeCin(cinInput), [cinInput]);
  const savedCin = useMemo(() => decodeCin(profile.cin ?? ''), [profile.cin]);
  const isCompany = /(pvt|private|public).*ltd|limited|company/i.test(profile.entityType);
  const udyamChanged = udyam.normalized !== (profile.udyam === 'Not linked yet' ? '' : profile.udyam ?? '');
  const cinChanged = cin.normalized !== (profile.cin ?? '');

  const body = (
    <div className="space-y-4">
      {/* Udyam */}
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[12px] font-extrabold text-[#0F172A]">Udyam Registration Validator</p>
            <p className="mt-0.5 text-[10.5px] leading-relaxed text-slate-500">
              Strict format <span className="font-mono">UDYAM-XX-00-0000000</span> + official State / UT code check. Unlocks MSME Priority Sector Lending (PSL) and
              CGTMSE eligibility indicators.
            </p>
          </div>
          <Badge tone={udyam.valid || savedUdyam.valid ? 'emerald' : 'slate'} dot>
            {udyam.valid || savedUdyam.valid ? 'MSME · PSL · CGTMSE' : 'Udyam optional'}
          </Badge>
        </div>
        <div className="mt-2.5 flex flex-col gap-2 sm:flex-row">
          <input
            type="text"
            value={udyamInput}
            onChange={(event) => setUdyamInput(event.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 19))}
            placeholder="UDYAM-MH-03-0001234"
            spellCheck={false}
            aria-label="Udyam Registration Number"
            className="field h-10 flex-1 py-2 font-mono text-[12.5px] font-bold uppercase tracking-[0.06em]"
          />
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              className="h-10 shrink-0"
              disabled={!udyam.valid || !udyamChanged}
              onClick={() => updateBusinessProfile({ udyam: udyam.normalized })}
            >
              <Save className="h-4 w-4" aria-hidden="true" />
              {udyamChanged ? 'Save Udyam' : 'Saved'}
            </Button>
            <a
              href={UDYAM_VERIFY_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 text-[11.5px] font-extrabold text-emerald-800 transition hover:border-emerald-300 hover:bg-emerald-100"
            >
              Verify on Udyam
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          </div>
        </div>
        <div
          className={cn(
            'mt-2 rounded-xl border px-3.5 py-2.5 text-[11px] leading-relaxed',
            !udyamInput.trim()
              ? 'border-[#E2E8F0] bg-slate-50/70 text-slate-500'
              : udyam.valid
                ? 'border-emerald-200 bg-emerald-50/70 text-emerald-950'
                : 'border-amber-200 bg-amber-50/70 text-amber-950',
          )}
        >
          {!udyamInput.trim() ? (
            <span>
              Saved Udyam: <span className="font-mono font-bold">{profile.udyam || 'Not linked yet'}</span> · {msmeBadge.detail}
            </span>
          ) : udyam.valid ? (
            <div>
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-extrabold text-emerald-800">
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                Valid Udyam format · {udyam.stateName} ({udyam.stateCode})
                <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[9.5px] font-extrabold text-white">MSME · PSL eligible · CGTMSE</span>
              </p>
              <p className="mt-1 text-[10.5px] text-emerald-900/80">{msmeBadge.detail}</p>
            </div>
          ) : (
            <ul className="space-y-0.5">
              {udyam.reasons.map((reason) => (
                <li key={reason} className="flex items-start gap-1.5">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  {reason}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* PAN / GSTIN / Entity cross-check */}
      <div className="rounded-2xl border border-[#E2E8F0] bg-white p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[12px] font-extrabold text-[#0F172A]">PAN Entity-Type &amp; GSTIN Cross-Check</p>
            <p className="mt-0.5 text-[10.5px] leading-relaxed text-slate-500">
              The 4th PAN character encodes the entity: P Proprietor, C Company, F Partnership / LLP, H HUF, T Trust, A AOP.
            </p>
          </div>
          <Badge tone={crossCheck.ok ? 'emerald' : 'amber'} dot>
            {crossCheck.ok ? 'Cross-check passed' : 'Mismatch flagged'}
          </Badge>
        </div>
        <div className="mt-2.5 grid grid-cols-2 gap-2 lg:grid-cols-4">
          <InfoCell label="PAN" value={pan.normalized || '—'} mono />
          <InfoCell label="PAN 4th char → entity" value={pan.valid ? `${pan.entityCode} · ${pan.entityLabel}` : pan.entityLabel} />
          <InfoCell label="Embedded GSTIN PAN" value={crossCheck.gstinPan || '—'} mono />
          <InfoCell label="Selected entity type" value={profile.entityType || '—'} />
        </div>
        {!crossCheck.ok && (
          <div className="mt-2.5 rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-[11px] leading-relaxed text-amber-950" role="alert">
            <p className="flex items-start gap-1.5 font-extrabold">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
              Entity mismatch — fix before submitting to a lender
            </p>
            <ul className="mt-1 list-disc space-y-0.5 pl-5">
              {crossCheck.reasons.map((reason) => (
                <li key={reason}>{reason}</li>
              ))}
              {!pan.valid && pan.reasons.map((reason) => <li key={reason}>{reason}</li>)}
            </ul>
          </div>
        )}
        {crossCheck.ok && (
          <p className="mt-2 flex items-start gap-1.5 text-[10.5px] leading-relaxed text-emerald-800">
            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            PAN {pan.normalized} ({pan.entityLabel}) matches the embedded GSTIN PAN and the selected entity type {profile.entityType}.
          </p>
        )}
      </div>

      {/* CIN */}
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[12px] font-extrabold text-[#0F172A]">CIN Decoder (Pvt Ltd / Public Ltd)</p>
            <p className="mt-0.5 text-[10.5px] leading-relaxed text-slate-500">
              Optional 21-character Company Identification Number — decodes listing status, State, incorporation year and ownership type.
              {!isCompany && ' Available for all profiles; most relevant to companies.'}
            </p>
          </div>
          <a
            href={MCA_LOOKUP_URL}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 text-[11px] font-extrabold text-navy-700 transition hover:text-navy-950 hover:underline"
          >
            MCA master data
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </div>
        <div className="mt-2.5 flex flex-col gap-2 sm:flex-row">
          <input
            type="text"
            value={cinInput}
            onChange={(event) => setCinInput(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 21))}
            placeholder="U29100MH1998PTC123456"
            spellCheck={false}
            aria-label="Company Identification Number"
            className="field h-10 flex-1 py-2 font-mono text-[12.5px] font-bold uppercase tracking-[0.06em]"
          />
          <Button
            variant="secondary"
            className="h-10 shrink-0"
            disabled={!cin.valid || !cinChanged}
            onClick={() => updateBusinessProfile({ cin: cin.normalized })}
          >
            <Save className="h-4 w-4" aria-hidden="true" />
            {cinChanged ? 'Save CIN' : 'Saved'}
          </Button>
        </div>
        {cinInput.trim() && (
          <div
            className={cn(
              'mt-2 rounded-xl border px-3.5 py-2.5',
              cin.valid ? 'border-emerald-200 bg-emerald-50/60' : 'border-amber-200 bg-amber-50/70',
            )}
          >
            {cin.valid ? (
              <>
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-extrabold text-emerald-800">
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  Valid CIN · {cin.ownershipType}
                </p>
                <div className="mt-2 grid grid-cols-2 gap-2 lg:grid-cols-4">
                  <InfoCell label="Listing status" value={cin.listingStatus} />
                  <InfoCell label="State" value={`${cin.stateName} (${cin.stateCode})`} />
                  <InfoCell label="Incorporation year" value={cin.incorporationYear ? String(cin.incorporationYear) : '—'} mono />
                  <InfoCell label="Ownership type" value={cin.ownershipType} />
                </div>
                <p className="mt-1.5 text-[10px] font-medium text-emerald-900/70">
                  Industry code <span className="font-mono font-bold">{cin.industryCode}</span> · Registration{' '}
                  <span className="font-mono font-bold">{cin.registrationNumber}</span>
                </p>
              </>
            ) : (
              <ul className="space-y-0.5 text-[11px] leading-relaxed text-amber-950">
                {cin.reasons.map((reason) => (
                  <li key={reason} className="flex items-start gap-1.5">
                    <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    {reason}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        {!cinInput.trim() && savedCin.valid && (
          <p className="mt-2 text-[10.5px] font-semibold text-slate-500">
            Saved CIN <span className="font-mono text-[#0F172A]">{savedCin.normalized}</span> · {savedCin.ownershipType} · {savedCin.listingStatus} · incorporated{' '}
            {savedCin.incorporationYear} in {savedCin.stateName}.
          </p>
        )}
      </div>
    </div>
  );

  if (compact) {
    return (
      <details open={defaultOpen} className="card overflow-hidden">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4">
          <span className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
              <Landmark className="h-5 w-5" aria-hidden="true" />
            </span>
            <span>
              <span className="block text-[15px] font-extrabold tracking-tight text-[#0F172A]">Business Identity — Udyam, PAN &amp; CIN Validators</span>
              <span className="mt-0.5 block text-[12px] font-medium text-slate-500">
                Validate your Udyam number, cross-check PAN entity type against GSTIN, and decode a company CIN.
              </span>
            </span>
          </span>
          <Badge tone={savedUdyam.valid ? 'emerald' : 'slate'}>{savedUdyam.valid ? 'Udyam verified' : 'Optional'}</Badge>
        </summary>
        <div className="border-t border-slate-100 p-5">{body}</div>
      </details>
    );
  }

  return (
    <section className="card overflow-hidden">
      <div className="flex flex-col gap-2 border-b border-slate-100 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
            <BadgeCheck className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h3 className="text-[15px] font-extrabold tracking-tight text-[#0F172A]">Business Identity — Udyam, PAN &amp; CIN Validators</h3>
            <p className="mt-0.5 text-[12px] font-medium text-slate-500">
              Zero-key official validators: Udyam format + state code, PAN entity decoding, GSTIN cross-check and CIN decoding.
            </p>
          </div>
        </div>
        <Badge tone="emerald">No API key</Badge>
      </div>
      <div className="p-5">{body}</div>
    </section>
  );
}
